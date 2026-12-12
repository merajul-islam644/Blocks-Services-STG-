import { Archive, ChevronRight, Copy, Download, File as FileIcon, Folder, FolderInput, FolderPlus, HardDrive, History, Pencil, RotateCcw, Share2, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { ActionButton } from "../../shared/ui/ActionButton";
import { Alert } from "../../shared/ui/Alert";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { EmptyState } from "../../shared/ui/EmptyState";
import { FormField } from "../../shared/ui/FormField";
import { Modal } from "../../shared/ui/Modal";
import { PageHeader } from "../../shared/ui/PageHeader";
import { Skeleton } from "../../shared/ui/Skeleton";
import { StatusPill } from "../../shared/ui/StatusPill";
import { listEntries } from "./storageApi";
import type { StorageEntry } from "./storageApi";
import { useStorageMutations, useSharedQuery, useStorageQuery, useTrashQuery, useVersionsQuery } from "./useStorage";

type Crumb = { id: string | undefined; name: string };

export function StoragePage() {
  const { t } = useLocalization();
  const [path, setPath] = useState<Crumb[]>([{ id: undefined, name: t("storage.root") }]);
  const [folderDialog, setFolderDialog] = useState(false);
  const [deleting, setDeleting] = useState<StorageEntry | null>(null);
  const [renaming, setRenaming] = useState<StorageEntry | null>(null);
  const [moving, setMoving] = useState<StorageEntry | null>(null);
  const [copying, setCopying] = useState<StorageEntry | null>(null);
  const [sharing, setSharing] = useState<StorageEntry | null>(null);
  const [versionsFor, setVersionsFor] = useState<string | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const current = path[path.length - 1]!;
  const atRoot = path.length === 1;
  const list = useStorageQuery(current.id);
  const shared = useSharedQuery(atRoot);
  const trash = useTrashQuery(showTrash);
  const mutations = useStorageMutations(current.id);
  const showShared = !showTrash && atRoot && (shared.data?.items.length ?? 0) > 0;

  function onError(err: unknown) {
    setActionError(err instanceof Error ? err.message : t("common.error"));
  }

  function open(entry: StorageEntry) {
    if (entry.type === "directory") {
      setPath((stack) => [...stack, { id: entry.itemId, name: entry.name }]);
      setActionError(null);
    }
  }

  async function download(entry: StorageEntry) {
    setActionError(null);
    try {
      const url = await mutations.downloadUrl.mutateAsync(entry.itemId);
      window.open(url, "_blank", "noopener");
    } catch (err) {
      onError(err);
    }
  }

  function onUploadPicked(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setActionError(null);
    mutations.upload.mutate(file, { onError });
    if (uploadInputRef.current) uploadInputRef.current.value = "";
  }

  const entries = list.data?.items ?? [];

  return (
    <section>
      <PageHeader
        title={t("storage.title")}
        subtitle={t("storage.subtitle")}
        actions={
          <>
            <ActionButton variant="icon" onClick={() => setShowTrash((value) => !value)} title={t("storage.trash")} icon={<Archive size={18} />} />
            {/* Root-level "folders" are separate directory trees provisioned by the
                platform (CreateRootDirectory has no CLI/SDK wrapper) — creating a
                child requires a parent, so the button only makes sense inside one. */}
            <ActionButton
              variant="icon"
              onClick={() => setFolderDialog(true)}
              disabled={!current.id}
              title={current.id ? t("storage.newFolder") : t("storage.newFolderRootHint")}
              icon={<FolderPlus size={18} />}
            />
            <ActionButton onClick={() => uploadInputRef.current?.click()} disabled={mutations.upload.isPending} icon={<Upload size={16} />}>
              {mutations.upload.isPending ? t("storage.uploading") : t("storage.upload")}
            </ActionButton>
          </>
        }
      />

      <input ref={uploadInputRef} type="file" onChange={(event) => onUploadPicked(event.target.files)} style={{ display: "none" }} aria-hidden="true" />

      <div className="chips" style={{ marginBottom: 16 }}>
        {path.map((crumb, index) => (
          <span key={crumb.id ?? "root"} className="chips" style={{ marginBottom: 0, gap: 0 }}>
            {index > 0 ? <ChevronRight size={13} className="crumb-sep" /> : null}
            <button
              className={`schema-tab${index === path.length - 1 ? " schema-tab-active" : ""}`}
              onClick={() => index < path.length - 1 && setPath((stack) => stack.slice(0, index + 1))}
            >
              {crumb.name}
            </button>
          </span>
        ))}
      </div>

      {actionError ? <Alert tone="error">{actionError}</Alert> : null}

      {showTrash ? (
        <TrashPanel trash={trash} purging={mutations.purge.isPending} onRestore={(entry) => { setActionError(null); mutations.restore.mutate(entry, { onError }); }} onPurge={(entry) => { setActionError(null); mutations.purge.mutate(entry, { onError }); }} />
      ) : list.isLoading ? (
        <div className="panel"><Skeleton className="skeleton-line-lg" /><Skeleton className="skeleton-line" /><Skeleton className="skeleton-line" /></div>
      ) : list.isError ? (
        <Alert tone="error">{list.error instanceof Error ? list.error.message : t("common.error")}</Alert>
      ) : entries.length === 0 && !showShared ? (
        <EmptyState icon={<HardDrive size={28} />} title={t("storage.emptyTitle")} description={t("storage.emptyDesc")} />
      ) : (
        <>
          {entries.length > 0 ? (
            <div className="panel" style={{ padding: 0 }}>
              <ul className="storage-list">
                {entries.map((entry) => (
                  <StorageRow
                    key={entry.itemId}
                    entry={entry}
                    onOpen={open}
                    onDownload={download}
                    onDelete={setDeleting}
                    onRename={setRenaming}
                    onMove={setMoving}
                    onCopy={setCopying}
                    onShare={setSharing}
                    onVersions={() => { setActionError(null); setVersionsFor(entry.itemId); }}
                  />
                ))}
              </ul>
            </div>
          ) : null}

          {showShared ? (
            <div className="panel" style={{ padding: 0 }}>
              <div className="panel-title" style={{ padding: "12px 12px 4px" }}>
                <HardDrive size={16} />
                <span>{t("storage.sharedTitle")}</span>
              </div>
              <ul className="storage-list">
                {shared.data!.items.map((entry) => (
                  <StorageRow
                    key={entry.itemId}
                    entry={entry}
                    onOpen={open}
                    onDownload={download}
                    onDelete={setDeleting}
                    onRename={setRenaming}
                    onMove={setMoving}
                    onCopy={setCopying}
                    onShare={setSharing}
                    onVersions={() => { setActionError(null); setVersionsFor(entry.itemId); }}
                  />
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}

      {folderDialog ? (
        <NewFolderDialog
          busy={mutations.createFolder.isPending}
          onClose={() => setFolderDialog(false)}
          onSubmit={(name) => {
            setActionError(null);
            mutations.createFolder.mutate(name, { onSuccess: () => setFolderDialog(false), onError });
          }}
        />
      ) : null}

      {renaming ? (
        <RenameDialog
          entry={renaming}
          busy={mutations.rename.isPending}
          onClose={() => setRenaming(null)}
          onSubmit={(name) => {
            setActionError(null);
            mutations.rename.mutate({ entry: renaming, name }, { onSuccess: () => setRenaming(null), onError });
          }}
        />
      ) : null}

      {moving ? (
        <TargetPickerDialog
          title={t("storage.moveTitle")}
          movingEntry={moving}
          busy={mutations.move.isPending}
          confirmLabel={t("storage.move")}
          onClose={() => setMoving(null)}
          onSubmit={(target) => {
            setActionError(null);
            mutations.move.mutate({ entry: moving, target }, { onSuccess: () => setMoving(null), onError });
          }}
        />
      ) : null}

      {copying ? (
        <TargetPickerDialog
          title={t("storage.copyTitle")}
          movingEntry={copying}
          busy={mutations.copy.isPending}
          confirmLabel={t("storage.copy")}
          onClose={() => setCopying(null)}
          onSubmit={(target) => {
            setActionError(null);
            mutations.copy.mutate({ entry: copying, target }, { onSuccess: () => setCopying(null), onError });
          }}
        />
      ) : null}

      {sharing ? (
        <ShareDialog
          entry={sharing}
          busy={mutations.share.isPending}
          onClose={() => setSharing(null)}
          onSubmit={(principalType, principalId, permission) => {
            setActionError(null);
            mutations.share.mutate({ entry: sharing, principalType, principalId, permission }, { onSuccess: () => setSharing(null), onError });
          }}
        />
      ) : null}

      {versionsFor ? <VersionsDialog fileId={versionsFor} onClose={() => setVersionsFor(null)} /> : null}

      {deleting ? (
        <ConfirmDialog
          title={t("storage.deleteTitle")}
          message={t("storage.deleteMessage")}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            setActionError(null);
            mutations.remove.mutate(deleting, { onSuccess: () => setDeleting(null), onError });
          }}
        />
      ) : null}
    </section>
  );
}

function StorageRow({ entry, onOpen, onDownload, onDelete, onRename, onMove, onCopy, onShare, onVersions }: {
  entry: StorageEntry;
  onOpen: (entry: StorageEntry) => void;
  onDownload: (entry: StorageEntry) => void;
  onDelete: (entry: StorageEntry) => void;
  onRename: (entry: StorageEntry) => void;
  onMove: (entry: StorageEntry) => void;
  onCopy: (entry: StorageEntry) => void;
  onShare: (entry: StorageEntry) => void;
  onVersions: (entry: StorageEntry) => void;
}) {
  const { t } = useLocalization();

  return (
    <li className="storage-row">
      <button className="storage-open" onClick={() => onOpen(entry)} disabled={entry.type !== "directory"}>
        <span className={`service-icon${entry.type === "directory" ? "" : " storage-file-icon"}`}>
          {entry.type === "directory" ? <Folder size={16} /> : <FileIcon size={16} />}
        </span>
        <span className="storage-name">{entry.name}</span>
      </button>
      <span className="muted storage-meta">
        {entry.type === "file" ? <StatusPill tone="neutral">{t("storage.file")}</StatusPill> : <StatusPill tone="neutral">{t("storage.folder")}</StatusPill>}
      </span>
      <div className="row-actions">
        {entry.canEdit !== false ? (
          <ActionButton variant="icon" title={t("storage.rename")} onClick={() => onRename(entry)} icon={<Pencil size={15} />} />
        ) : null}
        {entry.canDelete !== false ? (
          <ActionButton variant="icon" title={t("storage.move")} onClick={() => onMove(entry)} icon={<FolderInput size={15} />} />
        ) : null}
        {entry.type === "file" ? (
          <ActionButton variant="icon" title={t("storage.copy")} onClick={() => onCopy(entry)} icon={<Copy size={15} />} />
        ) : null}
        {entry.type === "file" ? (
          <ActionButton variant="icon" title={t("storage.versions")} onClick={() => onVersions(entry)} icon={<History size={15} />} />
        ) : null}
        <ActionButton variant="icon" title={t("storage.share")} onClick={() => onShare(entry)} icon={<Share2 size={15} />} />
        {entry.type === "file" && entry.canDownload !== false ? (
          <ActionButton variant="icon" title={t("storage.download")} onClick={() => onDownload(entry)} icon={<Download size={15} />} />
        ) : null}
        {entry.canDelete !== false ? (
          <ActionButton variant="icon" title={t("storage.delete")} onClick={() => onDelete(entry)} icon={<Trash2 size={15} />} />
        ) : null}
      </div>
    </li>
  );
}

function NewFolderDialog({ busy, onClose, onSubmit }: { busy: boolean; onClose: () => void; onSubmit: (name: string) => void }) {
  const { t } = useLocalization();
  const [name, setName] = useState("");

  return (
    <Modal title={t("storage.newFolder")} onClose={onClose}>
      <FormField label={t("storage.folderName")} value={name} onChange={(event) => setName(event.target.value)} autoFocus />
      <div className="modal-actions">
        <button className="icon-button" onClick={onClose}>{t("common.cancel")}</button>
        <button className="primary-button" disabled={busy || !name.trim()} onClick={() => onSubmit(name.trim())}>
          {busy ? t("records.saving") : t("common.save")}
        </button>
      </div>
    </Modal>
  );
}

function RenameDialog({ entry, busy, onClose, onSubmit }: { entry: StorageEntry; busy: boolean; onClose: () => void; onSubmit: (name: string) => void }) {
  const { t } = useLocalization();
  const [name, setName] = useState(entry.name);

  return (
    <Modal title={t("storage.renameTitle")} onClose={onClose}>
      <FormField label={t("storage.rename")} value={name} onChange={(event) => setName(event.target.value)} autoFocus />
      <div className="modal-actions">
        <button className="icon-button" onClick={onClose}>{t("common.cancel")}</button>
        <button className="primary-button" disabled={busy || !name.trim() || name.trim() === entry.name} onClick={() => onSubmit(name.trim())}>
          {busy ? t("records.saving") : t("common.save")}
        </button>
      </div>
    </Modal>
  );
}

// Move/copy target picker: root or any root-level folder. Deep targets would
// need a tree browser — revisit if the object tree ever grows deep.
function TargetPickerDialog({ title, movingEntry, busy, confirmLabel, onClose, onSubmit }: {
  title: string;
  movingEntry: StorageEntry;
  busy: boolean;
  confirmLabel: string;
  onClose: () => void;
  onSubmit: (target?: string) => void;
}) {
  const { t } = useLocalization();
  const [target, setTarget] = useState<string>("");
  const root = useQuery({ queryKey: ["storage", "root"], queryFn: () => listEntries(undefined) });
  const folders = (root.data?.items ?? []).filter((item) => item.type === "directory" && item.itemId !== movingEntry.itemId);

  return (
    <Modal title={title} onClose={onClose}>
      <label className="form-field">
        <span>{t("storage.moveTarget")}</span>
        <select value={target} onChange={(event) => setTarget(event.target.value)}>
          <option value="">{t("storage.root")}</option>
          {folders.map((folder) => (
            <option key={folder.itemId} value={folder.itemId}>{folder.name}</option>
          ))}
        </select>
      </label>
      <div className="modal-actions">
        <button className="icon-button" onClick={onClose}>{t("common.cancel")}</button>
        <button className="primary-button" disabled={busy} onClick={() => onSubmit(target || undefined)}>
          {busy ? t("records.saving") : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

function VersionsDialog({ fileId, onClose }: { fileId: string; onClose: () => void }) {
  const { t } = useLocalization();
  const versions = useVersionsQuery(fileId);

  return (
    <Modal title={t("storage.versionsTitle")} onClose={onClose}>
      {versions.isLoading ? (
        <Skeleton className="skeleton-line" />
      ) : versions.isError ? (
        <Alert tone="error">{versions.error instanceof Error ? versions.error.message : t("common.error")}</Alert>
      ) : (versions.data?.length ?? 0) === 0 ? (
        <p className="muted">{t("storage.noVersions")}</p>
      ) : (
        <ul className="storage-list">
          {versions.data!.map((version, index) => (
            <li key={version.versionNo ?? index} className="storage-row" style={{ gridTemplateColumns: "1fr auto" }}>
              <span className="storage-name">
                <strong>{t("storage.versionNo")} {version.versionNo ?? index + 1}</strong>
                {version.createdDate ? <span className="muted" style={{ marginLeft: 8 }}>{new Date(version.createdDate).toLocaleString()}</span> : null}
              </span>
              <span className="muted storage-meta">
                {typeof version.sizeInBytes === "number" ? `${(version.sizeInBytes / 1024).toFixed(1)} KB` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

function ShareDialog({ entry, busy, onClose, onSubmit }: {
  entry: StorageEntry;
  busy: boolean;
  onClose: () => void;
  onSubmit: (principalType: string, principalId: string, permission: string) => void;
}) {
  const { t } = useLocalization();
  const [principalType, setPrincipalType] = useState("User");
  const [principalId, setPrincipalId] = useState("");
  const [permission, setPermission] = useState("View");

  return (
    <Modal title={t("storage.shareTitle")} onClose={onClose}>
      <p className="muted" style={{ marginTop: 0 }}>{entry.name}</p>
      <label className="form-field">
        <span>{t("storage.principalType")}</span>
        <select value={principalType} onChange={(event) => setPrincipalType(event.target.value)}>
          <option value="User">User</option>
          <option value="Role">Role</option>
          <option value="Organization">Organization</option>
        </select>
      </label>
      <FormField label={t("storage.principalId")} value={principalId} onChange={(event) => setPrincipalId(event.target.value)} autoFocus />
      <label className="form-field">
        <span>{t("storage.permission")}</span>
        <select value={permission} onChange={(event) => setPermission(event.target.value)}>
          <option value="View">View</option>
          <option value="Edit">Edit</option>
        </select>
      </label>
      <div className="modal-actions">
        <button className="icon-button" onClick={onClose}>{t("common.cancel")}</button>
        <button className="primary-button" disabled={busy || !principalId.trim()} onClick={() => onSubmit(principalType, principalId.trim(), permission)}>
          {busy ? t("records.saving") : t("storage.share")}
        </button>
      </div>
    </Modal>
  );
}

function TrashPanel({ trash, onRestore, onPurge }: {
  trash: { data?: StorageEntry[]; isLoading: boolean; isError: boolean; error: unknown };
  purging: boolean;
  onRestore: (entry: StorageEntry) => void;
  onPurge: (entry: StorageEntry) => void;
}) {
  const { t } = useLocalization();
  const items = trash.data ?? [];
  const [purgingEntry, setPurgingEntry] = useState<StorageEntry | null>(null);

  return (
    <div className="panel" style={{ padding: 0 }}>
      <div className="panel-title" style={{ padding: "12px 12px 4px" }}>
        <Archive size={16} />
        <span>{t("storage.trashTitle")}</span>
      </div>
      {trash.isLoading ? (
        <div style={{ padding: 12 }}><Skeleton className="skeleton-line" /></div>
      ) : trash.isError ? (
        <div style={{ padding: 12 }}><Alert tone="error">{trash.error instanceof Error ? trash.error.message : t("common.error")}</Alert></div>
      ) : items.length === 0 ? (
        <p className="muted" style={{ padding: "0 16px 14px" }}>{t("storage.trashEmpty")}</p>
      ) : (
        <ul className="storage-list">
          {items.map((entry) => (
            <li key={entry.itemId} className="storage-row">
              <span className="storage-open">
                <span className={`service-icon${entry.type === "directory" ? "" : " storage-file-icon"}`}>
                  {entry.type === "directory" ? <Folder size={16} /> : <FileIcon size={16} />}
                </span>
                <span className="storage-name">{entry.name}</span>
              </span>
              <span className="muted storage-meta">
                {entry.type === "file" ? <StatusPill tone="neutral">{t("storage.file")}</StatusPill> : <StatusPill tone="neutral">{t("storage.folder")}</StatusPill>}
              </span>
              <div className="row-actions">
                <ActionButton variant="icon" title={t("storage.restore")} onClick={() => onRestore(entry)} icon={<RotateCcw size={15} />} />
                <ActionButton variant="icon" title={t("storage.purge")} onClick={() => setPurgingEntry(entry)} icon={<Trash2 size={15} />} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {purgingEntry ? (
        <ConfirmDialog
          confirmLabel={t("storage.purge")}
          danger
          title={t("storage.purgeTitle")}
          message={t("storage.purgeMessage").replace("{name}", purgingEntry.name)}
          onCancel={() => setPurgingEntry(null)}
          onConfirm={() => {
            onPurge(purgingEntry);
            setPurgingEntry(null);
          }}
        />
      ) : null}
    </div>
  );
}
