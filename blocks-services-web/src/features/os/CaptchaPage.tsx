import { ShieldCheck } from "lucide-react";
import { useLocalization as useT } from "../../lib/i18n/LocalizationProvider";
import { platformInventory } from "../../lib/platform/inventory";
import { EmptyState } from "../../shared/ui/EmptyState";
import { PageHeader } from "../../shared/ui/PageHeader";
import { StatusPill } from "../../shared/ui/StatusPill";

// Login captcha configuration (CLI-only surface). The hosted login page is
// supposed to render the provider widget; see checklist 10 for the open
// enforcement caveat observed on this tenant.
export function CaptchaPage() {
  const { t } = useT();
  const configs = platformInventory.captchaConfigs;
  const activeId = platformInventory.activeCaptchaForLogin;

  return (
    <section>
      <PageHeader
        title={t("captcha.title")}
        subtitle={t("captcha.subtitle")}
        actions={<span className="chip">{`${t("workflow.snapshot")}: ${platformInventory.generatedAt.slice(0, 10)}`}</span>}
      />

      {configs.length === 0 ? (
        <EmptyState icon={<ShieldCheck size={28} />} title={t("captcha.emptyTitle")} description={t("captcha.emptyDesc")} />
      ) : (
        configs.map((config) => {
          const enforced = activeId === config.id;
          return (
            <div key={config.id} className="panel">
              <div className="profile-heading" style={{ marginBottom: 8 }}>
                <h3 style={{ margin: 0, fontSize: 18 }}>{config.provider}</h3>
                <StatusPill tone={config.enabled ? (enforced ? "good" : "warn") : "neutral"}>
                  {enforced ? t("captcha.enforced") : config.enabled ? t("captcha.enabledNotEnforced") : t("captcha.disabled")}
                </StatusPill>
              </div>
              <div className="chips" style={{ margin: "10px 0" }}>
                <span className="chip mono">{t("captcha.siteKey")}: {config.siteKey.slice(0, 14)}…</span>
                <span className="chip mono">{config.generator}</span>
              </div>
              <p className="muted">{t("captcha.caveatNote")}</p>
            </div>
          );
        })
      )}

      <div className="panel">
        <div className="panel-title"><ShieldCheck size={16} /><span>{t("schedules.managedTitle")}</span></div>
        <p className="muted">{t("captcha.managedNote")}</p>
      </div>
    </section>
  );
}
