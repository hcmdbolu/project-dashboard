// React authentication context providing Supabase session state, Demo Mode switching, and RBAC permission helpers
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Session } from '@supabase/supabase-js';
import { DEMO_USERS } from '../data/demoData';
import { isProjectAssignedToOwner } from '../lib/formatters';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { AppRole, Profile, Project } from '../types/portfolio';

// Shape of authentication state and capability flags exposed via useAuth()
interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  role: AppRole;
  departmentId: string | null;
  isSuperAdmin: boolean;
  isExecutive: boolean;
  isDepartmentAdmin: boolean;
  isOrgWide: boolean;
  canCreateProject: boolean;
  canManageOwnership: boolean;
  canManageUsers: boolean;
  canManageDepartments: boolean;
  canViewBudgets: boolean;
  canProposeBudgets: boolean;
  canApproveBudgets: boolean;
  canEditProject: (
    project: Pick<Project, 'department_id' | 'owner_id'> & { owner_ids?: string[] }
  ) => boolean;
  canDeleteProject: (project: Pick<Project, 'department_id'>) => boolean;
  loading: boolean;
  isDemoMode: boolean;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  setDemoUserById: (profileId: string) => void;
  setDemoRole: (role: AppRole) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// Pre-indexed sample user per RBAC role used when running without Supabase env credentials
const DEMO_PROFILE_BY_ROLE: Record<AppRole, Profile> = {
  'Super Admin': DEMO_USERS.find((u) => u.role === 'Super Admin')!,
  Executive: DEMO_USERS.find((u) => u.role === 'Executive')!,
  'Department Admin': DEMO_USERS.find((u) => u.role === 'Department Admin')!,
  'Project Manager': DEMO_USERS.find((u) => u.role === 'Project Manager')!,
  'Project Owner': DEMO_USERS.find((u) => u.role === 'Project Owner')!,
};

