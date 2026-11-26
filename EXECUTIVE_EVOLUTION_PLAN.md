# GSL Enterprise Portfolio Dashboard — Executive Outcome Evolution Plan

**Prepared for:** Executive Leadership / COO, Greensprings School (GSL)  
**Purpose:** Evolve the GSL Enterprise Portfolio Management Dashboard from **activity tracking** (project counts, completion percentages, raw budgets) to **30-second executive decision-making and institutional outcome measurement** — without breaking existing portfolio workflows.

---

## 1. The 30-Second Executive Decision Framework

Today, the dashboard answers operational questions (*"How many projects do we have?"*, *"What is our average % complete?"*). The next evolution re-architects the top of `/dashboard` around the **five questions an executive asks every morning**:

| Executive Question | Current Gap | Evolved Dashboard Signal | 30-Second Decision Enabled |
| :--- | :--- | :--- | :--- |
| **1. Are we winning or losing?** | Separate counts (e.g. `6` projects, `43%` avg) give no institutional verdict or trend. | **Enterprise Health Score (`0–100%`)** + monthly trend delta (`+3.4%` / `-2.1%`) across 5 weighted pillars. | Instantly judge overall organizational trajectory before drilling down. |
| **2. Are we achieving our strategic goals?** | `strategic_importance` is a static `1–5` intake score; actual outcomes aren't tracked after completion. | **Strategic Goal Achievement %** linking every initiative to GSL Strategic Pillars with measurable baseline vs. target KPIs. | Reallocate budget or pause low-impact work if core school goals are lagging. |
| **3. Which departments are performing well vs. need intervention?** | Org-wide users must manually switch the Department filter one by one to compare performance. | **Department Scorecard & Intervention Matrix** ranking `IT`, `Maintenance`, `Transport`, and `Facilities` side by side. | Recognize high-performing heads and intervene immediately in lagging departments. |
| **4. What is preventing us from achieving our targets?** | Risks and delays appear as text rows without root-cause aggregation or financial impact totals. | **Root-Cause Blocker Breakdown** & **Value at Risk (`₦`)** grouping delays (Procurement/FX, Decisions, Vendor, Capacity). | Fix systemic cross-department bottlenecks (e.g., LC/FX delays or procurement SLAs). |
| **5. Where should leadership focus its attention today?** | Pending actions sit lower on the page sorted only by due date, regardless of impact or cost. | **"Today's Leadership Focus" Queue** ranking top decisions/escalations by `(Priority × Days Overdue × Budget Exposure)`. | Clear the 2–3 highest-leverage leadership bottlenecks in the morning review. |

---

## 2. Proposed Core Metric: Enterprise Health Score (`0–100%`)

Displayed as the hero banner at the top of `/dashboard` (e.g. **Enterprise Health Score: 82% • On Track • +4.1% vs. Last Month**), calculated dynamically from five transparent, auditable pillars:

```text
Enterprise Health Score =
    (Strategic Goal Achievement × 0.25)
  + (Project Delivery           × 0.25)
  + (Budget Performance         × 0.20)
  + (Risk Exposure Health       × 0.15)
  + (Operational Performance    × 0.15)
```

### Status Thresholds
* **On Track (`80% – 100%`):** Institution/department is meeting strategic targets within budget and risk tolerances.
* **Attention Needed (`60% – 79%`):** Material schedule slip, pending decisions, or elevated risk exposure requiring targeted review.
* **Critical / Intervention Required (`< 60%`):** Core targets, budget ceiling, or critical delivery milestones are off track; executive intervention needed.

---

### Pillar-by-Pillar Metric Definitions & Formulas

#### Pillar 1: Strategic Goal Achievement (`25%` weight)
Measures whether initiatives are delivering their intended **institutional outcomes**, not merely ticking tasks off.

* **Metrics Collected:**
  * **Strategic Outcome Attainment (%):** For each project or institutional goal, measure `(Actual Outcome Value - Baseline) / (Target Value - Baseline)`, weighted by `strategic_importance` (`1–5`).
  * **Benefit Realization Rate (%):** Percentage of completed projects (`percent_complete = 100` or `rag_status = 'Blue'`) whose 30/60/90-day post-launch outcome is verified as **Achieved** or **Partially Achieved**.
  * **Strategic Alignment Coverage (%):** Share of total `approved_budget` invested in high-strategic-importance (`>= 4.0`) initiatives.
