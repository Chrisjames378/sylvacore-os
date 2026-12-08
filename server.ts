import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import crypto from "node:crypto";
import fs from "fs";
import path from "path";
import OpenAI from "openai";
import { GoogleGenAI } from "@google/genai";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.use(express.json({ limit: "1mb" }));

// Baseline browser security headers for API and SPA responses.
// Keep OAuth popup compatibility and avoid a restrictive CSP until the
// production asset policy has been verified against every external integration.
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)");
  next();
});

type OpenAiModelId = "gpt-4o" | "gpt-4o-mini" | "o3-mini";
const ALLOWED_OPENAI_MODELS: OpenAiModelId[] = ["gpt-4o", "gpt-4o-mini", "o3-mini"];
const RATE_LIMIT_PER_MIN = 30;
const rateBuckets = new Map<string, number[]>();

let sessionRequests = 0;
let sessionTotalTokens = 0;

interface CopilotAction {
  type:
    | "setNzuPreset"
    | "toggleYieldPlugin"
    | "setCrisisScenario"
    | "focusPillar"
    | "setMapBasemap";
  args: Record<string, unknown>;
}

interface CopilotHistoryTurn {
  role?: string;
  content?: string;
}

interface CopilotRequestBody {
  query?: string;
  model?: string;
  history?: CopilotHistoryTurn[];
  context?: Record<string, unknown>;
}

function getMaskedKeyFingerprint(key: string | undefined): string | null {
  if (!key) return null;
  const trimmed = key.trim();
  if (trimmed.length < 10) return "configured";
  return `${trimmed.slice(0, 6)}•••${trimmed.slice(-4)}`;
}

function checkRateLimit(ip: string): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const windowStart = now - 60_000;
  const recent = (rateBuckets.get(ip) ?? []).filter((ts) => ts > windowStart);
  if (recent.length >= RATE_LIMIT_PER_MIN) {
    rateBuckets.set(ip, recent);
    return { allowed: false, remaining: 0 };
  }
  recent.push(now);
  rateBuckets.set(ip, recent);
  return { allowed: true, remaining: Math.max(0, RATE_LIMIT_PER_MIN - recent.length) };
}

function peekRateRemaining(ip: string): number {
  const windowStart = Date.now() - 60_000;
  const recent = (rateBuckets.get(ip) ?? []).filter((ts) => ts > windowStart);
  return Math.max(0, RATE_LIMIT_PER_MIN - recent.length);
}

// LINZ NZTM2000 (EPSG:2193) Transverse Mercator conversion (GRS80 ellipsoid)
function wgs84ToNztm2000(latDeg: number, lonDeg: number): { easting: number; northing: number } {
  const degToRad = Math.PI / 180;
  const a = 6378137.0;
  const f = 1 / 298.257222101;
  const e2 = 2 * f - f * f;
  const ep2 = e2 / (1 - e2);
  const k0 = 0.9996;
  const lat = latDeg * degToRad;
  const lon = lonDeg * degToRad;
  const lon0 = 173 * degToRad;

  const n = f / (2 - f);
  const A = (a / (1 + n)) * (1 + (n * n) / 4 + (n * n * n * n) / 64);

  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const tanLat = Math.tan(lat);

  const nu = a / Math.sqrt(1 - e2 * sinLat * sinLat);
  const rho = (a * (1 - e2)) / Math.pow(1 - e2 * sinLat * sinLat, 1.5);
  const eta2 = nu / rho - 1;
  const T = tanLat * tanLat;
  const C = ep2 * cosLat * cosLat;
  const dLon = lon - lon0;

  // Meridional arc
  const e4 = e2 * e2;
  const e6 = e4 * e2;
  const M =
    a *
    ((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * lat -
      ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * lat) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * lat) -
      ((35 * e6) / 3072) * Math.sin(6 * lat));
  void A;

  const easting =
    1600000 +
    k0 *
      nu *
      (dLon * cosLat +
        ((1 - T + C) * Math.pow(dLon * cosLat, 3)) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * ep2) * Math.pow(dLon * cosLat, 5)) / 120);

  const northing =
    10000000 +
    k0 *
      (M +
        nu *
          tanLat *
          ((dLon * cosLat) ** 2 / 2 +
            ((5 - T + 9 * C + 4 * C * C) * Math.pow(dLon * cosLat, 4)) / 24 +
            ((61 - 58 * T + T * T + 600 * C - 330 * ep2) * Math.pow(dLon * cosLat, 6)) / 720));

  return {
    easting: Number(easting.toFixed(1)),
    northing: Number(northing.toFixed(1)),
  };
}

// Compute official LINZ Topo50 Sheet Index (24 km E x 36 km N tiles, omitting I and O)
function computeLinzTopo50Sheet(easting: number, northing: number): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // 24 letters (no I or O)
  const col = Math.floor((easting - 1012000) / 24000) + 1;
  // North margin of sheet row BA (row index 24) is 5,946,000 m N
  const rowsSouthOfBA = Math.floor((5946000 - northing) / 36000);
  const rowIndex = 24 + rowsSouthOfBA; // BA = 24 -> 'B','A'
  if (rowIndex < 0 || rowIndex >= letters.length * letters.length || col < 1 || col > 60) {
    return "NZ-OFFGRID";
  }
  const firstLetter = letters[Math.floor(rowIndex / letters.length)];
  const secondLetter = letters[rowIndex % letters.length];
  return `${firstLetter}${secondLetter}${String(col).padStart(2, "0")}`;
}

