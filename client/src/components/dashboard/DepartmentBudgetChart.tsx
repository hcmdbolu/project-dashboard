// Grouped bar chart comparing each department's approved ceiling, project allocations, and actual spend
import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatCurrency,
  getBudgetAmountForCampus,
  getCampusBudgetLabel,
} from '../../lib/formatters';
import { Campus, Department, DepartmentBudget, Project } from '../../types/portfolio';

// Scoped departments, fiscal envelopes, and projects needed for financial rollup
interface DepartmentBudgetChartProps {
  departments: Department[];
  budgets: DepartmentBudget[];
  projects: Project[];
  campusFilter?: Campus | 'ALL';
}

// Three-series bar chart highlighting budget headroom vs. execution burn per department
export const DepartmentBudgetChart: React.FC<DepartmentBudgetChartProps> = ({
  departments,
  budgets,
  projects,
  campusFilter = 'ALL',
}) => {
  // Pre-aggregate ceilings, allocations, and spend in O(B + P) instead of O(D x (B + P))
  const data = useMemo(() => {
    const ceilingByDept = new Map<string, number>();
    for (const b of budgets) {
      if (b.status !== 'Approved') continue;
      const amt = getBudgetAmountForCampus(b, 'approved', campusFilter);
      ceilingByDept.set(b.department_id, (ceilingByDept.get(b.department_id) ?? 0) + amt);
    }

    const projectTotalsByDept = new Map<string, { allocated: number; spend: number }>();
    for (const p of projects) {
      const curr = projectTotalsByDept.get(p.department_id);
      const alloc = Number(p.approved_budget || 0);
      const spend = Number(p.actual_spend || 0);
      if (curr) {
        curr.allocated += alloc;
        curr.spend += spend;
      } else {
        projectTotalsByDept.set(p.department_id, { allocated: alloc, spend });
      }
    }

    return departments.map((dept) => {
      const totals = projectTotalsByDept.get(dept.id);
      return {
        department: dept.name,
        Ceiling: ceilingByDept.get(dept.id) ?? 0,
        Allocated: totals?.allocated ?? 0,
        Spend: totals?.spend ?? 0,
      };
    });
  }, [budgets, campusFilter, departments, projects]);

  const hasAnyValues = useMemo(
    () => data.some((d) => d.Ceiling > 0 || d.Allocated > 0 || d.Spend > 0),
    [data]
  );

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
      <h3 className="mb-3 text-sm font-semibold text-slate-900">
        Department Budget vs. Spend
        {campusFilter !== 'ALL' ? ` · ${getCampusBudgetLabel(campusFilter)}` : ''}
      </h3>

      {!hasAnyValues ? (
        <div className="flex flex-1 items-center justify-center py-12 text-sm text-slate-400">
          No budget or spend data in this scope
        </div>
      ) : (
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="department"
                tick={{ fontSize: 11, fill: '#334155' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v: number) => formatCurrency(v, true)}
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: '#f1f5f9' }}
                contentStyle={{
                  borderRadius: '0.75rem',
                  borderColor: '#e2e8f0',
                  fontSize: '12px',
                }}
                formatter={(value: number) => formatCurrency(value)}
              />
              <Legend
                verticalAlign="bottom"
                height={30}
                formatter={(v) => (
                  <span className="text-[11px] font-medium text-slate-700">{v}</span>
                )}
              />
              <Bar dataKey="Ceiling" fill="#1b4332" radius={[4, 4, 0, 0]} maxBarSize={26} />
              <Bar dataKey="Allocated" fill="#2d6a4f" radius={[4, 4, 0, 0]} maxBarSize={26} />
              <Bar dataKey="Spend" fill="#64748b" radius={[4, 4, 0, 0]} maxBarSize={26} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};