// Context provider synchronizing Supabase auth state or local demo personas
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  // Default to Super Admin persona when Supabase is unconfigured so demo visitors can explore full controls
  const [profile, setProfile] = useState<Profile | null>(
    isSupabaseConfigured ? null : DEMO_PROFILE_BY_ROLE['Super Admin']
  );
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  // Track the signed-in user ID so token refreshes / tab refocus never trigger a full-screen reload
  const currentUserIdRef = useRef<string | null>(null);
  // Mirror latest profile so a transient network failure never downgrades an already-loaded role
  const profileRef = useRef<Profile | null>(profile);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  // Query public.profiles for the signed-in auth.users UUID (one retry); keep prior role on transient failures
  const loadProfile = useCallback(async (userId: string, fallbackEmail = '') => {
    const client = supabase;
    if (!client) return;
    const fetchProfile = () =>
      client
        .from('profiles')
        .select('id, full_name, email, role, department_id, campus, created_at, updated_at')
        .eq('id', userId)
        .maybeSingle();

    let { data, error } = await fetchProfile();
    if (error) {
      // Retry once after a short delay to absorb transient network or cold-start errors
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      ({ data, error } = await fetchProfile());
    }

    if (error) {
      console.error('[Auth] Failed to query public.profiles:', error.message);
      // Preserve the previously verified profile instead of silently downgrading to read-only Executive
      if (profileRef.current?.id === userId) return;
    } else if (!data) {
      console.warn(
        `[Auth] No row found in public.profiles for user ${userId} (${fallbackEmail}). Run the Super Admin upsert SQL in DEPLOYMENT_GUIDE.md.`
      );
    }

    if (!error && data) {
      setProfile(data as Profile);
    } else {
      setProfile({
        id: userId,
        email: fallbackEmail,
        full_name: fallbackEmail.split('@')[0] || 'GSL User',
        role: 'Executive',
        department_id: null,
        campus: 'All Campuses',
      });
    }
  }, []);

  // Hydrate initial Supabase session on mount and subscribe to login/logout/token-refresh events
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      if (data.session?.user) {
        currentUserIdRef.current = data.session.user.id;
        await loadProfile(data.session.user.id, data.session.user.email ?? '');
      }
      if (!mounted) return;
      setSession(data.session);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      const nextUserId = newSession?.user?.id ?? null;

      // Signed out: clear identity immediately
      if (!nextUserId) {
        currentUserIdRef.current = null;
        setProfile(null);
        setSession(null);
        setLoading(false);
        return;
      }

      // Same user (token refresh, tab refocus, initial-session echo): swap the session silently
      if (nextUserId === currentUserIdRef.current) {
        setSession(newSession);
        return;
      }

      // Different user signed in: load their profile (deferred to avoid supabase-js auth callback deadlocks)
      currentUserIdRef.current = nextUserId;
      setLoading(true);
      window.setTimeout(async () => {
        await loadProfile(nextUserId, newSession?.user?.email ?? '');
        if (!mounted) return;
        setSession(newSession);
        setLoading(false);
      }, 0);
    });

    // Clean up listener and cancel pending hydration updates on unmount
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  // Authenticate via Supabase email/password, or switch directly to Super Admin in demo mode
  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) {
      setProfile(DEMO_PROFILE_BY_ROLE['Super Admin']);
      return {};
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return error ? { error: error.message } : {};
  }, []);

  // Self-register a new account via Supabase Auth with full_name user metadata
  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    if (!supabase) {
      return { error: 'Sign up requires Supabase configuration.' };
    }
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
      },
    });
    return error ? { error: error.message } : {};
  }, []);

  // Terminate Supabase session (or reset demo user to read-only Executive)
  const signOut = useCallback(async () => {
    if (!supabase) {
      setProfile(DEMO_PROFILE_BY_ROLE.Executive);
      return;
    }
    await supabase.auth.signOut();
    currentUserIdRef.current = null;
    setSession(null);
    setProfile(null);
  }, []);

  // Switch active persona by user profile ID while in offline Demo Mode
  const setDemoUserById = useCallback((profileId: string) => {
    if (isSupabaseConfigured) return;
    const found = DEMO_USERS.find((u) => u.id === profileId);
    if (found) setProfile(found);
  }, []);

  // Switch active persona by RBAC role while in offline Demo Mode
  const setDemoRole = useCallback((nextRole: AppRole) => {
    if (isSupabaseConfigured) return;
    setProfile(DEMO_PROFILE_BY_ROLE[nextRole]);
  }, []);

  // Derive normalized role and department flags for UI capability checks
  const role: AppRole = profile?.role ?? 'Executive';
  const departmentId = profile?.department_id ?? null;

  const isSuperAdmin = role === 'Super Admin';
  const isExecutive = role === 'Executive';
  const isDepartmentAdmin = role === 'Department Admin';
  const isOrgWide = isSuperAdmin || isExecutive;

  // Coarse module-level permissions derived from the active role
  const canCreateProject =
    isSuperAdmin || isDepartmentAdmin || role === 'Project Manager';
  const canManageOwnership = canCreateProject;
  const canManageUsers = isSuperAdmin || isDepartmentAdmin;
  const canManageDepartments = isSuperAdmin;
  const canViewBudgets = isSuperAdmin || isExecutive || isDepartmentAdmin;
  const canProposeBudgets = isSuperAdmin || isDepartmentAdmin;
  const canApproveBudgets = isSuperAdmin;

  // Fine-grained project write permission: Super Admin always; Dept Admin/PM for own dept; Owner when assigned
  const canEditProject = useCallback(
    (
      project: Pick<Project, 'department_id' | 'owner_id'> & { owner_ids?: string[] }
    ): boolean => {
      if (isSuperAdmin) return true;
      if (isExecutive) return false;
      if (
        (isDepartmentAdmin || role === 'Project Manager') &&
        departmentId &&
        project.department_id === departmentId
      ) {
        return true;
      }
      if (isProjectAssignedToOwner(project, profile)) {
        return true;
      }
      return false;
    },
    [departmentId, isDepartmentAdmin, isExecutive, isSuperAdmin, profile, role]
  );

  // Project deletion permission: Super Admin anywhere, or Department Admin within their own department
  const canDeleteProject = useCallback(
    (project: Pick<Project, 'department_id'>): boolean => {
      if (isSuperAdmin) return true;
      if (isDepartmentAdmin && departmentId && project.department_id === departmentId) {
        return true;
      }
      return false;
    },
    [departmentId, isDepartmentAdmin, isSuperAdmin]
  );

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        role,
        departmentId,
        isSuperAdmin,
        isExecutive,
        isDepartmentAdmin,
        isOrgWide,
        canCreateProject,
        canManageOwnership,
        canManageUsers,
        canManageDepartments,
        canViewBudgets,
        canProposeBudgets,
        canApproveBudgets,
        canEditProject,
        canDeleteProject,
        loading,
        isDemoMode: !isSupabaseConfigured,
        signIn,
        signUp,
        signOut,
        setDemoUserById,
        setDemoRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// Convenience consumer hook enforcing AuthProvider ancestry
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
