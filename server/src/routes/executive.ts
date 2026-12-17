// Express router utilities
import { Router } from 'express';
// Supabase privileged admin client factory and paginated full-row fetcher
import { getSupabaseAdmin } from '../lib/supabaseAdmin.js';
import { fetchAllRows } from '../lib/supabaseFetch.js';
// JWT authentication and RBAC role guard middleware
import { authenticate, requireRole } from '../middleware/auth.js';

// Create router instance mounted at /api/executive
const router = Router();

// Shape of a single Enterprise or Department health score snapshot row
interface ScoreRow {
  department_id: string | null;
  overall_score: number;
  strategic_score: number;
  delivery_score: number;
  budget_score: number;
  risk_score: number;
  operational_score: number;
}

// Returns today's calendar date (YYYY-MM-DD) in Africa/Lagos (WAT) so snapshots and overdue checks align with GSL local time
function getLagosTodayIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());
}

// Keeps only the latest period_month reading per (department, campus, metric) so historical months don't dilute current score
function selectLatestOpKpis(
  opKpis: Array<Record<string, unknown>>
): Array<Record<string, unknown>> {
  const latest = new Map<string, Record<string, unknown>>();
  for (const k of opKpis) {
    const key = `${String(k.department_id ?? '')}|${String(k.campus ?? '')}|${String(k.metric_name ?? '').trim().toLowerCase()}`;
    const prev = latest.get(key);
    if (!prev || String(k.period_month ?? '') > String(prev.period_month ?? '')) {
      latest.set(key, k);
    }
  }
  return Array.from(latest.values());
}

// Clamps numeric score cleanly into [0, 100] rounded to 2 decimal places
function clamp100(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n * 100) / 100));
}

