import { HardDrive } from "lucide-react";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { platformInventory } from "../../lib/platform/inventory";
import { PageHeader } from "../../shared/ui/PageHeader";
import { StatusPill } from "../../shared/ui/StatusPill";

// Which provider backs the project's object tree. Configuration is CLI-only
// (blocks storage config *); this page shows the snapshot and the decision.
export function StorageProviderPage() {
  const { t } = useLocalization();
  const providers = platformInventory.storageProviders;

  return (
    <section>
      <PageHeader
        title={t("provider.title")}
        subtitle={t("provider.subtitle")}
        actions={<span className="chip">{`${t("workflow.snapshot")}: ${platformInventory.generatedAt.slice(0, 10)}`}</span>}
      />

      {providers.map((provider) => (
        <div key={provider.name} className="panel">
          <div className="profile-heading" style={{ marginBottom: 8 }}>
            <h3 style={{ margin: 0, fontSize: 18 }}>{provider.name}</h3>
            <StatusPill tone={provider.connectionStringStatus === "active" ? "good" : "warn"}>
              {provider.connectionStringStatus === "active" ? t("overview.serviceReady") : t("overview.servicePending")}
            </StatusPill>
          </div>
          <div className="chips" style={{ margin: "10px 0" }}>
            <span className="chip mono">{provider.strategy}</span>
          </div>
          <p className="muted">{t("provider.decisionNote")}</p>
        </div>
      ))}

      <div className="panel">
        <div className="panel-title"><HardDrive size={16} /><span>{t("schedules.managedTitle")}</span></div>
        <p className="muted">{t("provider.managedNote")}</p>
      </div>
    </section>
  );
}
