/**
 * AI Generator — Nuvem de palavras e resumos de categorias
 *
 * Estas funções são chamadas UMA VEZ a cada ciclo de sincronização do BigQuery (15 min).
 * Os resultados são salvos na tabela `ai_cache` do banco e servidos ao frontend sem nova chamada à API.
 */

import { ENV } from "./_core/env";
import { setAiCache } from "./db";

export type WordCloudItem = { word: string; weight: number };
export type CategorySummary = { theme: string; summary: string };

// ─── Nuvem de Palavras ────────────────────────────────────────────────

export async function generateWordCloud(titles: string[]): Promise<WordCloudItem[]> {
  if (!ENV.openaiApiKey || titles.length === 0) return [];

  const titlesText = titles.join('\n');

  const systemMsg = `Você é um analista de mídia especializado em Flamengo.
Analise os títulos de notícias abaixo e extraia as 15 palavras ou expressões mais relevantes e recorrentes (nomes de pessoas, clubes, eventos, temas).
Exclua artigos, preposições e palavras genéricas ("que", "de", "com", "para", "uma", "um", "em", "o", "a", "e", "é", "do", "da", "no", "na", "os", "as", "ao", "se", "por", "mas", "ou", "foi", "são", "ser", "ter", "tem", "mais", "sobre", "após", "antes", "como", "já", "não", "também").
Exclua OBRIGATORIAMENTE o nome do clube e todas as suas variações: "Flamengo", "Fla", "CRF", "Mengão", "Rubro-Negro", "rubro-negro", pois todas as notícias já são sobre o Flamengo e essas palavras não agregam valor à nuvem.
Atribua um peso de 1 a 10 para cada palavra baseado ESTRITAMENTE na frequência de aparição nos títulos: palavras que aparecem em muitos títulos devem ter peso alto (8-10), palavras raras devem ter peso baixo (1-3). Use toda a escala de 1 a 10 para criar variação visual clara.
Responda APENAS com JSON válido no formato:
{"words":[{"word":"Filipe Luís","weight":9},{"word":"Jorginho","weight":7}]}`;

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ENV.openaiApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-5-mini",
        messages: [
          { role: "system", content: systemMsg },
          { role: "user", content: `Títulos das notícias:\n${titlesText}` },
        ],
        max_completion_tokens: 6000,
        response_format: { type: "json_object" },
      }),
    });

    if (!res.ok) {
      console.error("[aiGenerator] wordCloud OpenAI error:", await res.text());
      return [];
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content ?? "{}";
    let parsed: { words?: WordCloudItem[] } = {};
    try {
      parsed = JSON.parse(content) as { words?: WordCloudItem[] };
    } catch (parseErr: any) {
      console.error("[aiGenerator] wordCloud JSON parse error:", parseErr.message);
      console.error("[aiGenerator] wordCloud raw content (first 500):", content.substring(0, 500));
      return [];
    }
    const words = parsed.words ?? [];

    // Salvar no cache
    await setAiCache("word_cloud", words);
    console.log(`[aiGenerator] ✅ Nuvem de palavras gerada: ${words.length} palavras`);
    return words;
  } catch (err: any) {
    console.error("[aiGenerator] wordCloud Error:", err.message);
    return [];
  }
}

// ─── Resumos de Categorias ────────────────────────────────────────────

export async function generateCategorySummaries(
  groups: { theme: string; titles: string[] }[]
): Promise<CategorySummary[]> {
  if (!ENV.openaiApiKey || groups.length === 0) return [];

  const prompt = groups.map(g =>
    `Categoria: ${g.theme}\nNotícias:\n${g.titles.map((t, i) => `${i + 1}. ${t}`).join('\n')}`
  ).join('\n\n');

  const systemMsg = `Você é um editor de clipping executivo do Flamengo.
Para cada categoria listada, escreva UM parágrafo curto (máximo 4 linhas, até 300 caracteres) resumindo o que está acontecendo naquele tema, com base nos títulos das notícias. Seja direto e informativo, como um editor de jornal. Não liste as manchetes — escreva um resumo narrativo.
Responda APENAS com JSON válido no formato:
{"summaries":[{"theme":"Nome da Categoria","summary":"Texto do resumo"}]}`;

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ENV.openaiApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-5-mini",
        messages: [
          { role: "system", content: systemMsg },
          { role: "user", content: prompt },
        ],
        max_completion_tokens: 4000,
        response_format: { type: "json_object" },
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      console.error("[aiGenerator] summaries OpenAI error:", err);
      return groups.map(g => ({ theme: g.theme, summary: g.titles.slice(0, 3).join(' | ') }));
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(content) as { summaries?: CategorySummary[] };

    let summaries: CategorySummary[] = [];
    if (parsed.summaries && Array.isArray(parsed.summaries)) {
      const summaryMap = new Map(parsed.summaries.map(s => [s.theme, s.summary]));
      summaries = groups.map(g => ({
        theme: g.theme,
        summary: summaryMap.get(g.theme) || g.titles.slice(0, 3).join(' | '),
      }));
    } else {
      summaries = groups.map(g => ({ theme: g.theme, summary: g.titles.slice(0, 3).join(' | ') }));
    }

    // Salvar no cache
    await setAiCache("category_summaries", summaries);
    console.log(`[aiGenerator] ✅ Resumos gerados: ${summaries.length} categorias`);
    return summaries;
  } catch (err: any) {
    console.error("[aiGenerator] summaries Error:", err.message);
    return groups.map(g => ({ theme: g.theme, summary: g.titles.slice(0, 3).join(' | ') }));
  }
}
