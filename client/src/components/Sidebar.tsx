import {
  LayoutDashboard,
  Newspaper,
  Palette,
  Users,
  Eye,
  Clock,
  History,
  LogOut,
} from 'lucide-react';
import type { Page } from '../types';
import { useAuth } from '../contexts/AuthContext';

interface SidebarProps {
  currentPage: Page;
  onNavigate: (page: Page) => void;
}

const navItems: { page: Page; label: string; icon: typeof LayoutDashboard }[] = [
  { page: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { page: 'news', label: 'Noticias', icon: Newspaper },
  { page: 'template', label: 'Template', icon: Palette },
  { page: 'groups', label: 'Grupos de Email', icon: Users },
  { page: 'preview', label: 'Preview & Envio', icon: Eye },
  { page: 'schedule', label: 'Agendamento', icon: Clock },
  { page: 'history', label: 'Historico', icon: History },
];

export default function Sidebar({ currentPage, onNavigate }: SidebarProps) {
  const { signOut } = useAuth();

  return (
    <aside className="w-64 bg-slate-900 text-white flex flex-col min-h-screen fixed left-0 top-0 z-30">
      <div className="p-6 border-b border-slate-700">
        <h1 className="text-lg font-bold tracking-widest text-sky-400">CLIPPING</h1>
        <p className="text-xs text-slate-400 mt-1">Plataforma de Noticias</p>
      </div>

      <nav className="flex-1 py-4">
        {navItems.map(({ page, label, icon: Icon }) => (
          <button
            key={page}
            onClick={() => onNavigate(page)}
            className={`w-full flex items-center gap-3 px-6 py-3 text-sm transition-all duration-200 ${
              currentPage === page
                ? 'bg-sky-600/20 text-sky-400 border-r-2 border-sky-400'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-700">
        <button
          onClick={signOut}
          className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-lg transition-colors"
        >
          <LogOut size={18} />
          Sair
        </button>
      </div>
    </aside>
  );
}
