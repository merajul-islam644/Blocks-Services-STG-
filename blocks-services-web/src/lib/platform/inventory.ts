// Build-time snapshot of this project's Blocks Logic resources (functions,
// proxies, workflows, portal schedules). Gathered via the blocks CLI; the SDK
// has no read path for workflows/schedules, so pages render this inventory and
// label it as a snapshot. Regenerate + redeploy to refresh.

export type FunctionEntry = {
  id: string;
  name: string;
  status: string;
  version: number;
  description: string;
};

export type ProxyEntry = {
  itemId: string;
  slug: string;
  name: string;
  status: string;
  description: string;
};

export type WorkflowEntry = {
  id: string;
  name: string;
  isPublished: boolean;
  trigger: { type: string; cron?: string; humanized: string };
  chain: string[];
  description: string;
};

// Portal webhook schedule (logic scheduler / Blocks OS Schedules section).
// Metadata only — the signing secret never appears here and header values are
// limited to the public project key.
export type SchedulerEntry = {
  id: string;
  name: string;
  isActive: boolean;
  cron: string;
  timezone: string;
  method: string;
  endpoint: string;
  headerKeys: string[];
  payloadSummary: string;
  description: string;
};

export type PlatformInventory = {
  generatedAt: string;
  note: string;
  functions: FunctionEntry[];
  proxies: ProxyEntry[];
  workflows: WorkflowEntry[];
  schedules: SchedulerEntry[];
  secrets: SecretEntry[];
  captchaConfigs: CaptchaEntry[];
  activeCaptchaForLogin: string | null;
  channels: ChannelEntry[];
  oidcClients: OidcClientEntry[];
  releases: ReleaseEntry[];
  storageProviders: StorageProviderEntry[];
  dataSchemas: DataSchemaEntry[];
};

// ---------- OS / platform-operations metadata (CLI-gathered, values-free) ----------

export type CaptchaEntry = {
  id: string;
  provider: string;
  siteKey: string;
  generator: string;
  enabled: boolean;
};

export type ChannelEntry = {
  name: string;
  description: string;
  persisted: boolean;
  disabled: boolean;
  builtIn: boolean;
};

export type OidcClientEntry = {
  clientId: string;
  clientName: string;
  clientType: string;
  redirectUris: string[];
  requireMfa: boolean;
  isAutoRedirect: boolean;
  requirePkce: boolean;
  isActive: boolean;
};

export type ReleaseEntry = {
  repo: string;
  branch: string;
  deployedUrl: string;
  lastDeployment: string;
  lastStatus: string;
  recentBuilds: { id: string; date: string; status: string }[];
};

export type StorageProviderEntry = {
  name: string;
  strategy: string;
  connectionStringStatus: string;
};

export type DataSchemaEntry = {
  name: string;
  collection: string;
  fields: string[];
};

// Metadata only — names, types, descriptions. Values are never readable by any
// surface (CLI, SDK, app), so nothing sensitive can land in this snapshot.
export type SecretEntry = {
  secretId: string;
  name: string;
  description: string;
  type: string;
  status: string;
  tags: string[];
  createdDate: string;
  lastRotatedDate?: string;
};

export const platformInventory: PlatformInventory = {
  generatedAt: "2026-12-13T00:00:00Z",
  note: "Build-time snapshot of this project's Blocks resources, gathered from the staging platform via the blocks CLI.",
  functions: [],
  proxies: [],
  workflows: [],
  schedules: [],
  secrets: [],
  captchaConfigs: [],
  activeCaptchaForLogin: null,
  channels: [],
  oidcClients: [
    {
      clientId: "15dd7c29-6281-4570-9b5c-5ab6accfdddd",
      clientName: "Blocks Services",
      clientType: "public",
      redirectUris: [],
      requireMfa: false,
      isAutoRedirect: false,
      requirePkce: false,
      isActive: true
    },
    {
      clientId: "d6b5b820-7999-4785-9bbb-72a022967569",
      clientName: "blocks-services-web",
      clientType: "public",
      redirectUris: [
        "https://dpbhjy.stg.slsblx.com/login/callback",
        "https://dpbhjy.stg.slsblx.com:5173/login/callback"
      ],
      requireMfa: false,
      isAutoRedirect: true,
      requirePkce: true,
      isActive: true
    }
  ],
  releases: [],
  storageProviders: [
    {
      name: "Default",
      strategy: "Azure",
      connectionStringStatus: "active"
    }
  ],
  dataSchemas: []
};
