/**
 * Database schema — single source of truth for tables, enums and constraints (CLAUDE.md §5).
 * After changing it: `npm run db:generate` (writes a migration), then `npm run db:migrate:local`.
 */
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

export const POST_STATUSES = ['draft', 'published'] as const;
export const SOURCE_KINDS = ['primary', 'secondary'] as const;
/** Article languages (BCP 47). Text direction is derived from the language (src/domain/language.ts). */
export const POST_LANGS = ['en', 'ar'] as const;

// Per-post presentation: allowed values, applied as data attributes that override tokens (src/styles/tokens.css).
/** standard: article with the connections panel beside it; centered: one column, connections below. */
export const POST_LAYOUTS = ['standard', 'centered'] as const;
/** lapis is the site accent; the others are `[data-accent]` blocks in tokens.css, contrast-checked in tests. */
export const POST_ACCENTS = ['lapis', 'madder', 'malachite', 'tyrian'] as const;
/** auto follows the reader's OS setting. */
export const POST_THEMES = ['auto', 'light', 'dark'] as const;
/** banner: full content width above the title; inset: within the text column, below the title. */
export const COVER_STYLES = ['banner', 'inset'] as const;

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(', '));
const nowMs = sql`(cast(unixepoch('subsec') * 1000 as integer))`;

const timestamps = {
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(nowMs),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(nowMs)
    .$onUpdateFn(() => new Date()),
};

/**
 * Images committed to the repository (ADR-003) under `path`, optimized into responsive images at build.
 * Alt text is required: every image must be described for screen readers.
 */
export const media = sqliteTable(
  'media',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** Repository path, e.g. src/assets/media/2026/house-of-wisdom-1a2b3c4d.jpg */
    path: text('path').notNull().unique(),
    alt: text('alt').notNull(),
    ...timestamps,
  },
  (t) => [check('media_alt_present', sql`trim(${t.alt}) <> ''`)],
);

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
    /** Set null: deleting an image leaves the post without a cover rather than blocking or deleting it. */
    coverMediaId: integer('cover_media_id').references(() => media.id, { onDelete: 'set null' }),
    coverStyle: text('cover_style', { enum: COVER_STYLES }).notNull().default('banner'),
    layout: text('layout', { enum: POST_LAYOUTS }).notNull().default('standard'),
    accent: text('accent', { enum: POST_ACCENTS }).notNull().default('lapis'),
    theme: text('theme', { enum: POST_THEMES }).notNull().default('auto'),
    /** Cached count of `likes` rows, recomputed on every like, so reading it never scans them. */
    likeCount: integer('like_count').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    check('posts_status_valid', sql`${t.status} in (${inList(POST_STATUSES)})`),
    check('posts_lang_valid', sql`${t.lang} in (${inList(POST_LANGS)})`),
    check('posts_cover_style_valid', sql`${t.coverStyle} in (${inList(COVER_STYLES)})`),
    check('posts_layout_valid', sql`${t.layout} in (${inList(POST_LAYOUTS)})`),
    check('posts_accent_valid', sql`${t.accent} in (${inList(POST_ACCENTS)})`),
    check('posts_theme_valid', sql`${t.theme} in (${inList(POST_THEMES)})`),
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

/**
 * Single row (id = 1) tracking whether the public site is behind the database: admin edits set
 * content_changed_at, the dashboard's "Rebuild site" sets rebuild_requested_at (ADR-004).
 */
export const siteStatus = sqliteTable(
  'site_status',
  {
    id: integer('id').primaryKey(),
    contentChangedAt: integer('content_changed_at', { mode: 'timestamp_ms' }),
    rebuildRequestedAt: integer('rebuild_requested_at', { mode: 'timestamp_ms' }),
  },
  (t) => [check('site_status_single_row', sql`${t.id} = 1`)],
);

/** Anonymous likes. Both hashes are keyed and change daily (src/server/likes.ts); an IP address is never stored. */
export const likes = sqliteTable(
  'likes',
  {
    postId: integer('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    /** IP + browser: one like per reader, post and day. */
    voterHash: text('voter_hash').notNull(),
    /** IP only, for the rate limit (a browser can change its user agent). */
    ipHash: text('ip_hash').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.voterHash] }), index('likes_ip_created_idx').on(t.ipHash, t.createdAt)],
);

/** Signed-in admin sessions. Only the token's hash is stored, so a database leak can't be used to sign in. */
export const sessions = sqliteTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }).notNull(),
});

/** Recent sign-in attempts per hashed IP, for the lockout; cleared by a successful sign-in. */
export const loginAttempts = sqliteTable(
  'login_attempts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ipHash: text('ip_hash').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('login_attempts_ip_created_idx').on(t.ipHash, t.createdAt)],
);
