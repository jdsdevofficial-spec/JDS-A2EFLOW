import { describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TEMPLATES } from "../src/lib/templates";
import { DEMO_PRESETS, presetFromSearch } from "../src/lib/demo-presets";
import { isTransparentShowcaseImage, MODEL_IMAGE_SHOWCASE } from "../src/components/Landing/model-image-showcase-data";

// next/image requires Next's runtime config context, which vitest does not
// provide — render a plain <img> carrying the same visible attributes.
vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) =>
    createElement("img", {
      src: String(props.src ?? ""),
      alt: String(props.alt ?? ""),
      className: props.className,
    }),
}));

/**
 * Editorial review — claims reconciliation (W1).
 *
 * The landing and the guide must state numbers and access levels the product
 * can prove: the template count comes from the catalog (never a hardcoded
 * "five"), the six curated templates are labelled featured rather than
 * presented as the whole set, access is described in its three real levels
 * (demo / free account / separately billed API usage), and the hero leads
 * with a task a visitor can picture — linked straight to that setup.
 */

const starterCount = TEMPLATES.filter((t) => t.id !== "blank").length;

describe("the eight-step manual reconciles with the catalog", () => {
  it("states the catalog's template count and how unpriced requests surface", async () => {
    const { HowItWorks } = await import("../src/components/Landing/HowItWorks");
    const html = renderToStaticMarkup(createElement(HowItWorks));
    expect(html).toContain(`${starterCount} starter graphs`);
    expect(html).not.toContain("Five starter graphs");
    // A partial sum must never masquerade as the whole bill: unpriced nodes
    // are called out separately in the run panel.
    expect(html).toContain("counts it separately");
  });
});

describe("the landing reconciles claims, hero, and section order", () => {
  it("leads with the compare setup, links straight to it, and states the three access levels", async () => {
    const { default: Home } = await import("../src/app/page");
    const html = renderToStaticMarkup(await Home());

    // The simplified hero explains the product plainly and keeps the comparison demo one click away.
    expect(html).toContain("A creative pipeline, not another prompt box.");
    expect(html).toContain("Connect prompts, images, video and audio models on one visual canvas.");
    expect(html).toContain("Try the demo");
    // The CTA depends on whether Supabase auth is configured in this environment.
    expect(html).toMatch(/Create your free account|Open your studio/);
    expect(html).toContain('href="/demo?setup=compare-samples"');
    expect(html).toContain("Cheap.dev or your connected A2E.ai API account");
    expect(html).toContain("A2E uses published credits for exact supported requests");
    expect(html).not.toContain("Build AI video workflows like LEGO");

    // Access and billing are separated into clear, accurate steps.
    expect(html).toContain("Start for free");
    expect(html).toContain("Bring your API access");
    expect(html).toContain("Real generation charges are billed by the selected provider");
    expect(html).toContain("Cheap.dev uses live USD catalog matches");
    expect(html).toContain("unmatched requests remain unpriced rather than guessed");
    expect(html).not.toContain("no paid plan or access gate");

    // Curated cards are backed by real templates and resolvable demo setups.
    expect(html).toContain("These six editable recipes come from the template registry");
    const recipeIds = ["t2i2v", "compare", "seedance-multiref", "presenter", "edit-chain", "a2e-chain"];
    expect(recipeIds).toHaveLength(6);
    for (const id of recipeIds) expect(TEMPLATES.some((template) => template.id === id)).toBe(true);
    for (const presetId of ["text-image-video-sample", "compare-samples", "multiref-samples", "presenter-sample", "edit-chain-sample", "a2e-chain-actual"]) {
      expect(DEMO_PRESETS.some((preset) => preset.id === presetId)).toBe(true);
      expect(html).toContain(`href="/demo?setup=${presetId}"`);
    }

    // The four major benefit groups replace the old seven-card text wall.
    expect(html).toContain("Connected creative workflows");
    expect(html).toContain("Compare models side by side");
    expect(html).toContain("See available costs before a run");
    expect(html).toContain("Keep runs and results together");
    expect(html).not.toContain("Run one node, a branch, or everything");
    expect(html).toContain('id="drive-showcases"');
    expect(html).toContain("53 samples from the supplied Drive folders");
    expect(html).toContain("Showing 53");
    expect(html).toContain('id="why-a2eflow"');
    expect(html).not.toContain('id="providers"');
    expect(html).not.toContain('id="capabilities"');
    expect(html).toContain('id="results"');
    expect(html).toContain('id="models"');
  });
});

