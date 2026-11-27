// Authentication gateway handling Supabase email/password sign-in and Executive self-registration
import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { GslLogo } from '../components/ui/GslLogo';
import { useAuth } from '../context/AuthContext';

// Render calm editorial login/signup form, redirecting authenticated or demo-mode sessions
export const LoginPage: React.FC = () => {
  const { session, isDemoMode, signIn, signUp } = useAuth();
  // Local toggle between Sign In and Create Account views
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Skip login screen immediately in Demo Mode or when a valid Supabase session is active
  if (isDemoMode || session) {
    return <Navigate to="/dashboard" replace />;
  }

  // Validate non-empty credentials and dispatch either Supabase password login or registration
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!email.trim() || !password.trim()) {
      setError('Enter both email and password.');
      return;
    }

    setSubmitting(true);

    if (mode === 'signin') {
      const res = await signIn(email.trim(), password);
      if (res.error) setError(res.error);
    } else {
      const res = await signUp(email.trim(), password, fullName.trim());
      if (res.error) {
        setError(res.error);
      } else {
        setNotice('Account created with Executive (read-only) access.');
        setMode('signin');
      }
    }
    setSubmitting(false);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f6f7f6] px-4 py-12">
      <div className="w-full max-w-[400px] overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
        <div className="h-1 w-full bg-gsl-700" />
        <div className="p-7">
          <div className="mb-6 flex items-center gap-3">
            <GslLogo className="h-10 w-10 shrink-0" />
            <div>
              <h1 className="text-base font-semibold tracking-tight text-slate-900">
                Greensprings Portfolio
              </h1>
              <p className="text-xs text-slate-500">
                {mode === 'signin'
                  ? 'Sign in to continue'
                  : 'Create an Executive account'}
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {notice && (
            <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Adaeze Okafor"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 transition focus:border-gsl-600 focus:outline-none focus:ring-2 focus:ring-gsl-600/15"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700">Email</label>
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@greenspringsschool.com"
                  className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm text-slate-900 transition focus:border-gsl-600 focus:outline-none focus:ring-2 focus:ring-gsl-600/15"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Password</label>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-9 text-sm text-slate-900 transition focus:border-gsl-600 focus:outline-none focus:ring-2 focus:ring-gsl-600/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-slate-700"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-gsl-700 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-gsl-800 disabled:opacity-60"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'signin'
                  ? 'Sign In'
                  : 'Create Account'}
            </button>
          </form>

          <div className="mt-5 border-t border-slate-100 pt-4 text-center">
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'signin' ? 'signup' : 'signin');
                setError(null);
              }}
              className="text-xs font-medium text-gsl-700 hover:underline"
            >
              {mode === 'signin'
                ? 'Register an account'
                : 'Back to sign in'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