const openaiTools: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "setNzuPreset",
      description:
        "Adjust the NZ ETS carbon spot price (NZ$/tCO2e) and optional annual escalation percentage in the ROI engine.",
      parameters: {
        type: "object",
        properties: {
          nzuPrice: {
            type: "number",
            description: "Base NZU carbon price in NZD per tCO2e (e.g. 50.14, 71.0, or 201.0).",
          },
          escalationPct: {
            type: "number",
            description: "Optional annual escalation rate in percent (0 to 6).",
          },
        },
        required: ["nzuPrice"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "toggleYieldPlugin",
      description: "Enable or disable one of the 6 hot-swappable Bio-OS yield plugins (P01 through P06).",
      parameters: {
        type: "object",
        properties: {
          pluginId: {
            type: "string",
            enum: ["P01", "P02", "P03", "P04", "P05", "P06"],
            description: "Plugin ID: P01, P02, P03, P04, P05, or P06.",
          },
          enabled: {
            type: "boolean",
            description: "True to activate the plugin, false to disable it.",
          },
        },
        required: ["pluginId", "enabled"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "setCrisisScenario",
      description:
        "Activate one or more compounding crisis simulations on the WASI Command Bus, or pass an empty array to restore nominal operation.",
      parameters: {
        type: "object",
        properties: {
          crises: {
            type: "array",
            items: {
              type: "string",
              enum: ["cyclone", "quake", "pathogen"],
            },
            description: "List of active hazards from ['cyclone', 'quake', 'pathogen']. Pass [] to clear.",
          },
        },
        required: ["crises"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "focusPillar",
      description: "Select and highlight one of the 6 Aotearoa civilization pillars for inspection and map centering.",
      parameters: {
        type: "object",
        properties: {
          pillarId: {
            type: "string",
            enum: [
              "pukekohe-rovers",
              "living-bioclinic",
              "kaitiaki-currency",
              "living-housing",
              "subterranean-transit",
              "agro-biofoundry",
            ],
            description: "Target SylvaCore pillar ID.",
          },
        },
        required: ["pillarId"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "setMapBasemap",
      description:
        "Switch the interactive Aotearoa geospatial map provider / LINZ basemap layer.",
      parameters: {
        type: "object",
        properties: {
          basemapId: {
            type: "string",
            enum: [
              "osm",
              "carto-dark",
              "carto-voyager",
              "esri-satellite",
              "opentopomap",
              "linz-aerial",
              "linz-topo",
            ],
            description: "Basemap layer identifier.",
          },
        },
        required: ["basemapId"],
        additionalProperties: false,
      },
    },
  },
];

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ ok: true, service: "sylvacore-bio-os" });
});

// Readiness is intentionally metadata-only: never return secret values or full credentials.
app.get("/api/health/ready", (_req: Request, res: Response) => {
  const primaryOpenAiConfigured = Boolean(process.env.OPENAI_API_KEY?.trim());
  const fallbackOpenAiConfigured = Boolean(process.env.OPENAI_API_KEY_FALLBACK?.trim());
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const linzConfigured = Boolean(process.env.LINZ_API_KEY?.trim());
  const openAiReady = primaryOpenAiConfigured || fallbackOpenAiConfigured;
  const aiReady = openAiReady || geminiConfigured;

  res.status(aiReady ? 200 : 503).json({
    ok: aiReady,
    service: "sylvacore-bio-os",
    checks: {
      api: "ok",
      ai: aiReady ? "configured" : "missing",
      openai: openAiReady ? "configured" : "not-configured",
      openaiPrimary: primaryOpenAiConfigured,
      openaiFallback: fallbackOpenAiConfigured,
      gemini: geminiConfigured ? "configured" : "not-configured",
      linz: linzConfigured ? "configured" : "optional-not-configured",
      geonet: "public-upstream-on-demand",
    },
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/integrations/status", (_req: Request, res: Response) => {
  const paypalConfigured = Boolean(
    process.env.PAYPAL_CLIENT_ID?.trim() &&
    process.env.PAYPAL_CLIENT_SECRET?.trim() &&
    process.env.PAYPAL_PLAN_ID?.trim() &&
    process.env.PAYPAL_WEBHOOK_ID?.trim()
  );
  const supabase = getSupabaseConfig();
  const openAiConfigured = Boolean(process.env.OPENAI_API_KEY?.trim() || process.env.OPENAI_API_KEY_FALLBACK?.trim());
  res.json({
    timestamp: new Date().toISOString(),
    integrations: {
      openai: { configured: openAiConfigured, mode: "server-side copilot", status: openAiConfigured ? "configured" : "needs_credentials" },
      gemini: { configured: Boolean(process.env.GEMINI_API_KEY?.trim()), mode: "text-only Copilot fallback when OpenAI keys are absent", status: process.env.GEMINI_API_KEY?.trim() ? "configured" : "optional_key_missing" },
      firebase: { configured: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()), mode: "Google sign-in token verification and billing identity", status: process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ? "configured" : "needs_credentials" },
      supabase: { configured: Boolean(supabase.url && supabase.secretKey), urlConfigured: Boolean(process.env.SUPABASE_URL?.trim()), secretConfigured: Boolean(process.env.SUPABASE_SECRET_KEY?.trim()), mode: "server-side Postgres persistence", status: supabase.url && supabase.secretKey ? "configured" : "needs_credentials" },
      paypal: { configured: paypalConfigured, environment: process.env.PAYPAL_ENVIRONMENT === "live" ? "live" : "sandbox", planConfigured: Boolean(process.env.PAYPAL_PLAN_ID?.trim()), mode: "USD 99 monthly recurring billing", status: paypalConfigured ? "configured_pending_live_plan_verification" : "needs_credentials_or_plan" },
      linz: { configured: Boolean(process.env.LINZ_API_KEY?.trim()), mode: "WMTS/WFS geospatial services", status: process.env.LINZ_API_KEY?.trim() ? "configured" : "optional_key_missing" },
      posthog: { configured: Boolean(process.env.POSTHOG_PROJECT_API_KEY?.trim()), mode: "consent-gated server-side product events", status: process.env.POSTHOG_PROJECT_API_KEY?.trim() ? "configured_pending_event_test" : "optional_key_missing" },
      geonet: { configured: true, mode: "public earthquake feed", status: "available_on_demand" },
      openMeteo: { configured: true, mode: "Aotearoa 3-day forecast and weather alerts via public forecast API", status: "available_on_demand" },
      opentopodata: { configured: true, mode: "public NZDEM elevation lookup", status: "available_on_demand" },
      basemaps: { configured: true, mode: "OpenStreetMap/CARTO/Esri/OpenTopoMap public tile providers", status: "available_client_side" }
    }
  });
});

app.get("/api/ai/status", (req: Request, res: Response) => {
  const primary = process.env.OPENAI_API_KEY?.trim();
  const fallback = process.env.OPENAI_API_KEY_FALLBACK?.trim();
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const openAiConfigured = Boolean(primary || fallback);
  const ip = req.ip || "local";
  res.json({
    provider: openAiConfigured ? "openai" : geminiConfigured ? "google-gemini" : "openai",
    configured: openAiConfigured || geminiConfigured,
    primaryConfigured: Boolean(primary),
    fallbackConfigured: Boolean(fallback),
    geminiConfigured,
    keyFingerprint: getMaskedKeyFingerprint(primary),
    orgConfigured: Boolean(process.env.OPENAI_ORG_ID?.trim()),
    projectConfigured: Boolean(process.env.OPENAI_PROJECT_ID?.trim()),
    defaultModel: "gpt-4o",
    allowedModels: ALLOWED_OPENAI_MODELS,
    rateLimit: {
      limitPerMinute: RATE_LIMIT_PER_MIN,
      remaining: peekRateRemaining(ip),
    },
    sessionUsage: {
      requests: sessionRequests,
      totalTokens: sessionTotalTokens,
    },
  });
});

app.get("/api/linz/status", (_req: Request, res: Response) => {
  const linzKey = process.env.LINZ_API_KEY?.trim();
  res.json({
    configured: Boolean(linzKey),
    layers: ["aerial", "topo-raster"],
    services: [
      "NZTM2000 (EPSG:2193) Geodetic Transform",
      "LINZ Topo50 Sheet Index",
      "LINZ NZ 8m DEM Elevation",
      linzKey
        ? "LINZ Basemaps WMTS & WFS Primary Parcels (Live Key)"
        : "LINZ Basemaps WMTS & WFS Primary Parcels (Awaiting LINZ_API_KEY)",
    ],
  });
});

// Server-side proxy for LINZ Basemaps WMTS tiles (keeps LINZ_API_KEY strictly on server)
app.get("/api/linz/tiles/:layer/:z/:x/:y", async (req: Request, res: Response) => {
  const linzKey = process.env.LINZ_API_KEY?.trim();
  if (!linzKey) {
    res.status(503).json({
      error: "LINZ_API_KEY is not configured in Settings > Secrets.",
    });
    return;
  }

  const layerParam = String(req.params.layer || "");
  if (layerParam !== "aerial" && layerParam !== "topo-raster") {
    res.status(400).json({ error: "Invalid LINZ layer requested." });
    return;
  }

  const z = Number.parseInt(String(req.params.z), 10);
  const x = Number.parseInt(String(req.params.x), 10);
  const y = Number.parseInt(String(req.params.y), 10);

  if (
    !Number.isInteger(z) ||
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    z < 0 ||
    z > 19 ||
    x < 0 ||
    y < 0 ||
    x >= 2 ** z ||
    y >= 2 ** z
  ) {
    res.status(400).json({ error: "Invalid tile coordinates." });
    return;
  }

  const upstreamUrl = `https://basemaps.linz.govt.nz/v1/tiles/${layerParam}/WebMercatorQuad/${z}/${x}/${y}.webp?api=${encodeURIComponent(linzKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const upstream = await fetch(upstreamUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: `LINZ tile HTTP ${upstream.status}` });
      return;
    }
    const contentType = upstream.headers.get("content-type") || "image/webp";
    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.send(buffer);
  } catch (err: unknown) {
    clearTimeout(timer);
    const msg = err instanceof Error ? err.message : "Failed to fetch LINZ basemap tile.";
    res.status(502).json({ error: msg });
  }
});

// LINZ Site Dossier: NZTM2000 + Topo50 Sheet + OpenTopoData NZ 8m DEM + optional live WFS Parcels
app.get("/api/linz/site-dossier", async (req: Request, res: Response) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -48.0 ||
    lat > -33.0 ||
    lon < 165.0 ||
    lon > 180.0
  ) {
    res.status(400).json({ error: "Coordinates must fall within Aotearoa New Zealand bounds." });
    return;
  }

  const nztm = wgs84ToNztm2000(lat, lon);
  const topo50Sheet = computeLinzTopo50Sheet(nztm.easting, nztm.northing);
  const linzKey = process.env.LINZ_API_KEY?.trim();

  let elevationMeters: number | null = null;
  let parcels: Array<{
    id: string;
    appellation: string;
    titles: string;
    areaHa: number | null;
    landDistrict: string;
  }> = [];
  let parcelSource: "linz-wfs-live" | "linz-geodetic-baseline" = "linz-geodetic-baseline";

  // Attempt LINZ NZ 8m DEM lookup via public OpenTopoData endpoint
  try {
    const elevController = new AbortController();
    const elevTimer = setTimeout(() => elevController.abort(), 3200);
    const elevRes = await fetch(
      `https://api.opentopodata.org/v1/nzdem8m?locations=${lat.toFixed(5)},${lon.toFixed(5)}`,
      { signal: elevController.signal }
    );
    clearTimeout(elevTimer);
    if (elevRes.ok) {
      const elevJson = (await elevRes.json()) as {
        results?: Array<{ elevation?: number | null }>;
      };
      const val = elevJson.results?.[0]?.elevation;
      if (typeof val === "number" && Number.isFinite(val)) {
        elevationMeters = Number(val.toFixed(1));
      }
    }
  } catch {
    // Non-fatal if OpenTopoData times out
  }

  // Query live LINZ Data Service WFS Primary Parcels (layer-50804) when LINZ_API_KEY is configured
  if (linzKey) {
    try {
      const wfsController = new AbortController();
      const wfsTimer = setTimeout(() => wfsController.abort(), 4500);
      const delta = 0.0025;
      const bbox = `${(lon - delta).toFixed(5)},${(lat - delta).toFixed(5)},${(lon + delta).toFixed(5)},${(lat + delta).toFixed(5)},EPSG:4326`;
      const wfsUrl = `https://data.linz.govt.nz/services;key=${encodeURIComponent(linzKey)}/wfs/layer-50804?service=WFS&version=2.0.0&request=GetFeature&typeNames=layer-50804&outputFormat=application/json&count=4&bbox=${encodeURIComponent(bbox)}`;
      const wfsRes = await fetch(wfsUrl, { signal: wfsController.signal });
      clearTimeout(wfsTimer);

      if (wfsRes.ok) {
        const wfsJson = (await wfsRes.json()) as {
          features?: Array<{
            id?: string;
            properties?: {
              id?: number;
              appellation?: string;
              titles?: string;
              calc_area?: number;
              land_district?: string;
            };
          }>;
        };
        if (Array.isArray(wfsJson.features) && wfsJson.features.length > 0) {
          parcelSource = "linz-wfs-live";
          parcels = wfsJson.features.slice(0, 4).map((f, idx) => ({
            id: String(f.properties?.id ?? f.id ?? `linz-${idx}`),
            appellation: String(f.properties?.appellation ?? "Primary Parcel"),
            titles: String(f.properties?.titles ?? "LINZ Registered"),
            areaHa:
              typeof f.properties?.calc_area === "number"
                ? Number((f.properties.calc_area / 10000).toFixed(2))
                : null,
            landDistrict: String(f.properties?.land_district ?? "Aotearoa"),
          }));
        }
      }
    } catch {
      // Fall back to geodetic baseline cleanly
    }
  }

  res.json({
    lat,
    lon,
    nztm2000: {
      easting: nztm.easting,
      northing: nztm.northing,
      epsg: "EPSG:2193",
      datum: "NZGD2000",
    },
    topo50Sheet,
    linzKeyConfigured: Boolean(linzKey),
    parcelSource,
    parcels,
    gazetteerMatches: [],
    elevationMeters,
  });
});

