-- ============================================================================
-- GSL Enterprise Portfolio Management Dashboard — Complete Unified Schema
-- ============================================================================
-- Single consolidated, idempotent database schema (NO seeded data).
-- Includes:
--   • 11 Domain Enums & 13 Tables (Multi-Dept, 5-Role RBAC, Dynamic Categories,
--     Auto-Summed Campus Department Budgets, Multi-Owners & Dept Owners,
--     Strategic Pillars & Outcome KPIs, Operational SLAs, Health Snapshots,
--     Risks, Leadership Actions, and Field-Level Audit Logs)
--   • 35+ Performance, Foreign-Key, Composite & Partial Indexes
--   • Automated Triggers (updated_at, GSL-PROJECT-XXX code generator, child
--     department sync, campus budget auto-summing, audit trails, user signup)
--   • Optimized Single-Lookup RBAC Helpers & InitPlan-Tuned Row-Level Security
--   • Supabase Realtime Publication & Explicit Role Privilege Grants
--
-- For optional sample/demo records, run `002_seed_data.sql` separately.
-- ============================================================================

-- ============================================================================
-- 1. DOMAIN ENUMS (idempotent creation)
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'campus_type') THEN
    CREATE TYPE public.campus_type AS ENUM (
      'Lekki',
      'Ikoyi',
      'Anthos',
      'Anthony',
      'All Campuses'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'schedule_status_type') THEN
    CREATE TYPE public.schedule_status_type AS ENUM (
      'On Schedule',
      'Behind Schedule',
      'Completed',
      'Not Started'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'rag_status_type') THEN
    CREATE TYPE public.rag_status_type AS ENUM (
      'Green',
      'Amber',
      'Red',
      'Blue'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'procurement_status_type') THEN
    CREATE TYPE public.procurement_status_type AS ENUM (
      'Not Started',
      'RFQ / Tendering',
      'Vendor Selected',
      'PO Issued',
      'Delivered',
      'N/A'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'budget_status_type') THEN
    CREATE TYPE public.budget_status_type AS ENUM (
      'Draft',
      'Pending Approval',
      'Approved',
      'Rejected'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'risk_severity_type') THEN
    CREATE TYPE public.risk_severity_type AS ENUM (
      'Critical',
      'High',
      'Medium',
      'Low'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'risk_status_type') THEN
    CREATE TYPE public.risk_status_type AS ENUM (
      'Open',
      'Mitigated',
      'Closed'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'action_status_type') THEN
    CREATE TYPE public.action_status_type AS ENUM (
      'Pending Decision',
      'Overdue',
      'In Review',
      'Closed'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_role') THEN
    CREATE TYPE public.app_role AS ENUM (
      'Super Admin',
      'Executive',
      'Department Admin',
      'Project Manager',
      'Project Owner'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'blocker_category_type') THEN
    CREATE TYPE public.blocker_category_type AS ENUM (
      'Budget / FX',
      'Leadership Decision',
      'Procurement / Customs',
      'Vendor Delivery',
      'Technical / Scope',
      'Resource Capacity'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'benefit_realization_status_type') THEN
    CREATE TYPE public.benefit_realization_status_type AS ENUM (
      'Pending',
      'On Track',
      'Achieved',
      'Shortfall'
    );
  END IF;
END $$;

-- ============================================================================
-- 2. CORE & EXECUTIVE TABLES (no seeded rows)
-- ============================================================================

-- 2.1 Operational Departments
CREATE TABLE IF NOT EXISTS public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  code text UNIQUE NOT NULL,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.2 User Profiles (5-Role RBAC + Department & Campus Assignment)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text UNIQUE NOT NULL,
  role public.app_role NOT NULL DEFAULT 'Executive',
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  campus public.campus_type NOT NULL DEFAULT 'All Campuses',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.3 Dynamic Project Categories (global when department_id IS NULL)
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  department_id uuid REFERENCES public.departments(id) ON DELETE CASCADE,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (name, department_id)
);

-- 2.4 Strategic Pillars (institutional goals linked from projects; populated by Super Admin)
CREATE TABLE IF NOT EXISTS public.strategic_pillars (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  code text UNIQUE NOT NULL,
  description text NOT NULL DEFAULT '',
  target_summary text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.5 Department Budgets (Whole-Department Ceiling Auto-Summed from Campus Breakdown Maps)
CREATE TABLE IF NOT EXISTS public.department_budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  fiscal_period text NOT NULL,
  proposed_amount numeric(15,2) NOT NULL DEFAULT 0.00
    CHECK (proposed_amount >= 0),
  approved_amount numeric(15,2) NOT NULL DEFAULT 0.00
    CHECK (approved_amount >= 0),
  campus_proposed_budgets jsonb NOT NULL DEFAULT '{}'::jsonb,
  campus_approved_budgets jsonb NOT NULL DEFAULT '{}'::jsonb,
  status public.budget_status_type NOT NULL DEFAULT 'Draft',
  submitted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  review_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (department_id, fiscal_period)
);

-- Ensure JSONB campus budget columns exist if re-running on an existing database
ALTER TABLE public.department_budgets
  ADD COLUMN IF NOT EXISTS campus_proposed_budgets jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS campus_approved_budgets jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 2.6 Auto-Generated Project Code Sequence (GSL-PROJECT-001, GSL-PROJECT-002...)
CREATE SEQUENCE IF NOT EXISTS public.gsl_project_code_seq START 1;

