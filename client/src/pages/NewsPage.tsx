import { useState, useEffect } from 'react';
import { Newspaper, Clock, ExternalLink, RefreshCw, Database, EyeOff, ChevronDown, CheckCircle2 } from 'lucide-react';
import { trpc } from '../lib/trpc';
import type { NewsArticle, ThemeGroup } from '../types';

const LOW_PRIORITY_THEMES = ['Outros Assuntos', 'Outros Destaques'];

function groupArticles(articles: NewsArticle[]): ThemeGroup[] {
  // Deduplicar por ID antes de agrupar: cada notícia aparece apenas uma vez
  const seenIds = new Set<string>();
  const uniqueArticles = articles.filter((a) => {
    if (seenIds.has(a.id)) return false;
    seenIds.add(a.id);
    return true;
  });

  const themeMap: Record<string, NewsArticle[]> = {};
  for (const article of uniqueArticles) {
    const theme = article.theme || 'Geral';
    if (!themeMap[theme]) themeMap[theme] = [];
    themeMap[theme].push(article);
  }

  const entries = Object.entries(themeMap);
  const mainEntries = entries.filter(([t]) => !LOW_PRIORITY_THEMES.includes(t));
  const lowEntries = entries.filter(([t]) => LOW_PRIORITY_THEMES.includes(t));
  const sortByCount = (a: [string, NewsArticle[]], b: [string, NewsArticle[]]) => b[1].length - a[1].length;
  mainEntries.sort(sortByCount);
  lowEntries.sort(sortByCount);

  return [...mainEntries, ...lowEntries].map(([theme, arts]) => ({
    theme,
    headline: theme,
    summary: '',
    articles: arts,
  }));
}

