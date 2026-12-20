import { lazy, Suspense, useEffect } from "react";
import { ReactFlowProvider } from "@xyflow/react";
import { loadSaved, useStore, workflowUnsaved } from "./lib/store";
import { resumeInterrupted } from "./lib/engine";
import { bootstrapSync } from "./lib/bootstrap";
import { DEMO_PRESETS } from "./lib/demo-presets";
import { setActualOutputs } from "./lib/demoRun";
import { takePendingSetup } from "./lib/pendingSetup";
import { FirstRunChecklist } from "./components/FirstRunChecklist";
import type { PublicSupabaseConfig } from "./lib/supabase/client";
import { DEFAULT_TEMPLATE_ID, TEMPLATES } from "./lib/templates";
import { isDemoRoute, lockPresetWorkflow } from "./lib/demoMode";
import { Canvas } from "./components/Canvas";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { RightPanel } from "./components/RightPanel";
import { ResetModal, ApiKeyModal, LibraryModal, Lightbox, QuickAdd, ShortcutsModal, TemplatesModal, Toasts, WorkflowPlanModal, WorkflowRunsModal, CompareModelsModal, SaveSubworkflowModal } from "./components/Overlays";
import { PriceModal } from "./components/PriceModal";
import { UnsavedModal } from "./components/UnsavedModal";
import { HappyWanShowcase } from "./components/HappyWanShowcase";
import { ModelShowcaseModal } from "./components/ModelShowcaseModal";
import { TutorialModal } from "./components/TutorialModal";
import { detectNewAccount, SEEN_KEY } from "./lib/onboarding";
import { StoryboardModal, AuditModal, RouteOptimizerModal } from "./components/StudioModals";

// Lazy-load the Three.js Director Studio so WebGL stays out of the initial canvas bundle.
const PrevizModal = lazy(() => import("./components/PrevizModal").then((m) => ({ default: m.PrevizModal })));

// Restore the last session (or open a starter template) before first paint.
const saved = loadSaved();
if (saved && Array.isArray(saved.nodes) && saved.nodes.length) {
  // anything that was mid-flight when the tab closed can't be resumed
  useStore.getState().load(saved);
} else {
  // By id, so reordering the template list can't change what a new visitor sees.
  const starter = TEMPLATES.find((t) => t.id === DEFAULT_TEMPLATE_ID) ?? TEMPLATES[0];
  const wf = starter.build();
  // On /demo the default canvas is the preset demo: locked in place so it stays
  // intact and runs (simulated), while the visitor adds and connects their own
  // nodes around it. The lock is a demo-only flag — elsewhere it is inert.
  useStore.getState().load(isDemoRoute() ? lockPresetWorkflow(wf) : wf);
}

