// audit_* tools — full CRUD over the Duplicate API Audit page's working
// set, so the chat assistant can manage and fire user-defined probes
// without touching the page: list, add, delete, run (safe + write-gated),
// run-all-safe, and curl generation.
//
// STORAGE BRIDGE: the working set lives in localStorage under the
// duplicate page's own key (DUPLICATE_STORAGE_KEY). The page keeps it in
// React state, so every mutation here also dispatches
// `duplicate-audit:store-changed` — the open page listens and reloads,
// and `duplicate-audit:probe-result` updates the matching row's status
// live when a probe fires from chat. The two surfaces stay in sync
// without a reload.
//
// FENCE PARITY: mutating verbs (POST/PUT/PATCH/DELETE) never run through
// audit_run_endpoint — they need audit_run_write_endpoint, which is
// registered in the chat's destructive set, so the UI confirmation modal
// gates it exactly like the page's own per-row dialog.
//
// Run semantics mirror the page: 15s timeout per probe, the real HTTP
// status captured via the tracking fetch window, response preview capped.

import { lastHttpStatusSince, markHttpStatusWindow } from "../../lib/blocks/client";
import { buildCallCurl } from "../api-audit/curlBuilder";
import {
  buildCustomEndpoint,
  CUSTOM_ENDPOINT_VERBS,
  DUPLICATE_PROBE_EVENT,
  DUPLICATE_STORAGE_KEY,
  DUPLICATE_STORE_EVENT,
  loadCustomEndpoints,
  loadDuplicateServices,
  saveCustomEndpoints,
  saveDuplicateServices
} from "../api-audit/customEndpoints";
import type { AuditEntry } from "../api-audit/auditCatalog";
import { auditCatalog } from "../api-audit/auditCatalog";
import type { ToolSpec } from "./chatTools";

const CALL_TIMEOUT_MS = 15000;
const PREVIEW_CAP = 1500;
const RUN_ALL_MAX = 50;

const BODY_VERBS = new Set(["POST", "PUT", "PATCH"]);
const MUTATING_VERBS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const VERBS_SET = new Set<string>(CUSTOM_ENDPOINT_VERBS);

type ProbeOutcome = { httpStatus?: number; durationMs: number; preview?: string; error?: string };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function loadSet(): AuditEntry[] {
  return loadCustomEndpoints(DUPLICATE_STORAGE_KEY);
}

// The MAIN API Audit page's runnable set: the built-in platform catalog
// plus that page's own user-added endpoints. Distinct from the Duplicate
// page's working set (loadSet above) — the audit_* tools drive the
// duplicate, the catalog_* family drives this one.
function mainEntries(): AuditEntry[] {
  return [...auditCatalog, ...loadCustomEndpoints()];
}

function saveSet(entries: AuditEntry[]): void {
  saveCustomEndpoints(entries, DUPLICATE_STORAGE_KEY);
  window.dispatchEvent(new CustomEvent(DUPLICATE_STORE_EVENT));
}

function cap(text: string, limit: number): string {
  return text.length > limit ? `${text.slice(0, limit)}…(truncated)` : text;
}

function isMutatingVerb(verb: string): boolean {
  return MUTATING_VERBS.has(verb.toUpperCase());
}

function findEntry(entries: AuditEntry[], verb: string, path: string): AuditEntry | undefined {
  const method = `${verb.toUpperCase()} ${path}`;
  return entries.find((entry) => entry.method.toLowerCase() === method.toLowerCase());
}

function describeEntry(entry: AuditEntry): Record<string, unknown> {
  return {
    method: entry.method,
    endpoint: entry.endpoint,
    service: entry.service,
    requiresAuth: entry.requiresAuth,
    mutating: isMutatingVerb(entry.method.split(" ")[0] ?? ""),
    paused: entry.paused === true,
    headerCount: entry.headers?.length ?? 0,
    hasBody: Boolean(entry.bodyJson?.trim())
  };
}

// Same race as the page's runOne: a hung connection must not stall the
// chat; the loser lands as an error row.
async function runEntry(entry: AuditEntry): Promise<ProbeOutcome> {
  const start = performance.now();
  const marker = markHttpStatusWindow();
  try {
    const race = Promise.race([
      entry.run(),
      sleep(CALL_TIMEOUT_MS).then(() => {
        throw new Error(`timeout after ${CALL_TIMEOUT_MS / 1000}s`);
      })
    ]);
    const result = await race;
    const outcome: ProbeOutcome = {
      httpStatus: lastHttpStatusSince(marker),
      durationMs: Math.round(performance.now() - start),
      preview: summarize(result)
    };
    dispatchProbeResult(entry, outcome);
    return outcome;
  } catch (error) {
    const outcome: ProbeOutcome = {
      httpStatus: lastHttpStatusSince(marker),
      durationMs: Math.round(performance.now() - start),
      error: describeError(error)
    };
    dispatchProbeResult(entry, outcome);
    return outcome;
  }
}

