// Super Admin Department Performance & Intervention Scorecard table
import React from 'react';
import { ArrowDownRight, ArrowUpRight, Building2, RotateCcw } from 'lucide-react';
import { getHealthBandStyle } from '../../lib/executiveMetrics';
import { DepartmentScorecardRow } from '../../types/portfolio';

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
    <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-gsl-700" />
          <h3 className="text-sm font-semibold text-slate-900">Department Scorecard</h3>
        </div>

        {selectedDepartmentId !== 'ALL' && (
          <button
            type="button"
            onClick={() => onSelectDepartment('ALL')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <RotateCcw className="h-3 w-3" />
            All Departments
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-100 text-left text-xs">
          <thead className="bg-slate-50/70 text-[11px] font-medium uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Department</th>
              <th className="px-4 py-2.5 text-center">Health</th>
              <th className="px-4 py-2.5 text-center">Trend</th>
              <th className="px-4 py-2.5 text-center">Strategic</th>
              <th className="px-4 py-2.5 text-center">Delivery</th>
              <th className="px-4 py-2.5 text-center">Burn Delta</th>
              <th className="px-4 py-2.5 text-center">Crit / Overdue</th>
              <th className="px-4 py-2.5">Intervention</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                  No departments available in this scope.
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const style = getHealthBandStyle(row.status);
                const isSelected = selectedDepartmentId === row.department.id;
                const deltaPositive = row.trendDelta !== null && row.trendDelta >= 0;
                const hasProjects = row.projectCount > 0;

                return (
                  <tr
                    key={row.department.id}
                    onClick={() =>
                      onSelectDepartment(isSelected ? 'ALL' : row.department.id)
                    }
                    className={`cursor-pointer transition ${
                      isSelected ? 'bg-gsl-50/60' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                      <span className="inline-flex items-center gap-2">
                        {row.department.name}
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                          {row.projectCount}
                        </span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums">
                      {row.hasData ? (
                        <span className={`text-sm font-bold ${style.text}`}>
                          {row.overallScore}%
                        </span>
                      ) : (
                        <span className="text-sm font-medium text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums">
                      {!row.hasData || row.trendDelta === null ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-0.5 font-medium ${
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
                    <td className="px-4 py-3 text-center font-medium tabular-nums text-slate-700">
                      {hasProjects ? (
                        `${row.strategicScore}%`
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center font-medium tabular-nums text-slate-700">
                      {hasProjects ? (
                        `${row.deliveryScore}%`
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums">
                      {hasProjects ? (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                            row.burnDeltaPct > 15
                              ? 'bg-red-50 text-red-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {row.burnDeltaPct > 0 ? `+${row.burnDeltaPct}%` : `${row.burnDeltaPct}%`}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums">
                      {row.hasData ? (
                        <span
                          className={`font-semibold ${
                            row.criticalRisks + row.overdueActions > 0
                              ? 'text-red-600'
                              : 'text-emerald-700'
                          }`}
                        >
                          {row.criticalRisks} / {row.overdueActions}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="max-w-sm px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${style.pill}`}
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
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
