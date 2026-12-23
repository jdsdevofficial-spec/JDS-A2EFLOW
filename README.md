<div align="center">

# A2E Flow

### Direct every idea from prompt to polished media—on one canvas.

**A visual AI workflow studio for connecting prompts, models, media, and 3D previsualization.**

[![Next.js 15](https://img.shields.io/badge/Next.js-15-111111?logo=nextdotjs)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-149eca?logo=react)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/3D-Three.js-black?logo=threedotjs)](https://threejs.org/)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)

[**Open the demo**](https://a2eflow-jdsdev.vercel.app/demo) · [**Live USD rates**](https://a2eflow-jdsdev.vercel.app/pricing) · [Getting started](docs/GETTING-STARTED.md) · [API profiles](docs/API-KEY-PROFILES.md) · [Gateway setup](docs/CHEAPDEV-MIGRATION.md) · [Deploy](docs/DEPLOY.md)

<br />

<a href="public/og.png"><img src="public/og.png" alt="A2E Flow — visual workflows for AI video, image, and audio" width="100%" /></a>

<sub>Compose, connect, and inspect a complete media workflow before you run it.</sub>

</div>

---

**Explore:** [Workflow canvas](#what-is-a2e-flow) · [Showcase](#output-showcase) · [Director Studio](#director-studio) · [Pricing](#pricing-canvas-is-free-generation-is-separate) · [Quick start](#quick-start) · [Development](#development)

## What is A2E Flow?

A2E Flow turns AI media creation into a workflow you can see and shape. Put prompts, images, video, audio, model runs, and utilities on a canvas; connect compatible ports; branch a workflow to compare outputs; and keep the results beside the work that made them.

Start with a template or a blank canvas. Make an image, pass it to a video model, add audio, upscale a result, or compare several routes side by side. The graph stays editable and reusable—not buried in a chain of disconnected forms.
## Why A2E Flow?

A2E Flow brings several stages of creative production into one editable workspace:

| Capability | What it enables |
| --- | --- |
| **Visual workflow canvas** | Connect prompts, media, models, parsers, previews, and utilities as reusable graphs. |
| **Multi-provider routing** | Assign named API profiles to individual model nodes and route work through supported API origins. |
| **Model-route comparison** | Branch compatible inputs into different routes and inspect results together. |
| **Image, video, and audio workflows** | Compose multi-step media pipelines instead of working through disconnected forms. |
| **Director Studio / Previz** | Block scenes, explore camera setups, and capture frames before paid generation. |
| **Templates and task recovery** | Start from editable examples and reconnect to interrupted generation tasks where supported. |

The public demo uses simulated runs. Real generation is performed by the selected provider and may incur provider charges.


## Output showcase

An actual A2E Image v3 output from the repository showcase:

<p align="center"><a href="public/showcase/a2e-image-v3-output.jpg"><img src="public/showcase/a2e-image-v3-output.jpg" alt="Actual A2E Image v3 output" width="760" /></a></p>

### Watch model showcases

Short looping previews play right in this README. **Click any preview to open the full MP4** from [`public/showcase/`](public/showcase/).

<table>
  <tr>
    <td align="center" width="33%"><a href="public/showcase/happywan-output.mp4"><img src="docs/assets/showcase/happywan-preview.gif" alt="HappyWan video showcase preview" width="100%" /></a><br /><strong>HappyWan</strong><br /><sub><a href="public/showcase/happywan-output.mp4">Watch full clip ↗</a> · Actual model output</sub></td>
    <td align="center" width="33%"><a href="public/showcase/pixverse-v7-showcase.mp4"><img src="docs/assets/showcase/pixverse-preview.gif" alt="PixVerse V7 video showcase preview" width="100%" /></a><br /><strong>PixVerse V7</strong><br /><sub><a href="public/showcase/pixverse-v7-showcase.mp4">Watch full clip ↗</a></sub></td>
    <td align="center" width="33%"><a href="public/showcase/kling-4-5-showcase.mp4"><img src="docs/assets/showcase/kling-preview.gif" alt="Kling 4.5 Preview video showcase" width="100%" /></a><br /><strong>Kling 4.5 Preview</strong><br /><sub><a href="public/showcase/kling-4-5-showcase.mp4">Watch full clip ↗</a></sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><a href="public/showcase/seedance-2-6-showcase.mp4"><img src="docs/assets/showcase/seedance-preview.gif" alt="Seedance 2.6 video showcase preview" width="100%" /></a><br /><strong>Seedance 2.6</strong><br /><sub><a href="public/showcase/seedance-2-6-showcase.mp4">Watch full clip ↗</a></sub></td>
    <td align="center" width="33%"><a href="public/showcase/a2e-video-v2-output.mp4"><img src="docs/assets/showcase/a2e-video-preview.gif" alt="A2E Video v2 output preview" width="100%" /></a><br /><strong>A2E Video v2</strong><br /><sub><a href="public/showcase/a2e-video-v2-output.mp4">Watch full clip ↗</a></sub></td>
    <td align="center" width="33%"><a href="public/showcase/ai-upscale-v2-output.mp4"><img src="docs/assets/showcase/upscale-preview.gif" alt="AI Upscale v2 output preview" width="100%" /></a><br /><strong>AI Upscale v2</strong><br /><sub><a href="public/showcase/ai-upscale-v2-output.mp4">Watch full clip ↗</a></sub></td>
  </tr>
</table>

## Create without losing the plot

- **Build a visual workflow.** Add prompt, media, model, parser, preview, and utility nodes. Wires pass text and media to compatible inputs.
- **Compare routes.** Fan one input out to different models, inspect results together, and reuse completed upstream work.
- **See costs before generation.** Cheap.dev estimates use its live USD catalog. Direct A2E.ai estimates use published provider credits only for exact supported variants; unknown requests stay unpriced. A named profile may optionally show a clearly approximate USD equivalent from a rate you enter.
- **Keep the production together.** Results stay on their nodes, the generated-video list, and the all-files shelf; task recovery can reconnect to interrupted runs.
- **Start faster with templates.** Load an editable workflow for image-to-video, model comparisons, multi-reference video, presenters, and more.
- **Explore safely.** The `/demo` canvas is interactive, but its runs are simulated and do not submit paid generation requests.

## Director Studio

### Previsualize before generation. No API usage.

Block a scene, stage actors and props, explore camera angles, and shape a move before committing to a generated frame. Director Studio runs as a local creative tool: **previsualization does not call an AI model or use either provider’s API balance.** Charges apply only if you later run a real model generation.

- Start from orbital station, white-box studio, neon alley, or product tabletop sets.
- Place actors, props, and lights; choose camera lenses, aspect ratios, and composition guides.
- Shape camera moves with presets, director/camera views, and A→B animatic recording.
- Capture a frame to the canvas, send it directly to a model input, or sync all camera angles into a frame grid.
- Save snapshots, export a storyboard contact sheet, and carry shot prompts into the generation workflow.

Open the [interactive demo](https://a2eflow-jdsdev.vercel.app/demo?studio=previz) and choose **Director** from the toolbar (or the canvas menu). No API token is needed to previsualize.


## Pricing: canvas is free; generation is separate

There is no A2E Flow subscription or access fee. The demo and 3D previsualization are free to explore.

Real AI generations use an API token for your chosen gateway: [Cheap.dev](https://cheap.dev/account/token) by default, or the compatible A2E.ai API if you already have A2E API access. The selected provider handles generation billing. Cheap.dev estimates use its live USD catalog. For A2E.ai, exact supported variants use published provider credits; unsupported or ambiguous requests stay unpriced. If you enter a per-profile USD-per-credit rate, the UI can show an approximate equivalent beside the credit estimate; it is not an official provider quote and does not affect the USD budget guard.

[Browse the current Cheap.dev USD catalog →](https://a2eflow-jdsdev.vercel.app/pricing)

## Quick start

### Try it in your browser

Open the [interactive demo canvas](https://a2eflow-jdsdev.vercel.app/demo). It loads with an editable sample workflow; runs are simulated, so exploring the demo does not call model APIs.

### Run locally

```bash
git clone https://github.com/jdsdevofficial-spec/JDS-A2EFLOW.git
cd JDS-A2EFLOW
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

### Connect an API for real generations

In the app, open **API token** and choose **Cheap.dev** (default) or **A2E.ai API** if you have A2E API access. Add the token for that provider and test the connection. Credentials stay in your browser and are scoped to their API host; they are not sent to the A2E Flow app server. Never commit or share your token.

Generation charges are handled by the selected provider. Cheap.dev requests can show live USD estimates from its published catalog. A2E.ai requests show published credit estimates only for exact supported model and request matches; other requests remain unpriced.

You can create multiple named API key profiles and assign one to each model node, so a workflow can route different nodes to different API origins. Device and session profiles stay in browser storage; workflow exports contain profile IDs, not keys. **Local JSON export includes plaintext device-saved keys**, so protect the file. Optional account backup encrypts profiles in the browser before sending them to Supabase. See [API key profiles](docs/API-KEY-PROFILES.md) and [API gateway setup](docs/CHEAPDEV-MIGRATION.md).

### Generated videos

Open the **Videos** tab in the right panel or choose **More → Generated videos**. It combines completed video outputs from the current workflow with finished video tasks available from provider history, deduplicates matching URLs, and sorts newest first. The **Files** tab still includes images and audio. This is a canvas/provider-history view, not a permanent cross-workflow media archive; provider retention and workflow-local saves determine how long a result remains available.

### Hosted account sync and self-hosting

The hosted app uses Supabase sign-in and can sync workflows when the account schema is installed. Self-hosting does **not** require Supabase: leave `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` unset to use local browser saves without sign-in. Optional encrypted credential backup also requires the `credential_vault` table from `supabase/schema.sql`; workflow sync and API credential storage are separate features. See [Deployment](docs/DEPLOY.md) and [account/cloud-sync setup](docs/SUBSCRIPTION-SETUP.md).

## Development

### Protected model runtime — do not edit

```text
DO NOT REWRITE / EDIT THE MODEL RUNTIME CORE.
Treat protected model-node, registry, provider, pricing, request-building, execution,
media-contract, and persistence files as READ-ONLY for ordinary feature work.
Do not rewrite, refactor, reformat, rename, move, regenerate, replace, or duplicate them.
Build UI and new features around existing runtime interfaces instead.
Only make a runtime change with explicit user authorization in a dedicated runtime-contract
PR, with regression tests, full validation, deliberate lock updates, and owner review.
Never weaken or bypass the runtime integrity guard to make checks pass.
```

See [the full model runtime protection rules](docs/model-runtime-core.md).

```bash
npm ci
npx tsc --noEmit
npm run build
```

The test suite uses Vitest:

```bash
npm test
```

## Under the hood

- **Next.js App Router** — public site, demo, dashboard, login, and account routes.
- **React Flow** — interactive, typed node graph and canvas editing.
- **Zustand** — workflow state, local persistence, runtime status, and settings.
- **Three.js** — real-time 3D scene and camera previsualization.
- **Cheap.dev / A2E.ai API** — selectable compatible media API gateways; Cheap.dev supplies the live USD price catalog, while each provider handles its own generation billing.
- **Supabase** — optional hosted sign-in and workflow/settings sync; not used for media billing.

Useful source locations:

```text
src/app/                  Routes and pages
src/components/            Canvas, nodes, panels, and product UI
src/components/Previz*     Director Studio and 3D viewport
src/lib/engine.ts          Workflow execution and task recovery
src/lib/store.ts           Workflow state and local persistence
src/lib/registry/          Model definitions and request behavior
src/lib/usdPricing.ts      Live catalog matching and USD estimates
src/lib/previz.ts          Scene, camera, and previsualization data
public/showcase/           Canvas screenshot and model outputs
supabase/schema.sql        Optional account workflow/settings tables
docs/                      Setup, migration, and deployment guides
```


## Community and project resources

- [Contributing guide](CONTRIBUTING.md) — development setup, checks, and pull-request expectations.
- [Code of Conduct](CODE_OF_CONDUCT.md) — expectations for project discussions.
- [Security policy](SECURITY.md) — how to report vulnerabilities privately.
- [Project roadmap](docs/ROADMAP.md) — current product direction and areas for feedback.
- [Bug reports](https://github.com/jdsdevofficial-spec/JDS-A2EFLOW/issues/new?template=bug_report.yml) · [Feature requests](https://github.com/jdsdevofficial-spec/JDS-A2EFLOW/issues/new?template=feature_request.yml)

## License

A2E Flow is licensed under the **Apache License 2.0**. See [`LICENSE`](LICENSE).
