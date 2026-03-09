/**
 * server/routers/appAuth.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * tRPC router for the custom auth system:
 * - login / logout / me
 * - register via invite token
 * - forgot password / reset password
 * - admin: list users, update role, deactivate, generate invite
 */
import { parse as parseCookies } from "cookie";
import { router, publicProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { SignJWT, jwtVerify } from "jose";
import { ENV } from "../_core/env";
import {
  findAppUserByEmail,
  findAppUserById,
  getAllAppUsers,
  createAppUser,
  verifyAppUserPassword,
  updateAppUserRole,
  deactivateAppUser,
  updateAppUserPassword,
  createInvite,
  findValidInvite,
  markInviteUsed,
  listActiveInvites,
  deleteInvite,
  createPasswordResetToken,
  findValidResetToken,
  markResetTokenUsed,
  reactivateAppUser,
} from "../authDb";
import { createEmailTransporter, sendClippingEmail } from "../emailSender";

// ─── JWT helpers ──────────────────────────────────────────────────────────────

const JWT_COOKIE = "app_session";
const JWT_EXPIRY = "7d";

function getSecret() {
  return new TextEncoder().encode(ENV.cookieSecret || "clipping-flamengo-secret-2024");
}

async function signToken(payload: { userId: number; role: string }) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(JWT_EXPIRY)
    .sign(getSecret());
}

async function verifyToken(token: string) {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    return payload as { userId: number; role: string };
  } catch {
    return null;
  }
}

function getSessionToken(req: any): string | undefined {
  // Try req.cookies first (if cookie-parser is installed), then parse manually
  if (req?.cookies?.[JWT_COOKIE]) return req.cookies[JWT_COOKIE];
  const cookieHeader = req?.headers?.cookie;
  if (!cookieHeader) return undefined;
  const parsed = parseCookies(cookieHeader);
  return parsed[JWT_COOKIE];
}

function setSessionCookie(res: any, token: string) {
  res.cookie(JWT_COOKIE, token, {
    httpOnly: true,
    // In production behind HTTPS proxy: use Secure + SameSite=None
    // In development (HTTP): use SameSite=Lax without Secure
    secure: ENV.isProduction,
    sameSite: ENV.isProduction ? "none" : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: "/",
  });
}

function clearSessionCookie(res: any) {
  res.clearCookie(JWT_COOKIE, { path: "/" });
}

// ─── Middleware: require app auth ─────────────────────────────────────────────

async function requireAppAuth(ctx: any) {
  const token = getSessionToken(ctx.req);
  if (!token) throw new TRPCError({ code: "UNAUTHORIZED", message: "Não autenticado" });
  const payload = await verifyToken(token);
  if (!payload) throw new TRPCError({ code: "UNAUTHORIZED", message: "Sessão inválida" });
  const user = await findAppUserById(payload.userId);
  if (!user || !user.isActive) throw new TRPCError({ code: "UNAUTHORIZED", message: "Usuário inativo" });
  return user;
}

async function requireAdmin(ctx: any) {
  const user = await requireAppAuth(ctx);
  if (user.role !== "administrador") throw new TRPCError({ code: "FORBIDDEN", message: "Acesso restrito a administradores" });
  return user;
}

// ─── Router ───────────────────────────────────────────────────────────────────

