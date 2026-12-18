/**
 * Client-side frame extraction from a video URL — the ViMax "transition video → edge frame"
 * move: grab the frame a shot *ends on* and hand it to the next shot as its first frame, so a
 * cut continues the same space instead of restarting it.
 *
 * The read happens in a detached `<video>` + `<canvas>`. A host without CORS headers lets the
 * video play but taints the canvas, so `toDataURL` throws — surfaced as
 * `FrameGrabError("cors")` with an actionable message instead of failing silently.
 */

export type FrameGrabKind = "load" | "timeout" | "cors" | "empty";

export class FrameGrabError extends Error {
  kind: FrameGrabKind;
  constructor(kind: FrameGrabKind, message: string) {
    super(message);
    this.name = "FrameGrabError";
    this.kind = kind;
  }
}

/** Longest edge of the exported frame — plenty for a first-frame input, small enough to upload. */
const MAX_LONG_EDGE = 1280;

/**
 * Resolve to a JPEG data URL of the video's first/last frame.
 *
 * `at: "end"` lands 50 ms before the final timestamp (the last decodable frame — seeking to
 * `duration` itself can stall on some containers). Streams with an unknown duration fall back
 * to seeking far past the end, which browsers clamp to the last frame.
 */
export function grabVideoFrame(url: string, at: "start" | "end" = "end", timeoutMs = 20000): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof document === "undefined" || typeof Image === "undefined") {
      reject(new FrameGrabError("load", "Frame export needs a browser."));
      return;
    }
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("error", onError);
      video.removeEventListener("seeked", onSeeked);
      video.removeAttribute("src");
      try {
        video.load(); // releases the network request
      } catch {
        /* already torn down */
      }
    };
    const fail = (kind: FrameGrabKind, message: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new FrameGrabError(kind, message));
    };
    const draw = () => {
      if (settled) return;
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (!w || !h) {
        fail("empty", "The video produced no readable frame.");
        return;
      }
      const scale = Math.min(1, MAX_LONG_EDGE / Math.max(w, h));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        fail("load", "This browser cannot export video frames.");
        return;
      }
      try {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
        if (!dataUrl || dataUrl === "data:,") {
          fail("empty", "The video produced no readable frame.");
          return;
        }
        settled = true;
        cleanup();
        resolve(dataUrl);
      } catch {
        fail(
          "cors",
          "The video host doesn't allow frame extraction (missing CORS headers) — download the clip and drop it on the canvas instead."
        );
      }
    };
    const onSeeked = () => draw();
    const seek = () => {
      if (settled) return;
      const target =
        at === "end" ? (Number.isFinite(video.duration) && video.duration > 0 ? Math.max(0, video.duration - 0.05) : 1e6) : 0;
      // Seeking to the position already held may never fire `seeked` — draw straight away.
      if (video.readyState >= 2 && Math.abs(video.currentTime - target) < 0.02) {
        draw();
        return;
      }
      video.addEventListener("seeked", onSeeked);
      try {
        video.currentTime = target;
      } catch {
        fail("load", "The video could not be positioned for frame export.");
      }
    };
    const onLoaded = () => seek();
    const onError = () => fail("load", "The video could not be loaded for frame export.");
    video.addEventListener("loadeddata", onLoaded);
    video.addEventListener("error", onError);
    timer = setTimeout(() => fail("timeout", "Timed out reading the video frame."), timeoutMs);
    video.src = url;
    try {
      video.load();
    } catch {
      fail("load", "The video could not be loaded for frame export.");
    }
  });
}
