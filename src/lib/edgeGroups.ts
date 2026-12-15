/**
 * Colour connections by the group frame their node belongs to.
 *
 * "Grouped" in this app means the **frame** node ("Group frame — visually group nodes"). A frame is
 * pure geometry: nodes are not parented to it, they are moved with it. So membership is a
 * point-in-rectangle test, and the rectangle has to be derived the same way the drag code derives it
 * or the colours will disagree with what moves.
 *
 * The interesting case is one output feeding several groups: each edge gets the colour of the group
 * it *arrives* in, so a fan-out into two frames is two colours. An edge whose target sits in no
 * frame keeps whatever colouring is already configured.
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const DEFAULT_W = 520;
const DEFAULT_H = 360;
/** Nodes pasted onto a frame can hang over its edge; a centre inside the frame is enough. */
const NODE_W = 300;
const NODE_TOP_OFFSET = 30;

type Sized = { width?: number | null; height?: number | null; measured?: { width?: number; height?: number } | null };

/**
 * A frame's rectangle in flow coordinates.
 *
 * `measured` comes first because it is the size React Flow actually rendered. A frame the user has
 * never resized has no `width`/`height` at all — only `measured` — so reading `width ?? default`
 * silently substituted 520×360 for a frame that might be twice that, and nodes in the lower half of
 * a tall frame were judged "outside" it. This is the same precedence the canvas drag code uses.
 */
export function frameBox(frame: { position: { x: number; y: number } } & Sized): Box {
  return {
    x: frame.position.x,
    y: frame.position.y,
    w: frame.width ?? frame.measured?.width ?? DEFAULT_W,
    h: frame.height ?? frame.measured?.height ?? DEFAULT_H,
  };
}

/**
 * Is this node inside that frame?
 *
 * Matches the containment rule the canvas already uses when a frame is dragged over nodes: the
 * node's horizontal centre and a point 30px below its top must fall inside the frame. Reusing that
 * rule means a node that moves with the frame is exactly a node that takes the frame's colour.
 */
export function isInside(node: { position: { x: number; y: number } } & Sized, box: Box): boolean {
  const cx = node.position.x + (node.width ?? node.measured?.width ?? NODE_W) / 2;
  const cy = node.position.y + NODE_TOP_OFFSET;
  return cx > box.x && cx < box.x + box.w && cy > box.y && cy < box.y + box.h;
}

/** The palette used for groups that have no colour of their own. Chosen to stay apart visually. */
export const GROUP_PALETTE = [
  "#f472b6", // pink
  "#fbbf24", // amber
  "#34d399", // emerald
  "#60a5fa", // blue
  "#a78bfa", // violet
  "#f87171", // red
  "#2dd4bf", // teal
  "#fb923c", // orange
];

export interface GroupInfo {
  id: string;
  title: string;
  color: string;
  index: number;
}

/**
 * Every group frame on the canvas, in a stable order, with a colour.
 *
 * The colour is the frame's own colour when the user has chosen one, otherwise the next palette
 * entry. Order is by position (top-to-bottom, then left-to-right) rather than by id, so colours do
 * not change when a node is added or a frame is renamed — a colour that moves is worse than no
 * colour.
 */
export function groupsOf(
  frames: ({ id: string; position: { x: number; y: number }; data?: { title?: string; color?: string } } & Sized)[],
): GroupInfo[] {
  return [...frames]
    .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x || a.id.localeCompare(b.id))
    .map((f, index) => ({
      id: f.id,
      title: String(f.data?.title ?? "").trim() || `Group ${index + 1}`,
      color: f.data?.color || GROUP_PALETTE[index % GROUP_PALETTE.length],
      index,
    }));
}

/**
 * Which group each node belongs to. A node inside two overlapping frames belongs to the smallest
 * one — with overlapping groups, the tighter frame is the more specific answer.
 */
export function membership(
  nodes: ({ id: string; position: { x: number; y: number } } & Sized)[],
  frames: ({ id: string; position: { x: number; y: number }; data?: { title?: string; color?: string } } & Sized)[],
): Map<string, GroupInfo> {
  const groups = groupsOf(frames);
  const boxes = frames.map((f) => ({ id: f.id, box: frameBox(f) }));
  const out = new Map<string, GroupInfo>();

  for (const n of nodes) {
    let best: { id: string; area: number } | null = null;
    for (const { id, box } of boxes) {
      if (!isInside(n, box)) continue;
      const area = box.w * box.h;
      if (!best || area < best.area) best = { id, area };
    }
    if (!best) continue;
    const g = groups.find((x) => x.id === best!.id);
    if (g) out.set(n.id, g);
  }
  return out;
}

/**
 * The colour for one connection, or undefined to leave it alone.
 *
 * Both ends are considered: an edge that starts inside a group and lands elsewhere takes the
 * *source's* group, so a group's outputs stay identifiable as they leave it. An edge between two
 * groups takes the target's, so the arrival is what you see when several lines converge.
 */
export function edgeGroupColor(
  edge: { source: string; target: string },
  member: Map<string, GroupInfo>,
): string | undefined {
  return (member.get(edge.target) ?? member.get(edge.source))?.color;
}
