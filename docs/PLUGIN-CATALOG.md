# SylvaCore API plugin catalogue

This catalogue is the implementation boundary for external services. A provider is not considered live merely because its name appears in the UI or a secret exists.

## Provider states

- **Adapter implemented** — the application contains a concrete request path using a public upstream or client-side tile provider.
- **Credential-gated** — the server-side adapter exists, but the required encrypted Vercel variables and an authenticated end-to-end test are still required.
- **Planned adapter** — catalogued for the roadmap; no live request path is claimed.

## Implemented and credential-gated providers

| Provider | Capability | State / required setup |
|---|---|---|
| OpenAI | Copilot, tool calling and model allowlist | Credential-gated: OPENAI_API_KEY; optional fallback/org/project variables |
| Google Gemini | Text-only Copilot fallback | Credential-gated: GEMINI_API_KEY; optional GEMINI_MODEL |
| Firebase | Google sign-in, server identity verification, Firestore | Credential-gated: FIREBASE_SERVICE_ACCOUNT_JSON; Firebase browser config and authorized domains |
| Supabase | Server-side Postgres event mirror | Credential-gated: SUPABASE_URL, SUPABASE_SECRET_KEY; Firebase identity required for user events |
| PayPal | Recurring subscription lifecycle and signed webhooks | Credential-gated: client ID/secret, active plan, webhook ID, Firebase Admin and canonical APP_URL; plan must be USD 99/month |
| LINZ | WMTS tiles and WFS parcel lookups | Credential-gated: LINZ_API_KEY |
| GeoNet | Public earthquake feed | Adapter implemented; upstream availability/rate limits still apply |
| OpenTopoData | NZDEM8m elevation lookup | Adapter implemented; public upstream availability/rate limits apply |
| OSM / CARTO / Esri / OpenTopoMap | Client-side basemap tiles | Adapter implemented; follow attribution, terms and usage limits |

## Planned provider adapters

| Provider | Intended use | Gate before implementation |
|---|---|---|
| MetService | Official weather warnings and forecasts | Confirm API access, licensing and alert redistribution terms |
| NIWA | Climate, hydrology and environmental datasets | Confirm dataset endpoints and usage rights |
| Google Maps Platform | Places, geocoding and routing | Add only if map UX requires paid Google services; configure API restrictions |
| GitHub App | Repository metadata, issue and release evidence | Use a least-privilege GitHub App; avoid broad personal access tokens |
| Sentry | Error and release monitoring | Add DSN and privacy/data-retention review |
| PostHog | Product analytics and feature flags | Consent, event minimisation and privacy review |
| Resend | Transactional email | Verify sending domain, SPF/DKIM and webhook signatures |
| Twilio | SMS notifications | Explicit opt-in, delivery controls, spend caps and webhook validation |
| Cloudflare | Edge security and object storage | Scoped API token and bucket access policy |
| Stripe | Alternative payments | Not enabled by default; PayPal remains primary, and any second payment path requires approval |
| Notion | Knowledge/runbook sync | Scoped integration token and workspace permissions |

## Adapter implementation contract

Every new provider adapter must:

1. Keep private credentials in encrypted Vercel environment variables; never expose them to browser bundles, logs, status payloads or source control.
2. Define a typed server-side client with request timeout, bounded retries, response-size limits and provider-specific error mapping.
3. Validate all inbound parameters and authenticate/authorize user-scoped operations.
4. Apply rate limits, idempotency for writes, and webhook signature verification where applicable.
5. Return a health/readiness state that distinguishes missing configuration from a verified upstream connection.
6. Include unit tests with mocked upstream responses plus preview integration tests using non-production credentials.
7. Document data retention, privacy, licensing, quotas and estimated operating cost.
8. Be feature-flagged until its preview tests pass. Never silently switch payment, identity, storage or mapping providers.

## Preview-first release checklist

- Configure only the variables needed for the adapter in the Preview environment.
- Keep Vercel Preview Deployment Protection enabled.
- Verify status, successful read/write flows, invalid credentials, timeout behaviour and rate limits.
- Verify tenant isolation and user ownership for all data operations.
- Test webhook replay/idempotency and signature rejection where relevant.
- Promote to production only after review and explicit approval.

## Current boundary

The UI registry is an inventory and readiness aid, not a credential manager. Planned providers are not connected and do not make outbound calls. The status endpoint is configuration metadata, not proof of provider health. Keep production credentials and existing production data untouched during preview development.