-- 2.7 Projects (Charter, Ownership, Outcomes, Priority Score, Budget & Procurement)
CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_code text UNIQUE NOT NULL,
  department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  name text NOT NULL,
  campus public.campus_type NOT NULL,

  -- Ownership & Accountability
  project_manager_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  owner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  technical_lead_name text NOT NULL DEFAULT '',
  approval_authority text NOT NULL DEFAULT '',

  -- Benefits & Outcomes
  problem_solved text NOT NULL DEFAULT '',
  expected_benefit text NOT NULL DEFAULT '',
  savings_efficiency text NOT NULL DEFAULT '',

  -- Progress, Health & Schedule
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  percent_complete smallint NOT NULL DEFAULT 0
    CHECK (percent_complete >= 0 AND percent_complete <= 100),
  schedule_status public.schedule_status_type NOT NULL DEFAULT 'Not Started',
  rag_status public.rag_status_type NOT NULL DEFAULT 'Green',
  next_milestone text NOT NULL DEFAULT '',
  milestone_due_date date,
  target_end_date date NOT NULL,

  -- Strategic Pillar & Verified Benefit Realization Outcomes
  pillar_id uuid REFERENCES public.strategic_pillars(id) ON DELETE SET NULL,
  target_kpi_name text NOT NULL DEFAULT '',
  baseline_value numeric(14,2) NOT NULL DEFAULT 0.00,
  target_value numeric(14,2) NOT NULL DEFAULT 100.00,
  actual_outcome_value numeric(14,2) NOT NULL DEFAULT 0.00,
  verified_savings_ngn numeric(15,2) NOT NULL DEFAULT 0.00
    CHECK (verified_savings_ngn >= 0),
  benefit_realization_status public.benefit_realization_status_type NOT NULL DEFAULT 'Pending',

  -- Weighted Priority Scoring (1-5 criteria)
  business_impact numeric(3,2) NOT NULL DEFAULT 3.00
    CHECK (business_impact >= 1.00 AND business_impact <= 5.00),
  risk_level numeric(3,2) NOT NULL DEFAULT 3.00
    CHECK (risk_level >= 1.00 AND risk_level <= 5.00),
  urgency numeric(3,2) NOT NULL DEFAULT 3.00
    CHECK (urgency >= 1.00 AND urgency <= 5.00),
  strategic_importance numeric(3,2) NOT NULL DEFAULT 3.00
    CHECK (strategic_importance >= 1.00 AND strategic_importance <= 5.00),
  priority_score numeric(4,2) GENERATED ALWAYS AS (
    ROUND((
      business_impact * 0.35 +
      strategic_importance * 0.30 +
      urgency * 0.20 +
      risk_level * 0.15
    )::numeric, 2)
  ) STORED,

  -- Exact Naira Budget & Procurement Tracking
  approved_budget numeric(15,2) NOT NULL DEFAULT 0.00
    CHECK (approved_budget >= 0),
  actual_spend numeric(15,2) NOT NULL DEFAULT 0.00
    CHECK (actual_spend >= 0),
  procurement_status public.procurement_status_type NOT NULL DEFAULT 'Not Started',

  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Ensure executive outcome columns exist if re-running on an existing database
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS start_date date NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS pillar_id uuid REFERENCES public.strategic_pillars(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS target_kpi_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS baseline_value numeric(14,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS target_value numeric(14,2) NOT NULL DEFAULT 100.00,
  ADD COLUMN IF NOT EXISTS actual_outcome_value numeric(14,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS verified_savings_ngn numeric(15,2) NOT NULL DEFAULT 0.00 CHECK (verified_savings_ngn >= 0),
  ADD COLUMN IF NOT EXISTS benefit_realization_status public.benefit_realization_status_type NOT NULL DEFAULT 'Pending';

-- 2.8 Multi-Owner (Edit) & Department-Owner (View) Junction Tables
CREATE TABLE IF NOT EXISTS public.project_owners (
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.project_department_owners (
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, department_id)
);

-- 2.9 Risks Register (Department-Partitioned + Blocker Root Cause)
CREATE TABLE IF NOT EXISTS public.risks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  description text NOT NULL,
  severity public.risk_severity_type NOT NULL DEFAULT 'Medium',
  mitigation_plan text NOT NULL DEFAULT '',
  status public.risk_status_type NOT NULL DEFAULT 'Open',
  risk_owner text NOT NULL,
  target_date date,
  blocker_category public.blocker_category_type NOT NULL DEFAULT 'Technical / Scope',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.risks
  ADD COLUMN IF NOT EXISTS blocker_category public.blocker_category_type NOT NULL DEFAULT 'Technical / Scope';

-- 2.10 Leadership Actions Register (Department-Partitioned + Blocker Root Cause)
CREATE TABLE IF NOT EXISTS public.leadership_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  decision_required text NOT NULL,
  required_by text NOT NULL DEFAULT 'Project Lead',
  decision_owner text NOT NULL DEFAULT 'Executive Leadership',
  due_date date NOT NULL,
  status public.action_status_type NOT NULL DEFAULT 'Pending Decision',
  impact_if_delayed text NOT NULL DEFAULT '',
  blocker_category public.blocker_category_type NOT NULL DEFAULT 'Leadership Decision',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.leadership_actions
  ADD COLUMN IF NOT EXISTS blocker_category public.blocker_category_type NOT NULL DEFAULT 'Leadership Decision';

-- 2.11 Field-Level Project Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  changed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  field_name text NOT NULL,
  old_value text,
  new_value text,
  changed_at timestamptz NOT NULL DEFAULT now()
);

-- 2.12 Monthly Department Operational KPIs (Run-the-School SLA Metrics)
CREATE TABLE IF NOT EXISTS public.department_operational_kpis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  campus public.campus_type NOT NULL DEFAULT 'All Campuses',
  metric_name text NOT NULL,
  unit text NOT NULL DEFAULT '%',
  target_value numeric(14,2) NOT NULL,
  actual_value numeric(14,2) NOT NULL,
  higher_is_better boolean NOT NULL DEFAULT true,
  period_month text NOT NULL,
  notes text NOT NULL DEFAULT '',
  recorded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (department_id, campus, metric_name, period_month)
);

-- 2.13 Historical Enterprise & Department Health Score Snapshots
CREATE TABLE IF NOT EXISTS public.health_score_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id uuid REFERENCES public.departments(id) ON DELETE CASCADE,
  snapshot_date date NOT NULL DEFAULT CURRENT_DATE,
  overall_score numeric(5,2) NOT NULL CHECK (overall_score >= 0 AND overall_score <= 100),
  strategic_score numeric(5,2) NOT NULL CHECK (strategic_score >= 0 AND strategic_score <= 100),
  delivery_score numeric(5,2) NOT NULL CHECK (delivery_score >= 0 AND delivery_score <= 100),
  budget_score numeric(5,2) NOT NULL CHECK (budget_score >= 0 AND budget_score <= 100),
  risk_score numeric(5,2) NOT NULL CHECK (risk_score >= 0 AND risk_score <= 100),
  operational_score numeric(5,2) NOT NULL CHECK (operational_score >= 0 AND operational_score <= 100),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 3. INDEXES (Foreign-Key, Unique, Composite & Partial High-Volume Indexes)
-- ============================================================================

-- Categories
CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_global_name
  ON public.categories (lower(name))
  WHERE department_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_categories_dept_name
  ON public.categories (department_id, name);

-- Profiles
CREATE INDEX IF NOT EXISTS idx_profiles_role
  ON public.profiles (role);
CREATE INDEX IF NOT EXISTS idx_profiles_department_id
  ON public.profiles (department_id);
CREATE INDEX IF NOT EXISTS idx_profiles_fullname_id
  ON public.profiles (full_name ASC, id ASC);

-- Department Budgets
CREATE INDEX IF NOT EXISTS idx_budgets_department_id
  ON public.department_budgets (department_id);
CREATE INDEX IF NOT EXISTS idx_budgets_dept_status_updated
  ON public.department_budgets (department_id, status, updated_at DESC);

-- Projects
CREATE INDEX IF NOT EXISTS idx_projects_department_id
  ON public.projects (department_id);
CREATE INDEX IF NOT EXISTS idx_projects_category_id
  ON public.projects (category_id);
CREATE INDEX IF NOT EXISTS idx_projects_owner_id
  ON public.projects (owner_id);
CREATE INDEX IF NOT EXISTS idx_projects_pm_id
  ON public.projects (project_manager_id);
CREATE INDEX IF NOT EXISTS idx_projects_campus
  ON public.projects (campus);
CREATE INDEX IF NOT EXISTS idx_projects_rag_status
  ON public.projects (rag_status);
CREATE INDEX IF NOT EXISTS idx_projects_priority
  ON public.projects (priority_score DESC);
CREATE INDEX IF NOT EXISTS idx_projects_priority_id
  ON public.projects (priority_score DESC, id ASC);
CREATE INDEX IF NOT EXISTS idx_projects_dept_campus_priority
  ON public.projects (department_id, campus, priority_score DESC);
CREATE INDEX IF NOT EXISTS idx_projects_dept_rag
  ON public.projects (department_id, rag_status);
CREATE INDEX IF NOT EXISTS idx_projects_pillar_id
  ON public.projects (pillar_id)
  WHERE pillar_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_projects_active_end_date
  ON public.projects (target_end_date)
  WHERE rag_status <> 'Blue' AND schedule_status <> 'Completed';

-- Project Ownership Junctions
CREATE INDEX IF NOT EXISTS idx_project_owners_project_id
  ON public.project_owners (project_id);
CREATE INDEX IF NOT EXISTS idx_project_owners_user_id
  ON public.project_owners (user_id);
CREATE INDEX IF NOT EXISTS idx_project_dept_owners_project_id
  ON public.project_department_owners (project_id);
CREATE INDEX IF NOT EXISTS idx_project_dept_owners_department_id
  ON public.project_department_owners (department_id);

-- Risks
CREATE INDEX IF NOT EXISTS idx_risks_project_id
  ON public.risks (project_id);
CREATE INDEX IF NOT EXISTS idx_risks_department_id
  ON public.risks (department_id);
CREATE INDEX IF NOT EXISTS idx_risks_dept_status_severity
  ON public.risks (department_id, status, severity);
CREATE INDEX IF NOT EXISTS idx_risks_open_project
  ON public.risks (project_id)
  WHERE status <> 'Closed';
CREATE INDEX IF NOT EXISTS idx_risks_created_id
  ON public.risks (created_at DESC, id ASC);

-- Leadership Actions
CREATE INDEX IF NOT EXISTS idx_actions_project_id
  ON public.leadership_actions (project_id);
CREATE INDEX IF NOT EXISTS idx_actions_department_id
  ON public.leadership_actions (department_id);
CREATE INDEX IF NOT EXISTS idx_actions_status_due_date
  ON public.leadership_actions (status, due_date);
CREATE INDEX IF NOT EXISTS idx_actions_dept_status
  ON public.leadership_actions (department_id, status);
CREATE INDEX IF NOT EXISTS idx_actions_due_id
  ON public.leadership_actions (due_date ASC, id ASC);

-- Audit Logs
CREATE INDEX IF NOT EXISTS idx_audit_logs_project_id
  ON public.audit_logs (project_id, changed_at DESC);

-- Operational KPIs
CREATE INDEX IF NOT EXISTS idx_dept_op_kpis_dept_period
  ON public.department_operational_kpis (department_id, period_month DESC);
CREATE INDEX IF NOT EXISTS idx_op_kpis_dept_campus_period
  ON public.department_operational_kpis (department_id, campus, period_month DESC);

-- Health Score Snapshots
CREATE UNIQUE INDEX IF NOT EXISTS idx_health_snapshots_enterprise_date
  ON public.health_score_snapshots (snapshot_date)
  WHERE department_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_health_snapshots_dept_date
  ON public.health_score_snapshots (department_id, snapshot_date)
  WHERE department_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_health_snapshots_dept_date_desc
  ON public.health_score_snapshots (department_id, snapshot_date DESC);

-- ============================================================================
-- 4. TRIGGERS & AUTOMATION FUNCTIONS
-- ============================================================================

-- 4.1 Automatic updated_at Timestamp Maintenance
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_budgets_updated_at ON public.department_budgets;
CREATE TRIGGER trg_budgets_updated_at
  BEFORE UPDATE ON public.department_budgets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_projects_updated_at ON public.projects;
CREATE TRIGGER trg_projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_risks_updated_at ON public.risks;
CREATE TRIGGER trg_risks_updated_at
  BEFORE UPDATE ON public.risks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_leadership_actions_updated_at ON public.leadership_actions;
CREATE TRIGGER trg_leadership_actions_updated_at
  BEFORE UPDATE ON public.leadership_actions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_dept_op_kpis_updated_at ON public.department_operational_kpis;
CREATE TRIGGER trg_dept_op_kpis_updated_at
  BEFORE UPDATE ON public.department_operational_kpis
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4.2 Auto-Sum Campus Budget Splits Into Whole-Department Totals
CREATE OR REPLACE FUNCTION public.sync_department_budget_campus_totals()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_campuses text[] := ARRAY['Lekki', 'Anthony', 'Ikoyi', 'Anthos', 'All Campuses'];
  v_campus text;
  v_val numeric(15,2);
  v_proposed_map jsonb := '{}'::jsonb;
  v_approved_map jsonb := '{}'::jsonb;
  v_proposed_sum numeric(15,2) := 0;
  v_approved_sum numeric(15,2) := 0;
  v_has_proposed boolean := false;
  v_has_approved boolean := false;
BEGIN
  -- Normalize and auto-sum campus_proposed_budgets
  IF NEW.campus_proposed_budgets IS NOT NULL AND jsonb_typeof(NEW.campus_proposed_budgets) = 'object' THEN
    FOREACH v_campus IN ARRAY v_campuses LOOP
      IF NEW.campus_proposed_budgets ? v_campus THEN
        v_has_proposed := true;
        v_val := GREATEST(0, COALESCE((NEW.campus_proposed_budgets ->> v_campus)::numeric, 0));
      ELSE
        v_val := 0;
      END IF;
      v_proposed_map := v_proposed_map || jsonb_build_object(v_campus, v_val);
      v_proposed_sum := v_proposed_sum + v_val;
    END LOOP;
  END IF;

  IF v_has_proposed THEN
    NEW.campus_proposed_budgets := v_proposed_map;
    NEW.proposed_amount := v_proposed_sum;
  ELSE
    -- Fallback for writes supplying proposed_amount without explicit campus splits
    v_val := GREATEST(0, COALESCE(NEW.proposed_amount, 0));
    NEW.proposed_amount := v_val;
    NEW.campus_proposed_budgets := jsonb_build_object(
      'Lekki', 0,
      'Anthony', 0,
      'Ikoyi', 0,
      'Anthos', 0,
      'All Campuses', v_val
    );
  END IF;

  -- Handle approved campus budgets according to review status
  IF NEW.status = 'Approved' THEN
    IF NEW.campus_approved_budgets IS NOT NULL AND jsonb_typeof(NEW.campus_approved_budgets) = 'object' THEN
      FOREACH v_campus IN ARRAY v_campuses LOOP
        IF NEW.campus_approved_budgets ? v_campus THEN
          v_has_approved := true;
          v_val := GREATEST(0, COALESCE((NEW.campus_approved_budgets ->> v_campus)::numeric, 0));
        ELSE
          v_val := 0;
        END IF;
        v_approved_map := v_approved_map || jsonb_build_object(v_campus, v_val);
        v_approved_sum := v_approved_sum + v_val;
      END LOOP;
    END IF;

    IF v_has_approved THEN
      NEW.campus_approved_budgets := v_approved_map;
      NEW.approved_amount := v_approved_sum;
    ELSE
      v_val := GREATEST(0, COALESCE(NEW.approved_amount, 0));
      NEW.approved_amount := v_val;
      NEW.campus_approved_budgets := jsonb_build_object(
        'Lekki', 0,
        'Anthony', 0,
        'Ikoyi', 0,
        'Anthos', 0,
        'All Campuses', v_val
      );
    END IF;
  ELSIF NEW.status = 'Rejected' THEN
    NEW.approved_amount := 0;
    NEW.campus_approved_budgets := jsonb_build_object(
      'Lekki', 0,
      'Anthony', 0,
      'Ikoyi', 0,
      'Anthos', 0,
      'All Campuses', 0
    );
  ELSIF NEW.campus_approved_budgets IS NULL OR NEW.campus_approved_budgets = '{}'::jsonb THEN
    NEW.campus_approved_budgets := jsonb_build_object(
      'Lekki', 0,
      'Anthony', 0,
      'Ikoyi', 0,
      'Anthos', 0,
      'All Campuses', GREATEST(0, COALESCE(NEW.approved_amount, 0))
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_department_budget_campus_totals ON public.department_budgets;
CREATE TRIGGER trg_sync_department_budget_campus_totals
  BEFORE INSERT OR UPDATE ON public.department_budgets
  FOR EACH ROW EXECUTE FUNCTION public.sync_department_budget_campus_totals();

-- 4.3 Collision-Safe Auto-Generated Project Code (GSL-PROJECT-001, GSL-PROJECT-002...)
CREATE OR REPLACE FUNCTION public.generate_gsl_project_code()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  candidate text;
BEGIN
  IF NEW.project_code IS NULL OR btrim(NEW.project_code) = '' THEN
    LOOP
      candidate := 'GSL-PROJECT-' || lpad(nextval('public.gsl_project_code_seq')::text, 3, '0');
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM public.projects WHERE project_code = candidate
      );
    END LOOP;
    NEW.project_code := candidate;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_projects_auto_code ON public.projects;
CREATE TRIGGER trg_projects_auto_code
  BEFORE INSERT ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.generate_gsl_project_code();

-- 4.4 Sync department_id onto risks and leadership_actions from parent project
CREATE OR REPLACE FUNCTION public.sync_child_department_id()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  SELECT p.department_id INTO NEW.department_id
  FROM public.projects p
  WHERE p.id = NEW.project_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_risks_sync_dept ON public.risks;
CREATE TRIGGER trg_risks_sync_dept
  BEFORE INSERT OR UPDATE OF project_id ON public.risks
  FOR EACH ROW EXECUTE FUNCTION public.sync_child_department_id();

DROP TRIGGER IF EXISTS trg_actions_sync_dept ON public.leadership_actions;
CREATE TRIGGER trg_actions_sync_dept
  BEFORE INSERT OR UPDATE OF project_id ON public.leadership_actions
  FOR EACH ROW EXECUTE FUNCTION public.sync_child_department_id();

-- 4.5 Project Field-Level Audit Log Trigger
CREATE OR REPLACE FUNCTION public.log_project_audit_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid;
BEGIN
  actor := COALESCE(NEW.updated_by, auth.uid());

  IF OLD.name IS DISTINCT FROM NEW.name THEN
    INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
    VALUES (NEW.id, actor, 'name', OLD.name, NEW.name);
  END IF;
  IF OLD.rag_status IS DISTINCT FROM NEW.rag_status THEN
    INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
    VALUES (NEW.id, actor, 'rag_status', OLD.rag_status::text, NEW.rag_status::text);
  END IF;
  IF OLD.schedule_status IS DISTINCT FROM NEW.schedule_status THEN
    INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
    VALUES (NEW.id, actor, 'schedule_status', OLD.schedule_status::text, NEW.schedule_status::text);
  END IF;
  IF OLD.percent_complete IS DISTINCT FROM NEW.percent_complete THEN
    INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
    VALUES (NEW.id, actor, 'percent_complete', OLD.percent_complete::text, NEW.percent_complete::text);
  END IF;
  IF OLD.approved_budget IS DISTINCT FROM NEW.approved_budget THEN
    INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
    VALUES (NEW.id, actor, 'approved_budget', OLD.approved_budget::text, NEW.approved_budget::text);
  END IF;
  IF OLD.actual_spend IS DISTINCT FROM NEW.actual_spend THEN
    INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
    VALUES (NEW.id, actor, 'actual_spend', OLD.actual_spend::text, NEW.actual_spend::text);
  END IF;
  IF OLD.owner_id IS DISTINCT FROM NEW.owner_id THEN
    INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
    VALUES (NEW.id, actor, 'owner_id', OLD.owner_id::text, NEW.owner_id::text);
  END IF;
  IF OLD.project_manager_id IS DISTINCT FROM NEW.project_manager_id THEN
    INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
    VALUES (NEW.id, actor, 'project_manager_id', OLD.project_manager_id::text, NEW.project_manager_id::text);
  END IF;
  IF OLD.target_end_date IS DISTINCT FROM NEW.target_end_date THEN
    INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
    VALUES (NEW.id, actor, 'target_end_date', OLD.target_end_date::text, NEW.target_end_date::text);
  END IF;
  IF OLD.department_id IS DISTINCT FROM NEW.department_id THEN
    INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
    VALUES (NEW.id, actor, 'department_id', OLD.department_id::text, NEW.department_id::text);
  END IF;
  IF OLD.category_id IS DISTINCT FROM NEW.category_id THEN
    INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
    VALUES (NEW.id, actor, 'category_id', OLD.category_id::text, NEW.category_id::text);
  END IF;
  IF OLD.next_milestone IS DISTINCT FROM NEW.next_milestone THEN
    INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
    VALUES (NEW.id, actor, 'next_milestone', OLD.next_milestone, NEW.next_milestone);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_projects_audit ON public.projects;
CREATE TRIGGER trg_projects_audit
  AFTER UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.log_project_audit_changes();

-- 4.6 Multi-Owner & Department-Owner Audit Triggers (guarded against cascade delete)
CREATE OR REPLACE FUNCTION public.log_project_co_owner_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_label text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT COALESCE(NULLIF(btrim(full_name), ''), email, NEW.user_id::text)
    INTO v_label
    FROM public.profiles
    WHERE id = NEW.user_id;

    INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
    VALUES (NEW.project_id, auth.uid(), 'co_owners', NULL, 'Added: ' || COALESCE(v_label, NEW.user_id::text));
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM public.projects WHERE id = OLD.project_id) THEN
      SELECT COALESCE(NULLIF(btrim(full_name), ''), email, OLD.user_id::text)
      INTO v_label
      FROM public.profiles
      WHERE id = OLD.user_id;

      INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
      VALUES (OLD.project_id, auth.uid(), 'co_owners', 'Removed: ' || COALESCE(v_label, OLD.user_id::text), NULL);
    END IF;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.log_project_dept_owner_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_label text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT COALESCE(name, NEW.department_id::text)
    INTO v_label
    FROM public.departments
    WHERE id = NEW.department_id;

    INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
    VALUES (NEW.project_id, auth.uid(), 'department_owners', NULL, 'Added: ' || COALESCE(v_label, NEW.department_id::text));
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM public.projects WHERE id = OLD.project_id) THEN
      SELECT COALESCE(name, OLD.department_id::text)
      INTO v_label
      FROM public.departments
      WHERE id = OLD.department_id;

      INSERT INTO public.audit_logs (project_id, changed_by, field_name, old_value, new_value)
      VALUES (OLD.project_id, auth.uid(), 'department_owners', 'Removed: ' || COALESCE(v_label, OLD.department_id::text), NULL);
    END IF;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_project_owners_audit ON public.project_owners;
