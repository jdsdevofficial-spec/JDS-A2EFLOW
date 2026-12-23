import { isDemoRoute } from "./demoMode";
import { auth, guessType, uploadFile } from "./api";
import { makeNode, uid, useStore } from "./store";
import type { Media } from "./types";

export interface MediaItem { id: string; url: string; name?: string; status?: "uploading" | "error"; preview?: string; error?: string }

const patchItem = (nodeId: string, itemId: string, patch: Partial<MediaItem>) =>
  useStore.setState((s) => ({
    nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, items: (n.data.items as MediaItem[]).map((i) => (i.id === itemId ? { ...i, ...patch } : i)) } } : n)),
  }));

/**
 * Drag a finished file out of History and into a media node.
 *
 * History items are already-hosted URLs, so nothing is uploaded — the URL is dropped straight
 * into the node, exactly as if it had been pasted. A plain text drag is also accepted, which
 * means dragging an image out of another browser tab works too.
 */
export const HISTORY_MIME = "application/a2e-history";
export const HISTORY_JSON_MIME = "application/json";

export interface HistoryDrag {
  url: string;
  type: Media;
  name?: string;
}

export function setHistoryDrag(e: React.DragEvent, item: HistoryDrag) {
  const payload = JSON.stringify({ url: item.url, type: item.type, name: item.name });
  e.dataTransfer.setData(HISTORY_MIME, payload);
  // Some browsers ignore unknown MIME types on drop; text/plain is the universal fallback.
  e.dataTransfer.setData("text/plain", item.url);
  e.dataTransfer.effectAllowed = "copy";
}

/** Read a history drag out of a drop event, if there is one. */
export function readHistoryDrag(e: React.DragEvent): HistoryDrag | null {
  for (const mime of [HISTORY_MIME, HISTORY_JSON_MIME]) {
    const raw = e.dataTransfer.getData(mime);
    if (!raw) continue;
    try {
      const v = JSON.parse(raw);
      if (v && typeof v.url === "string" && /^https?:\/\//i.test(v.url)) {
        return { url: v.url, type: v.type, name: v.name };
      }
    } catch {
      /* not ours — fall through to the plain-text case */
    }
  }
  return null;
}

/** URL + media type the drop carries, for any drop a media node should accept. */
export function readDroppedUrl(e: React.DragEvent): HistoryDrag | null {
  const history = readHistoryDrag(e);
  if (history) return history;
  const text = e.dataTransfer.getData("text/plain").trim();
  if (/^https?:\/\//i.test(text)) return { url: text, type: guessType(text), name: text.split("/").pop()?.split("?")[0] };
  return null;
}

/** True when the drag carries something a node can take (not a desktop file). */
export const hasDroppedUrl = (e: React.DragEvent): boolean =>
  e.dataTransfer.types.includes(HISTORY_MIME) ||
  e.dataTransfer.types.includes("text/plain") ||
  e.dataTransfer.types.includes(HISTORY_JSON_MIME);

export function addUrls(nodeId: string, raw: string) {
  const urls = raw.split(/\s+/).map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u));
  if (!urls.length) return false;
  const n = useStore.getState().nodes.find((x) => x.id === nodeId);
  if (!n) return false;
  useStore.getState().updateData(nodeId, { items: [...(n.data.items ?? []), ...urls.map((url) => ({ id: uid(), url, name: url.split("/").pop()?.split("?")[0] }))] }, `items:${nodeId}`);
  return true;
}

/**
 * Media/input nodes are provider-neutral: they do not own a generation API profile.
 * Uploading a local file only needs the workspace's default API token to obtain a
 * storage presigned URL. Per-model profiles remain isolated to actual model nodes.
 */
export function mediaUploadCredential(_nodeData?: Record<string, any>) {
  return auth.apiKey ? { apiKey: auth.apiKey, baseUrl: auth.baseUrl } : null;
}

export async function addFiles(nodeId: string, files: File[]) {
  const S = useStore.getState();
  if (isDemoRoute()) { S.toast("Uploads are disabled in the demo — the sample media is already on the nodes.", "info"); return; }
  const n = S.nodes.find((x) => x.id === nodeId);
  if (!n) return;
  const credential = mediaUploadCredential(n.data);
  if (!credential?.apiKey) {
    if (n.data.apiKeyProfileId) S.toast("The API key profile assigned to this media node is missing. Choose a valid profile or clear the assignment.", "err");
    else { S.set({ modal: "key" }); S.toast("Add an API key before uploading media.", "info"); }
    return;
  }
  const media: Media = n.data.media;
  const validFiles = files.filter((file) => {
    const detected = file.type.startsWith("image/") ? "image" : file.type.startsWith("video/") ? "video" : file.type.startsWith("audio/") ? "audio" : guessType(file.name);
    if (detected === media) return true;
    S.toast(`“${file.name}” is not a ${media} file and was not uploaded.`, "err");
    return false;
  });
  if (!validFiles.length) return;
  const items: MediaItem[] = validFiles.map((f) => ({ id: uid(), url: "", name: f.name, status: "uploading", preview: URL.createObjectURL(f) }));
  S.updateData(nodeId, { items: [...(n.data.items ?? []), ...items] }, `items:${nodeId}`);
  await Promise.all(validFiles.map(async (f, i) => {
    try {
      const url = await uploadFile(f, undefined, credential);
      patchItem(nodeId, items[i].id, { url, status: undefined });
    } catch (e: any) {
      const message = e?.message ?? "Upload failed";
      patchItem(nodeId, items[i].id, { status: "error", error: message });
      useStore.getState().toast(message, "err");
    } finally {
      URL.revokeObjectURL(items[i].preview!);
    }
  }));
}

export function addFilesAsNodes(files: File[], at: { x: number; y: number }) {
  const S = useStore.getState();
  const groups: Record<string, File[]> = {};
  files.forEach((f) => {
    const t = f.type.startsWith("video") ? "video" : f.type.startsWith("audio") ? "audio" : f.type.startsWith("image") ? "image" : guessType(f.name);
    (groups[t] ??= []).push(f);
  });
  let i = 0;
  for (const [t, fs] of Object.entries(groups)) {
    const node = makeNode("media", { x: at.x + i * 40, y: at.y + i * 40 }, { media: t as Media });
    S.addNode(node);
    void addFiles(node.id, fs);
    i++;
  }
}
