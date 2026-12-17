import {
  AlignLeft,
  Binary,
  BookA,
  Braces,
  Building2,
  Calculator,
  Check,
  Copy,
  CreditCard,
  Fingerprint,
  FileCode,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Globe,
  Hash,
  HeartPulse,
  KeyRound,
  KeySquare,
  Landmark,
  Clock,
  Link2,
  Network,
  Percent,
  Play,
  Ruler,
  ShieldCheck,
  Table,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { BlocksApiError, BlocksFunctionRunError } from "@seliseblocks/client";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { blocksClient } from "../../lib/blocks/client";
import { callLiveFunction, describeLogicError } from "../logic/logicApi";
import { useFunctionsLive } from "../logic/useLogic";
import { functionCatalog, type FunctionCatalogEntry } from "./functionCatalog";
import { formatBytes, fnHealthOf, recordFnRun, type FnHealth } from "./fnHealth";
import { Alert } from "../../shared/ui/Alert";
import { ActionButton } from "../../shared/ui/ActionButton";
import { PageHeader } from "../../shared/ui/PageHeader";
import { Skeleton } from "../../shared/ui/Skeleton";
import { StatusPill } from "../../shared/ui/StatusPill";

type Quote = {
  currency?: string;
  itemCount?: number;
  subtotal?: number;
  discountRate?: number;
  discountAmount?: number;
  vatRate?: number;
  vatAmount?: number;
  grandTotal?: number;
};

type CalcItem = { key: number; label: string; qty: string; unitPrice: string };

type RunMeta = { ms: number };

// One face per function — picked for what each function does, not decoration.
const FN_ICONS: Record<string, LucideIcon> = {
  "price-calculator": Calculator,
  "uuid-generator": Fingerprint,
  "sha256-hash": Hash,
  "base64-codec": Binary,
  "password-generator": KeyRound,
  "lorem-ipsum": AlignLeft,
  "emi-calculator": Percent,
  "bmi-calculator": HeartPulse,
  "unit-converter": Ruler,
  "slug-generator": Link2,
  "otp-generator": ShieldCheck,
  "text-stats": FileText,
  "csv-transformer": FileSpreadsheet,
  "cron-describe": Clock,
  "jwt-inspector": KeySquare,
  "iban-validator": Landmark,
  "card-validator": CreditCard,
  "text-diff": GitCompare,
  "markdown-renderer": FileCode,
  "matrix-linalg": Table,
  "graph-pathfinder": Network,
  "geo-toolkit": Globe,
  "word-service": BookA,
  "world-cities": Building2,
};

const money = (value: number | undefined, currency = "EUR") =>
  `${(value ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function FunctionsPage() {
  const { t } = useLocalization();
  const functionsQuery = useFunctionsLive();
  const liveNames = new Set((functionsQuery.data ?? []).map((f) => f.id));
  const catalogCount = functionCatalog.length;

  return (
    <section>
      <PageHeader title={t("functions.title")} subtitle={t("functions.subtitle")} />

      <div className="fn-gateway-strip">
        <span className="chip ok"><Zap size={12} /> Live fn gateway</span>
        <span className="fn-route mono">POST /api/fn/{"{functionId}"}</span>
        <span className="fn-route mono">{catalogCount} functions</span>
        <span className="fn-route mono">dev-os via same-origin proxy</span>
      </div>

      {functionsQuery.isPending ? (
        <div className="panel"><Skeleton className="skeleton-line-lg" /></div>
      ) : functionsQuery.isError ? (
        functionsQuery.error instanceof BlocksApiError && functionsQuery.error.status === 403 ? (
          <Alert tone="info">
            {t(
              "functions.listGated",
              "The deployed-functions list is admin-gated on the platform — every function below still runs live against its deployed build."
            )}
          </Alert>
        ) : (
          <Alert tone="info">{describeLogicError(functionsQuery.error, t)}</Alert>
        )
      ) : null}

      <div className="panel">
        <div className="panel-title"><Braces size={16} /><span>{t("functions.allTitle")}</span></div>
        <div className="fn-rows-list">
          {functionCatalog.map((entry) =>
            entry.id === "price-calculator" ? (
              <CalculatorRow key={entry.id} entry={entry} live={liveNames.has(entry.id)} />
            ) : (
              <ScenarioRow key={entry.id} entry={entry} live={liveNames.has(entry.id)} />
            )
          )}
        </div>
      </div>
    </section>
  );
}

// Shared left column for every function row: face, id, description, status.
function RowMeta({
  icon: Icon,
  id,
  description,
  live,
  actions,
  children,
}: {
  icon: LucideIcon;
  id: string;
  description?: string;
  live: boolean;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useLocalization();
  return (
    <div className="fn-row-meta">
      <div className="fn-card-head">
        <span className="icon-tile"><Icon size={18} /></span>
        <div className="min-w-0">
          <h2>{id}</h2>
          {description ? <p className="fn-desc">{description}</p> : null}
        </div>
      </div>
      <div className="chips">
        <StatusPill tone={live ? "good" : "neutral"}>
          {live ? t("functions.deployed", "Deployed") : t("functions.deployedPortal", "Portal-deployed")}
        </StatusPill>
        <span className="chip mono">POST /api/fn/{id}</span>
      </div>
      {actions ? <div className="fn-card-actions">{actions}</div> : null}
      {children}
    </div>
  );
}

// One row per catalog function: Run fires a live POST through the fn gateway
// with the entry's sample body. The right pane renders the response as
// labeled values (from the catalog's field map) — raw JSON stays behind the
// copy button, not on screen.
function ScenarioRow({ entry, live }: { entry: FunctionCatalogEntry; live: boolean }) {
  const { t } = useLocalization();
  const [result, setResult] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<RunMeta | null>(null);
  const [copied, setCopied] = useState(false);
  const [health, setHealth] = useState<FnHealth | null>(() => fnHealthOf(entry.id));
  const Icon = FN_ICONS[entry.id] ?? Braces;

  async function run() {
    setError(null);
    setResult(null);
    setMeta(null);
    setCopied(false);
    setBusy(true);
    const startedAt = performance.now();
    try {
      try {
        await blocksClient.auth.oidc.refreshToken();
      } catch { /* cookie-only session */ }
      const result = await callLiveFunction(entry.id, entry.id, entry.sample);
      const ms = Math.round(performance.now() - startedAt);
      const bytes = new Blob([JSON.stringify(result)]).size;
      setResult(result);
      setMeta({ ms });
      setHealth(recordFnRun(entry.id, ms, bytes));
    } catch (err) {
      setError(describeError(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function copyResult() {
    if (result === null) return;
    const copiedOk = await copyText(JSON.stringify(result, null, 2));
    if (copiedOk) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  }

  const rows = result !== null ? buildKvRows(entry, result) : [];

  return (
    <div className="fn-row">
      <RowMeta
        icon={Icon}
        id={entry.id}
        description={entry.description}
        live={live}
        actions={
          <ActionButton onClick={run} disabled={busy} icon={<Play size={16} />}>
            {busy ? t("functions.calculating", "Calling…") : t("functions.run", "Run live")}
          </ActionButton>
        }
      >
        {error ? <Alert tone="error">{error}</Alert> : null}
        <HealthLine health={health} />
      </RowMeta>
      <div className="fn-terminal">
        <div className="fn-terminal-head">
          <span className="fn-dot" />
          {result !== null ? (
            <span className="fn-status mono">200 OK{meta ? ` · ${meta.ms} ms` : ""}</span>
          ) : (
            <span className="fn-status mono">POST /api/fn/{entry.id}</span>
          )}
          {result !== null ? (
            <button className="icon-button" onClick={copyResult} aria-label={t("functions.copy", "Copy response")}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
          ) : null}
        </div>
        {result !== null ? (
          <div className="fn-kv-list">
            {rows.map((row) =>
              row.block ? (
                <div key={row.label} className="fn-kv fn-kv-block">
                  <span className="fn-kv-label">{row.label}</span>
                  {row.lines ? (
                    <div className="fn-kv-value">
                      {row.lines.map((line, index) => (
                        <div key={index}>{line}</div>
                      ))}
                    </div>
                  ) : (
                    <div className="fn-kv-value">{row.value}</div>
                  )}
                </div>
              ) : (
                <div key={row.label} className="fn-kv">
                  <span className="fn-kv-label">{row.label}</span>
                  <span className="fn-kv-value">{row.value}</span>
                </div>
              )
            )}
          </div>
        ) : (
          <div className="fn-terminal-empty">
            {busy
              ? t("functions.calculating", "Calling…")
              : t("functions.runHint", "Run live — the call posts the sample body to the deployed function and prints its real response here.")}
          </div>
        )}
      </div>
    </div>
  );
}

// The price-calculator row is fully interactive: the right pane carries the
// item editor and the live response side by side with the same row anatomy
// as every other function.
function CalculatorRow({ entry, live }: { entry: FunctionCatalogEntry; live: boolean }) {
  const { t } = useLocalization();
  const [items, setItems] = useState<CalcItem[]>([
    { key: 1, label: "Keyboard", qty: "2", unitPrice: "49.90" },
    { key: 2, label: "Monitor", qty: "1", unitPrice: "289.00" }
  ]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<RunMeta | null>(null);
  const [copied, setCopied] = useState(false);
  const [health, setHealth] = useState<FnHealth | null>(() => fnHealthOf("price-calculator"));

  function update(key: number, patch: Partial<CalcItem>) {
    setItems((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  const lineTotal = (row: CalcItem) => {
    const total = (Number(row.qty) || 0) * (Number(row.unitPrice) || 0);
    return total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  const previewSubtotal = items.reduce((sum, row) => sum + (Number(row.qty) || 0) * (Number(row.unitPrice) || 0), 0);

  async function calculate() {
    setError(null);
    setQuote(null);
    setMeta(null);
    setBusy(true);
    const startedAt = performance.now();
    try {
      // Keep the hosted session warm so the fn gateway sees a fresh sign-in
      // cookie on the proxy hop.
      try {
        await blocksClient.auth.oidc.refreshToken();
      } catch { /* cookie-only session — proceed and let the call report */ }
      const payload = items.map((row) => ({ sku: row.label, qty: Number(row.qty), unitPrice: Number(row.unitPrice) }));
      const result = await callLiveFunction<Quote>("price-calculator", "price-calculator", { items: payload, currency: "EUR" });
      const ms = Math.round(performance.now() - startedAt);
      const bytes = new Blob([JSON.stringify(result)]).size;
      setQuote(result);
      setMeta({ ms });
      setHealth(recordFnRun("price-calculator", ms, bytes));
    } catch (err) {
      setError(describeError(err, t));
    } finally {
      setBusy(false);
    }
  }

  const quoteReady = quote !== null && typeof quote.subtotal === "number";

  return (
    <div className="fn-row">
      <RowMeta
        icon={Calculator}
        id={entry.id}
        description={entry.description}
        live={live}
        actions={
          <ActionButton onClick={calculate} disabled={busy} icon={<Play size={16} />}>
            {busy ? t("functions.calculating", "Calling…") : t("functions.calculate", "Calculate")}
          </ActionButton>
        }
      >
        {error ? <Alert tone="error">{error}</Alert> : null}
        <HealthLine health={health} />
      </RowMeta>
      <div className="fn-terminal">
        <div className="fn-terminal-head">
          <span className="fn-dot" />
          <span className="fn-status mono">POST /api/fn/price-calculator</span>
          {quote !== null ? (
            <button
              className="icon-button"
              onClick={async () => {
                const copiedOk = await copyText(JSON.stringify(quote, null, 2));
                if (copiedOk) {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }
              }}
              aria-label={t("functions.copy", "Copy response")}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
          ) : null}
        </div>
        <div className="fn-terminal-body">
          <div className="fn-items-head">
            <span>{t("functions.itemName", "Item")}</span>
            <span>{t("functions.qty", "Qty")}</span>
            <span>{t("functions.unitPrice", "Unit €")}</span>
            <span>{t("functions.lineTotal", "Line")}</span>
            <span />
          </div>
          {items.map((row) => (
            <div key={row.key} className="fn-item-row">
              <input
                className="calc-input calc-input-label"
                value={row.label}
                onChange={(event) => update(row.key, { label: event.target.value })}
                aria-label={t("functions.itemName", "Item")}
              />
              <input
                className="calc-input"
                type="number"
                min="1"
                value={row.qty}
                onChange={(event) => update(row.key, { qty: event.target.value })}
                aria-label={t("functions.qty", "Qty")}
              />
              <input
                className="calc-input"
                type="number"
                min="0"
                step="0.01"
                value={row.unitPrice}
                onChange={(event) => update(row.key, { unitPrice: event.target.value })}
                aria-label={t("functions.unitPrice", "Unit price")}
              />
              <span className="fn-line">{lineTotal(row)}</span>
              <button
                className="icon-button"
                onClick={() => setItems((rows) => (rows.length > 1 ? rows.filter((r) => r.key !== row.key) : rows))}
                aria-label={t("functions.removeItem", "Remove item")}
                disabled={items.length === 1}
              >
                ✕
              </button>
            </div>
          ))}
          <div className="fn-items-footer">
            <ActionButton variant="icon" onClick={() => setItems((rows) => [...rows, { key: Date.now(), label: "", qty: "1", unitPrice: "0" }])}>
              {t("functions.addItem", "Add item")}
            </ActionButton>
            <span className="fn-hint mono">
              {t("functions.preview", "preview subtotal")} {previewSubtotal.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} EUR
            </span>
          </div>

          {busy ? (
            <Skeleton className="skeleton-line-lg" />
          ) : quoteReady ? (
            <>
              <div className="fn-hero">
                <span>{t("functions.grandTotal", "Grand total")}</span>
                <strong>{money(quote.grandTotal, quote.currency)}</strong>
              </div>
              <div className="fn-rows">
                <div><span>{t("functions.subtotal", "Subtotal")}</span><strong>{money(quote.subtotal, quote.currency)}</strong></div>
                <div>
                  <span>{t("functions.discount", "Discount")}</span>
                  <strong>{((quote.discountRate ?? 0) * 100).toFixed(0)}% · −{money(quote.discountAmount, quote.currency)}</strong>
                </div>
                <div>
                  <span>{t("functions.vat", "VAT")}</span>
                  <strong>{((quote.vatRate ?? 0) * 100).toFixed(0)}% · +{money(quote.vatAmount, quote.currency)}</strong>
                </div>
                <div><span>{t("functions.itemCount", "Items")}</span><strong>{quote.itemCount ?? items.length}</strong></div>
              </div>
            </>
          ) : quote ? (
            <pre className="fn-pre">{JSON.stringify(quote, null, 2)}</pre>
          ) : null}
          {meta ? <div className="fn-meta">⚡ {meta.ms} ms · 200 OK</div> : null}
        </div>
      </div>
    </div>
  );
}

// Health line: derived from the viewer's own observed runs (latency +
// response size), persisted per viewer — the honest observable set, since
// server-side metrics are admin-gated. Rendered as tinted chips: the grade
// pill plus one chip per stat, latency tinted by grade.
function HealthLine({ health }: { health: FnHealth | null }) {
  const { t } = useLocalization();
  if (!health) return null;
  const label =
    health.grade === "healthy"
      ? t("functions.healthOk", "Healthy")
      : health.grade === "slow"
        ? t("functions.healthSlow", "Slow")
        : t("functions.healthBad", "Degraded");
  const latencyTone = health.grade === "healthy" ? "chip-ok" : health.grade === "slow" ? "chip-warn" : "chip-bad";
  return (
    <div className="fn-health">
      <span className={`fn-health-pill fn-health-${health.grade}`}>● {label}</span>
      <span className={`fn-health-chip ${latencyTone}`}>⚡ {health.lastMs} ms · avg {health.avgMs} ms</span>
      <span className="fn-health-chip chip-info">⧉ {formatBytes(health.lastBytes)}</span>
      <span className="fn-health-chip">{health.runs.length} runs</span>
    </div>
  );
}

// Raw JSON stays off-screen: responses render as labeled values from the
// catalog's field map, with arrays and long values as stacked blocks.
type KvRow = { label: string; value: string; block: boolean; lines?: string[] };

function prettyValue(value: unknown): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return value.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return String(value);
}

function buildKvRows(entry: FunctionCatalogEntry, result: unknown): KvRow[] {
  const obj = (result ?? {}) as Record<string, unknown>;
  const toRow = (label: string, value: unknown): KvRow => {
    if (Array.isArray(value)) {
      return { label, value: "", block: true, lines: value.map((line) => prettyValue(line)) };
    }
    const text = prettyValue(value);
    return { label, value: text, block: text.length > 48 };
  };
  const fields = entry.fields ?? [];
  if (fields.length > 0) {
    return fields.flatMap(([key, label]) => {
      const value = obj[key];
      return value === undefined || value === null ? [] : [toRow(label, value)];
    });
  }
  return Object.entries(obj).map(([key, value]) => toRow(key, value));
}

function describeError(err: unknown, t: (key: string, fallback?: string) => string): string {
  if (err instanceof BlocksFunctionRunError) {
    return `${t("functions.callFailed", "Function call failed")}: ${err.errorCode ?? err.status} — ${err.errorMessage ?? ""}`;
  }
  if (err instanceof BlocksApiError) {
    return `${t("functions.callFailed", "Function call failed")}: ${err.status} ${err.statusText}`;
  }
  return `${t("functions.callFailed", "Function call failed")}: ${err instanceof Error ? err.message : String(err)}`;
}
