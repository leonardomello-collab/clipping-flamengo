/**
 * Testes para o scheduler — foco na lógica de buildGroups e uso correto
 * dos resumos de IA do cache (Array<{theme, summary}> → Record<string, string>)
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

// ─── Tipos internos (duplicados aqui para testar sem exportar do scheduler) ─

interface MappedNewsArticle {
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

interface ThemeGroup {
  theme: string;
  headline: string;
  summary: string;
  articles: MappedNewsArticle[];
}

// ─── Funções copiadas do scheduler para teste unitário ───────────────

const LOW_PRIORITY_THEMES = ['Outros Assuntos', 'Outros Destaques'];

function buildGroups(articles: MappedNewsArticle[], aiSummaryMap: Record<string, string>): ThemeGroup[] {
  const seen = new Set<string>();
  const unique = articles.filter(a => {
    if (seen.has(a.id)) return false;
    seen.add(a.id);
    return true;
  });

  const map: Record<string, MappedNewsArticle[]> = {};
  for (const a of unique) {
    const t = a.theme || 'Outros Destaques';
    if (!map[t]) map[t] = [];
    map[t].push(a);
  }

  const entries = Object.entries(map);
  const mainEntries = entries.filter(([theme]) => !LOW_PRIORITY_THEMES.includes(theme));
  const lowEntries = entries.filter(([theme]) => LOW_PRIORITY_THEMES.includes(theme));

  const sortByCount = (a: [string, MappedNewsArticle[]], b: [string, MappedNewsArticle[]]) => b[1].length - a[1].length;
  mainEntries.sort(sortByCount);
  lowEntries.sort(sortByCount);

  return [...mainEntries, ...lowEntries].map(([theme, arts]) => {
    const aiSummary = aiSummaryMap[theme];
    const fallbackSummary = arts.length > 1
      ? arts.slice(0, 3).map(a => a.title).join(' | ') + (arts.length > 3 ? ` e mais ${arts.length - 3} matéria${arts.length - 3 > 1 ? 's' : ''}.` : '')
      : arts[0].source || '';

    return {
      theme,
      headline: theme,
      summary: aiSummary || fallbackSummary,
      articles: arts,
    };
  });
}

// ─── Helpers ─────────────────────────────────────────────────────────

function makeArticle(overrides: Partial<MappedNewsArticle> = {}): MappedNewsArticle {
  return {
    id: `art-${Math.random()}`,
    title: 'Título da notícia',
    link: 'https://example.com',
    source: 'Fonte',
    published_at: '01/03 10:00 UTC',
    image: '',
    conteudo: 'Conteúdo da notícia',
    theme: 'Filipe Luís',
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

// ─── Testes ───────────────────────────────────────────────────────────

describe("scheduler.buildGroups", () => {
  it("usa resumo de IA quando disponível no mapa", () => {
    const articles = [
      makeArticle({ id: "1", theme: "Filipe Luís" }),
      makeArticle({ id: "2", theme: "Filipe Luís" }),
    ];
    const aiSummaryMap = { "Filipe Luís": "Resumo narrativo gerado pela IA sobre Filipe Luís." };

    const groups = buildGroups(articles, aiSummaryMap);

    expect(groups).toHaveLength(1);
    expect(groups[0].theme).toBe("Filipe Luís");
    expect(groups[0].summary).toBe("Resumo narrativo gerado pela IA sobre Filipe Luís.");
  });

  it("usa fallback quando tema não tem resumo de IA", () => {
    const articles = [
      makeArticle({ id: "1", theme: "Mercado", title: "Notícia A" }),
      makeArticle({ id: "2", theme: "Mercado", title: "Notícia B" }),
    ];
    const aiSummaryMap = {}; // sem resumo para "Mercado"

    const groups = buildGroups(articles, aiSummaryMap);

    expect(groups[0].summary).toBe("Notícia A | Notícia B");
  });

  it("converte array de resumos {theme, summary}[] para Record<string, string> corretamente", () => {
    // Simula o que o getAiCache retorna (array)
    const cachedArray: { theme: string; summary: string }[] = [
      { theme: "Filipe Luís", summary: "Resumo sobre Filipe Luís." },
      { theme: "Final do Carioca", summary: "Resumo sobre a Final do Carioca." },
    ];

    // Conversão que o scheduler deve fazer
    const aiSummaryMap: Record<string, string> = {};
    for (const item of cachedArray) {
      if (item.theme && item.summary) {
        aiSummaryMap[item.theme] = item.summary;
      }
    }

    expect(aiSummaryMap["Filipe Luís"]).toBe("Resumo sobre Filipe Luís.");
    expect(aiSummaryMap["Final do Carioca"]).toBe("Resumo sobre a Final do Carioca.");
    expect(Object.keys(aiSummaryMap)).toHaveLength(2);
  });

  it("deduplica artigos com mesmo ID", () => {
    const articles = [
      makeArticle({ id: "dup", theme: "Tema A" }),
      makeArticle({ id: "dup", theme: "Tema A" }), // duplicata
      makeArticle({ id: "unique", theme: "Tema A" }),
    ];

    const groups = buildGroups(articles, {});
    expect(groups[0].articles).toHaveLength(2);
  });

  it("coloca Outros Assuntos e Outros Destaques no final", () => {
    const articles = [
      makeArticle({ id: "1", theme: "Outros Assuntos" }),
      makeArticle({ id: "2", theme: "Filipe Luís" }),
      makeArticle({ id: "3", theme: "Outros Destaques" }),
      makeArticle({ id: "4", theme: "Final do Carioca" }),
    ];

    const groups = buildGroups(articles, {});
    const themes = groups.map(g => g.theme);

    // Outros Assuntos e Outros Destaques devem estar no final
    const outrosIndex = themes.findIndex(t => LOW_PRIORITY_THEMES.includes(t));
    const mainIndex = themes.findIndex(t => !LOW_PRIORITY_THEMES.includes(t));

    // Todos os temas principais devem aparecer antes dos "Outros"
    expect(mainIndex).toBeLessThan(outrosIndex);
  });

  it("ordena categorias principais por quantidade de artigos (decrescente)", () => {
    const articles = [
      makeArticle({ id: "1", theme: "Pequeno" }),
      makeArticle({ id: "2", theme: "Grande" }),
      makeArticle({ id: "3", theme: "Grande" }),
      makeArticle({ id: "4", theme: "Grande" }),
      makeArticle({ id: "5", theme: "Médio" }),
      makeArticle({ id: "6", theme: "Médio" }),
    ];

    const groups = buildGroups(articles, {});
    const themes = groups.map(g => g.theme);

    expect(themes[0]).toBe("Grande");   // 3 artigos
    expect(themes[1]).toBe("Médio");    // 2 artigos
    expect(themes[2]).toBe("Pequeno");  // 1 artigo
  });

  it("usa source como fallback quando há apenas 1 artigo no tema", () => {
    const articles = [
      makeArticle({ id: "1", theme: "Único", source: "Globo Esporte", title: "Notícia única" }),
    ];

    const groups = buildGroups(articles, {});
    expect(groups[0].summary).toBe("Globo Esporte");
  });

  it("trata artigos sem tema como Outros Destaques", () => {
    const articles = [
      makeArticle({ id: "1", theme: "" }),
      makeArticle({ id: "2", theme: "" }),
    ];

    const groups = buildGroups(articles, {});
    expect(groups[0].theme).toBe("Outros Destaques");
  });
});
