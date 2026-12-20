import { useEffect, useMemo, useRef, useState } from "react";
import { CloudDownload, Download, Film, Image as ImageIcon, Link2, Loader2, Maximize2, Music, Package, Trash2, X } from "lucide-react";
import { useStore } from "../lib/store";
import { getDef } from "../lib/registry";
import { downloadUrl, mediaFileExtension } from "./MediaView";
import { Btn, IconBtn, Modal, cx } from "./ui";
import type { Media, Result } from "../lib/types";
import { historyFailures, type HistoryItem } from "../lib/history";
import {
  HISTORY_FRESH_MS,
  getHistoryCache,
  isHistoryFresh,
  readHiddenDownloads,
  refreshHistory,
  subscribeHistoryCache,
  writeHiddenDownloads,
} from "../lib/historyCache";
import { setHistoryDrag } from "../lib/media";
import { exactModelTierLabel } from "../lib/modelName";

interface Item {
  key: string;
  nodeId: string;
  nodeName: string;
  defId?: string;
  index: number;
  result: Result;
  url: string;
  type: Media;
  local: boolean;
  at?: number;
  /** When the model API reports that a hosted file expires (history rows only). */
  expiresAt?: number;
  /** Days until deletion — present when the record reports a countdown directly. */
  expiresInDays?: number;
  /** The provider says the file is already gone. */
  expired?: boolean;
  /** Cover/poster image supplied with an API history record. */
  cover?: string;
}

const ICON: Record<string, any> = { video: Film, image: ImageIcon, audio: Music };
const TYPE_ORDER: Media[] = ["video", "image", "audio", "text"];
const PRETTY: Record<string, string> = { video: "Videos", image: "Images", audio: "Audio", text: "Text" };

/**
 * When a row was produced, phrased so recency is obvious at a glance: the list is newest-first, and
 * "12 min ago" confirms the ordering where a bare clock time leaves you comparing digits.
 */
function when(at?: number): { short: string; full: string } {
  // A record without a timestamp is rare (the API omits it sometimes); saying
  // "unknown date" made the whole shelf look broken. It is on the shelf now,
  // so "just now" is the honest read.
  if (!at) return { short: "just now", full: "No timestamp on the record — added just now" };
  const d = new Date(at);
  const full = d.toLocaleString();
  const mins = Math.floor((Date.now() - at) / 60_000);
  if (mins < 1) return { short: "just now", full };
  if (mins < 60) return { short: `${mins} min ago`, full };
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return { short: `${hrs} hr ago`, full };
  const days = Math.floor(hrs / 24);
  if (days < 7) return { short: `${days} d ago`, full };
  return { short: d.toLocaleDateString([], { month: "short", day: "numeric" }), full };
}

/**
 * How long the file has left. Always shown when the provider tells us — some model APIs delete results after a
 * few days, and a row that says nothing looks like a file that stays forever. The old version only
 * rendered inside a 3-day window and only from `remainingDays`, so a record that carried an expiry
 * *date* but no day count showed nothing at all.
 */
function expiry(it: { expiresInDays?: number; expiresAt?: number; expired?: boolean }): { text: string; tone: string; full: string } | null {
  if (it.expired) return { text: "expired", tone: "text-danger", full: "The provider reports this file as deleted" };
  const days = it.expiresInDays ?? (it.expiresAt !== undefined ? (it.expiresAt - Date.now()) / 86_400_000 : undefined);
  if (days === undefined || !Number.isFinite(days)) return null;
  const full = it.expiresAt ? `Deleted ${new Date(it.expiresAt).toLocaleString()}` : `Provider reports ${Math.round(days)} days remaining`;
  if (days <= 0) return { text: "expires today", tone: "text-danger", full };
  if (days < 1) return { text: "expires today", tone: "text-warn", full };
  // Under three days is urgent amber (theme-aware contrast via --c-warn); anything longer is quiet.
  const tone = days <= 3 ? "text-warn" : "text-mute";
  const text = days < 2 ? "1 day left" : `${Math.floor(days)} days left`;
  return { text, tone, full };
}

/** Filesystem-safe base name for a download: `<node>_<n>`. */
const baseName = (it: Item) => {
  const node = it.nodeName.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "output";
  const ext = mediaFileExtension(it.url, it.type);
  return `${node}${it.index > 0 ? `-${it.index + 1}` : ""}.${ext}`;
};

/**
 * Every finished media output across the canvas, newest first and grouped by node, each
 * row offering its own download tab. Local (browser-rendered) files are marked because
 * they only live in this tab.
 */
