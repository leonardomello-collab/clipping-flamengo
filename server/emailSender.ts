/**
 * server/emailSender.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Helper centralizado para envio de emails com configuração anti-spam.
 * Usado tanto pelo scheduler quanto pelo tRPC (Preview & Envio).
 *
 * Boas práticas implementadas para reduzir spam:
 * - Versão texto plano (multipart/alternative) — obrigatório para não cair em spam
 * - Headers List-Unsubscribe — exigido por Gmail/Yahoo para bulk mail
 * - Header Precedence: bulk — sinaliza que é email em massa (esperado)
 * - Message-ID único por email — evita que filtros marquem como duplicata
 * - Reply-To correto — evita spoofing
 * - HTML com DOCTYPE e xmlns corretos para clientes de email
 */
import nodemailer from 'nodemailer';
import { nanoid } from 'nanoid';

// ─── Transporter ─────────────────────────────────────────────────────────────

export function createEmailTransporter() {
  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.GMAIL_USER || 'ascomflamengo@gmail.com',
      pass: process.env.GMAIL_APP_PASSWORD || 'rgfeiwutmbaxbsjb',
    },
  });
}

// ─── Plain text generator ─────────────────────────────────────────────────────

/**
 * Converts the clipping HTML to a plain text version.
 * Having both html and text parts is critical to avoid spam filters.
 */
export function htmlToPlainText(html: string): string {
  return html
    // Remove style/head/script blocks
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<head[^>]*>[\s\S]*?<\/head>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    // Convert links to readable format
    .replace(/<a[^>]+href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)')
    // Convert headings
    .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, '\n\n$1\n')
    // Convert paragraphs and divs
    .replace(/<\/?(p|div|tr|td|li)[^>]*>/gi, '\n')
    // Convert line breaks
    .replace(/<br\s*\/?>/gi, '\n')
    // Remove all remaining HTML tags
    .replace(/<[^>]+>/g, '')
    // Decode HTML entities
    .replace(/&bull;/g, '•')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    // Normalize whitespace
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

// ─── Send email ───────────────────────────────────────────────────────────────

export interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  /** Optional: unsubscribe URL or mailto for List-Unsubscribe header */
  unsubscribeEmail?: string;
}

export interface SendEmailResult {
  success: boolean;
  error?: string;
}

const FROM_NAME = 'Comunicação Flamengo';
const FROM_EMAIL = process.env.GMAIL_USER || 'ascomflamengo@gmail.com';
const DOMAIN = 'ascomflamengo.com.br';

export async function sendClippingEmail(
  transporter: ReturnType<typeof createEmailTransporter>,
  options: SendEmailOptions
): Promise<SendEmailResult> {
  const { to, subject, html } = options;
  const unsubscribeEmail = options.unsubscribeEmail || FROM_EMAIL;

  // Generate a unique Message-ID to prevent spam filters from flagging duplicates
  const messageId = `<clipping-${nanoid(16)}@${DOMAIN}>`;

  // Generate plain text version — critical for deliverability
  const text = htmlToPlainText(html);

  try {
    await transporter.sendMail({
      from: `${FROM_NAME} <${FROM_EMAIL}>`,
      replyTo: `${FROM_NAME} <${FROM_EMAIL}>`,
      to,
      subject,
      messageId,
      // Both html and text are required — multipart/alternative avoids spam
      html,
      text,
      headers: {
        // Required by Gmail/Yahoo Sender Requirements (Feb 2024) for bulk senders
        'List-Unsubscribe': `<mailto:${unsubscribeEmail}?subject=Cancelar%20recebimento>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        // Signals this is bulk/automated email (expected behavior, not spoofing)
        'Precedence': 'bulk',
        // Identifies the sending software
        'X-Mailer': 'Clipping Flamengo v1.0',
        // Prevents auto-replies and out-of-office responses
        'Auto-Submitted': 'auto-generated',
        'X-Auto-Response-Suppress': 'OOF, AutoReply',
      },
    });
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}
