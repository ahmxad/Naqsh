/** Force-directed layout for the connection graph. Runs at build time for the static drawing, then in the browser. */
import { breadcrumb, type CategoryNode } from './category-tree';

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Held in place while the reader drags it. */
  held?: boolean;
}

/** Index pairs into the bodies array. */
export type Link = readonly [number, number];

const REST = 0.3; // preferred thread length, as a share of the drawing's shorter side
const MARGIN_Y = 40;
/** Labels are wide and flat, so stars need more room sideways: horizontal distances count for less. */
const SQUASH = 0.55;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Starting positions on a sunflower spiral: spread out and the same on every build. */
export function scatter(count: number, width: number, height: number): Body[] {
  return Array.from({ length: count }, (_, i) => {
    const r = 0.4 * Math.sqrt((i + 0.5) / count);
    return { x: width * (0.5 + r * Math.cos(i * GOLDEN_ANGLE)), y: height * (0.5 + r * Math.sin(i * GOLDEN_ANGLE)), vx: 0, vy: 0 };
  });
}

/**
 * One step: bodies push apart, links pull together, everything drifts to the middle and stays inside the margin.
 * shortcut: O(n²) repulsion, fine to ~300 articles; use a quadtree beyond that.
 */
export function step(bodies: Body[], links: readonly Link[], width: number, height: number, heat: number): void {
  const marginX = Math.min(110, width * 0.34); // half a label
  const rest = REST * Math.min(width, height);
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      const dx = (a.x - b.x) * SQUASH || 0.1;
      const dy = a.y - b.y || 0.1;
      const push = (heat * rest * rest) / Math.max(dx * dx + dy * dy, 100) / 12;
      a.vx += dx * push;
      a.vy += dy * push;
      b.vx -= dx * push;
      b.vy -= dy * push;
    }
    // Pull harder along the short side, so the graph takes the shape of its frame.
    a.vx += ((width / 2 - a.x) * heat * 0.045 * height) / Math.max(width, height);
    a.vy += ((height / 2 - a.y) * heat * 0.045 * width) / Math.max(width, height);
  }
  for (const [i, j] of links) {
    const a = bodies[i];
    const b = bodies[j];
    const dx = (b.x - a.x) * SQUASH;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    const pull = ((length - rest) / length) * heat * 0.08;
    a.vx += dx * pull;
    a.vy += dy * pull;
    b.vx -= dx * pull;
    b.vy -= dy * pull;
  }
  for (const body of bodies) {
    body.vx *= 0.82;
    body.vy *= 0.82;
    if (body.held) continue;
    body.x = Math.min(width - marginX, Math.max(marginX, body.x + body.vx));
    body.y = Math.min(height - MARGIN_Y, Math.max(MARGIN_Y, body.y + body.vy));
  }
}

/** A finished layout. */
export function layout(count: number, links: readonly Link[], width: number, height: number): Body[] {
  const bodies = scatter(count, width, height);
  for (let i = 0; i < 240; i++) step(bodies, links, width, height, 1 - i / 260);
  return bodies;
}

/** Each post's top-level category as an index into the sorted roots, for colouring. Unfiled posts are absent. */
export function rootIndex(categories: readonly CategoryNode[], filed: readonly { postId: number; categoryId: number }[]): Map<number, number> {
  const roots = categories.filter((c) => c.parentId === null).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const index = new Map<number, number>();
  for (const { postId, categoryId } of filed) {
    if (!index.has(postId)) index.set(postId, roots.findIndex((r) => r.id === breadcrumb(categories, categoryId)[0].id));
  }
  return index;
}
