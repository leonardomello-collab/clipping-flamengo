/**
 * BigQuery → Supabase News Sync
 *
 * Busca notícias da tabela `flamengo-tv-459015.noticias.noticias_filtradas` no BigQuery,
 * classifica por tema e faz upsert na tabela `news` do Supabase.
 *
 * Roda a cada 15 minutos via setInterval no startScheduler().
 */
import { importPKCS8, SignJWT } from "jose";
import { createClient } from "@supabase/supabase-js";
import { ENV } from "./_core/env";
import { classifyArticlesWithAI } from "./newsClassifier";
import { filterArticlesWithAI } from "./newsFilter";
import { generateWordCloud, generateCategorySummaries } from "./aiGenerator";
import * as fs from "fs";
import * as path from "path";

const PROJECT_ID = "flamengo-tv-459015";
const DATASET_ID = "noticias";
const TABLE_ID = "noticias_filtradas";

// ─── Load Service Account ────────────────────────────────────────────

function loadServiceAccount(): Record<string, string> | null {
  // Try env var first
  const envJson = process.env.BIGQUERY_SERVICE_ACCOUNT;
  if (envJson) {
    try { return JSON.parse(envJson); } catch { /* ignore */ }
  }

  // Try file in project root
  const filePath = path.resolve(process.cwd(), "flamengo-tv-service-account.json");
  if (fs.existsSync(filePath)) {
    try {
      return JSON.parse(fs.readFileSync(filePath, "utf-8"));
    } catch { /* ignore */ }
  }

  return null;
}

// ─── Google OAuth2 JWT Token ─────────────────────────────────────────

async function getGoogleAccessToken(sa: Record<string, string>): Promise<string> {
  const now = Math.floor(Date.now() / 1000);

  const privateKey = await importPKCS8(sa.private_key, "RS256");

  const jwt = await new SignJWT({
    iss: sa.client_email,
    sub: sa.client_email,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
    scope: "https://www.googleapis.com/auth/bigquery.readonly",
  })
    .setProtectedHeader({ alg: "RS256", typ: "JWT", kid: sa.private_key_id })
    .sign(privateKey);

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Failed to get Google access token: ${err}`);
  }

  const data = await res.json();
  return data.access_token as string;
}

// ─── BigQuery Query ──────────────────────────────────────────────────

async function queryBigQuery(accessToken: string): Promise<Record<string, string>[]> {
  // First get schema to find the date field
  const schemaRes = await fetch(
    `https://bigquery.googleapis.com/bigquery/v2/projects/${PROJECT_ID}/datasets/${DATASET_ID}/tables/${TABLE_ID}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  let orderByField = "1";
  if (schemaRes.ok) {
    const schemaData = await schemaRes.json();
    const fields: string[] = (schemaData.schema?.fields ?? []).map((f: { name: string }) => f.name);
    const dateField = fields.find((f) =>
      ["published_at", "pubilished", "pubilished_at", "data_publicacao", "data", "date"].includes(f.toLowerCase())
    );
    if (dateField) orderByField = dateField;
  }

  const query = `SELECT * FROM \`${PROJECT_ID}.${DATASET_ID}.${TABLE_ID}\` ORDER BY ${orderByField} DESC LIMIT 200`;

  const res = await fetch(
    `https://bigquery.googleapis.com/bigquery/v2/projects/${PROJECT_ID}/queries`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query,
        useLegacySql: false,
        timeoutMs: 30000,
        location: "US",
      }),
    }
  );

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`BigQuery query failed: ${err}`);
  }

  const data = await res.json();

  if (!data.schema || !data.rows) return [];

  const fields: string[] = data.schema.fields.map((f: { name: string }) => f.name);

  return data.rows.map((row: { f: { v: string }[] }) => {
    const obj: Record<string, string> = {};
    row.f.forEach((cell, i) => {
      obj[fields[i]] = cell.v ?? "";
    });
    return obj;
  });
}

// ─── Article Classification ──────────────────────────────────────────

