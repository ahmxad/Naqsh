import { describe, expect, it } from 'vitest';
import { groupConnections, normalizePair } from '../../src/domain/connections';

describe('normalizePair', () => {
  it('stores symmetric pairs as (lower, higher) whichever way they are entered', () => {
    expect(normalizePair(7, 3, true)).toEqual({ fromPostId: 3, toPostId: 7 });
    expect(normalizePair(3, 7, true)).toEqual({ fromPostId: 3, toPostId: 7 });
  });

  it('keeps the direction of asymmetric pairs', () => {
    expect(normalizePair(7, 3, false)).toEqual({ fromPostId: 7, toPostId: 3 });
  });

  it.each([true, false])('rejects self-links (symmetric: %s)', (symmetric) => {
    expect(() => normalizePair(4, 4, symmetric)).toThrow(expect.objectContaining({ code: 'self_relation' }));
  });
});

describe('groupConnections', () => {
  const c = (relationId: number, label: string, title: string) => ({ relationId, label, note: null, post: { title } });

  it('groups by label, labels and titles in alphabetical order', () => {
    const groups = groupConnections([c(1, 'Related person', 'Ibn Sina'), c(2, 'Consequence', 'Siege'), c(3, 'Related person', 'al-Kindi')]);
    expect(groups.map((g) => [g.label, g.connections.map((x) => x.post.title)])).toEqual([
      ['Consequence', ['Siege']],
      ['Related person', ['al-Kindi', 'Ibn Sina']],
    ]);
  });

  it('returns no groups for no connections', () => {
    expect(groupConnections([])).toEqual([]);
  });
});
