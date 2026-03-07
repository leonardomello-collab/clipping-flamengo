/**
 * Backend Scheduler - Verifica agendamentos a cada minuto e dispara emails
 * Usa o fuso horário America/Sao_Paulo (GMT-3) para comparar horários
 * Busca notícias reais do Supabase (sincronizadas do BigQuery)
 */
import nodemailer from "nodemailer";
import {
  getAllActiveSchedules,
  getGroupMembers,
  getEmailGroups,
  updateScheduleLastSent,
  createSendHistory,
  getAiCache,
} from "./db";
import { fetchNewsFromSupabase, type MappedNewsArticle } from "./supabaseNews";

// ─── Types ──────────────────────────────────────────────────────────

interface ThemeGroup {
  theme: string;
  headline: string;
  summary: string;
  articles: MappedNewsArticle[];
}

interface TemplateStyles {
  headerBg: string;
  headerTextColor: string;
  bodyBg: string;
  bodyTextColor: string;
  accentColor: string;
  fontFamily: string;
  headingFontSize: string;
  bodyFontSize: string;
  borderRadius: string;
  spacing: string;
  logoText: string;
}

// ─── Default styles ─────────────────────────────────────────────────

const defaultStyles: TemplateStyles = {
  headerBg: '#0f172a',
  headerTextColor: '#ffffff',
  bodyBg: '#f8fafc',
  bodyTextColor: '#1e293b',
  accentColor: '#0284c7',
  fontFamily: "'Segoe UI', Roboto, sans-serif",
  headingFontSize: '22px',
  bodyFontSize: '14px',
  borderRadius: '8px',
  spacing: '20px',
  logoText: 'CLIPPING NEWS',
};

// ─── HTML Rendering ─────────────────────────────────────────────────

const OUTROS_KEYWORDS = ['outros assuntos', 'outros destaques', 'outros'];

function buildGroups(articles: MappedNewsArticle[], aiSummaries?: Record<string, string>): ThemeGroup[] {
  // Deduplicate by ID
  const seen = new Set<string>();
  const unique = articles.filter(a => {
    if (seen.has(a.id)) return false;
    seen.add(a.id);
    return true;
  });

  const map: Record<string, MappedNewsArticle[]> = {};
  for (const a of unique) {
    const t = a.theme || 'Geral';
    if (!map[t]) map[t] = [];
    map[t].push(a);
  }

  return Object.entries(map)
    .sort((a, b) => {
      const aIsOther = OUTROS_KEYWORDS.some(k => a[0].toLowerCase().includes(k));
      const bIsOther = OUTROS_KEYWORDS.some(k => b[0].toLowerCase().includes(k));
      if (aIsOther && !bIsOther) return 1;
      if (!aIsOther && bIsOther) return -1;
      return b[1].length - a[1].length;
    })
    .map(([theme, arts]) => {
      // Use AI-generated summary from cache if available
      const aiSummary = aiSummaries?.[theme];
      return {
        theme,
        headline: arts[0].title,
        summary: aiSummary || (arts.length > 1 ? `${arts.length} notícias sobre ${theme}.` : arts[0].source),
        articles: arts,
      };
    });
}

