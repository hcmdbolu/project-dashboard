// Responsive KPI grid rendering interactive drill-down cards and unified status pills
import React from 'react';
import {
  Activity,
  Banknote,
  CalendarClock,
  ClipboardList,
  FolderCheck,
  Landmark,
  Layers,
  PiggyBank,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { formatCurrency } from '../../lib/formatters';
import { KpiMetricKey, PortfolioKpis } from '../../types/portfolio';
import { MetricInfoTooltip } from '../ui/MetricInfoTooltip';

// Aggregated KPI figures and drill-down click handler passed from ExecutiveDashboardPage
interface KpiGridProps {
  kpis: PortfolioKpis;
  onSelectKpi: (metric: KpiMetricKey) => void;
}

// Render summary cards linking each executive KPI to the corresponding KpiDrillDownModal view
export const KpiGrid: React.FC<KpiGridProps> = ({ kpis, onSelectKpi }) => {
  // Compute percentage of project-allocated funds spent so far
  const utilization =
    kpis.allocatedBudget > 0
      ? Math.round((kpis.totalActualSpend / kpis.allocatedBudget) * 100)
      : 0;

  // Four clickable status pills embedded inside the unified Project Status Breakdown card
  const statusBreakdown: Array<{
    key: KpiMetricKey;
    meaning: string;
    count: number;
    containerClass: string;
    dotClass: string;
    textClass: string;
  }> = [
    {
      key: 'completed',
      meaning: 'Completed',
      count: kpis.completedProjects,
      containerClass:
        'border-blue-200/80 bg-blue-50/60 hover:border-blue-300 hover:bg-blue-50',
      dotClass: 'bg-blue-600',
      textClass: 'text-blue-800',
    },
    {
      key: 'on_track',
      meaning: 'On Track',
      count: kpis.onTrackProjects,
      containerClass:
        'border-emerald-200/80 bg-emerald-50/60 hover:border-emerald-300 hover:bg-emerald-50',
      dotClass: 'bg-emerald-600',
      textClass: 'text-emerald-800',
    },
    {
      key: 'attention_needed',
      meaning: 'Attention Needed',
      count: kpis.attentionNeededProjects,
      containerClass:
        'border-amber-200/80 bg-amber-50/60 hover:border-amber-300 hover:bg-amber-50',
      dotClass: 'bg-amber-500',
      textClass: 'text-amber-800',
    },
    {
      key: 'at_risk',
      meaning: 'Critical / At Risk',
      count: kpis.criticalProjects,
      containerClass:
        'border-red-200/80 bg-red-50/60 hover:border-red-300 hover:bg-red-50',
      dotClass: 'bg-red-600',
      textClass: 'text-red-800',
    },
  ];

  // Helper rendering a single clickable KPI tile with calm hover state and top-right info button
  const renderStandardCard = (card: {
    key: KpiMetricKey;
    label: string;
    value: string;
    subtext?: string;
    subtextTone?: string;
    infoDescription: string;
    infoFormula: string;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
    spanClass?: string;
  }) => {
    const Icon = card.icon;
    return (
      <button
        key={card.key}
        type="button"
        onClick={() => onSelectKpi(card.key)}
        className={`group flex cursor-pointer flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition hover:border-gsl-600/45 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-gsl-600/20 ${
          card.spanClass ?? ''
        }`}
      >
        <div className="flex w-full items-start justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 transition-colors group-hover:text-gsl-700">
            {card.label}
          </span>
          <div className="flex items-center gap-1.5">
            <span className={`rounded-lg border p-1.5 ${card.accent}`}>
              <Icon className="h-3.5 w-3.5" />
            </span>
            <MetricInfoTooltip
              title={card.label}
              description={card.infoDescription}
              formula={card.infoFormula}
            />
          </div>
        </div>
        <div className="mt-3 w-full">
          <p className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
            {card.value}
          </p>
          {card.subtext && (
            <p
              className={`mt-1 truncate text-xs tabular-nums ${card.subtextTone ?? 'text-slate-500'}`}
              title={card.subtext}
            >
              {card.subtext}
            </p>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
      {/* Row 1: Total Projects + Unified Status Breakdown + Average Completion */}
      {renderStandardCard({
        key: 'total_projects',
        label: 'Total Projects',
        value: String(kpis.totalProjects),
        infoDescription:
          'Total number of initiatives currently visible under your role, department, and campus filters.',
        infoFormula: 'Count of scoped rows in projects. Click card to inspect or export the full list.',
        icon: FolderCheck,
        accent: 'bg-gsl-50 text-gsl-700 border-gsl-200/70',
      })}

      {/* Unified Project Status Breakdown Card (keyboard + click accessible) */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelectKpi('total_projects')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectKpi('total_projects');
          }
        }}
        className="group flex cursor-pointer flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition hover:border-gsl-600/45 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-gsl-600/20 sm:col-span-2"
      >
        <div className="flex w-full items-center justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 transition-colors group-hover:text-gsl-700">
            Status Breakdown
          </span>
          <div className="flex items-center gap-1.5">
            <span className="rounded-lg border border-gsl-200/70 bg-gsl-50 p-1.5 text-gsl-700">
              <Layers className="h-3.5 w-3.5" />
            </span>
            <MetricInfoTooltip
              title="Status Breakdown"
              description="Groups active initiatives into four executive health buckets: Completed, On Track, Attention Needed, and Critical / At Risk."
              formula="Counts scoped projects by rag_status (and marks 100% or Schedule = Completed under Completed). Click any pill to filter the drill-down modal."
            />
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {statusBreakdown.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={(e) => {
                // Stop propagation so clicking an individual pill opens that status instead of all projects
                e.stopPropagation();
                onSelectKpi(item.key);
              }}
              className={`flex flex-col justify-between rounded-lg border px-2.5 py-2 text-left transition ${item.containerClass}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`h-2 w-2 shrink-0 rounded-full ${item.dotClass}`} />
                <span className={`text-base font-bold leading-none tabular-nums ${item.textClass}`}>
                  {item.count}
                </span>
              </div>
              <span className={`mt-1.5 text-[11px] font-medium leading-tight ${item.textClass}`}>
                {item.meaning}
              </span>
            </button>
          ))}
        </div>
      </div>

      {renderStandardCard({
        key: 'avg_percent_complete',
        label: 'Avg Completion',
        value: kpis.totalProjects > 0 ? `${kpis.avgPercentComplete}%` : '—',
        subtext: kpis.totalProjects === 0 ? 'No projects in scope' : undefined,
        infoDescription:
          'Mean completion progress across all initiatives in the current scope.',
        infoFormula: 'ROUND(SUM(percent_complete) ÷ Total Projects).',
        icon: Activity,
        accent: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
      })}

      {/* Row 2: Financial Governance Cards (Ceiling, Allocated, Actual Spend, Remaining) */}
      {renderStandardCard({
        key: 'department_budget_ceiling',
        label: 'Dept Ceiling',
        value: formatCurrency(kpis.departmentBudgetCeiling, true),
        subtext: formatCurrency(kpis.departmentBudgetCeiling),
        infoDescription:
          'Total upper spending limit formally approved for departments in scope.',
        infoFormula: 'SUM(approved_amount) across department_budgets where status = Approved.',
        icon: Landmark,
        accent: 'bg-gsl-50 text-gsl-700 border-gsl-200/70',
      })}

      {renderStandardCard({
        key: 'allocated_budget',
        label: 'Allocated',
        value: formatCurrency(kpis.allocatedBudget, true),
        subtext: formatCurrency(kpis.allocatedBudget),
        infoDescription:
          'Total Naira budget committed directly to projects in the active view.',
        infoFormula: 'SUM(approved_budget) across scoped projects. Compare against Dept Ceiling for unallocated reserve.',
        icon: Wallet,
        accent: 'bg-slate-50 text-slate-600 border-slate-200/80',
      })}

      {renderStandardCard({
        key: 'actual_spend',
        label: 'Actual Spend',
        value: formatCurrency(kpis.totalActualSpend, true),
        subtext: kpis.allocatedBudget > 0 ? `${utilization}% utilized` : 'No allocation',
        infoDescription:
          'Cumulative Naira expenditure recorded across initiatives to date.',
        infoFormula: 'SUM(actual_spend) across scoped projects; subtext shows (Actual Spend ÷ Allocated) × 100%.',
        icon: Banknote,
        accent: 'bg-slate-50 text-slate-600 border-slate-200/80',
      })}

      {renderStandardCard({
        key: 'remaining_budget',
        label: 'Remaining',
        value: formatCurrency(kpis.remainingBudget, true),
        subtext: kpis.remainingBudget < 0 ? 'Over budget' : formatCurrency(kpis.remainingBudget),
        subtextTone: kpis.remainingBudget < 0 ? 'font-medium text-red-600' : 'text-slate-500',
        infoDescription:
          'Unspent project funds left before hitting allocated project budgets. Highlights red if negative.',
        infoFormula: 'Allocated − Actual Spend across scoped projects.',
        icon: PiggyBank,
        accent:
          kpis.remainingBudget < 0
            ? 'bg-red-50 text-red-700 border-red-200/70'
            : 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
      })}

      {/* Row 3: Schedule Delay, Risk Exposure, and Leadership Action Escalations */}
      {renderStandardCard({
        key: 'behind_schedule',
        label: 'Behind Schedule',
        value: String(kpis.behindScheduleProjects),
        infoDescription:
          'Active initiatives whose schedule is flagged behind or whose target end date has already passed.',
        infoFormula: 'Count of non-completed projects where schedule_status = Behind Schedule OR target_end_date < today.',
        icon: CalendarClock,
        accent:
          kpis.behindScheduleProjects > 0
            ? 'bg-amber-50 text-amber-700 border-amber-200/70'
            : 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
      })}

      {renderStandardCard({
        key: 'open_risks',
        label: 'Open Risks',
        value: String(kpis.openRisks),
        subtext: `${kpis.openHighCriticalRisks} high / critical`,
        subtextTone: kpis.openHighCriticalRisks > 0 ? 'text-orange-700' : 'text-slate-500',
        infoDescription:
          'Unclosed threats logged against scoped projects, highlighting how many are Critical or High impact.',
        infoFormula: 'Count of risks where status ≠ Closed across scoped projects.',
        icon: ShieldAlert,
        accent:
          kpis.openHighCriticalRisks > 0
            ? 'bg-orange-50 text-orange-700 border-orange-200/70'
            : 'bg-slate-50 text-slate-600 border-slate-200/80',
      })}

      {renderStandardCard({
        key: 'open_actions',
        label: 'Open Actions',
        value: String(kpis.openLeadershipActions),
        subtext: `${kpis.overdueLeadershipActions} overdue`,
        subtextTone: kpis.overdueLeadershipActions > 0 ? 'font-medium text-red-600' : 'text-slate-500',
        infoDescription:
          'Executive decisions, sign-offs, or escalations awaiting action, with past-due items counted separately.',
        infoFormula: 'Count of leadership_actions where status ≠ Closed; overdue includes Overdue or due_date < today.',
        icon: ClipboardList,
        accent:
          kpis.overdueLeadershipActions > 0
            ? 'bg-red-50 text-red-700 border-red-200/70'
            : 'bg-amber-50 text-amber-700 border-amber-200/70',
        spanClass: 'sm:col-span-2',
      })}
    </div>
  );
};
