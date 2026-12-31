ALTER TABLE `tasks` ADD `assignee_ids` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `tasks` ADD `department_ids` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
UPDATE `tasks` SET `assignee_ids` = json_array(`assignee_id`) WHERE `assignee_id` IS NOT NULL;--> statement-breakpoint
UPDATE `tasks` SET `department_ids` = json_array(`department_id`) WHERE `department_id` IS NOT NULL;