function renderClippingHTML(groups: ThemeGroup[], styles: TemplateStyles, date: string): string {
  const themeSections = groups.map((group) => `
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
              ${group.articles.map((article) => `
                <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:12px;border-bottom:1px solid #f1f5f9;padding-bottom:12px;">
                  <tr>
                    ${article.image ? `<td width="100" style="vertical-align:top;padding-right:12px;">
                      <img src="${article.image}" width="100" height="70" style="border-radius:6px;object-fit:cover;display:block;" alt="" />
                    </td>` : ''}
                    <td style="vertical-align:top;">
                      <a href="${article.link}" style="color:${styles.accentColor};text-decoration:none;font-weight:600;font-size:${styles.bodyFontSize};font-family:${styles.fontFamily};">${article.title}</a>
                      <div style="margin-top:4px;font-size:12px;color:#94a3b8;font-family:${styles.fontFamily};">
                        ${article.source} &bull; ${new Date(article.published_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                      </div>
                      ${article.conteudo ? `<p style="margin:4px 0 0;font-size:12px;color:#64748b;font-family:${styles.fontFamily};line-height:1.4;">${article.conteudo.substring(0, 200)}${article.conteudo.length > 200 ? '...' : ''}</p>` : ''}
                    </td>
                  </tr>
                </table>
              `).join('')}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  `).join('');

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
        <p style="margin:0;font-size:11px;color:#94a3b8;font-family:${styles.fontFamily};">Este clipping foi gerado automaticamente. Para cancelar o recebimento, entre em contato com o administrador.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ─── Email Transporter ──────────────────────────────────────────────

function getTransporter() {
  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.GMAIL_USER || 'ascomflamengo@gmail.com',
      pass: process.env.GMAIL_APP_PASSWORD || 'rgfeiwutmbaxbsjb',
    },
  });
}

// ─── Scheduler Logic ────────────────────────────────────────────────

function getCurrentTimeInBrazil(): { time: string; date: string; dateFormatted: string } {
  const now = new Date();
  const brFormatter = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const dateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const brDateFormatter = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  return {
    time: brFormatter.format(now),     // "17:50"
    date: dateFormatter.format(now),   // "2026-03-02"
    dateFormatted: brDateFormatter.format(now), // "02 de março de 2026"
  };
}

async function processSchedule(schedule: any, currentDate: string, currentDateFormatted: string) {
  // Resolve effective group IDs (support multiple groups)
  const effectiveGroupIds: number[] = Array.isArray(schedule.groupIds) && schedule.groupIds.length > 0
    ? schedule.groupIds
    : [schedule.groupId];

  console.log(`⏰ Processando agendamento #${schedule.id} para ${effectiveGroupIds.length} grupo(s)`);

  try {
    // Check if already sent today
    if (schedule.lastSentDate === currentDate) {
      console.log(`  ⏭️ Já enviado hoje (${currentDate}), pulando.`);
      return;
    }

    // Collect all members from all groups
    const allGroups = await getEmailGroups(schedule.userId);
    const allMembers: Array<{ email: string; name: string }> = [];
    const groupNames: string[] = [];
    const seenEmails = new Set<string>();

    for (const gid of effectiveGroupIds) {
      const members = await getGroupMembers(gid);
      const grp = allGroups.find(g => g.id === gid);
      if (grp) groupNames.push(grp.name);
      for (const m of members) {
        if (!seenEmails.has(m.email)) {
          seenEmails.add(m.email);
          allMembers.push(m);
        }
      }
    }

    if (allMembers.length === 0) {
      console.log(`  ⚠️ Nenhum membro encontrado nos grupos, pulando.`);
      return;
    }

    const groupName = groupNames.join(', ') || `Grupo #${schedule.groupId}`;

    // Build clipping HTML from real Supabase news
    const articles = await fetchNewsFromSupabase();
    if (articles.length === 0) {
      console.log(`  ⚠️ Nenhuma notícia encontrada no Supabase, pulando envio.`);
      return;
    }

    // Load AI-generated summaries from cache
    let aiSummaries: Record<string, string> | undefined;
    try {
      const cached = await getAiCache('category_summaries');
      if (cached && typeof cached === 'object') {
        aiSummaries = cached as Record<string, string>;
        console.log(`  🧠 Resumos da IA carregados do cache (${Object.keys(aiSummaries).length} temas)`);
      }
    } catch (e) {
      console.warn(`  ⚠️ Não foi possível carregar resumos da IA:`, e);
    }

    const themeGroups = buildGroups(articles, aiSummaries);
    const html = renderClippingHTML(themeGroups, defaultStyles, currentDateFormatted);
    const subject = `Clipping de Notícias - ${currentDateFormatted}`;

    // Send emails
    const transporter = getTransporter();
    const emailAddresses = allMembers.map(m => m.email);
    const results: Array<{ email: string; status: string; error: string | null }> = [];

    console.log(`  📧 Enviando para ${emailAddresses.length} destinatário(s): ${emailAddresses.join(', ')}`);

    for (const email of emailAddresses) {
      try {
        await transporter.sendMail({
          from: `Comunicação Flamengo <${process.env.GMAIL_USER || 'ascomflamengo@gmail.com'}>`,
          to: email,
          subject,
          html,
        });
        results.push({ email, status: 'success', error: null });
        console.log(`  ✅ Email enviado para ${email}`);
      } catch (error: any) {
        results.push({ email, status: 'failed', error: error.message });
        console.error(`  ❌ Erro ao enviar para ${email}:`, error.message);
      }
    }

    const sentCount = results.filter(r => r.status === 'success').length;
    const failedCount = results.filter(r => r.status === 'failed').length;

    // Update last sent
    await updateScheduleLastSent(schedule.id, currentDate);

    // Log to history
    try {
      await createSendHistory({
        subject,
        recipientCount: emailAddresses.length,
        successCount: sentCount,
        failedCount,
        groupName,
        scheduleId: schedule.id,
        sendType: 'scheduled',
        status: failedCount === 0 ? 'success' : sentCount > 0 ? 'partial' : 'failed',
        details: results,
        userId: schedule.userId,
      });
      console.log(`  📝 Histórico registrado: ${sentCount} enviados, ${failedCount} falharam`);
    } catch (err) {
      console.warn('  ⚠️ Não foi possível registrar no histórico:', err);
    }

  } catch (error) {
    console.error(`  ❌ Erro ao processar agendamento #${schedule.id}:`, error);
  }
}

