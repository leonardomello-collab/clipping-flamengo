import { useState } from 'react';
import { Newspaper, Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export default function LoginPage() {
  const { signIn, signUp } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isRegister, setIsRegister] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    // In demo mode, always allow login
    const fn = isRegister ? signUp : signIn;
    const { error: err } = await fn(email || 'demo@clipping.com', password || 'demo123');

    if (err) {
      setError(err);
    }
    setLoading(false);
  };

  // Auto-login in demo mode
  const handleDemoLogin = async () => {
    setLoading(true);
    const { error: err } = await signIn('demo@clipping.com', 'demo123');
    if (err) {
      setError(err);
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-sky-500/5 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-teal-500/5 rounded-full blur-3xl" />
      </div>

      <div className="relative w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-sky-600/10 border border-sky-500/20 mb-4">
            <Newspaper className="text-sky-400" size={28} />
          </div>
          <h1 className="text-3xl font-bold text-white tracking-tight">Clipping News</h1>
          <p className="text-slate-400 mt-2 text-sm">Plataforma de monitoramento e envio de noticias</p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-slate-800/60 backdrop-blur-xl border border-slate-700/50 rounded-2xl p-8 shadow-2xl"
        >
          <h2 className="text-lg font-semibold text-white mb-6">
            {isRegister ? 'Criar conta' : 'Entrar'}
          </h2>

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
                minLength={6}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-6 py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-medium rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading && <Loader2 size={18} className="animate-spin" />}
            {isRegister ? 'Criar conta' : 'Entrar'}
          </button>

          <div className="space-y-2 mt-3">
            <button
              type="button"
              onClick={() => {
                setIsRegister(!isRegister);
                setError('');
              }}
              className="w-full text-sm text-slate-400 hover:text-sky-400 transition-colors"
            >
              {isRegister ? 'Ja tem conta? Entrar' : 'Primeira vez? Criar conta'}
            </button>
            <button
              type="button"
              onClick={handleDemoLogin}
              className="w-full text-xs text-slate-500 hover:text-slate-300 transition-colors py-2 px-3 rounded bg-slate-700/30 border border-slate-600/30"
            >
              Demo Login
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
