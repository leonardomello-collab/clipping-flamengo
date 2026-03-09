import { useState } from 'react';
import { Newspaper, Loader2, Eye, EyeOff } from 'lucide-react';
import { trpc } from '@/lib/trpc';
import { useAppAuth } from '@/contexts/AppAuthContext';
import { ROLE_LABELS, type AppUserRole } from '@/contexts/AppAuthContext';

interface InvitePageProps {
  token: string;
  onSuccess: () => void;
}

export default function InvitePage({ token, onSuccess }: InvitePageProps) {
  const { refetch } = useAppAuth();

  const validateQuery = trpc.appAuth.validateInvite.useQuery({ token }, {
    retry: false,
    staleTime: Infinity,
  });

  if (validateQuery.isLoading) {
    return (
      <PageShell>
        <div className="flex items-center justify-center py-12">
          <Loader2 className="animate-spin text-sky-400" size={32} />
        </div>
      </PageShell>
    );
  }

  if (!validateQuery.data?.valid) {
    return (
      <PageShell>
        <div className="bg-slate-800/60 backdrop-blur-xl border border-slate-700/50 rounded-2xl p-8 shadow-2xl text-center">
          <div className="w-12 h-12 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <h2 className="text-lg font-semibold text-white mb-2">Convite inválido ou expirado</h2>
          <p className="text-slate-400 text-sm">
            Este link de convite é inválido, já foi utilizado ou expirou. Solicite um novo convite ao administrador.
          </p>
        </div>
      </PageShell>
    );
  }

  const role = validateQuery.data.role as AppUserRole;

  return (
    <PageShell>
      <RegisterForm token={token} role={role} onSuccess={() => { refetch(); onSuccess(); }} />
    </PageShell>
  );
}

function RegisterForm({ token, role, onSuccess }: { token: string; role: AppUserRole; onSuccess: () => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState('');

  const registerMutation = trpc.appAuth.registerWithInvite.useMutation({
    onSuccess,
    onError: (err) => setError(err.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) {
      setError('As senhas não coincidem');
      return;
    }
    if (password.length < 8) {
      setError('A senha deve ter pelo menos 8 caracteres');
      return;
    }
    registerMutation.mutate({ token, name, email, password });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-slate-800/60 backdrop-blur-xl border border-slate-700/50 rounded-2xl p-8 shadow-2xl"
    >
      <div className="mb-6">
        <h2 className="text-lg font-semibold text-white mb-1">Criar sua conta</h2>
        <p className="text-slate-400 text-sm">
          Você foi convidado com acesso de{' '}
          <span className="text-sky-400 font-medium">{ROLE_LABELS[role]}</span>.
        </p>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
          {error}
        </div>
      )}

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1.5">Nome completo</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-4 py-2.5 bg-slate-700/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/50 focus:border-sky-500 transition-all"
            placeholder="Seu nome"
            required
            minLength={2}
            autoComplete="name"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1.5">Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-4 py-2.5 bg-slate-700/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/50 focus:border-sky-500 transition-all"
            placeholder="seu@email.com"
            required
            autoComplete="email"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1.5">Senha</label>
          <div className="relative">
            <input
              type={showPwd ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2.5 pr-10 bg-slate-700/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/50 focus:border-sky-500 transition-all"
              placeholder="Mínimo 8 caracteres"
              required
              minLength={8}
              autoComplete="new-password"
            />
            <button
              type="button"
              onClick={() => setShowPwd(!showPwd)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-300"
            >
              {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1.5">Confirmar senha</label>
          <input
            type={showPwd ? 'text' : 'password'}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="w-full px-4 py-2.5 bg-slate-700/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/50 focus:border-sky-500 transition-all"
            placeholder="Repita a senha"
            required
            autoComplete="new-password"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={registerMutation.isPending}
        className="w-full mt-6 py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-medium rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
      >
        {registerMutation.isPending && <Loader2 size={18} className="animate-spin" />}
        Criar conta
      </button>
    </form>
  );
}

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-sky-500/5 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-teal-500/5 rounded-full blur-3xl" />
      </div>
      <div className="relative w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-sky-600/10 border border-sky-500/20 mb-4">
            <Newspaper className="text-sky-400" size={28} />
          </div>
          <h1 className="text-3xl font-bold text-white tracking-tight">Clipping News</h1>
          <p className="text-slate-400 mt-2 text-sm">Você foi convidado para acessar a plataforma</p>
        </div>
        {children}
      </div>
    </div>
  );
}
