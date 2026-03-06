import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { z } from "zod";
import nodemailer from "nodemailer";
import {
  getEmailGroups, createEmailGroup, deleteEmailGroup,
  getGroupMembers, addGroupMember, removeGroupMember,
  getSchedules, createSchedule, updateScheduleActive, deleteSchedule,
  getSendHistory, createSendHistory,
} from "./db";
import { fetchNewsFromSupabase } from "./supabaseNews";
import { syncBigQueryToSupabase } from "./bigquerySync";

// Configurar transporter do Nodemailer
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.GMAIL_USER || 'ascomflamengo@gmail.com',
    pass: process.env.GMAIL_APP_PASSWORD || 'rgfeiwutmbaxbsjb',
  },
});

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  // ─── News (from Supabase) ────────────────────────────────────────
  news: router({
    list: publicProcedure.query(async () => {
      return fetchNewsFromSupabase();
    }),

    sync: publicProcedure.mutation(async () => {
      return syncBigQueryToSupabase();
    }),

    // Gera nuvem de palavras via ChatGPT com base nos títulos das notícias
    wordCloud: publicProcedure
      .input(z.array(z.string())) // array de títulos
      .mutation(async ({ input }) => {
        const { ENV } = await import("./_core/env");
        if (!ENV.openaiApiKey || input.length === 0) {
          return [] as { word: string; weight: number }[];
        }

        const titlesText = input.join('\n');
        const systemMsg = `Você é um analista de mídia especializado em Flamengo.
Analise os títulos de notícias abaixo e extraia as 30 palavras ou expressões mais relevantes e recorrentes (nomes de pessoas, clubes, eventos, temas). Exclua artigos, preposições e palavras genéricas ("que", "de", "com", "para", "uma", "um", "em", "o", "a", "e", "é", "do", "da", "no", "na", "os", "as", "ao", "se", "por", "mas", "ou", "foi", "são", "ser", "ter", "tem", "mais", "sobre", "após", "antes", "após", "como", "já", "não", "também", "após").
Atribua um peso de 1 a 10 para cada palavra baseado na frequência e importância.
Responda APENAS com JSON válido no formato:
{"words":[{"word":"Filipe Luís","weight":9},{"word":"Jorginho","weight":7}]}`;

        try {
          const res = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${ENV.openaiApiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model: "gpt-5-mini",
              messages: [
                { role: "system", content: systemMsg },
                { role: "user", content: `Títulos das notícias:\n${titlesText}` },
              ],
              max_completion_tokens: 2000,
              response_format: { type: "json_object" },
            }),
          });

          if (!res.ok) {
            console.error("[wordCloud] OpenAI error:", await res.text());
            return [] as { word: string; weight: number }[];
          }

          const data = await res.json();
          const content = data.choices?.[0]?.message?.content ?? "{}";
          const parsed = JSON.parse(content) as { words?: { word: string; weight: number }[] };
          return parsed.words ?? [];
        } catch (err: any) {
          console.error("[wordCloud] Error:", err.message);
          return [] as { word: string; weight: number }[];
        }
      }),

    // Gera resumos editoriais de cada categoria via ChatGPT
    generateSummaries: publicProcedure
      .input(z.array(z.object({
        theme: z.string(),
        titles: z.array(z.string()),
      })))
      .mutation(async ({ input }) => {
        const { ENV } = await import("./_core/env");
        if (!ENV.openaiApiKey) {
          // Fallback sem IA
          return input.map(g => ({ theme: g.theme, summary: g.titles.join(' | ') }));
        }

        const prompt = input.map(g =>
          `Categoria: ${g.theme}\nNotícias:\n${g.titles.map((t, i) => `${i + 1}. ${t}`).join('\n')}`
        ).join('\n\n');

        const systemMsg = `Você é um editor de clipping executivo do Flamengo.
Para cada categoria listada, escreva UM parágrafo curto (máximo 4 linhas, até 300 caracteres) resumindo o que está acontecendo naquele tema, com base nos títulos das notícias. Seja direto e informativo, como um editor de jornal. Não liste as manchetes — escreva um resumo narrativo.
Responda APENAS com JSON válido no formato:
{"summaries":[{"theme":"Nome da Categoria","summary":"Texto do resumo"}]}`;

        try {
          const res = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${ENV.openaiApiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model: "gpt-5-mini",
              messages: [
                { role: "system", content: systemMsg },
                { role: "user", content: prompt },
              ],
              max_completion_tokens: 4000,
              response_format: { type: "json_object" },
            }),
          });

          if (!res.ok) {
            const err = await res.text();
            console.error("[generateSummaries] OpenAI error:", err);
            return input.map(g => ({ theme: g.theme, summary: g.titles.slice(0, 3).join(' | ') }));
          }

          const data = await res.json();
          const content = data.choices?.[0]?.message?.content ?? "{}";
          const parsed = JSON.parse(content) as { summaries?: { theme: string; summary: string }[] };

          if (parsed.summaries && Array.isArray(parsed.summaries)) {
            // Garantir que todas as categorias tenham resumo
            const summaryMap = new Map(parsed.summaries.map(s => [s.theme, s.summary]));
            return input.map(g => ({
              theme: g.theme,
              summary: summaryMap.get(g.theme) || g.titles.slice(0, 3).join(' | '),
            }));
          }

          return input.map(g => ({ theme: g.theme, summary: g.titles.slice(0, 3).join(' | ') }));
        } catch (err: any) {
          console.error("[generateSummaries] Error:", err.message);
          return input.map(g => ({ theme: g.theme, summary: g.titles.slice(0, 3).join(' | ') }));
        }
      }),
  }),

  // ─── Email Groups ────────────────────────────────────────────────
  groups: router({
    list: publicProcedure
      .input(z.object({ userId: z.string() }))
      .query(async ({ input }) => {
        return getEmailGroups(input.userId);
      }),

    create: publicProcedure
      .input(z.object({
        name: z.string().min(1),
        description: z.string().optional(),
        userId: z.string(),
      }))
      .mutation(async ({ input }) => {
        return createEmailGroup({
          name: input.name,
          description: input.description ?? null,
          userId: input.userId,
        });
      }),

    delete: publicProcedure
      .input(z.object({ id: z.number(), userId: z.string() }))
      .mutation(async ({ input }) => {
        await deleteEmailGroup(input.id, input.userId);
        return { success: true };
      }),
  }),

  // ─── Group Members ───────────────────────────────────────────────
  members: router({
    list: publicProcedure
      .input(z.object({ groupId: z.number() }))
      .query(async ({ input }) => {
        return getGroupMembers(input.groupId);
      }),

    add: publicProcedure
      .input(z.object({
        groupId: z.number(),
        name: z.string().min(1),
        email: z.string().email(),
      }))
      .mutation(async ({ input }) => {
        return addGroupMember({
          groupId: input.groupId,
          name: input.name,
          email: input.email,
        });
      }),

    remove: publicProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await removeGroupMember(input.id);
        return { success: true };
      }),
  }),

  // ─── Schedules ───────────────────────────────────────────────────
  schedules: router({
    list: publicProcedure
      .input(z.object({ userId: z.string() }))
      .query(async ({ input }) => {
        return getSchedules(input.userId);
      }),

    create: publicProcedure
      .input(z.object({
        scheduleTime: z.string().regex(/^\d{2}:\d{2}$/),
        groupId: z.number(),
        templateId: z.number().optional(),
        userId: z.string(),
      }))
      .mutation(async ({ input }) => {
        return createSchedule({
          scheduleTime: input.scheduleTime,
          groupId: input.groupId,
          templateId: input.templateId ?? null,
          userId: input.userId,
        });
      }),

    toggleActive: publicProcedure
      .input(z.object({ id: z.number(), isActive: z.boolean() }))
      .mutation(async ({ input }) => {
        await updateScheduleActive(input.id, input.isActive);
        return { success: true };
      }),

    delete: publicProcedure
      .input(z.object({ id: z.number(), userId: z.string() }))
      .mutation(async ({ input }) => {
        await deleteSchedule(input.id, input.userId);
        return { success: true };
      }),
  }),

  // ─── Send History ────────────────────────────────────────────────
  history: router({
    list: publicProcedure
      .input(z.object({ userId: z.string() }))
      .query(async ({ input }) => {
        return getSendHistory(input.userId);
      }),
  }),

  // ─── Email Send ──────────────────────────────────────────────────
  email: router({
    send: publicProcedure
      .input(z.object({
        to: z.array(z.string().email()),
        subject: z.string(),
        html: z.string(),
        userId: z.string().optional(),
        groupName: z.string().optional(),
        sendType: z.enum(["manual", "scheduled", "test"]).optional(),
      }))
      .mutation(async ({ input }) => {
        const { to, subject, html, userId, groupName, sendType } = input;

        console.log(`📧 Enviando email para ${to.length} destinatário(s)...`);

        const results = [];

        for (const email of to) {
          try {
            await transporter.sendMail({
              from: `Comunicação Flamengo <${process.env.GMAIL_USER || 'ascomflamengo@gmail.com'}>`,
              to: email,
              subject,
              html,
            });

            results.push({ email, status: 'success' as const, error: null });
            console.log(`✅ Email enviado para ${email}`);
          } catch (error: any) {
            results.push({ email, status: 'failed' as const, error: error.message });
            console.error(`❌ Erro ao enviar para ${email}:`, error.message);
          }
        }

        const sentCount = results.filter((r) => r.status === 'success').length;
        const failedCount = results.filter((r) => r.status === 'failed').length;

        // Log to send_history if userId is provided
        if (userId) {
          try {
            await createSendHistory({
              subject,
              recipientCount: to.length,
              successCount: sentCount,
              failedCount,
              groupName: groupName ?? null,
              scheduleId: null,
              sendType: sendType ?? 'manual',
              status: failedCount === 0 ? 'success' : sentCount > 0 ? 'partial' : 'failed',
              details: results,
              userId,
            });
          } catch (err) {
            console.warn('Could not log send history:', err);
          }
        }

        return { success: sentCount > 0, sentCount, failedCount, results };
      }),
  }),
});

export type AppRouter = typeof appRouter;
