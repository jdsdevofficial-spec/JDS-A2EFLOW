# A2E.ai API credit estimates

A2E Flow keeps A2E.ai pricing separate from Cheap.dev's USD catalog. Direct A2E estimates are in **A2E credits**. For a named API key profile, users may optionally enter their own USD-per-credit rate; the UI then shows an approximate USD equivalent alongside the credit estimate. This conversion is user-supplied (for example, credit-pack cost divided by purchased credits), not an official A2E exchange rate or bill, and it is not included in the USD run-budget guard. Leave the rate blank to show credits only. The rates below are transcribed from [A2E's pricing page](https://video.a2e.ai/pricing) as provided for this integration. The page lists API access on Pro and Ultra plans; confirm the live page and account billing before running work.

## Exact rate mappings currently priced

Only request variants with a direct model/rate/dimension match are estimated. Unknown models, modes, dimensions, reference billing, and unsupported plan-specific options remain unpriced.

- **A2E Image:** A2E v1/v2 — 1K 10, 1080P 10, 2K 25 credits/image. Z-Image — 8/image. A2E v3 is deliberately not mapped to the generic A2E Image row.
- **Seedream:** 4.5/5.0 — 25/image; 5.5 — 1K/1.5K 12 or 2K 20, plus 4/reference image; 5.0 Pro — 1K 12 or 2K 25, first reference included then 1 per additional reference.
- **Nano Banana:** base 8/image; Pro — 1K/2K 45, 4K 60; 3 — 1K 10, 2K 15, 4K 25, 8K 45. Layer decomposition uses the selected layer count, including background, at the corresponding Nano Banana 3 per-layer rate. Other Nano Banana variants remain unpriced.
- **GPT Image:** 1.5 medium/high 20/55; 2 and 2.5 Flare/Sunburst — 1K/2K/4K 20/25/45; 2.6 Flare/Sunburst — 20/40/67 plus 6 per reference; 2.6 Economy — 1K 13. For 2.x, the A2E page notes these values are a 1:1, medium, PNG estimate; other qualities/formats remain unpriced here.
- **Qwen Image:** 2.0 12; 2.0 Pro 28; 3.0 15; 3.0 Pro — 1K 20, 2K 35 credits/image.
- **Flux 2 Pro:** 1K 13, 2K 18 credits/image. Flux 3 Klein is not listed and stays unpriced.
- **Wan 2.7 Image:** Image 10, Pro 40 credits/image.
- **Kling Image:** 3.0 10/image; 4.0 — 2K 30, 4K 45, 8K 80 plus 2/reference; webpage long image 1K 275/2K 300; ecommerce long image — 1K short/medium/long 120/235/390, 2K 140/275/430.
- **A2E Video:** image-to-video only — v1 6 credits/s, v2 8 credits/s. Reference, text, extend, first+last frame, and Flash modes are not inferred from this row.
- **Wan video:** 2.5/2.6 — 480P 15, 720P 30, 1080P 38 credits/s; 2.7 — 720P 30, 1080P 45; 3.0 Standard — 480P/720P/1080P 13/25/50, Prime 21/42/84; Spicy 2.7 — 720P 50/1080P 75, Spicy 2.2 — 480P 10/720P 20. Wan reference-video and edit/extend modes without an explicit matching rule remain unpriced.
- **HappyWan:** 480P/720P/1080P 25/50/100 credits/s for requests without reference video/audio. **HappyHorse:** 480P/720P/1080P 25/45/55 credits/s; video edit is twice the measured input duration at the selected rate.
- **MiniMax H3:** 768P 40, 2K 65 credits/s. **Grok Imagine Video:** 40 credits/s.
- **Seedance:** 2.0 Standard 480P/720P/1080P/4K 40/80/185/380 credits/s; Fast 480P/720P 15/30; Mini 8/15. 2.5 50/115/280/460. 2.6 720P/1080P/4K 130/315/510. Video-reference rates require measured input duration and stay unpriced in this initial mapping; Seedance 2.5 Flash has no explicit row in the supplied data and stays unpriced.
- **Kling Video:** 2.6 Standard/Pro 20/35 credits/s (Pro with sound 75); motion control Standard/Pro 40/55. 3.0 Standard/Pro 27/35 (Pro sound ×1.5); motion control Standard/Pro 41/55. Other tiers stay unpriced.

The quote engine uses exact model/request conditions and does not use Cheap.dev's catalog for A2E. A2E requests without an exact published-rate match are not submitted; a task must have a price estimate before it can run through A2E. Cheap.dev's separate unknown-rate confirmation behavior is unchanged. A completed task's reported charge is shown separately from its estimate. If the A2E pricing page changes, update the mapping and its tests before displaying the new rate. API endpoint compatibility is separate from price-table presence and is not established merely by an estimate.
