// Search, multi-attribute filter dropdowns, and action toolbar for MasterPortfolioPage
import React from 'react';
import { Download, FileSpreadsheet, Plus, Search, X } from 'lucide-react';
import {
  BUDGET_CAMPUS_ORDER,
  getCampusBudgetLabel,
  getRagLabel,
  RAG_STATUSES,
} from '../../lib/formatters';
import { Campus, CategoryItem, Department, RagStatus } from '../../types/portfolio';

// Controlled filter states, dropdown option collections, and import/export/create callbacks
interface PortfolioToolbarProps {
  search: string;
  onSearchChange: (val: string) => void;
  departmentFilter: string;
  onDepartmentFilterChange: (val: string) => void;
  showDepartmentFilter: boolean;
  departments: Department[];
  campusFilter: Campus | 'ALL';
  onCampusFilterChange: (val: Campus | 'ALL') => void;
  categoryFilter: string;
  onCategoryFilterChange: (val: string) => void;
  ragFilter: RagStatus | 'ALL';
  onRagFilterChange: (val: RagStatus | 'ALL') => void;
  ownerFilter: string;
  onOwnerFilterChange: (val: string) => void;
  categories: CategoryItem[];
  owners: Array<{ id: string; name: string }>;
  canCreate: boolean;
  onAddProject: () => void;
  onImportExcel: () => void;
  onExportCsv: () => void;
  totalFiltered: number;
  totalCount: number;
  filteredBudgetLabel?: string;
}

// Horizontal control bar filtering the Master Portfolio table and launching CSV/Excel/New Project actions
export const PortfolioToolbar: React.FC<PortfolioToolbarProps> = ({
  search,
  onSearchChange,
  departmentFilter,
  onDepartmentFilterChange,
  showDepartmentFilter,
  departments,
  campusFilter,
  onCampusFilterChange,
  categoryFilter,
  onCategoryFilterChange,
  ragFilter,
  onRagFilterChange,
  ownerFilter,
  onOwnerFilterChange,
  categories,
  owners,
  canCreate,
  onAddProject,
  onImportExcel,
  onExportCsv,
  totalFiltered,
  totalCount,
  filteredBudgetLabel,
}) => {
  // Determine whether any filter is active to conditionally reveal the Clear button
  const hasFilters =
    search !== '' ||
    (showDepartmentFilter && departmentFilter !== 'ALL') ||
    campusFilter !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    ragFilter !== 'ALL' ||
    ownerFilter !== 'ALL';

  // Reset all search and select filters back to portfolio-wide defaults
  const resetFilters = () => {
    onSearchChange('');
    if (showDepartmentFilter) onDepartmentFilterChange('ALL');
    onCampusFilterChange('ALL');
    onCategoryFilterChange('ALL');
    onRagFilterChange('ALL');
    onOwnerFilterChange('ALL');
  };

  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        {/* Left: search input and department/campus/category/RAG/owner filters */}
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search code, name, PM, owner..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 transition focus:border-gsl-600 focus:bg-white focus:outline-none"
            />
          </div>

          {showDepartmentFilter && (
            <select
              value={departmentFilter}
              onChange={(e) => onDepartmentFilterChange(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-gsl-600 focus:outline-none"
              aria-label="Filter by department"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={campusFilter}
            onChange={(e) => onCampusFilterChange(e.target.value as Campus | 'ALL')}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-gsl-600 focus:outline-none"
            aria-label="Filter by campus"
          >
            <option value="ALL">All Campuses</option>
            {BUDGET_CAMPUS_ORDER.map((c) => (
              <option key={c} value={c}>
                {getCampusBudgetLabel(c)}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => onCategoryFilterChange(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-gsl-600 focus:outline-none"
            aria-label="Filter by category"
          >
            <option value="ALL">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          <select
            value={ragFilter}
            onChange={(e) => onRagFilterChange(e.target.value as RagStatus | 'ALL')}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-gsl-600 focus:outline-none"
            aria-label="Filter by project status"
          >
            <option value="ALL">All Statuses</option>
            {RAG_STATUSES.map((rag) => (
              <option key={rag} value={rag}>
                {getRagLabel(rag)}
              </option>
            ))}
          </select>

          <select
            value={ownerFilter}
            onChange={(e) => onOwnerFilterChange(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-gsl-600 focus:outline-none"
            aria-label="Filter by owner"
          >
            <option value="ALL">All Owners</option>
            {owners.map((owner) => (
              <option key={owner.id} value={owner.id}>
                {owner.name}
              </option>
            ))}
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>

        {/* Right: row count, filtered budget, export & creator actions */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs tabular-nums text-slate-500">
            {totalFiltered}/{totalCount}
            {filteredBudgetLabel ? ` · ${filteredBudgetLabel}` : ''}
          </span>

          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>

          {canCreate && (
            <>
              <button
                type="button"
                onClick={onImportExcel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gsl-200 bg-gsl-50 px-2.5 py-1.5 text-xs font-medium text-gsl-800 transition hover:bg-gsl-100"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Import
              </button>

              <button
                type="button"
                onClick={onAddProject}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gsl-700 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-gsl-800"
              >
                <Plus className="h-3.5 w-3.5" />
                New Project
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
