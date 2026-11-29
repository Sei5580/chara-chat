ALTER TABLE `characters` ADD COLUMN `auto_topic_request` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `groups` ADD COLUMN `auto_topic_request` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `schedules` ADD COLUMN `auto_topic_unrelated` text DEFAULT 'sometimes' NOT NULL;
--> statement-breakpoint
ALTER TABLE `schedules` ADD COLUMN `auto_topic_request` text DEFAULT '' NOT NULL;
