-- ============================================================================
-- GSL Enterprise Portfolio Management Dashboard - Executive Outcomes Migration (v5)
-- Adds Strategic Pillars, Outcome KPIs, Root-Cause Blocker Categories,
-- Department Operational KPIs, Health Score Snapshots, RLS, Realtime, and Grants.
-- ============================================================================

-- 1. Domain Enums (wrapped in DO blocks so re-running this migration is safe/idempotent)
DO $$
BEGIN
  -- Check PostgreSQL catalog pg_type before creating blocker_category_type enum
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'blocker_category_type') THEN
    -- Standardized root-cause buckets explaining why projects or actions are stalled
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
  -- Check pg_type before creating benefit_realization_status_type enum
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'benefit_realization_status_type') THEN
    -- Tracks whether expected business outcomes were verified post-launch
    CREATE TYPE public.benefit_realization_status_type AS ENUM (
      'Pending',
      'On Track',
      'Achieved',
      'Shortfall'
    );
  END IF;
END $$;

-- 2. Strategic Pillars Table (links projects to Greensprings institutional goals; populated by admins in app/SQL)
CREATE TABLE IF NOT EXISTS public.strategic_pillars (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),           -- Unique UUID generated automatically
  name text UNIQUE NOT NULL,                               -- Display name of the strategic pillar
  code text UNIQUE NOT NULL,                               -- Short 3-letter institutional code
  description text NOT NULL DEFAULT '',                    -- Narrative explanation of goal scope
  target_summary text NOT NULL DEFAULT '',                 -- Headline measurable institutional target
  sort_order integer NOT NULL DEFAULT 1,                   -- Controls UI dropdown/display ordering
  created_at timestamptz NOT NULL DEFAULT now()            -- Creation timestamp in UTC
);

-- 3. Extend existing projects table with Start Date, Strategic Pillar & Outcome Realization metrics
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS start_date date NOT NULL DEFAULT CURRENT_DATE, -- Used to calculate Expected % vs Actual % velocity
  ADD COLUMN IF NOT EXISTS pillar_id uuid REFERENCES public.strategic_pillars(id) ON DELETE SET NULL, -- Optional link to institutional pillar
  ADD COLUMN IF NOT EXISTS target_kpi_name text NOT NULL DEFAULT '', -- Name of the target business outcome KPI
  ADD COLUMN IF NOT EXISTS baseline_value numeric(14,2) NOT NULL DEFAULT 0.00, -- Starting metric before project delivery
  ADD COLUMN IF NOT EXISTS target_value numeric(14,2) NOT NULL DEFAULT 100.00, -- Desired metric after project delivery
  ADD COLUMN IF NOT EXISTS actual_outcome_value numeric(14,2) NOT NULL DEFAULT 0.00, -- Measured current outcome metric
  ADD COLUMN IF NOT EXISTS verified_savings_ngn numeric(15,2) NOT NULL DEFAULT 0.00 CHECK (verified_savings_ngn >= 0), -- Verified Naira cost savings achieved
  ADD COLUMN IF NOT EXISTS benefit_realization_status public.benefit_realization_status_type NOT NULL DEFAULT 'Pending'; -- Verification state of benefits

-- Backfill sensible 90-day start dates on pre-existing rows missing start_date
UPDATE public.projects
SET start_date = COALESCE(start_date, (target_end_date - INTERVAL '90 days')::date)
WHERE start_date IS NULL;

-- 4. Root-Cause Blocker Categories on risks and leadership_actions tables
ALTER TABLE public.risks
  ADD COLUMN IF NOT EXISTS blocker_category public.blocker_category_type NOT NULL DEFAULT 'Technical / Scope';

ALTER TABLE public.leadership_actions
  ADD COLUMN IF NOT EXISTS blocker_category public.blocker_category_type NOT NULL DEFAULT 'Leadership Decision';

