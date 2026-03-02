import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function createSupabase() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
}

function getCurrentTimeRJ(): string {
  const now = new Date();
  const rjTime = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  return rjTime;
}

function buildGroups(articles: { theme: string; title: string; source: string }[]) {
  const map: Record<string, typeof articles> = {};
  for (const a of articles) {
    const t = a.theme || "Outros Destaques";
    if (!map[t]) map[t] = [];
    map[t].push(a);
  }
  return Object.entries(map)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([theme, arts]) => ({
      theme,
      headline: arts[0].title,
      summary:
        arts.length > 1
          ? `Mais ${arts.length - 1} matéria${arts.length > 2 ? "s" : ""} sobre este assunto.`
          : arts[0].source,
      articles: arts,
    }));
}

function renderClippingHTML(
  groups: ReturnType<typeof buildGroups>,
  styles: Record<string, string>,
  date: string
): string {
  const riskBadge = (risk: string): string => {
    const colors: Record<string, string> = {
      alto: "#dc2626",
      medio: "#d97706",
      baixo: "#16a34a",
    };
    const color = colors[risk] || "#6b7280";
    return `<span style="display:inline-block;padding:2px 8px;border-radius:12px;background:${color};color:#fff;font-size:11px;font-weight:600;text-transform:uppercase;">${risk}</span>`;
  };

  const themeSections = groups
    .map(
      (group) => `
    <tr>
      <td style="padding:${styles.spacing};">
        <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:${styles.borderRadius};overflow:hidden;">
          <tr>
            <td style="background:${styles.accentColor};padding:14px ${styles.spacing};color:#fff;">
              <h2 style="margin:0;font-size:${styles.headingFontSize};font-family:${styles.fontFamily};font-weight:700;">${group.theme}</h2>
            </td>
          </tr>
          <tr>
            <td style="padding:${styles.spacing};background:#fff;">
              <h3 style="margin:0 0 8px;font-size:17px;color:${styles.bodyTextColor};font-family:${styles.fontFamily};font-weight:700;">${group.headline}</h3>
              <p style="margin:0 0 16px;font-size:${styles.bodyFontSize};color:#64748b;font-family:${styles.fontFamily};line-height:1.5;">${group.summary}</p>
              ${group.articles
                .map(
                  (article: {
                    image?: string;
                    link: string;
                    title: string;
                    source: string;
                    published_at: string;
                    risco_crise: string;
                  }) => `
                <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:12px;border-bottom:1px solid #f1f5f9;padding-bottom:12px;">
                  <tr>
                    ${
                      article.image
                        ? `<td width="100" style="vertical-align:top;padding-right:12px;">
                            <img src="${article.image}" width="100" height="70" style="border-radius:6px;object-fit:cover;display:block;" alt="" />
                          </td>`
                        : ""
                    }
                    <td style="vertical-align:top;">
                      <a href="${article.link}" style="color:${styles.accentColor};text-decoration:none;font-weight:600;font-size:${styles.bodyFontSize};font-family:${styles.fontFamily};">${article.title}</a>
                      <div style="margin-top:4px;font-size:12px;color:#94a3b8;font-family:${styles.fontFamily};">
                        ${article.source} &bull; ${new Date(article.published_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                        &nbsp;${riskBadge(article.risco_crise)}
                      </div>
                    </td>
                  </tr>
                </table>
              `
                )
                .join("")}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  `
    )
    .join("");

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:${styles.bodyBg};font-family:${styles.fontFamily};">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;margin:0 auto;">
    <tr>
      <td style="background:${styles.headerBg};padding:24px ${styles.spacing};text-align:center;">
        <h1 style="margin:0;color:${styles.headerTextColor};font-size:28px;font-family:${styles.fontFamily};letter-spacing:2px;font-weight:800;">${styles.logoText}</h1>
        <p style="margin:6px 0 0;color:${styles.headerTextColor}99;font-size:13px;font-family:${styles.fontFamily};">${date}</p>
      </td>
    </tr>
    ${themeSections}
    <tr>
      <td style="padding:${styles.spacing};text-align:center;">
        <p style="margin:0;font-size:11px;color:#94a3b8;font-family:${styles.fontFamily};">Este clipping foi gerado automaticamente.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabase = createSupabase();
    const currentTime = getCurrentTimeRJ();

    const { data: schedules } = await supabase
      .from("scheduled_sends")
      .select("*")
      .eq("is_active", true);

    if (!schedules || schedules.length === 0) {
      return new Response(
        JSON.stringify({ processed: 0, message: "Nenhum agendamento ativo" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const matchingSchedules = schedules.filter((s) => {
      const schedTime = s.schedule_time.slice(0, 5);
      return schedTime === currentTime;
    });

    if (matchingSchedules.length === 0) {
      return new Response(
        JSON.stringify({
          processed: 0,
          message: `Nenhum agendamento para ${currentTime}`,
          currentTime,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const results = [];

    for (const schedule of matchingSchedules) {
      try {
        const [articlesRes, membersRes, templateRes] = await Promise.all([
          supabase.from("news_articles").select("*").order("published_at", { ascending: false }),
          supabase.from("email_group_members").select("email").eq("group_id", schedule.group_id),
          schedule.template_id
            ? supabase.from("clipping_templates").select("*").eq("id", schedule.template_id).maybeSingle()
            : supabase
                .from("clipping_templates")
                .select("*")
                .eq("user_id", schedule.user_id)
                .eq("is_active", true)
                .maybeSingle(),
        ]);

        const articles = articlesRes.data ?? [];
        const members = membersRes.data ?? [];
        const template = templateRes.data;

        if (members.length === 0) {
          results.push({ schedule_id: schedule.id, status: "skipped", reason: "no members" });
          continue;
        }

        const groups = buildGroups(articles);
        const styles = template?.styles ?? {
          headerBg: "#0f172a",
          headerTextColor: "#ffffff",
          bodyBg: "#f8fafc",
          bodyTextColor: "#1e293b",
          accentColor: "#0284c7",
          fontFamily: "'Segoe UI', Roboto, sans-serif",
          headingFontSize: "22px",
          bodyFontSize: "14px",
          borderRadius: "8px",
          spacing: "20px",
          logoText: "CLIPPING NEWS",
        };

        const date = new Date().toLocaleDateString("pt-BR", {
          weekday: "long",
          day: "2-digit",
          month: "long",
          year: "numeric",
          timeZone: "America/Sao_Paulo",
        });

        const html = renderClippingHTML(groups, styles, date);

        const { data: sendRecord } = await supabase
          .from("clipping_sends")
          .insert({
            template_id: schedule.template_id,
            group_id: schedule.group_id,
            subject: `Clipping de Notícias - ${date}`,
            html_content: html,
            articles_count: articles.length,
            status: "sending",
            user_id: schedule.user_id,
            resend_email_ids: [],
          })
          .select("id")
          .single();

        if (!sendRecord) {
          results.push({ schedule_id: schedule.id, status: "failed", reason: "db insert error" });
          continue;
        }

        const apiUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-clipping`;
        const res = await fetch(apiUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${Deno.env.get("SUPABASE_ANON_KEY")}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            to: members.map((m) => m.email),
            subject: `Clipping de Notícias - ${date}`,
            html,
            sendId: sendRecord.id,
          }),
        });

        const data = await res.json();

        if (res.ok && (data.success || data.sentCount > 0)) {
          await supabase.from("clipping_sends").update({ status: "sent" }).eq("id", sendRecord.id);
          await supabase
            .from("scheduled_sends")
            .update({ last_sent_at: new Date().toISOString() })
            .eq("id", schedule.id);
          results.push({ schedule_id: schedule.id, status: "sent", sent_count: data.sentCount });
        } else {
          await supabase.from("clipping_sends").update({ status: "failed" }).eq("id", sendRecord.id);
          results.push({ schedule_id: schedule.id, status: "failed", reason: data.error || data.message, response: data, status_code: res.status });
        }
      } catch (err) {
        results.push({
          schedule_id: schedule.id,
          status: "error",
          reason: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return new Response(
      JSON.stringify({
        processed: results.length,
        currentTime,
        results,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
