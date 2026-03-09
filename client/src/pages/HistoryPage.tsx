import { useState } from 'react';
import {
  Clock, Send, CheckCircle, XCircle, AlertCircle,
  ChevronDown, ChevronUp, Users, CalendarClock, Mail,
} from 'lucide-react';
import { useAppAuth } from '../contexts/AppAuthContext';
import { trpc } from '../lib/trpc';

export default function HistoryPage() {
  const { user, loading: authLoading } = useAppAuth();
  const userId = user?.id;

  const [expandedId, setExpandedId] = useState<number | null>(null);

  const historyQuery = trpc.history.list.useQuery(
    { userId: String(userId) },
    { enabled: !authLoading && userId !== undefined, staleTime: 30_000 }
  );
  const history = historyQuery.data ?? [];

  const statusConfig = (status: string) => {
    switch (status) {
      case 'success':
        return { icon: CheckCircle, color: 'text-emerald-600 bg-emerald-50', label: 'Sucesso' };
      case 'partial':
        return { icon: AlertCircle, color: 'text-amber-600 bg-amber-50', label: 'Parcial' };
      case 'failed':
        return { icon: XCircle, color: 'text-red-600 bg-red-50', label: 'Falhou' };
      default:
        return { icon: Clock, color: 'text-slate-500 bg-slate-50', label: status };
    }
  };

  const sendTypeLabel = (type: string) => {
    switch (type) {
      case 'scheduled': return 'Agendado';
      case 'manual': return 'Manual';
      case 'test': return 'Teste';
      default: return type;
    }
  };

  const sendTypeIcon = (type: string) => {
    switch (type) {
      case 'scheduled': return <CalendarClock size={12} className="text-sky-500" />;
      case 'manual': return <Mail size={12} className="text-violet-500" />;
      case 'test': return <Send size={12} className="text-teal-500" />;
      default: return <Clock size={12} className="text-slate-400" />;
    }
  };

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-800">Historico de Envios</h1>
        <p className="text-slate-500 mt-1 text-sm">Registro de todos os envios de clipping realizados</p>
      </div>

      {historyQuery.isLoading && (
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-8 text-center">
          <div className="w-6 h-6 border-2 border-sky-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-slate-500">Carregando historico...</p>
        </div>
      )}

      {!historyQuery.isLoading && history.length === 0 && (
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-12 text-center">
          <Send size={40} className="mx-auto text-slate-200 mb-3" />
          <p className="text-slate-400 text-sm">Nenhum envio realizado ainda</p>
          <p className="text-slate-400 text-xs mt-1">Os envios manuais e agendados aparecerao aqui</p>
        </div>
      )}

      <div className="space-y-3">
        {history.map((entry) => {
          const cfg = statusConfig(entry.status);
          const Icon = cfg.icon;
          const isExpanded = expandedId === entry.id;
          const details = (entry.details as any[]) ?? [];

          return (
            <div key={entry.id} className="bg-white rounded-xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="px-5 py-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${cfg.color}`}>
                      <Icon size={16} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{entry.subject}</p>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <span className="text-xs text-slate-400">
                          {new Date(entry.sentAt).toLocaleString('pt-BR')}
                        </span>
                        <span className="text-xs text-slate-300">&bull;</span>
                        <span className="flex items-center gap-1 text-xs text-slate-500">
                          {sendTypeIcon(entry.sendType)}
                          {sendTypeLabel(entry.sendType)}
                        </span>
                        {entry.groupName && (
                          <>
                            <span className="text-xs text-slate-300">&bull;</span>
                            <span className="flex items-center gap-1 text-xs text-slate-500">
                              <Users size={10} className="text-slate-400" />
                              {entry.groupName}
                            </span>
                          </>
                        )}
                        <span className="text-xs text-slate-300">&bull;</span>
                        <span className="text-xs text-slate-500">
                          {entry.successCount}/{entry.recipientCount} enviados
                        </span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cfg.color}`}>
                          {cfg.label}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                    className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 transition-colors px-2 py-1 rounded-lg hover:bg-slate-50"
                  >
                    {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    Detalhes
                  </button>
                </div>
              </div>

              {isExpanded && details.length > 0 && (
                <div className="border-t border-slate-100 bg-slate-50/30 px-5 py-3">
                  <p className="text-xs font-medium text-slate-500 mb-2">Destinatarios</p>
                  <div className="space-y-1.5">
                    {details.map((d: any, i: number) => (
                      <div key={i} className="flex items-center gap-3 py-1.5 px-3 rounded-lg bg-white border border-slate-100">
                        {d.status === 'success' ? (
                          <CheckCircle size={13} className="text-emerald-500" />
                        ) : (
                          <XCircle size={13} className="text-red-500" />
                        )}
                        <span className="text-xs text-slate-600 flex-1">{d.email}</span>
                        {d.error && (
                          <span className="text-xs text-red-400 truncate max-w-48">{d.error}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {isExpanded && details.length === 0 && (
                <div className="border-t border-slate-100 bg-slate-50/30 px-5 py-4 text-center">
                  <p className="text-xs text-slate-400">Sem detalhes disponiveis para este envio</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