app.get("/api/aotearoa/geonet", async (_req: Request, res: Response) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch("https://api.geonet.org.nz/quake?MMI=3", {
      signal: controller.signal,
      headers: { Accept: "application/vnd.geo+json;version=2" },
    });
    clearTimeout(timer);

    if (!response.ok) {
      res.status(502).json({
        error: `GeoNet feed returned HTTP ${response.status}`,
      });
      return;
    }

    const geojson = (await response.json()) as {
      features?: Array<{
        id?: string;
        geometry?: { coordinates?: [number, number] };
        properties?: {
          magnitude?: number;
          depth?: number;
          locality?: string;
          time?: string;
          mmi?: number;
        };
      }>;
    };

    const quakes = (geojson.features ?? []).slice(0, 10).map((f) => ({
      id: f.id ?? String(Math.random()),
      lon: f.geometry?.coordinates?.[0] ?? 175.5,
      lat: f.geometry?.coordinates?.[1] ?? -39.0,
      magnitude: Number((f.properties?.magnitude ?? 0).toFixed(1)),
      depthKm: Number((f.properties?.depth ?? 0).toFixed(1)),
      locality: f.properties?.locality ?? "Aotearoa New Zealand",
      time: f.properties?.time ?? new Date().toISOString(),
      mmi: f.properties?.mmi ?? 3,
    }));

    res.json({
      source: "GeoNet Aotearoa (MMI >= 3)",
      fetchedAt: new Date().toISOString(),
      quakes,
    });
  } catch (err: unknown) {
    clearTimeout(timer);
    const message = err instanceof Error ? err.message : "Failed to reach GeoNet API.";
    res.status(502).json({ error: message });
  }
});

