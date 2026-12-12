import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { blocksClient } from "../blocks/client";
import { defaultDictionary } from "./dictionary";

/**
 * Mirrors the canonical scaffold wiring: language state seeded from
 * localStorage, cloud dictionaries loaded per language via
 * blocksClient.localization.load(), and t() layering
 * cloudDictionary ?? defaultDictionary ?? fallback ?? key.
 */

const LANGUAGE_STORAGE_KEY = "blocks:language";
const MODULES = ["common"] as const;

export interface LanguageOption {
  languageCode: string;
  displayName?: string;
  isDefault?: boolean;
}

interface LocalizationContextValue {
  language: string;
  languages: LanguageOption[];
  setLanguage: (code: string) => void;
  t: (key: string, fallback?: string) => string;
}

const LocalizationContext = createContext<LocalizationContextValue | null>(null);

function readStoredLanguage(): string {
  try {
    return localStorage.getItem(LANGUAGE_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function LocalizationProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<string>(() => readStoredLanguage());
  const [languages, setLanguages] = useState<LanguageOption[]>([]);
  const [cloudDictionary, setCloudDictionary] = useState<Record<string, string>>({});

  // Discover tenant languages once; preselect default or stored choice.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await blocksClient.localization.languagesForCurrentTenant();
        if (cancelled) return;
        const options = (Array.isArray(list) ? list : []) as LanguageOption[];
        setLanguages(options);
        const fallbackDefault = options.find((l) => l.isDefault)?.languageCode ?? options[0]?.languageCode ?? "en";
        setLanguageState((current) => (current && options.some((l) => l.languageCode === current) ? current : fallbackDefault));
      } catch {
        if (!cancelled) setLanguageState((current) => current || "en");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load dictionaries whenever the active language changes.
  useEffect(() => {
    if (!language) return;
    let cancelled = false;
    (async () => {
      try {
        const merged = await blocksClient.localization.load(language, [...MODULES]);
        if (!cancelled) setCloudDictionary((merged as Record<string, string>) || {});
      } catch {
        if (!cancelled) setCloudDictionary({});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [language]);

  const setLanguage = useCallback((code: string) => {
    setLanguageState(code);
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
    } catch {
      // per-viewer convenience only — ignore storage failures
    }
  }, []);

  const t = useCallback(
    (key: string, fallback?: string) =>
      cloudDictionary[key] ?? defaultDictionary[key] ?? fallback ?? key,
    [cloudDictionary],
  );

  const value = useMemo(() => ({ language, languages, setLanguage, t }), [language, languages, setLanguage, t]);

  return <LocalizationContext.Provider value={value}>{children}</LocalizationContext.Provider>;
}

export function useLocalization(): LocalizationContextValue {
  const ctx = useContext(LocalizationContext);
  if (!ctx) throw new Error("useLocalization must be used inside <LocalizationProvider>.");
  return ctx;
}
