import { Ban, ChevronLeft, ChevronRight, Pencil, Play, Plus, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
import { describeIamError, getUserRoles, type IamUser } from "./iamApi";
void 0;
import { useIamMutations, useIamQuery } from "./useIam";
import { useAdminAccess } from "./usePermissions";

const PAGE_SIZE = 20;

export function UsersPage() {
  const { t } = useLocalization();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [rolesFor, setRolesFor] = useState<IamUser | null>(null);
  const [deactivating, setDeactivating] = useState<IamUser | null>(null);
  const [activating, setActivating] = useState<IamUser | null>(null);
  const [editing, setEditing] = useState<IamUser | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const list = useIamQuery<IamUser>("users", page, PAGE_SIZE);
  const mutations = useIamMutations();
  const { can } = useAdminAccess();
  const canManage = can("Manage Users", "mutate-users");

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const items = list.data?.items ?? [];
    if (!term) return items;
    return items.filter((user) =>
      [user.userName, user.email, user.firstName, user.lastName].some((field) => field?.toLowerCase().includes(term))
    );
  }, [list.data, search]);

  const columns: Column<IamUser>[] = [
    {
      key: "name",
      header: t("iam.users.name"),
      render: (user) => <span>{[user.firstName, user.lastName].filter(Boolean).join(" ") || user.userName || "—"}</span>
    },
    { key: "email", header: t("iam.users.email"), render: (user) => <span>{user.email ?? user.userName ?? "—"}</span> },
    {
      key: "roles",
      header: t("iam.users.roles"),
      render: (user) => (user.itemId ? <UserRolesCell userId={user.itemId} /> : <span className="muted">—</span>)
    },
    {
      key: "status",
      header: t("iam.users.status"),
      render: (user) => <StatusPill tone={user.active ? "good" : "neutral"}>{user.active ? t("iam.active") : t("iam.inactive")}</StatusPill>
    },
    {
      key: "row-actions",
      header: "",
      render: (user) => (
        <div className="row-actions">
          {canManage ? <ActionButton variant="icon" title={t("iam.users.edit")} onClick={() => setEditing(user)} icon={<Pencil size={15} />} /> : null}
          {canManage ? <ActionButton variant="icon" title={t("iam.users.editRoles")} onClick={() => setRolesFor(user)} icon={<Users size={15} />} /> : null}
          {user.active ? (
            <ActionButton variant="icon" title={t("iam.users.deactivate")} onClick={() => setDeactivating(user)} icon={<Ban size={15} />} />
          ) : (
            <ActionButton variant="icon" title={t("iam.users.activate")} onClick={() => setActivating(user)} icon={<Play size={15} />} />
          )}
        </div>
      )
    }
  ];

  const totalCount = list.data?.totalCount ?? 0;
  const hasNext = page * PAGE_SIZE < totalCount;

  return (
    <section>
      <PageHeader
        title={t("iam.users.title")}
        subtitle={t("iam.users.subtitle")}
        actions={canManage ? <ActionButton onClick={() => setInviteOpen(true)} icon={<Plus size={16} />}>{t("iam.users.invite")}</ActionButton> : undefined}
      />

      <SearchBox value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("iam.users.search")} />

      {actionError ? <div style={{ margin: "12px 0" }}><Alert tone="error">{actionError}</Alert></div> : null}

      {list.isLoading ? (
        <div className="panel"><Skeleton className="skeleton-line-lg" /><Skeleton className="skeleton-line" /><Skeleton className="skeleton-line" /></div>
      ) : list.isError ? (
        <Alert tone="error">{list.error instanceof Error ? list.error.message : t("common.error")}</Alert>
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Users size={28} />} title={t("iam.users.emptyTitle")} description={t("iam.users.emptyDesc")} />
      ) : (
        <>
          <DataTable columns={columns} rows={filtered} />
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

      {inviteOpen ? (
        <InviteUserModal
          busy={mutations.inviteUser.isPending}
          onClose={() => setInviteOpen(false)}
          onSubmit={(input) => {
            setActionError(null);
            mutations.inviteUser.mutate(input, {
              onSuccess: () => setInviteOpen(false),
              onError: (err) => setActionError(describeIamError(err))
            });
          }}
        />
      ) : null}

      {editing ? (
        <EditUserDialog
          user={editing}
          busy={mutations.updateUser.isPending}
          onClose={() => setEditing(null)}
          onSubmit={(patch) => {
            setActionError(null);
            mutations.updateUser.mutate(
              { itemId: String(editing.itemId), patch },
              { onSuccess: () => setEditing(null), onError: (err) => setActionError(describeIamError(err)) }
            );
          }}
        />
      ) : null}

      {rolesFor ? (
        <UserRolesModal
          user={rolesFor}
          busy={mutations.updateRoles.isPending}
          onClose={() => setRolesFor(null)}
          onSubmit={(roles) => {
            setActionError(null);
            mutations.updateRoles.mutate(
              { itemId: String(rolesFor.itemId), roles },
              { onSuccess: () => setRolesFor(null), onError: (err) => setActionError(describeIamError(err)) }
            );
          }}
        />
      ) : null}

      {deactivating ? (
        <ConfirmDialog
          confirmLabel={t("iam.users.deactivate")}
          title={t("iam.users.deactivateTitle")}
          message={t("iam.users.deactivateMessage")}
          onCancel={() => setDeactivating(null)}
          onConfirm={() => {
            setActionError(null);
            mutations.setActive.mutate(
              { itemId: String(deactivating.itemId), active: false },
              { onSuccess: () => setDeactivating(null), onError: (err) => setActionError(describeIamError(err)) }
            );
          }}
        />
      ) : null}

      {activating ? (
        <ActivateUserModal
          busy={mutations.setActive.isPending}
          onClose={() => setActivating(null)}
          onSubmit={(reason) => {
            setActionError(null);
            mutations.setActive.mutate(
              { itemId: String(activating.itemId), active: true, reason },
              { onSuccess: () => setActivating(null), onError: (err) => setActionError(describeIamError(err)) }
            );
          }}
        />
      ) : null}
    </section>
  );
}

