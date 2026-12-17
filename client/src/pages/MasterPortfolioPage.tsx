// Master Project Portfolio tracker supporting multi-criteria filtering, inline updates, drawer preview, Excel import, and CSV export
import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Filter } from 'lucide-react';
import { ExcelImportModal } from '../components/portfolio/ExcelImportModal';
import { PortfolioTable } from '../components/portfolio/PortfolioTable';
import { PortfolioToolbar } from '../components/portfolio/PortfolioToolbar';
import { ProjectDetailDrawer } from '../components/portfolio/ProjectDetailDrawer';
import { ProjectFormModal } from '../components/portfolio/ProjectFormModal';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { useAuth } from '../context/AuthContext';
import { usePortfolio } from '../context/PortfolioContext';
import { formatCurrency, getRagLabel, getTodayIso } from '../lib/formatters';
import { Campus, Project, ProjectInput, RagStatus } from '../types/portfolio';

export const MasterPortfolioPage: React.FC = () => {
  const {
    role,
    profile,
    departmentId,
    isSuperAdmin,
    isOrgWide,
    canCreateProject,
    canManageOwnership,
    canEditProject,
    canDeleteProject,
  } = useAuth();
  const {
    departments,
    categories,
    strategicPillars,
    profiles,
    allVisibleBudgets,
    projects,
    allVisibleProjects,
    risks,
    actions,
    selectedDepartmentId,
    setSelectedDepartmentId,
    getDepartmentName,
    createCategory,
    updateProjectInline,
    createProject,
    updateProject,
    bulkImportProjects,
    deleteProject,
  } = usePortfolio();

  // Toolbar filter criteria and modal/drawer visibility state
  const [search, setSearch] = useState('');
  const [campusFilter, setCampusFilter] = useState<Campus | 'ALL'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [ragFilter, setRagFilter] = useState<RagStatus | 'ALL'>('ALL');
  const [ownerFilter, setOwnerFilter] = useState<string>('ALL');

  const [drawerProject, setDrawerProject] = useState<Project | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isOwnerScoped = role === 'Project Owner';

  // Collect distinct individual co-owners and department owners present in visible projects for dropdown filtering
  const ownerOptions = useMemo(() => {
    const map = new Map<string, string>();
    projects.forEach((p) => {
      (p.owner_ids ?? []).forEach((uid, idx) => {
        const label = p.owner_names?.[idx];
        if (uid && label) map.set(uid, label);
      });
      (p.owner_department_ids ?? []).forEach((did, idx) => {
        const deptLabel = p.owner_department_names?.[idx];
        if (did && deptLabel) map.set(`dept:${did}`, `Dept: ${deptLabel}`);
      });
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [projects]);

  // Scope category filter options to global + active department categories
  const scopedCategories = useMemo(() => {
    if (selectedDepartmentId === 'ALL') return categories;
    return categories.filter(
      (c) => c.department_id === null || c.department_id === selectedDepartmentId
    );
  }, [categories, selectedDepartmentId]);

  // Reset stale category or owner filter if switching departments invalidates the prior choice
  useEffect(() => {
    if (
      categoryFilter !== 'ALL' &&
      !scopedCategories.some((c) => c.id === categoryFilter)
    ) {
      setCategoryFilter('ALL');
    }
  }, [categoryFilter, scopedCategories]);

  useEffect(() => {
    if (
      ownerFilter !== 'ALL' &&
      !ownerOptions.some((o) => o.id === ownerFilter)
    ) {
      setOwnerFilter('ALL');
    }
  }, [ownerFilter, ownerOptions]);

  // Defer free-text filtering so search typing stays 60fps even with thousands of projects
  const deferredSearch = useDeferredValue(search);

  // Apply campus, category, RAG status, owner, and null-safe free-text filters across visible projects
  const filtered = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase();
    return projects.filter((p) => {
      if (campusFilter !== 'ALL' && p.campus !== campusFilter) return false;
      if (categoryFilter !== 'ALL' && p.category_id !== categoryFilter) return false;
      if (ragFilter !== 'ALL' && p.rag_status !== ragFilter) return false;
      if (ownerFilter !== 'ALL') {
        if (ownerFilter.startsWith('dept:')) {
          const deptId = ownerFilter.slice('dept:'.length);
          if (!p.owner_department_ids?.includes(deptId)) return false;
        } else if (!p.owner_ids?.includes(ownerFilter) && p.owner_id !== ownerFilter) {
          return false;
        }
      }
      if (!query) return true;
      return (
        (p.project_code || '').toLowerCase().includes(query) ||
        (p.name || '').toLowerCase().includes(query) ||
        (p.problem_solved || '').toLowerCase().includes(query) ||
        (p.expected_benefit || '').toLowerCase().includes(query) ||
        (p.project_manager_name || '').toLowerCase().includes(query) ||
        (p.owner_name || '').toLowerCase().includes(query) ||
        (p.owner_names || []).some((n) => (n || '').toLowerCase().includes(query)) ||
        (p.owner_department_names || []).some((d) => (d || '').toLowerCase().includes(query)) ||
        (p.category || '').toLowerCase().includes(query) ||
        getDepartmentName(p.department_id).toLowerCase().includes(query)
      );
    });
  }, [
    projects,
    campusFilter,
    categoryFilter,
    ragFilter,
    ownerFilter,
    deferredSearch,
    getDepartmentName,
  ]);

  const filteredBudgetTotal = useMemo(
    () => filtered.reduce((acc, p) => acc + p.approved_budget, 0),
    [filtered]
  );

  const handleOpenAdd = () => {
    setEditingProject(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (project: Project) => {
    setEditingProject(project);
    setModalOpen(true);
  };

  const handleSaveProject = async (payload: ProjectInput): Promise<boolean> => {
    if (editingProject) {
      return updateProject(editingProject.id, payload);
    }
    return createProject(payload);
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    const ok = await deleteProject(confirmDelete.id);
    setDeleting(false);
    if (ok) {
      if (drawerProject?.id === confirmDelete.id) {
        setDrawerProject(null);
      }
      setConfirmDelete(null);
    }
  };

  // Export currently filtered portfolio rows to a downloadable UTF-8 CSV file
  const handleExportCsv = () => {
    const headers = [
      'Project Code',
      'Department',
      'Project Name',
      'Campus',
      'Category',
      'Status',
      '% Complete',
      'Project Manager',
      'Project Co-Owners',
      'Department Owners',
      'Approved Budget (NGN)',
      'Actual Spend (NGN)',
      'Priority Score',
      'Schedule Status',
      'Target End Date',
      'Next Milestone',
    ];
    const rows = filtered.map((p) => [
      p.project_code,
      getDepartmentName(p.department_id),
      p.name,
      p.campus,
      p.category || '',
      getRagLabel(p.rag_status),
      String(p.percent_complete),
      p.project_manager_name || '',
      (p.owner_names ?? []).join('; '),
      (p.owner_department_names ?? []).join('; '),
      String(Number(p.approved_budget || 0)),
      String(Number(p.actual_spend || 0)),
      Number(p.priority_score || 0).toFixed(2),
      p.schedule_status,
      p.target_end_date,
      p.next_milestone || '',
    ]);
    const csv = [headers, ...rows]
      .map((row) =>
        row.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(',')
      )
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gsl-portfolio-${getTodayIso()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const defaultImportDeptId = isSuperAdmin
    ? selectedDepartmentId === 'ALL'
      ? null
      : selectedDepartmentId
    : departmentId;

  return (
    <div className="space-y-4">
      {isOwnerScoped && (
        <div className="flex items-center gap-2 rounded-xl border border-blue-200/80 bg-blue-50/70 px-4 py-2 text-xs text-blue-900">
          <Filter className="h-3.5 w-3.5 shrink-0 text-blue-600" />
          <span>
            Scoped to <strong>{projects.length}</strong> assigned or shared project(s) for{' '}
            <strong>{profile?.full_name}</strong>.
          </span>
        </div>
      )}

      <PortfolioToolbar
        search={search}
        onSearchChange={setSearch}
        departmentFilter={selectedDepartmentId}
        onDepartmentFilterChange={setSelectedDepartmentId}
        showDepartmentFilter={isOrgWide}
        departments={departments}
        campusFilter={campusFilter}
        onCampusFilterChange={setCampusFilter}
        categoryFilter={categoryFilter}
        onCategoryFilterChange={setCategoryFilter}
        ragFilter={ragFilter}
        onRagFilterChange={setRagFilter}
        ownerFilter={ownerFilter}
        onOwnerFilterChange={setOwnerFilter}
        categories={scopedCategories}
        owners={ownerOptions}
        canCreate={canCreateProject}
        onAddProject={handleOpenAdd}
        onImportExcel={() => setImportModalOpen(true)}
        onExportCsv={handleExportCsv}
        totalFiltered={filtered.length}
        totalCount={projects.length}
        filteredBudgetLabel={formatCurrency(filteredBudgetTotal)}
      />

      <PortfolioTable
        projects={filtered}
        canEditRow={canEditProject}
        canDeleteRow={canDeleteProject}
        getDepartmentName={getDepartmentName}
        currentUserId={profile?.id}
        currentUserDepartmentId={departmentId}
        onInlineUpdate={updateProjectInline}
        onOpenDrawer={setDrawerProject}
        onEditProject={handleOpenEdit}
        onDeleteProject={setConfirmDelete}
      />

      <ProjectDetailDrawer
        project={drawerProject}
        risks={risks}
        actions={actions}
        departmentName={
          drawerProject ? getDepartmentName(drawerProject.department_id) : ''
        }
        canEdit={drawerProject ? canEditProject(drawerProject) : false}
        onClose={() => setDrawerProject(null)}
        onEditFull={(proj) => {
          setDrawerProject(null);
          handleOpenEdit(proj);
        }}
      />

      <ProjectFormModal
        open={modalOpen}
        initialProject={editingProject}
        departments={departments}
        categories={categories}
        strategicPillars={strategicPillars}
        profiles={profiles}
        budgets={allVisibleBudgets}
        allProjects={allVisibleProjects}
        lockedDepartmentId={isSuperAdmin ? null : departmentId}
        canAddCategory={canCreateProject}
        canManageOwnership={canManageOwnership}
        canConfigureOutcomes={isSuperAdmin}
        onCreateCategory={createCategory}
        onClose={() => {
          setModalOpen(false);
          setEditingProject(null);
        }}
        onSubmit={handleSaveProject}
      />

      <ExcelImportModal
        open={importModalOpen}
        departments={departments}
        categories={categories}
        defaultDepartmentId={defaultImportDeptId}
        onClose={() => setImportModalOpen(false)}
        onImport={bulkImportProjects}
      />

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Delete Project"
        message={`Permanently delete ${confirmDelete?.project_code} (${confirmDelete?.name}) along with its linked risks and leadership actions?`}
        confirmLabel="Delete Project"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
};
