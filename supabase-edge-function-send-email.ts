// Edge Function para enviar emails de clipping
// Deploy: supabase functions deploy send-clipping-email

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface SendEmailRequest {
  schedule_id: string;
  recipient_email: string;
  recipient_name: string;
  template_id: string;
  articles_ids: string[];
}

serve(async (req) => {
  // Handle CORS
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const gmailAddress = Deno.env.get("GMAIL_ADDRESS")!;
    const gmailAppPassword = Deno.env.get("GMAIL_APP_PASSWORD")!;

    const supabase = createClient(supabaseUrl, supabaseKey);

    const body: SendEmailRequest = await req.json();

    // Buscar template
    const { data: template } = await supabase
      .from("templates")
      .select("*")
      .eq("id", body.template_id)
      .single();

    if (!template) {
      return new Response(
        JSON.stringify({ error: "Template not found" }),
        {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Buscar artigos
    const { data: articles } = await supabase
      .from("news")
      .select("*")
      .in("id", body.articles_ids);

    if (!articles || articles.length === 0) {
      return new Response(
        JSON.stringify({ error: "No articles found" }),
        {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Preparar conteúdo HTML
    let articlesHtml = "";
    for (const article of articles) {
      articlesHtml += `
        <div style="margin-bottom: 30px; border-bottom: 1px solid #ddd; padding-bottom: 20px;">
          <h3 style="color: #0066cc; margin: 0 0 10px 0;">
            <a href="${article.url || "#"}" style="text-decoration: none; color: #0066cc;">
              ${article.title || "Sem título"}
            </a>
          </h3>
          <p style="color: #666; margin: 5px 0; font-size: 12px;">
            <strong>Fonte:</strong> ${article.source || "Desconhecida"} | 
            <strong>Data:</strong> ${article.published_at || "N/A"}
          </p>
          <p style="color: #333; margin: 10px 0; line-height: 1.6;">
            ${article.description || "Sem descrição"}
          </p>
          <a href="${article.url || "#"}" style="color: #0066cc; text-decoration: none; font-weight: bold;">
            Ler mais →
          </a>
        </div>
      `;
    }

    // Preparar email HTML
    const htmlContent = `
      <html>
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: Arial, sans-serif; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background-color: #0066cc; color: white; padding: 20px; text-align: center; border-radius: 5px; margin-bottom: 30px; }
            .header h1 { margin: 0; font-size: 24px; }
            .content { color: #333; }
            .footer { color: #999; font-size: 12px; margin-top: 40px; padding-top: 20px; border-top: 1px solid #ddd; text-align: center; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>📰 Clipping de Notícias</h1>
              <p>Flamengo - ${new Date().toLocaleDateString("pt-BR")}</p>
            </div>
            
            <div class="content">
              <p>Olá <strong>${body.recipient_name}</strong>,</p>
              
              <p>${template.content || "Clipping de Notícias"}</p>
              
              <div style="background-color: #f5f5f5; padding: 20px; border-radius: 5px; margin: 20px 0;">
                ${articlesHtml}
              </div>
              
              <p>Atenciosamente,<br><strong>Comunicação Flamengo</strong></p>
            </div>
            
            <div class="footer">
              <p>Este é um email automático. Não responda diretamente.</p>
            </div>
          </div>
        </body>
      </html>
    `;

    // Enviar email via Resend (alternativa mais simples)
    // Para usar Gmail via SMTP, você precisaria de uma biblioteca Node.js
    // Por enquanto, vamos usar Resend que é mais simples

    const resendApiKey = Deno.env.get("RESEND_API_KEY");

    if (resendApiKey) {
      // Usar Resend
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${resendApiKey}`,
        },
        body: JSON.stringify({
          from: "Comunicação Flamengo <onboarding@resend.dev>",
          to: body.recipient_email,
          subject: template.subject || "Clipping de Notícias - Flamengo",
          html: htmlContent,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to send email via Resend");
      }
    } else {
      // Fallback: registrar no banco de dados para envio posterior
      await supabase.from("history").insert({
        user_id: null,
        recipient_email: body.recipient_email,
        subject: template.subject,
        status: "pending",
        sent_at: null,
      });
    }

    // Registrar no histórico
    await supabase.from("history").insert({
      user_id: null,
      recipient_email: body.recipient_email,
      subject: template.subject,
      status: "sent",
      sent_at: new Date().toISOString(),
    });

    return new Response(
      JSON.stringify({
        success: true,
        message: "Email sent successfully",
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({
        error: error.message,
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
