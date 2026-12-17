<div align="center">

# A2E Flow

### From idea to finished media—one connected canvas.

**A local-first, visual AI workflow builder for composing prompts, model runs, and media transformations as reusable node graphs.**

[![Next.js](https://img.shields.io/badge/Next.js-15-111111?logo=nextdotjs)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react)](https://react.dev/)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)

[Try A2E Flow](https://a2eflow-jdsdev.vercel.app) · [Getting started](docs/GETTING-STARTED.md) · [Cheap.dev setup](docs/CHEAPDEV-MIGRATION.md) · [Deploy](docs/DEPLOY.md)

</div>

---

## What is A2E Flow?

A2E Flow turns AI media production into a workflow you can see and shape. Build a graph on a canvas, connect inputs to models, branch prompts into multiple generations, inspect requests, and keep results attached to the work that created them.

Instead of juggling a chain of disconnected forms, you can make the process explicit: **prompt → generate → refine → upscale**. Save the canvas in your browser, and—when Supabase cloud sync is configured—continue from your account on another device.

## Make a flow

- **Build visually.** Connect prompt, media, model, and utility nodes on an interactive canvas.
- **Fan out ideas.** Split structured prompts into parallel model runs; reuse completed upstream work when rerunning downstream nodes.
- **Work with real media models.** Generate and transform images, video, and audio through the model registry and Cheap.dev-compatible API.
- **Inspect before you run.** Review the request preview, model parameters, duration, and available USD estimate.
- **Keep results with their workflow.** Runs, task IDs, outputs, and lineage help you resume work and understand where an asset came from.
- **Reuse and share workflows.** Save named workflows in the Library or export/import a portable workflow file.
- **Explore without spending.** The public `/demo` canvas uses simulated runs; it does not submit real generations.

## Pricing stays explicit

A2E Flow is free to use, but **real model generations are not free**. Each user supplies their own Cheap.dev API token, and Cheap.dev bills usage against that account’s balance.

A2E Flow reads Cheap.dev’s live USD pricing catalog to estimate supported requests. Estimates are not guarantees; a request stays unpriced when its exact billing cannot be determined safely. Completed-task logs show charges reported by the API separately from catalog-based estimates.

## Quick start

### Run locally

```bash
git clone https://github.com/jdsdevofficial-spec/JDS-A2EFLOW.git
cd JDS-A2EFLOW
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

### Hosted saves vs. self-hosted saves

The current hosted app at [a2eflow-jdsdev.vercel.app](https://a2eflow-jdsdev.vercel.app) uses **Supabase sign-in** and is configured to sync workflows to a user's account when its `workflows` table is installed.

For a self-hosted install, **do not configure Supabase**. Leave `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` unset: no sign-in screen or Supabase database is needed, and `/dashboard` opens directly. Canvases autosave in that browser only; they do not sync across devices. The Supabase integration in the source is used by the hosted service, not required by self-hosters.

Deployment maintainers who want to run their own account-backed service can follow [Account and cloud-sync setup](docs/SUBSCRIPTION-SETUP.md).

### Connect Cheap.dev

In the app, open **API token**, enter a token from [Cheap.dev](https://cheap.dev/account/token), keep the base URL set to `https://cheap.dev`, and test the connection. The token is stored in that browser’s local storage and sent directly to Cheap.dev for API requests; it is not sent to the A2E Flow app server. Never commit or share your token.

More detail: [Cheap.dev integration guide](docs/CHEAPDEV-MIGRATION.md).

## Development checks

```bash
npm test
npx tsc --noEmit
npm run build:safe
```

## How it fits together

- **Next.js App Router** hosts the landing page, authenticated canvas, login/callback, and account pages.
- **React Flow** provides the editable node graph; **Zustand** holds the workflow and runtime state.
- **The browser** owns the active canvas and local autosave. Signed-in canvases are mirrored to Supabase when its schema is installed.
- **Cheap.dev** handles real media API requests and billing. Requests go from the browser to Cheap.dev; the app’s Supabase database is for account/workflow data, not media billing.

Useful source locations:

```text
src/app/                 Routes and pages
src/components/          Canvas, nodes, panels, and UI
src/lib/engine.ts        Workflow execution and task recovery
src/lib/store.ts         Canvas state and local persistence
src/lib/registry/        Model definitions and request behavior
src/lib/usdPricing.ts    Live catalog matching and USD estimates
supabase/schema.sql      Account workflow/settings tables
public/showcase/         Real showcase outputs and demo media
docs/                    Setup, migration, and deployment guides
```

## Showcase

The repository includes actual outputs used by the HappyWan showcase and A2E model demos under [`public/showcase/`](public/showcase/). The HappyWan modal plays [`happywan-output.mp4`](public/showcase/happywan-output.mp4) when that asset is available.

## License

A2E Flow is licensed under the **Apache License 2.0**. See [`LICENSE`](LICENSE).
