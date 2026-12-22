CREATE TABLE `likes` (
	`post_id` integer NOT NULL,
	`voter_hash` text NOT NULL,
	`ip_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`post_id`, `voter_hash`),
	FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `likes_ip_created_idx` ON `likes` (`ip_hash`,`created_at`);--> statement-breakpoint
CREATE TABLE `login_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ip_hash` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `login_attempts_ip_created_idx` ON `login_attempts` (`ip_hash`,`created_at`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `posts` ADD `like_count` integer DEFAULT 0 NOT NULL;