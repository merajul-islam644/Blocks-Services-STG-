import { useState } from "react";
import { toast } from "sonner";
import type { ReactNode } from "react";
import { Alert } from "../../shared/ui/Alert";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { logoutAllDevices } from "../../lib/blocks/auth";
import {
  changePassword,
  disableOwnMfa,
  generateBackupCodes,
  generateOtp,
  getMfaPolicy,
  resendOtp,
  startTotpSetup,
  updateOwnProfile,
  verifyOtp,
  verifyTotpSetup
} from "./accountApi";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { Skeleton } from "../../shared/ui/Skeleton";
import { FormField } from "../../shared/ui/FormField";
import { StatusPill } from "../../shared/ui/StatusPill";

function useAccountAction() {
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  function run(action: () => Promise<void>, successMessage?: string) {
    setError(null);
    setMessage(null);
    action().then(() => {
      if (successMessage) {
        setMessage(successMessage);
        toast.success(successMessage);
      }
    }).catch((err: unknown) => {
      const text = err instanceof Error ? err.message : String(err);
      setError(text);
      toast.error(text);
    });
  }
  return { error, message, run, setMessage };
}

function PanelAlert({ error, message }: { error: string | null; message: string | null }) {
  if (error) return <Alert tone="error">{error}</Alert>;
  if (message) return <Alert tone="info">{message}</Alert>;
  return null;
}

// ---------- Change password ----------
export function ChangePasswordPanel() {
  const { t } = useLocalization();
  const { error, message, run } = useAccountAction();
  const [oldPassword, setOld] = useState("");
  const [newPassword, setNew] = useState("");
  const [confirm, setConfirm] = useState("");
  const mismatch = confirm !== newPassword;
  const ready = oldPassword && newPassword.length >= 8 && !mismatch;

  return (
    <div className="panel">
      <div className="panel-title"><ShieldLike /><span>{t("account.changePassword")}</span></div>
      <PanelAlert error={error} message={message} />
      <FormField label={t("account.currentPassword")} type="password" value={oldPassword} onChange={(e) => setOld(e.target.value)} />
      <FormField label={t("account.newPassword")} type="password" value={newPassword} onChange={(e) => setNew(e.target.value)} />
      <FormField label={t("account.confirmPassword")} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      {mismatch && confirm ? <Alert tone="warn">{t("account.mismatch")}</Alert> : null}
      <div className="modal-actions" style={{ justifyContent: "flex-start" }}>
        <button
          className="primary-button"
          disabled={!ready}
          onClick={() => run(async () => { await changePassword({ oldPassword: oldPassword, newPassword: newPassword }); setOld(""); setNew(""); setConfirm(""); }, t("account.passwordChanged"))}
        >
          {t("common.save")}
        </button>
      </div>
    </div>
  );
}

function ShieldLike() {
  return <span style={{ display: "inline-flex", width: 16, height: 16, borderRadius: 4, background: "hsl(var(--primary-soft))" }} />;
}

// ---------- Profile edit ----------
export function ProfileEditPanel({ firstName, lastName }: { firstName: string; lastName: string }) {
  const { t } = useLocalization();
  const queryClient = useQueryClient();
  const { error, message, run } = useAccountAction();
  const [first, setFirst] = useState(firstName);
  const [last, setLast] = useState(lastName);
  const dirty = first !== firstName || last !== lastName;

  return (
    <div className="panel">
      <div className="panel-title"><ShieldLike /><span>{t("account.editProfile")}</span></div>
      <PanelAlert error={error} message={message} />
      <div className="form-grid">
        <FormField label={t("iam.users.firstName")} value={first} onChange={(e) => setFirst(e.target.value)} />
        <FormField label={t("iam.users.lastName")} value={last} onChange={(e) => setLast(e.target.value)} />
      </div>
      <div className="modal-actions" style={{ justifyContent: "flex-start" }}>
        <button
          className="primary-button"
          disabled={!dirty}
          onClick={() => run(async () => {
            await updateOwnProfile({ firstName: first.trim(), lastName: last.trim() });
            await queryClient.invalidateQueries();
          }, t("account.profileSaved"))}
        >
          {t("common.save")}
        </button>
      </div>
    </div>
  );
}

