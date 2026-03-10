import { eq, and, desc, gte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import {
  InsertUser, users,
  emailGroups, InsertEmailGroup,
  groupMembers, InsertGroupMember,
  schedules, InsertSchedule,
  sendHistory, InsertSendHistory,
  aiCache,
  aiPrompts, InsertAiPrompt,
  aiTokenUsage, InsertAiTokenUsage,
} from "../drizzle/schema";
import { ENV } from './_core/env';

let _db: ReturnType<typeof drizzle> | null = null;
let _pool: mysql.Pool | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _pool = mysql.createPool({
        uri: process.env.DATABASE_URL,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
        enableKeepAlive: true,
        keepAliveInitialDelay: 10000,
      });
      _db = drizzle(_pool);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ─── Users ───────────────────────────────────────────────────────────

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// ─── Email Groups ────────────────────────────────────────────────────

export async function getEmailGroups(userId: string) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(emailGroups).where(eq(emailGroups.userId, userId));
}

export async function createEmailGroup(data: InsertEmailGroup) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(emailGroups).values(data);
  return { id: result[0].insertId, ...data };
}

export async function deleteEmailGroup(id: number, userId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  // Delete members first
  await db.delete(groupMembers).where(eq(groupMembers.groupId, id));
  await db.delete(emailGroups).where(and(eq(emailGroups.id, id), eq(emailGroups.userId, userId)));
}

// ─── Group Members ───────────────────────────────────────────────────

export async function getGroupMembers(groupId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(groupMembers).where(eq(groupMembers.groupId, groupId));
}

export async function addGroupMember(data: InsertGroupMember) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(groupMembers).values(data);
  return { id: result[0].insertId, ...data };
}

export async function removeGroupMember(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.delete(groupMembers).where(eq(groupMembers.id, id));
}

// ─── Schedules ───────────────────────────────────────────────────────

export async function getSchedules(userId: string) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(schedules).where(eq(schedules.userId, userId));
}

export async function getAllActiveSchedules() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(schedules).where(eq(schedules.isActive, true));
}

export async function createSchedule(data: InsertSchedule) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(schedules).values(data);
  return { id: result[0].insertId, ...data };
}

export async function updateSchedule(id: number, userId: string, data: Partial<InsertSchedule>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(schedules).set(data).where(and(eq(schedules.id, id), eq(schedules.userId, userId)));
}

export async function updateScheduleActive(id: number, isActive: boolean) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(schedules).set({ isActive }).where(eq(schedules.id, id));
}

export async function updateScheduleLastSent(id: number, date: string) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(schedules).set({ lastSentAt: new Date(), lastSentDate: date }).where(eq(schedules.id, id));
}

export async function deleteSchedule(id: number, userId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.delete(schedules).where(and(eq(schedules.id, id), eq(schedules.userId, userId)));
}

// ─── Send History ────────────────────────────────────────────────────

export async function getSendHistory(userId: string) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(sendHistory).where(eq(sendHistory.userId, userId)).orderBy(desc(sendHistory.sentAt)).limit(100);
}

export async function createSendHistory(data: InsertSendHistory) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(sendHistory).values(data);
  return { id: result[0].insertId, ...data };
}

// ─── AI Cache ────────────────────────────────────────────────────────

export async function getAiCache(key: string): Promise<unknown | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(aiCache).where(eq(aiCache.key, key)).limit(1);
  return result.length > 0 ? result[0].data : null;
}

export async function setAiCache(key: string, data: unknown): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.insert(aiCache)
    .values({ key, data: data as any, generatedAt: new Date() })
    .onDuplicateKeyUpdate({ set: { data: data as any, generatedAt: new Date() } });
}

// ─── AI Prompts ──────────────────────────────────────────────────────

