/**
 * shared/clippingRenderer.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Fonte única de verdade para a geração do HTML do clipping.
 * Usada tanto pelo frontend (Preview & Envio) quanto pelo backend (scheduler).
 * Qualquer alteração aqui se reflete em ambos os lados automaticamente.
 */

// ─── Types ──────────────────────────────────────────────────────────────────

export interface ClippingArticle {
  id: string;
  title: string;
  link: string;
  source: string;
  published_at: string;
  image: string;
  conteudo: string;
  theme: string;
  created_at: string;
}

export interface ClippingThemeGroup {
  theme: string;
  headline: string;
  summary: string;
  articles: ClippingArticle[];
}

export interface ClippingTemplateStyles {
  headerImageUrl?: string; // URL da imagem 21:9 do cabeçalho (novo formato)
  bodyBg: string;
  bodyTextColor: string;
  accentColor: string;
  fontFamily: string;
  headingFontSize: string;
  bodyFontSize: string;
  borderRadius: string;
  spacing: string;
  // Campos legados mantidos para compatibilidade
  headerBg?: string;
  headerTextColor?: string;
  logoText?: string;
}

// ─── Default styles ──────────────────────────────────────────────────────────

export const defaultClippingStyles: ClippingTemplateStyles = {
  headerImageUrl: '',
  bodyBg: '#f8fafc',
  bodyTextColor: '#1e293b',
  accentColor: '#0284c7',
  fontFamily: "'Segoe UI', Roboto, sans-serif",
  headingFontSize: '22px',
  bodyFontSize: '14px',
  borderRadius: '8px',
  spacing: '20px',
};

// ─── Low-priority themes (appear last) ──────────────────────────────────────

export const LOW_PRIORITY_THEMES = ['Outros Assuntos', 'Outros Destaques'];

// ─── Build summary fallback (when AI summary is not available) ───────────────

function buildGroupSummaryFallback(arts: ClippingArticle[]): string {
  if (arts.length === 1) {
    return arts[0].conteudo?.substring(0, 120) || arts[0].source || '';
  }
  const titles = arts.map((a) => a.title);
  if (titles.length <= 3) {
    return titles.join(' | ');
  }
  return (
    titles.slice(0, 3).join(' | ') +
    ` e mais ${titles.length - 3} matéria${titles.length - 3 > 1 ? 's' : ''}.`
  );
}

// ─── Build theme groups ───────────────────────────────────────────────────────

/**
 * Groups articles by theme, deduplicates by ID, sorts by article count,
 * and applies AI-generated summaries when available.
 *
 * @param articles  - Array of articles (from Supabase / tRPC)
 * @param aiSummaryMap - Map of theme → AI-generated summary (optional)
 */
export function buildClippingGroups(
  articles: ClippingArticle[],
  aiSummaryMap: Record<string, string> = {}
): ClippingThemeGroup[] {
  // Deduplicate by ID
  const seen = new Set<string>();
  const unique = articles.filter((a) => {
    if (seen.has(a.id)) return false;
    seen.add(a.id);
    return true;
  });

  const map: Record<string, ClippingArticle[]> = {};
  for (const a of unique) {
    const t = a.theme || 'Outros Destaques';
    if (!map[t]) map[t] = [];
    map[t].push(a);
  }

  const entries = Object.entries(map);

  // Separate high-priority from low-priority themes
  const mainEntries = entries.filter(([theme]) => !LOW_PRIORITY_THEMES.includes(theme));
  const lowEntries = entries.filter(([theme]) => LOW_PRIORITY_THEMES.includes(theme));

  // Sort each group by article count (descending)
  const sortByCount = (
    a: [string, ClippingArticle[]],
    b: [string, ClippingArticle[]]
  ) => b[1].length - a[1].length;
  mainEntries.sort(sortByCount);
  lowEntries.sort(sortByCount);

  return [...mainEntries, ...lowEntries].map(([theme, arts]) => ({
    theme,
    headline: theme,
    summary: aiSummaryMap[theme] ?? buildGroupSummaryFallback(arts),
    articles: arts,
  }));
}

// ─── Render HTML ─────────────────────────────────────────────────────────────

/**
 * Renders the full clipping email HTML.
 * This is the single source of truth — used by both the Preview page and the scheduler.
 */
export function renderClippingHTML(
  groups: ClippingThemeGroup[],
  styles: ClippingTemplateStyles,
  date: string
): string {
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
              <p style="margin:0 0 16px;font-size:${styles.bodyFontSize};color:#64748b;font-family:${styles.fontFamily};line-height:1.5;">${group.summary}</p>
              ${group.articles
                .map(
                  (article) => `
                <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:12px;border-bottom:1px solid #f1f5f9;padding-bottom:12px;">
                  <tr>
                    ${
                      article.image
                        ? `<td width="100" style="vertical-align:top;padding-right:12px;">
                            <img src="${article.image}" width="100" height="70" style="border-radius:6px;object-fit:cover;display:block;" alt="" />
                          </td>`
                        : ''
                    }
                    <td style="vertical-align:top;">
                      <a href="${article.link}" style="color:${styles.accentColor};text-decoration:none;font-weight:600;font-size:${styles.bodyFontSize};font-family:${styles.fontFamily};">${article.title}</a>
                      <div style="margin-top:4px;font-size:12px;color:#94a3b8;font-family:${styles.fontFamily};">
                        ${article.source} &bull; ${article.published_at}
                      </div>
                      ${article.conteudo ? `<p style="margin:4px 0 0;font-size:12px;color:#64748b;font-family:${styles.fontFamily};line-height:1.4;">${article.conteudo.substring(0, 200)}${article.conteudo.length > 200 ? '...' : ''}</p>` : ''}
                    </td>
                  </tr>
                </table>
              `
                )
                .join('')}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  `
    )
    .join('');

  // Cabeçalho: imagem 21:9 (se configurada) + faixa de data/hora em fundo branco
  const headerImageRow = styles.headerImageUrl
    ? `<tr>
      <td style="padding:0;line-height:0;">
        <img src="${styles.headerImageUrl}" width="680" alt="Cabeçalho" style="display:block;width:100%;max-width:680px;height:auto;aspect-ratio:21/9;object-fit:cover;" />
      </td>
    </tr>`
    : `<tr>
      <td style="background:${styles.headerBg ?? '#0f172a'};padding:24px ${styles.spacing};text-align:center;">
        <h1 style="margin:0;color:${styles.headerTextColor ?? '#ffffff'};font-size:28px;font-family:${styles.fontFamily};letter-spacing:2px;font-weight:800;">${styles.logoText ?? 'CLIPPING NEWS'}</h1>
      </td>
    </tr>`;

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:${styles.bodyBg};font-family:${styles.fontFamily};">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;margin:0 auto;">
    ${headerImageRow}
    <tr>
      <td style="background:#ffffff;padding:12px ${styles.spacing};text-align:center;border-bottom:1px solid #e2e8f0;">
        <p style="margin:0;font-size:13px;color:#64748b;font-family:${styles.fontFamily};">${date}</p>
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
