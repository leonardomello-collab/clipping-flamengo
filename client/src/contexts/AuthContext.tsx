import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User, Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  demoLogin: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Mock user for demo purposes
const DEMO_USER = {
  id: 'demo-user-123',
  email: 'demo@clipping-flamengo.com',
  user_metadata: { name: 'Demo User' },
  aud: 'authenticated',
  created_at: new Date().toISOString(),
  app_metadata: {},
  role: 'authenticated',
} as unknown as User;

const DEMO_SESSION = {
  access_token: 'demo-token',
  refresh_token: 'demo-refresh',
  user: DEMO_USER,
  expires_in: 3600,
  token_type: 'bearer',
} as unknown as Session;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDemoMode, setIsDemoMode] = useState(false);

  useEffect(() => {
    const initAuth = async () => {
      // Check if user was previously in demo mode
      const savedDemo = localStorage.getItem('clipping-demo-mode');
      if (savedDemo === 'true') {
        setUser(DEMO_USER);
        setSession(DEMO_SESSION);
        setIsDemoMode(true);
        setLoading(false);
        return;
      }

      try {
        const { data: { session: s } } = await supabase.auth.getSession();
        setSession(s);
        setUser(s?.user ?? null);
      } catch (error) {
        // Supabase not configured or error
        console.warn('Supabase auth error:', error);
      } finally {
        setLoading(false);
      }
    };

    initAuth();

    // Listen for auth state changes (only if not demo mode)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => {
      if (!isDemoMode) {
        setSession(s);
        setUser(s?.user ?? null);
      }
    });

    return () => subscription.unsubscribe();
  }, [isDemoMode]);

  const demoLogin = () => {
    setUser(DEMO_USER);
    setSession(DEMO_SESSION);
    setIsDemoMode(true);
    localStorage.setItem('clipping-demo-mode', 'true');
  };

  const signIn = async (email: string, password: string) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return { error: error?.message ?? null };
    } catch (e: any) {
      return { error: e?.message ?? 'Erro ao fazer login' };
    }
  };

  const signUp = async (email: string, password: string) => {
    try {
      const { error } = await supabase.auth.signUp({ email, password });
      return { error: error?.message ?? null };
    } catch (e: any) {
      return { error: e?.message ?? 'Erro ao criar conta' };
    }
  };

  const signOut = async () => {
    if (isDemoMode) {
      setUser(null);
      setSession(null);
      setIsDemoMode(false);
      localStorage.removeItem('clipping-demo-mode');
      return;
    }
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, signIn, signUp, signOut, demoLogin }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be inside AuthProvider');
  return ctx;
}