function summarize(value: unknown): string {
  try {
    const text = JSON.stringify(value);
    if (text === undefined) return String(value);
    return cap(text, PREVIEW_CAP);
  } catch {
    return String(value);
  }
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    const e = error as Error & { status?: number; code?: string };
    const tag = e.status ? `HTTP ${e.status}` : e.code ? e.code : "error";
    return `${tag}: ${e.message}`;
  }
  return String(error);
}

// Live-sync: the open Duplicate API Audit page paints this probe's result
// onto the matching row (status pill, duration, error) without a reload.
function dispatchProbeResult(entry: AuditEntry, outcome: ProbeOutcome): void {
  window.dispatchEvent(new CustomEvent(DUPLICATE_PROBE_EVENT, { detail: { method: entry.method, endpoint: entry.endpoint, ...outcome } }));
}

function line(entry: AuditEntry, outcome: ProbeOutcome): string {
  const status = outcome.error ? `${outcome.httpStatus ?? "no-response"} (${outcome.error})` : String(outcome.httpStatus ?? "no-response");
  return `${entry.method} → ${status} · ${outcome.durationMs} ms`;
}

// Aggregated analysis for a batch run: pass rate, status-class histogram,
// slowest endpoints and the failure list — the model reads this table and
// interprets the results for the user.
function analyzeBatch(batch: Array<{ entry: AuditEntry; outcome: ProbeOutcome }>): string {
  const histogram: Record<string, number> = {};
  const failures: string[] = [];
  const timed: Array<{ label: string; ms: number }> = [];
  let passed = 0;
  for (const { entry, outcome } of batch) {
    const status = outcome.httpStatus;
    if (status === undefined) {
      histogram["no-response"] = (histogram["no-response"] ?? 0) + 1;
    } else {
      const cls = `${Math.floor(status / 100)}xx`;
      histogram[cls] = (histogram[cls] ?? 0) + 1;
      if (status >= 200 && status < 300) passed += 1;
    }
    if (outcome.error || (status !== undefined && status >= 300)) failures.push(line(entry, outcome));
    timed.push({ label: entry.method, ms: outcome.durationMs });
  }
  const slowest = [...timed]
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 3)
    .map((t) => `${t.label} (${t.ms} ms)`)
    .join(", ");
  const mix = Object.entries(histogram)
    .map(([cls, count]) => `${cls}=${count}`)
    .join(", ");
  const parts = [
    `Analysis: ${passed}/${batch.length} passed (2xx). Status mix: ${mix || "none"}.`,
    `Slowest: ${slowest || "—"}.`,
    failures.length ? `Failures (${failures.length}):\n${failures.map((f) => `- ${f}`).join("\n")}` : "Failures: none."
  ];
  return parts.join("\n");
}

