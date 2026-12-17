import { blocksClient } from "../../lib/blocks/client";
import type { AuditEntry } from "./auditCatalog";

/**
 * User-added endpoints for the API Audit working set. The generated catalog
 * is a static import; custom endpoints are plain specs persisted to
 * localStorage and rebuilt into runnable entries on load, so they survive
 * reloads without touching the generated file. Swap this module for a
 * backend-backed source later — the page only depends on the three
 * exported functions plus the verb list.
 */

const STORAGE_KEY = "api-audit.custom-endpoints";
// The Duplicate API Audit page keeps its OWN working set: same shape, same
// rules, separate storage — the two consoles never leak endpoints into
// each other.
export const DUPLICATE_STORAGE_KEY = "api-audit.custom-endpoints.duplicate";
// Live-sync events: the chat assistant's audit_* tools mutate the working
// set directly in storage and dispatch these so an OPEN Duplicate API
// Audit page reloads its rows (store-changed) and paints probe results
// onto the matching row (probe-result) without a reload.
export const DUPLICATE_STORE_EVENT = "duplicate-audit:store-changed";
export const DUPLICATE_PROBE_EVENT = "duplicate-audit:probe-result";
// Service-group registry for the duplicate page: user-added names that the
// Add/Update endpoint form offers in its Service dropdown. Separate key,
// separate event — the page and the chat's audit_* tools stay in sync.
export const DUPLICATE_SERVICES_KEY = "api-audit.services.duplicate";
export const DUPLICATE_SERVICES_EVENT = "duplicate-audit:services-changed";

export function loadDuplicateServices(): string[] {
  try {
    const raw = window.localStorage.getItem(DUPLICATE_SERVICES_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0);
  } catch {
    return [];
  }
}

export function saveDuplicateServices(services: string[]): void {
  try {
    window.localStorage.setItem(DUPLICATE_SERVICES_KEY, JSON.stringify(services));
    window.dispatchEvent(new CustomEvent(DUPLICATE_SERVICES_EVENT));
  } catch {
    // Storage unavailable — the in-memory list still works this session.
  }
}

export const CUSTOM_ENDPOINT_VERBS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const BODY_VERBS = new Set(["POST", "PUT", "PATCH"]);
const VERBS_SET = new Set<string>(CUSTOM_ENDPOINT_VERBS);

export type CustomEndpointHeader = { key: string; value: string };

export type CustomEndpointSpec = {
  verb: string;
  path: string;
  service: string;
  requiresAuth: boolean;
  headers: CustomEndpointHeader[];
  /** Raw JSON text for the body; only sent on POST/PUT/PATCH. */
  bodyJson: string;
  /** User pause flag: Run all skips a paused endpoint (manual run allowed). */
  paused?: boolean;
  /**
   * Explicit bearer token, wins over the session for this endpoint's calls.
   * NEVER persisted — saveCustomEndpoints strips it on purpose.
   */
  accessToken?: string;
};

// Guard against junk in storage: every entry must carry a known verb and a
// sane path, or the whole blob is ignored rather than half-loaded. Older
// specs without headers/body still load (normalized to empty).
function isValidSpec(value: unknown): value is CustomEndpointSpec {
  if (!value || typeof value !== "object") return false;
  const spec = value as Partial<CustomEndpointSpec>;
  return (
    typeof spec.verb === "string" &&
    VERBS_SET.has(spec.verb) &&
    typeof spec.path === "string" &&
    spec.path.startsWith("/") &&
    !/\s/.test(spec.path) &&
    typeof spec.service === "string"
  );
}

function normalizeSpec(value: CustomEndpointSpec): CustomEndpointSpec {
  const headers = Array.isArray(value.headers)
    ? value.headers.filter(
        (header) => header && typeof header.key === "string" && typeof header.value === "string"
      )
    : [];
  return {
    ...value,
    verb: VERBS_SET.has(value.verb) ? value.verb : "GET",
    headers,
    bodyJson: typeof value.bodyJson === "string" ? value.bodyJson : "",
    paused: value.paused === true ? true : undefined
  };
}

// Rebuilds the runnable probe from a plain spec — the only place that knows
// how a stored endpoint turns into a call (headers object, JSON-parsed body
// with a raw-string fallback for anything unparseable in storage).
export function buildCustomEndpoint(spec: CustomEndpointSpec): AuditEntry {
  const normal = normalizeSpec(spec);
  const verb = normal.verb;
  const headerObject = Object.fromEntries(
    normal.headers.filter((header) => header.key.length > 0).map((header) => [header.key, header.value])
  );
  let parsedBody: unknown;
  if (BODY_VERBS.has(verb) && normal.bodyJson.trim()) {
    try {
      parsedBody = JSON.parse(normal.bodyJson);
    } catch {
      parsedBody = normal.bodyJson;
    }
  }
  return {
    service: normal.service || "custom",
    method: `${verb} ${normal.path}`,
    endpoint: normal.path,
    requiresAuth: normal.requiresAuth,
    headers: normal.headers,
    bodyJson: normal.bodyJson,
    accessToken: normal.accessToken,
    ...(normal.paused ? { paused: true } : {}),
    run: () =>
      blocksClient.http.request(normal.path, {
        method: verb,
        // Auth ladder: explicit token wins, session when the switch is on,
        // no Authorization header at all when it is off.
        ...(normal.requiresAuth
          ? normal.accessToken
            ? { accessToken: normal.accessToken }
            : {}
          : { auth: false }),
        ...(normal.headers.length > 0 ? { headers: headerObject } : {}),
        ...(BODY_VERBS.has(verb) && parsedBody !== undefined ? { body: parsedBody } : {})
      })
  };
}

export function loadCustomEndpoints(storageKey: string = STORAGE_KEY): AuditEntry[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidSpec).map(normalizeSpec).map(buildCustomEndpoint);
  } catch {
    return [];
  }
}

// Specs only — the run() thunks never go into storage. headers/bodyJson
// ride along on the entry so the round-trip keeps them; accessToken is
// stripped here on purpose: tokens never hit localStorage.
export function saveCustomEndpoints(entries: AuditEntry[], storageKey: string = STORAGE_KEY): void {
  try {
    const specs: CustomEndpointSpec[] = entries.map((entry) => ({
      verb: entry.method.split(" ")[0] ?? "GET",
      path: entry.endpoint,
      service: entry.service,
      requiresAuth: entry.requiresAuth,
      headers: entry.headers ?? [],
      bodyJson: entry.bodyJson ?? "",
      ...(entry.paused === true ? { paused: true } : {})
    }));
    window.localStorage.setItem(storageKey, JSON.stringify(specs));
  } catch {
    // Storage unavailable (private mode, quota): the entries still work in
    // this session, they just won't survive a reload.
  }
}
