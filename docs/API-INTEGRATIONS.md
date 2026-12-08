# SylvaCore OS API & integration setup

SylvaCore runs as a Node.js/Express service behind Vercel serverless routing. All private provider credentials belong in Vercel encrypted environment variables, never in source files, browser code, local storage, or commits.

## Live integration inventory

### OpenAI Copilot
- `POST /api/copilot`: server-side OpenAI Chat Completions with an allowlisted model set and optional primary/fallback API-key failover.
- `GET /api/ai/status`: reports configuration metadata, masked key fingerprint, allowed models, rate limits, and process-local usage counters.
- Required: `OPENAI_API_KEY`. Optional: `OPENAI_API_KEY_FALLBACK`, `OPENAI_ORG_ID`, `OPENAI_PROJECT_ID`.
- Optional Gemini fallback: set `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`, default `gemini-2.5-flash`). When no OpenAI key is configured, `POST /api/copilot` uses Gemini for text responses. This fallback does not execute OpenAI function tools or claim to change UI state. The integration readiness endpoint reports Gemini configuration separately.

### Firebase Authentication and billing identity
The browser Firebase Web App configuration is read from `firebase-applet-config.json`. Enable Google sign-in and add both production and preview hostnames to Firebase Authentication's authorized domains. Deploy and test `firestore.rules` with two distinct accounts.

The server uses `FIREBASE_SERVICE_ACCOUNT_JSON` to verify Firebase ID tokens for Supabase event writes and PayPal billing. Store the service-account JSON as one encrypted Vercel secret. Never commit it. Confirm Firestore exists and owner-only access rules are correct before enabling billing.

### Supabase Postgres — UniAgent platform
SylvaCore connects to the selected existing UniAgent Supabase project `uniagent-platform` (`bqnvltavpvgkydsikivw`) using server-side access. The additive migration `sylvacore_workspace_events` has been applied. It does not modify UniAgent's existing user, workspace, app-record, integration, usage, or audit tables.

Configure these Vercel variables for the SylvaCore preview branch first:
- `SUPABASE_URL`: `https://bqnvltavpvgkydsikivw.supabase.co`.
- `SUPABASE_SECRET_KEY`: the project's `sb_secret_...` key (or supported legacy `service_role` key), stored as an encrypted secret.

The secret key is backend-only and is sent in the `apikey` header; modern `sb_secret_...` keys are not JWTs and must not be sent as `Authorization: Bearer`. The event table has RLS enabled and no browser policies; the server verifies the Firebase ID token and stamps the UID into every row. The API routes are `GET /api/supabase/status` and `POST /api/supabase/events`. Successful Firestore saves for scenarios, capital tranches, and ledger entries now emit best-effort event metadata to Supabase; Firestore remains the primary transactional source of truth. If Supabase is not configured, the core Firestore save still succeeds.

### PayPal recurring subscriptions
The billing implementation uses PayPal Billing Subscriptions and rejects any plan that is not ACTIVE with a fixed price of exactly USD $99.00 billed monthly. Required encrypted Vercel variables:
- `PAYPAL_ENVIRONMENT=live` (use Sandbox for testing until Live approval).
- `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET` from the matching PayPal REST app.
- `PAYPAL_PLAN_ID` for the active USD $99/month plan.
- `PAYPAL_WEBHOOK_ID` for the webhook registered to `/api/paypal/webhook`.
- `FIREBASE_SERVICE_ACCOUNT_JSON` and `APP_URL`.

Routes: `GET /api/paypal/config`, authenticated `POST /api/paypal/subscriptions`, authenticated `GET /api/paypal/subscriptions/current`, authenticated `GET /api/paypal/subscriptions/:subscriptionId`, and signature-verified `POST /api/paypal/webhook`. Customer checkout is not live until credentials, plan, webhook, and Firebase Admin configuration have been supplied and verified. No customer is charged until they approve the recurring checkout on PayPal.

