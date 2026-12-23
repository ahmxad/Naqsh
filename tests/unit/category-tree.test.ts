import { describe, expect, it } from 'vitest';
import { breadcrumb, buildTree, categoryDoors, flattenTree, subtreeIds, wouldCreateCycle, type CategoryNode } from '../../src/domain/category-tree';

const c = (id: number, parentId: number | null, name: string, sortOrder = 0): CategoryNode => ({ id, parentId, name, sortOrder });

// History > Islamic World > Abbasid Caliphate > House of Wisdom > Translators ; History > Ancient ; Geography
const rows = [
  c(1, null, 'History'),
  c(2, 1, 'Islamic World', 2),
  c(3, 2, 'Abbasid Caliphate'),
  c(4, 3, 'House of Wisdom'),
  c(5, 4, 'Translators'),
  c(6, 1, 'Ancient Mediterranean', 1),
  c(7, null, 'Geography'),
];

describe('flattenTree', () => {
  it('lists every row depth-first in display order with its depth', () => {
    expect(flattenTree(rows).map((r) => `${r.depth}:${r.name}`)).toEqual([
      '0:Geography',
      '0:History',
      '1:Ancient Mediterranean',
      '1:Islamic World',
      '2:Abbasid Caliphate',
      '3:House of Wisdom',
      '4:Translators',
    ]);
  });
});

describe('categoryDoors', () => {
  it('lists one level in display order and counts each post in a subtree once', () => {
    const filed = [
      { postId: 1, categoryId: 4 },
      { postId: 1, categoryId: 5 },
      { postId: 2, categoryId: 6 },
    ];
    expect(categoryDoors(rows, null, filed).map((d) => [d.name, d.count])).toEqual([['Geography', 0], ['History', 2]]);
    expect(categoryDoors(rows, 1, filed).map((d) => [d.name, d.count])).toEqual([['Ancient Mediterranean', 1], ['Islamic World', 1]]);
  });
});

describe('buildTree', () => {
  it('nests to any depth and sorts by sortOrder then name', () => {
    const tree = buildTree(rows);
    expect(tree.map((n) => n.name)).toEqual(['Geography', 'History']);
    const history = tree[1];
    expect(history.children.map((n) => n.name)).toEqual(['Ancient Mediterranean', 'Islamic World']);
    expect(history.children[1].children[0].children[0].children[0].name).toBe('Translators');
  });

  it('keeps rows whose parent is missing as roots instead of dropping them', () => {
    expect(buildTree([c(9, 999, 'Orphan')]).map((n) => n.name)).toEqual(['Orphan']);
  });
});

describe('breadcrumb', () => {
  it('lists ancestors root-first', () => {
    expect(breadcrumb(rows, 5).map((n) => n.name)).toEqual(['History', 'Islamic World', 'Abbasid Caliphate', 'House of Wisdom', 'Translators']);
  });
  it('throws on unknown ids and on cycles', () => {
    expect(() => breadcrumb(rows, 404)).toThrow(/Unknown/);
    expect(() => breadcrumb([c(1, 2, 'A'), c(2, 1, 'B')], 1)).toThrow(/cycle/);
  });
});

describe('subtreeIds / wouldCreateCycle', () => {
  it('collects all descendants', () => {
    expect(subtreeIds(rows, 2).sort()).toEqual([2, 3, 4, 5]);
  });
  it('forbids moving a category under itself or a descendant', () => {
    expect(wouldCreateCycle(rows, 2, 2)).toBe(true);
    expect(wouldCreateCycle(rows, 2, 5)).toBe(true);
    expect(wouldCreateCycle(rows, 4, 6)).toBe(false);
    expect(wouldCreateCycle(rows, 4, null)).toBe(false);
  });
});
