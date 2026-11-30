ALTER TABLE `watched_sources` ADD `status` text DEFAULT 'pending' NOT NULL;
--> statement-breakpoint
ALTER TABLE `watched_sources` ADD `status_message` text DEFAULT 'Feldolgozásra vár.' NOT NULL;
--> statement-breakpoint
ALTER TABLE `watched_sources` ADD `confidence` integer;
--> statement-breakpoint
ALTER TABLE `watched_sources` ADD `evidence_json` text DEFAULT '[]' NOT NULL;
--> statement-breakpoint
ALTER TABLE `watched_sources` ADD `checked_at` integer;
