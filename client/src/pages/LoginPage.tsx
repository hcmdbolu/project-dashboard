// Architectural split-panel authentication gateway for Supabase email/password sign-in and Executive self-registration
import React, { useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
} from 'lucide-react';
import { Navigate, useLocation } from 'react-router-dom';
import { GslLogo } from '../components/ui/GslLogo';
import { useAuth } from '../context/AuthContext';
import { GOVERNANCE_META } from '../lib/formatters';

const CAMPUSES_DISPLAY = ['Lekki', 'Anthony', 'Ikoyi', 'Anthos'] as const;

export const LoginPage: React.FC = () => {
  const { session, isDemoMode, signIn, signUp } = useAuth();
  const location = useLocation();
  const previewInDemo =
    isDemoMode && new URLSearchParams(location.search).get('preview') === '1';
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Skip login screen immediately in Demo Mode (unless ?preview=1) or when a valid Supabase session is active
  if ((isDemoMode && !previewInDemo) || session) {
    return <Navigate to="/dashboard" replace />;
  }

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
        setNotice('Account created with Executive (read-only) access. You can sign in now.');
        setMode('signin');
      }
    }
    setSubmitting(false);
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[#f6f7f6] lg:grid-cols-12">
      {/* Left Architectural Brand Panel (Desktop) */}
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-gsl-900 via-gsl-800 to-gsl-700 p-12 text-white lg:col-span-6 lg:flex lg:flex-col lg:justify-between xl:col-span-7">
        {/* Subtle geometric grid overlay & ambient glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-emerald-400/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-20 h-80 w-80 rounded-full bg-emerald-300/10 blur-3xl"
        />

        {/* Top Institution Lockup */}
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/10 p-1.5 ring-1 ring-white/20 backdrop-blur-sm">
            <GslLogo className="h-9 w-9" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight text-white">
              {GOVERNANCE_META.organization}
            </p>
            <p className="text-xs text-emerald-200/80">Executive Portfolio Dashboard</p>
          </div>
        </div>

        {/* Center Editorial Headline & Campus Strip */}
        <div className="relative z-10 max-w-lg space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/25 bg-white/10 px-3 py-1 text-[11px] font-medium text-emerald-100 backdrop-blur-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Enterprise Portfolio {GOVERNANCE_META.version}
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl font-bold leading-tight tracking-tight text-white xl:text-4xl">
              Clear oversight for every campus initiative and budget.
            </h1>
            <p className="text-sm leading-relaxed text-emerald-100/80">
              Track strategic projects, campus-level department ceilings, risks, and executive
              decisions in one unified workspace.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {CAMPUSES_DISPLAY.map((campus) => (
              <span
                key={campus}
                className="rounded-lg border border-white/15 bg-white/[0.07] px-2.5 py-1 text-[11px] font-medium text-emerald-100/90"
              >
                {campus}
              </span>
            ))}
          </div>
        </div>

        {/* Quiet Footer */}
        <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-5 text-xs text-emerald-100/65">
          <span>{GOVERNANCE_META.owner}</span>
          <span>{GOVERNANCE_META.version}</span>
        </div>
      </div>

      {/* Right Authentication Panel */}
      <div className="flex flex-col justify-center px-5 py-10 sm:px-10 lg:col-span-6 xl:col-span-5">
        <div className="animate-modal-in mx-auto w-full max-w-[420px]">
          {/* Mobile Brand Header */}
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gsl-800 p-1.5 shadow-sm">
              <GslLogo className="h-8 w-8" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900">
                Greensprings Portfolio
              </h1>
              <p className="text-xs text-slate-500">Enterprise Portfolio Management</p>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
            <div className="h-1.5 w-full bg-gradient-to-r from-gsl-800 via-gsl-600 to-emerald-500" />

            <div className="p-7 sm:p-8">
              <div className="mb-6">
                <h2 className="text-xl font-bold tracking-tight text-slate-900">
                  {mode === 'signin' ? 'Welcome back' : 'Create your account'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {mode === 'signin'
                    ? 'Sign in with your Greensprings credentials'
                    : 'New registrations start with Executive read-only access'}
                </p>
              </div>

              {/* Segmented Sign In / Register Switch */}
              <div className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100/90 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError(null);
                  }}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    mode === 'signin'
                      ? 'bg-white text-gsl-800 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                  }}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    mode === 'signup'
                      ? 'bg-white text-gsl-800 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {error && (
                <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {error}
                </div>
              )}

              {notice && (
                <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                  {notice}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'signup' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Full Name
                    </label>
                    <div className="relative mt-1.5">
                      <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Adaeze Okafor"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pl-9 pr-3 text-sm text-slate-900 transition focus:border-gsl-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-gsl-600/15"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    School Email
                  </label>
                  <div className="relative mt-1.5">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@greenspringsschool.com"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pl-9 pr-3 text-sm text-slate-900 transition focus:border-gsl-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-gsl-600/15"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Password
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pl-9 pr-10 text-sm text-slate-900 transition focus:border-gsl-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-gsl-600/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-slate-700"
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
                  className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gsl-700 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-gsl-800 focus:outline-none focus:ring-2 focus:ring-gsl-600/30 disabled:opacity-60"
                >
                  <span>
                    {submitting
                      ? 'Please wait...'
                      : mode === 'signin'
                        ? 'Sign In'
                        : 'Create Account'}
                  </span>
                  {!submitting && <ArrowRight className="h-4 w-4" />}
                </button>
              </form>
            </div>
          </div>

          <p className="mt-5 text-center text-[11px] text-slate-400">
            Need elevated permissions? Contact your Department Admin or Super Admin.
          </p>
        </div>
      </div>
    </div>
  );
};
