import { useCallback, useEffect, useState } from "react";

type Integration = {
  configured: boolean;
  status: string;
  mode?: string;
  environment?: string;
};
type IntegrationResponse = {
  timestamp?: string;
  integrations: Record<string, Integration>;
};
const LABELS: Record<string, string> = {
  openai: "OpenAI Copilot",
  firebase: "Firebase Auth",
  supabase: "Supabase Postgres",
  paypal: "PayPal Subscriptions",
  linz: "LINZ Data Service",
  geonet: "GeoNet",
  opentopodata: "OpenTopoData",
  basemaps: "Map tile providers",
};
function humanize(value: string) {
  return value.replaceAll("_", " ");
}
export function IntegrationReadinessPanel() {
  const [data, setData] = useState<IntegrationResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/integrations/status", { cache: "no-store" });
      if (!response.ok) throw new Error(`Integration status returned HTTP ${response.status}.`);
      const result = (await response.json()) as IntegrationResponse;
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load integration status.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  return (
    <section id="integration-readiness" className="rounded-2xl border border-[#DCE2DD] bg-white p-6 md:p-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.16em] text-[#0D6E4E]">Platform connectivity</div>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-[#101813]">API integration readiness</h2>
          <p className="mt-1 text-sm text-[#526358]">Configuration visibility for backend and geospatial providers. A configured key is not a live credential test.</p>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading} className="rounded-lg border border-[#DCE2DD] px-4 py-2.5 text-sm font-semibold text-[#425248] disabled:opacity-50">
          {loading ? "Refreshing…" : "Refresh status"}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-[#A33B32]">{error}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(data?.integrations || {}).map(([key, item]) => (
          <div key={key} className="rounded-xl border border-[#E5EAE6] bg-[#FAFBFA] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#101813]">{LABELS[key] || key}</span>
              <span className={`h-2.5 w-2.5 rounded-full ${item.configured ? "bg-emerald-600" : "bg-amber-500"}`} />
            </div>
            <div className="mt-2 text-xs font-medium capitalize text-[#425248]">{humanize(item.status)}</div>
            {item.environment && <div className="mt-1 text-[11px] text-[#6B7D72]">Environment: {item.environment}</div>}
            {item.mode && <div className="mt-1 text-[11px] leading-4 text-[#7A887F]">{item.mode}</div>}
          </div>
        ))}
      </div>
      <p className="text-[11px] text-[#7A887F]">{data?.timestamp ? `Last checked: ${new Date(data.timestamp).toLocaleString()}` : "Waiting for the first status check."} · No secret values are returned by this endpoint.</p>
    </section>
  );
}
