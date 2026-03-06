import { useEffect, useState, useRef } from 'react';
import { Send, Eye, RefreshCw, CheckCircle, AlertCircle, Mail, Newspaper } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { trpc } from '../lib/trpc';
import type { TemplateStyles, ThemeGroup, NewsArticle } from '../types';
import { defaultStyles } from '../utils/defaultTemplate';
import { renderClippingHTML } from '../utils/renderClipping';

// Categorias de menor relevância que devem aparecer no final
const LOW_PRIORITY_THEMES = ['Outros Assuntos', 'Outros Destaques'];

function buildGroupSummary(arts: NewsArticle[]): string {
  if (arts.length === 1) {
    return arts[0].conteudo?.substring(0, 120) || arts[0].source || '';
  }
  // Listar os títulos das notícias separados por ponto e vírgula
  const titles = arts.map(a => a.title);
  if (titles.length <= 3) {
    return titles.join(' | ');
  }
  return titles.slice(0, 3).join(' | ') + ` e mais ${titles.length - 3} matéria${titles.length - 3 > 1 ? 's' : ''}.`;
}

function buildGroups(articles: NewsArticle[]): ThemeGroup[] {
  // Deduplicar por ID: cada notícia aparece apenas uma vez
  const seenIds = new Set<string>();
  const uniqueArticles = articles.filter((a) => {
    if (seenIds.has(a.id)) return false;
    seenIds.add(a.id);
    return true;
  });

  const map: Record<string, NewsArticle[]> = {};
  for (const a of uniqueArticles) {
    const t = a.theme || 'Outros Destaques';
    if (!map[t]) map[t] = [];
    map[t].push(a);
  }

  const entries = Object.entries(map);

  // Separar categorias principais das de baixa prioridade
  const mainEntries = entries.filter(([theme]) => !LOW_PRIORITY_THEMES.includes(theme));
  const lowEntries = entries.filter(([theme]) => LOW_PRIORITY_THEMES.includes(theme));

  // Ordenar cada grupo por quantidade (decrescente)
  const sortByCount = (a: [string, NewsArticle[]], b: [string, NewsArticle[]]) => b[1].length - a[1].length;
  mainEntries.sort(sortByCount);
  lowEntries.sort(sortByCount);

  // Categorias principais primeiro, baixa prioridade no final
  return [...mainEntries, ...lowEntries].map(([theme, arts]) => ({
    theme,
    headline: theme,
    summary: buildGroupSummary(arts),
    articles: arts,
  }));
}