CREATE TRIGGER trg_project_owners_audit
  AFTER INSERT OR DELETE ON public.project_owners
  FOR EACH ROW EXECUTE FUNCTION public.log_project_co_owner_changes();

DROP TRIGGER IF EXISTS trg_project_dept_owners_audit ON public.project_department_owners;
CREATE TRIGGER trg_project_dept_owners_audit
  AFTER INSERT OR DELETE ON public.project_department_owners
  FOR EACH ROW EXECUTE FUNCTION public.log_project_dept_owner_changes();

-- 4.7 Auto-Provision Least-Privilege 'Executive' Profile on New Supabase Auth User
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, role, campus)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.email,
    'Executive',
    'All Campuses'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 5. OPTIMIZED SINGLE-LOOKUP RBAC HELPER FUNCTIONS (SECURITY DEFINER)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.app_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = (SELECT auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.current_user_department_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT department_id FROM public.profiles WHERE id = (SELECT auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.is_project_co_owner(_project_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.project_owners po
    WHERE po.project_id = _project_id
      AND po.user_id = _user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.is_project_dept_owner(_project_id uuid, _dept_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _dept_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.project_department_owners pdo
      WHERE pdo.project_id = _project_id
        AND pdo.department_id = _dept_id
    );
$$;

CREATE OR REPLACE FUNCTION public.can_view_project(_project_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role public.app_role;
  v_dept uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  SELECT role, department_id INTO v_role, v_dept
  FROM public.profiles
  WHERE id = v_uid;

  IF v_role IN ('Super Admin', 'Executive') THEN
    RETURN true;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.projects p
    WHERE p.id = _project_id
      AND (
        (v_role IN ('Department Admin', 'Project Manager') AND p.department_id = v_dept)
        OR p.owner_id = v_uid
        OR EXISTS (
          SELECT 1 FROM public.project_owners po
          WHERE po.project_id = p.id AND po.user_id = v_uid
        )
        OR (
          v_dept IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.project_department_owners pdo
            WHERE pdo.project_id = p.id AND pdo.department_id = v_dept
          )
        )
      )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.can_edit_project(_project_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role public.app_role;
  v_dept uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  SELECT role, department_id INTO v_role, v_dept
  FROM public.profiles
  WHERE id = v_uid;

  IF v_role = 'Super Admin' THEN
    RETURN true;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.projects p
    WHERE p.id = _project_id
      AND (
        (v_role IN ('Department Admin', 'Project Manager') AND p.department_id = v_dept)
        OR p.owner_id = v_uid
        OR EXISTS (
          SELECT 1 FROM public.project_owners po
          WHERE po.project_id = p.id AND po.user_id = v_uid
        )
      )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.can_manage_project_ownership(_project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.current_user_role() = 'Super Admin'
    OR EXISTS (
      SELECT 1
      FROM public.projects p
      WHERE p.id = _project_id
        AND public.current_user_role() IN ('Department Admin', 'Project Manager')
        AND p.department_id = public.current_user_department_id()
    );
$$;

CREATE OR REPLACE FUNCTION public.project_primary_department_unchanged(_project_id uuid, _new_dept_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.projects p
    WHERE p.id = _project_id
      AND p.department_id = _new_dept_id
  );
$$;

-- ============================================================================
-- 6. ROW-LEVEL SECURITY (5-Role Multi-Department Matrix + InitPlan Tuning)
-- ============================================================================
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.department_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_department_owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.risks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leadership_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strategic_pillars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.department_operational_kpis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_score_snapshots ENABLE ROW LEVEL SECURITY;

-- 6.1 Departments
DROP POLICY IF EXISTS "Authenticated users can read departments" ON public.departments;
CREATE POLICY "Authenticated users can read departments"
  ON public.departments FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Only Super Admin manages departments" ON public.departments;
CREATE POLICY "Only Super Admin manages departments"
  ON public.departments FOR ALL TO authenticated
  USING ((SELECT public.current_user_role()) = 'Super Admin')
  WITH CHECK ((SELECT public.current_user_role()) = 'Super Admin');

-- 6.2 Categories
DROP POLICY IF EXISTS "Users see global or own department categories" ON public.categories;
CREATE POLICY "Users see global or own department categories"
  ON public.categories FOR SELECT TO authenticated
  USING (
    department_id IS NULL
    OR (SELECT public.current_user_role()) IN ('Super Admin', 'Executive')
    OR department_id = (SELECT public.current_user_department_id())
  );

DROP POLICY IF EXISTS "Admins and PMs can create categories" ON public.categories;
CREATE POLICY "Admins and PMs can create categories"
  ON public.categories FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.current_user_role()) = 'Super Admin'
    OR (
      (SELECT public.current_user_role()) IN ('Department Admin', 'Project Manager')
      AND (department_id IS NULL OR department_id = (SELECT public.current_user_department_id()))
    )
  );

DROP POLICY IF EXISTS "Super Admin can manage all categories" ON public.categories;
CREATE POLICY "Super Admin can manage all categories"
  ON public.categories FOR UPDATE TO authenticated
  USING ((SELECT public.current_user_role()) = 'Super Admin')
  WITH CHECK ((SELECT public.current_user_role()) = 'Super Admin');

DROP POLICY IF EXISTS "Super Admin can delete categories" ON public.categories;
CREATE POLICY "Super Admin can delete categories"
  ON public.categories FOR DELETE TO authenticated
  USING ((SELECT public.current_user_role()) = 'Super Admin');

-- 6.3 Profiles
DROP POLICY IF EXISTS "Role-scoped profile reads" ON public.profiles;
CREATE POLICY "Role-scoped profile reads"
  ON public.profiles FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can update own full_name only" ON public.profiles;
CREATE POLICY "Users can update own full_name only"
  ON public.profiles FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK (
    (SELECT auth.uid()) = id
    AND role = (SELECT p.role FROM public.profiles p WHERE p.id = (SELECT auth.uid()))
    AND department_id IS NOT DISTINCT FROM (SELECT p.department_id FROM public.profiles p WHERE p.id = (SELECT auth.uid()))
  );

-- 6.4 Department Budgets
DROP POLICY IF EXISTS "Role-scoped budget reads" ON public.department_budgets;
CREATE POLICY "Role-scoped budget reads"
  ON public.department_budgets FOR SELECT TO authenticated
  USING (
    (SELECT public.current_user_role()) IN ('Super Admin', 'Executive')
    OR department_id = (SELECT public.current_user_department_id())
  );

DROP POLICY IF EXISTS "Department Admin proposes own dept budget; Super Admin manages all" ON public.department_budgets;
CREATE POLICY "Department Admin proposes own dept budget; Super Admin manages all"
  ON public.department_budgets FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.current_user_role()) = 'Super Admin'
    OR (
      (SELECT public.current_user_role()) = 'Department Admin'
      AND department_id = (SELECT public.current_user_department_id())
      AND status IN ('Draft', 'Pending Approval')
    )
  );

DROP POLICY IF EXISTS "Department Admin updates own proposal; Super Admin approves/rejects" ON public.department_budgets;
CREATE POLICY "Department Admin updates own proposal; Super Admin approves/rejects"
  ON public.department_budgets FOR UPDATE TO authenticated
  USING (
    (SELECT public.current_user_role()) = 'Super Admin'
    OR (
      (SELECT public.current_user_role()) = 'Department Admin'
      AND department_id = (SELECT public.current_user_department_id())
      AND status IN ('Draft', 'Pending Approval', 'Rejected')
    )
  )
  WITH CHECK (
    (SELECT public.current_user_role()) = 'Super Admin'
    OR (
      (SELECT public.current_user_role()) = 'Department Admin'
      AND department_id = (SELECT public.current_user_department_id())
      AND status IN ('Draft', 'Pending Approval')
    )
  );

DROP POLICY IF EXISTS "Only Super Admin deletes department budgets" ON public.department_budgets;
CREATE POLICY "Only Super Admin deletes department budgets"
  ON public.department_budgets FOR DELETE TO authenticated
  USING ((SELECT public.current_user_role()) = 'Super Admin');

-- 6.5 Projects (InitPlan short-circuit for high-volume queries)
DROP POLICY IF EXISTS "Role-scoped project reads" ON public.projects;
CREATE POLICY "Role-scoped project reads"
  ON public.projects FOR SELECT TO authenticated
  USING (
    (SELECT public.current_user_role()) IN ('Super Admin', 'Executive')
    OR (
      (SELECT public.current_user_role()) IN ('Department Admin', 'Project Manager')
      AND department_id = (SELECT public.current_user_department_id())
    )
    OR owner_id = (SELECT auth.uid())
    OR public.is_project_co_owner(id, (SELECT auth.uid()))
    OR public.is_project_dept_owner(id, (SELECT public.current_user_department_id()))
  );

DROP POLICY IF EXISTS "Super Admin, Dept Admin, and PM insert projects in scope" ON public.projects;
CREATE POLICY "Super Admin, Dept Admin, and PM insert projects in scope"
  ON public.projects FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.current_user_role()) = 'Super Admin'
    OR (
      (SELECT public.current_user_role()) IN ('Department Admin', 'Project Manager')
      AND department_id = (SELECT public.current_user_department_id())
    )
  );

