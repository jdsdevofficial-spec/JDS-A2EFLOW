# Cheap.dev media API integration

A2E Flow uses Cheap.dev as its AI media API gateway. The browser talks directly to `https://cheap.dev`; API tokens are not sent to this app's Next.js/Supabase backend.

## Configure a token

1. Create an API token at [cheap.dev/account/token](https://cheap.dev/account/token).
2. Add funds to the prepaid USD balance at [cheap.dev/pricing](https://cheap.dev/pricing).
3. In A2E Flow, open **API token**, paste the token, keep the base URL at `https://cheap.dev`, and use **Test**.

The app stores the token in that browser's local storage. Do not paste it into source files, deployment variables, or support messages. The request client enforces the host guard: `cheap.dev` over HTTPS and local development hosts are trusted by default; another origin is blocked until the user explicitly acknowledges it in the token dialog. That acknowledgement is stored per origin, and a key loaded for an unapproved saved origin is not activated or sent.

## API routing

The model registry keeps provider-compatible `/v1/...` paths. The API client adds Cheap.dev's `/api` gateway prefix for requests to `cheap.dev`, so a model path such as `/v1/userText2Image/start` becomes `/api/v1/userText2Image/start`. Upload URL creation, task submission, polling, history, prompt enhancement, quotes, and account probes all use that same routing layer. The copied cURL preview uses the same route resolver, shell-quotes its JSON body, and reads the token from `$CHEAPDEV_API_KEY` (set that environment variable before running the command).

The public USD catalog is loaded from `https://cheap.dev/dev/pricing` without sending the user's token. The price modal shows catalog USD amounts and billing units. Per-node and run-scope estimates use a unique match from that live catalog, applying per-image/per-output counts or per-second/per-minute duration as declared. Video duration controls describe valid request options only: requests are sent with the selected duration, while Cheap.dev's catalog unit determines how the estimate is calculated. The retired local credit-rate tables and credit-based duration rounding are not used. Estimates are refreshed from the short-lived catalog cache; a request stays unpriced if the catalog cannot be matched unambiguously. Estimates never fall back to credits. For completed tasks, the compatible API's reported legacy `coins` charge is shown in the log as USD at 100 coins = $1 (for example, 15 coins = $0.15); this is actual response data, not a price estimate.

## Upgrading existing browser installs

When the app finds an existing token saved against the old default host `api.a2e.ai` (or an older token with no saved host), it removes that browser-stored key and switches the base URL to Cheap.dev. This is deliberate: an A2E-issued key must not be forwarded to Cheap.dev. Users need to add a Cheap.dev token before running generation.

## Other services remain separate

Cheap.dev is the media API provider, not this app's web host or account database. The Next.js app deployment and optional Supabase authentication/workflow storage remain separate from the media API integration. The old tracked one-file HTML builds were removed because they still targeted `api.a2e.ai`; the legacy packaging scripts now refuse to ship such a stale artifact. See [DEPLOY.md](./DEPLOY.md) for app hosting and database setup.
