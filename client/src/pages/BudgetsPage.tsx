// Department fiscal budgets with auto-summed campus allocations (Lekki, Anthony, Ikoyi, Anthos, All Campuses shared pool)
import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Coins,
  MapPin,
  Plus,
  Send,
  Trash2,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { BudgetStatusBadge, DepartmentBadge } from '../components/ui/Badges';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { MetricInfoTooltip } from '../components/ui/MetricInfoTooltip';
import { useAuth } from '../context/AuthContext';
import { usePortfolio } from '../context/PortfolioContext';
import {
  BUDGET_CAMPUS_ORDER,
  createEmptyCampusBudgets,
  formatCurrency,
  getBudgetAmountForCampus,
  getCampusBudgetLabel,
  normalizeCampusBudgets,
  sumCampusBudgets,
} from '../lib/formatters';
import { Campus, CampusBudgetMap, DepartmentBudget } from '../types/portfolio';

type CampusInputStrings = Record<Campus, string>;

function mapToInputStrings(map: CampusBudgetMap): CampusInputStrings {
  return {
    Lekki: map.Lekki > 0 ? String(map.Lekki) : '',
    Anthony: map.Anthony > 0 ? String(map.Anthony) : '',
    Ikoyi: map.Ikoyi > 0 ? String(map.Ikoyi) : '',
    Anthos: map.Anthos > 0 ? String(map.Anthos) : '',
    'All Campuses': map['All Campuses'] > 0 ? String(map['All Campuses']) : '',
  };
}

function inputStringsToMap(inputs: CampusInputStrings): CampusBudgetMap {
  const result = createEmptyCampusBudgets();
  for (const campus of BUDGET_CAMPUS_ORDER) {
    const parsed = Number(inputs[campus] || 0);
    result[campus] = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }
  return result;
}