DROP POLICY IF EXISTS "Role-scoped project updates" ON public.projects;
CREATE POLICY "Role-scoped project updates"
  ON public.projects FOR UPDATE TO authenticated
  USING (public.can_edit_project(id))
  WITH CHECK (
    (SELECT public.current_user_role()) = 'Super Admin'
    OR (
      (SELECT public.current_user_role()) IN ('Department Admin', 'Project Manager')
      AND department_id = (SELECT public.current_user_department_id())
    )
    OR (
      public.is_project_co_owner(id, (SELECT auth.uid()))
      AND public.project_primary_department_unchanged(id, department_id)
    )
  );

DROP POLICY IF EXISTS "Super Admin and scoped Dept Admin delete projects" ON public.projects;
CREATE POLICY "Super Admin and scoped Dept Admin delete projects"
  ON public.projects FOR DELETE TO authenticated
  USING (
    (SELECT public.current_user_role()) = 'Super Admin'
    OR (
      (SELECT public.current_user_role()) = 'Department Admin'
      AND department_id = (SELECT public.current_user_department_id())
    )
  );

-- 6.6 Project Owners (Individual Co-Owners)
DROP POLICY IF EXISTS "Project co-owner reads" ON public.project_owners;
CREATE POLICY "Project co-owner reads"
  ON public.project_owners FOR SELECT TO authenticated
  USING (
    (SELECT public.current_user_role()) IN ('Super Admin', 'Executive')
    OR user_id = (SELECT auth.uid())
    OR public.can_view_project(project_id)
  );

