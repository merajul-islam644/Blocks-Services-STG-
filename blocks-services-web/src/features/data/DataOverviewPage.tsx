import { Database, Folder, HardDrive, Table2 } from "lucide-react";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { countRecords } from "../records/recordsApi";
import { schemaDescriptors } from "../records/schemaDescriptors";
import { listEntries, listShared } from "../storage/storageApi";
import { PageHeader } from "../../shared/ui/PageHeader";
import { Skeleton } from "../../shared/ui/Skeleton";

// Group overview for Data: live record totals per schema plus a storage
// summary (owned root entries + items shared with the caller).
export function DataOverviewPage() {
  const { t } = useLocalization();

  const checklist = useQuery({ queryKey: ["records", "count", "ChecklistItem"], queryFn: () => countRecords(schemaDescriptors[0]!) });
  const notes = useQuery({ queryKey: ["records", "count", "ServiceNote"], queryFn: () => countRecords(schemaDescriptors[1]!) });
  const storage = useQuery({
    queryKey: ["storage", "root"],
    queryFn: () => listEntries(undefined),
    select: (result) => result.totalChildCount
  });
  const shared = useQuery({
    queryKey: ["storage", "shared"],
    queryFn: () => listShared(),
    select: (result) => result.items.length
  });

  return (
    <section>
      <PageHeader title={t("data.overview.title")} subtitle={t("data.overview.subtitle")} />

      <div className="metrics">
        <CountMetric icon={<Table2 size={16} />} label={t("data.overview.checklist")} state={toState(checklist)} />
        <CountMetric icon={<Database size={16} />} label={t("data.overview.notes")} state={toState(notes)} />
        <CountMetric icon={<Folder size={16} />} label={t("data.overview.rootEntries")} state={toState(storage)} />
        <CountMetric icon={<HardDrive size={16} />} label={t("storage.sharedTitle")} state={toState(shared)} />
      </div>

      <div className="panel">
        <div className="panel-title"><Database size={16} /><span>{t("data.overview.manageTitle")}</span></div>
        <p className="muted">{t("data.overview.manageNote")}</p>
      </div>
    </section>
  );
}

type QueryState = { pending: boolean; error: boolean; count?: number };

function toState(query: { isPending: boolean; isError: boolean; data: unknown }): QueryState {
  return {
    pending: query.isPending,
    error: query.isError,
    count: typeof query.data === "number" ? query.data : undefined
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
