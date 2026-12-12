import { Navigate, Route, Routes } from "react-router-dom";
import { Bell, EyeOff, Fingerprint, History, Mail, Radar, Rocket, ShieldCheck, Copy } from "lucide-react";
import { AppShell } from "../layout/AppShell";
import { RequireAuth, RedirectIfAuthenticated } from "./guards";
import { LoginPage } from "../../features/auth/LoginPage";
import { CallbackPage } from "../../features/auth/CallbackPage";
import { HomePage } from "../../features/home/HomePage";
import { ProfilePage } from "../../features/profile/ProfilePage";
import { ErrorPage } from "../../features/error/ErrorPage";
import { ComingSoonPage } from "../../features/placeholder/ComingSoonPage";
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

/**
 * /login and /login/callback stay OUTSIDE RequireAuth/RedirectIfAuthenticated
 * guards — the callback must be reachable while the user is still
 * unauthenticated by definition. Only /login gets RedirectIfAuthenticated.
 *
 * Sidebar routes without a ported feature render ComingSoonPage — the nav,
 * breadcrumb, and design are live; the feature is pending.
 */
export function AppRoutes() {
  return (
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
        <Route path="/" element={<HomePage />} />
        <Route path="/profile" element={<ProfilePage />} />

        {/* Logic group — ported features */}
        <Route path="/logic" element={<LogicOverviewPage />} />
        <Route path="/schedules" element={<SchedulesPage />} />
        <Route path="/workflow" element={<WorkflowPage />} />
        <Route path="/functions" element={<FunctionsPage />} />
        <Route path="/proxy" element={<ProxyPage />} />

        {/* OS group */}
        <Route path="/secrets" element={<ComingSoonPage icon={EyeOff} labelKey="nav.secrets" />} />
        <Route path="/captcha" element={<ComingSoonPage icon={ShieldCheck} labelKey="nav.captcha" />} />
        <Route path="/channels" element={<ComingSoonPage icon={Bell} labelKey="nav.channels" />} />
        <Route path="/oidc" element={<ComingSoonPage icon={Fingerprint} labelKey="nav.oidc" />} />
        <Route path="/releases" element={<ComingSoonPage icon={Rocket} labelKey="nav.releases" />} />
        <Route path="/mail" element={<ComingSoonPage icon={Mail} labelKey="nav.mail" />} />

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
        <Route path="/api-audit" element={<ComingSoonPage icon={Radar} labelKey="nav.apiAudit" />} />
        <Route path="/audit-history" element={<ComingSoonPage icon={History} labelKey="nav.auditHistory" />} />
        <Route path="/duplicate-api-audit" element={<ComingSoonPage icon={Copy} labelKey="nav.duplicateApiAudit" />} />

        <Route path="*" element={<ErrorPage />} />
      </Route>
    </Routes>
  );
}
