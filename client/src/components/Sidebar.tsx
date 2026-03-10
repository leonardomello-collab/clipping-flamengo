import {
  LayoutDashboard,
  Newspaper,
  Palette,
  Users,
  Eye,
  Clock,
  History,
  UserCog,
  Brain,
} from 'lucide-react';
import type { Page } from '../types';
import { useAppAuth } from '@/contexts/AppAuthContext';
import AccountMenu from './AccountMenu';

interface SidebarProps {
  currentPage: Page;
  onNavigate: (page: Page) => void;
}

const navItems: { page: Page; label: string; icon: typeof LayoutDashboard; roles?: string[] }[] = [
  { page: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { page: 'news', label: 'Notícias', icon: Newspaper },
  { page: 'template', label: 'Template', icon: Palette, roles: ['editor', 'administrador'] },
  { page: 'groups', label: 'Grupos de Email', icon: Users, roles: ['editor', 'administrador'] },
  { page: 'preview', label: 'Preview & Envio', icon: Eye, roles: ['editor', 'administrador'] },
  { page: 'schedule', label: 'Agendamento', icon: Clock, roles: ['editor', 'administrador'] },
  { page: 'history', label: 'Histórico', icon: History },
  { page: 'users', label: 'Usuários', icon: UserCog, roles: ['administrador'] },
  { page: 'intelligence', label: 'Inteligência', icon: Brain, roles: ['administrador'] },
];

export default function Sidebar({ currentPage, onNavigate }: SidebarProps) {
  const { user } = useAppAuth();
  const role = user?.role ?? 'validador';

  const visibleItems = navItems.filter(
    (item) => !item.roles || item.roles.includes(role)
  );

  return (
    <aside className="w-64 bg-slate-900 text-white flex flex-col min-h-screen fixed left-0 top-0 z-30">
      <div className="p-6 border-b border-slate-700">
        <h1 className="text-lg font-bold tracking-widest text-sky-400">CLIPPING</h1>
        <p className="text-xs text-slate-400 mt-1">Plataforma de Notícias</p>
      </div>

      <nav className="flex-1 py-4">
        {visibleItems.map(({ page, label, icon: Icon }) => (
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
        <AccountMenu onNavigateAdmin={() => onNavigate('users')} />
      </div>
    </aside>
  );
}
