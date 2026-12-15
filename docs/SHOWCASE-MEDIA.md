# Showcase media — upload map

Replace the five placeholder files in `public/showcase/` with **real outputs**.
Upload on branch `arena/21a95c24-a2eflow`, folder `public/showcase/`, exact
file names (case-sensitive), overwrite in place.

| File name | Content | Used in |
|---|---|---|
| `sample-1.jpg` | Real image output | Landing results feature + 3D reel "result 1", demo preset **One image → three video models** (first frame) |
| `sample-2.jpg` | Real image output | 3D reel "result 2", demo preset **Multi-reference** (reference image) |
| `sample-3.jpg` | Real image output | 3D reel "result 3" + landing results thumbnail |
| `sample-4.jpg` | Real portrait output | 3D reel "result 4", demo preset **Talking presenter** (portrait) |
| `sample-clip.mp4` | Real video output (H.264, < 10 MB) | Demo preset **Multi-reference** (reference video node) |

Specs: images saved as `.jpg` (convert PNG first). Video must be a real `.mp4`.

## Actual A2E model outputs — the A2E chain template

These three are **not samples**: they are real outputs you generated with these
models. The **A2E chain · actual model outputs** setup on `/demo` lands them
when its nodes run, and every surface labels them **"Actual A2E model output"**
(never "sample" or "illustrative"). Run the
template **A2E chain · image → video → 4K upscale** (the workflow with the
obsidian-city scene) and upload each stage's output here.

| File name | Content | Produced by |
|---|---|---|
| `a2e-image-v3-output.jpg` | The generated scene frame | A2E Image v3 |
| `a2e-video-v2-output.mp4` | The 8s animation of that frame (H.264, < 10 MB) | A2E Video v2 |
| `ai-upscale-v2-output.mp4` | The 4K upscale of that clip (3840×2160, 8s, 42 MB) | AI Upscale V2 |

## Actual HappyWan model output — the HappyWan showcase modal

The **HappyWan** showcase modal (library ▸ HappyWan ▸ **Showcase** pill, and the
once-per-browser "just dropped" announcement) plays this real output. Every
surface labels it **"Actual HappyWan model output"** (never "sample" or
"illustrative"). The modal renders no video block if the showcase asset is missing or fails to load.

| File name | Content | Produced by |
|---|---|---|
| `happywan-output.mp4` | **Uploaded** — 15.04s 1920×1080 mp4, 44.3 MB (ftypisom) | HappyWan (the exact model) |

Uploaded so far: `ai-upscale-v2-output.mp4` ✓ (from the owner's account),
`a2e-image-v3-output.jpg` ✓ and `a2e-video-v2-output.mp4` ✓ (committed directly)
— **all three are in place**, so the demo setup's runs show the actual outputs.

After uploading, report the producing model per file (e.g. `sample-1 = A2E Image v3`)
so the results tray can be relabeled from "sample output · illustrative" to the
real model names. If `sample-clip.mp4` is replaced with your own output, the
Big Buck Bunny CC-BY credit in `src/lib/demo-presets.ts` can be removed.

## Hero canvas proof — `public/showcase/canvas-hero.mp4` (or `.png`)

The landing has a slot for one real product clip/screenshot (`src/components/HeroShot.tsx`,
shown in the "See how it works" section). It prefers a looping muted video at
`public/showcase/canvas-hero.mp4`, falls back to `public/showcase/canvas-hero.png`,
and hides itself until one of those files exists (no broken image).

**Status:** filled — `canvas-hero.png` is the owner's own workflow screenshot
(the obsidian-city chain with real outputs). Replace it with a `/demo` capture
or add `canvas-hero.mp4` (the clip wins whenever both exist) whenever a better
proof shot is ready.

Capture: open `/demo`, load a setup, wire one node into another, run it — then
record (or screenshot) the browser window so the canvas, the cost panel and the
results shelf are all visible. A 10–15 second silent loop is ideal for the video;
PNG/JPG ~1600px wide for the still, dark UI as-is.