export function DownloadsView({ initialFilter = "all" }: { initialFilter?: "all" | Media } = {}) {
  const nodes = useStore((s) => s.nodes);
  const runtime = useStore((s) => s.runtime);
  const toast = useStore((s) => s.toast);
  const apiKeySet = useStore((s) => s.apiKeySet);
  const [filter, setFilter] = useState<"all" | Media>(initialFilter);
  useEffect(() => setFilter(initialFilter), [initialFilter]);
  const [busy, setBusy] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Record<string, boolean>>(() => readHiddenDownloads());
  const [cache, setCache] = useState(() => getHistoryCache());
  // Keep relative timestamps ("scanned 3 min ago", "expires today") honest while the panel stays open.
  const [, setTick] = useState(0);

  const hist = cache.hist;
  const syncing = cache.syncing;
  const syncErr = cache.error;

  useEffect(() => {
    setCache(getHistoryCache());
    return subscribeHistoryCache(() => setCache(getHistoryCache()));
  }, [apiKeySet]);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const sync = async (force = true, silent = false) => {
    if (!apiKeySet) {
      if (force) useStore.getState().set({ modal: "key" });
      return;
    }
    await refreshHistory({
      force,
      onSuccess: (h) => {
        if (silent) return;
        const ok = h.perFamily.filter((f) => !f.error).length;
        useStore.getState().addLog("History", "info", `Scanned ${ok}/${h.perFamily.length} model families · ${h.items.length} finished result${h.items.length === 1 ? "" : "s"}`);
        if (!h.items.length) useStore.getState().toast("No finished results found on this account", "info");
      },
    });
  };

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    for (const n of nodes) {
      const rt = runtime[n.id];
      if (!rt?.results?.length) continue;
      const def = n.type === "model" ? getDef(n.data?.modelId) : undefined;
      // A custom title wins (the user named it), otherwise the exact model on its own — the family
      // is already implicit in the model name, and repeating it crowded the row at 9px.
      const name = n.data?.title
        ? String(n.data.title)
        : def
          ? exactModelTierLabel(def, (n.data?.params ?? {}) as Record<string, unknown>) ?? def.name
          : n.type === "parser" ? "Prompt Parser" : "Node";
      rt.results.forEach((r, i) => {
        if (!r.url || r.type === "text") return;
        out.push({
          key: `${n.id}:${i}`,
          nodeId: n.id,
          nodeName: name,
          defId: n.data?.modelId,
          index: i,
          result: r,
          url: r.url,
          type: r.type,
          cover: r.cover,
          local: !!r.local,
          at: rt.finishedAt ?? rt.startedAt,
        });
      });
    }
    return out.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  }, [nodes, runtime]);

  // Show cached history immediately on mount; only scan in the background when empty or stale.
  useEffect(() => {
    if (!apiKeySet) return;
    const snap = getHistoryCache();
    if (!snap.hist) {
      void sync(true, false);
    } else if (!isHistoryFresh(snap.hist, HISTORY_FRESH_MS)) {
      void sync(false, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKeySet]);

  /**
   * Once scanned, keep the Downloads list persistent (no periodic polling timer).
   * Only refresh silently when returning to the tab after the 5-minute freshness window —
   * existing rows remain visible and interactive during any background refresh.
   */
  useEffect(() => {
    if (!apiKeySet) return;
    const maybeRefresh = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      const snap = getHistoryCache();
      if (snap.syncing || isHistoryFresh(snap.hist, HISTORY_FRESH_MS)) return;
      void sync(false, true);
    };
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", maybeRefresh);
    if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("focus", maybeRefresh);
    return () => {
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", maybeRefresh);
      if (typeof window !== "undefined" && window.removeEventListener) window.removeEventListener("focus", maybeRefresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKeySet]);

  /** Account history, minus anything already shown from this session (same URL). */
  const histItems = useMemo<Item[]>(() => {
    const known = new Set(items.map((i) => i.url));
    return (hist?.items ?? []).flatMap((h: HistoryItem) => {
      if (known.has(h.url)) return [];
      return [{
        key: `h:${h.family}:${h.id}:${h.url}`,
        nodeId: "",
        nodeName: h.model,
        index: 0,
        result: { type: h.kind, url: h.url } as Result,
        url: h.url,
        type: h.kind,
        local: false,
        at: h.createdAt,
        expiresInDays: h.expiresInDays,
        expiresAt: h.expiresAt,
        expired: h.expired,
        cover: h.cover,
      }];
    });
  }, [hist, items]);

  const all = useMemo(
    () => [...items, ...histItems].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)),
    [items, histItems],
  );

  const shown = all.filter((i) => !hidden[i.key] && (filter === "all" || i.type === filter));
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const i of all) if (!hidden[i.key]) c[i.type] = (c[i.type] ?? 0) + 1;
    return c;
  }, [all, hidden]);
  const filterOptions: ("all" | Media)[] = initialFilter === "video" ? ["video"] : ["all", ...TYPE_ORDER.filter((t) => counts[t])];

  const save = async (it: Item) => {
    setBusy(it.key);
    try {
      await downloadUrl(it.url, it.type, baseName(it));
    } finally {
      setBusy(null);
    }
  };

  const saveMany = async (list: Item[]) => {
    if (!list.length) return;
    if (list.length > 6) toast(`Saving ${list.length} files — your browser may ask to allow multiple downloads`, "info");
    for (const it of list) {
      setBusy(it.key);
      // Browsers throttle rapid programmatic downloads; a short gap keeps them all.
      await save(it);
      await new Promise((r) => setTimeout(r, 350));
    }
    setBusy(null);
  };

  const [preview, setPreview] = useState<Item | null>(null);
  const openPreview = (it: Item) => {
    // Images and videos open in the app-wide lightbox; audio gets an inline player below.
    if (it.type === "image" || it.type === "video") {
      useStore.getState().set({ viewer: { url: it.url, type: it.type } });
      return;
    }
    setPreview(it);
  };

  const remove = (it: Item) => {
    // Only drops the row from this list — the file remains on its node.
    setHidden((h) => {
      const next = { ...h, [it.key]: true };
      writeHiddenDownloads(next);
      return next;
    });
  };

  const restoreHidden = () => {
    setHidden({});
    writeHiddenDownloads({});
  };

  return (
    <div className="space-y-2.5 p-3">
      {initialFilter === "video" && (
        <div className="flex items-center gap-2 border-b border-line pb-2">
          <Film size={14} className="text-accent" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink">Generated videos <span className="font-mono text-mute">{counts.video ?? 0}</span></div>
            <div className="text-[9px] text-mute">Newest first · canvas results and available provider history</div>
          </div>
        </div>
      )}
      {/* Always visible: this is the only way to pull results the canvas didn't produce. */}
      <div className="space-y-1.5">
        <Btn size="sm" variant="subtle" className="w-full" disabled={syncing} onClick={() => void sync(true, false)} title="Fetch finished tasks from every model family on your account; provider retention windows vary">
          {syncing ? <Loader2 size={12} className="animate-spin" /> : <CloudDownload size={12} />}
          <span>{syncing ? (hist ? "Updating history…" : "Scanning account…") : hist ? "Rescan history" : "Load history"}</span>
        </Btn>
        {hist && (
          <div className="flex items-center justify-between gap-2 px-0.5 font-mono text-[9px] text-mute" title={`Cached across tab switches and reloads (persists 5 min before auto-checking on tab return). Last scanned ${when(hist.fetchedAt).full}.`}>
            <span className="whitespace-nowrap">{histItems.length} from history</span>
            <span className="truncate opacity-80">{syncing ? "updating…" : `scanned ${when(hist.fetchedAt).short}`}</span>
          </div>
        )}
      </div>
      {all.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {filterOptions.map((t) => (
            <button
              key={t}
              data-active={filter === t ? "1" : undefined}
              onClick={() => setFilter(t)}
              className={cx("a2e-chip whitespace-nowrap rounded-md border px-2 py-0.5 text-[10px] font-medium transition", filter === t ? "border-accent/55 bg-accent/15 text-ink" : "border-line bg-field/60 text-mute hover:text-ink")}
            >
              {t === "all" ? `All ${all.filter((i) => !hidden[i.key]).length}` : `${PRETTY[t]} ${counts[t]}`}
            </button>
          ))}
        </div>
      )}
      {syncErr && (
        <div className="rounded-lg border border-warn/35 bg-warn-soft px-2.5 py-1.5 text-[10px] text-warn">
          {syncErr}
        </div>
      )}
      {/*
        What is missing from the list above, and why.
        It used to name two of nine families and elide the rest, which reads as a mystery — the count
        was visible but nothing said whether the files were lost or the endpoint simply keeps no
        history. Now every family is named, grouped by cause, so "not shown here" is never mistaken
        for "not on your account".
      */}
      {hist && historyFailures(hist).length > 0 && (
        <div className="rounded-md border border-line bg-field px-2 py-1.5 text-[9px] leading-relaxed text-mute">
          <div className="text-ink/80">
            {hist.perFamily.filter((f) => f.error).length} of {hist.perFamily.length} endpoints keep no readable history, so
            their finished files are not listed below.
          </div>
          {historyFailures(hist).map((g) => (
            <div key={g.reason} className="mt-0.5">
              <span className="text-ink/70">{g.reason}:</span> {g.families.slice(0, 4).join(", ")}
              {g.families.length > 4 ? ` +${g.families.length - 4} more` : ""}
            </div>
          ))}
          {/* Which history verb answered, so a scan that worked is distinguishable from one that
              fell back to a verb the family only half supports. */}
          <div className="mt-1 text-[8px] text-mute/70">
            answered via{" "}
            {[...new Set(hist.perFamily.filter((f) => f.via).map((f) => f.via))].join(" · ") || "—"}
          </div>
        </div>
      )}

      {!all.length && (
        <div className="py-6 text-center">
          <div className="mx-auto mb-2 grid h-10 w-10 place-items-center rounded-xl bg-panel2">
            {syncing ? <Loader2 size={16} className="animate-spin text-mute" /> : <Download size={16} className="text-mute" />}
          </div>
          <p className="text-xs text-mute">{syncing ? "Scanning your account…" : "No finished media yet."}</p>
          <p className="mt-1 text-[10px] leading-relaxed text-mute">
            Run a model node — or press <b className="text-ink">Load history</b> to pull finished tasks available through the selected API token.
          </p>
        </div>
      )}

      {all.length > 0 && <div className="flex gap-1.5">
        <Btn size="sm" variant="subtle" className="flex-1" disabled={!shown.length || !!busy} onClick={() => void saveMany(shown)}>
          <Package size={11} /> Download {shown.length > 1 ? `all ${shown.length}` : "file"}
        </Btn>
        {Object.keys(hidden).some((k) => hidden[k]) && (
          <Btn size="sm" variant="subtle" onClick={restoreHidden} title="Restore hidden rows"><Trash2 size={11} /> Restore</Btn>
        )}
      </div>}

      <div className="space-y-1.5">
        {shown.map((it) => {
          return (
            <div key={it.key} className="a2e-dl-row flex items-center gap-2 rounded-lg border px-2 py-1.5" title={it.url}>
              <Thumb item={it} onOpen={() => openPreview(it)} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[10px] font-medium text-ink">{baseName(it)}</div>
                {/*
                  Two lines on purpose. The expiry is the thing you act on, so it must not be the
                  thing that gets truncated: the model name takes the flexible space and ellipsises,
                  the date and the remaining days take what they need.
                */}
                <div className="flex items-center gap-1 text-[9px] text-mute">
                  <span className="min-w-0 truncate">{it.nodeName}</span>
                  {it.local && <span className="shrink-0 text-info">· local</span>}
                </div>
                <div className="flex items-center gap-1 text-[9px] text-mute">
                  <span className="shrink-0 opacity-80" title={when(it.at).full}>{when(it.at).short}</span>
                  {(() => {
                    const e = expiry(it);
                    return e ? <span className={cx("shrink-0 whitespace-nowrap font-semibold", e.tone)} title={e.full}>· {e.text}</span> : null;
                  })()}
                </div>
              </div>
              <div className="flex shrink-0 items-center">
                <IconBtn className="!h-6 !w-5" title={it.type === "audio" ? "Preview audio" : "Preview"} onClick={() => openPreview(it)}><Maximize2 size={10} /></IconBtn>
                {it.local && <IconBtn className="!h-6 !w-5" title="Copy local file URL" onClick={() => { void navigator.clipboard?.writeText(it.url); toast("URL copied", "ok"); }}><Link2 size={10} /></IconBtn>}
                <IconBtn className={cx("!h-6 !w-5", busy === it.key && "opacity-40")} title="Download this file" onClick={() => void save(it)}><Download size={10} /></IconBtn>
                <IconBtn className="!h-6 !w-5" title="Hide from this list" onClick={() => remove(it)}><X size={10} /></IconBtn>
              </div>
            </div>
          );
        })}
        {!shown.length && <div className="py-5 text-center text-[10px] text-mute">Nothing in this filter.</div>}
      </div>

      {preview && <PreviewDialog item={preview} onClose={() => setPreview(null)} onSave={() => void save(preview)} />}
    </div>
  );
}

