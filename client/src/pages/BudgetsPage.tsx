// Department fiscal envelope proposals, Super Admin ceiling approvals, and utilization tracking page
import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Coins,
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
import { formatCurrency } from '../lib/formatters';
import { DepartmentBudget } from '../types/portfolio';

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
    allVisibleProjects,
    selectedDepartmentId,
    setSelectedDepartmentId,
    getDepartmentName,
    getProfileName,
    submitDepartmentBudget,
    reviewDepartmentBudget,
    deleteDepartmentBudget,
  } = usePortfolio();

  // Proposal modal state; editingBudget tracks an existing record so updates always modify it in place
  const [proposalOpen, setProposalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<DepartmentBudget | null>(null);
  const [proposalDeptId, setProposalDeptId] = useState<string>('');
  const [fiscalPeriod, setFiscalPeriod] = useState<string>('2026/2027 Session');
  const [proposedAmount, setProposedAmount] = useState<string>('');
  const [proposalNotes, setProposalNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  // Review modal state used by Super Admin when approving or rejecting a budget envelope
  const [reviewTarget, setReviewTarget] = useState<DepartmentBudget | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'Approved' | 'Rejected'>(
    'Approved'
  );
  const [approvedAmountInput, setApprovedAmountInput] = useState<string>('');
  const [reviewNotesInput, setReviewNotesInput] = useState<string>('');
  const [reviewBusy, setReviewBusy] = useState(false);

  // Delete confirmation modal state (Super Admin only)
  const [deleteTarget, setDeleteTarget] = useState<DepartmentBudget | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Scope visible budget rows by role and active department filter, sorted consistently by period desc then department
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
      .reduce((sum, b) => sum + Number(b.approved_amount || 0), 0);

    const scopedProjects = allVisibleProjects.filter((p) =>
      scopeDeptIds.has(p.department_id)
    );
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
  ]);

  // Index project allocations & spend by department ID
  const allocatedByDept = useMemo(() => {
    const map = new Map<string, { allocated: number; spend: number }>();
    allVisibleProjects.forEach((p) => {
      const current = map.get(p.department_id) ?? { allocated: 0, spend: 0 };
      map.set(p.department_id, {
        allocated: current.allocated + Number(p.approved_budget || 0),
        spend: current.spend + Number(p.actual_spend || 0),
      });
    });
    return map;
  }, [allVisibleProjects]);

  // Detect if a newly typed (department, period) matches an already existing row
  const matchingExistingBudget = useMemo(() => {
    const norm = fiscalPeriod.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!proposalDeptId || !norm) return null;
    return (
      budgets.find(
        (b) =>
          b.department_id === proposalDeptId &&
          b.fiscal_period.trim().toLowerCase() === norm &&
          b.id !== editingBudget?.id
      ) ?? null
    );
  }, [budgets, editingBudget?.id, fiscalPeriod, proposalDeptId]);

  // Open modal either to edit an existing budget in place or propose a new period
  const openProposalModal = (existing?: DepartmentBudget) => {
    if (existing) {
      setEditingBudget(existing);
      setProposalDeptId(existing.department_id);
      setFiscalPeriod(existing.fiscal_period);
      setProposedAmount(String(existing.proposed_amount));
      setProposalNotes(existing.review_notes || '');
    } else {
      setEditingBudget(null);
      const defaultDept = isSuperAdmin
        ? selectedDepartmentId !== 'ALL'
          ? selectedDepartmentId
          : departments[0]?.id ?? ''
        : departmentId ?? '';
      const latestPeriod = budgets[0]?.fiscal_period || '2026/2027 Session';
      setProposalDeptId(defaultDept);
      setFiscalPeriod(latestPeriod);
      setProposedAmount('');
      setProposalNotes('');
    }
    setProposalOpen(true);
  };

  // Validate amount and update existing budget (via editingBudget.id) or create a new budget row
  const handleProposalSubmit = async (status: 'Draft' | 'Pending Approval') => {
    const parsedAmount = Number(proposedAmount);
    if (
      !proposalDeptId ||
      !fiscalPeriod.trim() ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount < 0
    ) {
      return;
    }
    setSubmitting(true);
    const ok = await submitDepartmentBudget(
      proposalDeptId,
      fiscalPeriod.trim(),
      parsedAmount,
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
    setApprovedAmountInput(
      decision === 'Approved'
        ? String(budget.proposed_amount || budget.approved_amount || 0)
        : '0'
    );
    setReviewNotesInput(budget.review_notes || '');
  };

  // Persist Super Admin Approve/Reject decision and approved Naira ceiling
  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    const parsedApproved =
      reviewDecision === 'Approved' ? Number(approvedAmountInput) : 0;
    if (!Number.isFinite(parsedApproved) || parsedApproved < 0) return;

    setReviewBusy(true);
    const ok = await reviewDepartmentBudget(
      reviewTarget.id,
      reviewDecision,
      parsedApproved,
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
      {/* Compact action bar */}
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
          <span className="text-xs text-slate-500">
            {visibleBudgets.length} {visibleBudgets.length === 1 ? 'record' : 'records'}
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
              Approved Ceiling
            </span>
            <div className="flex items-center gap-1.5">
              <Wallet className="h-4 w-4 text-gsl-700" />
              <MetricInfoTooltip
                title="Approved Budget Ceiling"
                description="Total department spending envelope authorized by Super Admin for the visible scope."
                formula="SUM(approved_amount) across department_budgets where status = Approved."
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
                description="Combined project-level approved budgets across initiatives in the active department scope."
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
              : '0% utilized'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Unallocated Reserve
            </span>
            <MetricInfoTooltip
              title="Unallocated Ceiling Reserve"
              description="Remaining departmental budget headroom not yet committed to individual projects. Negative values indicate over-allocation."
              formula="Approved Budget Ceiling − Allocated to Projects."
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

      {/* Budgets Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
          <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Department</th>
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
                const deptStats = allocatedByDept.get(budget.department_id) ?? {
                  allocated: 0,
                  spend: 0,
                };
                const overCeiling =
                  budget.status === 'Approved' &&
                  deptStats.allocated > Number(budget.approved_amount || 0);
                // Department Admins may only update non-approved proposals (matching DB RLS); Super Admin can update any row
                const canUpdateRow =
                  canProposeBudgets &&
                  (isSuperAdmin ||
                    (budget.department_id === departmentId && budget.status !== 'Approved'));

                return (
                  <tr key={budget.id} className="transition-colors hover:bg-slate-50/70">
                    <td className="px-4 py-3.5 align-top">
                      <DepartmentBadge
                        name={getDepartmentName(budget.department_id)}
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-top font-semibold text-slate-900">
                      {budget.fiscal_period}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right align-top font-medium tabular-nums text-slate-700">
                      {formatCurrency(Number(budget.proposed_amount || 0))}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right align-top font-semibold tabular-nums text-gsl-800">
                      {formatCurrency(Number(budget.approved_amount || 0))}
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
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Proposal / Update Modal */}
      {proposalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
          <div className="animate-modal-in w-full max-w-lg rounded-xl border border-slate-200/80 bg-white p-6 shadow-xl">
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

              <div className="grid grid-cols-2 gap-3">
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
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Proposed Ceiling (NGN)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    required
                    value={proposedAmount}
                    onChange={(e) => setProposedAmount(e.target.value)}
                    placeholder="0"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs tabular-nums text-slate-900 focus:border-gsl-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Notes
                </label>
                <textarea
                  rows={3}
                  value={proposalNotes}
                  onChange={(e) => setProposalNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-gsl-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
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
                disabled={submitting || !proposedAmount || Boolean(editingBudget && matchingExistingBudget)}
                onClick={() => handleProposalSubmit('Draft')}
                className="rounded-lg border border-gsl-200 bg-gsl-50 px-3.5 py-2 text-xs font-semibold text-gsl-800 transition hover:bg-gsl-100 disabled:opacity-50"
              >
                {editingBudget ? 'Save Draft' : 'Save as Draft'}
              </button>
              <button
                type="button"
                disabled={submitting || !proposedAmount || Boolean(editingBudget && matchingExistingBudget)}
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

      {/* Super Admin Review Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleReviewSubmit}
            className="animate-modal-in w-full max-w-md space-y-4 rounded-xl border border-slate-200/80 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <h3 className="text-base font-semibold text-slate-900">
                {reviewDecision === 'Approved'
                  ? 'Approve Budget Ceiling'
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

            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
              <p className="font-semibold text-slate-900">
                {getDepartmentName(reviewTarget.department_id)} •{' '}
                {reviewTarget.fiscal_period}
              </p>
              <p className="mt-1 tabular-nums">
                Proposed: <strong>{formatCurrency(Number(reviewTarget.proposed_amount || 0))}</strong>
              </p>
            </div>

            {reviewDecision === 'Approved' && (
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Approved Ceiling (NGN)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  required
                  value={approvedAmountInput}
                  onChange={(e) => setApprovedAmountInput(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold tabular-nums text-slate-900 focus:border-gsl-600 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Review Notes
              </label>
              <textarea
                rows={3}
                value={reviewNotesInput}
                onChange={(e) => setReviewNotesInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-gsl-600 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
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
                  ? 'Approve'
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
