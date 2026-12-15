"use client";
/**
 * Lazy chunk for the landing HappyWan banner. The showcase modal's CTA adds a
 * node through Canvas' useAddNode, which needs a ReactFlow provider — and with
 * it the whole canvas stack (xyflow, Canvas, ui). Keeping the provider and the
 * modal in this lazily imported module means the marketing page bundle stays
 * light; the chunk loads on first intent (hover/tap/click on the banner).
 *
 * The modal is portaled to document.body: the landing sections each create
 * stacking contexts (`relative z-10`), and a fixed overlay rendered inside the
 * hero paints *below* later sections — the showcase ended up on a lower layer
 * than the "how it works" block. Portaling escapes every ancestor stacking
 * context so the modal's z-[100] applies at the page level, above the z-40
 * header and all sections.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ReactFlowProvider } from "@xyflow/react";
import { HappyWanShowcase } from "../HappyWanShowcase";

export default function HappyWanShowcaseHost() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || typeof document === "undefined") return null;
  return createPortal(
    <ReactFlowProvider>
      <HappyWanShowcase />
    </ReactFlowProvider>,
    document.body,
  );
}