export const BudgetsPage: React.FC = () => {
  const {
    departmentId,
    isSuperAdmin,
    isOrgWide,
    canProposeBudgets,
    canApproveBudgets,
  } = useAuth();
  const {
    departments,
    budgets,
    allVisibleBudgets,
    allVisibleProjects,
    selectedDepartmentId,
    setSelectedDepartmentId,
    getDepartmentName,
    getProfileName,
    submitDepartmentBudget,
    reviewDepartmentBudget,
    deleteDepartmentBudget,
  } = usePortfolio();

  // Optional campus filter scoping top KPIs and highlighted campus breakdown rows
  const [campusFilter, setCampusFilter] = useState<Campus | 'ALL'>('ALL');
  // Track expanded budget rows revealing per-campus financial breakdowns
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Proposal / Update modal state (editingBudget preserves primary key for in-place updates)
  const [proposalOpen, setProposalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<DepartmentBudget | null>(null);
  const [proposalDeptId, setProposalDeptId] = useState<string>('');
  const [fiscalPeriod, setFiscalPeriod] = useState<string>('2026/2027 Session');
  const [campusProposedInputs, setCampusProposedInputs] = useState<CampusInputStrings>(() =>
    mapToInputStrings(createEmptyCampusBudgets())
  );
  const [proposalNotes, setProposalNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  // Super Admin Review modal state approving/rejecting the whole department & all campus splits atomically
  const [reviewTarget, setReviewTarget] = useState<DepartmentBudget | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'Approved' | 'Rejected'>(
    'Approved'
  );
  const [campusApprovedInputs, setCampusApprovedInputs] = useState<CampusInputStrings>(() =>
    mapToInputStrings(createEmptyCampusBudgets())
  );
  const [reviewNotesInput, setReviewNotesInput] = useState<string>('');
  const [reviewBusy, setReviewBusy] = useState(false);

  // Delete confirmation modal state (Super Admin only)
  const [deleteTarget, setDeleteTarget] = useState<DepartmentBudget | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Scope visible budget rows by role and active department filter, sorted by period desc then department
  const visibleBudgets = useMemo(() => {
    const scoped = isOrgWide
      ? selectedDepartmentId === 'ALL'
        ? budgets
        : budgets.filter((b) => b.department_id === selectedDepartmentId)
      : budgets.filter((b) => b.department_id === departmentId);

    return [...scoped].sort((a, b) => {
      const periodCmp = b.fiscal_period.localeCompare(a.fiscal_period);
      if (periodCmp !== 0) return periodCmp;
      return getDepartmentName(a.department_id).localeCompare(
        getDepartmentName(b.department_id)
      );
    });
  }, [budgets, isOrgWide, selectedDepartmentId, departmentId, getDepartmentName]);

  // Index project allocations & actual spend per department AND per (department, campus)
  const projectRollups = useMemo(() => {
    const byDept = new Map<string, { allocated: number; spend: number }>();
    const byDeptCampus = new Map<string, { allocated: number; spend: number; count: number }>();

    allVisibleProjects.forEach((p) => {
      const alloc = Number(p.approved_budget || 0);
      const spend = Number(p.actual_spend || 0);

      const dCurr = byDept.get(p.department_id) ?? { allocated: 0, spend: 0 };
      byDept.set(p.department_id, {
        allocated: dCurr.allocated + alloc,
        spend: dCurr.spend + spend,
      });

      const dcKey = `${p.department_id}|${p.campus}`;
      const dcCurr = byDeptCampus.get(dcKey) ?? { allocated: 0, spend: 0, count: 0 };
      byDeptCampus.set(dcKey, {
        allocated: dcCurr.allocated + alloc,
        spend: dcCurr.spend + spend,
        count: dcCurr.count + 1,
      });
    });

    return { byDept, byDeptCampus };
  }, [allVisibleProjects]);

  // Compute approved fiscal ceiling, project allocations, spend, and unallocated reserve for top summary cards
  const metrics = useMemo(() => {
    const scopeDeptIds = new Set(
      isOrgWide
        ? selectedDepartmentId === 'ALL'
          ? departments.map((d) => d.id)
          : [selectedDepartmentId]
        : departmentId
        ? [departmentId]
        : []
    );

    const totalCeiling = visibleBudgets
      .filter((b) => b.status === 'Approved')
      .reduce((sum, b) => sum + getBudgetAmountForCampus(b, 'approved', campusFilter), 0);

    const scopedProjects = allVisibleProjects.filter((p) => {
      if (!scopeDeptIds.has(p.department_id)) return false;
      if (campusFilter !== 'ALL' && p.campus !== campusFilter) return false;
      return true;
    });
    const totalAllocated = scopedProjects.reduce(
      (sum, p) => sum + Number(p.approved_budget || 0),
      0
    );
    const totalSpend = scopedProjects.reduce(
      (sum, p) => sum + Number(p.actual_spend || 0),
      0
    );
    const pendingCount = visibleBudgets.filter(
      (b) => b.status === 'Pending Approval'
    ).length;

    return {
      totalCeiling,
      totalAllocated,
      totalSpend,
      unallocatedReserve: totalCeiling - totalAllocated,
      pendingCount,
    };
  }, [
    visibleBudgets,
    allVisibleProjects,
    departments,
    isOrgWide,
    selectedDepartmentId,
    departmentId,
    campusFilter,
  ]);

  // Live auto-summed totals inside the Proposal and Review modals
  const modalProposedMap = useMemo(
    () => inputStringsToMap(campusProposedInputs),
    [campusProposedInputs]
  );
  const modalProposedTotal = useMemo(
    () => sumCampusBudgets(modalProposedMap),
    [modalProposedMap]
  );

  const modalApprovedMap = useMemo(
    () => inputStringsToMap(campusApprovedInputs),
    [campusApprovedInputs]
  );
  const modalApprovedTotal = useMemo(
    () => sumCampusBudgets(modalApprovedMap),
    [modalApprovedMap]
  );

  // Detect if a newly typed (department, period) matches an already existing row
  const matchingExistingBudget = useMemo(() => {
    const norm = fiscalPeriod.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!proposalDeptId || !norm) return null;
    return (
      allVisibleBudgets.find(
        (b) =>
          b.department_id === proposalDeptId &&
          b.fiscal_period.trim().toLowerCase() === norm &&
          b.id !== editingBudget?.id
      ) ?? null
    );
  }, [allVisibleBudgets, editingBudget?.id, fiscalPeriod, proposalDeptId]);

  const isRowExpanded = (id: string) => expandedIds[id] ?? campusFilter !== 'ALL';

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !(prev[id] ?? campusFilter !== 'ALL'),
    }));
  };

  const allExpanded =
    visibleBudgets.length > 0 && visibleBudgets.every((b) => isRowExpanded(b.id));

  const toggleExpandAll = () => {
    const nextState = !allExpanded;
    const next: Record<string, boolean> = {};
    visibleBudgets.forEach((b) => {
      next[b.id] = nextState;
    });
    setExpandedIds(next);
  };

  // Open modal to edit an existing whole-department budget (with its campus breakdown) or propose a new one
  const openProposalModal = (existing?: DepartmentBudget) => {
    if (existing) {
      setEditingBudget(existing);
      setProposalDeptId(existing.department_id);
      setFiscalPeriod(existing.fiscal_period);
      const normalized = normalizeCampusBudgets(
        existing.campus_proposed_budgets,
        Number(existing.proposed_amount || 0)
      );
      setCampusProposedInputs(mapToInputStrings(normalized));
      setProposalNotes(existing.review_notes || '');
    } else {
      setEditingBudget(null);
      const defaultDept = isSuperAdmin
        ? selectedDepartmentId !== 'ALL'
          ? selectedDepartmentId
          : departments[0]?.id ?? ''
        : departmentId ?? '';
      const latestPeriod = allVisibleBudgets[0]?.fiscal_period || '2026/2027 Session';
      setProposalDeptId(defaultDept);
      setFiscalPeriod(latestPeriod);
      setCampusProposedInputs(mapToInputStrings(createEmptyCampusBudgets()));
      setProposalNotes('');
    }
    setProposalOpen(true);
  };

  // Persist auto-summed campus budgets in place (when editing) or create a new fiscal period
  const handleProposalSubmit = async (status: 'Draft' | 'Pending Approval') => {
    if (!proposalDeptId || !fiscalPeriod.trim()) return;
    setSubmitting(true);
    const ok = await submitDepartmentBudget(
      proposalDeptId,
      fiscalPeriod.trim(),
      modalProposedMap,
      status,
      proposalNotes.trim(),
      editingBudget?.id
    );
    setSubmitting(false);
    if (ok) {
      setProposalOpen(false);
      setEditingBudget(null);
    }
  };

  const openReviewModal = (
    budget: DepartmentBudget,
    decision: 'Approved' | 'Rejected'
  ) => {
    setReviewTarget(budget);
    setReviewDecision(decision);
    if (decision === 'Approved') {
      const seedMap =
        budget.status === 'Approved' && Number(budget.approved_amount || 0) > 0
          ? normalizeCampusBudgets(
              budget.campus_approved_budgets,
              Number(budget.approved_amount || 0)
            )
          : normalizeCampusBudgets(
              budget.campus_proposed_budgets,
              Number(budget.proposed_amount || 0)
            );
      setCampusApprovedInputs(mapToInputStrings(seedMap));
    } else {
      setCampusApprovedInputs(mapToInputStrings(createEmptyCampusBudgets()));
    }
    setReviewNotesInput(budget.review_notes || '');
  };

  // Persist Super Admin Approve/Reject decision and all campus approved ceilings atomically
  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;

    setReviewBusy(true);
    const ok = await reviewDepartmentBudget(
      reviewTarget.id,
      reviewDecision,
      reviewDecision === 'Approved' ? modalApprovedMap : createEmptyCampusBudgets(),
      reviewNotesInput.trim()
    );
    setReviewBusy(false);
    if (ok) {
      setReviewTarget(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const ok = await deleteDepartmentBudget(deleteTarget.id);
    setDeleting(false);
    if (ok) setDeleteTarget(null);
  };

  return (
    <div className="space-y-5">
      {/* Compact filter & action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {isOrgWide && (
            <select
              value={selectedDepartmentId}
              onChange={(e) => setSelectedDepartmentId(e.target.value)}
              aria-label="Filter budgets by department"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-xs focus:border-gsl-600 focus:outline-none"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shadow-xs">
            <MapPin className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={campusFilter}
              onChange={(e) => {
                setCampusFilter(e.target.value as Campus | 'ALL');
                setExpandedIds({});
              }}
              aria-label="Filter budgets by campus"
              className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Campuses (Whole Dept)</option>
              {BUDGET_CAMPUS_ORDER.map((c) => (
                <option key={c} value={c}>
                  {getCampusBudgetLabel(c)}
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
                setExpandedIds({});
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}

          {visibleBudgets.length > 0 && (
            <button
              type="button"
              onClick={toggleExpandAll}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 shadow-xs transition hover:bg-slate-50 hover:text-slate-900"
            >
              {allExpanded ? 'Collapse Campuses' : 'Expand Campuses'}
            </button>
          )}

          <span className="text-xs tabular-nums text-slate-500">
            {visibleBudgets.length} {visibleBudgets.length === 1 ? 'department budget' : 'department budgets'}
          </span>
        </div>

        {canProposeBudgets && (
          <button
            type="button"
            onClick={() => openProposalModal()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gsl-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-gsl-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Propose Budget
          </button>
        )}
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {campusFilter === 'ALL'
                ? 'Approved Ceiling'
                : `${campusFilter === 'All Campuses' ? 'Shared Pool' : campusFilter} Ceiling`}
            </span>
            <div className="flex items-center gap-1.5">
              <Wallet className="h-4 w-4 text-gsl-700" />
              <MetricInfoTooltip
                title="Approved Budget Ceiling"
                description="Total authorized spending limit rolled up from campus budgets across visible departments."
                formula="Auto-summed from campus_approved_budgets across Approved department_budgets (scoped by active department and campus filter)."
              />
            </div>
          </div>
          <p className="mt-2.5 text-2xl font-bold tabular-nums tracking-tight text-slate-900">
            {formatCurrency(metrics.totalCeiling)}
          </p>
          {metrics.pendingCount > 0 && (
            <p className="mt-1 text-[11px] font-medium text-amber-700">
              {metrics.pendingCount} awaiting approval
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Allocated to Projects
            </span>
            <div className="flex items-center gap-1.5">
              <Coins className="h-4 w-4 text-slate-600" />
              <MetricInfoTooltip
                title="Allocated to Projects"
                description="Combined project-level approved budgets across initiatives in the active department and campus scope."
                formula="SUM(approved_budget) across scoped projects."
              />
            </div>
          </div>
          <p className="mt-2.5 text-2xl font-bold tabular-nums tracking-tight text-slate-900">
            {formatCurrency(metrics.totalAllocated)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Actual Spend
            </span>
            <MetricInfoTooltip
              title="Actual Spend to Date"
              description="Cumulative expenditure recorded across scoped projects alongside overall allocation burn rate."
              formula="SUM(actual_spend) across scoped projects; percentage = (Actual Spend ÷ Allocated) × 100%."
            />
          </div>
          <p className="mt-2.5 text-2xl font-bold tabular-nums tracking-tight text-slate-900">
            {formatCurrency(metrics.totalSpend)}
          </p>
          <p className="mt-1 text-[11px] tabular-nums text-slate-500">
            {metrics.totalAllocated > 0
              ? `${Math.round((metrics.totalSpend / metrics.totalAllocated) * 100)}% utilized`
              : 'No allocation'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Unallocated Reserve
            </span>
            <MetricInfoTooltip
              title="Unallocated Ceiling Reserve"
              description="Remaining budget headroom not yet committed to projects. Negative values indicate over-allocation."
              formula="Approved Ceiling − Allocated to Projects for the active department and campus scope."
            />
          </div>
          <p
            className={`mt-2.5 text-2xl font-bold tabular-nums tracking-tight ${
              metrics.unallocatedReserve < 0 ? 'text-red-600' : 'text-emerald-700'
            }`}
          >
            {formatCurrency(metrics.unallocatedReserve)}
          </p>
        </div>
      </div>

      {/* Expandable Department -> Campus Budgets Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
          <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Department &amp; Campuses</th>
              <th className="px-4 py-3">Period</th>
              <th className="px-4 py-3 text-right">Proposed</th>
              <th className="px-4 py-3 text-right">Approved Ceiling</th>
              <th className="px-4 py-3 text-right">Allocated / Spend</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Notes</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visibleBudgets.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-slate-400">
                  No department budgets recorded yet.
                </td>
              </tr>
            ) : (
              visibleBudgets.map((budget) => {
                const campusProposed = normalizeCampusBudgets(
                  budget.campus_proposed_budgets,
                  Number(budget.proposed_amount || 0)
                );
                const campusApproved =
                  budget.status === 'Approved'
                    ? normalizeCampusBudgets(
                        budget.campus_approved_budgets,
                        Number(budget.approved_amount || 0)
                      )
                    : createEmptyCampusBudgets();

                const rowProposed = getBudgetAmountForCampus(budget, 'proposed', campusFilter);
                const rowApproved = getBudgetAmountForCampus(budget, 'approved', campusFilter);

                const deptStats =
                  campusFilter === 'ALL'
                    ? projectRollups.byDept.get(budget.department_id) ?? {
                        allocated: 0,
                        spend: 0,
                      }
                    : projectRollups.byDeptCampus.get(
                        `${budget.department_id}|${campusFilter}`
                      ) ?? { allocated: 0, spend: 0 };

                const overCeiling =
                  budget.status === 'Approved' && deptStats.allocated > rowApproved;
                // Department Admins may only update non-approved proposals (matching DB RLS); Super Admin can update any row
                const canUpdateRow =
                  canProposeBudgets &&
                  (isSuperAdmin ||
                    (budget.department_id === departmentId && budget.status !== 'Approved'));

                const isExpanded = isRowExpanded(budget.id);
                const activeCampusMap =
                  budget.status === 'Approved' ? campusApproved : campusProposed;
                const activeCampusPills = BUDGET_CAMPUS_ORDER.filter(
                  (c) => activeCampusMap[c] > 0
                );

                return (
                  <React.Fragment key={budget.id}>
                    <tr className="transition-colors hover:bg-slate-50/70">
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            onClick={() => toggleExpanded(budget.id)}
                            className="mt-0.5 rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                            aria-label={
                              isExpanded
                                ? 'Collapse campus breakdown'
                                : 'Expand campus breakdown'
                            }
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <DepartmentBadge
                              name={getDepartmentName(budget.department_id)}
                            />
                            {activeCampusPills.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {activeCampusPills.map((c) => (
                                  <span
                                    key={c}
                                    className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-slate-600"
                                  >
                                    <span>{c === 'All Campuses' ? 'Shared' : c}:</span>
                                    <span className="font-semibold text-slate-800">
                                      {formatCurrency(activeCampusMap[c], true)}
                                    </span>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 align-top font-semibold text-slate-900">
                        {budget.fiscal_period}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right align-top font-medium tabular-nums text-slate-700">
                        {formatCurrency(rowProposed)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right align-top font-semibold tabular-nums text-gsl-800">
                        {formatCurrency(rowApproved)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right align-top tabular-nums">
                        <p
                          className={`font-semibold ${
                            overCeiling ? 'text-red-600' : 'text-slate-900'
                          }`}
                        >
                          {formatCurrency(deptStats.allocated)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatCurrency(deptStats.spend)} spent
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <BudgetStatusBadge status={budget.status} />
                      </td>
                      <td className="max-w-xs px-4 py-3.5 align-top text-slate-600">
                        <p className="line-clamp-2">{budget.review_notes || '—'}</p>
                        {budget.submitted_by && (
                          <p className="mt-0.5 text-[10px] text-slate-400">
                            {getProfileName(budget.submitted_by)}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                        <div className="inline-flex items-center gap-1.5">
                          {canUpdateRow && (
                            <button
                              type="button"
                              onClick={() => openProposalModal(budget)}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
                            >
                              Update
                            </button>
                          )}

                          {canApproveBudgets && (
                            <>
                              <button
                                type="button"
                                onClick={() => openReviewModal(budget, 'Approved')}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-700"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Approve
                              </button>
                              {budget.status !== 'Rejected' && (
                                <button
                                  type="button"
                                  onClick={() => openReviewModal(budget, 'Rejected')}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 transition hover:bg-red-100"
                                >
                                  <XCircle className="h-3 w-3" />
                                  Reject
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(budget)}
                                className="rounded-lg p-1 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                                title="Delete budget"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Expanded Campus Sub-Rows rolled up into this whole Department budget */}
                    {isExpanded &&
                      BUDGET_CAMPUS_ORDER.filter(
                        (c) => campusFilter === 'ALL' || campusFilter === c
                      ).map((campus) => {
                        const cProposed = campusProposed[campus];
                        const cApproved = campusApproved[campus];
                        const cStats = projectRollups.byDeptCampus.get(
                          `${budget.department_id}|${campus}`
                        ) ?? { allocated: 0, spend: 0, count: 0 };
                        const cRemaining = cApproved - cStats.allocated;
                        const cOverrun =
                          budget.status === 'Approved' && cStats.allocated > cApproved;
                        const deptTotalForShare =
                          budget.status === 'Approved'
                            ? Number(budget.approved_amount || 0)
                            : Number(budget.proposed_amount || 0);
                        const sharePct =
                          deptTotalForShare > 0
                            ? Math.round(
                                ((budget.status === 'Approved' ? cApproved : cProposed) /
                                  deptTotalForShare) *
                                  100
                              )
                            : 0;

                        return (
                          <tr
                            key={`${budget.id}-${campus}`}
                            className="bg-slate-50/55 text-[11px]"
                          >
                            <td className="py-2.5 pl-12 pr-4">
                              <div className="flex items-center gap-2">
                                <span className="h-1.5 w-1.5 rounded-full bg-gsl-600/70" />
                                <span className="font-medium text-slate-800">
                                  {getCampusBudgetLabel(campus)}
                                </span>
                                <span className="rounded bg-white px-1.5 py-0.5 text-[10px] tabular-nums text-slate-500 ring-1 ring-slate-200/80">
                                  {sharePct}%
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-slate-400">
                              {cStats.count} {cStats.count === 1 ? 'project' : 'projects'}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-slate-600">
                              {formatCurrency(cProposed)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-right font-medium tabular-nums text-gsl-800">
                              {formatCurrency(cApproved)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                              <span
                                className={
                                  cOverrun
                                    ? 'font-semibold text-red-600'
                                    : 'font-medium text-slate-800'
                                }
                              >
                                {formatCurrency(cStats.allocated)}
                              </span>
                              <span className="ml-1.5 text-slate-400">
                                ({formatCurrency(cStats.spend, true)} spent)
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 tabular-nums" colSpan={3}>
                              {budget.status === 'Approved' ? (
                                <span
                                  className={`font-medium ${
                                    cRemaining < 0 ? 'text-red-600' : 'text-emerald-700'
                                  }`}
                                >
                                  {cRemaining < 0 ? 'Over by ' : 'Reserve: '}
                                  {formatCurrency(Math.abs(cRemaining))}
                                </span>
                              ) : (
                                <span className="text-slate-400">Awaiting approval</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Unified Proposal / Update Modal with Auto-Summed Campus Allocations */}
      {proposalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="animate-modal-in max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <h3 className="text-base font-semibold text-slate-900">
                {editingBudget ? 'Update Department Budget' : 'Propose Department Budget'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setProposalOpen(false);
                  setEditingBudget(null);
                }}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {matchingExistingBudget && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {editingBudget
                    ? `A budget already exists for ${getDepartmentName(proposalDeptId)} (${matchingExistingBudget.fiscal_period}). Choose another period or update that record directly.`
                    : `A budget already exists for ${getDepartmentName(proposalDeptId)} (${matchingExistingBudget.fiscal_period}) — saving will update it instead of creating a duplicate.`}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Department
                  </label>
                  {isSuperAdmin && !editingBudget ? (
                    <select
                      value={proposalDeptId}
                      onChange={(e) => setProposalDeptId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-gsl-600 focus:outline-none"
                    >
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800">
                      {getDepartmentName(proposalDeptId)}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Fiscal Period
                  </label>
                  <input
                    type="text"
                    required
                    value={fiscalPeriod}
                    onChange={(e) => setFiscalPeriod(e.target.value)}
                    placeholder="2026/2027 Session"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-gsl-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Campus Allocations Grid (auto-sums to whole department total) */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    Campus Budget Breakdown (NGN)
                  </span>
                  <span className="text-[11px] text-slate-500">Auto-summed</span>
                </div>

                <div className="space-y-2">
                  {BUDGET_CAMPUS_ORDER.map((campus) => {
                    const numericVal = modalProposedMap[campus];
                    const share =
                      modalProposedTotal > 0
                        ? Math.round((numericVal / modalProposedTotal) * 100)
                        : 0;
                    return (
                      <div
                        key={campus}
                        className="grid grid-cols-12 items-center gap-2"
                      >
                        <label
                          htmlFor={`propose-${campus}`}
                          className="col-span-6 flex items-center justify-between text-xs font-medium text-slate-700"
                        >
                          <span>{getCampusBudgetLabel(campus)}</span>
                          <span className="text-[10px] tabular-nums text-slate-400">
                            {share}%
                          </span>
                        </label>
                        <div className="col-span-6">
                          <input
                            id={`propose-${campus}`}
                            type="number"
                            min={0}
                            step="any"
                            placeholder="0"
                            value={campusProposedInputs[campus]}
                            onChange={(e) =>
                              setCampusProposedInputs((prev) => ({
                                ...prev,
                                [campus]: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-right text-xs font-medium tabular-nums text-slate-900 focus:border-gsl-600 focus:outline-none"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-200/80 pt-2.5">
                  <span className="text-xs font-semibold text-slate-700">
                    Whole Department Total
                  </span>
                  <span className="text-sm font-bold tabular-nums text-gsl-800">
                    {formatCurrency(modalProposedTotal)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={proposalNotes}
                  onChange={(e) => setProposalNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-gsl-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => {
                  setProposalOpen(false);
                  setEditingBudget(null);
                }}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  submitting ||
                  !fiscalPeriod.trim() ||
                  Boolean(editingBudget && matchingExistingBudget)
                }
                onClick={() => handleProposalSubmit('Draft')}
                className="rounded-lg border border-gsl-200 bg-gsl-50 px-3.5 py-2 text-xs font-semibold text-gsl-800 transition hover:bg-gsl-100 disabled:opacity-50"
              >
                {editingBudget ? 'Save Draft' : 'Save as Draft'}
              </button>
              <button
                type="button"
                disabled={
                  submitting ||
                  !fiscalPeriod.trim() ||
                  Boolean(editingBudget && matchingExistingBudget)
                }
                onClick={() => handleProposalSubmit('Pending Approval')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gsl-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-gsl-800 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {editingBudget ? 'Update & Submit' : 'Submit for Approval'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Super Admin Review Modal (approves all campus splits + whole department ceiling together) */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleReviewSubmit}
            className="animate-modal-in max-h-[92vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <h3 className="text-base font-semibold text-slate-900">
                {reviewDecision === 'Approved'
                  ? 'Approve Department Budget'
                  : 'Reject Budget Proposal'}
              </h3>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-slate-900">
                {getDepartmentName(reviewTarget.department_id)} · {reviewTarget.fiscal_period}
              </span>
              <span className="tabular-nums text-slate-600">
                Proposed:{' '}
                <strong className="text-slate-900">
                  {formatCurrency(Number(reviewTarget.proposed_amount || 0))}
                </strong>
              </span>
            </div>

            {reviewDecision === 'Approved' && (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
                <div className="mb-2 grid grid-cols-12 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <span className="col-span-5">Campus</span>
                  <span className="col-span-3 text-right">Proposed</span>
                  <span className="col-span-4 text-right">Approved (NGN)</span>
                </div>

                <div className="space-y-2">
                  {BUDGET_CAMPUS_ORDER.map((campus) => {
                    const proposedMap = normalizeCampusBudgets(
                      reviewTarget.campus_proposed_budgets,
                      Number(reviewTarget.proposed_amount || 0)
                    );
                    return (
                      <div
                        key={campus}
                        className="grid grid-cols-12 items-center gap-2"
                      >
                        <label
                          htmlFor={`approve-${campus}`}
                          className="col-span-5 text-xs font-medium text-slate-700"
                        >
                          {getCampusBudgetLabel(campus)}
                        </label>
                        <span className="col-span-3 text-right text-xs tabular-nums text-slate-500">
                          {formatCurrency(proposedMap[campus], true)}
                        </span>
                        <div className="col-span-4">
                          <input
                            id={`approve-${campus}`}
                            type="number"
                            min={0}
                            step="any"
                            placeholder="0"
                            value={campusApprovedInputs[campus]}
                            onChange={(e) =>
                              setCampusApprovedInputs((prev) => ({
                                ...prev,
                                [campus]: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-right text-xs font-semibold tabular-nums text-slate-900 focus:border-gsl-600 focus:outline-none"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-200/80 pt-2.5">
                  <span className="text-xs font-semibold text-slate-700">
                    Approved Department Ceiling
                  </span>
                  <span className="text-sm font-bold tabular-nums text-emerald-700">
                    {formatCurrency(modalApprovedTotal)}
                  </span>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Review Notes
              </label>
              <textarea
                rows={2}
                value={reviewNotesInput}
                onChange={(e) => setReviewNotesInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-gsl-600 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={reviewBusy}
                className={`rounded-lg px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-50 ${
                  reviewDecision === 'Approved'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {reviewBusy
                  ? 'Saving...'
                  : reviewDecision === 'Approved'
                  ? 'Approve Whole Budget'
                  : 'Reject'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Budget"
        message={`Delete the ${deleteTarget?.fiscal_period} budget for ${getDepartmentName(deleteTarget?.department_id)}?`}
        confirmLabel="Delete"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
