// Central portfolio state provider managing Supabase/demo data hydration, Realtime subscriptions, scoping, and CRUD mutations
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  computePortfolioKpis,
  computePriorityScore,
  createEmptyCampusBudgets,
  isProjectAssignedToDepartment,
  isProjectAssignedToOwner,
  normalizeCampusBudgets,
  sumCampusBudgets,
} from '../lib/formatters';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { fetchAllRows } from '../lib/supabaseFetch';
import {
  AuditLog,
  BudgetStatus,
  CampusBudgetMap,
  CategoryItem,
  Department,
  DepartmentBudget,
  DepartmentInput,
  DepartmentOperationalKpi,
  DepartmentOperationalKpiInput,
  HealthScoreSnapshot,
  LeadershipAction,
  LeadershipActionInput,
  PortfolioKpis,
  Profile,
  Project,
  ProjectDepartmentOwnerEntry,
  ProjectInput,
  ProjectOwnerEntry,
  Risk,
  RiskInput,
  StrategicPillar,
  ToastMessage,
} from '../types/portfolio';
import { useAuth } from './AuthContext';

// Context surface exposed via usePortfolio() across dashboard, pages, and modals
interface PortfolioContextValue {
  departments: Department[];
  categories: CategoryItem[];
  profiles: Profile[];
  budgets: DepartmentBudget[];
  allVisibleBudgets: DepartmentBudget[];
  projects: Project[];
  allVisibleProjects: Project[];
  risks: Risk[];
  allVisibleRisks: Risk[];
  actions: LeadershipAction[];
  allVisibleActions: LeadershipAction[];
  auditLogs: AuditLog[];
  strategicPillars: StrategicPillar[];
  operationalKpis: DepartmentOperationalKpi[];
  healthSnapshots: HealthScoreSnapshot[];
  kpis: PortfolioKpis;
  selectedDepartmentId: string | 'ALL';
  setSelectedDepartmentId: (deptId: string | 'ALL') => void;
  activeDepartment: Department | null;
  loading: boolean;
  realtimeConnected: boolean;
  onlineUserIds: string[];
  seenOnlineUserIds: string[];
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  refreshAll: () => Promise<void>;
  getDepartmentName: (departmentId: string | null | undefined) => string;
  getCategoryName: (categoryId: string | null | undefined) => string;
  getPillarName: (pillarId: string | null | undefined) => string;
  getProfileName: (profileId: string | null | undefined) => string;
  upsertOperationalKpi: (input: DepartmentOperationalKpiInput, id?: string) => Promise<boolean>;
  deleteOperationalKpi: (id: string) => Promise<boolean>;
  captureHealthSnapshot: () => Promise<boolean>;
  createCategory: (name: string, departmentId: string | null) => Promise<CategoryItem | null>;
  createDepartment: (input: DepartmentInput) => Promise<boolean>;
  updateDepartment: (id: string, input: Partial<DepartmentInput>) => Promise<boolean>;
  deleteDepartment: (id: string) => Promise<boolean>;
  submitDepartmentBudget: (
    departmentId: string,
    fiscalPeriod: string,
    campusProposedBudgets: CampusBudgetMap,
    status: 'Draft' | 'Pending Approval',
    reviewNotes?: string,
    budgetId?: string
  ) => Promise<boolean>;
  reviewDepartmentBudget: (
    budgetId: string,
    status: Extract<BudgetStatus, 'Approved' | 'Rejected'>,
    campusApprovedBudgets: CampusBudgetMap,
    reviewNotes: string
  ) => Promise<boolean>;
  deleteDepartmentBudget: (budgetId: string) => Promise<boolean>;
  updateProjectInline: (
    id: string,
    patch: Partial<Pick<Project, 'percent_complete' | 'rag_status' | 'schedule_status'>>
  ) => Promise<boolean>;
  createProject: (input: ProjectInput) => Promise<boolean>;
  updateProject: (id: string, input: Partial<ProjectInput>) => Promise<boolean>;
  bulkImportProjects: (items: ProjectInput[]) => Promise<number>;
  deleteProject: (id: string) => Promise<boolean>;
  createRisk: (input: RiskInput) => Promise<boolean>;
  updateRisk: (id: string, input: Partial<RiskInput>) => Promise<boolean>;
  deleteRisk: (id: string) => Promise<boolean>;
  createAction: (input: LeadershipActionInput) => Promise<boolean>;
  updateAction: (id: string, input: Partial<LeadershipActionInput>) => Promise<boolean>;
  deleteAction: (id: string) => Promise<boolean>;
}

const PortfolioContext = createContext<PortfolioContextValue | undefined>(undefined);

// Express backend URL used for privileged service-role operations (department/user/executive endpoints)
const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || 'http://localhost:4000';

