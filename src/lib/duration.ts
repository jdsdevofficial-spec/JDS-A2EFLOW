/**
 * Which control holds the duration the node will actually send.
 *
 * A node can carry several duration controls at once — A2E Video has `video_time` for its
 * image modes and `video_time_sel` for text-to-video / reference, `video_time_ext` for
 * extend — and hidden controls keep their stale values from earlier modes. Reading "the
 * first key that exists" quotes and sends the hidden control's setting: the image-mode
 * slider's 20 s rode into the text-mode request while the select showed 10 s. The control
 * that is ON SCREEN for the current mode is the one the request must carry.
 */

export type DurationField = { key: string; show?: (p: Record<string, any>) => boolean };

export const DURATION_KEYS = [
  "duration",
  "duration_s",
  "duration_sel",
  "video_time",
  "video_time_sel",
  "video_time_ext",
  "video_length",
];

/** The on-screen duration control for the current mode, if any. */
export function durationKey(
  fields: DurationField[] | undefined,
  params: Record<string, any>,
): string | undefined {
  if (fields) {
    const shown = fields.find((f) => DURATION_KEYS.includes(f.key) && (!f.show || f.show(params)));
    if (shown && params[shown.key] != null && params[shown.key] !== "") return shown.key;
  }
  return DURATION_KEYS.find((k) => params[k] != null && params[k] !== "");
}

/** The duration the request will carry, in seconds. */
export function durationValue(params: Record<string, any>, fields?: DurationField[]): number {
  const k = durationKey(fields, params);
  return k ? Number(params[k]) || 0 : 0;
}
