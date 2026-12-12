import { ChevronLeft, ChevronRight, KeyRound, Pencil, Plus, ShieldCheck } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { ActionButton } from "../../shared/ui/ActionButton";
import { Alert } from "../../shared/ui/Alert";
import { DataTable } from "../../shared/ui/DataTable";
import type { Column } from "../../shared/ui/DataTable";
import { EmptyState } from "../../shared/ui/EmptyState";
import { FormField } from "../../shared/ui/FormField";
import { Modal } from "../../shared/ui/Modal";
import { PageHeader } from "../../shared/ui/PageHeader";
import { Skeleton } from "../../shared/ui/Skeleton";
import { describeIamError, getRoleDetail, type IamRole } from "./iamApi";
import { useIamMutations, useIamQuery } from "./useIam";
import { useAdminAccess } from "./usePermissions";

const PAGE_SIZE = 20;

export function RolesPage() {
  const { t } = useLocalization();
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [assignFor, setAssignFor] = useState<IamRole | null>(null);
  const [editingRole, setEditingRole] = useState<IamRole | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const list = useIamQuery<IamRole>("roles", page, PAGE_SIZE);
  const mutations = useIamMutations();
  const { can } = useAdminAccess();
  const canManage = can("Manage Roles", "mutate-roles");

  const columns: Column<IamRole>[] = [
    { key: "name", header: t("iam.roles.name"), render: (role) => <span>{role.name ?? "—"}</span> },
    { key: "description", header: t("iam.roles.description"), render: (role) => <span>{role.description ?? "—"}</span> },
    {
      key: "permissions",
      header: t("iam.roles.permissions"),
      render: (role) => <span className="chip">{String(role.permissions?.length ?? 0)}</span>
    },
    {
      key: "row-actions",
      header: "",
      render: (role) => (
        <div className="row-actions">
          {canManage ? <ActionButton variant="icon" title={t("iam.roles.edit")} onClick={() => setEditingRole(role)} icon={<Pencil size={15} />} /> : null}
          {canManage ? <ActionButton variant="icon" title={t("iam.roles.assignTitle")} onClick={() => setAssignFor(role)} icon={<ShieldCheck size={15} />} /> : null}
        </div>
      )
    }
  ];

  const totalCount = list.data?.totalCount ?? 0;
  const hasNext = page * PAGE_SIZE < totalCount;

  return (
    <section>
      <PageHeader
        title={t("iam.roles.title")}
        subtitle={t("iam.roles.subtitle")}
        actions={canManage ? <ActionButton onClick={() => setCreateOpen(true)} icon={<Plus size={16} />}>{t("iam.roles.create")}</ActionButton> : undefined}
      />

      {actionError ? <div style={{ margin: "12px 0" }}><Alert tone="error">{actionError}</Alert></div> : null}

      {list.isLoading ? (
        <div className="panel"><Skeleton className="skeleton-line-lg" /><Skeleton className="skeleton-line" /><Skeleton className="skeleton-line" /></div>
      ) : list.isError ? (
        <Alert tone="error">{list.error instanceof Error ? list.error.message : t("common.error")}</Alert>
      ) : (list.data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={<KeyRound size={28} />} title={t("iam.roles.emptyTitle")} description={t("iam.roles.emptyDesc")} />
      ) : (
        <>
          <DataTable columns={columns} rows={list.data?.items ?? []} />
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

      {createOpen ? (
        <CreateRoleModal
          busy={mutations.createRole.isPending}
          onClose={() => setCreateOpen(false)}
          onSubmit={(input) => {
            setActionError(null);
            mutations.createRole.mutate(input, {
              onSuccess: () => setCreateOpen(false),
              onError: (err) => setActionError(describeIamError(err))
            });
          }}
        />
      ) : null}

      {editingRole ? (
        <EditRoleModal
          role={editingRole}
          busy={mutations.updateRole.isPending}
          onClose={() => setEditingRole(null)}
          onSubmit={(input) => {
            setActionError(null);
            mutations.updateRole.mutate(
              { role: editingRole, input },
              { onSuccess: () => setEditingRole(null), onError: (err) => setActionError(describeIamError(err)) }
            );
          }}
        />
      ) : null}

      {assignFor ? (
        <AssignPermissionsModal
          role={assignFor}
          busy={mutations.updateRolePermissions.isPending}
          onClose={() => setAssignFor(null)}
          onSubmit={(add, remove) => {
            setActionError(null);
            mutations.updateRolePermissions.mutate(
              { role: assignFor, add, remove },
              { onSuccess: () => setAssignFor(null), onError: (err) => setActionError(describeIamError(err)) }
            );
          }}
        />
      ) : null}
    </section>
  );
}

// Edit role modal: rename / re-describe an existing role (addressed by slug).
function EditRoleModal({ role, busy, onClose, onSubmit }: {
  role: IamRole;
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: { name: string; description: string }) => void;
}) {
  const { t } = useLocalization();
  const detail = useQuery({ queryKey: ["iam", "role-detail", String(role.itemId)], queryFn: () => getRoleDetail(role) });
  const [name, setName] = useState(() => detail.data?.name ?? role.name ?? "");
  const [description, setDescription] = useState(() => detail.data?.description ?? "");

  return (
    <Modal title={`${t("iam.roles.edit")} — ${role.name ?? ""}`} onClose={onClose}>
      {detail.isLoading ? <Skeleton className="skeleton-line" /> : null}
      <FormField label={t("iam.roles.name")} value={name} onChange={(event) => setName(event.target.value)} autoFocus />
      <FormField label={t("iam.roles.description")} value={description} onChange={(event) => setDescription(event.target.value)} />
      <div className="modal-actions">
        <button className="icon-button" onClick={onClose}>{t("common.cancel")}</button>
        <button className="primary-button" disabled={busy || !name.trim()} onClick={() => onSubmit({ name: name.trim(), description: description.trim() })}>
          {busy ? t("records.saving") : t("common.save")}
        </button>
      </div>
    </Modal>
  );
}

function CreateRoleModal({ busy, onClose, onSubmit }: {
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: { name: string; description: string }) => void;
}) {
  const { t } = useLocalization();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  return (
    <Modal title={t("iam.roles.create")} onClose={onClose}>
      <FormField label={t("iam.roles.name")} value={name} onChange={(event) => setName(event.target.value)} autoFocus />
      <FormField label={t("iam.roles.description")} value={description} onChange={(event) => setDescription(event.target.value)} />
      <div className="modal-actions">
        <button className="icon-button" onClick={onClose}>{t("common.cancel")}</button>
        <button className="primary-button" disabled={busy || !name.trim()} onClick={() => onSubmit({ name: name.trim(), description: description.trim() })}>
          {busy ? t("records.saving") : t("common.save")}
        </button>
      </div>
    </Modal>
  );
}

