import { BlocksApiError } from "@seliseblocks/client";
import { blocksClient } from "../../lib/blocks/client";
import { blocksConfig } from "../../lib/blocks/config";

// Live Logic-resource reads through the gateway routes the CLI itself uses
// ({apiUrl}/logic/v4/*, documented in the public Logic swagger at
// os.seliseblocks.com/swagger/logic/swagger.json). The app's own session
// (cookie or bearer via the SDK's accessToken resolver) plus the x-blocks-key
// header is all these endpoints need — no impersonated project token. Each
// environment's app therefore reads its OWN tenant's truth, replacing the
// build-time inventory snapshot (kept only as a last-resort fallback).

export type LiveWorkflow = {
  itemId: string;
  name: string;
  isPublished: boolean;
  isDirty: boolean;
  description?: string | null;
  createdDate?: string;
  lastUpdatedDate?: string;
};

export type LiveFunction = {
  id: string;
  name: string;
  description?: string | null;
  visibility?: string;
  triggers?: string[];
  routes?: string[];
  needsSignedInCaller?: boolean;
  canBeCalledOverHttp?: boolean;
};

export type LiveProxy = {
  itemId: string;
  name: string;
  slug: string;
  description?: string | null;
  upstreamMasked?: string;
  methods?: string[];
  enabled?: boolean;
  calls24h?: number;
  createdDate?: string;
};

export type LiveSchedule = {
  itemId: string;
  name: string;
  description?: string | null;
  cron?: string;
  timezone?: string;
  isActive?: boolean;
  method?: string;
  endpoint?: string;
};

type PagedResponse<T> = { totalCount?: number; data?: T[] };

// Functions surface: the fn gateway lives at /api/fn/{functionId}/{path} on
// the OS host — called SAME-ORIGIN and proxied (vite dev server.proxy in dev,
// nginx.conf locations in deployments), so no CORS is involved. Auth = the
// x-blocks-key plus the hosted-login sign-in cookie, which travels with
// credentials:'include' on the same-origin proxy hop (the cookie is HttpOnly,
// so no JS token handling).
async function fnFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("x-blocks-key", blocksConfig.xBlocksKey);
  headers.set("accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(`${blocksConfig.fnApiUrl}${path}`, { ...init, headers, credentials: "include" });
}

async function postList<T>(path: string, body: unknown): Promise<T[]> {
  const result = await blocksClient.http.request<PagedResponse<T>>(path, { method: "POST", body });
  return result?.data ?? [];
}

// pageNumber is 0-based on these routes; Scheduler requires searchKey (400 otherwise).
export function listWorkflowsLive(): Promise<LiveWorkflow[]> {
  return postList<LiveWorkflow>("/logic/v4/Workflow/GetAll", { pageNumber: 0, pageSize: 100 });
}

// Deployed functions come from the OS host's functionapp API
// (GET /api/logic/functionapp/functions) with the session token as Bearer —
// the blocksapi gateway route (/logic/v4/functionapp/functions) is
// admin-gated for app sessions. Parse the fn service's view defensively.
export async function listFunctionsLive(): Promise<LiveFunction[]> {
  const response = await fnFetch("/api/logic/functionapp/functions");
  if (!response.ok) throw new BlocksApiError(response.status, response.statusText, await response.text().catch(() => null));
  const view = (await response.json().catch(() => null)) as
    | { functions?: LiveFunction[]; data?: LiveFunction[] }
    | null;
  return view?.functions ?? view?.data ?? [];
}

// Live function invocation through the OS host's fn gateway:
// POST {fnApiUrl}/api/fn/{functionId}/{path}. Two gateway conventions:
// ① the handler's `input.body` must be nested under a literal `body` key;
// ② when a handler sets its own statusCode the gateway answers 200 with
//    {statusCode, body} — unwrap it and surface non-2xx as BlocksApiError.
export async function callLiveFunction<T>(functionId: string, path: string, body: unknown): Promise<T> {
  const response = await fnFetch(`/api/fn/${functionId}/${path}`, {
    method: "POST",
    body: JSON.stringify({ body: body ?? {} }),
  });
  const raw = await response.text().then((t) => (t ? (JSON.parse(t) as unknown) : null)).catch(() => null);
  if (!response.ok) throw new BlocksApiError(response.status, response.statusText, raw);
  const envelope = raw as { statusCode?: unknown; body?: unknown } | null;
  if (envelope && typeof envelope.statusCode === "number" && "body" in envelope) {
    if (envelope.statusCode >= 400) {
      throw new BlocksApiError(envelope.statusCode, "Function error", envelope.body);
    }
    return envelope.body as T;
  }
  return raw as T;
}

export async function listProxiesLive(): Promise<LiveProxy[]> {
  const result = await blocksClient.http.request<PagedResponse<LiveProxy>>("/logic/v4/Proxies", { method: "GET" });
  return result?.data ?? [];
}

export async function listSchedulesLive(): Promise<LiveSchedule[]> {
  const items = await postList<(LiveSchedule & { cronExpression?: string })>("/logic/v4/Scheduler/GetSchedules", { searchKey: "", pageNumber: 0, pageSize: 50 });
  return items.map((item) => ({ ...item, cron: item.cron || item.cronExpression }));
}

// 403 means the signed-in user lacks Logic-management roles in this tenant —
// say that plainly; anything else is a generic live-read failure.
export function describeLogicError(err: unknown, t: (key: string, fallback?: string) => string): string {
  if (err instanceof BlocksApiError && err.status === 403) {
    return t("logic.forbidden");
  }
  return t("logic.liveUnavailable");
}
