/**
 * Backend Scheduler - Verifica agendamentos a cada minuto e dispara emails
 * Usa o fuso horário America/Sao_Paulo (GMT-3) para comparar horários
 */
import nodemailer from "nodemailer";
import {
  getAllActiveSchedules,
  getGroupMembers,
  getEmailGroups,
  updateScheduleLastSent,
  createSendHistory,
} from "./db";

// ─── Types ──────────────────────────────────────────────────────────

interface NewsArticle {
  title: string;
  link: string;
  source: string;
  published_at: string;
  image: string;
  conteudo: string;
  risco_crise: string;
  theme: string;
}

interface ThemeGroup {
  theme: string;
  headline: string;
  summary: string;
  articles: NewsArticle[];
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

// ─── Default styles & mock data (same as frontend) ──────────────────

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

const themeHeadlines: Record<string, { headline: string; summary: string }> = {
  Economia: {
    headline: 'Cenario Economico: Selic estavel, dolar em queda e mercados otimistas',
    summary: 'O Banco Central optou por manter a Selic em 13,75%, enquanto o dolar recuou para R$ 4,87.',
  },
  Tecnologia: {
    headline: 'Tecnologia em destaque: Marco da IA aprovado e investimentos bilionarios',
    summary: 'O Senado aprovou o marco regulatorio da inteligencia artificial no Brasil.',
  },
  'Meio Ambiente': {
    headline: 'Meio Ambiente: Avancos na Amazonia ofuscados por crise hidrica no Nordeste',
    summary: 'O desmatamento na Amazonia caiu 40%, mas a crise hidrica ameaca cinco estados nordestinos.',
  },
  Saude: {
    headline: 'Saude: Campanha vacinal massiva em contraste com superlotacao hospitalar',
    summary: 'O SUS lancou campanha para imunizar 80 milhoes de brasileiros.',
  },
  Politica: {
    headline: 'Politica: Reforma tributaria avanca em meio a escandalo no governo',
    summary: 'A regulamentacao da reforma tributaria entra em fase final.',
  },
};

function getMockArticles(): NewsArticle[] {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600000).toISOString();
  return [
    { title: 'Banco Central mantém Selic em 13,75% e sinaliza cautela com inflação', link: 'https://exemplo.com/economia/selic-mantida', source: 'Folha de S.Paulo', published_at: hoursAgo(1), image: 'https://images.pexels.com/photos/6801648/pexels-photo-6801648.jpeg?auto=compress&cs=tinysrgb&w=600', conteudo: 'O Copom decidiu manter a taxa Selic em 13,75% ao ano.', risco_crise: 'medio', theme: 'Economia' },
    { title: 'Dólar recua e fecha a R$ 4,87 após dados de emprego nos EUA', link: 'https://exemplo.com/economia/dolar-recua', source: 'Valor Econômico', published_at: hoursAgo(2), image: 'https://images.pexels.com/photos/4386431/pexels-photo-4386431.jpeg?auto=compress&cs=tinysrgb&w=600', conteudo: 'O dólar comercial registrou queda de 0,8%.', risco_crise: 'baixo', theme: 'Economia' },
    { title: 'Bolsas globais operam em alta com otimismo sobre acordo comercial', link: 'https://exemplo.com/economia/bolsas-alta', source: 'InfoMoney', published_at: hoursAgo(3), image: 'https://images.pexels.com/photos/6120214/pexels-photo-6120214.jpeg?auto=compress&cs=tinysrgb&w=600', conteudo: 'Os principais índices acionários registram ganhos.', risco_crise: 'baixo', theme: 'Economia' },
    { title: 'Novo marco regulatório da IA é aprovado pelo Senado', link: 'https://exemplo.com/tecnologia/marco-ia', source: 'G1', published_at: hoursAgo(2), image: 'https://images.pexels.com/photos/8386440/pexels-photo-8386440.jpeg?auto=compress&cs=tinysrgb&w=600', conteudo: 'O Senado aprovou o marco regulatório para IA.', risco_crise: 'baixo', theme: 'Tecnologia' },
    { title: 'Big techs investem US$ 50 bi em data centers no Brasil', link: 'https://exemplo.com/tecnologia/data-centers', source: 'Estadão', published_at: hoursAgo(4), image: 'https://images.pexels.com/photos/325229/pexels-photo-325229.jpeg?auto=compress&cs=tinysrgb&w=600', conteudo: 'Investimentos conjuntos de US$ 50 bilhões em data centers.', risco_crise: 'baixo', theme: 'Tecnologia' },
    { title: 'Desmatamento na Amazônia cai 40% no último trimestre', link: 'https://exemplo.com/meio-ambiente/desmatamento-queda', source: 'BBC Brasil', published_at: hoursAgo(3), image: 'https://images.pexels.com/photos/975771/pexels-photo-975771.jpeg?auto=compress&cs=tinysrgb&w=600', conteudo: 'Dados do INPE mostram queda de 40%.', risco_crise: 'medio', theme: 'Meio Ambiente' },
    { title: 'Crise hídrica ameaça abastecimento em cinco estados do Nordeste', link: 'https://exemplo.com/meio-ambiente/crise-hidrica', source: 'UOL', published_at: hoursAgo(1), image: 'https://images.pexels.com/photos/1446076/pexels-photo-1446076.jpeg?auto=compress&cs=tinysrgb&w=600', conteudo: 'Estiagem prolongada compromete abastecimento.', risco_crise: 'alto', theme: 'Meio Ambiente' },
    { title: 'SUS amplia cobertura vacinal com nova campanha nacional', link: 'https://exemplo.com/saude/campanha-vacinal', source: 'Folha de S.Paulo', published_at: hoursAgo(4), image: 'https://images.pexels.com/photos/5863389/pexels-photo-5863389.jpeg?auto=compress&cs=tinysrgb&w=600', conteudo: 'Campanha pretende imunizar 80 milhões.', risco_crise: 'baixo', theme: 'Saude' },
    { title: 'Hospitais públicos enfrentam superlotação em capitais', link: 'https://exemplo.com/saude/superlotacao', source: 'G1', published_at: hoursAgo(2), image: 'https://images.pexels.com/photos/247786/pexels-photo-247786.jpeg?auto=compress&cs=tinysrgb&w=600', conteudo: 'Taxa de ocupação superior a 95%.', risco_crise: 'alto', theme: 'Saude' },
    { title: 'Reforma tributária entra em fase final de regulamentação', link: 'https://exemplo.com/politica/reforma-tributaria', source: 'Valor Econômico', published_at: hoursAgo(3), image: 'https://images.pexels.com/photos/3760067/pexels-photo-3760067.jpeg?auto=compress&cs=tinysrgb&w=600', conteudo: 'Congresso avança na regulamentação.', risco_crise: 'medio', theme: 'Politica' },
    { title: 'Escândalo de corrupção atinge alto escalão do governo federal', link: 'https://exemplo.com/politica/escandalo-corrupcao', source: 'Correio Braziliense', published_at: hoursAgo(1), image: 'https://images.pexels.com/photos/6077123/pexels-photo-6077123.jpeg?auto=compress&cs=tinysrgb&w=600', conteudo: 'Investigações revelaram esquema de desvio.', risco_crise: 'alto', theme: 'Politica' },
  ];
}

