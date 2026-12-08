const baseUrl = process.env.BASE_URL?.replace(/\/$/, "");
const firebaseToken = process.env.FIREBASE_ID_TOKEN?.trim();
const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim();

if (!baseUrl) {
  console.error("Set BASE_URL to the protected Preview deployment URL.");
  process.exit(2);
}
if (!firebaseToken) {
  console.error("Set FIREBASE_ID_TOKEN to a short-lived token from a dedicated Preview test account. Do not paste it into chat or commit it.");
  process.exit(2);
}

const headers = {
  Accept: "application/json",
  Authorization: `Bearer ${firebaseToken}`,
  ...(bypassSecret ? { "x-vercel-protection-bypass": bypassSecret } : {}),
};

async function check(path, validate = (response) => response.ok) {
  const response = await fetch(new URL(path, baseUrl), {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(10000),
    redirect: "manual",
  });
  let body = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    body = await response.json().catch(() => null);
  }
  if (!validate(response, body)) {
    console.error(`FAIL ${path} (HTTP ${response.status})`);
    process.exitCode = 1;
    return null;
  }
  console.log(`PASS ${path} (HTTP ${response.status})`);
  return body;
}

await check("/api/health");
await check("/api/health/ready");
const integrations = await check("/api/integrations/status");
const ai = await check("/api/ai/status");
await check("/api/linz/status");
await check(
  "/api/aotearoa/weather?lat=-37.75&lon=175.28",
  (response, body) => response.ok && Array.isArray(body?.forecast) && body.forecast.length === 3,
);

const supabase = await check(
  "/api/supabase/status",
  (response, body) => response.ok && body?.configured === true && body?.connected === true && body?.schemaReady === true,
);
const paypal = await check(
  "/api/paypal/config",
  (response, body) => response.ok && body?.configured === true && body?.environment === "sandbox" && body?.currency === "USD" && body?.amount === "99.00",
);

if (integrations) {
  console.log(`INFO integrations status received; provider keys present: ${Object.keys(integrations).length}`);
}
if (ai) {
  console.log(`INFO AI provider configured: ${Boolean(ai.configured)}`);
}
if (supabase) console.log("INFO authenticated Supabase read-only status check passed; no test rows were written.");
if (paypal) console.log("INFO PayPal plan metadata verified in Sandbox; no checkout or charge was created.");

if (process.exitCode) {
  console.error("Preview smoke checks failed. Response bodies and credentials are intentionally not printed.");
  process.exit(process.exitCode);
}
console.log("Preview smoke checks completed.");
