// Currency, date, priority formula, KPI aggregation helpers, and Tailwind badge style dictionaries
import pkg from '../../package.json';
import {
  ActionStatus,
  BudgetStatus,
  Campus,
  CampusBudgetMap,
  DepartmentBudget,
  LeadershipAction,
  PortfolioKpis,
  ProcurementStatus,
  Profile,
  Project,
  RagStatus,
  Risk,
  RiskSeverity,
  RiskStatus,
  ScheduleStatus,
} from '../types/portfolio';

// Currency code injected via Vite env, defaulting to Nigerian Naira (NGN)
const CURRENCY_CODE = (import.meta.env.VITE_CURRENCY_CODE as string | undefined) || 'NGN';

// Module-level cached Intl formatters (~50-100x faster than constructing Intl per cell in large tables)
let standardCurrencyFormatter: Intl.NumberFormat | null = null;
let compactCurrencyFormatter: Intl.NumberFormat | null = null;
let shortDateFormatter: Intl.DateTimeFormat | null = null;

try {
  standardCurrencyFormatter = new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: CURRENCY_CODE,
    notation: 'standard',
    maximumFractionDigits: 0,
  });
  compactCurrencyFormatter = new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: CURRENCY_CODE,
    notation: 'compact',
    maximumFractionDigits: 1,
  });
  shortDateFormatter = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
} catch {
  standardCurrencyFormatter = null;
  compactCurrencyFormatter = null;
  shortDateFormatter = null;
}

// Format numeric amounts in NGN using either compact (e.g. ₦12.5M) or full notation
export function formatCurrency(amount: number, compact = false): string {
  const safeValue = Number.isFinite(amount) ? amount : 0;
  const formatter = compact ? compactCurrencyFormatter : standardCurrencyFormatter;
  if (formatter) {
    return formatter.format(safeValue);
  }
  return `${CURRENCY_CODE} ${safeValue.toLocaleString()}`;
}

