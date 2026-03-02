import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import nodemailer from "npm:nodemailer@6.9.13";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface SendRequest {
  to: string[];
  subject: string;
  html: string;
  sendId?: string;
}

interface SmtpResult {
  email: string;
  status: "sent" | "failed";
  messageId?: string;
  error?: string;
}

function createTransporter() {
  const appPassword = Deno.env.get("GMAIL_APP_PASSWORD")!;
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 587,
    secure: false,
    auth: {
      user: "ascomflamengo@gmail.com",
      pass: appPassword,
    },
  });
}

function createSupabase() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
}

function getTrackingBaseUrl(): string {
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  return `${supabaseUrl}/functions/v1/tracking`;
}

function generateToken(): string {
  return crypto.randomUUID();
}

function injectTracking(html: string, sendId: string, recipient: string, openToken: string): string {
  const base = getTrackingBaseUrl();
  const r = encodeURIComponent(recipient);
  const sid = encodeURIComponent(sendId);

  const tracked = html.replace(
    /href="(https?:\/\/[^"]+)"/gi,
    (_match: string, url: string) => {
      const encoded = encodeURIComponent(url);
      return `href="${base}/click?sid=${sid}&r=${r}&url=${encoded}"`;
    }
  );

  const pixel = `<img src="${base}/open?t=${encodeURIComponent(openToken)}" width="1" height="1" style="display:none;border:0;outline:none;text-decoration:none" alt="" />`;

  if (/<\/body>/i.test(tracked)) {
    return tracked.replace(/<\/body>/i, `${pixel}</body>`);
  }
  return tracked + pixel;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  try {
    const { to, subject, html, sendId }: SendRequest = await req.json();

    if (!to || to.length === 0) {
      return new Response(
        JSON.stringify({ error: "Nenhum destinatario informado" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (!subject || !html) {
      return new Response(
        JSON.stringify({ error: "Assunto e HTML sao obrigatorios" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const transporter = createTransporter();
    const supabase = createSupabase();
    const results: SmtpResult[] = [];

    for (const email of to) {
      try {
        let emailHtml = html;

        if (sendId) {
          const openToken = generateToken();

          await supabase.from("email_open_tokens").insert({
            token: openToken,
            send_id: sendId,
            recipient: email,
            used: false,
          });

          emailHtml = injectTracking(html, sendId, email, openToken);
        }

        const info = await transporter.sendMail({
          from: `"Clipping News" <ascomflamengo@gmail.com>`,
          to: email,
          subject,
          html: emailHtml,
        });

        results.push({
          email,
          status: "sent",
          messageId: info.messageId,
        });

        if (sendId) {
          await supabase.from("email_tracking_events").insert({
            send_id: sendId,
            recipient: email,
            event_type: "sent",
            link_url: "",
            user_agent: "",
          });
        }
      } catch (err) {
        results.push({
          email,
          status: "failed",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const sentCount = results.filter((r) => r.status === "sent").length;
    const failedCount = results.filter((r) => r.status === "failed").length;
    const messageIds = results
      .filter((r) => r.messageId)
      .map((r) => ({ id: r.messageId, email: r.email }));

    return new Response(
      JSON.stringify({
        success: failedCount === 0,
        message:
          failedCount === 0
            ? `Email enviado com sucesso para ${sentCount} destinatario(s)`
            : `${sentCount} enviado(s), ${failedCount} falha(s)`,
        sentCount,
        failedCount,
        resendIds: messageIds,
        results,
      }),
      {
        status: failedCount === 0 ? 200 : 207,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({
        error: "Erro interno ao processar envio",
        details: error instanceof Error ? error.message : "Unknown error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
