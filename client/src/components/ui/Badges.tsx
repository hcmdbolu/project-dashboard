// Shared style lookup maps and TypeScript domain types for status/identity pills
import React from 'react';
import {
  ACTION_STATUS_STYLES,
  BUDGET_STATUS_STYLES,
  PROCUREMENT_STYLES,
  RAG_COLORS,
  RAG_STATUSES,
  RISK_STATUS_STYLES,
  SCHEDULE_STYLES,
  SEVERITY_STYLES,
} from '../../lib/formatters';
import {
  ActionStatus,
  AppRole,
  BudgetStatus,
  Campus,
  ProcurementStatus,
  RagStatus,
  RiskSeverity,
  RiskStatus,
  ScheduleStatus,
} from '../../types/portfolio';

// Render a color-dot pill using executive outcome labels (On Track / Minor Delay / Critical)
export const RagBadge: React.FC<{ status: RagStatus }> = ({ status }) => {
  const style = RAG_COLORS[status];
  return (
    <span
      title={style.label}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style.pill}`}
    >
      <span className={`h-2 w-2 rounded-full ${style.dot}`} />
      {style.label}
    </span>
  );
};

// Display all RAG status pills inline as a visual reference legend
export const RagLegend: React.FC = () => (
  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
    <span className="font-semibold text-slate-700">Status Key:</span>
    {RAG_STATUSES.map((status) => (
      <RagBadge key={status} status={status} />
    ))}
  </div>
);

// Pill badge indicating project budget standing (Within Budget / At Risk / Over Budget)
export const BudgetStatusBadge: React.FC<{ status: BudgetStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${BUDGET_STATUS_STYLES[status]}`}
  >
    {status}
  </span>
);

// Compact badge for schedule adherence (On Schedule / Slightly Behind / Behind Schedule)
export const ScheduleBadge: React.FC<{ status: ScheduleStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${SCHEDULE_STYLES[status]}`}
  >
    {status}
  </span>
);

// Compact badge summarizing procurement stage
export const ProcurementBadge: React.FC<{ status: ProcurementStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${PROCUREMENT_STYLES[status]}`}
  >
    {status}
  </span>
);

// Badge highlighting risk severity level (Low / Medium / High / Critical)
export const SeverityBadge: React.FC<{ severity: RiskSeverity }> = ({ severity }) => (
  <span
    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${SEVERITY_STYLES[severity]}`}
  >
    {severity}
  </span>
);

// Pill badge for risk register workflow status (Open / Mitigated / Closed)
export const RiskStatusBadge: React.FC<{ status: RiskStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${RISK_STATUS_STYLES[status]}`}
  >
    {status}
  </span>
);

// Pill badge for action-item execution state (Open / In Progress / Overdue / Completed)
export const ActionStatusBadge: React.FC<{ status: ActionStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${ACTION_STATUS_STYLES[status]}`}
  >
    {status}
  </span>
);

// Neutral badge displaying the assigned school campus
export const CampusBadge: React.FC<{ campus: Campus }> = ({ campus }) => (
  <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200">
    {campus}
  </span>
);

// Brand-tinted badge naming a project's owning department
export const DepartmentBadge: React.FC<{ name: string }> = ({ name }) => (
  <span className="inline-flex items-center rounded-md bg-gsl-50 px-2 py-0.5 text-xs font-semibold text-gsl-700 ring-1 ring-inset ring-gsl-200">
    {name}
  </span>
);

// Color-coded pill communicating the signed-in user's RBAC role across headers and tables
export const RoleBadge: React.FC<{ role: AppRole }> = ({ role }) => {
  if (role === 'Super Admin') {
    return (
      <span className="inline-flex items-center rounded-full bg-gsl-100 px-2.5 py-0.5 text-xs font-semibold text-gsl-800 ring-1 ring-inset ring-gsl-200">
        Super Admin
      </span>
    );
  }
  if (role === 'Department Admin') {
    return (
      <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800 ring-1 ring-inset ring-teal-200">
        Department Admin
      </span>
    );
  }
  if (role === 'Project Manager') {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">
        Project Manager
      </span>
    );
  }
  if (role === 'Project Owner') {
    return (
      <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-800 ring-1 ring-inset ring-blue-200">
        Project Owner
      </span>
    );
  }
  // Fallback display for the read-only Executive role
  return (
    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-300">
      Executive • Read-Only
    </span>
  );
};