export default function App({ supabaseConfig = null }: { supabaseConfig?: PublicSupabaseConfig | null }) {
  const theme = useStore((s) => s.settings.theme);
  const accent = useStore((s) => s.settings.accent);
  const modal = useStore((s) => s.modal);
  const sidebarOpen = useStore((s) => s.sidebar);
  const rightPanelOpen = useStore((s) => s.panel.open);
  const showcaseFamily = useStore((s) => s.showcaseFamily);

  // A run that was in flight when the page closed is still generating (and billing) on
  // A2E — reattach to it rather than leaving the node idle with no result.
  useEffect(() => {
    void resumeInterrupted();
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("studio") === "previz") {
      useStore.getState().set({ modal: "previz" });
    }
  }, []);

  // A ?setup= deep link from the landing hands its preset over through the
  // pendingSetup slot — consumed HERE, after module boot has restored the saved
  // graph, so the link wins without racing that restore. The slot is taken only
  // when the canvas actually mounts, so a failed load that retries re-applies it.
  useEffect(() => {
    const id = takePendingSetup();
    if (!id) return;
    const preset = DEMO_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    const S = useStore.getState();
    // Same path as the demo's preset buttons: unsaved work asks first, a clean
    // canvas simply becomes the setup the link promised. The confirmation flow
    // applies this preset's demo outputs after the user chooses to switch.
    if (!S.load(preset.build())) return;
    setActualOutputs(preset.outputs ?? null);
    S.toast(
      preset.outputs
        ? `Loaded “${preset.name}” — runs land this workflow's actual model outputs`
        : `Loaded “${preset.name}” — sample media is on the nodes`,
      "ok",
    );
  }, []);

  // Restore the signed-in user's workflows/settings from the cloud. Runs after
  // first paint so a slow network can never blank the canvas.
  useEffect(() => {
    if (isDemoRoute()) return;
    void bootstrapSync(saved, supabaseConfig).finally(() => {
      // Populate live catalog estimates as soon as the local/cloud workflow is ready.
      // Silent mode avoids a toast on every page load; the toolbar total updates as quotes land.
      void import("./lib/engine").then((engine) => engine.quoteAll({ silent: true })).catch(() => undefined);
    });
  }, [supabaseConfig]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    // Preserve Atelier's signature brushed champagne-gold accent when the untouched
    // default violet swatch is still stored; custom user swatches still win.
    if (theme === "atelier" && accent.toLowerCase() === "#8b5cf6") {
      document.documentElement.style.removeProperty("--c-accent");
    } else {
      document.documentElement.style.setProperty("--c-accent", accent);
    }
  }, [theme, accent]);

  // Narrow and portrait windows: the two side panels (286px + 318px) used to squeeze
  // the canvas down to scraps. Below the thresholds they close themselves — on first
  // load and when a resize crosses the line — so the canvas gets the space; the top-bar
  // toggles reopen them any time. Edge-triggered: a deliberate choice to keep a panel
  // open on a small window is never overridden while the window stays small.
  useEffect(() => {
    let wide = window.innerWidth >= 1100;
    let roomy = window.innerWidth >= 860;
    const apply = (crossing: boolean) => {
      const w = window.innerWidth;
      const nowWide = w >= 1100;
      const nowRoomy = w >= 860;
      if (!nowWide && (crossing || wide)) useStore.getState().setPanel({ open: false });
      if (!nowRoomy && (crossing || roomy)) useStore.getState().set({ sidebar: false });
      wide = nowWide;
      roomy = nowRoomy;
    };
    apply(true);
    const onResize = () => apply(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Escape closes a drawer just like tapping its scrim; at desktop widths panels
  // remain ordinary columns and Escape keeps its usual canvas meaning.
  useEffect(() => {
    if (window.innerWidth >= 1100 || (!sidebarOpen && !rightPanelOpen)) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      useStore.getState().set({ sidebar: false });
      useStore.getState().setPanel({ open: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sidebarOpen, rightPanelOpen]);

  // Leaving the page with work that is not safe yet — edits since the last Library
  // save, or failing local writes — gets the browser's leave warning.
  useEffect(() => {
    const onBefore = (e: BeforeUnloadEvent) => {
      if (workflowUnsaved()) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBefore);
    return () => window.removeEventListener("beforeunload", onBefore);
  }, []);

  // "?" opens the shortcut list — the one thing people look for and never find in settings.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && /input|textarea|select/i.test(el.tagName)) return;
      if (el?.isContentEditable) return;
      if (e.key === "?" && !e.metaKey && !e.ctrlKey && !e.altKey && !useStore.getState().modal) {
        e.preventDefault();
        useStore.getState().set({ modal: "shortcuts" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const firstVisit = !localStorage.getItem(SEEN_KEY);
    // The first-visit mark is a timestamp now (old builds wrote "1"); either value still
    // reads as "seen" for the HappyWan showcase below.
    if (firstVisit) localStorage.setItem(SEEN_KEY, String(Date.now()));
    // New browsers (first visit, or a refresh mid-tour) meet the guided canvas tour first.
    // Returning browsers — including everyone from builds that predate the tour — are
    // simply established.
    const newAccount = detectNewAccount();
    useStore.setState({ newAccount });
    if (!newAccount) return;
    const t = setTimeout(() => {
      const S = useStore.getState();
      if (!S.modal && S.newAccount) S.set({ modal: "tutorial" });
    }, 350);
    return () => clearTimeout(t);
  }, []);

  // "New model just dropped" — the HappyWan showcase opens once per browser, only for
  // returning visitors (first-timers are in the key modal) and only when nothing else is
  // open. The sidebar's Showcase pill re-opens it any time.
  useEffect(() => {
    if (!localStorage.getItem("a2e-flow:seen") || localStorage.getItem("a2e-flow:happywan-seen")) return;
    const t = setTimeout(() => {
      const S = useStore.getState();
      if (S.modal) return;
      localStorage.setItem("a2e-flow:happywan-seen", "1");
      S.set({ modal: "happywan" });
    }, 1400);
    return () => clearTimeout(t);
  }, []);

  return (
    <ReactFlowProvider>
      <div className="a2e-app-shell flex h-full w-full flex-col bg-bg text-ink">
        <a className="a2e-skip-link" href="#workflow-canvas">Skip to workflow canvas</a>
        <TopBar />
        <div className="a2e-canvas-stage relative flex min-h-0 flex-1">
          <Sidebar />
          <main id="workflow-canvas" tabIndex={-1} aria-label="Workflow canvas" className="relative min-w-0 flex-1 outline-none">
            <Canvas />
            {/* Post-sign-in setup checklist — the signed-in canvas only; the
                demo route never shows it (nothing there needs a token). */}
            {!isDemoRoute() && <FirstRunChecklist />}
          </main>
          <RightPanel />
          {(sidebarOpen || rightPanelOpen) && (
            <button
              type="button"
              className="a2e-panels-backdrop"
              aria-label="Close open canvas panel"
              onClick={() => {
                useStore.getState().set({ sidebar: false });
                useStore.getState().setPanel({ open: false });
              }}
            />
          )}
        </div>
      </div>
      {modal === "key" && <ApiKeyModal />}
      {modal === "templates" && <TemplatesModal />}
      {modal === "library" && <LibraryModal />}
      {modal === "quick" && <QuickAdd />}
      {modal === "prices" && <PriceModal />}
      {modal === "shortcuts" && <ShortcutsModal />}
      {modal === "unsaved" && <UnsavedModal />}
      {modal === "happywan" && <HappyWanShowcase />}
      {modal === "model-showcase" && <ModelShowcaseModal family={showcaseFamily} />}
      {modal === "tutorial" && <TutorialModal />}
      {modal === "reset" && <ResetModal />}
      {modal === "plan" && <WorkflowPlanModal />}
      {modal === "runs" && <WorkflowRunsModal />}
      {modal === "compare" && <CompareModelsModal />}
      {modal === "save-subflow" && <SaveSubworkflowModal />}
      {modal === "storyboard" && <StoryboardModal />}
      {modal === "audit" && <AuditModal />}
      {modal === "optimize" && <RouteOptimizerModal />}
      {modal === "previz" && (
        <Suspense fallback={<div className="fixed inset-0 z-[90] grid place-items-center bg-[#0c0e16]/95 text-xs text-mute">Loading Director Studio…</div>}>
          <PrevizModal />
        </Suspense>
      )}
      <Lightbox />
      <Toasts />
    </ReactFlowProvider>
  );
}
