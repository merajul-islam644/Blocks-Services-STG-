// The chat assistant's tools: what the model may see and do inside this
// console. Everything executes through blocksClient with the signed-in
// user's own session, so the platform's permissions and row-level policies
// apply exactly as they do for the user clicking around the UI. The model
// cannot reach anything the user cannot.
//
// Dangerous tools (currently delete_record) are gated: runAgentTurn asks
// the UI for confirmation before executing, and a denial is reported back
// to the model as a tool result.
//
// The web_* family (browseTools.ts) is different in kind: it drives a real
// local Chrome through the browse-bridge process (`npm run browse-bridge`),
// so the model can navigate, read, log into and act on external sites —
// acting as the user, exactly like every other tool here.

import { blocksClient } from "../../lib/blocks/client";
import { listEntries } from "../storage/storageApi";
import { listPermissions, listRoles, listUsers } from "../iam/iamApi";
import { listFunctionsLive, listProxiesLive, listSchedulesLive, listWorkflowsLive } from "../logic/logicApi";
import { WEB_TOOL_SPECS, executeWebTool } from "./browseTools";
import { AUDIT_TOOL_SPECS, executeAuditTool } from "./auditTools";

export type ToolSpec = {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
};

export type ToolCallRequest = { id: string; name: string; arguments: string };

// Dangerous tools are gated: runAgentTurn asks the UI for confirmation
// before executing, and a denial is reported back to the model as a tool
// result. delete_record removes tenant data; audit_run_write_endpoint
// fires a mutating probe against the tenant — same fence philosophy as
// the audit pages' own per-row dialog.
const DESTRUCTIVE_TOOLS = new Set(["delete_record", "audit_run_write_endpoint", "catalog_run_write_endpoint"]);

export function isDestructiveTool(name: string): boolean {
  return DESTRUCTIVE_TOOLS.has(name);
}