DROP POLICY IF EXISTS "Admins and PMs insert project co-owners" ON public.project_owners;
CREATE POLICY "Admins and PMs insert project co-owners"
  ON public.project_owners FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_project_ownership(project_id));

DROP POLICY IF EXISTS "Admins and PMs delete project co-owners" ON public.project_owners;
CREATE POLICY "Admins and PMs delete project co-owners"
  ON public.project_owners FOR DELETE TO authenticated
  USING (public.can_manage_project_ownership(project_id));

-- 6.7 Project Department Owners (Department-Wide View Sharing)
DROP POLICY IF EXISTS "Project dept-owner reads" ON public.project_department_owners;
CREATE POLICY "Project dept-owner reads"
  ON public.project_department_owners FOR SELECT TO authenticated
  USING (
    (SELECT public.current_user_role()) IN ('Super Admin', 'Executive')
    OR department_id = (SELECT public.current_user_department_id())
    OR public.can_view_project(project_id)
  );

DROP POLICY IF EXISTS "Admins and PMs insert project dept-owners" ON public.project_department_owners;
CREATE POLICY "Admins and PMs insert project dept-owners"
  ON public.project_department_owners FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_project_ownership(project_id));

DROP POLICY IF EXISTS "Admins and PMs delete project dept-owners" ON public.project_department_owners;
CREATE POLICY "Admins and PMs delete project dept-owners"
  ON public.project_department_owners FOR DELETE TO authenticated
  USING (public.can_manage_project_ownership(project_id));