// ---------- Sign out everywhere ----------
export function SignOutEverywherePanel({ onSignedOut }: { onSignedOut: () => void }) {
  const { t } = useLocalization();
  const [confirming, setConfirming] = useState(false);

  async function signOut() {
    await logoutAllDevices();
    toast.info("Signed out on all devices.");
    onSignedOut();
  }

  return (
    <div className="panel">
      <div className="panel-title"><ShieldLike /><span>{t("account.signOutEverywhere")}</span></div>
      <p className="muted">{t("account.signOutEverywhereNote")}</p>
      <div className="modal-actions" style={{ justifyContent: "flex-start" }}>
        <ActionButtonLike danger onClick={() => setConfirming(true)}>{t("account.signOutEverywhere")}</ActionButtonLike>
      </div>
      {confirming ? (
        <ConfirmDialog
          title={t("account.signOutEverywhere")}
          message={t("account.signOutEverywhereConfirm")}
          confirmLabel={t("account.signOutEverywhere")}
          onCancel={() => setConfirming(false)}
          onConfirm={() => { setConfirming(false); void signOut(); }}
        />
      ) : null}
    </div>
  );
}

function ActionButtonLike({ children, danger, onClick }: { children: ReactNode; danger?: boolean; onClick: () => void }) {
  return <button className={danger ? "primary-button danger" : "primary-button"} onClick={onClick}>{children}</button>;
}

