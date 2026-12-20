"use client";

import { Save, FolderOpen, X } from "lucide-react";
import { Modal, Btn } from "./ui";
import { library, useStore } from "../lib/store";
import { DEMO_PRESETS } from "../lib/demo-presets";
import { isDemoRoute } from "../lib/demoMode";
import { setActualOutputs } from "../lib/demoRun";

/**
 * Shown before another workflow replaces the canvas while the current one is not
 * safe yet — it was never saved to the Library as it stands, or local writes are
 * failing. Three honest exits: keep it, lose it, or stay.
 */
export function UnsavedModal() {
  const pending = useStore((s) => s.pendingLoad);
  const S = () => useStore.getState();

  const finish = (save: boolean) => {
    const st = S();
    if (save) {
      library.save(st.exportWf());
      st.toast(`Saved “${st.name}” to your Library`, "ok");
    }
    if (pending) {
      if (isDemoRoute()) {
        const preset = DEMO_PRESETS.find((item) => item.build().name === pending.name);
        setActualOutputs(preset?.outputs ?? null);
      }
      st.load(pending, { force: true });
    }
    st.set({ modal: null, pendingLoad: null });
  };

  return (
    <Modal title="Unsaved workflow" onClose={() => S().set({ modal: null, pendingLoad: null })} width={460}>
      <div className="space-y-4 p-5">
        <p className="text-sm leading-relaxed text-mute">
          <strong className="text-ink">“{useStore((s) => s.name)}”</strong> has changes that
          are not saved to your Library. Switching replaces the canvas with the new
          workflow — and the browser&apos;s autosave slot with it — so this version is gone
          for good.
        </p>
        <div className="flex flex-col gap-2">
          <Btn variant="primary" className="w-full" onClick={() => finish(true)}>
            <Save size={14} /> Save to Library, then switch
          </Btn>
          <Btn className="w-full" onClick={() => finish(false)}>
            <X size={14} /> Switch without saving
          </Btn>
          <Btn className="w-full" onClick={() => S().set({ modal: null, pendingLoad: null })}>
            <FolderOpen size={14} /> Stay here
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