export default function NewsPage() {
  const [expandedTheme, setExpandedTheme] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [groups, setGroups] = useState<ThemeGroup[]>([]);
  const [showIrrelevant, setShowIrrelevant] = useState(false);

  const newsQuery = trpc.news.list.useQuery(undefined, {
    staleTime: 2 * 60 * 1000,
  });
  const irrelevantQuery = trpc.intelligence.irrelevantNews.useQuery(undefined, {
    staleTime: 2 * 60 * 1000,
  });
  // Buscar resumos do cache do banco (gerados no ciclo de sync do BigQuery)
  const summariesQuery = trpc.news.categorySummaries.useQuery();
  const syncMutation = trpc.news.sync.useMutation();
  const utils = trpc.useUtils();

  // Build groups when news data arrives
  useEffect(() => {
    const articles = (newsQuery.data ?? []) as NewsArticle[];
    if (articles.length === 0) return;

    const built = groupArticles(articles);
    setGroups(built);
    if (built.length > 0 && !expandedTheme) {
      setExpandedTheme(built[0].theme);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newsQuery.data]);

  // Aplicar resumos do banco quando chegarem
  useEffect(() => {
    if (!summariesQuery.data || summariesQuery.data.length === 0) return;
    const summaryMap = new Map(summariesQuery.data.map(s => [s.theme, s.summary]));
    setGroups(prev => prev.map(g => ({
      ...g,
      summary: summaryMap.get(g.theme) ?? g.summary,
    })));
  }, [summariesQuery.data]);

  const syncFromBigQuery = async () => {
    setSyncMessage(null);
    try {
      const result = await syncMutation.mutateAsync();
      if (result.success) {
        setSyncMessage({ type: 'success', text: result.message });
        // Invalidar todas as queries relacionadas a notícias após sync
        await utils.news.list.invalidate();
        await utils.news.categorySummaries.invalidate();
        await utils.intelligence.irrelevantNews.invalidate();
      } else {
        setSyncMessage({ type: 'error', text: result.message });
      }
    } catch (err) {
      setSyncMessage({ type: 'error', text: err instanceof Error ? err.message : 'Erro de rede' });
    }
    setTimeout(() => setSyncMessage(null), 8000);
  };

  const relevantCount = groups.reduce((sum, g) => sum + g.articles.length, 0);
  const irrelevantCount = (irrelevantQuery.data ?? []).length;

  if (newsQuery.isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <RefreshCw size={24} className="animate-spin text-sky-500" />
        <p className="text-sm text-slate-500">Carregando notícias do BigQuery...</p>
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl font-bold text-slate-800">Notícias</h1>
            <span className="flex items-center gap-1 text-xs bg-emerald-100 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-medium">
              <Database size={10} />
              BigQuery
            </span>
          </div>
          <p className="text-slate-500 text-sm">
            {relevantCount} notícias relevantes em {groups.length} temas
            {irrelevantCount > 0 && (
              <span className="ml-2 text-slate-400">· {irrelevantCount} filtradas como irrelevantes</span>
            )}
          </p>
        </div>
        <button
          onClick={syncFromBigQuery}
          disabled={syncMutation.isPending}
          className="flex items-center gap-2 px-4 py-2 bg-sky-600 text-white rounded-lg hover:bg-sky-500 transition-colors text-sm font-medium disabled:opacity-60"
        >
          <RefreshCw size={16} className={syncMutation.isPending ? 'animate-spin' : ''} />
          {syncMutation.isPending ? 'Sincronizando...' : 'Sincronizar BigQuery'}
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

      {/* ── Seção: Notícias Relevantes ── */}
      <div className="mb-3 flex items-center gap-2">
        <CheckCircle2 size={16} className="text-emerald-500" />
        <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">
          Notícias relevantes
        </h2>
        <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-medium">
          {relevantCount}
        </span>
      </div>

      {groups.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-12 text-center mb-6">
          <Newspaper size={40} className="mx-auto text-slate-200 mb-3" />
          <p className="text-slate-400 text-sm">Nenhuma notícia encontrada</p>
          <p className="text-slate-400 text-xs mt-1">Clique em "Sincronizar BigQuery" para buscar as notícias</p>
        </div>
      ) : (
        <div className="space-y-4 mb-8">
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
                  <div className="w-10 h-10 rounded-lg bg-sky-100 flex items-center justify-center flex-shrink-0">
                    <Newspaper size={18} className="text-sky-600" />
                  </div>
                  <div className="text-left">
                    <h2 className="font-semibold text-slate-800">{group.theme}</h2>
                    {summariesQuery.isLoading ? (
                      <p className="text-xs text-sky-400 flex items-center gap-1">
                        <RefreshCw size={10} className="animate-spin" /> Carregando resumo...
                      </p>
                    ) : group.summary ? (
                      <p className="text-xs text-slate-500 max-w-xl line-clamp-2">{group.summary}</p>
                    ) : (
                      <p className="text-xs text-slate-500">{group.articles.length} notícias</p>
                    )}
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
                                {article.published_at}
                              </span>
                              {article.source && (
                                <span className="text-xs text-slate-400">{article.source}</span>
                              )}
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

      {/* ── Seção: Notícias Irrelevantes (sempre visível se houver dados) ── */}
      <div className="border-t border-slate-200 pt-6">
        <button
          onClick={() => setShowIrrelevant(!showIrrelevant)}
          className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors text-sm font-medium"
        >
          <span className="flex items-center gap-2 text-slate-600">
            <EyeOff size={15} className="text-slate-400" />
            Notícias filtradas como irrelevantes
            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
              irrelevantCount > 0
                ? 'bg-amber-100 text-amber-700'
                : 'bg-slate-100 text-slate-500'
            }`}>
              {irrelevantCount > 0 ? irrelevantCount : 'Nenhuma'}
            </span>
          </span>
          <ChevronDown size={16} className={`transition-transform text-slate-400 ${showIrrelevant ? 'rotate-180' : ''}`} />
        </button>

        {showIrrelevant && (
          <div className="mt-2">
            {irrelevantCount === 0 ? (
              <div className="bg-white rounded-xl border border-slate-100 p-8 text-center">
                <EyeOff size={32} className="mx-auto text-slate-200 mb-2" />
                <p className="text-slate-400 text-sm">Nenhuma notícia foi filtrada como irrelevante</p>
                <p className="text-slate-400 text-xs mt-1">
                  Para filtrar notícias, configure o prompt de Filtro na aba Inteligência
                </p>
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-amber-100 shadow-sm overflow-hidden">
                <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-100">
                  <p className="text-xs text-amber-700 font-medium">
                    Estas notícias foram classificadas como irrelevantes pelo prompt de Filtro e não aparecem no clipping
                  </p>
                </div>
                <div className="divide-y divide-slate-50">
                  {(irrelevantQuery.data ?? []).map((article: any) => (
                    <div key={article.id} className="p-4 hover:bg-slate-50/50 transition-colors opacity-75">
                      <div className="flex gap-3">
                        {article.image && (
                          <img
                            src={article.image}
                            alt=""
                            className="w-16 h-11 rounded-lg object-cover flex-shrink-0"
                            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="font-medium text-slate-600 text-sm leading-snug">{article.title}</h4>
                            {article.link && (
                              <a href={article.link} target="_blank" rel="noopener noreferrer" className="flex-shrink-0 text-slate-300 hover:text-sky-500 transition-colors">
                                <ExternalLink size={13} />
                              </a>
                            )}
                          </div>
                          <div className="flex items-center gap-3 mt-1">
                            <span className="text-xs text-slate-400 flex items-center gap-1"><Clock size={11} />{article.published_at}</span>
                            {article.source && <span className="text-xs text-slate-400">{article.source}</span>}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