function getCurrentDayOfWeekInBrazil(): number {
  // Returns 0=Sun, 1=Mon, ..., 6=Sat in America/Sao_Paulo timezone
  const now = new Date();
  const dayFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short',
  });
  const dayStr = dayFormatter.format(now); // 'Sun', 'Mon', ...
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return days.indexOf(dayStr);
}

async function checkSchedules() {
  const { time, date, dateFormatted } = getCurrentTimeInBrazil();
  const currentDayOfWeek = getCurrentDayOfWeekInBrazil();
  
  try {
    const activeSchedules = await getAllActiveSchedules();
    
    if (activeSchedules.length === 0) return;

    // Find schedules that match current time AND current day of week
    const matchingSchedules = activeSchedules.filter(s => {
      // Check time: match against scheduleTimes array (or fallback to scheduleTime)
      const times: string[] = Array.isArray(s.scheduleTimes) && (s.scheduleTimes as string[]).length > 0
        ? (s.scheduleTimes as string[])
        : [s.scheduleTime];
      const timeMatches = times.includes(time);
      if (!timeMatches) return false;

      // Check day of week: if daysOfWeek is null/empty, run every day
      const days = s.daysOfWeek as number[] | null;
      if (!days || days.length === 0) return true;
      return days.includes(currentDayOfWeek);
    });

    if (matchingSchedules.length > 0) {
      console.log(`\n🕐 [${time}] ${matchingSchedules.length} agendamento(s) para disparar agora (dia ${currentDayOfWeek})`);
      
      for (const schedule of matchingSchedules) {
        await processSchedule(schedule, date, dateFormatted);
      }
    }
  } catch (error) {
    console.error(`[Scheduler] Erro ao verificar agendamentos:`, error);
  }
}

// ─── Start Scheduler ────────────────────────────────────────────────

let schedulerInterval: ReturnType<typeof setInterval> | null = null;

export function startScheduler() {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
  }

  console.log('🗓️  Scheduler iniciado - verificando agendamentos a cada 60 segundos (timezone: America/Sao_Paulo)');
  
  // Check immediately on start
  checkSchedules();
  
  // Then check every 60 seconds
  schedulerInterval = setInterval(checkSchedules, 60_000);
}

export function stopScheduler() {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
    console.log('🗓️  Scheduler parado');
  }
}
