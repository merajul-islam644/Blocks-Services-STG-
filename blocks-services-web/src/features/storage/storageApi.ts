import { blocksClient } from "../../lib/blocks/client";

// Defensive wrappers over the storage SDK surface. Most file SDK methods are
// typed Promise<unknown>, so every response is validated here at the boundary
// (see blocks-data-storage skill).

export type StorageEntry = {
  itemId: string;
  type: "directory" | "file";
  name: string;
  sizeInBytes?: number;
  lastUpdatedDate?: string;
  canDelete?: boolean;
  canDownload?: boolean;
  canEdit?: boolean;
};

export type ListResponse = {
  items?: StorageEntry[];
  nextCursor?: string;
  hasMore?: boolean;
  totalChildCount?: number;
};

const CONFIGURATION_NAME = "Default";

function asRecord(value: unknown): Record<string, unknown> {
  return (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
}

function expectSuccess(value: unknown, what: string): void {
  const record = asRecord(value);
  if (record.isSuccess === false) {
    const errors = JSON.stringify(record.errors ?? {});
    throw new Error(`${what} failed: ${errors}`);
  }
}

export async function listEntries(parentDirectoryId?: string): Promise<{ items: StorageEntry[]; totalChildCount: number }> {
  // Root listing: NO parent/module params at all — any scoping param switches
  // the backend into "children of that directory" mode, and the root-level
  // default directories (e.g. "Cloud") are only returned by the bare call.
  const response = await blocksClient.data.objects.list({
    ...(parentDirectoryId ? { parentDirectoryId } : {}),
    limit: 200
  } as Parameters<typeof blocksClient.data.objects.list>[0]);
  const record = asRecord(response);
  const page = (asRecord(record.data).items ?? record.items ?? []) as StorageEntry[];
  const items = page
    .filter((item) => item && typeof item.itemId === "string" && typeof item.name === "string")
    .map((item): StorageEntry => ({
      ...item,
      type: item.type === "directory" ? "directory" : "file"
    }))
    // folders first, then files, both alphabetical
    .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "directory" ? -1 : 1));
  return { items, totalChildCount: Number(record.totalChildCount ?? asRecord(record.data).totalChildCount ?? items.length) };
}

export async function listShared(): Promise<{ items: StorageEntry[]; totalChildCount: number }> {
  // Root listings only return items the caller OWNS. Objects shared with the
  // caller (e.g. the admin-owned root directory) surface here instead.
  const response = await blocksClient.data.objects.shared({} as Parameters<typeof blocksClient.data.objects.shared>[0]);
  const record = asRecord(response);
  const page = (asRecord(record.data).items ?? record.items ?? []) as StorageEntry[];
  const items = page
    .filter((item) => item && typeof item.itemId === "string" && typeof item.name === "string")
    .map((item): StorageEntry => ({
      ...item,
      type: item.type === "directory" ? "directory" : "file"
    }))
    .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "directory" ? -1 : 1));
  return { items, totalChildCount: items.length };
}

export async function createDirectory(name: string, parentDirectoryId?: string): Promise<void> {
  const response = await blocksClient.data.directories.create({
    name,
    configurationName: CONFIGURATION_NAME,
    ...(parentDirectoryId ? { parentDirectoryId } : {})
  } as Parameters<typeof blocksClient.data.directories.create>[0]);
  expectSuccess(response, "Create folder");
}

export async function uploadFile(file: File, parentDirectoryId?: string): Promise<void> {
  const presign = asRecord(
    await blocksClient.data.files.presignedUploadUrl({
      name: file.name,
      configurationName: CONFIGURATION_NAME,
      accessModifier: "Private",
      ...(parentDirectoryId ? { parentDirectoryId } : {})
    } as Parameters<typeof blocksClient.data.files.presignedUploadUrl>[0])
  );

  const uploadUrl = presign.uploadUrl;
  if (presign.isSuccess === false || typeof uploadUrl !== "string" || !uploadUrl) {
    throw new Error(`Upload request failed: ${JSON.stringify(presign.errors ?? {})}`);
  }

  // Provider-direct PUT: no Blocks auth headers here, by design.
  await blocksClient.data.files.uploadToUrl({
    url: uploadUrl,
    body: file,
    contentType: file.type || "application/octet-stream"
  } as Parameters<typeof blocksClient.data.files.uploadToUrl>[0]);
}

export async function getDownloadUrl(fileId: string): Promise<string> {
  const response = asRecord(
    await blocksClient.data.files.get(fileId, { configurationName: CONFIGURATION_NAME } as Parameters<typeof blocksClient.data.files.get>[1])
  );
  const data = asRecord(response.data);
  const url =
    firstString(data, ["downloadUrl", "url", "presignedUrl"]) ??
    firstString(response, ["downloadUrl", "url", "presignedUrl"]);
  if (!url) throw new Error("Download URL was not returned.");
  return url;
}

