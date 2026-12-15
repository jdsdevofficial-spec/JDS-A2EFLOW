/**
 * Duration choices exposed by video model controls.
 *
 * These are input constraints from the compatible model APIs, not a price sheet. User-facing
 * estimates and catalog prices come exclusively from Cheap.dev's live USD catalog.
 */
export const DURATIONS: Record<string, number[]> = {
  "kling-4.0": [3, 5, 10, 15, 20, 25, 30],
  "kling-4.0-flash": [3, 5, 10, 15, 20],
  "kling-3.0": [5, 10, 15],
  "kling-2.6": [5, 10],
  "seedance-2.0": [5, 10, 15],
  "seedance-2.5": [5, 10, 15, 20, 25, 30],
  "seedance-2.5-flash": [5, 10, 15, 20, 25, 30],
  "minimax-h3": [5, 10, 15],
  "happyhorse": [5, 10, 15],
  "hailuo-2.3": [6, 10],
  "veo-3.1": [8],
  "wan-3.0": [5, 10, 15, 20, 25, 30],
  "wan-2.7": [5, 10, 15],
  "wan-2.6": [5, 10, 15],
  "wan-spicy": [5, 8, 10, 15],
};

/** Duration choices for a node, capped by the mode/model maximum. */
export const durationsFor = (modelId: string, max: number): number[] =>
  (DURATIONS[modelId] ?? []).filter((duration) => duration <= max);
