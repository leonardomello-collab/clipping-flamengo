import { useState } from 'react';
import { Plus, Trash2, Clock, X, Power, Info } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { trpc } from '../lib/trpc';

export default function SchedulePage() {
  const { user } = useAuth();
  const userId = user?.id ?? 'demo-user-123';

  const [showForm, setShowForm] = useState(false);
  const [time, setTime] = useState('08:00');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [error, setError] = useState('');

  // tRPC queries
  const schedulesQuery = trpc.schedules.list.useQuery({ userId });
  const groupsQuery = trpc.groups.list.useQuery({ userId });

  const utils = trpc.useUtils();

  // Mutations
  const createMut = trpc.schedules.create.useMutation({
    onSuccess: () => {
      utils.schedules.list.invalidate({ userId });
      setShowForm(false);
      setTime('08:00');
      setSelectedGroupId('');
      setError('');
    },
  });

  const toggleMut = trpc.schedules.toggleActive.useMutation({
    onSuccess: () => {
      utils.schedules.list.invalidate({ userId });
    },
  });

  const deleteMut = trpc.schedules.delete.useMutation({
    onSuccess: () => {
      utils.schedules.list.invalidate({ userId });
    },
  });

  const schedules = schedulesQuery.data ?? [];
  const groups = groupsQuery.data ?? [];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!selectedGroupId) {
      setError('Selecione um grupo. Se nenhum grupo aparece, crie um na aba "Grupos de Email" primeiro.');
      return;
    }

    await createMut.mutateAsync({
      scheduleTime: time,
      groupId: Number(selectedGroupId),
      userId,
    });
  };

  const getGroupName = (groupId: number) => {
    return groups.find((g) => g.id === groupId)?.name ?? `Grupo #${groupId}`;
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Agendamento</h1>
          <p className="text-slate-500 mt-1 text-sm">Configure envios automaticos em horarios definidos</p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 px-4 py-2 bg-sky-600 text-white rounded-lg hover:bg-sky-500 transition-colors text-sm font-medium"
        >
          <Plus size={16} />
          Novo Agendamento
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white rounded-xl border border-sky-200 shadow-sm p-5 mb-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-slate-800 text-sm">Novo Agendamento</h3>
            <button type="button" onClick={() => { setShowForm(false); setError(''); }} className="text-slate-400 hover:text-slate-600">
              <X size={16} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-4 mb-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Horario</label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Grupo</label>
              <select
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
              >
                <option value="">Selecionar...</option>
                {groups.length === 0 && <option disabled>Nenhum grupo criado</option>}
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Template</label>
              <select className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm" disabled>
                <option>Template ativo</option>
              </select>
            </div>
          </div>

          {error && (
            <p className="text-red-500 text-xs mb-3">{error}</p>
          )}

          <button
            type="submit"
            disabled={createMut.isPending}
            className="px-6 py-2 bg-sky-600 text-white rounded-lg hover:bg-sky-500 text-sm font-medium transition-colors disabled:opacity-50"
          >
            {createMut.isPending ? 'Criando...' : 'Criar Agendamento'}
          </button>
        </form>
      )}

      {schedulesQuery.isLoading && (
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-8 text-center">
          <div className="w-6 h-6 border-2 border-sky-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-slate-500">Carregando agendamentos...</p>
        </div>
      )}

      {!schedulesQuery.isLoading && schedules.length === 0 && (
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-8 text-center mb-6">
          <Clock size={32} className="mx-auto text-slate-300 mb-3" />
          <p className="text-sm text-slate-500">Nenhum agendamento configurado</p>
          <p className="text-xs text-slate-400 mt-1">Clique em "Novo Agendamento" para criar um</p>
        </div>
      )}

      <div className="space-y-3 mb-6">
        {schedules.map((schedule) => (
          <div key={schedule.id} className="bg-white rounded-xl border border-slate-100 shadow-sm p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                  schedule.isActive ? 'bg-sky-100' : 'bg-slate-100'
                }`}>
                  <Clock size={18} className={schedule.isActive ? 'text-sky-600' : 'text-slate-400'} />
                </div>
                <div>
                  <p className={`font-semibold text-lg ${schedule.isActive ? 'text-slate-800' : 'text-slate-400'}`}>
                    {schedule.scheduleTime}
                  </p>
                  <p className="text-xs text-slate-500">
                    {getGroupName(schedule.groupId)} &middot; Template padrao
                  </p>
                  {schedule.lastSentDate && (
                    <p className="text-xs text-green-600 mt-0.5">
                      Ultimo envio: {schedule.lastSentDate}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => toggleMut.mutate({ id: schedule.id, isActive: !schedule.isActive })}
                  className={`p-2 rounded-lg transition-colors ${
                    schedule.isActive ? 'bg-sky-100 text-sky-600 hover:bg-sky-200' : 'bg-slate-100 text-slate-400 hover:bg-slate-200'
                  }`}
                  title={schedule.isActive ? 'Desativar' : 'Ativar'}
                >
                  <Power size={16} />
                </button>
                <button
                  onClick={() => deleteMut.mutate({ id: schedule.id, userId })}
                  className="p-2 rounded-lg bg-slate-100 text-slate-400 hover:bg-red-100 hover:text-red-500 transition-colors"
                  title="Excluir"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-sky-50 border border-sky-200 rounded-xl p-5">
        <div className="flex items-start gap-3">
          <Info size={18} className="text-sky-600 mt-0.5 flex-shrink-0" />
          <div>
            <h3 className="font-semibold text-slate-800 text-sm">Sistema de Agendamento Automatico Ativo</h3>
            <p className="text-sky-700 text-xs mt-1 leading-relaxed">
              Os envios sao processados automaticamente todos os dias no horario configurado.
              O sistema verifica os agendamentos a cada minuto e dispara os emails quando o
              horario corresponde ao horario atual do Rio de Janeiro (GMT-3).
            </p>
            <p className="text-sky-600 text-xs mt-2 font-medium">
              Timezone: America/Sao_Paulo (Rio de Janeiro) &bull; Os horarios sao baseados no fuso horario de Brasilia.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
