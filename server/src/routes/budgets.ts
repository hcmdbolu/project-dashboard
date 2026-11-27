import { Router } from 'express';
import { z } from 'zod';
import { getSupabaseAdmin } from '../lib/supabaseAdmin.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();

// Zod schema for Department Admin / Super Admin budget ceiling proposals
const upsertBudgetSchema = z.object({
  department_id: z.string().uuid(),
  fiscal_period: z.string().min(3).max(60),
  proposed_amount: z.number().min(0),
  status: z.enum(['Draft', 'Pending Approval']).default('Pending Approval'),
  review_notes: z.string().max(500).default(''),
});

// Zod schema for Super Admin approving or rejecting a budget proposal
const reviewBudgetSchema = z.object({
  status: z.enum(['Approved', 'Rejected']),
  approved_amount: z.number().min(0),
  review_notes: z.string().max(500).default(''),
});

// Require authentication on all budget endpoints
router.use(authenticate);

// GET /api/budgets — returns budgets scoped by role (org-wide sees all; dept roles see own dept)
router.get('/', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('department_budgets')
      .select('*')
      .order('updated_at', { ascending: false });

    if (req.user?.role !== 'Super Admin' && req.user?.role !== 'Executive') {
      if (!req.user?.departmentId) {
        res.json({ budgets: [] });
        return;
      }
      query = query.eq('department_id', req.user.departmentId);
    }

    const { data, error } = await query;
    if (error) throw error;
    res.json({ budgets: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// POST /api/budgets — creates or updates a Draft / Pending Approval department budget proposal
router.post(
  '/',
  requireRole(['Super Admin', 'Department Admin']),
  async (req, res, next) => {
    try {
      const parsed = upsertBudgetSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid budget payload', details: parsed.error.flatten() });
        return;
      }

      // Lock Department Admin proposals strictly to their own department_id
      const departmentId =
        req.user?.role === 'Department Admin'
          ? req.user.departmentId
          : parsed.data.department_id;

      if (!departmentId) {
        res.status(400).json({ error: 'Department ID is required.' });
        return;
      }

      const normalizedPeriod = parsed.data.fiscal_period.trim().replace(/\s+/g, ' ');
      const supabase = getSupabaseAdmin();

      // Match existing row case-insensitively before creating a new one so spacing/casing never duplicates budgets
      const { data: existingRows, error: lookupErr } = await supabase
        .from('department_budgets')
        .select('id, fiscal_period, status')
        .eq('department_id', departmentId);

      if (lookupErr) throw lookupErr;

      const matched = (existingRows ?? []).find(
        (b) => b.fiscal_period.trim().toLowerCase() === normalizedPeriod.toLowerCase()
      );

      if (matched) {
        if (req.user?.role === 'Department Admin' && matched.status === 'Approved') {
          res.status(403).json({ error: 'Approved budgets can only be modified by a Super Admin.' });
          return;
        }
        const { data, error } = await supabase
          .from('department_budgets')
          .update({
            fiscal_period: normalizedPeriod,
            proposed_amount: parsed.data.proposed_amount,
            status: parsed.data.status,
            submitted_by: req.user?.id,
            review_notes: parsed.data.review_notes,
          })
          .eq('id', matched.id)
          .select('*')
          .single();

        if (error) throw error;
        res.status(200).json({ budget: data });
        return;
      }

      const { data, error } = await supabase
        .from('department_budgets')
        .upsert(
          {
            department_id: departmentId,
            fiscal_period: normalizedPeriod,
            proposed_amount: parsed.data.proposed_amount,
            status: parsed.data.status,
            submitted_by: req.user?.id,
            review_notes: parsed.data.review_notes,
          },
          { onConflict: 'department_id,fiscal_period' }
        )
        .select('*')
        .single();

      if (error) throw error;
      res.status(200).json({ budget: data });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/budgets/:id — updates an existing budget row in place by primary key without creating duplicates
router.patch(
  '/:id',
  requireRole(['Super Admin', 'Department Admin']),
  async (req, res, next) => {
    try {
      const parsed = upsertBudgetSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid budget payload', details: parsed.error.flatten() });
        return;
      }

      const supabase = getSupabaseAdmin();
      const { data: existing, error: fetchErr } = await supabase
        .from('department_budgets')
        .select('*')
        .eq('id', req.params.id)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!existing) {
        res.status(404).json({ error: 'Budget not found.' });
        return;
      }

      if (req.user?.role === 'Department Admin') {
        if (existing.department_id !== req.user.departmentId) {
          res.status(403).json({ error: 'Cannot update budgets outside your department.' });
          return;
        }
        if (existing.status === 'Approved') {
          res.status(403).json({ error: 'Approved budgets can only be modified by a Super Admin.' });
          return;
        }
      }

      const targetDeptId =
        req.user?.role === 'Department Admin'
          ? existing.department_id
          : parsed.data.department_id;
      const normalizedPeriod = parsed.data.fiscal_period.trim().replace(/\s+/g, ' ');

      const { data, error } = await supabase
        .from('department_budgets')
        .update({
          department_id: targetDeptId,
          fiscal_period: normalizedPeriod,
          proposed_amount: parsed.data.proposed_amount,
          status: parsed.data.status,
          submitted_by: req.user?.id,
          review_notes: parsed.data.review_notes,
        })
        .eq('id', req.params.id)
        .select('*')
        .single();

      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ budget: data });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/budgets/:id — Super Admin removes an unwanted or duplicate budget row
router.delete('/:id', requireRole(['Super Admin']), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('department_budgets').delete().eq('id', req.params.id);
    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }
    res.json({ deletedId: req.params.id });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/budgets/:id/review — Super Admin approves (sets ceiling) or rejects a proposal
router.patch(
  '/:id/review',
  requireRole(['Super Admin']),
  async (req, res, next) => {
    try {
      const parsed = reviewBudgetSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid review payload', details: parsed.error.flatten() });
        return;
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('department_budgets')
        .update({
          status: parsed.data.status,
          // Reset approved_amount to 0 when rejected
          approved_amount:
            parsed.data.status === 'Approved' ? parsed.data.approved_amount : 0,
          approved_by: req.user?.id,
          review_notes: parsed.data.review_notes,
        })
        .eq('id', req.params.id)
        .select('*')
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        res.status(404).json({ error: 'Budget proposal not found.' });
        return;
      }
      res.json({ budget: data });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
