-- ============================================================================
-- GSL Enterprise Portfolio Management Dashboard - Forward Migration (v7 -> v8)
-- High-Volume Performance Indexes & InitPlan RLS Optimization
-- Safe to run repeatedly (100% idempotent, zero data changes).
-- ============================================================================

-- 1. Composite & Partial Indexes for Large Datasets (500 to 50,000+ rows)

-- Projects: fast department/campus filtering, priority pagination, FK joins, and overdue scans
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

-- Risks: fast open-risk counting, severity triage, and department rollups
CREATE INDEX IF NOT EXISTS idx_risks_dept_status_severity
  ON public.risks (department_id, status, severity);

CREATE INDEX IF NOT EXISTS idx_risks_open_project
  ON public.risks (project_id)
  WHERE status <> 'Closed';

CREATE INDEX IF NOT EXISTS idx_risks_created_id
  ON public.risks (created_at DESC, id ASC);

-- Leadership Actions: instant overdue cron updates & chronological decision queues
CREATE INDEX IF NOT EXISTS idx_actions_status_due_date
  ON public.leadership_actions (status, due_date);

CREATE INDEX IF NOT EXISTS idx_actions_dept_status
  ON public.leadership_actions (department_id, status);

CREATE INDEX IF NOT EXISTS idx_actions_due_id
  ON public.leadership_actions (due_date ASC, id ASC);

-- Department Budgets: fast approved-ceiling rollups and recency ordering
CREATE INDEX IF NOT EXISTS idx_budgets_dept_status_updated
  ON public.department_budgets (department_id, status, updated_at DESC);

-- Operational KPIs & Snapshots: fast latest-period lookup and trend history queries
CREATE INDEX IF NOT EXISTS idx_op_kpis_dept_campus_period
  ON public.department_operational_kpis (department_id, campus, period_month DESC);

CREATE INDEX IF NOT EXISTS idx_health_snapshots_dept_date_desc
  ON public.health_score_snapshots (department_id, snapshot_date DESC);

-- Categories & Profiles: fast scoped pickers and sorted directory queries
CREATE INDEX IF NOT EXISTS idx_categories_dept_name
  ON public.categories (department_id, name);

CREATE INDEX IF NOT EXISTS idx_profiles_fullname_id
  ON public.profiles (full_name ASC, id ASC);

-- 2. Single-Lookup RLS Helper Functions (reduces per-row profiles lookups from 4x to 1x)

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

-- 3. InitPlan Short-Circuit Read Policies
-- Wrapping helper calls in (SELECT ...) allows PostgreSQL to evaluate the caller's role ONCE
-- per query instead of per row, eliminating N x function calls on large table scans.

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

DROP POLICY IF EXISTS "Project co-owner reads" ON public.project_owners;
CREATE POLICY "Project co-owner reads"
  ON public.project_owners FOR SELECT TO authenticated
  USING (
    (SELECT public.current_user_role()) IN ('Super Admin', 'Executive')
    OR user_id = (SELECT auth.uid())
    OR public.can_view_project(project_id)
  );

DROP POLICY IF EXISTS "Project dept-owner reads" ON public.project_department_owners;
CREATE POLICY "Project dept-owner reads"
  ON public.project_department_owners FOR SELECT TO authenticated
  USING (
    (SELECT public.current_user_role()) IN ('Super Admin', 'Executive')
    OR department_id = (SELECT public.current_user_department_id())
    OR public.can_view_project(project_id)
  );

DROP POLICY IF EXISTS "Role-scoped audit log reads" ON public.audit_logs;
CREATE POLICY "Role-scoped audit log reads"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (
    (SELECT public.current_user_role()) IN ('Super Admin', 'Executive')
    OR public.can_view_project(project_id)
  );

-- Refresh planner statistics immediately so PostgreSQL uses the new composite indexes
ANALYZE public.departments;
ANALYZE public.categories;
ANALYZE public.profiles;
ANALYZE public.department_budgets;
ANALYZE public.projects;
ANALYZE public.project_owners;
ANALYZE public.project_department_owners;
ANALYZE public.risks;
ANALYZE public.leadership_actions;
ANALYZE public.audit_logs;
ANALYZE public.department_operational_kpis;
ANALYZE public.health_score_snapshots;
