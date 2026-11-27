// Super Admin Leadership Focus priority queue and Root-Cause Blocker Breakdown panel
import React from 'react';
import { AlertOctagon, ArrowUpRight, Flame, Lock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { BlockerBreakdownItem, LeadershipFocusItem } from '../../types/portfolio';
import { CampusBadge, DepartmentBadge } from '../ui/Badges';

interface LeadershipFocusPanelProps {
  focusItems: LeadershipFocusItem[];
  blockedCapitalNgn: number;
  blockedProjectCount: number;
  blockerBreakdown: BlockerBreakdownItem[];
  getDepartmentName: (id: string | null | undefined) => string;
}

export const LeadershipFocusPanel: React.FC<LeadershipFocusPanelProps> = ({
  focusItems,
  blockedCapitalNgn,
  blockedProjectCount,
  blockerBreakdown,
  getDepartmentName,
}) => {
  return (
    <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
      {/* Left 2 Columns: Top urgency-ranked leadership decisions & critical blockers */}
      <div className="flex flex-col rounded-xl border border-slate-200/80 bg-white shadow-xs xl:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-red-600" />
            <h3 className="text-sm font-semibold text-slate-900">Leadership Focus</h3>
          </div>

          <div className="flex items-center gap-3">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200/80 bg-amber-50/70 px-2.5 py-1 text-xs font-medium tabular-nums text-amber-900">
              <Lock className="h-3 w-3 text-amber-700" />
              <span>
                Blocked: <strong>{formatCurrency(blockedCapitalNgn, true)}</strong> ({blockedProjectCount})
              </span>
            </div>
            <Link
              to="/governance"
              className="inline-flex items-center gap-0.5 text-xs font-medium text-gsl-700 hover:underline"
            >
              Register <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {focusItems.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-slate-400">
              No overdue decisions or critical blockers.
            </div>
          ) : (
            focusItems.map((item, idx) => (
              <div
                key={item.id}
                className="flex flex-wrap items-start justify-between gap-3 px-5 py-3 transition hover:bg-slate-50/60"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-800 text-[10px] font-semibold text-white">
                      {idx + 1}
                    </span>
                    <Link
                      to={`/projects/${item.projectId}`}
                      className="font-mono text-xs font-semibold text-gsl-700 hover:underline"
                    >
                      {item.projectCode}
                    </Link>
                    <DepartmentBadge name={getDepartmentName(item.departmentId)} />
                    <CampusBadge campus={item.campus} />
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      {item.blockerCategory}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        item.daysOverdue > 0 || item.kind === 'risk'
                          ? 'bg-red-50 text-red-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {item.statusLabel}
                    </span>
                  </div>

                  <p className="text-xs font-medium text-slate-900">{item.title}</p>
                  <p className="text-[11px] text-slate-500">
                    {item.impactNote} · Owner: <span className="font-medium text-slate-700">{item.owner}</span>
                  </p>
                </div>

                <div className="shrink-0 text-right tabular-nums">
                  <p className="text-xs font-semibold text-slate-900">
                    {formatCurrency(item.budgetExposed, true)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatDate(item.dueDate)}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Right Column: Root-Cause Blocker Breakdown */}
      <div className="flex flex-col rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <AlertOctagon className="h-4 w-4 text-amber-600" />
          <h3 className="text-sm font-semibold text-slate-900">Blocker Root Causes</h3>
        </div>

        {blockerBreakdown.length === 0 ? (
          <div className="flex flex-1 items-center justify-center py-10 text-xs text-slate-400">
            No active blockers.
          </div>
        ) : (
          <div className="space-y-3.5">
            {blockerBreakdown.map((b) => (
              <div key={b.category} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">{b.category}</span>
                  <span className="tabular-nums text-slate-500">
                    <strong className="text-slate-800">{b.count}</strong> ({b.sharePct}%) ·{' '}
                    {formatCurrency(b.blockedCapitalNgn, true)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gsl-700 transition-all duration-300"
                    style={{ width: `${b.sharePct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
