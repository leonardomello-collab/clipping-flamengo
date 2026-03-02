import type { ThemeGroup, TemplateStyles } from '../types';

function riskBadge(risk: string): string {
  const colors: Record<string, string> = {
    alto: '#dc2626',
    medio: '#d97706',
    baixo: '#16a34a',
  };
  const color = colors[risk] || '#6b7280';
  return `<span style="display:inline-block;padding:2px 8px;border-radius:12px;background:${color};color:#fff;font-size:11px;font-weight:600;text-transform:uppercase;">${risk}</span>`;
}

export function renderClippingHTML(
  groups: ThemeGroup[],
  styles: TemplateStyles,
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
              <h3 style="margin:0 0 8px;font-size:17px;color:${styles.bodyTextColor};font-family:${styles.fontFamily};font-weight:700;">${group.headline}</h3>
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
                        ${article.source} &bull; ${new Date(article.published_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                        &nbsp;${riskBadge(article.risco_crise)}
                      </div>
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
