import { useQuery } from "@tanstack/react-query";
import { blocksClient } from "../../lib/blocks/client";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { PageHeader } from "../../shared/ui/PageHeader";
import { EmptyState } from "../../shared/ui/EmptyState";
import { ErrorState } from "../../shared/ui/ErrorState";
import { LoadingScreen } from "../../shared/ui/LoadingScreen";
import { StatusPill } from "../../shared/ui/StatusPill";

interface SchemaSummary {
  schemaName?: string;
  displayName?: string;
  schemaType?: string;
  [key: string]: unknown;
}

/**
 * Live example of reading the project's data model through the shared
 * blocksClient. Once real schemas exist, CRUD goes through
 * blocksClient.data.collection<T>("Product", { fields: [...] }) —
 * see .agents/skills/blocks-data-gateway-crud/SKILL.md for the full pattern.
 */
async function listSchemas(): Promise<SchemaSummary[]> {
  const response = await blocksClient.data.schemas.list({ pageNo: 1, pageSize: 50 });
  const record = response as { data?: { items?: SchemaSummary[] }; items?: SchemaSummary[] } | null;
  return record?.data?.items ?? record?.items ?? [];
}

export function AssetsPage() {
  const { t } = useLocalization();
  const query = useQuery({ queryKey: ["schemas"], queryFn: listSchemas });

  if (query.isLoading) return <LoadingScreen />;

  if (query.isError) {
    return (
      <>
        <PageHeader title={t("data.title", "Data")} subtitle={t("data.subtitle", "Schemas defined on this project's Data Gateway.")} />
        <ErrorState
          message={query.error instanceof Error ? query.error.message : String(query.error)}
          onRetry={() => void query.refetch()}
        />
      </>
    );
  }

  const schemas = query.data ?? [];

  return (
    <>
      <PageHeader
        title={t("data.title", "Data")}
        subtitle={t("data.subtitle", "Schemas defined on this project's Data Gateway.")}
        actions={<StatusPill tone="neutral">{`${schemas.length} ${t("data.totalCount", "schemas")}`}</StatusPill>}
      />
      {schemas.length === 0 ? (
        <EmptyState
          title={t("data.emptyTitle", "No schemas yet")}
          description={t("data.empty", "This project's Data Gateway is published but has no schemas. Create one in the portal (Data → Data Gateway) or apply the vendored definitions under blocks/data/schemas/, then reload.")}
        />
      ) : (
        <div className="table-shell">
          <table>
            <thead>
              <tr>
                <th>{t("data.schemaName", "Schema")}</th>
                <th>{t("data.schemaType", "Type")}</th>
              </tr>
            </thead>
            <tbody>
              {schemas.map((s, i) => (
                <tr key={(s.schemaName as string) ?? String(i)}>
                  <td><strong>{s.displayName ?? s.schemaName}</strong></td>
                  <td><span className="chip">{String(s.schemaType ?? "")}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
