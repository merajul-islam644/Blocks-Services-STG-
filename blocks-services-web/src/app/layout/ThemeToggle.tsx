import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";

const THEME_KEY = "blocks-app:theme";
type Theme = "light" | "dark";

// index.html sets data-theme before first paint from this same key, so the
// toggle only ever syncs an already-correct document.
function resolveInitialTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch { /* no storage */ }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeToggle() {
  const { t } = useLocalization();
  const [theme, setTheme] = useState<Theme>(resolveInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch { /* per-viewer convenience only */ }
  }, [theme]);

  const label = theme === "dark" ? t("theme.toLight", "Switch to light theme") : t("theme.toDark", "Switch to dark theme");

  return (
    <button
      className="icon-button"
      onClick={() => setTheme((value) => (value === "dark" ? "light" : "dark"))}
      aria-label={label}
      title={label}
    >
      {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
