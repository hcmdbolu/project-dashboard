import React, { useEffect, useMemo, useState } from 'react';
// Icons for SLA metrics, edit/create/delete buttons, and modal close
import { Activity, Edit3, Plus, Trash2, X } from 'lucide-react';
import { CampusBadge, DepartmentBadge } from '../components/ui/Badges';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { MetricInfoTooltip } from '../components/ui/MetricInfoTooltip';
import { TablePagination } from '../components/ui/TablePagination';
import { useAuth } from '../context/AuthContext';
import { usePortfolio } from '../context/PortfolioContext';
// Shared KPI attainment formula (handles both higher-better and lower-better SLAs)
import { computeKpiAttainmentPct } from '../lib/executiveMetrics';
import {
  BUDGET_CAMPUS_ORDER,
  CAMPUSES,
  getCampusBudgetLabel,
  getTodayIso,
} from '../lib/formatters';
import { Campus, DepartmentOperationalKpi } from '../types/portfolio';

export const OperationalKpisPage: React.FC = () => {
  // Pull caller role permissions and department assignment
  const {
    departmentId,
    isSuperAdmin,
    isOrgWide,
    canCreateProject,
    canDeleteProject,
  } = useAuth();
  // Pull scoped KPIs, department lookup helpers, and CRUD actions from PortfolioContext
  const {
    departments,
    operationalKpis,
    selectedDepartmentId,
    setSelectedDepartmentId,
    getDepartmentName,
    upsertOperationalKpi,
    deleteOperationalKpi,
  } = usePortfolio();

  // Campus filter & pagination state for narrowing the operational KPI ledger
  const [campusFilter, setCampusFilter] = useState<Campus | 'ALL'>('ALL');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);
  // Create/Edit modal visibility and active editing record
  const [modalOpen, setModalOpen] = useState(false);
  const [editingKpi, setEditingKpi] = useState<DepartmentOperationalKpi | null>(null);

  // Controlled form state for logging or updating a monthly operational KPI
  const [deptId, setDeptId] = useState<string>(departmentId ?? '');
  const [campus, setCampus] = useState<Campus>('All Campuses');
  const [metricName, setMetricName] = useState('');
  const [unit, setUnit] = useState('%');
  const [targetValue, setTargetValue] = useState('95');
  const [actualValue, setActualValue] = useState('');
  const [higherIsBetter, setHigherIsBetter] = useState(true);
  const [periodMonth, setPeriodMonth] = useState(getTodayIso().slice(0, 7));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Delete confirmation modal state
  const [confirmDelete, setConfirmDelete] = useState<DepartmentOperationalKpi | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Filter operational KPIs by selected campus
  const filteredKpis = useMemo(() => {
    return operationalKpis.filter((k) => {
      if (campusFilter !== 'ALL' && k.campus !== campusFilter) return false;
      return true;
    });
  }, [campusFilter, operationalKpis]);

  // Compute average % target attainment across currently visible KPIs
  const avgAttainment = useMemo(() => {
    if (filteredKpis.length === 0) return 0;
    const sum = filteredKpis.reduce((acc, k) => acc + computeKpiAttainmentPct(k), 0);
    return Math.round(sum / filteredKpis.length);
  }, [filteredKpis]);

  const totalPages = Math.max(1, Math.ceil(filteredKpis.length / pageSize));
  useEffect(() => {
    setPage(1);
  }, [campusFilter, selectedDepartmentId]);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const paginatedKpis = useMemo(() => {
    const start = (Math.min(page, totalPages) - 1) * pageSize;
    return filteredKpis.slice(start, start + pageSize);
  }, [filteredKpis, page, pageSize, totalPages]);

  // Reset form fields and open modal for creating a new operational KPI
  const openCreate = () => {
    setEditingKpi(null);
    setDeptId(
      isSuperAdmin
        ? selectedDepartmentId !== 'ALL'
          ? selectedDepartmentId
          : departments[0]?.id ?? ''
        : departmentId ?? ''
    );
    setCampus('All Campuses');
    setMetricName('');
    setUnit('%');
    setTargetValue('95');
    setActualValue('');
    setHigherIsBetter(true);
    setPeriodMonth(getTodayIso().slice(0, 7));
    setNotes('');
    setModalOpen(true);
  };

  // Preload form fields from an existing KPI row and open modal for editing
  const openEdit = (kpi: DepartmentOperationalKpi) => {
    setEditingKpi(kpi);
    setDeptId(kpi.department_id);
    setCampus(kpi.campus);
    setMetricName(kpi.metric_name);
    setUnit(kpi.unit);
    setTargetValue(String(kpi.target_value));
    setActualValue(String(kpi.actual_value));
    setHigherIsBetter(kpi.higher_is_better);
    setPeriodMonth(kpi.period_month);
    setNotes(kpi.notes || '');
    setModalOpen(true);
  };

  // Persist new or updated operational KPI via PortfolioContext (Supabase or Demo Mode)
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptId || !metricName.trim()) return;
    setSaving(true);
    const ok = await upsertOperationalKpi(
      {
        department_id: deptId,
        campus,
        metric_name: metricName.trim(),
        unit: unit.trim() || '%',
        target_value: Number(targetValue) || 0,
        actual_value: Number(actualValue) || 0,
        higher_is_better: higherIsBetter,
        period_month: periodMonth.trim(),
        notes: notes.trim(),
      },
      editingKpi?.id
    );
    setSaving(false);
    if (ok) {
      setModalOpen(false);
      setEditingKpi(null);
    }
  };

  // Delete confirmed KPI row
  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    const ok = await deleteOperationalKpi(confirmDelete.id);
    setDeleting(false);
    if (ok) setConfirmDelete(null);
  };

  return (
    <div className="space-y-5">
      {/* Compact Scope Filters & Create Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          {isOrgWide && (
            <select
              value={selectedDepartmentId}
              onChange={(e) => setSelectedDepartmentId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-gsl-600 focus:bg-white focus:outline-none"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={campusFilter}
            onChange={(e) => setCampusFilter(e.target.value as Campus | 'ALL')}
            aria-label="Filter operational KPIs by campus"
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

        {canCreateProject && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gsl-700 px-3.5 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-gsl-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Log KPI
          </button>
        )}
      </div>

      {/* Top 3 summary cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Tracked Metrics
            </span>
            <div className="flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-gsl-700" />
              <MetricInfoTooltip
                title="Tracked Metrics"
                description="Count of monthly operational metrics currently visible under your department and campus filters."
                formula="Count of scoped rows in department_operational_kpis."
              />
            </div>
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
            {filteredKpis.length}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Avg Attainment
            </span>
            <MetricInfoTooltip
              title="Average Target Attainment"
              description="Mean target achievement across all visible operational SLAs, feeding the Operational Performance pillar."
              formula="Higher-is-better: (Actual ÷ Target) × 100%; Lower-is-better (e.g. MTTR): (Target ÷ Actual) × 100%, capped at 100%."
            />
          </div>
          <p
            className={`mt-2 text-2xl font-semibold tabular-nums ${
              filteredKpis.length === 0
                ? 'text-slate-400'
                : avgAttainment >= 90
                ? 'text-emerald-700'
                : avgAttainment >= 75
                ? 'text-amber-700'
                : 'text-red-600'
            }`}
          >
            {filteredKpis.length > 0 ? `${avgAttainment}%` : '—'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Below Target
            </span>
            <MetricInfoTooltip
              title="Metrics Below Target"
              description="Count of SLA metrics falling below 95% target attainment so operational gaps stand out quickly."
              formula="Count of visible department_operational_kpis where computeKpiAttainmentPct(kpi) < 95."
            />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
            {filteredKpis.filter((k) => computeKpiAttainmentPct(k) < 95).length}
          </p>
        </div>
      </div>

      {/* Operational KPI Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Department &amp; Campus</th>
              <th className="px-4 py-3">Period</th>
              <th className="px-4 py-3">Operational Metric</th>
              <th className="px-4 py-3 text-right">Target</th>
              <th className="px-4 py-3 text-right">Actual</th>
              <th className="px-4 py-3 text-center">Attainment</th>
              <th className="px-4 py-3">Commentary</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {paginatedKpis.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                  No operational KPIs recorded in this scope.
                </td>
              </tr>
            ) : (
              paginatedKpis.map((kpi) => {
                const attainment = computeKpiAttainmentPct(kpi);
                // Restrict editing to Super Admin or Dept Admin/PM within their own department
                const canEdit =
                  canCreateProject && (isSuperAdmin || kpi.department_id === departmentId);
                // Restrict deletion to Super Admin or scoped Department Admin
                const canDelete = canDeleteProject({ department_id: kpi.department_id });

                return (
                  <tr key={kpi.id} className="hover:bg-slate-50/75">
                    <td className="px-4 py-3.5 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <DepartmentBadge name={getDepartmentName(kpi.department_id)} />
                        <CampusBadge campus={kpi.campus} />
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-top font-mono text-slate-600">
                      {kpi.period_month}
                    </td>
                    <td className="px-4 py-3.5 align-top font-semibold text-slate-900">
                      {kpi.metric_name}
                      <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                        ({kpi.higher_is_better ? 'Higher better' : 'Lower better'})
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right align-top text-slate-600">
                      {kpi.target_value} {kpi.unit}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right align-top font-bold text-slate-900">
                      {kpi.actual_value} {kpi.unit}
                    </td>
                    <td className="px-4 py-3.5 text-center align-top">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                          attainment >= 95
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : attainment >= 80
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : 'border-red-200 bg-red-50 text-red-700'
                        }`}
                      >
                        {attainment}%
                      </span>
                    </td>
                    <td className="max-w-xs px-4 py-3.5 align-top text-slate-600">
                      {kpi.notes || '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                      <div className="inline-flex items-center gap-1">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEdit(kpi)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-gsl-700"
                            title="Edit KPI"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(kpi)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            title="Delete KPI"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        <TablePagination
          totalItems={filteredKpis.length}
          currentPage={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          itemLabel="KPIs"
        />
      </div>

      {/* Create / Edit Operational KPI Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleSave}
            className="animate-modal-in w-full max-w-lg space-y-4 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingKpi ? 'Update Operational KPI' : 'Log Department Operational KPI'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Department *
                </label>
                {isSuperAdmin ? (
                  <select
                    required
                    value={deptId}
                    onChange={(e) => setDeptId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="mt-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold">
                    {getDepartmentName(deptId)}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Campus</label>
                <select
                  value={campus}
                  onChange={(e) => setCampus(e.target.value as Campus)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                >
                  {CAMPUSES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Metric Name *
              </label>
              <input
                type="text"
                required
                value={metricName}
                onChange={(e) => setMetricName(e.target.value)}
                placeholder="e.g. Campus Wi-Fi Uptime"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Period</label>
                <input
                  type="month"
                  required
                  value={periodMonth}
                  onChange={(e) => setPeriodMonth(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Target *</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Actual *</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={actualValue}
                  onChange={(e) => setActualValue(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Unit</label>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="%, hrs, count"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={higherIsBetter}
                    onChange={(e) => setHigherIsBetter(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-gsl-700"
                  />
                  Higher value is better
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-gsl-700 px-4 py-2 text-xs font-semibold text-white hover:bg-gsl-800 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save KPI'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Modal */}
      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Delete Operational KPI"
        message={`Delete "${confirmDelete?.metric_name}" (${confirmDelete?.period_month})?`}
        confirmLabel="Delete"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
};
