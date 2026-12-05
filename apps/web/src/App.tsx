import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { RequireAuth } from './components/RequireAuth';
import { AppLayout } from './components/AppLayout';
const AuthPage = lazy(() => import('./pages/AuthPage'));
const VocabPage = lazy(() => import('./pages/VocabPage'));
const ReviewPage = lazy(() => import('./pages/ReviewPage'));
const TestPage = lazy(() => import('./pages/TestPage'));
const SprintPage = lazy(() => import('./pages/SprintPage'));

function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center" role="status" aria-live="polite">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary-500 border-t-transparent" />
      <span className="sr-only">Đang tải…</span>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Public */}
          <Route path="/auth" element={<AuthPage />} />

          {/* Protected */}
          <Route element={<RequireAuth />}>
            <Route element={<AppLayout />}>
              <Route path="/vocab"  element={<VocabPage />} />
              <Route path="/review" element={<ReviewPage />} />
              <Route path="/test"   element={<TestPage />} />
              <Route path="/sprint" element={<SprintPage />} />
            </Route>
          </Route>

          {/* Root redirect */}
          <Route path="/" element={<Navigate to="/vocab" replace />} />
          <Route path="*" element={<Navigate to="/vocab" replace />} />
        </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}
