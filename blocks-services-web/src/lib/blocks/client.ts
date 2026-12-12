import { createBlocksClient } from "@seliseblocks/client";
import { blocksConfig } from "./config";
import { getValidAccessToken } from "./auth";

/**
 * The single Blocks client for this app. Import this instance everywhere —
 * never call createBlocksClient() again: a second instance gets its own empty
 * localization cache and divergent session handling.
 */
export const blocksClient = createBlocksClient({
  accessToken: async () => (await getValidAccessToken()) ?? undefined,
  apiUrl: blocksConfig.apiUrl,
  appDomain: blocksConfig.appDomain,
  oidc: {
    clientId: blocksConfig.oidcClientId,
    scope: blocksConfig.oidcScope,
    url: blocksConfig.oidcUrl,
  },
  xBlocksKey: blocksConfig.xBlocksKey,
});
