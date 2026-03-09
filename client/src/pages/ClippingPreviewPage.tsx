import { useEffect, useState, useRef } from 'react';
import { Send, Eye, RefreshCw, CheckCircle, AlertCircle, Mail, Newspaper } from 'lucide-react';
import { useAppAuth } from '../contexts/AppAuthContext';
import { trpc } from '../lib/trpc';
import type { TemplateStyles, ThemeGroup, NewsArticle } from '../types';
import { defaultStyles } from '../utils/defaultTemplate';
import { renderClippingHTML, buildClippingGroups } from '../utils/renderClipping';

export default function ClippingPreviewPage() {
  const { user, loading: authLoading } = useAppAuth();
  const userId = user?.id;
  const userIdStr = userId !== undefined ? String(userId) : undefined;

  const [styles, setStyles] = useState<TemplateStyles>(defaultStyles);

  // Carrega os estilos salvos do template
  const stylesQuery = trpc.template.getStyles.useQuery(undefined, { staleTime: 30_000 });
  useEffect(() => {
    if (stylesQuery.data) {
      setStyles({ ...defaultStyles, ...stylesQuery.data } as TemplateStyles);
    }
  }, [stylesQuery.data]);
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
  const groupsQuery = trpc.groups.list.useQuery(
    { userId: userIdStr ?? '' },
    { enabled: !authLoading && userIdStr !== undefined, staleTime: 30_000 }
  );
  const groups = groupsQuery.data ?? [];

  // tRPC mutation for sending email
  const sendEmailMut = trpc.email.send.useMutation();

  // Buscar resumos do cache do banco (gerados no ciclo de sync do BigQuery)
  const summariesQuery = trpc.news.categorySummaries.useQuery();

  // Build theme groups when news data or AI summaries arrive
  // Always rebuild from scratch using the shared buildClippingGroups (same as scheduler)
  useEffect(() => {
    if (!newsQuery.data || newsQuery.data.length === 0) return;
    const aiSummaryMap: Record<string, string> = {};
    if (summariesQuery.data) {
      for (const s of summariesQuery.data) {
        aiSummaryMap[s.theme] = s.summary;
      }
    }
    const grouped = buildClippingGroups(newsQuery.data as NewsArticle[], aiSummaryMap);
    setThemeGroups(grouped);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newsQuery.data, summariesQuery.data]);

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
        userId: userIdStr ?? '',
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
        userId: userIdStr ?? '',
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
              {summariesQuery.isLoading && (
                <span className="flex items-center gap-1 text-sky-500">
                  <RefreshCw size={11} className="animate-spin" />
                  Carregando resumos...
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
