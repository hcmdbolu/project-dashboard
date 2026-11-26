import React from 'react';
// Icons for trend direction, department header, and clearing department filter
import { ArrowDownRight, ArrowUpRight, Building2, RotateCcw } from 'lucide-react';
import { getHealthBandStyle } from '../../lib/executiveMetrics';
import { DepartmentScorecardRow } from '../../types/portfolio';

// Props for side-by-side Department Performance & Intervention Scorecard
interface DepartmentScorecardTableProps {
  rows: DepartmentScorecardRow[];
  selectedDepartmentId: string | 'ALL';
  onSelectDepartment: (deptId: string | 'ALL') => void;
}

export const DepartmentScorecardTable: React.FC<DepartmentScorecardTableProps> = ({
  rows,
  selectedDepartmentId,
  onSelectDepartment,
}) => {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Section header with reset button when isolated to a single department */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="rounded-lg bg-gsl-50 p-1.5 text-gsl-700">
            <Building2 className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Department Performance &amp; Intervention Scorecard
            </h3>
            <p className="text-xs text-slate-500">
              Ranked lowest-to-highest health so intervention priorities surface first. Click a
              row to isolate that department.
            </p>
          </div>
        </div>

        {selectedDepartmentId !== 'ALL' && (
          <button
            type="button"
            onClick={() => onSelectDepartment('ALL')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Show All Departments
          </button>
        )}
      </div>

      {/* Responsive comparison table across operational departments */}
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3 text-center">Health Score</th>
              <th className="px-4 py-3 text-center">Trend</th>
              <th className="px-4 py-3 text-center">Strategic</th>
              <th className="px-4 py-3 text-center">Delivery</th>
              <th className="px-4 py-3 text-center">Burn vs. Progress</th>
              <th className="px-4 py-3 text-center">Crit Risks / Overdue</th>
              <th className="px-4 py-3">Status &amp; Primary Intervention Note</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => {
              const style = getHealthBandStyle(row.status);
              const isSelected = selectedDepartmentId === row.department.id;
              const deltaPositive = row.trendDelta !== null && row.trendDelta >= 0;

              return (
                <tr
                  key={row.department.id}
                  // Clicking toggles dashboard filtering to/from this department
                  onClick={() =>
                    onSelectDepartment(isSelected ? 'ALL' : row.department.id)
                  }
                  className={`cursor-pointer transition ${
                    isSelected ? 'bg-gsl-50/70' : 'hover:bg-slate-50/80'
                  }`}
                >
                  <td className="whitespace-nowrap px-4 py-3 font-bold text-slate-900">
                    <span className="inline-flex items-center gap-2">
                      {row.department.name}
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                        {row.projectCount} proj
                      </span>
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className={`text-sm font-extrabold ${style.text}`}>
                      {row.overallScore}%
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    {row.trendDelta === null ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-0.5 font-semibold ${
                          deltaPositive ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {deltaPositive ? (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowDownRight className="h-3.5 w-3.5" />
                        )}
                        {deltaPositive ? '+' : ''}
                        {row.trendDelta}%
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center font-semibold text-slate-700">
                    {row.strategicScore}%
                  </td>
                  <td className="px-4 py-3 text-center font-semibold text-slate-700">
                    {row.deliveryScore}%
                  </td>
                  <td className="px-4 py-3 text-center">
                    {/* Highlight in red when budget burn leads physical progress by > 15% */}
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        row.burnDeltaPct > 15
                          ? 'bg-red-50 text-red-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {row.burnDeltaPct > 0 ? `+${row.burnDeltaPct}%` : `${row.burnDeltaPct}%`}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={`font-bold ${
                        row.criticalRisks + row.overdueActions > 0
                          ? 'text-red-600'
                          : 'text-emerald-700'
                      }`}
                    >
                      {row.criticalRisks} crit / {row.overdueActions} overdue
                    </span>
                  </td>
                  <td className="max-w-sm px-4 py-3">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${style.pill}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                      {row.status}
                    </span>
                    <p
                      className="mt-1 truncate text-[11px] text-slate-500"
                      title={row.topActionNote}
                    >
                      {row.topActionNote}
                    </p>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