const COMPETITIONS: { pattern: RegExp; name: string }[] = [
  { pattern: /copa do brasil/i, name: "Copa do Brasil" },
  { pattern: /libertadores/i, name: "Libertadores" },
  { pattern: /supercopa|recopa/i, name: "Supercopa & Recopa" },
  { pattern: /campeonato carioca|carioca 20\d\d/i, name: "Campeonato Carioca" },
  { pattern: /brasileiro[aã]o|campeonato brasileiro/i, name: "Brasileirão" },
  { pattern: /copa am[eé]rica/i, name: "Copa América" },
  { pattern: /sele[cç][aã]o (brasileira|do brasil)/i, name: "Seleção Brasileira" },
  { pattern: /copa do mundo/i, name: "Copa do Mundo" },
];

const TOPICS: { pattern: RegExp; name: string }[] = [
  { pattern: /torcida.{0,40}(protesto|cobran[cç]|revolta|vaiar|cercar|localiz|polêm|invad)/i, name: "Pressão da Torcida" },
  { pattern: /(protesto|cobran[cç]|revolta|vaiar|invad).{0,40}torcida/i, name: "Pressão da Torcida" },
  { pattern: /les[aã]o|contundido|departamento m[eé]dico|machucado|cirurgia|fratura/i, name: "Lesões & Saúde" },
  { pattern: /(renova[cç][aã]o|rescis[aã]o|proposta|negocia[cç][aã]o|transfer[eê]ncia|interesse.{0,25}(clube|time|ingl|franc|alem)|saída).{0,30}(contrato|clube|time)/i, name: "Mercado de Transferências" },
  { pattern: /mercado.{0,20}(transfer|contrat)/i, name: "Mercado de Transferências" },
  { pattern: /escala[cç][aã]o|convoca[cç][aã]o|time (titular|base)|sistema de jogo|forma[cç][aã]o t[aá]tica/i, name: "Escalação & Tática" },
  { pattern: /demit|demiss[aã]o|sa[ií]da.{0,20}(t[eé]cnico|treinador|dirigente|presidente)/i, name: "Mudança na Comissão" },
  { pattern: /salário|financeiro|patrocínio|d[ií]vida|arrecada[cç][aã]o|receita/i, name: "Gestão & Finanças" },
  { pattern: /polêmica|briga|confus[aã]o|discuss[aã]o|atrit[oa]/i, name: "Polêmicas" },
];

const KEY_PLAYERS = [
  "Pedro", "Gabigol", "Arrascaeta", "Carrascal", "Plata",
  "Everton Cebolinha", "David Luiz", "Léo Ortiz", "Fabrício Bruno",
  "Rossi", "Lorran", "Matheus Gonçalves", "Gérson", "Pulgar",
  "Filipe Luís", "Wesley", "Michael", "Bruno Henrique",
];

function classifyArticle(title: string, conteudo: string): string {
  const titleLower = title.toLowerCase();
  const allText = `${title} ${conteudo}`.toLowerCase();

  for (const comp of COMPETITIONS) {
    if (comp.pattern.test(titleLower)) return comp.name;
  }

  const mentionedInTitle = KEY_PLAYERS.filter((p) =>
    new RegExp(`\\b${p.split(" ")[0]}\\b`, "i").test(title)
  );

  for (const topic of TOPICS) {
    if (topic.pattern.test(titleLower)) {
      if (mentionedInTitle.length >= 1 && mentionedInTitle.length <= 2) {
        const playerTag = mentionedInTitle.slice(0, 2).map((p) => p.split(" ")[0]).join(" & ");
        if (topic.name !== "Pressão da Torcida") {
          return `${playerTag}: ${topic.name.split(" ")[0]}`;
        }
      }
      return topic.name;
    }
  }

  if (mentionedInTitle.length === 1) return mentionedInTitle[0];
  if (mentionedInTitle.length === 2) {
    return `${mentionedInTitle[0].split(" ")[0]} & ${mentionedInTitle[1].split(" ")[0]}`;
  }

  for (const comp of COMPETITIONS) {
    if (comp.pattern.test(allText)) return comp.name;
  }

  for (const topic of TOPICS) {
    if (topic.pattern.test(allText)) return topic.name;
  }

  const mentionedInContent = KEY_PLAYERS.filter((p) =>
    new RegExp(`\\b${p.split(" ")[0]}\\b`, "i").test(allText)
  );
  if (mentionedInContent.length === 1) return mentionedInContent[0];

  return "Outros Destaques";
}

