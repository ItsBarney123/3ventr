CREATE TABLE `event_catalog` (
	`id` text PRIMARY KEY NOT NULL,
	`canonical_key` text NOT NULL,
	`payload_json` text NOT NULL,
	`start_at` text NOT NULL,
	`end_at` text,
	`location_status` text NOT NULL,
	`verification_status` text NOT NULL,
	`first_seen_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `event_catalog_canonical_key_unique` ON `event_catalog` (`canonical_key`);--> statement-breakpoint
CREATE INDEX `idx_event_catalog_start` ON `event_catalog` (`start_at`);--> statement-breakpoint
CREATE INDEX `idx_event_catalog_location_status` ON `event_catalog` (`location_status`,`start_at`);--> statement-breakpoint
CREATE TABLE `event_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`user_id` text NOT NULL,
	`reason` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`snapshot_json` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_event_reports_event_created` ON `event_reports` (`event_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_event_reports_user_created` ON `event_reports` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `request_rate_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`window_started_at` integer NOT NULL,
	`count` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `event_actions` ADD `snapshot_json` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `event_actions` ADD `created_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `geocode_cache` ADD `country_code` text;--> statement-breakpoint
ALTER TABLE `geocode_cache` ADD `locality` text;--> statement-breakpoint
ALTER TABLE `geocode_cache` ADD `precision` text DEFAULT 'unknown' NOT NULL;