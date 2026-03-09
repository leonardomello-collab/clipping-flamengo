import { useState, useRef, useEffect } from 'react';
import { Plus, Trash2, Clock, X, Power, Info, Calendar, Users, ChevronDown, Check } from 'lucide-react';
import { useAppAuth } from '../contexts/AppAuthContext';
import { trpc } from '../lib/trpc';

const DAYS = [
  { label: 'Dom', value: 0 },
  { label: 'Seg', value: 1 },
  { label: 'Ter', value: 2 },
  { label: 'Qua', value: 3 },
  { label: 'Qui', value: 4 },
  { label: 'Sex', value: 5 },
  { label: 'Sáb', value: 6 },
];

const WEEKDAYS = [1, 2, 3, 4, 5];
const EVERYDAY = [0, 1, 2, 3, 4, 5, 6];

function formatDays(days: number[] | null | undefined): string {
  if (!days || days.length === 0) return 'Todos os dias';
  if (days.length === 7) return 'Todos os dias';
  if (days.length === 5 && WEEKDAYS.every(d => days.includes(d)) && !days.includes(0) && !days.includes(6)) return 'Dias úteis (Seg–Sex)';
  if (days.length === 2 && days.includes(0) && days.includes(6)) return 'Fins de semana';
  const sorted = [...days].sort((a, b) => a - b);
  return sorted.map(d => DAYS.find(x => x.value === d)?.label ?? d).join(', ');
}

// ─── Multi-select dropdown component ────────────────────────────────

interface Group { id: number; name: string }

