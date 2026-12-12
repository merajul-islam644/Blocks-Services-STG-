import { BlocksApiError } from "@seliseblocks/client";
import { blocksClient } from "../../lib/blocks/client";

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

async function postList<T>(path: string, body: unknown): Promise<T[]> {
  const result = await blocksClient.http.request<PagedResponse<T>>(path, { method: "POST", body });
  return result?.data ?? [];
}

// pageNumber is 0-based on these routes; Scheduler requires searchKey (400 otherwise).
export function listWorkflowsLive(): Promise<LiveWorkflow[]> {
  return postList<LiveWorkflow>("/logic/v4/Workflow/GetAll", { pageNumber: 0, pageSize: 100 });
}

// This deployment lists deployed functions at /logic/v4/functionapp/functions
// (GET) — /logic/v4/Functions/GetAll does not exist here. A 403 means the
// signed-in user lacks the Functions-reader role; describeLogicError says so.
export async function listFunctionsLive(): Promise<LiveFunction[]> {
  const view = await blocksClient.http.request<{ commitId?: string; functions?: LiveFunction[] }>(
    "/logic/v4/functionapp/functions",
    { method: "GET" }
  );
  return view?.functions ?? [];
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
