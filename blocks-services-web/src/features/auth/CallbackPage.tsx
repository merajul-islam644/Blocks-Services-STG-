import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../app/providers/AuthProvider";
import { completeLogin } from "../../lib/blocks/auth";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";

export function CallbackPage() {
  const { refresh } = useAuth();
  const { t } = useLocalization();
  const [error, setError] = useState<string | null>(null);
  // One-shot guard: React 18 Strict Mode double-invokes effects in dev.
  const ranRef = useRef(false);

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;
    (async () => {
      const result = await completeLogin(window.location.href);
      if (!result.ok) {
        setError(result.message || t("auth.callbackError", "Sign-in failed. Please try again."));
        return;
      }
      await refresh();
      window.location.replace(result.returnTo);
    })().catch(() => setError(t("auth.callbackError", "Sign-in failed. Please try again.")));
  }, [refresh, t]);

  if (error) {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <div className="alert alert-error" role="alert">
            {error}
          </div>
          <a className="secondary-button auth-submit" href="/login">
            {t("auth.backToLogin", "Back to sign-in")}
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <span className="spinner" aria-hidden="true" />
        <p className="muted">{t("common.loading", "Loading…")}</p>
      </div>
    </div>
  );
}
