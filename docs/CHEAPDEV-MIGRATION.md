# API gateway setup

A2E Flow uses **Cheap.dev by default** and also supports the compatible **A2E.ai API** for users who already have A2E API access. Choose the gateway in the API-token dialog. The canvas and model workflow stay the same; credentials are stored separately for each API origin and are never silently sent to another gateway.

## Cheap.dev (default)

1. Create a token at [cheap.dev/account/token](https://cheap.dev/account/token).
2. Add funds to the prepaid USD balance at [cheap.dev/pricing](https://cheap.dev/pricing).
3. In A2E Flow, open **API token**, choose **Cheap.dev**, paste the token, and use **Test**.

The browser sends requests directly to Cheap.dev. Its `/dev/pricing` catalog supplies live USD estimates where the selected model, request, and billing unit match unambiguously. Real generations are billed by Cheap.dev, not by A2E Flow.

## A2E.ai API

1. Make sure your A2E account has API access and an API token.
2. In A2E Flow, open **API token**, choose **A2E.ai API**, paste your A2E API token, and use **Test**.
3. The official base URL is `https://api.a2e.ai`; keep that value unless A2E has instructed you to use a different API endpoint.

The direct A2E API uses the compatible `/v1/...` routes without Cheap.dev's `/api` prefix. Access to individual models and operations depends on the A2E API account and the endpoints it supports. Usage is handled by A2E under A2E's account, pricing, and terms; Cheap.dev's price catalog and balance do not apply. A2E Flow estimates A2E requests in provider credits only for exact model/request matches from A2E’s published pricing page; unsupported or ambiguous combinations remain **unpriced**. Named API profiles can optionally store a user-entered USD-per-credit rate to show an approximate equivalent alongside credits. This is not an official A2E conversion or charge; leave it unset to show credits only. Check A2E's current terms and account billing before generating.

## Credential and host safety

Tokens are kept as named device-saved or session-only profiles in browser storage and scoped to their API origins. Switching between Cheap.dev and A2E.ai loads the profile assigned to that node; one gateway's key is not reused for another. Workflow exports contain profile IDs, not keys; tokens are not included in logs or regular workflow sync. If you explicitly save an encrypted account backup, the browser sends only the encrypted profile payload to Supabase. See [API key profiles](./API-KEY-PROFILES.md) for local JSON export/import and cloud-backup details.

Only the official HTTPS hosts `cheap.dev` and `api.a2e.ai` are trusted by default (plus local development hosts). A custom API origin requires explicit acknowledgement before a request can send your token to it. Do not enter an endpoint unless you trust its operator.

## API path and pricing behavior

The model registry uses provider-compatible `/v1/...` paths. For requests to `https://cheap.dev`, the client adds the `/api` gateway prefix; for `https://api.a2e.ai`, it sends `/v1/...` directly. The same routing layer is used for task submission, polling, history, uploads, and account probes where supported by the selected API.

The public USD price catalog is specifically Cheap.dev's catalog and is never used to price direct A2E.ai requests. The A2E pricing page is used for a separately maintained credit-rate map; unsupported, unknown, or ambiguous combinations remain unpriced instead of falling back to another gateway's rate. Any completed-run charge shown by A2E Flow comes from the API task response, not from a pre-run estimate.

## Existing installations

Older installations may have saved an A2E API key as the default token, either with `https://api.a2e.ai` or with no saved base URL. A2E Flow now preserves and scopes that credential to the A2E API instead of deleting it or sending it to Cheap.dev. If you had already upgraded through an earlier version that removed the token, add it again in the A2E.ai API option.

The Next.js app deployment and optional Supabase sign-in/workflow sync remain separate from media API authentication and billing. See [Deployment](./DEPLOY.md) for hosting and database setup.
