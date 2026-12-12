import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../app/providers/AuthProvider";
import { isLoginConfigured } from "../../lib/blocks/config";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { BlocksLogo } from "../../shared/ui/BlocksLogo";

export function LoginPage() {
  const { login } = useAuth();
  const { t } = useLocalization();
  const [searchParams] = useSearchParams();
  const [pending, setPending] = useState(false);

  const configured = isLoginConfigured();
  const returnTo = searchParams.get("returnTo") || "/";
  const callbackUrl = `${window.location.origin}/login/callback`;

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="auth-brand">
          <BlocksLogo size={22} />
          <span>{t("app.name", "Blocks Services")}</span>
        </div>
        <h2>{t("auth.title", "Sign in to continue")}</h2>
        <p>{t("app.tagline", "Built on SELISE Blocks")}</p>
        {configured ? (
          <button
            type="button"
            className="primary-button auth-submit"
            disabled={pending}
            onClick={() => {
              setPending(true);
              login(returnTo);
            }}
          >
            {pending ? t("common.loading", "Loading…") : t("auth.loginWith", "Sign in with Blocks")}
          </button>
        ) : (
          <div className="alert alert-warn" role="alert">
            {t("auth.loginConfiguredError", "Login is not configured. Register {callbackUrl} as a redirect URI on the OIDC client, then set VITE_BLOCKS_OIDC_CLIENT_ID in .env.").replace("{callbackUrl}", callbackUrl)}
          </div>
        )}
        <p className="auth-card-note">{t("auth.note", "You will be taken to the Blocks hosted login page.")}</p>
      </div>
    </div>
  );
}
