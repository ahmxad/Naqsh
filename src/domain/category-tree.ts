/** Pure helpers for the self-referencing category taxonomy (unlimited depth). */

export interface CategoryNode {
  id: number;
  parentId: number | null;
  name: string;
  sortOrder: number;
}

export type CategoryTree<T extends CategoryNode> = T & { children: CategoryTree<T>[] };

const bySortThenName = (a: CategoryNode, b: CategoryNode) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);

/** Nest a flat list into trees. Rows whose parent is missing become roots, so nothing is silently dropped. */
export function buildTree<T extends CategoryNode>(rows: readonly T[]): CategoryTree<T>[] {
  const nodes = new Map(rows.map((r) => [r.id, { ...r, children: [] as CategoryTree<T>[] }]));
  const roots: CategoryTree<T>[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId === null ? undefined : nodes.get(node.parentId);
    (parent ? parent.children : roots).push(node);
  }
  const sort = (list: CategoryTree<T>[]) => {
    list.sort(bySortThenName);
    list.forEach((n) => sort(n.children));
    return list;
  };
  return sort(roots);
}

/** Ancestors from the root down to (and including) the category. Throws on a cycle or unknown id. */
export function breadcrumb<T extends CategoryNode>(rows: readonly T[], id: number): T[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const trail: T[] = [];
  const seen = new Set<number>();
  for (let current = byId.get(id); current; current = current.parentId === null ? undefined : byId.get(current.parentId)) {
    if (seen.has(current.id)) throw new Error(`Category cycle detected at id ${current.id}`);
    seen.add(current.id);
    trail.unshift(current);
  }
  if (trail.length === 0) throw new Error(`Unknown category id ${id}`);
  return trail;
}

/** The category and all of its descendants. */
export function subtreeIds(rows: readonly CategoryNode[], id: number): number[] {
  const ids = [id];
  for (let i = 0; i < ids.length; i++) {
    for (const r of rows) if (r.parentId === ids[i]) ids.push(r.id);
  }
  return ids;
}

/** Would moving `id` under `newParentId` create a cycle (itself or one of its descendants as parent)? */
export function wouldCreateCycle(rows: readonly CategoryNode[], id: number, newParentId: number | null): boolean {
  return newParentId !== null && subtreeIds(rows, id).includes(newParentId);
}

/** Depth-first rows in display order with their depth (0 for roots), for indented lists and <select>s. */
export function flattenTree<T extends CategoryNode>(rows: readonly T[]): (T & { depth: number })[] {
  const out: (T & { depth: number })[] = [];
  const walk = (nodes: CategoryTree<T>[], depth: number) => {
    for (const { children, ...node } of nodes) {
      out.push({ ...(node as unknown as T), depth });
      walk(children, depth + 1);
    }
  };
  walk(buildTree(rows), 0);
  return out;
}

/** The children of a category (or the top level) in display order, each with how many posts its whole subtree holds. */
export function categoryDoors<T extends CategoryNode>(rows: readonly T[], parentId: number | null, filed: readonly { postId: number; categoryId: number }[]): (T & { count: number })[] {
  return rows
    .filter((r) => r.parentId === parentId)
    .sort(bySortThenName)
    .map((r) => {
      const inside = new Set(subtreeIds(rows, r.id));
      return { ...r, count: new Set(filed.filter((f) => inside.has(f.categoryId)).map((f) => f.postId)).size };
    });
}
