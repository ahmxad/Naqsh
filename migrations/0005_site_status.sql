CREATE TABLE `site_status` (
	`id` integer PRIMARY KEY NOT NULL,
	`content_changed_at` integer,
	`rebuild_requested_at` integer,
	CONSTRAINT "site_status_single_row" CHECK("site_status"."id" = 1)
);
