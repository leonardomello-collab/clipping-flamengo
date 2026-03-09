/**
 * server/authDb.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Database helpers for the custom auth system (app_users, invites, password_reset_tokens).
 */
import { getDb } from "./db";
import { appUsers, invites, passwordResetTokens } from "../drizzle/schema";
import { eq, and, isNull, gt } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { nanoid } from "nanoid";

async function db() {
  const database = await getDb();
  if (!database) throw new Error('[authDb] Database not available');
  return database;
}

// ─── App Users ────────────────────────────────────────────────────────────────

export async function findAppUserByEmail(email: string) {
  const rows = await (await db()).select().from(appUsers).where(eq(appUsers.email, email.toLowerCase().trim())).limit(1);
  return rows[0] ?? null;
}

export async function findAppUserById(id: number) {
  const rows = await (await db()).select().from(appUsers).where(eq(appUsers.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function getAllAppUsers() {
  return (await db()).select({
    id: appUsers.id,
    name: appUsers.name,
    email: appUsers.email,
    role: appUsers.role,
    isActive: appUsers.isActive,
    createdAt: appUsers.createdAt,
    lastLoginAt: appUsers.lastLoginAt,
  }).from(appUsers).orderBy(appUsers.createdAt);
}

export async function createAppUser(data: {
  name: string;
  email: string;
  password: string;
  role: "validador" | "editor" | "administrador";
}) {
  const passwordHash = await bcrypt.hash(data.password, 12);
  const result = await (await db()).insert(appUsers).values({
    name: data.name,
    email: data.email.toLowerCase().trim(),
    passwordHash,
    role: data.role,
    isActive: true,
  });
  return result;
}

export async function verifyAppUserPassword(email: string, password: string) {
  const user = await findAppUserByEmail(email);
  if (!user || !user.isActive) return null;
  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) return null;
  // Update lastLoginAt
  await (await db()).update(appUsers).set({ lastLoginAt: new Date() }).where(eq(appUsers.id, user.id));
  return user;
}

export async function updateAppUserRole(userId: number, role: "validador" | "editor" | "administrador") {
  return (await db()).update(appUsers).set({ role }).where(eq(appUsers.id, userId));
}

export async function deactivateAppUser(userId: number) {
  return (await db()).update(appUsers).set({ isActive: false }).where(eq(appUsers.id, userId));
}

export async function updateAppUserPassword(userId: number, newPassword: string) {
  const passwordHash = await bcrypt.hash(newPassword, 12);
  return (await db()).update(appUsers).set({ passwordHash }).where(eq(appUsers.id, userId));
}

export async function reactivateAppUser(userId: number, data: {
  name: string;
  password: string;
  role: "validador" | "editor" | "administrador";
}) {
  const passwordHash = await bcrypt.hash(data.password, 12);
  return (await db()).update(appUsers).set({
    name: data.name,
    passwordHash,
    role: data.role,
    isActive: true,
    lastLoginAt: null,
  }).where(eq(appUsers.id, userId));
}

// ─── Invites ──────────────────────────────────────────────────────────────────

export async function createInvite(data: {
  role: "validador" | "editor" | "administrador";
  createdBy: number;
}) {
  const token = nanoid(32);
  const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000); // 72 hours
  await (await db()).insert(invites).values({
    token,
    role: data.role,
    createdBy: data.createdBy,
    expiresAt,
  });
  return token;
}

export async function findValidInvite(token: string) {
  const now = new Date();
  const rows = await (await db()).select().from(invites).where(
    and(
      eq(invites.token, token),
      isNull(invites.usedAt),
      gt(invites.expiresAt, now)
    )
  ).limit(1);
  return rows[0] ?? null;
}

export async function markInviteUsed(token: string, usedBy: number) {
  return (await db()).update(invites).set({ usedAt: new Date(), usedBy }).where(eq(invites.token, token));
}

export async function getInvitesByAdmin(createdBy: number) {
  return (await db()).select().from(invites).where(eq(invites.createdBy, createdBy)).orderBy(invites.createdAt);
}

/** Returns all pending (unused, not expired) invites created by any admin */
export async function listActiveInvites() {
  const now = new Date();
  return (await db())
    .select()
    .from(invites)
    .where(and(isNull(invites.usedAt), gt(invites.expiresAt, now)))
    .orderBy(invites.createdAt);
}

export async function deleteInvite(id: number) {
  return (await db()).delete(invites).where(eq(invites.id, id));
}

// ─── Password Reset Tokens ────────────────────────────────────────────────────

export async function createPasswordResetToken(userId: number) {
  // Invalidate any existing unused tokens for this user
  await (await db()).update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.usedAt)));

  const token = nanoid(48);
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
  await (await db()).insert(passwordResetTokens).values({ userId, token, expiresAt });
  return token;
}

export async function findValidResetToken(token: string) {
  const now = new Date();
  const rows = await (await db()).select().from(passwordResetTokens).where(
    and(
      eq(passwordResetTokens.token, token),
      isNull(passwordResetTokens.usedAt),
      gt(passwordResetTokens.expiresAt, now)
    )
  ).limit(1);
  return rows[0] ?? null;
}

export async function markResetTokenUsed(token: string) {
  return (await db()).update(passwordResetTokens).set({ usedAt: new Date() }).where(eq(passwordResetTokens.token, token));
}