// Aotearoa weather adapter. Public Open-Meteo forecast data; no credential required.
app.get("/api/aotearoa/weather", async (req: Request, res: Response) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (
    !Number.isFinite(lat) || !Number.isFinite(lon) ||
    lat < -48 || lat > -33 || lon < 165 || lon > 180
  ) {
    res.status(400).json({ error: "Provide valid latitude and longitude within Aotearoa New Zealand." });
    return;
  }
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set("daily", "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max");
  url.searchParams.set("timezone", "Pacific/Auckland");
  url.searchParams.set("forecast_days", "3");
  url.searchParams.set("wind_speed_unit", "kmh");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const upstream = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    clearTimeout(timer);
    if (!upstream.ok) {
      res.status(502).json({ error: "Weather provider is temporarily unavailable." });
      return;
    }
    const data = await upstream.json() as {
      timezone?: string;
      daily?: {
        time?: string[];
        weather_code?: number[];
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        precipitation_probability_max?: number[];
        precipitation_sum?: number[];
        wind_speed_10m_max?: number[];
      };
    };
    const daily = data.daily;
    if (!daily || !Array.isArray(daily.time) || daily.time.length !== 3) {
      res.status(502).json({ error: "Weather provider returned an incomplete forecast." });
      return;
    }
    res.setHeader("Cache-Control", "public, s-maxage=900, stale-while-revalidate=1800");
    res.json({
      source: "Open-Meteo",
      timezone: data.timezone || "Pacific/Auckland",
      fetchedAt: new Date().toISOString(),
      forecast: daily.time.map((date, index) => ({
        date,
        weatherCode: daily.weather_code?.[index] ?? null,
        temperatureMaxC: daily.temperature_2m_max?.[index] ?? null,
        temperatureMinC: daily.temperature_2m_min?.[index] ?? null,
        precipitationProbabilityMaxPct: daily.precipitation_probability_max?.[index] ?? null,
        precipitationMm: daily.precipitation_sum?.[index] ?? null,
        windSpeedMaxKmh: daily.wind_speed_10m_max?.[index] ?? null,
      })),
    });
  } catch {
    clearTimeout(timer);
    res.status(502).json({ error: "Weather provider timed out or could not be reached." });
  }
});