// ---------- MFA self-service ----------
export function MfaPanel({ userMfaType, mfaEnabled }: { userMfaType?: number; mfaEnabled?: boolean }) {
  const { t } = useLocalization();
  const queryClient = useQueryClient();
  const policy = useQuery({ queryKey: ["mfa", "policy"], queryFn: getMfaPolicy });
  const { error, message, run } = useAccountAction();
  const [totpPending, setTotpPending] = useState<{ secret: string } | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [emailPending, setEmailPending] = useState<string | null>(null);
  const [emailCode, setEmailCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);

  // iam.me reports the tenant's default method in userMfaType even when the
  // user never enrolled (mfaEnabled=false) — enrollment requires both.
  const enrolled = Boolean(mfaEnabled) && (userMfaType === 1 || userMfaType === 2);
  const policyEnabled = policy.data?.enabled ?? false;
  const totpAllowed = policy.data?.allowedMethods?.includes(1) ?? true;
  const emailAllowed = policy.data?.allowedMethods?.includes(2) ?? true;
  const backupAllowed = policy.data?.allowBackupCodes ?? true;

  function refreshAfterChange() {
    void queryClient.invalidateQueries({ queryKey: ["current-user"] });
    void queryClient.invalidateQueries({ queryKey: ["mfa"] });
  }

  return (
    <div className="panel">
      <div className="panel-title"><ShieldLike /><span>{t("account.mfa.title")}</span></div>
      <PanelAlert error={error} message={message} />

      {policy.isLoading ? (
        <Skeleton className="skeleton-line" />
      ) : policy.isError ? (
        <Alert tone="error">{policy.error instanceof Error ? policy.error.message : t("common.error")}</Alert>
      ) : !policyEnabled ? (
        <p className="muted">{t("account.mfa.disabled")}</p>
      ) : (
        <>
          <div className="chips" style={{ marginBottom: 10 }}>
            <StatusPill tone={enrolled ? "good" : "neutral"} children={enrolled ? t("account.mfa.enrolled") : t("account.mfa.notEnrolled")} />
            {enrolled ? <span className="chip">{userMfaType === 1 ? "TOTP" : userMfaType === 2 ? "Email OTP" : t("account.mfa.methodUnknown")}</span> : null}
          </div>

          {!enrolled || userMfaType === 2 ? (
            totpAllowed ? (
              <div className="form-field" style={{ marginBottom: 12 }}>
                <span>{t("account.mfa.totpSetup")}</span>
                {totpPending ? (
                  <>
                    <pre className="mono" style={{ fontSize: 12 }}>{totpPending.secret}</pre>
                    <FormField label={t("account.mfa.enterCode")} value={totpCode} onChange={(e) => setTotpCode(e.target.value)} />
                    <div className="modal-actions" style={{ justifyContent: "flex-start" }}>
                      <button className="primary-button" disabled={totpCode.length < 6} onClick={() => run(async () => {
                        await verifyTotpSetup(totpCode);
                        setTotpPending(null);
                        setTotpCode("");
                        refreshAfterChange();
                      }, t("account.mfa.enrolled"))}>
                        {t("account.mfa.verify")}
                      </button>
                    </div>
                  </>
                ) : (
                  <button className="primary-button" onClick={() => run(async () => {
                    const setup = await startTotpSetup();
                    const secret = String(setup.secret ?? setup.Secret ?? JSON.stringify(setup));
                    setTotpPending({ secret });
                  })}>
                    {t("account.mfa.startTotp")}
                  </button>
                )}
              </div>
            ) : null
          ) : null}

          {!enrolled || userMfaType === 1 ? (
            emailAllowed ? (
              <div className="form-field" style={{ marginBottom: 12 }}>
                <span>{t("account.mfa.emailOtp")}</span>
                {emailPending ? (
                  <>
                    <FormField label={t("account.mfa.enterCode")} value={emailCode} onChange={(e) => setEmailCode(e.target.value)} />
                    <div className="modal-actions" style={{ justifyContent: "flex-start" }}>
                      <button className="primary-button" disabled={emailCode.length < 4} onClick={() => run(async () => {
                        await verifyOtp({ mfaId: emailPending, verificationCode: emailCode, authType: 2 });
                        setEmailPending(null);
                        setEmailCode("");
                        refreshAfterChange();
                      }, t("account.mfa.enrolled"))}>
                        {t("account.mfa.verify")}
                      </button>
                      <button className="icon-button" onClick={() => run(async () => { await resendOtp(emailPending, 2); }, t("account.mfa.codeSent"))}>
                        {t("account.mfa.resend")}
                      </button>
                    </div>
                  </>
                ) : (
                  <button className="primary-button" onClick={() => run(async () => {
                    const mfaId = await generateOtp(2);
                    setEmailPending(mfaId);
                  }, t("account.mfa.codeSent"))}>
                    {t("account.mfa.emailMeCode")}
                  </button>
                )}
              </div>
            ) : null
          ) : null}

          {enrolled && (policy.data?.allowUserOptOut ?? true) ? (
            <div className="modal-actions" style={{ justifyContent: "flex-start" }}>
              <button className="primary-button danger" onClick={() => run(async () => {
                await disableOwnMfa();
                refreshAfterChange();
              }, t("account.mfa.disabledDone"))}>
                {t("account.mfa.disable")}
              </button>
            </div>
          ) : null}

          {enrolled && backupAllowed ? (
            <div className="form-field" style={{ marginTop: 12 }}>
              <span>{t("account.mfa.backupCodes")}</span>
              {codes ? (
                <pre className="mono" style={{ fontSize: 12 }}>{codes.join("\n")}</pre>
              ) : (
                <button className="primary-button" onClick={() => run(async () => {
                  const fresh = await generateBackupCodes();
                  setCodes(fresh.length > 0 ? fresh : []);
                })}>
                  {t("account.mfa.generateCodes")}
                </button>
              )}
              {codes && codes.length === 0 ? <Alert tone="warn">{t("account.mfa.codesFailed")}</Alert> : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

