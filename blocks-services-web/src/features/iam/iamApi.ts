import { BlocksApiError } from "@seliseblocks/client";
import { blocksClient } from "../../lib/blocks/client";

// IAM admin surface: read listings plus the admin mutations (invite, role and
// permission creation, access grants). Every mutation is what an authorized
// admin would do through the in-app admin screens (blocks-iam-users /
// blocks-iam-access-control); the API enforces the caller's permissions, so a
// non-admin will see IAM's own 403 message.

// Read-only IAM listings (the safe facet of the access-control skill).
// Mutations (create/activate/deactivate/role edits) are deliberately not
// exposed here — those are admin actions for a confirmed admin UI later.

export type IamUser = {
  itemId?: string;
  userName?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  phoneNumber?: string;
  active?: boolean;
  roles?: string[];
};

export type IamRole = {
  itemId?: string;
  name?: string;
  slug?: string;
  description?: string;
  permissions?: unknown[];
};

export type IamPermission = {
  itemId?: string;
  name?: string;
  description?: string;
  severity?: string;
};

// ---------- mutations ----------

export type InviteUserInput = {
  email: string;
  firstName?: string;
  lastName?: string;
  roles?: string[];
};

// No password here: IAM emails an activation link and the user sets their own
// credentials on the hosted page (mail is configured on this project).
export async function inviteUser(input: InviteUserInput): Promise<void> {
  const response = await blocksClient.iam.users.create({
    email: input.email,
    firstName: input.firstName,
    lastName: input.lastName,
    roles: input.roles ?? []
  });
  expectIamSuccess(response, "Invite user");
}

export async function setUserActive(itemId: string, active: boolean, reason?: string): Promise<void> {
  const response = active
    ? await blocksClient.iam.users.activate({ userId: itemId, reason: reason ?? "Re-enabled via Blocks Services console" })
    : await blocksClient.iam.users.deactivate({ userId: itemId });
  expectIamSuccess(response, active ? "Activate user" : "Deactivate user");
}

export async function updateUserRoles(itemId: string, roles: string[]): Promise<void> {
  const response = await blocksClient.iam.users.updateAccess({ userId: itemId, roles });
  expectIamSuccess(response, "Update user roles");
}

// iam.users.update is a sparse patch: an omitted field keeps the stored value,
// an empty string clears it. Roles/permissions/MFA are ignored by this endpoint.
export async function updateUserProfile(
  itemId: string,
  patch: { firstName?: string; lastName?: string; phoneNumber?: string }
): Promise<void> {
  // IAM validates ItemId inside the body as well as the route.
  const response = await blocksClient.iam.users.update(itemId, {
    itemId,
    firstName: patch.firstName,
    lastName: patch.lastName,
    phoneNumber: patch.phoneNumber
  });
  expectIamSuccess(response, "Update user");
}

export async function createRole(input: { name: string; description?: string }): Promise<void> {
  const slug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const response = await blocksClient.iam.roles.create({
    name: input.name,
    slug,
    description: input.description
  });
  expectIamSuccess(response, "Create role");
}

export async function assignPermissionsToRole(role: IamRole, permissionNames: string[]): Promise<void> {
  const response = await blocksClient.iam.roles.assignPermissions({
    slug: roleSlug(role),
    addPermissions: permissionNames
  } as Parameters<typeof blocksClient.iam.roles.assignPermissions>[0]);
  expectIamSuccess(response, "Assign permissions");
}

export async function updateRolePermissions(role: IamRole, add: string[], remove: string[]): Promise<void> {
  if (add.length === 0 && remove.length === 0) return;
  const response = await blocksClient.iam.roles.assignPermissions({
    slug: roleSlug(role),
    addPermissions: add,
    ...(remove.length > 0 ? { removePermissions: remove } : {})
  } as Parameters<typeof blocksClient.iam.roles.assignPermissions>[0]);
  expectIamSuccess(response, "Update role permissions");
}

export async function updateRole(role: IamRole, input: { name: string; description: string }): Promise<void> {
  const response = await blocksClient.iam.roles.update({
    slug: roleSlug(role),
    name: input.name,
    description: input.description
  } as Parameters<typeof blocksClient.iam.roles.update>[0]);
  expectIamSuccess(response, "Update role");
}

// Full role record from the detail endpoint — carries the current permission
// names so the assign modal can compute adds AND removes.
export async function getRoleDetail(role: IamRole): Promise<{ name?: string; slug?: string; description?: string; permissionNames: string[] }> {
  const response = asRecord(await blocksClient.iam.roles.get(String(role.itemId)));
  const data = asRecord(response.data);
  const source = Object.keys(data).length ? data : asRecord(response);
  const permissions = source.permissions;
  return {
    name: typeof source.name === "string" ? source.name : undefined,
    slug: typeof source.slug === "string" ? source.slug : undefined,
    description: typeof source.description === "string" ? source.description : undefined,
    permissionNames: toStringArrayLocal(permissions)
  };
}

export async function listAssignableRoleNames(): Promise<string[]> {
  const response = await blocksClient.iam.roles.assignable();
  const items = Array.isArray(response) ? response : asList(response);
  return items
    .map((item) => (typeof item === "string" ? item : asRecord(item).name))
    .filter((name): name is string => typeof name === "string");
}