export const DEFAULT_PROMPTS: Record<string, string> = {
  classification: `Você é um assistente especializado em análise de notícias sobre o Flamengo para um clipping executivo.

Receberá uma lista de artigos jornalísticos e deverá classificar CADA UM com exatamente UM tema.

REGRAS OBRIGATÓRIAS:
1. CADA artigo deve aparecer EXATAMENTE UMA VEZ na resposta — sem repetições, sem omissões
2. Notícias do Flamengo: agrupe em 3 a 8 temas relevantes e específicos (máximo 30 caracteres por nome)
3. Notícias que NÃO são sobre o Flamengo (outros clubes, política, economia, etc.): tema = "Outros Assuntos"
4. Notícias do Flamengo sem tema específico: tema = "Outros Destaques"
5. Exemplos de bons temas: "Leonardo Jardim", "Final do Carioca", "Mercado de Transferências", "Filipe Luís", "Polêmicas", "Lesões", "Brasileirão"
6. Responda APENAS com JSON válido, sem texto adicional, sem markdown, sem explicações
7. O array "articles" deve ter EXATAMENTE o mesmo número de elementos que a lista recebida

FORMATO DE RESPOSTA (JSON puro):
{"articles":[{"id":"ID_AQUI","theme":"Nome do Tema"},{"id":"ID_AQUI","theme":"Nome do Tema"}]}`,

  summaries: `Você é um editor de clipping executivo do Flamengo.
Para cada categoria listada, escreva UM parágrafo curto (máximo 4 linhas, até 300 caracteres) resumindo o que está acontecendo naquele tema, com base nos títulos das notícias. Seja direto e informativo, como um editor de jornal. Não liste as manchetes — escreva um resumo narrativo.
Responda APENAS com JSON válido no formato:
{"summaries":[{"theme":"Nome da Categoria","summary":"Texto do resumo"}]}`,

  filter: `Todas as notícias são relevantes`,
};

export async function getAiPrompt(promptKey: string): Promise<{ promptText: string; updatedAt: Date; model: string } | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(aiPrompts).where(eq(aiPrompts.promptKey, promptKey)).limit(1);
  if (result.length > 0) return { promptText: result[0].promptText, updatedAt: result[0].updatedAt, model: result[0].model };
  // Return default if not in DB yet
  const defaultText = DEFAULT_PROMPTS[promptKey];
  if (defaultText) return { promptText: defaultText, updatedAt: new Date(), model: 'gpt-5-mini' };
  return null;
}

export async function setAiPrompt(promptKey: string, promptText: string, updatedBy?: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error('Database not available');
  await db.insert(aiPrompts)
    .values({ promptKey, promptText, model: 'gpt-5-mini', updatedBy: updatedBy ?? null, updatedAt: new Date(), createdAt: new Date() } as InsertAiPrompt)
    .onDuplicateKeyUpdate({ set: { promptText, model: 'gpt-5-mini', updatedBy: updatedBy ?? null, updatedAt: new Date() } });
}

export async function getAllAiPrompts() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(aiPrompts);
}

// ─── AI Token Usage ──────────────────────────────────────────────────

export async function recordTokenUsage(data: InsertAiTokenUsage): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.insert(aiTokenUsage).values(data);
}

export async function getTokenUsageStats(promptKey: string, days = 3): Promise<{ avgDailyTokens: number | null; hasEnoughData: boolean; promptUpdatedAt: Date | null }> {
  const db = await getDb();
  if (!db) return { avgDailyTokens: null, hasEnoughData: false, promptUpdatedAt: null };

  // Get prompt updated date
  const promptRow = await db.select().from(aiPrompts).where(eq(aiPrompts.promptKey, promptKey)).limit(1);
  const promptUpdatedAt = promptRow.length > 0 ? promptRow[0].updatedAt : null;

  // Check if prompt was updated less than 3 days ago
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);

  if (promptUpdatedAt && promptUpdatedAt > cutoff) {
    return { avgDailyTokens: null, hasEnoughData: false, promptUpdatedAt };
  }

  // Get usage from last 3 days
  const rows = await db.select().from(aiTokenUsage)
    .where(and(eq(aiTokenUsage.promptKey, promptKey), gte(aiTokenUsage.recordedAt, cutoff)))
    .orderBy(desc(aiTokenUsage.recordedAt));

  if (rows.length === 0) {
    return { avgDailyTokens: null, hasEnoughData: false, promptUpdatedAt };
  }

  // Group by day and compute average
  const byDay = new Map<string, number>();
  for (const row of rows) {
    const day = row.recordedAt.toISOString().slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + row.totalTokens);
  }

  const totalDays = byDay.size;
  const totalTokens = Array.from(byDay.values()).reduce((a, b) => a + b, 0);
  const avgDailyTokens = totalDays > 0 ? Math.round(totalTokens / totalDays) : null;

  return { avgDailyTokens, hasEnoughData: totalDays >= days, promptUpdatedAt };
}
