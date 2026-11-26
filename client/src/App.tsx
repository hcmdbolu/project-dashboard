// Root router, context providers, and role-gated route declarations
import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { AuthGuard } from './components/layout/AuthGuard';
import { ToastContainer } from './components/ui/ToastContainer';
import { AuthProvider } from './context/AuthContext';
import { PortfolioProvider } from './context/PortfolioContext';
import { BudgetsPage } from './pages/BudgetsPage';
import { DepartmentManagementPage } from './pages/DepartmentManagementPage';
import { ExecutiveDashboardPage } from './pages/ExecutiveDashboardPage';
import { LoginPage } from './pages/LoginPage';
import { MasterPortfolioPage } from './pages/MasterPortfolioPage';
import { OperationalKpisPage } from './pages/OperationalKpisPage';
import { ProjectDetailPage } from './pages/ProjectDetailPage';
import { ReportsPage } from './pages/ReportsPage';
import { RisksAndActionsPage } from './pages/RisksAndActionsPage';
import { UserManagementPage } from './pages/UserManagementPage';

// Top-level application component composing Auth, Portfolio state, client routing, and toasts
export const App: React.FC = () => {
  return (
    <AuthProvider>
      <PortfolioProvider>
        <BrowserRouter>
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

                {/* Operational KPI scorecards and executive printable briefings */}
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
                  <Route path="/operations" element={<OperationalKpisPage />} />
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

                {/* Department configuration reserved strictly for Super Admin */}
                <Route element={<AuthGuard allowedRoles={['Super Admin']} />}>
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
        </BrowserRouter>
        {/* Global toast notification overlay */}
        <ToastContainer />
      </PortfolioProvider>
    </AuthProvider>
  );
};

export default App;
