// Application layout shell with responsive architectural RBAC sidebar, slim top header, and Demo Mode switcher
import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  FileBarChart2,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  PiggyBank,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { usePortfolio } from '../../context/PortfolioContext';
import { DEMO_USERS } from '../../data/demoData';
import { GOVERNANCE_META } from '../../lib/formatters';
import { RoleBadge } from '../ui/Badges';
import { GslLogo } from '../ui/GslLogo';

// Concise route-to-header title mapping displayed inside the sticky top bar
const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Executive Dashboard',
  '/projects': 'Master Portfolio',
  '/governance': 'Risks & Actions',
  '/operations': 'Operational KPIs',
  '/budgets': 'Department Budgets',
  '/reports': 'Reports & Board Pack',
  '/admin/users': 'Users',
  '/admin/departments': 'Departments',
};

// Main authenticated page frame wrapping nested React Router outlet views
export const AppShell: React.FC = () => {
  const {
    profile,
    role,
    departmentId,
    isSuperAdmin,
    canManageUsers,
    canManageDepartments,
    canViewBudgets,
    isDemoMode,
    signOut,
    setDemoUserById,
  } = useAuth();
  const {
    realtimeConnected,
    refreshAll,
    loading,
    activeDepartment,
    getDepartmentName,
  } = usePortfolio();
  // Mobile drawer open/close toggle
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();

  // Resolve header page title, falling back to detail title for dynamic /projects/:id URLs
  const currentTitle =
    PAGE_TITLES[location.pathname] ??
    (location.pathname.startsWith('/projects/') ? 'Project Charter' : 'Portfolio');

  // Human-readable scope indicator for the slim header chip
  const userDeptName = departmentId ? getDepartmentName(departmentId) : 'All Departments';
  const activeScopeName = activeDepartment ? activeDepartment.name : 'All Departments';

  // Assemble role-filtered navigation links rendered in desktop and mobile sidebars
  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/projects', label: 'Portfolio', icon: FolderKanban },
    { to: '/governance', label: 'Risks & Actions', icon: AlertTriangle },
    ...(isSuperAdmin
      ? [{ to: '/operations', label: 'Operational KPIs', icon: Activity }]
      : []),
    ...(canViewBudgets
      ? [{ to: '/budgets', label: 'Budgets', icon: PiggyBank }]
      : []),
    ...(role !== 'Project Owner'
      ? [{ to: '/reports', label: 'Reports', icon: FileBarChart2 }]
      : []),
    ...(canManageUsers
      ? [{ to: '/admin/users', label: 'Users', icon: Users }]
      : []),
    ...(canManageDepartments
      ? [{ to: '/admin/departments', label: 'Departments', icon: Building2 }]
      : []),
  ];

  // Shared architectural light sidebar reused between desktop sticky column and mobile slide-over drawer
  const SidebarContent = (
    <div className="flex h-full flex-col border-r border-slate-200/80 bg-white">
      <div className="flex h-14 items-center gap-2.5 border-b border-slate-100 px-4">
        <GslLogo className="h-8 w-8 shrink-0" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight text-slate-900">
            Greensprings
          </p>
          <p className="truncate text-[11px] text-slate-500">Portfolio</p>
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 px-2.5 py-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `group flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition-colors ${
                  isActive
                    ? 'bg-gsl-50 font-semibold text-gsl-800 ring-1 ring-inset ring-gsl-200/70'
                    : 'font-medium text-slate-600 hover:bg-slate-100/70 hover:text-slate-900'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-colors ${
                      isActive
                        ? 'text-gsl-700'
                        : 'text-slate-400 group-hover:text-slate-600'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {isDemoMode && (
        <div className="mx-2.5 mb-2.5 rounded-lg border border-slate-200/80 bg-slate-50/80 p-2.5">
          <label
            className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500"
            htmlFor="demo-user"
          >
            Demo Persona
          </label>
          <select
            id="demo-user"
            value={profile?.id ?? ''}
            onChange={(e) => setDemoUserById(e.target.value)}
            className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-800 focus:border-gsl-600 focus:outline-none"
          >
            {DEMO_USERS.map((u) => (
              <option key={u.id} value={u.id}>
                {u.role}: {u.full_name.split(' (')[0]} (
                {u.department_id ? getDepartmentName(u.department_id) : 'All'})
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-[11px] text-slate-400">
        <span>GSL {GOVERNANCE_META.version}</span>
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-500">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              realtimeConnected ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
          />
          {isDemoMode ? 'Demo' : realtimeConnected ? 'Live' : 'Syncing'}
        </span>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f6f7f6]">
      <aside className="no-print sticky top-0 hidden h-screen w-56 shrink-0 lg:block">
        {SidebarContent}
      </aside>

      {sidebarOpen && (
        <div className="no-print fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-50 h-full w-60 max-w-xs">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute right-2.5 top-3 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center lg:hidden">
              <GslLogo className="h-7 w-7" />
            </div>
            <h1 className="truncate text-[15px] font-semibold tracking-tight text-slate-900">
              {currentTitle}
            </h1>
            <span className="hidden rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 sm:inline-block">
              {activeScopeName}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={refreshAll}
              disabled={loading}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
              title="Refresh data"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">Refresh</span>
            </button>

            <div className="flex items-center gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-1">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-medium leading-tight text-slate-800">
                  {profile?.full_name || 'GSL User'}
                </p>
                {userDeptName !== 'All Departments' && (
                  <p className="text-[10px] leading-tight text-slate-500">{userDeptName}</p>
                )}
              </div>
              <RoleBadge role={role} />
            </div>

            <button
              type="button"
              onClick={signOut}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
