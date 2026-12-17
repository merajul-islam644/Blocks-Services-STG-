import { Braces, ChevronDown, Clipboard, ClipboardCheck, ChevronLeft, ChevronRight, FileTerminal, FlaskConical, Loader2, MoreVertical, OctagonAlert, Pause, Pencil, Play, Plus, RotateCcw, Search, Trash2, X } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../../shared/ui/dropdown-menu";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { blocksClient, lastHttpStatusSince, markHttpStatusWindow } from "../../lib/blocks/client";
import { saveAuditRun } from "../audit-history/auditHistoryApi";
import type { AuditResultRow } from "../audit-history/auditHistoryApi";
import { ActionButton } from "../../shared/ui/ActionButton";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { Modal } from "../../shared/ui/Modal";
import { PageHeader } from "../../shared/ui/PageHeader";
import { Switch } from "../../shared/ui/Switch";
import type { AuditEntry } from "./auditCatalog";
import { buildCallCurl } from "./curlBuilder";
import { buildCustomEndpoint, CUSTOM_ENDPOINT_VERBS, DUPLICATE_PROBE_EVENT, DUPLICATE_SERVICES_EVENT, DUPLICATE_STORAGE_KEY, DUPLICATE_STORE_EVENT, loadCustomEndpoints, loadDuplicateServices, saveCustomEndpoints, saveDuplicateServices } from "./customEndpoints";

// Duplicate API Audit — an exact copy of the API Audit console with ONE
// difference: the built-in 704-endpoint catalog is left out. The working set
// starts empty and holds ONLY the endpoints added here (persisted under the
// duplicate's own localStorage key, so the two consoles never leak entries
// into each other). Everything else — Run all, the write-calls fence with
// per-row confirmation, filters, pagination, curl copy, payload inspection,
// Add endpoint, cancel, environment proof, Audit History persistence — is
// the same machinery as the original page.

type AuditRow = AuditEntry & {
  status: "idle" | "running" | "done";
  httpStatus?: number;
  durationMs?: number;
  error?: string;
  preview?: string;
  // Set for rows the current run deliberately left alone (mutating calls
  // with the write switch off, or user-paused endpoints). Informational
  // only — the row stays idle.
  skipReason?: "mutating" | "paused";
};

// One probe must never stall the whole matrix: a hung connection holds
// "Run all" open forever otherwise. The loser of the race lands as an
// error row; the underlying fetch keeps going in the background and its
// (late) status still lands in the capture window, which is fine — the
// row already reports the timeout honestly.
const CALL_TIMEOUT_MS = 15000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_resolve, reject) => {
      window.setTimeout(() => reject(new Error(`timeout after ${ms / 1000}s`)), ms);
    })
  ]);
}

// Write probes really change tenant state when they connect (even with an
// empty body — session revoke and MFA disable act on it), so they are
// fenced: out of "Run all" unless the toolbar switch is on, and always
// behind a per-row confirmation. Raw-catalog rows carry the verb in
// `method`; SDK rows have none, so `mutating` is flagged by hand.
function isMutating(entry: AuditEntry): boolean {
  const first = entry.method.split(" ")[0] ?? "";
  return entry.mutating === true || /^(POST|PUT|PATCH|DELETE)$/i.test(first);
}

// Full response bodies are kept (capped) so payloads can be inspected, not
// just the verdict. Inline preview and the payload modal both read from this
// one serialized string.
const PAYLOAD_CAP = 24000;

function summarize(value: unknown): string {
  try {
    const text = JSON.stringify(value, null, 2);
    if (text === undefined) return String(value);
    if (text.length <= PAYLOAD_CAP) return text;
    return `${text.slice(0, PAYLOAD_CAP)}\n… truncated (${text.length.toLocaleString()} → ${PAYLOAD_CAP.toLocaleString()} chars)`;
  } catch {
    return String(value);
  }
}

function payloadLabel(text?: string): string {
  if (!text) return "0 KB";
  return `${(text.length / 1024).toFixed(1)} KB`;
}

// The audit reports the server's actual HTTP status code (via the tracking
// fetch in lib/blocks/client), not a pass/fail judgment — 401 on a
// needs-login endpoint is as informative as 200 on a healthy one.
function statusCodeClass(code: number | undefined): "2xx" | "3xx" | "4xx" | "5xx" | "none" {
  if (code === undefined) return "none";
  if (code < 300) return "2xx";
  if (code < 400) return "3xx";
  if (code < 500) return "4xx";
  return "5xx";
}

// Status filter selects the actual HTTP codes the run has produced
// ("c200", "c500"), plus the structural states — no response-class buckets.
type StatusFilter = "all" | "idle" | "running" | "none" | `c${number}`;
type ServiceFilter = "all" | string;
type PageSize = 5 | 10 | 20 | 50;
const PAGE_SIZE_OPTIONS: PageSize[] = [5, 10, 20, 50];

function describeError(error: unknown): string {
  if (error instanceof Error) {
    const e = error as Error & { status?: number; code?: string };
    const tag = e.status ? `HTTP ${e.status}` : e.code ? e.code : "error";
    return `${tag}: ${e.message}`;
  }
  return String(error);
}

async function runOne(entry: AuditEntry): Promise<AuditRow> {
  const start = performance.now();
  // Bracket the call with a capture window: the status read back is the
  // one THIS call produced, not whatever last matched its display string.
  // Display labels like "POST /data/v4/gateway (graphql)" or templated
  // paths never align with real URLs reliably; seq markers do.
  const marker = markHttpStatusWindow();
  try {
    const result = await withTimeout(entry.run(), CALL_TIMEOUT_MS);
    return {
      ...entry,
      status: "done",
      httpStatus: lastHttpStatusSince(marker),
      durationMs: Math.round(performance.now() - start),
      preview: summarize(result)
    };
  } catch (error) {
    return {
      ...entry,
      status: "done",
      httpStatus: lastHttpStatusSince(marker),
      durationMs: Math.round(performance.now() - start),
      error: describeError(error)
    };
  }
}

