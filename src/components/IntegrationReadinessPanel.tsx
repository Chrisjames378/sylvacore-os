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
  { id: "stripe", name: "Stripe", group: "Payments", purpose: "Alternative payment provider adapter", state: "planned", dependency: "Only add if separately approved; PayPal remains primary" },
  { id: "notion", name: "Notion", group: "Knowledge & workflow", purpose: "Project documentation and operational runbooks", state: "planned", key: "NOTION_API_KEY" },
];

const LABELS: Record<string, string> = {
  openai: "OpenAI Copilot", gemini: "Google Gemini", firebase: "Firebase Auth",
  supabase: "Supabase Postgres", paypal: "PayPal Subscriptions", linz: "LINZ Data Service",
  geonet: "GeoNet", opentopodata: "OpenTopoData", basemaps: "Map tile providers",
  "open-meteo": "Open-Meteo forecast", posthog: "PostHog Analytics",
};
const humanize = (value: string) => value.replaceAll("_", " ");
const stateLabel = (state: Plugin["state"]) =>
  state === "live-adapter" ? "Adapter implemented" :
  state === "credential-gated" ? "Needs credentials / verification" : "Planned adapter";

export function IntegrationReadinessPanel() {
  const [data, setData] = useState<IntegrationResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [group, setGroup] = useState("All");
  const [search, setSearch] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/integrations/status", {
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error(`Integration status returned HTTP ${response.status}.`);
      const result = await response.json() as IntegrationResponse;
      if (!result || typeof result.integrations !== "object" || !result.integrations) {
        throw new Error("The integration status response was incomplete.");
      }
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load integration status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const groups = useMemo(
    () => ["All", ...Array.from(new Set(PLUGINS.map((plugin) => plugin.group)))],
    []
  );
  const visiblePlugins = useMemo(() => {
    const term = search.trim().toLowerCase();
    return PLUGINS.filter((plugin) => {
      const inGroup = group === "All" || plugin.group === group;
      const inSearch = !term || [plugin.name, plugin.group, plugin.purpose, plugin.key || ""]
        .some((field) => field.toLowerCase().includes(term));
      return inGroup && inSearch;
    });
  }, [group, search]);

  const implementedCount = PLUGINS.filter((plugin) => plugin.state !== "planned").length;
  const configuredCount = Object.values(data?.integrations || {}).filter((item) => item.configured).length;
  const liveStatusCount = Object.keys(data?.integrations || {}).length;

  return (
    <section id="integration-readiness" aria-labelledby="integration-readiness-title"
      className="scroll-mt-24 rounded-2xl border border-[#cbd9cf] bg-white/95 p-5 shadow-[0_18px_55px_rgba(24,57,39,0.07)] backdrop-blur md:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.16em] text-[#0D6E4E]">Platform connectivity</div>
          <h2 id="integration-readiness-title" className="mt-1 text-2xl font-semibold tracking-tight text-[#101813]">API integrations & plugin registry</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-[#526358]">One searchable inventory for provider adapters, credential gates and planned connectors. To activate a credential-gated provider, add its server-side key in Vercel Preview environment variables for this feature branch, then redeploy and test. Never paste private keys into this page or browser storage. Configured credentials do not by themselves prove a successful upstream request.</p>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading}
          className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[#cbd9cf] bg-[#f4f8f5] px-4 py-2.5 text-sm font-semibold text-[#254b37] transition hover:bg-[#e8f1eb] disabled:cursor-wait disabled:opacity-50">
          {loading ? "Refreshing…" : "Refresh status"}
        </button>
      </div>

      {error && <p role="alert" className="rounded-lg border border-[#f2c7c2] bg-[#fff5f3] px-3 py-2 text-sm text-[#9b332b]">{error}</p>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-[#e0e9e2] bg-[#f3f8f4] p-4">
          <div className="text-2xl font-semibold tabular-nums text-[#153b29]">{PLUGINS.length}</div>
          <div className="text-xs text-[#526358]">Registered providers</div>
        </div>
        <div className="rounded-xl border border-[#e0e9e2] bg-[#f3f8f4] p-4">
          <div className="text-2xl font-semibold tabular-nums text-[#153b29]">{implementedCount}</div>
          <div className="text-xs text-[#526358]">Adapters implemented / credential-gated</div>
        </div>
        <div className="rounded-xl border border-[#e0e9e2] bg-[#f3f8f4] p-4">
          <div className="text-2xl font-semibold tabular-nums text-[#153b29]">{configuredCount}</div>
          <div className="text-xs text-[#526358]">Providers reporting configured</div>
        </div>
        <div className="rounded-xl border border-[#e0e9e2] bg-[#f3f8f4] p-4">
          <div className="text-2xl font-semibold tabular-nums text-[#153b29]">{PLUGINS.length - implementedCount}</div>
          <div className="text-xs text-[#526358]">Planned adapters</div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Search providers</span>
            <input value={search} onChange={(event) => setSearch(event.target.value)}
              placeholder="Search providers, capabilities or required secrets…"
              className="min-h-11 w-full rounded-lg border border-[#d5e0d8] bg-white px-3.5 text-sm text-[#17271d] placeholder:text-[#7a887f] focus:border-[#0d6e4e] focus:outline-none focus:ring-2 focus:ring-[#0d6e4e]/15" />
          </label>
          <label className="sm:w-64">
            <span className="sr-only">Filter provider category</span>
            <select value={group} onChange={(event) => setGroup(event.target.value)}
              className="min-h-11 w-full rounded-lg border border-[#d5e0d8] bg-white px-3 text-sm text-[#254b37] focus:border-[#0d6e4e] focus:outline-none focus:ring-2 focus:ring-[#0d6e4e]/15">
              {groups.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-semibold text-[#153b29]">Provider plugin catalogue</h3>
          <span className="text-xs font-mono text-[#68796e]">{visiblePlugins.length} of {PLUGINS.length} providers</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visiblePlugins.map((plugin) => {
            // The server retains its camelCase Open-Meteo key for backwards compatibility.
            const statusKey = plugin.id === "open-meteo" ? "openMeteo" : plugin.id;
            const live = data?.integrations?.[statusKey];
            const configured = live?.configured === true;
            return (
              <article key={plugin.id} className="flex min-w-0 flex-col rounded-xl border border-[#dce6df] bg-gradient-to-br from-white to-[#f6faf7] p-4 transition duration-200 hover:-translate-y-0.5 hover:border-[#a9c4b1] hover:shadow-[0_10px_25px_rgba(24,57,39,0.07)]">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="break-words text-sm font-semibold text-[#17271d]">{plugin.name}</div>
                    <div className="mt-1 text-[10px] font-mono uppercase tracking-wide text-[#718277]">{plugin.group}</div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                    plugin.state === "planned" ? "bg-slate-100 text-slate-600" :
                    configured ? "bg-emerald-100 text-emerald-800" : "bg-amber-50 text-amber-800"
                  }`}>
                    {plugin.state === "planned" ? stateLabel(plugin.state) :
                      configured ? "Configured · not live-tested" : stateLabel(plugin.state)}
                  </span>
                </div>
                <p className="mt-3 flex-1 text-xs leading-5 text-[#526358]">{plugin.purpose}</p>
                {plugin.key && <p className="mt-2 break-words text-[10px] font-mono text-[#748278]">Required: {plugin.key}</p>}
                {plugin.dependency && <p className="mt-2 text-[10px] leading-4 text-[#748278]">Next gate: {plugin.dependency}</p>}
                {live && <div className="mt-3 border-t border-[#e4ece6] pt-2 text-[10px] text-[#617267]">
                  <span className="font-semibold">{LABELS[plugin.id] || plugin.name}:</span> {humanize(live.status)}
                  {live.environment ? ` · ${live.environment}` : ""}
                </div>}
              </article>
            );
          })}
          {visiblePlugins.length === 0 && <div className="rounded-xl border border-dashed border-[#cbd9cf] p-8 text-center text-sm text-[#68796e] sm:col-span-2 xl:col-span-3">No providers match this search. Try another term or category.</div>}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e2ebe4] pt-3 text-[11px] text-[#718077]">
        <span>{data?.timestamp ? `Last checked: ${new Date(data.timestamp).toLocaleString()}` : "Waiting for the first status check."} · {liveStatusCount} live status records returned</span>
        <span>Secrets are never returned to the browser. Planned providers are catalogue entries, not active integrations.</span>
      </div>
    </section>
  );
}
