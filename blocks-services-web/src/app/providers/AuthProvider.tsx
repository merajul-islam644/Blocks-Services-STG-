import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { fetchSessionClaims, logout as authLogout, startLogin, type SessionClaims } from "../../lib/blocks/auth";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  status: AuthStatus;
  claims: SessionClaims | null;
  login: (returnTo?: string) => void;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const STATUS_POLL_MS = 5 * 60 * 1000; // backup interval — visibility change is the primary signal

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [claims, setClaims] = useState<SessionClaims | null>(null);
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const nextClaims = await fetchSessionClaims();
      setClaims(nextClaims);
      setStatus(nextClaims ? "authenticated" : "unauthenticated");
    } catch {
      setClaims(null);
      setStatus("unauthenticated");
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    void refresh();

    const interval = window.setInterval(() => void refresh(), STATUS_POLL_MS);

    const onVisibility = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refresh]);

  const login = useCallback((returnTo?: string) => {
    startLogin(returnTo);
  }, []);

  const logout = useCallback(async () => {
    await authLogout();
    setClaims(null);
    setStatus("unauthenticated");
  }, []);

  const value = useMemo(
    () => ({ status, claims, login, logout, refresh }),
    [status, claims, login, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>.");
  return ctx;
}
