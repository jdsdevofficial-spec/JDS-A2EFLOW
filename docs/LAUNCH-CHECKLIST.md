# Launch checklist

## Product access

- [ ] Confirm `/dashboard` opens without signing in and without Supabase environment variables.
- [ ] Confirm `/demo` runs only its simulated workflow and clearly distinguishes it from real API generations.
- [ ] Confirm the legacy `/pricing` URL routes to the free canvas and no product purchase, trial, or access-code CTA remains.
- [ ] Confirm account sign-in is optional and only offered for cloud sync.

## Cheap.dev usage and balance

- [ ] Confirm the selected gateway's reported balance is visible in the canvas top bar, persists after reload, and refreshes correctly. Keep provider credits primary; only show a clearly marked approximate USD equivalent when a user has entered a profile-specific rate, and exclude that equivalent from USD budget enforcement.
- [ ] Confirm the API token remains browser-local and real requests go to Cheap.dev.
- [ ] Confirm run estimates use the selected gateway's actual source: Cheap.dev live USD catalog or exact-match A2E-published credits; unmatched requests remain unpriced.
- [ ] Confirm any optional A2E USD equivalent is labeled approximate/user-rate based and is not counted by the USD budget guard.
- [ ] Confirm copy distinguishes estimate from final provider-reported charge and says generation is billed separately by the selected provider.

## API key profiles

- [ ] Assign different stored profiles to different model nodes; verify each request and task poll use the node's selected API origin.
- [ ] Verify workflow exports contain profile IDs but never plaintext keys; local JSON backup clearly warns that device-saved keys are plaintext.
- [ ] If encrypted cloud backup is enabled, apply `supabase/schema.sql` and verify ciphertext-only writes/restores; do not claim it works before migration.

## Quality

- [ ] Run `npx tsc --noEmit`.
- [ ] Run `npm test`.
- [ ] Run `npm run build`.
- [ ] Check the live deployment's public pages and canvas at desktop and mobile widths.

## Optional account sync

- [ ] If cloud sync is offered in production, configure Supabase, verify sign-in/callback, and test workflow/settings sync.
- [ ] If Supabase is not configured, verify local canvas use still works and account sync is not presented as required.
