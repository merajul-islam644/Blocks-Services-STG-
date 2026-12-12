import { KeyRound, Lock, ShieldCheck, Users } from "lucide-react";
import type { ReactNode } from "react";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { PageHeader } from "../../shared/ui/PageHeader";
import { Skeleton } from "../../shared/ui/Skeleton";
import { useIamQuery } from "./useIam";

// Group overview for IAM: live totals from the read-only listings.
export function IamOverviewPage() {
  const { t } = useLocalization();
  const users = useIamQuery("users", 1, 1);
  const roles = useIamQuery("roles", 1, 1);
  const permissions = useIamQuery("permissions", 1, 1);

  return (
    <section>
      <PageHeader title={t("iam.overview.title")} subtitle={t("iam.overview.subtitle")} />

      <div className="metrics">
        <CountMetric icon={<Users size={16} />} label={t("nav.users")} state={toState(users)} />
        <CountMetric icon={<KeyRound size={16} />} label={t("nav.roles")} state={toState(roles)} />
        <CountMetric icon={<Lock size={16} />} label={t("nav.permissions")} state={toState(permissions)} />
      </div>

      <div className="panel">
        <div className="panel-title"><ShieldCheck size={16} /><span>{t("iam.overview.manageTitle")}</span></div>
        <p className="muted">{t("iam.overview.manageNote")}</p>
      </div>
    </section>
  );
}

type QueryState = { pending: boolean; error: boolean; count?: number };

function toState(query: { isPending: boolean; isError: boolean; data?: { totalCount?: number } | undefined }): QueryState {
  return {
    pending: query.isPending,
    error: query.isError,
    count: query.data?.totalCount
  };
}

function CountMetric({ icon, label, state }: { icon: ReactNode; label: string; state: QueryState }) {
  const { t } = useLocalization();

  return (
    <div className="metric">
      <span>{icon}{label}</span>
      {state.pending ? (
        <Skeleton className="skeleton-line" />
      ) : state.error ? (
        <strong className="metric-mono" style={{ color: "hsl(var(--muted-foreground))" }}>{t("common.error")}</strong>
      ) : (
        <strong>{String(state.count ?? 0)}</strong>
      )}
    </div>
  );
}
