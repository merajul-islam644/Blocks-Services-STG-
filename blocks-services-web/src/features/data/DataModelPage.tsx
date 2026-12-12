import { Database } from "lucide-react";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { platformInventory } from "../../lib/platform/inventory";
import { EmptyState } from "../../shared/ui/EmptyState";
import { PageHeader } from "../../shared/ui/PageHeader";

// The project's Data Gateway data model: schemas (fields) and access policies.
// Schema JSON lives in blocks/data/schemas/ and is pushed via the CLI; this
// page renders that snapshot. Rules/policies changes also go through the CLI.
export function DataModelPage() {
  const { t } = useLocalization();
  const schemas = platformInventory.dataSchemas;

  return (
    <section>
      <PageHeader
        title={t("model.title")}
        subtitle={t("model.subtitle")}
        actions={<span className="chip">{`${t("workflow.snapshot")}: ${platformInventory.generatedAt.slice(0, 10)}`}</span>}
      />

      {schemas.length === 0 ? (
        <EmptyState icon={<Database size={28} />} title={t("model.emptyTitle")} description={t("model.emptyDesc")} />
      ) : (
        schemas.map((schema) => (
          <div key={schema.name} className="panel">
            <div className="profile-heading" style={{ marginBottom: 8 }}>
              <h3 style={{ margin: 0, fontSize: 18 }}>{schema.name}</h3>
            </div>
            <p className="muted" style={{ marginTop: 0 }}>{schema.collection}</p>
            <div className="panel-title"><Database size={16} /><span>{t("model.fields")}</span></div>
            <div className="chips" style={{ margin: "10px 0" }}>
              {schema.fields.map((field) => (
                <span key={field} className="chip mono">{field}</span>
              ))}
            </div>
          </div>
        ))
      )}

      <div className="panel">
        <div className="panel-title"><Database size={16} /><span>{t("model.policiesTitle")}</span></div>
        <p className="muted">{t("model.policiesNote")}</p>
      </div>

      <div className="panel">
        <div className="panel-title"><Database size={16} /><span>{t("schedules.managedTitle")}</span></div>
        <p className="muted">{t("model.managedNote")}</p>
      </div>
    </section>
  );
}