// Convert YYYY-MM-DD ISO strings into readable "DD MMM YYYY" strings
export function formatDate(dateString?: string | null): string {
  if (!dateString) return '—';
  const parsed = new Date(`${dateString}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateString;
  if (shortDateFormatter) {
    return shortDateFormatter.format(parsed);
  }
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

// Today's calendar date (YYYY-MM-DD) in the viewer's local timezone so overdue checks flip at local midnight
export function getTodayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

// Return true if an ISO date string precedes today's local date
export function isPastDue(dateString?: string | null): boolean {
  if (!dateString) return false;
  return dateString < getTodayIso();
}

// Identify non-completed initiatives whose schedule status or target end date has slipped
export function isProjectBehindSchedule(project: Project): boolean {
  if (project.rag_status === 'Blue' || project.schedule_status === 'Completed') {
    return false;
  }
  return project.schedule_status === 'Behind Schedule' || isPastDue(project.target_end_date);
}

// Detect initiatives missing named individual/department ownership, PM, or approver accountability
export function hasUnconfirmedOwnership(project: Project): boolean {
  const hasAnyIndividualOwner =
    (project.owner_ids?.length ?? 0) > 0 || Boolean(project.owner_id);
  const hasAnyDeptOwner = (project.owner_department_ids?.length ?? 0) > 0;
  if ((!hasAnyIndividualOwner && !hasAnyDeptOwner) || !project.project_manager_id) {
    return true;
  }
  const fields = [project.technical_lead_name, project.approval_authority];
  return fields.some((f) => {
    const normalized = (f || '').trim().toLowerCase();
    return normalized === '' || normalized === 'confirm' || normalized === 'tbd';
  });
}

// Compute weighted composite priority (35% Impact, 30% Strategic, 20% Urgency, 15% Risk)
export function computePriorityScore(
  businessImpact: number,
  riskLevel: number,
  urgency: number,
  strategicImportance: number
): number {
  const weighted =
    Number(businessImpact) * 0.35 +
    Number(strategicImportance) * 0.3 +
    Number(urgency) * 0.2 +
    Number(riskLevel) * 0.15;
  return Math.round(weighted * 100) / 100;
}

// Check whether a user profile is assigned as an individual co-owner or legacy single owner
export function isProjectAssignedToOwner(
  project: Pick<Project, 'owner_id'> & { owner_ids?: string[] },
  profile: Pick<Profile, 'id'> | null | undefined
): boolean {
  if (!profile) return false;
  if (project.owner_ids && project.owner_ids.includes(profile.id)) {
    return true;
  }
  return Boolean(project.owner_id && project.owner_id === profile.id);
}

// Check whether a project has shared view ownership with a given department
export function isProjectAssignedToDepartment(
  project: { owner_department_ids?: string[] },
  departmentId: string | null | undefined
): boolean {
  if (!departmentId) return false;
  return Boolean(project.owner_department_ids?.includes(departmentId));
}

// Canonical display order for campus budget breakdowns (physical campuses followed by shared pool)
export const BUDGET_CAMPUS_ORDER: readonly Campus[] = [
  'Lekki',
  'Anthony',
  'Ikoyi',
  'Anthos',
  'All Campuses',
] as const;

// Friendly campus budget label distinguishing the shared pool from individual sites
export function getCampusBudgetLabel(campus: Campus): string {
  return campus === 'All Campuses' ? 'All Campuses (Shared Pool)' : campus;
}

// Create a zeroed 5-campus budget breakdown map
export function createEmptyCampusBudgets(): CampusBudgetMap {
  return {
    Lekki: 0,
    Anthony: 0,
    Ikoyi: 0,
    Anthos: 0,
    'All Campuses': 0,
  };
}

// Normalize a partial/JSONB campus budget map into clean non-negative numbers for all 5 campuses;
// falls back to putting a legacy department total into 'All Campuses' if no campus entries exist yet
export function normalizeCampusBudgets(
  raw?: Partial<Record<Campus, number | string>> | null,
  fallbackTotal = 0
): CampusBudgetMap {
  const result = createEmptyCampusBudgets();
  let hasAnyKey = false;
  if (raw && typeof raw === 'object') {
    for (const campus of BUDGET_CAMPUS_ORDER) {
      if (Object.prototype.hasOwnProperty.call(raw, campus)) {
        hasAnyKey = true;
        const parsed = Number(raw[campus] ?? 0);
        result[campus] = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
      }
    }
  }
  if (!hasAnyKey && Number.isFinite(fallbackTotal) && fallbackTotal > 0) {
    result['All Campuses'] = fallbackTotal;
  }
  return result;
}

// Auto-sum all 5 campus allocations into the whole-department total
export function sumCampusBudgets(
  map?: Partial<Record<Campus, number | string>> | null
): number {
  if (!map || typeof map !== 'object') return 0;
  return BUDGET_CAMPUS_ORDER.reduce((sum, campus) => {
    const val = Number(map[campus] ?? 0);
    return sum + (Number.isFinite(val) && val > 0 ? val : 0);
  }, 0);
}

// Resolve either the whole-department total ('ALL') or a single campus's exact budget slice
export function getBudgetAmountForCampus(
  budget: DepartmentBudget,
  kind: 'proposed' | 'approved',
  campusFilter: Campus | 'ALL' = 'ALL'
): number {
  const rawTotal =
    kind === 'approved'
      ? Number(budget.approved_amount || 0)
      : Number(budget.proposed_amount || 0);
  const rawMap =
    kind === 'approved'
      ? budget.campus_approved_budgets
      : budget.campus_proposed_budgets;
  const normalized = normalizeCampusBudgets(rawMap, rawTotal);

  if (campusFilter === 'ALL') {
    const mapSum = sumCampusBudgets(normalized);
    return mapSum > 0 ? mapSum : rawTotal;
  }
  return normalized[campusFilter] ?? 0;
}

// Aggregate scoped portfolio arrays into the executive KPI summary object in a single linear pass
export function computePortfolioKpis(
  projects: Project[],
  risks: Risk[],
  actions: LeadershipAction[],
  budgets: DepartmentBudget[] = [],
  campusFilter: Campus | 'ALL' = 'ALL'
): PortfolioKpis {
  const today = getTodayIso();
  const totalProjects = projects.length;

  let completedProjects = 0;
  let onTrackProjects = 0;
  let attentionNeededProjects = 0;
  let criticalProjects = 0;
  let behindScheduleProjects = 0;
  let percentSum = 0;
  let allocatedBudget = 0;
  let totalActualSpend = 0;

  for (let i = 0; i < totalProjects; i++) {
    const p = projects[i];
    const pct = Number(p.percent_complete || 0);
    percentSum += pct;
    allocatedBudget += Number(p.approved_budget || 0);
    totalActualSpend += Number(p.actual_spend || 0);

    const isCompleted =
      p.rag_status === 'Blue' || p.schedule_status === 'Completed' || pct >= 100;
    if (isCompleted) completedProjects += 1;

    if (p.rag_status === 'Green') onTrackProjects += 1;
    else if (p.rag_status === 'Amber') attentionNeededProjects += 1;
    else if (p.rag_status === 'Red') criticalProjects += 1;

    if (
      p.rag_status !== 'Blue' &&
      p.schedule_status !== 'Completed' &&
      (p.schedule_status === 'Behind Schedule' ||
        (Boolean(p.target_end_date) && p.target_end_date < today))
    ) {
      behindScheduleProjects += 1;
    }
  }

  const avgPercentComplete =
    totalProjects > 0 ? Math.round(percentSum / totalProjects) : 0;

  let departmentBudgetCeiling = 0;
  for (let i = 0; i < budgets.length; i++) {
    const b = budgets[i];
    if (b.status === 'Approved') {
      departmentBudgetCeiling += getBudgetAmountForCampus(b, 'approved', campusFilter);
    }
  }

  const remainingBudget = allocatedBudget - totalActualSpend;

  let openRisks = 0;
  let openHighCriticalRisks = 0;
  for (let i = 0; i < risks.length; i++) {
    const r = risks[i];
    if (r.status !== 'Closed') {
      openRisks += 1;
      if (r.severity === 'Critical' || r.severity === 'High') {
        openHighCriticalRisks += 1;
      }
    }
  }

  let openLeadershipActions = 0;
  let overdueLeadershipActions = 0;
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (a.status !== 'Closed') {
      openLeadershipActions += 1;
      if (a.status === 'Overdue' || (Boolean(a.due_date) && a.due_date < today)) {
        overdueLeadershipActions += 1;
      }
    }
  }

  return {
    totalProjects,
    completedProjects,
    onTrackProjects,
    attentionNeededProjects,
    criticalProjects,
    behindScheduleProjects,
    avgPercentComplete,
    departmentBudgetCeiling,
    allocatedBudget,
    totalActualSpend,
    remainingBudget,
    openRisks,
    openHighCriticalRisks,
    openLeadershipActions,
    overdueLeadershipActions,
  };
}

// Tailwind pill/dot/hex palette keyed by RagStatus with human-readable executive labels
export const RAG_COLORS: Record<
  RagStatus,
  { hex: string; pill: string; dot: string; label: string }
> = {
  Green: {
    hex: '#16a34a',
    pill: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-600',
    label: 'On Track',
  },
  Amber: {
    hex: '#d97706',
    pill: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    label: 'Attention Needed',
  },
  Red: {
    hex: '#dc2626',
    pill: 'bg-red-50 text-red-800 border-red-200',
    dot: 'bg-red-600',
    label: 'Critical / At Risk',
  },
  Blue: {
    hex: '#2563eb',
    pill: 'bg-blue-50 text-blue-800 border-blue-200',
    dot: 'bg-blue-600',
    label: 'Completed',
  },
};

// Translate raw RAG codes into executive display strings
export function getRagLabel(status: RagStatus): string {
  return RAG_COLORS[status]?.label ?? status;
}

// Badge styling maps across budget, schedule, procurement, risk, and action statuses
export const BUDGET_STATUS_STYLES: Record<BudgetStatus, string> = {
  Draft: 'bg-slate-100 text-slate-700 border-slate-200',
  'Pending Approval': 'bg-amber-50 text-amber-800 border-amber-200',
  Approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Rejected: 'bg-red-50 text-red-700 border-red-200',
};

export const SCHEDULE_STYLES: Record<ScheduleStatus, string> = {
  'On Schedule': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Behind Schedule': 'bg-red-50 text-red-700 border-red-200',
  Completed: 'bg-blue-50 text-blue-700 border-blue-200',
  'Not Started': 'bg-slate-100 text-slate-600 border-slate-200',
};

export const PROCUREMENT_STYLES: Record<ProcurementStatus, string> = {
  'Not Started': 'bg-slate-100 text-slate-600 border-slate-200',
  'RFQ / Tendering': 'bg-amber-50 text-amber-800 border-amber-200',
  'Vendor Selected': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  'PO Issued': 'bg-blue-50 text-blue-800 border-blue-200',
  Delivered: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'N/A': 'bg-slate-50 text-slate-500 border-slate-200',
};

export const SEVERITY_STYLES: Record<RiskSeverity, string> = {
  Critical: 'bg-red-100 text-red-800 border-red-300',
  High: 'bg-orange-100 text-orange-800 border-orange-300',
  Medium: 'bg-amber-50 text-amber-800 border-amber-200',
  Low: 'bg-slate-100 text-slate-700 border-slate-300',
};

export const RISK_STATUS_STYLES: Record<RiskStatus, string> = {
  Open: 'bg-red-50 text-red-700 border-red-200',
  Mitigated: 'bg-amber-50 text-amber-700 border-amber-200',
  Closed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export const ACTION_STATUS_STYLES: Record<ActionStatus, string> = {
  Overdue: 'bg-red-100 text-red-800 border-red-300',
  'Pending Decision': 'bg-amber-50 text-amber-800 border-amber-200',
  'In Review': 'bg-blue-50 text-blue-800 border-blue-200',
  Closed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

// Ordered constant option lists shared by forms, filters, and Excel validation
export const CAMPUSES = ['Lekki', 'Ikoyi', 'Anthos', 'Anthony', 'All Campuses'] as const;
export const RAG_STATUSES = ['Green', 'Amber', 'Red', 'Blue'] as const;
export const SCHEDULE_STATUSES = [
  'On Schedule',
  'Behind Schedule',
  'Completed',
  'Not Started',
] as const;
export const PROCUREMENT_STATUSES = [
  'Not Started',
  'RFQ / Tendering',
  'Vendor Selected',
  'PO Issued',
  'Delivered',
  'N/A',
] as const;
export const APP_ROLES = [
  'Super Admin',
  'Executive',
  'Department Admin',
  'Project Manager',
  'Project Owner',
] as const;

export const DEPT_ADMIN_ASSIGNABLE_ROLES = [
  'Department Admin',
  'Project Manager',
  'Project Owner',
] as const;

export const BLOCKER_CATEGORIES = [
  'Budget / FX',
  'Leadership Decision',
  'Procurement / Customs',
  'Vendor Delivery',
  'Technical / Scope',
  'Resource Capacity',
] as const;

export const BENEFIT_REALIZATION_STATUSES = [
  'Pending',
  'On Track',
  'Achieved',
  'Shortfall',
] as const;

// Institutional governance metadata with version synced dynamically from client/package.json
export const GOVERNANCE_META = {
  organization: 'Greensprings School (GSL)',
  version: `v${pkg.version}`,
  owner: 'Portfolio Governance Office',
  reviewDate: '19 Nov 2026',
  cadence: [
    { label: 'Weekly Operational Review', detail: 'Every Tuesday • Dept Leads & PMs' },
    { label: 'Monthly Executive Review', detail: '1st Wednesday • Heads of School & CFO' },
    { label: 'Quarterly Portfolio Review', detail: 'End of Term • GSL Executive Board' },
  ],
};
