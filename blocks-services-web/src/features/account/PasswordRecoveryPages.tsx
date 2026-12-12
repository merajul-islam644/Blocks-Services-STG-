import { useState } from "react";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { Alert } from "../../shared/ui/Alert";
import { FormField } from "../../shared/ui/FormField";
import { recoverPassword, resetPasswordWithCode } from "./accountApi";

// Forgot password: request a recovery email (public).
export function ForgotPasswordPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { t } = useLocalization();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      await recoverPassword(email.trim());
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <h2>{t("recovery.forgotTitle")}</h2>
        {sent ? (
          <>
            <Alert tone="info">{t("recovery.sentMessage")}</Alert>
            <button className="primary-button auth-submit" onClick={() => onNavigate("/login")}>{t("signup.goLogin")}</button>
          </>
        ) : (
          <>
            <p className="auth-card-note">{t("recovery.forgotSubtitle")}</p>
            {error ? <Alert tone="error">{error}</Alert> : null}
            <FormField label={t("iam.users.email")} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
            <button className="primary-button auth-submit" disabled={busy || !emailOk(email)} onClick={submit}>
              {busy ? t("common.loading") : t("recovery.sendLink")}
            </button>
            <p className="auth-card-note">
              <a href="/login" onClick={(e) => { e.preventDefault(); onNavigate("/login"); }}>{t("recovery.backToLogin")}</a>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

// Reset password: complete recovery with the emailed code (public).
export function ResetPasswordPage({ onNavigate, code: initialCode }: { onNavigate: (path: string) => void; code?: string }) {
  const { t } = useLocalization();
  const [code, setCode] = useState(initialCode ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mismatch = confirm !== password;
  const ready = code && password.length >= 8 && !mismatch;

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      await resetPasswordWithCode(code.trim(), password);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <h2>{t("recovery.resetTitle")}</h2>
        {done ? (
          <>
            <Alert tone="info">{t("recovery.resetDone")}</Alert>
            <button className="primary-button auth-submit" onClick={() => onNavigate("/login")}>{t("signup.goLogin")}</button>
          </>
        ) : (
          <>
            <p className="auth-card-note">{t("recovery.resetSubtitle")}</p>
            {error ? <Alert tone="error">{error}</Alert> : null}
            <FormField label={t("recovery.code")} value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
            <FormField label={t("account.newPassword")} type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <FormField label={t("account.confirmPassword")} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            {mismatch && confirm ? <Alert tone="warn">{t("account.mismatch")}</Alert> : null}
            <button className="primary-button auth-submit" disabled={busy || !ready} onClick={submit}>
              {busy ? t("common.loading") : t("recovery.resetButton")}
            </button>
            <p className="auth-card-note">
              <a href="/login" onClick={(e) => { e.preventDefault(); onNavigate("/login"); }}>{t("recovery.backToLogin")}</a>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function emailOk(email: string): boolean {
  return /.+@.+\..+/.test(email);
}
