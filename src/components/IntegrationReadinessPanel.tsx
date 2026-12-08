import { useCallback, useEffect, useMemo, useState } from "react";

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
type Plugin = {
  id: string;
  name: string;
  group: string;
  purpose: string;
  state: "live-adapter" | "credential-gated" | "planned";
  key?: string;
  dependency?: string;
};
const PLUGINS: Plugin[] = [
  { id: "openai", name: "OpenAI", group: "AI & agents", purpose: "Primary Copilot, model routing and tool calling", state: "credential-gated", key: "OPENAI_API_KEY" },
  { id: "gemini", name: "Google Gemini", group: "AI & agents", purpose: "Text-only Copilot fallback", state: "credential-gated", key: "GEMINI_API_KEY" },
  { id: "firebase", name: "Firebase", group: "Identity & data", purpose: "Google sign-in, identity verification and Firestore", state: "credential-gated", key: "FIREBASE_SERVICE_ACCOUNT_JSON" },
  { id: "supabase", name: "Supabase", group: "Identity & data", purpose: "Server-side Postgres workspace event mirror", state: "credential-gated", key: "SUPABASE_SECRET_KEY" },
  { id: "paypal", name: "PayPal", group: "Payments", purpose: "Verified USD $99/month recurring subscriptions and webhooks", state: "credential-gated", key: "PAYPAL_CLIENT_ID + PAYPAL_CLIENT_SECRET + PAYPAL_PLAN_ID + PAYPAL_WEBHOOK_ID" },
  { id: "linz", name: "LINZ Data Service", group: "Aotearoa geospatial", purpose: "Official WMTS aerial/topographic tiles and WFS parcels", state: "credential-gated", key: "LINZ_API_KEY" },
  { id: "geonet", name: "GeoNet", group: "Aotearoa geospatial", purpose: "Public earthquake feed", state: "live-adapter" },
  { id: "open-meteo", name: "Open-Meteo", group: "Climate & resilience", purpose: "Three-day Aotearoa forecast with rainfall and wind indicators", state: "live-adapter" },
  { id: "opentopodata", name: "OpenTopoData", group: "Aotearoa geospatial", purpose: "NZDEM8m elevation lookup", state: "live-adapter" },
  { id: "basemaps", name: "OpenStreetMap / CARTO / Esri / OpenTopoMap", group: "Aotearoa geospatial", purpose: "Client-side map tile sources with attribution", state: "live-adapter" },
  { id: "metservice", name: "MetService", group: "Climate & resilience", purpose: "Official weather warnings and forecast data adapter", state: "planned", dependency: "Provider access and licensing review" },
  { id: "niwa", name: "NIWA", group: "Climate & resilience", purpose: "Climate, hydrology and environmental datasets", state: "planned", dependency: "Dataset/API access review" },
  { id: "google-maps", name: "Google Maps Platform", group: "Mapping & routing", purpose: "Places, routing and geocoding", state: "planned", key: "GOOGLE_MAPS_API_KEY" },
  { id: "github", name: "GitHub", group: "Developer operations", purpose: "Repository, issue and deployment evidence links", state: "planned", key: "GITHUB_APP_PRIVATE_KEY / GITHUB_APP_ID" },
  { id: "sentry", name: "Sentry", group: "Observability", purpose: "Error monitoring and release health", state: "planned", key: "SENTRY_DSN" },
  { id: "posthog", name: "PostHog", group: "Observability", purpose: "Consent-gated server-side product events", state: "credential-gated", key: "POSTHOG_PROJECT_API_KEY" },
  { id: "resend", name: "Resend", group: "Messaging", purpose: "Transactional email and verified domain delivery", state: "planned", key: "RESEND_API_KEY" },
  { id: "twilio", name: "Twilio", group: "Messaging", purpose: "SMS alert delivery with consent and rate controls", state: "planned", key: "TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN" },
  { id: "cloudflare", name: "Cloudflare", group: "Infrastructure", purpose: "Edge security, DNS and object storage integration", state: "planned", key: "CLOUDFLARE_API_TOKEN" },
  { id: "stripe", name: "Stripe", group: "Payments", purpose: "Alternative payment provider adapter", state: "planned", dependency: "Only add if a separate payment route is approved; PayPal remains primary" },
  { id: "notion", name: "Notion", group: "Knowledge & workflow", purpose: "Project documentation and operational runbooks", state: "planned", key: "NOTION_API_KEY" },
];