### PostHog analytics
- `POST /api/analytics/events` accepts a small allowlist of product events only after explicit `consent: true` and a verified Firebase ID token.
- Required encrypted Preview variable: `POSTHOG_PROJECT_API_KEY`; optional `POSTHOG_HOST` (defaults to `https://us.i.posthog.com`).
- The server derives `distinct_id` from the verified Firebase UID and only forwards allowlisted `feature`, `record_type`, and `source` properties. It does not accept arbitrary user identifiers or event properties. The endpoint is implemented but remains unverified until a consented Preview event is accepted by the user's PostHog project.

### LINZ geospatial services
Set `LINZ_API_KEY` as an encrypted server-side variable to enable official LINZ WMTS tiles and WFS primary parcel lookups. Without it, open basemap providers and NZTM2000/Topo50 calculations remain available.

### Weather, GeoNet, OpenTopoData, and basemaps
- `GET /api/aotearoa/weather?lat=<NZ_LAT>&lon=<NZ_LON>` returns a three-day forecast in `Pacific/Auckland`, including daily min/max temperature, precipitation probability and amount, and maximum wind speed.
- Weather data is sourced from the public Open-Meteo forecast API; requests are restricted to New Zealand coordinates, bounded by a five-second timeout, and cached for 15 minutes at the edge. No API key is required. Provider outages return a controlled `502` response rather than fabricated forecast data.

### GeoNet, OpenTopoData, and basemaps
- `GET /api/aotearoa/geonet` retrieves the public GeoNet earthquake feed on demand.
- `GET /api/linz/site-dossier` uses OpenTopoData's public NZDEM8m endpoint for elevation and LINZ WFS when a LINZ key is configured.
- OpenStreetMap, CARTO, Esri World Imagery, and OpenTopoMap are configured as browser tile sources. Follow each provider's attribution, usage, and rate-limit terms.

## Unified integration status
`GET /api/integrations/status` returns non-secret configuration metadata for OpenAI, Firebase, Supabase, PayPal, LINZ, GeoNet, OpenTopoData, and basemap providers. It never returns credentials. `GET /api/health/ready` remains the application readiness check; a successful response does not prove that external credentials or account permissions are valid.

## Vercel setup and verification
1. Configure secrets on the `chore/api-readiness-hardening` Preview environment first.
2. Keep Preview Deployment Protection enabled.
3. Verify `/api/health`, `/api/health/ready`, `/api/integrations/status`, `/api/ai/status`, and `/api/linz/status`.
4. Sign in with Google and test the authenticated Supabase status and event-write flow.
5. Test PayPal in Sandbox with a signed webhook before separately enabling Live credentials and the active USD $99/month plan.
6. Only promote to production after the preview build, API checks, authenticated persistence, and payment lifecycle tests pass and production changes are explicitly approved.

Do not add unused API keys just because an SDK is installed. This codebase does not currently implement Google Maps APIs, Stripe, Twilio, or SendGrid. Add each only with a reviewed server-side feature that actually consumes it.


## Read-only authenticated Preview smoke checks

After the latest feature-branch Preview deployment is READY and the Preview access bypass is configured, run `bun run smoke:preview` from a trusted local environment. Set:
- `BASE_URL`: the exact protected Preview deployment URL.
- `FIREBASE_ID_TOKEN`: a short-lived ID token from a dedicated Preview test account; keep it in a local secret manager or shell environment and never paste it into chat or source control.
- `VERCEL_AUTOMATION_BYPASS_SECRET`: optional Vercel Preview bypass secret, if required by the project's Deployment Protection configuration.

The smoke runner performs GET-only checks for health/readiness, integration metadata, AI status, LINZ status, the three-day NZ weather adapter, authenticated Supabase status, and the USD $99/month PayPal Sandbox plan. It does not create PayPal checkout sessions, charge a customer, or write Supabase test events. A passing result verifies only the exact Preview deployment and credentials tested.


For the canonical list of credential names, secret classification, Preview setup order and providers that must not receive unused keys, see [API Credential Register](./API-CREDENTIAL-REGISTER.md).
