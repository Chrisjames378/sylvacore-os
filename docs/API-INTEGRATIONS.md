# SylvaCore OS API & integration setup

This repository is designed to run as a Node.js/Express service that serves the Vite-built React app and its `/api/*` endpoints. Configure credentials in the deployment provider's encrypted environment-variable/secret settings, not in source files, browser storage, or commits.

## Required for the full live feature set

### OpenAI Copilot
Set `OPENAI_API_KEY` in the deployment environment. The optional `OPENAI_API_KEY_FALLBACK` enables secondary-key failover. `OPENAI_ORG_ID` and `OPENAI_PROJECT_ID` are optional scoping values.

The Copilot is served by `POST /api/copilot`; the browser calls the server and never receives the key. The available model allowlist is defined in `server.ts`. The server reports only whether a key is configured and a masked fingerprint.

### Firebase Authentication and Firestore
The browser Firebase Web App configuration is read from `firebase-applet-config.json`. Web API keys in Firebase client configuration are identifiers, not service-account secrets; protect the project with Firebase Security Rules, authorized domains, and API-key restrictions where supported.

In Firebase Console:
1. Confirm the configured project and Firestore database exist.
2. Enable Google as an Authentication sign-in provider.
3. Add the production and preview hostnames under Authentication authorized domains.
4. Deploy the repository's `firestore.rules` and verify owner-only access with two separate test accounts.
5. Confirm the configured Firestore database ID exists and the app has read/write access under those rules.

Never commit Firebase Admin SDK service-account JSON or private keys. There is no Firebase Admin SDK backend integration in the current code.

## Optional integrations

### LINZ
Set `LINZ_API_KEY` server-side to enable official LINZ WMTS basemap tiles and WFS primary-parcel lookups. Without it, the map uses its configured open-data fallbacks. Use a key with only the access required by the LINZ services this app calls.

### GeoNet and elevation
The current GeoNet earthquake and OpenTopoData elevation integrations use public upstream endpoints and do not require keys in this codebase. They are fetched server-side with request timeouts.

### Mapping providers
OpenStreetMap, CARTO, Esri World Imagery, and OpenTopoMap are currently configured as direct tile sources in the browser. Review each provider's usage policy, attribution, rate limits, and production suitability before high-volume use. No private provider key is currently consumed by these integrations.

## Environment setup

Copy `.env.example` into your deployment provider's environment settings and fill only the values you actually have. Do not commit a populated `.env` file. The repository's `.gitignore` excludes `.env*` while explicitly allowing `.env.example`.

For local development, install dependencies and run `npm run dev`. For production, run `npm run build` followed by `npm start` with the runtime environment configured. The server listens on `PORT` (default 3000).

## Health checks

- `GET /api/health`: process-level liveness.
- `GET /api/health/ready`: readiness metadata. HTTP 200 means at least one OpenAI key is configured; HTTP 503 means Copilot credentials are not configured. LINZ is optional and reported separately.
- `GET /api/ai/status`: OpenAI configuration status, masked key fingerprint, allowed models, and in-memory usage counters.
- `GET /api/linz/status`: LINZ configuration status.

These endpoints never return credential values. A successful health response does not prove that third-party credentials are valid; run a real authenticated request and inspect provider responses after deployment.

## Not configured by the current application

Do not add unused keys just because an SDK happens to be installed. The current runtime does not yet implement Gemini, Google Maps, PayPal, Stripe, Twilio, SendGrid, or a Firebase Admin backend. Add those credentials only alongside a reviewed server-side feature that consumes them.

### PayPal recurring subscriptions (USD)
The subscription API uses PayPal Billing Subscriptions (not one-time payment links). Create a Product and an active recurring Billing Plan in PayPal Developer Dashboard, with a fixed USD price and the intended billing interval. Set the plan ID and credentials in Vercel Preview variables first.

Required server-side secrets:
- `PAYPAL_ENVIRONMENT`: `sandbox` for testing; change to `live` only after approval and end-to-end sandbox verification.
- `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET`: credentials from the matching PayPal REST app.
- `PAYPAL_PLAN_ID`: active plan ID with fixed USD recurring pricing.
- `PAYPAL_WEBHOOK_ID`: webhook ID registered for `/api/paypal/webhook`.
- `FIREBASE_SERVICE_ACCOUNT_JSON`: Firebase Admin service-account JSON as one encrypted secret. It is used only server-side to verify Firebase ID tokens and update the authenticated user's billing record.
- `APP_URL`: canonical HTTPS app URL used for PayPal return/cancel URLs.

The app exposes `GET /api/paypal/config`, authenticated `POST /api/paypal/subscriptions`, authenticated `GET /api/paypal/subscriptions/:subscriptionId`, and signature-verified `POST /api/paypal/webhook`. The subscription is associated with the verified Firebase UID; client-supplied user IDs are not trusted. The plan's PayPal configuration is authoritative for amount and billing interval, and the UI only displays a plan after the server confirms it is active and denominated in USD.

Start in Sandbox. Register webhook events for subscription activation, cancellation, suspension, expiry, and payment failure. Do not set `PAYPAL_ENVIRONMENT=live` or expose production checkout until the live PayPal account, plan, webhook, legal disclosures, and real end-to-end tests are approved. Never commit PayPal credentials or Firebase Admin JSON.


### PayPal Live subscription — SylvaCore Pro
The checkout API refuses plans that are not ACTIVE, fixed-price USD $99.00, and recurring once per month. Configure a Live PayPal REST app and create the matching active monthly plan. Set `PAYPAL_ENVIRONMENT=live`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_PLAN_ID`, and `PAYPAL_WEBHOOK_ID` in Vercel encrypted environment variables. Keep Sandbox credentials separate. Firebase Admin credentials and `APP_URL` remain required. Live charges occur only after a signed-in customer approves checkout on PayPal. Never commit credentials.

### Supabase Postgres integration
SylvaCore retains Firebase sign-in as its identity boundary and connects to Supabase from the server only. Configure `SUPABASE_URL` and `SUPABASE_SECRET_KEY` as encrypted Vercel variables; never expose the secret key in browser variables. Every inserted row is scoped to the verified Firebase UID. Install this table in the Supabase project selected for SylvaCore:

```sql
create table if not exists public.sylvacore_workspace_events (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  event_type text not null check (event_type in ('integration_test', 'workspace_snapshot', 'scenario_saved', 'scan_completed')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists sylvacore_workspace_events_user_created_idx on public.sylvacore_workspace_events (user_id, created_at desc);
alter table public.sylvacore_workspace_events enable row level security;
revoke all on public.sylvacore_workspace_events from anon, authenticated;
grant select, insert on public.sylvacore_workspace_events to service_role;
```

The API routes `GET /api/supabase/status` and `POST /api/supabase/events` require verified Firebase ID tokens. RLS is enabled with no direct browser policies; server writes use the Supabase secret key after checking the Firebase identity. Apply the SQL only to the Supabase project selected for SylvaCore, not an unrelated application's database.
