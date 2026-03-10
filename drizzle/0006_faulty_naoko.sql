CREATE TABLE `ai_prompts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`promptKey` varchar(64) NOT NULL,
	`promptText` text NOT NULL,
	`model` varchar(64) NOT NULL DEFAULT 'gpt-4o-mini',
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`updatedBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `ai_prompts_id` PRIMARY KEY(`id`),
	CONSTRAINT `ai_prompts_promptKey_unique` UNIQUE(`promptKey`)
);
--> statement-breakpoint
CREATE TABLE `ai_token_usage` (
	`id` int AUTO_INCREMENT NOT NULL,
	`promptKey` varchar(64) NOT NULL,
	`inputTokens` int NOT NULL DEFAULT 0,
	`outputTokens` int NOT NULL DEFAULT 0,
	`totalTokens` int NOT NULL DEFAULT 0,
	`recordedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `ai_token_usage_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_ai_token_usage_promptKey_recordedAt` ON `ai_token_usage` (`promptKey`,`recordedAt`);