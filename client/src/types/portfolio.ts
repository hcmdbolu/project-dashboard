// Domain types and union enums shared across pages, hooks, charts, and executive rollup calculations
// Official Greensprings campus options plus portfolio-wide initiatives
export type Campus = 'Lekki' | 'Ikoyi' | 'Anthos' | 'Anthony' | 'All Campuses';

// Timeline adherence classification
export type ScheduleStatus =
  | 'On Schedule'
  | 'Behind Schedule'
  | 'Completed'
  | 'Not Started';

// Traffic-light RAG classification displayed with executive status labels
export type RagStatus = 'Green' | 'Amber' | 'Red' | 'Blue';

// Procurement lifecycle stages
export type ProcurementStatus =
  | 'Not Started'
  | 'RFQ / Tendering'
  | 'Vendor Selected'
  | 'PO Issued'
  | 'Delivered'
  | 'N/A';

// Department fiscal envelope workflow states
export type BudgetStatus = 'Draft' | 'Pending Approval' | 'Approved' | 'Rejected';

// Risk register severity & status unions
export type RiskSeverity = 'Critical' | 'High' | 'Medium' | 'Low';

export type RiskStatus = 'Open' | 'Mitigated' | 'Closed';

// Executive action item status union
export type ActionStatus = 'Pending Decision' | 'Overdue' | 'In Review' | 'Closed';

// Root-cause blocker taxonomy used by the COO Leadership Focus Pareto chart
export type BlockerCategory =
  | 'Budget / FX'
  | 'Leadership Decision'
  | 'Procurement / Customs'
  | 'Vendor Delivery'
  | 'Technical / Scope'
  | 'Resource Capacity';

// Outcome realization tracking state per initiative
export type BenefitRealizationStatus = 'Pending' | 'On Track' | 'Achieved' | 'Shortfall';

// Institutional strategic pillar definition
export interface StrategicPillar {
  id: string;
  name: string;
  code: string;
  description: string;
  target_summary: string;
  sort_order: number;
  created_at?: string;
}

// Monthly or termly operational metric entry powering the Operational Performance pillar
export interface DepartmentOperationalKpi {
  id: string;
  department_id: string;
  campus: Campus;
  metric_name: string;
  unit: string;
  target_value: number;
  actual_value: number;
  higher_is_better: boolean;
  period_month: string;
  notes: string;
  recorded_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type DepartmentOperationalKpiInput = Omit<
  DepartmentOperationalKpi,
  'id' | 'recorded_by' | 'created_at' | 'updated_at'
>;

// Historical snapshot row used to compute WoW/period-over-period Health Score delta
export interface HealthScoreSnapshot {
  id: string;
  department_id: string | null;
  snapshot_date: string;
  overall_score: number;
  strategic_score: number;
  delivery_score: number;
  budget_score: number;
  risk_score: number;
  operational_score: number;
  created_at?: string;
}

export interface PillarBreakdown {
  key: 'strategic' | 'delivery' | 'budget' | 'risk' | 'operational';
  label: string;
  weightLabel: string;
  score: number;
  detail: string;
  hasData?: boolean;
}

export type HealthBandStatus =
  | 'On Track'
  | 'Attention Needed'
  | 'Critical / Intervention Required'
  | 'No Data';

// Weighted Enterprise Health Score aggregate rendered in EnterpriseHealthHero
export interface EnterpriseHealthScore {
  overallScore: number;
  status: HealthBandStatus;
  trendDelta: number | null;
  hasData: boolean;
  pillars: PillarBreakdown[];
}

// Per-department accountability scorecard row built by computeDepartmentScorecards
export interface DepartmentScorecardRow {
  department: Department;
  overallScore: number;
  trendDelta: number | null;
  strategicScore: number;
  deliveryScore: number;
  budgetScore: number;
  riskScore: number;
  operationalScore: number;
  projectCount: number;
  criticalRisks: number;
  overdueActions: number;
  burnDeltaPct: number;
  status: HealthBandStatus;
  hasData: boolean;
  topActionNote: string;
}

export interface LeadershipFocusItem {
  id: string;
  kind: 'action' | 'risk';
  projectId: string;
  projectCode: string;
  projectName: string;
  departmentId: string;
  campus: Campus;
  title: string;
  owner: string;
  impactNote: string;
  blockerCategory: BlockerCategory;
  daysOverdue: number;
  budgetExposed: number;
  urgencyScore: number;
  dueDate: string;
  statusLabel: string;
}

export interface BlockerBreakdownItem {
  category: BlockerCategory;
  count: number;
  sharePct: number;
  blockedCapitalNgn: number;
}

// RBAC role literals enforced across Supabase RLS, Express API, and React UI
export type AppRole =
  | 'Super Admin'
  | 'Executive'
  | 'Department Admin'
  | 'Project Manager'
  | 'Project Owner';

export interface Department {
  id: string;
  name: string;
  code: string;
  description: string;
  created_at?: string;
}

export interface DepartmentInput {
  name: string;
  code: string;
  description: string;
}

export interface CategoryItem {
  id: string;
  name: string;
  department_id: string | null;
  created_by?: string | null;
  created_at?: string;
}

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: AppRole;
  department_id: string | null;
  campus: Campus;
  last_sign_in_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type CampusBudgetMap = Record<Campus, number>;

export interface DepartmentBudget {
  id: string;
  department_id: string;
  fiscal_period: string;
  proposed_amount: number;
  approved_amount: number;
  campus_proposed_budgets?: Partial<Record<Campus, number>>;
  campus_approved_budgets?: Partial<Record<Campus, number>>;
  status: BudgetStatus;
  submitted_by?: string | null;
  approved_by?: string | null;
  review_notes: string;
  created_at?: string;
  updated_at?: string;
}

export interface ProjectOwnerEntry {
  project_id: string;
  user_id: string;
  created_at?: string;
}

export interface ProjectDepartmentOwnerEntry {
  project_id: string;
  department_id: string;
  created_at?: string;
}

// Full hydrated project initiative record combining charter, ownership, outcomes, priority, and budget fields
export interface Project {
  id: string;
  project_code: string;
  department_id: string;
  category_id: string | null;
  /** Resolved category name for display/charting */
  category?: string;
  name: string;
  campus: Campus;