export const appAuthRouter = router({

  // ── Login ──────────────────────────────────────────────────────────────────
  login: publicProcedure
    .input(z.object({ email: z.string().email(), password: z.string().min(1) }))
    .mutation(async ({ input, ctx }) => {
      const user = await verifyAppUserPassword(input.email, input.password);
      if (!user) throw new TRPCError({ code: "UNAUTHORIZED", message: "Email ou senha incorretos" });
      const token = await signToken({ userId: user.id, role: user.role });
      setSessionCookie(ctx.res, token);
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      };
    }),

  // ── Logout ─────────────────────────────────────────────────────────────────
  logout: publicProcedure
    .mutation(async ({ ctx }) => {
      clearSessionCookie(ctx.res);
      return { success: true };
    }),

  // ── Me (current session) ───────────────────────────────────────────────────
  me: publicProcedure
    .query(async ({ ctx }) => {
      const token = getSessionToken(ctx.req);
      if (!token) return null;
      const payload = await verifyToken(token);
      if (!payload) return null;
      const user = await findAppUserById(payload.userId);
      if (!user || !user.isActive) return null;
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      };
    }),

  // ── Register via invite ────────────────────────────────────────────────────
  registerWithInvite: publicProcedure
    .input(z.object({
      token: z.string(),
      name: z.string().min(2).max(255),
      email: z.string().email(),
      password: z.string().min(8, "Senha deve ter pelo menos 8 caracteres"),
    }))
    .mutation(async ({ input, ctx }) => {
      const invite = await findValidInvite(input.token);
      if (!invite) throw new TRPCError({ code: "BAD_REQUEST", message: "Link de convite inválido ou expirado" });

      // Check if email already exists
      const existing = await findAppUserByEmail(input.email);
      if (existing && existing.isActive) {
        // Active user — block registration
        throw new TRPCError({ code: "CONFLICT", message: "Este email já está cadastrado e ativo" });
      }

      if (existing && !existing.isActive) {
        // Deactivated user — reactivate with new credentials and role from invite
        await reactivateAppUser(existing.id, {
          name: input.name,
          password: input.password,
          role: invite.role,
        });
      } else {
        // New user — create fresh account
        await createAppUser({
          name: input.name,
          email: input.email,
          password: input.password,
          role: invite.role,
        });
      }

      const newUser = await findAppUserByEmail(input.email);
      if (!newUser) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Erro ao criar usuário" });

      await markInviteUsed(input.token, newUser.id);

      // Auto login
      const jwtToken = await signToken({ userId: newUser.id, role: newUser.role });
      setSessionCookie(ctx.res, jwtToken);

      return {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
      };
    }),

  // ── Validate invite token (check if valid before showing form) ─────────────
  validateInvite: publicProcedure
    .input(z.object({ token: z.string() }))
    .query(async ({ input }) => {
      const invite = await findValidInvite(input.token);
      if (!invite) return { valid: false, role: null };
      return { valid: true, role: invite.role };
    }),

  // ── Forgot password ────────────────────────────────────────────────────────
  forgotPassword: publicProcedure
    .input(z.object({ email: z.string().email() }))
    .mutation(async ({ input }) => {
      const user = await findAppUserByEmail(input.email);
      // Always return success to avoid email enumeration
      if (!user || !user.isActive) return { success: true };

      const token = await createPasswordResetToken(user.id);
      const origin = process.env.APP_ORIGIN || "https://flamengoclipping.manus.space";
      const resetUrl = `${origin}/reset-senha?token=${token}`;

      const transporter = createEmailTransporter();
      await sendClippingEmail(transporter, {
        to: user.email,
        subject: "Redefinição de senha — Clipping Flamengo",
        html: `
          <!DOCTYPE html>
          <html>
          <head><meta charset="utf-8" /></head>
          <body style="font-family: 'Segoe UI', sans-serif; background: #f8fafc; margin: 0; padding: 40px 20px;">
            <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 520px; margin: 0 auto; background: #fff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden;">
              <tr>
                <td style="background: #0f172a; padding: 24px 32px; text-align: center;">
                  <h1 style="margin: 0; color: #fff; font-size: 20px; letter-spacing: 2px;">CLIPPING NEWS</h1>
                </td>
              </tr>
              <tr>
                <td style="padding: 32px;">
                  <h2 style="margin: 0 0 12px; color: #1e293b; font-size: 18px;">Redefinição de senha</h2>
                  <p style="color: #64748b; font-size: 14px; line-height: 1.6; margin: 0 0 24px;">
                    Olá, <strong>${user.name}</strong>. Recebemos uma solicitação para redefinir a senha da sua conta.
                    Clique no botão abaixo para criar uma nova senha. O link expira em <strong>1 hora</strong>.
                  </p>
                  <a href="${resetUrl}" style="display: inline-block; background: #0284c7; color: #fff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-size: 14px; font-weight: 600;">Redefinir senha</a>
                  <p style="color: #94a3b8; font-size: 12px; margin: 24px 0 0; line-height: 1.5;">
                    Se você não solicitou a redefinição de senha, ignore este email. Sua senha permanece a mesma.
                  </p>
                </td>
              </tr>
            </table>
          </body>
          </html>
        `,
      });

      return { success: true };
    }),

  // ── Reset password ─────────────────────────────────────────────────────────
  resetPassword: publicProcedure
    .input(z.object({
      token: z.string(),
      password: z.string().min(8, "Senha deve ter pelo menos 8 caracteres"),
    }))
    .mutation(async ({ input }) => {
      const resetToken = await findValidResetToken(input.token);
      if (!resetToken) throw new TRPCError({ code: "BAD_REQUEST", message: "Link de redefinição inválido ou expirado" });

      await updateAppUserPassword(resetToken.userId, input.password);
      await markResetTokenUsed(input.token);

      return { success: true };
    }),

  // ── Validate reset token ───────────────────────────────────────────────────
  validateResetToken: publicProcedure
    .input(z.object({ token: z.string() }))
    .query(async ({ input }) => {
      const token = await findValidResetToken(input.token);
      return { valid: !!token };
    }),

  // ── Admin: list users ──────────────────────────────────────────────────────
  listUsers: publicProcedure
    .query(async ({ ctx }) => {
      await requireAdmin(ctx);
      return getAllAppUsers();
    }),

  // ── Admin: update user role ────────────────────────────────────────────────
  updateUserRole: publicProcedure
    .input(z.object({
      userId: z.number(),
      role: z.enum(["validador", "editor", "administrador"]),
    }))
    .mutation(async ({ input, ctx }) => {
      await requireAdmin(ctx);
      await updateAppUserRole(input.userId, input.role);
      return { success: true };
    }),

  // ── Admin: deactivate user ─────────────────────────────────────────────────
  deactivateUser: publicProcedure
    .input(z.object({ userId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const admin = await requireAdmin(ctx);
      if (admin.id === input.userId) throw new TRPCError({ code: "BAD_REQUEST", message: "Você não pode desativar sua própria conta" });
      await deactivateAppUser(input.userId);
      return { success: true };
    }),

  // ── Admin: generate invite ─────────────────────────────────────────────────
  generateInvite: publicProcedure
    .input(z.object({
      role: z.enum(["validador", "editor", "administrador"]),
      origin: z.string().url(),
    }))
    .mutation(async ({ input, ctx }) => {
      const admin = await requireAdmin(ctx);
      const token = await createInvite({ role: input.role, createdBy: admin.id });
      const inviteUrl = `${input.origin}/convite?token=${token}`;
      return { token, inviteUrl };
    }),

  // ── Admin: list active (pending) invites ───────────────────────────────────
  listInvites: publicProcedure
    .query(async ({ ctx }) => {
      await requireAdmin(ctx);
      const rows = await listActiveInvites();
      return rows.map((r) => ({
        id: r.id,
        role: r.role,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
        // Never expose the raw token — build the URL server-side if needed
        // (token is only returned at creation time)
      }));
    }),

  // ── Admin: delete (revoke) an invite ──────────────────────────────────────
  deleteInvite: publicProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      await requireAdmin(ctx);
      await deleteInvite(input.id);
      return { success: true };
    }),
});