/**
 * Converte o timestamp do BigQuery para uma string ISO UTC.
 * O BigQuery retorna timestamps UNIX em segundos (ex: "1.772810387E9").
 * O valor é armazenado como ISO UTC para preservar o horário original.
 */
function safeDate(val: string | undefined): string {
  if (!val) return new Date().toISOString();

  // BigQuery retorna timestamps UNIX em segundos (ex: "1.772810387E9" ou "1772810387")
  const asFloat = parseFloat(val);
  if (!isNaN(asFloat) && /^[\d.eE+\-]+$/.test(val.trim())) {
    const d = new Date(asFloat * 1000);
    if (!isNaN(d.getTime())) return d.toISOString();
  }

  // Tentar parse normal de string de data (ISO, RFC, etc.)
  const d = new Date(val);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

/**
 * Formata o timestamp ISO UTC para exibição como "dd/MM HH:mm" usando o horário UTC.
 * Usado para garantir que o horário exibido seja exatamente o do BigQuery,
 * sem nenhuma conversão de fuso pelo browser do usuário.
 */
export function formatPublishedAt(isoString: string): string {
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return isoString;
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${min}`;
}

function mapRowToArticle(row: Record<string, string>) {
  const rawDate = row.published_at || row.pubilished || row.pubilished_at || row.data_publicacao || row.date || "";
  const title = row.title ?? row.titulo ?? "";
  const conteudo = row.conteudo ?? row.content ?? row.descricao ?? "";

  return {
    title,
    url: row.link ?? row.url ?? "",
    source: row.source ?? row.fonte ?? "",
    published_at: safeDate(rawDate),
    description: conteudo,
    image_url: row.image ?? row.imagem ?? "",
    _theme: classifyArticle(title, conteudo),
  };
}

// ─── Supabase Upsert ─────────────────────────────────────────────────

async function upsertToSupabase(articles: (ReturnType<typeof mapRowToArticle> & { _irrelevant?: boolean })[]): Promise<number> {
  if (!ENV.supabaseUrl || ENV.supabaseUrl.includes("example")) {
    throw new Error("Supabase não configurado");
  }

  // Use service_role key to bypass RLS for server-side writes
  const supabaseKey = ENV.supabaseServiceRoleKey || ENV.supabaseAnonKey;
  const supabase = createClient(ENV.supabaseUrl, supabaseKey);

  // Delete all existing news and re-insert fresh data
  await supabase.from("news").delete().neq("id", "00000000-0000-0000-0000-000000000000");

  const rows = articles.map(({ _theme, _irrelevant, ...rest }) => ({ ...rest, theme: _theme, is_irrelevant: _irrelevant ?? false }));

  const { error } = await supabase.from("news").insert(rows);

  if (error) throw new Error(`Supabase insert error: ${error.message}`);

  return articles.length;
}

// ─── Main Sync Function ──────────────────────────────────────────────

export async function syncBigQueryToSupabase(): Promise<{ success: boolean; synced: number; message: string }> {
  const sa = loadServiceAccount();
  if (!sa) {
    return { success: false, synced: 0, message: "Service account não encontrado" };
  }

  try {
    console.log("[BigQuerySync] Iniciando sincronização...");

    const accessToken = await getGoogleAccessToken(sa);
    const rows = await queryBigQuery(accessToken);

    if (rows.length === 0) {
      console.log("[BigQuerySync] Nenhuma notícia encontrada no BigQuery");
      return { success: true, synced: 0, message: "Nenhuma notícia encontrada no BigQuery" };
    }

    const rawArticles = rows.map(mapRowToArticle).filter((a) => a.title.length > 0);

    // ── Etapa 1: Filtrar notícias irrelevantes via IA ──────────────────────
    let irrelevantIds = new Set<string>();
    if (ENV.openaiApiKey) {
      console.log(`[BigQuerySync] Filtrando ${rawArticles.length} notícias com ChatGPT...`);
      try {
        const inputForFilter = rawArticles.map((a, i) => ({
          id: String(i),
          title: a.title,
          description: a.description,
        }));
        const filterResult = await filterArticlesWithAI(inputForFilter);
        irrelevantIds = new Set(filterResult.irrelevant);
        console.log(`[BigQuerySync] Filtro concluído: ${filterResult.relevant.length} relevantes, ${filterResult.irrelevant.length} irrelevantes`);
      } catch (err: any) {
        console.error(`[BigQuerySync] Erro no filtro IA, tratando todas como relevantes: ${err.message}`);
      }
    }

    // Separate relevant and irrelevant articles
    const relevantArticles = rawArticles.filter((_, i) => !irrelevantIds.has(String(i)));
    const irrelevantArticles = rawArticles
      .filter((_, i) => irrelevantIds.has(String(i)))
      .map((a) => ({ ...a, _theme: 'Irrelevante' }));

    // ── Etapa 2: Classificar notícias relevantes via IA ───────────────────
    let themeMap: Map<string, string> | null = null;
    if (ENV.openaiApiKey && relevantArticles.length > 0) {
      console.log(`[BigQuerySync] Classificando ${relevantArticles.length} notícias relevantes com ChatGPT...`);
      try {
        const inputForAI = relevantArticles.map((a, i) => ({
          id: String(i),
          title: a.title,
          description: a.description,
        }));
        themeMap = await classifyArticlesWithAI(inputForAI);
        console.log(`[BigQuerySync] Classificação IA concluída`);
      } catch (err: any) {
        console.error(`[BigQuerySync] Erro na classificação IA, usando fallback: ${err.message}`);
      }
    }

    // Apply AI themes or fallback to regex-based classification
    const classifiedArticles = relevantArticles.map((a, i) => ({
      ...a,
      _theme: themeMap?.get(String(i)) ?? a._theme,
      _irrelevant: false,
    }));

    // Merge relevant + irrelevant for upsert
    const allArticles = [
      ...classifiedArticles,
      ...irrelevantArticles.map((a) => ({ ...a, _irrelevant: true })),
    ];

    const synced = await upsertToSupabase(allArticles);

    const themes = [...new Set(classifiedArticles.map((a) => a._theme))];

    // ── Etapa 3: Gerar nuvem de palavras e resumos via IA ─────────────────
    if (ENV.openaiApiKey && classifiedArticles.length > 0) {
      const titles = classifiedArticles.map((a) => a.title);

      // Nuvem de palavras (15 palavras)
      generateWordCloud(titles).catch((err) =>
        console.error("[BigQuerySync] Erro ao gerar nuvem de palavras:", err.message)
      );

      // Resumos por categoria
      const groupMap = new Map<string, string[]>();
      for (const a of classifiedArticles) {
        if (!groupMap.has(a._theme)) groupMap.set(a._theme, []);
        groupMap.get(a._theme)!.push(a.title);
      }
      const groups = Array.from(groupMap.entries()).map(([theme, titles]) => ({ theme, titles }));
      generateCategorySummaries(groups).catch((err) =>
        console.error("[BigQuerySync] Erro ao gerar resumos:", err.message)
      );
    }

    const method = themeMap ? "IA" : "regex";
    const message = `${synced} notícias sincronizadas: ${classifiedArticles.length} relevantes em ${themes.length} temas, ${irrelevantArticles.length} irrelevantes (${method})`;
    console.log(`[BigQuerySync] ✅ ${message}`);

    return { success: true, synced, message };
  } catch (err: any) {
    const message = err.message ?? "Erro desconhecido";
    console.error(`[BigQuerySync] ❌ Erro: ${message}`);
    return { success: false, synced: 0, message };
  }
}

// ─── Auto Sync Job ───────────────────────────────────────────────────

let syncInterval: ReturnType<typeof setInterval> | null = null;

export function startBigQuerySyncJob() {
  if (syncInterval) clearInterval(syncInterval);

  const INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

  console.log("🔄 BigQuery sync job iniciado - sincronizando a cada 15 minutos");

  // Run immediately on start
  syncBigQueryToSupabase().catch((err) =>
    console.error("[BigQuerySync] Erro na sincronização inicial:", err)
  );

  // Then every 15 minutes
  syncInterval = setInterval(() => {
    syncBigQueryToSupabase().catch((err) =>
      console.error("[BigQuerySync] Erro na sincronização periódica:", err)
    );
  }, INTERVAL_MS);
}

export function stopBigQuerySyncJob() {
  if (syncInterval) {
    clearInterval(syncInterval);
    syncInterval = null;
    console.log("🔄 BigQuery sync job parado");
  }
}
