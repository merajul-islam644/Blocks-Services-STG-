import { ShieldCheck, UserRound } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { getMfaPolicy } from "../account/accountApi";
import { PageHeader } from "../../shared/ui/PageHeader";
import { Skeleton } from "../../shared/ui/Skeleton";
import { StatusPill } from "../../shared/ui/StatusPill";

// Tenant-wide MFA policy — LIVE via the SDK (mfa.config), unlike the CLI-only
// platform pages. Self-service enrollment lives on the Profile page; this page
// is the admin view of the rules that govern it.
export function MfaPolicyPage() {
  const { t } = useLocalization();
  const policy = useQuery({ queryKey: ["mfa", "policy"], queryFn: getMfaPolicy });

  const methodNames: Record<number, string> = { 1: "TOTP (authenticator app)", 2: "Email OTP" };

  return (
    <section>
      <PageHeader title={t("mfa.title")} subtitle={t("mfa.subtitle")} />

      {policy.isLoading ? (
        <div className="panel"><Skeleton className="skeleton-line-lg" /><Skeleton className="skeleton-line" /></div>
      ) : policy.isError ? (
        <div className="panel"><p className="muted">{policy.error instanceof Error ? policy.error.message : t("common.error")}</p></div>
      ) : (
        <div className="panel">
          <div className="profile-heading" style={{ marginBottom: 8 }}>
            <h3 style={{ margin: 0, fontSize: 18 }}>{t("mfa.policyTitle")}</h3>
            <StatusPill tone={policy.data!.enabled ? "good" : "neutral"}>
              {policy.data!.enabled ? t("overview.serviceReady") : t("overview.servicePending")}
            </StatusPill>
          </div>
          <div className="chips" style={{ margin: "10px 0" }}>
            {policy.data!.allowedMethods.map((method) => (
              <span key={method} className="chip">{methodNames[method] ?? `${t("mfa.method")} ${method}`}</span>
            ))}
            <span className="chip">{t("mfa.requiredForAll")}: {policy.data!.requireMfaForAllUsers ? t("common.yes") : t("common.no")}</span>
            <span className="chip">{t("mfa.optOut")}: {policy.data!.allowUserOptOut ? t("common.yes") : t("common.no")}</span>
            <span className="chip">{t("mfa.backupCodes")}: {policy.data!.allowBackupCodes ? `${t("common.yes")} (${policy.data!.backupCodesCount})` : t("common.no")}</span>
          </div>
          <p className="muted">{t("mfa.meaningNote")}</p>
        </div>
      )}

      <div className="panel">
        <div className="panel-title"><UserRound size={16} /><span>{t("mfa.enrollTitle")}</span></div>
        <p className="muted">{t("mfa.enrollNote")}</p>
      </div>

      <div className="panel">
        <div className="panel-title"><ShieldCheck size={16} /><span>{t("schedules.managedTitle")}</span></div>
        <p className="muted">{t("mfa.managedNote")}</p>
      </div>
    </section>
  );
}
