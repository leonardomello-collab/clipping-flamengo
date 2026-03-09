/**
 * Backend Scheduler - Verifica agendamentos a cada minuto e dispara emails
 * Usa o fuso horário America/Sao_Paulo (GMT-3) para comparar horários
 * Busca notícias reais do Supabase (sincronizadas do BigQuery)
 *
 * O HTML do email é gerado pela mesma função usada pelo frontend (shared/clippingRenderer.ts),
 * garantindo que o email agendado seja 100% idêntico ao email do Preview & Envio.
 */
import {
  getAllActiveSchedules,
  getGroupMembers,
  getEmailGroups,
  updateScheduleLastSent,
  createSendHistory,
  getAiCache,
} from "./db";
import { fetchNewsFromSupabase } from "./supabaseNews";
import {
  renderClippingHTML,
  buildClippingGroups,
  defaultClippingStyles,
} from "@shared/clippingRenderer";
import { createEmailTransporter, sendClippingEmail } from "./emailSender";

// ─── In-memory lock to prevent concurrent processing of the same schedule ────
// This prevents duplicate sends when the server restarts exactly at the scheduled time
// or when checkSchedules() is called twice within the same minute.
const processingLock = new Set<number>();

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
  // Same format as ClippingPreviewPage.tsx: weekday + day + month + year
  const brDateFormatter = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  return {
    time: brFormatter.format(now),         // "17:50"
    date: dateFormatter.format(now),       // "2026-03-02"
    dateFormatted: brDateFormatter.format(now), // "segunda-feira, 02 de março de 2026"
  };
}

