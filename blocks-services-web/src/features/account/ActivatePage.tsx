import { useEffect, useState } from "react";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { Alert } from "../../shared/ui/Alert";
import { FormField } from "../../shared/ui/FormField";
import { activateWithCode, resendActivationCode, validateActivationCode } from "./accountApi";

// Activation: finish an invited account (the emailed code is the credential).
export function ActivatePage({ onNavigate, code: initialCode }: { onNavigate: (path: string) => void; code?: string }) {
  const { t } = useLocalization();
  const [code, setCode] = useState(initialCode ?? "");
  const [checked, setChecked] = useState<"unknown" | "valid" | "invalid">("unknown");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mismatch = confirm !== password;
  const ready = code && password.length >= 8 && !mismatch;

  useEffect(() => {
    if (!code) return;
    validateActivationCode(code.trim())
      .then((valid) => setChecked(valid ? "valid" : "invalid"))
      .catch(() => setChecked("invalid"));
  }, [code]);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      await activateWithCode({ code: code.trim(), password, firstName: firstName.trim(), lastName: lastName.trim() });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError(null);
    try {
      await resendActivationCode(code.trim());
      setError(t("activation.resent"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.error"));
    }
  }

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <h2>{t("activation.title")}</h2>
        {done ? (
          <>
            <Alert tone="info">{t("activation.doneMessage")}</Alert>
            <button className="primary-button auth-submit" onClick={() => onNavigate("/login")}>{t("signup.goLogin")}</button>
          </>
        ) : (
          <>
            <p className="auth-card-note">{t("activation.subtitle")}</p>
            {checked === "invalid" ? <Alert tone="warn">{t("activation.invalid")}</Alert> : null}
            {error ? <Alert tone="error">{error}</Alert> : null}
            <FormField label={t("recovery.code")} value={code} onChange={(e) => setCode(e.target.value)} />
            <div className="form-grid">
              <FormField label={t("iam.users.firstName")} value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              <FormField label={t("iam.users.lastName")} value={lastName} onChange={(e) => setLastName(e.target.value)} />
            </div>
            <FormField label={t("account.newPassword")} type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <FormField label={t("account.confirmPassword")} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            {mismatch && confirm ? <Alert tone="warn">{t("account.mismatch")}</Alert> : null}
            <button className="primary-button auth-submit" disabled={busy || !ready} onClick={submit}>
              {busy ? t("common.loading") : t("activation.submit")}
            </button>
            <p className="auth-card-note">
              <button className="link-button" onClick={resend}>{t("activation.resend")}</button>
              {" · "}
              <a href="/login" onClick={(e) => { e.preventDefault(); onNavigate("/login"); }}>{t("recovery.backToLogin")}</a>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
