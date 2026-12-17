// Application layout shell with collapsible forest-green RBAC sidebar, slim sticky header, and Demo Mode switcher
import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  FileBarChart2,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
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

const SIDEBAR_COLLAPSE_KEY = 'gsl-sidebar-collapsed';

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

  // Mobile drawer toggle & persisted desktop collapse state
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const location = useLocation();

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(collapsed));
    } catch {
      // Ignore storage errors in restricted browsing modes
    }
  }, [collapsed]);

  // Resolve header page title, falling back to detail title for dynamic /projects/:id URLs
  const currentTitle =
    PAGE_TITLES[location.pathname] ??
    (location.pathname.startsWith('/projects/') ? 'Project Charter' : 'Portfolio');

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

  // Forest-green sidebar content supporting both expanded (desktop/mobile) and compact icon-only mode
  const renderSidebar = (isCompact: boolean) => (
    <div className="flex h-full flex-col border-r border-gsl-700/60 bg-gradient-to-b from-gsl-800 via-gsl-800 to-gsl-900 text-white">
      {/* Brand Header + Collapse Control */}
      <div
        className={`flex h-14 items-center border-b border-white/10 ${
          isCompact ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 p-1 ring-1 ring-white/15">
            <GslLogo className="h-6 w-6" />
          </div>
          {!isCompact && (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-tight text-white">
                Greensprings
              </p>
              <p className="truncate text-[11px] text-emerald-200/75">Portfolio</p>
            </div>
          )}
        </div>

        {/* Desktop collapse button (hidden inside mobile drawer) */}
        {!isCompact && (
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            className="hidden rounded-lg p-1.5 text-emerald-200/75 transition hover:bg-white/10 hover:text-white lg:inline-flex"
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Expand button bar when compact */}
      {isCompact && (
        <div className="flex justify-center border-b border-white/10 py-2">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="rounded-lg p-1.5 text-emerald-200/80 transition hover:bg-white/10 hover:text-white"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Navigation Links */}
      <nav className={`flex-1 space-y-1 py-3 ${isCompact ? 'px-2' : 'px-2.5'}`}>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              title={isCompact ? item.label : undefined}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `group relative flex items-center rounded-lg text-[13px] transition-all ${
                  isCompact ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2'
                } ${
                  isActive
                    ? 'bg-white/15 font-semibold text-white shadow-xs ring-1 ring-inset ring-white/15'
                    : 'font-medium text-emerald-100/80 hover:bg-white/[0.08] hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && !isCompact && (
                    <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-emerald-300" />
                  )}
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-colors ${
                      isActive
                        ? 'text-emerald-200'
                        : 'text-emerald-200/70 group-hover:text-white'
                    }`}
                  />
                  {!isCompact && <span className="truncate">{item.label}</span>}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Demo Persona Switcher */}
      {isDemoMode && !isCompact && (
        <div className="mx-2.5 mb-2.5 rounded-xl border border-white/15 bg-black/20 p-2.5">
          <label
            className="block text-[10px] font-semibold uppercase tracking-wider text-emerald-200/80"
            htmlFor="demo-user"
          >
            Demo Persona
          </label>
          <select
            id="demo-user"
            value={profile?.id ?? ''}
            onChange={(e) => setDemoUserById(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-white/20 bg-gsl-900/90 px-2 py-1.5 text-xs font-medium text-white focus:border-emerald-300 focus:outline-none"
          >
            {DEMO_USERS.map((u) => (
              <option key={u.id} value={u.id} className="bg-gsl-900 text-white">
                {u.role}: {u.full_name.split(' (')[0]} (
                {u.department_id ? getDepartmentName(u.department_id) : 'All'})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Footer Sync Indicator */}
      <div
        className={`flex items-center border-t border-white/10 py-3 text-[11px] text-emerald-200/70 ${
          isCompact ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        {!isCompact && <span>GSL {GOVERNANCE_META.version}</span>}
        <span
          title={
            isDemoMode
              ? 'Demo Mode'
              : realtimeConnected
              ? 'Live Sync Active'
              : 'Syncing...'
          }
          className="inline-flex items-center gap-1.5 font-medium text-emerald-100/90"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              realtimeConnected
                ? 'bg-emerald-400 ring-4 ring-emerald-400/20'
                : 'bg-amber-400'
            }`}
          />
          {!isCompact && (isDemoMode ? 'Demo' : realtimeConnected ? 'Live' : 'Syncing')}
        </span>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f6f7f6]">
      {/* Desktop Sticky Collapsible Forest-Green Sidebar */}
      <aside
        className={`no-print sticky top-0 hidden h-screen shrink-0 transition-[width] duration-200 ease-out lg:block ${
          collapsed ? 'w-[68px]' : 'w-60'
        }`}
      >
        {renderSidebar(collapsed)}
      </aside>

      {/* Mobile Slide-Over Forest-Green Drawer */}
      {sidebarOpen && (
        <div className="no-print fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-50 h-full w-64 max-w-xs">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute right-2.5 top-3 z-10 rounded-lg p-1.5 text-emerald-100/80 hover:bg-white/10 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
            {renderSidebar(false)}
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