-- 5. Monthly Department Operational KPIs (Run-the-School SLA & Service Reliability metrics)
CREATE TABLE IF NOT EXISTS public.department_operational_kpis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),           -- Unique KPI entry ID
  department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE, -- Owning department
  campus public.campus_type NOT NULL DEFAULT 'All Campuses', -- Campus scope or school-wide
  metric_name text NOT NULL,                               -- Operational KPI label (e.g. Campus Wi-Fi Uptime)
  unit text NOT NULL DEFAULT '%',                          -- Display unit (%, hrs, count)
  target_value numeric(14,2) NOT NULL,                     -- SLA/operational target value
  actual_value numeric(14,2) NOT NULL,                     -- Recorded actual value for period_month
  higher_is_better boolean NOT NULL DEFAULT true,          -- True for uptime %, false for repair time (MTTR hrs)
  period_month text NOT NULL,                              -- Month key in YYYY-MM format
  notes text NOT NULL DEFAULT '',                          -- Operational context/commentary
  recorded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL, -- User who logged/updated the KPI
  created_at timestamptz NOT NULL DEFAULT now(),           -- Record creation timestamp
  updated_at timestamptz NOT NULL DEFAULT now(),           -- Automatically kept fresh by trigger below
  UNIQUE (department_id, campus, metric_name, period_month) -- Prevents duplicate rows for the same metric/month
);

-- Speed up department + period lookups in OperationalKpisPage and health scoring
CREATE INDEX IF NOT EXISTS idx_dept_op_kpis_dept_period
  ON public.department_operational_kpis (department_id, period_month DESC);

-- Re-attach shared set_updated_at() trigger onto department_operational_kpis
DROP TRIGGER IF EXISTS trg_dept_op_kpis_updated_at ON public.department_operational_kpis;
CREATE TRIGGER trg_dept_op_kpis_updated_at
  BEFORE UPDATE ON public.department_operational_kpis
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Enterprise & Department Health Score Snapshots (used to compute ▲/▼ trend deltas)
CREATE TABLE IF NOT EXISTS public.health_score_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),           -- Unique snapshot ID
  department_id uuid REFERENCES public.departments(id) ON DELETE CASCADE, -- NULL = school-wide enterprise score
  snapshot_date date NOT NULL DEFAULT CURRENT_DATE,        -- Calendar date snapshot was recorded
  overall_score numeric(5,2) NOT NULL CHECK (overall_score >= 0 AND overall_score <= 100), -- Weighted composite 0-100 score
  strategic_score numeric(5,2) NOT NULL CHECK (strategic_score >= 0 AND strategic_score <= 100), -- 25% pillar score
  delivery_score numeric(5,2) NOT NULL CHECK (delivery_score >= 0 AND delivery_score <= 100), -- 25% pillar score
  budget_score numeric(5,2) NOT NULL CHECK (budget_score >= 0 AND budget_score <= 100), -- 20% pillar score
  risk_score numeric(5,2) NOT NULL CHECK (risk_score >= 0 AND risk_score <= 100), -- 15% pillar score
  operational_score numeric(5,2) NOT NULL CHECK (operational_score >= 0 AND operational_score <= 100), -- 15% pillar score
  created_at timestamptz NOT NULL DEFAULT now()            -- Insertion timestamp
);

-- Enforce one enterprise snapshot per day (when department_id IS NULL)
CREATE UNIQUE INDEX IF NOT EXISTS idx_health_snapshots_enterprise_date
  ON public.health_score_snapshots (snapshot_date)
  WHERE department_id IS NULL;

-- Enforce one department snapshot per department per day
CREATE UNIQUE INDEX IF NOT EXISTS idx_health_snapshots_dept_date
  ON public.health_score_snapshots (department_id, snapshot_date)
  WHERE department_id IS NOT NULL;

-- 7. Row-Level Security Policies on newly added tables
ALTER TABLE public.strategic_pillars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.department_operational_kpis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_score_snapshots ENABLE ROW LEVEL SECURITY;

-- Anyone signed in can read strategic pillars
DROP POLICY IF EXISTS "Authenticated read strategic pillars" ON public.strategic_pillars;
CREATE POLICY "Authenticated read strategic pillars"
  ON public.strategic_pillars FOR SELECT TO authenticated USING (true);