export default function ClippingPreviewPage() {
  const { user } = useAuth();
  const userId = user?.id ?? 'demo-user-123';

  const [styles] = useState<TemplateStyles>(defaultStyles);
  const [themeGroups, setThemeGroups] = useState<ThemeGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [subject, setSubject] = useState('Clipping de Noticias');
  const [testEmail, setTestEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // tRPC queries
  const newsQuery = trpc.news.list.useQuery(undefined, {
    staleTime: 5 * 60 * 1000, // 5 min cache
  });
  const groupsQuery = trpc.groups.list.useQuery({ userId });
  const groups = groupsQuery.data ?? [];

  // tRPC mutation for sending email
  const sendEmailMut = trpc.email.send.useMutation();

  // tRPC mutation for generating AI summaries
  const generateSummariesMut = trpc.news.generateSummaries.useMutation();
  const [summariesLoading, setSummariesLoading] = useState(false);

  // Build theme groups when news data arrives, then generate AI summaries
  useEffect(() => {
    if (!newsQuery.data || newsQuery.data.length === 0) return;

    const grouped = buildGroups(newsQuery.data as NewsArticle[]);
    setThemeGroups(grouped);

    // Generate AI summaries for each group
    setSummariesLoading(true);
    const input = grouped.map(g => ({ theme: g.theme, titles: g.articles.map(a => a.title) }));
    generateSummariesMut.mutateAsync(input)
      .then(summaries => {
        const summaryMap = new Map(summaries.map(s => [s.theme, s.summary]));
        setThemeGroups(prev => prev.map(g => ({
          ...g,
          summary: summaryMap.get(g.theme) ?? g.summary,
        })));
      })
      .catch(err => console.error('[ClippingPreview] generateSummaries error:', err))
      .finally(() => setSummariesLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newsQuery.data]);

  // Render preview in iframe
  useEffect(() => {
    if (themeGroups.length === 0) return;
    const date = new Date().toLocaleDateString('pt-BR', {
      weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
    });
    const html = renderClippingHTML(themeGroups, styles, date);
    if (iframeRef.current) {
      const doc = iframeRef.current.contentDocument;
      if (doc) {
        doc.open();
        doc.write(html);
        doc.close();
      }
    }
  }, [themeGroups, styles]);

  const getHTML = () => {
    const date = new Date().toLocaleDateString('pt-BR', {
      weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
    });
    return renderClippingHTML(themeGroups, styles, date);
  };

  const handleTestSend = async () => {
    if (!testEmail.trim()) return;
    setSending(true);
    setSendResult(null);

    try {
      const html = getHTML();
      const result = await sendEmailMut.mutateAsync({
        to: [testEmail.trim()],
        subject,
        html,
        userId,
        sendType: 'test',
      });

      if (result.success) {
        const msg = `Email enviado para ${result.sentCount} destinatario(s)!`;
        const failMsg = result.failedCount ? ` (${result.failedCount} falha(s))` : '';
        setSendResult({ type: 'success', message: msg + failMsg });
      } else {
        const errorDetails = result.results
          ?.filter((r) => r.status === 'failed')
          .map((r) => `${r.email}: ${r.error}`)
          .join('; ');
        setSendResult({ type: 'error', message: errorDetails || 'Falha ao enviar email' });
      }
    } catch (err: any) {
      setSendResult({ type: 'error', message: err?.message || 'Erro de conexao. Verifique o servidor.' });
    }

    setSending(false);
  };

  const handleGroupSend = async () => {
    if (!selectedGroupId) return;
    setSending(true);
    setSendResult(null);

    try {
      const groupId = Number(selectedGroupId);
      const group = groups.find((g) => g.id === groupId);
      const groupName = group?.name ?? 'Grupo';

      // Fetch members directly
      const res = await fetch(`/api/trpc/members.list?batch=1&input=${encodeURIComponent(JSON.stringify({ 0: { json: { groupId } } }))}`, {
        credentials: 'include',
      });
      const data = await res.json();
      const members = data?.[0]?.result?.data?.json ?? [];

      if (members.length === 0) {
        setSendResult({ type: 'error', message: 'O grupo selecionado nao tem membros.' });
        setSending(false);
        return;
      }

      const emails = members.map((m: any) => m.email);
      const html = getHTML();

      const result = await sendEmailMut.mutateAsync({
        to: emails,
        subject,
        html,
        userId,
        groupName,
        sendType: 'manual',
      });

      if (result.success) {
        const msg = `Clipping enviado para ${result.sentCount} destinatario(s)!`;
        const failMsg = result.failedCount ? ` (${result.failedCount} falha(s))` : '';
        setSendResult({ type: 'success', message: msg + failMsg });
      } else {
        const errorDetails = result.results
          ?.filter((r) => r.status === 'failed')
          .map((r) => `${r.email}: ${r.error}`)
          .join('; ');
        setSendResult({ type: 'error', message: errorDetails || 'Falha ao enviar' });
      }
    } catch (err: any) {
      setSendResult({ type: 'error', message: err?.message || 'Erro de conexao.' });
    }

    setSending(false);
  };

  // Loading state
  if (newsQuery.isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <RefreshCw size={24} className="animate-spin text-sky-500" />
        <p className="text-sm text-slate-500">Carregando noticias do BigQuery...</p>
      </div>
    );
  }

  // Empty state - no news
  if (themeGroups.length === 0 && !newsQuery.isLoading) {
    return (
      <div>
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-slate-800">Preview & Envio</h1>
          <p className="text-slate-500 mt-1 text-sm">Visualize o clipping e envie por email</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-12 text-center">
          <Newspaper size={40} className="mx-auto text-slate-200 mb-3" />
          <p className="text-slate-600 font-medium">Nenhuma noticia encontrada</p>
          <p className="text-slate-400 text-sm mt-1">Sincronize as noticias na aba "Noticias" primeiro, clicando em "Sincronizar BigQuery".</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-800">Preview & Envio</h1>
        <p className="text-slate-500 mt-1 text-sm">Visualize o clipping e envie por email</p>
      </div>

      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-4 space-y-4">
          <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-5">
            <h2 className="text-sm font-semibold text-slate-800 mb-4 uppercase tracking-wider">Configuracao do Envio</h2>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1.5">Assunto do Email</label>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1.5">Resumo</label>
                <p className="text-sm text-slate-600">
                  {themeGroups.length} temas, {themeGroups.reduce((s, g) => s + g.articles.length, 0)} noticias
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-5">
            <h2 className="text-sm font-semibold text-slate-800 mb-4 flex items-center gap-2">
              <Mail size={16} className="text-sky-500" />
              Envio de Teste
            </h2>
            <div className="space-y-3">
              <input
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="seu@email.com"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
              />
              <button
                onClick={handleTestSend}
                disabled={sending || !testEmail.trim()}
                className="w-full flex items-center justify-center gap-2 py-2.5 bg-teal-600 text-white rounded-lg hover:bg-teal-500 text-sm font-medium transition-colors disabled:opacity-50"
              >
                {sending ? <RefreshCw size={16} className="animate-spin" /> : <Eye size={16} />}
                Enviar Teste
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-5">
            <h2 className="text-sm font-semibold text-slate-800 mb-4 flex items-center gap-2">
              <Send size={16} className="text-sky-500" />
              Envio para Grupo
            </h2>
            <div className="space-y-3">
              <select
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
              >
                <option value="">Selecionar grupo...</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
              <button
                onClick={handleGroupSend}
                disabled={sending || !selectedGroupId}
                className="w-full flex items-center justify-center gap-2 py-2.5 bg-sky-600 text-white rounded-lg hover:bg-sky-500 text-sm font-medium transition-colors disabled:opacity-50"
              >
                {sending ? <RefreshCw size={16} className="animate-spin" /> : <Send size={16} />}
                Enviar para Grupo
              </button>
            </div>
          </div>

          {sendResult && (
            <div className={`p-4 rounded-xl border text-sm flex items-start gap-2 ${
              sendResult.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}>
              {sendResult.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
              <p>{sendResult.message}</p>
            </div>
          )}
        </div>

        <div className="col-span-8 bg-white rounded-xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
            <p className="text-xs text-slate-500 font-medium flex items-center gap-2">
              Preview do Clipping
              {summariesLoading && (
                <span className="flex items-center gap-1 text-sky-500">
                  <RefreshCw size={11} className="animate-spin" />
                  Gerando resumos...
                </span>
              )}
            </p>
            <span className="text-xs text-slate-400">
              {new Date().toLocaleDateString('pt-BR')}
            </span>
          </div>
          <iframe
            ref={iframeRef}
            title="Preview"
            className="w-full border-0"
            style={{ height: 'calc(100vh - 12rem)' }}
          />
        </div>
      </div>
    </div>
  );
}
