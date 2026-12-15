# Getting started with A2E Flow

The hosted A2E Flow deployment uses an account for the main canvas; the simulated `/demo` is public. Self-hosted installs without Supabase configuration open directly in local-only mode, so skip the sign-in step. The canvas is free; real model generations are not. Bring a Cheap.dev API token, and Cheap.dev bills usage against your balance. This guide covers account setup when enabled, connecting the API, building a graph, and running it.

## 1. Sign in (hosted or Supabase-enabled installs only)

On a deployment with Supabase configured, choose **Sign in** and use its configured Google or email option. After authentication, you will be returned to the canvas. On a self-hosted deployment without Supabase, open `/dashboard` directly—no account is needed and workflows autosave in that browser.

## 2. Get your Cheap.dev API token (~1 minute)

1. Open **https://cheap.dev/account/token** and sign in or create a Cheap.dev account.
2. Create (or copy) an API token — it starts with `sk_`.
3. Add funds to your prepaid USD balance as needed at **https://cheap.dev/pricing**.

This token authenticates the app with Cheap.dev's AI media API gateway.

## 3. Connect it to A2E Flow

1. Open the app. Add your key from the **key button in the top bar** (reopen it any time from the same button).
2. Paste your `sk_…` token. The API host is already set to `https://cheap.dev`.
3. Press **Test** — a green result means the token was accepted — then **Save**.

Your token is stored only in this browser's localStorage and sent only to `cheap.dev`. It is never sent to A2E Flow's app server.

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
| Red "unauthorized" / test fails | Re-copy the token from **cheap.dev/account/token** — it must start with `sk_` |
| API host changed | Reset it to `https://cheap.dev` in the API token dialog |
| A prompt's counter is red / over | Trim the text — the model's limit is shown next to the counter |
| Nothing runs | Make sure the nodes are wired (Prompt → model) and inside the run scope you picked |

That's the whole loop: **Cheap.dev token → nodes → wires → run → results.** Welcome to A2E Flow.
