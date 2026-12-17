import { Fingerprint } from "lucide-react";
import { useLocalization as useT } from "../../lib/i18n/LocalizationProvider";
import { platformInventory } from "../../lib/platform/inventory";
import { EmptyState } from "../../shared/ui/EmptyState";
import { PageHeader } from "../../shared/ui/PageHeader";
import { StatusPill } from "../../shared/ui/StatusPill";

// OIDC clients registered for this tenant (CLI/portal-provisioned). Handy for
// debugging the hosted login: redirect URIs must byte-match the app origins.
export function OidcClientsPage() {
  const { t } = useT();
  const clients = platformInventory.oidcClients;

  return (
    <section>
      <PageHeader
        title={t("oidc.title")}
        subtitle={t("oidc.subtitle")}
        actions={<span className="chip">{`${t("workflow.snapshot")}: ${platformInventory.generatedAt.slice(0, 10)}`}</span>}
      />

      {clients.length === 0 ? (
        <EmptyState icon={<Fingerprint size={28} />} title={t("oidc.emptyTitle")} description={t("oidc.emptyDesc")} />
      ) : (
        clients.map((client) => (
          <div key={client.clientId} className="panel">
            <div className="profile-heading" style={{ marginBottom: 8 }}>
              <h3 style={{ margin: 0, fontSize: 18 }}>{client.clientName}</h3>
              <StatusPill tone={client.isActive ? "good" : "neutral"}>
                {client.isActive ? t("overview.serviceReady") : t("overview.servicePending")}
              </StatusPill>
            </div>
            <div className="chips" style={{ margin: "10px 0" }}>
              <span className="chip mono">{client.clientType}</span>
              <span className="chip">{t("oidc.pkce")}: {client.requirePkce ? t("common.yes") : t("common.no")}</span>
              <span className="chip">{t("oidc.requireMfa")}: {client.requireMfa ? t("common.yes") : t("common.no")}</span>
              <span className="chip">{t("oidc.autoRedirect")}: {client.isAutoRedirect ? t("common.yes") : t("common.no")}</span>
            </div>
            <div className="panel-title"><Fingerprint size={16} /><span>{t("oidc.redirectsTitle")}</span></div>
            <ul className="next-steps">
              {client.redirectUris.map((uri) => (
                <li key={uri}><span className="mono">{uri}</span></li>
              ))}
            </ul>
            <p className="muted" style={{ marginTop: 10 }}>{t("oidc.clientIdNote")} <span className="mono">{client.clientId}</span></p>
          </div>
        ))
      )}

      <div className="panel">
        <div className="panel-title"><Fingerprint size={16} /><span>{t("schedules.managedTitle")}</span></div>
        <p className="muted">{t("oidc.managedNote")}</p>
      </div>
    </section>
  );
}
