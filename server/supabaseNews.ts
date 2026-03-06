/**
 * Busca notícias da tabela "news" no Supabase (PostgreSQL)
 * Mapeia os campos reais do Supabase para a interface NewsArticle do frontend
 *
 * Campos reais do Supabase:
 *   id, title, description, url, source, published_at, image_url, created_at, updated_at
 *
 * Campos do frontend (NewsArticle):
 *   id, title, link, source, published_at, image, conteudo, theme, created_at
 */
import { createClient } from "@supabase/supabase-js";
import { ENV } from "./_core/env";
import { formatPublishedAt } from "./bigquerySync";

// Interface que o frontend espera
export interface MappedNewsArticle {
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

// Interface real do Supabase
interface SupabaseNewsRow {
  id: string;
  title: string;
  description: string | null;
  url: string;
  source: string;
  published_at: string;
  image_url: string | null;
  theme: string | null;
  created_at: string;
  updated_at: string;
}

function getSupabaseClient() {
  if (!ENV.supabaseUrl || !ENV.supabaseAnonKey || ENV.supabaseUrl.includes("example")) {
    return null;
  }
  return createClient(ENV.supabaseUrl, ENV.supabaseAnonKey);
}

/**
 * Mapeia uma row do Supabase para o formato que o frontend espera
 */
function mapRow(row: SupabaseNewsRow): MappedNewsArticle {
  return {
    id: row.id,
    title: row.title,
    link: row.url,
    source: row.source,
    // Formatar no servidor usando UTC puro para evitar conversão de fuso no browser
    published_at: formatPublishedAt(row.published_at),
    image: row.image_url ?? "",
    conteudo: row.description ?? "",
    theme: row.theme ?? "Outros Destaques",
    created_at: row.created_at,
  };
}

export async function fetchNewsFromSupabase(): Promise<MappedNewsArticle[]> {
  const client = getSupabaseClient();
  if (!client) {
    console.warn("[supabaseNews] Supabase não configurado, retornando array vazio");
    return [];
  }

  try {
    const { data, error } = await client
      .from("news")
      .select("*")
      .order("published_at", { ascending: false });

    if (error) {
      console.error("[supabaseNews] Erro ao buscar notícias:", error.message);
      return [];
    }

    const rows = (data ?? []) as SupabaseNewsRow[];
    return rows.map(mapRow);
  } catch (err: any) {
    console.error("[supabaseNews] Erro de conexão:", err.message);
    return [];
  }
}

export async function syncNewsFromBigQuery(): Promise<{ success: boolean; message: string }> {
  // Delegate to the real BigQuery sync
  const { syncBigQueryToSupabase } = await import("./bigquerySync");
  const result = await syncBigQueryToSupabase();
  return { success: result.success, message: result.message };
}
