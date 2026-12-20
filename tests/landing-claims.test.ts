import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TEMPLATES } from "../src/lib/templates";
import { presetFromSearch } from "../src/lib/demo-presets";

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

    // Current hero offers a direct path to the comparison demo and explains the two API options.
    expect(html).toContain("Make your next idea");
    expect(html).toContain("Try the interactive demo");
    expect(html).toContain('href="/demo?setup=compare-samples"');
    expect(html).toContain("Cheap.dev or your connected A2E.ai API account");
    expect(html).toContain("direct A2E.ai requests use published credits only for exact supported variants");
    expect(html).not.toContain("Build AI video workflows like LEGO");

    // Access: three real levels, no "no access gate" claim sitting next to sign-in.
    expect(html).toContain("Demo without login.");
    expect(html).toContain("API usage is billed separately");
    expect(html).not.toContain("no paid plan or access gate");

    // The six curated templates are featured, the full set is the catalog's.
    expect(html).toContain("Six featured templates");
    expect(html).toContain(`all ${starterCount}.`);

    // The eight-step manual sits BELOW the examples (templates section).
    expect(html.indexOf('id="templates"')).toBeLessThan(html.indexOf('id="how"'));
    expect(html.indexOf('id="how"')).toBeGreaterThan(0);

    // Feature visual math follows the curated list instead of a stale "+2".
    expect(html).toContain("+ 3 more");
    expect(html).not.toContain("+ 2 more");
  });
});

describe("the demo honors ?setup= deep links", () => {
  it("resolves the landing's compare CTA and ignores unknown or missing ids", () => {
    expect(presetFromSearch("?setup=compare-samples")?.id).toBe("compare-samples");
    expect(presetFromSearch("?setup=nope")).toBeNull();
    expect(presetFromSearch("")).toBeNull();
  });
});
