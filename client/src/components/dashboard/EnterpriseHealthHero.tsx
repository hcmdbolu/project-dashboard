import React from 'react';
// Icons for operational KPI link, trend arrows, snapshot capture, and health gauge
import { Activity, ArrowDownRight, ArrowUpRight, Camera, Gauge } from 'lucide-react';
import { Link } from 'react-router-dom';
// Helper returning color-coded pill, dot, bar, and text classes for health bands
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

// Props accepted by the top-of-dashboard Enterprise Health Score hero banner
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
  // Resolve badge and dot styling for the overall score status ('On Track', etc.)
  const style = getHealthBandStyle(health.status);
  // Determine whether the period-over-period trend delta is non-negative
  const deltaPositive = health.trendDelta !== null && health.trendDelta >= 0;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      {/* Top row: Overall health badge, status pill, trend delta, and action buttons */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-4">
          {/* Square composite score badge showing 0-100% health score */}
          <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl border border-gsl-200 bg-gsl-50 text-gsl-900">
            <span className="text-2xl font-extrabold leading-none">
              {health.overallScore}%
            </span>
            <span className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-gsl-700">
              Health
            </span>
          </div>

          <div>
            {/* Institutional scope label, status pill, and snapshot trend badge */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gsl-700">
                <Gauge className="h-3.5 w-3.5" />
                Institutional Outcome Verdict • {scopeLabel}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style.pill}`}
              >
                <span className={`h-2 w-2 rounded-full ${style.dot}`} />
                {health.status}
              </span>
              {/* Show period trend arrow only when a prior snapshot exists */}
              {health.trendDelta !== null && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
                    deltaPositive
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  {deltaPositive ? (
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  ) : (
                    <ArrowDownRight className="h-3.5 w-3.5" />
                  )}
                  {deltaPositive ? '+' : ''}
                  {health.trendDelta}% vs prior snapshot
                </span>
              )}
            </div>
            <h3 className="mt-1 text-lg font-bold text-slate-900">
              Enterprise Health Score: {health.overallScore}% ({health.status})
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Weighted across Strategic Goals (25%), Project Delivery (25%), Budget Performance
              (20%), Risk Exposure (15%), and Operational &amp; SLA Performance (15%).
            </p>
          </div>
        </div>

        {/* Right-side action shortcuts (hidden when printing PDF) */}
        <div className="no-print flex flex-wrap items-center gap-2">
          {/* Operational KPIs link shown for all permitted non-owner roles */}
          {canViewOperations && (
            <Link
              to="/operations"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <Activity className="h-3.5 w-3.5 text-gsl-700" />
              Operational KPIs
            </Link>
          )}
          {/* Manual snapshot button reserved for Super Admin */}
          {isSuperAdmin && onCaptureSnapshot && (
            <button
              type="button"
              onClick={onCaptureSnapshot}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gsl-200 bg-gsl-50 px-3 py-1.5 text-xs font-semibold text-gsl-800 transition hover:bg-gsl-100"
              title="Record today's health score snapshot for historical trend tracking"
            >
              <Camera className="h-3.5 w-3.5" />
              Save Snapshot
            </button>
          )}
          <MetricInfoTooltip
            title="Enterprise Health Score"
            description="Single 0–100% executive verdict summarizing organizational performance across 5 outcome pillars."
            formula="(Strategic × 0.25) + (Delivery × 0.25) + (Budget × 0.20) + (Risk × 0.15) + (Operational × 0.15). On Track >= 80%, Attention Needed 60–79%, Critical < 60%."
          />
        </div>
      </div>

      {/* Bottom 5-column grid displaying each weighted outcome pillar */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {health.pillars.map((pillar) => {
          // Determine color band independently per pillar (>=80 On Track, 60-79 Attention, <60 Critical)
          const pStyle = getHealthBandStyle(
            pillar.score >= 80
              ? 'On Track'
              : pillar.score >= 60
              ? 'Attention Needed'
              : 'Critical / Intervention Required'
          );
          const pillarHelp = PILLAR_INFO[pillar.key];
          return (
            <div
              key={pillar.key}
              className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  {pillar.label}
                </span>
                <div className="flex items-center gap-1">
                  <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-500 ring-1 ring-slate-200">
                    {pillar.weightLabel}
                  </span>
                  <MetricInfoTooltip
                    title={`${pillar.label} (${pillar.weightLabel})`}
                    description={pillarHelp.description}
                    formula={pillarHelp.formula}
                  />
                </div>
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className={`text-xl font-extrabold ${pStyle.text}`}>
                  {pillar.score}%
                </span>
              </div>
              {/* Visual progress meter scaled to pillar.score% */}
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full transition-all ${pStyle.bar}`}
                  style={{ width: `${pillar.score}%` }}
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
