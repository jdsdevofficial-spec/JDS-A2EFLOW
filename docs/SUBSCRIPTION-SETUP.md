# Account sign-in and cloud-sync setup

A2E Flow has no product subscription, access code, or paid-access gate. Supabase sign-in is enabled on the hosted A2E Flow service for account-backed workflow sync. Self-hosted installs without Supabase configuration open the main canvas directly and use browser-local autosave. Real generations are not free: they use the user's Cheap.dev API token and are billed by Cheap.dev.

## Optional Supabase account setup

Configure Supabase only when the deployment should offer sign-in and account cloud saves. Without it, the main canvas remains available in local-only mode. Workflow data syncs to the signed-in account when configured, while the Cheap.dev API token remains in browser storage.

1. Create a Supabase project.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the legacy anon-key name) in the deployment environment.
3. Run `supabase/schema.sql` in the Supabase SQL editor. The `workflows` table is required for signed-in canvas autosave and account-backed Library saves; without it, canvases stay in the current browser only.
4. Enable at least one auth provider (Google OAuth and/or email). Allow `{origin}/auth/callback` in Supabase → Authentication → URL Configuration → Redirect URLs. For Google, also register `https://<PROJECT-REF>.supabase.co/auth/v1/callback` under Google Cloud Console → Credentials → **Authorized redirect URIs** (app origins go under Authorized JavaScript origins, and the Client ID must match the one in Supabase → Authentication → Providers → Google) — otherwise Google sign-in fails with `redirect_uri_mismatch`.
5. Restart/redeploy. With Supabase configured, verify signed-out visitors are redirected from `/dashboard` to `/login`; without it, verify `/dashboard` opens in local mode. The public `/demo` should load either way.

Do not configure `ADMIN_SECRET` for canvas access. Legacy access-code and referral tables/routes are not part of current product access; existing data can be retained or removed independently after review.

## Cheap.dev API access and costs

Each user brings their own Cheap.dev API token. The token is stored in their browser and sent to Cheap.dev for API requests. Cheap.dev bills real generation usage against that user's balance. Keep the in-app estimates and links to Cheap.dev's current API pricing visible; never describe real API runs as free.
