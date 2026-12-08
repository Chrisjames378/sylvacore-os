# SylvaCore API credential register

This register is the source of truth for credentials consumed by the current server-side adapters. It contains **variable names only**, never secret values. Configure values in Vercel Project → Settings → Environment Variables, targeting the isolated Preview environment and the feature branch `chore/api-readiness-hardening` first.

## Supported server-side credentials

| Provider | Environment variable | Required for | Secret? | Current state |
|---|---|---|---|---|
| OpenAI | `OPENAI_API_KEY` | Primary Copilot requests | Yes | Implemented; credential-gated |
| OpenAI | `OPENAI_API_KEY_FALLBACK` | Secondary failover | Yes | Optional; implemented |
| OpenAI | `OPENAI_ORG_ID` | Organisation scoping where needed | No | Optional |
| OpenAI | `OPENAI_PROJECT_ID` | Project scoping where needed | No | Optional |
| Google Gemini | `GEMINI_API_KEY` | Text-only Copilot fallback | Yes | Implemented; credential-gated |
| Google Gemini | `GEMINI_MODEL` | Select fallback model | No | Optional; defaults to `gemini-2.5-flash` |
| Firebase Admin | `FIREBASE_SERVICE_ACCOUNT_JSON` | Verify Firebase ID tokens for server routes | Yes | Implemented; credential-gated |
| Supabase | `SUPABASE_URL` | Connect to UniAgent platform project | No | Configured on Preview feature branch |
| Supabase | `SUPABASE_SECRET_KEY` | Server-side Postgres operations | Yes | Missing; required |
| PayPal | `PAYPAL_ENVIRONMENT` | Select `sandbox` or `live` API | No | Defaults to Sandbox |
| PayPal | `PAYPAL_CLIENT_ID` | Billing API authentication | Sensitive | Missing; Sandbox testing blocked |
| PayPal | `PAYPAL_CLIENT_SECRET` | Billing API authentication | Yes | Missing; Sandbox testing blocked |
| PayPal | `PAYPAL_PLAN_ID` | Active USD $99/month plan | No | Missing; plan must be verified upstream |
| PayPal | `PAYPAL_WEBHOOK_ID` | Verify PayPal webhook signatures | Sensitive | Missing |
| App URL | `APP_URL` | Canonical HTTPS return/cancel URL | No | Set after a Preview URL is available |
| LINZ | `LINZ_API_KEY` | Official LINZ WMTS/WFS access | Sensitive | Optional; official data adapter credential-gated |
| PostHog | `POSTHOG_PROJECT_API_KEY` | Consent-gated server-side events | Sensitive | Optional; credential-gated |
| PostHog | `POSTHOG_HOST` | Regional PostHog host | No | Optional; defaults to US host |

## Providers that do not require a private API key in this build

- Open-Meteo three-day weather forecast.
- GeoNet public earthquake feed.
- OpenTopoData NZDEM8m elevation lookup.
- OpenStreetMap, CARTO, Esri and OpenTopoMap browser tile sources (follow each provider's attribution and usage terms).

## Not yet implemented — do not add credentials yet

The catalogue may mention Google Maps Platform, Sentry, GitHub App, Resend, Twilio, Cloudflare, NIWA, MetService, Notion and Stripe as future integration candidates. The current server does not yet consume credentials for those services. Do not create keys, enable billing, or add variables for them until a reviewed adapter, least-privilege scope, privacy review and tests have been implemented.

## Credential handling requirements

1. Use Vercel encrypted/sensitive variables for server-side secrets. Never use a `VITE_` prefix for private credentials.
2. Add credentials to Preview for the exact feature branch first. Keep production targets unchanged.
3. Use separate Sandbox/test credentials and plans for payment tests. Never put Live PayPal credentials in Preview.
4. Grant minimum provider scopes. Do not use personal admin tokens where a scoped project/service key exists.
5. Do not paste credentials into chat, issues, pull requests, logs or source files.
6. Rotate a credential at its provider after suspected exposure; update the matching Vercel environment and redeploy.
7. A variable marked configured is not proof that the provider accepts it. Verify the upstream request using the authenticated Preview smoke procedure.
8. Never print credential values or full authorization headers in health endpoints or logs.

## Current Preview inventory

Last inspected through the Vercel integration: only `SUPABASE_URL` was present for the feature branch. Its value is the project's public HTTPS URL, not a secret. No private provider credentials were found in the branch's Preview environment inventory.

## Safe completion sequence

1. Add Firebase Admin credentials and a dedicated Preview test identity.
2. Add the Supabase secret key for the selected project and verify read-only status first.
3. Add OpenAI or Gemini Preview credentials and run a real, bounded model request.
4. Add PayPal Sandbox credentials, create/verify the exact USD $99 monthly plan, and register the webhook; do not charge or enable Live.
5. Add LINZ and PostHog credentials only if those adapters are required for the current release.
6. Deploy the latest feature commit to Preview after the Vercel build quota permits; run authenticated smoke tests.
7. Keep the PR unmerged and production credentials untouched until all release gates pass and production release is explicitly approved.
