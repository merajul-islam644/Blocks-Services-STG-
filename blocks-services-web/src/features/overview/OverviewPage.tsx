import { ArrowLeftRight, Braces, CalendarDays, Database, Folder, Globe, HardDrive, KeyRound, Table2, Users, Workflow } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { blocksConfig } from "../../lib/blocks/config";
import { describeLogicError } from "../logic/logicApi";
import { useFunctionsLive, useProxiesLive, useSchedulesLive, useWorkflowsLive } from "../logic/useLogic";
import { countRecords } from "../records/recordsApi";
import { schemaDescriptors } from "../records/schemaDescriptors";
import { listEntries, listShared } from "../storage/storageApi";
import { useIamQuery } from "../iam/useIam";
import { PageHeader } from "../../shared/ui/PageHeader";
import { Skeleton } from "../../shared/ui/Skeleton";
import { StatusPill } from "../../shared/ui/StatusPill";

type QueryState = { pending: boolean; error: boolean; count?: number };

function toCountState(query: { isPending: boolean; isError: boolean; data: unknown }): QueryState {
  return {
    pending: query.isPending,
    error: query.isError,
    count: typeof query.data === "number" ? query.data : undefined
  };
}

// The deployment host is stable per environment (dbvdod=dev, sbvdod=stg,
// pbvdod=prod) while Vite MODE is not — same logic as the sidebar env chip.
function environmentLabel(): string {
  if (typeof location !== "undefined") {
    if (/^sbvdod[.-]/.test(location.hostname)) return "stg";
    if (/^pbvdod[.-]/.test(location.hostname)) return "prod";
    if (/^dbvdod[.-]/.test(location.hostname)) return "dev";
  }
  const mode = import.meta.env.MODE;
  return mode === "development" ? "dev" : mode === "production" ? "prod" : mode;
}

