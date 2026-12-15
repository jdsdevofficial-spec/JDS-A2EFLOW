/**
 * Cheap.dev-compatible prompt enhancement, wired into the canvas.
 *
 * The call uses the compatible `POST /v1/common/prompt_extension` operation ("Extend a
 * text prompt for any generation model") — prompt-only, works for every model
 * family on the canvas, and performs no generation, creates no task and charges
 * nothing. Request: `prompt` (required), optional `type` ("video" | "image" —
 * passed when the target model's kind is known, steering the rewrite toward
 * video or image phrasing), plus `lang`, `template`, `shot_count`,
 * `with_audio` if we ever need them. The documented response is
 * `{code: 0, data: {prompt, prompt_localized}}` — `data.prompt` is the English
 * generation prompt and the one we write back. `extractEnhanced` prefers that
 * field and stays tolerant of other shapes, since A2E may add fields freely.
 *
 * Why not `/v1/userImage2Video/prompt_extension`? That sibling is bound to an
 * image-to-video job: it requires `reference_id`, `image_url`, `end_image_url`
 * and `negative_prompt` alongside the prompt and 400s otherwise — which is
 * exactly why Enhance used to fail with "Enhance failed: Bad Request".
 *
 * Gating mirrors the rest of the product: a Cheap.dev token is required (the enhancer is a
 * live API call made with the user's own token), and /demo never calls it — the
 * demo makes zero live API calls. Write-backs go through updateData/updateParams, so
 * Ctrl+Z restores the previous prompt.
 */
import { a2e, A2EError } from "./api";
import { useStore } from "./store";
import { getDef } from "./registry";
import { isDemoRoute } from "./demoMode";

/** Candidate keys for the enhanced text, strongest first. */
const PROMPT_KEYS = ["prompt", "prompt_localized", "extended_prompt", "enhanced_prompt", "extend_prompt", "extended", "enhanced", "new_prompt", "result_prompt", "result", "text", "output_prompt", "output"];

/** Tolerant extraction — see the module docstring. Returns null when nothing looks like a prompt. */
export function extractEnhanced(json: any): string | null {
  if (!json) return null;
  if (typeof json === "string") return json.trim() || null;
  const data = json.data ?? json;
  if (typeof data === "string") return data.trim() || null;
  if (data && typeof data === "object") {
    for (const k of PROMPT_KEYS) {
      const v = data[k];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
  }
  return null;
}

/** Ask the compatible prompt-enhancement endpoint to rewrite one prompt. Returns the text. */
export async function enhanceText(text: string, type?: "video" | "image"): Promise<string> {
  const json = await a2e("/v1/common/prompt_extension", { body: { prompt: text, ...(type ? { type } : {}) } });
  const out = extractEnhanced(json);
  if (!out) throw new A2EError("Cheap.dev returned no enhanced prompt — try again or edit manually.", 0);
  return out;
}

const busy = new Set<string>();

/**
 * True only for a model's *positive* prompt field ("prompt", "input.prompt", …).
 * Negative prompts and scripts get no Enhance button — the enhancer rewrites
 * what you want to see, not what you want to avoid.
 */
export const isPositivePromptKey = (key?: string) => !!key && key.split(".").pop() === "prompt";

async function runEnhance(id: string, current: string, apply: (text: string) => void, type?: "video" | "image"): Promise<void> {
  const S = useStore.getState();
  if (isDemoRoute()) {
    S.toast("Enhance is a live Cheap.dev API call — it runs on your own canvas, not in the demo.", "info");
    return;
  }
  if (!current.trim()) {
    S.toast("Write a prompt first — Enhance improves what is in the box.", "info");
    return;
  }
  if (!S.apiKeySet) {
    S.set({ modal: "key" });
    return;
  }
  if (busy.has(id)) return;
  busy.add(id);
  try {
    const better = await enhanceText(current, type);
    apply(better);
    useStore.getState().toast("Prompt enhanced — Ctrl+Z restores yours.", "ok");
  } catch (e: any) {
    useStore.getState().toast(`Enhance failed: ${e?.message ?? String(e)}`, "err");
  } finally {
    busy.delete(id);
  }
}

/** Enhance a prompt node's own text (data.text). Batch markers in the box are passed through as-is. */
export async function enhancePromptNode(id: string): Promise<void> {
  const node = useStore.getState().nodes.find((n) => n.id === id);
  await runEnhance(id, String(node?.data?.text ?? ""), (t) => useStore.getState().updateData(id, { text: t }, `enhance:${id}`));
}

/** Enhance a model node's inline positive-prompt port (data.params[key]). */
export async function enhanceModelPrompt(id: string, key: string): Promise<void> {
  const node = useStore.getState().nodes.find((n) => n.id === id);
  const kind = getDef(node?.data?.modelId)?.kind;
  const type = kind === "image" || kind === "video" ? kind : undefined;
  await runEnhance(id, String(node?.data?.params?.[key] ?? ""), (t) => useStore.getState().updateParams(id, { [key]: t }), type);
}
