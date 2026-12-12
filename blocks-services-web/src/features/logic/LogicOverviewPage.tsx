import { CalendarDays } from "lucide-react";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { describeLogicError } from "../logic/logicApi";
import { useFunctionsLive, useProxiesLive, useSchedulesLive, useWorkflowsLive } from "../logic/useLogic";
import { Alert } from "../../shared/ui/Alert";
import { PageHeader } from "../../shared/ui/PageHeader";
import { Skeleton } from "../../shared/ui/Skeleton";
import { StatusPill } from "../../shared/ui/StatusPill";

// Group overview for Logic: what is deployed under this section, live from
// this tenant's /logic/v4 reads (was: build-time inventory snapshot).
export function LogicOverviewPage() {
  const { t } = useLocalization();
  const workflows = useWorkflowsLive();
  const functions = useFunctionsLive();
  const proxies = useProxiesLive();
  const schedules = useSchedulesLive();

  // Each resource renders on its own: one failing read (e.g. functions behind
  // an admin-only list route) never blanks the other three.
  const pending = workflows.isPending || functions.isPending || proxies.isPending || schedules.isPending;
  const workflowItems = workflows.data ?? [];
  const functionItems = functions.data ?? [];
  const proxyItems = proxies.data ?? [];
  const scheduleItems = schedules.data ?? [];

  return (
    <section>
      <PageHeader title={t("logic.overview.title")} subtitle={t("logic.overview.subtitle")} />

      {pending ? (
        <div className="metrics">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="metric"><Skeleton className="skeleton-line" /></div>
          ))}
        </div>
      ) : (
        <>
          <div className="metrics">
            <StatusMetric label={t("nav.workflow")} value={String(workflowItems.length)} good={workflowItems.length > 0} note={workflowItems[0]?.name ?? ""} />
            <StatusMetric label={t("nav.functions")} value={String(functionItems.length)} good={functionItems.length > 0} note={functionItems[0] ? t("functions.deployed") : ""} />
            <StatusMetric label={t("nav.proxy")} value={String(proxyItems.length)} good={proxyItems.length > 0} note={proxyItems[0]?.slug ?? ""} />
            <StatusMetric label={t("nav.schedules")} value={String(scheduleItems.length)} good={scheduleItems.length > 0} note={scheduleItems[0]?.cron ?? ""} />
          </div>

          {functions.isError ? (
            <Alert tone="info">{describeLogicError(functions.error, t)}</Alert>
          ) : null}

          <div className="panel">
            <div className="panel-title"><CalendarDays size={16} /><span>{t("logic.overview.activeTitle")}</span></div>
            <ul className="service-list">
              {workflowItems.map((entry) => (
                <li key={entry.itemId} className="service-row">
                  <span className="service-text">
                    <strong>{entry.name}</strong>
                    {entry.lastUpdatedDate ? <span className="muted">{new Date(entry.lastUpdatedDate).toLocaleString()}</span> : null}
                  </span>
                  <StatusPill tone={entry.isPublished ? "good" : "neutral"}>
                    {entry.isPublished ? t("workflow.published") : t("workflow.draft")}
                  </StatusPill>
                </li>
              ))}
              {workflowItems.length === 0 ? <li className="service-row"><span className="muted">{t("workflow.emptyTitle")}</span></li> : null}
            </ul>
          </div>
        </>
      )}

      <div className="panel">
        <div className="panel-title"><CalendarDays size={16} /><span>{t("workflow.managedTitle")}</span></div>
        <p className="muted">{t("workflow.managedNote")}</p>
      </div>
    </section>
  );
}

function StatusMetric({ label, value, note, good }: { label: string; value: string; note: string; good: boolean }) {
  const { t } = useLocalization();

  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
      <div className="chips">
        <StatusPill tone={good ? "good" : "neutral"}>{good ? t("overview.serviceReady") : t("overview.servicePending")}</StatusPill>
        {note ? <span className="chip">{note}</span> : null}
      </div>
    </div>
  );
}