export function OverviewPage() {
  const { t, languages } = useLocalization();
  const auth = useAuth();

  // Whole-app summary: one panel per group — every section live from this
  // tenant (Logic via /logic/v4 reads, IAM and Data via the gateway).
  const workflowsLive = useWorkflowsLive();
  const functionsLive = useFunctionsLive();
  const proxiesLive = useProxiesLive();
  const schedulesLive = useSchedulesLive();
  // The functionapp list endpoint is admin-gated on the platform (403 for
  // every app session) — don't let it fail the whole Logic group; the other
  // three reads work and the functions row explains its own state.
  const logicError = workflowsLive.error ?? proxiesLive.error ?? schedulesLive.error;
  const users = useIamQuery("users", 1, 1);
  const roles = useIamQuery("roles", 1, 1);
  const permissions = useIamQuery("permissions", 1, 1);
  const checklist = useQuery({ queryKey: ["records", "count", "ChecklistItem"], queryFn: () => countRecords(schemaDescriptors[0]!) });
  const notes = useQuery({ queryKey: ["records", "count", "ServiceNote"], queryFn: () => countRecords(schemaDescriptors[1]!) });
  const rootFolders = useQuery({
    queryKey: ["storage", "root"],
    queryFn: () => listEntries(undefined),
    select: (result) => result.totalChildCount
  });
  const sharedItems = useQuery({
    queryKey: ["storage", "shared"],
    queryFn: () => listShared(),
    select: (result) => result.items.length
  });

  const sessionLabel =
    auth.status === "authenticated" ? t("overview.signedIn", "Signed in") : auth.status === "loading" ? t("overview.checking", "Checking…") : t("overview.signedOut", "Signed out");

  return (
    <section>
      <PageHeader title={t("overview.title", "Overview")} subtitle={t("overview.subtitle", "Your project at a glance across Blocks services.")} />

      <div className="metrics">
        <MetricCard label={t("overview.project", "Project")} loading={false} value={t("app.name", "Blocks Services")} />
        <MetricCard label={t("overview.environment", "Environment")} loading={false} value={environmentLabel()} mono />
        <MetricCard label={t("overview.domain", "App domain")} loading={false} value={blocksConfig.appDomain} mono />
        <MetricCard
          label={t("overview.languages", "Languages")}
          loading={false}
          value={String(languages.length || 1)}
          note={languageNames(languages)}
        />
        <MetricCard
          label={t("overview.session", "Session")}
          loading={auth.status === "loading"}
          value={sessionLabel}
          pill={auth.status === "authenticated" ? "good" : auth.status === "loading" ? "neutral" : "warn"}
        />
      </div>

      <GroupPanel title={t("nav.logic", "Logic")} icon={<Workflow size={16} />}>
        {workflowsLive.isPending || functionsLive.isPending || proxiesLive.isPending || schedulesLive.isPending ? (
          <div className="metrics" style={{ marginBottom: 0 }}>
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="metric"><Skeleton className="skeleton-line" /></div>
            ))}
          </div>
        ) : logicError ? (
          <p className="muted" style={{ margin: 0 }}>{describeLogicError(logicError, t)}</p>
        ) : (
          <div className="metrics" style={{ marginBottom: 0 }}>
            <CountMetric icon={<Workflow size={14} />} label={t("nav.workflow", "Workflow")} state={{ pending: false, error: false, count: workflowsLive.data?.length }} />
            <div className="metric">
              <span><Braces size={14} />{t("nav.functions", "Functions")}</span>
              {functionsLive.isPending ? (
                <Skeleton className="skeleton-line" />
              ) : functionsLive.isError ? (
                <strong className="metric-mono" style={{ color: "hsl(var(--muted-foreground))" }}>portal</strong>
              ) : (
                <strong>{String(functionsLive.data?.length ?? 0)}</strong>
              )}
            </div>
            <CountMetric icon={<ArrowLeftRight size={14} />} label={t("nav.proxy", "Proxy")} state={{ pending: false, error: false, count: proxiesLive.data?.length }} />
            <CountMetric icon={<CalendarDays size={14} />} label={t("nav.schedules", "Schedules")} state={{ pending: false, error: false, count: schedulesLive.data?.length }} />
          </div>
        )}
      </GroupPanel>

      <GroupPanel title={t("nav.iam", "IAM")} icon={<Users size={16} />}>
        <div className="metrics" style={{ marginBottom: 0 }}>
          <CountMetric icon={<Users size={14} />} label={t("nav.users", "Users")} state={toCountState(users)} />
          <CountMetric icon={<KeyRound size={14} />} label={t("nav.roles", "Roles")} state={toCountState(roles)} />
          <CountMetric icon={<KeyRound size={14} />} label={t("nav.permissions", "Permissions")} state={toCountState(permissions)} />
        </div>
      </GroupPanel>

      <GroupPanel title={t("nav.data", "Data")} icon={<Database size={16} />}>
        <div className="metrics" style={{ marginBottom: 0 }}>
          <CountMetric icon={<Table2 size={14} />} label={t("data.overview.checklist", "Checklist records")} state={toCountState(checklist)} />
          <CountMetric icon={<Database size={14} />} label={t("data.overview.notes", "Service notes")} state={toCountState(notes)} />
          <CountMetric icon={<Folder size={14} />} label={t("data.overview.rootEntries", "Root folders")} state={toCountState(rootFolders)} />
          <CountMetric icon={<HardDrive size={14} />} label={t("storage.sharedTitle", "Shared with me")} state={toCountState(sharedItems)} />
        </div>
      </GroupPanel>

      <div className="panel">
        <div className="panel-title"><Globe size={16} /><span>{t("overview.stepsTitle", "Suggested next steps")}</span></div>
        <ul className="next-steps">
          <li>{t("overview.step.1", "Grow the data model: add fields, validations, and new schemas as features need them.")}</li>
          <li>{t("overview.step.2", "Invite teammates and give them the right roles on the IAM pages.")}</li>
          <li>{t("overview.step.3", "Author more workflows and functions as backend logic grows.")}</li>
          <li>{t("overview.step.4", "Push updates through the Release pipeline when it is time to deploy.")}</li>
        </ul>
      </div>
    </section>
  );
}

function GroupPanel({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <div className="panel">
      <div className="panel-title">{icon}<span>{title}</span></div>
      {children}
    </div>
  );
}

function CountMetric({ icon, label, state }: { icon: ReactNode; label: string; state: QueryState }) {
  const { t } = useLocalization();

  return (
    <div className="metric">
      <span>{icon}{label}</span>
      {state.pending ? (
        <Skeleton className="skeleton-line" />
      ) : state.error ? (
        <strong className="metric-mono" style={{ color: "hsl(var(--muted-foreground))" }}>{t("common.error", "Something went wrong")}</strong>
      ) : (
        <strong>{String(state.count ?? 0)}</strong>
      )}
    </div>
  );
}

function languageNames(languages: { languageCode: string; displayName?: string }[]): string {
  if (languages.length === 0) return "en-US";
  return languages.map((entry) => entry.displayName ?? entry.languageCode).join(", ");
}

function MetricCard({ label, loading, value, mono, pill, note }: { label: string; loading: boolean; value: string; mono?: boolean; pill?: "good" | "warn" | "neutral"; note?: string }) {
  return (
    <div className="metric">
      <span>{label}</span>
      {loading ? (
        <Skeleton className="skeleton-line" />
      ) : pill ? (
        <div><StatusPill tone={pill}>{value}</StatusPill></div>
      ) : (
        <>
          <strong className={mono ? "mono metric-mono" : undefined}>{value}</strong>
          {note ? <small className="muted">{note}</small> : null}
        </>
      )}
    </div>
  );
}
