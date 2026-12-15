# Deploying A2E Flow

A2E Flow is a free visual canvas; there is no product purchase, subscription, trial, or paid-access gate. Model generation is separate and **not free**: each user supplies a Cheap.dev API token, and Cheap.dev bills API usage against that user's balance.

## Canvas and account modes

The hosted A2E Flow deployment uses Supabase authentication for `/dashboard` and account-backed cloud saves. Self-hosted installs without Supabase environment variables run in local-only mode: `/dashboard` opens without sign-in and the canvas autosaves in that browser. The landing page and simulated `/demo` are public in either mode. The API token is stored in browser local storage and sent directly to Cheap.dev for API requests, not to the A2E Flow app server.

## Optional account setup

Configure Supabase when you want account sign-in and cross-device workflow sync:

1. Create a Supabase project.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the deployment environment (legacy anon-key environment names remain supported).
3. Run `supabase/schema.sql` in the Supabase SQL editor for workflow and settings tables.
4. Enable a sign-in provider and add `{origin}/auth/callback` to its allowed redirects.
5. Deploy/restart and test sign-in, callback, and sync. With Supabase configured, confirm signed-out requests to `/dashboard` redirect to `/login`; without Supabase, confirm `/dashboard` opens in local-only mode. `/demo` remains public in both cases.

`ADMIN_SECRET`, access-code tables, and referral migrations are not needed for current product access. Legacy billing-related database data can be retained; it no longer gates the canvas.

## Cheap.dev API usage

Users create/manage their own API tokens and balance at [cheap.dev](https://cheap.dev). The canvas keeps the token in browser local storage and sends requests to Cheap.dev. Cheap.dev controls its own pricing, billing, balances, and API availability. Keep run estimates, the live USD pricing catalog, balance visibility in the top bar, and links to Cheap.dev pricing intact. Never imply that real generations are free.

## Verify before launch

See [LAUNCH-CHECKLIST.md](./LAUNCH-CHECKLIST.md) for free-access, balance persistence, API cost clarity, and build checks. For the user flow, see [GETTING-STARTED.md](./GETTING-STARTED.md).
