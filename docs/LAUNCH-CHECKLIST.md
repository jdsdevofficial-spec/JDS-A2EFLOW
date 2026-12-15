# Launch checklist

## Product access

- [ ] Confirm `/dashboard` opens without signing in and without Supabase environment variables.
- [ ] Confirm `/demo` runs only its simulated workflow and clearly distinguishes it from real API generations.
- [ ] Confirm the legacy `/pricing` URL routes to the free canvas and no product purchase, trial, or access-code CTA remains.
- [ ] Confirm account sign-in is optional and only offered for cloud sync.

## Cheap.dev usage and balance

- [ ] Confirm the Cheap.dev balance is visible in the canvas top bar, persists after reload, and refreshes/updates correctly.
- [ ] Confirm the API token remains browser-local and real requests go to Cheap.dev.
- [ ] Confirm run estimates, the live API price catalog, and Cheap.dev billing/pricing links remain visible.
- [ ] Confirm copy makes clear that API generation usage is billed separately by Cheap.dev and is not free.

## Quality

- [ ] Run `npx tsc --noEmit`.
- [ ] Run `npm test`.
- [ ] Run `npm run build`.
- [ ] Check the live deployment's public pages and canvas at desktop and mobile widths.

## Optional account sync

- [ ] If cloud sync is offered in production, configure Supabase, verify sign-in/callback, and test workflow/settings sync.
- [ ] If Supabase is not configured, verify local canvas use still works and account sync is not presented as required.
