import { CalendarDays, Clock, Play } from "lucide-react";
import { useState } from "react";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { blocksClient } from "../../lib/blocks/client";
import { describeLogicError } from "../logic/logicApi";
import { useSchedulesLive } from "../logic/useLogic";
import { Alert } from "../../shared/ui/Alert";
import { ActionButton } from "../../shared/ui/ActionButton";
import { EmptyState } from "../../shared/ui/EmptyState";
import { PageHeader } from "../../shared/ui/PageHeader";
import { ResponsePane, type KvRow } from "../../shared/ui/ResponsePane";
import { Skeleton } from "../../shared/ui/Skeleton";
import { StatusPill } from "../../shared/ui/StatusPill";

type LiveSchedule = NonNullable<ReturnType<typeof useSchedulesLive>["data"]>[number];

// Translate the common cron shapes we author into human text (fallback: the
// raw expression).
function humanizeCron(cron?: string): string {
  if (!cron) return "";
  const known: Record<string, string> = {
    "*/5 * * * *": "Every 5 minutes",
    "*/30 * * * *": "Every 30 minutes",
    "0 * * * *": "Every hour",
    "30 8 * * *": "Every day at 08:30",
    "0 2 * * *": "Every day at 02:00",
    "0 4 * * *": "Every day at 04:00",
    "0 6 * * *": "Every day at 06:00",
    "0 7 * * *": "Every day at 07:00",
    "0 9 * * 1": "Mondays at 09:00",
    "0 16 * * 5": "Fridays at 16:00",
    "0 3 1 * *": "1st of the month at 03:00"
  };
  return known[cron] ?? cron;
}

export function SchedulesPage() {
  const { t } = useLocalization();
  const query = useSchedulesLive();
  const schedules = query.data ?? [];

  return (
    <section>
      <PageHeader title={t("schedules.title")} subtitle={t("schedules.subtitle")} />

      {query.isPending ? (
        <div className="panel"><Skeleton className="skeleton-line-lg" /><Skeleton className="skeleton-line" /></div>
      ) : query.isError ? (
        <Alert tone="error">{describeLogicError(query.error, t)}</Alert>
      ) : schedules.length === 0 ? (
        <EmptyState icon={<CalendarDays size={28} />} title={t("schedules.emptyTitle")} description={t("schedules.emptyDesc")} />
      ) : (
        <div className="fn-rows-list" style={{ marginBottom: 18 }}>
          {schedules.map((entry) => (
            <ScheduleCard key={entry.itemId} entry={entry} />
          ))}
        </div>
      )}

      <div className="panel">
        <div className="panel-title"><Clock size={16} /><span>{t("schedules.managedTitle")}</span></div>
        <p className="muted">{t("schedules.managedNote")}</p>
      </div>
    </section>
  );
}

function ScheduleCard({ entry }: { entry: LiveSchedule }) {
  const { t } = useLocalization();
  const [preview, setPreview] = useState<string[] | null>(null);
  const [status, setStatus] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const human = humanizeCron(entry.cron);

  async function previewRuns() {
    if (!entry.cron) return;
    setError(null);
    setPreview(null);
    setBusy(true);
    const startedAt = performance.now();
    try {
      const result = await blocksClient.http.request<{ data?: { occurrencesUtc?: string[] } }>(
        "/logic/v4/Scheduler/PreviewScheduleRuns",
        {
          method: "POST",
          body: { cronExpression: entry.cron, timeZone: entry.timezone || "Asia/Dhaka", count: 3 }
        }
      );
      setPreview(result?.data?.occurrencesUtc ?? []);
      setStatus(`200 OK · ${Math.round(performance.now() - startedAt)} ms`);
    } catch (err) {
      setError(describeLogicError(err, t));
    } finally {
      setBusy(false);
    }
  }

  const previewRows: KvRow[] = (preview ?? []).map((iso, index) => ({
    label: `${t("schedules.runLabel", "Run")} ${index + 1}`,
    value: new Date(iso).toLocaleString(),
    block: false
  }));

  return (
    <div className="fn-row" style={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "var(--radius-sm)", padding: "14px 16px" }}>
      <div className="fn-row-meta">
        <div className="fn-card-head">
          <span className="icon-tile"><CalendarDays size={18} /></span>
          <div className="min-w-0">
            <h2>{entry.name}</h2>
            {entry.description ? <p className="fn-desc">{entry.description}</p> : null}
          </div>
        </div>
        <div className="chips">
          <StatusPill tone={entry.isActive === false ? "neutral" : "good"}>
            {entry.isActive === false ? t("schedules.inactive") : t("schedules.active")}
          </StatusPill>
          {entry.cron ? (
            <span className="chip"><Clock size={12} /> {human}{entry.cron !== human ? ` (${entry.cron})` : ""}{entry.timezone ? ` · ${entry.timezone}` : ""}</span>
          ) : null}
          {entry.method ? <span className="chip mono">{entry.method} {t("schedules.endpoint")}</span> : null}
        </div>
        <div className="fn-card-actions">
          <ActionButton onClick={previewRuns} disabled={busy || !entry.cron} icon={<Play size={16} />}>
            {busy ? t("common.loading", "Loading…") : t("schedules.previewNext", "Preview next 3 runs")}
          </ActionButton>
        </div>
        {error ? <Alert tone="error">{error}</Alert> : null}
      </div>
      <ResponsePane
        status={status || "POST /api/fn/Scheduler/PreviewScheduleRuns"}
        rows={previewRows}
        emptyHint={
          busy
            ? t("common.loading", "Loading…")
            : t("schedules.previewHint", "Preview next 3 runs — the scheduler computes the upcoming fire times for this cron and lists them here.")
        }
      />
    </div>
  );
}
