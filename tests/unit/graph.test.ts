import { describe, expect, it } from 'vitest';
import { layout, rootIndex, type Link } from '../../src/domain/graph';

const links: Link[] = [[0, 1], [1, 2]];
const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('graph layout', () => {
  it('is the same on every build, inside the frame, with no two stars on top of each other', () => {
    const bodies = layout(12, links, 800, 500);
    expect(bodies).toEqual(layout(12, links, 800, 500));
    for (const [i, a] of bodies.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(110);
      expect(a.x).toBeLessThanOrEqual(690);
      expect(a.y).toBeGreaterThanOrEqual(40);
      expect(a.y).toBeLessThanOrEqual(460);
      for (const b of bodies.slice(i + 1)) expect(gap(a, b)).toBeGreaterThan(20);
    }
  });

  it('keeps connected articles closer than unconnected ones', () => {
    const [a, b, c, ...rest] = layout(8, links, 800, 500);
    const strangers = rest.map((r) => gap(b, r));
    expect((gap(a, b) + gap(b, c)) / 2).toBeLessThan(strangers.reduce((x, y) => x + y) / strangers.length);
  });

  it('copes with no articles and a single one', () => {
    expect(layout(0, [], 800, 500)).toEqual([]);
    expect(layout(1, [], 800, 500)[0].x).toBeCloseTo(400, -2);
  });
});

describe('rootIndex', () => {
  it('maps a post to its top-level category in display order', () => {
    const categories = [
      { id: 1, parentId: null, name: 'History', sortOrder: 1 },
      { id: 2, parentId: 1, name: 'Abbasids', sortOrder: 0 },
      { id: 3, parentId: null, name: 'Geography', sortOrder: 0 },
    ];
    expect([...rootIndex(categories, [{ postId: 7, categoryId: 2 }, { postId: 8, categoryId: 3 }])]).toEqual([[7, 1], [8, 0]]);
  });
});
