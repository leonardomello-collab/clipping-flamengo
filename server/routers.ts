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
  getAiCache,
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

    // Retorna a nuvem de palavras do cache do banco (gerada no ciclo de sync a cada 15 min)
    wordCloud: publicProcedure.query(async () => {
      const cached = await getAiCache("word_cloud");
      return (cached as { word: string; weight: number }[] | null) ?? [];
    }),

    // Retorna os resumos de categorias do cache do banco (gerados no ciclo de sync a cada 15 min)
    categorySummaries: publicProcedure.query(async () => {
      const cached = await getAiCache("category_summaries");
      return (cached as { theme: string; summary: string }[] | null) ?? [];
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
