import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { z } from "zod";
import nodemailer from "nodemailer";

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
      return {
        success: true,
      } as const;
    }),
  }),

  email: router({
    send: publicProcedure
      .input(z.object({
        to: z.array(z.string().email()),
        subject: z.string(),
        html: z.string(),
      }))
      .mutation(async ({ input }) => {
        const { to, subject, html } = input;
        
        console.log(`📧 Enviando email para ${to.length} destinatário(s)...`);
        
        const results = [];
        
        for (const email of to) {
          try {
            await transporter.sendMail({
              from: 'Comunicação Flamengo <ascomflamengo@gmail.com>',
              to: email,
              subject,
              html,
            });
            
            results.push({
              email,
              status: 'success' as const,
              error: null,
            });
            
            console.log(`✅ Email enviado para ${email}`);
          } catch (error: any) {
            results.push({
              email,
              status: 'failed' as const,
              error: error.message,
            });
            
            console.error(`❌ Erro ao enviar para ${email}:`, error.message);
          }
        }
        
        const sentCount = results.filter((r) => r.status === 'success').length;
        const failedCount = results.filter((r) => r.status === 'failed').length;
        
        return {
          success: sentCount > 0,
          sentCount,
          failedCount,
          results,
        };
      }),
  }),
});

export type AppRouter = typeof appRouter;
