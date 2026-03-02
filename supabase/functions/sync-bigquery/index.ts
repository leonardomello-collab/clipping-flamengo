import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const PROJECT_ID = "flamengo-tv-459015";
const DATASET_ID = "noticias";
const TABLE_ID = "noticias_filtradas";

function createSupabase() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
}

async function getServiceAccount(supabase: ReturnType<typeof createSupabase>): Promise<Record<string, string>> {
  const envJson = Deno.env.get("BIGQUERY_SERVICE_ACCOUNT");
  if (envJson) return JSON.parse(envJson);

  const { data, error } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "bigquery_service_account")
    .maybeSingle();

  if (error || !data) throw new Error("Service account not found in env or app_config");
  return JSON.parse(data.value);
}

async function getGoogleAccessToken(sa: Record<string, string>): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + 3600;

  const header = { alg: "RS256", typ: "JWT", kid: sa.private_key_id };
  const payload = {
    iss: sa.client_email,
    sub: sa.client_email,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp,
    scope: "https://www.googleapis.com/auth/bigquery.readonly",
  };

  const base64url = (obj: unknown) =>
    btoa(JSON.stringify(obj))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

  const signingInput = `${base64url(header)}.${base64url(payload)}`;

  const pemBody = sa.private_key
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\n/g, "");

  const keyData = Uint8Array.from(atob(pemBody), (c) => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    keyData,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const encoder = new TextEncoder();
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    encoder.encode(signingInput)
  );

  const sigBase64 = btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const jwt = `${signingInput}.${sigBase64}`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });

  if (!tokenRes.ok) {
    const err = await tokenRes.text();
    throw new Error(`Failed to get access token: ${err}`);
  }

  const tokenData = await tokenRes.json();
  return tokenData.access_token;
}

async function getTableSchema(accessToken: string): Promise<string[]> {
  const res = await fetch(
    `https://bigquery.googleapis.com/bigquery/v2/projects/${PROJECT_ID}/datasets/${DATASET_ID}/tables/${TABLE_ID}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) return [];
  const data = await res.json();
  return (data.schema?.fields ?? []).map((f: { name: string }) => f.name);
}

async function queryBigQuery(accessToken: string, orderByField: string): Promise<Record<string, string>[]> {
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

function safeDate(val: string | undefined): string {
  if (!val) return new Date().toISOString();
  const d = new Date(val);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function mapRowToArticle(row: Record<string, string>) {
  const rawDate = row.published_at || row.pubilished || row.pubilished_at || row.data_publicacao || row.date || "";
  const title = row.title ?? row.titulo ?? "";
  const conteudo = row.conteudo ?? row.content ?? row.descricao ?? "";

  return {
    title,
    link: row.link ?? row.url ?? "",
    source: row.source ?? row.fonte ?? "",
    published_at: safeDate(rawDate),
    image: row.image ?? row.imagem ?? "",
    conteudo,
    risco_crise: row.risco_crise ?? row.risk ?? "baixo",
    theme: classifyArticle(title, conteudo),
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabase = createSupabase();

    const sa = await getServiceAccount(supabase);
    const accessToken = await getGoogleAccessToken(sa);

    const fields = await getTableSchema(accessToken);
    const dateField = fields.find((f) =>
      ["published_at", "pubilished", "pubilished_at", "data_publicacao", "data", "date"].includes(f.toLowerCase())
    ) ?? fields[0] ?? "1";

    const rows = await queryBigQuery(accessToken, dateField);

    if (rows.length === 0) {
      return new Response(
        JSON.stringify({ synced: 0, message: "Nenhuma noticia encontrada no BigQuery" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const articles = rows.map(mapRowToArticle).filter((a) => a.title.length > 0);

    await supabase.from("news_articles").delete().neq("id", "00000000-0000-0000-0000-000000000000");

    const { error } = await supabase.from("news_articles").insert(articles);

    if (error) throw new Error(`Supabase insert error: ${error.message}`);

    const themes = [...new Set(articles.map((a) => a.theme))];

    return new Response(
      JSON.stringify({
        synced: articles.length,
        message: `${articles.length} noticias sincronizadas em ${themes.length} grupos`,
        themes,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
