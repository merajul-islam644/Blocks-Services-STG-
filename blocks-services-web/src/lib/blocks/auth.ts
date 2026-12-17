import { blocksClient } from "./client";
import { isLoginConfigured } from "./config";
import { decodeJwtPayload, isJwtExpired } from "./jwt";

/**
 * Session/token logic for the hosted-login flow.
 *
 * Default flow: IAM sets a Secure, httpOnly session cookie during
 * idp.callback(); no token is returned in the body and the SDK stores
 * nothing. Every API call sends credentials: "include" so the cookie rides
 * along. Bearer-token handling below only kicks in for tenants whose OIDC
 * config explicitly returns tokens in the response body.
 */

const RETURN_TO_KEY = "blocks:returnTo";

let cachedAccessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function startLogin(returnTo?: string): void {
  if (!isLoginConfigured()) {
    throw new Error("Login is not configured. Set VITE_BLOCKS_OIDC_CLIENT_ID in .env.");
  }
  try {
    sessionStorage.setItem(RETURN_TO_KEY, returnTo || "/");
  } catch {
    // sessionStorage unavailable — fall back to "/" after the callback.
  }
  void blocksClient.auth.idp.redirectToProvider();
}

export interface CompleteLoginResult {
  ok: boolean;
  returnTo: string;
  message?: string;
}

export async function completeLogin(callbackUrl: string): Promise<CompleteLoginResult> {
  let returnTo = "/";
  try {
    const stashed = sessionStorage.getItem(RETURN_TO_KEY);
    if (stashed) returnTo = stashed;
    sessionStorage.removeItem(RETURN_TO_KEY);
  } catch {
    // ignore — default returnTo applies
  }

  const data = await blocksClient.auth.idp.callback(callbackUrl);

  if (data && typeof data === "object" && "error" in data && (data as { error?: string }).error) {
    const err = data as { error?: string; error_description?: string };
    return {
      ok: false,
      returnTo,
      message: err.error_description || err.error || "Authentication failed.",
    };
  }

  // Cookie flow: no token in the body — IAM already set the session cookie.
  // Explicit-token flow: cache the bearer for getValidAccessToken().
  const body = data as { access_token?: unknown } | null | undefined;
  if (body && typeof body.access_token === "string") {
    cachedAccessToken = body.access_token;
  }

  return { ok: true, returnTo };
}

export interface SessionClaims {
  sub?: string;
  email?: string;
  name?: string;
  [key: string]: unknown;
}

export async function fetchSessionClaims(): Promise<SessionClaims | null> {
  try {
    const userInfo = await blocksClient.auth.userInfo();
    if (!userInfo || typeof userInfo !== "object") return null;
    return userInfo as SessionClaims;
  } catch {
    return null;
  }
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  try {
    await blocksClient.auth.logout();
  } catch {
    // Even a failed server-side logout should end in a signed-out UI.
  }
}

/**
 * 401-retry / expiry path. Returns a cached, unexpired token if present;
 * otherwise refreshes (de-duplicating concurrent callers) when a refresh
 * token happens to be cached. In the default cookie-only flow there is
 * nothing cached here and the cookie carries the session instead.
 */
export async function getValidAccessToken(): Promise<string | null> {
  if (cachedAccessToken && !isJwtExpired(cachedAccessToken)) {
    return cachedAccessToken;
  }
  if (!cachedAccessToken) {
    // No token in memory: the cookie flow holds no locally readable token.
    return null;
  }
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const refreshed = await blocksClient.auth.oidc.refreshToken();
        const token = (refreshed as { access_token?: unknown } | null | undefined)?.access_token;
        if (typeof token === "string") {
          cachedAccessToken = token;
          return token;
        }
        return null;
      } catch {
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

export async function logoutAllDevices(): Promise<void> {
  cachedAccessToken = null;
  try {
    // The SDK exposes a single logout; all-device logout rides the same
    // endpoint with allTerminating semantics on the platform side.
    await blocksClient.auth.logout();
  } catch {
    // ignore — UI treats the caller as signed out regardless
  }
}

export function decodeTokenClaims(token: string): Record<string, unknown> | null {
  return decodeJwtPayload(token);
}

// 401-reactive refresh — the client's onUnauthorized hook calls this when a
// call comes back 401 despite a locally-valid-looking token. Shares the same
// IAM session as the proactive path; safe to fire concurrently.
export async function forceRefreshAccessToken(): Promise<string | undefined> {
  try {
    const refreshed = await blocksClient.auth.oidc.refreshToken();
    const token = (refreshed as { access_token?: unknown } | null | undefined)?.access_token;
    return typeof token === "string" ? token : undefined;
  } catch {
    return undefined;
  }
}
