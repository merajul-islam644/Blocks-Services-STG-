// Browse-bridge endpoint config — where the chat assistant's web_* tools
// find the local automation server (`npm run browse-bridge` in the repo
// root). Deliberately per-machine localStorage, NOT the ChatConfig row: the
// bridge runs on this computer, while the gateway config follows the user
// across devices.
//
// Resolution order, both for the URL and the auth token: the value saved in
// the chat settings modal → the VITE_BROWSE_BRIDGE_URL /
// VITE_BROWSE_BRIDGE_TOKEN defaults from the repo .env → the built-in URL
// default / empty (the bridge then refuses these calls with a 401/503 that
// explains the fix).

const STORAGE_KEY = "blocks-app:browse-bridge:v1";
const TOKEN_STORAGE_KEY = "blocks-app:browse-bridge:token:v1";
export const BRIDGE_DEFAULT_URL = "http://127.0.0.1:8765";

function env(name: string): string {
  return String((import.meta.env as Record<string, string | undefined>)?.[name] || "").trim();
}

// try/catch on every access: localStorage can throw (blocked site data,
// private mode) and the bridge tools must keep failing with their own,
// actionable error instead of a storage crash.
export const browseBridgeConfig = {
  get(): string {
    try {
      const url = window.localStorage.getItem(STORAGE_KEY);
      return typeof url === "string" && /^https?:\/\//.test(url)
        ? url
        : env("VITE_BROWSE_BRIDGE_URL") || BRIDGE_DEFAULT_URL;
    } catch {
      return env("VITE_BROWSE_BRIDGE_URL") || BRIDGE_DEFAULT_URL;
    }
  },
  set(url: string): string {
    const clean = String(url || "").trim().replace(/\/+$/, "");
    if (!/^https?:\/\//.test(clean)) throw new Error("The bridge URL must start with http:// or https://");
    window.localStorage.setItem(STORAGE_KEY, clean);
    return clean;
  },
  forget(): void {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // storage unavailable — nothing to forget
    }
  },
  // The shared secret for the bridge's auth gate. Saved value wins over the
  // .env default so a rotated token can be swapped from the UI.
  getToken(): string {
    try {
      const saved = window.localStorage.getItem(TOKEN_STORAGE_KEY);
      if (typeof saved === "string" && saved.trim()) return saved.trim();
    } catch {
      // storage unavailable — fall through to the env default
    }
    return env("VITE_BROWSE_BRIDGE_TOKEN");
  },
  setToken(token: string): string {
    const clean = String(token || "").trim();
    if (!clean) throw new Error("The bridge auth token cannot be empty.");
    window.localStorage.setItem(TOKEN_STORAGE_KEY, clean);
    return clean;
  },
  forgetToken(): void {
    try {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // storage unavailable — nothing to forget
    }
  },
};
