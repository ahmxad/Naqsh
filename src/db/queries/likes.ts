/** Writes for anonymous likes (src/server/likes.ts). Reads for readers live in public.ts. */
import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../client';
import { likes, posts } from '../schema';

/**
 * Add a like to a published post. The limit is checked in the same statement as the insert, so parallel
 * requests can't slip past it, and a repeated like changes nothing.
 */
export async function addLike(
  db: Db,
  like: { slug: string; voterHash: string; ipHash: string },
  limit: number,
  windowMs: number,
  now: Date,
): Promise<'added' | 'duplicate' | 'limited'> {
  const { slug, voterHash, ipHash } = like;
  const { meta } = await db.run(sql`
    insert into likes (post_id, voter_hash, ip_hash, created_at)
    select id, ${voterHash}, ${ipHash}, ${+now} from posts
    where slug = ${slug} and status = 'published'
      and (select count(*) from likes where ip_hash = ${ipHash} and created_at > ${+now - windowMs}) < ${limit}
    on conflict do nothing`);
  if (meta.changes > 0) {
    // Raw SQL: db.update(posts) would also bump updated_at, which readers see as the article's edit date.
    await db.run(sql`update posts set like_count = (select count(*) from likes where post_id = posts.id) where slug = ${slug}`);
    return 'added';
  }
  const existing = await db
    .select({ postId: likes.postId })
    .from(likes)
    .innerJoin(posts, eq(posts.id, likes.postId))
    .where(and(eq(posts.slug, slug), eq(likes.voterHash, voterHash)));
  return existing.length > 0 ? 'duplicate' : 'limited';
}