function roleSlug(role: IamRole): string {
  if (role.slug) return role.slug;
  if (role.name) return role.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  throw new Error("Role has no slug or name.");
}

function toStringArrayLocal(value: unknown): string[] {
  return Array.isArray(value) ? value.map((entry) => String(entry)).filter(Boolean) : [];
}

export async function createPermission(input: { name: string; description?: string; severity?: string }): Promise<void> {
  const response = await blocksClient.iam.permissions.create({
    name: input.name,
    description: input.description,
    severity: input.severity
  });
  expectIamSuccess(response, "Create permission");
}

export async function updatePermission(itemId: string, input: { name: string; description?: string; severity?: string }): Promise<void> {
  const response = await blocksClient.iam.permissions.update(itemId, {
    name: input.name,
    description: input.description,
    severity: input.severity
  });
  expectIamSuccess(response, "Update permission");
}

export async function listAssignableRoles(): Promise<string[]> {
  const response = await blocksClient.iam.roles.assignable();
  const items = Array.isArray(response) ? response : asList(response);
  return items
    .map((item) => (typeof item === "string" ? item : asRecord(item).name))
    .filter((name): name is string => typeof name === "string");
}

// IAM returns `roles` as an array, a comma-separated string, or an array of
// objects depending on the endpoint — coerce to plain name strings.
export function toRoleNames(roles: unknown): string[] {
  if (Array.isArray(roles)) {
    return roles
      .map((role) => (typeof role === "string" ? role : String((role as { name?: unknown })?.name ?? "")))
      .filter(Boolean);
  }
  if (typeof roles === "string" && roles) {
    return roles.split(",").map((role) => role.trim()).filter(Boolean);
  }
  return [];
}

// The users LIST response omits roles; the per-user GET carries them.
export async function getUserRoles(userId: string): Promise<string[]> {
  const response = await blocksClient.iam.users.get(userId);
  const record = asRecord(response);
  const user = Object.keys(asRecord(record.data)).length ? asRecord(record.data) : record;
  return toRoleNames(user.roles);
}

// ---------- error extraction ----------

// IAM validation failures carry { message, errors: [{ errorMessage }] }.
export function describeIamError(err: unknown): string {
  if (err instanceof BlocksApiError) {
    const body = err.body as { message?: string; errors?: { errorMessage?: string }[] } | undefined;
    const first = body?.errors?.[0]?.errorMessage;
    return body?.message ?? first ?? `${err.status} ${err.statusText}`;
  }
  return err instanceof Error ? err.message : String(err);
}

function expectIamSuccess(response: unknown, what: string): void {
  const record = asRecord(response);
  if (record.isSuccess === false) {
    const errors = record.errors;
    const first = Array.isArray(errors) ? (errors[0] as { errorMessage?: string } | undefined)?.errorMessage : undefined;
    const message = typeof record.message === "string" && record.message ? record.message : undefined;
    throw new Error(first ?? message ?? `${what} failed`);
  }
}

type ListShape = {
  // BlocksQueryListResponse: data IS the items array (not a wrapper object).
  data?: unknown[];
  items?: unknown[];
  totalCount?: number;
};

function asRecord(value: unknown): Record<string, unknown> {
  return (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
}

function asList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  const record = asRecord(value);
  const items = record.items ?? (Array.isArray(record.data) ? record.data : undefined);
  return Array.isArray(items) ? items : [];
}

function normalizeList(response: unknown): { items: unknown[]; totalCount: number } {
  const record = (response ?? {}) as ListShape;
  const items = Array.isArray(record.data) ? record.data : (record.items ?? []);
  const totalCount = typeof record.totalCount === "number" ? record.totalCount : items.length;
  return { items, totalCount };
}

export async function listUsers(pageNo: number, pageSize: number): Promise<{ items: IamUser[]; totalCount: number }> {
  // IAM uses a POST-read contract: pageNo/pageSize plus optional search fields.
  const response = await blocksClient.iam.users.list({ pageNo, pageSize } as Parameters<typeof blocksClient.iam.users.list>[0]);
  const { items, totalCount } = normalizeList(response);
  return {
    items: items
      .map((item) => item as IamUser)
      .filter((user) => typeof user.itemId === "string"),
    totalCount
  };
}

export async function listRoles(pageNo: number, pageSize: number): Promise<{ items: IamRole[]; totalCount: number }> {
  const response = await blocksClient.iam.roles.list({ pageNo, pageSize } as Parameters<typeof blocksClient.iam.roles.list>[0]);
  const { items, totalCount } = normalizeList(response);
  return {
    items: items
      .map((item) => item as IamRole)
      .filter((role) => typeof role.itemId === "string"),
    totalCount
  };
}

export async function listPermissions(pageNo: number, pageSize: number): Promise<{ items: IamPermission[]; totalCount: number }> {
  const response = await blocksClient.iam.permissions.list({ pageNo, pageSize } as Parameters<typeof blocksClient.iam.permissions.list>[0]);
  const { items, totalCount } = normalizeList(response);
  return {
    items: items
      .map((item) => item as IamPermission)
      .filter((permission) => typeof permission.itemId === "string"),
    totalCount
  };
}
