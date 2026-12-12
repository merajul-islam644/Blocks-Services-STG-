import { blocksClient } from "../../lib/blocks/client";

// Organizations admin + self-service surface (blocks-iam-organizations skill).
// Mutations here are tenant-boundary changes — the UI confirms each exact
// payload with the user before calling, per the admin-mutations flow.

export type Org = Record<string, unknown> & {
  itemId?: string;
  name?: string;
  description?: string;
};

function asRecord(value: unknown): Record<string, unknown> {
  return (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
}

// organizations.my(): envelope may carry the array on `organizations` or `data`.
export async function listMyOrganizations(): Promise<Org[]> {
  const response = asRecord(await blocksClient.iam.organizations.my());
  const direct = response.organizations;
  const data = response.data;
  const items: unknown[] = Array.isArray(direct)
    ? direct
    : Array.isArray(data)
      ? data
      : (asRecord(data).organizations as unknown[] | undefined) ?? [];
  return items.map((item) => asRecord(item) as Org).filter((org) => typeof org.name === "string" || typeof org.itemId === "string");
}

// organizations.list(): Page starts at 0 from the SDK, and Filter.* fields are
// only accepted alongside a non-empty Filter.Search. The list envelope carries
// the array on `organizations` (same as .my()) — not on `data`/`items`.
export async function listAllOrganizations(search: string, page: number, pageSize: number): Promise<{ items: Org[]; totalCount: number }> {
  const response = await blocksClient.iam.organizations.list({
    Page: Math.max(0, page - 1),
    PageSize: pageSize,
    ...(search.trim() ? { "Filter.Search": search.trim(), "Filter.Name": search.trim() } : {})
  } as Parameters<typeof blocksClient.iam.organizations.list>[0]);

  const record = asRecord(response);
  const data = record.data;
  const items: unknown[] = Array.isArray(data)
    ? data
    : (asRecord(data).items as unknown[] | undefined)
      ?? (Array.isArray(record.organizations) ? record.organizations : undefined)
      ?? (Array.isArray(record.items) ? record.items : []);
  const totalCount = typeof record.totalCount === "number" ? record.totalCount : items.length;
  return { items: items.map((item) => asRecord(item) as Org), totalCount };
}

export async function getOrgConfig(): Promise<Record<string, unknown>> {
  return asRecord(await blocksClient.iam.organizations.getConfig());
}

// saveConfig replaces the stored config — always spread the current config
// and patch only what changes (see admin-mutations flow).
export async function saveOrgConfig(current: Record<string, unknown>, patch: Record<string, unknown>): Promise<void> {
  const response = await blocksClient.iam.organizations.saveConfig({ ...current, ...patch });
  const record = asRecord(response);
  if (record.isSuccess === false) {
    throw new Error(`Saving organization config failed: ${JSON.stringify(record.errors ?? {})}`);
  }
}

export async function createOrganization(input: { name: string; description?: string }): Promise<void> {
  const response = await blocksClient.iam.organizations.create({
    name: input.name,
    ...(input.description ? { description: input.description } : {})
  });
  const record = asRecord(response);
  if (record.isSuccess === false) {
    throw new Error(`Creating the organization failed: ${JSON.stringify(record.errors ?? {})}`);
  }
}

export async function getOrganization(organizationId: string): Promise<Org> {
  const response = await blocksClient.iam.organizations.get(organizationId);
  return recordAsOrg(response) as Org;
}

function recordAsOrg(value: unknown): Record<string, unknown> {
  const record = asRecord(value);
  const data = asRecord(record.data);
  return Object.keys(data).length ? data : record;
}

export async function updateOrganization(organizationId: string, patch: Record<string, unknown>): Promise<void> {
  const response = await blocksClient.iam.organizations.update(organizationId, patch);
  const record = asRecord(response);
  if (record.isSuccess === false) {
    throw new Error(`Updating the organization failed: ${JSON.stringify(record.errors ?? {})}`);
  }
}

export type SignupSettings = {
  emailPasswordSignUp: boolean;
  ssoSignUp: boolean;
  defaultRolesOnSignUp: string[];
  defaultPermissionsOnSignUp: string[];
};

// GET spells the lists defaultRolesForNewUser/defaultPermissionsForNewUser;
// POST needs them renamed to ...OnSignUp, and ALL FOUR fields every time
// (omitted booleans become false, omitted lists become empty).
export async function getSignupSettings(): Promise<SignupSettings> {
  const record = recordAsOrg(await blocksClient.iam.signupSettings.get());
  const data = asRecord(record.data);
  const source = Object.keys(data).length ? data : record;
  return {
    emailPasswordSignUp: Boolean(source.emailPasswordSignUp ?? source.isEmailPasswordSignUp),
    ssoSignUp: Boolean(source.ssoSignUp ?? source.isSsoSignUp),
    defaultRolesOnSignUp: toStringArray(source.defaultRolesForNewUser ?? source.defaultRolesOnSignUp),
    defaultPermissionsOnSignUp: toStringArray(source.defaultPermissionsForNewUser ?? source.defaultPermissionsOnSignUp)
  };
}

export async function saveSignupSettings(settings: SignupSettings): Promise<void> {
  const response = await blocksClient.iam.signupSettings.save({
    emailPasswordSignUp: settings.emailPasswordSignUp,
    ssoSignUp: settings.ssoSignUp,
    defaultRolesOnSignUp: settings.defaultRolesOnSignUp,
    defaultPermissionsOnSignUp: settings.defaultPermissionsOnSignUp
  });
  const record = asRecord(response);
  if (record.isSuccess === false) {
    throw new Error(`Saving signup policy failed: ${JSON.stringify(record.errors ?? {})}`);
  }
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((entry) => String(entry)).filter(Boolean) : [];
}

// SDK-only (no CLI equivalent): IAM swaps the session's org context server-side
// using the refresh token from the session cookie — nothing to send here.
export async function switchOrg(organizationId: string): Promise<void> {
  await blocksClient.auth.switchOrganization({ organizationId });
}
