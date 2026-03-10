import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { useAppAuth } from "@/contexts/AppAuthContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  Brain,
  Pencil,
  Check,
  X,
  Clock,
  Cpu,
  BarChart2,
  AlertCircle,
  Filter,
  Tag,
  FileText,
} from "lucide-react";

type PromptKey = "classification" | "summaries" | "filter";

interface PromptData {
  key: PromptKey;
  promptText: string;
  model: string;
  updatedAt: Date | null;
  avgDailyTokens: number | null;
  hasEnoughData: boolean;
}

const PROMPT_META: Record<PromptKey, { label: string; description: string; icon: React.ReactNode }> = {
  classification: {
    label: "Classificação",
    description: "Prompt usado para classificar as notícias em temas. Aplicado a cada ciclo de sincronização com o BigQuery.",
    icon: <Tag className="w-5 h-5" />,
  },
  summaries: {
    label: "Resumos",
    description: "Prompt usado para gerar o resumo narrativo de cada tema no clipping. Aplicado após a classificação.",
    icon: <FileText className="w-5 h-5" />,
  },
  filter: {
    label: "Filtro",
    description: "Prompt usado para separar notícias relevantes das irrelevantes antes da classificação. Por padrão, todas as notícias são consideradas relevantes.",
    icon: <Filter className="w-5 h-5" />,
  },
};

function formatDate(date: Date | null): string {
  if (!date) return "Nunca atualizado";
  const d = new Date(date);
  if (d.getFullYear() === 1970) return "Usando prompt padrão";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function PromptCard({
  data,
  onSave,
  isSaving,
}: {
  data: PromptData;
  onSave: (key: PromptKey, text: string) => Promise<void>;
  isSaving: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(data.promptText);
  const meta = PROMPT_META[data.key];

  useEffect(() => {
    setEditText(data.promptText);
  }, [data.promptText]);

  const handleApply = async () => {
    await onSave(data.key, editText);
    setIsEditing(false);
  };

  const handleCancel = () => {
    setEditText(data.promptText);
    setIsEditing(false);
  };

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-6 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-blue-500/20 text-blue-400">
            {meta.icon}
          </div>
          <div>
            <h3 className="font-semibold text-lg text-white">{meta.label}</h3>
            <p className="text-sm text-slate-300">{meta.description}</p>
          </div>
        </div>
        <div className="flex gap-2 shrink-0">
          {isEditing ? (
            <>
              <Button
                size="sm"
                onClick={handleApply}
                disabled={isSaving || editText.trim() === ""}
                className="gap-1.5 bg-blue-600 hover:bg-blue-700 text-white border-0"
              >
                <Check className="w-4 h-4" />
                Aplicar
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={handleCancel}
                disabled={isSaving}
                className="gap-1.5 border-white/20 text-white hover:bg-white/10 bg-transparent"
              >
                <X className="w-4 h-4" />
                Cancelar
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsEditing(true)}
              className="gap-1.5 border-white/20 text-white hover:bg-white/10 bg-transparent"
            >
              <Pencil className="w-4 h-4" />
              Editar
            </Button>
          )}
        </div>
      </div>

      {/* Prompt Text */}
      {isEditing ? (
        <textarea
          value={editText}
          onChange={(e) => setEditText(e.target.value)}
          className="w-full min-h-[200px] font-mono text-sm resize-y rounded-lg p-4 bg-slate-950 text-slate-100 border border-slate-600 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 leading-relaxed"
          placeholder="Digite o prompt..."
        />
      ) : (
        <div className="rounded-lg bg-slate-950 border border-slate-700 p-4">
          <pre className="text-sm text-slate-100 whitespace-pre-wrap font-mono leading-relaxed">
            {data.promptText}
          </pre>
        </div>
      )}

      <div className="border-t border-white/10" />

      {/* Metadata */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Last Updated */}
        <div className="flex items-start gap-2">
          <Clock className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs text-slate-400 font-medium uppercase tracking-wide">
              Última atualização
            </p>
            <p className="text-sm text-white mt-0.5">
              {formatDate(data.updatedAt)}
            </p>
          </div>
        </div>

        {/* Model */}
        <div className="flex items-start gap-2">
          <Cpu className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs text-slate-400 font-medium uppercase tracking-wide">
              Modelo
            </p>
            <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-slate-700 text-slate-100 font-mono text-xs">
              {data.model}
            </span>
          </div>
        </div>

        {/* Token Usage */}
        <div className="flex items-start gap-2">
          <BarChart2 className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs text-slate-400 font-medium uppercase tracking-wide">
              Média diária de tokens (3 dias)
            </p>
            {data.hasEnoughData && data.avgDailyTokens !== null ? (
              <p className="text-sm text-white mt-0.5 font-medium">
                {data.avgDailyTokens.toLocaleString("pt-BR")} tokens/dia
              </p>
            ) : (
              <div className="flex items-center gap-1.5 mt-0.5">
                <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                <p className="text-xs text-amber-300">
                  Dados insuficientes (menos de 3 dias)
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function IntelligencePage() {
  const { user } = useAppAuth();
  const [savingKey, setSavingKey] = useState<PromptKey | null>(null);

  const { data: prompts, isLoading, refetch } = trpc.intelligence.getPrompts.useQuery(undefined, {
    enabled: user?.role === "administrador",
    staleTime: 60_000,
  });

  const savePromptMut = trpc.intelligence.savePrompt.useMutation({
    onSuccess: () => {
      refetch();
    },
  });

  if (user?.role !== "administrador") {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <AlertCircle className="w-10 h-10 text-amber-400" />
        <p className="text-lg font-medium text-white">Acesso restrito</p>
        <p className="text-sm text-slate-300">Esta página é exclusiva para administradores.</p>
      </div>
    );
  }

  const handleSave = async (key: PromptKey, text: string) => {
    setSavingKey(key);
    try {
      await savePromptMut.mutateAsync({
        key,
        promptText: text,
        userId: user?.id,
      });
      toast.success("Prompt atualizado com sucesso. Será aplicado na próxima sincronização.");
    } catch (err: any) {
      toast.error(`Erro ao salvar prompt: ${err.message}`);
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Page Header */}
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-xl bg-blue-500/20 text-blue-400">
          <Brain className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-white">Inteligência</h1>
          <p className="text-sm text-slate-300">
            Gerencie os prompts de IA usados no pipeline de processamento de notícias.
            As alterações são aplicadas na próxima sincronização com o BigQuery.
          </p>
        </div>
      </div>

      {/* Prompt Cards */}
      {isLoading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-xl border border-white/10 bg-white/5 p-6 space-y-4">
              <div className="flex items-center gap-3">
                <Skeleton className="w-9 h-9 rounded-lg" />
                <div className="space-y-1.5">
                  <Skeleton className="h-5 w-32" />
                  <Skeleton className="h-4 w-64" />
                </div>
              </div>
              <Skeleton className="h-40 w-full rounded-lg" />
              <div className="grid grid-cols-3 gap-4">
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {(prompts ?? []).map((p) => (
            <PromptCard
              key={p.key}
              data={{
                ...p,
                key: p.key as PromptKey,
                updatedAt: p.updatedAt ? new Date(p.updatedAt) : null,
              }}
              onSave={handleSave}
              isSaving={savingKey === p.key}
            />
          ))}
        </div>
      )}
    </div>
  );
}
