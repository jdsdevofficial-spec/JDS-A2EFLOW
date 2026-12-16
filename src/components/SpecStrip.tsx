import { AlertTriangle, Check, X } from "lucide-react";
import type { PromptSpec } from "../lib/nodeSpecs";
import { cx } from "./ui";

/**
 * What the connected prompt asks for, printed on the node it feeds.
 *
 * The parser's text reaches several models at once, and "…9:16 vertical, 3 seconds, 8K" means three
 * different things at three nodes: honoured, not offered, or refused because this node was set by
 * hand. That difference is invisible in the prompt and used to be buried in a log line. Here it sits
 * on the node, one row per statement, with the node's own value beside any it will not take.
 *
 * Only statements the node can act on *somehow* are listed — including the ones it refuses — because
 * a row saying "this model has no duration control" next to every image node would be noise on a
 * canvas of twenty. A refusal that names the model's own options is information; a refusal that
 * repeats "not applicable" is not.
 */
export function SpecStrip({ specs }: { specs: PromptSpec[] }) {
  // A model with no such control at all is dropped; a model whose *value* is refused stays, since that
  // is the case a person can fix by changing the setting.
  const rows = specs.filter((s) => !(s.status === "unsupported" && /no .* control/.test(s.reason ?? "")));
  if (!rows.length) return null;
  return (
    <div className="space-y-1 border-t border-line bg-panel2/30 px-2.5 py-1.5">
      <div className="text-[9px] font-bold uppercase tracking-wider text-mute">From the prompt</div>
      {rows.map((s) => (
        <div key={s.phrase + s.label} className="flex items-start gap-1.5 text-[10px] leading-snug">
          <span className="mt-0.5 shrink-0">
            {s.status === "applied" ? <Check size={10} className="text-ok" />
              : s.status === "conflict" ? <AlertTriangle size={10} className="text-warn" />
                : <X size={10} className="text-mute" />}
          </span>
          <span className="min-w-0 flex-1">
            <b className="font-semibold text-ink/90">{s.label}</b>{" "}
            <span className={s.status === "applied" ? "font-medium text-ok" : s.status === "conflict" ? "font-medium text-warn" : "text-mute"}>
              {s.asked}
            </span>
            {s.status === "conflict" && (
              <span className="text-mute"> — not applied, this node is set to <b className="font-semibold text-ink/80">{s.current}</b></span>
            )}
            {s.status === "unsupported" && s.reason && <span className="text-mute"> — {s.reason}</span>}
          </span>
          <span className="shrink-0 font-mono text-[9px] text-mute/80" title={`Written in the prompt as “${s.phrase}”`}>“{s.phrase}”</span>
        </div>
      ))}
      <div className={cx("text-[9.5px] leading-snug", "text-mute/80")}>
        The phrase stays in the prompt. Only the settings are read.
      </div>
    </div>
  );
}
