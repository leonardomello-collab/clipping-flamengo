import { useState, useEffect } from 'react';
import { AppAuthProvider, useAppAuth } from './contexts/AppAuthContext';
import LoginPage from './pages/LoginPage';
import Layout from './components/Layout';
import DashboardPage from './pages/DashboardPage';
import NewsPage from './pages/NewsPage';
import TemplateEditorPage from './pages/TemplateEditorPage';
import EmailGroupsPage from './pages/EmailGroupsPage';
import ClippingPreviewPage from './pages/ClippingPreviewPage';
import SchedulePage from './pages/SchedulePage';
import HistoryPage from './pages/HistoryPage';
import UsersPage from './pages/UsersPage';
import IntelligencePage from './pages/IntelligencePage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import InvitePage from './pages/InvitePage';
import type { Page } from './types';

function getUrlParam(key: string): string | null {
  return new URLSearchParams(window.location.search).get(key);
}

function getUrlPath(): string {
  return window.location.pathname;
}

function renderPage(page: Page, onNavigate: (p: Page) => void) {
  switch (page) {
    case 'dashboard': return <DashboardPage />;
    case 'news': return <NewsPage />;
    case 'template': return <TemplateEditorPage onNavigate={onNavigate} />;
    case 'groups': return <EmailGroupsPage />;
    case 'preview': return <ClippingPreviewPage />;
    case 'schedule': return <SchedulePage />;
    case 'history': return <HistoryPage />;
    case 'users': return <UsersPage />;
    case 'intelligence': return <IntelligencePage />;
  }
}

function AppContent() {
  const { user, loading } = useAppAuth();
  const [currentPage, setCurrentPage] = useState<Page>('dashboard');

  // Handle special URL paths (invite, reset password)
  const path = getUrlPath();
  const inviteToken = path === '/convite' ? getUrlParam('token') : null;
  const resetToken = path === '/reset-senha' ? getUrlParam('token') : null;

  // Clear URL params after reading (avoid re-triggering on navigate)
  const clearUrlParams = () => {
    window.history.replaceState({}, '', '/');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Invite page — accessible without auth
  if (inviteToken) {
    return (
      <InvitePage
        token={inviteToken}
        onSuccess={() => { clearUrlParams(); }}
      />
    );
  }

  // Reset password page — accessible without auth
  if (resetToken) {
    return (
      <ResetPasswordPage
        token={resetToken}
        onSuccess={() => { clearUrlParams(); }}
      />
    );
  }

  if (!user) return <LoginPage />;

  return (
    <Layout currentPage={currentPage} onNavigate={setCurrentPage}>
      {renderPage(currentPage, setCurrentPage)}
    </Layout>
  );
}

export default function App() {
  return (
    <AppAuthProvider>
      <AppContent />
    </AppAuthProvider>
  );
}
