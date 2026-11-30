CREATE TABLE `event_actions` (
	`user_id` text NOT NULL,
	`event_id` text NOT NULL,
	`action` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `event_id`)
);
--> statement-breakpoint
CREATE INDEX `idx_event_actions_user_updated` ON `event_actions` (`user_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `imported_events` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`venue` text NOT NULL,
	`address` text NOT NULL,
	`district` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`start_at` text NOT NULL,
	`price_huf` integer NOT NULL,
	`category` text NOT NULL,
	`popularity` integer NOT NULL,
	`source` text NOT NULL,
	`source_url` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_imported_events_owner_start` ON `imported_events` (`owner_id`,`start_at`);--> statement-breakpoint
CREATE TABLE `profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`occupation` text NOT NULL,
	`interests_json` text NOT NULL,
	`max_price_huf` integer NOT NULL,
	`home_location` text NOT NULL,
	`home_lat` real NOT NULL,
	`home_lng` real NOT NULL,
	`radius_km` real NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `search_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`query` text NOT NULL,
	`location` text NOT NULL,
	`filters_json` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_search_history_user_created` ON `search_history` (`user_id`,`created_at`);