  // Ownership & Accountability
  project_manager_id?: string | null;
  owner_id?: string | null;
  owner_ids: string[];
  owner_department_ids: string[];
  project_manager_name?: string;
  owner_name?: string;
  owner_names?: string[];
  owner_department_names?: string[];
  technical_lead_name: string;
  approval_authority: string;

  // Benefits & Outcomes
  problem_solved: string;
  expected_benefit: string;
  savings_efficiency: string;

  // Progress, Health & Schedule
  start_date?: string | null;
  percent_complete: number;
  schedule_status: ScheduleStatus;
  rag_status: RagStatus;
  next_milestone: string;
  milestone_due_date?: string | null;
  target_end_date: string;

  // Strategic Pillar & Benefit Realization Outcomes
  pillar_id?: string | null;
  pillar_name?: string;
  target_kpi_name?: string;
  baseline_value?: number;
  target_value?: number;
  actual_outcome_value?: number;
  verified_savings_ngn?: number;
  benefit_realization_status?: BenefitRealizationStatus;

  // Weighted Priority Scoring (1-5)
  business_impact: number;
  risk_level: number;
  urgency: number;
  strategic_importance: number;
  priority_score: number;

  // Flexible Exact Naira Budget & Procurement
  approved_budget: number;
  actual_spend: number;
  procurement_status: ProcurementStatus;

  created_at?: string;
  updated_at?: string;
}

export type ProjectInput = Omit<
  Project,
  | 'id'
  | 'project_code'
  | 'priority_score'
  | 'category'
  | 'project_manager_name'
  | 'owner_name'
  | 'owner_names'
  | 'owner_department_names'
  | 'pillar_name'
  | 'created_at'
  | 'updated_at'
> & {
  project_code?: string;
};

export interface Risk {
  id: string;
  project_id: string;
  department_id: string;
  description: string;
  severity: RiskSeverity;
  mitigation_plan: string;
  status: RiskStatus;
  risk_owner: string;
  target_date?: string | null;
  blocker_category?: BlockerCategory;
  created_at?: string;
  updated_at?: string;
}

export type RiskInput = Omit<Risk, 'id' | 'department_id' | 'created_at' | 'updated_at'> & {
  department_id?: string;
};

export interface LeadershipAction {
  id: string;
  project_id: string;
  department_id: string;
  decision_required: string;
  required_by: string;
  decision_owner: string;
  due_date: string;
  status: ActionStatus;
  impact_if_delayed: string;
  blocker_category?: BlockerCategory;
  created_at?: string;
  updated_at?: string;
}

export type LeadershipActionInput = Omit<
  LeadershipAction,
  'id' | 'department_id' | 'created_at' | 'updated_at'
> & {
  department_id?: string;
};

export interface AuditLog {
  id: string;
  project_id: string;
  changed_by?: string | null;
  field_name: string;
  old_value: string | null;
  new_value: string | null;
  changed_at: string;
}

export type KpiMetricKey =
  | 'total_projects'
  | 'completed'
  | 'on_track'
  | 'attention_needed'
  | 'at_risk'
  | 'behind_schedule'
  | 'avg_percent_complete'
  | 'department_budget_ceiling'
  | 'allocated_budget'
  | 'actual_spend'
  | 'remaining_budget'
  | 'open_risks'
  | 'open_actions';

// Aggregate numbers displayed in KpiGrid and KpiDrillDownModal
export interface PortfolioKpis {
  totalProjects: number;
  completedProjects: number;
  onTrackProjects: number;
  attentionNeededProjects: number;
  criticalProjects: number;
  behindScheduleProjects: number;
  avgPercentComplete: number;
  departmentBudgetCeiling: number;
  allocatedBudget: number;
  totalActualSpend: number;
  remainingBudget: number;
  openRisks: number;
  openHighCriticalRisks: number;
  openLeadershipActions: number;
  overdueLeadershipActions: number;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}