async function runOpenAiWithFailover(
  messages: ChatCompletionMessageParam[],
  model: OpenAiModelId
) {
  const keys = [
    process.env.OPENAI_API_KEY?.trim(),
    process.env.OPENAI_API_KEY_FALLBACK?.trim(),
  ].filter((k): k is string => Boolean(k));

  if (keys.length === 0) {
    throw new Error("OPENAI_API_KEY is not configured. Add it in Settings > Secrets.");
  }

  const org = process.env.OPENAI_ORG_ID?.trim() || undefined;
  const project = process.env.OPENAI_PROJECT_ID?.trim() || undefined;

  let lastError: unknown;
  for (let i = 0; i < keys.length; i++) {
    const client = new OpenAI({
      apiKey: keys[i],
      organization: org,
      project,
      timeout: 25_000,
      maxRetries: 2,
    });

    try {
      const completion = await client.chat.completions.create({
        model,
        messages,
        tools: openaiTools,
        tool_choice: "auto",
        ...(model !== "o3-mini" ? { temperature: 0.25 } : {}),
        max_completion_tokens: 550,
      });
      return { completion, client, keyFingerprint: getMaskedKeyFingerprint(keys[i]) };
    } catch (err: unknown) {
      lastError = err;
      const status =
        typeof err === "object" && err !== null && "status" in err
          ? Number((err as { status?: unknown }).status)
          : 0;
      const shouldFailover = (status === 401 || status === 429 || status >= 500) && i + 1 < keys.length;
      if (!shouldFailover) {
        throw err;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error("OpenAI request failed.");
}

app.post("/api/copilot", async (req: Request, res: Response) => {
  const ip = req.ip || "local";
  const rate = checkRateLimit(ip);
  if (!rate.allowed) {
    res.status(429).json({
      error: "Rate limit exceeded (30 queries/min). Please wait a few seconds before retrying.",
    });
    return;
  }

  const body = (req.body || {}) as CopilotRequestBody;
  const query = typeof body.query === "string" ? body.query.trim() : "";
  if (!query || query.length > 2000) {
    res.status(400).json({
      error: "Please provide a prompt between 1 and 2,000 characters.",
    });
    return;
  }

  const primaryKey = process.env.OPENAI_API_KEY?.trim();
  const fallbackKey = process.env.OPENAI_API_KEY_FALLBACK?.trim();
  if (!primaryKey && !fallbackKey) {
    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (!geminiKey) {
      res.status(503).json({
        error: "Configure OPENAI_API_KEY or GEMINI_API_KEY in the server's encrypted environment variables.",
      });
      return;
    }
    const startedAt = Date.now();
    try {
      const gemini = new GoogleGenAI({ apiKey: geminiKey });
      const history = Array.isArray(body.history)
        ? body.history.slice(-8).filter((item) =>
            item && (item.role === "user" || item.role === "assistant") &&
            typeof item.content === "string" && item.content.trim().length > 0
          ).map((item) => `${item.role}: ${item.content!.trim().slice(0, 1500)}`).join("\\n")
        : "";
      const prompt = [
        "You are the SylvaCore Bio-OS Architect Copilot, a senior Aotearoa ecological systems and project-finance engineer.",
        "Help with NZ ETS modeling, Waikato hydrology, phytomining, LINZ geospatial siting, and the 12-agent Bio-OS.",
        "You are running as the Gemini fallback provider. Give clear engineering guidance. Do not claim to have executed UI actions or changed application state; this fallback is text-only.",
        history ? `Recent conversation:\\n${history}` : "",
        `Live application context:\\n${JSON.stringify(body.context ?? {}, null, 2)}`,
        `Operator query:\\n${query}`,
      ].filter(Boolean).join("\\n\\n");
      const result = await gemini.models.generateContent({
        model: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
        contents: prompt,
      });
      const answer = result.text?.trim();
      if (!answer) throw new Error("Gemini returned an empty response.");
      sessionRequests += 1;
      res.json({
        answer,
        actions: [],
        model: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
        provider: "google",
        usage: null,
        latencyMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      });
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to reach Gemini API.";
      console.error("Gemini fallback Copilot error:", message);
      res.status(502).json({ error: message });
      return;
    }
  }

  const requestedModel = typeof body.model === "string" ? body.model : "gpt-4o";
  const model: OpenAiModelId = ALLOWED_OPENAI_MODELS.includes(requestedModel as OpenAiModelId)
    ? (requestedModel as OpenAiModelId)
    : "gpt-4o";

  const sanitizedHistory: ChatCompletionMessageParam[] = [];
  if (Array.isArray(body.history)) {
    for (const item of body.history.slice(-8)) {
      if (
        item &&
        (item.role === "user" || item.role === "assistant") &&
        typeof item.content === "string" &&
        item.content.trim().length > 0
      ) {
        sanitizedHistory.push({
          role: item.role,
          content: item.content.trim().slice(0, 1500),
        });
      }
    }
  }

  const systemInstruction = [
    "You are the SylvaCore Bio-OS Architect Copilot powered by OpenAI, acting as a senior Aotearoa ecological systems & project-finance engineer.",
    "You oversee December 2026 NZ ETS (NZU) modeling, Waikato hydrology, phytomining, LINZ NZTM2000 / Topo50 geospatial siting, and WASI sub-5ms safety loops.",
    "You have function tools to directly adjust NZU presets, toggle yield plugins (P01-P06), trigger or clear WASI crisis scenarios, focus Aotearoa pillars, and switch map basemap layers (including LINZ Aerial, LINZ Topo50, OpenStreetMap, CARTO Dark, OpenTopoMap, and Esri Satellite).",
    "Whenever the operator asks to optimize, change parameters, trigger/clear crises, switch map views, or inspect a pillar, invoke the appropriate tools and respond in crisp engineering prose under 220 words.",
  ].join(" ");

  const contextSummary = JSON.stringify(body.context ?? {}, null, 2);
  const messages: ChatCompletionMessageParam[] = [
    { role: "developer", content: systemInstruction },
    ...sanitizedHistory,
    {
      role: "user",
      content: `Live Bio-OS, LINZ & Financial Snapshot:\n${contextSummary}\n\nOperator Query:\n${query}`,
    },
  ];

  const startedAt = Date.now();
  try {
    const firstTurn = await runOpenAiWithFailover(messages, model);
    const firstChoice = firstTurn.completion.choices[0];
    const assistantMsg = firstChoice?.message;
    const actions: CopilotAction[] = [];

    let promptTokens = firstTurn.completion.usage?.prompt_tokens ?? 0;
    let completionTokens = firstTurn.completion.usage?.completion_tokens ?? 0;
    let totalTokens = firstTurn.completion.usage?.total_tokens ?? 0;

    let finalAnswer = assistantMsg?.content?.trim() || "";

    if (assistantMsg?.tool_calls && assistantMsg.tool_calls.length > 0) {
      const toolResultMessages: ChatCompletionMessageParam[] = [];
      for (const tc of assistantMsg.tool_calls) {
        if (tc.type !== "function") continue;
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = JSON.parse(tc.function.arguments || "{}") as Record<string, unknown>;
        } catch {
          parsedArgs = {};
        }

        if (
          tc.function.name === "setNzuPreset" ||
          tc.function.name === "toggleYieldPlugin" ||
          tc.function.name === "setCrisisScenario" ||
          tc.function.name === "focusPillar" ||
          tc.function.name === "setMapBasemap"
        ) {
          actions.push({ type: tc.function.name, args: parsedArgs });
        }

        toolResultMessages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify({ status: "applied", appliedArgs: parsedArgs }),
        });
      }

      const secondMessages: ChatCompletionMessageParam[] = [
        ...messages,
        assistantMsg,
        ...toolResultMessages,
      ];

      const secondCompletion = await firstTurn.client.chat.completions.create({
        model,
        messages: secondMessages,
        tools: openaiTools,
        ...(model !== "o3-mini" ? { temperature: 0.25 } : {}),
        max_completion_tokens: 550,
      });

      promptTokens += secondCompletion.usage?.prompt_tokens ?? 0;
      completionTokens += secondCompletion.usage?.completion_tokens ?? 0;
      totalTokens += secondCompletion.usage?.total_tokens ?? 0;

      finalAnswer =
        secondCompletion.choices[0]?.message?.content?.trim() ||
        "Applied requested Bio-OS and geospatial tool actions.";
    }

    if (!finalAnswer) {
      res.status(502).json({ error: "OpenAI returned an empty response." });
      return;
    }

    sessionRequests += 1;
    sessionTotalTokens += totalTokens;

    res.json({
      answer: finalAnswer,
      actions,
      model,
      keyFingerprint: firstTurn.keyFingerprint,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens,
      },
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to reach OpenAI API.";
    console.error("OpenAI Bio-OS Copilot error:", message);
    res.status(502).json({ error: message });
  }
});


// PayPal Subscriptions (USD). Checkout is fail-closed until all server secrets are configured.
let adminApp: import("firebase-admin/app").App | null = null;
let paypalTokenCache: { token: string; expiresAt: number } | null = null;

async function verifyFirebaseBearer(req: Request, res: Response): Promise<{ uid: string } | null> {
  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({ error: "Sign in to manage a subscription." });
    return null;
  }
  try {
    const [{ getAuth: getAdminAuth }, { cert, getApps, initializeApp }] = await Promise.all([
      import("firebase-admin/auth"),
      import("firebase-admin/app"),
    ]);
    if (!adminApp) {
      const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
      if (!raw) throw new Error("Firebase Admin service account is not configured.");
      const serviceAccount = JSON.parse(raw) as {
        project_id?: string; client_email?: string; private_key?: string;
      };
      if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
        throw new Error("Firebase Admin service account JSON is incomplete.");
      }
      adminApp = getApps().length ? getApps()[0] : initializeApp({ credential: cert({ projectId: serviceAccount.project_id, clientEmail: serviceAccount.client_email, privateKey: serviceAccount.private_key }) });
    }
    const decoded = await getAdminAuth(adminApp).verifyIdToken(token, true);
    return { uid: decoded.uid };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Authentication failed.";
    if (message.includes("not configured")) {
      res.status(503).json({ error: "Subscription authentication is not configured on this deployment." });
    } else {
      res.status(401).json({ error: "Your sign-in session is invalid or expired. Please sign in again." });
    }
    return null;
  }
}

