// React Router primitives and AuthContext hook for route protection
import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { AppRole } from '../../types/portfolio';

// Optional role allow-list prop; omitting it requires only an authenticated (or demo) session
interface AuthGuardProps {
  allowedRoles?: AppRole[];
}

// Guard nested routes behind authentication loading state, login redirect, and RBAC checks
export const AuthGuard: React.FC<AuthGuardProps> = ({ allowedRoles }) => {
  const { session, loading, isDemoMode, role } = useAuth();

  // Show centered spinner while initial session and user profile are hydrating
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-4 border-gsl-700 border-t-transparent" />
          <p className="text-sm font-medium text-slate-600">Loading GSL Portfolio...</p>
        </div>
      </div>
    );
  }

  // Redirect unauthenticated visitors to the sign-in screen unless running in Demo Mode
  if (!isDemoMode && !session) {
    return <Navigate to="/login" replace />;
  }

  // Redirect authenticated users without a permitted role back to the main dashboard
  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to="/dashboard" replace />;
  }

  // Render matched child route when access checks succeed
  return <Outlet />;
};
