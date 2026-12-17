// Executive home dashboard combining scope filters, Super Admin outcome analytics, KPI drill-downs, and lazy-loaded charts
import React, { Suspense, lazy, useMemo, useState } from 'react';
import { ArrowRight, Building2, Filter, MapPin, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DepartmentScorecardTable } from '../components/dashboard/DepartmentScorecardTable';
import { EnterpriseHealthHero } from '../components/dashboard/EnterpriseHealthHero';
import { KpiDrillDownModal } from '../components/dashboard/KpiDrillDownModal';
import { KpiGrid } from '../components/dashboard/KpiGrid';
import { LeadershipFocusPanel } from '../components/dashboard/LeadershipFocusPanel';
import { OverdueActionsTable } from '../components/dashboard/OverdueActionsTable';
import { TopRisksTable } from '../components/dashboard/TopRisksTable';
import { UpcomingMilestonesCard } from '../components/dashboard/UpcomingMilestonesCard';
import { PortfolioTable } from '../components/portfolio/PortfolioTable';

// Lazy-load Recharts components so Enterprise Health & KPIs render immediately before 422 KB chart bundle loads
const DepartmentBudgetChart = lazy(() =>
  import('../components/dashboard/DepartmentBudgetChart').then((m) => ({
    default: m.DepartmentBudgetChart,
  }))
);
const ProjectsByCampusChart = lazy(() =>
  import('../components/dashboard/ProjectsByCampusChart').then((m) => ({
    default: m.ProjectsByCampusChart,
  }))
);
const ProjectsByCategoryChart = lazy(() =>
  import('../components/dashboard/ProjectsByCategoryChart').then((m) => ({
    default: m.ProjectsByCategoryChart,
  }))
);
const RagDistributionChart = lazy(() =>
  import('../components/dashboard/RagDistributionChart').then((m) => ({
    default: m.RagDistributionChart,
  }))
);
import { useAuth } from '../context/AuthContext';
import { usePortfolio } from '../context/PortfolioContext';
import {
  computeBlockerBreakdown,
  computeDepartmentScorecard,
  computeEnterpriseHealthScore,
  computeLeadershipFocusQueue,
} from '../lib/executiveMetrics';
import {
  BUDGET_CAMPUS_ORDER,
  computePortfolioKpis,
  getCampusBudgetLabel,
} from '../lib/formatters';
import { Campus, KpiMetricKey } from '../types/portfolio';

