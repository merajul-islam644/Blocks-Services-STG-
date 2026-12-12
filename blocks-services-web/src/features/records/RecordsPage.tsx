import { Database, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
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
import { Skeleton } from "../../shared/ui/Skeleton";
import { StatusPill } from "../../shared/ui/StatusPill";
import { buildPayload, type DataRecord } from "./recordsApi";
import { schemaDescriptors, type FieldDescriptor, type SchemaDescriptor } from "./schemaDescriptors";
import { useRecordMutations, useRecordsQuery } from "./useRecords";

type FormState = Record<string, string | boolean>;
type DialogState = { mode: "create" } | { mode: "edit"; record: DataRecord } | null;

export function RecordsPage() {
  const { t } = useLocalization();
  const [activeSchema, setActiveSchema] = useState<SchemaDescriptor>(schemaDescriptors[0]!);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [deleting, setDeleting] = useState<DataRecord | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const list = useRecordsQuery(activeSchema);
  const mutations = useRecordMutations(activeSchema);

  function onMutateError(err: unknown) {
    setActionError(err instanceof Error ? err.message : t("common.error"));
  }

  const columns: Column<DataRecord>[] = activeSchema.fields.map((field) => ({
    key: field.name,
    header: t(field.labelKey),
    render: (row) => renderCell(row[field.name], field, t)
  }));
  columns.push({
    key: "row-actions",
    header: "",
    render: (row) => (
      <div className="row-actions">
        <ActionButton variant="icon" title={t("records.edit")} onClick={() => setDialog({ mode: "edit", record: row })} icon={<Pencil size={15} />} />
        <ActionButton variant="icon" title={t("records.delete")} onClick={() => setDeleting(row)} icon={<Trash2 size={15} />} />
      </div>
    )
  });

  return (
    <section>
      <PageHeader
        title={t("records.title")}
        subtitle={t("records.subtitle")}
        actions={<ActionButton onClick={() => setDialog({ mode: "create" })} icon={<Plus size={16} />}>{t("records.new")}</ActionButton>}
      />

      <div className="chips" style={{ marginBottom: 16 }}>
        {schemaDescriptors.map((descriptor) => (
          <button
            key={descriptor.schemaName}
            className={`schema-tab${descriptor.schemaName === activeSchema.schemaName ? " schema-tab-active" : ""}`}
            onClick={() => { setActiveSchema(descriptor); setDialog(null); setDeleting(null); setActionError(null); }}
          >
            {t(descriptor.titleKey)}
          </button>
        ))}
      </div>

      {actionError ? <Alert tone="error">{actionError}</Alert> : null}
      {mutations.create.isError || mutations.update.isError || mutations.remove.isError ? (
        <Alert tone="error">{t("records.mutationFailed")}</Alert>
      ) : null}

      {list.isLoading ? (
        <div className="panel"><Skeleton className="skeleton-line-lg" /><Skeleton className="skeleton-line" /><Skeleton className="skeleton-line" /></div>
      ) : list.isError ? (
        <Alert tone="error">{list.error instanceof Error ? list.error.message : t("common.error")}</Alert>
      ) : (list.data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={<Database size={28} />} title={t("records.emptyTitle")} description={t("records.emptyDesc")} />
      ) : (
        <DataTable columns={columns} rows={list.data?.items ?? []} />
      )}

      {dialog ? (
        <RecordForm
          descriptor={activeSchema}
          mode={dialog.mode}
          record={dialog.mode === "edit" ? dialog.record : undefined}
          busy={mutations.create.isPending || mutations.update.isPending}
          onClose={() => setDialog(null)}
          onSubmit={(form) => {
            const payload = buildPayload(activeSchema, form);
            setActionError(null);
            if (dialog.mode === "create") {
              mutations.create.mutate(payload, { onSuccess: () => { setDialog(null); toast.success("Record created."); }, onError: onMutateError });
            } else {
              mutations.update.mutate({ record: dialog.record, payload }, { onSuccess: () => { setDialog(null); toast.success("Record updated."); }, onError: onMutateError });
            }
          }}
        />
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title={t("records.deleteTitle")}
          message={t("records.deleteMessage")}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            setActionError(null);
            mutations.remove.mutate(deleting, { onSuccess: () => { setDeleting(null); toast.success("Record deleted."); }, onError: onMutateError });
          }}
        />
      ) : null}
    </section>
  );
}

function RecordForm({ descriptor, mode, record, busy, onClose, onSubmit }: {
  descriptor: SchemaDescriptor;
  mode: "create" | "edit";
  record?: DataRecord;
  busy: boolean;
  onClose: () => void;
  onSubmit: (form: FormState) => void;
}) {
  const { t } = useLocalization();
  const [form, setForm] = useState<FormState>(() => {
    const initial: FormState = {};
    for (const field of descriptor.fields) {
      if (field.kind === "boolean") initial[field.name] = Boolean(record?.[field.name]);
      else if (field.kind === "number") initial[field.name] = String(record?.[field.name] ?? 0);
      else initial[field.name] = String(record?.[field.name] ?? "");
    }
    return initial;
  });

  const missingRequired = descriptor.fields.some((field) => field.required && !String(form[field.name] ?? "").trim());

  return (
    <Modal title={mode === "create" ? t("records.new") : t("records.edit")} onClose={onClose}>
      {descriptor.fields.map((field) => {
        if (field.kind === "boolean") {
          return (
            <label key={field.name} className="form-field form-field-inline">
              <span>{t(field.labelKey)}</span>
              <input
                type="checkbox"
                checked={Boolean(form[field.name])}
                onChange={(event) => setForm((state) => ({ ...state, [field.name]: event.target.checked }))}
              />
            </label>
          );
        }
        if (field.kind === "select" && field.options) {
          return (
            <label key={field.name} className="form-field">
              <span>{t(field.labelKey)}</span>
              <select
                value={String(form[field.name] ?? field.options[0]?.value ?? "")}
                onChange={(event) => setForm((state) => ({ ...state, [field.name]: event.target.value }))}
              >
                {field.options.map((option) => (
                  <option key={option.value} value={option.value}>{t(option.labelKey)}</option>
                ))}
              </select>
            </label>
          );
        }
        return (
          <FormField
            key={field.name}
            label={t(field.labelKey)}
            type={field.kind === "number" ? "number" : "text"}
            value={String(form[field.name] ?? "")}
            onChange={(event) => setForm((state) => ({ ...state, [field.name]: event.target.value }))}
          />
        );
      })}
      <div className="modal-actions">
        <button className="icon-button" onClick={onClose}>{t("common.cancel")}</button>
        <button className="primary-button" disabled={busy || missingRequired} onClick={() => onSubmit(form)}>
          {busy ? t("records.saving") : t("common.save")}
        </button>
      </div>
    </Modal>
  );
}

function renderCell(value: unknown, field: FieldDescriptor, t: (key: string) => string) {
  if (field.kind === "boolean") {
    return <StatusPill tone={value ? "good" : "neutral"}>{value ? t("common.yes") : t("common.no")}</StatusPill>;
  }
  if (field.kind === "select") {
    const option = field.options?.find((entry) => entry.value === String(value ?? ""));
    return <span className="chip">{option ? t(option.labelKey) : String(value ?? "—")}</span>;
  }
  if (field.kind === "number") {
    return <span className="mono">{String(value ?? "—")}</span>;
  }
  return <span>{String(value ?? "—")}</span>;
}
