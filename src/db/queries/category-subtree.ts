import { sql } from 'drizzle-orm';
import { categories } from '../schema';

/** Subquery: the category's id and all of its descendants' ids. Use as `column in (${categorySubtree(id)})`. */
export function categorySubtree(categoryId: number) {
  // UNION (not UNION ALL) also stops recursion if a cycle ever slipped in.
  return sql`with recursive subtree(id) as (
      select ${categoryId}
      union
      select c.id from ${categories} c join subtree s on c.parent_id = s.id
    ) select id from subtree`;
}
