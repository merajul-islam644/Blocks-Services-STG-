import { Check, Copy } from "lucide-react";
import { useState } from "react";

// Terminal-style response pane shared by the Logic pages — same anatomy as
// the fn gateway panes on the Functions page: status head with latency and a
// copy button, body renders labeled values (raw JSON stays off-screen).
export type KvRow = { label: string; value: string; block?: boolean; lines?: string[] };

function prettyValue(value: unknown): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return value.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return String(value);
}

function joinPath(prefix: string, key: string): string {
  return prefix ? `${prefix} › ${key}` : key;
}

function toRows(label: string, value: unknown): KvRow[] {
  if (value === null || value === undefined) return [];
  if (Array.isArray(value) && value.length === 0) return [];
  if (Array.isArray(value)) {
    if (value.every((item) => item === null || typeof item !== "object")) {
      return [{ label, value: "", block: true, lines: value.map((item) => prettyValue(item)) }];
    }
    const objects = value.filter((item) => item !== null && typeof item === "object") as Record<string, unknown>[];
    const rows: KvRow[] = objects.slice(0, 5).map((obj, index) => {
      const summary = Object.entries(obj)
        .filter(([, v]) => v === null || typeof v !== "object")
        .slice(0, 3)
        .map(([k, v]) => `${k}: ${prettyValue(v)}`)
        .join(" · ");
      return { label: `${label} #${index + 1}`, value: summary || prettyValue(obj).slice(0, 140), block: false };
    });
    if (objects.length > 5) {
      rows.push({ label: `${label} · more`, value: `${objects.length - 5} more items`, block: false });
    }
    return rows;
  }
  if (typeof value === "object") {
    return Object.entries(value).flatMap(([key, nested]) => toRows(joinPath(label, key), nested));
  }
  const text = prettyValue(value);
  return [{ label, value: text, block: text.length > 64 }];
}

// Flatten any JSON into labeled rows. `fields` are dot-paths ("a.b") with
// display labels — when given, only those are shown; otherwise the object is
// walked generically (nested objects get "parent › child" labels, object
// arrays become one summary row per item, capped at 5).
export function flattenKv(data: unknown, fields?: [string, string][], prefix = ""): KvRow[] {
  if (fields && fields.length > 0 && data !== null && typeof data === "object") {
    const rows: KvRow[] = [];
    for (const [path, label] of fields) {
      const value = path
        .split(".")
        .reduce<unknown>((acc, key) => (acc !== null && typeof acc === "object" ? (acc as Record<string, unknown>)[key] : undefined), data);
      rows.push(...toRows(label, value));
    }
    return rows;
  }
  if (data === null || data === undefined) return [];
  if (typeof data !== "object") {
    return [{ label: prefix || "response", value: prettyValue(data), block: String(data).length > 64 }];
  }
  return Object.entries(data as Record<string, unknown>).flatMap(([key, value]) => toRows(joinPath(prefix, key), value));
}

export function ResponsePane({
  status,
  rows,
  raw,
  emptyHint,
}: {
  status: string;
  rows: KvRow[];
  raw?: unknown;
  emptyHint?: string;
}) {
  const [copied, setCopied] = useState(false);
  const hasContent = rows.length > 0;

  async function copyRaw() {
    if (raw === undefined) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(raw, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard refused — leave the copy state untouched */
    }
  }

  return (
    <div className="fn-terminal">
      <div className="fn-terminal-head">
        <span className="fn-dot" />
        <span className="fn-status mono">{status || (hasContent ? "200 OK" : "—")}</span>
        {raw !== undefined && hasContent ? (
          <button className="icon-button" onClick={copyRaw} aria-label="Copy raw response">
            {copied ? <Check size={14} /> : <Copy size={14} />}
          </button>
        ) : null}
      </div>
      {hasContent ? (
        <div className="fn-kv-list">
          {rows.map((row, index) =>
            row.block ? (
              <div key={`${row.label}-${index}`} className="fn-kv fn-kv-block">
                <span className="fn-kv-label">{row.label}</span>
                {row.lines ? (
                  <div className="fn-kv-value">
                    {row.lines.map((line, lineIndex) => (
                      <div key={lineIndex}>{line}</div>
                    ))}
                  </div>
                ) : (
                  <div className="fn-kv-value">{row.value}</div>
                )}
              </div>
            ) : (
              <div key={`${row.label}-${index}`} className="fn-kv">
                <span className="fn-kv-label">{row.label}</span>
                <span className="fn-kv-value">{row.value}</span>
              </div>
            )
          )}
        </div>
      ) : (
        <div className="fn-terminal-empty">{emptyHint ?? "—"}</div>
      )}
    </div>
  );
}
