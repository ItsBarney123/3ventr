CREATE TABLE `geocode_cache` (
	`query` text PRIMARY KEY NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`display_name` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `watched_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`label` text NOT NULL,
	`url` text NOT NULL,
	`focus` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_watched_sources_user_created` ON `watched_sources` (`user_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `imported_events` ADD `end_at` text;--> statement-breakpoint
ALTER TABLE `imported_events` ADD `categories_json` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `imported_events` ADD `topics_json` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `profiles` ADD `topic_interests_json` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `profiles` ADD `custom_interests_json` text DEFAULT '[]' NOT NULL;