/** Inline player for audio (the lightbox only handles images and video). */
function PreviewDialog({ item, onClose, onSave }: { item: Item; onClose: () => void; onSave: () => void }) {
  return (
    <Modal title={`Audio preview · ${baseName(item)}`} onClose={onClose} width={480}>
      <div className="space-y-3 p-4">
        <audio src={item.url} controls autoPlay aria-label={`Preview audio: ${baseName(item)}`} className="nodrag w-full" />
        <div className="flex justify-end gap-1.5 border-t border-line pt-3">
          <Btn size="sm" variant="subtle" onClick={onSave}><Download size={11} /> Save audio</Btn>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Thumbnail for a finished file.
 * Images render directly; videos use the cover A2E returns when history provides one,
 * otherwise the browser grabs a frame (it seeks slightly past 0 so the first frame is
 * not a black fade). Audio shows a small waveform badge with its cover if present.
 */
function captureVideoFrame(v: HTMLVideoElement): string | null {
  try {
    const c = document.createElement("canvas");
    c.width = 168;
    c.height = 112;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(v, 0, 0, c.width, c.height);
    // Skip near-black intro frames so rows show a clean icon instead of an empty black box.
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    let samples = 0;
    for (let i = 0; i < data.length; i += 64) {
      sum += data[i] + data[i + 1] + data[i + 2];
      samples += 3;
    }
    if (samples > 0 && sum / samples < 6) return null;
    return c.toDataURL("image/jpeg", 0.72);
  } catch {
    // Tainted canvas (no CORS) — keep the icon placeholder.
    return null;
  }
}

function Thumb({ item, onOpen }: { item: Item; onOpen: () => void }) {
  const [src, setSrc] = useState<string | null>(item.cover ?? (item.type === "image" ? item.url : null));
  const [failed, setFailed] = useState(false);
  const grabbed = useRef(false);
  const Icon = ICON[item.type] ?? Film;
  const size = "h-10 w-14";

  return (
    <button
      className={cx("a2e-dl-thumb nodrag group/thumb relative shrink-0 overflow-hidden rounded-md border border-line bg-panel2", size)}
      onClick={onOpen}
      draggable
      onDragStart={(e) => setHistoryDrag(e, { url: item.url, type: item.type, name: `${item.nodeName} #${item.index + 1}` })}
      title={
        item.type === "video"
          ? "Play preview — drag onto an upload node to reuse it"
          : item.type === "image"
            ? "View full size — drag onto an upload node to reuse it"
            : "Preview audio — drag onto an upload node to reuse it"
      }
    >
      {src && !failed ? (
        // Dragging an <img> would otherwise send the *src text* of the thumbnail; the button's
        // dragstart already carries the real file URL, so the image must not start its own drag.
        // eslint-disable-next-line @next/next/no-img-element -- dynamic result media: arbitrary remote/blob URLs with runtime sizing, not LCP candidates
        <img src={src} alt="" loading="lazy" decoding="async" fetchPriority="low" draggable={false} className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <span className="grid h-full w-full place-items-center text-mute"><Icon size={13} /></span>
      )}

      {item.type === "video" && (
        <>
          {!item.cover && !failed && (
            <video
              src={item.url}
              preload="metadata"
              muted
              playsInline
              crossOrigin="anonymous"
              className="hidden"
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                const target = Math.min(0.8, Math.max(0.2, (v.duration || 2) * 0.15));
                try { v.currentTime = target; } catch { /* not seekable */ }
              }}
              onSeeked={(e) => {
                // Capture after seeking past fade-in black frames.
                if (grabbed.current) return;
                const frame = captureVideoFrame(e.currentTarget);
                if (frame) {
                  grabbed.current = true;
                  setSrc(frame);
                }
              }}
              onLoadedData={(e) => {
                // Fallback if a short clip finishes loading without firing onSeeked.
                if (grabbed.current) return;
                const frame = captureVideoFrame(e.currentTarget);
                if (frame) {
                  grabbed.current = true;
                  setSrc(frame);
                }
              }}
              onError={() => setFailed(true)}
            />
          )}
          <span className="pointer-events-none absolute inset-0 grid place-items-center bg-black/25 text-white/90 opacity-0 transition group-hover/thumb:opacity-100">
            <Maximize2 size={11} />
          </span>
        </>
      )}
      {item.type === "audio" && (
        <span className="pointer-events-none absolute bottom-0 left-0 right-0 flex h-3 items-end justify-center gap-px bg-black/40">
          {[3, 6, 4, 8, 5, 7, 3, 6, 4, 5, 8, 4].map((h, i) => (
            <i key={i} className="w-px rounded-full bg-info/80" style={{ height: `${h}px` }} />
          ))}
        </span>
      )}
    </button>
  );
}
