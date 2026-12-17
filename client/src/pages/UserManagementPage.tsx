// RBAC user provisioning and role/department/campus administration page backed by Express Admin API
import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Plus, Search, Shield, Trash2, X } from 'lucide-react';
import { DepartmentBadge } from '../components/ui/Badges';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { TablePagination } from '../components/ui/TablePagination';
import { useAuth } from '../context/AuthContext';
import { usePortfolio } from '../context/PortfolioContext';
import {
  APP_ROLES,
  CAMPUSES,
  DEPT_ADMIN_ASSIGNABLE_ROLES,
} from '../lib/formatters';
import { AppRole, Campus, Profile } from '../types/portfolio';

const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
  'http://localhost:4000';

export const UserManagementPage: React.FC = () => {
  const {
    session,
    isDemoMode,
    profile,
    departmentId,
    isSuperAdmin,
    isDepartmentAdmin,
  } = useAuth();
  const {
    departments,
    profiles,
    onlineUserIds,
    seenOnlineUserIds,
    getDepartmentName,
    pushToast,
    refreshAll,
  } = usePortfolio();

  const [users, setUsers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [roleFilter, setRoleFilter] = useState<AppRole | 'ALL'>('ALL');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<AppRole>('Project Manager');
  const [newDeptId, setNewDeptId] = useState<string>(departmentId ?? '');
  const [newCampus, setNewCampus] = useState<Campus>('All Campuses');
  const [creating, setCreating] = useState(false);

  const [deletingUser, setDeletingUser] = useState<Profile | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  // Super Admins can assign any of the 5 roles; Department Admins are restricted to departmental roles
  const assignableRoles = useMemo(
    () =>
      isDepartmentAdmin && !isSuperAdmin
        ? DEPT_ADMIN_ASSIGNABLE_ROLES
        : APP_ROLES,
    [isDepartmentAdmin, isSuperAdmin]
  );

  const roleRequiresDepartment = (r: AppRole) =>
    r === 'Department Admin' ||
    r === 'Project Manager' ||
    r === 'Project Owner';

  // Fetch scoped user directory from Express service-role endpoint (or Demo Mode fixture list)
  const loadUsers = useCallback(async () => {
    if (isDemoMode) {
      const scoped =
        isDepartmentAdmin && !isSuperAdmin
          ? profiles.filter((u) => u.department_id === departmentId)
          : profiles;
      setUsers(scoped);
      setLoading(false);
      return;
    }

    if (!session?.access_token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/users`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to fetch users.');
      }
      setUsers(json.users ?? []);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'User Load Failed',
        message: err instanceof Error ? err.message : 'Server unreachable.',
      });
    } finally {
      setLoading(false);
    }
  }, [
    isDemoMode,
    profiles,
    isDepartmentAdmin,
    isSuperAdmin,
    departmentId,
    session?.access_token,
    pushToast,
  ]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleOpenCreate = () => {
    setNewName('');
    setNewEmail('');
    setNewPassword('');
    setNewRole('Project Manager');
    setNewDeptId(
      isSuperAdmin ? departments[0]?.id ?? '' : departmentId ?? ''
    );
    setNewCampus('All Campuses');
    setCreateOpen(true);
  };

  // Provision a new auth user + profile (forcing department scope when called by a Department Admin)
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedDept = roleRequiresDepartment(newRole)
      ? isSuperAdmin
        ? newDeptId || null
        : departmentId
      : null;

    if (roleRequiresDepartment(newRole) && !resolvedDept) {
      pushToast({
        type: 'error',
        title: 'Department Required',
        message: 'Select a department for this role.',
      });
      return;
    }

    if (isDemoMode) {
      const demoCreated: Profile = {
        id: `demo-user-${Date.now()}`,
        full_name: newName.trim(),
        email: newEmail.trim().toLowerCase(),
        role: newRole,
        department_id: resolvedDept,
        campus: newCampus,
        last_sign_in_at: null,
      };
      setUsers((prev) => [...prev, demoCreated]);
      setCreateOpen(false);
      pushToast({
        type: 'success',
        title: 'Demo User Created',
        message: `${demoCreated.full_name} added (${demoCreated.role}).`,
      });
      return;
    }

    setCreating(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({
          full_name: newName.trim(),
          email: newEmail.trim(),
          password: newPassword,
          role: newRole,
          department_id: resolvedDept,
          campus: newCampus,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Unable to create user.');
      }
      setUsers((prev) => [...prev, json.user]);
      setCreateOpen(false);
      pushToast({
        type: 'success',
        title: 'User Created',
        message: `${json.user.full_name} (${json.user.role}) has been created.`,
      });
      await refreshAll();
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Create User Failed',
        message: err instanceof Error ? err.message : 'Unknown error.',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateUser = async (
    targetUser: Profile,
    nextRole: AppRole,
    nextDeptId: string | null,
    nextCampus: Campus = targetUser.campus
  ) => {
    const resolvedDept = roleRequiresDepartment(nextRole) ? nextDeptId : null;
    const campusOnlyChange =
      nextRole === targetUser.role &&
      resolvedDept === targetUser.department_id &&
      nextCampus !== targetUser.campus;

    if (isDemoMode) {
      setUsers((prev) =>
        prev.map((u) =>
          u.id === targetUser.id
            ? { ...u, role: nextRole, department_id: resolvedDept, campus: nextCampus }
            : u
        )
      );
      pushToast({
        type: 'success',
        title: campusOnlyChange ? 'Campus Updated' : 'User Updated',
        message: campusOnlyChange
          ? `${targetUser.full_name} assigned to ${nextCampus}.`
          : `${targetUser.full_name} updated to ${nextRole}.`,
      });
      return;
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/users/${targetUser.id}/role`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({
          role: nextRole,
          department_id: resolvedDept,
          campus: nextCampus,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'User update failed.');
      setUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, ...json.user } : u))
      );
      pushToast({
        type: 'success',
        title: campusOnlyChange ? 'Campus Updated' : 'Access Updated',
        message: campusOnlyChange
          ? `${targetUser.full_name} assigned to ${nextCampus}.`
          : `${targetUser.full_name} is now ${nextRole}.`,
      });
      await refreshAll();
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Update Failed',
        message: err instanceof Error ? err.message : 'Unable to update user.',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingUser) return;
    if (isDemoMode) {
      setUsers((prev) => prev.filter((u) => u.id !== deletingUser.id));
      setDeletingUser(null);
      pushToast({ type: 'success', title: 'Demo User Removed' });
      return;
    }

    setDeletingBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/users/${deletingUser.id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${session?.access_token}`,
        },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Delete failed.');
      setUsers((prev) => prev.filter((u) => u.id !== deletingUser.id));
      setDeletingUser(null);
      pushToast({
        type: 'success',
        title: 'User Deleted',
        message: `${deletingUser.full_name} removed from GSL Portfolio.`,
      });
      await refreshAll();
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Delete Failed',
        message: err instanceof Error ? err.message : 'Unable to delete user.',
      });
    } finally {
      setDeletingBusy(false);
    }
  };

  const onlineSet = useMemo(() => new Set(onlineUserIds), [onlineUserIds]);
  const seenSet = useMemo(() => new Set(seenOnlineUserIds), [seenOnlineUserIds]);

  // Classify each account as Online (green), Offline (red), or Never Signed In (orange)
  const getPresenceState = useCallback(
    (user: Profile): {
      kind: 'online' | 'offline' | 'never';
      label: string;
      dotClass: string;
      textClass: string;
      title: string;
    } => {
      if (onlineSet.has(user.id)) {
        return {
          kind: 'online',
          label: 'Online',
          dotClass: 'bg-emerald-500 ring-4 ring-emerald-500/20',
          textClass: 'text-emerald-700',
          title: 'Currently online in the system',
        };
      }
      if (user.last_sign_in_at || seenSet.has(user.id)) {
        const lastSeen = user.last_sign_in_at
          ? new Date(user.last_sign_in_at).toLocaleString()
          : 'Earlier this session';
        return {
          kind: 'offline',
          label: 'Offline',
          dotClass: 'bg-red-500 ring-4 ring-red-500/15',
          textClass: 'text-red-700',
          title: `Offline · Last sign-in: ${lastSeen}`,
        };
      }
      return {
        kind: 'never',
        label: 'Not Signed In',
        dotClass: 'bg-orange-500 ring-4 ring-orange-500/15',
        textClass: 'text-orange-700',
        title: 'Has never signed in to the system',
      };
    },
    [onlineSet, seenSet]
  );

  const presenceCounts = useMemo(() => {
    let online = 0;
    let offline = 0;
    let never = 0;
    users.forEach((u) => {
      const st = getPresenceState(u).kind;
      if (st === 'online') online += 1;
      else if (st === 'offline') offline += 1;
      else never += 1;
    });
    return { online, offline, never };
  }, [getPresenceState, users]);

  const filteredUsers = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (q) {
        const deptName = u.department_id ? getDepartmentName(u.department_id) : 'school-wide';
        const hay = `${u.full_name} ${u.email} ${u.role} ${u.campus} ${deptName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [deferredSearch, getDepartmentName, roleFilter, users]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  useEffect(() => {
    setPage(1);
  }, [deferredSearch, roleFilter]);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const paginatedUsers = useMemo(() => {
    const start = (Math.min(page, totalPages) - 1) * pageSize;
    return filteredUsers.slice(start, start + pageSize);
  }, [filteredUsers, page, pageSize, totalPages]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-3 text-xs font-medium tabular-nums text-slate-500">
          <span>
            {users.length} account{users.length === 1 ? '' : 's'}
            {!isSuperAdmin ? ` · ${getDepartmentName(departmentId)}` : ''}
          </span>
          <div className="flex flex-wrap items-center gap-3 border-l border-slate-200 pl-3">
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              {presenceCounts.online} Online
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <span className="h-2 w-2 rounded-full bg-red-500" />
              {presenceCounts.offline} Offline
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <span className="h-2 w-2 rounded-full bg-orange-500" />
              {presenceCounts.never} Not Signed In
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or email..."
              aria-label="Search users"
              className="w-48 rounded-lg border border-slate-200 bg-slate-50/70 py-1.5 pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-gsl-600 focus:bg-white focus:outline-none"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as AppRole | 'ALL')}
            aria-label="Filter users by role"
            className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-gsl-600 focus:bg-white focus:outline-none"
          >
            <option value="ALL">All Roles</option>
            {APP_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          {(search !== '' || roleFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setRoleFilter('ALL');
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gsl-700 px-3.5 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-gsl-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Add User
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Staff Member</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Campus</th>
              <th className="px-4 py-3">Role Assignment</th>
              <th className="px-4 py-3 text-right">Remove</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                  Loading user directory...
                </td>
              </tr>
            ) : paginatedUsers.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                  {users.length === 0
                    ? 'No user accounts found in this department.'
                    : 'No user accounts match this search filter.'}
                </td>
              </tr>
            ) : (
              paginatedUsers.map((u) => {
                const isSelf = u.id === profile?.id;
                const presence = getPresenceState(u);
                const lockedByDeptAdmin =
                  isDepartmentAdmin &&
                  !isSuperAdmin &&
                  !(DEPT_ADMIN_ASSIGNABLE_ROLES as readonly AppRole[]).includes(
                    u.role
                  );

                return (
                  <tr key={u.id} className="hover:bg-slate-50/75">
                    <td className="px-4 py-3.5 font-semibold text-slate-900">
                      {u.full_name}
                      {isSelf && (
                        <span className="ml-2 rounded bg-gsl-100 px-1.5 py-0.5 text-[10px] font-bold text-gsl-800">
                          You
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <span
                        title={presence.title}
                        className={`inline-flex items-center gap-2 text-xs font-medium ${presence.textClass}`}
                      >
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${presence.dotClass}`}
                        />
                        {presence.label}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">{u.email}</td>
                    <td className="px-4 py-3.5">
                      {isSuperAdmin && roleRequiresDepartment(u.role) ? (
                        <select
                          aria-label={`Change department for ${u.full_name}`}
                          value={u.department_id ?? ''}
                          disabled={isSelf}
                          onChange={(e) =>
                            handleUpdateUser(u, u.role, e.target.value || null)
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs disabled:opacity-60"
                        >
                          <option value="">Unassigned</option>
                          {departments.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      ) : u.department_id ? (
                        <DepartmentBadge name={getDepartmentName(u.department_id)} />
                      ) : (
                        <span className="text-[11px] font-medium text-slate-500">
                          School-Wide
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <select
                        aria-label={`Change campus for ${u.full_name}`}
                        value={u.campus}
                        disabled={lockedByDeptAdmin}
                        onChange={(e) =>
                          handleUpdateUser(
                            u,
                            u.role,
                            u.department_id,
                            e.target.value as Campus
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition focus:border-gsl-600 focus:outline-none disabled:opacity-60"
                      >
                        {CAMPUSES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3.5">
                      <select
                        aria-label={`Change role for ${u.full_name}`}
                        value={u.role}
                        disabled={isSelf || lockedByDeptAdmin}
                        onChange={(e) => {
                          const nextRole = e.target.value as AppRole;
                          const fallbackDept =
                            u.department_id ||
                            departmentId ||
                            departments[0]?.id ||
                            null;
                          handleUpdateUser(u, nextRole, fallbackDept);
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium disabled:opacity-60"
                      >
                        {assignableRoles.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        disabled={isSelf || lockedByDeptAdmin}
                        onClick={() => setDeletingUser(u)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                        title={
                          isSelf
                            ? 'Cannot delete active session user'
                            : 'Delete user'
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        <TablePagination
          totalItems={filteredUsers.length}
          currentPage={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          itemLabel="accounts"
        />
      </div>

      {/* Create User Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleCreateUser}
            className="animate-modal-in w-full max-w-md space-y-4 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-gsl-700" />
                <h3 className="text-base font-bold text-slate-900">
                  Create Staff Account
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Chinedu Okonkwo"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                School Email *
              </label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="name@greenspringsschool.com"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Temporary Password *
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Role *
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as AppRole)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                >
                  {assignableRoles.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Primary Campus
                </label>
                <select
                  value={newCampus}
                  onChange={(e) => setNewCampus(e.target.value as Campus)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                >
                  {CAMPUSES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {roleRequiresDepartment(newRole) && (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Assigned Department *
                </label>
                {isSuperAdmin ? (
                  <select
                    required
                    value={newDeptId}
                    onChange={(e) => setNewDeptId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="">Select department...</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="mt-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800">
                    {getDepartmentName(departmentId)}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-xl bg-gsl-700 px-4 py-2 text-xs font-semibold text-white hover:bg-gsl-800 disabled:opacity-50"
              >
                {creating ? 'Creating...' : 'Create User'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deletingUser)}
        title="Delete User Account"
        message={`Permanently remove ${deletingUser?.full_name} (${deletingUser?.email}) from GSL Enterprise Portfolio?`}
        confirmLabel="Delete User"
        busy={deletingBusy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingUser(null)}
      />
    </div>
  );
};
