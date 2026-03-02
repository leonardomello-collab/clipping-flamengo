import { useEffect, useState, useCallback } from 'react';
import { Plus, Trash2, Clock, ToggleLeft, ToggleRight, X, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import type { EmailGroup, ClippingTemplate } from '../types';

interface LocalSchedule {
  id: string;
  schedule_time: string; // HH:mm format
  group_id: string;
  template_id: string | null;
  is_active: boolean;
  last_sent_at: string | null;
  user_id: string;
  created_at: string;
}

const STORAGE_KEY = 'clipping_schedules';
const GROUPS_KEY = 'clipping_email_groups';
const TEMPLATES_KEY = 'clipping_templates';

function loadSchedulesFromStorage(): LocalSchedule[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveSchedulesToStorage(schedules: LocalSchedule[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(schedules));
  } catch {
    // ignore storage errors
  }
}

export default function SchedulePage() {
  const { user } = useAuth();
  const [schedules, setSchedules] = useState<LocalSchedule[]>([]);
  const [groups, setGroups] = useState<EmailGroup[]>([]);
  const [templates, setTemplates] = useState<ClippingTemplate[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [newTime, setNewTime] = useState('08:00');
  const [newGroupId, setNewGroupId] = useState('');
  const [newTemplateId, setNewTemplateId] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Load from localStorage every time the component mounts
  useEffect(() => {
    if (!user) return;

    // Load schedules from localStorage (instant)
    const localSchedules = loadSchedulesFromStorage();
    setSchedules(localSchedules);

    // Load groups and templates from localStorage
    try {
      const rawGroups = localStorage.getItem(GROUPS_KEY);
      if (rawGroups) setGroups(JSON.parse(rawGroups));
    } catch { /* ignore */ }
    try {
      const rawTemplates = localStorage.getItem(TEMPLATES_KEY);
      if (rawTemplates) setTemplates(JSON.parse(rawTemplates));
    } catch { /* ignore */ }

    // Try loading from Supabase (non-blocking, only updates if data exists)
    async function loadFromSupabase() {
      try {
        const [s, g, t] = await Promise.all([
          supabase.from('schedules').select('*').eq('user_id', user!.id),
          supabase.from('email_groups').select('*').eq('user_id', user!.id),
          supabase.from('templates').select('*').eq('user_id', user!.id),
        ]);

        if (s.data && s.data.length > 0) {
          const mapped: LocalSchedule[] = s.data.map((item: any) => ({
            id: item.id,
            schedule_time: item.schedule_time || item.scheduled_for?.slice(11, 16) || '08:00',
            group_id: item.group_id,
            template_id: item.template_id,
            is_active: item.is_active ?? item.status === 'pending',
            last_sent_at: item.last_sent_at,
            user_id: item.user_id,
            created_at: item.created_at,
          }));
          setSchedules(mapped);
          saveSchedulesToStorage(mapped);
        }

        if (g.data && g.data.length > 0) setGroups(g.data);
        if (t.data && t.data.length > 0) setTemplates(t.data);
      } catch (err) {
        console.warn('Could not load from Supabase:', err);
      }
    }

    loadFromSupabase();
  }, [user]);

  // Persist schedules to localStorage whenever they change
  const updateSchedules = useCallback((updater: (prev: LocalSchedule[]) => LocalSchedule[]) => {
    setSchedules((prev) => {
      const next = updater(prev);
      saveSchedulesToStorage(next);
      return next;
    });
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);

    // Validate: if no groups exist, show helpful message
    if (!newGroupId) {
      setError('Selecione um grupo. Se nenhum grupo aparece, crie um na aba "Grupos de Email" primeiro.');
      return;
    }

    const newSchedule: LocalSchedule = {
      id: crypto.randomUUID(),
      schedule_time: newTime,
      group_id: newGroupId,
      template_id: newTemplateId || null,
      is_active: true,
      last_sent_at: null,
      user_id: user.id,
      created_at: new Date().toISOString(),
    };

    // Add locally first (optimistic)
    updateSchedules((prev) =>
      [...prev, newSchedule].sort((a, b) => a.schedule_time.localeCompare(b.schedule_time))
    );

    // Try to persist to Supabase (non-blocking)
    try {
      await supabase.from('schedules').insert({
        id: newSchedule.id,
        schedule_time: newTime,
        group_id: newGroupId,
        template_id: newTemplateId || null,
        is_active: true,
        user_id: user.id,
      });
    } catch (err) {
      console.warn('Could not save schedule to Supabase:', err);
    }

    setShowNew(false);
    setNewTime('08:00');
    setNewGroupId('');
    setNewTemplateId('');
  };

  const toggleActive = async (id: string, current: boolean) => {
    const newActive = !current;
    updateSchedules((prev) =>
      prev.map((s) => (s.id === id ? { ...s, is_active: newActive } : s))
    );

    try {
      await supabase.from('schedules').update({ is_active: newActive }).eq('id', id);
    } catch {
      // ignore
    }
  };

  const handleDelete = async (id: string) => {
    updateSchedules((prev) => prev.filter((s) => s.id !== id));

    try {
      await supabase.from('schedules').delete().eq('id', id);
    } catch {
      // ignore
    }
  };

  const groupName = (id: string) => groups.find((g) => g.id === id)?.name ?? 'Grupo';
  const templateName = (id: string | null) =>
    id ? templates.find((t) => t.id === id)?.name ?? 'Template' : 'Template padrao';

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Agendamento</h1>
          <p className="text-slate-500 mt-1 text-sm">Configure envios automaticos em horarios definidos</p>
        </div>
        <button
          onClick={() => { setShowNew(true); setError(null); }}
          className="flex items-center gap-2 px-4 py-2 bg-sky-600 text-white rounded-lg hover:bg-sky-500 transition-colors text-sm font-medium"
        >
          <Plus size={16} />
          Novo Agendamento
        </button>
      </div>

      {error && (
        <div className="mb-4 p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-700 flex items-start gap-2">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {showNew && (
        <form onSubmit={handleCreate} className="bg-white rounded-xl border border-sky-200 shadow-sm p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-slate-800">Novo Agendamento</h3>
            <button type="button" onClick={() => { setShowNew(false); setError(null); }} className="text-slate-400 hover:text-slate-600">
              <X size={16} />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1.5">Horario</label>
              <input
                type="time"
                value={newTime}
                onChange={(e) => setNewTime(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1.5">Grupo</label>
              {groups.length === 0 ? (
                <div className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-400">
                  Nenhum grupo criado
                </div>
              ) : (
                <select
                  value={newGroupId}
                  onChange={(e) => setNewGroupId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                >
                  <option value="">Selecionar...</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1.5">Template</label>
              <select
                value={newTemplateId}
                onChange={(e) => setNewTemplateId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
              >
                <option value="">Template ativo</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
          </div>
          <button
            type="submit"
            className="mt-4 px-6 py-2 bg-sky-600 text-white rounded-lg hover:bg-sky-500 text-sm font-medium transition-colors"
          >
            Criar Agendamento
          </button>
        </form>
      )}

      {schedules.length === 0 && !showNew && (
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-12 text-center">
          <Clock size={40} className="mx-auto text-slate-200 mb-3" />
          <p className="text-slate-400 text-sm">Nenhum agendamento configurado</p>
          <p className="text-slate-400 text-xs mt-1">Crie agendamentos para envios automaticos diarios</p>
        </div>
      )}

      <div className="space-y-3">
        {schedules.map((schedule) => (
          <div
            key={schedule.id}
            className={`bg-white rounded-xl border shadow-sm p-5 flex items-center justify-between transition-all ${
              schedule.is_active ? 'border-slate-100' : 'border-slate-100 opacity-60'
            }`}
          >
            <div className="flex items-center gap-4">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                schedule.is_active ? 'bg-sky-100' : 'bg-slate-100'
              }`}>
                <Clock size={22} className={schedule.is_active ? 'text-sky-600' : 'text-slate-400'} />
              </div>
              <div>
                <p className="font-semibold text-slate-800 text-lg">{schedule.schedule_time.slice(0, 5)}</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs text-slate-500">{groupName(schedule.group_id)}</span>
                  <span className="text-xs text-slate-300">&bull;</span>
                  <span className="text-xs text-slate-400">{templateName(schedule.template_id)}</span>
                </div>
                {schedule.last_sent_at && (
                  <p className="text-xs text-slate-400 mt-1">
                    Ultimo envio: {new Date(schedule.last_sent_at).toLocaleString('pt-BR')}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => toggleActive(schedule.id, schedule.is_active)}
                className="transition-colors"
              >
                {schedule.is_active ? (
                  <ToggleRight size={28} className="text-sky-500" />
                ) : (
                  <ToggleLeft size={28} className="text-slate-300" />
                )}
              </button>
              <button
                onClick={() => handleDelete(schedule.id)}
                className="text-slate-300 hover:text-red-500 transition-colors p-1"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-8 bg-sky-50 border border-sky-200 rounded-xl p-5">
        <p className="text-sm text-sky-800 font-medium mb-1.5 flex items-center gap-2">
          <Clock size={16} />
          Sistema de Agendamento Automático Ativo
        </p>
        <p className="text-xs text-sky-700 leading-relaxed mb-2">
          Os envios são processados automaticamente todos os dias no horário configurado.
          O sistema verifica os agendamentos a cada minuto e dispara os emails quando o horário
          corresponde ao horário atual do Rio de Janeiro (GMT-3).
        </p>
        <p className="text-xs text-sky-600 leading-relaxed">
          <strong>Timezone:</strong> America/Sao_Paulo (Rio de Janeiro) • Os horários são baseados no fuso horário de Brasília.
        </p>
      </div>
    </div>
  );
}
