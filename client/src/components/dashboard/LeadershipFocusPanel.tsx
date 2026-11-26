import React from 'react';
// Icons for root-cause panel, governance link arrow, urgency flame, and blocked capital lock
import { AlertOctagon, ArrowUpRight, Flame, Lock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { BlockerBreakdownItem, LeadershipFocusItem } from '../../types/portfolio';
import { CampusBadge, DepartmentBadge } from '../ui/Badges';

// Props for Today's Leadership Focus queue and Root-Cause Blocker Breakdown panel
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
    <section className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      {/* Left 2 Columns: Top 5 urgency-ranked leadership decisions & critical blockers */}
      <div className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm xl:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="rounded-lg bg-red-50 p-1.5 text-red-600">
              <Flame className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Today&apos;s Leadership Focus — Priority Decisions &amp; Blockers
              </h3>
              <p className="text-xs text-slate-500">
                Ranked by Priority Score, Days Overdue, and Capital Exposed
              </p>
            </div>
          </div>

          {/* Total Naira budget stalled across blocked projects + link to full governance register */}
          <div className="flex items-center gap-3">
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
              <Lock className="h-3.5 w-3.5 text-amber-700" />
              <span>
                Blocked Capital: <strong>{formatCurrency(blockedCapitalNgn, true)}</strong> (
                {blockedProjectCount} project{blockedProjectCount === 1 ? '' : 's'})
              </span>
            </div>
            <Link
              to="/governance"
              className="inline-flex items-center gap-1 text-xs font-semibold text-gsl-700 hover:underline"
            >
              Register <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Ordered queue of urgent leadership items */}
        <div className="divide-y divide-slate-100">
          {focusItems.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-400">
              No overdue decisions or critical blockers in the active scope.
            </div>
          ) : (
            focusItems.map((item, idx) => (
              <div
                key={item.id}
                className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/75"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  {/* Metadata badges: urgency rank, project link, dept, campus, blocker type, status */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                      {idx + 1}
                    </span>
                    <Link
                      to={`/projects/${item.projectId}`}
                      className="font-mono text-xs font-bold text-gsl-700 hover:underline"
                    >
                      {item.projectCode}
                    </Link>
                    <DepartmentBadge name={getDepartmentName(item.departmentId)} />
                    <CampusBadge campus={item.campus} />
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                      {item.blockerCategory}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        item.daysOverdue > 0 || item.kind === 'risk'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {item.statusLabel}
                    </span>
                  </div>

                  {/* Decision or risk title + delay impact and accountable owner */}
                  <p className="text-xs font-semibold text-slate-900">{item.title}</p>
                  <p className="text-[11px] text-slate-600">
                    Impact: {item.impactNote} • Waiting on: <strong>{item.owner}</strong>
                  </p>
                </div>

                {/* Right-aligned budget at stake and target/due date */}
                <div className="shrink-0 text-right">
                  <p className="text-xs font-bold text-slate-900">
                    {formatCurrency(item.budgetExposed, true)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Due {formatDate(item.dueDate)}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Right Column: Root-Cause Blocker Breakdown showing why targets are slipping */}
      <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2.5">
          <span className="rounded-lg bg-amber-50 p-1.5 text-amber-700">
            <AlertOctagon className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Root-Cause Blocker Breakdown
            </h3>
            <p className="text-xs text-slate-500">
              What is preventing target achievement
            </p>
          </div>
        </div>

        {blockerBreakdown.length === 0 ? (
          <div className="flex flex-1 items-center justify-center py-10 text-xs text-slate-400">
            Zero active blockers in this scope.
          </div>
        ) : (
          <div className="space-y-3.5">
            {blockerBreakdown.map((b) => (
              <div key={b.category} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">{b.category}</span>
                  <span className="text-slate-600">
                    <strong>{b.count}</strong> ({b.sharePct}%) •{' '}
                    <span className="font-medium text-slate-800">
                      {formatCurrency(b.blockedCapitalNgn, true)}
                    </span>
                  </span>
                </div>
                {/* Horizontal percentage bar proportional to blocker share */}
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gsl-700"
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
