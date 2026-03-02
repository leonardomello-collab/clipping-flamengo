#!/usr/bin/env python3
"""
Script para sincronizar notícias do BigQuery com Supabase
Uso: python3 sync_bigquery_to_supabase.py
"""

import json
import os
from google.cloud import bigquery
from supabase import create_client, Client
from datetime import datetime

# Configurações
BQ_PROJECT_ID = "flamengo-tv-459015"
BQ_DATASET_ID = "noticias"
BQ_TABLE_ID = "noticias_filtradas"
SERVICE_ACCOUNT_FILE = "flamengo-tv-service-account.json"

# Supabase
SUPABASE_URL = "https://htkgbenpnguokdparzxh.supabase.co"
SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh0a2diZW5wbmd1b2tkcGFyenhoIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MjIxNzcyNiwiZXhwIjoyMDg3NzkzNzI2fQ.n06ta7kRLI9eVGxAfXsdA0-40XKvixz3jyhhxepbSHQ"

def fetch_from_bigquery():
    """Busca notícias do BigQuery"""
    print("📡 Conectando ao BigQuery...")
    
    # Inicializar cliente BigQuery
    client = bigquery.Client.from_service_account_json(SERVICE_ACCOUNT_FILE)
    
    # Query SQL
    query = f"""
    SELECT 
      title,
      conteudo,
      link,
      source,
      pubilished,
      title as theme,
      image
    FROM `{BQ_PROJECT_ID}.{BQ_DATASET_ID}.{BQ_TABLE_ID}`
    ORDER BY pubilished DESC
    LIMIT 100
    """
    
    print(f"🔍 Buscando notícias de {BQ_PROJECT_ID}.{BQ_DATASET_ID}.{BQ_TABLE_ID}...")
    
    try:
        query_job = client.query(query)
        results = query_job.result()
        
        articles = []
        for row in results:
            articles.append({
                "title": row.title or "",
                "description": row.conteudo or None,
                "url": row.link or None,
                "source": row.source or None,
                "published_at": row.pubilished.isoformat() if row.pubilished else datetime.now().isoformat()
            })
        
        print(f"✅ {len(articles)} notícias encontradas no BigQuery")
        return articles
    
    except Exception as e:
        print(f"❌ Erro ao buscar do BigQuery: {e}")
        raise

def sync_to_supabase(articles):
    """Sincroniza notícias para o Supabase"""
    print("📤 Conectando ao Supabase...")
    
    supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)
    
    if not articles:
        print("⚠️ Nenhuma notícia para sincronizar")
        return 0
    
    try:
        # Inserir notícias
        print(f"📝 Inserindo {len(articles)} notícias no Supabase...")
        response = supabase.table("news").insert(articles).execute()
        
        print(f"✅ {len(articles)} notícias sincronizadas com sucesso!")
        return len(articles)
    
    except Exception as e:
        print(f"❌ Erro ao sincronizar com Supabase: {e}")
        raise

def main():
    """Função principal"""
    print("=" * 60)
    print("🔄 Sincronizador BigQuery → Supabase")
    print("=" * 60)
    
    try:
        # Verificar se arquivo de credenciais existe
        if not os.path.exists(SERVICE_ACCOUNT_FILE):
            print(f"❌ Erro: Arquivo {SERVICE_ACCOUNT_FILE} não encontrado!")
            print("   Certifique-se de que o arquivo está no mesmo diretório do script")
            return
        
        # Buscar do BigQuery
        articles = fetch_from_bigquery()
        
        # Sincronizar com Supabase
        if articles:
            count = sync_to_supabase(articles)
            print("\n" + "=" * 60)
            print(f"✨ Sincronização concluída! {count} notícias adicionadas")
            print("=" * 60)
        else:
            print("\n⚠️ Nenhuma notícia para sincronizar")
    
    except Exception as e:
        print(f"\n❌ Erro durante sincronização: {e}")
        exit(1)

if __name__ == "__main__":
    main()
