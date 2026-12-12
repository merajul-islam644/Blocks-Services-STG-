import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { Alert } from "../../shared/ui/Alert";
import { FormField } from "../../shared/ui/FormField";
import { getPublicSignupSettings } from "./publicAccount";
import { signupUser } from "./accountApi";

export function SignupPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { t } = useLocalization();
  const settings = useQuery({ queryKey: ["signup-settings"], queryFn: getPublicSignupSettings });
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const emailPasswordAllowed = settings.data ? settings.data.emailPasswordSignUp : true;

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      await signupUser({ email, password, firstName: firstName.trim(), lastName: lastName.trim() });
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
        <h2>{t("signup.title")}</h2>
        {done ? (
          <>
            <Alert tone="info">{t("signup.doneMessage")}</Alert>
            <button className="primary-button auth-submit" onClick={() => onNavigate("/login")}>{t("signup.goLogin")}</button>
          </>
        ) : settings.data && !emailPasswordAllowed ? (
          <>
            <Alert tone="warn">{t("signup.disabled")}</Alert>
            <button className="primary-button auth-submit" onClick={() => onNavigate("/login")}>{t("signup.goLogin")}</button>
          </>
        ) : (
          <>
            <p className="auth-card-note">{t("signup.subtitle")}</p>
            {error ? <Alert tone="error">{error}</Alert> : null}
            <FormField label={t("iam.users.firstName")} value={firstName} onChange={(e) => setFirstName(e.target.value)} />
            <FormField label={t("iam.users.lastName")} value={lastName} onChange={(e) => setLastName(e.target.value)} />
            <FormField label={t("iam.users.email")} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <FormField label={t("account.newPassword")} type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button className="primary-button auth-submit" disabled={busy || !emailOk(email) || password.length < 8} onClick={submit}>
              {busy ? t("common.loading") : t("signup.submit")}
            </button>
            <p className="auth-card-note">
              {t("signup.haveAccount")}{" "}
              <a href="/login" onClick={(e) => { e.preventDefault(); onNavigate("/login"); }}>{t("signup.loginLink")}</a>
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
