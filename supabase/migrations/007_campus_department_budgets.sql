-- ============================================================================
-- GSL Enterprise Portfolio Management — Migration 007
-- Campus-Level Budgets Rolled Up Automatically Into Whole Department Budgets
-- ============================================================================
-- Safe & additive migration:
-- 1. Adds campus_proposed_budgets and campus_approved_budgets JSONB maps to
--    public.department_budgets so each department's fiscal budget stays one
--    unified record approved in a single action, while tracking individual
--    campus allocations (Lekki, Anthony, Ikoyi, Anthos, and All Campuses
--    shared pool).
-- 2. Backfills existing rows into the 'All Campuses' shared pool so zero data
--    is lost and all existing totals stay identical.
-- 3. Installs a BEFORE INSERT OR UPDATE trigger that auto-sums campus amounts
--    into proposed_amount and approved_amount so parent totals and campus
--    splits can never drift out of sync.
-- ============================================================================

-- 1. Add campus breakdown JSONB columns (safe if re-run)
ALTER TABLE public.department_budgets
  ADD COLUMN IF NOT EXISTS campus_proposed_budgets jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS campus_approved_budgets jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 2. Backfill existing budget rows into the 'All Campuses' shared pool
UPDATE public.department_budgets
SET campus_proposed_budgets = jsonb_build_object(
  'Lekki', 0,
  'Anthony', 0,
  'Ikoyi', 0,
  'Anthos', 0,
  'All Campuses', COALESCE(proposed_amount, 0)
)
WHERE campus_proposed_budgets = '{}'::jsonb
  AND COALESCE(proposed_amount, 0) > 0;

UPDATE public.department_budgets
SET campus_approved_budgets = jsonb_build_object(
  'Lekki', 0,
  'Anthony', 0,
  'Ikoyi', 0,
  'Anthos', 0,
  'All Campuses', COALESCE(approved_amount, 0)
)
WHERE status = 'Approved'
  AND campus_approved_budgets = '{}'::jsonb
  AND COALESCE(approved_amount, 0) > 0;

-- 3. Trigger function enforcing non-negative campus budgets and auto-summing
--    whole-department totals (proposed_amount & approved_amount)
CREATE OR REPLACE FUNCTION public.sync_department_budget_campus_totals()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_campuses text[] := ARRAY['Lekki', 'Anthony', 'Ikoyi', 'Anthos', 'All Campuses'];
  v_campus text;
  v_val numeric(14,2);
  v_proposed_map jsonb := '{}'::jsonb;
  v_approved_map jsonb := '{}'::jsonb;
  v_proposed_sum numeric(14,2) := 0;
  v_approved_sum numeric(14,2) := 0;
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
    -- Fallback for legacy writes that supply proposed_amount without campus splits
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
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_department_budget_campus_totals();