// Computes the 5 weighted outcome pillars and composite overall score for a given scope
function computePillarScores(
  projects: Array<Record<string, unknown>>,
  risks: Array<Record<string, unknown>>,
  actions: Array<Record<string, unknown>>,
  budgets: Array<Record<string, unknown>>,
  opKpis: Array<Record<string, unknown>>,
  deptId: string | null
): ScoreRow {
  // Current ISO date (YYYY-MM-DD) in Africa/Lagos for due-date comparisons
  const today = getLagosTodayIso();
  const currentOpKpis = selectLatestOpKpis(opKpis);
  const hasProjects = projects.length > 0;
  const hasOpKpis = currentOpKpis.length > 0;

  // Return zeroed scores when neither initiatives nor operational KPIs exist in scope
  if (!hasProjects && !hasOpKpis) {
    return {
      department_id: deptId,
      overall_score: 0,
      strategic_score: 0,
      delivery_score: 0,
      budget_score: 0,
      risk_score: 0,
      operational_score: 0,
    };
  }

  // --- Pillar 1: Strategic Goal Achievement (25% weight) ---
  let strategicScore = 0;
  if (hasProjects) {
    let weightedSum = 0;
    let weightTotal = 0;
    let verifiedCount = 0;
    let completedCount = 0;

    for (const p of projects) {
      // Importance score (1-5) weights each initiative's strategic contribution
      const weight = Number(p.strategic_importance || 3);
      const baseline = Number(p.baseline_value ?? 0);
      const target = Number(p.target_value ?? 100);
      const actual = Number(p.actual_outcome_value ?? 0);
      const pct = Number(p.percent_complete || 0);

      // Compute normalized outcome attainment; fall back to percent_complete when outcome values aren't populated yet
      let attainment = pct;
      if (target !== baseline) {
        attainment = ((actual - baseline) / (target - baseline)) * 100;
        if (actual === 0 && pct > 0) attainment = pct;
      }
      weightedSum += Math.max(0, Math.min(100, attainment)) * weight;
      weightTotal += weight;

      // Track completed initiatives whose post-launch benefits are verified
      if (p.rag_status === 'Blue' || p.schedule_status === 'Completed' || pct >= 100) {
        completedCount += 1;
        if (
          p.benefit_realization_status === 'Achieved' ||
          p.benefit_realization_status === 'On Track'
        ) {
          verifiedCount += 1;
        }
      }
    }
    const avgAttainment = weightTotal > 0 ? weightedSum / weightTotal : 0;
    const benefitRate =
      completedCount > 0 ? (verifiedCount / completedCount) * 100 : avgAttainment;
    // Blend active attainment (70%) with verified post-completion benefit realization (30%)
    strategicScore = clamp100(avgAttainment * 0.7 + benefitRate * 0.3);
  }

  // --- Pillar 2: Project Delivery Performance (25% weight) ---
  let deliveryScore = 0;
  if (hasProjects) {
    let onScheduleCount = 0;
    let velocitySum = 0;
    let milestoneDueCount = 0;
    let milestoneHitCount = 0;

    for (const p of projects) {
      const rag = String(p.rag_status || '');
      const sched = String(p.schedule_status || '');
      const pct = Number(p.percent_complete || 0);
      const endDate = String(p.target_end_date || today);
      const startDate = String(p.start_date || endDate);

      // Count project as on-schedule if completed or neither flagged behind nor past target date
      if (
        rag === 'Blue' ||
        sched === 'Completed' ||
        (sched !== 'Behind Schedule' && endDate >= today)
      ) {
        onScheduleCount += 1;
      }

      // Compute expected % complete from elapsed calendar duration (start_date -> target_end_date)
      const startMs = new Date(startDate).getTime();
      const endMs = new Date(endDate).getTime();
      const nowMs = Date.now();
      let expectedPct = pct;
      if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
        expectedPct = Math.max(10, Math.min(100, ((nowMs - startMs) / (endMs - startMs)) * 100));
      }
      // Velocity ratio rewards projects pacing ahead of or equal to elapsed timeline
      const velocity = expectedPct > 0 ? Math.min(100, (pct / expectedPct) * 100) : 100;
      velocitySum += velocity;

      // Measure checkpoint reliability against milestone_due_date
      if (p.milestone_due_date) {
        milestoneDueCount += 1;
        const mDate = String(p.milestone_due_date);
        if (mDate >= today || rag === 'Blue' || pct >= 80) {
          milestoneHitCount += 1;
        }
      }
    }

    const schedRate = (onScheduleCount / projects.length) * 100;
    const avgVelocity = velocitySum / projects.length;
    const milestoneRate =
      milestoneDueCount > 0 ? (milestoneHitCount / milestoneDueCount) * 100 : schedRate;
    // Weighted blend: schedule adherence (45%), velocity (35%), milestone hit rate (20%)
    deliveryScore = clamp100(schedRate * 0.45 + avgVelocity * 0.35 + milestoneRate * 0.2);
  }

  // --- Pillar 3: Budget & Financial Performance (20% weight) ---
  let budgetScore = 0;
  if (hasProjects) {
    const approvedCeiling = budgets
      .filter((b) => b.status === 'Approved')
      .reduce((s, b) => s + Number(b.approved_amount || 0), 0);
    const totalAllocated = projects.reduce((s, p) => s + Number(p.approved_budget || 0), 0);
    const totalSpend = projects.reduce((s, p) => s + Number(p.actual_spend || 0), 0);
    const avgPct =
      projects.reduce((s, p) => s + Number(p.percent_complete || 0), 0) / projects.length;

    // Penalize ceiling overruns or missing approved ceiling
    let ceilingScore = 100;
    if (approvedCeiling > 0 && totalAllocated > approvedCeiling) {
      const overrunRatio = (totalAllocated - approvedCeiling) / approvedCeiling;
      ceilingScore = Math.max(0, 100 - overrunRatio * 100);
    } else if (approvedCeiling === 0 && totalAllocated > 0) {
      ceilingScore = 65;
    }

    // Penalize burn rate if actual spend % leads physical completion % by > 15 points
    const spendPct = totalAllocated > 0 ? (totalSpend / totalAllocated) * 100 : 0;
    const burnGap = Math.max(0, spendPct - avgPct - 15);
    const burnScore = Math.max(0, 100 - burnGap * 2);

    // Measure fraction of projects tracking verified or documented cost efficiency savings
    const savingsCount = projects.filter(
      (p) =>
        Number(p.verified_savings_ngn || 0) > 0 ||
        String(p.savings_efficiency || '').trim() !== ''
    ).length;
    const savingsRate = (savingsCount / projects.length) * 100;
    budgetScore = clamp100(ceilingScore * 0.4 + burnScore * 0.4 + savingsRate * 0.2);
  }

  // --- Pillar 4: Risk Exposure Health (15% weight) ---
  const openRisks = risks.filter((r) => r.status !== 'Closed');
  let riskScore = hasProjects ? 100 : 0;
  if (hasProjects && openRisks.length > 0) {
    let penalty = 0;
    let mitigatedCount = 0;
    for (const r of openRisks) {
      const sev = String(r.severity || 'Medium');
      const overdue = r.target_date ? String(r.target_date) < today : false;
      // Deduct more points for overdue Critical and High risks
      if (sev === 'Critical') penalty += overdue ? 14 : 10;
      else if (sev === 'High') penalty += overdue ? 8 : 5;
      else if (sev === 'Medium') penalty += 2;
      else penalty += 1;

      if (String(r.mitigation_plan || '').trim() !== '' && !overdue) {
        mitigatedCount += 1;
      }
    }
    // Grant up to +15 bonus points for thorough active mitigation coverage
    const coverageBonus = (mitigatedCount / openRisks.length) * 15;
    riskScore = clamp100(Math.min(100, Math.max(15, 100 - penalty + coverageBonus)));
  }

  // --- Pillar 5: Operational & Governance Performance (15% weight) ---
  let opKpiScore = 0;
  if (hasOpKpis) {
    let sum = 0;
    for (const k of currentOpKpis) {
      const target = Number(k.target_value || 0);
      const actual = Number(k.actual_value || 0);
      const higherBetter = k.higher_is_better !== false;
      // Handle both higher-is-better (%) and lower-is-better (MTTR hours) KPIs cleanly
      let ratio = 100;
      if (higherBetter) {
        ratio = target > 0 ? Math.min(100, (actual / target) * 100) : 100;
      } else {
        ratio = actual > 0 ? Math.min(100, (target / actual) * 100) : 100;
      }
      sum += ratio;
    }
    opKpiScore = sum / currentOpKpis.length;
  }

  // Measure decision responsiveness across leadership_actions
  let actionSlaScore = 100;
  if (actions.length > 0) {
    const overdueCount = actions.filter(
      (a) => a.status === 'Overdue' || (a.status !== 'Closed' && String(a.due_date || '') < today)
    ).length;
    actionSlaScore = Math.max(0, 100 - (overdueCount / actions.length) * 100);
  }

  // Measure project accountability hygiene (PM, Tech Lead, and Approver confirmed)
  let accountabilityScore = 100;
  if (hasProjects) {
    const confirmed = projects.filter((p) => {
      const tech = String(p.technical_lead_name || '').trim().toLowerCase();
      const auth = String(p.approval_authority || '').trim().toLowerCase();
      return (
        Boolean(p.project_manager_id) &&
        tech !== '' &&
        tech !== 'confirm' &&
        tech !== 'tbd' &&
        auth !== '' &&
        auth !== 'confirm' &&
        auth !== 'tbd'
      );
    }).length;
    accountabilityScore = (confirmed / projects.length) * 100;
  }

  let operationalScore = 0;
  if (hasProjects && hasOpKpis) {
    operationalScore = clamp100(
      opKpiScore * 0.55 + actionSlaScore * 0.3 + accountabilityScore * 0.15
    );
  } else if (hasProjects) {
    operationalScore = clamp100(
      actionSlaScore * (0.3 / 0.45) + accountabilityScore * (0.15 / 0.45)
    );
  } else {
    operationalScore =
      actions.length > 0
        ? clamp100(opKpiScore * (0.55 / 0.85) + actionSlaScore * (0.3 / 0.85))
        : clamp100(opKpiScore);
  }

  // Combine active pillars into the composite Enterprise Health Score (0-100)
  const overallScore = hasProjects
    ? clamp100(
        strategicScore * 0.25 +
          deliveryScore * 0.25 +
          budgetScore * 0.2 +
          riskScore * 0.15 +
          operationalScore * 0.15
      )
    : operationalScore;

  return {
    department_id: deptId,
    overall_score: overallScore,
    strategic_score: strategicScore,
    delivery_score: deliveryScore,
    budget_score: budgetScore,
    risk_score: riskScore,
    operational_score: operationalScore,
  };
}

