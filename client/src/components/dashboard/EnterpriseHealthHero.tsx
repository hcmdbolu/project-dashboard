// Super Admin Enterprise Health Score summary card and 5-pillar breakdown
import React from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, Camera } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getHealthBandStyle } from '../../lib/executiveMetrics';
import { EnterpriseHealthScore, PillarBreakdown } from '../../types/portfolio';
import { MetricInfoTooltip } from '../ui/MetricInfoTooltip';

// Explanatory copy shown when hovering each outcome pillar's top-right info button
const PILLAR_INFO: Record<PillarBreakdown['key'], { description: string; formula: string }> = {
  strategic: {
    description:
      'Measures institutional goal attainment and whether completed initiatives actually delivered verified outcomes.',
    formula:
      '(Strategic Outcome Attainment weighted by strategic_importance × 70%) + (Post-Completion Benefit Verification Rate × 30%).',
  },
  delivery: {
    description:
      'Replaces raw % complete with schedule discipline, timeline velocity, and recent milestone reliability.',
    formula:
      '(Schedule Adherence Rate × 45%) + (Actual vs. Expected Elapsed Progress Velocity × 35%) + (30-Day Milestone Hit Rate × 20%).',
  },
  budget: {
    description:
      'Tracks adherence to approved department budget ceilings, spend-vs-progress discipline, and verified cost savings.',
    formula:
      '(Ceiling Compliance × 40%) + (Spend-to-Progress Burn Efficiency × 40%) + (Verified Savings Rate × 20%).',
  },
  risk: {
    description:
      'Reflects unmitigated portfolio threat exposure and whether Critical/High risks have valid mitigation plans.',
    formula:
      'Starts at 100 and deducts points for unmitigated/overdue Critical (−12) and High (−6) risks, plus a bonus above 85% coverage.',
  },
  operational: {
    description:
      'Blends monthly run-the-school department SLA KPIs with leadership decision turnaround and charter accountability.',
    formula:
      '(Department Operational KPI Index × 55%) + (Leadership Action SLA Compliance × 30%) + (Accountability Hygiene × 15%).',
  },
};

// Props accepted by the top-of-dashboard Enterprise Health Score section
interface EnterpriseHealthHeroProps {
  health: EnterpriseHealthScore;
  scopeLabel: string;
  isSuperAdmin: boolean;
  canViewOperations: boolean;
  onCaptureSnapshot?: () => void;
}

export const EnterpriseHealthHero: React.FC<EnterpriseHealthHeroProps> = ({
  health,
  scopeLabel,
  isSuperAdmin,
  canViewOperations,
  onCaptureSnapshot,
}) => {
  const style = getHealthBandStyle(health.status);
  const deltaPositive = health.trendDelta !== null && health.trendDelta >= 0;

  return (
    <section className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
      {/* Top row: Overall composite health score, status pill, trend delta, and actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3.5">
          <div
            className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl border ${
              health.hasData
                ? 'border-gsl-200/80 bg-gsl-50 text-gsl-900'
                : 'border-slate-200 bg-slate-50 text-slate-400'
            }`}
          >
            <span className="text-xl font-bold leading-none tabular-nums">
              {health.hasData ? `${health.overallScore}%` : '—'}
            </span>
            <span
              className={`mt-0.5 text-[10px] font-medium uppercase tracking-wider ${
                health.hasData ? 'text-gsl-700' : 'text-slate-400'
              }`}
            >
              Health
            </span>
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Enterprise Health · {scopeLabel}
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${style.pill}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                {health.status}
              </span>
              {health.trendDelta !== null && (
                <span
                  className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                    deltaPositive
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  {deltaPositive ? (
                    <ArrowUpRight className="h-3 w-3" />
                  ) : (
                    <ArrowDownRight className="h-3 w-3" />
                  )}
                  {deltaPositive ? '+' : ''}
                  {health.trendDelta}%
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          {canViewOperations && (
            <Link
              to="/operations"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Activity className="h-3.5 w-3.5 text-gsl-700" />
              Operational KPIs
            </Link>
          )}
          {isSuperAdmin && onCaptureSnapshot && (
            <button
              type="button"
              onClick={onCaptureSnapshot}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gsl-200 bg-gsl-50 px-3 py-1.5 text-xs font-medium text-gsl-800 transition hover:bg-gsl-100"
              title="Record today's health score snapshot for historical trend tracking"
            >
              <Camera className="h-3.5 w-3.5" />
              Save Snapshot
            </button>
          )}
          <MetricInfoTooltip
            title="Enterprise Health Score"
            description="Single 0–100% executive verdict summarizing organizational performance across 5 outcome pillars."
            formula="(Strategic × 0.25) + (Delivery × 0.25) + (Budget × 0.20) + (Risk × 0.15) + (Operational × 0.15). On Track ≥ 80%, Attention Needed 60–79%, Critical < 60%."
          />
        </div>
      </div>

      {/* 5-column weighted outcome pillar grid */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {health.pillars.map((pillar) => {
          const pillarHasData = health.hasData && pillar.hasData !== false;
          const pStyle = getHealthBandStyle(
            !pillarHasData
              ? 'No Data'
              : pillar.score >= 80
              ? 'On Track'
              : pillar.score >= 60
              ? 'Attention Needed'
              : 'Critical / Intervention Required'
          );
          const pillarHelp = PILLAR_INFO[pillar.key];
          return (
            <div
              key={pillar.key}
              className="rounded-lg border border-slate-200/70 bg-slate-50/50 p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  {pillar.label}
                </span>
                <div className="flex items-center gap-1">
                  <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-slate-500 ring-1 ring-slate-200/80">
                    {pillar.weightLabel}
                  </span>
                  <MetricInfoTooltip
                    title={`${pillar.label} (${pillar.weightLabel})`}
                    description={pillarHelp.description}
                    formula={pillarHelp.formula}
                  />
                </div>
              </div>
              <p className={`mt-2 text-lg font-bold tabular-nums ${pStyle.text}`}>
                {pillarHasData ? `${pillar.score}%` : '—'}
              </p>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${pStyle.bar}`}
                  style={{ width: `${pillarHasData ? pillar.score : 0}%` }}
                />
              </div>
              <p className="mt-1.5 truncate text-[11px] text-slate-500" title={pillar.detail}>
                {pillar.detail}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
};
