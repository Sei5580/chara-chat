ALTER TABLE `characters` ADD COLUMN `image_sha256` text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `image_uploads` (
	`id` text PRIMARY KEY NOT NULL,
	`character_id` integer NOT NULL,
	`total_chars` integer NOT NULL,
	`total_sha256` text NOT NULL,
	`chunk_count` integer NOT NULL,
	`mime` text DEFAULT '' NOT NULL,
	`chunks` text DEFAULT '{}' NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL
);