function AssignPermissionsModal({ role, busy, onClose, onSubmit }: {
  role: IamRole;
  busy: boolean;
  onClose: () => void;
  onSubmit: (add: string[], remove: string[]) => void;
}) {
  const { t } = useLocalization();
  const [selected, setSelected] = useState<string[] | null>(null);
  const permissionsQuery = useIamQuery<{ name?: string }>("permissions", 1, 100);
  const detail = useQuery({ queryKey: ["iam", "role-detail", String(role.itemId)], queryFn: () => getRoleDetail(role) });

  const permissionNames = (permissionsQuery.data?.items ?? []).map((permission) => permission.name ?? "").filter(Boolean);
  const current = detail.data?.permissionNames ?? [];
  const effective = selected ?? current;
  const add = effective.filter((name) => !current.includes(name));
  const remove = current.filter((name) => !effective.includes(name));
  const loading = permissionsQuery.isPending || detail.isPending;

  return (
    <Modal title={`${t("iam.roles.assignTitle")} — ${role.name ?? ""}`} onClose={onClose}>
      <Alert tone="info">{t("iam.roles.assignInfo")}</Alert>
      {permissionsQuery.isError ? (
        <Alert tone="error">{permissionsQuery.error instanceof Error ? permissionsQuery.error.message : t("common.error")}</Alert>
      ) : null}
      <div className="form-field">
        <span>{t("iam.roles.permissions")}</span>
        {loading ? (
          <Skeleton className="skeleton-line" />
        ) : (
          <div className="chips">
            {permissionNames.map((name) => (
              <button
                key={name}
                className={`schema-tab${effective.includes(name) ? " schema-tab-active" : ""}`}
                onClick={() => setSelected((state) => {
                  const base = state ?? current;
                  return base.includes(name) ? base.filter((entry) => entry !== name) : [...base, name];
                })}
              >
                {name}
              </button>
            ))}
            {permissionNames.length === 0 ? <span className="muted">{t("iam.permissions.emptyTitle")}</span> : null}
          </div>
        )}
      </div>
      <div className="modal-actions">
        <button className="icon-button" onClick={onClose}>{t("common.cancel")}</button>
        <button className="primary-button" disabled={busy || loading || (add.length === 0 && remove.length === 0)} onClick={() => onSubmit(add, remove)}>
          {busy ? t("records.saving") : t("iam.roles.assignApply")}
        </button>
      </div>
    </Modal>
  );
}
