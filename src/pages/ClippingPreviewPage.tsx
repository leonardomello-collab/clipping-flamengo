import { useEffect, useState, useRef } from 'react';
import { Send, Eye, RefreshCw, CheckCircle, AlertCircle, Mail } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import type { TemplateStyles, ThemeGroup, EmailGroup, NewsArticle } from '../types';

function buildGroups(articles: NewsArticle[]): ThemeGroup[] {
  const map: Record<string, NewsArticle[]> = {};
  for (const a of articles) {
    const t = a.theme || 'Outros Destaques';
    if (!map[t]) map[t] = [];
    map[t].push(a);
  }
  return Object.entries(map)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([theme, arts]) => ({
      theme,
      headline: arts[0].title,
      summary: arts.length > 1
        ? `Mais ${arts.length - 1} matéria${arts.length > 2 ? 's' : ''} sobre este assunto.`
        : arts[0].source,
      articles: arts,
    }));
}
import { defaultStyles } from '../utils/defaultTemplate';
import { renderClippingHTML } from '../utils/renderClipping';

export default function ClippingPreviewPage() {
  const { user } = useAuth();
  const [styles, setStyles] = useState<TemplateStyles>(defaultStyles);
  const [groups, setGroups] = useState<EmailGroup[]>([]);
  const [themeGroups, setThemeGroups] = useState<ThemeGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [subject, setSubject] = useState('Clipping de Noticias');
  const [testEmail, setTestEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    async function load() {
      if (!user) return;

      const [templateRes, groupsRes, articlesRes] = await Promise.all([
        supabase.from('clipping_templates').select('*').eq('user_id', user.id).eq('is_active', true).maybeSingle(),
        supabase.from('email_groups').select('*').eq('user_id', user.id),
        supabase.from('news_articles').select('*').order('published_at', { ascending: false }),
      ]);

      if (templateRes.data) setStyles(templateRes.data.styles as TemplateStyles);
      setGroups(groupsRes.data ?? []);

      const articles: NewsArticle[] = articlesRes.data ?? [];
      setThemeGroups(buildGroups(articles));
      setLoading(false);
    }
    load();
  }, [user]);

  useEffect(() => {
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
    if (!testEmail.trim() || !user) return;
    setSending(true);
    setSendResult(null);

    try {
      const html = getHTML();
      const articlesCount = themeGroups.reduce((s, g) => s + g.articles.length, 0);

      const { data: sendRecord, error: insertError } = await supabase
        .from('clipping_sends')
        .insert({
          subject,
          html_content: html,
          articles_count: articlesCount,
          status: 'sending',
          user_id: user.id,
          resend_email_ids: [],
        })
        .select('id')
        .single();

      if (insertError || !sendRecord) {
        setSendResult({ type: 'error', message: 'Erro ao registrar envio no banco de dados.' });
        setSending(false);
        return;
      }

      const sendId = sendRecord.id;

      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-clipping`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: [testEmail.trim()],
          subject,
          html,
          sendId,
        }),
      });

      const data = await res.json();

      if (res.ok && (data.success || data.sentCount > 0)) {
        const details = data.sentCount
          ? `Email enviado para ${data.sentCount} destinatario(s)!`
          : 'Email de teste enviado com sucesso!';
        const failDetails = data.failedCount ? ` (${data.failedCount} falha(s))` : '';
        setSendResult({ type: 'success', message: details + failDetails });
        await supabase.from('clipping_sends').update({
          status: 'test',
          resend_email_ids: data.resendIds ?? [],
        }).eq('id', sendId);
      } else {
        await supabase.from('clipping_sends').update({ status: 'failed' }).eq('id', sendId);
        const errorDetails = data.results
          ?.filter((r: { status: string }) => r.status === 'failed')
          .map((r: { email: string; error: string }) => `${r.email}: ${r.error}`)
          .join('; ');
        setSendResult({ type: 'error', message: errorDetails || data.error || 'Falha ao enviar email' });
      }
    } catch {
      setSendResult({ type: 'error', message: 'Erro de conexao. Verifique a edge function.' });
    }

    setSending(false);
  };

  const handleGroupSend = async () => {
    if (!selectedGroupId || !user) return;
    setSending(true);
    setSendResult(null);

    try {
      const { data: membersList } = await supabase
        .from('email_group_members')
        .select('email')
        .eq('group_id', selectedGroupId);

      const emails = (membersList ?? []).map((m) => m.email);
      if (emails.length === 0) {
        setSendResult({ type: 'error', message: 'O grupo selecionado nao tem membros.' });
        setSending(false);
        return;
      }

      const html = getHTML();
      const articlesCount = themeGroups.reduce((s, g) => s + g.articles.length, 0);

      const { data: sendRecord, error: insertError } = await supabase
        .from('clipping_sends')
        .insert({
          template_id: null,
          group_id: selectedGroupId,
          subject,
          html_content: html,
          articles_count: articlesCount,
          status: 'sending',
          user_id: user.id,
          resend_email_ids: [],
        })
        .select('id')
        .single();

      if (insertError || !sendRecord) {
        setSendResult({ type: 'error', message: 'Erro ao registrar envio no banco de dados.' });
        setSending(false);
        return;
      }

      const sendId = sendRecord.id;

      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-clipping`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: emails,
          subject,
          html,
          sendId,
        }),
      });

      const data = await res.json();

      if (res.ok && (data.success || data.sentCount > 0)) {
        const msg = `Clipping enviado para ${data.sentCount} destinatario(s)!`;
        const failMsg = data.failedCount ? ` (${data.failedCount} falha(s))` : '';
        setSendResult({ type: 'success', message: msg + failMsg });
        await supabase.from('clipping_sends').update({
          status: 'sent',
          resend_email_ids: data.resendIds ?? [],
        }).eq('id', sendId);
      } else {
        await supabase.from('clipping_sends').update({ status: 'failed' }).eq('id', sendId);
        const errorDetails = data.results
          ?.filter((r: { status: string }) => r.status === 'failed')
          .map((r: { email: string; error: string }) => `${r.email}: ${r.error}`)
          .join('; ');
        setSendResult({ type: 'error', message: errorDetails || data.error || 'Falha ao enviar' });
      }
    } catch {
      setSendResult({ type: 'error', message: 'Erro de conexao.' });
    }

    setSending(false);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <RefreshCw size={24} className="animate-spin text-sky-500" />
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
            <p className="text-xs text-slate-500 font-medium">Preview do Clipping</p>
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