// PostHog server-side capture. Only minimal allowlisted events with explicit consent are forwarded.
app.post("/api/analytics/events", async (req: Request, res: Response) => {
  const identity = await verifyFirebaseBearer(req, res);
  if (!identity) return;
  if (req.body?.consent !== true) {
    res.status(403).json({ error: "Explicit analytics consent is required." });
    return;
  }
  const allowedEvents = new Set(["scenario_saved", "workspace_snapshot", "feature_used"]);
  const event = typeof req.body?.event === "string" ? req.body.event : "";
  if (!allowedEvents.has(event)) {
    res.status(400).json({ error: "Unsupported analytics event." });
    return;
  }
  const apiKey = process.env.POSTHOG_PROJECT_API_KEY?.trim();
  if (!apiKey) {
    res.status(503).json({ error: "PostHog is not configured on this deployment." });
    return;
  }
  const allowedProperties = ["feature", "record_type", "source"];
  const rawProperties = req.body?.properties && typeof req.body.properties === "object" ? req.body.properties as Record<string, unknown> : {};
  const properties: Record<string, string | number | boolean> = {};
  for (const key of allowedProperties) {
    const value = rawProperties[key];
    if (typeof value === "string" && value.length <= 80) properties[key] = value;
    else if (typeof value === "number" && Number.isFinite(value)) properties[key] = value;
    else if (typeof value === "boolean") properties[key] = value;
  }
  const host = (process.env.POSTHOG_HOST?.trim() || "https://us.i.posthog.com").replace(/\/$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const upstream = await fetch(`${host}/capture/`, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        event,
        distinct_id: identity.uid,
        properties: { ...properties, $lib: "sylvacore-server" },
        timestamp: new Date().toISOString(),
      }),
    });
    clearTimeout(timer);
    if (!upstream.ok) {
      res.status(502).json({ error: `PostHog capture returned HTTP ${upstream.status}.` });
      return;
    }
    res.status(202).json({ accepted: true, provider: "posthog" });
  } catch {
    clearTimeout(timer);
    res.status(502).json({ error: "PostHog is temporarily unavailable." });
  }
});

function paypalBaseUrl(): string {
  return process.env.PAYPAL_ENVIRONMENT === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";
}

