import { BaseEdge, EdgeLabelRenderer, getBezierPath, getSmoothStepPath, getStraightPath, type EdgeProps } from "@xyflow/react";
import { X } from "lucide-react";
import { useStore } from "../lib/store";

/**
 * A connection, with a receded state for the ones that carried nothing.
 *
 * Drawn rather than hidden: a wire that vanishes mid-run reads as a bug, and the user still needs to
 * see (and be able to delete) a connection they mean to fix. Receded means lower opacity and a
 * thinner stroke, so the live paths carry the eye.
 */
export function FlowEdge(p: EdgeProps) {
  const type = useStore((s) => s.settings.edgeType);
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, selected, style, markerEnd, data } = p;
  const receded = !!(data as any)?.receded;
  const highlighted = !!(data as any)?.highlighted;
  const args = { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition };
  const [path, lx, ly] =
    type === "straight" ? getStraightPath(args) : type === "default" ? getBezierPath(args) : getSmoothStepPath({ ...args, borderRadius: type === "step" ? 0 : 14 });
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{
          ...style,
          color: (style as any)?.stroke,
          // 0.16 rather than 0.4: at a canvas that is mostly idle wires the point is to read the live
          // ones at a glance, and a visible-but-quiet line still says "this exists and can be fixed".
          opacity: selected || highlighted ? 1 : receded ? 0.16 : 1,
          strokeWidth: receded ? Math.max(1, Number((style as any)?.strokeWidth ?? 2) * 0.6) : (style as any)?.strokeWidth,
          strokeDasharray: receded ? "4 5" : undefined,
          filter: highlighted ? "drop-shadow(0 0 6px currentColor)" : undefined,
          transition: "opacity 180ms ease, stroke-width 180ms ease",
        }}
        markerEnd={markerEnd}
        interactionWidth={24}
      />
      {selected && (
        <EdgeLabelRenderer>
          <button
            className="nodrag nopan pointer-events-auto absolute grid h-5 w-5 place-items-center rounded-full border border-line bg-panel text-red-400 shadow-lg hover:bg-red-500 hover:text-white"
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}
            onClick={() => useStore.getState().deleteEdge(id)}
            title="Remove connection"
          >
            <X size={11} />
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
