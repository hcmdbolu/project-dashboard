// Bar chart comparing initiative volume across each Greensprings campus
import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BUDGET_CAMPUS_ORDER, getCampusBudgetLabel } from '../../lib/formatters';
import { Project } from '../../types/portfolio';

// Scoped projects array rendered by campus
interface ProjectsByCampusChartProps {
  projects: Project[];
}

// Vertical bar chart seeding every known campus at zero before counting active projects
export const ProjectsByCampusChart: React.FC<ProjectsByCampusChartProps> = ({
  projects,
}) => {
  const data = useMemo(() => {
    const counts: Record<string, number> = {};
    // Pre-populate all official campuses so empty sites still appear cleanly on the axis
    BUDGET_CAMPUS_ORDER.forEach((c) => {
      counts[c] = 0;
    });
    projects.forEach((p) => {
      counts[p.campus] = (counts[p.campus] ?? 0) + 1;
    });

    return BUDGET_CAMPUS_ORDER.map((campus) => ({
      campus: campus === 'All Campuses' ? 'Shared' : campus,
      fullLabel: getCampusBudgetLabel(campus),
      count: counts[campus] ?? 0,
    }));
  }, [projects]);

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
      <h3 className="mb-3 text-sm font-semibold text-slate-900">Projects by Campus</h3>

      {projects.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-12 text-sm text-slate-400">
          No project data available
        </div>
      ) : (
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="campus"
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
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
                labelFormatter={(_label, payload) =>
                  payload?.[0]?.payload?.fullLabel ?? _label
                }
                formatter={(value: number) => [`${value} projects`, 'Count']}
              />
              <Bar dataKey="count" fill="#14532d" radius={[6, 6, 0, 0]} maxBarSize={44} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};
