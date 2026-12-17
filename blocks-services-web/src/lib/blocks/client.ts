import { createBlocksClient } from "@seliseblocks/client";
import { blocksConfig } from "./config";
import { forceRefreshAccessToken, getValidAccessToken } from "./auth";

// Every response through the SDK lands in this small ring buffer (the API
// Audit page reads the actual HTTP status code back from it — the typed SDK
// methods resolve to bodies only and never expose the status themselves).
// Each record carries a monotonic seq so callers can bracket ONE call:
// take a marker before it, ask for the latest status at/after the marker
// after it settles. Seq-based windows survive ring-buffer eviction —
// index-based ones would shift when old records spill off the front.
type HttpStatusRecord = { seq: number; status: number; url: string };
const httpLog: HttpStatusRecord[] = [];
const HTTP_LOG_CAP = 400;
let nextSeq = 0;

const trackingFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  try {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
    httpLog.push({ seq: nextSeq++, status: response.status, url });
    if (httpLog.length > HTTP_LOG_CAP) httpLog.splice(0, httpLog.length - HTTP_LOG_CAP);
  } catch {
    // Tracking must never break the call itself.
  }
  return response;
};

// Marker meaning "no request recorded after this instant". Pair it with
// lastHttpStatusSince() around a single call; the pair attributes that
// call's own status even when many calls share URL prefixes (or when the
// SDK fires several requests under one method). This replaced URL-substring
// matching, which misattributed display-only endpoints.
export function markHttpStatusWindow(): number {
  return nextSeq;
}

// Latest HTTP status recorded at or after the marker — i.e. from the
// call(s) made since the marker was taken. Undefined when the bracketed
// call made no request at all (client-side validation error, timeout).
export function lastHttpStatusSince(marker: number): number | undefined {
  for (let index = httpLog.length - 1; index >= 0; index--) {
    const record = httpLog[index];
    if (record && record.seq >= marker) return record.status;
  }
  return undefined;
}

/**
 * The single Blocks client for this app. Import this instance everywhere —
 * never call createBlocksClient() again: a second instance gets its own empty
 * localization cache and divergent session handling.
 */
export const blocksClient = createBlocksClient({
  accessToken: async () => (await getValidAccessToken()) ?? undefined,
  apiUrl: blocksConfig.apiUrl,
  appDomain: blocksConfig.appDomain,
  fetch: trackingFetch,
  onUnauthorized: () => forceRefreshAccessToken(),
  oidc: {
    clientId: blocksConfig.oidcClientId,
    scope: blocksConfig.oidcScope,
    url: blocksConfig.oidcUrl,
  },
  xBlocksKey: blocksConfig.xBlocksKey,
});
