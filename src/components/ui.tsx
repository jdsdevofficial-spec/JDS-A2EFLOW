import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

export const cx = (...a: any[]) => a.filter(Boolean).join(" ");

export function Btn({ variant = "ghost", size = "md", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "subtle" | "danger"; size?: "sm" | "md" }) {
  return (
    <button
      {...p}
      className={cx(
        "a2e-btn inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition select-none disabled:opacity-40 disabled:pointer-events-none",
        size === "sm" ? "min-h-7 px-2.5 py-1 text-[11px]" : "min-h-8 px-3 py-1.5 text-xs",
        variant === "primary" && "a2e-btn-primary bg-accent text-accent-ink hover:brightness-110 shadow-[0_4px_18px_-4px_var(--c-accent)]",
        variant === "ghost" && "text-mute hover:text-ink hover:bg-panel2",
        variant === "subtle" && "a2e-btn-subtle bg-panel2 text-ink border border-line hover:border-mute/50",
        variant === "danger" && "text-danger hover:bg-danger-soft",
        className,
      )}
    />
  );
}

export function IconBtn({ className, active, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      {...p}
      aria-label={p["aria-label"] ?? p.title}
      className={cx(
        "a2e-icon-btn nodrag grid h-7 w-7 place-items-center rounded-lg text-mute transition hover:bg-panel2 hover:text-ink disabled:opacity-30 disabled:pointer-events-none",
        active && "bg-panel2 text-ink",
        className,
      )}
    />
  );
}

export function Switch({ on, onChange, color, disabled, label }: { on: boolean; onChange: (v: boolean) => void; color?: string; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => !disabled && onChange(!on)}
      className={cx("a2e-switch-control nodrag relative h-[18px] w-8 shrink-0 rounded-full border border-line transition", disabled && "cursor-not-allowed opacity-50")}
      style={{ background: on ? color ?? "var(--c-accent)" : "var(--c-field)" }}
    >
      <span className={cx("a2e-switch-thumb absolute top-[2px] h-3 w-3 rounded-full bg-white shadow transition-all", on ? "left-[16px]" : "left-[2px] opacity-70")} />
    </button>
  );
}

export function Modal({ title, onClose, children, width = 520 }: { title: string; onClose: () => void; children: ReactNode; width?: number }) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  // Latest-callback ref: callers pass inline lambdas, and the open-effect must
  // run exactly once — re-running it would re-focus the panel on every parent
  // render (focus theft) and re-churn the focus-restore bookkeeping.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const panel = panelRef.current;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    if (panel && !panel.contains(document.activeElement)) {
      const initialFocus = Array.from(panel.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).find((element) => {
        const style = window.getComputedStyle(element);
        return style.display !== "none" && style.visibility !== "hidden" && !element.closest('[hidden], [inert], [aria-hidden="true"]');
      });
      (initialFocus ?? panel).focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      // Focus trap: Tab cycles inside the dialog; a modal that lets focus
      // wander behind it is unusable with a keyboard or screen reader.
      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => {
        const style = window.getComputedStyle(element);
        return style.display !== "none" && style.visibility !== "hidden" && !element.closest('[hidden], [inert], [aria-hidden="true"]');
      });
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (active === panel) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      // Give focus back to whatever opened the dialog.
      previouslyFocused?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="a2e-pop a2e-modal-surface a2e-modal-size w-full overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl outline-none"
        style={{ maxWidth: width }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 id={titleId} title={title} className="a2e-modal-title min-w-0 flex-1 truncate pr-3 text-sm font-semibold">{title}</h2>
          <IconBtn onClick={onClose} aria-label="Close dialog"><X size={15} /></IconBtn>
        </div>
        <div className="a2e-modal-scroll overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-mute">{children}</div>;
}

/** Shared, theme-aware empty state for panels, previews, and search results. */
export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("a2e-empty-state flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line bg-panel2/20 px-4 py-6 text-center", className)}>
      {icon && <span aria-hidden="true" className="mb-1 text-mute">{icon}</span>}
      <p className="text-xs font-semibold text-ink">{title}</p>
      {description && <p className="max-w-sm text-[11px] leading-relaxed text-mute">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export const Kbd = ({ children }: { children: ReactNode }) => (
  <kbd className="rounded border border-line bg-panel2 px-1.5 py-0.5 font-mono text-[10px] text-mute">{children}</kbd>
);

export const SWATCHES = ["#8b5cf6", "#6366f1", "#3b82f6", "#38bdf8", "#14b8a6", "#10b981", "#c9a35a", "#a66a3d", "#b8bec8", "#f59e0b", "#ef4444", "#ec4899"];

export function Swatches({ value, onChange }: { value?: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {SWATCHES.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          aria-label={`Set color to ${c}`}
          aria-pressed={value?.toLowerCase() === c}
          className={cx("a2e-swatch h-8 w-8 rounded-full border-2 transition hover:scale-110", value?.toLowerCase() === c ? "border-ink" : "border-transparent")}
          style={{ background: c }}
          title={c}
        />
      ))}
      <label className="a2e-swatch relative grid h-5 w-5 cursor-pointer place-items-center rounded-full border border-dashed border-mute text-[10px] text-mute" title="Custom color">
        +
        <input type="color" aria-label="Choose custom color" value={value || "#8b5cf6"} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
    </div>
  );
}