// ─── HTML Rendering ─────────────────────────────────────────────────

function riskBadge(risk: string): string {
  const colors: Record<string, string> = { alto: '#dc2626', medio: '#d97706', baixo: '#16a34a' };
  const color = colors[risk] || '#6b7280';
  return `<span style="display:inline-block;padding:2px 8px;border-radius:12px;background:${color};color:#fff;font-size:11px;font-weight:600;text-transform:uppercase;">${risk}</span>`;
}

function buildGroups(articles: NewsArticle[]): ThemeGroup[] {
  const map: Record<string, NewsArticle[]> = {};
  for (const a of articles) {
    const t = a.theme || 'Outros Destaques';
    if (!map[t]) map[t] = [];
    map[t].push(a);
  }
  return Object.entries(map)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([theme, arts]) => {
      const h = themeHeadlines[theme];
      return {
        theme,
        headline: h?.headline || arts[0].title,
        summary: h?.summary || `${arts.length} matéria(s) sobre este assunto.`,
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
                        ${article.source} &nbsp;${riskBadge(article.risco_crise)}
                      </div>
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
  // Format in Brazil timezone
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
  console.log(`⏰ Processando agendamento #${schedule.id} (${schedule.scheduleTime}) para grupo #${schedule.groupId}`);

  try {
    // Check if already sent today
    if (schedule.lastSentDate === currentDate) {
      console.log(`  ⏭️ Já enviado hoje (${currentDate}), pulando.`);
      return;
    }

    // Get group members
    const members = await getGroupMembers(schedule.groupId);
    if (members.length === 0) {
      console.log(`  ⚠️ Grupo #${schedule.groupId} não tem membros, pulando.`);
      return;
    }

    // Get group name
    const groups = await getEmailGroups(schedule.userId);
    const group = groups.find(g => g.id === schedule.groupId);
    const groupName = group?.name || `Grupo #${schedule.groupId}`;

    // Build clipping HTML
    const articles = getMockArticles();
    const themeGroups = buildGroups(articles);
    const html = renderClippingHTML(themeGroups, defaultStyles, currentDateFormatted);
    const subject = `Clipping de Notícias - ${currentDateFormatted}`;

    // Send emails
    const transporter = getTransporter();
    const emailAddresses = members.map(m => m.email);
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

async function checkSchedules() {
  const { time, date, dateFormatted } = getCurrentTimeInBrazil();
  
  try {
    const activeSchedules = await getAllActiveSchedules();
    
    if (activeSchedules.length === 0) return;

    // Find schedules that match current time (HH:mm)
    const matchingSchedules = activeSchedules.filter(s => s.scheduleTime === time);

    if (matchingSchedules.length > 0) {
      console.log(`\n🕐 [${time}] ${matchingSchedules.length} agendamento(s) para disparar agora`);
      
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