-- 6.8 Risks
DROP POLICY IF EXISTS "Role-scoped risks reads" ON public.risks;
CREATE POLICY "Role-scoped risks reads"
  ON public.risks FOR SELECT TO authenticated
  USING (
    (SELECT public.current_user_role()) IN ('Super Admin', 'Executive')
    OR (
      (SELECT public.current_user_role()) IN ('Department Admin', 'Project Manager')
      AND department_id = (SELECT public.current_user_department_id())
    )
    OR public.can_view_project(project_id)
  );

DROP POLICY IF EXISTS "Role-scoped risks insert" ON public.risks;
CREATE POLICY "Role-scoped risks insert"
  ON public.risks FOR INSERT TO authenticated
  WITH CHECK (public.can_edit_project(project_id));

DROP POLICY IF EXISTS "Role-scoped risks update" ON public.risks;
CREATE POLICY "Role-scoped risks update"
  ON public.risks FOR UPDATE TO authenticated
  USING (public.can_edit_project(project_id))
  WITH CHECK (public.can_edit_project(project_id));

DROP POLICY IF EXISTS "Super Admin and scoped Dept Admin delete risks" ON public.risks;
CREATE POLICY "Super Admin and scoped Dept Admin delete risks"
  ON public.risks FOR DELETE TO authenticated
  USING (
    (SELECT public.current_user_role()) = 'Super Admin'
    OR (
      (SELECT public.current_user_role()) = 'Department Admin'
      AND department_id = (SELECT public.current_user_department_id())
    )
  );

