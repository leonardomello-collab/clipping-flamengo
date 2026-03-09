import { useMemo } from 'react';
import { Newspaper, Users, Send, Clock, Tag, Globe } from 'lucide-react';
import { useAppAuth } from '../contexts/AppAuthContext';
import { trpc } from '../lib/trpc';

// ─── Word Cloud Component ─────────────────────────────────────────────────────
interface WordItem { word: string; weight: number }

function WordCloud({ words, isLoading }: { words: WordItem[]; isLoading: boolean }) {
  if (isLoading) {
    return (
      <div className="flex flex-wrap gap-2 items-center justify-center min-h-48 py-4">
        {[8, 5, 9, 3, 7, 4, 6, 2, 8, 5, 3, 7, 4, 6, 9].map((w, i) => (
          <div
            key={i}
            className="bg-slate-100 rounded animate-pulse"
            style={{ height: `${14 + w * 2}px`, width: `${40 + w * 8}px` }}
          />
        ))}
      </div>
    );
  }

  if (words.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-slate-400 text-sm">
        Nenhuma palavra disponível — aguardando próxima sincronização
      </div>
    );
  }

  const maxWeight = Math.max(...words.map(w => w.weight));
  const minWeight = Math.min(...words.map(w => w.weight));
  const range = maxWeight - minWeight || 1;

  // Paleta de cores baseada no Flamengo (vermelho/preto) e tons complementares
  const colorPalette = [
    '#dc2626', // vermelho
    '#b91c1c', // vermelho escuro
    '#0284c7', // azul
    '#0369a1', // azul escuro
    '#1e293b', // slate escuro
    '#475569', // slate médio
    '#7c3aed', // roxo
    '#0891b2', // ciano
    '#d97706', // âmbar
    '#059669', // verde
  ];

  // Embaralhar para distribuição mais natural
  const shuffled = [...words].sort(() => Math.random() - 0.5);

  return (
    <div className="flex flex-wrap gap-2 items-center justify-center min-h-48 py-4">
      {shuffled.map((item, i) => {
        const ratio = (item.weight - minWeight) / range;
        // Escala ampla: 11px (peso 1) a 40px (peso 10) — variação muito visível
        const fontSize = Math.round(11 + ratio * 29);
        // Peso da fonte: leve para pequenas, bold para grandes
        const fontWeight = ratio > 0.7 ? 800 : ratio > 0.4 ? 600 : 400;
        const color = colorPalette[i % colorPalette.length];
        // Opacidade: palavras pequenas ficam mais suaves
        const opacity = 0.5 + ratio * 0.5;

        return (
          <span
            key={item.word}
            className="cursor-default select-none transition-transform hover:scale-110"
            style={{
              fontSize: `${fontSize}px`,
              fontWeight,
              color,
              opacity,
              lineHeight: 1.3,
              padding: '2px 4px',
            }}
            title={`Citado com peso ${item.weight}/10`}
          >
            {item.word}
          </span>
        );
      })}
    </div>
  );
}

