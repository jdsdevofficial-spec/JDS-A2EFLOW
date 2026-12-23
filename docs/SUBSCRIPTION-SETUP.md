# Account sign-in and cloud-sync setup

A2E Flow has no product subscription or paid canvas gate. Supabase sign-in is enabled on the hosted A2E Flow service for account-backed workflow sync. Self-hosted installs without Supabase configuration open the main canvas directly and use browser-local autosave. Real generations are not free: users can connect their own Cheap.dev (default) or compatible A2E.ai API access, or redeem an optional owner-issued code for a limited shared API budget.

## Optional Supabase account setup

Configure Supabase only when the deployment should offer sign-in and account cloud saves. Without it, the main canvas remains available in local-only mode. Workflow data syncs to the signed-in account when configured, while API tokens remain in browser storage and are not included in workflow sync.

1. Create a Supabase project.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the legacy anon-key name) in the deployment environment.
3. Run `supabase/schema.sql` in the Supabase SQL editor. The `workflows` table is required for signed-in canvas autosave and account-backed Library saves; without it, canvases stay in the current browser only. The same schema also creates `credential_vault`, which is only needed if users opt into encrypted API-profile backup.
4. Enable at least one auth provider (Google OAuth and/or email). Allow `{origin}/auth/callback` in Supabase → Authentication → URL Configuration → Redirect URLs. For Google, also register `https://<PROJECT-REF>.supabase.co/auth/v1/callback` under Google Cloud Console → Credentials → **Authorized redirect URIs** (app origins go under Authorized JavaScript origins, and the Client ID must match the one in Supabase → Authentication → Providers → Google) — otherwise Google sign-in fails with `redirect_uri_mismatch`.
5. Restart/redeploy. With Supabase configured, verify signed-out visitors are redirected from `/dashboard` to `/login`; without it, verify `/dashboard` opens in local mode. The public `/demo` should load either way.

The owner dashboard at `/admin` is protected by the server-only `OWNER_DASHBOARD_EMAILS` allowlist. For pooled redeem-code access, follow the environment-variable and SQL setup in [DEPLOY.md](./DEPLOY.md). Codes are one-time and grants are tied to the signed-in account. The proxy reserves the app's verified pre-run estimate; this is not a guarantee of the provider's final charge. Keep provider-side spending controls enabled.

## API access and costs

Users bring tokens for their chosen gateways: Cheap.dev by default, or compatible A2E.ai API access. Multiple named API profiles are stored in browser storage and can be assigned per model node; requests use the selected profile and are sent only to its API origin. The selected provider bills real generation usage against its own account. Cheap.dev estimates use its live USD catalog; direct A2E.ai estimates stay in credits. A profile may optionally show an approximate USD equivalent using a rate entered by the user; it is not an official provider quote and is excluded from USD budget enforcement. Never describe real API runs as free.
