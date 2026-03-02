CREATE TABLE `email_groups` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`userId` varchar(128) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `email_groups_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `group_members` (
	`id` int AUTO_INCREMENT NOT NULL,
	`groupId` int NOT NULL,
	`name` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `group_members_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `schedules` (
	`id` int AUTO_INCREMENT NOT NULL,
	`scheduleTime` varchar(5) NOT NULL,
	`groupId` int NOT NULL,
	`templateId` int,
	`isActive` boolean NOT NULL DEFAULT true,
	`lastSentAt` timestamp,
	`lastSentDate` varchar(10),
	`userId` varchar(128) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `schedules_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `send_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`subject` varchar(500) NOT NULL,
	`recipientCount` int NOT NULL,
	`successCount` int NOT NULL DEFAULT 0,
	`failedCount` int NOT NULL DEFAULT 0,
	`groupName` varchar(255),
	`scheduleId` int,
	`sendType` enum('manual','scheduled','test') NOT NULL DEFAULT 'manual',
	`status` enum('success','partial','failed') NOT NULL DEFAULT 'success',
	`details` json,
	`userId` varchar(128) NOT NULL,
	`sentAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `send_history_id` PRIMARY KEY(`id`)
);
