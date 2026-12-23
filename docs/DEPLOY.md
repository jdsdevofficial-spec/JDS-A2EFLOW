# Deploying A2E Flow

A2E Flow is a free visual canvas; there is no product purchase, subscription, trial, or paid-access gate. Model generation is separate and **not free**: each user supplies a token for Cheap.dev (default) or compatible A2E.ai API access, and the selected provider bills usage to that user's account.

## Canvas and account modes

The hosted A2E Flow deployment uses Supabase authentication for `/dashboard` and account-backed cloud saves. Self-hosted installs without Supabase environment variables run in local-only mode: `/dashboard` opens without sign-in and the canvas autosaves in that browser. The landing page and simulated `/demo` are public in either mode. API tokens are stored in browser storage and sent directly to the selected API provider, not to the A2E Flow app server.

## Optional account setup

Configure Supabase when you want account sign-in and cross-device workflow sync:

1. Create a Supabase project.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the deployment environment (legacy anon-key environment names remain supported).
3. Run `supabase/schema.sql` in the Supabase SQL editor for workflow and settings tables.
4. Enable a sign-in provider. These are two different consoles with two different URLs — mixing them up causes `redirect_uri_mismatch`:
   - **Supabase → Authentication → URL Configuration → Redirect URLs**: add `{origin}/auth/callback` (where Supabase sends the user back after the provider).
   - **Google Cloud Console → Credentials → your OAuth client → Authorized redirect URIs**: add `https://<PROJECT-REF>.supabase.co/auth/v1/callback` — that is the only URI Google checks for this flow, never your app URL. Your app origins (`https://<your-domain>`, `http://localhost:5173`) go in **Authorized JavaScript origins** instead, and the Client ID there must match Supabase → Authentication → Providers → Google.
5. Deploy/restart and test sign-in, callback, and sync. With Supabase configured, confirm signed-out requests to `/dashboard` redirect to `/login`; without Supabase, confirm `/dashboard` opens in local-only mode. `/demo` remains public in both cases.

## Owner-issued redeem-code budgets

The optional owner dashboard is available at `/admin` only to signed-in accounts listed in the server-only `OWNER_DASHBOARD_EMAILS` Vercel variable (comma-separated email allowlist). The current deployment allowlists the owner account. Never prefix this variable with `NEXT_PUBLIC_`.

To enable pooled API access and redeem codes:

1. In Vercel, add the provider secrets as server-only variables named `api1`, `api2`, `api3`, and so on. Their names appear in the owner dashboard; their values are read only by server routes and are never returned to the browser. Use encrypted/sensitive variables and do not reuse these names for non-provider values.
2. Confirm `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (or the supported legacy service-role key) are set only as server variables.
3. Run `supabase/redeem-codes.sql` in the Supabase SQL editor. It creates the code, grant, and usage-ledger tables plus atomic RPCs for one-time redemption and budget reservation.
4. Redeploy after the variables and schema are ready. Issue one-time codes at `/admin`; signed-in users redeem them from API token settings.

Each issued code selects one `apiN` slot and a gateway: A2E.ai budgets are in published credits; Cheap.dev budgets are in USD. The server blocks unpriced requests and reserves the verified pre-run quote before it forwards a generation request. These are quote-based limits, not a guarantee of the provider's final charge; the provider can bill a different amount. Keep an appropriate account balance and provider-side limits on every pooled key. Revoke codes promptly if a key is rotated or abused.

## API gateways and usage

Cheap.dev is the default API gateway and supplies the live USD catalog used for estimates. Users may also select the compatible A2E.ai API if they have A2E API access. Multiple named profiles can be stored in the browser and selected per model node; keys are scoped to their API origins and sent directly to the selected provider. The selected provider controls model access, pricing, balance, billing, and API availability. Direct A2E.ai estimates use A2E-published credits only for exact supported variants; unmapped variants remain unpriced. A profile may optionally display an approximate USD equivalent using a user-entered rate, but this is not an official provider price and is excluded from USD budget enforcement. Never imply that real generations are free.

## Verify before launch

See [LAUNCH-CHECKLIST.md](./LAUNCH-CHECKLIST.md) for free-access, balance persistence, API cost clarity, and build checks. For the user flow, see [GETTING-STARTED.md](./GETTING-STARTED.md).