-- Only Super Admin can create, edit, or delete strategic pillars
DROP POLICY IF EXISTS "Super Admin manages strategic pillars" ON public.strategic_pillars;
CREATE POLICY "Super Admin manages strategic pillars"
  ON public.strategic_pillars FOR ALL TO authenticated
  USING (public.current_user_role() = 'Super Admin')
  WITH CHECK (public.current_user_role() = 'Super Admin');

-- Super Admin & Executive see all operational KPIs; department users see only their own department
DROP POLICY IF EXISTS "Role-scoped operational KPI reads" ON public.department_operational_kpis;
CREATE POLICY "Role-scoped operational KPI reads"
  ON public.department_operational_kpis FOR SELECT TO authenticated
  USING (
    public.current_user_role() IN ('Super Admin', 'Executive')
    OR department_id = public.current_user_department_id()
  );

-- Super Admin (global) or Department Admin / PM (own department) can insert operational KPIs
DROP POLICY IF EXISTS "Admins and PMs manage operational KPIs in scope" ON public.department_operational_kpis;
CREATE POLICY "Admins and PMs manage operational KPIs in scope"
  ON public.department_operational_kpis FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_role() = 'Super Admin'
    OR (
      public.current_user_role() IN ('Department Admin', 'Project Manager')
      AND department_id = public.current_user_department_id()
    )
  );

-- Super Admin (global) or Department Admin / PM (own department) can update operational KPIs
DROP POLICY IF EXISTS "Admins and PMs update operational KPIs in scope" ON public.department_operational_kpis;
CREATE POLICY "Admins and PMs update operational KPIs in scope"
  ON public.department_operational_kpis FOR UPDATE TO authenticated
  USING (
    public.current_user_role() = 'Super Admin'
    OR (
      public.current_user_role() IN ('Department Admin', 'Project Manager')
      AND department_id = public.current_user_department_id()
    )
  )
  WITH CHECK (
    public.current_user_role() = 'Super Admin'
    OR (
      public.current_user_role() IN ('Department Admin', 'Project Manager')
      AND department_id = public.current_user_department_id()
    )
  );

-- Only Super Admin or scoped Department Admin can delete operational KPIs
DROP POLICY IF EXISTS "Super Admin and Dept Admin delete operational KPIs" ON public.department_operational_kpis;
CREATE POLICY "Super Admin and Dept Admin delete operational KPIs"
  ON public.department_operational_kpis FOR DELETE TO authenticated
  USING (
    public.current_user_role() = 'Super Admin'
    OR (
      public.current_user_role() = 'Department Admin'
      AND department_id = public.current_user_department_id()
    )
  );

-- Org-wide roles read all health snapshots; department users read only their department's snapshots
DROP POLICY IF EXISTS "Role-scoped health snapshot reads" ON public.health_score_snapshots;
CREATE POLICY "Role-scoped health snapshot reads"
  ON public.health_score_snapshots FOR SELECT TO authenticated
  USING (
    public.current_user_role() IN ('Super Admin', 'Executive')
    OR department_id = public.current_user_department_id()
  );

-- Only Super Admin (or backend service_role) writes health_score_snapshots
DROP POLICY IF EXISTS "Super Admin manages health snapshots" ON public.health_score_snapshots;
CREATE POLICY "Super Admin manages health snapshots"
  ON public.health_score_snapshots FOR ALL TO authenticated
  USING (public.current_user_role() = 'Super Admin')
  WITH CHECK (public.current_user_role() = 'Super Admin');

-- 8. Realtime Publication & Explicit Table/Role Grants (safely ignore if already added)
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.strategic_pillars;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.department_operational_kpis;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.health_score_snapshots;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Grant PostgreSQL table privileges to authenticated (RLS still controls row access) and service_role
GRANT SELECT, INSERT, UPDATE, DELETE ON public.strategic_pillars TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.department_operational_kpis TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.health_score_snapshots TO authenticated;
GRANT ALL ON public.strategic_pillars, public.department_operational_kpis, public.health_score_snapshots TO service_role;
