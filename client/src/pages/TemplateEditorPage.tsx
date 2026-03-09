import { useEffect, useState, useRef, useCallback } from 'react';
import {
  Save, RotateCcw, Check, Send, RefreshCw, Newspaper,
  Upload, X, ImageIcon, Loader2,
} from 'lucide-react';
import { trpc } from '../lib/trpc';
import type { TemplateStyles, ThemeGroup, NewsArticle, Page } from '../types';
import { defaultStyles } from '../utils/defaultTemplate';
import { renderClippingHTML } from '../utils/renderClipping';

const LOW_PRIORITY_THEMES = ['Outros Assuntos', 'Outros Destaques'];

function formatPublishedAt(val: string): string {
  if (!val) return val;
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
  const seenIds = new Set<string>();
  const unique = articles.filter(a => {
    if (seenIds.has(a.id)) return false;
    seenIds.add(a.id);
    return true;
  });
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
    summary: arts.length > 1 ? `${arts.length} matérias sobre este assunto.` : arts[0].source,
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
  const [styles, setStyles] = useState<TemplateStyles>(defaultStyles);
  const [saved, setSaved] = useState(false);
  const [groups, setGroups] = useState<ThemeGroup[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imagePreview, setImagePreview] = useState<string>('');
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const newsQuery = trpc.news.list.useQuery(undefined, { staleTime: 5 * 60 * 1000 });
  const stylesQuery = trpc.template.getStyles.useQuery(undefined, { staleTime: 60 * 1000 });
  const saveStylesMut = trpc.template.saveStyles.useMutation({
    onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 2000); },
  });
  const uploadImageMut = trpc.template.uploadHeaderImage.useMutation({
    onSuccess: (data) => {
      handleChange('headerImageUrl', data.url);
      setUploadingImage(false);
    },
    onError: () => setUploadingImage(false),
  });

  useEffect(() => {
    if (stylesQuery.data) {
      setStyles({ ...defaultStyles, ...stylesQuery.data } as TemplateStyles);
      const savedUrl = (stylesQuery.data as Record<string, string>)['headerImageUrl'];
      if (savedUrl) setImagePreview(savedUrl);
    }
  }, [stylesQuery.data]);

  useEffect(() => {
    if (newsQuery.data) setGroups(buildGroups(newsQuery.data as NewsArticle[]));
  }, [newsQuery.data]);

  useEffect(() => {
    const now = new Date();
    const dateStr = now.toLocaleDateString('pt-BR', {
      weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
    });
    const timeStr = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const html = renderClippingHTML(groups, styles, `${dateStr} — ${timeStr}`);
    if (iframeRef.current) {
      const doc = iframeRef.current.contentDocument;
      if (doc) { doc.open(); doc.write(html); doc.close(); }
    }
  }, [styles, groups]);

  const handleChange = (key: keyof TemplateStyles, value: string) => {
    setStyles((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  };

  const handleSave = () => {
    saveStylesMut.mutate(styles as unknown as Record<string, string>);
  };

  const handleReset = () => {
    setStyles(defaultStyles);
    setImagePreview('');
    setSaved(false);
  };

  const handleFileSelect = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const base64 = e.target?.result as string;
      setImagePreview(base64);
      setUploadingImage(true);
      uploadImageMut.mutate({ base64, mimeType: file.type });
    };
    reader.readAsDataURL(file);
  }, [uploadImageMut]);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFileSelect(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileSelect(file);
  };

  const handleRemoveImage = () => {
    setImagePreview('');
    handleChange('headerImageUrl', '');
  };

  const loadingArticles = newsQuery.isLoading;
  const articleCount = newsQuery.data?.length ?? 0;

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
            disabled={saveStylesMut.isPending}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all ${saved ? 'bg-emerald-600 text-white' : 'bg-sky-600 text-white hover:bg-sky-500'}`}>
            {saved ? <Check size={15} /> : <Save size={15} />}
            {saved ? 'Salvo!' : saveStylesMut.isPending ? 'Salvando...' : 'Salvar'}
          </button>
          <button onClick={() => onNavigate('preview')}
            className="flex items-center gap-2 px-4 py-2 bg-slate-800 text-white rounded-lg hover:bg-slate-700 transition-colors text-sm font-medium">
            <Send size={15} /> Ir para Envio
          </button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6">
        {/* ── Painel de controles ── */}
        <div className="col-span-4 space-y-4">

          {/* Cabeçalho: upload de imagem 21:9 */}
          <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-5">
            <h2 className="text-xs font-semibold text-slate-400 mb-3 uppercase tracking-wider">
              Imagem do Cabeçalho (21:9)
            </h2>

            {/* Área de drop / preview */}
            {imagePreview ? (
              <div className="relative rounded-lg overflow-hidden" style={{ aspectRatio: '21/9' }}>
                <img
                  src={imagePreview}
                  alt="Cabeçalho"
                  className="w-full h-full object-cover"
                />
                {uploadingImage && (
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                    <Loader2 size={24} className="animate-spin text-white" />
                    <span className="ml-2 text-white text-sm">Enviando...</span>
                  </div>
                )}
                {!uploadingImage && (
                  <div className="absolute top-2 right-2 flex gap-1.5">
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="p-1.5 bg-white/90 hover:bg-white rounded-lg shadow text-slate-600 hover:text-slate-900 transition-colors"
                      title="Trocar imagem"
                    >
                      <Upload size={14} />
                    </button>
                    <button
                      onClick={handleRemoveImage}
                      className="p-1.5 bg-white/90 hover:bg-white rounded-lg shadow text-red-500 hover:text-red-700 transition-colors"
                      title="Remover imagem"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div
                className="border-2 border-dashed border-slate-200 rounded-lg flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-sky-400 hover:bg-sky-50/50 transition-all"
                style={{ aspectRatio: '21/9' }}
                onClick={() => fileInputRef.current?.click()}
                onDrop={handleDrop}
                onDragOver={(e) => e.preventDefault()}
              >
                <ImageIcon size={28} className="text-slate-300" />
                <p className="text-xs text-slate-400 text-center px-4">
                  Clique ou arraste uma imagem aqui<br />
                  <span className="text-slate-300">Proporção 21:9 recomendada</span>
                </p>
                <button
                  onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-sky-600 text-white text-xs rounded-lg hover:bg-sky-500 transition-colors mt-1"
                >
                  <Upload size={12} /> Selecionar imagem
                </button>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileInputChange}
            />

            <p className="text-slate-400 text-xs mt-2">
              A imagem será exibida no topo do email. Abaixo dela, a data e hora de envio aparecem em fundo branco automaticamente.
            </p>
          </div>

          {/* Estilos visuais do corpo */}
          <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-5 max-h-[calc(100vh-28rem)] overflow-y-auto">
            <h2 className="text-xs font-semibold text-slate-400 mb-4 uppercase tracking-wider">Estilos do Corpo</h2>
            <div className="space-y-4">
              {styleFields.map((field) => (
                <div key={field.key}>
                  <label className="block text-xs font-medium text-slate-500 mb-1.5">{field.label}</label>
                  {field.type === 'color' ? (
                    <div className="flex items-center gap-2">
                      <input type="color" value={styles[field.key] as string ?? '#000000'}
                        onChange={(e) => handleChange(field.key, e.target.value)}
                        className="w-10 h-10 rounded-lg border border-slate-200 cursor-pointer" />
                      <input type="text" value={styles[field.key] as string ?? ''}
                        onChange={(e) => handleChange(field.key, e.target.value)}
                        className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 font-mono" />
                    </div>
                  ) : field.type === 'select' ? (
                    <select value={styles[field.key] as string ?? ''} onChange={(e) => handleChange(field.key, e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700">
                      {field.options?.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  ) : (
                    <input type="text" value={styles[field.key] as string ?? ''} onChange={(e) => handleChange(field.key, e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700" />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Grupos no clipping */}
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

        {/* ── Preview iframe ── */}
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
