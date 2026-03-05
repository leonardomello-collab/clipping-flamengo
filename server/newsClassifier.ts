/**
 * News Classifier via ChatGPT (gpt-4o-mini)
 *
 * Recebe uma lista de artigos e retorna cada um com um tema atribuído pela IA.
 * Notícias sobre o Flamengo são agrupadas por tema relevante.
 * Notícias não relacionadas ao Flamengo vão para "Outros Assuntos".
 */
import { ENV } from "./_core/env";

export interface ArticleInput {
  id: string;
  title: string;
  description: string;
}

export interface ArticleClassified {
  id: string;
  theme: string;
}

const SYSTEM_PROMPT = `Você é um assistente especializado em análise de notícias sobre o Flamengo para um clipping executivo.

Receberá uma lista de artigos jornalísticos e deverá classificar cada um com um tema.

REGRAS DE CLASSIFICAÇÃO:
1. Notícias relacionadas ao Flamengo devem ser agrupadas em temas relevantes e específicos
2. Crie entre 3 e 8 grupos temáticos para notícias do Flamengo (não mais que isso)
3. Cada nome de tema deve ser curto e claro (máximo 30 caracteres)
4. Notícias isoladas sobre um assunto menor do Flamengo vão para "Outros Destaques"
5. Notícias que NÃO são sobre o Flamengo (outros clubes, política, economia, etc.) devem receber o tema "Outros Assuntos"
6. Exemplos de bons temas para notícias do Flamengo: "Leonardo Jardim", "Final do Carioca", "Mercado de Transferências", "Filipe Luís", "Polêmicas", "Lesões", "Brasileirão"
7. Responda APENAS com JSON válido, sem texto adicional, sem markdown, sem explicações

FORMATO DE RESPOSTA (JSON puro):
{"articles":[{"id":"ID_AQUI","theme":"Nome do Tema"},{"id":"ID_AQUI","theme":"Nome do Tema"}]}`;

export async function classifyArticlesWithAI(
  articles: ArticleInput[]
): Promise<Map<string, string>> {
  const themeMap = new Map<string, string>();

  if (!ENV.openaiApiKey || articles.length === 0) {
    // Fallback: all as "Outros Destaques"
    articles.forEach((a) => themeMap.set(a.id, "Outros Destaques"));
    return themeMap;
  }

  // Process in batches of 50 to stay within token limits
  const BATCH_SIZE = 50;
  const batches: ArticleInput[][] = [];
  for (let i = 0; i < articles.length; i += BATCH_SIZE) {
    batches.push(articles.slice(i, i + BATCH_SIZE));
  }

  for (const batch of batches) {
    const userMessage = JSON.stringify(
      batch.map((a) => ({
        id: a.id,
        title: a.title,
        description: a.description?.substring(0, 200) ?? "",
      }))
    );

    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ENV.openaiApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: userMessage },
          ],
          max_tokens: 1000,
          temperature: 0.2,
          response_format: { type: "json_object" },
        }),
      });

      if (!res.ok) {
        const err = await res.text();
        console.error("[NewsClassifier] OpenAI API error:", err);
        batch.forEach((a) => themeMap.set(a.id, "Outros Destaques"));
        continue;
      }

      const data = await res.json();
      const content = data.choices?.[0]?.message?.content ?? "{}";

      let parsed: { articles?: { id: string; theme: string }[] };
      try {
        parsed = JSON.parse(content);
      } catch {
        console.error("[NewsClassifier] Failed to parse OpenAI response:", content);
        batch.forEach((a) => themeMap.set(a.id, "Outros Destaques"));
        continue;
      }

      if (parsed.articles && Array.isArray(parsed.articles)) {
        parsed.articles.forEach((item) => {
          if (item.id && item.theme) {
            themeMap.set(item.id, item.theme);
          }
        });
      }

      // Fill any missing articles with fallback
      batch.forEach((a) => {
        if (!themeMap.has(a.id)) {
          themeMap.set(a.id, "Outros Destaques");
        }
      });
    } catch (err: any) {
      console.error("[NewsClassifier] Error:", err.message);
      batch.forEach((a) => themeMap.set(a.id, "Outros Destaques"));
    }
  }

  return themeMap;
}