-- 6.9 Leadership Actions
DROP POLICY IF EXISTS "Role-scoped leadership actions reads" ON public.leadership_actions;
CREATE POLICY "Role-scoped leadership actions reads"
  ON public.leadership_actions FOR SELECT TO authenticated
  USING (
    (SELECT public.current_user_role()) IN ('Super Admin', 'Executive')
    OR (
      (SELECT public.current_user_role()) IN ('Department Admin', 'Project Manager')
      AND department_id = (SELECT public.current_user_department_id())
    )
    OR public.can_view_project(project_id)
  );

DROP POLICY IF EXISTS "Role-scoped leadership actions insert" ON public.leadership_actions;
CREATE POLICY "Role-scoped leadership actions insert"
  ON public.leadership_actions FOR INSERT TO authenticated
  WITH CHECK (public.can_edit_project(project_id));

DROP POLICY IF EXISTS "Role-scoped leadership actions update" ON public.leadership_actions;
CREATE POLICY "Role-scoped leadership actions update"
  ON public.leadership_actions FOR UPDATE TO authenticated
  USING (public.can_edit_project(project_id))
  WITH CHECK (public.can_edit_project(project_id));

DROP POLICY IF EXISTS "Super Admin and scoped Dept Admin delete leadership actions" ON public.leadership_actions;
CREATE POLICY "Super Admin and scoped Dept Admin delete leadership actions"
  ON public.leadership_actions FOR DELETE TO authenticated
  USING (
    (SELECT public.current_user_role()) = 'Super Admin'
    OR (
      (SELECT public.current_user_role()) = 'Department Admin'
      AND department_id = (SELECT public.current_user_department_id())
    )
  );