* **Formula (0–100):**
  * Weighted average of active Strategic Pillar KPI attainment (`70%`) + Post-Completion Benefit Verification Rate (`30%`).

#### Pillar 2: Project Delivery (`25%` weight)
Replaces raw `% Complete` (which unfairly penalizes newly kicked-off projects) with **schedule fidelity and milestone predictability**.

* **Metrics Collected:**
  * **Schedule Adherence Rate (%):** Share of active projects whose `schedule_status` is `'On Schedule'` or `'Completed'` (and `target_end_date >= today`).
  * **Planned vs. Actual Velocity Ratio:** Compares actual `percent_complete` against **Expected Progress %** derived from elapsed time between project start and `target_end_date`. *(A project at `35%` complete on week 2 of 10 is **winning**, even though raw `% complete` is `35%`.)*
  * **Milestone Hit Rate (%):** Percentage of milestones due in the last 30 days completed on or before `milestone_due_date`.
* **Formula (0–100):**
  * `(Schedule Adherence Rate × 0.45) + (Avg Velocity Index capped at 100 × 0.35) + (Milestone Hit Rate × 0.20)`.

#### Pillar 3: Budget Performance (`20%` weight)
Measures **capital discipline, ceiling compliance, and cost efficiency** — not just total Naira spent.

* **Metrics Collected:**
  * **Ceiling Compliance (%):** `100%` when total department `approved_budget <= approved_amount` ceiling; penalized proportionally for ceiling overruns.
  * **Cost Variance / Burn Alignment:** Compares budget utilization (`actual_spend / approved_budget`) against physical progress (`percent_complete`). Flagged automatically when **Spend % exceeds Progress % by > 15 percentage points** (early cost overrun indicator).
  * **Verified Savings / Efficiency Realized (`₦`):** Actual annual Naira or staff-hours saved vs. committed `savings_efficiency`.
* **Formula (0–100):**
  * `(Ceiling Compliance Score × 0.40) + (Burn-to-Progress Efficiency Score × 0.40) + (Savings Realization Rate × 0.20)`.

#### Pillar 4: Risk Exposure (`15%` weight)
Measures **unmitigated threat density** and **risk resolution speed**.

* **Metrics Collected:**
  * **Weighted Open Risk Score:** Severity points across open risks (`Critical = 4`, `High = 3`, `Medium = 2`, `Low = 1`) normalized against active portfolio size.
  * **Mitigation Coverage Rate (%):** Percentage of open `Critical` and `High` risks that have both a documented `mitigation_plan` and a future (non-overdue) `target_date`.
  * **Overdue Mitigation Count:** Open risks past `target_date`.
* **Formula (0–100):**
  * Starts at `100`, deducts weighted exposure for unmitigated/overdue Critical (`-12` each) and High (`-6` each) risks, plus a bonus/floor for `> 85%` mitigation coverage.

#### Pillar 5: Operational & Governance Performance (`15%` weight)
Captures **run-the-school operational KPIs** and **leadership decision velocity** — ensuring departments are measured on daily service reliability, not only projects.

* **Metrics Collected:**
  * **Department Operational KPI Index (%):** Monthly attainment across department-specific operational metrics (see Section 4).
  * **Decision Turnaround / SLA Compliance (%):** Percentage of `leadership_actions` closed on or before `due_date`, plus penalty for `Overdue` executive bottlenecks.
  * **Accountability Hygiene (%):** Percentage of active projects with confirmed `project_manager_id`, `owner_id`, `technical_lead_name`, and `approval_authority`.
* **Formula (0–100):**
  * `(Department Operational KPI Index × 0.55) + (Action SLA Compliance × 0.30) + (Accountability Hygiene × 0.15)`.

---

## 3. New Executive Dashboard Views (Above the Existing Tracker)

### A. Department Performance & Intervention Scorecard
Placed immediately below the Enterprise Health Score banner for `Super Admin` and `Executive` roles (single-department summary for `Department Admin` / `Project Manager`):