export const ExecutiveDashboardPage: React.FC = () => {
  const {
    role,
    isSuperAdmin,
    isOrgWide,
    canEditProject,
    canDeleteProject,
    canViewBudgets,
    profile,
  } = useAuth();
  const {
    departments,
    budgets,
    projects,
    risks,
    actions,
    operationalKpis,
    healthSnapshots,
    loading,
    selectedDepartmentId,
    setSelectedDepartmentId,
    activeDepartment,
    getDepartmentName,
    updateProjectInline,
    captureHealthSnapshot,
  } = usePortfolio();

  // Track active KPI modal drill-down selection and campus filter
  const [selectedKpi, setSelectedKpi] = useState<KpiMetricKey | null>(null);
  const [campusFilter, setCampusFilter] = useState<Campus | 'ALL'>('ALL');

  const isOwnerScoped = role === 'Project Owner';

  // Apply strict campus dropdown filter across projects, risks, actions, and operational KPIs
  const filteredProjects = useMemo(() => {
    if (campusFilter === 'ALL') return projects;
    return projects.filter((p) => p.campus === campusFilter);
  }, [projects, campusFilter]);

  const filteredOperationalKpis = useMemo(() => {
    if (campusFilter === 'ALL') return operationalKpis;
    return operationalKpis.filter((k) => k.campus === campusFilter);
  }, [operationalKpis, campusFilter]);

  const filteredProjectIds = useMemo(
    () => new Set(filteredProjects.map((p) => p.id)),
    [filteredProjects]
  );

  const filteredRisks = useMemo(
    () => risks.filter((r) => filteredProjectIds.has(r.project_id)),
    [risks, filteredProjectIds]
  );

  const filteredActions = useMemo(
    () => actions.filter((a) => filteredProjectIds.has(a.project_id)),
    [actions, filteredProjectIds]
  );

  const visibleBudgets = useMemo(() => {
    if (selectedDepartmentId === 'ALL') return budgets;
    return budgets.filter((b) => b.department_id === selectedDepartmentId);
  }, [budgets, selectedDepartmentId]);

  const dashboardKpis = useMemo(
    () =>
      computePortfolioKpis(
        filteredProjects,
        filteredRisks,
        filteredActions,
        visibleBudgets,
        campusFilter
      ),
    [filteredProjects, filteredRisks, filteredActions, visibleBudgets, campusFilter]
  );

  // Compute weighted 5-pillar Enterprise Health Score and period-over-period delta (Super Admin only)
  const enterpriseHealth = useMemo(
    () =>
      computeEnterpriseHealthScore({
        projects: filteredProjects,
        risks: filteredRisks,
        actions: filteredActions,
        budgets: visibleBudgets,
        operationalKpis: filteredOperationalKpis,
        snapshots: campusFilter === 'ALL' ? healthSnapshots : [],
        departmentId: activeDepartment?.id ?? null,
        campusFilter,
      }),
    [
      activeDepartment?.id,
      campusFilter,
      filteredActions,
      filteredOperationalKpis,
      filteredProjects,
      filteredRisks,
      healthSnapshots,
      visibleBudgets,
    ]
  );

  // Prioritize open leadership decisions and High/Critical risks for daily intervention
  const leadershipFocus = useMemo(
    () =>
      computeLeadershipFocusQueue({
        projects: filteredProjects,
        risks: filteredRisks,
        actions: filteredActions,
      }),
    [filteredActions, filteredProjects, filteredRisks]
  );

  // Aggregate systemic blocker root-causes across open actions and risks
  const blockerBreakdown = useMemo(
    () =>
      computeBlockerBreakdown({
        projects: filteredProjects,
        risks: filteredRisks,
        actions: filteredActions,
      }),
    [filteredActions, filteredProjects, filteredRisks]
  );

  // Compute per-department accountability scorecard rows ordered by health score
  const departmentScorecard = useMemo(
    () =>
      computeDepartmentScorecard({
        departments: activeDepartment ? [activeDepartment] : departments,
        projects: filteredProjects,
        risks: filteredRisks,
        actions: filteredActions,
        budgets: visibleBudgets,
        operationalKpis: filteredOperationalKpis,
        snapshots: campusFilter === 'ALL' ? healthSnapshots : [],
        campusFilter,
      }),
    [
      activeDepartment,
      campusFilter,
      departments,
      filteredActions,
      filteredOperationalKpis,
      filteredProjects,
      filteredRisks,
      healthSnapshots,
      visibleBudgets,
    ]
  );

  const activeDepartmentLabel = activeDepartment
    ? activeDepartment.name
    : 'All Departments';

  const activeScopeLabel =
    campusFilter === 'ALL'
      ? activeDepartmentLabel
      : `${activeDepartmentLabel} · ${getCampusBudgetLabel(campusFilter)}`;

  return (
    <div className="space-y-5">
      {/* Compact Scope & Navigation Bar */}
      <section className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="h-3.5 w-3.5 text-slate-400" />
            {isOrgWide ? (
              <select
                value={selectedDepartmentId}
                onChange={(e) => setSelectedDepartmentId(e.target.value)}
                aria-label="Select Department Scope"
                className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-800 transition focus:border-gsl-600 focus:bg-white focus:outline-none"
              >
                <option value="ALL">All Departments ({departments.length})</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            ) : (
              <span className="rounded-lg bg-gsl-50 px-2.5 py-1 text-xs font-medium text-gsl-800 ring-1 ring-inset ring-gsl-200/70">
                {activeDepartment?.name ?? 'Assigned Department'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={campusFilter}
              onChange={(e) => setCampusFilter(e.target.value as Campus | 'ALL')}
              aria-label="Filter Dashboard by Campus"
              className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-800 transition focus:border-gsl-600 focus:bg-white focus:outline-none"
            >
              <option value="ALL">All Campuses</option>
              {BUDGET_CAMPUS_ORDER.map((campus) => (
                <option key={campus} value={campus}>
                  {getCampusBudgetLabel(campus)}
                </option>
              ))}
            </select>
          </div>

          {((isOrgWide && selectedDepartmentId !== 'ALL') || campusFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                if (isOrgWide) setSelectedDepartmentId('ALL');
                setCampusFilter('ALL');
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}

          <span className="hidden text-xs tabular-nums text-slate-400 md:inline">
            {filteredProjects.length} projects · {filteredRisks.length} risks ·{' '}
            {filteredActions.length} actions
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canViewBudgets && (
            <Link
              to="/budgets"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Budgets
            </Link>
          )}
          {!isOwnerScoped && (
            <Link
              to="/reports"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Reports
            </Link>
          )}
          <Link
            to="/projects"
            className="inline-flex items-center gap-1.5 rounded-lg bg-gsl-700 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-gsl-800"
          >
            {isOwnerScoped ? 'My Projects' : 'Master Portfolio'}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      {isOwnerScoped && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200/80 bg-blue-50/70 px-4 py-2 text-xs text-blue-900">
          <div className="flex items-center gap-2">
            <Filter className="h-3.5 w-3.5 shrink-0 text-blue-600" />
            <span>
              Scoped to <strong>{filteredProjects.length}</strong> assigned or shared project(s)
              for <strong>{profile?.full_name}</strong>.
            </span>
          </div>
          <Link to="/projects" className="font-medium text-blue-700 hover:underline">
            View all →
          </Link>
        </div>
      )}

      {loading && projects.length === 0 ? (
        <div className="space-y-4 animate-pulse" aria-label="Loading portfolio">
          {isSuperAdmin && (
            <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-3.5 border-b border-slate-100 pb-4">
                <div className="h-14 w-14 rounded-xl bg-slate-200/80" />
                <div className="space-y-2">
                  <div className="h-4 w-48 rounded bg-slate-200/80" />
                  <div className="h-3 w-32 rounded bg-slate-100" />
                </div>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-24 rounded-lg bg-slate-100/90" />
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <div
                key={i}
                className="h-24 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs"
              >
                <div className="h-3 w-24 rounded bg-slate-200/80" />
                <div className="mt-4 h-6 w-20 rounded bg-slate-200/80" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-72 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
              />
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Executive Outcome Layer (Super Admin only) */}
          {isSuperAdmin && (
            <>
              <EnterpriseHealthHero
                health={enterpriseHealth}
                scopeLabel={activeScopeLabel}
                isSuperAdmin={isSuperAdmin}
                canViewOperations={isSuperAdmin}
                onCaptureSnapshot={() => void captureHealthSnapshot()}
              />

              <LeadershipFocusPanel
                focusItems={leadershipFocus.items}
                blockedCapitalNgn={leadershipFocus.blockedCapitalNgn}
                blockedProjectCount={leadershipFocus.blockedProjectCount}
                blockerBreakdown={blockerBreakdown}
                getDepartmentName={getDepartmentName}
              />

              <DepartmentScorecardTable
                rows={departmentScorecard}
                selectedDepartmentId={selectedDepartmentId}
                onSelectDepartment={setSelectedDepartmentId}
              />
            </>
          )}

          {/* Clickable Portfolio KPIs */}
          <section>
            <KpiGrid kpis={dashboardKpis} onSelectKpi={setSelectedKpi} />
          </section>

          {/* Visual Analytics (lazy-loaded charts stream in without blocking Health/KPI paint) */}
          <Suspense
            fallback={
              <section className="grid grid-cols-1 gap-4 lg:grid-cols-3 animate-pulse">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-72 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
                  />
                ))}
              </section>
            }
          >
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <RagDistributionChart projects={filteredProjects} />
              <ProjectsByCampusChart projects={filteredProjects} />
              <ProjectsByCategoryChart projects={filteredProjects} />
            </section>

            {isOrgWide && (
              <section>
                <DepartmentBudgetChart
                  departments={activeDepartment ? [activeDepartment] : departments}
                  budgets={visibleBudgets}
                  projects={filteredProjects}
                  campusFilter={campusFilter}
                />
              </section>
            )}
          </Suspense>

          {/* Surfaced Governance Tables */}
          <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <TopRisksTable risks={filteredRisks} projects={filteredProjects} />
            <OverdueActionsTable actions={filteredActions} projects={filteredProjects} />
          </section>

          <section>
            <UpcomingMilestonesCard projects={filteredProjects} />
          </section>

          {/* Detailed Portfolio Tracker */}
          <section className="space-y-3 pt-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {isOwnerScoped
                  ? 'Assigned Projects'
                  : activeDepartment
                  ? `${activeDepartment.name} Projects`
                  : 'All Projects'}
                {campusFilter !== 'ALL' ? ` · ${getCampusBudgetLabel(campusFilter)}` : ''}
              </h3>
              <Link
                to="/projects"
                className="text-xs font-medium text-gsl-700 hover:underline"
              >
                Open full tracker →
              </Link>
            </div>

            <PortfolioTable
              projects={filteredProjects}
              canEditRow={canEditProject}
              canDeleteRow={canDeleteProject}
              getDepartmentName={getDepartmentName}
              currentUserId={profile?.id}
              currentUserDepartmentId={profile?.department_id}
              defaultPageSize={10}
              onInlineUpdate={updateProjectInline}
            />
          </section>
        </>
      )}

      <KpiDrillDownModal
        metric={selectedKpi}
        departments={departments}
        budgets={visibleBudgets}
        projects={projects}
        risks={risks}
        actions={actions}
        getDepartmentName={getDepartmentName}
        initialCampusFilter={campusFilter}
        onClose={() => setSelectedKpi(null)}
      />
    </div>
  );
};
