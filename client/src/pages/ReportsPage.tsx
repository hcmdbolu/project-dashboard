// Printable COO Executive Board Pack & CSV report generator combining Health Score, Focus Queue, and financial rollups
import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Download,
  FileSpreadsheet,
  Printer,
  ShieldAlert,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  ActionStatusBadge,
  CampusBadge,
  DepartmentBadge,
  RagBadge,
  SeverityBadge,
} from '../components/ui/Badges';
import { GslLogo } from '../components/ui/GslLogo';
import { MetricInfoTooltip } from '../components/ui/MetricInfoTooltip';
import { TablePagination } from '../components/ui/TablePagination';
import { useAuth } from '../context/AuthContext';
import { usePortfolio } from '../context/PortfolioContext';
import {
  computeEnterpriseHealthScore,
  computeLeadershipFocusQueue,
  getHealthBandStyle,
} from '../lib/executiveMetrics';
import {
  BUDGET_CAMPUS_ORDER,
  computePortfolioKpis,
  formatCurrency,
  formatDate,
  getBudgetAmountForCampus,
  getCampusBudgetLabel,
  getRagLabel,
  getTodayIso,
  GOVERNANCE_META,
} from '../lib/formatters';
import { Campus } from '../types/portfolio';

export const ReportsPage: React.FC = () => {
  const { isOrgWide, isSuperAdmin } = useAuth();
  const {
    departments,
    budgets,
    projects,
    risks,
    actions,
    operationalKpis,
    healthSnapshots,
    selectedDepartmentId,
    setSelectedDepartmentId,
    activeDepartment,
    getDepartmentName,
  } = usePortfolio();
  const [campusFilter, setCampusFilter] = useState<Campus | 'ALL'>('ALL');
  const [ledgerPage, setLedgerPage] = useState<number>(1);
  const [ledgerPageSize, setLedgerPageSize] = useState<number>(25);
  const [printingAll, setPrintingAll] = useState<boolean>(false);

  // Automatically expand the full ledger when printing to PDF, then restore pagination afterwards
  useEffect(() => {
    const onBeforePrint = () => setPrintingAll(true);
    const onAfterPrint = () => setPrintingAll(false);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, []);

  // O(1) lookup map replacing O(R x P) / O(A x P) linear projects.find() scans in risk/action lists
  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  // Apply strict campus filter across visible projects and operational KPIs
  const scopedProjects = useMemo(() => {
    if (campusFilter === 'ALL') return projects;
    return projects.filter((p) => p.campus === campusFilter);
  }, [projects, campusFilter]);

  const scopedOperationalKpis = useMemo(() => {
    if (campusFilter === 'ALL') return operationalKpis;
    return operationalKpis.filter((k) => k.campus === campusFilter);
  }, [operationalKpis, campusFilter]);

  const scopedIds = useMemo(
    () => new Set(scopedProjects.map((p) => p.id)),
    [scopedProjects]
  );

  const scopedRisks = useMemo(
    () =>
      risks.filter(
        (r) =>
          scopedIds.has(r.project_id) &&
          r.status !== 'Closed' &&
          (r.severity === 'Critical' || r.severity === 'High')
      ),
    [risks, scopedIds]
  );

  const scopedActions = useMemo(
    () =>
      actions.filter(
        (a) => scopedIds.has(a.project_id) && a.status !== 'Closed'
      ),
    [actions, scopedIds]
  );

  const scopedBudgets = useMemo(() => {
    if (selectedDepartmentId === 'ALL') return budgets;
    return budgets.filter((b) => b.department_id === selectedDepartmentId);
  }, [budgets, selectedDepartmentId]);

  const scopedKpis = useMemo(
    () =>
      computePortfolioKpis(
        scopedProjects,
        scopedRisks,
        scopedActions,
        scopedBudgets,
        campusFilter
      ),
    [scopedProjects, scopedRisks, scopedActions, scopedBudgets, campusFilter]
  );

  // Compute Health Score and prioritized Leadership Focus Queue matching active department/campus filters
  const reportHealth = useMemo(
    () =>
      computeEnterpriseHealthScore({
        projects: scopedProjects,
        risks: risks.filter((r) => scopedIds.has(r.project_id)),
        actions: actions.filter((a) => scopedIds.has(a.project_id)),
        budgets: scopedBudgets,
        operationalKpis: scopedOperationalKpis,
        snapshots: campusFilter === 'ALL' ? healthSnapshots : [],
        departmentId: activeDepartment?.id ?? null,
        campusFilter,
      }),
    [
      actions,
      activeDepartment?.id,
      campusFilter,
      healthSnapshots,
      risks,
      scopedBudgets,
      scopedIds,
      scopedOperationalKpis,
      scopedProjects,
    ]
  );

  const reportFocus = useMemo(
    () =>
      computeLeadershipFocusQueue({
        projects: scopedProjects,
        risks: risks.filter((r) => scopedIds.has(r.project_id)),
        actions: actions.filter((a) => scopedIds.has(a.project_id)),
      }),
    [actions, risks, scopedIds, scopedProjects]
  );

  // Summarize approved campus ceiling, allocated project budgets, spend, and reserve per campus in O(P + B)
  const campusFinancials = useMemo(() => {
    const approvedBudgets = scopedBudgets.filter((b) => b.status === 'Approved');
    const byCampus = new Map<Campus, { count: number; budget: number; spend: number }>();
    for (const p of scopedProjects) {
      const curr = byCampus.get(p.campus);
      if (curr) {
        curr.count += 1;
        curr.budget += p.approved_budget;
        curr.spend += p.actual_spend;
      } else {
        byCampus.set(p.campus, {
          count: 1,
          budget: p.approved_budget,
          spend: p.actual_spend,
        });
      }
    }

    const visibleCampuses = BUDGET_CAMPUS_ORDER.filter(
      (campus) => campusFilter === 'ALL' || campus === campusFilter
    );
    return visibleCampuses.map((campus) => {
      const totals = byCampus.get(campus);
      const ceiling = approvedBudgets.reduce(
        (a, b) => a + getBudgetAmountForCampus(b, 'approved', campus),
        0
      );
      const budget = totals?.budget ?? 0;
      const spend = totals?.spend ?? 0;
      return {
        campus,
        count: totals?.count ?? 0,
        ceiling,
        budget,
        spend,
        reserve: ceiling - budget,
        remaining: budget - spend,
      };
    });
  }, [campusFilter, scopedBudgets, scopedProjects]);

  const departmentFinancials = useMemo(() => {
    const visibleDepts = activeDepartment ? [activeDepartment] : departments;
    const byDept = new Map<string, { count: number; allocated: number; spend: number }>();
    for (const p of scopedProjects) {
      const curr = byDept.get(p.department_id);
      if (curr) {
        curr.count += 1;
        curr.allocated += p.approved_budget;
        curr.spend += p.actual_spend;
      } else {
        byDept.set(p.department_id, {
          count: 1,
          allocated: p.approved_budget,
          spend: p.actual_spend,
        });
      }
    }

    const ceilingByDept = new Map<string, number>();
    for (const b of budgets) {
      if (b.status !== 'Approved') continue;
      const amt = getBudgetAmountForCampus(b, 'approved', campusFilter);
      ceilingByDept.set(b.department_id, (ceilingByDept.get(b.department_id) ?? 0) + amt);
    }

    return visibleDepts.map((dept) => {
      const totals = byDept.get(dept.id);
      const ceiling = ceilingByDept.get(dept.id) ?? 0;
      const allocated = totals?.allocated ?? 0;
      const spend = totals?.spend ?? 0;
      return {
        dept,
        count: totals?.count ?? 0,
        ceiling,
        allocated,
        spend,
        remaining: ceiling - allocated,
      };
    });
  }, [departments, activeDepartment, scopedProjects, budgets, campusFilter]);

  const ledgerTotalPages = Math.max(1, Math.ceil(scopedProjects.length / ledgerPageSize));
  useEffect(() => {
    setLedgerPage(1);
  }, [campusFilter, selectedDepartmentId]);
  useEffect(() => {
    if (ledgerPage > ledgerTotalPages) setLedgerPage(ledgerTotalPages);
  }, [ledgerPage, ledgerTotalPages]);

  const displayedLedgerProjects = useMemo(() => {
    if (printingAll) return scopedProjects;
    const start = (Math.min(ledgerPage, ledgerTotalPages) - 1) * ledgerPageSize;
    return scopedProjects.slice(start, start + ledgerPageSize);
  }, [ledgerPage, ledgerPageSize, ledgerTotalPages, printingAll, scopedProjects]);

  // Trigger browser print dialog after expanding full ledger rows for complete board packs
  const handlePrint = () => {
    setPrintingAll(true);
    window.setTimeout(() => {
      window.print();
    }, 50);
  };

  const handleExportBoardCsv = () => {
    const headers = [
      'Code',
      'Department',
      'Initiative',
      'Campus',
      'Category',
      'Status',
      '% Complete',
      'Schedule',
      'Priority Score',
      'Project Manager',
      'Project Co-Owners',
      'Department Owners',
      'Approved Budget (NGN)',
      'Actual Spend (NGN)',
      'Remaining Variance (NGN)',
      'Procurement',
      'Next Milestone',
      'Target End Date',
    ];
    const rows = scopedProjects.map((p) => [
      p.project_code,
      getDepartmentName(p.department_id),
      p.name,
      p.campus,
      p.category || '',
      getRagLabel(p.rag_status),
      String(p.percent_complete),
      p.schedule_status,
      Number(p.priority_score || 0).toFixed(2),
      p.project_manager_name || '',
      (p.owner_names ?? []).join('; ') || p.owner_name || '',
      (p.owner_department_names ?? []).join('; '),
      String(Number(p.approved_budget || 0)),
      String(Number(p.actual_spend || 0)),
      String(Number(p.approved_budget || 0) - Number(p.actual_spend || 0)),
      p.procurement_status,
      p.next_milestone,
      p.target_end_date,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `GSL-Board-Pack-${getTodayIso()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Screen Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          {isOrgWide && (
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5">
              <Building2 className="h-3.5 w-3.5 text-slate-400" />
              <select
                value={selectedDepartmentId}
                onChange={(e) => setSelectedDepartmentId(e.target.value)}
                className="bg-transparent text-xs font-medium text-slate-800 focus:outline-none"
              >
                <option value="ALL">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <select
            value={campusFilter}
            onChange={(e) => setCampusFilter(e.target.value as Campus | 'ALL')}
            aria-label="Filter report by campus"
            className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-gsl-600 focus:bg-white focus:outline-none"
          >
            <option value="ALL">All Campuses</option>
            {BUDGET_CAMPUS_ORDER.map((c) => (
              <option key={c} value={c}>
                {getCampusBudgetLabel(c)}
              </option>
            ))}
          </select>

          {((isOrgWide && selectedDepartmentId !== 'ALL') || campusFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                if (isOrgWide) setSelectedDepartmentId('ALL');
                setCampusFilter('ALL');
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportBoardCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gsl-700 px-3.5 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-gsl-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / PDF
          </button>
        </div>
      </div>

      {/* Printable Board Report Body */}
      <div className="space-y-6 rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-5">
          <div className="flex items-center gap-3.5">
            <GslLogo className="h-11 w-11 shrink-0" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gsl-700">
                {GOVERNANCE_META.organization} ·{' '}
                {activeDepartment?.name ?? 'Enterprise Portfolio'}
              </p>
              <h3 className="text-lg font-semibold text-slate-900">
                Executive Portfolio Report
              </h3>
              <p className="text-xs text-slate-500">
                {activeDepartment?.name ?? 'All Departments'} ·{' '}
                {campusFilter === 'ALL' ? 'All Campuses' : getCampusBudgetLabel(campusFilter)} ·{' '}
                {formatDate(getTodayIso())}
              </p>
            </div>
          </div>
          <div className="text-right text-xs text-slate-500">
            <p className="font-medium text-slate-700">
              {GOVERNANCE_META.owner}
            </p>
            <p>{GOVERNANCE_META.version}</p>
          </div>
        </div>

        {/* 1-Page COO Executive Outcome Brief (Super Admin only) */}
        {isSuperAdmin && (
          <div className="rounded-xl border border-gsl-200 bg-gsl-50/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-gsl-700">
                  COO Executive Outcome Brief
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span
                    className={`text-2xl font-extrabold tabular-nums ${
                      reportHealth.hasData ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {reportHealth.hasData ? `${reportHealth.overallScore}%` : '—'}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      getHealthBandStyle(reportHealth.status).pill
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        getHealthBandStyle(reportHealth.status).dot
                      }`}
                    />
                    {reportHealth.status}
                  </span>
                  {reportHealth.hasData && reportHealth.trendDelta !== null && (
                    <span className="text-xs font-semibold text-slate-600">
                      ({reportHealth.trendDelta >= 0 ? '+' : ''}
                      {reportHealth.trendDelta}% vs prior snapshot)
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-2.5 text-right text-xs">
                <div>
                  <p className="text-slate-500">Capital Blocked by Decisions / Critical Risks</p>
                  <p className="text-base font-bold text-amber-800">
                    {formatCurrency(reportFocus.blockedCapitalNgn)} ({reportFocus.blockedProjectCount}{' '}
                    project{reportFocus.blockedProjectCount === 1 ? '' : 's'})
                  </p>
                </div>
                <MetricInfoTooltip
                  title="COO Executive Outcome Brief"
                  description="Executive health verdict and capital exposed across projects with Critical risks or overdue leadership actions."
                  formula="Weighted 5-pillar score (25% Strategic, 25% Delivery, 20% Budget, 15% Risk, 15% Operational) alongside summed budget of blocked initiatives."
                />
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {reportHealth.pillars.map((pillar) => {
                const pillarHasData = reportHealth.hasData && pillar.hasData !== false;
                return (
                  <div
                    key={pillar.key}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2"
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <p className="text-[10px] font-semibold uppercase text-slate-500">
                        {pillar.label} ({pillar.weightLabel})
                      </p>
                      <MetricInfoTooltip
                        title={`${pillar.label} (${pillar.weightLabel})`}
                        description={pillar.detail}
                        formula={`Contributes ${pillar.weightLabel} to the composite Enterprise Health Score.`}
                      />
                    </div>
                    <p
                      className={`mt-0.5 text-sm font-bold tabular-nums ${
                        pillarHasData ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      {pillarHasData ? `${pillar.score}%` : '—'}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Summary Numbers */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          {[
            {
              label: 'Total Projects',
              value: String(scopedKpis.totalProjects),
              description: 'Total initiatives included in this filtered board report.',
              formula: 'Count of scoped projects matching active department and campus filters.',
            },
            {
              label: 'Avg Completion',
              value: scopedKpis.totalProjects > 0 ? `${scopedKpis.avgPercentComplete}%` : '—',
              description: 'Average physical completion percentage across reported projects.',
              formula: 'ROUND(SUM(percent_complete) ÷ Total Projects).',
            },
            {
              label: 'Approved Ceiling',
              value: formatCurrency(scopedKpis.departmentBudgetCeiling, true),
              description: 'Authorized department budget ceiling for this report scope.',
              formula: 'SUM(approved_amount) across Approved department_budgets.',
            },
            {
              label: 'Allocated Budget',
              value: formatCurrency(scopedKpis.allocatedBudget, true),
              description: 'Sum of budgets allocated to individual projects in the report.',
              formula: 'SUM(approved_budget) across scoped projects.',
            },
            {
              label: 'Actual Spend',
              value: formatCurrency(scopedKpis.totalActualSpend, true),
              description: 'Total actual expenditure spent across reported projects to date.',
              formula: 'SUM(actual_spend) across scoped projects.',
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-medium text-slate-500">{stat.label}</p>
                <MetricInfoTooltip
                  title={stat.label}
                  description={stat.description}
                  formula={stat.formula}
                />
              </div>
              <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
                {stat.value}
              </p>
            </div>
          ))}
        </div>

        {/* Department Budget Governance Summary */}
        <div>
          <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Building2 className="h-4 w-4 text-gsl-700" />
            Department Budget Ceiling &amp; Utilization
          </h4>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Department</th>
                  <th className="px-4 py-2.5">Projects</th>
                  <th className="px-4 py-2.5">Approved Ceiling</th>
                  <th className="px-4 py-2.5">Allocated Budgets</th>
                  <th className="px-4 py-2.5">Actual Spend</th>
                  <th className="px-4 py-2.5">Unallocated Reserve</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {departmentFinancials.map((row) => (
                  <tr key={row.dept.id}>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      {row.dept.name} ({row.dept.code})
                    </td>
                    <td className="px-4 py-2.5">{row.count}</td>
                    <td className="px-4 py-2.5 font-semibold text-gsl-700">
                      {formatCurrency(row.ceiling)}
                    </td>
                    <td className="px-4 py-2.5 font-semibold">
                      {formatCurrency(row.allocated)}
                    </td>
                    <td className="px-4 py-2.5">{formatCurrency(row.spend)}</td>
                    <td
                      className={`px-4 py-2.5 font-semibold ${
                        row.remaining < 0 ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatCurrency(row.remaining)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <TablePagination
              totalItems={scopedProjects.length}
              currentPage={ledgerPage}
              pageSize={ledgerPageSize}
              onPageChange={setLedgerPage}
              onPageSizeChange={setLedgerPageSize}
              itemLabel="initiatives"
            />
          </div>
        </div>

        {/* Campus Financial Breakdown */}
        <div>
          <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <TrendingUp className="h-4 w-4 text-gsl-700" />
            Campus Financial Allocation Summary
          </h4>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Campus</th>
                  <th className="px-4 py-2.5">Initiatives</th>
                  <th className="px-4 py-2.5">Approved Ceiling</th>
                  <th className="px-4 py-2.5">Allocated Budget</th>
                  <th className="px-4 py-2.5">Actual Spend</th>
                  <th className="px-4 py-2.5">Unallocated Reserve</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {campusFinancials.map((row) => (
                  <tr key={row.campus}>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      {getCampusBudgetLabel(row.campus)}
                    </td>
                    <td className="px-4 py-2.5">{row.count}</td>
                    <td className="px-4 py-2.5 font-semibold text-gsl-700">
                      {formatCurrency(row.ceiling)}
                    </td>
                    <td className="px-4 py-2.5 font-semibold">
                      {formatCurrency(row.budget)}
                    </td>
                    <td className="px-4 py-2.5">{formatCurrency(row.spend)}</td>
                    <td
                      className={`px-4 py-2.5 font-semibold ${
                        row.reserve < 0 ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatCurrency(row.reserve)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <TablePagination
              totalItems={scopedProjects.length}
              currentPage={ledgerPage}
              pageSize={ledgerPageSize}
              onPageChange={setLedgerPage}
              onPageSizeChange={setLedgerPageSize}
              itemLabel="initiatives"
            />
          </div>
        </div>

        {/* High / Critical Risks */}
        <div>
          <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldAlert className="h-4 w-4 text-red-600" />
            Open High &amp; Critical Risks ({scopedRisks.length})
          </h4>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {scopedRisks.length === 0 ? (
              <p className="p-4 text-xs text-slate-400">
                No open High/Critical risks in this scope.
              </p>
            ) : (
              scopedRisks.map((r) => {
                const proj = projectMap.get(r.project_id);
                return (
                  <div key={r.id} className="p-3.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <SeverityBadge severity={r.severity} />
                      <DepartmentBadge name={getDepartmentName(r.department_id)} />
                      <span className="font-mono font-bold text-gsl-700">
                        {proj?.project_code}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {r.description}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-500">
                      Mitigation: {r.mitigation_plan} • Owner: {r.risk_owner}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Open Leadership Decisions */}
        <div>
          <h4 className="mb-3 text-sm font-bold text-slate-900">
            Pending Leadership Decisions ({scopedActions.length})
          </h4>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {scopedActions.length === 0 ? (
              <p className="p-4 text-xs text-slate-400">No open actions in this scope.</p>
            ) : (
              scopedActions.map((a) => {
                const proj = projectMap.get(a.project_id);
                return (
                  <div key={a.id} className="p-3.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <ActionStatusBadge status={a.status} />
                      <DepartmentBadge name={getDepartmentName(a.department_id)} />
                      <span className="font-mono font-bold text-gsl-700">
                        {proj?.project_code}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {a.decision_required}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-500">
                      Decision Owner: {a.decision_owner} • Due:{' '}
                      {formatDate(a.due_date)}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Portfolio Summary Table */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-900">
              Portfolio Schedule &amp; Budget Ledger ({scopedProjects.length})
            </h4>
            <button
              type="button"
              onClick={handleExportBoardCsv}
              className="no-print inline-flex items-center gap-1 text-xs font-semibold text-gsl-700 hover:underline"
            >
              <Download className="h-3.5 w-3.5" />
              Download Table CSV
            </button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Department</th>
                  <th className="px-3 py-2.5">Initiative</th>
                  <th className="px-3 py-2.5">Campus</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">%</th>
                  <th className="px-3 py-2.5">Budget</th>
                  <th className="px-3 py-2.5">Priority</th>
                  <th className="px-3 py-2.5">Next Milestone</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedLedgerProjects.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-3 py-6 text-center text-slate-400">
                      No initiatives match this filter.
                    </td>
                  </tr>
                ) : (
                  displayedLedgerProjects.map((p) => (
                    <tr key={p.id}>
                      <td className="px-3 py-2.5 font-mono font-bold text-gsl-700">
                        {p.project_code}
                      </td>
                      <td className="px-3 py-2.5">
                        <DepartmentBadge name={getDepartmentName(p.department_id)} />
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">
                        {p.name}
                      </td>
                      <td className="px-3 py-2.5">
                        <CampusBadge campus={p.campus} />
                      </td>
                      <td className="px-3 py-2.5">
                        <RagBadge status={p.rag_status} />
                      </td>
                      <td className="px-3 py-2.5 font-semibold">
                        {p.percent_complete}%
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        {formatCurrency(p.approved_budget)}
                      </td>
                      <td className="px-3 py-2.5 font-semibold tabular-nums">
                        {Number(p.priority_score || 0).toFixed(2)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{p.next_milestone}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            <TablePagination
              totalItems={scopedProjects.length}
              currentPage={ledgerPage}
              pageSize={ledgerPageSize}
              onPageChange={setLedgerPage}
              onPageSizeChange={setLedgerPageSize}
              itemLabel="initiatives"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
