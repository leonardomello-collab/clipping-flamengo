// Supabase Edge Function para sincronizar notícias do BigQuery
// Salve este arquivo em: supabase/functions/sync-bigquery/index.ts
// E configure as variáveis de ambiente no Supabase

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Credenciais do BigQuery (você precisa adicionar como variáveis de ambiente)
const BQ_PROJECT_ID = Deno.env.get("BQ_PROJECT_ID") || "flamengo-tv-459015";
const BQ_DATASET_ID = Deno.env.get("BQ_DATASET_ID") || "noticias";
const BQ_TABLE_ID = Deno.env.get("BQ_TABLE_ID") || "noticias_filtradas";
const BQ_SERVICE_ACCOUNT_JSON = Deno.env.get("BQ_SERVICE_ACCOUNT_JSON")!;

interface BigQueryArticle {
  title: string;
  description?: string;
  url?: string;
  source?: string;
  published_at?: string;
  theme?: string;
}

async function getBigQueryAccessToken(): Promise<string> {
  const serviceAccount = JSON.parse(BQ_SERVICE_ACCOUNT_JSON);
  
  const header = {
    alg: "RS256",
    typ: "JWT",
  };

  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: serviceAccount.client_email,
    scope: "https://www.googleapis.com/auth/bigquery",
    aud: "https://oauth2.googleapis.com/token",
    exp: now + 3600,
    iat: now,
  };

  const headerEncoded = btoa(JSON.stringify(header));
  const payloadEncoded = btoa(JSON.stringify(payload));
  const signatureInput = `${headerEncoded}.${payloadEncoded}`;

  // Importar a chave privada
  const privateKeyPem = serviceAccount.private_key;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    new TextEncoder().encode(privateKeyPem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signatureBytes = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(signatureInput)
  );

  const signatureArray = Array.from(new Uint8Array(signatureBytes));
  const signatureBase64 = btoa(String.fromCharCode(...signatureArray));
  const jwt = `${signatureInput}.${signatureBase64}`;

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }).toString(),
  });

  const tokenData = await tokenResponse.json();
  return tokenData.access_token;
}

async function fetchFromBigQuery(accessToken: string): Promise<BigQueryArticle[]> {
  const query = `
    SELECT 
      title,
      description,
      url,
      source,
      published_at,
      theme
    FROM \`${BQ_PROJECT_ID}.${BQ_DATASET_ID}.${BQ_TABLE_ID}\`
    ORDER BY published_at DESC
    LIMIT 100
  `;

  const response = await fetch(
    `https://bigquery.googleapis.com/bigquery/v2/projects/${BQ_PROJECT_ID}/queries`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: query,
        useLegacySql: false,
        maxResults: 100,
      }),
    }
  );

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`BigQuery error: ${error}`);
  }

  const result = await response.json();
  
  if (!result.rows) {
    return [];
  }

  return result.rows.map((row: any) => {
    const fields = row.f || [];
    return {
      title: fields[0]?.v || "",
      description: fields[1]?.v || null,
      url: fields[2]?.v || null,
      source: fields[3]?.v || null,
      published_at: fields[4]?.v || new Date().toISOString(),
      theme: fields[5]?.v || "Geral",
    };
  });
}

async function syncToSupabase(articles: BigQueryArticle[]) {
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  // Limpar notícias antigas (opcional)
  await supabase.from("news").delete().gt("created_at", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString());

  // Inserir novas notícias
  const { error } = await supabase.from("news").insert(
    articles.map((article) => ({
      title: article.title,
      description: article.description,
      url: article.url,
      source: article.source,
      published_at: article.published_at,
      theme: article.theme,
    }))
  );

  if (error) {
    throw new Error(`Supabase insert error: ${error.message}`);
  }

  return articles.length;
}

serve(async (req) => {
  try {
    // Verificar se é uma requisição POST
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Obter token de acesso do BigQuery
    const accessToken = await getBigQueryAccessToken();

    // Buscar notícias do BigQuery
    const articles = await fetchFromBigQuery(accessToken);

    if (articles.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          message: "Nenhuma notícia encontrada no BigQuery",
          count: 0,
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    // Sincronizar com Supabase
    const count = await syncToSupabase(articles);

    return new Response(
      JSON.stringify({
        success: true,
        message: `${count} notícias sincronizadas com sucesso`,
        count: count,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Unknown error",
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
});
