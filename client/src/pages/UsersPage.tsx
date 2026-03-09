import { useState } from 'react';
import { UserPlus, Copy, Check, Trash2, ChevronDown, Shield, Loader2, RefreshCw, Link2, Clock, AlertCircle } from 'lucide-react';
import { trpc } from '@/lib/trpc';
import { useAppAuth, ROLE_LABELS, type AppUserRole } from '@/contexts/AppAuthContext';

export default function UsersPage() {
  const { user: currentUser } = useAppAuth();

  if (currentUser?.role !== 'administrador') {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-slate-400">Acesso restrito a administradores.</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white">Gestão de Usuários</h1>
        <p className="text-slate-400 mt-1 text-sm">Gerencie acessos, papéis e convites da plataforma.</p>
      </div>

      <InviteSection />
      <ActiveInvitesSection />
      <UsersTable currentUserId={currentUser.id} />
    </div>
  );
}

// ─── Invite Section ───────────────────────────────────────────────────────────

function InviteSection() {
  const [role, setRole] = useState<AppUserRole>('validador');
  const [generatedUrl, setGeneratedUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const utils = trpc.useUtils();

  const generateMutation = trpc.appAuth.generateInvite.useMutation({
    onSuccess: (data) => {
      setGeneratedUrl(data.inviteUrl);
      setCopied(false);
      // Refresh the active invites list
      utils.appAuth.listInvites.invalidate();
    },
  });

  const handleGenerate = () => {
    generateMutation.mutate({ role, origin: window.location.origin });
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(generatedUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-6">
      <h2 className="text-base font-semibold text-white mb-4 flex items-center gap-2">
        <UserPlus size={18} className="text-sky-400" />
        Gerar link de convite
      </h2>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1">
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Tipo de acesso</label>
          <div className="relative">
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as AppUserRole)}
              className="w-full appearance-none px-4 py-2.5 bg-slate-700/50 border border-slate-600 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/50 focus:border-sky-500 transition-all pr-8"
            >
              <option value="validador">Validador — somente visualização</option>
              <option value="editor">Editor — pode modificar conteúdo</option>
              <option value="administrador">Administrador — acesso completo</option>
            </select>
            <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>
        </div>

        <div className="flex items-end">
          <button
            onClick={handleGenerate}
            disabled={generateMutation.isPending}
            className="px-5 py-2.5 bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium rounded-lg transition-colors flex items-center gap-2 disabled:opacity-50 whitespace-nowrap"
          >
            {generateMutation.isPending ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />}
            Gerar convite
          </button>
        </div>
      </div>

      {generatedUrl && (
        <div className="mt-4">
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Link gerado (válido por 72 horas, uso único)</label>
          <div className="flex gap-2">
            <input
              type="text"
              readOnly
              value={generatedUrl}
              className="flex-1 px-3 py-2 bg-slate-900/50 border border-slate-600 rounded-lg text-slate-300 text-xs font-mono focus:outline-none"
              onClick={(e) => (e.target as HTMLInputElement).select()}
            />
            <button
              onClick={handleCopy}
              className={`px-3 py-2 rounded-lg text-sm transition-colors flex items-center gap-1.5 ${
                copied
                  ? 'bg-green-600/20 text-green-400 border border-green-500/30'
                  : 'bg-slate-700 hover:bg-slate-600 text-slate-300 border border-slate-600'
              }`}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copiado!' : 'Copiar'}
            </button>
          </div>
          <p className="text-slate-500 text-xs mt-2">
            Envie este link para a pessoa que deve se cadastrar. Ele expira em 72 horas e só pode ser usado uma vez.
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Active Invites Section ───────────────────────────────────────────────────

function ActiveInvitesSection() {
  const utils = trpc.useUtils();
  const { data: invites, isLoading } = trpc.appAuth.listInvites.useQuery(undefined, {
    staleTime: 30_000,
  });

  const deleteMutation = trpc.appAuth.deleteInvite.useMutation({
    onSuccess: () => utils.appAuth.listInvites.invalidate(),
  });

  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);

  if (isLoading) {
    return (
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-6">
        <div className="flex items-center gap-2 mb-4">
          <Link2 size={18} className="text-sky-400" />
          <h2 className="text-base font-semibold text-white">Convites em aberto</h2>
        </div>
        <div className="flex items-center justify-center py-6">
          <Loader2 className="animate-spin text-sky-400" size={20} />
        </div>
      </div>
    );
  }

  const activeInvites = invites ?? [];

  return (
    <div className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between">
        <h2 className="text-base font-semibold text-white flex items-center gap-2">
          <Link2 size={18} className="text-sky-400" />
          Convites em aberto ({activeInvites.length})
        </h2>
        <button
          onClick={() => utils.appAuth.listInvites.invalidate()}
          className="text-slate-400 hover:text-white transition-colors"
          title="Atualizar"
        >
          <RefreshCw size={15} />
        </button>
      </div>

      {activeInvites.length === 0 ? (
        <div className="px-6 py-6 text-center text-slate-500 text-sm">
          Nenhum convite ativo no momento.
        </div>
      ) : (
        <div className="divide-y divide-slate-700/50">
          {activeInvites.map((invite) => {
            const expiresAt = new Date(invite.expiresAt);
            const now = new Date();
            const hoursLeft = Math.max(0, Math.round((expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60)));
            const isExpiringSoon = hoursLeft <= 12;

            return (
              <div key={invite.id} className="px-6 py-4 flex items-center gap-4">
                <div className="w-9 h-9 rounded-full bg-slate-700 flex items-center justify-center flex-shrink-0">
                  <Link2 size={16} className="text-sky-400" />
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm font-medium">
                    Convite — <span className="text-sky-400">{ROLE_LABELS[invite.role as AppUserRole]}</span>
                  </p>
                  <div className={`flex items-center gap-1 mt-0.5 text-xs ${isExpiringSoon ? 'text-amber-400' : 'text-slate-400'}`}>
                    {isExpiringSoon && <AlertCircle size={11} />}
                    <Clock size={11} />
                    <span>
                      Expira em {hoursLeft}h — {expiresAt.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0">
                  {confirmDelete === invite.id ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-red-400">Revogar?</span>
                      <button
                        onClick={() => { deleteMutation.mutate({ id: invite.id }); setConfirmDelete(null); }}
                        disabled={deleteMutation.isPending}
                        className="px-2 py-1 bg-red-600/20 hover:bg-red-600/30 text-red-400 text-xs rounded border border-red-500/30 transition-colors disabled:opacity-50"
                      >
                        Sim
                      </button>
                      <button
                        onClick={() => setConfirmDelete(null)}
                        className="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-slate-400 text-xs rounded border border-slate-600 transition-colors"
                      >
                        Não
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmDelete(invite.id)}
                      className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                      title="Revogar convite"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Users Table ──────────────────────────────────────────────────────────────

function UsersTable({ currentUserId }: { currentUserId: number }) {
  const utils = trpc.useUtils();
  const { data: users, isLoading, refetch } = trpc.appAuth.listUsers.useQuery();

  const updateRoleMutation = trpc.appAuth.updateUserRole.useMutation({
    onSuccess: () => utils.appAuth.listUsers.invalidate(),
  });

  const deactivateMutation = trpc.appAuth.deactivateUser.useMutation({
    onSuccess: () => utils.appAuth.listUsers.invalidate(),
  });

  const [confirmDeactivate, setConfirmDeactivate] = useState<number | null>(null);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="animate-spin text-sky-400" size={24} />
      </div>
    );
  }

  const activeUsers = users?.filter((u) => u.isActive) ?? [];
  const inactiveUsers = users?.filter((u) => !u.isActive) ?? [];

  return (
    <div className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between">
        <h2 className="text-base font-semibold text-white flex items-center gap-2">
          <Shield size={18} className="text-sky-400" />
          Usuários ativos ({activeUsers.length})
        </h2>
        <button
          onClick={() => refetch()}
          className="text-slate-400 hover:text-white transition-colors"
          title="Atualizar"
        >
          <RefreshCw size={15} />
        </button>
      </div>

      {activeUsers.length === 0 ? (
        <div className="px-6 py-8 text-center text-slate-500 text-sm">
          Nenhum usuário cadastrado ainda. Gere um convite acima para adicionar o primeiro usuário.
        </div>
      ) : (
        <div className="divide-y divide-slate-700/50">
          {activeUsers.map((u) => (
            <div key={u.id} className="px-6 py-4 flex items-center gap-4">
              <div className="w-9 h-9 rounded-full bg-slate-700 flex items-center justify-center text-slate-300 text-sm font-bold flex-shrink-0">
                {u.name.split(' ').slice(0, 2).map((n) => n[0]).join('').toUpperCase()}
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-white text-sm font-medium truncate">
                  {u.name}
                  {u.id === currentUserId && (
                    <span className="ml-2 text-xs text-slate-500">(você)</span>
                  )}
                </p>
                <p className="text-slate-400 text-xs truncate">{u.email}</p>
              </div>

              <div className="flex items-center gap-3 flex-shrink-0">
                {/* Role selector */}
                {u.id !== currentUserId ? (
                  <div className="relative">
                    <select
                      value={u.role}
                      onChange={(e) => updateRoleMutation.mutate({ userId: u.id, role: e.target.value as AppUserRole })}
                      disabled={updateRoleMutation.isPending}
                      className="appearance-none pl-3 pr-7 py-1.5 bg-slate-700/50 border border-slate-600 rounded-lg text-slate-300 text-xs focus:outline-none focus:ring-1 focus:ring-sky-500/50 transition-all"
                    >
                      <option value="validador">Validador</option>
                      <option value="editor">Editor</option>
                      <option value="administrador">Administrador</option>
                    </select>
                    <ChevronDown size={11} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  </div>
                ) : (
                  <span className="px-3 py-1.5 bg-slate-700/30 border border-slate-600/50 rounded-lg text-slate-400 text-xs">
                    {ROLE_LABELS[u.role as AppUserRole]}
                  </span>
                )}

                {/* Deactivate button */}
                {u.id !== currentUserId && (
                  confirmDeactivate === u.id ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-red-400">Confirmar?</span>
                      <button
                        onClick={() => { deactivateMutation.mutate({ userId: u.id }); setConfirmDeactivate(null); }}
                        className="px-2 py-1 bg-red-600/20 hover:bg-red-600/30 text-red-400 text-xs rounded border border-red-500/30 transition-colors"
                      >
                        Sim
                      </button>
                      <button
                        onClick={() => setConfirmDeactivate(null)}
                        className="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-slate-400 text-xs rounded border border-slate-600 transition-colors"
                      >
                        Não
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmDeactivate(u.id)}
                      className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                      title="Remover acesso"
                    >
                      <Trash2 size={15} />
                    </button>
                  )
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {inactiveUsers.length > 0 && (
        <div className="border-t border-slate-700 px-6 py-3">
          <p className="text-slate-500 text-xs">{inactiveUsers.length} usuário(s) com acesso removido</p>
        </div>
      )}
    </div>
  );
}