function asRecord(value: unknown): Record<string, unknown> {
  return (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
}

// Schema listing response carries fields; reuse them as the record query's
// selection so query_records works for any schema without hard-coding.
async function schemaFieldNames(schemaName: string): Promise<string[]> {
  const body = asRecord(await blocksClient.data.schemas.list({ pageNo: 1, pageSize: 100 }));
  const data = asRecord(body.data);
  const items = (Array.isArray(data.items) ? data.items : []) as Array<Record<string, unknown>>;
  const match = items.find((item) => (item.collectionName ?? item.schemaName) === schemaName);
  const fields = Array.isArray(match?.fields) ? (match?.fields as Array<Record<string, unknown>>) : [];
  // The schema list carries phantom boilerplate entries (Roles/UserIds/
  // Permissions, per-op Create/Read/Update/Delete) that do NOT exist on the
  // gateway's GraphQL type -- selecting them makes every query 400 with
  // "Field `Roles` does not exist on type ...".
  const PHANTOM = new Set(["Create", "Read", "Update", "Delete", "Roles", "UserIds", "Permissions"]);
  return fields.map((field) => String(field.name)).filter((name) => !PHANTOM.has(name));
}

function normalizeItems(response: unknown): Array<Record<string, unknown>> {
  const record = asRecord(response);
  const data = asRecord(record.data);
  const carrier = asRecord(
    Object.values(data).find((entry) => entry !== null && typeof entry === "object" && Array.isArray(asRecord(entry).items)) ?? data
  );
  return ((carrier.items ?? record.items ?? []) as Array<Record<string, unknown>>).map((item) => ({
    ...item,
    itemId: (item.itemId ?? item.ItemId) as string | undefined
  }));
}

function cap(text: string, limit = 4000): string {
  return text.length > limit ? `${text.slice(0, limit)}…(truncated)` : text;
}

async function paged<T>(call: () => Promise<{ items: T[]; totalCount: number }>): Promise<string> {
  const { items, totalCount } = await call();
  return cap(JSON.stringify({ totalCount, items }, null, 1));
}

const TOOL_SPECS: ToolSpec[] = [
  {
    type: "function",
    function: {
      name: "whoami",
      description: "Who the signed-in user is: name, email, user id and session claims. Call this first when the user asks about themselves or 'my' data.",
      parameters: { type: "object", properties: {}, required: [] }
    }
  },
  {
    type: "function",
    function: {
      name: "list_users",
      description: "List the project's IAM users (name, email, active flag, roles). Paginated.",
      parameters: {
        type: "object",
        properties: { pageNo: { type: "integer", description: "1-based page number, default 1" } },
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "list_roles",
      description: "List the project's IAM roles. Paginated.",
      parameters: {
        type: "object",
        properties: { pageNo: { type: "integer", description: "1-based page number, default 1" } },
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "list_permissions",
      description: "List the project's IAM permission definitions. Paginated.",
      parameters: {
        type: "object",
        properties: { pageNo: { type: "integer", description: "1-based page number, default 1" } },
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "list_schemas",
      description: "List the Data Gateway schemas with their field names and types. Call before query_records/create_record on an unfamiliar schema.",
      parameters: { type: "object", properties: {}, required: [] }
    }
  },
  {
    type: "function",
    function: {
      name: "query_records",
      description: "Read records from a Data Gateway schema. Paginated; returns the schema's own fields per record.",
      parameters: {
        type: "object",
        properties: {
          schemaName: { type: "string", description: "Exact schema (collection) name, e.g. ChatSession" },
          pageNo: { type: "integer", description: "1-based page number, default 1" },
          pageSize: { type: "integer", description: "Records per page, default 20, max 50" }
        },
        required: ["schemaName"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "create_record",
      description: "Create one record in a Data Gateway schema. `data` must use the schema's own field names (check list_schemas first).",
      parameters: {
        type: "object",
        properties: {
          schemaName: { type: "string" },
          data: { type: "object", description: "Field name → value map for the new record" }
        },
        required: ["schemaName", "data"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "update_record",
      description: "Update fields of one existing record. Only include the fields to change.",
      parameters: {
        type: "object",
        properties: {
          schemaName: { type: "string" },
          itemId: { type: "string", description: "The record's ItemId (from query_records)" },
          data: { type: "object", description: "Field name → new value map" }
        },
        required: ["schemaName", "itemId", "data"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "delete_record",
      description: "PERMANENTLY delete one record from a Data Gateway schema. Destructive: the UI asks the user for confirmation before this runs.",
      parameters: {
        type: "object",
        properties: {
          schemaName: { type: "string" },
          itemId: { type: "string", description: "The record's ItemId (from query_records)" }
        },
        required: ["schemaName", "itemId"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "list_files",
      description: "List files and folders in the project's storage, inside a directory (or the root when no directory is given).",
      parameters: {
        type: "object",
        properties: { parentDirectoryId: { type: "string", description: "Directory id; omit for the root" } },
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "list_logic_resources",
      description: "List deployed Logic resources of one kind: workflows, functions, proxies or schedules — names, status and basic metadata.",
      parameters: {
        type: "object",
        properties: {
          kind: { type: "string", enum: ["workflows", "functions", "proxies", "schedules"] }
        },
        required: ["kind"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "navigate_app",
      description: "Open one page of this console so the USER can see it in the UI. Exact routes: / (overview), /logic, /schedules, /workflow, /functions, /proxy, /mail, /secrets, /captcha, /channels, /oidc, /releases, /iam, /users, /roles, /permissions, /organizations, /mfa, /data, /records, /storage, /schemas, /provider, /api-audit (API probe matrix), /audit-history (saved audit run history), /duplicate-api-audit (same audit console without the built-in catalog — user-added endpoints only), /profile. Pick the exact route the user names — e.g. 'Audit History' means /audit-history, NOT /api-audit. IMPORTANT: this only SHOWS a page — it never runs or tests anything. When the user asks to run, test, verify or analyse API endpoints and their responses, use catalog_run_endpoint / catalog_run_all_safe / audit_run_endpoint instead — those fire the real HTTP probes from the chat.",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "App route path starting with /" } },
        required: ["path"]
      }
    }
  }
];

export const chatToolSpecs: ToolSpec[] = [...TOOL_SPECS, ...WEB_TOOL_SPECS, ...AUDIT_TOOL_SPECS];

function previewArgs(argsJson: string): string {
  try {
    const args = JSON.parse(argsJson) as Record<string, unknown>;
    return Object.entries(args)
      .map(([key, value]) => `${key}=${typeof value === "object" ? "{…}" : String(value).slice(0, 40)}`)
      .join(", ");
  } catch {
    return argsJson.slice(0, 60);
  }
}

// Runs one tool call and returns the result text for the model. Never
// throws -- failures come back as ERROR text so the agent loop can tell
// the model what went wrong.
export async function executeChatTool(
  name: string,
  argsJson: string,
  onProgress?: (text: string) => void
): Promise<string> {
  try {
    const args = argsJson ? (JSON.parse(argsJson) as Record<string, unknown>) : {};
    switch (name) {
      case "whoami": {
        const claims = asRecord(await blocksClient.auth.userInfo());
        return cap(JSON.stringify(claims, null, 1));
      }
      case "list_users":
        return await paged(() => listUsers(Number(args.pageNo ?? 1), 20));
      case "list_roles":
        return await paged(() => listRoles(Number(args.pageNo ?? 1), 20));
      case "list_permissions":
        return await paged(() => listPermissions(Number(args.pageNo ?? 1), 20));
      case "list_schemas": {
        const body = asRecord(await blocksClient.data.schemas.list({ pageNo: 1, pageSize: 100 }));
        const data = asRecord(body.data);
        const items = (Array.isArray(data.items) ? data.items : []) as Array<Record<string, unknown>>;
        const summary = items.map((item) => ({
          schema: item.collectionName ?? item.schemaName,
          fields: (Array.isArray(item.fields) ? (item.fields as Array<Record<string, unknown>>).map((field) => `${field.name}:${field.type}`) : [])
        }));
        return cap(JSON.stringify(summary, null, 1));
      }
      case "query_records": {
        const schemaName = String(args.schemaName);
        const fieldNames = await schemaFieldNames(schemaName);
        const response = await blocksClient.data.collection<Record<string, unknown>>(schemaName, { fields: fieldNames }).list({
          pageNo: Number(args.pageNo ?? 1),
          pageSize: Math.min(Number(args.pageSize ?? 20), 50)
        });
        return cap(JSON.stringify(normalizeItems(response), null, 1));
      }
      case "create_record": {
        const schemaName = String(args.schemaName);
        const fieldNames = await schemaFieldNames(schemaName);
        const payload: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(asRecord(args.data))) {
          if (fieldNames.includes(key)) payload[key] = value;
        }
        await blocksClient.data.collection<Record<string, unknown>>(schemaName, { fields: fieldNames }).create(payload);
        return `Record created in ${schemaName}.`;
      }
      case "update_record": {
        const schemaName = String(args.schemaName);
        const fieldNames = await schemaFieldNames(schemaName);
        const payload: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(asRecord(args.data))) {
          if (fieldNames.includes(key)) payload[key] = value;
        }
        await blocksClient.data.collection<Record<string, unknown>>(schemaName, { fields: fieldNames }).update(String(args.itemId), payload);
        return `Record ${String(args.itemId)} updated in ${schemaName}.`;
      }
      case "delete_record": {
        await blocksClient.data.collection<Record<string, unknown>>(String(args.schemaName), { fields: [] }).delete(String(args.itemId));
        return `Record ${String(args.itemId)} deleted from ${String(args.schemaName)}.`;
      }
      case "list_files": {
        const { items, totalChildCount } = await listEntries(args.parentDirectoryId ? String(args.parentDirectoryId) : undefined);
        return cap(JSON.stringify({ totalChildCount, items: items.slice(0, 40) }, null, 1));
      }
      case "list_logic_resources": {
        const kind = String(args.kind);
        if (kind === "workflows") return cap(JSON.stringify(await listWorkflowsLive(), null, 1));
        if (kind === "functions") return cap(JSON.stringify(await listFunctionsLive(), null, 1));
        if (kind === "proxies") return cap(JSON.stringify(await listProxiesLive(), null, 1));
        if (kind === "schedules") return cap(JSON.stringify(await listSchedulesLive(), null, 1));
        return `Unknown kind: ${kind}`;
      }
      case "navigate_app": {
        const path = String(args.path ?? "/");
        window.dispatchEvent(new CustomEvent("blocks:navigate", { detail: path.startsWith("/") ? path : `/${path}` }));
        return `Navigated the console to ${path}.`;
      }
      default: {
        // The web_* family (browse-bridge transport) and audit_* family
        // (Duplicate API Audit CRUD) live in their own modules; dispatch
        // anything they own by name prefix.
        if (name.startsWith("web_")) return executeWebTool(name, argsJson);
        if (name.startsWith("audit_") || name.startsWith("catalog_")) return executeAuditTool(name, argsJson, onProgress);
        return `ERROR: unknown tool "${name}"`;
      }
    }
  } catch (error) {
    const body = (error as { body?: { code?: string; message?: string } })?.body;
    const detail = body?.message || body?.code || (error instanceof Error ? error.message : String(error));
    return `ERROR: ${cap(detail, 500)}`;
  }
}

// For the tool-activity chip in the panel.
export function toolChipLabel(name: string, argsJson: string): string {
  return `${name}(${previewArgs(argsJson)})`;
}