// Coerce optional date form strings so cleared inputs persist as SQL NULL instead of invalid ""
const normalizeOptionalDate = (value?: string | null): string | null => {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

// Normalize numeric Postgres fields (which PostgREST can return as strings) into safe JS numbers
const normalizeProjectRow = (p: Project): Project => ({
  ...p,
  percent_complete: Number(p.percent_complete ?? 0),
  business_impact: Number(p.business_impact ?? 0),
  risk_level: Number(p.risk_level ?? 0),
  urgency: Number(p.urgency ?? 0),
  strategic_importance: Number(p.strategic_importance ?? 0),
  priority_score: Number(p.priority_score ?? 0),
  approved_budget: Number(p.approved_budget ?? 0),
  actual_spend: Number(p.actual_spend ?? 0),
  baseline_value: p.baseline_value == null ? 0 : Number(p.baseline_value),
  target_value: p.target_value == null ? 100 : Number(p.target_value),
  actual_outcome_value: p.actual_outcome_value == null ? 0 : Number(p.actual_outcome_value),
  verified_savings_ngn: p.verified_savings_ngn == null ? 0 : Number(p.verified_savings_ngn),
});

const normalizeBudgetRow = (b: DepartmentBudget): DepartmentBudget => {
  const rawProposed = Number(b.proposed_amount ?? 0);
  const rawApproved = Number(b.approved_amount ?? 0);
  const campusProposed = normalizeCampusBudgets(b.campus_proposed_budgets, rawProposed);
  const campusApproved =
    b.status === 'Approved'
      ? normalizeCampusBudgets(b.campus_approved_budgets, rawApproved)
      : createEmptyCampusBudgets();
  return {
    ...b,
    campus_proposed_budgets: campusProposed,
    campus_approved_budgets: campusApproved,
    proposed_amount: sumCampusBudgets(campusProposed),
    approved_amount: b.status === 'Approved' ? sumCampusBudgets(campusApproved) : 0,
  };
};

const normalizeOperationalKpiRow = (k: DepartmentOperationalKpi): DepartmentOperationalKpi => ({
  ...k,
  target_value: Number(k.target_value ?? 0),
  actual_value: Number(k.actual_value ?? 0),
});

const normalizeSnapshotRow = (s: HealthScoreSnapshot): HealthScoreSnapshot => ({
  ...s,
  overall_score: Number(s.overall_score ?? 0),
  strategic_score: Number(s.strategic_score ?? 0),
  delivery_score: Number(s.delivery_score ?? 0),
  budget_score: Number(s.budget_score ?? 0),
  risk_score: Number(s.risk_score ?? 0),
  operational_score: Number(s.operational_score ?? 0),
});

// Global provider holding normalized tables, scoped projections, and optimistic mutations
export const PortfolioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    session,
    role,
    departmentId,
    isOrgWide,
    isSuperAdmin,
    canCreateProject,
    canManageOwnership,
    canProposeBudgets,
    canApproveBudgets,
    canEditProject,
    canDeleteProject,
    profile,
  } = useAuth();
  // Stable identity key: changes only on real sign-in/out, never on silent token refreshes
  const userId = session?.user?.id ?? null;

  const [departments, setDepartments] = useState<Department[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [budgets, setBudgets] = useState<DepartmentBudget[]>([]);
  const [rawProjects, setRawProjects] = useState<Project[]>([]);
  const [projectOwners, setProjectOwners] = useState<ProjectOwnerEntry[]>([]);
  const [projectDepartmentOwners, setProjectDepartmentOwners] = useState<
    ProjectDepartmentOwnerEntry[]
  >([]);
  const [rawRisks, setRawRisks] = useState<Risk[]>([]);
  const [rawActions, setRawActions] = useState<LeadershipAction[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [strategicPillars, setStrategicPillars] = useState<StrategicPillar[]>([]);
  const [rawOperationalKpis, setRawOperationalKpis] = useState<DepartmentOperationalKpi[]>([]);
  const [healthSnapshots, setHealthSnapshots] = useState<HealthScoreSnapshot[]>([]);
  const [selectedDepartmentId, setSelectedDepartmentIdState] = useState<string | 'ALL'>(
    'ALL'
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [realtimeConnected, setRealtimeConnected] = useState<boolean>(
    !isSupabaseConfigured
  );
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [seenOnlineUserIds, setSeenOnlineUserIds] = useState<string[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Lazy-load demo fixtures ONLY when Supabase is unconfigured (keeps 35 KB out of live production bundles)
  useEffect(() => {
    if (isSupabaseConfigured) return;
    let active = true;
    void import('../data/demoData').then((mod) => {
      if (!active) return;
      setDepartments(mod.DEMO_DEPARTMENTS);
      setCategories(mod.DEMO_CATEGORIES);
      setProfiles(mod.DEMO_USERS);
      setBudgets(mod.DEMO_BUDGETS);
      setRawProjects(mod.DEMO_PROJECTS);
      setProjectOwners(
        mod.DEMO_PROJECTS.flatMap((p) =>
          (p.owner_ids ?? []).map((user_id) => ({ project_id: p.id, user_id }))
        )
      );
      setProjectDepartmentOwners(
        mod.DEMO_PROJECTS.flatMap((p) =>
          (p.owner_department_ids ?? []).map((department_id) => ({
            project_id: p.id,
            department_id,
          }))
        )
      );
      setRawRisks(mod.DEMO_RISKS);
      setRawActions(mod.DEMO_ACTIONS);
      setAuditLogs(mod.DEMO_AUDIT_LOGS);
      setStrategicPillars(mod.DEMO_STRATEGIC_PILLARS);
      setRawOperationalKpis(mod.DEMO_OPERATIONAL_KPIS);
      setHealthSnapshots(mod.DEMO_HEALTH_SNAPSHOTS);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  // Lock selectedDepartmentId for non-org-wide roles
  useEffect(() => {
    if (!isOrgWide && departmentId) {
      setSelectedDepartmentIdState(departmentId);
    } else if (isOrgWide) {
      setSelectedDepartmentIdState('ALL');
    }
  }, [departmentId, isOrgWide]);

  const setSelectedDepartmentId = useCallback(
    (deptId: string | 'ALL') => {
      if (!isOrgWide && departmentId) {
        setSelectedDepartmentIdState(departmentId);
        return;
      }
      setSelectedDepartmentIdState(deptId);
    },
    [departmentId, isOrgWide]
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Table-specific paginated fetchers so large tables (>1,000 rows) never silently truncate
  // and Realtime updates only reload the exact table(s) that changed instead of all 13 tables
  const refreshTables = useCallback(
    async (tables: Iterable<string>): Promise<{ message: string } | null> => {
      const client = supabase;
      if (!isSupabaseConfigured || !client || !userId) return null;

      const unique = Array.from(new Set(tables));
      if (unique.length === 0) return null;

      const results = await Promise.all(
        unique.map(async (table): Promise<{ message: string } | null> => {
          switch (table) {
            case 'departments': {
              const res = await fetchAllRows<Department>((from, to) =>
                client
                  .from('departments')
                  .select('id, name, code, description, created_at')
                  .order('name', { ascending: true })
                  .order('id', { ascending: true })
                  .range(from, to)
              );
              if (res.error) return res.error;
              setDepartments(res.data);
              return null;
            }
            case 'categories': {
              const res = await fetchAllRows<CategoryItem>((from, to) =>
                client
                  .from('categories')
                  .select('id, name, department_id, created_by, created_at')
                  .order('name', { ascending: true })
                  .order('id', { ascending: true })
                  .range(from, to)
              );
              if (res.error) return res.error;
              setCategories(res.data);
              return null;
            }
            case 'profiles': {
              const res = await fetchAllRows<Profile>((from, to) =>
                client
                  .from('profiles')
                  .select('id, full_name, email, role, department_id, campus')
                  .order('full_name', { ascending: true })
                  .order('id', { ascending: true })
                  .range(from, to)
              );
              if (res.error) return res.error;
              setProfiles(res.data);
              return null;
            }
            case 'department_budgets': {
              const res = await fetchAllRows<DepartmentBudget>((from, to) =>
                client
                  .from('department_budgets')
                  .select('*')
                  .order('updated_at', { ascending: false })
                  .order('id', { ascending: true })
                  .range(from, to)
              );
              if (res.error) return res.error;
              setBudgets(res.data.map(normalizeBudgetRow));
              return null;
            }
            case 'projects': {
              const res = await fetchAllRows<Project>((from, to) =>
                client
                  .from('projects')
                  .select('*')
                  .order('priority_score', { ascending: false })
                  .order('id', { ascending: true })
                  .range(from, to)
              );
              if (res.error) return res.error;
              setRawProjects(res.data.map(normalizeProjectRow));
              return null;
            }
            case 'project_owners': {
              const res = await fetchAllRows<ProjectOwnerEntry>((from, to) =>
                client
                  .from('project_owners')
                  .select('project_id, user_id, created_at')
                  .order('project_id', { ascending: true })
                  .order('user_id', { ascending: true })
                  .range(from, to)
              );
              if (res.error) return res.error;
              setProjectOwners(res.data);
              return null;
            }
            case 'project_department_owners': {
              const res = await fetchAllRows<ProjectDepartmentOwnerEntry>((from, to) =>
                client
                  .from('project_department_owners')
                  .select('project_id, department_id, created_at')
                  .order('project_id', { ascending: true })
                  .order('department_id', { ascending: true })
                  .range(from, to)
              );
              if (res.error) return res.error;
              setProjectDepartmentOwners(res.data);
              return null;
            }
            case 'risks': {
              const res = await fetchAllRows<Risk>((from, to) =>
                client
                  .from('risks')
                  .select('*')
                  .order('created_at', { ascending: false })
                  .order('id', { ascending: true })
                  .range(from, to)
              );
              if (res.error) return res.error;
              setRawRisks(res.data);
              return null;
            }
            case 'leadership_actions': {
              const res = await fetchAllRows<LeadershipAction>((from, to) =>
                client
                  .from('leadership_actions')
                  .select('*')
                  .order('due_date', { ascending: true })
                  .order('id', { ascending: true })
                  .range(from, to)
              );
              if (res.error) return res.error;
              setRawActions(res.data);
              return null;
            }
            case 'strategic_pillars': {
              const res = await client
                .from('strategic_pillars')
                .select('*')
                .order('sort_order', { ascending: true });
              if (!res.error) {
                setStrategicPillars((res.data ?? []) as StrategicPillar[]);
              }
              return null;
            }
            case 'department_operational_kpis': {
              const res = await fetchAllRows<DepartmentOperationalKpi>((from, to) =>
                client
                  .from('department_operational_kpis')
                  .select('*')
                  .order('period_month', { ascending: false })
                  .order('id', { ascending: true })
                  .range(from, to)
              );
              if (!res.error) {
                setRawOperationalKpis(res.data.map(normalizeOperationalKpiRow));
              }
              return null;
            }
            case 'health_score_snapshots': {
              const res = await client
                .from('health_score_snapshots')
                .select('*')
                .order('snapshot_date', { ascending: false })
                .limit(120);
              if (!res.error) {
                setHealthSnapshots(
                  ((res.data ?? []) as HealthScoreSnapshot[]).map(normalizeSnapshotRow)
                );
              }
              return null;
            }
            default:
              return null;
          }
        })
      );

      return results.find((err) => err !== null) ?? null;
    },
    [userId]
  );

  // Fetch core portfolio tables on sign-in (omitting global audit_logs, which load lazily per project)
  const fetchCore = useCallback(
    async (silent: boolean, includeExecutive = false) => {
      if (!isSupabaseConfigured || !supabase) {
        return;
      }
      if (!userId) {
        setDepartments([]);
        setCategories([]);
        setProfiles([]);
        setBudgets([]);
        setRawProjects([]);
        setProjectOwners([]);
        setProjectDepartmentOwners([]);
        setRawRisks([]);
        setRawActions([]);
        setAuditLogs([]);
        setStrategicPillars([]);
        setRawOperationalKpis([]);
        setHealthSnapshots([]);
        setLoading(false);
        return;
      }

      if (!silent) setLoading(true);
      const coreTables = [
        'departments',
        'categories',
        'profiles',
        'department_budgets',
        'projects',
        'project_owners',
        'project_department_owners',
        'risks',
        'leadership_actions',
      ];
      if (includeExecutive) {
        coreTables.push(
          'strategic_pillars',
          'department_operational_kpis',
          'health_score_snapshots'
        );
      }

      const firstError = await refreshTables(coreTables);
      if (firstError) {
        if (silent) {
          console.error('[Portfolio] Background refresh failed:', firstError.message);
        } else {
          pushToast({
            type: 'error',
            title: 'Failed to load portfolio data',
            message: firstError.message,
          });
        }
      }
      setLoading(false);
    },
    [pushToast, refreshTables, userId]
  );

  // Crash-safe wrapper guaranteeing the loading flag always resets, even on network exceptions
  const fetchAll = useCallback(
    async (silent: boolean, includeExecutive = false) => {
      try {
        await fetchCore(silent, includeExecutive);
      } catch (err) {
        console.error('[Portfolio] Data load failed:', err);
        if (!silent) {
          pushToast({
            type: 'error',
            title: 'Failed to load portfolio data',
            message: err instanceof Error ? err.message : 'Network error. Please retry.',
          });
        }
      } finally {
        setLoading(false);
      }
    },
    [fetchCore, pushToast]
  );

  // Manual refresh used by the header Refresh button and post-import reloads
  const refreshAll = useCallback(
    () => fetchAll(false, isSuperAdmin),
    [fetchAll, isSuperAdmin]
  );

  // Debounce bursts of realtime events into a targeted refresh of ONLY the changed table(s)
  const refreshTimerRef = useRef<number | null>(null);
  const dirtyTablesRef = useRef<Set<string>>(new Set());
  const scheduleTableRefresh = useCallback(
    (table: string) => {
      dirtyTablesRef.current.add(table);
      if (refreshTimerRef.current !== null) window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = window.setTimeout(() => {
        refreshTimerRef.current = null;
        const tablesToSync = Array.from(dirtyTablesRef.current);
        dirtyTablesRef.current.clear();
        void refreshTables(tablesToSync).catch((err) => {
          console.error('[Portfolio] Realtime table sync failed:', err);
        });
      }, 800);
    },
    [refreshTables]
  );

  // Load core tables once whenever the signed-in user changes (independent of role resolution timing)
  useEffect(() => {
    void fetchAll(false, false);
  }, [fetchAll]);

  // Load Super Admin-only Executive Evolution tables ONLY for Super Admin sessions
  useEffect(() => {
    if (!isSupabaseConfigured || !userId) return;
    if (!isSuperAdmin) {
      setStrategicPillars([]);
      setRawOperationalKpis([]);
      setHealthSnapshots([]);
      return;
    }
    void refreshTables([
      'strategic_pillars',
      'department_operational_kpis',
      'health_score_snapshots',
    ]);
  }, [isSuperAdmin, refreshTables, userId]);

  // Subscribe to Supabase Realtime Postgres change events with targeted per-table refreshes
  useEffect(() => {
    const client = supabase;
    if (!isSupabaseConfigured || !client || !userId) return;

    const watchedTables = [
      'departments',
      'categories',
      'department_budgets',
      'projects',
      'project_owners',
      'project_department_owners',
      'risks',
      'leadership_actions',
      ...(isSuperAdmin
        ? ['department_operational_kpis', 'health_score_snapshots']
        : []),
    ];

    let channel = client.channel('gsl-enterprise-realtime');
    watchedTables.forEach((table) => {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        () => scheduleTableRefresh(table)
      );
    });
    channel.subscribe((status) => {
      setRealtimeConnected(status === 'SUBSCRIBED');
    });

    return () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      dirtyTablesRef.current.clear();
      client.removeChannel(channel);
    };
  }, [isSuperAdmin, scheduleTableRefresh, userId]);

  // Track real-time online user presence across active sessions (Supabase Realtime Presence or Demo Persona)
  useEffect(() => {
    const client = supabase;
    if (!isSupabaseConfigured || !client) {
      const demoId = profile?.id;
      if (demoId) {
        setOnlineUserIds([demoId]);
        setSeenOnlineUserIds((prev) => (prev.includes(demoId) ? prev : [...prev, demoId]));
      } else {
        setOnlineUserIds([]);
      }
      return;
    }

    if (!userId) {
      setOnlineUserIds([]);
      return;
    }

    const presenceChannel = client.channel('gsl-user-presence', {
      config: { presence: { key: userId } },
    });

    const syncOnlineUsers = () => {
      const state = presenceChannel.presenceState();
      const activeIds = Object.keys(state).filter(Boolean);
      setOnlineUserIds(activeIds);
      if (activeIds.length > 0) {
        setSeenOnlineUserIds((prev) => {
          const merged = new Set([...prev, ...activeIds]);
          return merged.size === prev.length ? prev : Array.from(merged);
        });
      }
    };

    presenceChannel
      .on('presence', { event: 'sync' }, syncOnlineUsers)
      .on('presence', { event: 'join' }, syncOnlineUsers)
      .on('presence', { event: 'leave' }, syncOnlineUsers)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await presenceChannel.track({
            user_id: userId,
            online_at: new Date().toISOString(),
          });
        }
      });

    return () => {
      void presenceChannel.untrack();
      client.removeChannel(presenceChannel);
    };
  }, [profile?.id, userId]);

  // Build O(1) lookup maps and readable label resolvers for UI components
  const deptMap = useMemo(
    () => new Map(departments.map((d) => [d.id, d])),
    [departments]
  );
  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );
  const profMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const pillarMap = useMemo(
    () => new Map(strategicPillars.map((p) => [p.id, p])),
    [strategicPillars]
  );

  const getDepartmentName = useCallback(
    (id: string | null | undefined) => (id ? deptMap.get(id)?.name ?? '—' : 'All Departments'),
    [deptMap]
  );
  const getCategoryName = useCallback(
    (id: string | null | undefined) => (id ? catMap.get(id)?.name ?? 'Uncategorized' : 'Uncategorized'),
    [catMap]
  );
  const getPillarName = useCallback(
    (id: string | null | undefined) => (id ? pillarMap.get(id)?.name ?? 'Unaligned' : 'Unaligned'),
    [pillarMap]
  );
  const getProfileName = useCallback(
    (id: string | null | undefined) => (id ? profMap.get(id)?.full_name ?? 'Unassigned' : 'Unassigned'),
    [profMap]
  );

  // Group junction-table owner IDs by project_id for fast project hydration
  const ownersByProject = useMemo(() => {
    const map = new Map<string, string[]>();
    projectOwners.forEach((row) => {
      const curr = map.get(row.project_id) ?? [];
      if (!curr.includes(row.user_id)) curr.push(row.user_id);
      map.set(row.project_id, curr);
    });
    return map;
  }, [projectOwners]);

  const deptOwnersByProject = useMemo(() => {
    const map = new Map<string, string[]>();
    projectDepartmentOwners.forEach((row) => {
      const curr = map.get(row.project_id) ?? [];
      if (!curr.includes(row.department_id)) curr.push(row.department_id);
      map.set(row.project_id, curr);
    });
    return map;
  }, [projectDepartmentOwners]);

  // Hydrate display labels & multi-owner arrays onto projects
  const hydratedProjects = useMemo(() => {
    return rawProjects.map((p) => {
      const junctionOwners = ownersByProject.get(p.id) ?? [];
      const ownerIds =
        junctionOwners.length > 0
          ? junctionOwners
          : p.owner_id
          ? [p.owner_id]
          : [];
      const ownerDeptIds = deptOwnersByProject.get(p.id) ?? p.owner_department_ids ?? [];
      const ownerNames = ownerIds.map((uid) => getProfileName(uid));
      const ownerDeptNames = ownerDeptIds.map((did) => getDepartmentName(did));
      const combinedLabel =
        ownerNames.length > 0
          ? ownerNames.join(', ')
          : ownerDeptNames.length > 0
          ? ownerDeptNames.map((name) => `${name} Dept`).join(', ')
          : 'Unassigned';

      return {
        ...p,
        owner_ids: ownerIds,
        owner_department_ids: ownerDeptIds,
        owner_names: ownerNames,
        owner_department_names: ownerDeptNames,
        category: getCategoryName(p.category_id),
        pillar_name: getPillarName(p.pillar_id),
        project_manager_name: getProfileName(p.project_manager_id),
        owner_name: combinedLabel,
      };
    });
  }, [
    deptOwnersByProject,
    getCategoryName,
    getDepartmentName,
    getPillarName,
    getProfileName,
    ownersByProject,
    rawProjects,
  ]);

  // Role-based visibility (before global Department Selector filter)
  const allVisibleProjects = useMemo(() => {
    if (isOrgWide) return hydratedProjects;
    if (role === 'Department Admin' || role === 'Project Manager') {
      return hydratedProjects.filter(
        (p) =>
          p.department_id === departmentId ||
          isProjectAssignedToOwner(p, profile) ||
          isProjectAssignedToDepartment(p, departmentId)
      );
    }
    // Project Owner: assigned directly as co-owner OR shared with their department
    return hydratedProjects.filter(
      (p) =>
        isProjectAssignedToOwner(p, profile) ||
        isProjectAssignedToDepartment(p, departmentId)
    );
  }, [departmentId, hydratedProjects, isOrgWide, profile, role]);

  // Apply Department Selector filter for Super Admin / Executive
  const visibleProjects = useMemo(() => {
    if (!isOrgWide || selectedDepartmentId === 'ALL') return allVisibleProjects;
    return allVisibleProjects.filter((p) => p.department_id === selectedDepartmentId);
  }, [allVisibleProjects, isOrgWide, selectedDepartmentId]);

  const allVisibleProjectIds = useMemo(
    () => new Set(allVisibleProjects.map((p) => p.id)),
    [allVisibleProjects]
  );

  const allVisibleRisks = useMemo(
    () => rawRisks.filter((r) => allVisibleProjectIds.has(r.project_id)),
    [rawRisks, allVisibleProjectIds]
  );

  const allVisibleActions = useMemo(
    () => rawActions.filter((a) => allVisibleProjectIds.has(a.project_id)),
    [rawActions, allVisibleProjectIds]
  );

  const visibleProjectIds = useMemo(
    () => new Set(visibleProjects.map((p) => p.id)),
    [visibleProjects]
  );

  const visibleRisks = useMemo(
    () => rawRisks.filter((r) => visibleProjectIds.has(r.project_id)),
    [rawRisks, visibleProjectIds]
  );

  const visibleActions = useMemo(
    () => rawActions.filter((a) => visibleProjectIds.has(a.project_id)),
    [rawActions, visibleProjectIds]
  );

  const allVisibleBudgets = useMemo(() => {
    return isOrgWide
      ? budgets
      : budgets.filter((b) => b.department_id === departmentId);
  }, [budgets, departmentId, isOrgWide]);

  const visibleBudgets = useMemo(() => {
    if (!isOrgWide || selectedDepartmentId === 'ALL') return allVisibleBudgets;
    return allVisibleBudgets.filter((b) => b.department_id === selectedDepartmentId);
  }, [allVisibleBudgets, isOrgWide, selectedDepartmentId]);

  const visibleOperationalKpis = useMemo(() => {
    const roleScoped = isOrgWide
      ? rawOperationalKpis
      : rawOperationalKpis.filter((k) => k.department_id === departmentId);
    if (!isOrgWide || selectedDepartmentId === 'ALL') return roleScoped;
    return roleScoped.filter((k) => k.department_id === selectedDepartmentId);
  }, [departmentId, isOrgWide, rawOperationalKpis, selectedDepartmentId]);

  // Aggregate portfolio KPI metrics from the currently scoped projects, risks, actions, and budgets
  const kpis = useMemo<PortfolioKpis>(
    () => computePortfolioKpis(visibleProjects, visibleRisks, visibleActions, visibleBudgets),
    [visibleActions, visibleBudgets, visibleProjects, visibleRisks]
  );

  const activeDepartment = useMemo(() => {
    if (selectedDepartmentId !== 'ALL') {
      return deptMap.get(selectedDepartmentId) ?? null;
    }
    if (!isOrgWide && departmentId) {
      return deptMap.get(departmentId) ?? null;
    }
    return null;
  }, [departmentId, deptMap, isOrgWide, selectedDepartmentId]);

  // Append local audit log entry in Demo Mode (live Supabase uses DB triggers instead)
  const recordDemoAudit = useCallback(
    (projectId: string, fieldName: string, oldVal: unknown, newVal: unknown) => {
      if (String(oldVal ?? '') === String(newVal ?? '')) return;
      setAuditLogs((curr) => [
        {
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          project_id: projectId,
          changed_by: profile?.id ?? null,
          field_name: fieldName,
          old_value: oldVal == null ? null : String(oldVal),
          new_value: newVal == null ? null : String(newVal),
          changed_at: new Date().toISOString(),
        },
        ...curr,
      ]);
    },
    [profile?.id]
  );

  // Guard project mutations with client-side RBAC check and user-friendly error toast
  const assertProjectEdit = useCallback(
    (projectId: string): Project | null => {
      const target = rawProjects.find((p) => p.id === projectId);
      if (!target || !canEditProject(target)) {
        pushToast({
          type: 'error',
          title: 'Permission denied',
          message: 'You do not have edit permissions on this project.',
        });
        return null;
      }
      return target;
    },
    [canEditProject, pushToast, rawProjects]
  );

  // Create a custom project category if not already present in scope
  const createCategory = useCallback(
    async (name: string, deptId: string | null): Promise<CategoryItem | null> => {
      const trimmed = name.trim();
      if (!trimmed) return null;

      const existing = categories.find(
        (c) =>
          c.name.toLowerCase() === trimmed.toLowerCase() &&
          (c.department_id === deptId || c.department_id === null)
      );
      if (existing) return existing;

      if (!canCreateProject) {
        pushToast({ type: 'error', title: 'Permission denied' });
        return null;
      }

      if (!isSupabaseConfigured || !supabase) {
        const created: CategoryItem = {
          id: `cat-${Date.now()}`,
          name: trimmed,
          department_id: deptId,
          created_by: profile?.id ?? null,
        };
        setCategories((curr) => [...curr, created].sort((a, b) => a.name.localeCompare(b.name)));
        pushToast({ type: 'success', title: `Category "${trimmed}" added` });
        return created;
      }

      const { data, error } = await supabase
        .from('categories')
        .insert({
          name: trimmed,
          department_id: deptId,
          created_by: profile?.id ?? null,
        })
        .select('*')
        .single();

      if (error) {
        pushToast({ type: 'error', title: 'Could not add category', message: error.message });
        return null;
      }

      const created = data as CategoryItem;
      setCategories((curr) => [...curr, created].sort((a, b) => a.name.localeCompare(b.name)));
      pushToast({ type: 'success', title: `Category "${trimmed}" added` });
      return created;
    },
    [canCreateProject, categories, profile?.id, pushToast]
  );

  // Create/update/delete operating departments via Express Admin API (or local state in Demo Mode)
  const createDepartment = useCallback(
    async (input: DepartmentInput): Promise<boolean> => {
      if (!isSuperAdmin) {
        pushToast({ type: 'error', title: 'Super Admin access required' });
        return false;
      }
      if (!isSupabaseConfigured || !supabase) {
        const created: Department = {
          id: `dept-${Date.now()}`,
          name: input.name.trim(),
          code: input.code.trim().toUpperCase(),
          description: input.description.trim(),
        };
        setDepartments((curr) => [...curr, created]);
        pushToast({ type: 'success', title: 'Department created' });
        return true;
      }

      try {
        const res = await fetch(`${API_BASE_URL}/api/departments`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session?.access_token}`,
          },
          body: JSON.stringify(input),
        });
        const data = await res.json();
        if (!res.ok) {
          pushToast({ type: 'error', title: 'Create failed', message: data.error });
          return false;
        }
        setDepartments((curr) => [...curr, data.department]);
        pushToast({ type: 'success', title: 'Department created' });
        return true;
      } catch (err) {
        pushToast({
          type: 'error',
          title: 'Create failed',
          message: err instanceof Error ? err.message : 'Express API unreachable.',
        });
        return false;
      }
    },
    [isSuperAdmin, pushToast, session?.access_token]
  );

  const updateDepartment = useCallback(
    async (id: string, input: Partial<DepartmentInput>): Promise<boolean> => {
      if (!isSuperAdmin) return false;
      if (!isSupabaseConfigured || !supabase) {
        setDepartments((curr) =>
          curr.map((d) => (d.id === id ? { ...d, ...input } : d))
        );
        pushToast({ type: 'success', title: 'Department updated' });
        return true;
      }
      try {
        const res = await fetch(`${API_BASE_URL}/api/departments/${id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session?.access_token}`,
          },
          body: JSON.stringify(input),
        });
        const data = await res.json();
        if (!res.ok) {
          pushToast({ type: 'error', title: 'Update failed', message: data.error });
          return false;
        }
        setDepartments((curr) => curr.map((d) => (d.id === id ? data.department : d)));
        pushToast({ type: 'success', title: 'Department updated' });
        return true;
      } catch (err) {
        pushToast({
          type: 'error',
          title: 'Update failed',
          message: err instanceof Error ? err.message : 'Express API unreachable.',
        });
        return false;
      }
    },
    [isSuperAdmin, pushToast, session?.access_token]
  );

  const deleteDepartment = useCallback(
    async (id: string): Promise<boolean> => {
      if (!isSuperAdmin) return false;
      if (!isSupabaseConfigured || !supabase) {
        if (rawProjects.some((p) => p.department_id === id)) {
          pushToast({
            type: 'error',
            title: 'Cannot delete department',
            message: 'Reassign or remove projects in this department first.',
          });
          return false;
        }
        setDepartments((curr) => curr.filter((d) => d.id !== id));
        pushToast({ type: 'success', title: 'Department deleted' });
        return true;
      }
      try {
        const res = await fetch(`${API_BASE_URL}/api/departments/${id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${session?.access_token}` },
        });
        const data = await res.json();
        if (!res.ok) {
          pushToast({ type: 'error', title: 'Delete failed', message: data.error });
          return false;
        }
        setDepartments((curr) => curr.filter((d) => d.id !== id));
        pushToast({ type: 'success', title: 'Department deleted' });
        return true;
      } catch (err) {
        pushToast({
          type: 'error',
          title: 'Delete failed',
          message: err instanceof Error ? err.message : 'Express API unreachable.',
        });
        return false;
      }
    },
    [isSuperAdmin, pushToast, rawProjects, session?.access_token]
  );

  // Create or update a whole department fiscal budget with auto-summed campus allocations (in-place update when editing)
  const submitDepartmentBudget = useCallback(
    async (
      targetDeptId: string,
      fiscalPeriod: string,
      campusProposedBudgets: CampusBudgetMap,
      status: 'Draft' | 'Pending Approval',
      reviewNotes = '',
      budgetId?: string
    ): Promise<boolean> => {
      if (!canProposeBudgets) {
        pushToast({ type: 'error', title: 'Permission denied' });
        return false;
      }

      // Normalize campus map & auto-sum the whole-department proposed total
      const cleanCampusProposed = normalizeCampusBudgets(campusProposedBudgets, 0);
      const proposedAmount = sumCampusBudgets(cleanCampusProposed);

      // Normalize whitespace so "FY 2026" and "FY  2026" never diverge into duplicate records
      const normalizedPeriod = fiscalPeriod.trim().replace(/\s+/g, ' ');
      const effectiveDeptId = isSuperAdmin ? targetDeptId : departmentId ?? targetDeptId;

      // Resolve an existing target record either by explicit budgetId or case-insensitive (dept, period) match
      const existingById = budgetId ? budgets.find((b) => b.id === budgetId) : undefined;
      const existingByPeriod = budgets.find(
        (b) =>
          b.department_id === effectiveDeptId &&
          b.fiscal_period.trim().toLowerCase() === normalizedPeriod.toLowerCase()
      );
      const targetRecord = existingById ?? existingByPeriod;

      // Prevent editing a budget onto another already-existing (department, fiscal_period) row
      if (existingById && existingByPeriod && existingByPeriod.id !== existingById.id) {
        pushToast({
          type: 'error',
          title: 'Budget period already exists',
          message: `A budget already exists for ${getDepartmentName(effectiveDeptId)} (${existingByPeriod.fiscal_period}). Edit that entry instead.`,
        });
        return false;
      }

      // Enforce RLS rule upfront for Department Admins trying to modify an already-approved budget
      if (!isSuperAdmin && targetRecord?.status === 'Approved') {
        pushToast({
          type: 'error',
          title: 'Budget already approved',
          message: 'Approved ceilings can only be adjusted by a Super Admin.',
        });
        return false;
      }

      if (!isSupabaseConfigured || !supabase) {
        setBudgets((curr) => {
          if (targetRecord) {
            return curr.map((b) =>
              b.id === targetRecord.id
                ? {
                    ...b,
                    department_id: effectiveDeptId,
                    fiscal_period: normalizedPeriod,
                    proposed_amount: proposedAmount,
                    campus_proposed_budgets: cleanCampusProposed,
                    status,
                    review_notes: reviewNotes,
                    submitted_by: profile?.id ?? null,
                  }
                : b
            );
          }
          return [
            {
              id: `bud-${Date.now()}`,
              department_id: effectiveDeptId,
              fiscal_period: normalizedPeriod,
              proposed_amount: proposedAmount,
              approved_amount: 0,
              campus_proposed_budgets: cleanCampusProposed,
              campus_approved_budgets: createEmptyCampusBudgets(),
              status,
              submitted_by: profile?.id ?? null,
              approved_by: null,
              review_notes: reviewNotes,
            },
            ...curr,
          ];
        });
        pushToast({
          type: 'success',
          title: targetRecord
            ? 'Budget updated'
            : status === 'Pending Approval'
            ? 'Budget submitted for approval'
            : 'Draft saved',
        });
        return true;
      }

      // Perform an explicit in-place UPDATE by primary key when editing or matching an existing budget
      if (targetRecord) {
        const { data, error } = await supabase
          .from('department_budgets')
          .update({
            department_id: effectiveDeptId,
            fiscal_period: normalizedPeriod,
            proposed_amount: proposedAmount,
            campus_proposed_budgets: cleanCampusProposed,
            status,
            submitted_by: profile?.id ?? null,
            review_notes: reviewNotes,
          })
          .eq('id', targetRecord.id)
          .select('*')
          .single();

        if (error) {
          pushToast({ type: 'error', title: 'Budget update failed', message: error.message });
          return false;
        }

        setBudgets((curr) =>
          curr.map((b) =>
            b.id === targetRecord.id ? normalizeBudgetRow(data as DepartmentBudget) : b
          )
        );
        pushToast({ type: 'success', title: 'Budget updated' });
        return true;
      }

      // Otherwise create a brand-new budget row (using upsert conflict guard for race safety)
      const { data, error } = await supabase
        .from('department_budgets')
        .upsert(
          {
            department_id: effectiveDeptId,
            fiscal_period: normalizedPeriod,
            proposed_amount: proposedAmount,
            campus_proposed_budgets: cleanCampusProposed,
            status,
            submitted_by: profile?.id ?? null,
            review_notes: reviewNotes,
          },
          { onConflict: 'department_id,fiscal_period' }
        )
        .select('*')
        .single();

      if (error) {
        pushToast({ type: 'error', title: 'Budget submission failed', message: error.message });
        return false;
      }

      const normalizedBudget = normalizeBudgetRow(data as DepartmentBudget);
      setBudgets((curr) => {
        const rest = curr.filter((b) => b.id !== normalizedBudget.id);
        return [normalizedBudget, ...rest];
      });
      pushToast({
        type: 'success',
        title: status === 'Pending Approval' ? 'Budget submitted for approval' : 'Draft saved',
      });
      return true;
    },
    [budgets, canProposeBudgets, departmentId, getDepartmentName, isSuperAdmin, profile?.id, pushToast]
  );

  // Permanently delete a department budget record (Super Admin only)
  const deleteDepartmentBudget = useCallback(
    async (budgetId: string): Promise<boolean> => {
      if (!isSuperAdmin) {
        pushToast({ type: 'error', title: 'Super Admin access required' });
        return false;
      }
      if (!isSupabaseConfigured || !supabase) {
        setBudgets((curr) => curr.filter((b) => b.id !== budgetId));
        pushToast({ type: 'success', title: 'Budget removed' });
        return true;
      }
      const { error } = await supabase.from('department_budgets').delete().eq('id', budgetId);
      if (error) {
        pushToast({ type: 'error', title: 'Delete failed', message: error.message });
        return false;
      }
      setBudgets((curr) => curr.filter((b) => b.id !== budgetId));
      pushToast({ type: 'success', title: 'Budget removed' });
      return true;
    },
    [isSuperAdmin, pushToast]
  );

  // Approve or reject a whole department budget including all campus ceilings atomically (Super Admin only)
  const reviewDepartmentBudget = useCallback(
    async (
      budgetId: string,
      status: Extract<BudgetStatus, 'Approved' | 'Rejected'>,
      campusApprovedBudgets: CampusBudgetMap,
      reviewNotes: string
    ): Promise<boolean> => {
      if (!canApproveBudgets) {
        pushToast({ type: 'error', title: 'Super Admin approval required' });
        return false;
      }
      const cleanApprovedMap =
        status === 'Approved'
          ? normalizeCampusBudgets(campusApprovedBudgets, 0)
          : createEmptyCampusBudgets();
      const approvedAmount =
        status === 'Approved' ? sumCampusBudgets(cleanApprovedMap) : 0;

      if (!isSupabaseConfigured || !supabase) {
        setBudgets((curr) =>
          curr.map((b) =>
            b.id === budgetId
              ? {
                  ...b,
                  status,
                  approved_amount: approvedAmount,
                  campus_approved_budgets: cleanApprovedMap,
                  approved_by: profile?.id ?? null,
                  review_notes: reviewNotes,
                }
              : b
          )
        );
        pushToast({ type: 'success', title: `Department budget ${status.toLowerCase()}` });
        return true;
      }

      const { data, error } = await supabase
        .from('department_budgets')
        .update({
          status,
          approved_amount: approvedAmount,
          campus_approved_budgets: cleanApprovedMap,
          approved_by: profile?.id ?? null,
          review_notes: reviewNotes,
        })
        .eq('id', budgetId)
        .select('*')
        .single();

      if (error) {
        pushToast({ type: 'error', title: 'Review failed', message: error.message });
        return false;
      }
      setBudgets((curr) =>
        curr.map((b) => (b.id === budgetId ? normalizeBudgetRow(data as DepartmentBudget) : b))
      );
      pushToast({ type: 'success', title: `Department budget ${status.toLowerCase()}` });
      return true;
    },
    [canApproveBudgets, profile?.id, pushToast]
  );

  // Optimistically update inline percent_complete / RAG / schedule status from table cells
  const updateProjectInline = useCallback(
    async (
      id: string,
      patch: Partial<Pick<Project, 'percent_complete' | 'rag_status' | 'schedule_status'>>
    ): Promise<boolean> => {
      const target = assertProjectEdit(id);
      if (!target) return false;

      const previous = rawProjects;
      const sanitizedPatch: Partial<Project> = { ...patch };
      if (typeof sanitizedPatch.percent_complete === 'number') {
        sanitizedPatch.percent_complete = Math.max(
          0,
          Math.min(100, Math.round(sanitizedPatch.percent_complete))
        );
      }

      setRawProjects((curr) =>
        curr.map((p) => (p.id === id ? { ...p, ...sanitizedPatch } : p))
      );

      if (!isSupabaseConfigured || !supabase) {
        if (sanitizedPatch.percent_complete !== undefined) {
          recordDemoAudit(id, 'percent_complete', target.percent_complete, sanitizedPatch.percent_complete);
        }
        if (sanitizedPatch.rag_status !== undefined) {
          recordDemoAudit(id, 'rag_status', target.rag_status, sanitizedPatch.rag_status);
        }
        pushToast({ type: 'success', title: 'Project updated', message: 'Saved in demo mode.' });
        return true;
      }

      const { error } = await supabase
        .from('projects')
        .update({
          ...sanitizedPatch,
          updated_by: profile?.id ?? null,
        })
        .eq('id', id);

      if (error) {
        setRawProjects(previous);
        pushToast({ type: 'error', title: 'Update rejected', message: error.message });
        return false;
      }

      pushToast({ type: 'success', title: 'Project updated' });
      return true;
    },
    [assertProjectEdit, profile?.id, pushToast, rawProjects, recordDemoAudit]
  );

  // Compute next sequential GSL-PROJECT-XXX code locally when running in offline Demo Mode
  const generateNextDemoProjectCode = useCallback((existing: Project[]): string => {
    const maxNum = existing.reduce((max, p) => {
      const match = /GSL-PROJECT-(\d+)/i.exec(p.project_code);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    return `GSL-PROJECT-${String(maxNum + 1).padStart(3, '0')}`;
  }, []);

  // Diff and reconcile project_owners and project_department_owners junction tables in Supabase
  const syncProjectOwnershipInSupabase = useCallback(
    async (
      projectId: string,
      nextOwnerIds: string[],
      nextDeptIds: string[]
    ): Promise<string | null> => {
      if (!supabase) return null;
      const desiredUsers = Array.from(new Set(nextOwnerIds.filter(Boolean)));
      const desiredDepts = Array.from(new Set(nextDeptIds.filter(Boolean)));

      const existingUsers = projectOwners
        .filter((r) => r.project_id === projectId)
        .map((r) => r.user_id);
      const existingDepts = projectDepartmentOwners
        .filter((r) => r.project_id === projectId)
        .map((r) => r.department_id);

      const usersToAdd = desiredUsers.filter((u) => !existingUsers.includes(u));
      const usersToRemove = existingUsers.filter((u) => !desiredUsers.includes(u));
      const deptsToAdd = desiredDepts.filter((d) => !existingDepts.includes(d));
      const deptsToRemove = existingDepts.filter((d) => !desiredDepts.includes(d));

      if (usersToRemove.length > 0) {
        const { error } = await supabase
          .from('project_owners')
          .delete()
          .eq('project_id', projectId)
          .in('user_id', usersToRemove);
        if (error) return error.message;
      }
      if (usersToAdd.length > 0) {
        const { error } = await supabase
          .from('project_owners')
          .insert(usersToAdd.map((user_id) => ({ project_id: projectId, user_id })));
        if (error) return error.message;
      }
      if (deptsToRemove.length > 0) {
        const { error } = await supabase
          .from('project_department_owners')
          .delete()
          .eq('project_id', projectId)
          .in('department_id', deptsToRemove);
        if (error) return error.message;
      }
      if (deptsToAdd.length > 0) {
        const { error } = await supabase
          .from('project_department_owners')
          .insert(
            deptsToAdd.map((department_id) => ({
              project_id: projectId,
              department_id,
            }))
          );
        if (error) return error.message;
      }

      setProjectOwners((curr) => [
        ...curr.filter((r) => r.project_id !== projectId),
        ...desiredUsers.map((user_id) => ({ project_id: projectId, user_id })),
      ]);
      setProjectDepartmentOwners((curr) => [
        ...curr.filter((r) => r.project_id !== projectId),
        ...desiredDepts.map((department_id) => ({
          project_id: projectId,
          department_id,
        })),
      ]);
      return null;
    },
    [projectDepartmentOwners, projectOwners]
  );

  // Insert a new initiative and synchronize its individual co-owner and department-owner links
  const createProject = useCallback(
    async (input: ProjectInput): Promise<boolean> => {
      if (!canCreateProject) {
        pushToast({ type: 'error', title: 'Permission denied' });
        return false;
      }

      const cleanOwnerIds = Array.from(
        new Set((input.owner_ids ?? (input.owner_id ? [input.owner_id] : [])).filter(Boolean))
      );
      const cleanDeptOwnerIds = Array.from(
        new Set((input.owner_department_ids ?? []).filter(Boolean))
      );
      const primaryOwnerId = cleanOwnerIds[0] ?? null;

      if (!isSupabaseConfigured || !supabase) {
        const nextCode = generateNextDemoProjectCode(rawProjects);
        const created: Project = {
          ...input,
          owner_id: primaryOwnerId,
          owner_ids: cleanOwnerIds,
          owner_department_ids: cleanDeptOwnerIds,
          id: `demo-${Date.now()}`,
          project_code: nextCode,
          priority_score: computePriorityScore(
            input.business_impact,
            input.risk_level,
            input.urgency,
            input.strategic_importance
          ),
        };
        setRawProjects((curr) => [created, ...curr]);
        setProjectOwners((curr) => [
          ...curr,
          ...cleanOwnerIds.map((user_id) => ({ project_id: created.id, user_id })),
        ]);
        setProjectDepartmentOwners((curr) => [
          ...curr,
          ...cleanDeptOwnerIds.map((department_id) => ({
            project_id: created.id,
            department_id,
          })),
        ]);
        pushToast({ type: 'success', title: 'Project created', message: nextCode });
        return true;
      }

      const {
        project_code: _omit,
        owner_ids: _omitOwners,
        owner_department_ids: _omitDepts,
        ...insertPayload
      } = input;
      const sanitizedInsert = {
        ...insertPayload,
        start_date: normalizeOptionalDate(insertPayload.start_date) ?? undefined,
        milestone_due_date: normalizeOptionalDate(insertPayload.milestone_due_date),
      };
      const { data, error } = await supabase
        .from('projects')
        .insert({
          ...sanitizedInsert,
          owner_id: primaryOwnerId,
          project_code: '',
          created_by: profile?.id ?? null,
          updated_by: profile?.id ?? null,
        })
        .select('*')
        .single();

      if (error) {
        pushToast({ type: 'error', title: 'Create failed', message: error.message });
        return false;
      }

      const created = normalizeProjectRow(data as Project);
      const syncErr = await syncProjectOwnershipInSupabase(
        created.id,
        cleanOwnerIds,
        cleanDeptOwnerIds
      );
      if (syncErr) {
        pushToast({
          type: 'error',
          title: 'Project created, but ownership assignment failed',
          message: syncErr,
        });
      }

      setRawProjects((curr) => [created, ...curr]);
      pushToast({ type: 'success', title: 'Project created', message: created.project_code });
      return true;
    },
    [
      canCreateProject,
      generateNextDemoProjectCode,
      profile?.id,
      pushToast,
      rawProjects,
      syncProjectOwnershipInSupabase,
    ]
  );

  // Update an existing initiative while protecting ownership fields unless caller holds ownership management rights
  const updateProject = useCallback(
    async (id: string, input: Partial<ProjectInput>): Promise<boolean> => {
      const target = assertProjectEdit(id);
      if (!target) return false;

      const existingOwnerIds =
        projectOwners.filter((r) => r.project_id === id).map((r) => r.user_id);
      const existingDeptIds =
        projectDepartmentOwners
          .filter((r) => r.project_id === id)
          .map((r) => r.department_id);

      const nextOwnerIds =
        canManageOwnership && input.owner_ids !== undefined
          ? Array.from(new Set(input.owner_ids.filter(Boolean)))
          : existingOwnerIds;
      const nextDeptIds =
        canManageOwnership && input.owner_department_ids !== undefined
          ? Array.from(new Set(input.owner_department_ids.filter(Boolean)))
          : existingDeptIds;

      const {
        project_code: _omitCode,
        owner_ids: _omitOwners,
        owner_department_ids: _omitDepts,
        department_id: inputDeptId,
        owner_id: inputOwnerId,
        ...deliveryFields
      } = input;

      const safeFields: Record<string, unknown> = {
        ...deliveryFields,
        ...(deliveryFields.milestone_due_date !== undefined
          ? { milestone_due_date: normalizeOptionalDate(deliveryFields.milestone_due_date) }
          : {}),
        ...(deliveryFields.start_date !== undefined
          ? { start_date: normalizeOptionalDate(deliveryFields.start_date) ?? undefined }
          : {}),
        ...(canManageOwnership && inputDeptId !== undefined
          ? { department_id: inputDeptId }
          : {}),
        ...(canManageOwnership
          ? {
              owner_id:
                input.owner_ids !== undefined
                  ? nextOwnerIds[0] ?? null
                  : inputOwnerId,
            }
          : {}),
      };

      if (!isSupabaseConfigured || !supabase) {
        setRawProjects((curr) =>
          curr.map((p) => {
            if (p.id !== id) return p;
            const merged = {
              ...p,
              ...safeFields,
              owner_ids: nextOwnerIds,
              owner_department_ids: nextDeptIds,
            } as Project;
            return {
              ...merged,
              priority_score: computePriorityScore(
                merged.business_impact,
                merged.risk_level,
                merged.urgency,
                merged.strategic_importance
              ),
            };
          })
        );
        if (canManageOwnership) {
          if (input.owner_ids !== undefined) {
            setProjectOwners((curr) => [
              ...curr.filter((r) => r.project_id !== id),
              ...nextOwnerIds.map((user_id) => ({ project_id: id, user_id })),
            ]);
            recordDemoAudit(
              id,
              'co_owners',
              existingOwnerIds.map(getProfileName).join(', ') || 'None',
              nextOwnerIds.map(getProfileName).join(', ') || 'None'
            );
          }
          if (input.owner_department_ids !== undefined) {
            setProjectDepartmentOwners((curr) => [
              ...curr.filter((r) => r.project_id !== id),
              ...nextDeptIds.map((department_id) => ({
                project_id: id,
                department_id,
              })),
            ]);
            recordDemoAudit(
              id,
              'department_owners',
              existingDeptIds.map(getDepartmentName).join(', ') || 'None',
              nextDeptIds.map(getDepartmentName).join(', ') || 'None'
            );
          }
        }

        const trackedFields: Array<keyof ProjectInput> = [
          'name',
          'rag_status',
          'schedule_status',
          'percent_complete',
          'approved_budget',
          'actual_spend',
          'project_manager_id',
          'target_end_date',
          'department_id',
          'category_id',
          'next_milestone',
        ];
        trackedFields.forEach((field) => {
          if (safeFields[field] !== undefined) {
            recordDemoAudit(id, field, target[field], safeFields[field]);
          }
        });
        pushToast({ type: 'success', title: 'Project saved' });
        return true;
      }

      const { data, error } = await supabase
        .from('projects')
        .update({
          ...safeFields,
          updated_by: profile?.id ?? null,
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) {
        pushToast({ type: 'error', title: 'Save failed', message: error.message });
        return false;
      }

      if (canManageOwnership && (input.owner_ids !== undefined || input.owner_department_ids !== undefined)) {
        const syncErr = await syncProjectOwnershipInSupabase(id, nextOwnerIds, nextDeptIds);
        if (syncErr) {
          pushToast({
            type: 'error',
            title: 'Project saved, but ownership update failed',
            message: syncErr,
          });
          return false;
        }
      }

      setRawProjects((curr) =>
        curr.map((p) => (p.id === id ? normalizeProjectRow(data as Project) : p))
      );
      pushToast({ type: 'success', title: 'Project saved' });
      return true;
    },
    [
      assertProjectEdit,
      canManageOwnership,
      getDepartmentName,
      getProfileName,
      profile?.id,
      projectDepartmentOwners,
      projectOwners,
      pushToast,
      recordDemoAudit,
      syncProjectOwnershipInSupabase,
    ]
  );

  // Batch-upsert or insert spreadsheet rows parsed by ExcelImportModal, then refresh portfolio state
  const bulkImportProjects = useCallback(
    async (items: ProjectInput[]): Promise<number> => {
      if (!canCreateProject) {
        pushToast({ type: 'error', title: 'Permission denied' });
        return 0;
      }
      if (items.length === 0) return 0;

      if (!isSupabaseConfigured || !supabase) {
        setRawProjects((curr) => {
          let nextList = [...curr];
          items.forEach((item, idx) => {
            const existingIdx = item.project_code
              ? nextList.findIndex((p) => p.project_code === item.project_code)
              : -1;
            const code =
              existingIdx >= 0
                ? nextList[existingIdx].project_code
                : item.project_code?.trim() || generateNextDemoProjectCode(nextList);

            const built: Project = {
              ...(existingIdx >= 0
                ? nextList[existingIdx]
                : { id: `import-${Date.now()}-${idx}` }),
              ...item,
              owner_id: item.owner_ids?.[0] ?? item.owner_id ?? null,
              owner_ids: item.owner_ids ?? (item.owner_id ? [item.owner_id] : []),
              owner_department_ids: item.owner_department_ids ?? [],
              project_code: code,
              priority_score: computePriorityScore(
                item.business_impact,
                item.risk_level,
                item.urgency,
                item.strategic_importance
              ),
            };
            if (existingIdx >= 0) {
              nextList[existingIdx] = built;
            } else {
              nextList = [built, ...nextList];
            }
          });
          return nextList;
        });
        pushToast({
          type: 'success',
          title: 'Excel import complete',
          message: `Imported ${items.length} projects in demo mode.`,
        });
        return items.length;
      }

      let importedCount = 0;
      for (const item of items) {
        const {
          owner_ids,
          owner_department_ids,
          project_code: rawCode,
          ...rest
        } = item;
        const cleanOwners = Array.from(
          new Set((owner_ids ?? (rest.owner_id ? [rest.owner_id] : [])).filter(Boolean))
        );
        const cleanDepts = Array.from(new Set((owner_department_ids ?? []).filter(Boolean)));
        const hasCode = Boolean(rawCode && rawCode.trim() !== '');

        const sanitizedRest = {
          ...rest,
          start_date: normalizeOptionalDate(rest.start_date) ?? undefined,
          milestone_due_date: normalizeOptionalDate(rest.milestone_due_date),
        };
        let savedId: string | null = null;
        if (hasCode) {
          const { data, error } = await supabase
            .from('projects')
            .upsert(
              {
                ...sanitizedRest,
                project_code: rawCode!.trim(),
                owner_id: cleanOwners[0] ?? null,
                updated_by: profile?.id ?? null,
              },
              { onConflict: 'project_code' }
            )
            .select('id')
            .single();
          if (error) {
            pushToast({ type: 'error', title: 'Excel import error', message: error.message });
            return importedCount;
          }
          savedId = data?.id ?? null;
        } else {
          const { data, error } = await supabase
            .from('projects')
            .insert({
              ...sanitizedRest,
              owner_id: cleanOwners[0] ?? null,
              project_code: '',
              created_by: profile?.id ?? null,
              updated_by: profile?.id ?? null,
            })
            .select('id')
            .single();
          if (error) {
            pushToast({ type: 'error', title: 'Excel import error', message: error.message });
            return importedCount;
          }
          savedId = data?.id ?? null;
        }
        if (savedId && (cleanOwners.length > 0 || cleanDepts.length > 0)) {
          await syncProjectOwnershipInSupabase(savedId, cleanOwners, cleanDepts);
        }
        importedCount += 1;
      }

      await refreshAll();
      pushToast({
        type: 'success',
        title: 'Excel import complete',
        message: `${importedCount} project records imported.`,
      });
      return importedCount;
    },
    [
      canCreateProject,
      generateNextDemoProjectCode,
      profile?.id,
      pushToast,
      refreshAll,
      syncProjectOwnershipInSupabase,
    ]
  );

  // Permanently remove a project and cascade local state cleanup (DB foreign keys cascade in Supabase)
  const deleteProject = useCallback(
    async (id: string): Promise<boolean> => {
      const target = rawProjects.find((p) => p.id === id);
      if (!target || !canDeleteProject(target)) {
        pushToast({ type: 'error', title: 'Permission denied' });
        return false;
      }

      if (!isSupabaseConfigured || !supabase) {
        setRawProjects((curr) => curr.filter((p) => p.id !== id));
        setProjectOwners((curr) => curr.filter((r) => r.project_id !== id));
        setProjectDepartmentOwners((curr) => curr.filter((r) => r.project_id !== id));
        setRawRisks((curr) => curr.filter((r) => r.project_id !== id));
        setRawActions((curr) => curr.filter((a) => a.project_id !== id));
        pushToast({ type: 'success', title: 'Project deleted' });
        return true;
      }

      const { error } = await supabase.from('projects').delete().eq('id', id);
      if (error) {
        pushToast({ type: 'error', title: 'Delete failed', message: error.message });
        return false;
      }

      setRawProjects((curr) => curr.filter((p) => p.id !== id));
      setProjectOwners((curr) => curr.filter((r) => r.project_id !== id));
      setProjectDepartmentOwners((curr) => curr.filter((r) => r.project_id !== id));
      pushToast({ type: 'success', title: 'Project deleted' });
      return true;
    },
    [canDeleteProject, pushToast, rawProjects]
  );

  // Create, update, and delete Risk register entries scoped to an editable parent project
  const createRisk = useCallback(
    async (input: RiskInput): Promise<boolean> => {
      const parent = assertProjectEdit(input.project_id);
      if (!parent) return false;

      const cleanRisk = {
        ...input,
        target_date: normalizeOptionalDate(input.target_date),
      };
      if (!isSupabaseConfigured || !supabase) {
        setRawRisks((curr) => [
          { ...cleanRisk, id: `r-${Date.now()}`, department_id: parent.department_id },
          ...curr,
        ]);
        pushToast({ type: 'success', title: 'Risk logged' });
        return true;
      }
      const { data, error } = await supabase
        .from('risks')
        .insert({ ...cleanRisk, department_id: parent.department_id })
        .select('*')
        .single();
      if (error) {
        pushToast({ type: 'error', title: 'Failed to log risk', message: error.message });
        return false;
      }
      setRawRisks((curr) => [data as Risk, ...curr]);
      pushToast({ type: 'success', title: 'Risk logged' });
      return true;
    },
    [assertProjectEdit, pushToast]
  );

  const updateRisk = useCallback(
    async (id: string, input: Partial<RiskInput>): Promise<boolean> => {
      const existing = rawRisks.find((r) => r.id === id);
      if (!existing || !assertProjectEdit(existing.project_id)) return false;

      const cleanPatch: Partial<RiskInput> = {
        ...input,
        ...(input.target_date !== undefined
          ? { target_date: normalizeOptionalDate(input.target_date) }
          : {}),
      };
      if (!isSupabaseConfigured || !supabase) {
        setRawRisks((curr) => curr.map((r) => (r.id === id ? { ...r, ...cleanPatch } : r)));
        pushToast({ type: 'success', title: 'Risk updated' });
        return true;
      }
      const { data, error } = await supabase
        .from('risks')
        .update(cleanPatch)
        .eq('id', id)
        .select('*')
        .single();
      if (error) {
        pushToast({ type: 'error', title: 'Failed to update risk', message: error.message });
        return false;
      }
      setRawRisks((curr) => curr.map((r) => (r.id === id ? (data as Risk) : r)));
      pushToast({ type: 'success', title: 'Risk updated' });
      return true;
    },
    [assertProjectEdit, pushToast, rawRisks]
  );

  const deleteRisk = useCallback(
    async (id: string): Promise<boolean> => {
      const existing = rawRisks.find((r) => r.id === id);
      if (!existing || !canDeleteProject({ department_id: existing.department_id })) {
        pushToast({ type: 'error', title: 'Permission denied' });
        return false;
      }
      if (!isSupabaseConfigured || !supabase) {
        setRawRisks((curr) => curr.filter((r) => r.id !== id));
        pushToast({ type: 'success', title: 'Risk deleted' });
        return true;
      }
      const { error } = await supabase.from('risks').delete().eq('id', id);
      if (error) {
        pushToast({ type: 'error', title: 'Delete failed', message: error.message });
        return false;
      }
      setRawRisks((curr) => curr.filter((r) => r.id !== id));
      pushToast({ type: 'success', title: 'Risk deleted' });
      return true;
    },
    [canDeleteProject, pushToast, rawRisks]
  );

  // Create, update, and delete Leadership Action items requiring executive decisions
  const createAction = useCallback(
    async (input: LeadershipActionInput): Promise<boolean> => {
      const parent = assertProjectEdit(input.project_id);
      if (!parent) return false;

      if (!isSupabaseConfigured || !supabase) {
        setRawActions((curr) => [
          { ...input, id: `a-${Date.now()}`, department_id: parent.department_id },
          ...curr,
        ]);
        pushToast({ type: 'success', title: 'Leadership action created' });
        return true;
      }
      const { data, error } = await supabase
        .from('leadership_actions')
        .insert({ ...input, department_id: parent.department_id })
        .select('*')
        .single();
      if (error) {
        pushToast({ type: 'error', title: 'Failed to create action', message: error.message });
        return false;
      }
      setRawActions((curr) => [...curr, data as LeadershipAction]);
      pushToast({ type: 'success', title: 'Leadership action created' });
      return true;
    },
    [assertProjectEdit, pushToast]
  );

  const updateAction = useCallback(
    async (id: string, input: Partial<LeadershipActionInput>): Promise<boolean> => {
      const existing = rawActions.find((a) => a.id === id);
      if (!existing || !assertProjectEdit(existing.project_id)) return false;

      if (!isSupabaseConfigured || !supabase) {
        setRawActions((curr) => curr.map((a) => (a.id === id ? { ...a, ...input } : a)));
        pushToast({ type: 'success', title: 'Leadership action updated' });
        return true;
      }
      const { data, error } = await supabase
        .from('leadership_actions')
        .update(input)
        .eq('id', id)
        .select('*')
        .single();
      if (error) {
        pushToast({ type: 'error', title: 'Failed to update action', message: error.message });
        return false;
      }
      setRawActions((curr) =>
        curr.map((a) => (a.id === id ? (data as LeadershipAction) : a))
      );
      pushToast({ type: 'success', title: 'Leadership action updated' });
      return true;
    },
    [assertProjectEdit, pushToast, rawActions]
  );

  const deleteAction = useCallback(
    async (id: string): Promise<boolean> => {
      const existing = rawActions.find((a) => a.id === id);
      if (!existing || !canDeleteProject({ department_id: existing.department_id })) {
        pushToast({ type: 'error', title: 'Permission denied' });
        return false;
      }
      if (!isSupabaseConfigured || !supabase) {
        setRawActions((curr) => curr.filter((a) => a.id !== id));
        pushToast({ type: 'success', title: 'Leadership action deleted' });
        return true;
      }
      const { error } = await supabase.from('leadership_actions').delete().eq('id', id);
      if (error) {
        pushToast({ type: 'error', title: 'Delete failed', message: error.message });
        return false;
      }
      setRawActions((curr) => curr.filter((a) => a.id !== id));
      pushToast({ type: 'success', title: 'Leadership action deleted' });
      return true;
    },
    [canDeleteProject, pushToast, rawActions]
  );

  // Insert or update monthly/termly department operational KPI metrics (auto-clamping department for non-Super Admins)
  const upsertOperationalKpi = useCallback(
    async (input: DepartmentOperationalKpiInput, id?: string): Promise<boolean> => {
      if (!canCreateProject) {
        pushToast({ type: 'error', title: 'Permission denied' });
        return false;
      }
      const targetDept = isSuperAdmin ? input.department_id : departmentId ?? input.department_id;
      const cleanInput = { ...input, department_id: targetDept };

      if (!isSupabaseConfigured || !supabase) {
        setRawOperationalKpis((curr) => {
          if (id) {
            return curr.map((k) => (k.id === id ? { ...k, ...cleanInput } : k));
          }
          const existing = curr.find(
            (k) =>
              k.department_id === cleanInput.department_id &&
              k.campus === cleanInput.campus &&
              k.metric_name.toLowerCase() === cleanInput.metric_name.toLowerCase() &&
              k.period_month === cleanInput.period_month
          );
          if (existing) {
            return curr.map((k) => (k.id === existing.id ? { ...k, ...cleanInput } : k));
          }
          return [
            {
              ...cleanInput,
              id: `kpi-${Date.now()}`,
              recorded_by: profile?.id ?? null,
            },
            ...curr,
          ];
        });
        pushToast({ type: 'success', title: 'Operational KPI saved' });
        return true;
      }

      if (id) {
        const { data, error } = await supabase
          .from('department_operational_kpis')
          .update({ ...cleanInput, recorded_by: profile?.id ?? null })
          .eq('id', id)
          .select('*')
          .single();
        if (error) {
          pushToast({ type: 'error', title: 'KPI update failed', message: error.message });
          return false;
        }
        setRawOperationalKpis((curr) =>
          curr.map((k) =>
            k.id === id ? normalizeOperationalKpiRow(data as DepartmentOperationalKpi) : k
          )
        );
      } else {
        const { data, error } = await supabase
          .from('department_operational_kpis')
          .upsert(
            { ...cleanInput, recorded_by: profile?.id ?? null },
            { onConflict: 'department_id,campus,metric_name,period_month' }
          )
          .select('*')
          .single();
        if (error) {
          pushToast({ type: 'error', title: 'KPI save failed', message: error.message });
          return false;
        }
        const normalizedKpi = normalizeOperationalKpiRow(data as DepartmentOperationalKpi);
        setRawOperationalKpis((curr) => {
          const filtered = curr.filter((k) => k.id !== normalizedKpi.id);
          return [normalizedKpi, ...filtered];
        });
      }
      pushToast({ type: 'success', title: 'Operational KPI saved' });
      return true;
    },
    [canCreateProject, departmentId, isSuperAdmin, profile?.id, pushToast]
  );

  // Delete an operational KPI entry (requires project delete permission in target department)
  const deleteOperationalKpi = useCallback(
    async (id: string): Promise<boolean> => {
      const existing = rawOperationalKpis.find((k) => k.id === id);
      if (!existing || !canDeleteProject({ department_id: existing.department_id })) {
        pushToast({ type: 'error', title: 'Permission denied' });
        return false;
      }
      if (!isSupabaseConfigured || !supabase) {
        setRawOperationalKpis((curr) => curr.filter((k) => k.id !== id));
        pushToast({ type: 'success', title: 'Operational KPI deleted' });
        return true;
      }
      const { error } = await supabase
        .from('department_operational_kpis')
        .delete()
        .eq('id', id);
      if (error) {
        pushToast({ type: 'error', title: 'Delete failed', message: error.message });
        return false;
      }
      setRawOperationalKpis((curr) => curr.filter((k) => k.id !== id));
      pushToast({ type: 'success', title: 'Operational KPI deleted' });
      return true;
    },
    [canDeleteProject, pushToast, rawOperationalKpis]
  );

  // Persist current Enterprise and Department Health Score snapshots via Express service-role endpoint
  const captureHealthSnapshot = useCallback(async (): Promise<boolean> => {
    if (!isSuperAdmin) {
      pushToast({ type: 'error', title: 'Super Admin access required' });
      return false;
    }
    if (!isSupabaseConfigured || !supabase) {
      pushToast({ type: 'info', title: 'Snapshot refreshed in demo mode' });
      return true;
    }
    try {
      const res = await fetch(`${API_BASE_URL}/api/executive/snapshots`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session?.access_token}`,
        },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to capture snapshot.');
      await refreshAll();
      pushToast({
        type: 'success',
        title: 'Health snapshots captured',
        message: `${json.capturedCount} snapshot(s) recorded.`,
      });
      return true;
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Snapshot capture failed',
        message: err instanceof Error ? err.message : 'Server unreachable.',
      });
      return false;
    }
  }, [isSuperAdmin, pushToast, refreshAll, session?.access_token]);

  const contextValue = useMemo<PortfolioContextValue>(
    () => ({
      departments,
      categories,
      profiles,
      budgets: visibleBudgets,
      allVisibleBudgets,
      projects: visibleProjects,
      allVisibleProjects,
      risks: visibleRisks,
      allVisibleRisks,
      actions: visibleActions,
      allVisibleActions,
      auditLogs,
      strategicPillars,
      operationalKpis: visibleOperationalKpis,
      healthSnapshots,
      kpis,
      selectedDepartmentId,
      setSelectedDepartmentId,
      activeDepartment,
      loading,
      realtimeConnected,
      onlineUserIds,
      seenOnlineUserIds,
      toasts,
      dismissToast,
      pushToast,
      refreshAll,
      getDepartmentName,
      getCategoryName,
      getPillarName,
      getProfileName,
      upsertOperationalKpi,
      deleteOperationalKpi,
      captureHealthSnapshot,
      createCategory,
      createDepartment,
      updateDepartment,
      deleteDepartment,
      submitDepartmentBudget,
      reviewDepartmentBudget,
      deleteDepartmentBudget,
      updateProjectInline,
      createProject,
      updateProject,
      bulkImportProjects,
      deleteProject,
      createRisk,
      updateRisk,
      deleteRisk,
      createAction,
      updateAction,
      deleteAction,
    }),
    [
      activeDepartment,
      allVisibleActions,
      allVisibleBudgets,
      allVisibleProjects,
      allVisibleRisks,
      auditLogs,
      bulkImportProjects,
      captureHealthSnapshot,
      categories,
      createAction,
      createCategory,
      createDepartment,
      createProject,
      createRisk,
      deleteAction,
      deleteDepartment,
      deleteDepartmentBudget,
      deleteOperationalKpi,
      deleteProject,
      deleteRisk,
      departments,
      dismissToast,
      getCategoryName,
      getDepartmentName,
      getPillarName,
      getProfileName,
      healthSnapshots,
      kpis,
      loading,
      onlineUserIds,
      profiles,
      pushToast,
      realtimeConnected,
      refreshAll,
      reviewDepartmentBudget,
      seenOnlineUserIds,
      selectedDepartmentId,
      setSelectedDepartmentId,
      strategicPillars,
      submitDepartmentBudget,
      toasts,
      updateAction,
      updateDepartment,
      updateProject,
      updateProjectInline,
      updateRisk,
      upsertOperationalKpi,
      visibleActions,
      visibleBudgets,
      visibleOperationalKpis,
      visibleProjects,
      visibleRisks,
    ]
  );

  return (
    <PortfolioContext.Provider value={contextValue}>
      {children}
    </PortfolioContext.Provider>
  );
};

// Hook enforcing PortfolioProvider ancestry for consuming components
export function usePortfolio(): PortfolioContextValue {
  const ctx = useContext(PortfolioContext);
  if (!ctx) {
    throw new Error('usePortfolio must be used within a PortfolioProvider');
  }
  return ctx;
}