export const AUDIT_TOOL_SPECS: ToolSpec[] = [
  {
    type: "function",
    function: {
      name: "audit_list_endpoints",
      description:
        "List the Duplicate API Audit page's working set: every user-added endpoint with its verb, path, service, auth flag and whether it is a mutating (write) probe. Call this first before add/delete/run on an unfamiliar set.",
      parameters: { type: "object", properties: {}, required: [] }
    }
  },
  {
    type: "function",
    function: {
      name: "audit_add_endpoint",
      description:
        "Add one endpoint to the Duplicate API Audit working set. Path must start with '/' and contain no spaces; bodyJson (POST/PUT/PATCH only) must be valid JSON. Duplicate method+path is rejected.",
      parameters: {
        type: "object",
        properties: {
          verb: { type: "string", enum: [...CUSTOM_ENDPOINT_VERBS], description: "HTTP verb" },
          path: { type: "string", description: "Gateway path starting with /, e.g. /iam/v4/example/resource" },
          service: { type: "string", description: "Optional service group label (default: custom)" },
          requiresAuth: { type: "boolean", description: "Send the session token (default true)" },
          headers: {
            type: "array",
            description: "Optional extra request headers",
            items: { type: "object", properties: { key: { type: "string" }, value: { type: "string" } }, required: ["key", "value"] }
          },
          bodyJson: { type: "string", description: "Raw JSON body text — POST/PUT/PATCH only" }
        },
        required: ["verb", "path"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "audit_delete_endpoint",
      description:
        "Delete one endpoint from the Duplicate API Audit working set. Identify it by path; pass the verb too when several verbs share the path. Audit History records are NOT touched.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "The endpoint's gateway path" },
          verb: { type: "string", enum: [...CUSTOM_ENDPOINT_VERBS], description: "Verb when several endpoints share the path" }
        },
        required: ["path"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "audit_run_endpoint",
      description:
        "Run one READ-ONLY endpoint from the Duplicate API Audit working set and report the real HTTP status, duration and response preview. GET only — for POST/PUT/PATCH/DELETE use audit_run_write_endpoint (it asks the user first).",
      parameters: {
        type: "object",
        properties: {
          verb: { type: "string", enum: ["GET"], description: "GET" },
          path: { type: "string", description: "The endpoint's gateway path" }
        },
        required: ["verb", "path"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "audit_run_write_endpoint",
      description:
        "Run one MUTATING endpoint (POST/PUT/PATCH/DELETE) from the Duplicate API Audit working set. Destructive: the user confirms in a dialog before it fires.",
      parameters: {
        type: "object",
        properties: {
          verb: { type: "string", enum: [...MUTATING_VERBS], description: "POST, PUT, PATCH or DELETE" },
          path: { type: "string", description: "The endpoint's gateway path" }
        },
        required: ["verb", "path"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "audit_run_all_safe",
      description:
        "Run every non-mutating endpoint in the Duplicate API Audit working set sequentially (each capped at 15s, at most 50) and return one status line per endpoint plus pass/fail counts. Mutating probes stay fenced out.",
      parameters: { type: "object", properties: {}, required: [] }
    }
  },
  {
    type: "function",
    function: {
      name: "audit_set_endpoint_paused",
      description:
        "Pause or resume one endpoint in the Duplicate API Audit working set. Paused endpoints are SKIPPED by audit_run_all_safe (manual single runs still work).",
      parameters: {
        type: "object",
        properties: {
          verb: { type: "string", description: "The endpoint's HTTP verb" },
          path: { type: "string", description: "The endpoint's gateway path" },
          paused: { type: "boolean", description: "true = pause, false = resume" }
        },
        required: ["verb", "path", "paused"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "audit_list_services",
      description:
        "List the Duplicate API Audit page's service-group registry — the names the endpoint form's Service dropdown offers, with how many working-set endpoints currently use each.",
      parameters: { type: "object", properties: {}, required: [] }
    }
  },
  {
    type: "function",
    function: {
      name: "audit_add_service",
      description:
        "Add a service-group name to the Duplicate API Audit registry so it appears in the endpoint form's Service dropdown. Duplicate names (case-insensitive) are rejected.",
      parameters: {
        type: "object",
        properties: { name: { type: "string", description: "Service group name, e.g. billing" } },
        required: ["name"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "audit_delete_service",
      description:
        "Remove a service-group name from the Duplicate API Audit registry. Endpoints already using it keep their label — only the dropdown entry goes away.",
      parameters: {
        type: "object",
        properties: { name: { type: "string", description: "Service group name to remove" } },
        required: ["name"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "audit_build_curl",
      description:
        "Build a copyable curl for one endpoint against this tenant's gateway and copy it to the clipboard (best effort). Works for working-set entries; unknown paths build from the given verb/path/headers/body.",
      parameters: {
        type: "object",
        properties: {
          verb: { type: "string", description: "HTTP verb (default GET)" },
          path: { type: "string", description: "Gateway path starting with /" },
          headers: {
            type: "array",
            description: "Optional extra headers for an endpoint that is not in the working set",
            items: { type: "object", properties: { key: { type: "string" }, value: { type: "string" } }, required: ["key", "value"] }
          },
          bodyJson: { type: "string", description: "Optional JSON body for POST/PUT/PATCH" }
        },
        required: ["verb", "path"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "catalog_list",
      description:
        "List every runnable endpoint of the MAIN API Audit page (/api-audit): the built-in platform catalog plus that page's own user-added endpoints, each with an index usable by the catalog_run_* tools. (This page HAS the built-in catalog — the Duplicate page's user-added set is covered by the audit_* tools.) Call this first to learn the indices.",
      parameters: { type: "object", properties: {}, required: [] }
    }
  },
  {
    type: "function",
    function: {
      name: "catalog_run_endpoint",
      description:
        "Fire the REAL HTTP request for one read-only endpoint of the main API Audit page and return its actual response — verdict, HTTP status, duration and body preview. This is a genuine network call made from the chat, NOT a navigation: never call navigate_app for endpoint testing or analysis. Identify it by index (from catalog_list) or verb+path. Mutating probes are refused here — use catalog_run_write_endpoint (it asks the user first).",
      parameters: {
        type: "object",
        properties: {
          index: { type: "number", description: "Endpoint index from catalog_list" },
          verb: { type: "string", description: "HTTP verb when identifying by verb+path" },
          path: { type: "string", description: "Gateway path when identifying by verb+path" }
        },
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "catalog_run_write_endpoint",
      description:
        "Run one MUTATING endpoint (POST/PUT/PATCH/DELETE) of the main API Audit page. Destructive: the user confirms in a dialog before it fires.",
      parameters: {
        type: "object",
        properties: {
          index: { type: "number", description: "Endpoint index from catalog_list" },
          verb: { type: "string", description: "HTTP verb when identifying by verb+path" },
          path: { type: "string", description: "Gateway path when identifying by verb+path" }
        },
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "catalog_run_all_safe",
      description:
        "Fire REAL HTTP requests for every read-only endpoint of the main API Audit page sequentially (each capped at 15s, at most 50) and return an aggregated analysis of the actual network responses — pass rate, status-class histogram, slowest endpoints, failure list — plus one status line per endpoint. A genuine batch probe from the chat, NOT a navigation: never call navigate_app for endpoint testing or analysis. Mutating probes stay fenced out. Can take a while.",
      parameters: { type: "object", properties: {}, required: [] }
    }
  }
];

// Runs one audit tool and returns the result text for the model. Never
// throws — failures come back as ERROR text so the agent loop can tell
// the model what went wrong (same contract as executeChatTool).
export async function executeAuditTool(
  name: string,
  argsJson: string,
  onProgress?: (text: string) => void
): Promise<string> {
  let args: Record<string, unknown> = {};
  try {
    args = argsJson ? (JSON.parse(argsJson) as Record<string, unknown>) : {};
  } catch {
    args = {};
  }
  try {
    switch (name) {
      case "audit_list_endpoints": {
        const entries = loadSet();
        if (entries.length === 0) return "Working set is empty — add endpoints with audit_add_endpoint.";
        return cap(JSON.stringify(entries.map(describeEntry), null, 1), 4000);
      }

      case "audit_add_endpoint": {
        const verb = String(args.verb ?? "GET").toUpperCase();
        if (!VERBS_SET.has(verb)) return `ERROR: verb must be one of ${CUSTOM_ENDPOINT_VERBS.join(", ")}.`;
        const path = String(args.path ?? "").trim();
        if (!path.startsWith("/")) return "ERROR: path must start with '/'.";
        if (/\s/.test(path)) return "ERROR: path cannot contain spaces.";
        const headers = Array.isArray(args.headers)
          ? (args.headers as Array<Record<string, unknown>>)
              .map((h) => ({ key: String(h.key ?? "").trim(), value: String(h.value ?? "").trim() }))
              .filter((h) => h.key.length > 0)
          : [];
        const bodyJson = typeof args.bodyJson === "string" ? args.bodyJson.trim() : "";
        if (BODY_VERBS.has(verb) && bodyJson) {
          try {
            JSON.parse(bodyJson);
          } catch {
            return "ERROR: bodyJson must be valid JSON.";
          }
        }
        if (!BODY_VERBS.has(verb) && bodyJson) return `ERROR: ${verb} carries no body — drop bodyJson.`;
        const entries = loadSet();
        const method = `${verb} ${path}`;
        if (entries.some((entry) => entry.method.toLowerCase() === method.toLowerCase())) {
          return `ERROR: "${method}" is already in the working set.`;
        }
        entries.push(
          buildCustomEndpoint({
            verb,
            path,
            service: String(args.service ?? "").trim() || "custom",
            requiresAuth: args.requiresAuth !== false,
            headers,
            bodyJson: BODY_VERBS.has(verb) ? bodyJson : ""
          })
        );
        saveSet(entries);
        return `Added ${method}${isMutatingVerb(verb) ? " (mutating — runs only through audit_run_write_endpoint)" : ""}. Working set now has ${entries.length} endpoints.`;
      }

      case "audit_delete_endpoint": {
        const path = String(args.path ?? "").trim();
        const verb = typeof args.verb === "string" ? args.verb.toUpperCase() : undefined;
        const entries = loadSet();
        const matches = entries.filter((entry) => entry.endpoint === path && (!verb || entry.method.toUpperCase().startsWith(`${verb} `)));
        if (matches.length === 0) return `ERROR: no endpoint with path "${path}"${verb ? ` and verb ${verb}` : ""} in the working set.`;
        if (matches.length > 1 && !verb) {
          return `ERROR: ${matches.length} endpoints share that path (${matches.map((m) => m.method).join(", ")}) — pass the verb.`;
        }
        const kept = entries.filter((entry) => !matches.includes(entry));
        saveSet(kept);
        return `Deleted ${matches.map((m) => m.method).join(", ")}. Working set now has ${kept.length} endpoints.`;
      }

      case "audit_run_endpoint":
      case "audit_run_write_endpoint": {
        const verb = String(args.verb ?? "").toUpperCase();
        const path = String(args.path ?? "").trim();
        if (!verb || !path) return "ERROR: verb and path are required.";
        if (name === "audit_run_endpoint" && verb !== "GET") {
          return `ERROR: ${verb} is a mutating probe — use audit_run_write_endpoint (the user will be asked to confirm).`;
        }
        const entry = findEntry(loadSet(), verb, path);
        if (!entry) return `ERROR: "${verb} ${path}" is not in the working set — add it first (audit_add_endpoint).`;
        const outcome = await runEntry(entry);
        const statusLine = line(entry, outcome);
        const preview = outcome.preview ? `\nPreview: ${outcome.preview}` : "";
        return `${statusLine}${outcome.error ? "" : preview}`;
      }

      case "audit_run_all_safe": {
        const entries = loadSet()
          .filter((entry) => !isMutatingVerb(entry.method.split(" ")[0] ?? "") && entry.paused !== true)
          .slice(0, RUN_ALL_MAX);
        if (entries.length === 0) return "No non-mutating (and unpaused) endpoints in the working set.";
        const skipped = loadSet().length - entries.length;
        let passed = 0;
        const lines: string[] = [];
        for (const entry of entries) {
          const outcome = await runEntry(entry);
          if (outcome.error === undefined && outcome.httpStatus !== undefined && outcome.httpStatus < 300) passed += 1;
          lines.push(line(entry, outcome));
        }
        return `${passed}/${entries.length} passed (2xx).${skipped > 0 ? ` (${skipped} skipped: mutating or paused.)` : ""}\n${lines.join("\n")}`;
      }

      case "audit_set_endpoint_paused": {
        const verb = String(args.verb ?? "").toUpperCase();
        const path = String(args.path ?? "").trim();
        const paused = args.paused === true;
        const entries = loadSet();
        const found = findEntry(entries, verb, path);
        if (!found) return `ERROR: "${verb} ${path}" is not in the working set.`;
        const next = entries.map((entry) =>
          entry.method.toLowerCase() === found.method.toLowerCase() ? { ...entry, paused: paused || undefined } : entry
        );
        saveSet(next);
        return `${found.method} ${paused ? "paused — audit_run_all_safe now skips it" : "resumed"}.`;
      }

      case "audit_list_services": {
        const registry = loadDuplicateServices();
        if (registry.length === 0) return 'Registry is empty — add one with audit_add_service. ("custom" is always available in the form.)';
        const entries = loadSet();
        const lines = registry.map((service) => {
          const used = entries.filter((entry) => entry.service === service).length;
          return `${service} — ${used} endpoint${used === 1 ? "" : "s"}`;
        });
        return cap(lines.join("\n"), 2000);
      }

      case "audit_add_service": {
        const clean = String(args.name ?? "").trim();
        if (!clean) return "ERROR: a service name is required.";
        const registry = loadDuplicateServices();
        if (registry.some((entry) => entry.toLowerCase() === clean.toLowerCase())) {
          return `ERROR: "${clean}" already exists in the registry.`;
        }
        saveDuplicateServices([...registry, clean]);
        return `Service "${clean}" added — it now appears in the endpoint form's Service dropdown.`;
      }

      case "audit_delete_service": {
        const clean = String(args.name ?? "").trim();
        const registry = loadDuplicateServices();
        const kept = registry.filter((entry) => entry.toLowerCase() !== clean.toLowerCase());
        if (kept.length === registry.length) return `ERROR: "${clean}" is not in the registry.`;
        const stillUsing = loadSet().filter((entry) => entry.service === clean).length;
        saveDuplicateServices(kept);
        return `Service "${clean}" removed from the registry.${stillUsing > 0 ? ` ${stillUsing} endpoint(s) still carry the label — their rows are unchanged.` : ""}`;
      }

      case "audit_build_curl": {
        const verb = String(args.verb ?? "GET").toUpperCase();
        const path = String(args.path ?? "").trim();
        if (!path.startsWith("/")) return "ERROR: path must start with '/'.";
        const stored = findEntry(loadSet(), verb, path);
        const headers = Array.isArray(args.headers)
          ? (args.headers as Array<Record<string, unknown>>).map((h) => ({ key: String(h.key ?? ""), value: String(h.value ?? "") }))
          : stored?.headers ?? [];
        const bodyJson = typeof args.bodyJson === "string" ? args.bodyJson : stored?.bodyJson ?? "";
        const curl = buildCallCurl(`${verb} ${path}`, path, headers, bodyJson);
        let clipboardNote = "(clipboard blocked — copy it from this message)";
        try {
          await navigator.clipboard.writeText(curl);
          clipboardNote = "and copied to your clipboard";
        } catch {
          // Clipboard blocked (permission / focus) — the text is in the chat.
        }
        return `curl ${clipboardNote}:\n${curl}`;
      }

      case "catalog_list": {
        const entries = mainEntries();
        const listed = entries.map((entry, index) => ({ index, ...describeEntry(entry) }));
        return `Main API Audit page has ${entries.length} runnable endpoints (built-in catalog + its user-added set):\n${cap(
          JSON.stringify(listed, null, 1),
          8000
        )}`;
      }

      case "catalog_run_endpoint":
      case "catalog_run_write_endpoint": {
        const entries = mainEntries();
        const index = typeof args.index === "number" ? args.index : Number.isFinite(Number(args.index)) ? Number(args.index) : -1;
        let entry: AuditEntry | undefined;
        if (index >= 0 && index < entries.length) {
          entry = entries[index];
        } else {
          const verb = String(args.verb ?? "").toUpperCase();
          const path = String(args.path ?? "").trim();
          if (!verb || !path) return "ERROR: identify the endpoint by index (from catalog_list) or by verb + path.";
          if (name === "catalog_run_endpoint" && verb !== "GET") {
            return `ERROR: ${verb} is a mutating probe — use catalog_run_write_endpoint (the user will be asked to confirm).`;
          }
          entry = findEntry(entries, verb, path);
        }
        if (!entry) return "ERROR: no such endpoint on the main API Audit page — call catalog_list for the current list.";
        if (name === "catalog_run_endpoint" && isMutatingVerb(entry.method.split(" ")[0] ?? "")) {
          return `ERROR: ${entry.method} is mutating — use catalog_run_write_endpoint (the user will be asked to confirm).`;
        }
        const outcome = await runEntry(entry);
        const ok = !outcome.error && outcome.httpStatus !== undefined && outcome.httpStatus < 300;
        const verdict = ok ? "PASS" : "FAIL";
        const preview = outcome.preview ? `\nPreview: ${outcome.preview}` : "";
        return `[${verdict}] ${line(entry, outcome)}${outcome.error ? "" : preview}`;
      }

      case "catalog_run_all_safe": {
        const all = mainEntries();
        const entries = all
          .filter((entry) => !isMutatingVerb(entry.method.split(" ")[0] ?? "") && entry.paused !== true)
          .slice(0, RUN_ALL_MAX);
        if (entries.length === 0) return "No non-mutating (and unpaused) endpoints on the main API Audit page.";
        const skipped = all.length - entries.length;
        const batch: Array<{ entry: AuditEntry; outcome: ProbeOutcome }> = [];
        for (let position = 0; position < entries.length; position++) {
          const entry = entries[position];
          const outcome = await runEntry(entry);
          batch.push({ entry, outcome });
          // Live progress: the chat panel shows which probe is firing right
          // now, one updating line per endpoint — a 50-endpoint batch takes
          // minutes and must not sit silent.
          onProgress?.(`[${position + 1}/${entries.length}] ${line(entry, outcome)}`);
        }
        const lines = batch.map(({ entry, outcome }) => line(entry, outcome));
        return cap(
          `Ran ${entries.length} read-only endpoints sequentially.${skipped > 0 ? ` (${skipped} skipped: mutating or paused.)` : ""}\n${analyzeBatch(
            batch
          )}\n${lines.join("\n")}`,
          8000
        );
      }

      default:
        return `ERROR: unknown tool "${name}"`;
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return `ERROR: ${cap(detail, 500)}`;
  }
}
