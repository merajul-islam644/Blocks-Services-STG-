import { Building2, ChevronLeft, ChevronRight, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { ActionButton } from "../../shared/ui/ActionButton";
import { Alert } from "../../shared/ui/Alert";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { DataTable } from "../../shared/ui/DataTable";
import type { Column } from "../../shared/ui/DataTable";
import { EmptyState } from "../../shared/ui/EmptyState";
import { FormField } from "../../shared/ui/FormField";
import { Modal } from "../../shared/ui/Modal";
import { PageHeader } from "../../shared/ui/PageHeader";
import { SearchBox } from "../../shared/ui/SearchBox";
import { Skeleton } from "../../shared/ui/Skeleton";
import { StatusPill } from "../../shared/ui/StatusPill";
import { Switch } from "../../shared/ui/Switch";
import { describeIamError } from "../iam/iamApi";
import { useIamQuery } from "../iam/useIam";
import { useAdminAccess } from "../iam/usePermissions";
import type { Org, SignupSettings } from "./orgsApi";
import { useAllOrganizations, useMyOrganizations, useOrganization, useOrgActions, useOrgConfig, useSignupSettings } from "./useOrgs";

const PAGE_SIZE = 20;

export function OrganizationsPage() {
  const { t } = useLocalization();
  const auth = useAuth();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Org | null>(null);
  const [enableMultiOrg, setEnableMultiOrg] = useState(false);
  const [policyPatch, setPolicyPatch] = useState<{ label: string; patch: Record<string, unknown> } | null>(null);
  const [switchTarget, setSwitchTarget] = useState<Org | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const activeOrgId = typeof auth.claims?.org_id === "string" ? auth.claims.org_id : undefined;
  const myOrgs = useMyOrganizations(auth.status === "authenticated");
  const all = useAllOrganizations(search, page, PAGE_SIZE);
  const config = useOrgConfig();
  const mutations = useOrgActions();
  const { can } = useAdminAccess();
  const canManage = can("Manage Organizations", "Manage Users", "administrator");

  const multiOrgEnabled = Boolean(config.data?.isMultiOrgEnabled);
  const totalCount = all.data?.totalCount ?? 0;
  const hasNext = page * PAGE_SIZE < totalCount;

  function onError(err: unknown) {
    setActionError(describeIamError(err));
  }

  const columns: Column<Org>[] = [
    { key: "name", header: t("orgs.name"), render: (org) => <span>{org.name ?? "—"}</span> },
    { key: "description", header: t("iam.roles.description"), render: (org) => <span>{String(org.description ?? "—")}</span> },
    { key: "itemId", header: "Id", render: (org) => <span className="mono">{org.itemId ?? "—"}</span> },
    {
      key: "row-actions",
      header: "",
      render: (org) => (
        <div className="row-actions">
          {canManage ? <ActionButton variant="icon" title={t("orgs.edit")} onClick={() => setEditing(org)} icon={<Pencil size={15} />} /> : null}
        </div>
      )
    }
  ];

  return (
    <section>
      <PageHeader
        title={t("orgs.title")}
        subtitle={t("orgs.subtitle")}
        actions={
          <span title={multiOrgEnabled ? undefined : t("orgs.createDisabledHint")}>
            <ActionButton
              onClick={() => setCreateOpen(true)}
              disabled={!multiOrgEnabled || !canManage}
              icon={<Plus size={16} />}
            >
              {t("orgs.create")}
            </ActionButton>
          </span>
        }
      />

      {actionError ? <div style={{ margin: "12px 0" }}><Alert tone="error">{actionError}</Alert></div> : null}

      {myOrgs.isLoading ? (
        <div className="panel"><Skeleton className="skeleton-line-lg" /></div>
      ) : (
        <div className="panel">
          <div className="panel-title"><Building2 size={16} /><span>{t("orgs.myTitle")}</span></div>
          {(myOrgs.data?.length ?? 0) === 0 ? (
            <p className="muted">{t("orgs.myEmpty")}</p>
          ) : (
            <ul className="service-list">
              {(myOrgs.data ?? []).map((org) => {
                const active = activeOrgId != null && (org.itemId === activeOrgId || org.name === activeOrgId);
                return (
                  <li key={org.itemId ?? org.name} className="service-row">
                    <span className="service-text">
                      <strong>{org.name ?? "—"}</strong>
                      {org.description ? <span className="muted">{String(org.description)}</span> : null}
                    </span>
                    {active ? (
                      <StatusPill tone="good" children={t("orgs.active")} />
                    ) : multiOrgEnabled ? (
                      <ActionButton onClick={() => setSwitchTarget(org)}>{t("orgs.switchTo")}</ActionButton>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          {!multiOrgEnabled ? <p className="muted" style={{ marginTop: 8 }}>{t("orgs.multiOrgOffNote")}</p> : null}
        </div>
      )}

      <OrgConfigPanel config={config} mutations={mutations} onPatch={setPolicyPatch} multiOrgEnabled={multiOrgEnabled} onEnableMultiOrg={() => setEnableMultiOrg(true)} />

      <SignupPolicyPanel mutations={mutations} />

      <PageHeader title={t("orgs.allTitle")} subtitle={t("orgs.allSubtitle")} />

      <SearchBox value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("orgs.search")} />

      {all.isLoading ? (
        <div className="panel"><Skeleton className="skeleton-line-lg" /><Skeleton className="skeleton-line" /><Skeleton className="skeleton-line" /></div>
      ) : all.isError ? (
        <Alert tone="error">{all.error instanceof Error ? all.error.message : t("common.error")}</Alert>
      ) : (all.data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={<Building2 size={28} />} title={t("orgs.allEmptyTitle")} description={t("orgs.allEmptyDesc")} />
      ) : (
        <>
          <DataTable columns={columns} rows={all.data?.items ?? []} />
          <div className="pagination">
            <span className="pagination-count">{t("iam.users.count").replace("{n}", String(totalCount))}</span>
            <div className="pagination-controls">
              <button className="icon-button" disabled={page === 1} onClick={() => setPage((p) => Math.max(1, p - 1))} aria-label={t("iam.users.prev")}>
                <ChevronLeft size={16} />
              </button>
              <span className="pagination-count">{page}</span>
              <button className="icon-button" disabled={!hasNext} onClick={() => setPage((p) => p + 1)} aria-label={t("iam.users.next")}>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </>
      )}

      {createOpen ? <CreateOrgModal busy={mutations.create.isPending} onClose={() => setCreateOpen(false)} onSubmit={(input) => {
        setActionError(null);
        mutations.create.mutate(input, { onSuccess: () => setCreateOpen(false), onError });
      }} /> : null}

      {editing ? <EditOrgModal org={editing} busy={mutations.update.isPending} onClose={() => setEditing(null)} onSubmit={(organizationId, patch) => {
        setActionError(null);
        mutations.update.mutate({ organizationId, patch }, { onSuccess: () => setEditing(null), onError });
      }} /> : null}

      {enableMultiOrg ? (
        <ConfirmDialog
          confirmLabel={t("orgs.enableMultiOrg")}
          danger={false}
          title={t("orgs.enableMultiOrg")}
          message={t("orgs.enableMultiOrgMessage")}
          onCancel={() => setEnableMultiOrg(false)}
          onConfirm={() => {
            setActionError(null);
            mutations.saveConfig.mutate(
              { current: config.data ?? {}, patch: { isMultiOrgEnabled: true, consentForMultiOrgEnable: true } },
              { onSuccess: () => setEnableMultiOrg(false), onError }
            );
          }}
        />
      ) : null}

      {policyPatch ? (
        <ConfirmDialog
          confirmLabel={t("orgs.policy.apply")}
          danger={false}
          title={t("orgs.policyConfirmTitle")}
          message={`${t("orgs.policyConfirmMessage")} ${policyPatch.label}.`}
          onCancel={() => setPolicyPatch(null)}
          onConfirm={() => {
            setActionError(null);
            mutations.saveConfig.mutate(
              { current: config.data ?? {}, patch: policyPatch.patch },
              { onSuccess: () => setPolicyPatch(null), onError }
            );
          }}
        />
      ) : null}

      {switchTarget ? (
        <ConfirmDialog
          confirmLabel={t("orgs.switchTo")}
          danger={false}
          title={t("orgs.switchTitle")}
          message={`${t("orgs.switchMessage")} "${switchTarget.name ?? ""}".`}
          onCancel={() => setSwitchTarget(null)}
          onConfirm={() => {
            setActionError(null);
            mutations.switch.mutate(String(switchTarget.itemId), { onSuccess: () => setSwitchTarget(null), onError });
          }}
        />
      ) : null}
    </section>
  );
}

// Signup policy panel: what the public signup page allows. Saving replaces
// ALL FOUR stored fields, so the panel always submits the complete settings.
function SignupPolicyPanel({ mutations }: { mutations: ReturnType<typeof useOrgActions> }) {
  const { t } = useLocalization();
  const settings = useSignupSettings();
  const rolesQuery = useIamQuery<{ name?: string }>("roles", 1, 100);
  const permissionsQuery = useIamQuery<{ name?: string }>("permissions", 1, 200);
  const [draft, setDraft] = useState<SignupSettings | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [editingLists, setEditingLists] = useState<"roles" | "permissions" | null>(null);

  const current: SignupSettings = draft ?? settings.data ?? {
    emailPasswordSignUp: false,
    ssoSignUp: false,
    defaultRolesOnSignUp: [],
    defaultPermissionsOnSignUp: []
  };
  const roleNames = (rolesQuery.data?.items ?? []).map((role) => role.name ?? "").filter(Boolean);
  const permissionNames = (permissionsQuery.data?.items ?? []).map((permission) => permission.name ?? "").filter(Boolean);

  const dirty =
    Boolean(settings.data) &&
    (current.emailPasswordSignUp !== settings.data!.emailPasswordSignUp ||
      current.ssoSignUp !== settings.data!.ssoSignUp ||
      current.defaultRolesOnSignUp.join(",") !== settings.data!.defaultRolesOnSignUp.join(",") ||
      current.defaultPermissionsOnSignUp.join(",") !== settings.data!.defaultPermissionsOnSignUp.join(","));

  function toggle(key: "emailPasswordSignUp" | "ssoSignUp") {
    setDraft({ ...current, [key]: !current[key] });
  }

  function toggleInList(key: "defaultRolesOnSignUp" | "defaultPermissionsOnSignUp", name: string) {
    const list = current[key];
    setDraft({ ...current, [key]: list.includes(name) ? list.filter((entry) => entry !== name) : [...list, name] });
  }

  function listEditor(key: "defaultRolesOnSignUp" | "defaultPermissionsOnSignUp", names: string[]) {
    return (
      <div className="chips">
        {names.map((name) => (
          <button
            key={name}
            className={`schema-tab${current[key].includes(name) ? " schema-tab-active" : ""}`}
            onClick={() => toggleInList(key, name)}
          >
            {name}
          </button>
        ))}
        {names.length === 0 ? <span className="muted">{t("iam.users.noRolesYet")}</span> : null}
      </div>
    );
  }

  if (settings.isLoading) {
    return (
      <div className="panel">
        <div className="panel-title"><Building2 size={16} /><span>{t("orgs.signupTitle")}</span></div>
        <Skeleton className="skeleton-line" />
      </div>
    );
  }
  if (settings.isError) {
    return (
      <div className="panel">
        <div className="panel-title"><Building2 size={16} /><span>{t("orgs.signupTitle")}</span></div>
        <Alert tone="error">{settings.error instanceof Error ? settings.error.message : t("common.error")}</Alert>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-title"><Building2 size={16} /><span>{t("orgs.signupTitle")}</span></div>
      <p className="muted">{t("orgs.signupSubtitle")}</p>
      <ul className="service-list">
        <li className="service-row">
          <span className="service-text"><strong>{t("orgs.signup.emailPassword")}</strong></span>
          <Switch checked={current.emailPasswordSignUp} label={t("orgs.signup.emailPassword")} onChange={(_next) => toggle("emailPasswordSignUp")} />
        </li>
        <li className="service-row">
          <span className="service-text"><strong>{t("orgs.signup.sso")}</strong></span>
          <Switch checked={current.ssoSignUp} label={t("orgs.signup.sso")} onChange={(_next) => toggle("ssoSignUp")} />
        </li>
        <li className="service-row">
          <span className="service-text">
            <strong>{t("orgs.signup.defaultRoles")}</strong>
            <span className="muted">{current.defaultRolesOnSignUp.join(", ") || "—"}</span>
          </span>
          <ActionButton variant="icon" title={t("orgs.signup.edit")} onClick={() => setEditingLists(editingLists === "roles" ? null : "roles")} icon={<Pencil size={15} />} />
        </li>
        {editingLists === "roles" ? (
          <li className="service-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
            {listEditor("defaultRolesOnSignUp", roleNames)}
          </li>
        ) : null}
        <li className="service-row">
          <span className="service-text">
            <strong>{t("orgs.signup.defaultPermissions")}</strong>
            <span className="muted">{current.defaultPermissionsOnSignUp.join(", ") || "—"}</span>
          </span>
          <ActionButton variant="icon" title={t("orgs.signup.edit")} onClick={() => setEditingLists(editingLists === "permissions" ? null : "permissions")} icon={<Pencil size={15} />} />
        </li>
        {editingLists === "permissions" ? (
          <li className="service-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
            {listEditor("defaultPermissionsOnSignUp", permissionNames)}
          </li>
        ) : null}
        <li className="service-row">
          <span className="service-text"><strong>{t("common.save")}</strong></span>
          <ActionButton disabled={!dirty} onClick={() => setConfirming(true)}>{t("orgs.signup.save")}</ActionButton>
        </li>
      </ul>

      {confirming ? (
        <ConfirmDialog
          confirmLabel={t("orgs.signup.save")}
          danger={false}
          title={t("orgs.signup.confirmTitle")}
          message={`${t("orgs.signup.confirmMessage")} ${t("orgs.signup.emailPassword")}: ${current.emailPasswordSignUp ? t("common.yes") : t("common.no")}, ${t("orgs.signup.sso")}: ${current.ssoSignUp ? t("common.yes") : t("common.no")}, ${t("orgs.signup.defaultRoles")}: ${current.defaultRolesOnSignUp.length}, ${t("orgs.signup.defaultPermissions")}: ${current.defaultPermissionsOnSignUp.length}.`}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            mutations.saveSignupSettings.mutate(current, { onSuccess: () => { setConfirming(false); setDraft(null); setEditingLists(null); } });
          }}
        />
      ) : null}
    </div>
  );
}

// Organization policy panel: multi-org plus the org-creation and uniqueness
// toggles from organizations config. Every toggle asks for confirmation with
// the exact change before saving (tenant-wide effect).
function OrgConfigPanel({ config, onPatch, multiOrgEnabled, onEnableMultiOrg }: {
  config: { isLoading: boolean; isError: boolean; data?: Record<string, unknown>; error: unknown };
  mutations: ReturnType<typeof useOrgActions>;
  onPatch: (patch: { label: string; patch: Record<string, unknown> }) => void;
  multiOrgEnabled: boolean;
  onEnableMultiOrg: () => void;
}) {
  const { t } = useLocalization();
  const data = config.data ?? {};

  const toggles: { key: string; labelKey: Parameters<typeof t>[0]; value: boolean }[] = [
    { key: "allowOrgCreationFromSignup", labelKey: "orgs.policy.creationSignup", value: Boolean(data.allowOrgCreationFromSignup) },
    { key: "allowOrgCreationFromPortal", labelKey: "orgs.policy.creationPortal", value: Boolean(data.allowOrgCreationFromPortal) },
    { key: "allowOrgCreationFromCloud", labelKey: "orgs.policy.creationCloud", value: Boolean(data.allowOrgCreationFromCloud) },
    { key: "allowOrgCreationFromConstruct", labelKey: "orgs.policy.creationConstruct", value: Boolean(data.allowOrgCreationFromConstruct) },
    { key: "orgNameUniqueness", labelKey: "orgs.policy.nameUniqueness", value: Boolean(data.orgNameUniqueness) }
  ];

  return (
    <div className="panel">
      <div className="panel-title"><Building2 size={16} /><span>{t("orgs.configTitle")}</span></div>
      {config.isLoading ? (
        <Skeleton className="skeleton-line" />
      ) : config.isError ? (
        <Alert tone="error">{config.error instanceof Error ? config.error.message : t("common.error")}</Alert>
      ) : (
        <>
          <div className="service-row">
            <span className="service-text"><strong>{t("orgs.multiOrg")}</strong></span>
            <Switch
              checked={multiOrgEnabled}
              label={t("orgs.multiOrg")}
              onChange={(next) => (next ? onEnableMultiOrg() : onPatch({ label: t("orgs.multiOrg"), patch: { isMultiOrgEnabled: false } }))}
            />
          </div>
          {toggles.map((toggle) => (
            <div key={toggle.key} className="service-row">
              <span className="service-text"><strong>{t(toggle.labelKey)}</strong></span>
              <Switch
                checked={toggle.value}
                label={t(toggle.labelKey)}
                onChange={(next) => onPatch({ label: t(toggle.labelKey), patch: { [toggle.key]: next } })}
              />
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function CreateOrgModal({ busy, onClose, onSubmit }: {
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: { name: string; description: string }) => void;
}) {
  const { t } = useLocalization();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  if (confirmed) {
    return (
      <ConfirmDialog
        confirmLabel={t("orgs.create")}
          danger={false}
          title={t("orgs.createConfirmTitle")}
        message={`${t("orgs.createConfirmMessage")}: "${name}"${description ? ` — ${description}` : ""}`}
        onCancel={() => setConfirmed(false)}
        onConfirm={() => onSubmit({ name: name.trim(), description: description.trim() })}
      />
    );
  }

  return (
    <Modal title={t("orgs.create")} onClose={onClose}>
      <FormField label={t("orgs.name")} value={name} onChange={(event) => setName(event.target.value)} autoFocus />
      <FormField label={t("iam.roles.description")} value={description} onChange={(event) => setDescription(event.target.value)} />
      <div className="modal-actions">
        <button className="icon-button" onClick={onClose}>{t("common.cancel")}</button>
        <button className="primary-button" disabled={busy || !name.trim()} onClick={() => setConfirmed(true)}>
          {busy ? t("records.saving") : t("common.next")}
        </button>
      </div>
    </Modal>
  );
}

// Edit modal prefills from the full organization record (organizations.get),
// not the list row, so every editable field is accurate.
function EditOrgModal({ org, busy, onClose, onSubmit }: {
  org: Org;
  busy: boolean;
  onClose: () => void;
  onSubmit: (organizationId: string, patch: Record<string, unknown>) => void;
}) {
  const { t } = useLocalization();
  const detail = useOrganization(org.itemId, true);
  const source = detail.data ?? org;
  const [name, setName] = useState(() => String(source.name ?? ""));
  const [description, setDescription] = useState(() => String(source.description ?? ""));
  const [email, setEmail] = useState(() => String(source.email ?? ""));
  const [phone, setPhone] = useState(() => String(source.phoneNumber ?? ""));
  const [website, setWebsite] = useState(() => String(source.websiteUrl ?? ""));
  const [confirmed, setConfirmed] = useState(false);

  const patch: Record<string, unknown> = {
    name: name.trim(),
    description: description.trim(),
    email: email.trim(),
    phoneNumber: phone.trim(),
    websiteUrl: website.trim()
  };

  const changed =
    patch.name !== (source.name ?? "") ||
    patch.description !== String(source.description ?? "") ||
    patch.email !== String(source.email ?? "") ||
    patch.phoneNumber !== phone ||
    patch.websiteUrl !== website;

  function field(label: string, value: string, setter: (next: string) => void) {
    return <FormField label={label} value={value} onChange={(event) => setter(event.target.value)} />;
  }

  if (confirmed) {
    return (
      <ConfirmDialog
        confirmLabel={t("common.save")}
          danger={false}
          title={t("orgs.editConfirmTitle")}
        message={`${t("orgs.editConfirmMessage")} "${patch.name}".`}
        onCancel={() => setConfirmed(false)}
        onConfirm={() => onSubmit(String(org.itemId), patch)}
      />
    );
  }

  return (
    <Modal title={`${t("orgs.edit")} — ${org.name ?? ""}`} onClose={onClose}>
      {detail.isLoading ? <Skeleton className="skeleton-line" /> : null}
      {field(t("orgs.name"), name, setName)}
      {field(t("iam.roles.description"), description, setDescription)}
      {field(t("orgs.email"), email, setEmail)}
      {field(t("orgs.phone"), phone, setPhone)}
      {field(t("orgs.website"), website, setWebsite)}
      <div className="modal-actions">
        <button className="icon-button" onClick={onClose}>{t("common.cancel")}</button>
        <button className="primary-button" disabled={busy || !changed || !name.trim()} onClick={() => setConfirmed(true)}>
          {busy ? t("records.saving") : t("common.next")}
        </button>
      </div>
    </Modal>
  );
}
