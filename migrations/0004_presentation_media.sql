-- Hand-replaced before first apply: drizzle-kit generated a posts table rebuild, which on D1 (foreign_keys stays ON
-- inside the migration transaction) would cascade-delete notes and relations. ADD COLUMN with column CHECKs is
-- equivalent to schema.ts's posts_*_valid checks and keeps every row in place.
CREATE TABLE `media` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`path` text NOT NULL,
	`alt` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	CONSTRAINT "media_alt_present" CHECK(trim("media"."alt") <> '')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `media_path_unique` ON `media` (`path`);--> statement-breakpoint
ALTER TABLE `posts` ADD `cover_media_id` integer REFERENCES `media`(`id`) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `posts` ADD `cover_style` text DEFAULT 'banner' NOT NULL CONSTRAINT `posts_cover_style_valid` CHECK(`cover_style` in ('banner', 'inset'));--> statement-breakpoint
ALTER TABLE `posts` ADD `layout` text DEFAULT 'standard' NOT NULL CONSTRAINT `posts_layout_valid` CHECK(`layout` in ('standard', 'centered'));--> statement-breakpoint
ALTER TABLE `posts` ADD `accent` text DEFAULT 'lapis' NOT NULL CONSTRAINT `posts_accent_valid` CHECK(`accent` in ('lapis', 'madder', 'malachite', 'tyrian'));--> statement-breakpoint
ALTER TABLE `posts` ADD `theme` text DEFAULT 'auto' NOT NULL CONSTRAINT `posts_theme_valid` CHECK(`theme` in ('auto', 'light', 'dark'));
