import { useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import LoginPage from './pages/LoginPage';
import Layout from './components/Layout';
import DashboardPage from './pages/DashboardPage';
import NewsPage from './pages/NewsPage';
import TemplateEditorPage from './pages/TemplateEditorPage';
import EmailGroupsPage from './pages/EmailGroupsPage';
import ClippingPreviewPage from './pages/ClippingPreviewPage';
import SchedulePage from './pages/SchedulePage';
import HistoryPage from './pages/HistoryPage';
import type { Page } from './types';

function renderPage(page: Page, onNavigate: (p: Page) => void) {
  switch (page) {
    case 'dashboard': return <DashboardPage />;
    case 'news': return <NewsPage />;
    case 'template': return <TemplateEditorPage onNavigate={onNavigate} />;
    case 'groups': return <EmailGroupsPage />;
    case 'preview': return <ClippingPreviewPage />;
    case 'schedule': return <SchedulePage />;
    case 'history': return <HistoryPage />;
  }
}
function AppContent() {
  const { user, loading } = useAuth();
  const [currentPage, setCurrentPage] = useState<Page>('dashboard');

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) return <LoginPage />;

  // make sure to consider if you need authentication for certain routes
  return (
    <Layout currentPage={currentPage} onNavigate={setCurrentPage}>
      {renderPage(currentPage, setCurrentPage)}
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
