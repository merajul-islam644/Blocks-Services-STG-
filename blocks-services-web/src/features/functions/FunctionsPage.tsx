import { Braces, Play } from "lucide-react";
import { useState } from "react";
import { BlocksApiError, BlocksFunctionRunError } from "@seliseblocks/client";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { blocksClient } from "../../lib/blocks/client";
import { describeLogicError } from "../logic/logicApi";
import { useFunctionsLive } from "../logic/useLogic";
import { functionCatalog, type FunctionCatalogEntry } from "./functionCatalog";
import { Alert } from "../../shared/ui/Alert";
import { ActionButton } from "../../shared/ui/ActionButton";
import { PageHeader } from "../../shared/ui/PageHeader";
import { Skeleton } from "../../shared/ui/Skeleton";
import { StatusPill } from "../../shared/ui/StatusPill";

type Quote = {
  currency: string;
  itemCount: number;
  subtotal: number;
  discountRate: number;
  discountAmount: number;
  vatRate: number;
  vatAmount: number;
  grandTotal: number;
};

type CalcItem = { key: number; label: string; qty: string; unitPrice: string };

// The calculator is the fully interactive demo (it targets the deployed
// price-calculator). Every other function in the catalog gets its own card
// with a one-click live call against the fn gateway.
export function FunctionsPage() {
  const { t } = useLocalization();
  const functionsQuery = useFunctionsLive();
  const liveNames = new Set((functionsQuery.data ?? []).map((f) => f.id));

  return (
    <section>
      <PageHeader title={t("functions.title")} subtitle={t("functions.subtitle")} />

      {functionsQuery.isPending ? (
        <div className="panel"><Skeleton className="skeleton-line-lg" /></div>
      ) : functionsQuery.isError ? (
        <Alert tone="info">{describeLogicError(functionsQuery.error, t)}</Alert>
      ) : null}

      <CalculatorPanel liveDeployed={liveNames.has("price-calculator")} />

      <div className="panel">
        <div className="panel-title"><Braces size={16} /><span>{t("functions.allTitle")}</span></div>
        <div className="grid">
          {functionCatalog.filter((e) => e.id !== "price-calculator").map((entry) => (
            <ScenarioCard key={entry.id} entry={entry} live={liveNames.has(entry.id)} />
          ))}
        </div>
      </div>
    </section>
  );
}