// ─── Stat Card ────────────────────────────────────────────────────────────────
function StatCard({
  label,
  value,
  subtitle,
  icon: Icon,
  color,
  isLoading,
}: {
  label: string;
  value: number | string;
  subtitle: string;
  icon: React.ElementType;
  color: string;
  isLoading?: boolean;
}) {
  return (
    <div className="bg-white rounded-xl p-5 shadow-sm border border-slate-100 hover:shadow-md transition-shadow">
      <div className="flex items-center justify-between mb-3">
        <div className={`${color} p-2 rounded-lg`}>
          <Icon size={18} className="text-white" />
        </div>
      </div>
      {isLoading ? (
        <div className="h-8 w-16 bg-slate-100 rounded animate-pulse mb-1" />
      ) : (
        <p className="text-3xl font-bold text-slate-800">{value}</p>
      )}
      <p className="text-sm font-medium text-slate-700 mt-1">{label}</p>
      <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
    </div>
  );
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────
export default function DashboardPage() {
  const { user, loading: authLoading } = useAppAuth();
  const userId = user?.id;
  const userIdStr = userId !== undefined ? String(userId) : undefined;

  const newsQuery = trpc.news.list.useQuery();
  const groupsQuery = trpc.groups.list.useQuery(
    { userId: userIdStr ?? '' },
    { enabled: !authLoading && userIdStr !== undefined, staleTime: 30_000 }
  );
  const schedulesQuery = trpc.schedules.list.useQuery(
    { userId: userIdStr ?? '' },
    { enabled: !authLoading && userIdStr !== undefined, staleTime: 30_000 }
  );
  const historyQuery = trpc.history.list.useQuery(
    { userId: userIdStr ?? '' },
    { enabled: !authLoading && userIdStr !== undefined, staleTime: 30_000 }
  );

  // Buscar nuvem de palavras do cache do banco (gerada no sync do BigQuery)
  const wordCloudQuery = trpc.news.wordCloud.useQuery();

  const articles = newsQuery.data ?? [];

  // Derivar métricas reais
  const metrics = useMemo(() => {
    const themes = new Set(articles.map(a => a.theme).filter(Boolean));
    const sources = new Set(articles.map(a => a.source).filter(Boolean));

    // Envios e destinatários apenas do dia de hoje
    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
    const todayHistory = historyQuery.data?.filter(h => {
      const sentDate = h.sentAt instanceof Date
        ? h.sentAt.toISOString().slice(0, 10)
        : String(h.sentAt).slice(0, 10);
      return sentDate === today;
    }) ?? [];

    const todaySends = todayHistory.length;
    const todayRecipients = todayHistory.reduce((sum, h) => sum + (h.recipientCount ?? 0), 0);

    return {
      totalNews: articles.length,
      totalThemes: themes.size,
      totalSources: sources.size,
      totalGroups: groupsQuery.data?.length ?? 0,
      todaySends,
      todayRecipients,
      activeSchedules: schedulesQuery.data?.filter(s => s.isActive).length ?? 0,
    };
  }, [articles, groupsQuery.data, schedulesQuery.data, historyQuery.data]);

  // Distribuição por tema (excluindo "Outros")
  const themeDistribution = useMemo(() => {
    const map: Record<string, number> = {};
    articles.forEach(a => {
      if (a.theme) map[a.theme] = (map[a.theme] ?? 0) + 1;
    });
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .filter(([theme]) => !theme.toLowerCase().includes('outros'));
  }, [articles]);

  const isLoading = newsQuery.isLoading;
  const wordCloudWords = wordCloudQuery.data ?? [];
  const wordCloudLoading = wordCloudQuery.isLoading;

  return (
    <div>
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-800">Dashboard</h1>
        <p className="text-slate-500 mt-1 text-sm">Visão geral da plataforma de clipping do Flamengo</p>
      </div>

      {/* Linha superior: Nuvem de Palavras + Distribuição por Tema */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {/* Nuvem de Palavras */}
        <div className="lg:col-span-2 bg-white rounded-xl p-6 shadow-sm border border-slate-100">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-lg font-semibold text-slate-800">Nuvem de Palavras</h2>
            <span className="text-xs text-slate-400">Atualizada a cada 15 min</span>
          </div>
          <p className="text-xs text-slate-400 mb-4">
            Palavras e expressões mais relevantes nas notícias atuais, geradas por IA
          </p>
          <WordCloud words={wordCloudWords} isLoading={wordCloudLoading} />
        </div>

        {/* Distribuição por Tema */}
        <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-100">
          <h2 className="text-lg font-semibold text-slate-800 mb-2">Notícias por Tema</h2>
          <p className="text-xs text-slate-400 mb-4">
            Distribuição das {metrics.totalNews} notícias nos temas principais
          </p>
          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map(i => (
                <div key={i} className="h-8 bg-slate-100 rounded animate-pulse" />
              ))}
            </div>
          ) : themeDistribution.length === 0 ? (
            <p className="text-sm text-slate-400">Nenhum dado disponível</p>
          ) : (
            <div className="space-y-3">
              {themeDistribution.map(([theme, count]) => {
                const pct = metrics.totalNews > 0 ? Math.round((count / metrics.totalNews) * 100) : 0;
                return (
                  <div key={theme}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-600 font-medium truncate max-w-[70%]">{theme}</span>
                      <span className="text-slate-400">{count} ({pct}%)</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-sky-500 rounded-full transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Big Numbers — abaixo da nuvem e gráfico */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        <StatCard
          label="Notícias Disponíveis"
          value={metrics.totalNews}
          subtitle="coletadas do BigQuery"
          icon={Newspaper}
          color="bg-sky-500"
          isLoading={isLoading}
        />
        <StatCard
          label="Temas Identificados"
          value={metrics.totalThemes}
          subtitle="classificados pela IA"
          icon={Tag}
          color="bg-violet-500"
          isLoading={isLoading}
        />
        <StatCard
          label="Fontes de Mídia"
          value={metrics.totalSources}
          subtitle="veículos monitorados"
          icon={Globe}
          color="bg-teal-500"
          isLoading={isLoading}
        />
        <StatCard
          label="Grupos de Email"
          value={metrics.totalGroups}
          subtitle="listas de distribuição"
          icon={Users}
          color="bg-emerald-500"
          isLoading={groupsQuery.isLoading}
        />
        <StatCard
          label="Envios Realizados - Hoje"
          value={metrics.todaySends}
          subtitle="clippings enviados hoje"
          icon={Send}
          color="bg-amber-500"
          isLoading={historyQuery.isLoading}
        />
        <StatCard
          label="Destinatários Alcançados - Hoje"
          value={metrics.todayRecipients}
          subtitle="emails entregues hoje"
          icon={Users}
          color="bg-rose-500"
          isLoading={historyQuery.isLoading}
        />
        <StatCard
          label="Agendamentos Ativos"
          value={metrics.activeSchedules}
          subtitle="envios automáticos ligados"
          icon={Clock}
          color="bg-indigo-500"
          isLoading={schedulesQuery.isLoading}
        />
      </div>
    </div>
  );
}
