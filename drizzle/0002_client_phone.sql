ALTER TABLE `clients` ADD `phone` text;--> statement-breakpoint
CREATE UNIQUE INDEX `clients_phone_unique` ON `clients` (`phone`);