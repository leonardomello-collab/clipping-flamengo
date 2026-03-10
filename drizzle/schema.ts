import { int, mysqlEnum, mysqlTable, text, timestamp, varchar, boolean, json, bigint, index } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * Email groups for organizing recipients
 */
export const emailGroups = mysqlTable("email_groups", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  userId: varchar("userId", { length: 128 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => [index("idx_email_groups_userId").on(t.userId)]);

export type EmailGroup = typeof emailGroups.$inferSelect;
export type InsertEmailGroup = typeof emailGroups.$inferInsert;

/**
 * Members of email groups
 */
export const groupMembers = mysqlTable("group_members", {
  id: int("id").autoincrement().primaryKey(),
  groupId: int("groupId").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => [index("idx_group_members_groupId").on(t.groupId)]);

export type GroupMember = typeof groupMembers.$inferSelect;
export type InsertGroupMember = typeof groupMembers.$inferInsert;

/**
 * Scheduled sends - automatic email dispatches
 * Supports multiple days of week, multiple times, and multiple groups
 */
export const schedules = mysqlTable("schedules", {
  id: int("id").autoincrement().primaryKey(),
  scheduleTime: varchar("scheduleTime", { length: 5 }).notNull(), // HH:mm format (primary, for backward compat)
  scheduleTimes: json("scheduleTimes"), // string[] of HH:mm — multiple times per day
  daysOfWeek: json("daysOfWeek"), // number[] 0=Sun,1=Mon,...,6=Sat — null means every day
  groupId: int("groupId").notNull(), // primary group (backward compat)
  groupIds: json("groupIds"), // number[] — multiple groups
  templateId: int("templateId"),
  isActive: boolean("isActive").default(true).notNull(),
  lastSentAt: timestamp("lastSentAt"),
  lastSentDate: varchar("lastSentDate", { length: 10 }), // YYYY-MM-DD to track daily sends
  userId: varchar("userId", { length: 128 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => [index("idx_schedules_userId").on(t.userId)]);

export type Schedule = typeof schedules.$inferSelect;
export type InsertSchedule = typeof schedules.$inferInsert;

/**
 * Send history - log of all email sends (manual and scheduled)
 */
export const sendHistory = mysqlTable("send_history", {
  id: int("id").autoincrement().primaryKey(),
  subject: varchar("subject", { length: 500 }).notNull(),
  recipientCount: int("recipientCount").notNull(),
  successCount: int("successCount").default(0).notNull(),
  failedCount: int("failedCount").default(0).notNull(),
  groupName: varchar("groupName", { length: 255 }),
  scheduleId: int("scheduleId"),
  sendType: mysqlEnum("sendType", ["manual", "scheduled", "test"]).default("manual").notNull(),
  status: mysqlEnum("status", ["success", "partial", "failed"]).default("success").notNull(),
  details: json("details"), // JSON with per-recipient results
  userId: varchar("userId", { length: 128 }).notNull(),
  sentAt: timestamp("sentAt").defaultNow().notNull(),
}, (t) => [index("idx_send_history_userId_sentAt").on(t.userId, t.sentAt)]);

export type SendHistory = typeof sendHistory.$inferSelect;
export type InsertSendHistory = typeof sendHistory.$inferInsert;

/**
 * AI-generated cache: word cloud and category summaries
 * Regenerated every 15 minutes during BigQuery sync
 */
export const aiCache = mysqlTable("ai_cache", {
  id: int("id").autoincrement().primaryKey(),
  key: varchar("key", { length: 128 }).notNull().unique(), // e.g. "word_cloud", "summaries"
  data: json("data").notNull(), // JSON payload
  generatedAt: timestamp("generatedAt").defaultNow().notNull(),
});

export type AiCache = typeof aiCache.$inferSelect;
export type InsertAiCache = typeof aiCache.$inferInsert;

/**
 * Application users — own auth system (email + password, role-based)
 * Separate from the Manus OAuth `users` table.
 */
export const appUsers = mysqlTable("app_users", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  passwordHash: text("passwordHash").notNull(),
  role: mysqlEnum("role", ["validador", "editor", "administrador"]).default("validador").notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastLoginAt: timestamp("lastLoginAt"),
});

export type AppUser = typeof appUsers.$inferSelect;
export type InsertAppUser = typeof appUsers.$inferInsert;

/**
 * Invite tokens — single-use links generated by admins to create new accounts
 */
export const invites = mysqlTable("invites", {
  id: int("id").autoincrement().primaryKey(),
  token: varchar("token", { length: 128 }).notNull().unique(),
  role: mysqlEnum("role", ["validador", "editor", "administrador"]).default("validador").notNull(),
  createdBy: int("createdBy").notNull(), // app_users.id of the admin who created it
  usedAt: timestamp("usedAt"),
  usedBy: int("usedBy"), // app_users.id of the user who used it
  expiresAt: timestamp("expiresAt").notNull(), // 7 days by default
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Invite = typeof invites.$inferSelect;
export type InsertInvite = typeof invites.$inferInsert;

/**
 * Password reset tokens — single-use, expires in 1 hour
 */
export const passwordResetTokens = mysqlTable("password_reset_tokens", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(), // app_users.id
  token: varchar("token", { length: 128 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  usedAt: timestamp("usedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
export type InsertPasswordResetToken = typeof passwordResetTokens.$inferInsert;

/**
 * AI Prompts — editable prompts for classification, summaries and filter
 * Managed by admins via the Intelligence tab
 */
export const aiPrompts = mysqlTable("ai_prompts", {
  id: int("id").autoincrement().primaryKey(),
  promptKey: varchar("promptKey", { length: 64 }).notNull().unique(), // 'classification' | 'summaries' | 'filter'
  promptText: text("promptText").notNull(),
  model: varchar("model", { length: 64 }).default("gpt-4o-mini").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  updatedBy: int("updatedBy"), // app_users.id
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type AiPrompt = typeof aiPrompts.$inferSelect;
export type InsertAiPrompt = typeof aiPrompts.$inferInsert;

/**
 * AI Token Usage — tracks token consumption per prompt per sync run
 */
export const aiTokenUsage = mysqlTable("ai_token_usage", {
  id: int("id").autoincrement().primaryKey(),
  promptKey: varchar("promptKey", { length: 64 }).notNull(), // 'classification' | 'summaries' | 'filter'
  inputTokens: int("inputTokens").default(0).notNull(),
  outputTokens: int("outputTokens").default(0).notNull(),
  totalTokens: int("totalTokens").default(0).notNull(),
  recordedAt: timestamp("recordedAt").defaultNow().notNull(),
}, (t) => [index("idx_ai_token_usage_promptKey_recordedAt").on(t.promptKey, t.recordedAt)]);

export type AiTokenUsage = typeof aiTokenUsage.$inferSelect;
export type InsertAiTokenUsage = typeof aiTokenUsage.$inferInsert;
