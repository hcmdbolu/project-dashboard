import { Router } from 'express';
import { z } from 'zod';
import { syncOverdueLeadershipActions } from '../jobs/overdueActions.js';
import { getSupabaseAdmin } from '../lib/supabaseAdmin.js';
import { fetchAllRows } from '../lib/supabaseFetch.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();

// Zod schema validating up to 200 project rows per Excel/JSON bulk import request
const bulkImportSchema = z.object({
  projects: z
    .array(
      z.object({
        project_code: z.string().optional().default(''),
        department_id: z.string().uuid().optional(),
        category_id: z.string().uuid().nullable().optional(),
        name: z.string().min(1),
        campus: z.enum(['Lekki', 'Ikoyi', 'Anthos', 'Anthony', 'All Campuses']),
        project_manager_id: z.string().uuid().nullable().optional(),
        owner_id: z.string().uuid().nullable().optional(),
        technical_lead_name: z.string().default(''),
        approval_authority: z.string().default(''),
        problem_solved: z.string().default(''),
        expected_benefit: z.string().default(''),
        savings_efficiency: z.string().default(''),
        percent_complete: z.number().int().min(0).max(100),
        schedule_status: z
          .enum(['On Schedule', 'Behind Schedule', 'Completed', 'Not Started'])
          .default('On Schedule'),
        rag_status: z.enum(['Green', 'Amber', 'Red', 'Blue']),
        business_impact: z.number().min(1).max(5).default(3),
        risk_level: z.number().min(1).max(5).default(3),
        urgency: z.number().min(1).max(5).default(3),
        strategic_importance: z.number().min(1).max(5).default(3),
        approved_budget: z.number().min(0),
        actual_spend: z.number().min(0),
        procurement_status: z
          .enum([
            'Not Started',
            'RFQ / Tendering',
            'Vendor Selected',
            'PO Issued',
            'Delivered',
            'N/A',
          ])
          .default('Not Started'),
        next_milestone: z.string().default(''),
        milestone_due_date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
        target_end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
    )
    .min(1)
    .max(200),
});

// Color-word-free status display labels used in CSV exports
const STATUS_LABEL_MAP: Record<string, string> = {
  Green: 'On Track',
  Amber: 'Attention Needed',
  Red: 'Critical / At Risk',
  Blue: 'Completed',
};

// RFC-4180 CSV field escaper (quotes strings containing commas, quotes, or newlines)
function escapeCsv(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// Fetch projects visible to the authenticated user (paginated safely beyond 1,000 rows)
async function fetchScopedProjects(
  user: NonNullable<Express.Request['user']>,
  options: { orderByPriority?: boolean; columns?: string } = {}
): Promise<Array<Record<string, unknown>>> {
  const { orderByPriority = false, columns = '*' } = options;
  const supabase = getSupabaseAdmin();

  const loadProjects = fetchAllRows<Record<string, unknown>>((from, to) => {
    let query = supabase.from('projects').select(columns);
    if (orderByPriority) {
      query = query.order('priority_score', { ascending: false });
    }
    return query.order('id', { ascending: true }).range(from, to);
  });

  if (user.role === 'Super Admin' || user.role === 'Executive') {
    return loadProjects;
  }

  // Load multi-owner and department-owner junction rows for the caller in parallel (paginated)
  const [projects, coOwnerRows, deptOwnerRows] = await Promise.all([
    loadProjects,
    fetchAllRows<{ project_id: string }>((from, to) =>
      supabase
        .from('project_owners')
        .select('project_id')
        .eq('user_id', user.id)
        .order('project_id', { ascending: true })
        .range(from, to)
    ),
    user.departmentId
      ? fetchAllRows<{ project_id: string }>((from, to) =>
          supabase
            .from('project_department_owners')
            .select('project_id')
            .eq('department_id', user.departmentId!)
            .order('project_id', { ascending: true })
            .range(from, to)
        )
      : Promise.resolve([]),
  ]);

  const coOwnedIds = new Set(coOwnerRows.map((r) => r.project_id));
  const deptSharedIds = new Set(deptOwnerRows.map((r) => r.project_id));

  return projects.filter((p) => {
    const pid = String(p.id);
    if (user.role === 'Department Admin' || user.role === 'Project Manager') {
      return (
        (user.departmentId && p.department_id === user.departmentId) ||
        p.owner_id === user.id ||
        coOwnedIds.has(pid) ||
        deptSharedIds.has(pid)
      );
    }
    // Project Owner: directly assigned co-owner or shared with their department
    return p.owner_id === user.id || coOwnedIds.has(pid) || deptSharedIds.has(pid);
  });
}

// Require valid Supabase JWT across all portfolio endpoints
router.use(authenticate);

// GET /api/portfolio/summary — computes server-side KPI totals strictly scoped to caller role/department
router.get('/summary', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(
      new Date()
    );

    const [projects, allRisks, allActions] = await Promise.all([
      fetchScopedProjects(req.user!, {
        columns:
          'id, department_id, owner_id, rag_status, schedule_status, percent_complete, approved_budget, actual_spend, target_end_date',
      }),
      fetchAllRows<{ id: string; project_id: string; status: string }>((from, to) =>
        supabase
          .from('risks')
          .select('id, project_id, status')
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAllRows<{ id: string; project_id: string; status: string }>((from, to) =>
        supabase
          .from('leadership_actions')
          .select('id, project_id, status')
          .order('id', { ascending: true })
          .range(from, to)
      ),
    ]);

    const projectIds = new Set(projects.map((p) => String(p.id)));

    // Single-pass aggregation over projects, risks, and actions
    const totalProjects = projects.length;
    let completedProjects = 0;
    let onTrackProjects = 0;
    let attentionProjects = 0;
    let criticalProjects = 0;
    let behindScheduleProjects = 0;
    let percentSum = 0;
    let totalApprovedBudget = 0;
    let totalActualSpend = 0;

    for (const p of projects) {
      const pct = Number(p.percent_complete || 0);
      percentSum += pct;
      totalApprovedBudget += Number(p.approved_budget || 0);
      totalActualSpend += Number(p.actual_spend || 0);

      if (p.rag_status === 'Blue' || p.schedule_status === 'Completed' || pct >= 100) {
        completedProjects += 1;
      }
      if (p.rag_status === 'Green') onTrackProjects += 1;
      else if (p.rag_status === 'Amber') attentionProjects += 1;
      else if (p.rag_status === 'Red') criticalProjects += 1;

      if (
        p.rag_status !== 'Blue' &&
        p.schedule_status !== 'Completed' &&
        (p.schedule_status === 'Behind Schedule' ||
          (Boolean(p.target_end_date) && String(p.target_end_date) < today))
      ) {
        behindScheduleProjects += 1;
      }
    }

    let openRisks = 0;
    for (const r of allRisks) {
      if (r.status !== 'Closed' && projectIds.has(r.project_id)) {
        openRisks += 1;
      }
    }

    let openLeadershipActions = 0;
    for (const a of allActions) {
      if (a.status !== 'Closed' && projectIds.has(a.project_id)) {
        openLeadershipActions += 1;
      }
    }

    const avgPercentComplete =
      totalProjects > 0 ? Math.round(percentSum / totalProjects) : 0;

    res.json({
      totalProjects,
      completedProjects,
      onTrackProjects,
      attentionProjects,
      criticalProjects,
      behindScheduleProjects,
      avgPercentComplete,
      totalApprovedBudget,
      totalActualSpend,
      remainingBudget: totalApprovedBudget - totalActualSpend,
      openRisks,
      openLeadershipActions,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/portfolio/export — streams downloadable CSV ranked by priority_score DESC
router.get('/export', async (req, res, next) => {
  try {
    const data = await fetchScopedProjects(req.user!, { orderByPriority: true });

    const headers = [
      'Project Code',
      'Project Name',
      'Campus',
      'Technical Lead',
      'Approval Authority',
      '% Complete',
      'Schedule Status',
      'Project Status',
      'Priority Score',
      'Approved Budget',
      'Actual Spend',
      'Remaining Budget',
      'Procurement Status',
      'Next Milestone',
      'Milestone Due Date',
      'Target End Date',
      'Expected Benefit',
    ];

    const rows = (data ?? []).map((p) =>
      [
        p.project_code,
        p.name,
        p.campus,
        p.technical_lead_name,
        p.approval_authority,
        p.percent_complete,
        p.schedule_status,
        STATUS_LABEL_MAP[String(p.rag_status ?? '')] ?? p.rag_status,
        p.priority_score,
        p.approved_budget,
        p.actual_spend,
        Number(p.approved_budget || 0) - Number(p.actual_spend || 0),
        p.procurement_status,
        p.next_milestone,
        p.milestone_due_date,
        p.target_end_date,
        p.expected_benefit,
      ]
        .map(escapeCsv)
        .join(',')
    );

    const csv = [headers.join(','), ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="gsl-enterprise-portfolio.csv"');
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

// POST /api/portfolio/import — bulk imports projects (upserts if project_code given, auto-generates if blank)
router.post(
  '/import',
  requireRole(['Super Admin', 'Department Admin', 'Project Manager']),
  async (req, res, next) => {
    try {
      const parsed = bulkImportSchema.safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json({ error: 'Invalid import payload', details: parsed.error.flatten() });
        return;
      }

      const supabase = getSupabaseAdmin();
      const upsertRows: Array<Record<string, unknown>> = [];
      const insertRows: Array<Record<string, unknown>> = [];

      for (const item of parsed.data.projects) {
        const deptId =
          req.user?.role === 'Super Admin'
            ? item.department_id
            : req.user?.departmentId;

        if (!deptId) continue;

        const row = {
          ...item,
          department_id: deptId,
          updated_by: req.user?.id,
        };

        const trimmedCode = item.project_code?.trim() || '';
        if (trimmedCode !== '') {
          upsertRows.push({ ...row, project_code: trimmedCode });
        } else {
          // Omit project_code so PostgreSQL trigger generates GSL-PROJECT-XXX automatically
          const { project_code: _omit, ...insertRow } = row;
          insertRows.push(insertRow);
        }
      }

      // Single batched ownership check instead of N sequential SELECTs for non-Super-Admin imports
      if (upsertRows.length > 0 && req.user?.role !== 'Super Admin') {
        const codes = Array.from(new Set(upsertRows.map((r) => String(r.project_code))));
        const { data: existingList, error: existingErr } = await supabase
          .from('projects')
          .select('project_code, department_id')
          .in('project_code', codes);
        if (existingErr) throw existingErr;

        const deptMap = new Map(
          (existingList ?? []).map((e) => [String(e.project_code), String(e.department_id)])
        );
        for (const r of upsertRows) {
          const code = String(r.project_code);
          const ownerDept = deptMap.get(code);
          if (ownerDept && ownerDept !== String(r.department_id)) {
            res.status(403).json({
              error: `Cannot overwrite ${code}: belongs to another department.`,
            });
            return;
          }
        }
      }

      const CHUNK_SIZE = 50;
      const results: Array<{ id: string; project_code: string }> = [];

      // Chunked batch upserts (50 rows per round-trip instead of 1-by-1)
      for (let i = 0; i < upsertRows.length; i += CHUNK_SIZE) {
        const chunk = upsertRows.slice(i, i + CHUNK_SIZE);
        const { data, error } = await supabase
          .from('projects')
          .upsert(chunk, { onConflict: 'project_code' })
          .select('id, project_code');
        if (error) throw error;
        if (data) results.push(...(data as Array<{ id: string; project_code: string }>));
      }

      // Chunked batch inserts (50 rows per round-trip)
      for (let i = 0; i < insertRows.length; i += CHUNK_SIZE) {
        const chunk = insertRows.slice(i, i + CHUNK_SIZE);
        const { data, error } = await supabase
          .from('projects')
          .insert(chunk)
          .select('id, project_code');
        if (error) throw error;
        if (data) results.push(...(data as Array<{ id: string; project_code: string }>));
      }

      res.status(200).json({
        importedCount: results.length,
        projects: results,
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/portfolio/sync-overdue — manually invokes overdue leadership action status sync
router.post(
  '/sync-overdue',
  requireRole(['Super Admin', 'Department Admin', 'Project Manager']),
  async (_req, res, next) => {
    try {
      const updatedCount = await syncOverdueLeadershipActions();
      res.json({ updatedCount });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
