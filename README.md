<div align="center">

# A2E Flow

### Direct every idea from prompt to polished mediaâ€”on one canvas.

**A visual AI workflow studio for connecting prompts, models, media, and 3D previsualization.**

[![Next.js 15](https://img.shields.io/badge/Next.js-15-111111?logo=nextdotjs)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-149eca?logo=react)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/3D-Three.js-black?logo=threedotjs)](https://threejs.org/)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)

[**Open the demo**](https://a2eflow-jdsdev.vercel.app/demo) Â· [**Live USD rates**](https://a2eflow-jdsdev.vercel.app/pricing) Â· [Getting started](docs/GETTING-STARTED.md) Â· [Cheap.dev setup](docs/CHEAPDEV-MIGRATION.md) Â· [Deploy](docs/DEPLOY.md)

<br />

<a href="public/og.png"><img src="public/og.png" alt="A2E Flow â€” visual workflows for AI video, image, and audio" width="100%" /></a>

<sub>Compose, connect, and inspect a complete media workflow before you run it.</sub>

</div>

---

**Explore:** [Workflow canvas](#what-is-a2e-flow) Â· [Showcase](#output-showcase) Â· [3D Director Desk](#3d-director-desk) Â· [Pricing](#pricing-canvas-is-free-generation-is-separate) Â· [Quick start](#quick-start) Â· [Development](#development)

## What is A2E Flow?

A2E Flow turns AI media creation into a workflow you can see and shape. Put prompts, images, video, audio, model runs, and utilities on a canvas; connect compatible ports; branch a workflow to compare outputs; and keep the results beside the work that made them.

Start with a template or a blank canvas. Make an image, pass it to a video model, add audio, upscale a result, or compare several routes side by side. The graph stays editable and reusableâ€”not buried in a chain of disconnected forms.

## Output showcase

An actual A2E Image v3 output from the repository showcase:

<p align="center"><a href="public/showcase/a2e-image-v3-output.jpg"><img src="public/showcase/a2e-image-v3-output.jpg" alt="Actual A2E Image v3 output" width="760" /></a></p>

### Watch model showcases

Short looping previews play right in this README. **Click any preview to open the full MP4** from [`public/showcase/`](public/showcase/).

<table>
  <tr>
    <td align="center" width="33%"><a href="public/showcase/happywan-output.mp4"><img src="docs/assets/showcase/happywan-preview.gif" alt="HappyWan video showcase preview" width="100%" /></a><br /><strong>HappyWan</strong><br /><sub><a href="public/showcase/happywan-output.mp4">Watch full clip â†—</a> Â· Actual model output</sub></td>
    <td align="center" width="33%"><a href="public/showcase/pixverse-v7-showcase.mp4"><img src="docs/assets/showcase/pixverse-preview.gif" alt="PixVerse V7 video showcase preview" width="100%" /></a><br /><strong>PixVerse V7</strong><br /><sub><a href="public/showcase/pixverse-v7-showcase.mp4">Watch full clip â†—</a></sub></td>
    <td align="center" width="33%"><a href="public/showcase/kling-4-5-showcase.mp4"><img src="docs/assets/showcase/kling-preview.gif" alt="Kling 4.5 Preview video showcase" width="100%" /></a><br /><strong>Kling 4.5 Preview</strong><br /><sub><a href="public/showcase/kling-4-5-showcase.mp4">Watch full clip â†—</a></sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><a href="public/showcase/seedance-2-6-showcase.mp4"><img src="docs/assets/showcase/seedance-preview.gif" alt="Seedance 2.6 video showcase preview" width="100%" /></a><br /><strong>Seedance 2.6</strong><br /><sub><a href="public/showcase/seedance-2-6-showcase.mp4">Watch full clip â†—</a></sub></td>
    <td align="center" width="33%"><a href="public/showcase/a2e-video-v2-output.mp4"><img src="docs/assets/showcase/a2e-video-preview.gif" alt="A2E Video v2 output preview" width="100%" /></a><br /><strong>A2E Video v2</strong><br /><sub><a href="public/showcase/a2e-video-v2-output.mp4">Watch full clip â†—</a></sub></td>
    <td align="center" width="33%"><a href="public/showcase/ai-upscale-v2-output.mp4"><img src="docs/assets/showcase/upscale-preview.gif" alt="AI Upscale v2 output preview" width="100%" /></a><br /><strong>AI Upscale v2</strong><br /><sub><a href="public/showcase/ai-upscale-v2-output.mp4">Watch full clip â†—</a></sub></td>
  </tr>
</table>

## Create without losing the plot

- **Build a visual workflow.** Add prompt, media, model, parser, preview, and utility nodes. Wires pass text and media to compatible inputs.
- **Compare routes.** Fan one input out to different models, inspect results together, and reuse completed upstream work.
- **See costs before generation.** Estimates come from Cheap.devâ€™s live USD catalog and its published billing units. If a request cannot be matched unambiguously, it stays unpriced instead of showing a guessed amount.
- **Keep the production together.** Results stay on their nodes and in the downloads shelf; task recovery can reconnect to interrupted runs.
- **Start faster with templates.** Load an editable workflow for image-to-video, model comparisons, multi-reference video, presenters, and more.
- **Explore safely.** The `/demo` canvas is interactive, but its runs are simulated and do not submit paid generation requests.

## 3D Director Desk

### Unlimited previsualization. No cost.

Block a scene, stage actors and props, explore camera angles, and shape a move before committing to a generated frame. The 3D Director Desk runs as a local creative tool: **previsualization does not call an AI model or spend Cheap.dev credits.** Charges apply only if you later run a real model generation.

- Start from orbital station, white-box studio, neon alley, or product tabletop sets.
- Place actors, props, and lights; choose camera lenses, aspect ratios, and composition guides.
- Shape camera moves with presets, director/camera views, and Aâ†’B animatic recording.
- Capture a frame to the canvas, send it directly to a model input, or sync all camera angles into a frame grid.
- Save snapshots, export a storyboard contact sheet, and carry shot prompts into the generation workflow.

Open the [interactive demo](https://a2eflow-jdsdev.vercel.app/demo?studio=previz) and choose **3D Director Desk** from the toolbar. No API token is needed to previsualize.


## Pricing: canvas is free; generation is separate

There is no A2E Flow subscription or access fee. The demo and 3D previsualization are free to explore.

Real AI generations use your own [Cheap.dev API token](https://cheap.dev/account/token) and are billed by Cheap.dev against your balance. A2E Flow shows live USD estimates when it can safely match a request to a published price and billing unit; estimates are not guarantees, and unsupported or ambiguous requests remain unpriced.

[Browse the current Cheap.dev USD catalog â†’](https://a2eflow-jdsdev.vercel.app/pricing)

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

### Add a Cheap.dev token for real generations

In the app, open **API token**, paste a token from [cheap.dev/account/token](https://cheap.dev/account/token), keep the base URL at `https://cheap.dev`, and test the connection. The token stays in that browserâ€™s local storage and is sent directly to Cheap.dev for requests; it is not sent to the A2E Flow app server. Never commit or share your token.

More detail: [Cheap.dev integration guide](docs/CHEAPDEV-MIGRATION.md).

### Hosted account sync and self-hosting

The hosted app uses Supabase sign-in and can sync workflows when the account schema is installed. Self-hosting does **not** require Supabase: leave `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` unset to use local browser saves without sign-in. See [Deployment](docs/DEPLOY.md) and [account/cloud-sync setup](docs/SUBSCRIPTION-SETUP.md).

## Development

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

- **Next.js App Router** â€” public site, demo, dashboard, login, and account routes.
- **React Flow** â€” interactive, typed node graph and canvas editing.
- **Zustand** â€” workflow state, local persistence, runtime status, and settings.
- **Three.js** â€” real-time 3D scene and camera previsualization.
- **Cheap.dev** â€” model API gateway, public USD price catalog, and generation billing.
- **Supabase** â€” optional hosted sign-in and workflow/settings sync; not used for media billing.

Useful source locations:

```text
src/app/                  Routes and pages
src/components/            Canvas, nodes, panels, and product UI
src/components/Previz*     3D Director Desk and viewport
src/lib/engine.ts          Workflow execution and task recovery
src/lib/store.ts           Workflow state and local persistence
src/lib/registry/          Model definitions and request behavior
src/lib/usdPricing.ts      Live catalog matching and USD estimates
src/lib/previz.ts          Scene, camera, and previsualization data
public/showcase/           Canvas screenshot and model outputs
supabase/schema.sql        Optional account workflow/settings tables
docs/                      Setup, migration, and deployment guides
```

## License

A2E Flow is licensed under the **Apache License 2.0**. See [`LICENSE`](LICENSE).
