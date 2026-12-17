import { ArrowLeftRight, CloudSun } from "lucide-react";
import { useState } from "react";
import { BlocksApiError } from "@seliseblocks/client";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { blocksClient } from "../../lib/blocks/client";
import { describeLogicError } from "../logic/logicApi";
import { useProxiesLive } from "../logic/useLogic";
import { Alert } from "../../shared/ui/Alert";
import { ActionButton } from "../../shared/ui/ActionButton";
import { PageHeader } from "../../shared/ui/PageHeader";
import { ResponsePane, flattenKv } from "../../shared/ui/ResponsePane";
import { Skeleton } from "../../shared/ui/Skeleton";
import { StatusPill } from "../../shared/ui/StatusPill";

// Per-proxy demo call definitions: the route path + query the "Call" button
// sends through the proxy gateway. Real third-party APIs, keyless via Blocks.
const DEMOS: Record<string, { path: string; query?: Record<string, string>; label?: string }> = {
  "open-meteo": { path: "forecast", query: { latitude: "23.81", longitude: "90.41", current: "temperature_2m,weather_code" }, label: "Weather (Dhaka)" },
  "frankfurter-currency": { path: "latest", query: { base: "EUR", symbols: "USD,BDT" }, label: "EUR → USD/BDT rate" },
  "ip-geolocation": { path: "ipinfo", query: { format: "json" }, label: "Caller IP info" },
  "dog-images": { path: "random", label: "Random dog image" },
  "cat-facts": { path: "fact", label: "Random cat fact" },
  "random-quotes": { path: "advice", label: "Random advice" },
  "world-universities": { path: "jokes/random", label: "Chuck Norris joke" },
  "crypto-prices": { path: "price", query: { ids: "bitcoin,ethereum", vs_currencies: "usd" }, label: "BTC/ETH price" },
  "country-info": { path: "api", label: "Random user profile" },
  "public-holidays": { path: "holidays", label: "Next public holidays (BD)" }
};

export function ProxyPage() {
  const { t } = useLocalization();
  const proxiesQuery = useProxiesLive();
  const proxies = proxiesQuery.data ?? [];

  return (
    <section>
      <PageHeader title={t("proxy.title")} subtitle={t("proxy.subtitle")} />

      {proxiesQuery.isPending ? (
        <div className="panel"><Skeleton className="skeleton-line-lg" /></div>
      ) : proxiesQuery.isError ? (
        <Alert tone="error">{describeLogicError(proxiesQuery.error, t)}</Alert>
      ) : (
        <>
          <div className="metrics">
            <div className="metric">
              <span><ArrowLeftRight size={13} /> {t("proxy.allTitle", "All proxies")}</span>
              <strong>{String(proxies.length)}</strong>
            </div>
            <div className="metric">
              <span>{t("proxy.enabled", "Enabled")}</span>
              <strong>{String(proxies.filter((p) => p.enabled !== false).length)}</strong>
            </div>
          </div>
          {proxies.map((proxy) => (
            <ProxyCard key={proxy.itemId} proxy={proxy} />
          ))}
        </>
      )}
    </section>
  );
}

type LiveProxy = NonNullable<ReturnType<typeof useProxiesLive>["data"]>[number];

function ProxyCard({ proxy }: { proxy: LiveProxy }) {
  const { t } = useLocalization();
  const demo = DEMOS[proxy.slug];
  const [result, setResult] = useState<unknown>(null);
  const [status, setStatus] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function call() {
    if (!demo) return;
    setError(null);
    setResult(null);
    setBusy(true);
    const startedAt = performance.now();
    try {
      const result = await blocksClient.logic.proxy.request(proxy.slug, {
        method: "GET",
        path: demo.path,
        query: demo.query
      });
      setResult(result);
      setStatus(`200 OK · ${Math.round(performance.now() - startedAt)} ms`);
    } catch (err) {
      setError(describeProxyError(err, t));
    } finally {
      setBusy(false);
    }
  }

  const rows = result !== null ? flattenKv(result) : [];

  return (
    <div className="panel">
      <div className="profile-heading" style={{ marginBottom: 8 }}>
        <h3 style={{ margin: 0, fontSize: 18 }}>{proxy.name}</h3>
        <StatusPill tone={proxy.enabled === false ? "neutral" : "good"}>
          {proxy.enabled === false ? t("proxy.disabled", "Disabled") : t("proxy.enabled", "Enabled")}
        </StatusPill>
      </div>
      {proxy.description ? <p className="muted" style={{ margin: "4px 0 10px" }}>{proxy.description}</p> : null}
      <div className="chips" style={{ margin: "10px 0" }}>
        <span className="chip">slug: {proxy.slug}</span>
        {proxy.upstreamMasked ? <span className="chip mono">{proxy.upstreamMasked}</span> : null}
      </div>
      {demo ? (
        <div className="calc-actions">
          <ActionButton onClick={call} disabled={busy} icon={<CloudSun size={16} />}>
            {busy ? t("proxy.fetching", "Fetching...") : demo.label ?? t("proxy.fetchWeather", "Call now")}
          </ActionButton>
        </div>
      ) : null}
      {error ? <Alert tone="error">{error}</Alert> : null}
      {result !== null ? (
        <div style={{ marginTop: 10 }}>
          <ResponsePane status={status} rows={rows} raw={result} emptyHint="No response." />
        </div>
      ) : null}
    </div>
  );
}

function describeProxyError(err: unknown, t: (key: string, fallback?: string) => string): string {
  if (err instanceof BlocksApiError) {
    const code = (err.body as { code?: string } | null)?.code;
    return `${t("proxy.callFailed", "Proxy call failed")}: ${code ?? err.statusText} (${err.status})`;
  }
  return t("common.error", "Something went wrong.");
}