function UserRolesCell({ userId }: { userId: string }) {
  // Roles are absent from the users LIST response — fetch them per user from
  // the detail GET, cached and invalidated together with the rest of IAM.
  const query = useQuery({ queryKey: ["iam", "user-roles", userId], queryFn: () => getUserRoles(userId), staleTime: 60_000 });

  if (query.isPending) return <Skeleton className="skeleton-line" />;
  if (query.isError) return <span className="muted">—</span>;
  const roleNames = query.data ?? [];

  return (
    <div className="chips">
      {roleNames.slice(0, 3).map((role) => <span key={role} className="chip">{role}</span>)}
      {roleNames.length === 0 ? <span className="muted">—</span> : null}
    </div>
  );
}

function InviteUserModal({ busy, onClose, onSubmit }: {
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: { email: string; firstName: string; lastName: string; roles: string[] }) => void;
}) {
  const { t } = useLocalization();
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [roles, setRoles] = useState<string[]>([]);
  const rolesQuery = useIamQuery<{ name?: string }>("roles", 1, 100);
  const roleNames = (rolesQuery.data?.items ?? []).map((role) => role.name ?? "").filter(Boolean);
  const emailOk = /.+@.+\..+/.test(email);

  return (
    <Modal title={t("iam.users.invite")} onClose={onClose}>
      <Alert tone="info">{t("iam.users.inviteInfo")}</Alert>
      <FormField label={t("iam.users.email")} type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoFocus />
      <div className="form-grid">
        <FormField label={t("iam.users.firstName")} value={firstName} onChange={(event) => setFirstName(event.target.value)} />
        <FormField label={t("iam.users.lastName")} value={lastName} onChange={(event) => setLastName(event.target.value)} />
      </div>
      <div className="form-field">
        <span>{t("iam.users.roles")}</span>
        <div className="chips">
          {roleNames.map((role) => (
            <button
              key={role}
              className={`schema-tab${roles.includes(role) ? " schema-tab-active" : ""}`}
              onClick={() => setRoles((state) => (state.includes(role) ? state.filter((entry) => entry !== role) : [...state, role]))}
            >
              {role}
            </button>
          ))}
          {roleNames.length === 0 ? <span className="muted">{t("iam.users.noRolesYet")}</span> : null}
        </div>
      </div>
      <div className="modal-actions">
        <button className="icon-button" onClick={onClose}>{t("common.cancel")}</button>
        <button className="primary-button" disabled={busy || !emailOk} onClick={() => onSubmit({ email, firstName, lastName, roles })}>
          {busy ? t("records.saving") : t("iam.users.invite")}
        </button>
      </div>
    </Modal>
  );
}

