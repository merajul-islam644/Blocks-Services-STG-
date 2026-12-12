import { useAuth } from "../../app/providers/AuthProvider";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { PageHeader } from "../../shared/ui/PageHeader";
import { JsonPanel } from "../../shared/ui/JsonPanel";

export function ProfilePage() {
  const { claims } = useAuth();
  const { t } = useLocalization();

  const email = typeof claims?.email === "string" ? claims.email : "";

  return (
    <>
      <PageHeader title={t("profile.title", "Profile")} subtitle={t("profile.subtitle", "Your session identity, straight from IAM's userInfo endpoint.")} />
      <div className="profile-card">
        <span className="avatar avatar-lg">{email.slice(0, 1).toUpperCase() || "?"}</span>
        <div className="profile-heading">
          <h3>{(typeof claims?.name === "string" && claims.name) || email || "—"}</h3>
          {email ? <p className="muted">{email}</p> : null}
        </div>
      </div>
      <div className="panel">
        <div className="panel-title">{t("profile.claims", "Session claims")}</div>
        <JsonPanel value={claims} />
      </div>
    </>
  );
}