// Builds a copyable curl for one catalog entry against this tenant's gateway.
// Swap <your-token> with a real bearer to run it.
async function buildCurl(entry: AuditEntry): Promise<string> {
  return buildCallCurl(entry.method, entry.endpoint, entry.headers, entry.bodyJson);
}

export function DuplicateApiAuditPage() {

  // Working set = user-added endpoints ONLY (the built-in catalog is
  // deliberately absent on this page). Custom entries persist across
  // reloads under the duplicate's own localStorage key.
  const [customEntries, setCustomEntries] = useState<AuditEntry[]>(() => loadCustomEndpoints(DUPLICATE_STORAGE_KEY));
  const allEntries = useMemo(() => [...customEntries], [customEntries]);
  const [rows, setRows] = useState<AuditRow[]>(() =>
    allEntries.map((entry) => ({ ...entry, status: "idle" }))
  );
  const [running, setRunning] = useState(false);
  const [textFilter, setTextFilter] = useState("");
  const [serviceFilter, setServiceFilter] = useState<ServiceFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<PageSize>(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [payloadRow, setPayloadRow] = useState<AuditRow | null>(null);
  // Write probes are fenced: off by default, opt-in here, and even then a
  // single mutating row asks before it fires.
  const [includeMutating, setIncludeMutating] = useState(false);
  const [confirmRow, setConfirmRow] = useState<{ row: AuditRow; index: number } | null>(null);
  // Cancel is a flag, not an abort: the in-flight call finishes (or times
  // out) and the loop stops before starting the next one, so no row is
  // left dangling in "running".
  const cancelRunRef = useRef(false);
  const [addOpen, setAddOpen] = useState(false);
  // Endpoint delete (row ⋮ menu) — asks first, like every destructive
  // control on this page.
  const [deleteRow, setDeleteRow] = useState<{ row: AuditRow; index: number } | null>(null);
  // Endpoint update (row ⋮ menu): the Add form in edit mode, prefilled.
  const [editRow, setEditRow] = useState<{ row: AuditRow; index: number } | null>(null);
  // Service-group registry: user-added names for the endpoint form's
  // Service dropdown. The registry modal manages the list; the services
  // event keeps this state fresh after each save.
  const [serviceRegistry, setServiceRegistry] = useState<string[]>(() => loadDuplicateServices());
  const [servicesOpen, setServicesOpen] = useState(false);

  // The service-group registry lives in localStorage; the services event
  // keeps this page's state fresh when the modal persists a change.
  // Live-sync with the chat assistant's audit_* tools: they mutate the
  // SAME localStorage working set and dispatch events. Store changes
  // reload the rows wholesale (config is cheap to rebuild); probe results
  // repaint only the matching row, preserving everything else.
  useEffect(() => {
    const onServicesChanged = () => setServiceRegistry(loadDuplicateServices());
    const onStoreChanged = () => {
      const loaded = loadCustomEndpoints(DUPLICATE_STORAGE_KEY);
      setCustomEntries(loaded);
      setRows(loaded.map((entry) => ({ ...entry, status: "idle" as const })));
    };
    const onProbeResult = (event: Event) => {
      const detail = (event as CustomEvent<{ method?: string; endpoint?: string; httpStatus?: number; durationMs?: number; error?: string; preview?: string }>).detail;
      if (!detail?.method || !detail.endpoint) return;
      setRows((current) =>
        current.map((row) =>
          row.method === detail.method && row.endpoint === detail.endpoint
            ? { ...row, status: "done" as const, httpStatus: detail.httpStatus, durationMs: detail.durationMs, error: detail.error, preview: detail.preview }
            : row
        )
      );
    };
    window.addEventListener(DUPLICATE_SERVICES_EVENT, onServicesChanged);
    window.addEventListener(DUPLICATE_STORE_EVENT, onStoreChanged);
    window.addEventListener(DUPLICATE_PROBE_EVENT, onProbeResult);
    return () => {
      window.removeEventListener(DUPLICATE_SERVICES_EVENT, onServicesChanged);
      window.removeEventListener(DUPLICATE_STORE_EVENT, onStoreChanged);
      window.removeEventListener(DUPLICATE_PROBE_EVENT, onProbeResult);
    };
  }, []);

  // Append-only by design: rows must stay index-aligned with allEntries,
  // so an added endpoint always goes to the END of both arrays (never
  // while a run is in flight).
  function addCustomEntry(entry: AuditEntry) {
    setCustomEntries((current) => {
      const next = [...current, entry];
      saveCustomEndpoints(next, DUPLICATE_STORAGE_KEY);
      return next;
    });
    setRows((current) => [...current, { ...entry, status: "idle" }]);
    toast.success(`Endpoint added: ${entry.method}`);
  }

  // Removes one endpoint from the working set AND the rows (both stay
  // index-aligned), persists to the duplicate's own storage, and lets the
  // chat assistant's tools see the same state through storage.
  function removeEndpoint(row: AuditRow) {
    const kept = customEntries.filter((entry) => !(entry.method === row.method && entry.endpoint === row.endpoint));
    setCustomEntries(kept);
    saveCustomEndpoints(kept, DUPLICATE_STORAGE_KEY);
    setRows((current) => current.filter((r) => !(r.method === row.method && r.endpoint === row.endpoint)));
    toast.success(`Endpoint deleted: ${row.method}`);
  }

  // Replaces one endpoint IN PLACE (index alignment preserved), so the
  // Update flow never reshuffles the table.
  function updateEntry(originalMethod: string, entry: AuditEntry) {
    const next = customEntries.map((e) => (e.method === originalMethod ? entry : e));
    setCustomEntries(next);
    saveCustomEndpoints(next, DUPLICATE_STORAGE_KEY);
    setRows((current) => current.map((r) => (r.method === originalMethod ? { ...entry, status: "idle" as const } : r)));
    toast.success(`Endpoint updated: ${entry.method}`);
  }

  // Pause/Resume: a paused endpoint is skipped by Run all (manual row runs
  // still allowed), dimmed in the table, and stays in the working set.
  function togglePause(row: AuditRow) {
    const next = customEntries.map((e) => (e.method === row.method ? { ...e, paused: !e.paused } : e));
    setCustomEntries(next);
    saveCustomEndpoints(next, DUPLICATE_STORAGE_KEY);
    setRows((current) => current.map((r) => (r.method === row.method ? { ...r, paused: !r.paused } : r)));
    toast.success(`${row.method} ${!row.paused ? "paused — Run all skips it" : "resumed"}`);
  }

  const services = useMemo(() => {
    const set = new Set(allEntries.map((entry) => entry.service));
    return Array.from(set).sort();
  }, []);

  const mutatingCount = useMemo(() => allEntries.filter(isMutating).length, [allEntries]);

  // Live environment proof for this page: every probe (and every copied
  // curl) goes through blocksClient, whose whole config comes from
  // VITE_BLOCKS_* env — nothing here is hard-coded. The chip shows the
  // host + key tail so it is always visible WHICH environment is hit.
  const envHost = useMemo(() => {
    try {
      return new URL(blocksClient.config.apiUrl).host;
    } catch {
      return blocksClient.config.apiUrl;
    }
  }, []);
  const keyTail = blocksClient.config.xBlocksKey
    ? `…${blocksClient.config.xBlocksKey.slice(-4)}`
    : "—";

  // Actual codes seen so far in this run — the Status filter lists these
  // (sorted) instead of response-class buckets.
  const statusCodes = useMemo(() => {
    const set = new Set<number>();
    for (const row of rows) {
      if (row.status === "done" && row.httpStatus !== undefined) set.add(row.httpStatus);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [rows]);

  const visibleRows = useMemo(() => {
    const needle = textFilter.trim().toLowerCase();
    return rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => {
        if (serviceFilter !== "all" && row.service !== serviceFilter) return false;
        if (statusFilter !== "all") {
          if (statusFilter === "idle" && row.status !== "idle") return false;
          if (statusFilter === "running" && row.status !== "running") return false;
          if (statusFilter === "none") {
            if (row.status !== "done" || row.httpStatus !== undefined) return false;
          } else if (statusFilter.startsWith("c")) {
            const code = Number(statusFilter.slice(1));
            if (row.status !== "done" || row.httpStatus !== code) return false;
          }
        }
        if (!needle) return true;
        return (
          row.method.toLowerCase().includes(needle) ||
          row.endpoint.toLowerCase().includes(needle) ||
          row.service.toLowerCase().includes(needle) ||
          (row.error ?? "").toLowerCase().includes(needle)
        );
      });
  }, [rows, serviceFilter, statusFilter, textFilter]);

  /**
   * Pagination is applied AFTER the filter pipeline so it scales with the
   * filtered set, not the full catalog. Resetting back to page 1 happens
   * implicitly whenever filters change (`useMemo` rebuilds the list) --
   * the explicit reset on next render below clamps the cursor in case
   * the user is on a page that no longer exists.
   */
  const totalPages = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const pageEnd = pageStart + pageSize;
  const pageRows = useMemo(
    () => visibleRows.slice(pageStart, pageEnd),
    [visibleRows, pageStart, pageEnd]
  );
  function setPageSizeSafely(next: PageSize) {
    setPageSize(next);
    setCurrentPage(1);
  }

  /**
   * Runs the matrix one call at a time, updating the board as it goes.
   * Mutating rows are seeded with a skip mark and never fired while the
   * write switch is off — they stay idle so the summary counts them as
   * pending rather than pretending they passed. Cancel stops before the
   * next call; the current one finishes (or times out) on its own.
   */
  async function runAll() {
    cancelRunRef.current = false;
    setRunning(true);
    const startedAt = new Date().toISOString();
    const started = performance.now();
    const results: AuditRow[] = allEntries.map((entry) => ({
      ...entry,
      status: "idle" as const,
      skipReason: isMutating(entry) && !includeMutating ? ("mutating" as const) : entry.paused ? ("paused" as const) : undefined
    }));
    setRows(results);
    for (let index = 0; index < results.length; index++) {
      if (cancelRunRef.current) break;
      const row = results[index];
      const entry = allEntries[index];
      if (!row || !entry || row.skipReason) continue;
      results[index] = { ...row, status: "running" };
      setRows([...results]);
      results[index] = await runOne(entry);
      setRows([...results]);
    }
    setRunning(false);
    await recordRun(results, startedAt, performance.now() - started);
  }

  /**
   * Persist a finished run to Audit History as one Data record. Only rows
   * that actually ran are stored individually — fenced and never-reached
   * rows exist as the fenced counter instead. A run cancelled before any
   * call settled is not worth a record, so it is skipped.
   *
   * The save fires at the tail of a burst of requests, and the platform's
   * edge has been observed to drop THAT request without CORS headers
   * (browser surfaces it as "Failed to fetch") while the same call passes
   * seconds later once the burst settles. So: settle briefly, then retry
   * with growing backoff before giving up.
   */
  async function recordRun(results: AuditRow[], startedAt: string, durationMs: number) {
    const probed = results.filter((row) => row.status === "done");
    if (probed.length === 0) return;
    const rows: AuditResultRow[] = probed.map((row) => [
      row.method,
      row.endpoint,
      row.httpStatus ?? 0,
      row.durationMs ?? 0,
      row.error
    ]);
    const passed = probed.filter((row) => row.httpStatus !== undefined && row.httpStatus < 300).length;
    const payload = {
      startedAt,
      writeCallsIncluded: includeMutating,
      cancelled: cancelRunRef.current,
      durationMs,
      total: probed.length,
      passed,
      failed: probed.length - passed,
      fenced: results.filter((row) => row.skipReason === "mutating").length,
      rows
    };
    const retryDelaysMs = [1500, 4000, 8000];
    let lastError: unknown;
    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
      if (attempt > 0) {
        const delay = retryDelaysMs[attempt - 1] ?? 8000;
        console.warn(`Audit history save failed, retry ${attempt}/${retryDelaysMs.length} in ${delay}ms`);
        await new Promise((resolve) => window.setTimeout(resolve, delay));
      }
      try {
        await saveAuditRun(payload);
        toast.success(`Run saved to history (${probed.length} calls).`);
        return;
      } catch (error) {
        lastError = error;
      }
    }
    console.error("Audit history save failed after retries:", lastError);
    toast.error(`Run finished, but history save failed: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
  }

  // Mutating rows never run straight from the table — they ask first, even
  // with the write switch on. Everything else runs immediately.
  function requestRowRun(row: AuditRow, index: number) {
    if (isMutating(row)) {
      setConfirmRow({ row, index });
      return;
    }
    void runOneRow(index);
  }

  async function runOneRow(index: number) {
    const entry = allEntries[index];
    if (!entry) return;
    setRows((current) => current.map((row, i) => (i === index ? { ...row, status: "running" as const } : row)));
    const result = await runOne(entry);
    setRows((current) => current.map((row, i) => (i === index ? result : row)));
  }

  function reset() {
    setRows(allEntries.map((entry) => ({ ...entry, status: "idle" })));
  }

  function clearFilters() {
    setTextFilter("");
    setServiceFilter("all");
    setStatusFilter("all");
    setCurrentPage(1);
  }

  async function copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 1500);
    } catch {
      // Older browsers / restricted contexts: best-effort fallback that keeps
      // the rest of the audit UI usable.
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand("copy");
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 1500);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  }

  // Simple verdict counting: a completed call with a 2xx response is passed,
  // any other completed outcome (4xx/5xx/transport error) is failed.
  const passed = rows.filter((r) => r.status === "done" && r.httpStatus !== undefined && r.httpStatus < 300).length;
  const failed = rows.filter((r) => r.status === "done" && (r.httpStatus === undefined || r.httpStatus >= 300)).length;
  const runningCount = rows.filter((r) => r.status === "running").length;
  const pending = rows.length - passed - failed - runningCount;
  const total = rows.length;
  const visibleCount = visibleRows.length;
  const hasFilters = textFilter !== "" || serviceFilter !== "all" || statusFilter !== "all";
  const firstVisible = visibleCount === 0 ? 0 : pageStart + 1;
  const lastVisible = Math.min(visibleCount, pageEnd);
  const pageWindowStart = Math.max(1, safePage - 2);
  const pageWindowEnd = Math.min(totalPages, pageWindowStart + 4);
  const pageNumbers: number[] = [];
  for (let n = pageWindowStart; n <= pageWindowEnd; n++) pageNumbers.push(n);

  return (
    <section>
      <PageHeader
        title="Duplicate API Audit"
        subtitle={`The API Audit console without the built-in catalog — ${total} endpoints in this working set (${pageSize} per page), all added here. ${mutatingCount} write probes are fenced behind the Write calls switch.`}
      />

      <div className="audit-summary">
        <div className="audit-summary-pills">
          <span className="audit-pill audit-pill-pass">{`${passed} passed`}</span>
          <span className="audit-pill audit-pill-fail">{`${failed} failed`}</span>
          <span className="audit-pill audit-pill-idle">{`${pending} pending`}</span>
          <span className="audit-pill audit-pill-total">{`${total} total`}</span>
          {!includeMutating ? (
            <span className="audit-pill audit-pill-filter" title="POST/PUT/PATCH/DELETE probes only run when the Write calls switch is on">
              {`${mutatingCount} write calls fenced`}
            </span>
          ) : null}
          {hasFilters ? (
            <span className="audit-pill audit-pill-filter">
              {`showing ${visibleCount} of ${total}`}
            </span>
          ) : null}
        </div>
        <div className="row-actions audit-summary-actions">
          <span
            className="chip mono"
            title={`API: ${blocksClient.config.apiUrl}\nTenant key (x-blocks-key): ${blocksClient.config.xBlocksKey}\nBoth come from VITE_BLOCKS_* env — no hard-coded values.`}
          >
            {`${envHost} · key ${keyTail}`}
          </span>
          <div
            className={`audit-write-toggle${includeMutating ? " on" : ""}`}
            title={`Fires the ${mutatingCount} write probes (POST/PUT/PATCH/DELETE) during Run all. Each one still asks before it runs from the table.`}
          >
            <span className="audit-write-toggle-label">Write calls</span>
            <Switch
              checked={includeMutating}
              label="Include mutating calls in Run all"
              onChange={setIncludeMutating}
              disabled={running}
            />
            <span className={`audit-write-toggle-state${includeMutating ? " on" : ""}`}>
              {includeMutating ? "Included" : "Fenced"}
            </span>
          </div>
          <button
            type="button"
            className="audit-add-button"
            disabled={running}
            onClick={() => setAddOpen(true)}
            title="Add a custom endpoint to the working set"
          >
            <Plus size={15} />
            Add endpoint
          </button>
          <button
            type="button"
            className="audit-add-button"
            onClick={() => setServicesOpen(true)}
            title="Add a service group — it appears in the endpoint form's Service dropdown"
          >
            <Plus size={15} />
            Add Service
          </button>
        </div>
      </div>

      <div className="audit-toolbar">
        <label className="audit-search">
          <Search size={14} />
          <input
            type="search"
            placeholder="Filter by method, endpoint, service, or error…"
            value={textFilter}
            onChange={(event) => {
              setTextFilter(event.target.value);
              setCurrentPage(1);
            }}
          />
          {textFilter ? (
            <button
              type="button"
              className="audit-search-clear"
              aria-label="Clear search"
              onClick={() => {
                setTextFilter("");
                setCurrentPage(1);
              }}
            >
              <X size={12} />
            </button>
          ) : null}
        </label>

        <div className="audit-filters">
          <div className="audit-select-field">
            <span className="audit-select-label">Service</span>
            <select
              value={serviceFilter}
              onChange={(event) => {
                setServiceFilter(event.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="all">All ({total})</option>
              {services.map((svc) => (
                <option key={svc} value={svc}>
                  {svc}
                </option>
              ))}
            </select>
            <ChevronDown size={14} className="audit-select-chevron" />
          </div>

          <div className="audit-select-field">
            <span className="audit-select-label">Status</span>
            <select
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as StatusFilter);
                setCurrentPage(1);
              }}
            >
              <option value="all">All</option>
              <option value="idle">Idle</option>
              <option value="running">Running</option>
              {statusCodes.map((code) => (
                <option key={code} value={`c${code}`}>
                  {code}
                </option>
              ))}
              <option value="none">No response</option>
            </select>
            <ChevronDown size={14} className="audit-select-chevron" />
          </div>

          <div className="audit-select-field">
            <span className="audit-select-label">Rows / page</span>
            <select
              value={pageSize}
              onChange={(event) => setPageSizeSafely(Number(event.target.value) as PageSize)}
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <ChevronDown size={14} className="audit-select-chevron" />
          </div>

          {hasFilters ? (
            <button type="button" className="link-button" onClick={clearFilters}>
              Clear filters
            </button>
          ) : null}

          <div className="row-actions audit-run-actions">
            {running ? (
              <ActionButton variant="primary" onClick={() => { cancelRunRef.current = true; }} icon={<OctagonAlert size={16} />}>
                Cancel
              </ActionButton>
            ) : (
              <ActionButton variant="primary" onClick={runAll} icon={<Play size={16} />}>
                Run all
              </ActionButton>
            )}
            <ActionButton
              variant="icon"
              disabled={running}
              onClick={reset}
              icon={<RotateCcw size={16} />}
              title="Reset"
            />
          </div>
        </div>
      </div>

      <div className="audit-table" role="table">
        <div className="audit-head" role="row">
          <span role="columnheader">Service</span>
          <span role="columnheader">Call</span>
          <span role="columnheader">Endpoint</span>
          <span role="columnheader">Status</span>
          <span role="columnheader">Payload</span>
          <span role="columnheader">Size</span>
          <span role="columnheader">Time</span>
          <span role="columnheader">Curl</span>
          <span role="columnheader">Run</span>
          <span role="columnheader">Actions</span>
        </div>
        {visibleRows.length === 0 ? (
          <div className="audit-empty" role="row">
            {total === 0
              ? "No endpoints yet — add one with “Add endpoint”. The built-in catalog only lives on the API Audit page."
              : "No rows match the current filters."}
          </div>
        ) : null}
        {pageRows.map(({ row, index }) => {
          const rowKey = `${row.service}-${row.method}-${index}`;
          const mutating = isMutating(row);
          const fenced = mutating && row.status === "idle";
          return (
            <div
              key={rowKey}
              className={`audit-row audit-row-${row.status}${fenced ? " audit-row-fenced" : ""}${row.paused ? " audit-row-paused" : ""}`}
              role="row"
            >
              <span role="cell" className="mono" title={row.service}>{row.service}</span>
              <span role="cell" className="mono" title={mutating ? `${row.method} — writes tenant state` : row.method}>
                {row.method}
                {mutating ? <span className="chip audit-write-chip">write</span> : null}
                {row.paused ? <span className="chip audit-paused-chip">paused</span> : null}
              </span>
              <span role="cell" className="mono audit-endpoint" title={row.endpoint}>{row.endpoint}</span>
              <span role="cell" className="audit-status">
                <StatusCodeBadge code={row.httpStatus} status={row.status} authRequired={row.requiresAuth} />
                {row.error ? <small className="audit-error">{row.error}</small> : null}
              </span>
              <span role="cell" className="mono">
                {row.preview ? (
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setPayloadRow(row)}
                    title="View response payload"
                    aria-label={`Payload ${row.method}`}
                  >
                    <Braces size={14} />
                  </button>
                ) : (
                  <span className="muted">—</span>
                )}
              </span>
              <span role="cell" className="mono">{row.preview ? payloadLabel(row.preview) : "—"}</span>
              <span role="cell" className="mono">{row.durationMs !== undefined ? `${row.durationMs} ms` : "—"}</span>
              <span role="cell" className="audit-row-actions" style={{ justifyContent: "flex-start" }}>
                <button
                  type="button"
                  className="icon-button"
                  onClick={async () => copyText(await buildCurl(row), `${rowKey}-curl`)}
                  title={copiedKey === `${rowKey}-curl` ? "Copied!" : "Copy curl"}
                  aria-label={`Copy curl for ${row.method}`}
                >
                  {copiedKey === `${rowKey}-curl` ? <ClipboardCheck size={14} /> : <FileTerminal size={14} />}
                </button>
              </span>
              <span role="cell" className="audit-row-actions">
                <button
                  type="button"
                  className="icon-button"
                  disabled={running || row.status === "running"}
                  onClick={() => requestRowRun(row, index)}
                  title={mutating ? "Run this call — it writes tenant state, so it asks first" : "Run this call"}
                  aria-label={`Run ${row.method}`}
                >
                  <Play size={14} />
                </button>
              </span>
              <span role="cell" className="audit-row-actions">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="icon-button"
                      title="Row actions"
                      aria-label={`Actions for ${row.method}`}
                    >
                      <MoreVertical size={14} />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setEditRow({ row, index })}>
                      <Pencil size={14} />
                      Update
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => togglePause(row)}>
                      {row.paused ? <Play size={14} /> : <Pause size={14} />}
                      {row.paused ? "Resume" : "Pause"}
                    </DropdownMenuItem>
                    <DropdownMenuItem destructive onSelect={() => setDeleteRow({ row, index })}>
                      <Trash2 size={14} />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </span>
            </div>
          );
        })}
      </div>

      <div className="audit-paginator" role="navigation" aria-label="Pagination">
        <span className="audit-paginator-range">
          {visibleCount === 0
            ? "0 rows"
            : `Showing ${firstVisible}–${lastVisible} of ${visibleCount}`}
        </span>
        <div className="audit-paginator-buttons">
          <button
            type="button"
            className="icon-button"
            disabled={safePage <= 1}
            onClick={() => setCurrentPage(Math.max(1, safePage - 1))}
            aria-label="Previous page"
            title="Previous page"
          >
            <ChevronLeft size={14} />
          </button>
          {pageWindowStart > 1 ? (
            <>
              <button
                type="button"
                className="audit-page-button"
                onClick={() => setCurrentPage(1)}
                title="Go to page 1"
              >
                1
              </button>
              {pageWindowStart > 2 ? <span className="audit-page-ellipsis">…</span> : null}
            </>
          ) : null}
          {pageNumbers.map((page) => (
            <button
              key={page}
              type="button"
              className={`audit-page-button ${page === safePage ? "audit-page-button-active" : ""}`}
              onClick={() => setCurrentPage(page)}
              aria-current={page === safePage ? "page" : undefined}
              title={`Go to page ${page}`}
            >
              {page}
            </button>
          ))}
          {pageWindowEnd < totalPages ? (
            <>
              {pageWindowEnd < totalPages - 1 ? <span className="audit-page-ellipsis">…</span> : null}
              <button
                type="button"
                className="audit-page-button"
                onClick={() => setCurrentPage(totalPages)}
                title={`Go to page ${totalPages}`}
              >
                {totalPages}
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="icon-button"
            disabled={safePage >= totalPages}
            onClick={() => setCurrentPage(Math.min(totalPages, safePage + 1))}
            aria-label="Next page"
            title="Next page"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {confirmRow ? (
        <ConfirmDialog
          danger
          title="Run mutating call"
          confirmLabel="Run it"
          message={`"${confirmRow.row.method}" really changes tenant state when it fires — it is not a reachability probe. Run this one call now?`}
          onCancel={() => setConfirmRow(null)}
          onConfirm={() => {
            const index = confirmRow.index;
            setConfirmRow(null);
            void runOneRow(index);
          }}
        />
      ) : null}

      {deleteRow ? (
        <ConfirmDialog
          danger
          title="Delete endpoint"
          confirmLabel="Delete"
          message={`Remove "${deleteRow.row.method}" from this working set? This cannot be undone (Audit History records are not touched).`}
          onCancel={() => setDeleteRow(null)}
          onConfirm={() => {
            const target = deleteRow.row;
            setDeleteRow(null);
            removeEndpoint(target);
          }}
        />
      ) : null}

      {payloadRow ? (
        <Modal onClose={() => setPayloadRow(null)} title={`${payloadRow.service} · ${payloadRow.method}`}>
          <div className="audit-modal-body">
            <div className="audit-modal-section">
              <span className="audit-modal-label">Status</span>
              <div className="row-actions" style={{ justifyContent: "flex-start" }}>
                <StatusCodeBadge code={payloadRow.httpStatus} status={payloadRow.status} authRequired={payloadRow.requiresAuth} />
                {payloadRow.durationMs !== undefined ? <span className="chip mono">{`${payloadRow.durationMs} ms`}</span> : null}
                <span className="muted" style={{ fontSize: 12 }}>{payloadRow.endpoint}</span>
              </div>
            </div>
            <div className="audit-modal-section">
              <div className="audit-modal-label-row">
                <span className="audit-modal-label">{`Payload · ${payloadLabel(payloadRow.preview)}`}</span>
                <ActionButton
                  variant="icon"
                  onClick={() => copyText(payloadRow.preview ?? "", "modal-payload")}
                  icon={copiedKey === "modal-payload" ? <ClipboardCheck size={16} /> : <Clipboard size={16} />}
                  title={copiedKey === "modal-payload" ? "Copied!" : "Copy payload"}
                />
              </div>
              <pre className="audit-modal-pre">{payloadRow.preview}</pre>
            </div>
          </div>
        </Modal>
      ) : null}

      {addOpen || editRow ? (
        <AddEndpointModal
          existing={allEntries}
          busy={running}
          editing={editRow?.row}
          services={serviceRegistry}
          onAdd={addCustomEntry}
          onUpdate={(originalMethod, entry) => updateEntry(originalMethod, entry)}
          onClose={() => {
            setAddOpen(false);
            setEditRow(null);
          }}
        />
      ) : null}

      {servicesOpen ? <ServicesModal services={serviceRegistry} onClose={() => setServicesOpen(false)} /> : null}
    </section>
  );
}

// Add/update-endpoint form: appends a user-defined probe to the working
// set, or — with `editing` — reopens prefilled for an existing entry and
// replaces it in place (validation, duplicate check excluding itself,
// persistence under the duplicate's own key, verb-based fencing).
function AddEndpointModal({
  existing,
  busy,
  editing,
  services,
  onAdd,
  onUpdate,
  onClose
}: {
  existing: AuditEntry[];
  busy: boolean;
  editing?: AuditEntry;
  services: string[];
  onAdd: (entry: AuditEntry) => void;
  onUpdate: (originalMethod: string, entry: AuditEntry) => void;
  onClose: () => void;
}) {
  const [verb, setVerb] = useState<string>(() => editing?.method.split(" ")[0] ?? "GET");
  const [path, setPath] = useState<string>(() => editing?.endpoint ?? "");
  const [service, setService] = useState<string>(() => editing?.service || services[0] || "custom");
  const [requiresAuth, setRequiresAuth] = useState<boolean>(() => editing?.requiresAuth ?? true);
  const [headerRows, setHeaderRows] = useState<{ key: string; value: string }[]>(() =>
    editing?.headers?.some((h) => h.key) ? editing.headers.map((h) => ({ ...h })) : [{ key: "", value: "" }]
  );
  const [bodyText, setBodyText] = useState<string>(() => editing?.bodyJson ?? "");
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    label: string;
    code?: number;
    durationMs: number;
    preview?: string;
    error?: string;
  } | null>(null);
  const sendsBody = ["POST", "PUT", "PATCH"].includes(verb);

  // Service dropdown options: the registry first, then the edited entry's
  // current service if it is not registered (so the visible value stays
  // selectable), then the always-available "custom" fallback.
  const serviceOptions = useMemo(() => {
    const list = [...services];
    if (editing?.service && !list.includes(editing.service)) list.unshift(editing.service);
    if (!list.includes("custom")) list.push("custom");
    return list;
  }, [services, editing]);

  function setHeaderRow(index: number, patch: Partial<{ key: string; value: string }>) {
    setHeaderRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    setError(null);
    setTestResult(null);
  }

  // One validation path for both Add and Test — the tested call is exactly
  // the call that would be added.
  function validateAndBuild(): { entry: AuditEntry } | { error: string } {
    const trimmed = path.trim();
    if (!trimmed) return { error: "Path is required." };
    if (!trimmed.startsWith("/")) return { error: "Path must start with '/' (e.g. /iam/v4/example/resource)." };
    if (/\s/.test(trimmed)) return { error: "Path cannot contain spaces." };
    // Fully-empty rows vanish silently; a row with a value but no key is
    // a mistake worth reporting, as is a duplicate key.
    const cleanedHeaders = headerRows
      .map((row) => ({ key: row.key.trim(), value: row.value.trim() }))
      .filter((row) => row.key.length > 0 || row.value.length > 0);
    if (cleanedHeaders.some((row) => row.key.length === 0)) {
      return { error: "A header row has a value but no key." };
    }
    const keys = cleanedHeaders.map((row) => row.key.toLowerCase());
    if (new Set(keys).size !== keys.length) {
      return { error: "Duplicate header key." };
    }
    const trimmedBody = bodyText.trim();
    if (sendsBody && trimmedBody) {
      try {
        JSON.parse(trimmedBody);
      } catch {
        return { error: "Body must be valid JSON." };
      }
    }
    const method = `${verb} ${trimmed}`;
    // In edit mode the entry being edited does not count as a duplicate of
    // itself; everything else still does.
    const others = editing ? existing.filter((entry) => entry.method !== editing.method) : existing;
    if (others.some((entry) => entry.method.toLowerCase() === method.toLowerCase())) {
      return { error: "This endpoint is already in the list." };
    }
    return {
      entry: buildCustomEndpoint({
        verb,
        path: trimmed,
        service: service.trim() || "custom",
        requiresAuth,
        headers: cleanedHeaders,
        bodyJson: sendsBody ? trimmedBody : "",
        accessToken: token.trim() || undefined,
        ...(editing?.paused ? { paused: true } : {})
      })
    };
  }

  function clearStaleResult() {
    setError(null);
    setTestResult(null);
  }

  function submit() {
    const outcome = validateAndBuild();
    if ("error" in outcome) {
      setError(outcome.error);
      return;
    }
    if (editing) onUpdate(editing.method, outcome.entry);
    else onAdd(outcome.entry);
    onClose();
  }

  // Fires the would-be endpoint once and shows the real status, duration,
  // and response body — nothing is added to the working set.
  async function runTest() {
    const outcome = validateAndBuild();
    if ("error" in outcome) {
      setError(outcome.error);
      return;
    }
    setTesting(true);
    setTestResult(null);
    const marker = markHttpStatusWindow();
    const started = performance.now();
    try {
      const result = await withTimeout(outcome.entry.run(), CALL_TIMEOUT_MS);
      setTestResult({
        label: outcome.entry.method,
        code: lastHttpStatusSince(marker),
        durationMs: Math.round(performance.now() - started),
        preview: summarize(result)
      });
    } catch (err) {
      setTestResult({
        label: outcome.entry.method,
        code: lastHttpStatusSince(marker),
        durationMs: Math.round(performance.now() - started),
        error: describeError(err)
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <Modal onClose={onClose} title={editing ? "Update endpoint" : "Add endpoint"}>
      <div className="audit-modal-body">
        <div className="audit-form-row">
          <label htmlFor="add-endpoint-verb">Method</label>
          <div className="audit-select-field">
            <select
              id="add-endpoint-verb"
              value={verb}
              onChange={(event) => {
                setVerb(event.target.value);
                clearStaleResult();
              }}
            >
              {CUSTOM_ENDPOINT_VERBS.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
            <ChevronDown size={14} className="audit-select-chevron" />
          </div>
        </div>
        <div className="audit-form-row">
          <label htmlFor="add-endpoint-path">Gateway path</label>
          <input
            id="add-endpoint-path"
            className="audit-input"
            value={path}
            placeholder="/iam/v4/example/resource"
            onChange={(event) => {
              setPath(event.target.value);
              clearStaleResult();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") submit();
            }}
          />
        </div>
        <div className="audit-form-row">
          <label htmlFor="add-endpoint-service">Service group</label>
          <div className="audit-select-field">
            <select
              id="add-endpoint-service"
              value={service}
              onChange={(event) => {
                setService(event.target.value);
                clearStaleResult();
              }}
            >
              {serviceOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <ChevronDown size={14} className="audit-select-chevron" />
          </div>
          <span className="muted" style={{ fontSize: 12 }}>Add more from the toolbar's "Add Service".</span>
        </div>
        <div className="audit-form-row">
          <label>Headers (optional)</label>
          <div className="audit-form-headers">
            {headerRows.map((row, index) => (
              <div key={index} className="audit-header-row">
                <input
                  className="audit-input"
                  value={row.key}
                  placeholder="Header name"
                  aria-label={`Header ${index + 1} name`}
                  onChange={(event) => setHeaderRow(index, { key: event.target.value })}
                />
                <input
                  className="audit-input"
                  value={row.value}
                  placeholder="Value"
                  aria-label={`Header ${index + 1} value`}
                  onChange={(event) => setHeaderRow(index, { value: event.target.value })}
                />
                <button
                  type="button"
                  className="icon-button"
                  title="Remove header"
                  aria-label={`Remove header ${index + 1}`}
                  onClick={() =>
                    setHeaderRows((current) =>
                      current.length === 1 ? [{ key: "", value: "" }] : current.filter((_, i) => i !== index)
                    )
                  }
                >
                  <X size={13} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="link-button"
              onClick={() => setHeaderRows((current) => [...current, { key: "", value: "" }])}
            >
              + Add header
            </button>
          </div>
        </div>
        <div className="audit-form-row">
          <label htmlFor="add-endpoint-body">Body (JSON, POST/PUT/PATCH only)</label>
          <textarea
            id="add-endpoint-body"
            className="audit-input audit-body-input"
            value={bodyText}
            placeholder={sendsBody ? '{\n  "example": true\n}' : ""}
            disabled={!sendsBody}
            rows={5}
            onChange={(event) => {
              setBodyText(event.target.value);
              clearStaleResult();
            }}
          />
          {!sendsBody ? <span className="muted" style={{ fontSize: 12 }}>GET/DELETE requests carry no body.</span> : null}
        </div>
        <div className="audit-form-switch">
          <Switch checked={requiresAuth} label="Requires auth" onChange={setRequiresAuth} />
          <span>Requires auth (sends the session token)</span>
        </div>
        <div className="audit-form-row">
          <label htmlFor="add-endpoint-token">Bearer token (optional)</label>
          <input
            id="add-endpoint-token"
            className="audit-input"
            type="password"
            value={token}
            placeholder="Paste a token to override the session"
            onChange={(event) => setToken(event.target.value)}
          />
          <span className="muted" style={{ fontSize: 12 }}>
            {requiresAuth
              ? token.trim()
                ? "This token will be used for this endpoint's calls. Kept in memory only — never saved to storage or to the copied curl."
                : "Empty = the session token is sent."
              : "Requires auth is off — this token will NOT be sent."}
          </span>
        </div>
        {error ? (
          <div className="alert alert-error" role="alert">{error}</div>
        ) : null}
        {testResult ? (
          <div className="audit-test-result">
            <div className="row-actions" style={{ justifyContent: "flex-start" }}>
              <StatusCodeBadge code={testResult.code} status="done" authRequired={requiresAuth} />
              <span className="chip mono">{`${testResult.durationMs} ms`}</span>
              <span className="muted mono" style={{ fontSize: 12 }}>{`tested ${testResult.label}`}</span>
              {testResult.error ? <span className="audit-error">{testResult.error}</span> : null}
            </div>
            {testResult.preview ? <pre className="audit-modal-pre">{testResult.preview}</pre> : null}
          </div>
        ) : null}
        <div className="modal-actions audit-modal-actions">
          <button
            type="button"
            className="audit-test-button"
            onClick={runTest}
            disabled={testing || busy}
          >
            {testing ? <Loader2 size={14} className="animate-spin" /> : <FlaskConical size={14} />}
            {testing ? "Testing…" : "Test connection"}
          </button>
          <button className="icon-button" onClick={onClose}>Cancel</button>
          <button className="primary-button" onClick={submit} disabled={busy || testing}>{editing ? "Save changes" : "Add endpoint"}</button>
        </div>
      </div>
    </Modal>
  );
}

// Shows the server's actual HTTP status code — the audit's whole point. Color
// by response class: 2xx green, 3xx neutral, 4xx amber, 5xx red. Payloads live
// in their own column; this badge is display-only.
function StatusCodeBadge({ code, status, authRequired }: { code: number | undefined; status: AuditRow["status"]; authRequired: boolean }) {
  if (status === "running") return <span className="audit-status-pill audit-status-running">…</span>;
  if (status === "idle") return <span className="audit-status-pill audit-status-idle">idle</span>;
  if (code === undefined) return <span className="audit-status-pill audit-status-idle">?</span>;
  return (
    <span
      className={`audit-status-pill audit-code-${statusCodeClass(code)}`}
      // Only claim "sign in" when it really is a 401 — the requiresAuth
      // flag on generated rows is not reliable enough to explain 403/404s.
      title={code === 401 && authRequired ? "Sign in to call this endpoint." : undefined}
    >
      {code}
    </span>
  );
}

// Service-group registry manager: add names, browse the list, remove the
// ones no longer needed. Every change persists to the duplicate page's own
// storage and dispatches the services event — the toolbar state and the
// endpoint form's dropdown both follow. A removal never edits existing
// endpoints; they simply keep their label.
function ServicesModal({ services, onClose }: { services: string[]; onClose: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  function add() {
    const clean = name.trim();
    if (!clean) return;
    if (services.some((entry) => entry.toLowerCase() === clean.toLowerCase())) {
      setError("This service already exists.");
      return;
    }
    saveDuplicateServices([...services, clean]);
    setName("");
    setError(null);
  }

  function remove(entry: string) {
    saveDuplicateServices(services.filter((service) => service !== entry));
  }

  return (
    <Modal onClose={onClose} title="Service groups">
      <div className="audit-modal-body">
        <div className="audit-form-row">
          <label htmlFor="service-name">Service name</label>
          <div className="row-actions" style={{ justifyContent: "flex-start" }}>
            <input
              id="service-name"
              className="audit-input"
              value={name}
              placeholder="e.g. billing"
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") add();
              }}
            />
            <button type="button" className="audit-add-button" onClick={add}>
              <Plus size={14} />
              Add service
            </button>
          </div>
        </div>
        {error ? (
          <div className="alert alert-error" role="alert">{error}</div>
        ) : null}
        {services.length === 0 ? (
          <p className="muted" style={{ fontSize: 12 }}>
            No service groups yet — added ones appear in the Add/Update endpoint form's Service dropdown.
          </p>
        ) : (
          <div className="audit-form-headers">
            {services.map((entry) => (
              <div key={entry} className="audit-header-row">
                <span className="chip mono">{entry}</span>
                <button
                  type="button"
                  className="icon-button"
                  title={`Remove ${entry}`}
                  aria-label={`Remove service ${entry}`}
                  onClick={() => remove(entry)}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
        <p className="muted" style={{ fontSize: 12 }}>
          Removing a service does not change endpoints that already use it.
        </p>
        <div className="modal-actions">
          <button className="icon-button" onClick={onClose}>Close</button>
        </div>
      </div>
    </Modal>
  );
}
