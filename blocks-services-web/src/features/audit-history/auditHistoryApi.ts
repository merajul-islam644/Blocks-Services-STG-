import { blocksClient } from "../../lib/blocks/client";

/**
 * One probed call's outcome, stored as a compact tuple so a full 704-probe
 * run still fits in ONE Data record (~100 KB as JSON):
 *   [method, endpoint, httpStatus, durationMs, error?]
 * `httpStatus` 0 means the call produced no response at all (transport
 * error or the 15 s timeout), mirroring the live audit page's "?" state.
 */
export type AuditResultRow = readonly [
  method: string,
  endpoint: string,
  httpStatus: number,
  durationMs: number,
  error?: string
];

export type AuditRunInput = {
  startedAt: string;
  writeCallsIncluded: boolean;
  cancelled: boolean;
  durationMs: number;
  total: number;
  passed: number;
  failed: number;
  fenced: number;
  rows: AuditResultRow[];
};

export type AuditRunSummary = {
  itemId: string;
  startedAt: string;
  mode: string;
  writeCallsIncluded: boolean;
  cancelled: boolean;
  durationMs: number;
  total: number;
  passed: number;
  failed: number;
  fenced: number;
};

export type AuditRunDetail = AuditRunSummary & { rows: AuditResultRow[] };

// One record as the gateway returns it: schema fields plus ItemId.
type AuditRunRecord = {
  itemId?: string;
  ItemId?: string;
  startedAt?: string;
  mode?: string;
  writeCallsIncluded?: boolean;
  cancelled?: boolean;
  durationMs?: number;
  total?: number;
  passed?: number;
  failed?: number;
  fenced?: number;
  results?: string;
};

const SUMMARY_FIELDS = [
  "startedAt",
  "mode",
  "writeCallsIncluded",
  "cancelled",
  "durationMs",
  "total",
  "passed",
  "failed",
  "fenced"
];
const ALL_FIELDS = [...SUMMARY_FIELDS, "results"];

// Two selections: the history list never drags the big `results` blob;
// the detail view fetches one record with it.
const listCollection = blocksClient.data.collection<AuditRunRecord>("AuditRun", { fields: SUMMARY_FIELDS });
const detailCollection = blocksClient.data.collection<AuditRunRecord>("AuditRun", { fields: ALL_FIELDS });

function asRecord(value: unknown): Record<string, unknown> {
  return (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
}

function normalizeList(response: unknown): AuditRunRecord[] {
  const record = asRecord(response);
  const data = asRecord(record.data);
  const carrier = asRecord(
    Object.values(data).find((entry) => entry !== null && typeof entry === "object" && Array.isArray(asRecord(entry).items)) ?? data
  );
  const items = (carrier.items ?? record.items ?? []) as AuditRunRecord[];
  return items.map((item) => ({ ...item, itemId: (item.itemId ?? item.ItemId) as string | undefined }));
}

function toSummary(record: AuditRunRecord): AuditRunSummary {
  return {
    itemId: String(record.itemId ?? record.ItemId ?? ""),
    startedAt: String(record.startedAt ?? ""),
    mode: String(record.mode ?? "all"),
    writeCallsIncluded: Boolean(record.writeCallsIncluded),
    cancelled: Boolean(record.cancelled),
    durationMs: Number(record.durationMs ?? 0),
    total: Number(record.total ?? 0),
    passed: Number(record.passed ?? 0),
    failed: Number(record.failed ?? 0),
    fenced: Number(record.fenced ?? 0)
  };
}

// Newest first on the client — sort by the saved timestamp, not CreatedDate,
// so a record written seconds after its run still sorts by run start.
function byStartedAtDesc(a: AuditRunSummary, b: AuditRunSummary): number {
  return b.startedAt.localeCompare(a.startedAt);
}

export async function saveAuditRun(input: AuditRunInput): Promise<string | undefined> {
  const response = await detailCollection.create({
    startedAt: input.startedAt,
    mode: "all",
    writeCallsIncluded: input.writeCallsIncluded,
    cancelled: input.cancelled,
    durationMs: Math.round(input.durationMs),
    total: input.total,
    passed: input.passed,
    failed: input.failed,
    fenced: input.fenced,
    results: JSON.stringify(input.rows)
  });
  const record = asRecord(response);
  const data = asRecord(record.data);
  const id = (data.itemId ?? record.itemId) as string | undefined;
  return id ? String(id) : undefined;
}

export async function listAuditRuns(pageSize = 100): Promise<AuditRunSummary[]> {
  // Newest first from the gateway itself, so page 1 always holds the recent
  // runs even once the collection grows past one page; the client-side sort
  // below stays as a final guarantee for whatever order comes back.
  const response = await listCollection.list({ pageNo: 1, pageSize, sort: { startedAt: -1 } });
  return normalizeList(response)
    .map(toSummary)
    .filter((run) => run.itemId)
    .sort(byStartedAtDesc);
}

export async function getAuditRun(itemId: string): Promise<AuditRunDetail> {
  const response = await detailCollection.get(itemId);
  // The gateway wraps a single get exactly like the list:
  // { data: { getAuditRuns: { items: [record] } } } — unwrap it the same way.
  const record = asRecord(response);
  const data = asRecord(record.data);
  const carrier = Object.values(data).find(
    (entry) => entry !== null && typeof entry === "object" && Array.isArray(asRecord(entry).items)
  );
  const items = (asRecord(carrier).items ?? []) as AuditRunRecord[];
  const match = items.find((entry) => (entry.itemId ?? entry.ItemId) === itemId) ?? items[0];
  if (!match) throw new Error("Run not found.");
  return {
    ...toSummary({ ...match, itemId: match.itemId ?? match.ItemId ?? itemId }),
    rows: decodeRows(match.results)
  };
}

export async function deleteAuditRun(itemId: string): Promise<void> {
  await detailCollection.delete(itemId);
}

// Tolerant decode: a malformed or truncated blob yields an empty history
// instead of breaking the detail view.
export function decodeRows(blob: unknown): AuditResultRow[] {
  if (typeof blob !== "string" || blob.length === 0) return [];
  try {
    const parsed: unknown = JSON.parse(blob);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is AuditResultRow =>
        Array.isArray(entry) &&
        entry.length >= 4 &&
        typeof entry[0] === "string" &&
        typeof entry[1] === "string" &&
        typeof entry[2] === "number" &&
        typeof entry[3] === "number"
    );
  } catch {
    return [];
  }
}
