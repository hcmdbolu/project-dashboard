# GSL Enterprise Portfolio Management Dashboard — Complete System Reference

This document details how every layer, module, permission rule, calculation, trigger, and data flow in the **GSL Enterprise Portfolio Management Dashboard** currently works and interacts.

---

## 1. System Architecture & Runtime Layers

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ 1. Frontend SPA — React 18 + TypeScript + Vite + Tailwind + Recharts (client/)│
│    • Vercel Hosting (vercel.json SPA rewrites + security headers)           │
│    • State: AuthContext (identity & RBAC) -> PortfolioContext (data & sync) │
└───────────────────┬───────────────────────────────────────┬─────────────────┘
                    │ Supabase JS + User JWT                │ HTTPS + Bearer JWT
                    ▼                                       ▼
┌───────────────────────────────────────┐ ┌───────────────────────────────────┐
│ 2. Supabase Platform                  │ │ 3. Express API (server/ -> Render)│
│    • Auth (Email/Password JWT)        │ │    • /api/health (Render probe)   │
│    • PostgreSQL + RLS Policies        │◄┤    • /api/admin/users (Mgmt)      │
│    • Triggers, Sequences & Audit Logs │ │    • /api/departments (CRUD)      │
│    • Realtime (postgres_changes)      │ │    • /api/budgets (Upsert/Review) │
└───────────────────────────────────────┘ │    • /api/portfolio (Summary/CSV) │
                  ▲                       │    • node-cron (01:00 WAT sync)   │
                  └───────────────────────┴───────────────────────────────────┘
                    Service Role Key (server-side privileged operations only)
