import { createContext, useContext, type ReactNode } from 'react';
import { trpc } from '@/lib/trpc';

export type AppUserRole = 'validador' | 'editor' | 'administrador';

export interface AppUser {
  id: number;
  name: string;
  email: string;
  role: AppUserRole;
}

interface AppAuthContextType {
  user: AppUser | null;
  loading: boolean;
  refetch: () => void;
}

const AppAuthContext = createContext<AppAuthContextType | undefined>(undefined);

export function AppAuthProvider({ children }: { children: ReactNode }) {
  const utils = trpc.useUtils();

  const { data: user, isLoading, refetch } = trpc.appAuth.me.useQuery(undefined, {
    retry: false,
    staleTime: 5 * 60 * 1000, // 5 min — avoids re-fetching on every page mount
    refetchOnWindowFocus: false,
  });

  const handleRefetch = () => {
    // Invalidate the cache so the query re-runs with fresh data
    utils.appAuth.me.invalidate().then(() => refetch());
  };

  return (
    <AppAuthContext.Provider value={{
      user: user ?? null,
      loading: isLoading,
      refetch: handleRefetch,
    }}>
      {children}
    </AppAuthContext.Provider>
  );
}

export function useAppAuth() {
  const ctx = useContext(AppAuthContext);
  if (!ctx) throw new Error('useAppAuth must be inside AppAuthProvider');
  return ctx;
}

export const ROLE_LABELS: Record<AppUserRole, string> = {
  validador: 'Validador',
  editor: 'Editor',
  administrador: 'Administrador',
};

export const ROLE_COLORS: Record<AppUserRole, string> = {
  validador: 'text-slate-400 bg-slate-800/50',
  editor: 'text-sky-400 bg-sky-900/30',
  administrador: 'text-amber-400 bg-amber-900/30',
};
