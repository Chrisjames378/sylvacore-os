# SylvaCore OS release gates

This checklist is the source of truth for deciding whether SylvaCore is ready for a production release. A green TypeScript check or frontend build is necessary but is not sufficient.

## Current verified state

- [x] Feature work is isolated on `chore/api-readiness-hardening`.
- [x] GitHub Actions CI run #50 passed on commit `8dceaede6f67e6cf67cdd19c08207ccd72a38cff`: dependency install, TypeScript check, and Vite production build.
- [x] Latest deployed Preview commit `93737846324401b56d7bab262648a51da0d860da` reached Vercel `READY`.
- [x] Preview SSO remains enabled.
- [x] Supabase workspace-events table has RLS enabled and direct anon/authenticated table grants are absent.
- [x] Weather adapter validates New Zealand coordinates, applies a timeout, and uses bounded shared caching.
- [x] PostHog capture is consent-gated and derives identity from a verified Firebase token.
- [x] PayPal checkout is fail-closed unless the server verifies an active USD 99.00 monthly plan.
- [x] Map, financial, PayPal, Supabase, and integration-readiness panels are lazy-loaded.
- [x] Removed the hard-coded personal-email administrator bypass from Firestore rules; administrator access now requires an out-of-band `admins/{uid}` record and a verified account.

## Blocked or not yet verified

- [ ] Deploy the current feature-branch head to Preview. Vercel rejected the previous deployment attempt because the team's daily deployment-build quota was exhausted.
- [ ] Authenticate to Preview and verify `/`, `/api/health`, `/api/health/ready`, and `/api/integrations/status`. External checks currently stop at Preview SSO.
- [ ] Provision the intended administrator UID in `admins/{uid}` through a trusted Firebase Admin SDK/Console workflow; Firestore client rules intentionally cannot self-provision administrator records.
- [ ] Run Firebase Google sign-in, ID-token verification, Firestore read/write, administrator authorization, and workspace-isolation tests with dedicated test identities.
- [ ] Add encrypted Preview `SUPABASE_SECRET_KEY`; then test authenticated Supabase status and event insert/read using a non-production test workspace.
- [ ] Add encrypted Preview Firebase Admin credentials and verify token validation, expiry, revoked-token handling, and UID ownership.
- [ ] Test OpenAI primary, OpenAI fallback, Gemini fallback, provider timeout, rate limiting, and malformed upstream responses.
- [ ] Test PayPal Sandbox plan verification, create-subscription, approval return, cancellation, duplicate prevention, webhook signature verification, and replay/idempotency behavior.
- [ ] Keep PayPal Live disabled until Sandbox tests pass and the owner explicitly approves live credentials and launch.
- [ ] Add encrypted Preview PostHog key and verify consent-off sends nothing and consent-on accepts only allowlisted events.
- [ ] Test LINZ with a Preview key; test GeoNet, Open-Meteo, and elevation endpoints against live public upstreams, including timeout and malformed-response cases.
- [ ] Run browser end-to-end tests for navigation, mobile layout, lazy-panel loading, map controls, saved scenarios, ledger/tranche workflows, and accessible keyboard navigation.
- [ ] Run dependency/security audit and verify no secret values are present in client bundles, logs, source maps, or API responses.
- [ ] Reconcile `bun.lock` with `package.json` (including `firebase-admin`) and restore frozen lockfile installation in CI.
- [ ] Review the remaining large initial JavaScript chunk and confirm real-device performance on a mid-range Android device.

## Release rules

1. Do not merge the draft PR or change production while any required gate above is incomplete.
2. Do not disable Preview SSO to make automated checks pass. Use an authenticated test session or an approved test-only access method.
3. Never commit API keys, Firebase service-account JSON, PayPal secrets, or Supabase secret keys. Store them as encrypted Vercel environment variables, scoped to Preview while testing.
4. Do not use production customer data for integration tests. Use dedicated test accounts and isolated workspaces.
5. Treat provider status as configuration metadata, not proof of a successful upstream transaction.
6. A deployment is complete only when the exact intended commit is Vercel `READY` and the authenticated runtime, integration, and end-to-end checks pass.
7. Live payments require explicit owner approval after Sandbox verification.



## Verification update — 2026-12-09

### Completed in the feature branch
- Corrected the Vercel catch-all API import to use `../server.js` for native Node ESM resolution.
- Removed the production `NODE_ENV` setting from `.env.example`, preserving local Vite middleware startup.
- Reworked PayPal checkout to reserve subscription creation in a Firestore transaction, use a bounded idempotency key, persist the pending subscription, and release only its own failed reservation.
- Added transaction guards so delayed return-URL verification and out-of-order webhook events cannot replace a different active/pending subscription.
- Reconciled `bun.lock` with `firebase-admin` and changed CI to use `bun install --frozen-lockfile`.
- Added nine static security regression guardrails covering Firebase admin authorization, Supabase RLS, Firebase-derived ownership, analytics consent, PayPal concurrency/state, NZ weather bounds/cache, and Vercel ESM startup.