| Department | Health Score | Trend | Strategic Goals | On-Time Delivery | Budget Burn vs. Progress | Critical Risks | Overdue Decisions | Status / Action |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **IT** | `84%` | `▲ +3%` | `88%` | `80%` | Balanced (`+2%`) | `2` | `2` | **On Track** — Clear SIS sign-off |
| **Facilities** | `86%` | `▲ +5%` | `90%` | `92%` | Under budget (`-4%`) | `0` | `0` | **Performing Well** |
| **Maintenance** | `74%` | `▼ -2%` | `78%` | `68%` | Aligned (`0%`) | `0` | `0` | **Attention Needed** — Port delay watch |
| **Transport** | `58%` | `▼ -6%` | `62%` | `50%` | Ceiling pending | `1` | `1` | **Intervention Required** — Budget & FX lock |

* **Instant Decision:** Click any department row to filter the entire page to that department and inspect its blockers.

### B. "Today's Leadership Focus" (30-Second Action Panel)
Replaces passive lower-page browsing with an executive triage strip showing **max 5 items**:

1. **Blocked Capital at Risk:** e.g. `₦159.0M` across 3 projects currently waiting on an overdue Executive/CFO decision or Critical blocker.
2. **Urgency-Ranked Decision Queue:** Sorted by `Impact Score = priority_score × (1 + days_overdue × 0.1) × budget_weight`:
   * `[GSL-PROJECT-002 • IT] Approve 2-week SIS cutover deferral — 15 days overdue — Blocks ₦68.0M & Term 1 reports — Owner: Director of Academics`
   * `[GSL-PROJECT-010 • Transport] Approve Transport budget & FX forward — 6 days overdue — Blocks ₦72.0M & Term 2 buses — Owner: Super Admin & CFO`
3. **Root-Cause Blocker Breakdown (Bar/Donut):** Aggregates why initiatives are delayed (`Procurement / Customs`, `Leadership Sign-Off`, `FX / Budget Approval`, `Vendor Delivery`, `Internal Resource Bandwidth`).

### C. Campus Performance View (`Lekki`, `Ikoyi`, `Anthos`, `Anthony`)
Compares outcome scores and blocked value across all four physical campuses so campus heads can see whether `Anthony` or `Lekki` is carrying disproportionate delivery risk.

---

## 4. Operational Performance Metrics (Measuring School Outcomes Beyond Projects)

Because departments like **IT, Maintenance, Transport, and Facilities** run daily school operations alongside capital projects, tracking a small monthly set of **Department Operational KPIs** prevents blind spots:

| Department | Sample Monthly Outcome Metrics (Target vs. Actual) | Strategic Outcome Linked |
| :--- | :--- | :--- |
| **IT** | • Campus Wi-Fi & Network Uptime (`>= 99.5%`)<br>• SIS / Academic Portal Availability (`>= 99.9%`)<br>• Helpdesk First-Contact Resolution / SLA (`>= 90%`)<br>• Security Phishing/Patch Compliance (`>= 98%`) | Uninterrupted CBT exams, zero classroom downtime, cyber resilience |
| **Maintenance** | • Preventive Maintenance Schedule Completion (`>= 92%`)<br>• Critical Facility Repair Mean Time to Resolve (`<= 24 hrs`)<br>• HVAC Classroom Comfort Uptime (`>= 97%`) | Safe, distraction-free learning spaces across all 4 campuses |
| **Transport** | • On-Time Morning/Afternoon Bus Arrivals (`>= 95%`)<br>• Fleet Roadworthiness & Inspection Compliance (`100%`)<br>• GPS Telemetry & RFID Boarding Coverage (`>= 95%`)<br>• Zero Preventable Safety Incidents (`0`) | Student transit safety & parent trust |
| **Facilities** | • Power Availability / Generator Changeover Uptime (`>= 99.5%`)<br>• Monthly Diesel Cost Reduction vs. Baseline (`₦ Saved`)<br>• Campus Perimeter & Access Control Compliance (`100%`) | Energy sustainability & campus physical security |

---

## 5. Minimal Data Model Additions (No Code Changes Yet)

To support these outcome metrics cleanly in PostgreSQL (`supabase/migrations/`) alongside existing tables:

