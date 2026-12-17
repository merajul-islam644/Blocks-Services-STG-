/**
 * Reads the VITE_BLOCKS_* env vars and exposes them as one typed object.
 * `isLoginConfigured()` = apiUrl && oidcUrl && oidcClientId all present —
 * when it returns false, the login button disables itself and tells the user
 * exactly which callback URL to register on the OIDC client.
 */
export interface BlocksConfig {
  apiUrl: string;
  appDomain: string;
  oidcClientId: string;
  oidcUrl: string;
  oidcScope: string;
  xBlocksKey: string;
  devHost: string;
  devPort: number;
  calcFunctionId?: string;
  /** Functions-only API base — empty = same-origin (proxied by vite dev / nginx). */
  fnApiUrl: string;
}

function requireEnv(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Missing required env var ${name}. Check .env at the app root.`);
  }
  return value;
}

export const blocksConfig: BlocksConfig = {
  apiUrl: requireEnv("VITE_BLOCKS_API_URL", import.meta.env.VITE_BLOCKS_API_URL),
  appDomain: requireEnv("VITE_BLOCKS_APP_DOMAIN", import.meta.env.VITE_BLOCKS_APP_DOMAIN),
  oidcClientId: requireEnv("VITE_BLOCKS_OIDC_CLIENT_ID", import.meta.env.VITE_BLOCKS_OIDC_CLIENT_ID),
  oidcUrl: requireEnv("VITE_BLOCKS_OIDC_URL", import.meta.env.VITE_BLOCKS_OIDC_URL),
  oidcScope: import.meta.env.VITE_BLOCKS_OIDC_SCOPE || "openid profile",
  xBlocksKey: requireEnv("VITE_BLOCKS_X_BLOCKS_KEY", import.meta.env.VITE_BLOCKS_X_BLOCKS_KEY),
  devHost: import.meta.env.VITE_BLOCKS_DEV_HOST || "localhost",
  devPort: Number(import.meta.env.VITE_BLOCKS_DEV_PORT || 5173),
  calcFunctionId: import.meta.env.VITE_BLOCKS_CALC_FUNCTION_ID || undefined,
  // Empty base = same-origin calls; vite dev + deployment nginx proxy /api/fn/*
  // and /api/logic/functionapp/* to the OS host, so no CORS is involved.
  fnApiUrl: import.meta.env.VITE_BLOCKS_FN_API_URL || "",
};

export function isLoginConfigured(): boolean {
  return Boolean(blocksConfig.apiUrl && blocksConfig.oidcUrl && blocksConfig.oidcClientId);
}
