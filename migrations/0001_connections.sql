CREATE TABLE `relation_types` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`key` text NOT NULL,
	`label` text NOT NULL,
	`inverse_label` text NOT NULL,
	`symmetric` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	CONSTRAINT "relation_types_symmetric_label" CHECK("relation_types"."symmetric" = 0 or "relation_types"."inverse_label" = "relation_types"."label")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `relation_types_key_unique` ON `relation_types` (`key`);--> statement-breakpoint
CREATE TABLE `relations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`from_post_id` integer NOT NULL,
	`to_post_id` integer NOT NULL,
	`type_id` integer NOT NULL,
	`note` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`from_post_id`) REFERENCES `posts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`to_post_id`) REFERENCES `posts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`type_id`) REFERENCES `relation_types`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "relations_no_self_link" CHECK("relations"."from_post_id" <> "relations"."to_post_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `relations_from_to_type_unique` ON `relations` (`from_post_id`,`to_post_id`,`type_id`);--> statement-breakpoint
CREATE INDEX `relations_to_idx` ON `relations` (`to_post_id`);--> statement-breakpoint
CREATE INDEX `relations_type_idx` ON `relations` (`type_id`);