async function getPayPalAccessToken(): Promise<string> {
  const clientId = process.env.PAYPAL_CLIENT_ID?.trim();
  const clientSecret = process.env.PAYPAL_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) throw new Error("PayPal API credentials are not configured.");
  if (paypalTokenCache && paypalTokenCache.expiresAt > Date.now() + 60_000) {
    return paypalTokenCache.token;
  }
  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const response = await fetch(`${paypalBaseUrl()}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const payload = (await response.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!response.ok || !payload.access_token) {
    throw new Error(payload.error_description || `PayPal authentication failed (HTTP ${response.status}).`);
  }
  paypalTokenCache = {
    token: payload.access_token,
    expiresAt: Date.now() + Math.max(60, payload.expires_in || 300) * 1000,
  };
  return payload.access_token;
}

async function paypalRequest<T>(endpoint: string, init: RequestInit = {}): Promise<T> {
  const accessToken = await getPayPalAccessToken();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  headers.set("Content-Type", "application/json");
  const response = await fetch(`${paypalBaseUrl()}${endpoint}`, {
    ...init,
    headers,
  });
  const payload = (await response.json().catch(() => ({}))) as T & { message?: string; name?: string };
  if (!response.ok) {
    throw new Error(payload.message || payload.name || `PayPal request failed (HTTP ${response.status}).`);
  }
  return payload;
}

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL?.trim();
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !secretKey) return { url: null, secretKey: null, missing: [...(!url ? ["SUPABASE_URL"] : []), ...(!secretKey ? ["SUPABASE_SECRET_KEY"] : [])] };
  try { const parsed = new URL(url); if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".supabase.co")) return { url: null, secretKey: null, missing: [], error: "SUPABASE_URL must be a valid HTTPS Supabase project URL." }; }
  catch { return { url: null, secretKey: null, missing: [], error: "SUPABASE_URL is invalid." }; }
  return { url: url.endsWith("/") ? url.slice(0, -1) : url, secretKey, missing: [] as string[] };
}
async function supabaseRest(pathname: string, init: RequestInit = {}) {
  const config = getSupabaseConfig();
  if (!config.url || !config.secretKey) throw new Error(config.error || "Supabase server credentials are not configured.");
  const headers = new Headers(init.headers);
  headers.set("apikey", config.secretKey);
  if (config.secretKey.startsWith("sb_secret_")) {
    // Modern Supabase secret keys are opaque API keys, not JWTs.
    headers.delete("Authorization");
  } else {
    // Legacy service_role keys are JWTs and must also establish the PostgREST role.
    headers.set("Authorization", `Bearer ${config.secretKey}`);
  }
  headers.set("Content-Type", "application/json");
  return fetch(config.url + "/rest/v1/" + pathname, { ...init, headers });
}
app.get("/api/supabase/status", async (req: Request, res: Response) => {
  const identity = await verifyFirebaseBearer(req, res);
  if (!identity) return;
  const config = getSupabaseConfig();
  if (!config.url || !config.secretKey) { res.json({ configured: false, connected: false, missing: config.missing, error: config.error || null }); return; }
  try {
    const response = await supabaseRest("sylvacore_workspace_events?select=id&limit=1");
    if (!response.ok) {
      const detail = await response.text();
      res.status(200).json({ configured: true, connected: false, schemaReady: false, error: response.status === 404 ? "Supabase is reachable, but the SylvaCore workspace table has not been installed." : "Supabase database check failed (HTTP " + response.status + ").", detail: detail.slice(0, 300) });
      return;
    }
    res.json({ configured: true, connected: true, schemaReady: true, provider: "Supabase Postgres" });
  } catch (error) { res.status(502).json({ configured: true, connected: false, error: error instanceof Error ? error.message : "Supabase connection failed." }); }
});
app.post("/api/supabase/events", async (req: Request, res: Response) => {
  const identity = await verifyFirebaseBearer(req, res);
  if (!identity) return;
  const eventType = typeof req.body?.eventType === "string" ? req.body.eventType : "";
  const allowedTypes = new Set(["integration_test", "workspace_snapshot", "scenario_saved", "scan_completed"]);
  if (!allowedTypes.has(eventType)) { res.status(400).json({ error: "Unsupported SylvaCore event type." }); return; }
  const payload = req.body?.payload && typeof req.body.payload === "object" && !Array.isArray(req.body.payload) ? req.body.payload : {};
  if (Buffer.byteLength(JSON.stringify(payload), "utf8") > 10000) { res.status(413).json({ error: "Event payload exceeds the 10 KB limit." }); return; }
  try {
    const response = await supabaseRest("sylvacore_workspace_events", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ user_id: identity.uid, event_type: eventType, payload }) });
    if (!response.ok) { const detail = await response.text(); res.status(response.status === 404 ? 503 : 502).json({ error: response.status === 404 ? "The SylvaCore Supabase table has not been installed yet." : "Supabase could not store this event.", detail: detail.slice(0, 300) }); return; }
    res.status(201).json({ saved: true, eventType });
  } catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : "Supabase event write failed." }); }
});

async function getVerifiedSylvaCorePayPalPlan(planId: string) {
  const plan = await paypalRequest<{ id: string; name?: string; status?: string; billing_cycles?: Array<{ frequency?: { interval_unit?: string; interval_count?: number }; pricing_scheme?: { fixed_price?: { value?: string; currency_code?: string } }; tenure_type?: string }> }>("/v1/billing/plans/" + encodeURIComponent(planId));
  const cycle = plan.billing_cycles?.find((item) => item.tenure_type === "REGULAR");
  const price = cycle?.pricing_scheme?.fixed_price;
  if (plan.status !== "ACTIVE" || price?.currency_code !== "USD" || Number(price?.value) !== 99 || cycle?.frequency?.interval_unit !== "MONTH" || cycle?.frequency?.interval_count !== 1) throw new Error("The PayPal plan must be ACTIVE and exactly USD $99.00 billed every month.");
  return { plan, cycle };
}
app.get("/api/paypal/config", async (_req: Request, res: Response) => {
  const planId = process.env.PAYPAL_PLAN_ID?.trim();
  const clientId = process.env.PAYPAL_CLIENT_ID?.trim();
  const clientSecret = process.env.PAYPAL_CLIENT_SECRET?.trim();
  const adminConfigured = Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim());
  if (!planId || !clientId || !clientSecret || !adminConfigured) {
    res.json({
      configured: false,
      currency: "USD",
      environment: process.env.PAYPAL_ENVIRONMENT === "live" ? "live" : "sandbox",
      missing: [
        ...(!planId ? ["PAYPAL_PLAN_ID"] : []),
        ...(!clientId ? ["PAYPAL_CLIENT_ID"] : []),
        ...(!clientSecret ? ["PAYPAL_CLIENT_SECRET"] : []),
        ...(!adminConfigured ? ["FIREBASE_SERVICE_ACCOUNT_JSON"] : []),
      ],
    });
    return;
  }
  try {
    const verified = await getVerifiedSylvaCorePayPalPlan(planId);
    res.json({
      configured: true,
      currency: "USD",
      amount: "99.00",
      planName: verified.plan.name || "SylvaCore Pro",
      intervalUnit: "MONTH",
      intervalCount: 1,
      environment: process.env.PAYPAL_ENVIRONMENT === "live" ? "live" : "sandbox",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to verify the PayPal plan.";
    res.status(502).json({ configured: false, currency: "USD", error: message });
  }
});

app.post("/api/paypal/subscriptions", async (req: Request, res: Response) => {
  const identity = await verifyFirebaseBearer(req, res);
  if (!identity) return;
  const planId = process.env.PAYPAL_PLAN_ID?.trim();
  if (!planId || !process.env.PAYPAL_CLIENT_ID?.trim() || !process.env.PAYPAL_CLIENT_SECRET?.trim()) {
    res.status(503).json({ error: "PayPal subscription billing is not configured." });
    return;
  }
  try {
    await getVerifiedSylvaCorePayPalPlan(planId);
    const configuredOrigin = process.env.APP_URL?.trim();
    if (!configuredOrigin) {
      res.status(503).json({ error: "APP_URL must be configured as the canonical HTTPS app URL before checkout." });
      return;
    }
    let origin: string;
    try {
      const parsedOrigin = new URL(configuredOrigin);
      if (parsedOrigin.protocol !== "https:" || parsedOrigin.pathname !== "/" || parsedOrigin.search || parsedOrigin.hash) {
        throw new Error("APP_URL must be a clean HTTPS origin.");
      }
      origin = parsedOrigin.origin;
    } catch {
      res.status(503).json({ error: "APP_URL must be a valid HTTPS origin." });
      return;
    }

    const { getFirestore } = await import("firebase-admin/firestore");
    const db = getFirestore(adminApp!);
    const billingRef = db.doc(`users/${identity.uid}/billing/paypal`);
    const reservationId = crypto.randomUUID();
    const reserved = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(billingRef);
      const existing = snapshot.data() || {};
      const status = String(existing.status || "");
      if (status === "ACTIVE" || status === "APPROVAL_PENDING") return false;
      if (status === "CREATING") {
        const createdAt = typeof existing.createdAt === "string" ? Date.parse(existing.createdAt) : NaN;
        // Recover only abandoned server-side reservations; never expire a PayPal approval link here.
        if (Number.isFinite(createdAt) && Date.now() - createdAt < 10 * 60 * 1000) return false;
      }
      transaction.set(billingRef, {
        provider: "paypal",
        status: "CREATING",
        reservationId,
        createdAt: new Date().toISOString(),
        currency: "USD",
        planId,
      }, { merge: true });
      return true;
    });
    if (!reserved) {
      res.status(409).json({ error: "An active or pending SylvaCore subscription is already associated with this account. If checkout was just started, wait for it to finish." });
      return;
    }

    let subscription: { id: string; status?: string; links?: Array<{ rel: string; href: string }> };
    try {
      subscription = await paypalRequest<{
        id: string; status?: string; links?: Array<{ rel: string; href: string }>;
      }>("/v1/billing/subscriptions", {
        method: "POST",
        headers: { "PayPal-Request-Id": `sylvacore-${identity.uid}-${reservationId}` },
        body: JSON.stringify({
          plan_id: planId,
          custom_id: identity.uid,
          application_context: {
            brand_name: "SylvaCore",
            user_action: "SUBSCRIBE_NOW",
            return_url: `${origin}/?paypal=success`,
            cancel_url: `${origin}/?paypal=cancelled`,
            shipping_preference: "NO_SHIPPING",
          },
        }),
      });
    } catch (error) {
      await db.runTransaction(async (transaction) => {
        const current = await transaction.get(billingRef);
        if (current.data()?.reservationId === reservationId) transaction.delete(billingRef);
      });
      throw error;
    }

    const approvalUrl = subscription.links?.find((link) => link.rel === "approve")?.href;
    if (!subscription.id || !approvalUrl) {
      await db.runTransaction(async (transaction) => {
        const current = await transaction.get(billingRef);
        if (current.data()?.reservationId === reservationId) transaction.delete(billingRef);
      });
      res.status(502).json({ error: "PayPal did not return an approval link." });
      return;
    }
    await db.runTransaction(async (transaction) => {
      const current = await transaction.get(billingRef);
      if (current.data()?.reservationId !== reservationId) {
        throw new Error("Subscription reservation changed before PayPal checkout could be saved.");
      }
      transaction.set(billingRef, {
        provider: "paypal",
        subscriptionId: subscription.id,
        status: subscription.status || "APPROVAL_PENDING",
        currency: "USD",
        planId,
        createdAt: new Date().toISOString(),
        reservationId: null,
      }, { merge: true });
    });
    res.status(201).json({ subscriptionId: subscription.id, approvalUrl, status: subscription.status || "APPROVAL_PENDING" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create the PayPal subscription.";
    res.status(502).json({ error: message });
  }
});

app.get("/api/paypal/subscriptions/current", async (req: Request, res: Response) => {
  const identity = await verifyFirebaseBearer(req, res);
  if (!identity) return;
  try {
    const { getFirestore } = await import("firebase-admin/firestore");
    const snapshot = await getFirestore(adminApp!).doc(`users/${identity.uid}/billing/paypal`).get();
    if (!snapshot.exists) { res.json({ subscription: null }); return; }
    const data = snapshot.data() || {};
    res.json({ subscription: { subscriptionId: data.subscriptionId || null, status: data.status || "UNKNOWN", currency: data.currency || "USD", nextBillingTime: data.nextBillingTime || null } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load subscription status.";
    res.status(502).json({ error: message });
  }
});
app.get("/api/paypal/subscriptions/:subscriptionId", async (req: Request, res: Response) => {
  const identity = await verifyFirebaseBearer(req, res);
  if (!identity) return;
  const subscriptionId = String(req.params.subscriptionId || "");
  if (!/^[A-Z0-9-]{8,64}$/i.test(subscriptionId)) {
    res.status(400).json({ error: "Invalid PayPal subscription ID." });
    return;
  }
  try {
    const subscription = await paypalRequest<{
      id: string; status?: string; custom_id?: string; plan_id?: string;
      billing_info?: { next_billing_time?: string; last_payment?: { amount?: { value?: string; currency_code?: string } } };
    }>(`/v1/billing/subscriptions/${encodeURIComponent(subscriptionId)}`);
    if (subscription.custom_id !== identity.uid) {
      res.status(403).json({ error: "This subscription does not belong to the signed-in account." });
      return;
    }
    const [{ getAuth: _unused }, firestoreModule] = await Promise.all([
      import("firebase-admin/auth"),
      import("firebase-admin/firestore"),
    ]);
    void _unused;
    const db = firestoreModule.getFirestore(adminApp!);
    const billingRef = db.doc(`users/${identity.uid}/billing/paypal`);
    await db.runTransaction(async (transaction) => {
      const current = await transaction.get(billingRef);
      const currentData = current.data() || {};
      const currentStatus = String(currentData.status || "");
      // A delayed return URL for an older subscription must not replace a newer active/pending one.
      if (
        currentData.subscriptionId &&
        currentData.subscriptionId !== subscription.id &&
        (currentStatus === "ACTIVE" || currentStatus === "APPROVAL_PENDING" || currentStatus === "CREATING")
      ) return;
      transaction.set(billingRef, {
        provider: "paypal",
        subscriptionId: subscription.id,
        status: subscription.status || "UNKNOWN",
        currency: "USD",
        planId: subscription.plan_id || planIdFallback(),
        nextBillingTime: subscription.billing_info?.next_billing_time || null,
        verifiedAt: new Date().toISOString(),
      }, { merge: true });
    });
    res.json({
      subscriptionId: subscription.id,
      status: subscription.status || "UNKNOWN",
      currency: "USD",
      lastPayment: subscription.billing_info?.last_payment?.amount || null,
      nextBillingTime: subscription.billing_info?.next_billing_time || null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to verify subscription status.";
    res.status(502).json({ error: message });
  }
});

function planIdFallback(): string {
  return process.env.PAYPAL_PLAN_ID?.trim() || "";
}

app.post("/api/paypal/webhook", async (req: Request, res: Response) => {
  const webhookId = process.env.PAYPAL_WEBHOOK_ID?.trim();
  if (!webhookId || !process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()) {
    res.status(503).json({ error: "PayPal webhook verification is not configured." });
    return;
  }
  try {
    const verification = await paypalRequest<{ verification_status?: string }>("/v1/notifications/verify-webhook-signature", {
      method: "POST",
      body: JSON.stringify({
        auth_algo: req.header("paypal-auth-algo"),
        cert_url: req.header("paypal-cert-url"),
        transmission_id: req.header("paypal-transmission-id"),
        transmission_sig: req.header("paypal-transmission-sig"),
        transmission_time: req.header("paypal-transmission-time"),
        webhook_id: webhookId,
        webhook_event: req.body,
      }),
    });
    if (verification.verification_status !== "SUCCESS") {
      res.status(400).json({ error: "PayPal webhook signature verification failed." });
      return;
    }
    const event = req.body as {
      event_type?: string;
      resource?: { id?: string; custom_id?: string; status?: string };
    };
    const uid = event.resource?.custom_id;
    if (uid && /^[A-Za-z0-9_-]{1,128}$/.test(uid) && event.resource?.id) {
      const [{ cert, getApps, initializeApp }, firestoreModule] = await Promise.all([
        import("firebase-admin/app"),
        import("firebase-admin/firestore"),
      ]);
      if (!adminApp) {
        const account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON!) as {
          project_id: string; client_email: string; private_key: string;
        };
        adminApp = getApps().length ? getApps()[0] : initializeApp({ credential: cert({ projectId: account.project_id, clientEmail: account.client_email, privateKey: account.private_key }) });
      }
      const db = firestoreModule.getFirestore(adminApp);
      const billingRef = db.doc(`users/${uid}/billing/paypal`);
      await db.runTransaction(async (transaction) => {
        const current = await transaction.get(billingRef);
        const currentData = current.data() || {};
        const currentStatus = String(currentData.status || "");
        // Ignore out-of-order events for an older subscription while another is active or pending.
        if (
          currentData.subscriptionId &&
          currentData.subscriptionId !== event.resource!.id &&
          (currentStatus === "ACTIVE" || currentStatus === "APPROVAL_PENDING" || currentStatus === "CREATING")
        ) return;
        transaction.set(billingRef, {
          provider: "paypal",
          subscriptionId: event.resource!.id,
          status: event.resource!.status || event.event_type || "UPDATED",
          currency: "USD",
          lastWebhookEvent: event.event_type || "UNKNOWN",
          verifiedAt: new Date().toISOString(),
        }, { merge: true });
      });
    }
    res.status(200).json({ received: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Webhook processing failed.";
    res.status(502).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SylvaCore server listening on http://0.0.0.0:${PORT}`);
  });
}

// Vercel imports this Express app through api/[...path].ts. Do not bind a
// listening socket inside a serverless function; keep the local dev/start path.
if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error("Failed to start SylvaCore server:", err);
    process.exit(1);
  });
}

export default app;
