import { useEffect, useState } from 'react';
import { Newspaper, AlertTriangle, Clock, ExternalLink, RefreshCw, Database } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { NewsArticle, ThemeGroup } from '../types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

function groupArticles(articles: NewsArticle[]): ThemeGroup[] {
  const themeMap: Record<string, NewsArticle[]> = {};
  for (const article of articles) {
    const theme = article.theme || 'Geral';
    if (!themeMap[theme]) themeMap[theme] = [];
    themeMap[theme].push(article);
  }
  return Object.entries(themeMap).map(([theme, arts]) => ({
    theme,
    headline: `Destaques: ${theme}`,
    summary: `${arts.length} ${arts.length === 1 ? 'noticia' : 'noticias'} sobre ${theme}.`,
    articles: arts,
  }));
}

export default function NewsPage() {
  const [groups, setGroups] = useState<ThemeGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [expandedTheme, setExpandedTheme] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadFromSupabase = async () => {
    const { data } = await supabase
      .from('news_articles')
      .select('*')
      .order('published_at', { ascending: false });

    const articles: NewsArticle[] = data ?? [];
    const grouped = groupArticles(articles);
    setGroups(grouped);
    if (grouped.length > 0 && !expandedTheme) {
      setExpandedTheme(grouped[0].theme);
    }
    return articles.length;
  };

  const syncFromBigQuery = async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/sync-bigquery`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
      });
      const json = await res.json();
      if (!res.ok || json.error) {
        setSyncMessage({ type: 'error', text: json.error ?? 'Erro ao sincronizar' });
      } else {
        setSyncMessage({ type: 'success', text: json.message });
        await loadFromSupabase();
      }
    } catch (err) {
      setSyncMessage({ type: 'error', text: err instanceof Error ? err.message : 'Erro de rede' });
    } finally {
      setSyncing(false);
      setTimeout(() => setSyncMessage(null), 5000);
    }
  };

  useEffect(() => {
    async function init() {
      setLoading(true);
      const count = await loadFromSupabase();
      if (count === 0) {
        await syncFromBigQuery();
      }
      setLoading(false);
    }
    init();
  }, []);

  const riskColor = (risk: string) => {
    switch (risk) {
      case 'alto': return 'bg-red-100 text-red-700 border-red-200';
      case 'medio': return 'bg-amber-100 text-amber-700 border-amber-200';
      default: return 'bg-green-100 text-green-700 border-green-200';
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <RefreshCw size={24} className="animate-spin text-sky-500" />
        <p className="text-sm text-slate-500">Carregando noticias do BigQuery...</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl font-bold text-slate-800">Noticias</h1>
            <span className="flex items-center gap-1 text-xs bg-emerald-100 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-medium">
              <Database size={10} />
              BigQuery
            </span>
          </div>
          <p className="text-slate-500 text-sm">
            {groups.reduce((sum, g) => sum + g.articles.length, 0)} noticias em {groups.length} temas
          </p>
        </div>
        <button
          onClick={syncFromBigQuery}
          disabled={syncing}
          className="flex items-center gap-2 px-4 py-2 bg-sky-600 text-white rounded-lg hover:bg-sky-500 transition-colors text-sm font-medium disabled:opacity-60"
        >
          <RefreshCw size={16} className={syncing ? 'animate-spin' : ''} />
          {syncing ? 'Sincronizando...' : 'Sincronizar BigQuery'}
        </button>
      </div>

      {syncMessage && (
        <div className={`mb-6 px-4 py-3 rounded-xl text-sm font-medium border ${
          syncMessage.type === 'success'
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : 'bg-red-50 text-red-700 border-red-200'
        }`}>
          {syncMessage.text}
        </div>
      )}

      {groups.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-12 text-center">
          <Newspaper size={40} className="mx-auto text-slate-200 mb-3" />
          <p className="text-slate-400 text-sm">Nenhuma noticia encontrada</p>
          <p className="text-slate-400 text-xs mt-1">Clique em "Sincronizar BigQuery" para buscar as noticias</p>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <div
              key={group.theme}
              className="bg-white rounded-xl border border-slate-100 shadow-sm overflow-hidden"
            >
              <button
                onClick={() => setExpandedTheme(expandedTheme === group.theme ? null : group.theme)}
                className="w-full flex items-center justify-between p-5 hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-sky-100 flex items-center justify-center">
                    <Newspaper size={18} className="text-sky-600" />
                  </div>
                  <div className="text-left">
                    <h2 className="font-semibold text-slate-800">{group.theme}</h2>
                    <p className="text-xs text-slate-500">{group.articles.length} noticias</p>
                  </div>
                </div>
                <svg
                  className={`w-5 h-5 text-slate-400 transition-transform ${expandedTheme === group.theme ? 'rotate-180' : ''}`}
                  fill="none" viewBox="0 0 24 24" stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {expandedTheme === group.theme && (
                <div className="border-t border-slate-100">
                  <div className="divide-y divide-slate-50">
                    {group.articles.map((article) => (
                      <div key={article.id} className="p-5 hover:bg-slate-50/50 transition-colors">
                        <div className="flex gap-4">
                          {article.image && (
                            <img
                              src={article.image}
                              alt=""
                              className="w-24 h-16 rounded-lg object-cover flex-shrink-0"
                              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                            />
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="font-medium text-slate-800 text-sm leading-snug">
                                {article.title}
                              </h4>
                              {article.link && (
                                <a
                                  href={article.link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex-shrink-0 text-slate-400 hover:text-sky-500 transition-colors"
                                >
                                  <ExternalLink size={14} />
                                </a>
                              )}
                            </div>
                            {article.conteudo && (
                              <p className="text-xs text-slate-500 mt-1 line-clamp-2">{article.conteudo}</p>
                            )}
                            <div className="flex items-center gap-3 mt-2 flex-wrap">
                              <span className="text-xs text-slate-400 flex items-center gap-1">
                                <Clock size={12} />
                                {new Date(article.published_at).toLocaleString('pt-BR', {
                                  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
                                })}
                              </span>
                              {article.source && (
                                <span className="text-xs text-slate-400">{article.source}</span>
                              )}
                              <span className={`text-xs px-2 py-0.5 rounded-full border font-medium flex items-center gap-1 ${riskColor(article.risco_crise)}`}>
                                {article.risco_crise === 'alto' && <AlertTriangle size={10} />}
                                {article.risco_crise}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
