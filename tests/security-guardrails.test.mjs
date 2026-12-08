import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const server = read("../server.ts");
const rules = read("../firestore.rules");
const supabaseSql = read("../supabase/setup/sylvacore_workspace_events.sql");
const apiEntry = read("../api/[...path].ts");
const envExample = read("../.env.example");

test("Vercel API entrypoint resolves native ESM and local env does not force production", () => {
  assert.match(apiEntry, /from ["']\.\.\/server\.js["']/);
  assert.doesNotMatch(envExample, /^NODE_ENV=production$/m);
});

test("Firestore admin access requires a verified identity and provisioned admin document", () => {
  assert.match(rules, /function isAdmin\(\)[\s\S]{0,220}isVerified\(\)[\s\S]{0,220}exists\(\/databases\/\$\(database\)\/documents\/admins\/\$\(request\.auth\.uid\)\)/);
  assert.doesNotMatch(rules, /request\.auth\.token\.email\s*==/);
});

test("Supabase event table is RLS protected and backend-only", () => {
  assert.match(supabaseSql, /enable row level security/i);
  assert.match(supabaseSql, /revoke all on public\.sylvacore_workspace_events from anon, authenticated/i);
  assert.match(supabaseSql, /grant select, insert on public\.sylvacore_workspace_events to service_role/i);
});

test("Supabase event writes derive ownership from verified Firebase identity", () => {
  const route = server.slice(server.indexOf('app.post("/api/supabase/events"'), server.indexOf('async function getVerifiedSylvaCorePayPalPlan'));
  assert.match(route, /verifyFirebaseBearer\(req, res\)/);
  assert.match(route, /user_id: identity\.uid/);
  assert.match(route, /10000/);
  assert.match(route, /allowedTypes/);
});

test("PostHog events require explicit consent and server-derived identity", () => {
  const route = server.slice(server.indexOf('app.post("/api/analytics/events"'), server.indexOf("function paypalBaseUrl"));
  assert.match(route, /req\.body\?\.consent !== true/);
  assert.match(route, /distinct_id: identity\.uid/);
  assert.match(route, /allowedEvents/);
});

test("PayPal checkout uses an atomic reservation and request idempotency", () => {
  const route = server.slice(server.indexOf('app.post("/api/paypal/subscriptions"'), server.indexOf('app.get("/api/paypal/subscriptions/current"'));
  assert.match(route, /runTransaction/);
  assert.match(route, /status === "ACTIVE" \|\| status === "APPROVAL_PENDING"/);
  assert.match(route, /status: "CREATING"/);
  assert.match(route, /PayPal-Request-Id/);
  assert.match(route, /status: subscription\.status \|\| "APPROVAL_PENDING"/);
});

test("Delayed PayPal verification and webhooks cannot replace a different active subscription", () => {
  const verifyRoute = server.slice(server.indexOf('app.get("/api/paypal/subscriptions/:subscriptionId"'), server.indexOf("function planIdFallback"));
  const webhookRoute = server.slice(server.indexOf('app.post("/api/paypal/webhook"'), server.indexOf("async function startServer"));
  assert.match(verifyRoute, /currentData\.subscriptionId !== subscription\.id/);
  assert.match(verifyRoute, /currentStatus === "ACTIVE"/);
  assert.match(webhookRoute, /currentData\.subscriptionId !== event\.resource!\.id/);
  assert.match(webhookRoute, /currentStatus === "APPROVAL_PENDING"/);
});

test("Aotearoa weather route validates NZ coordinates, times out, and caches the forecast", () => {
  const route = server.slice(server.indexOf('app.get("/api/aotearoa/weather"'), server.indexOf("async function runOpenAiWithFailover"));
  assert.match(route, /lat < -48 \|\| lat > -33 \|\| lon < 165 \|\| lon > 180/);
  assert.match(route, /setTimeout\(\(\) => controller\.abort\(\), 5000\)/);
  assert.match(route, /s-maxage=900, stale-while-revalidate=1800/);
  assert.match(route, /Pacific\/Auckland/);
});

test("PayPal plan is fail-closed to an active USD 99 monthly subscription", () => {
  const verifier = server.slice(server.indexOf("async function getVerifiedSylvaCorePayPalPlan"), server.indexOf('app.get("/api/paypal/config"'));
  assert.match(verifier, /plan\.status !== "ACTIVE"/);
  assert.match(verifier, /currency_code !== "USD"/);
  assert.match(verifier, /Number\(price\?\.value\) !== 99/);
  assert.match(verifier, /interval_unit !== "MONTH"/);
});

test("AI provider fallback is explicit and Gemini cannot claim UI actions", () => {
  const route = server.slice(server.indexOf('app.post("/api/copilot"'), server.indexOf("// PayPal Subscriptions"));
  assert.match(route, /OPENAI_API_KEY/);
  assert.match(route, /OPENAI_API_KEY_FALLBACK/);
  assert.match(route, /GEMINI_API_KEY/);
  assert.match(route, /new GoogleGenAI/);
  assert.match(route, /actions: \[\]/);
  assert.match(route, /text-only/);
});

test("LINZ site dossier is NZ-bounded and external elevation lookup has a timeout", () => {
  const route = server.slice(server.indexOf('app.get("/api/linz/site-dossier"'), server.indexOf("async function runOpenAiWithFailover"));
  assert.match(route, /lat < -48\.0/);
  assert.match(route, /lon < 165\.0/);
  assert.match(route, /setTimeout\(\(\) => elevController\.abort\(\), 3200\)/);
});