function CalculatorPanel({ liveDeployed }: { liveDeployed: boolean }) {
  const { t } = useLocalization();
  const [items, setItems] = useState<CalcItem[]>([
    { key: 1, label: "Keyboard", qty: "2", unitPrice: "49.90" },
    { key: 2, label: "Monitor", qty: "1", unitPrice: "289.00" }
  ]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function update(key: number, patch: Partial<CalcItem>) {
    setItems((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  async function calculate() {
    setError(null);
    setQuote(null);
    setBusy(true);
    try {
      // The fn gateway wants a bearer (cookie-only sessions 404): exchange the
      // hosted session for a token first. The cached token also feeds the
      // client's accessToken resolver for this and later calls.
      try {
        await blocksClient.auth.oidc.refreshToken();
      } catch { /* cookie-only session — proceed and let the call report */ }
      const payload = items.map((row) => ({ sku: row.label, qty: Number(row.qty), unitPrice: Number(row.unitPrice) }));
      const result = await blocksClient.logic.functions.call<Quote>("price-calculator", {
        method: "POST",
        path: "price-calculator",
        body: { items: payload, currency: "EUR" }
      });
      setQuote(result);
    } catch (err) {
      setError(describeError(err, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="profile-card">
        <span className="icon-tile"><Braces size={20} /></span>
        <div className="profile-heading">
          <h3>price-calculator</h3>
          <span className="muted">{t("functions.subtitle", "Custom backend code the platform runs on demand.")}</span>
          <div className="chips">
            <StatusPill tone={liveDeployed ? "good" : "neutral"}>
              {liveDeployed ? t("functions.deployed", "Deployed") : t("functions.notVisible", "Deployed in the portal")}
            </StatusPill>
            <span className="chip">POST /price-calculator</span>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-title"><Braces size={16} /><span>{t("functions.calcTitle", "Live call: price calculator")}</span></div>
        {items.map((row) => (
          <div key={row.key} className="calc-row">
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
            <button className="icon-button" onClick={() => setItems((rows) => rows.filter((r) => r.key !== row.key))} aria-label={t("functions.removeItem", "Remove item")}>
              ✕
            </button>
          </div>
        ))}
        <div className="calc-actions">
          <ActionButton variant="icon" onClick={() => setItems((rows) => [...rows, { key: Date.now(), label: "", qty: "1", unitPrice: "0" }])}>
            {t("functions.addItem", "Add item")}
          </ActionButton>
          <ActionButton onClick={calculate} disabled={busy} icon={<Play size={16} />}>
            {busy ? t("functions.calculating", "Calculating...") : t("functions.calculate", "Calculate")}
          </ActionButton>
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="panel">
        <div className="panel-title"><Braces size={16} /><span>{t("functions.resultTitle", "Result (from the deployed function)")}</span></div>
        {busy ? (
          <Skeleton className="skeleton-line-lg" />
        ) : quote ? (
          <div className="metrics">
            <Metric label={t("functions.subtotal", "Subtotal")} value={`${quote.subtotal.toFixed(2)} ${quote.currency}`} />
            <Metric label={t("functions.discount", "Discount")} value={`${(quote.discountRate * 100).toFixed(0)}% (−${quote.discountAmount.toFixed(2)})`} />
            <Metric label={t("functions.vat", "VAT")} value={`${(quote.vatRate * 100).toFixed(0)}% (+${quote.vatAmount.toFixed(2)})`} />
            <Metric label={t("functions.grandTotal", "Grand total")} value={`${quote.grandTotal.toFixed(2)} ${quote.currency}`} strong />
          </div>
        ) : (
          <p className="muted">{t("functions.resultEmpty", "Add items and press Calculate — the call runs price-calculator on Blocks Logic and shows its real response.")}</p>
        )}
      </div>
    </>
  );
}

// One card per catalog function: Run fires a live POST through the fn gateway
// with the entry's sample body and prints the response inline.
function ScenarioCard({ entry, live }: { entry: FunctionCatalogEntry; live: boolean }) {
  const { t } = useLocalization();
  const [result, setResult] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      try {
        await blocksClient.auth.oidc.refreshToken();
      } catch { /* cookie-only session */ }
      const result = await blocksClient.logic.functions.call(entry.id, {
        method: "POST",
        path: entry.id,
        body: entry.sample
      });
      setResult(result);
    } catch (err) {
      setError(describeError(err, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h2>{entry.id}</h2>
      <p className="muted">{entry.description}</p>
      <div className="chips" style={{ margin: "8px 0" }}>
        <StatusPill tone={live ? "good" : "neutral"}>
          {live ? t("functions.deployed", "Deployed") : t("functions.deployedPortal", "Deployed (portal)")}
        </StatusPill>
        <span className="chip">POST /{entry.id}</span>
      </div>
      <div className="calc-actions">
        <ActionButton onClick={run} disabled={busy} icon={<Play size={16} />}>
          {busy ? t("functions.calculating", "Calling...") : t("functions.run", "Run live")}
        </ActionButton>
      </div>
      {error ? <Alert tone="error">{error}</Alert> : null}
      {result !== null ? (
        <pre className="mono" style={{ marginTop: 10, fontSize: 12 }}>{JSON.stringify(result, null, 2)}</pre>
      ) : null}
    </div>
  );
}

function Metric({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong className={strong ? "" : "metric-mono"} style={strong ? undefined : { fontSize: 15 }}>{value}</strong>
    </div>
  );
}

function describeError(err: unknown, t: (key: string, fallback?: string) => string): string {
  if (err instanceof BlocksFunctionRunError) {
    return `${t("functions.callFailed", "Function call failed")}: ${err.errorCode ?? err.status} — ${err.errorMessage ?? ""}`;
  }
  if (err instanceof BlocksApiError) {
    return `${t("functions.callFailed", "Function call failed")}: ${err.status} ${err.statusText}`;
  }
  return t("common.error", "Something went wrong.");
}
