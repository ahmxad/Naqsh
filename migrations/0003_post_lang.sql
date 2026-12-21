-- Hand-replaced before first apply: drizzle-kit generated a table rebuild that copied a not-yet-existing column
-- and, on D1 (foreign_keys stays ON inside the migration transaction), would cascade-delete notes and relations.
-- ADD COLUMN with a column CHECK is equivalent to schema.ts's posts_lang_valid and keeps every row in place.
ALTER TABLE `posts` ADD `lang` text DEFAULT 'en' NOT NULL CONSTRAINT `posts_lang_valid` CHECK(`lang` in ('en', 'ar'));
