import { EyeOff, KeyRound, ShieldCheck } from "lucide-react";
import { useLocalization as useT } from "../../lib/i18n/LocalizationProvider";
import { platformInventory } from "../../lib/platform/inventory";
import { EmptyState } from "../../shared/ui/EmptyState";
import { PageHeader } from "../../shared/ui/PageHeader";
import { StatusPill } from "../../shared/ui/StatusPill";

// The project secret store. The SDK has no secrets surface (CLI-only skill),
// so this page renders the build-time metadata snapshot and says so plainly.
// Values are unreadable on every surface, so a snapshot of names is safe.
export function SecretsPage() {
  const { t } = useT();
  const secrets = platformInventory.secrets;

  return (
    <section>
      <PageHeader
        title={t("secrets.title")}
        subtitle={t("secrets.subtitle")}
        actions={<span className="chip">{`${t("workflow.snapshot")}: ${platformInventory.generatedAt.slice(0, 10)}`}</span>}
      />

      {secrets.length === 0 ? (
        <EmptyState icon={<KeyRound size={28} />} title={t("secrets.emptyTitle")} description={t("secrets.emptyDesc")} />
      ) : (
        <div className="panel" style={{ padding: 0 }}>
          <ul className="storage-list">
            {secrets.map((secret) => (
              <li key={secret.secretId} className="storage-row">
                <span className="storage-open">
                  <span className="service-icon storage-file-icon"><KeyRound size={16} /></span>
                  <span className="storage-name">
                    <strong>{secret.name}</strong>
                    {secret.description ? <span className="muted" style={{ display: "block", fontWeight: 400 }}>{secret.description}</span> : null}
                  </span>
                </span>
                <span className="muted storage-meta">
                  <span className="chips" style={{ marginBottom: 0 }}>
                    <span className="chip mono">{secret.type}</span>
                    {secret.tags.map((tag) => (
                      <span key={tag} className="chip mono">{tag}</span>
                    ))}
                  </span>
                  <StatusPill tone={secret.status === "active" ? "good" : "neutral"}>
                    {secret.status === "active" ? t("overview.serviceReady") : t("overview.servicePending")}
                  </StatusPill>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="panel">
        <div className="panel-title"><EyeOff size={16} /><span>{t("secrets.valuesTitle")}</span></div>
        <p className="muted">{t("secrets.neverReadable")}</p>
      </div>

      <div className="panel">
        <div className="panel-title"><ShieldCheck size={16} /><span>{t("secrets.usageTitle")}</span></div>
        <p className="muted" style={{ marginTop: 0 }}>{t("secrets.usageNote")}</p>
        <p className="muted mono">{"{{secret.<id>}}"}</p>
      </div>

      <div className="panel">
        <div className="panel-title"><ShieldCheck size={16} /><span>{t("schedules.managedTitle")}</span></div>
        <p className="muted">{t("secrets.managedNote")}</p>
      </div>
    </section>
  );
}
