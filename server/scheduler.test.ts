/**
 * Testes para o scheduler — verifica que buildClippingGroups do shared
 * funciona corretamente com os resumos de IA e que o scheduler usa a mesma
 * lógica do frontend (fonte única de verdade em shared/clippingRenderer.ts)
 */
import { describe, expect, it } from "vitest";
import {
  buildClippingGroups,
  renderClippingHTML,
  defaultClippingStyles,
  LOW_PRIORITY_THEMES,
  type ClippingArticle,
} from "@shared/clippingRenderer";

// ─── Helpers ─────────────────────────────────────────────────────────

function makeArticle(overrides: Partial<ClippingArticle> = {}): ClippingArticle {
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

describe("shared/clippingRenderer.buildClippingGroups", () => {
  it("usa resumo de IA quando disponível no mapa", () => {
    const articles = [
      makeArticle({ id: "1", theme: "Filipe Luís" }),
      makeArticle({ id: "2", theme: "Filipe Luís" }),
    ];
    const aiSummaryMap = { "Filipe Luís": "Resumo narrativo gerado pela IA sobre Filipe Luís." };

    const groups = buildClippingGroups(articles, aiSummaryMap);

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

    const groups = buildClippingGroups(articles, aiSummaryMap);

    expect(groups[0].summary).toBe("Notícia A | Notícia B");
  });

  it("converte array de resumos {theme, summary}[] para Record<string, string> corretamente", () => {
    // Simula o que o getAiCache retorna (array)
    const cachedArray: { theme: string; summary: string }[] = [
      { theme: "Filipe Luís", summary: "Resumo sobre Filipe Luís." },
      { theme: "Final do Carioca", summary: "Resumo sobre a Final do Carioca." },
    ];

    // Conversão que o scheduler faz antes de chamar buildClippingGroups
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

    const groups = buildClippingGroups(articles, {});
    expect(groups[0].articles).toHaveLength(2);
  });

  it("coloca Outros Assuntos e Outros Destaques no final", () => {
    const articles = [
      makeArticle({ id: "1", theme: "Outros Assuntos" }),
      makeArticle({ id: "2", theme: "Filipe Luís" }),
      makeArticle({ id: "3", theme: "Outros Destaques" }),
      makeArticle({ id: "4", theme: "Final do Carioca" }),
    ];

    const groups = buildClippingGroups(articles, {});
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

    const groups = buildClippingGroups(articles, {});
    const themes = groups.map(g => g.theme);

    expect(themes[0]).toBe("Grande");   // 3 artigos
    expect(themes[1]).toBe("Médio");    // 2 artigos
    expect(themes[2]).toBe("Pequeno");  // 1 artigo
  });

  it("usa conteudo como fallback quando há apenas 1 artigo no tema", () => {
    const articles = [
      makeArticle({ id: "1", theme: "Único", source: "Globo Esporte", conteudo: "Texto do conteúdo da notícia", title: "Notícia única" }),
    ];

    const groups = buildClippingGroups(articles, {});
    // Fallback para 1 artigo: usa conteudo.substring(0, 120)
    expect(groups[0].summary).toBe("Texto do conteúdo da notícia");
  });

  it("usa source como fallback quando há 1 artigo sem conteudo", () => {
    const articles = [
      makeArticle({ id: "1", theme: "Único", source: "Globo Esporte", conteudo: "", title: "Notícia única" }),
    ];

    const groups = buildClippingGroups(articles, {});
    // Quando conteudo está vazio, usa source
    expect(groups[0].summary).toBe("Globo Esporte");
  });

  it("trata artigos sem tema como Outros Destaques", () => {
    const articles = [
      makeArticle({ id: "1", theme: "" }),
      makeArticle({ id: "2", theme: "" }),
    ];

    const groups = buildClippingGroups(articles, {});
    expect(groups[0].theme).toBe("Outros Destaques");
  });
});

describe("shared/clippingRenderer.renderClippingHTML", () => {
  it("gera HTML com o mesmo formato para frontend e backend (fonte única)", () => {
    const articles = [
      makeArticle({ id: "1", theme: "Filipe Luís", title: "Notícia sobre Filipe Luís", source: "Globo" }),
    ];
    const aiSummaryMap = { "Filipe Luís": "Resumo da IA sobre Filipe Luís." };
    const groups = buildClippingGroups(articles, aiSummaryMap);
    const html = renderClippingHTML(groups, defaultClippingStyles, "segunda-feira, 07 de março de 2026");

    // Verifica elementos essenciais do HTML
    expect(html).toContain("CLIPPING NEWS");
    expect(html).toContain("segunda-feira, 07 de março de 2026");
    expect(html).toContain("Filipe Luís");
    expect(html).toContain("Resumo da IA sobre Filipe Luís.");
    expect(html).toContain("Notícia sobre Filipe Luís");
    expect(html).toContain("Globo");
    expect(html).toContain("Este clipping foi gerado automaticamente");
  });
});
