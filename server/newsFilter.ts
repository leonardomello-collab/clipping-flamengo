/**
 * News Filter via ChatGPT (gpt-4o-mini)
 *
 * Recebe uma lista de artigos e retorna dois grupos:
 *   - relevant: notícias que devem entrar no clipping
 *   - irrelevant: notícias que não são relevantes para o email
 *
 * O prompt de filtro é carregado do banco (tabela ai_prompts).
 * Se o prompt for o padrão ("Todas as notícias são relevantes"), o filtro é pulado.
 * O uso de tokens é registrado na tabela ai_token_usage.
 */
import { ENV } from "./_core/env";
import { getAiPrompt, recordTokenUsage, DEFAULT_PROMPTS } from "./db";

export interface ArticleToFilter {
  id: string;
  title: string;
  description: string;
}

export interface FilterResult {
  relevant: string[];    // article ids
  irrelevant: string[];  // article ids
}

const DEFAULT_FILTER_PROMPT = DEFAULT_PROMPTS.filter;

export async function filterArticlesWithAI(
  articles: ArticleToFilter[]
): Promise<FilterResult> {
  const allIds = articles.map((a) => a.id);

  if (!ENV.openaiApiKey || articles.length === 0) {
    return { relevant: allIds, irrelevant: [] };
  }

  // Load prompt from DB
  const promptData = await getAiPrompt("filter");
  const filterPrompt = promptData?.promptText ?? DEFAULT_FILTER_PROMPT;

  // If prompt is the default "all relevant", skip API call entirely
  if (filterPrompt.trim() === DEFAULT_FILTER_PROMPT.trim()) {
    return { relevant: allIds, irrelevant: [] };
  }

  const systemMsg = `${filterPrompt}

Você receberá uma lista de artigos jornalísticos em JSON. Para cada artigo, decida se ele é RELEVANTE ou IRRELEVANTE para o clipping executivo do Flamengo.

FORMATO DE RESPOSTA (JSON puro, sem markdown):
{"articles":[{"id":"ID_AQUI","relevant":true},{"id":"ID_AQUI","relevant":false}]}

REGRAS:
1. Responda APENAS com JSON válido, sem texto adicional
2. CADA artigo deve aparecer EXATAMENTE UMA VEZ na resposta
3. O array deve ter EXATAMENTE o mesmo número de elementos que a lista recebida`;

  const BATCH_SIZE = 50;
  const relevant: string[] = [];
  const irrelevant: string[] = [];
  let totalInputTokens = 0;
  let totalOutputTokens = 0;

  for (let i = 0; i < articles.length; i += BATCH_SIZE) {
    const batch = articles.slice(i, i + BATCH_SIZE);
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
            { role: "system", content: systemMsg },
            { role: "user", content: userMessage },
          ],
          max_completion_tokens: 4000,
          response_format: { type: "json_object" },
        }),
      });

      if (!res.ok) {
        const err = await res.text();
        console.error("[NewsFilter] OpenAI API error:", err);
        // On error, treat all as relevant
        batch.forEach((a) => relevant.push(a.id));
        continue;
      }

      const data = await res.json();

      if (data.usage) {
        totalInputTokens += data.usage.prompt_tokens ?? 0;
        totalOutputTokens += data.usage.completion_tokens ?? 0;
      }

      const content = data.choices?.[0]?.message?.content ?? "{}";
      let parsed: { articles?: { id: string; relevant: boolean }[] };
      try {
        parsed = JSON.parse(content);
      } catch {
        console.error("[NewsFilter] Failed to parse OpenAI response:", content);
        batch.forEach((a) => relevant.push(a.id));
        continue;
      }

      if (parsed.articles && Array.isArray(parsed.articles)) {
        const seenIds = new Set<string>();
        parsed.articles.forEach((item) => {
          if (item.id && !seenIds.has(item.id)) {
            seenIds.add(item.id);
            if (item.relevant) {
              relevant.push(item.id);
            } else {
              irrelevant.push(item.id);
            }
          }
        });
        // Any missing IDs default to relevant
        batch.forEach((a) => {
          if (!seenIds.has(a.id)) relevant.push(a.id);
        });
      } else {
        batch.forEach((a) => relevant.push(a.id));
      }
    } catch (err: any) {
      console.error("[NewsFilter] Error:", err.message);
      batch.forEach((a) => relevant.push(a.id));
    }
  }

  // Record token usage
  if (totalInputTokens > 0 || totalOutputTokens > 0) {
    await recordTokenUsage({
      promptKey: "filter",
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      totalTokens: totalInputTokens + totalOutputTokens,
      recordedAt: new Date(),
    }).catch((e) => console.warn("[NewsFilter] Failed to record token usage:", e));
  }

  console.log(`[NewsFilter] ✅ ${relevant.length} relevantes, ${irrelevant.length} irrelevantes`);
  return { relevant, irrelevant };
}
