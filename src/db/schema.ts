/**
 * Database schema — single source of truth for tables, enums and constraints (CLAUDE.md §5).
 * After changing it: `npm run db:generate` (writes a migration), then `npm run db:migrate:local`.
 * Media and presentation (Phase 6), likes and sessions (Phase 7) come later.
 */
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

export const POST_STATUSES = ['draft', 'published'] as const;
export const SOURCE_KINDS = ['primary', 'secondary'] as const;
/** Article languages (BCP 47). Text direction is derived from the language (src/domain/language.ts). */
export const POST_LANGS = ['en', 'ar'] as const;

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(', '));
const nowMs = sql`(cast(unixepoch('subsec') * 1000 as integer))`;

const timestamps = {
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(nowMs),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(nowMs)
    .$onUpdateFn(() => new Date()),
};

export const posts = sqliteTable(
  'posts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    subtitle: text('subtitle'),
    excerpt: text('excerpt'),
    /** Markdown; notes are referenced as [^key]. */
    body: text('body').notNull().default(''),
    lang: text('lang', { enum: POST_LANGS }).notNull().default('en'),
    status: text('status', { enum: POST_STATUSES }).notNull().default('draft'),
    publishedAt: integer('published_at', { mode: 'timestamp_ms' }),
    ...timestamps,
  },
  (t) => [
    check('posts_status_valid', sql`${t.status} in (${inList(POST_STATUSES)})`),
    check('posts_lang_valid', sql`${t.lang} in (${inList(POST_LANGS)})`),
    check('posts_published_has_date', sql`${t.status} <> 'published' or ${t.publishedAt} is not null`),
    index('posts_status_published_at_idx').on(t.status, t.publishedAt),
  ],
);

export const categories = sqliteTable(
  'categories',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** Null for top-level categories. A category with children cannot be deleted. */
    parentId: integer('parent_id').references((): AnySQLiteColumn => categories.id, { onDelete: 'restrict' }),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    // Slugs are unique among siblings. SQLite treats NULLs as distinct, so top-level slugs need their own partial index.
    uniqueIndex('categories_parent_slug_unique').on(t.parentId, t.slug),
    uniqueIndex('categories_root_slug_unique').on(t.slug).where(sql`parent_id is null`),
    index('categories_parent_idx').on(t.parentId),
    check('categories_not_own_parent', sql`${t.parentId} is null or ${t.parentId} <> ${t.id}`),
  ],
);

export const postCategories = sqliteTable(
  'post_categories',
  {
    postId: integer('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    /** Restrict: a category that still holds posts cannot be deleted (no silent orphans). */
    categoryId: integer('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
  },
  (t) => [primaryKey({ columns: [t.postId, t.categoryId] }), index('post_categories_category_idx').on(t.categoryId)],
);

export const sources = sqliteTable(
  'sources',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    kind: text('kind', { enum: SOURCE_KINDS }).notNull(),
    title: text('title').notNull(),
    authors: text('authors'),
    publisher: text('publisher'),
    /** Date as written, e.g. "c. 987 CE" or "1998". */
    published: text('published'),
    /** Sortable year; negative for BCE. */
    year: integer('year'),
    url: text('url'),
    archiveUrl: text('archive_url'),
    /** ISO date (YYYY-MM-DD) an online source was last checked. */
    accessedAt: text('accessed_at'),
    notes: text('notes'),
    ...timestamps,
  },
  (t) => [check('sources_kind_valid', sql`${t.kind} in (${inList(SOURCE_KINDS)})`)],
);

/** Footnotes and citations: a note cites a source (with locator/quote) and/or carries commentary. */
export const notes = sqliteTable(
  'notes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    postId: integer('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    /** Referenced from the post body as [^key]. */
    key: text('key').notNull(),
    /** Restrict: a source that is still cited cannot be deleted. */
    sourceId: integer('source_id').references(() => sources.id, { onDelete: 'restrict' }),
    /** Page, folio, chapter… */
    locator: text('locator'),
    quote: text('quote'),
    text: text('text'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('notes_post_key_unique').on(t.postId, t.key),
    index('notes_source_idx').on(t.sourceId),
    check('notes_has_content', sql`${t.sourceId} is not null or ${t.text} is not null`),
    check('notes_key_format', sql`${t.key} <> '' and ${t.key} not glob '*[^A-Za-z0-9_-]*'`),
  ],
);

/**
 * Kinds of historical connection. Rows, not an enum: a new kind is an insert, not a migration.
 * A relation (from → to) reads "to is from's <label>"; on the `to` post, `from` is shown with `inverse_label`.
 * Symmetric kinds use the same label both ways and are stored once with from < to (src/domain/connections.ts).
 */
export const relationTypes = sqliteTable(
  'relation_types',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    key: text('key').notNull().unique(),
    label: text('label').notNull(),
    inverseLabel: text('inverse_label').notNull(),
    symmetric: integer('symmetric', { mode: 'boolean' }).notNull().default(false),
    ...timestamps,
  },
  (t) => [check('relation_types_symmetric_label', sql`${t.symmetric} = 0 or ${t.inverseLabel} = ${t.label}`)],
);

/** A typed connection between two posts, stored once; backlinks are derived by querying `to_post_id`. */
export const relations = sqliteTable(
  'relations',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    fromPostId: integer('from_post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    toPostId: integer('to_post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    /** Restrict: a kind still in use cannot be deleted. */
    typeId: integer('type_id')
      .notNull()
      .references(() => relationTypes.id, { onDelete: 'restrict' }),
    note: text('note'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('relations_from_to_type_unique').on(t.fromPostId, t.toPostId, t.typeId),
    index('relations_to_idx').on(t.toPostId),
    index('relations_type_idx').on(t.typeId),
    check('relations_no_self_link', sql`${t.fromPostId} <> ${t.toPostId}`),
  ],
);
