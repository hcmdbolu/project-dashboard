// Domain types used across outcome scoring, scorecards, and executive focus queues
import {
  BlockerBreakdownItem,
  BlockerCategory,
  Campus,
  Department,
  DepartmentBudget,
  DepartmentOperationalKpi,
  DepartmentScorecardRow,
  EnterpriseHealthScore,
  HealthBandStatus,
  HealthScoreSnapshot,
  LeadershipAction,
  LeadershipFocusItem,
  Project,
  Risk,
} from '../types/portfolio';
// Shared constants and ownership/schedule helpers
import {
  BLOCKER_CATEGORIES,
  formatCurrency,
  getBudgetAmountForCampus,
  getTodayIso,
  hasUnconfirmedOwnership,
  isProjectBehindSchedule,
} from './formatters';

// Safely rounds and bounds any score within [0, 100]
function clamp100(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

// Maps numeric health score (0-100) into color-word-free status labels
export function getHealthBandStatus(score: number): HealthBandStatus {
  if (score >= 80) return 'On Track';
  if (score >= 60) return 'Attention Needed';
  return 'Critical / Intervention Required';
}

// Returns Tailwind badge, dot, progress bar, and text classes for each health status band
export function getHealthBandStyle(status: HealthBandStatus): {
  pill: string;
  dot: string;
  bar: string;
  text: string;
} {
  if (status === 'No Data') {
    return {
      pill: 'bg-slate-100 text-slate-600 border-slate-200',
      dot: 'bg-slate-400',
      bar: 'bg-slate-300',
      text: 'text-slate-500',
    };
  }
  if (status === 'On Track') {
    return {
      pill: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      dot: 'bg-emerald-600',
      bar: 'bg-emerald-500',
      text: 'text-emerald-700',
    };
  }
  if (status === 'Attention Needed') {
    return {
      pill: 'bg-amber-50 text-amber-800 border-amber-200',
      dot: 'bg-amber-500',
      bar: 'bg-amber-500',
      text: 'text-amber-700',
    };
  }
  return {
    pill: 'bg-red-50 text-red-800 border-red-200',
    dot: 'bg-red-600',
    bar: 'bg-red-500',
    text: 'text-red-700',
  };
}

// Calculates elapsed whole days between two YYYY-MM-DD date strings (never negative)
function daysBetween(olderDateStr: string, newerDateStr: string): number {
  const a = new Date(`${olderDateStr}T00:00:00`).getTime();
  const b = new Date(`${newerDateStr}T00:00:00`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

// Estimates expected % complete today based on elapsed time from start_date to target_end_date
export function computeExpectedProgressPct(project: Project): number {
  if (project.rag_status === 'Blue' || project.schedule_status === 'Completed') {
    return 100;
  }
  const endStr = project.target_end_date;
  const endMs = new Date(`${endStr}T00:00:00`).getTime();
  if (!Number.isFinite(endMs)) return project.percent_complete;

  // Fall back to a 90-day duration window if start_date was not recorded
  const startMs = project.start_date
    ? new Date(`${project.start_date}T00:00:00`).getTime()
    : endMs - 90 * 86_400_000;
  if (!Number.isFinite(startMs) || endMs <= startMs) {
    return project.percent_complete;
  }

  const nowMs = Date.now();
  const raw = ((nowMs - startMs) / (endMs - startMs)) * 100;
  // Floor expected progress at 10% to avoid division-by-zero spikes on brand-new projects
  return Math.max(10, Math.min(100, Math.round(raw)));
}

// Computes % target attainment (capped at 100%) for a single Department Operational KPI
export function computeKpiAttainmentPct(kpi: DepartmentOperationalKpi): number {
  const target = Number(kpi.target_value || 0);
  const actual = Number(kpi.actual_value || 0);
  if (kpi.higher_is_better) {
    return target > 0 ? Math.min(100, Math.round((actual / target) * 100)) : 100;
  }
  // Invert ratio for metrics where smaller is better (e.g., Mean Time to Repair in hours)
  return actual > 0 ? Math.min(100, Math.round((target / actual) * 100)) : 100;
}

// Keeps only the most recent reading for each (department, campus, metric) so history never dilutes current performance
export function selectLatestOperationalKpis(
  kpis: DepartmentOperationalKpi[]
): DepartmentOperationalKpi[] {
  const latest = new Map<string, DepartmentOperationalKpi>();
  kpis.forEach((k) => {
    const key = `${k.department_id}|${k.campus}|${k.metric_name.trim().toLowerCase()}`;
    const prev = latest.get(key);
    if (!prev || k.period_month > prev.period_month) latest.set(key, k);
  });
  return Array.from(latest.values());
}

// Computes the composite Enterprise Health Score (0-100), 5 weighted pillars, and snapshot trend delta
export function computeEnterpriseHealthScore(params: {
  projects: Project[];
  risks: Risk[];
  actions: LeadershipAction[];
  budgets: DepartmentBudget[];
  operationalKpis: DepartmentOperationalKpi[];
  snapshots?: HealthScoreSnapshot[];
  departmentId?: string | null;
  campusFilter?: Campus | 'ALL';
}): EnterpriseHealthScore {
  const {
    projects,
    risks,
    actions,
    budgets,
    operationalKpis,
    snapshots = [],
    departmentId = null,
    campusFilter = 'ALL',
  } = params;
  const today = getTodayIso();

  // Use only the latest reading per tracked metric so older months never dilute current performance
  const currentOpKpis = selectLatestOperationalKpis(operationalKpis);
  const approvedCeiling = budgets
    .filter((b) => b.status === 'Approved')
    .reduce((s, b) => s + getBudgetAmountForCampus(b, 'approved', campusFilter), 0);

  const hasProjects = projects.length > 0;
  const hasOpKpis = currentOpKpis.length > 0;
  const hasData = hasProjects || hasOpKpis;

  // Return an honest empty-state score when neither projects nor operational KPIs exist in scope
  if (!hasData) {
    return {
      overallScore: 0,
      status: 'No Data',
      trendDelta: null,
      hasData: false,
      pillars: [
        {
          key: 'strategic',
          label: 'Strategic Goals',
          weightLabel: '25%',
          score: 0,
          detail: 'No projects in current filter',
          hasData: false,
        },
        {
          key: 'delivery',
          label: 'Project Delivery',
          weightLabel: '25%',
          score: 0,
          detail: 'No projects in current filter',
          hasData: false,
        },
        {
          key: 'budget',
          label: 'Budget Performance',
          weightLabel: '20%',
          score: 0,
          detail:
            approvedCeiling > 0
              ? `${formatCurrency(approvedCeiling, true)} ceiling • 0 projects`
              : 'No projects in current filter',
          hasData: false,
        },
        {
          key: 'risk',
          label: 'Risk Exposure',
          weightLabel: '15%',
          score: 0,
          detail: 'No projects in current filter',
          hasData: false,
        },
        {
          key: 'operational',
          label: 'Operational & SLA',
          weightLabel: '15%',
          score: 0,
          detail: 'No operational KPIs in current filter',
          hasData: false,
        },
      ],
    };
  }

  // 1. Strategic Goal Achievement (25% weight)
  let strategicScore = 0;
  let completedWithOutcomes = 0;
  let verifiedAchieved = 0;
  if (hasProjects) {
    let weightedSum = 0;
    let totalWeights = 0;
    projects.forEach((p) => {
      // Weight attainment by project strategic_importance (1-5)
      const weight = Number(p.strategic_importance || 3);
      const baseline = Number(p.baseline_value ?? 0);
      const target = Number(p.target_value ?? 100);
      const actual = Number(p.actual_outcome_value ?? 0);
      let attainment = p.percent_complete;
      if (target !== baseline) {
        const computed = ((actual - baseline) / (target - baseline)) * 100;
        // Preserve completion progress if outcome KPI actual hasn't been entered yet
        if (!(actual === 0 && p.percent_complete > 0)) {
          attainment = computed;
        }
      }
      weightedSum += Math.max(0, Math.min(100, attainment)) * weight;
      totalWeights += weight;

      if (
        p.rag_status === 'Blue' ||
        p.schedule_status === 'Completed' ||
        p.percent_complete >= 100
      ) {
        completedWithOutcomes += 1;
        if (
          p.benefit_realization_status === 'Achieved' ||
          p.benefit_realization_status === 'On Track'
        ) {
          verifiedAchieved += 1;
        }
      }
    });
    const outcomePct = totalWeights > 0 ? weightedSum / totalWeights : 0;
    const benefitRate =
      completedWithOutcomes > 0
        ? (verifiedAchieved / completedWithOutcomes) * 100
        : outcomePct;
    strategicScore = clamp100(outcomePct * 0.7 + benefitRate * 0.3);
  }

  // 2. Project Delivery (25% weight): Schedule Adherence (45%) + Velocity (35%) + Milestones (20%)
  let deliveryScore = 0;
  let onScheduleCount = 0;
  if (hasProjects) {
    let velocitySum = 0;
    let milestoneDueCount = 0;
    let milestoneHitCount = 0;

    projects.forEach((p) => {
      if (!isProjectBehindSchedule(p)) {
        onScheduleCount += 1;
      }
      const expected = computeExpectedProgressPct(p);
      const velocity = expected > 0 ? Math.min(100, (p.percent_complete / expected) * 100) : 100;
      velocitySum += velocity;

      if (p.milestone_due_date) {
        milestoneDueCount += 1;
        if (
          p.milestone_due_date >= today ||
          p.rag_status === 'Blue' ||
          p.percent_complete >= 80
        ) {
          milestoneHitCount += 1;
        }
      }
    });

    const schedRate = (onScheduleCount / projects.length) * 100;
    const avgVelocity = velocitySum / projects.length;
    const milestoneRate =
      milestoneDueCount > 0 ? (milestoneHitCount / milestoneDueCount) * 100 : schedRate;
    deliveryScore = clamp100(schedRate * 0.45 + avgVelocity * 0.35 + milestoneRate * 0.2);
  }

  // 3. Budget Performance (20% weight): Ceiling Compliance (40%) + Burn Alignment (40%) + Savings (20%)
  const totalAllocated = projects.reduce((s, p) => s + Number(p.approved_budget || 0), 0);
  const totalSpend = projects.reduce((s, p) => s + Number(p.actual_spend || 0), 0);
  const avgPct = hasProjects
    ? projects.reduce((s, p) => s + Number(p.percent_complete || 0), 0) / projects.length
    : 0;
  const spendPct = totalAllocated > 0 ? (totalSpend / totalAllocated) * 100 : 0;

  let budgetScore = 0;
  if (hasProjects) {
    let ceilingScore = 100;
    if (approvedCeiling > 0 && totalAllocated > approvedCeiling) {
      ceilingScore = Math.max(
        0,
        100 - ((totalAllocated - approvedCeiling) / approvedCeiling) * 100
      );
    } else if (approvedCeiling === 0 && totalAllocated > 0) {
      // Flag when projects allocate funds before department budget ceiling is approved
      ceilingScore = 65;
    }

    // Allow 15% buffer (upfront procurement deposits) before penalizing burn outpacing progress
    const burnOverrunGap = Math.max(0, spendPct - avgPct - 15);
    const burnScore = Math.max(0, 100 - burnOverrunGap * 2);
    const savingsCount = projects.filter(
      (p) =>
        Number(p.verified_savings_ngn || 0) > 0 ||
        (p.savings_efficiency || '').trim() !== ''
    ).length;
    const savingsRate = (savingsCount / projects.length) * 100;
    budgetScore = clamp100(ceilingScore * 0.4 + burnScore * 0.4 + savingsRate * 0.2);
  }

  // 4. Risk Exposure (15% weight): Severity-weighted exposure minus overdue penalties + mitigation bonus
  const openRisks = risks.filter((r) => r.status !== 'Closed');
  let riskScore = hasProjects ? 100 : 0;
  let mitigatedCount = 0;
  if (hasProjects && openRisks.length > 0) {
    let penalty = 0;
    openRisks.forEach((r) => {
      const overdue = Boolean(r.target_date && r.target_date < today);
      if (r.severity === 'Critical') penalty += overdue ? 14 : 10;
      else if (r.severity === 'High') penalty += overdue ? 8 : 5;
      else if (r.severity === 'Medium') penalty += 2;
      else penalty += 1;

      if ((r.mitigation_plan || '').trim() !== '' && !overdue) {
        mitigatedCount += 1;
      }
    });
    const coverageBonus = (mitigatedCount / openRisks.length) * 15;
    riskScore = clamp100(Math.min(100, Math.max(15, 100 - penalty + coverageBonus)));
  }

  // 5. Operational & Governance Performance (15% weight): Ops KPIs (55%) + Action SLA (30%) + Hygiene (15%)
  const opKpiScore = hasOpKpis
    ? currentOpKpis.reduce((s, k) => s + computeKpiAttainmentPct(k), 0) / currentOpKpis.length
    : 0;

  const overdueActionsCount = actions.filter(
    (a) => a.status === 'Overdue' || (a.status !== 'Closed' && a.due_date < today)
  ).length;
  const actionSlaScore =
    actions.length > 0
      ? Math.max(0, 100 - (overdueActionsCount / actions.length) * 100)
      : 100;

  const confirmedOwnershipCount = projects.filter(
    (p) => !hasUnconfirmedOwnership(p)
  ).length;
  const accountabilityScore = hasProjects
    ? (confirmedOwnershipCount / projects.length) * 100
    : 100;

  let operationalScore = 0;
  if (hasProjects && hasOpKpis) {
    operationalScore = clamp100(
      opKpiScore * 0.55 + actionSlaScore * 0.3 + accountabilityScore * 0.15
    );
  } else if (hasProjects) {
    // Normalize remaining active governance weights (Action SLA 0.30, Accountability 0.15) when no Ops KPIs exist
    operationalScore = clamp100(
      actionSlaScore * (0.3 / 0.45) + accountabilityScore * (0.15 / 0.45)
    );
  } else {
    // Operational-KPI-only scope (0 projects): base score directly on SLA KPI attainment (and open actions if any)
    operationalScore =
      actions.length > 0
        ? clamp100(opKpiScore * (0.55 / 0.85) + actionSlaScore * (0.3 / 0.85))
        : clamp100(opKpiScore);
  }

  // Composite score from active weighted pillars (avoids inflating operational-only scopes with fake project defaults)
  const overallScore = hasProjects
    ? clamp100(
        strategicScore * 0.25 +
          deliveryScore * 0.25 +
          budgetScore * 0.2 +
          riskScore * 0.15 +
          operationalScore * 0.15
      )
    : operationalScore;

  // Compare against most recent prior snapshot only when viewing all campuses (snapshots are stored org/dept-wide)
  let trendDelta: number | null = null;
  if (campusFilter === 'ALL') {
    const matchingSnaps = snapshots
      .filter((s) => (departmentId ? s.department_id === departmentId : s.department_id === null))
      .sort((a, b) => b.snapshot_date.localeCompare(a.snapshot_date));

    const priorSnapshot = matchingSnaps.find((s) => s.snapshot_date < today) ?? matchingSnaps[1];
    trendDelta = priorSnapshot
      ? Math.round((overallScore - Number(priorSnapshot.overall_score)) * 10) / 10
      : null;
  }

  return {
    overallScore,
    status: getHealthBandStatus(overallScore),
    trendDelta,
    hasData: true,
    pillars: [
      {
        key: 'strategic',
        label: 'Strategic Goals',
        weightLabel: '25%',
        score: strategicScore,
        detail: hasProjects
          ? `${verifiedAchieved}/${completedWithOutcomes || 0} completed outcomes verified`
          : 'No projects in current filter',
        hasData: hasProjects,
      },
      {
        key: 'delivery',
        label: 'Project Delivery',
        weightLabel: '25%',
        score: deliveryScore,
        detail: hasProjects
          ? `${onScheduleCount}/${projects.length} on-schedule velocity`
          : 'No projects in current filter',
        hasData: hasProjects,
      },
      {
        key: 'budget',
        label: 'Budget Performance',
        weightLabel: '20%',
        score: budgetScore,
        detail: hasProjects
          ? `${Math.round(spendPct)}% spend vs ${Math.round(avgPct)}% avg progress`
          : approvedCeiling > 0
          ? `${formatCurrency(approvedCeiling, true)} ceiling • 0 projects`
          : 'No projects in current filter',
        hasData: hasProjects,
      },
      {
        key: 'risk',
        label: 'Risk Exposure',
        weightLabel: '15%',
        score: riskScore,
        detail: hasProjects
          ? `${openRisks.length} open (${mitigatedCount} actively mitigated)`
          : 'No projects in current filter',
        hasData: hasProjects,
      },
      {
        key: 'operational',
        label: 'Operational & SLA',
        weightLabel: '15%',
        score: operationalScore,
        detail: hasOpKpis
          ? `${currentOpKpis.length} Ops KPIs • ${overdueActionsCount} overdue decisions`
          : `No Ops KPIs • ${overdueActionsCount} overdue decisions`,
        hasData: true,
      },
    ],
  };
}

// Builds the per-department scorecard table sorted lowest-health-first so interventions stand out
export function computeDepartmentScorecard(params: {
  departments: Department[];
  projects: Project[];
  risks: Risk[];
  actions: LeadershipAction[];
  budgets: DepartmentBudget[];
  operationalKpis: DepartmentOperationalKpi[];
  snapshots?: HealthScoreSnapshot[];
  campusFilter?: Campus | 'ALL';
}): DepartmentScorecardRow[] {
  const {
    departments,
    projects,
    risks,
    actions,
    budgets,
    operationalKpis,
    snapshots = [],
    campusFilter = 'ALL',
  } = params;
  const today = getTodayIso();

  // Pre-group entities by department in O(N) instead of O(D x N) repeated filters
  const projectsByDept = new Map<string, Project[]>();
  const projectDeptById = new Map<string, string>();
  for (const p of projects) {
    projectDeptById.set(p.id, p.department_id);
    const list = projectsByDept.get(p.department_id);
    if (list) list.push(p);
    else projectsByDept.set(p.department_id, [p]);
  }

  const risksByDept = new Map<string, Risk[]>();
  for (const r of risks) {
    const deptKey = r.department_id || projectDeptById.get(r.project_id);
    if (!deptKey) continue;
    const list = risksByDept.get(deptKey);
    if (list) list.push(r);
    else risksByDept.set(deptKey, [r]);
  }

  const actionsByDept = new Map<string, LeadershipAction[]>();
  for (const a of actions) {
    const deptKey = a.department_id || projectDeptById.get(a.project_id);
    if (!deptKey) continue;
    const list = actionsByDept.get(deptKey);
    if (list) list.push(a);
    else actionsByDept.set(deptKey, [a]);
  }

  const budgetsByDept = new Map<string, DepartmentBudget[]>();
  for (const b of budgets) {
    const list = budgetsByDept.get(b.department_id);
    if (list) list.push(b);
    else budgetsByDept.set(b.department_id, [b]);
  }

  const kpisByDept = new Map<string, DepartmentOperationalKpi[]>();
  for (const k of operationalKpis) {
    const list = kpisByDept.get(k.department_id);
    if (list) list.push(k);
    else kpisByDept.set(k.department_id, [k]);
  }

  return departments
    .map((dept) => {
      const deptProjects = projectsByDept.get(dept.id) ?? [];
      const deptRisks = risksByDept.get(dept.id) ?? [];
      const deptActions = actionsByDept.get(dept.id) ?? [];
      const deptBudgets = budgetsByDept.get(dept.id) ?? [];
      const deptKpis = kpisByDept.get(dept.id) ?? [];

      const health = computeEnterpriseHealthScore({
        projects: deptProjects,
        risks: deptRisks,
        actions: deptActions,
        budgets: deptBudgets,
        operationalKpis: deptKpis,
        snapshots,
        departmentId: dept.id,
        campusFilter,
      });

      const criticalRisks = deptRisks.filter(
        (r) => r.status !== 'Closed' && r.severity === 'Critical'
      ).length;
      const overdueActions = deptActions.filter(
        (a) => a.status === 'Overdue' || (a.status !== 'Closed' && a.due_date < today)
      ).length;

      const totalAlloc = deptProjects.reduce((s, p) => s + Number(p.approved_budget || 0), 0);
      const totalSpend = deptProjects.reduce((s, p) => s + Number(p.actual_spend || 0), 0);
      const avgPct =
        deptProjects.length > 0
          ? deptProjects.reduce((s, p) => s + Number(p.percent_complete || 0), 0) /
            deptProjects.length
          : 0;
      const spendPct = totalAlloc > 0 ? (totalSpend / totalAlloc) * 100 : 0;
      // Positive burnDeltaPct means spending % is ahead of physical completion %
      const burnDeltaPct = Math.round(spendPct - avgPct);

      // Select most urgent human-readable intervention summary for the row
      let topActionNote = health.hasData
        ? 'Operating within target bands'
        : 'No initiatives in current filter';
      if (health.hasData) {
        const firstOverdue = deptActions.find(
          (a) => a.status !== 'Closed' && (a.status === 'Overdue' || a.due_date < today)
        );
        if (firstOverdue) {
          topActionNote = firstOverdue.decision_required;
        } else if (criticalRisks > 0) {
          const crit = deptRisks.find((r) => r.status !== 'Closed' && r.severity === 'Critical');
          topActionNote = crit?.description ?? 'Mitigate critical risk exposure';
        } else if (deptBudgets.some((b) => b.status === 'Pending Approval')) {
          topActionNote = 'Department budget ceiling awaiting approval';
        }
      }

      const pillarMap = Object.fromEntries(health.pillars.map((p) => [p.key, p.score]));

      return {
        department: dept,
        overallScore: health.overallScore,
        trendDelta: health.trendDelta,
        strategicScore: pillarMap.strategic ?? 0,
        deliveryScore: pillarMap.delivery ?? 0,
        budgetScore: pillarMap.budget ?? 0,
        riskScore: pillarMap.risk ?? 0,
        operationalScore: pillarMap.operational ?? 0,
        projectCount: deptProjects.length,
        criticalRisks,
        overdueActions,
        burnDeltaPct,
        status: health.status,
        hasData: health.hasData,
        topActionNote,
      };
    })
    // Sort active departments ascending (lowest-scoring requiring intervention first); empty rows at bottom
    .sort((a, b) => {
      if (a.hasData !== b.hasData) return a.hasData ? -1 : 1;
      if (!a.hasData) return a.department.name.localeCompare(b.department.name);
      return a.overallScore - b.overallScore;
    });
}

// Ranks top 5 urgent leadership decisions & critical blockers and totals stalled project budgets
export function computeLeadershipFocusQueue(params: {
  projects: Project[];
  risks: Risk[];
  actions: LeadershipAction[];
}): {
  items: LeadershipFocusItem[];
  blockedCapitalNgn: number;
  blockedProjectCount: number;
} {
  const { projects, risks, actions } = params;
  const today = getTodayIso();
  const projMap = new Map(projects.map((p) => [p.id, p]));
  const items: LeadershipFocusItem[] = [];
  const blockedProjectIds = new Set<string>();

  // Score all open leadership actions by Priority x Days Overdue x Capital Exposed
  actions
    .filter((a) => a.status !== 'Closed')
    .forEach((a) => {
      const p = projMap.get(a.project_id);
      if (!p) return;
      const overdueDays =
        a.status === 'Overdue' || a.due_date < today ? Math.max(1, daysBetween(a.due_date, today)) : 0;
      const budget = Number(p.approved_budget || 0);
      const budgetWeight = 1 + Math.min(3, budget / 25_000_000);
      const urgencyScore =
        Math.round(p.priority_score * (1 + overdueDays * 0.12) * budgetWeight * 100) / 100;

      if (overdueDays > 0 || a.status === 'Pending Decision') {
        blockedProjectIds.add(p.id);
      }

      items.push({
        id: `act-${a.id}`,
        kind: 'action',
        projectId: p.id,
        projectCode: p.project_code,
        projectName: p.name,
        departmentId: p.department_id,
        campus: p.campus,
        title: a.decision_required,
        owner: a.decision_owner,
        impactNote: a.impact_if_delayed || 'Executive sign-off required to unblock milestone',
        blockerCategory: a.blocker_category ?? 'Leadership Decision',
        daysOverdue: overdueDays,
        budgetExposed: budget,
        urgencyScore,
        dueDate: a.due_date,
        statusLabel: overdueDays > 0 ? `${overdueDays}d overdue` : a.status,
      });
    });

  // Include open Critical risks in the same urgency-ranked queue
  risks
    .filter((r) => r.status !== 'Closed' && r.severity === 'Critical')
    .forEach((r) => {
      const p = projMap.get(r.project_id);
      if (!p) return;
      const overdueDays =
        r.target_date && r.target_date < today ? daysBetween(r.target_date, today) : 0;
      const budget = Number(p.approved_budget || 0);
      const budgetWeight = 1 + Math.min(3, budget / 25_000_000);
      const urgencyScore =
        Math.round(p.priority_score * (1.1 + overdueDays * 0.1) * budgetWeight * 100) / 100;

      blockedProjectIds.add(p.id);

      items.push({
        id: `risk-${r.id}`,
        kind: 'risk',
        projectId: p.id,
        projectCode: p.project_code,
        projectName: p.name,
        departmentId: p.department_id,
        campus: p.campus,
        title: r.description,
        owner: r.risk_owner,
        impactNote: r.mitigation_plan || 'Critical delivery blocker',
        blockerCategory: r.blocker_category ?? 'Technical / Scope',
        daysOverdue: overdueDays,
        budgetExposed: budget,
        urgencyScore,
        dueDate: r.target_date || p.target_end_date,
        statusLabel: overdueDays > 0 ? `Critical • ${overdueDays}d past target` : 'Critical Risk',
      });
    });

  // Return top 5 highest-urgency triage items
  const sorted = items.sort((a, b) => b.urgencyScore - a.urgencyScore).slice(0, 5);
  // Sum distinct blocked project budgets once so projects with multiple risks aren't double-counted
  const blockedCapitalNgn = Array.from(blockedProjectIds).reduce((sum, pid) => {
    const p = projMap.get(pid);
    return sum + Number(p?.approved_budget || 0);
  }, 0);

  return {
    items: sorted,
    blockedCapitalNgn,
    blockedProjectCount: blockedProjectIds.size,
  };
}

// Aggregates open risks and open leadership actions by root-cause blocker category
export function computeBlockerBreakdown(params: {
  projects: Project[];
  risks: Risk[];
  actions: LeadershipAction[];
}): BlockerBreakdownItem[] {
  const { projects, risks, actions } = params;
  const projMap = new Map(projects.map((p) => [p.id, p]));
  const counts = new Map<BlockerCategory, { count: number; projectIds: Set<string> }>();

  BLOCKER_CATEGORIES.forEach((cat) => {
    counts.set(cat, { count: 0, projectIds: new Set() });
  });

  risks
    .filter((r) => r.status !== 'Closed')
    .forEach((r) => {
      const cat: BlockerCategory = r.blocker_category ?? 'Technical / Scope';
      const entry = counts.get(cat) ?? { count: 0, projectIds: new Set() };
      entry.count += 1;
      entry.projectIds.add(r.project_id);
      counts.set(cat, entry);
    });

  actions
    .filter((a) => a.status !== 'Closed')
    .forEach((a) => {
      const cat: BlockerCategory = a.blocker_category ?? 'Leadership Decision';
      const entry = counts.get(cat) ?? { count: 0, projectIds: new Set() };
      entry.count += 1;
      entry.projectIds.add(a.project_id);
      counts.set(cat, entry);
    });

  const totalCount = Array.from(counts.values()).reduce((s, e) => s + e.count, 0);

  return Array.from(counts.entries())
    .map(([category, entry]) => ({
      category,
      count: entry.count,
      sharePct: totalCount > 0 ? Math.round((entry.count / totalCount) * 100) : 0,
      blockedCapitalNgn: Array.from(entry.projectIds).reduce(
        (sum, pid) => sum + Number(projMap.get(pid)?.approved_budget || 0),
        0
      ),
    }))
    .filter((b) => b.count > 0)
    .sort((a, b) => b.count - a.count);
}