describe("the output gallery uses real local samples with clear labels", () => {
  it("points at the checked-in generated files and discloses the missing audio sample", async () => {
    const { ResultsGallery } = await import("../src/components/Landing/ResultsGallery");
    const html = renderToStaticMarkup(createElement(ResultsGallery));
    const files = [
      "/showcase/a2e-image-v3-output.jpg",
      "/showcase/happywan-output.mp4",
      "/showcase/pixverse-v7-showcase.mp4",
      "/showcase/kling-4-5-showcase.mp4",
      "/showcase/seedance-2-6-showcase.mp4",
      "/showcase/a2e-video-v2-output.mp4",
      "/showcase/ai-upscale-v2-output.mp4",
    ];
    for (const file of files) {
      expect(existsSync(join(process.cwd(), "public", file.slice(1)))).toBe(true);
      expect(html).toContain(file);
    }
    expect(html).toContain("Actual model-generated clip");
    expect(html).toContain("does not currently include a standalone audio output sample");
    expect(html).toContain("The sample canvas does not run models or claim a measured winner");
  });

  it("includes every supplied Drive image as an optimized local gallery asset", () => {
    expect(MODEL_IMAGE_SHOWCASE).toHaveLength(53);
    expect(new Set(MODEL_IMAGE_SHOWCASE.map((item) => item.modelId))).toEqual(new Set(["flux", "gpt-image", "grok-image", "nano-banana", "seedream"]));
    for (const item of MODEL_IMAGE_SHOWCASE) {
      expect(existsSync(join(process.cwd(), "public", item.src.slice(1)))).toBe(true);
      expect(item.alt).toContain(item.model);
    }
  });

  it("renders all Drive image samples with model filters and a collapse control", async () => {
    const { ModelImageGallery } = await import("../src/components/Landing/ModelImageGallery");
    const html = renderToStaticMarkup(createElement(ModelImageGallery));
    expect(html).toContain("Showing 53");
    expect(html).toContain("Show fewer images");
    expect(html).toContain('aria-label="Filter image samples by model"');
    expect(html).toContain("FLUX 3 · car color edit");
    expect(html).toContain(">FLUX 3</span>");
    expect(html).not.toContain("Blue car · Sample 01");
    expect(html).not.toContain("Orange car · Sample 02");
    expect(html).toContain('aria-label="Compare FLUX 3 blue and orange car edits"');
    expect(html).toContain("Nano Banana · component edits");
    expect(html).toContain('aria-label="Compare Nano Banana component edit samples"');
    expect(html).toContain("Nano Banana · 4-view product turn");
    // The stacked carousel server-renders only the active card and its two neighbors.
    // Transparent samples appear when the carousel reaches them, not in its initial window.
    expect(html).not.toContain("Transparent background");
    expect(html.match(/background-image:conic-gradient/g)).toBeNull();
    expect(MODEL_IMAGE_SHOWCASE.filter(isTransparentShowcaseImage).map((image) => image.id)).toEqual(["seedream-05", "seedream-07"]);
    expect(html).not.toContain(">Sample 01</span>");
    expect(html).not.toContain(">Sample 02</span>");
    for (const model of ["FLUX 3", "GPT Image 2.6 Flare", "Grok Imagine Image", "Nano Banana 2", "Seedream 5.5"]) {
      expect(html).toContain(model);
    }
    // Three carousel cards are rendered initially, plus the separate featured turn-view sample.
    expect(html.match(/alt="Sample \d{2} from the [^"]+ showcase folder(?:, transparent background)?"/g)).toHaveLength(4);
  });
});

describe("the demo honors ?setup= deep links", () => {
  it("resolves each featured recipe deep link and ignores unknown or missing ids", () => {
    for (const id of ["text-image-video-sample", "compare-samples", "multiref-samples", "presenter-sample", "edit-chain-sample", "a2e-chain-actual"]) {
      expect(presetFromSearch(`?setup=${id}`)?.id).toBe(id);
    }
    expect(presetFromSearch("?setup=nope")).toBeNull();
    expect(presetFromSearch("")).toBeNull();
  });
});