// Group records by department_id (with project_id fallback) in O(N) instead of O(D x N)
function groupByDepartment(
  projects: Array<Record<string, unknown>>,
  risks: Array<Record<string, unknown>>,
  actions: Array<Record<string, unknown>>,
  budgets: Array<Record<string, unknown>>,
  opKpis: Array<Record<string, unknown>>
) {
  const projectsByDept = new Map<string, Array<Record<string, unknown>>>();
  const projectDeptById = new Map<string, string>();
  for (const p of projects) {
    const deptId = String(p.department_id ?? '');
    projectDeptById.set(String(p.id), deptId);
    const list = projectsByDept.get(deptId);
    if (list) list.push(p);
    else projectsByDept.set(deptId, [p]);
  }

  const risksByDept = new Map<string, Array<Record<string, unknown>>>();
  for (const r of risks) {
    const deptId = String(r.department_id ?? '') || projectDeptById.get(String(r.project_id)) || '';
    if (!deptId) continue;
    const list = risksByDept.get(deptId);
    if (list) list.push(r);
    else risksByDept.set(deptId, [r]);
  }

  const actionsByDept = new Map<string, Array<Record<string, unknown>>>();
  for (const a of actions) {
    const deptId = String(a.department_id ?? '') || projectDeptById.get(String(a.project_id)) || '';
    if (!deptId) continue;
    const list = actionsByDept.get(deptId);
    if (list) list.push(a);
    else actionsByDept.set(deptId, [a]);
  }

  const budgetsByDept = new Map<string, Array<Record<string, unknown>>>();
  for (const b of budgets) {
    const deptId = String(b.department_id ?? '');
    const list = budgetsByDept.get(deptId);
    if (list) list.push(b);
    else budgetsByDept.set(deptId, [b]);
  }

  const opKpisByDept = new Map<string, Array<Record<string, unknown>>>();
  for (const k of opKpis) {
    const deptId = String(k.department_id ?? '');
    const list = opKpisByDept.get(deptId);
    if (list) list.push(k);
    else opKpisByDept.set(deptId, [k]);
  }

  return { projectsByDept, risksByDept, actionsByDept, budgetsByDept, opKpisByDept };
}

