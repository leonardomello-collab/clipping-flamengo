import { useEffect, useState, useRef } from 'react';
import { Save, RotateCcw, Check, Send, RefreshCw, Newspaper } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import type { TemplateStyles, ThemeGroup, NewsArticle, Page } from '../types';
import { defaultStyles } from '../utils/defaultTemplate';
import { renderClippingHTML } from '../utils/renderClipping';

const LOW_PRIORITY_THEMES = ['Outros Assuntos', 'Outros Destaques'];

/**
 * Formata o published_at usando UTC puro para evitar conversão de fuso no browser.
 * Aceita ISO string ("2026-03-06T16:28:02+00:00") ou já formatado ("06/03 16:28").
 */
function formatPublishedAt(val: string): string {
  if (!val) return val;
  // Se já está no formato dd/MM HH:mm, retornar como está
  if (/^\d{2}\/\d{2} \d{2}:\d{2}$/.test(val)) return val;
  const d = new Date(val);
  if (isNaN(d.getTime())) return val;
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${min}`;
}

function buildGroups(articles: NewsArticle[]): ThemeGroup[] {
  // Deduplicar por ID
  const seenIds = new Set<string>();
  const unique = articles.filter(a => {
    if (seenIds.has(a.id)) return false;
    seenIds.add(a.id);
    return true;
  });
  // Formatar o published_at usando UTC puro
  const formatted = unique.map(a => ({ ...a, published_at: formatPublishedAt(a.published_at) }));

  const map: Record<string, NewsArticle[]> = {};
  for (const a of formatted) {
    const t = a.theme || 'Outros Destaques';
    if (!map[t]) map[t] = [];
    map[t].push(a);
  }
  const entries = Object.entries(map);
  const mainEntries = entries.filter(([t]) => !LOW_PRIORITY_THEMES.includes(t));
  const lowEntries = entries.filter(([t]) => LOW_PRIORITY_THEMES.includes(t));
  const sortByCount = (a: [string, NewsArticle[]], b: [string, NewsArticle[]]) => b[1].length - a[1].length;
  mainEntries.sort(sortByCount);
  lowEntries.sort(sortByCount);

  return [...mainEntries, ...lowEntries].map(([theme, arts]) => ({
    theme,
    headline: theme,
    summary: arts.length > 1
      ? `${arts.length} matérias sobre este assunto.`
      : arts[0].source,
    articles: arts,
  }));
}

interface StyleField {
  key: keyof TemplateStyles;
  label: string;
  type: 'color' | 'text' | 'select';
  options?: string[];
}

const styleFields: StyleField[] = [
  { key: 'logoText', label: 'Texto do Logo', type: 'text' },
  { key: 'headerBg', label: 'Fundo do Cabeçalho', type: 'color' },
  { key: 'headerTextColor', label: 'Texto do Cabeçalho', type: 'color' },
  { key: 'bodyBg', label: 'Fundo do Corpo', type: 'color' },
  { key: 'bodyTextColor', label: 'Texto do Corpo', type: 'color' },
  { key: 'accentColor', label: 'Cor de Destaque', type: 'color' },
  { key: 'fontFamily', label: 'Fonte', type: 'select', options: [
    "'Segoe UI', Roboto, sans-serif",
    "'Georgia', serif",
    "'Helvetica Neue', Arial, sans-serif",
    "'Courier New', monospace",
  ]},
  { key: 'headingFontSize', label: 'Tamanho Título', type: 'select', options: ['18px', '20px', '22px', '24px', '28px'] },
  { key: 'bodyFontSize', label: 'Tamanho Texto', type: 'select', options: ['12px', '13px', '14px', '15px', '16px'] },
  { key: 'borderRadius', label: 'Arredondamento', type: 'select', options: ['0px', '4px', '8px', '12px', '16px'] },
  { key: 'spacing', label: 'Espaçamento', type: 'select', options: ['12px', '16px', '20px', '24px', '32px'] },
];

interface Props {
  onNavigate: (page: Page) => void;
}

export default function TemplateEditorPage({ onNavigate }: Props) {
  const { user } = useAuth();
  const [styles, setStyles] = useState<TemplateStyles>(defaultStyles);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [groups, setGroups] = useState<ThemeGroup[]>([]);
  const [loadingArticles, setLoadingArticles] = useState(true);
  const [articleCount, setArticleCount] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    async function load() {
      if (!user) return;
      const [templateRes, articlesRes] = await Promise.all([
        supabase.from('templates').select('*').eq('user_id', user.id).limit(1).maybeSingle(),
        supabase.from('news').select('*').order('published_at', { ascending: false }),
      ]);
      if (templateRes.data) {
        setStyles(templateRes.data.styles as TemplateStyles);
        setTemplateId(templateRes.data.id);
      }
      const articles: NewsArticle[] = articlesRes.data ?? [];
      setArticleCount(articles.length);
      setGroups(buildGroups(articles));
      setLoadingArticles(false);
    }
    load();
  }, [user]);

  useEffect(() => {
    const html = renderClippingHTML(groups, styles, new Date().toLocaleDateString('pt-BR', {
      weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
    }));
    if (iframeRef.current) {
      const doc = iframeRef.current.contentDocument;
      if (doc) { doc.open(); doc.write(html); doc.close(); }
    }
  }, [styles, groups]);

  const handleChange = (key: keyof TemplateStyles, value: string) => {
    setStyles((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  };

  const handleSave = async () => {
    if (!user) return;
    if (templateId) {
      await supabase.from('templates')
        .update({ content: JSON.stringify(styles), updated_at: new Date().toISOString() })
        .eq('id', templateId);
    } else {
      const { data } = await supabase.from('templates')
        .insert({ name: 'Template Principal', subject: 'Clipping de Noticias', content: JSON.stringify(styles), user_id: user.id })
        .select().maybeSingle();
      if (data) setTemplateId(data.id);
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleReset = () => { setStyles(defaultStyles); setSaved(false); };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Editor de Template</h1>
          <p className="text-slate-500 mt-1 text-sm">
            {loadingArticles ? (
              <span className="flex items-center gap-1.5">
                <RefreshCw size={12} className="animate-spin" /> Carregando notícias reais...
              </span>
            ) : (
              <span className="flex items-center gap-1.5">
                <Newspaper size={12} className="text-sky-500" />
                Preview com <strong className="text-slate-700">{articleCount} notícias reais</strong> em {groups.length} grupos
              </span>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={handleReset}
            className="flex items-center gap-2 px-3 py-2 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-100 transition-colors text-sm">
            <RotateCcw size={15} /> Resetar
          </button>
          <button onClick={handleSave}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all ${saved ? 'bg-emerald-600 text-white' : 'bg-sky-600 text-white hover:bg-sky-500'}`}>
            {saved ? <Check size={15} /> : <Save size={15} />}
            {saved ? 'Salvo!' : 'Salvar'}
          </button>
          <button onClick={() => onNavigate('preview')}
            className="flex items-center gap-2 px-4 py-2 bg-slate-800 text-white rounded-lg hover:bg-slate-700 transition-colors text-sm font-medium">
            <Send size={15} /> Ir para Envio
          </button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-4 space-y-4">
          <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-5 max-h-[calc(100vh-14rem)] overflow-y-auto">
            <h2 className="text-xs font-semibold text-slate-400 mb-4 uppercase tracking-wider">Estilos Visuais</h2>
            <div className="space-y-4">
              {styleFields.map((field) => (
                <div key={field.key}>
                  <label className="block text-xs font-medium text-slate-500 mb-1.5">{field.label}</label>
                  {field.type === 'color' ? (
                    <div className="flex items-center gap-2">
                      <input type="color" value={styles[field.key]}
                        onChange={(e) => handleChange(field.key, e.target.value)}
                        className="w-10 h-10 rounded-lg border border-slate-200 cursor-pointer" />
                      <input type="text" value={styles[field.key]}
                        onChange={(e) => handleChange(field.key, e.target.value)}
                        className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 font-mono" />
                    </div>
                  ) : field.type === 'select' ? (
                    <select value={styles[field.key]} onChange={(e) => handleChange(field.key, e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700">
                      {field.options?.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  ) : (
                    <input type="text" value={styles[field.key]} onChange={(e) => handleChange(field.key, e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700" />
                  )}
                </div>
              ))}
            </div>
          </div>

          {!loadingArticles && groups.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-5">
              <h2 className="text-xs font-semibold text-slate-400 mb-3 uppercase tracking-wider">
                Grupos no Clipping
              </h2>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {groups.map((g) => (
                  <div key={g.theme}
                    className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-slate-50 group">
                    <span className="text-sm text-slate-700 truncate leading-tight">{g.theme}</span>
                    <span className="text-xs text-slate-400 flex-shrink-0 ml-2 bg-slate-100 px-2 py-0.5 rounded-full">
                      {g.articles.length}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="col-span-8 bg-white rounded-xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
            <p className="text-xs text-slate-500 font-medium">Preview com notícias reais do banco</p>
            {!loadingArticles && (
              <span className="text-xs bg-sky-100 text-sky-700 px-2 py-0.5 rounded-full font-medium">
                {articleCount} notícias · {groups.length} grupos
              </span>
            )}
          </div>
          {loadingArticles ? (
            <div className="flex items-center justify-center h-64 gap-3">
              <RefreshCw size={20} className="animate-spin text-sky-500" />
              <span className="text-sm text-slate-500">Carregando notícias...</span>
            </div>
          ) : (
            <iframe ref={iframeRef} title="Preview" className="w-full border-0"
              style={{ height: 'calc(100vh - 13rem)' }} />
          )}
        </div>
      </div>
    </div>
  );
}
