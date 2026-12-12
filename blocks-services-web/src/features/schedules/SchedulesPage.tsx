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
        schedules.map((entry) => <ScheduleCard key={entry.itemId} entry={entry} />)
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const human = humanizeCron(entry.cron);

  async function previewRuns() {
    if (!entry.cron) return;
    setError(null);
    setPreview(null);
    setBusy(true);
    try {
      const result = await blocksClient.http.request<{ data?: { occurrencesUtc?: string[] } }>(
        "/logic/v4/Scheduler/PreviewScheduleRuns",
        {
          method: "POST",
          body: { cronExpression: entry.cron, timeZone: entry.timezone || "Asia/Dhaka", count: 3 }
        }
      );
      setPreview(result?.data?.occurrencesUtc ?? []);
    } catch (err) {
      setError(describeLogicError(err, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel">
      <div className="profile-heading" style={{ marginBottom: 8 }}>
        <h3 style={{ margin: 0, fontSize: 18 }}>{entry.name}</h3>
        <span className="chip">{t("schedules.schedulerBadge")}</span>
        <StatusPill tone={entry.isActive === false ? "neutral" : "good"}>
          {entry.isActive === false ? t("schedules.inactive") : t("schedules.active")}
        </StatusPill>
      </div>
      {entry.description ? <p className="muted" style={{ margin: "4px 0 10px" }}>{entry.description}</p> : null}
      <div className="chips" style={{ margin: "10px 0" }}>
        {entry.cron ? <span className="chip"><Clock size={12} /> {human}{entry.cron !== human ? ` (${entry.cron})` : ""}{entry.timezone ? ` · ${entry.timezone}` : ""}</span> : null}
        {entry.method ? <span className="chip mono">{entry.method} {t("schedules.endpoint")}</span> : null}
      </div>
      <div className="calc-actions">
        <ActionButton onClick={previewRuns} disabled={busy || !entry.cron} icon={<Play size={16} />}>
          {busy ? t("common.loading", "Loading…") : t("schedules.previewNext", "Preview next 3 runs")}
        </ActionButton>
      </div>
      {error ? <Alert tone="error">{error}</Alert> : null}
      {preview !== null ? (
        preview.length > 0 ? (
          <div className="chips" style={{ marginTop: 10 }}>
            {preview.map((iso, index) => (
              <span key={index} className="chip"><CalendarDays size={12} /> {new Date(iso).toLocaleString()}</span>
            ))}
          </div>
        ) : (
          <p className="muted" style={{ marginTop: 8 }}>—</p>
        )
      ) : null}
    </div>
  );
}
