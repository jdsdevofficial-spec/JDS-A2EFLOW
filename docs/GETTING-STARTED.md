# Getting started with A2E Flow

The hosted A2E Flow deployment uses an account for the main canvas; the simulated `/demo` is public. Self-hosted installs without Supabase configuration open directly in local-only mode, so skip the sign-in step. The canvas is free; real model generations are not. Connect a Cheap.dev API token or compatible A2E.ai API access; the selected provider handles billing. This guide covers account setup when enabled, connecting an API, building a graph, and running it.

## 1. Sign in (hosted or Supabase-enabled installs only)

On a deployment with Supabase configured, choose **Sign in** and use its configured Google or email option. After authentication, you will be returned to the canvas. On a self-hosted deployment without Supabase, open `/dashboard` directly—no account is needed and workflows autosave in that browser.

## 2. Choose an API gateway

A2E Flow uses Cheap.dev by default and also supports compatible direct A2E.ai API access.

- **Cheap.dev:** Create or copy a token at [cheap.dev/account/token](https://cheap.dev/account/token), and add funds at [cheap.dev/pricing](https://cheap.dev/pricing) as needed.
- **A2E.ai API:** Choose this if you already have A2E API access and a token. A2E's pricing page lists API access on Pro and Ultra plans, not Free; its account, model access, pricing, and billing are managed by A2E.ai.

## 3. Connect your token to A2E Flow

1. Open the app and click the **API token** button in the top bar.
2. Choose **Cheap.dev** or **A2E.ai API**, then paste the token issued by that provider.
3. Press **Test** — a green result means the token was accepted — then **Save**.

Multiple named profiles can be stored in this browser, scoped separately to their API origins, and assigned to individual model nodes. Keys are sent directly to the selected provider, not to the A2E Flow app server. Cheap.dev requests may show live USD estimates. Direct A2E.ai requests show credit estimates only for exact variants mapped to A2E’s published pricing; unsupported variants stay unpriced. On a named profile, you can optionally enter your own USD-per-credit rate to show an approximate equivalent alongside credits; it is not an official provider quote. Local JSON backup contains plaintext device-saved keys; optional account backup encrypts profiles in-browser and requires the `credential_vault` table. Check the selected provider's current pricing before generating.

## 3. Meet the canvas

Everything is a **node**, and nodes are connected by **wires**:

| Node | What it does |
|---|---|
| **Prompt** | Text input — wire it into any prompt port |
| **Image / Video / Audio set** | Upload or link reference media |
| **Model nodes** (A2E Image, Text to Speech, Talking Video, Face Swap, Suno Music, AI Upscale, …) | The AI tools — each has its own inputs and options |
| **Prompt Parser** | Paste many prompts → runs each as a separate output (batching) |
| **Preview** | Collect and compare results in one place |
| **Note / Group frame** | Organize your canvas; frames also define what a run covers |

Drag a node from the left panel onto the canvas (or click to add). Drag from
an output dot to an input dot to wire two nodes together.

## 4. Build your first workflow

A minimal example — text to image:

1. Add a **Prompt** node and type your idea.
2. Add an **A2E Image** model node. Wire **Prompt → prompt**.
3. Optionally wire reference images (an **Image set**) into the model.
4. Add a **Preview** node and wire the model's output into it.

Each model shows a live **counter** of your prompt against that model's limit
(e.g. Z-Image allows 2,500 characters) — the numbers tell you exactly what
will be sent.

## 5. Run it

1. Press **Run**. Choose the scope: one group (frame), several groups, or the
   whole workflow — the run panel shows what will run and how many outputs to
   expect *before* anything is spent.
2. Watch the nodes work. You can **Stop** at any time.
3. Results appear on the model/Preview nodes and in the **Downloads** panel.

Frames are how you batch: put a set of nodes in a frame, and you can run just
that part — or chain frames for multi-stage pipelines (e.g. generate image →
talking video → upscale).

## Troubleshooting

| Symptom | Fix |
|---|---|
| Red "unauthorized" / test fails | Check that the token belongs to the gateway selected in API token settings, then copy it again from that provider |
| API host changed | Choose Cheap.dev or A2E.ai API in the API token dialog; custom API hosts require explicit trust acknowledgement |
| A prompt's counter is red / over | Trim the text — the model's limit is shown next to the counter |
| Nothing runs | Make sure the nodes are wired (Prompt → model) and inside the run scope you picked |

That's the whole loop: **API token → nodes → wires → run → results.** Welcome to A2E Flow.
