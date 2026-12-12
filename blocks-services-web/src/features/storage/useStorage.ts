import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  copyFile,
  createDirectory,
  deleteEntry,
  getDownloadUrl,
  listEntries,
  listShared,
  listTrash,
  listVersions,
  moveEntry,
  purgeFromTrash,
  renameEntry,
  restoreFromTrash,
  shareEntry,
  uploadFile
} from "./storageApi";
import type { StorageEntry } from "./storageApi";

export function useStorageQuery(parentDirectoryId?: string) {
  return useQuery({
    queryKey: ["storage", parentDirectoryId ?? "root"],
    queryFn: () => listEntries(parentDirectoryId)
  });
}

// Root-only: items owned by others but shared with the current user.
export function useSharedQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["storage", "shared"],
    queryFn: () => listShared(),
    enabled
  });
}

export function useTrashQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["storage", "trash"],
    queryFn: () => listTrash(),
    enabled
  });
}

export function useVersionsQuery(fileId: string | null) {
  return useQuery({
    queryKey: ["storage", "versions", fileId],
    queryFn: () => listVersions(fileId!),
    enabled: Boolean(fileId)
  });
}

export function useStorageMutations(parentDirectoryId?: string) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["storage"] });

  return {
    createFolder: useMutation({
      mutationFn: (name: string) => createDirectory(name, parentDirectoryId),
      onSuccess: () => { invalidate(); toast.success("Folder created."); },
      onError: (err: unknown) => toast.error(err instanceof Error ? err.message : "Folder creation failed.")
    }),
    upload: useMutation({
      mutationFn: (file: File) => uploadFile(file, parentDirectoryId),
      onSuccess: () => { invalidate(); toast.success("File uploaded."); },
      onError: (err: unknown) => toast.error(err instanceof Error ? err.message : "Upload failed.")
    }),
    remove: useMutation({
      mutationFn: (entry: StorageEntry) => deleteEntry(entry),
      onSuccess: () => { invalidate(); toast.success("Moved to trash."); },
      onError: (err: unknown) => toast.error(err instanceof Error ? err.message : "Delete failed.")
    }),
    rename: useMutation({
      mutationFn: ({ entry, name }: { entry: StorageEntry; name: string }) => renameEntry(entry, name),
      onSuccess: () => { invalidate(); toast.success("Renamed."); },
      onError: (err: unknown) => toast.error(err instanceof Error ? err.message : "Rename failed.")
    }),
    move: useMutation({
      mutationFn: ({ entry, target }: { entry: StorageEntry; target?: string }) => moveEntry(entry, target),
      onSuccess: () => { invalidate(); toast.success("Moved."); },
      onError: (err: unknown) => toast.error(err instanceof Error ? err.message : "Move failed.")
    }),
    copy: useMutation({
      mutationFn: ({ entry, target }: { entry: StorageEntry; target?: string }) => copyFile(entry, target),
      onSuccess: () => { invalidate(); toast.success("File copied."); },
      onError: (err: unknown) => toast.error(err instanceof Error ? err.message : "Copy failed.")
    }),
    share: useMutation({
      mutationFn: ({ entry, principalType, principalId, permission }: { entry: StorageEntry; principalType: string; principalId: string; permission: string }) =>
        shareEntry(entry, principalType, principalId, permission),
      onSuccess: () => { toast.success("Shared."); },
      onError: (err: unknown) => toast.error(err instanceof Error ? err.message : "Share failed.")
    }),
    restore: useMutation({
      mutationFn: (entry: StorageEntry) => restoreFromTrash(entry),
      onSuccess: () => { invalidate(); toast.success("Restored."); },
      onError: (err: unknown) => toast.error(err instanceof Error ? err.message : "Restore failed.")
    }),
    purge: useMutation({
      mutationFn: (entry: StorageEntry) => purgeFromTrash(entry),
      onSuccess: () => { invalidate(); toast.success("Permanently deleted."); },
      onError: (err: unknown) => toast.error(err instanceof Error ? err.message : "Purge failed.")
    }),
    downloadUrl: useMutation({ mutationFn: (fileId: string) => getDownloadUrl(fileId) })
  };
}
