import { ChevronDown, ChevronLeft, ChevronRight, Clipboard, ClipboardCheck, Eye, History, RotateCcw, Search, Trash2, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ActionButton } from "../../shared/ui/ActionButton";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { Modal } from "../../shared/ui/Modal";
import { PageHeader } from "../../shared/ui/PageHeader";
import { deleteAuditRun, getAuditRun, listAuditRuns } from "./auditHistoryApi";
import type { AuditRunDetail, AuditRunSummary } from "./auditHistoryApi";
import { buildCallCurl } from "../api-audit/curlBuilder";

function formatWhen(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso || "—" : date.toLocaleString();
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "—";
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`;
}

// httpStatus 0 = no response (transport error / timeout) — rendered as the
// neutral "—", not as a 2xx/4xx class.
function RowBadge({ code }: { code: number }) {
  if (!code) return <span className="audit-status-pill audit-status-idle">—</span>;
  const cls = code < 300 ? "2xx" : code < 400 ? "3xx" : code < 500 ? "4xx" : "5xx";
  return <span className={`audit-status-pill audit-code-${cls}`}>{code}</span>;
}

const DETAIL_PAGE_SIZE = 50;
// Actual codes produced by the run ("c200", "c500"), not response classes.
type StatusFilter = "all" | "none" | `c${number}`;

export function AuditHistoryPage() {
  const queryClient = useQueryClient();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AuditRunSummary | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const runsQuery = useQuery({ queryKey: ["audit-history"], queryFn: () => listAuditRuns() });
  const runs = useMemo(() => runsQuery.data ?? [], [runsQuery.data]);

  const removeRun = useMutation({
    mutationFn: (itemId: string) => deleteAuditRun(itemId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["audit-history"] })
  });

  const detailQuery = useQuery({
    queryKey: ["audit-history", detailId],
    queryFn: () => getAuditRun(detailId ?? ""),
    enabled: Boolean(detailId)
  });

  async function clearAll() {
    setClearing(true);
    let removed = 0;
    try {
      for (const run of runs) {
        if (!run.itemId) continue;
        await deleteAuditRun(run.itemId);
        removed += 1;
      }
      toast.success(`Deleted ${removed} saved run${removed === 1 ? "" : "s"}.`);
      await queryClient.invalidateQueries({ queryKey: ["audit-history"] });
    } catch {
      toast.error(`Deleted ${removed} run${removed === 1 ? "" : "s"}, then stopped — check the console and retry.`);
      await queryClient.invalidateQueries({ queryKey: ["audit-history"] });
    } finally {
      setClearing(false);
      setConfirmClear(false);
    }
  }

  return (
    <section>
      <PageHeader
        title="Audit History"
        subtitle="Every finished audit run is saved here as a Data record — statuses, durations, and failures of each probed call, so runs can be compared over time."
        actions={
          <div className="row-actions">
            <ActionButton
              variant="icon"
              onClick={() => runsQuery.refetch()}
              icon={<RotateCcw size={16} className={runsQuery.isFetching ? "animate-spin" : undefined} />}
              title="Refresh"
            />
            <ActionButton
              variant="icon"
              disabled={runs.length === 0 || clearing}
              onClick={() => setConfirmClear(true)}
              icon={<Trash2 size={16} />}
              title="Delete all saved runs"
            />
          </div>
        }
      />

      {runsQuery.isError ? (
        <div className="alert alert-error" role="alert">
          Could not load saved runs: {runsQuery.error instanceof Error ? runsQuery.error.message : "unknown error"}
        </div>
      ) : null}

      {runsQuery.isError ? null : runsQuery.isPending ? (
        <p className="muted">Loading saved runs…</p>
      ) : runs.length === 0 ? (
        <div className="empty-state">
          <History size={28} />
          <p>No saved runs yet. Open the API Audit page and press "Run all" — every finished run lands here automatically.</p>
        </div>
      ) : (
        <div className="audit-table">
          <div className="history-head" role="row">
            <span role="columnheader">Started</span>
            <span role="columnheader">Probed</span>
            <span role="columnheader">Passed</span>
            <span role="columnheader">Failed</span>
            <span role="columnheader">Fenced</span>
            <span role="columnheader">Duration</span>
            <span role="columnheader">Flags</span>
            <span role="columnheader">Actions</span>
          </div>
          {runs.map((run) => (
            <div key={run.itemId} className="history-row" role="row">
              <span role="cell" className="mono" title={run.startedAt}>{formatWhen(run.startedAt)}</span>
              <span role="cell" className="mono">{run.total}</span>
              <span role="cell"><span className="audit-status-pill audit-code-2xx">{run.passed}</span></span>
              <span role="cell"><span className={`audit-status-pill ${run.failed > 0 ? "audit-code-4xx" : "audit-status-idle"}`}>{run.failed}</span></span>
              <span role="cell" className="mono">{run.fenced}</span>
              <span role="cell" className="mono">{formatDuration(run.durationMs)}</span>
              <span role="cell" className="history-flags">
                {run.cancelled ? <span className="chip">cancelled</span> : null}
                {run.writeCallsIncluded ? <span className="chip audit-write-chip">write</span> : null}
                {!run.cancelled && !run.writeCallsIncluded ? <span className="muted">—</span> : null}
              </span>
              <span role="cell" className="audit-row-actions" style={{ justifyContent: "flex-start" }}>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setDetailId(run.itemId)}
                  title="View run detail"
                  aria-label={`View run ${formatWhen(run.startedAt)}`}
                >
                  <Eye size={14} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  disabled={removeRun.isPending}
                  onClick={() => setConfirmDelete(run)}
                  title="Delete this run"
                  aria-label={`Delete run ${formatWhen(run.startedAt)}`}
                >
                  <Trash2 size={14} />
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      <RunDetailModal
        detailId={detailId}
        detail={detailQuery.data}
        loading={detailQuery.isPending}
        error={detailQuery.error instanceof Error ? detailQuery.error : null}
        onClose={() => setDetailId(null)}
      />

      {confirmDelete ? (
        <ConfirmDialog
          danger
          title="Delete saved run"
          confirmLabel="Delete"
          message={`Delete the run saved ${formatWhen(confirmDelete.startedAt)}? Its per-call results are gone for good.`}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const itemId = confirmDelete.itemId;
            setConfirmDelete(null);
            if (itemId) removeRun.mutate(itemId);
          }}
        />
      ) : null}

      {confirmClear ? (
        <ConfirmDialog
          danger
          title="Delete all saved runs"
          confirmLabel={`Delete ${runs.length}`}
          message={`Delete every saved audit run (${runs.length})? This cannot be undone.`}
          onCancel={() => setConfirmClear(false)}
          onConfirm={clearAll}
        />
      ) : null}
    </section>
  );
}

function RunDetailModal({
  detailId,
  detail,
  loading,
  error,
  onClose
}: {
  detailId: string | null;
  detail?: AuditRunDetail;
  loading: boolean;
  error: Error | null;
  onClose: () => void;
}) {
  const [textFilter, setTextFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const [copied, setCopied] = useState(false);
  const [copiedCurlKey, setCopiedCurlKey] = useState<string | null>(null);

  async function copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCurlKey(key);
      window.setTimeout(() => setCopiedCurlKey((current) => (current === key ? null : current)), 1500);
    } catch {
      toast.error("Clipboard copy failed in this browser.");
    }
  }

  const rows = detail?.rows ?? [];
  const detailCodes = useMemo(() => {
    const set = new Set<number>();
    for (const row of rows) {
      const code = row[2];
      if (code) set.add(code);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [rows]);
  const filtered = useMemo(() => {
    const needle = textFilter.trim().toLowerCase();
    return rows.filter((row) => {
      const [method, endpoint, code, , failure] = row;
      if (statusFilter !== "all") {
        if (statusFilter === "none") {
          if (code !== 0) return false;
        } else if (code !== Number(statusFilter.slice(1))) return false;
      }
      if (!needle) return true;
      return (
        method.toLowerCase().includes(needle) ||
        endpoint.toLowerCase().includes(needle) ||
        (failure ?? "").toLowerCase().includes(needle)
      );
    });
  }, [rows, statusFilter, textFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / DETAIL_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * DETAIL_PAGE_SIZE, safePage * DETAIL_PAGE_SIZE);

  // All hooks above; the modal only mounts when a run is actually opened.
  if (!detailId) return null;

  async function copySummary() {
    if (!detail) return;
    const lines = detail.rows.map((row) => {
      const [method, endpoint, code, duration, failure] = row;
      const status = code ? String(code) : "no response";
      return `[HTTP ${status}] ${duration}ms ${method} ${endpoint}${failure ? ` :: ${failure}` : ""}`;
    });
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Clipboard copy failed in this browser.");
    }
  }

  return (
    <Modal wide onClose={onClose} title={detail ? `Run · ${formatWhen(detail.startedAt)}` : "Run detail"}>
      {loading ? (
        <p className="muted" style={{ padding: "0 16px 16px" }}>Loading run detail…</p>
      ) : error || !detail ? (
        <p className="muted" style={{ padding: "0 16px 16px" }}>
          {error ? `Could not load this run: ${error.message}` : "This run could not be loaded."}
        </p>
      ) : (
        <div className="audit-modal-body">
          <div className="audit-modal-section">
            <div className="row-actions" style={{ justifyContent: "flex-start", flexWrap: "wrap", gap: 6 }}>
              <span className="audit-status-pill audit-code-2xx">{`${detail.passed} passed`}</span>
              <span className={`audit-status-pill ${detail.failed > 0 ? "audit-code-4xx" : "audit-status-idle"}`}>{`${detail.failed} failed`}</span>
              <span className="audit-status-pill audit-status-idle">{`${detail.total} probed`}</span>
              {detail.fenced > 0 ? <span className="audit-status-pill audit-status-idle">{`${detail.fenced} fenced`}</span> : null}
              {detail.cancelled ? <span className="chip">cancelled</span> : null}
              {detail.writeCallsIncluded ? <span className="chip audit-write-chip">write</span> : null}
              <span className="chip mono">{formatDuration(detail.durationMs)}</span>
            </div>
          </div>
          <div className="audit-modal-section">
            <div className="audit-toolbar">
              <label className="audit-search">
                <Search size={14} />
                <input
                  type="search"
                  placeholder="Filter by method, endpoint, or error…"
                  value={textFilter}
                  onChange={(event) => {
                    setTextFilter(event.target.value);
                    setPage(1);
                  }}
                />
                {textFilter ? (
                  <button type="button" className="audit-search-clear" aria-label="Clear search" onClick={() => { setTextFilter(""); setPage(1); }}>
                    <X size={12} />
                  </button>
                ) : null}
              </label>
              <div className="audit-filters">
                <div className="audit-select-field">
                  <span className="audit-select-label">Status</span>
                  <select
                    value={statusFilter}
                    onChange={(event) => {
                      setStatusFilter(event.target.value as StatusFilter);
                      setPage(1);
                    }}
                  >
                    <option value="all">All</option>
                    {detailCodes.map((code) => (
                      <option key={code} value={`c${code}`}>
                        {code}
                      </option>
                    ))}
                    <option value="none">No response</option>
                  </select>
                  <ChevronDown size={14} className="audit-select-chevron" />
                </div>
                <button type="button" className="link-button" onClick={copySummary}>
                  {copied ? <ClipboardCheck size={13} /> : <Clipboard size={13} />}
                  {copied ? "Copied!" : "Copy all"}
                </button>
              </div>
            </div>
            <div className="history-detail-list">
              {pageRows.length === 0 ? (
                <p className="muted">No rows match the current filters.</p>
              ) : (
                pageRows.map((row, index) => {
                  const [method, endpoint, code, duration, failure] = row;
                  const curlKey = `curl-${safePage}-${index}`;
                  return (
                    <div key={curlKey} className="history-detail-line">
                      <RowBadge code={code} />
                      <span className="mono">{duration}ms</span>
                      <span className="mono history-detail-call" title={`${method} ${endpoint}`}>{`${method} ${endpoint}`}</span>
                      {failure ? <span className="audit-error" title={failure}>{failure}</span> : <span className="muted"> </span>}
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => copyText(buildCallCurl(method, endpoint), curlKey)}
                        title={copiedCurlKey === curlKey ? "Copied!" : "Copy curl"}
                        aria-label={`Copy curl for ${method}`}
                      >
                        {copiedCurlKey === curlKey ? <ClipboardCheck size={13} /> : <Clipboard size={13} />}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
            <div className="audit-paginator" role="navigation" aria-label="Detail pagination">
              <span className="audit-paginator-range">
                {filtered.length === 0 ? "0 rows" : `Showing ${(safePage - 1) * DETAIL_PAGE_SIZE + 1}–${Math.min(filtered.length, safePage * DETAIL_PAGE_SIZE)} of ${filtered.length}`}
              </span>
              <div className="audit-paginator-buttons">
                <button type="button" className="icon-button" disabled={safePage <= 1} onClick={() => setPage(Math.max(1, safePage - 1))} aria-label="Previous page">
                  <ChevronLeft size={14} />
                </button>
                <span className="audit-paginator-range">{`${safePage} / ${totalPages}`}</span>
                <button type="button" className="icon-button" disabled={safePage >= totalPages} onClick={() => setPage(Math.min(totalPages, safePage + 1))} aria-label="Next page">
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
