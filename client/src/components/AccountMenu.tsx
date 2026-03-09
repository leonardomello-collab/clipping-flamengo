import { useState, useRef, useEffect } from 'react';
import { User, LogOut, Shield, ChevronDown } from 'lucide-react';
import { trpc } from '@/lib/trpc';
import { useAppAuth, ROLE_LABELS, ROLE_COLORS, type AppUserRole } from '@/contexts/AppAuthContext';

interface AccountMenuProps {
  onNavigateAdmin?: () => void;
}

export default function AccountMenu({ onNavigateAdmin }: AccountMenuProps) {
  const { user, refetch } = useAppAuth();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const logoutMutation = trpc.appAuth.logout.useMutation({
    onSuccess: () => {
      refetch();
    },
  });

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  if (!user) return null;

  const initials = user.name
    .split(' ')
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();

  const roleLabel = ROLE_LABELS[user.role as AppUserRole];
  const roleColor = ROLE_COLORS[user.role as AppUserRole];

  return (
    <div ref={menuRef} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-slate-800 transition-colors group"
        title={user.name}
      >
        <div className="w-7 h-7 rounded-full bg-sky-600/20 border border-sky-500/30 flex items-center justify-center text-sky-400 text-xs font-bold flex-shrink-0">
          {initials}
        </div>
        <ChevronDown
          size={14}
          className={`text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="absolute right-0 bottom-full mb-2 w-64 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl z-50 overflow-hidden">
          {/* User info */}
          <div className="p-4 border-b border-slate-700">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-sky-600/20 border border-sky-500/30 flex items-center justify-center text-sky-400 font-bold text-sm flex-shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="text-white text-sm font-medium truncate">{user.name}</p>
                <p className="text-slate-400 text-xs truncate">{user.email}</p>
              </div>
            </div>
            <div className="mt-3">
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${roleColor}`}>
                <Shield size={11} />
                {roleLabel}
              </span>
            </div>
          </div>

          {/* Role description */}
          <div className="px-4 py-2.5 border-b border-slate-700">
            <p className="text-slate-500 text-xs leading-relaxed">
              {user.role === 'validador' && 'Acesso somente de visualização. Não pode realizar modificações.'}
              {user.role === 'editor' && 'Pode visualizar e modificar conteúdos, grupos e agendamentos.'}
              {user.role === 'administrador' && 'Acesso completo, incluindo gestão de usuários e permissões.'}
            </p>
          </div>

          {/* Admin: manage users */}
          {user.role === 'administrador' && onNavigateAdmin && (
            <button
              onClick={() => { setOpen(false); onNavigateAdmin(); }}
              className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-slate-300 hover:bg-slate-700 hover:text-white transition-colors"
            >
              <User size={15} />
              Gerenciar usuários
            </button>
          )}

          {/* Logout */}
          <button
            onClick={() => { setOpen(false); logoutMutation.mutate(); }}
            disabled={logoutMutation.isPending}
            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-slate-400 hover:text-red-400 hover:bg-slate-700/50 transition-colors"
          >
            <LogOut size={15} />
            Sair
          </button>
        </div>
      )}
    </div>
  );
}