| Proposed Addition | Purpose |
| :--- | :--- |
| **`strategic_pillars` table** | Defines 4–6 school-wide goals (e.g., *Academic Digital Excellence*, *Campus Safety & Infrastructure*, *Operational Efficiency & Cost Savings*, *Student Experience*) with target KPIs. |
| **Additions to `projects`** | • `start_date` (to compute Expected % vs. Actual % velocity)<br>• `pillar_id` (FK to `strategic_pillars`)<br>• `target_kpi_name`, `baseline_value`, `target_value`, `actual_outcome_value`<br>• `verified_savings_ngn` & `benefit_realization_status` (`Pending` / `On Track` / `Achieved` / `Shortfall`) |
| **Additions to `risks` & `leadership_actions`** | • `blocker_category` (`Budget / FX`, `Leadership Decision`, `Procurement / Customs`, `Vendor Delivery`, `Technical / Scope`, `Resource Capacity`) for root-cause reporting. |
| **`department_operational_kpis` table** | Monthly KPI targets & actuals per `department_id` and `campus` (`metric_name`, `unit`, `target_value`, `actual_value`, `period_month`, `recorded_by`). |
| **`health_score_snapshots` table** | Weekly/monthly stored snapshot of Enterprise & Department Health Scores (`total_score` + all 5 pillar scores) so trend arrows (`▲ +4.1%` / `▼ -2.0%`) and executive trajectory charts are accurate over time. |

---

## 6. Phased Rollout Roadmap

### Phase 1 — Instant Executive Clarity (Uses Existing Data + Snapshot Table)
* Add the **Enterprise Health Score Hero Card** (initial score computed from existing Schedule, Budget, Risk, and Action tables) at the top of `/dashboard`.
* Add the **Department Performance & Intervention Scorecard** comparing `IT`, `Maintenance`, `Transport`, and `Facilities` side by side.
* Add **"Today's Leadership Focus"**, ranking overdue/high-impact decisions and surfacing **Total Capital Blocked (`₦`)**.
* Introduce `health_score_snapshots` via a weekly scheduled job in `server/` so month-over-month trend arrows appear immediately.

### Phase 2 — Strategic Outcomes & Root-Cause Analytics
* Introduce `strategic_pillars`, `blocker_category`, and project **Velocity (Expected % vs. Actual %)** + **Spend-to-Progress Variance** alerts.
* Add **Post-Completion Benefit Realization** fields (`verified_savings_ngn`, `benefit_realization_status`) to Project Detail & Board Reports (`/reports`).

### Phase 3 — Operational Performance & Executive Briefing Automation
* Add the **Operational KPIs** module (`department_operational_kpis`) so Department Admins log monthly SLA/uptime/safety metrics alongside projects.
* Feed Operational KPIs into the **15% Operational Performance** pillar of the Enterprise Health Score.
* Generate a Monday-morning **1-Page COO Executive Brief** summarizing Health Score trend, intervention departments, and top 3 required decisions.

---

## 7. Target Top-of-Dashboard Layout (30-Second Visual Hierarchy)

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ GREENSPRINGS SCHOOL — ENTERPRISE OUTCOME & HEALTH BRIEFING                   │
│                                                                              │
│  ENTERPRISE HEALTH SCORE:  82%  (On Track)   ▲ +3.4% vs Last Month           │
│  [Strategic: 85%] [Delivery: 78%] [Budget: 86%] [Risk: 74%] [Ops: 88%]       │
├──────────────────────────────────────┬───────────────────────────────────────┤
│ TODAY'S LEADERSHIP FOCUS (TOP 3)     │ ROOT-CAUSE BLOCKERS & VALUE AT RISK   │
│ 1. [IT] SIS Cutover Decision (15d)   │ • ₦159.0M Capital Blocked             │
│    Blocks ₦68M • Academics / ED      │ • Leadership Decisions:  42%          │
│ 2. [Transport] Budget + FX (6d)      │ • Procurement / Customs: 33%          │
│    Blocks ₦72M • CFO / Super Admin   │ • Vendor / Civil Works:  25%          │
├──────────────────────────────────────┴───────────────────────────────────────┤
│ DEPARTMENT SCORECARD (WINNING VS. INTERVENTION NEEDED)                       │
│  Facilities 86% (▲) | IT 84% (▲) | Maintenance 74% (▼) | Transport 58% (▼!)  │
├──────────────────────────────────────────────────────────────────────────────┤
│ [Existing Activity KPIs, RAG Breakdown, Charts & Master Tracker Below]       │
└──────────────────────────────────────────────────────────────────────────────┘
```