function MultiGroupSelect({
  groups,
  selectedIds,
  onChange,
}: {
  groups: Group[];
  selectedIds: number[];
  onChange: (ids: number[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function toggle(id: number) {
    onChange(selectedIds.includes(id) ? selectedIds.filter(x => x !== id) : [...selectedIds, id]);
  }

  const label = selectedIds.length === 0
    ? 'Selecione os grupos...'
    : selectedIds.length === 1
      ? groups.find(g => g.id === selectedIds[0])?.name ?? 'Grupo selecionado'
      : `${selectedIds.length} grupos selecionados`;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-sm transition-colors ${
          open ? 'border-sky-400 bg-white' : 'border-slate-200 bg-slate-50 hover:border-sky-300'
        } ${selectedIds.length === 0 ? 'text-slate-400' : 'text-slate-700'}`}
      >
        <span className="truncate">{label}</span>
        <ChevronDown size={15} className={`flex-shrink-0 ml-2 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
          {groups.length === 0 ? (
            <div className="px-3 py-3 text-xs text-slate-400 italic">Nenhum grupo criado.</div>
          ) : (
            <div className="max-h-52 overflow-y-auto">
              {groups.map(g => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => toggle(g.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-left transition-colors hover:bg-sky-50 ${
                    selectedIds.includes(g.id) ? 'bg-sky-50 text-sky-800' : 'text-slate-700'
                  }`}
                >
                  <span className={`w-4 h-4 rounded flex items-center justify-center flex-shrink-0 border transition-colors ${
                    selectedIds.includes(g.id) ? 'bg-sky-600 border-sky-600' : 'border-slate-300'
                  }`}>
                    {selectedIds.includes(g.id) && <Check size={10} className="text-white" />}
                  </span>
                  <span className="font-medium">{g.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────

export default function SchedulePage() {
  const { user, loading: authLoading } = useAppAuth();
  const userId = user?.id;

  const [showForm, setShowForm] = useState(false);

  // Form state — horário vazio por padrão
  const [selectedDays, setSelectedDays] = useState<number[]>(WEEKDAYS);
  const [times, setTimes] = useState<string[]>([]);
  const [newTime, setNewTime] = useState('08:00');
  const [selectedGroupIds, setSelectedGroupIds] = useState<number[]>([]);
  const [error, setError] = useState('');

  // tRPC queries — only fire after auth resolves
  const schedulesQuery = trpc.schedules.list.useQuery(
    { userId: String(userId) },
    { enabled: !authLoading && userId !== undefined, staleTime: 30_000 }
  );
  const groupsQuery = trpc.groups.list.useQuery(
    { userId: String(userId) },
    { enabled: !authLoading && userId !== undefined, staleTime: 30_000 }
  );

  const utils = trpc.useUtils();

  const createMut = trpc.schedules.create.useMutation({
    onSuccess: () => {
      utils.schedules.list.invalidate({ userId: String(userId) });
      resetForm();
    },
  });

  const toggleMut = trpc.schedules.toggleActive.useMutation({
     onSuccess: () => utils.schedules.list.invalidate({ userId: String(userId) }),
  });
  const deleteMut = trpc.schedules.delete.useMutation({
    onSuccess: () => utils.schedules.list.invalidate({ userId: String(userId) }),
  });

  const schedules = schedulesQuery.data ?? [];
  const groups = groupsQuery.data ?? [];

  function resetForm() {
    setShowForm(false);
    setSelectedDays(WEEKDAYS);
    setTimes([]);
    setNewTime('08:00');
    setSelectedGroupIds([]);
    setError('');
  }

  function toggleDay(day: number) {
    setSelectedDays(prev =>
      prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day]
    );
  }

  function addTime() {
    if (newTime && !times.includes(newTime)) {
      setTimes(prev => [...prev, newTime].sort());
    }
  }

  function removeTime(t: string) {
    setTimes(prev => prev.filter(x => x !== t));
  }

  function setPresetDays(preset: 'all' | 'weekdays' | 'weekend') {
    if (preset === 'all') setSelectedDays(EVERYDAY);
    else if (preset === 'weekdays') setSelectedDays(WEEKDAYS);
    else setSelectedDays([0, 6]);
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (selectedGroupIds.length === 0) {
      setError('Selecione pelo menos um grupo. Se nenhum grupo aparece, crie um na aba "Grupos de Email" primeiro.');
      return;
    }
    if (times.length === 0) {
      setError('Adicione pelo menos um horário.');
      return;
    }
    if (selectedDays.length === 0) {
      setError('Selecione pelo menos um dia da semana.');
      return;
    }

    await createMut.mutateAsync({
      scheduleTime: times[0],
      scheduleTimes: times,
      daysOfWeek: selectedDays.length === 7 ? [] : selectedDays,
      groupId: selectedGroupIds[0],
      groupIds: selectedGroupIds,
       userId: String(userId),
    });
  };
  const getGroupName = (groupId: number) =>
    groups.find(g => g.id === groupId)?.name ?? `Grupo #${groupId}`;

  const getGroupNames = (schedule: any): string => {
    const ids: number[] = Array.isArray(schedule.groupIds) && schedule.groupIds.length > 0
      ? schedule.groupIds
      : [schedule.groupId];
    return ids.map(id => getGroupName(id)).join(', ');
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Agendamento</h1>
          <p className="text-slate-500 mt-1 text-sm">Configure envios automáticos por dias da semana e horários</p>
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
        <form onSubmit={handleCreate} className="bg-white rounded-xl border border-sky-200 shadow-sm p-6 mb-6 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-800">Novo Agendamento</h3>
            <button type="button" onClick={resetForm} className="text-slate-400 hover:text-slate-600">
              <X size={16} />
            </button>
          </div>

          {/* Days of week */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide flex items-center gap-1.5">
                <Calendar size={13} /> Dias da semana
              </label>
              <div className="flex gap-1.5">
                {(['all', 'weekdays', 'weekend'] as const).map(p => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPresetDays(p)}
                    className="text-xs px-2 py-0.5 rounded-full border border-slate-200 text-slate-500 hover:border-sky-400 hover:text-sky-600 transition-colors"
                  >
                    {p === 'all' ? 'Todos' : p === 'weekdays' ? 'Úteis' : 'Fim de semana'}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              {DAYS.map(d => (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => toggleDay(d.value)}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                    selectedDays.includes(d.value)
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-slate-50 text-slate-500 border-slate-200 hover:border-sky-300'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
            {selectedDays.length === 0 && (
              <p className="text-xs text-amber-600 mt-1">Selecione pelo menos um dia.</p>
            )}
          </div>

          {/* Times */}
          <div>
            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide flex items-center gap-1.5 mb-2">
              <Clock size={13} /> Horários de envio
            </label>
            {times.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {times.map(t => (
                  <span key={t} className="flex items-center gap-1 px-2.5 py-1 bg-sky-50 border border-sky-200 rounded-full text-sky-700 text-sm font-medium">
                    {t}
                    <button type="button" onClick={() => removeTime(t)} className="text-sky-400 hover:text-red-500 ml-0.5">
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                type="time"
                value={newTime}
                onChange={e => setNewTime(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
              />
              <button
                type="button"
                onClick={addTime}
                className="px-3 py-2 bg-slate-100 text-slate-600 rounded-lg hover:bg-sky-100 hover:text-sky-700 text-sm font-medium transition-colors flex items-center gap-1"
              >
                <Plus size={14} /> Adicionar horário
              </button>
            </div>
            {times.length === 0 && (
              <p className="text-xs text-slate-400 mt-1">Nenhum horário adicionado ainda.</p>
            )}
          </div>

          {/* Groups — dropdown multi-select */}
          <div>
            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide flex items-center gap-1.5 mb-2">
              <Users size={13} /> Grupos de destinatários
            </label>
            <MultiGroupSelect
              groups={groups}
              selectedIds={selectedGroupIds}
              onChange={setSelectedGroupIds}
            />
            {selectedGroupIds.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {selectedGroupIds.map(id => (
                  <span key={id} className="flex items-center gap-1 px-2 py-0.5 bg-sky-50 border border-sky-200 rounded-full text-sky-700 text-xs font-medium">
                    {getGroupName(id)}
                    <button type="button" onClick={() => setSelectedGroupIds(prev => prev.filter(x => x !== id))} className="text-sky-400 hover:text-red-500">
                      <X size={10} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {error && <p className="text-red-500 text-xs">{error}</p>}

          <button
            type="submit"
            disabled={createMut.isPending || selectedDays.length === 0 || times.length === 0 || selectedGroupIds.length === 0}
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
        {schedules.map(schedule => {
          const scheduleTimes = Array.isArray((schedule as any).scheduleTimes) && (schedule as any).scheduleTimes.length > 0
            ? (schedule as any).scheduleTimes as string[]
            : [schedule.scheduleTime];
          const daysOfWeek = (schedule as any).daysOfWeek as number[] | null;

          return (
            <div key={schedule.id} className="bg-white rounded-xl border border-slate-100 shadow-sm p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0">
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${
                    schedule.isActive ? 'bg-sky-100' : 'bg-slate-100'
                  }`}>
                    <Clock size={18} className={schedule.isActive ? 'text-sky-600' : 'text-slate-400'} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap gap-1.5 mb-1">
                      {scheduleTimes.map(t => (
                        <span key={t} className={`text-sm font-bold px-2 py-0.5 rounded-full ${
                          schedule.isActive ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-400'
                        }`}>{t}</span>
                      ))}
                    </div>
                    <p className="text-xs text-slate-500 flex items-center gap-1">
                      <Calendar size={11} />
                      {formatDays(daysOfWeek)}
                    </p>
                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                      <Users size={11} />
                      {getGroupNames(schedule)}
                    </p>
                    {schedule.lastSentDate && (
                      <p className="text-xs text-green-600 mt-0.5">
                        Último envio: {schedule.lastSentDate}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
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
                    onClick={() => deleteMut.mutate({ id: schedule.id, userId: String(userId) })}
                    className="p-2 rounded-lg bg-slate-100 text-slate-400 hover:bg-red-100 hover:text-red-500 transition-colors"
                    title="Excluir"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-sky-50 border border-sky-200 rounded-xl p-5">
        <div className="flex items-start gap-3">
          <Info size={18} className="text-sky-600 mt-0.5 flex-shrink-0" />
          <div>
            <h3 className="font-semibold text-slate-800 text-sm">Sistema de Agendamento Automático Ativo</h3>
            <p className="text-sky-700 text-xs mt-1 leading-relaxed">
              Os envios são processados automaticamente nos dias e horários configurados.
              O sistema verifica os agendamentos a cada minuto e dispara os emails quando o
              horário e o dia da semana correspondem ao configurado.
            </p>
            <p className="text-sky-600 text-xs mt-2 font-medium">
              Timezone: America/Sao_Paulo (Rio de Janeiro) &bull; Horários baseados no fuso de Brasília.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