// Captures today's Enterprise + per-Department health snapshots (used by API endpoint and daily cron)
export async function captureAllHealthSnapshots(): Promise<number> {
  const supabase = getSupabaseAdmin();
  const today = getLagosTodayIso();

  // Load all portfolio inputs in parallel using paginated fetchers (never truncated at 1,000 rows)
  const [departments, projects, risks, actions, budgets, opKpis] = await Promise.all([
    fetchAllRows<{ id: string; name: string }>((from, to) =>
      supabase
        .from('departments')
        .select('id, name')
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<Record<string, unknown>>((from, to) =>
      supabase.from('projects').select('*').order('id', { ascending: true }).range(from, to)
    ),
    fetchAllRows<Record<string, unknown>>((from, to) =>
      supabase.from('risks').select('*').order('id', { ascending: true }).range(from, to)
    ),
    fetchAllRows<Record<string, unknown>>((from, to) =>
      supabase
        .from('leadership_actions')
        .select('*')
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<Record<string, unknown>>((from, to) =>
      supabase
        .from('department_budgets')
        .select('*')
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<Record<string, unknown>>((from, to) =>
      supabase
        .from('department_operational_kpis')
        .select('*')
        .order('id', { ascending: true })
        .range(from, to)
    ),
  ]);

  const grouped = groupByDepartment(projects, risks, actions, budgets, opKpis);

  // Build enterprise + per-department rows only for scopes that actually have data (prevents fake 0/86 trend rows)
  const rows: Array<ScoreRow & { snapshot_date: string }> = [];
  if (projects.length > 0 || selectLatestOpKpis(opKpis).length > 0) {
    rows.push({
      ...computePillarScores(projects, risks, actions, budgets, opKpis, null),
      snapshot_date: today,
    });
  }
  for (const d of departments) {
    const deptProjects = grouped.projectsByDept.get(d.id) ?? [];
    const deptOpKpis = grouped.opKpisByDept.get(d.id) ?? [];
    if (deptProjects.length === 0 && selectLatestOpKpis(deptOpKpis).length === 0) {
      continue;
    }
    rows.push({
      ...computePillarScores(
        deptProjects,
        grouped.risksByDept.get(d.id) ?? [],
        grouped.actionsByDept.get(d.id) ?? [],
        grouped.budgetsByDept.get(d.id) ?? [],
        deptOpKpis,
        d.id
      ),
      snapshot_date: today,
    });
  }

  // Replace any existing snapshot from today cleanly before inserting updated scores
  await supabase.from('health_score_snapshots').delete().eq('snapshot_date', today);
  if (rows.length === 0) return 0;
  const { error: insertErr } = await supabase.from('health_score_snapshots').insert(rows);
  if (insertErr) throw insertErr;
  return rows.length;
}

// All routes below require a valid authenticated Supabase user JWT and Super Admin role
router.use(authenticate);
router.use(requireRole(['Super Admin']));

// GET /api/executive/health — computes real-time overall & department health scores + returns historical snapshots
router.get('/health', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const isOrgWide = req.user?.role === 'Super Admin' || req.user?.role === 'Executive';

    const [allDepts, allProjects, allRisks, allActions, allBudgets, allOpKpis, snapRes] =
      await Promise.all([
        fetchAllRows<{ id: string; name: string; code: string }>((from, to) =>
          supabase
            .from('departments')
            .select('id, name, code')
            .order('name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to)
        ),
        fetchAllRows<Record<string, unknown>>((from, to) =>
          supabase.from('projects').select('*').order('id', { ascending: true }).range(from, to)
        ),
        fetchAllRows<Record<string, unknown>>((from, to) =>
          supabase.from('risks').select('*').order('id', { ascending: true }).range(from, to)
        ),
        fetchAllRows<Record<string, unknown>>((from, to) =>
          supabase
            .from('leadership_actions')
            .select('*')
            .order('id', { ascending: true })
            .range(from, to)
        ),
        fetchAllRows<Record<string, unknown>>((from, to) =>
          supabase
            .from('department_budgets')
            .select('*')
            .order('id', { ascending: true })
            .range(from, to)
        ),
        fetchAllRows<Record<string, unknown>>((from, to) =>
          supabase
            .from('department_operational_kpis')
            .select('*')
            .order('id', { ascending: true })
            .range(from, to)
        ),
        supabase
          .from('health_score_snapshots')
          .select('*')
          .order('snapshot_date', { ascending: false })
          .limit(120),
      ]);

    // Restrict non-org-wide callers strictly to their own department
    const scopedDepts = isOrgWide
      ? allDepts
      : allDepts.filter((d) => d.id === req.user?.departmentId);

    const scopedProjects = isOrgWide
      ? allProjects
      : allProjects.filter((p) => p.department_id === req.user?.departmentId);
    const scopedProjectIds = new Set(scopedProjects.map((p) => String(p.id)));
    const scopedRisks = allRisks.filter((r) => scopedProjectIds.has(String(r.project_id)));
    const scopedActions = allActions.filter((a) => scopedProjectIds.has(String(a.project_id)));
    const scopedBudgets = isOrgWide
      ? allBudgets
      : allBudgets.filter((b) => b.department_id === req.user?.departmentId);
    const scopedOpKpis = isOrgWide
      ? allOpKpis
      : allOpKpis.filter((k) => k.department_id === req.user?.departmentId);

    const grouped = groupByDepartment(
      scopedProjects,
      scopedRisks,
      scopedActions,
      scopedBudgets,
      scopedOpKpis
    );

    const overall = {
      ...computePillarScores(
        scopedProjects,
        scopedRisks,
        scopedActions,
        scopedBudgets,
        scopedOpKpis,
        isOrgWide ? null : req.user?.departmentId ?? null
      ),
      has_data: scopedProjects.length > 0 || selectLatestOpKpis(scopedOpKpis).length > 0,
    };

    const departmentScores = scopedDepts.map((d) => {
      const deptProjects = grouped.projectsByDept.get(d.id) ?? [];
      const deptOpKpis = grouped.opKpisByDept.get(d.id) ?? [];
      return {
        department_name: d.name,
        department_code: d.code,
        has_data: deptProjects.length > 0 || selectLatestOpKpis(deptOpKpis).length > 0,
        ...computePillarScores(
          deptProjects,
          grouped.risksByDept.get(d.id) ?? [],
          grouped.actionsByDept.get(d.id) ?? [],
          grouped.budgetsByDept.get(d.id) ?? [],
          deptOpKpis,
          d.id
        ),
      };
    });

    res.json({
      overall,
      departmentScores,
      snapshots: snapRes.data ?? [],
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/executive/snapshots — manually triggers snapshot capture (Super Admin only)
router.post(
  '/snapshots',
  requireRole(['Super Admin']),
  async (_req, res, next) => {
    try {
      const count = await captureAllHealthSnapshots();
      res.status(201).json({ capturedCount: count });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
