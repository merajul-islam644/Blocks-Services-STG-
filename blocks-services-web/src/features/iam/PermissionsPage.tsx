import { ChevronLeft, ChevronRight, Lock, Pencil, Plus } from "lucide-react";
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
import { describeIamError } from "./iamApi";
import type { IamPermission } from "./iamApi";
import { useIamMutations, useIamQuery } from "./useIam";
import { useAdminAccess } from "./usePermissions";

const PAGE_SIZE = 20;

export function PermissionsPage() {
  const { t } = useLocalization();
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<IamPermission | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const list = useIamQuery<IamPermission>("permissions", page, PAGE_SIZE);
  const mutations = useIamMutations();
  const { can } = useAdminAccess();
  const canManage = can("Manage Permissions", "mutate-permissions");

  const columns: Column<IamPermission>[] = [
    { key: "name", header: t("iam.permissions.name"), render: (permission) => <span className="mono">{permission.name ?? "—"}</span> },
    { key: "description", header: t("iam.permissions.description"), render: (permission) => <span>{permission.description ?? "—"}</span> },
    {
      key: "severity",
      header: t("iam.permissions.severity"),
      render: (permission) => (permission.severity ? <span className="chip">{permission.severity}</span> : <span className="muted">—</span>)
    },
    {
      key: "row-actions",
      header: "",
      render: (permission) => (
        <div className="row-actions">
          {canManage ? <ActionButton variant="icon" title={t("records.edit")} onClick={() => setEditing(permission)} icon={<Pencil size={15} />} /> : null}
        </div>
      )
    }
  ];

  const totalCount = list.data?.totalCount ?? 0;
  const hasNext = page * PAGE_SIZE < totalCount;

  return (
    <section>
      <PageHeader
        title={t("iam.permissions.title")}
        subtitle={t("iam.permissions.subtitle")}
        actions={canManage ? <ActionButton onClick={() => setCreateOpen(true)} icon={<Plus size={16} />}>{t("iam.permissions.create")}</ActionButton> : undefined}
      />

      {actionError ? <div style={{ margin: "12px 0" }}><Alert tone="error">{actionError}</Alert></div> : null}

      {list.isLoading ? (
        <div className="panel"><Skeleton className="skeleton-line-lg" /><Skeleton className="skeleton-line" /><Skeleton className="skeleton-line" /></div>
      ) : list.isError ? (
        <Alert tone="error">{list.error instanceof Error ? list.error.message : t("common.error")}</Alert>
      ) : (list.data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={<Lock size={28} />} title={t("iam.permissions.emptyTitle")} description={t("iam.permissions.emptyDesc")} />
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
        <CreatePermissionModal
          busy={mutations.createPermission.isPending}
          onClose={() => setCreateOpen(false)}
          onSubmit={(input) => {
            setActionError(null);
            mutations.createPermission.mutate(input, {
              onSuccess: () => setCreateOpen(false),
              onError: (err) => setActionError(describeIamError(err))
            });
          }}
        />
      ) : null}

      {editing ? (
        <CreatePermissionModal
          editing={editing}
          busy={mutations.updatePermission.isPending}
          onClose={() => setEditing(null)}
          onSubmit={(input) => {
            setActionError(null);
            mutations.updatePermission.mutate(
              { itemId: String(editing.itemId), input },
              { onSuccess: () => setEditing(null), onError: (err) => setActionError(describeIamError(err)) }
            );
          }}
        />
      ) : null}
    </section>
  );
}

function CreatePermissionModal({ editing, busy, onClose, onSubmit }: {
  editing?: IamPermission;
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: { name: string; description: string; severity?: string }) => void;
}) {
  const { t } = useLocalization();
  const [name, setName] = useState(() => editing?.name ?? "");
  const [description, setDescription] = useState(() => editing?.description ?? "");
  const [severity, setSeverity] = useState(() => editing?.severity ?? "");

  return (
    <Modal title={editing ? t("records.edit") : t("iam.permissions.create")} onClose={onClose}>
      <FormField label={t("iam.permissions.name")} value={name} onChange={(event) => setName(event.target.value)} autoFocus />
      <FormField label={t("iam.permissions.description")} value={description} onChange={(event) => setDescription(event.target.value)} />
      <FormField label={`${t("iam.permissions.severity")} (${t("iam.permissions.optional")})`} value={severity} onChange={(event) => setSeverity(event.target.value)} />
      <div className="modal-actions">
        <button className="icon-button" onClick={onClose}>{t("common.cancel")}</button>
        <button
          className="primary-button"
          disabled={busy || !name.trim()}
          onClick={() => onSubmit({ name: name.trim(), description: description.trim(), severity: severity.trim() || undefined })}
        >
          {busy ? t("records.saving") : t("common.save")}
        </button>
      </div>
    </Modal>
  );
}