export async function deleteEntry(entry: StorageEntry): Promise<void> {
  // Soft delete (trash) — permanent removal is a deliberate, separate action.
  if (entry.type === "directory") {
    await blocksClient.data.directories.delete({ directoryId: entry.itemId, permanent: false } as Parameters<typeof blocksClient.data.directories.delete>[0]);
  } else {
    await blocksClient.data.files.delete({ fileId: entry.itemId, permanent: false } as Parameters<typeof blocksClient.data.files.delete>[0]);
  }
}

export async function renameEntry(entry: StorageEntry, name: string): Promise<void> {
  const response = entry.type === "directory"
    ? await blocksClient.data.directories.update({ directoryId: entry.itemId, name } as Parameters<typeof blocksClient.data.directories.update>[0])
    : await blocksClient.data.files.rename({ fileId: entry.itemId, name } as Parameters<typeof blocksClient.data.files.rename>[0]);
  expectSuccess(response, "Rename");
}

// An empty targetDirectoryId means "move/copy to root" (see blocks-data-storage
// flows/object-management.md); moving a directory into itself or a descendant is
// rejected server-side.
export async function moveEntry(entry: StorageEntry, targetDirectoryId?: string): Promise<void> {
  const target = targetDirectoryId ?? "";
  const response = entry.type === "directory"
    ? await blocksClient.data.directories.move({ directoryId: entry.itemId, targetDirectoryId: target } as Parameters<typeof blocksClient.data.directories.move>[0])
    : await blocksClient.data.files.move({ fileId: entry.itemId, targetDirectoryId: target } as Parameters<typeof blocksClient.data.files.move>[0]);
  expectSuccess(response, "Move");
}

export async function copyFile(entry: StorageEntry, targetDirectoryId?: string): Promise<void> {
  const response = await blocksClient.data.files.copy({
    fileId: entry.itemId,
    targetDirectoryId: targetDirectoryId ?? ""
  } as Parameters<typeof blocksClient.data.files.copy>[0]);
  expectSuccess(response, "Copy");
}

export type FileVersion = {
  versionNo?: number;
  sizeInBytes?: number;
  createdDate?: string;
  createdBy?: string;
  comment?: string;
};

export async function listVersions(fileId: string): Promise<FileVersion[]> {
  const response = await blocksClient.data.files.versions({ fileId, limit: 25 } as Parameters<typeof blocksClient.data.files.versions>[0]);
  const record = asRecord(response);
  const page = (asRecord(record.data).items ?? record.items ?? []) as FileVersion[];
  return page.filter((version) => version && typeof version === "object");
}

// ---------- trash / restore ----------

export async function listTrash(): Promise<StorageEntry[]> {
  const response = await blocksClient.data.objects.trash({} as Parameters<typeof blocksClient.data.objects.trash>[0]);
  const record = asRecord(response);
  const page = (asRecord(record.data).items ?? record.items ?? []) as (StorageEntry & { resourceType?: string })[];
  return page
    .filter((item) => item && typeof item.itemId === "string" && typeof item.name === "string")
    .map((item) => ({
      ...item,
      type: item.type === "directory" || item.resourceType === "Directory" ? "directory" : "file"
    }));
}

export async function restoreFromTrash(entry: StorageEntry): Promise<void> {
  const response = await blocksClient.data.objects.restore({ resourceId: entry.itemId } as Parameters<typeof blocksClient.data.objects.restore>[0]);
  expectSuccess(response, "Restore");
}

// Permanent removal of an archived item — bytes and metadata are gone for good.
// The UI must double-confirm; this is the one storage action without an undo.
export async function purgeFromTrash(entry: StorageEntry): Promise<void> {
  const response = await blocksClient.data.objects.deleteFromTrash({ resourceId: entry.itemId } as Parameters<typeof blocksClient.data.objects.deleteFromTrash>[0]);
  expectSuccess(response, "Purge");
}

// ---------- sharing ----------

export async function shareEntry(entry: StorageEntry, principalType: string, principalId: string, permission: string): Promise<void> {
  const response = await blocksClient.data.objects.share({
    resourceId: entry.itemId,
    resourceType: entry.type === "directory" ? "Directory" : "File",
    principalType,
    principalId,
    permission
  } as Parameters<typeof blocksClient.data.objects.share>[0]);
  expectSuccess(response, "Share");
}

function firstString(source: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value) return value;
  }
  return null;
}
