ALTER TABLE `imported_events` ADD `location_status` text DEFAULT 'unverified' NOT NULL;--> statement-breakpoint
ALTER TABLE `imported_events` ADD `verification_status` text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `imported_events` ADD `location_source` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `imported_events` ADD `location_checked_at` integer;--> statement-breakpoint
ALTER TABLE `imported_events` ADD `country_code` text;