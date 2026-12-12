import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { describeIamError } from "./iamApi";
import { createPermission, createRole, inviteUser, listPermissions, listRoles, listUsers, setUserActive, updatePermission, updateRole, updateRolePermissions, updateUserProfile, updateUserRoles } from "./iamApi";
import type { IamRole, InviteUserInput } from "./iamApi";

type IamListKind = "users" | "roles" | "permissions";

// One paged-list query shape shared by the IAM read-only pages.
export function useIamQuery<T>(kind: IamListKind, page: number, pageSize: number) {
  return useQuery({
    queryKey: ["iam", kind, page, pageSize],
    queryFn: async () => {
      const result =
        kind === "users"
          ? await listUsers(page, pageSize)
          : kind === "roles"
            ? await listRoles(page, pageSize)
            : await listPermissions(page, pageSize);
      return { items: result.items as T[], totalCount: result.totalCount };
    }
  });
}

// Admin mutations. The API enforces the caller's permissions — a non-admin
// sees IAM's own 403/validation message surfaced through describeIamError.
export function useIamMutations() {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["iam"] });

  return {
    inviteUser: useMutation({ mutationFn: (input: InviteUserInput) => inviteUser(input), onSuccess: () => { invalidate(); toast.success("Invitation sent — the user will receive an activation email."); }, onError: (err: unknown) => toast.error(describeIamError(err)) }),
    setActive: useMutation({
      mutationFn: ({ itemId, active, reason }: { itemId: string; active: boolean; reason?: string }) => setUserActive(itemId, active, reason),
      onSuccess: (_result, vars) => { invalidate(); toast.success(vars.active ? "User activated." : "User deactivated."); },
      onError: (err: unknown) => toast.error(describeIamError(err))
    }),
    updateRoles: useMutation({
      mutationFn: ({ itemId, roles }: { itemId: string; roles: string[] }) => updateUserRoles(itemId, roles),
      onSuccess: () => { invalidate(); toast.success("User roles updated."); },
      onError: (err: unknown) => toast.error(describeIamError(err))
    }),
    updateUser: useMutation({
      mutationFn: ({ itemId, patch }: { itemId: string; patch: { firstName?: string; lastName?: string; phoneNumber?: string } }) => updateUserProfile(itemId, patch),
      onSuccess: () => { invalidate(); toast.success("User updated."); },
      onError: (err: unknown) => toast.error(describeIamError(err))
    }),
    createRole: useMutation({
      mutationFn: (input: { name: string; description?: string }) => createRole(input),
      onSuccess: () => { invalidate(); toast.success("Role created."); },
      onError: (err: unknown) => toast.error(describeIamError(err))
    }),
    updateRole: useMutation({
      mutationFn: ({ role, input }: { role: IamRole; input: { name: string; description: string } }) => updateRole(role, input),
      onSuccess: () => { invalidate(); toast.success("Role updated."); },
      onError: (err: unknown) => toast.error(describeIamError(err))
    }),
    // Adds AND removes in one call — the modal computes both from the diff.
    updateRolePermissions: useMutation({
      mutationFn: ({ role, add, remove }: { role: IamRole; add: string[]; remove: string[] }) => updateRolePermissions(role, add, remove),
      onSuccess: (_result, vars) => { invalidate(); toast.success(`Permissions updated on ${vars.role.name ?? "role"}.`); },
      onError: (err: unknown) => toast.error(describeIamError(err))
    }),
    createPermission: useMutation({
      mutationFn: (input: { name: string; description?: string; severity?: string }) => createPermission(input),
      onSuccess: () => { invalidate(); toast.success("Permission created."); },
      onError: (err: unknown) => toast.error(describeIamError(err))
    }),
    updatePermission: useMutation({
      mutationFn: ({ itemId, input }: { itemId: string; input: { name: string; description?: string; severity?: string } }) => updatePermission(itemId, input),
      onSuccess: () => { invalidate(); toast.success("Permission updated."); },
      onError: (err: unknown) => toast.error(describeIamError(err))
    })
  };
}