### Evidence
- GitHub Actions run #73 on commit `ef5a79362d800d1f24947b03fc84f6db00acfd36`: frozen dependency install, nine security guardrails, TypeScript type-check, and production asset build all passed.
- Supabase project `uniagent-platform` (`bqnvltavpvgkydsikivw`) is `ACTIVE_HEALTHY`. Read-only SQL confirmed `sylvacore_workspace_events` has RLS enabled, no policies, no anon/authenticated SELECT access, and service_role SELECT/INSERT access. This is the intended server-only access model. No event rows have been written by this verification.
- Supabase project advisors reported an informational `RLS Enabled No Policy` finding for this service-role-only table; this is expected under the current design and must not be “fixed” by adding browser access policies.

### Still blocked — credentials, protected access, or external quotas
1. **Firebase Auth / Firestore isolation:** Firebase Admin credentials and test identities are not available in Preview. Static rule guardrails pass; emulator and two-user authenticated tests remain outstanding. Admin access requires an out-of-band `admins/{uid}` record.
2. **Supabase live persistence:** Preview has `SUPABASE_URL` only. `SUPABASE_SECRET_KEY` is absent, so authenticated status/write tests cannot run. The production/primary Supabase data remains untouched by this work.
3. **AI provider verification:** No Preview OpenAI or Gemini credentials are present; upstream model calls and fallback behaviour remain unverified.
4. **PayPal lifecycle:** Sandbox client credentials, active USD $99/month plan ID, webhook ID, Firebase Admin credential, and sandbox end-to-end test are still required. Live billing remains disabled and unapproved.
5. **LINZ / external data providers:** No Preview `LINZ_API_KEY` is present. Public Open-Meteo, GeoNet, and OpenTopoData adapters are implemented, but authenticated Preview runtime checks are blocked by deployment protection.
6. **Browser/mobile E2E:** Preview SSO remains enabled and no automation bypass credential or test-user fixture is configured. Do not disable SSO to make tests easier.
7. **Vercel Preview deployment:** The latest feature-branch CI build passes, but no deployment exists for the latest commit. Vercel previously returned the daily deployment build-rate-limit error; wait for quota reset before retrying. The existing production deployment remains unchanged.
8. **Release promotion:** Draft PR remains unmerged. Do not merge or modify production until the above runtime tests and explicit production approval are complete.

### Preview environment variable inventory
The only variable currently listed for the feature-branch Preview environment is `SUPABASE_URL`. Add credentials directly in Vercel's encrypted Preview environment; do not paste secrets into chat or commit them. Configure only credentials for providers whose tests are being run.

### Release decision
CI is green, but SylvaCore is **not release-ready**. A passing static test suite is not proof of Firebase, Supabase, AI, PayPal, LINZ, or browser E2E connectivity. Keep Preview protection enabled, keep Live PayPal disabled, and keep production untouched.


## Follow-up verification — 2026-12-09

- Expanded the source-level security regression suite to **11 checks**, including AI fallback boundaries and LINZ NZ coordinate/timeout protections.
- Added `scripts/preview-smoke.mjs` and `bun run smoke:preview`: authenticated, read-only GET checks for health/readiness, integration metadata, AI status, LINZ status, three-day NZ weather, Supabase connectivity, and PayPal Sandbox plan metadata. It does not write Supabase events or create a PayPal checkout.
- Added a CI syntax check for the Preview smoke runner.
- GitHub Actions run #86 on commit `fa6ba9e9978fc6f1f040a0c1b6774b6cb65505a2` passed frozen Bun install, all 11 security guardrails, smoke-runner syntax validation, type-check, and production build.
- Latest Vercel status checks still fail with the team's `build-rate-limit` quota error. No deployment exists for the latest feature commit; the last observed READY preview is for an earlier commit only.
- Vercel Preview environment inventory still contains only `SUPABASE_URL`; no Firebase Admin, Supabase secret, AI provider, PayPal Sandbox, LINZ, PostHog, or Preview bypass credentials are configured there.

The smoke runner is ready but cannot be executed against the protected Preview until the latest commit has a READY deployment, a dedicated Firebase test account token is supplied through a secure local/CI environment, and Vercel Deployment Protection is satisfied. A smoke script passing syntax validation is not a live integration test.
