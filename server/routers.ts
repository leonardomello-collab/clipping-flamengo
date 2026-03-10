import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { z } from "zod";
import {
  getEmailGroups, createEmailGroup, deleteEmailGroup,
  getGroupMembers, addGroupMember, removeGroupMember,
  getSchedules, createSchedule, updateSchedule, updateScheduleActive, deleteSchedule,
  getSendHistory, createSendHistory,
  getAiCache,
  setAiCache,
  getAiPrompt,
  setAiPrompt,
  getAllAiPrompts,
  getTokenUsageStats,
  DEFAULT_PROMPTS,
} from "./db";
import { fetchNewsFromSupabase, fetchIrrelevantNewsFromSupabase } from "./supabaseNews";
import { syncBigQueryToSupabase } from "./bigquerySync";
import { createEmailTransporter, sendClippingEmail } from "./emailSender";
import { appAuthRouter } from "./routers/appAuth";
import { storagePut } from "./storage";

// Transporter compartilhado com configuração anti-spam
const transporter = createEmailTransporter();

export const appRouter = router({
  system: systemRouter,
  appAuth: appAuthRouter,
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
        scheduleTimes: z.array(z.string().regex(/^\d{2}:\d{2}$/)).optional(),
        daysOfWeek: z.array(z.number().min(0).max(6)).optional(), // 0=Dom, 1=Seg, ..., 6=Sab
        groupId: z.number(),
        groupIds: z.array(z.number()).optional(),
        templateId: z.number().optional(),
        userId: z.string(),
      }))
      .mutation(async ({ input }) => {
        const times = input.scheduleTimes && input.scheduleTimes.length > 0
          ? input.scheduleTimes
          : [input.scheduleTime];
        const groups = input.groupIds && input.groupIds.length > 0
          ? input.groupIds
          : [input.groupId];
        return createSchedule({
          scheduleTime: times[0],
          scheduleTimes: times as any,
          daysOfWeek: input.daysOfWeek && input.daysOfWeek.length > 0 ? input.daysOfWeek as any : null,
          groupId: groups[0],
          groupIds: groups as any,
          templateId: input.templateId ?? null,
          userId: input.userId,
        });
      }),

    update: publicProcedure
      .input(z.object({
        id: z.number(),
        scheduleTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
        scheduleTimes: z.array(z.string().regex(/^\d{2}:\d{2}$/)).optional(),
        daysOfWeek: z.array(z.number().min(0).max(6)).optional(),
        groupId: z.number().optional(),
        groupIds: z.array(z.number()).optional(),
        userId: z.string(),
      }))
      .mutation(async ({ input }) => {
        const { id, userId, ...rest } = input;
        const patch: Record<string, unknown> = {};
        if (rest.scheduleTimes && rest.scheduleTimes.length > 0) {
          patch.scheduleTimes = rest.scheduleTimes;
          patch.scheduleTime = rest.scheduleTimes[0];
        } else if (rest.scheduleTime) {
          patch.scheduleTime = rest.scheduleTime;
          patch.scheduleTimes = [rest.scheduleTime];
        }
        if (rest.daysOfWeek !== undefined) patch.daysOfWeek = rest.daysOfWeek.length > 0 ? rest.daysOfWeek : null;
        if (rest.groupIds && rest.groupIds.length > 0) {
          patch.groupIds = rest.groupIds;
          patch.groupId = rest.groupIds[0];
        } else if (rest.groupId) {
          patch.groupId = rest.groupId;
          patch.groupIds = [rest.groupId];
        }
        await updateSchedule(id, userId, patch as any);
        return { success: true };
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

  // ─── Template Styles ──────────────────────────────────────────────────
  template: router({
    getStyles: publicProcedure.query(async () => {
      const cached = await getAiCache("template_styles");
      return (cached as Record<string, string> | null);
    }),
    saveStyles: publicProcedure
      .input(z.record(z.string(), z.string()))
      .mutation(async ({ input }) => {
        await setAiCache("template_styles", input);
        return { success: true };
      }),
    /**
     * Recebe a imagem do cabeçalho em base64 e faz upload para o S3.
     * Retorna a URL pública da imagem.
     */
    uploadHeaderImage: publicProcedure
      .input(z.object({
        base64: z.string(), // data:image/...;base64,...
        mimeType: z.string().default('image/jpeg'),
      }))
      .mutation(async ({ input }) => {
        const base64Data = input.base64.replace(/^data:[^;]+;base64,/, '');
        const buffer = Buffer.from(base64Data, 'base64');
        const ext = input.mimeType.split('/')[1] ?? 'jpg';
        const key = `template-headers/header-${Date.now()}.${ext}`;
        const { url } = await storagePut(key, buffer, input.mimeType);
        return { url };
      }),
  }),
  // ─── Intelligence (Admin-only) ──────────────────────────────────
  intelligence: router({
    // Get all 3 prompts with their stats
    getPrompts: publicProcedure.query(async () => {
      const keys = ['classification', 'summaries', 'filter'] as const;
      const results = await Promise.all(keys.map(async (key) => {
        const prompt = await getAiPrompt(key);
        const stats = await getTokenUsageStats(key, 3);
        return {
          key,
          promptText: prompt?.promptText ?? DEFAULT_PROMPTS[key] ?? '',
          model: prompt?.model ?? 'gpt-4o-mini',
          updatedAt: prompt?.updatedAt ?? null,
          avgDailyTokens: stats.avgDailyTokens,
          hasEnoughData: stats.hasEnoughData,
        };
      }));
      return results;
    }),

    // Save a prompt (admin only in practice, but protected at UI level)
    savePrompt: publicProcedure
      .input(z.object({
        key: z.enum(['classification', 'summaries', 'filter']),
        promptText: z.string().min(1),
        userId: z.number().optional(),
      }))
      .mutation(async ({ input }) => {
        await setAiPrompt(input.key, input.promptText, input.userId);
        return { success: true };
      }),

    // Get irrelevant news
    irrelevantNews: publicProcedure.query(async () => {
      return fetchIrrelevantNewsFromSupabase();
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
          const result = await sendClippingEmail(transporter, { to: email, subject, html });
          if (result.success) {
            results.push({ email, status: 'success' as const, error: null });
            console.log(`✅ Email enviado para ${email}`);
          } else {
            results.push({ email, status: 'failed' as const, error: result.error ?? 'Erro desconhecido' });
            console.error(`❌ Erro ao enviar para ${email}:`, result.error);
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
