// Root router, context providers, and role-gated route declarations with route-level code splitting
import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { AuthGuard } from './components/layout/AuthGuard';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { ToastContainer } from './components/ui/ToastContainer';
import { AuthProvider } from './context/AuthContext';
import { PortfolioProvider } from './context/PortfolioContext';
import { LoginPage } from './pages/LoginPage';

// Lazy-load authenticated route pages (including dashboard charts) so /login and initial shell paint fast
const ExecutiveDashboardPage = lazy(() =>
  import('./pages/ExecutiveDashboardPage').then((m) => ({
    default: m.ExecutiveDashboardPage,
  }))
);
const BudgetsPage = lazy(() =>
  import('./pages/BudgetsPage').then((m) => ({ default: m.BudgetsPage }))
);
const DepartmentManagementPage = lazy(() =>
  import('./pages/DepartmentManagementPage').then((m) => ({
    default: m.DepartmentManagementPage,
  }))
);
const MasterPortfolioPage = lazy(() =>
  import('./pages/MasterPortfolioPage').then((m) => ({ default: m.MasterPortfolioPage }))
);
const OperationalKpisPage = lazy(() =>
  import('./pages/OperationalKpisPage').then((m) => ({ default: m.OperationalKpisPage }))
);
const ProjectDetailPage = lazy(() =>
  import('./pages/ProjectDetailPage').then((m) => ({ default: m.ProjectDetailPage }))
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const RisksAndActionsPage = lazy(() =>
  import('./pages/RisksAndActionsPage').then((m) => ({ default: m.RisksAndActionsPage }))
);
const UserManagementPage = lazy(() =>
  import('./pages/UserManagementPage').then((m) => ({ default: m.UserManagementPage }))
);

// Lightweight spinner shown while a lazy-loaded route chunk downloads
const RouteFallback: React.FC = () => (
  <div className="flex min-h-[40vh] items-center justify-center">
    <div className="h-8 w-8 animate-spin rounded-full border-4 border-gsl-700 border-t-transparent" />
  </div>
);

// Top-level application component composing Auth, Portfolio state, client routing, and toasts
export const App: React.FC = () => {
  return (
    <ErrorBoundary>
    <AuthProvider>
      <PortfolioProvider>
        <BrowserRouter>
          <Suspense fallback={<RouteFallback />}>
          <Routes>
            {/* Public authentication route */}
            <Route path="/login" element={<LoginPage />} />

            {/* Authenticated shell wrapping navigation sidebar and header */}
            <Route element={<AuthGuard />}>
              <Route element={<AppShell />}>
                {/* Core portfolio views available to all signed-in roles */}
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="/dashboard" element={<ExecutiveDashboardPage />} />
                <Route path="/projects" element={<MasterPortfolioPage />} />
                <Route path="/portfolio" element={<MasterPortfolioPage />} />
                <Route path="/projects/:id" element={<ProjectDetailPage />} />
                <Route path="/governance" element={<RisksAndActionsPage />} />

                {/* Budget envelopes and approval workflows restricted from PM/Owner roles */}
                <Route
                  element={
                    <AuthGuard
                      allowedRoles={['Super Admin', 'Executive', 'Department Admin']}
                    />
                  }
                >
                  <Route path="/budgets" element={<BudgetsPage />} />
                </Route>

                {/* Executive printable briefings for portfolio leadership */}
                <Route
                  element={
                    <AuthGuard
                      allowedRoles={[
                        'Super Admin',
                        'Executive',
                        'Department Admin',
                        'Project Manager',
                      ]}
                    />
                  }
                >
                  <Route path="/reports" element={<ReportsPage />} />
                </Route>

                {/* User provisioning and role assignment limited to Admins */}
                <Route
                  element={
                    <AuthGuard allowedRoles={['Super Admin', 'Department Admin']} />
                  }
                >
                  <Route path="/admin/users" element={<UserManagementPage />} />
                </Route>

                {/* Department configuration & Executive Evolution KPIs reserved strictly for Super Admin */}
                <Route element={<AuthGuard allowedRoles={['Super Admin']} />}>
                  <Route path="/operations" element={<OperationalKpisPage />} />
                  <Route
                    path="/admin/departments"
                    element={<DepartmentManagementPage />}
                  />
                </Route>
              </Route>
            </Route>

            {/* Fallback redirect for unrecognized URLs */}
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
          </Suspense>
        </BrowserRouter>
        {/* Global toast notification overlay */}
        <ToastContainer />
      </PortfolioProvider>
    </AuthProvider>
    </ErrorBoundary>
  );
};

export default App;