function UserRolesModal({ user, busy, onClose, onSubmit }: {
  user: IamUser;
  busy: boolean;
  onClose: () => void;
  onSubmit: (roles: string[]) => void;
}) {
  const { t } = useLocalization();
  const [roles, setRoles] = useState<string[] | null>(null);
  const rolesQuery = useIamQuery<{ name?: string }>("roles", 1, 100);
  const currentQuery = useQuery({ queryKey: ["iam", "user-roles", String(user.itemId)], queryFn: () => getUserRoles(String(user.itemId)) });
  const roleNames = (rolesQuery.data?.items ?? []).map((role) => role.name ?? "").filter(Boolean);
  const current = roles ?? currentQuery.data ?? [];

  useEffect(() => {
    if (currentQuery.data && roles === null) setRoles(currentQuery.data);
  }, [currentQuery.data, roles]);

  const loading = rolesQuery.isPending || currentQuery.isPending || roles === null;

  return (
    <Modal title={`${t("iam.users.editRoles")} — ${user.email ?? user.userName ?? ""}`} onClose={onClose}>
      <div className="form-field">
        <span>{t("iam.users.roles")}</span>
        <div className="chips">
          {roleNames.map((role) => (
            <button
              key={role}
              className={`schema-tab${current.includes(role) ? " schema-tab-active" : ""}`}
              disabled={loading}
              onClick={() => setRoles((state) => (state ?? []).includes(role) ? (state ?? []).filter((entry) => entry !== role) : [...(state ?? []), role])}
            >
              {role}
            </button>
          ))}
          {roleNames.length === 0 ? <span className="muted">{t("iam.users.noRolesYet")}</span> : null}
        </div>
      </div>
      <div className="modal-actions">
        <button className="icon-button" onClick={onClose}>{t("common.cancel")}</button>
        <button className="primary-button" disabled={busy || loading} onClick={() => onSubmit(current)}>
          {busy ? t("records.saving") : t("common.save")}
        </button>
      </div>
    </Modal>
  );
}

function ActivateUserModal({ busy, onClose, onSubmit }: {
  busy: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}) {
  const { t } = useLocalization();
  const [reason, setReason] = useState("");

  return (
    <Modal title={t("iam.users.activateTitle")} onClose={onClose}>
      <FormField label={t("iam.users.reason")} value={reason} onChange={(event) => setReason(event.target.value)} autoFocus />
      <div className="modal-actions">
        <button className="icon-button" onClick={onClose}>{t("common.cancel")}</button>
        <button className="primary-button" disabled={busy || !reason.trim()} onClick={() => onSubmit(reason.trim())}>
          {busy ? t("records.saving") : t("iam.users.activate")}
        </button>
      </div>
    </Modal>
  );
}

// Sparse patch against iam.users.update: only fields the admin touched are
// sent; an emptied field clears the stored value.
function EditUserDialog({ user, busy, onClose, onSubmit }: {
  user: IamUser;
  busy: boolean;
  onClose: () => void;
  onSubmit: (patch: { firstName?: string; lastName?: string; phoneNumber?: string }) => void;
}) {
  const { t } = useLocalization();
  const [firstName, setFirstName] = useState(user.firstName ?? "");
  const [lastName, setLastName] = useState(user.lastName ?? "");
  const [phone, setPhone] = useState(user.phoneNumber ?? "");

  const patch: { firstName?: string; lastName?: string; phoneNumber?: string } = {};
  if (firstName.trim() !== (user.firstName ?? "")) patch.firstName = firstName.trim();
  if (lastName.trim() !== (user.lastName ?? "")) patch.lastName = lastName.trim();
  if (phone.trim() !== (user.phoneNumber ?? "")) patch.phoneNumber = phone.trim();
  const changed = Object.keys(patch).length > 0;

  return (
    <Modal title={t("iam.users.editTitle")} onClose={onClose}>
      <FormField label={t("iam.users.firstName")} value={firstName} onChange={(event) => setFirstName(event.target.value)} autoFocus />
      <FormField label={t("iam.users.lastName")} value={lastName} onChange={(event) => setLastName(event.target.value)} />
      <FormField label={t("iam.users.phone")} value={phone} onChange={(event) => setPhone(event.target.value)} />
      <div className="modal-actions">
        <button className="icon-button" onClick={onClose}>{t("common.cancel")}</button>
        <button className="primary-button" disabled={busy || !changed} onClick={() => onSubmit(patch)}>
          {busy ? t("records.saving") : t("common.save")}
        </button>
      </div>
    </Modal>
  );
}