const LABELS: Record<string, string> = {
  openai: "OpenAI Copilot", gemini: "Google Gemini", firebase: "Firebase Auth",
  supabase: "Supabase Postgres", paypal: "PayPal Subscriptions", linz: "LINZ Data Service",
  geonet: "GeoNet", opentopodata: "OpenTopoData", basemaps: "Map tile providers", "open-meteo": "Open-Meteo forecast",
};
const humanize = (value: string) => value.replaceAll("_", " ");
const stateLabel = (state: Plugin["state"]) => state === "live-adapter" ? "Adapter implemented" : state === "credential-gated" ? "Needs credentials / verification" : "Planned adapter";
export function IntegrationReadinessPanel() {
  const [data, setData] = useState<IntegrationResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [group, setGroup] = useState("All");
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/integrations/status", { cache: "no-store" });
      if (!response.ok) throw new Error(`Integration status returned HTTP ${response.status}.`);
      setData((await response.json()) as IntegrationResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load integration status.");
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const groups = useMemo(() => ["All", ...Array.from(new Set(PLUGINS.map((plugin) => plugin.group)))], []);
  const visiblePlugins = group === "All" ? PLUGINS : PLUGINS.filter((plugin) => plugin.group === group);
  const implementedCount = PLUGINS.filter((plugin) => plugin.state !== "planned").length;
  return (
    <section id="integration-readiness" className="rounded-2xl border border-[#DCE2DD] bg-white p-6 md:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.16em] text-[#0D6E4E]">Platform connectivity</div>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-[#101813]">API integrations & plugin registry</h2>
          <p className="mt-1 max-w-3xl text-sm text-[#526358]">A single inventory of provider adapters, credential gates and planned connectors. A configured key is not proof of a successful upstream call.</p>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading} className="rounded-lg border border-[#DCE2DD] px-4 py-2.5 text-sm font-semibold text-[#425248] disabled:opacity-50">
          {loading ? "Refreshing…" : "Refresh status"}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-[#A33B32]">{error}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-[#F6F8F6] p-4"><div className="text-2xl font-semibold text-[#101813]">{PLUGINS.length}</div><div className="text-xs text-[#526358]">Registered providers</div></div>
        <div className="rounded-xl bg-[#F6F8F6] p-4"><div className="text-2xl font-semibold text-[#101813]">{implementedCount}</div><div className="text-xs text-[#526358]">Adapters implemented / credential-gated</div></div>
        <div className="rounded-xl bg-[#F6F8F6] p-4"><div className="text-2xl font-semibold text-[#101813]">{PLUGINS.length - implementedCount}</div><div className="text-xs text-[#526358]">Planned adapters</div></div>
      </div>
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
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-[#101813]">Provider plugin catalogue</h3>
          <select value={group} onChange={(event) => setGroup(event.target.value)} className="rounded-lg border border-[#DCE2DD] bg-white px-3 py-2 text-sm text-[#425248]">
            {groups.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {visiblePlugins.map((plugin) => {
            const live = data?.integrations[plugin.id];
            const configured = live?.configured;
            return <article key={plugin.id} className="rounded-xl border border-[#E5EAE6] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><div className="text-sm font-semibold text-[#101813]">{plugin.name}</div><div className="mt-1 text-[10px] font-mono uppercase tracking-wide text-[#7A887F]">{plugin.group}</div></div>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${plugin.state === "planned" ? "bg-slate-100 text-slate-600" : configured ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{plugin.state === "planned" ? stateLabel(plugin.state) : configured ? "Configured · verify live" : stateLabel(plugin.state)}</span>
              </div>
              <p className="mt-3 text-xs leading-5 text-[#526358]">{plugin.purpose}</p>
              {plugin.key && <p className="mt-2 break-words text-[10px] font-mono text-[#7A887F]">Secret: {plugin.key}</p>}
              {plugin.dependency && <p className="mt-2 text-[10px] text-[#7A887F]">Next gate: {plugin.dependency}</p>}
            </article>;
          })}
        </div>
      </div>
      <p className="text-[11px] text-[#7A887F]">{data?.timestamp ? `Last checked: ${new Date(data.timestamp).toLocaleString()}` : "Waiting for the first status check."} · Status checks expose configuration metadata only; secrets are never returned. Planned providers are catalogue entries, not active integrations.</p>
    </section>
  );
}
