/**
 * News Classifier via ChatGPT (gpt-4o-mini)
 *
 * Recebe uma lista de artigos e retorna cada um com um tema atribuído pela IA.
 * O prompt de classificação é carregado do banco (tabela ai_prompts) para permitir
 * edição pelo administrador via aba de Inteligência.
 * O uso de tokens é registrado na tabela ai_token_usage.
 */
import { ENV } from "./_core/env";
import { getAiPrompt, recordTokenUsage, DEFAULT_PROMPTS } from "./db";

export interface ArticleInput {
  id: string;
  title: string;
  description: string;
}

export interface ArticleClassified {
  id: string;
  theme: string;
}

export async function classifyArticlesWithAI(
  articles: ArticleInput[]
): Promise<Map<string, string>> {
  const themeMap = new Map<string, string>();

  if (!ENV.openaiApiKey || articles.length === 0) {
    articles.forEach((a) => themeMap.set(a.id, "Outros Destaques"));
    return themeMap;
  }

  // Load prompt from DB (falls back to default if not set)
  const promptData = await getAiPrompt("classification");
  const systemPrompt = promptData?.promptText ?? DEFAULT_PROMPTS.classification;

  // Process in batches of 50 to stay within token limits
  const BATCH_SIZE = 50;
  const batches: ArticleInput[][] = [];
  for (let i = 0; i < articles.length; i += BATCH_SIZE) {
    batches.push(articles.slice(i, i + BATCH_SIZE));
  }

  let totalInputTokens = 0;
  let totalOutputTokens = 0;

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
            { role: "system", content: systemPrompt },
            { role: "user", content: userMessage },
          ],
          max_completion_tokens: 8000,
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

      // Track token usage
      if (data.usage) {
        totalInputTokens += data.usage.prompt_tokens ?? 0;
        totalOutputTokens += data.usage.completion_tokens ?? 0;
      }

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
        const seenIds = new Set<string>();
        parsed.articles.forEach((item) => {
          if (item.id && item.theme && !seenIds.has(item.id)) {
            themeMap.set(item.id, item.theme);
            seenIds.add(item.id);
          }
        });
      }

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

  // Record token usage for this run
  if (totalInputTokens > 0 || totalOutputTokens > 0) {
    await recordTokenUsage({
      promptKey: "classification",
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      totalTokens: totalInputTokens + totalOutputTokens,
      recordedAt: new Date(),
    }).catch((e) => console.warn("[NewsClassifier] Failed to record token usage:", e));
  }

  return themeMap;
}
