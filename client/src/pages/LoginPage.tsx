import { useState } from 'react';
import { Newspaper, Loader2 } from 'lucide-react';
import { trpc } from '@/lib/trpc';
import { useAppAuth } from '@/contexts/AppAuthContext';

type View = 'login' | 'forgot';

export default function LoginPage() {
  const [view, setView] = useState<View>('login');
  const { refetch } = useAppAuth();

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
          <p className="text-slate-400 mt-2 text-sm">Plataforma de monitoramento e envio de notícias</p>
        </div>

        {view === 'login' ? (
          <LoginForm onForgot={() => setView('forgot')} onSuccess={refetch} />
        ) : (
          <ForgotPasswordForm onBack={() => setView('login')} />
        )}
      </div>
    </div>
  );
}

// ─── Login Form ───────────────────────────────────────────────────────────────

function LoginForm({ onForgot, onSuccess }: { onForgot: () => void; onSuccess: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const loginMutation = trpc.appAuth.login.useMutation({
    onSuccess: () => {
      // Reload the page to clear all cached state and trigger a fresh auth check
      window.location.reload();
    },
    onError: (err) => {
      setError(err.message || 'Email ou senha incorretos');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    loginMutation.mutate({ email, password });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-slate-800/60 backdrop-blur-xl border border-slate-700/50 rounded-2xl p-8 shadow-2xl"
    >
      <h2 className="text-lg font-semibold text-white mb-6">Entrar</h2>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
          {error}
        </div>
      )}

      <div className="space-y-4">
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
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-4 py-2.5 bg-slate-700/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/50 focus:border-sky-500 transition-all"
            placeholder="Sua senha"
            required
            autoComplete="current-password"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={loginMutation.isPending}
        className="w-full mt-6 py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-medium rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
      >
        {loginMutation.isPending && <Loader2 size={18} className="animate-spin" />}
        Entrar
      </button>

      <div className="mt-4 text-center">
        <button
          type="button"
          onClick={onForgot}
          className="text-sm text-slate-400 hover:text-sky-400 transition-colors"
        >
          Esqueceu a senha?
        </button>
      </div>
    </form>
  );
}

// ─── Forgot Password Form ─────────────────────────────────────────────────────

function ForgotPasswordForm({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);

  const forgotMutation = trpc.appAuth.forgotPassword.useMutation({
    onSuccess: () => setSent(true),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    forgotMutation.mutate({ email });
  };

  if (sent) {
    return (
      <div className="bg-slate-800/60 backdrop-blur-xl border border-slate-700/50 rounded-2xl p-8 shadow-2xl text-center">
        <div className="w-12 h-12 rounded-full bg-green-500/10 border border-green-500/20 flex items-center justify-center mx-auto mb-4">
          <svg className="w-6 h-6 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h2 className="text-lg font-semibold text-white mb-2">Email enviado</h2>
        <p className="text-slate-400 text-sm mb-6">
          Se o email <strong className="text-slate-300">{email}</strong> estiver cadastrado, você receberá um link para redefinir sua senha em breve.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="text-sm text-sky-400 hover:text-sky-300 transition-colors"
        >
          ← Voltar ao login
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-slate-800/60 backdrop-blur-xl border border-slate-700/50 rounded-2xl p-8 shadow-2xl"
    >
      <h2 className="text-lg font-semibold text-white mb-2">Esqueceu a senha?</h2>
      <p className="text-slate-400 text-sm mb-6">
        Informe seu email cadastrado e enviaremos um link para redefinir sua senha.
      </p>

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

      <button
        type="submit"
        disabled={forgotMutation.isPending}
        className="w-full mt-6 py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-medium rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
      >
        {forgotMutation.isPending && <Loader2 size={18} className="animate-spin" />}
        Enviar link de redefinição
      </button>

      <div className="mt-4 text-center">
        <button
          type="button"
          onClick={onBack}
          className="text-sm text-slate-400 hover:text-sky-400 transition-colors"
        >
          ← Voltar ao login
        </button>
      </div>
    </form>
  );
}
