import { useEffect, useState } from 'react';
import { Newspaper, Users, Send, Clock, AlertTriangle, TrendingUp } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface Stats {
  articles: number;
  groups: number;
  sends: number;
  schedules: number;
}

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats>({ articles: 0, groups: 0, sends: 0, schedules: 0 });

  useEffect(() => {
    async function load() {
      const [a, g, s, sc] = await Promise.all([
        supabase.from('news_articles').select('id', { count: 'exact', head: true }),
        supabase.from('email_groups').select('id', { count: 'exact', head: true }),
        supabase.from('clipping_sends').select('id', { count: 'exact', head: true }),
        supabase.from('scheduled_sends').select('id', { count: 'exact', head: true }),
      ]);
      setStats({
        articles: a.count ?? 0,
        groups: g.count ?? 0,
        sends: s.count ?? 0,
        schedules: sc.count ?? 0,
      });
    }
    load();
  }, []);

  const cards = [
    { label: 'Noticias Disponiveis', value: stats.articles, icon: Newspaper, color: 'bg-sky-500' },
    { label: 'Grupos de Email', value: stats.groups, icon: Users, color: 'bg-teal-500' },
    { label: 'Envios Realizados', value: stats.sends, icon: Send, color: 'bg-amber-500' },
    { label: 'Agendamentos', value: stats.schedules, icon: Clock, color: 'bg-emerald-500' },
  ];

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-800">Dashboard</h1>
        <p className="text-slate-500 mt-1 text-sm">Visao geral da plataforma de clipping</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {cards.map((card) => (
          <div
            key={card.label}
            className="bg-white rounded-xl p-6 shadow-sm border border-slate-100 hover:shadow-md transition-shadow"
          >
            <div className="flex items-center justify-between mb-4">
              <div className={`${card.color} p-2.5 rounded-lg`}>
                <card.icon size={20} className="text-white" />
              </div>
              <TrendingUp size={16} className="text-slate-300" />
            </div>
            <p className="text-2xl font-bold text-slate-800">{card.value}</p>
            <p className="text-sm text-slate-500 mt-1">{card.label}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-100">
          <h2 className="text-lg font-semibold text-slate-800 mb-4">Como comecar</h2>
          <div className="space-y-3">
            {[
              { step: '1', text: 'Confira as noticias disponiveis na aba "Noticias"' },
              { step: '2', text: 'Personalize o template na aba "Template"' },
              { step: '3', text: 'Crie grupos de email na aba "Grupos de Email"' },
              { step: '4', text: 'Visualize e envie em "Preview & Envio"' },
              { step: '5', text: 'Configure envios automaticos em "Agendamento"' },
            ].map((item) => (
              <div key={item.step} className="flex items-start gap-3">
                <span className="flex-shrink-0 w-7 h-7 rounded-full bg-sky-100 text-sky-600 flex items-center justify-center text-sm font-semibold">
                  {item.step}
                </span>
                <p className="text-sm text-slate-600 pt-1">{item.text}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-100">
          <h2 className="text-lg font-semibold text-slate-800 mb-4 flex items-center gap-2">
            <AlertTriangle size={18} className="text-amber-500" />
            Prototipo
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Este e um prototipo funcional para validacao. As noticias exibidas sao dados ficticios
            para fins de teste. Na versao final, os dados serao consumidos diretamente da base
            BigQuery com noticias reais. O envio de email de teste pode ser realizado pela aba
            "Preview & Envio" para validar o layout antes de agendar envios automaticos.
          </p>
        </div>
      </div>
    </div>
  );
}
