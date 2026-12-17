import { useEffect } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { AppShell } from "../layout/AppShell";
import { RequireAuth, RedirectIfAuthenticated } from "./guards";
import { LoginPage } from "../../features/auth/LoginPage";
import { CallbackPage } from "../../features/auth/CallbackPage";
import { OverviewPage } from "../../features/overview/OverviewPage";
import { ProfilePage } from "../../features/profile/ProfilePage";
import { ErrorPage } from "../../features/error/ErrorPage";
import { IamOverviewPage } from "../../features/iam/IamOverviewPage";
import { UsersPage } from "../../features/iam/UsersPage";
import { RolesPage } from "../../features/iam/RolesPage";
import { PermissionsPage } from "../../features/iam/PermissionsPage";
import { DataOverviewPage } from "../../features/data/DataOverviewPage";
import { DataModelPage } from "../../features/data/DataModelPage";
import { RecordsPage } from "../../features/records/RecordsPage";
import { StoragePage } from "../../features/storage/StoragePage";
import { StorageProviderPage } from "../../features/storage/StorageProviderPage";
import { OrganizationsPage } from "../../features/organizations/OrganizationsPage";
import { MfaPolicyPage } from "../../features/mfa/MfaPolicyPage";
import { LogicOverviewPage } from "../../features/logic/LogicOverviewPage";
import { SchedulesPage } from "../../features/schedules/SchedulesPage";
import { WorkflowPage } from "../../features/workflow/WorkflowPage";
import { FunctionsPage } from "../../features/functions/FunctionsPage";
import { ProxyPage } from "../../features/proxy/ProxyPage";
import { SecretsPage } from "../../features/secrets/SecretsPage";
import { CaptchaPage } from "../../features/os/CaptchaPage";
import { ChannelsPage } from "../../features/os/ChannelsPage";
import { OidcClientsPage } from "../../features/os/OidcClientsPage";
import { ReleasesPage } from "../../features/os/ReleasesPage";
import { MailPage } from "../../features/mail/MailPage";
import { ApiAuditPage } from "../../features/api-audit/ApiAuditPage";
import { DuplicateApiAuditPage } from "../../features/api-audit/DuplicateApiAuditPage";
import { AuditHistoryPage } from "../../features/audit-history/AuditHistoryPage";

/**
 * /login and /login/callback stay OUTSIDE RequireAuth/RedirectIfAuthenticated
 * guards — the callback must be reachable while the user is still
 * unauthenticated by definition. Only /login gets RedirectIfAuthenticated.
 *
 * Sidebar routes without a ported feature render ComingSoonPage — the nav,
 * breadcrumb, and design are live; the feature is pending.
 */

// The chat assistant's navigate_app tool asks the console to open a page
// by dispatching this window event — the tool has no router access of
// its own (ported from the reference app's router).
function ChatNavigateListener() {
  const navigate = useNavigate();
  useEffect(() => {
    const onAppNavigate = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (typeof detail === "string" && detail.startsWith("/")) navigate(detail);
    };
    window.addEventListener("blocks:navigate", onAppNavigate);
    return () => window.removeEventListener("blocks:navigate", onAppNavigate);
  }, [navigate]);
  return null;
}

export function AppRoutes() {
  return (
    <>
      <ChatNavigateListener />
      <Routes>
      <Route
        path="/login"
        element={
          <RedirectIfAuthenticated>
            <LoginPage />
          </RedirectIfAuthenticated>
        }
      />
      <Route path="/login/callback" element={<CallbackPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route path="/" element={<OverviewPage />} />
        <Route path="/profile" element={<ProfilePage />} />

        {/* Logic group — ported features */}
        <Route path="/logic" element={<LogicOverviewPage />} />
        <Route path="/schedules" element={<SchedulesPage />} />
        <Route path="/workflow" element={<WorkflowPage />} />
        <Route path="/functions" element={<FunctionsPage />} />
        <Route path="/proxy" element={<ProxyPage />} />

        {/* OS group */}
        <Route path="/secrets" element={<SecretsPage />} />
        <Route path="/captcha" element={<CaptchaPage />} />
        <Route path="/channels" element={<ChannelsPage />} />
        <Route path="/oidc" element={<OidcClientsPage />} />
        <Route path="/releases" element={<ReleasesPage />} />
        <Route path="/mail" element={<MailPage />} />

        {/* IAM group */}
        <Route path="/iam" element={<IamOverviewPage />} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="/roles" element={<RolesPage />} />
        <Route path="/permissions" element={<PermissionsPage />} />
        <Route path="/organizations" element={<OrganizationsPage />} />
        <Route path="/mfa" element={<MfaPolicyPage />} />

        {/* Data group — /schemas has the live schema list; the rest are pending */}
        <Route path="/data" element={<DataOverviewPage />} />
        <Route path="/records" element={<RecordsPage />} />
        <Route path="/storage" element={<StoragePage />} />
        <Route path="/schemas" element={<DataModelPage />} />
        <Route path="/provider" element={<StorageProviderPage />} />
        <Route path="/assets" element={<Navigate to="/records" replace />} />

        {/* Audit consoles */}
        <Route path="/api-audit" element={<ApiAuditPage />} />
        <Route path="/audit-history" element={<AuditHistoryPage />} />
        <Route path="/duplicate-api-audit" element={<DuplicateApiAuditPage />} />

        <Route path="*" element={<ErrorPage />} />
      </Route>
      </Routes>
    </>
  );
}
