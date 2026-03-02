/**
 * Busca notícias da tabela "news" no Supabase (PostgreSQL)
 * Mapeia os campos reais do Supabase para a interface NewsArticle do frontend
 *
 * Campos reais do Supabase:
 *   id, title, description, url, source, published_at, created_at, updated_at
 *
 * Campos do frontend (NewsArticle):
 *   id, title, link, source, published_at, image, conteudo, risco_crise, theme, created_at
 */
import { createClient } from "@supabase/supabase-js";
import { ENV } from "./_core/env";

// Interface que o frontend espera
export interface MappedNewsArticle {
  id: string;
  title: string;
  link: string;
  source: string;
  published_at: string;
  image: string;
  conteudo: string;
  risco_crise: string;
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
    published_at: row.published_at,
    image: "", // Supabase não tem campo de imagem
    conteudo: row.description ?? "",
    risco_crise: "baixo", // Supabase não tem campo de risco; padrão "baixo"
    theme: "Geral", // Supabase não tem campo de tema; padrão "Geral"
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
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, message: "Supabase não configurado" };
  }

  try {
    const res = await fetch(`${ENV.supabaseUrl}/functions/v1/sync-bigquery`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ENV.supabaseAnonKey}`,
        "Content-Type": "application/json",
      },
    });

    const json = await res.json();
    if (!res.ok || json.error) {
      return { success: false, message: json.error ?? "Erro ao sincronizar" };
    }

    return { success: true, message: json.message ?? "Sincronizado com sucesso" };
  } catch (err: any) {
    return { success: false, message: err.message ?? "Erro de rede" };
  }
}
