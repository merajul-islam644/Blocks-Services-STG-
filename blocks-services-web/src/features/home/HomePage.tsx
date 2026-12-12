import { Database, LayoutDashboard, UserRound } from "lucide-react";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { PageHeader } from "../../shared/ui/PageHeader";

export function HomePage() {
  const { claims } = useAuth();
  const { t } = useLocalization();

  const name =
    (typeof claims?.name === "string" && claims.name) ||
    (typeof claims?.email === "string" && claims.email) ||
    "";

  return (
    <>
      <PageHeader
        title={t("home.welcome", "Welcome")}
        subtitle={`${t("home.signedInAs", "Signed in as")} ${name}`}
      />
      <div className="metrics">
        <div className="metric">
          <span><LayoutDashboard size={13} /> {t("nav.home", "Home")}</span>
          <strong>{t("home.metricStatus", "Connected")}</strong>
        </div>
        <div className="metric">
          <span><Database size={13} /> {t("nav.assets", "Data")}</span>
          <strong>0</strong>
        </div>
        <div className="metric">
          <span><UserRound size={13} /> {t("nav.profile", "Profile")}</span>
          <strong className="metric-mono">{typeof claims?.email === "string" ? claims.email : "—"}</strong>
        </div>
      </div>
      <div className="panel">
        <div className="panel-title">{t("app.tagline", "Built on SELISE Blocks")}</div>
        <p className="muted">{t("home.blurb", "This app talks to Blocks exclusively through the shared @seliseblocks/client instance — hosted login, data gateway, and localization.")}</p>
      </div>
    </>
  );
}
