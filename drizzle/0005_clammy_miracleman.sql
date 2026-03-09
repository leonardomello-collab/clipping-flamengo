CREATE INDEX `idx_email_groups_userId` ON `email_groups` (`userId`);--> statement-breakpoint
CREATE INDEX `idx_group_members_groupId` ON `group_members` (`groupId`);--> statement-breakpoint
CREATE INDEX `idx_schedules_userId` ON `schedules` (`userId`);--> statement-breakpoint
CREATE INDEX `idx_send_history_userId_sentAt` ON `send_history` (`userId`,`sentAt`);