```

### Runtime Modes (`client/src/lib/supabase.ts`)
* **Live Supabase Mode:** Active when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set and do not contain placeholder strings. Uses real Supabase Auth JWT sessions, PostgreSQL queries enforced by Row-Level Security (RLS), Express Admin endpoints, and live WebSocket subscriptions (`supabase_realtime`).
* **Local Demo Mode (`isDemoMode = true`):** Active automatically if Supabase environment variables are omitted. Loads in-memory sample fixtures (`DEMO_DEPARTMENTS`, `DEMO_CATEGORIES`, `DEMO_USERS`, `DEMO_BUDGETS`, `DEMO_PROJECTS`, `DEMO_RISKS`, `DEMO_ACTIONS`, `DEMO_AUDIT_LOGS`) from `client/src/data/demoData.ts` and enables a sidebar **Test Personas** switcher (`AppShell.tsx`) to test all 5 roles locally.

---

## 2. Database Schema, Relationships & Automation (`supabase/migrations/`)

Defined across `001_initial_schema.sql` (base v3 multi-department schema), `002_seed_data.sql` (seed data), `003` / `004` (upgrade scripts), and `005_multi_owners_dept_owners.sql` (v4 multi-owner & department-owner sharing).

### 2.1 Tables & Foreign-Key Relationships

| Table | Purpose | Key Relationships & Delete Behavior |
| :--- | :--- | :--- |
| `departments` | Operational units (`IT`, `Maintenance`, `Transport`, `Facilities`, custom depts) | Referenced by `profiles` (`ON DELETE SET NULL`), `department_budgets` (`ON DELETE CASCADE`), `categories` (`ON DELETE CASCADE`), `projects`/`risks`/`leadership_actions` (`ON DELETE RESTRICT`) |
| `profiles` | App user metadata (`id`, `full_name`, `email`, `role`, `department_id`, `campus`) | `id` references `auth.users(id) ON DELETE CASCADE` |
| `categories` | Global (`department_id IS NULL`) or department-scoped project categories | Unique per `(name, department_id)` and case-insensitive unique global index |
| `department_budgets` | Annual/session budget ceiling proposals & approvals | Unique `(department_id, fiscal_period)`; statuses: `Draft`, `Pending Approval`, `Approved`, `Rejected` |
| `projects` | Master initiative registry (`GSL-PROJECT-XXX`) | Links to `departments`, `categories`, `profiles` (`project_manager_id`, `owner_id`) |
| `project_owners` | Junction table enabling **multiple individual co-owners** (view & edit) | `(project_id, user_id)` primary key, `ON DELETE CASCADE` on project/profile |
| `project_department_owners` | Junction table enabling **department-wide read-only sharing** | `(project_id, department_id)` primary key, `ON DELETE CASCADE` on project/department |
| `risks` | Project risks & mitigation plans | `project_id` (`ON DELETE CASCADE`), `department_id` synced from parent project |
| `leadership_actions` | Executive decisions & escalations | `project_id` (`ON DELETE CASCADE`), `department_id` synced from parent project |
| `audit_logs` | Immutable change history (`field_name`, `old_value`, `new_value`, `changed_by`, `changed_at`) | `project_id` (`ON DELETE CASCADE`), `changed_by` -> `profiles(id)` |

### 2.2 PostgreSQL Triggers & Automated Sequences

1. **Auto-Generated Project Codes (`trg_projects_auto_code` -> `generate_gsl_project_code()`):**
   * Uses PostgreSQL sequence `gsl_project_code_seq`.
   * On `BEFORE INSERT` when `project_code` is null/blank, loops `GSL-PROJECT-` + zero-padded 3-digit counter (`GSL-PROJECT-001`, `GSL-PROJECT-013`, ...) checking `NOT EXISTS` in `public.projects` to prevent duplicate key collisions.
   * In Demo Mode, `PortfolioContext.generateNextDemoProjectCode()` scans existing `GSL-PROJECT-NNN` codes and increments `max + 1`.
2. **Child Department Synchronization (`trg_risks_sync_dept`, `trg_actions_sync_dept` -> `sync_child_department_id()`):**
   * Whenever a risk or leadership action is inserted or moved to another `project_id`, `NEW.department_id` is automatically overwritten from the parent `projects.department_id`.
3. **Field & Ownership Audit Logging (`trg_projects_audit`, `trg_project_owners_audit`, `trg_project_dept_owners_audit`):**
   * `AFTER UPDATE ON projects` records changes (`old_value` -> `new_value`) to `name`, `rag_status`, `schedule_status`, `percent_complete`, `approved_budget`, `actual_spend`, `owner_id`, `project_manager_id`, `target_end_date`, `department_id`, `category_id`, and `next_milestone` using `COALESCE(NEW.updated_by, auth.uid())`.
   * `AFTER INSERT OR DELETE` on `project_owners` and `project_department_owners` logs `'co_owners'` and `'department_owners'` additions/removals (guarded against parent `projects` cascade deletions).
4. **Updated Timestamps (`set_updated_at()`):**
   * Automatically refreshes `updated_at = now()` on `profiles`, `department_budgets`, `projects`, `risks`, and `leadership_actions`.
5. **Least-Privilege Auth Provisioning (`on_auth_user_created` -> `handle_new_user()`):**
   * Every new row in `auth.users` auto-creates a `public.profiles` row defaulting to `role = 'Executive'` and `campus = 'All Campuses'`.

---

## 3. Authentication, 5-Role RBAC & Multi-Ownership Interactions

Access control is enforced across three synchronized layers:
1. **React Guards & UI (`AuthContext.tsx`, `AuthGuard.tsx`, `AppShell.tsx`)**
2. **Express Middleware (`server/src/middleware/auth.ts`: `authenticate` + `requireRole`)**
3. **PostgreSQL Row-Level Security (`001_initial_schema.sql` + `005_multi_owners_dept_owners.sql`)**

### 3.1 Role Matrix

| Capability | `Super Admin` | `Executive` | `Department Admin` | `Project Manager` | `Project Owner` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Visible Scope** | All departments | All departments | Own dept + co-owned + dept-shared projects | Own dept + co-owned + dept-shared projects | Co-owned (`project_owners` / `owner_id`) + dept-shared (`project_department_owners`) |
| **Create Projects / Import Excel / Add Categories** | Any dept | Blocked | Own dept only | Own dept only | Blocked |
| **Edit Projects & Inline `%` / Status** | All projects | Read-only | Own dept + co-owned | Own dept + co-owned | Co-owned projects only (Read-only on dept-shared projects) |
| **Manage Project Ownership (`project_owners`, `project_department_owners`)** | All projects | Blocked | Own dept projects | Own dept projects | Blocked (cannot reassign owners on co-owned projects) |
| **Delete Projects, Risks & Actions** | All records | Blocked | Own dept records | Blocked | Blocked |
| **Log / Update Risks & Actions** | All projects | Read-only | Editable projects | Editable projects | Co-owned projects only |
| **Access `/reports` & Board Pack** | Yes | Yes | Yes | Yes | **Blocked** (link hidden + redirected to `/dashboard`) |
| **View `/budgets`** | All depts | All depts (read-only) | Own dept | Blocked | Blocked |
| **Propose / Update Department Budget** | Any dept | Blocked | Own dept (`Draft` / `Pending Approval`) | Blocked | Blocked |
| **Approve / Reject Budgets** | Yes | Blocked | Blocked | Blocked | Blocked |
| **User Management (`/admin/users`)** | All roles & depts | Blocked | Own dept only (`Department Admin`, `Project Manager`, `Project Owner`) | Blocked | Blocked |
| **Departments CRUD (`/admin/departments`)** | Yes | Blocked | Blocked | Blocked | Blocked |

### 3.2 How Multi-Ownership & Department Sharing Interact
* **Individual Co-Owners (`project_owners` + legacy `owner_id`):** Any user listed in `project_owners` (even from a *different* department) gains **View & Edit** access to that project (`can_view_project` & `can_edit_project` in SQL, `isProjectAssignedToOwner` in `AuthContext.tsx` / `PortfolioContext.tsx`). They **cannot** change `department_id` or reassign ownership (`can_manage_project_ownership` restricts ownership assignment to `Super Admin`, or `Department Admin`/`Project Manager` in the primary department).
* **Department Co-Owners (`project_department_owners`):** Any department added as a department co-owner grants **View-Only** visibility (`can_view_project` returns `true`, `can_edit_project` stays `false`) to all members of that department (marked with a `Dept Shared` badge in `PortfolioTable.tsx`).
* **Profile Resolution Order (`PortfolioContext.tsx`):** `hydratedProjects` populates `owner_ids` from `project_owners` (falling back to `[p.owner_id]` if empty), `owner_department_ids` from `project_department_owners`, human-readable `owner_names`, `owner_department_names`, `category`, and `project_manager_name`.

---

## 4. Metrics, Formulas & Exact Calculations

All KPIs, scores, and financial metrics compute from the **currently scoped dataset** (`projects`, `risks`, `actions`, `budgets` after RBAC, Department Selector, and Campus Filter are applied).

### 4.1 Weighted Priority Score (`1.00 – 5.00`)
Computed automatically in PostgreSQL (`priority_score GENERATED ALWAYS AS (...) STORED`) and mirrored on the client (`computePriorityScore` in `client/src/lib/formatters.ts`):

$$\text{Priority Score} = \text{round}\Big( (\text{business\_impact} \times 0.35) + (\text{strategic\_importance} \times 0.30) + (\text{urgency} \times 0.20) + (\text{risk\_level} \times 0.15),\; 2 \Big)$$

* Each criterion accepts values from `1.00` to `5.00`.
* Both `MasterPortfolioPage` / `PortfolioTable` and `/api/portfolio/export` sort projects by `priority_score DESC` by default.

### 4.2 Portfolio KPIs (`computePortfolioKpis` in `client/src/lib/formatters.ts`)

| KPI Card (`KpiGrid.tsx`) | Metric Key | Exact Formula / Rule |
| :--- | :--- | :--- |
| **Total Projects** | `total_projects` | `projects.length` |
| **Completed** *(inside Project Status Breakdown)* | `completed` | Count where `rag_status === 'Blue'` **OR** `schedule_status === 'Completed'` **OR** `percent_complete >= 100` |
| **On Track** *(inside Project Status Breakdown)* | `on_track` | Count where `rag_status === 'Green'` *(UI displays `On Track` without written color names)* |
| **Attention Needed** *(inside Project Status Breakdown)* | `attention_needed` | Count where `rag_status === 'Amber'` *(UI displays `Attention Needed`)* |
| **Critical / At Risk** *(inside Project Status Breakdown)* | `at_risk` | Count where `rag_status === 'Red'` *(UI displays `Critical / At Risk`)* |
| **Avg % Complete** | `avg_percent_complete` | `Math.round( sum(percent_complete) / totalProjects )` (`0` if no projects) |
| **Dept Budget Ceiling** | `department_budget_ceiling` | `sum(b.approved_amount)` across `budgets` in scope where `b.status === 'Approved'` |
| **Projects Allocated** | `allocated_budget` | `sum(p.approved_budget)` across `projects` in scope |
| **Actual Spend** & Utilization % | `actual_spend` | `sum(p.actual_spend)`; subtext `% = Math.round((totalActualSpend / allocatedBudget) * 100)` (`0%` if allocated is `0`) |
| **Remaining Budget** | `remaining_budget` | `allocatedBudget - totalActualSpend` (Project-level variance = `p.approved_budget - p.actual_spend`; negative turns red) |
| **Behind Schedule** | `behind_schedule` | Excludes `rag_status === 'Blue'` and `schedule_status === 'Completed'`; counts projects where `schedule_status === 'Behind Schedule'` **OR** `target_end_date < today` (`YYYY-MM-DD` comparison via `isPastDue`) |
| **Open Risks** & High/Critical Count | `open_risks` | `risks` with `status !== 'Closed'`; subtext counts subset where `severity` is `'Critical'` or `'High'` |
| **Open Leadership Actions** & Overdue Count | `open_actions` | `actions` with `status !== 'Closed'`; subtext counts subset where `status === 'Overdue'` **OR** `(status !== 'Closed' && due_date < today)` |

### 4.3 Derived Governance & Financial Warnings

1. **Unallocated Ceiling Reserve (`BudgetsPage`, `KpiDrillDownModal`, `ReportsPage`):**
   $$\text{Unallocated Reserve} = \text{Approved Department Ceiling} - \sum_{\text{dept}} \text{project.approved\_budget}$$
2. **Ceiling Overrun Warning (`ProjectFormModal.tsx`):**
   * Computes `otherProjectsTotal` (sum of `approved_budget` for other projects in `form.department_id`) + `form.approved_budget`.
   * If `projectedTotal > approvedDeptCeiling` (where `approvedDeptCeiling > 0`), displays an amber non-blocking alert showing the exact excess Naira amount.
3. **Unconfirmed Ownership Flag (`hasUnconfirmedOwnership` in `formatters.ts`):**
   * Triggers a `"Confirm ownership"` amber badge in `PortfolioTable` if:
     * Project has neither an individual owner (`owner_ids` / `owner_id`) nor a department co-owner (`owner_department_ids`), **OR**
     * `project_manager_id` is empty, **OR**
     * `technical_lead_name` or `approval_authority` is blank, `"Confirm"`, or `"TBD"`.
4. **Campus Filter Matching (`ExecutiveDashboardPage.tsx`, `ReportsPage.tsx`):**
   * When a specific campus (`Lekki`, `Ikoyi`, `Anthos`, `Anthony`) is selected on `/dashboard` or `/reports`, rows match `p.campus === campusFilter || p.campus === 'All Campuses'`, so school-wide initiatives remain reflected in campus health views. On `/projects` (`MasterPortfolioPage`), the campus filter matches `p.campus === campusFilter` strictly.

---

## 5. Modules & How They Interact

### 5.1 Frontend Pages (`client/src/pages/`)

1. **Login Page (`/login` — `LoginPage.tsx`):**
   * Validates credentials with `supabase.auth.signInWithPassword` or `signUp`. Redirects authenticated users (and Demo Mode users) to `/dashboard`.
2. **Executive Dashboard (`/dashboard` — `ExecutiveDashboardPage.tsx`):**
   * **Top Controls:** Department Selector (`selectedDepartmentId` synced via `PortfolioContext` for `Super Admin`/`Executive`, locked badge for department roles) + Campus Filter.
   * **Reactivity:** Filtering updates `filteredProjects`, derives `filteredProjectIds`, filters `risks` & `actions` to matching projects, recalculates `dashboardKpis`, and drives:
     * **13 Clickable KPI Metrics (`KpiGrid.tsx`):** Every card and every status pill inside *Project Status Breakdown* opens `KpiDrillDownModal` filtered to that metric with internal search, campus filter, CSV export, and PDF Print (`window.print()`).
     * **4 Charts:** `RagDistributionChart` (Doughnut), `ProjectsByCampusChart` (Bar), `ProjectsByCategoryChart` (Horizontal Bar), and `DepartmentBudgetChart` (Bar comparing `Ceiling`, `Allocated`, `Spend` — visible to org-wide roles).
     * **Surfaced Tables:** `TopRisksTable` (top 5 non-closed Critical/High risks), `OverdueActionsTable` (earliest-due 6 non-closed actions), `UpcomingMilestonesCard` (next 6 incomplete projects sorted by `milestone_due_date || target_end_date`), and `PortfolioTable`.
3. **Master Portfolio (`/projects` & `/portfolio` — `MasterPortfolioPage.tsx`):**
   * Full search + Department, Campus, Category, Project Status, and Owner filters (`PortfolioToolbar`).
   * **Inline Editing:** Authorized rows allow direct edits to `% Complete` (`InlinePercentEditor` clamps `0–100`) and Project Status (`InlineRagSelect`). Updates apply optimistically in `PortfolioContext` and roll back with an error toast if RLS rejects them.
   * **Create / Edit (`ProjectFormModal.tsx`):** Filters PM and Co-Owner pickers by selected department (plus cross-department co-owner selection and department-wide view pickers), allows inline **+ Add New Category** (`categories` table insert + immediate selection), previews live `Priority Score`, warns on ceiling overruns, and saves project + syncs `project_owners` / `project_department_owners`.
   * **Excel Import (`ExcelImportModal.tsx`):** Parses `.xlsx`, `.xls`, `.csv` via `xlsx` (SheetJS), validates headers/campuses/statuses/dates, generates downloadable templates, leaves blank `project_code` empty so PostgreSQL auto-generates `GSL-PROJECT-XXX`, and upserts/inserts rows.
   * **Project Drawer (`ProjectDetailDrawer.tsx`):** Slide-over summary of financials, linked risks/actions, and quick navigation to full detail.
4. **Project Charter & Audit Trail (`/projects/:id` — `ProjectDetailPage.tsx`):**
   * Full project profile, scoring criteria breakdown, inline CRUD for project-linked `risks` and `leadership_actions`, and the **Change Audit History** table rendered from `auditLogs`.
5. **Risks & Leadership Actions (`/governance` — `RisksAndActionsPage.tsx`):**
   * Unified two-tab register across all visible projects with status filters, modal creation (limited to projects where `canEditProject` is true), inline status updates, and `ConfirmModal` deletions (`Super Admin` / scoped `Department Admin`).
6. **Department Budgets (`/budgets` — `BudgetsPage.tsx`):**
   * Displays summary cards (Approved Ceiling, Allocated to Projects, Actual Spend, Unallocated Reserve).
   * `Department Admin` / `Super Admin` can propose/update budgets per `(department_id, fiscal_period)` as `Draft` or `Pending Approval`.
   * `Super Admin` approves (setting `approved_amount` and notes) or rejects (`approved_amount = 0`). Approved amounts immediately flow into `KpiGrid`, `DepartmentBudgetChart`, `ProjectFormModal` ceiling checks, and `ReportsPage`.
7. **Reports & Board Pack (`/reports` — `ReportsPage.tsx`):**
   * Restricted from `Project Owner`. Combines Department + Campus filters to render print-ready summaries (KPIs, Department Budget Ceiling & Utilization, Campus Financial Allocation, Open High/Critical Risks, Pending Decisions, and Portfolio Ledger) plus CSV and Print/PDF output.
8. **User Administration (`/admin/users` — `UserManagementPage.tsx`):**
   * Calls the Express backend (`/api/admin/users`) authenticated with the caller's Supabase Bearer JWT so Supabase Auth user creation/deletion uses the server-side Service Role safely. `Department Admin` is restricted on both UI and API to users in their own `department_id` and roles `['Department Admin', 'Project Manager', 'Project Owner']`.
9. **Department Administration (`/admin/departments` — `DepartmentManagementPage.tsx`):**
   * `Super Admin` only. Calls `/api/departments` to create, edit, or delete departments and displays live user, project, ceiling, and allocation counts per department.

### 5.2 Backend Express Endpoints & Scheduled Job (`server/src/`)

| Endpoint / Job | Auth / Role | Behavior & Interaction |
| :--- | :--- | :--- |
| `GET /` & `GET /api/health` | Public | Render health-check JSON (`status: 'ok'`). |
| `GET /api/portfolio/summary` | Authenticated (fail-closed by role/dept) | Server-side aggregated KPIs across `projects`, `risks`, `leadership_actions`. |
| `GET /api/portfolio/export` | Authenticated (fail-closed by role/dept) | Downloads RFC-4180 CSV ordered by `priority_score DESC` with color-word-free status labels. |
| `POST /api/portfolio/import` | `Super Admin`, `Department Admin`, `Project Manager` | Zod-validated bulk import (`1–200` rows); rejects cross-department `project_code` overwrites with `403`. |
| `POST /api/portfolio/sync-overdue` | `Super Admin`, `Department Admin`, `Project Manager` | Manually runs overdue action sync. |
| `GET/POST/PATCH/DELETE /api/admin/users` | `Super Admin`, `Department Admin` | Lists, provisions (`supabase.auth.admin.createUser` + profile update), updates roles/depts, and deletes users within caller scope (blocks self-demotion/self-deletion). |
| `GET/POST/PATCH/DELETE /api/departments` | Reads: Authenticated; Writes: `Super Admin` | Manages operational departments. |
| `GET /api/budgets`, `POST /api/budgets`, `PATCH /api/budgets/:id/review` | Reads: Role/dept scoped; Propose: `Super Admin` / `Department Admin`; Review: `Super Admin` | Upserts proposals on `(department_id, fiscal_period)` and records approvals/rejections. |
| **Overdue Cron (`overdueActions.ts`)** | Server Cron (`ENABLE_OVERDUE_CRON=true`) | Runs daily at **`01:00` (`Africa/Lagos`)**; transitions `leadership_actions` from `'Pending Decision'` or `'In Review'` to `'Overdue'` whenever `due_date < current_date`. |

### 5.3 Real-Time Data Flow Loop
1. Any client write (`updateProjectInline`, `createProject`, `submitDepartmentBudget`, `createRisk`, etc.) writes to Supabase (validated by RLS) or Express (validated by `authenticate` + `requireRole`).
2. Supabase Realtime broadcasts `postgres_changes` across `departments`, `categories`, `department_budgets`, `projects`, `project_owners`, `project_department_owners`, `risks`, and `leadership_actions`.
3. `PortfolioContext` receives the event, executes `refreshAll()` (`Promise.all` across all tables), re-hydrates co-owners/categories/departments onto `projects`, updates `visibleProjects`, and triggers React recalculation of `kpis`, charts, and tables across all connected sessions.
