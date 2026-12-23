/** The connection graph, shared by the public (published only) and admin (everything) queries. */
import { and, eq } from 'drizzle-orm';
import { alias, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import type { Db } from '../client';
import { postCategories, posts, relations, relationTypes } from '../schema';

export async function graphRows(db: Db, { publishedOnly }: { publishedOnly: boolean }) {
  const from = alias(posts, 'from_post');
  const to = alias(posts, 'to_post');
  const visible = (status: AnySQLiteColumn) => (publishedOnly ? eq(status, 'published') : undefined);
  // Not db.batch for joined reads (CLAUDE.md → Database rules).
  const [nodes, edges, filed] = await Promise.all([
    db.select({ id: posts.id, slug: posts.slug, title: posts.title, lang: posts.lang, status: posts.status }).from(posts).where(visible(posts.status)).orderBy(posts.id),
    db
      .select({ id: relations.id, from: relations.fromPostId, to: relations.toPostId, label: relationTypes.label })
      .from(relations)
      .innerJoin(relationTypes, eq(relations.typeId, relationTypes.id))
      .innerJoin(from, eq(from.id, relations.fromPostId))
      .innerJoin(to, eq(to.id, relations.toPostId))
      .where(and(visible(from.status), visible(to.status)))
      .orderBy(relations.id),
    db
      .select({ postId: postCategories.postId, categoryId: postCategories.categoryId })
      .from(postCategories)
      .innerJoin(posts, eq(postCategories.postId, posts.id))
      .where(visible(posts.status)),
  ]);
  return { nodes, edges, filed };
}