-- 6.10 Audit Logs
DROP POLICY IF EXISTS "Role-scoped audit log reads" ON public.audit_logs;
CREATE POLICY "Role-scoped audit log reads"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (
    (SELECT public.current_user_role()) IN ('Super Admin', 'Executive')
    OR public.can_view_project(project_id)
  );

-- 6.11 Strategic Pillars
DROP POLICY IF EXISTS "Authenticated read strategic pillars" ON public.strategic_pillars;
CREATE POLICY "Authenticated read strategic pillars"
  ON public.strategic_pillars FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Super Admin manages strategic pillars" ON public.strategic_pillars;
CREATE POLICY "Super Admin manages strategic pillars"
  ON public.strategic_pillars FOR ALL TO authenticated
  USING ((SELECT public.current_user_role()) = 'Super Admin')
  WITH CHECK ((SELECT public.current_user_role()) = 'Super Admin');

-- 6.12 Department Operational KPIs
DROP POLICY IF EXISTS "Role-scoped operational KPI reads" ON public.department_operational_kpis;
CREATE POLICY "Role-scoped operational KPI reads"
  ON public.department_operational_kpis FOR SELECT TO authenticated
  USING (
    (SELECT public.current_user_role()) IN ('Super Admin', 'Executive')
    OR department_id = (SELECT public.current_user_department_id())
  );

DROP POLICY IF EXISTS "Admins and PMs manage operational KPIs in scope" ON public.department_operational_kpis;
CREATE POLICY "Admins and PMs manage operational KPIs in scope"
  ON public.department_operational_kpis FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.current_user_role()) = 'Super Admin'
    OR (
      (SELECT public.current_user_role()) IN ('Department Admin', 'Project Manager')
      AND department_id = (SELECT public.current_user_department_id())
    )
  );

DROP POLICY IF EXISTS "Admins and PMs update operational KPIs in scope" ON public.department_operational_kpis;
CREATE POLICY "Admins and PMs update operational KPIs in scope"
  ON public.department_operational_kpis FOR UPDATE TO authenticated
  USING (
    (SELECT public.current_user_role()) = 'Super Admin'
    OR (
      (SELECT public.current_user_role()) IN ('Department Admin', 'Project Manager')
      AND department_id = (SELECT public.current_user_department_id())
    )
  )
  WITH CHECK (
    (SELECT public.current_user_role()) = 'Super Admin'
    OR (
      (SELECT public.current_user_role()) IN ('Department Admin', 'Project Manager')
      AND department_id = (SELECT public.current_user_department_id())
    )
  );

DROP POLICY IF EXISTS "Super Admin and Dept Admin delete operational KPIs" ON public.department_operational_kpis;
CREATE POLICY "Super Admin and Dept Admin delete operational KPIs"
  ON public.department_operational_kpis FOR DELETE TO authenticated
  USING (
    (SELECT public.current_user_role()) = 'Super Admin'
    OR (
      (SELECT public.current_user_role()) = 'Department Admin'
      AND department_id = (SELECT public.current_user_department_id())
    )
  );

-- 6.13 Health Score Snapshots
DROP POLICY IF EXISTS "Role-scoped health snapshot reads" ON public.health_score_snapshots;
CREATE POLICY "Role-scoped health snapshot reads"
  ON public.health_score_snapshots FOR SELECT TO authenticated
  USING (
    (SELECT public.current_user_role()) IN ('Super Admin', 'Executive')
    OR department_id = (SELECT public.current_user_department_id())
  );

DROP POLICY IF EXISTS "Super Admin manages health snapshots" ON public.health_score_snapshots;
CREATE POLICY "Super Admin manages health snapshots"
  ON public.health_score_snapshots FOR ALL TO authenticated
  USING ((SELECT public.current_user_role()) = 'Super Admin')
  WITH CHECK ((SELECT public.current_user_role()) = 'Super Admin');

-- ============================================================================
-- 7. SUPABASE REALTIME PUBLICATION (idempotent registration)
-- ============================================================================
DO $$
DECLARE
  v_table text;
  v_tables text[] := ARRAY[
    'departments',
    'categories',
    'department_budgets',
    'projects',
    'project_owners',
    'project_department_owners',
    'risks',
    'leadership_actions',
    'strategic_pillars',
    'department_operational_kpis',
    'health_score_snapshots'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END LOOP;
END $$;

-- ============================================================================
-- 8. SCHEMA, TABLE, SEQUENCE & FUNCTION PRIVILEGE GRANTS
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_user_department_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_project_co_owner(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_project_dept_owner(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_view_project(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_edit_project(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_manage_project_ownership(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.project_primary_department_unchanged(uuid, uuid) TO authenticated, service_role;

-- Refresh PostgreSQL planner statistics
ANALYZE public.departments;
ANALYZE public.categories;
ANALYZE public.profiles;
ANALYZE public.strategic_pillars;
ANALYZE public.department_budgets;
ANALYZE public.projects;
ANALYZE public.project_owners;
ANALYZE public.project_department_owners;
ANALYZE public.risks;
ANALYZE public.leadership_actions;
ANALYZE public.audit_logs;
ANALYZE public.department_operational_kpis;
ANALYZE public.health_score_snapshots;