async function processSchedule(schedule: any, currentDate: string, currentDateFormatted: string) {
  // Prevent concurrent processing of the same schedule (race condition guard)
  if (processingLock.has(schedule.id)) {
    console.log(`  🔒 Agendamento #${schedule.id} já está sendo processado, ignorando chamada duplicada.`);
    return;
  }
  processingLock.add(schedule.id);

  // Resolve effective group IDs (support multiple groups)
  const effectiveGroupIds: number[] = Array.isArray(schedule.groupIds) && schedule.groupIds.length > 0
    ? schedule.groupIds
    : [schedule.groupId];

  console.log(`⏰ Processando agendamento #${schedule.id} para ${effectiveGroupIds.length} grupo(s)`);

  try {
    // Check if already sent today (re-fetch from DB to get the latest value)
    // This handles the case where the server restarted and the in-memory schedule is stale
    const freshSchedules = await getAllActiveSchedules();
    const freshSchedule = freshSchedules.find((s: any) => s.id === schedule.id);
    const lastSentDate = freshSchedule?.lastSentDate ?? schedule.lastSentDate;

    if (lastSentDate === currentDate) {
      console.log(`  ⏭️ Já enviado hoje (${currentDate}), pulando.`);
      processingLock.delete(schedule.id);
      return;
    }

    // Collect all members from all groups
    const allGroups = await getEmailGroups(schedule.userId);
    const allMembers: Array<{ email: string; name: string }> = [];
    const groupNames: string[] = [];
    const seenEmails = new Set<string>();

    for (const gid of effectiveGroupIds) {
      const members = await getGroupMembers(gid);
      const grp = allGroups.find((g: any) => g.id === gid);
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
      processingLock.delete(schedule.id);
      return;
    }

    const groupName = groupNames.join(', ') || `Grupo #${schedule.groupId}`;

    // Build clipping HTML from real Supabase news
    const articles = await fetchNewsFromSupabase();
    if (articles.length === 0) {
      console.log(`  ⚠️ Nenhuma notícia encontrada no Supabase, pulando envio.`);
      processingLock.delete(schedule.id);
      return;
    }

    // Load AI-generated summaries from cache
    // The cache stores Array<{theme: string, summary: string}>, convert to Record<string, string>
    const aiSummaryMap: Record<string, string> = {};
    try {
      const cached = await getAiCache('category_summaries');
      if (cached && Array.isArray(cached)) {
        for (const item of cached as { theme: string; summary: string }[]) {
          if (item.theme && item.summary) {
            aiSummaryMap[item.theme] = item.summary;
          }
        }
        console.log(`  🧠 Resumos da IA carregados do cache (${Object.keys(aiSummaryMap).length} temas)`);
      } else {
        console.log(`  ℹ️ Nenhum resumo de IA encontrado no cache, usando fallback.`);
      }
    } catch (e) {
      console.warn(`  ⚠️ Não foi possível carregar resumos da IA:`, e);
    }

    // Use the SAME buildClippingGroups and renderClippingHTML as the frontend
    // This guarantees the scheduled email is 100% identical to the Preview & Envio email
    const themeGroups = buildClippingGroups(articles, aiSummaryMap);

    // Carrega os estilos salvos do template (mesmos da aba Template do painel)
    let templateStyles = { ...defaultClippingStyles };
    try {
      const savedStyles = await getAiCache('template_styles');
      if (savedStyles && typeof savedStyles === 'object') {
        templateStyles = { ...defaultClippingStyles, ...(savedStyles as Record<string, string>) };
        console.log(`  🎨 Estilos do template carregados do banco`);
      }
    } catch (e) {
      console.warn(`  ⚠️ Não foi possível carregar estilos do template, usando padrão:`, e);
    }

    const html = renderClippingHTML(themeGroups, templateStyles, currentDateFormatted);
    const subject = `Clipping de Notícias - ${currentDateFormatted}`;

    // Mark as sent BEFORE sending emails to prevent duplicate sends in race conditions
    await updateScheduleLastSent(schedule.id, currentDate);
    console.log(`  📌 lastSentDate atualizado para ${currentDate} (antes do envio)`);

    // Send emails using the centralized anti-spam helper
    const transporter = createEmailTransporter();
    const emailAddresses = allMembers.map(m => m.email);
    const results: Array<{ email: string; status: string; error: string | null }> = [];

    console.log(`  📧 Enviando para ${emailAddresses.length} destinatário(s): ${emailAddresses.join(', ')}`);

    for (const email of emailAddresses) {
      const result = await sendClippingEmail(transporter, { to: email, subject, html });
      if (result.success) {
        results.push({ email, status: 'success', error: null });
        console.log(`  ✅ Email enviado para ${email}`);
      } else {
        results.push({ email, status: 'failed', error: result.error ?? 'Erro desconhecido' });
        console.error(`  ❌ Erro ao enviar para ${email}:`, result.error);
      }
    }

    const sentCount = results.filter(r => r.status === 'success').length;
    const failedCount = results.filter(r => r.status === 'failed').length;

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
  } finally {
    // Always release the lock so future runs can proceed
    processingLock.delete(schedule.id);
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

async function checkSchedules(catchUp = false) {
  const { time, date, dateFormatted } = getCurrentTimeInBrazil();
  const currentDayOfWeek = getCurrentDayOfWeekInBrazil();

  try {
    const activeSchedules = await getAllActiveSchedules();

    if (activeSchedules.length === 0) return;

    // Find schedules that match current time AND current day of week
    const matchingSchedules = activeSchedules.filter((s: any) => {
      // Check day of week: if daysOfWeek is null/empty, run every day
      const days = s.daysOfWeek as number[] | null;
      const dayMatches = !days || days.length === 0 || days.includes(currentDayOfWeek);
      if (!dayMatches) return false;

      if (catchUp) {
        // Catch-up mode: include schedules that should have run today but haven't yet
        // This handles server restarts that missed the scheduled time
        const times: string[] = Array.isArray(s.scheduleTimes) && (s.scheduleTimes as string[]).length > 0
          ? (s.scheduleTimes as string[])
          : [s.scheduleTime];
        // Only catch up if not already sent today AND at least one scheduled time has passed
        if (s.lastSentDate === date) return false; // already sent today
        const hasPastTime = times.some((t: string) => t <= time);
        return hasPastTime;
      }

      // Normal mode: exact time match
      const times: string[] = Array.isArray(s.scheduleTimes) && (s.scheduleTimes as string[]).length > 0
        ? (s.scheduleTimes as string[])
        : [s.scheduleTime];
      return times.includes(time);
    });

    if (matchingSchedules.length > 0) {
      const label = catchUp ? 'catch-up' : `[⏰ ${time}]`;
      console.log(`\n${label} ${matchingSchedules.length} agendamento(s) para disparar agora (dia ${currentDayOfWeek})`);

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

  // On startup, run catch-up check: send any schedule that should have run today but was missed
  // (e.g., server was offline at the scheduled time)
  checkSchedules(true);

  // Then check every 60 seconds for exact-time matches
  schedulerInterval = setInterval(() => checkSchedules(false), 60_000);
}

export function stopScheduler() {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
    console.log('🗓️  Scheduler parado');
  }
}
