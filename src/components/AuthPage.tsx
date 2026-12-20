import { useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldAlert, UserPlus } from 'lucide-react';
import { apiFetch, setSessionToken } from '../lib/api.ts';
import { signInWithGooglePopup } from '../lib/firebase.ts';
import { DEFAULT_DEPARTMENTS } from '../lib/constants.ts';
import type { PublicStats, UserProfile } from '../types.ts';

export type AuthMode =
  | 'login'
  | 'register'
  | 'admin-login'
  | 'admin-setup'
  | 'forgot'
  | 'accept-invite';

export function AuthPage({
  mode,
  stats,
  inviteTokenInitial,
  onChangeMode,
  onBackHome,
  onAuthenticated,
}: {
  mode: AuthMode;
  stats: PublicStats | null;
  inviteTokenInitial?: string;
  onChangeMode: (m: AuthMode) => void;
  onBackHome: () => void;
  onAuthenticated: (user: UserProfile, token: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const [regForm, setRegForm] = useState({
    role: 'student' as 'student' | 'staff',
    fullName: '',
    email: '',
    memberId: '',
    department: DEFAULT_DEPARTMENTS[0].name as string,
    phone: '',
    password: '',
    confirmPassword: '',
  });

  const [setupForm, setSetupForm] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
  });

  const [forgotEmail, setForgotEmail] = useState('');

  const [inviteForm, setInviteForm] = useState({
    token: inviteTokenInitial || '',
    memberId: '',
    password: '',
    confirmPassword: '',
  });

  const resetMessages = () => {
    setError(null);
    setInfo(null);
  };

  const handleLogin = async (e: FormEvent, portal: 'member' | 'admin') => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword, portal }),
      });
      setSessionToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async (portal: 'member' | 'admin') => {
    resetMessages();
    setLoading(true);
    try {
      const cred = await signInWithGooglePopup();
      const idToken = await cred.user.getIdToken();
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({ idToken, portal }),
      });
      setSessionToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or could not be verified.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (regForm.password !== regForm.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          role: regForm.role,
          fullName: regForm.fullName,
          email: regForm.email,
          memberId: regForm.memberId,
          department: regForm.department,
          phone: regForm.phone,
          password: regForm.password,
        }),
      });
      setSessionToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSetupAdmin = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (setupForm.password !== setupForm.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/setup-admin', {
        method: 'POST',
        body: JSON.stringify({
          fullName: setupForm.fullName,
          email: setupForm.email,
          password: setupForm.password,
        }),
      });
      setSessionToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Administrator setup failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail }),
      });
      setInfo(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptInvite = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (inviteForm.password !== inviteForm.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/accept-invite', {
        method: 'POST',
        body: JSON.stringify({
          token: inviteForm.token,
          memberId: inviteForm.memberId,
          password: inviteForm.password,
        }),
      });
      setSessionToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invitation acceptance failed.');
    } finally {
      setLoading(false);
    }
  };

  const isAdminScreen = mode === 'admin-login' || mode === 'admin-setup' || mode === 'accept-invite';

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex flex-col">
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 flex items-center justify-between">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#101B35] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to CampusFix
        </button>
        <span className="text-lg font-bold tracking-tight text-[#101B35]">CampusFix</span>
      </div>

      <div className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-5xl grid lg:grid-cols-12 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          {/* Left Navy brand panel */}
          <div className="lg:col-span-5 bg-[#101B35] text-white p-8 sm:p-10 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-[#00D9FF] mb-3">
                {isAdminScreen ? 'Protected Administration Access' : 'Student & Staff Portal'}
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold leading-tight tracking-tight">
                {mode === 'login' && 'Sign in to track and submit campus complaints'}
                {mode === 'register' && 'Create your CampusFix account'}
                {mode === 'admin-login' && 'Administrator Sign In'}
                {mode === 'admin-setup' && 'Initialize Primary Administrator'}
                {mode === 'forgot' && 'Password Recovery'}
                {mode === 'accept-invite' && 'Accept Administrator Invitation'}
              </h1>
              <p className="mt-4 text-sm text-slate-300 leading-relaxed">
                {isAdminScreen
                  ? 'Administrator access is strictly restricted. Public admin registration is disabled, and all security events are audited.'
                  : 'Accounts are protected with scrypt password hashing, 5-attempt lockout protection, and strict role-based data isolation.'}
              </p>
            </div>

            <div className="mt-10 pt-6 border-t border-white/10 space-y-2 text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#00D9FF]" />
                <span>5 failed login attempts trigger a 15-minute lockout</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#00D9FF]" />
                <span>No plain-text credentials stored or exposed</span>
              </div>
            </div>
          </div>

          {/* Right Form panel */}
          <div className="lg:col-span-7 p-6 sm:p-10">
            {/* Switch tabs for Member flows */}
            {!isAdminScreen && mode !== 'forgot' && (
              <div className="flex items-center gap-1 p-1 bg-[#F4F7FB] rounded-lg mb-6 w-fit">
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    onChangeMode('login');
                  }}
                  className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-white text-[#101B35] shadow-sm'
                      : 'text-slate-600 hover:text-[#101B35]'
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    onChangeMode('register');
                  }}
                  className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-white text-[#101B35] shadow-sm'
                      : 'text-slate-600 hover:text-[#101B35]'
                  }`}
                >
                  Create Account
                </button>
              </div>
            )}

            {error && (
              <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                {error}
              </div>
            )}
            {info && (
              <div className="mb-5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
                {info}
              </div>
            )}

            {/* LOGIN FORM */}
            {mode === 'login' && (
              <form onSubmit={(e) => handleLogin(e, 'member')} className="space-y-4">
                <div>
                  <label htmlFor="login-email" className="block text-xs font-semibold text-[#101B35] mb-1.5">
                    College Email
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="student@college.edu"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-password" className="block text-xs font-semibold text-[#101B35]">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        resetMessages();
                        onChangeMode('forgot');
                      }}
                      className="text-xs font-medium text-[#0099B8] hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <input
                    id="login-password"
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-lg bg-[#101B35] text-white text-sm font-semibold hover:bg-[#17274A] disabled:opacity-60 transition-colors"
                >
                  {loading ? 'Signing in...' : 'Sign In'}
                </button>

                <div className="relative py-2">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200" />
                  </div>
                  <div className="relative flex justify-center text-xs text-slate-500">
                    <span className="bg-white px-3">or continue with</span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleGoogleSignIn('member')}
                  className="w-full py-2.5 rounded-lg border border-slate-300 bg-white text-[#101B35] text-sm font-semibold hover:bg-slate-50 disabled:opacity-60 transition-colors"
                >
                  Continue with Google
                </button>

                <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>Campus Administrator?</span>
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      onChangeMode('admin-login');
                    }}
                    className="font-semibold text-[#101B35] hover:text-[#0099B8]"
                  >
                    Open Admin Login
                  </button>
                </div>
              </form>
            )}

            {/* REGISTRATION FORM */}
            {mode === 'register' && (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[#101B35] mr-1">Account role:</span>
                  <button
                    type="button"
                    onClick={() => setRegForm((p) => ({ ...p, role: 'student' }))}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                      regForm.role === 'student'
                        ? 'bg-[#101B35] text-white border-[#101B35]'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Student
                  </button>
                  <button
                    type="button"
                    disabled={stats !== null && !stats.staffRegistrationEnabled}
                    onClick={() => setRegForm((p) => ({ ...p, role: 'staff' }))}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                      regForm.role === 'staff'
                        ? 'bg-[#101B35] text-white border-[#101B35]'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Staff
                  </button>
                </div>
                {stats && !stats.staffRegistrationEnabled && (
                  <p className="text-xs text-amber-700">
                    Staff self-registration is currently disabled by administration.
                  </p>
                )}

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-semibold text-[#101B35] mb-1">
                      Full Name
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      value={regForm.fullName}
                      onChange={(e) => setRegForm((p) => ({ ...p, fullName: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-id" className="block text-xs font-semibold text-[#101B35] mb-1">
                      {regForm.role === 'staff' ? 'Staff ID' : 'Student ID'}
                    </label>
                    <input
                      id="reg-id"
                      type="text"
                      required
                      placeholder={regForm.role === 'staff' ? 'STF-2026-01' : 'STU-2026-01'}
                      value={regForm.memberId}
                      onChange={(e) => setRegForm((p) => ({ ...p, memberId: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-email" className="block text-xs font-semibold text-[#101B35] mb-1">
                      College Email
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={regForm.email}
                      onChange={(e) => setRegForm((p) => ({ ...p, email: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-phone" className="block text-xs font-semibold text-[#101B35] mb-1">
                      Phone Number (Optional)
                    </label>
                    <input
                      id="reg-phone"
                      type="tel"
                      value={regForm.phone}
                      onChange={(e) => setRegForm((p) => ({ ...p, phone: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-dept" className="block text-xs font-semibold text-[#101B35] mb-1">
                    Department
                  </label>
                  <select
                    id="reg-dept"
                    value={regForm.department}
                    onChange={(e) => setRegForm((p) => ({ ...p, department: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:border-[#0099B8] focus:outline-none"
                  >
                    {DEFAULT_DEPARTMENTS.map((d) => (
                      <option key={d.code} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-pw" className="block text-xs font-semibold text-[#101B35] mb-1">
                      Password (8+ chars)
                    </label>
                    <input
                      id="reg-pw"
                      type="password"
                      required
                      minLength={8}
                      value={regForm.password}
                      onChange={(e) => setRegForm((p) => ({ ...p, password: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-pw2" className="block text-xs font-semibold text-[#101B35] mb-1">
                      Confirm Password
                    </label>
                    <input
                      id="reg-pw2"
                      type="password"
                      required
                      minLength={8}
                      value={regForm.confirmPassword}
                      onChange={(e) => setRegForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#101B35] text-white text-sm font-semibold hover:bg-[#17274A] disabled:opacity-60 transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  {loading ? 'Creating account...' : 'Create Account'}
                </button>
              </form>
            )}

            {/* ADMIN LOGIN */}
            {mode === 'admin-login' && (
              <form onSubmit={(e) => handleLogin(e, 'admin')} className="space-y-4">
                <div>
                  <label htmlFor="adm-email" className="block text-xs font-semibold text-[#101B35] mb-1.5">
                    Administrator Email
                  </label>
                  <input
                    id="adm-email"
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="admin@college.edu"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="adm-pw" className="block text-xs font-semibold text-[#101B35] mb-1.5">
                    Password
                  </label>
                  <input
                    id="adm-pw"
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter administrator password"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-lg bg-[#101B35] text-white text-sm font-semibold hover:bg-[#17274A] disabled:opacity-60 transition-colors"
                >
                  {loading ? 'Verifying...' : 'Sign In as Administrator'}
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleGoogleSignIn('admin')}
                  className="w-full py-2.5 rounded-lg border border-slate-300 bg-white text-[#101B35] text-sm font-semibold hover:bg-slate-50 disabled:opacity-60 transition-colors"
                >
                  Admin Google Sign-In
                </button>

                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      onChangeMode('accept-invite');
                    }}
                    className="font-medium text-[#0099B8] hover:underline"
                  >
                    Have an Admin invite token?
                  </button>
                  {stats && !stats.hasAdminAccount && (
                    <button
                      type="button"
                      onClick={() => {
                        resetMessages();
                        onChangeMode('admin-setup');
                      }}
                      className="font-semibold text-[#101B35] hover:underline"
                    >
                      First-time Admin Setup
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      onChangeMode('login');
                    }}
                    className="text-slate-500 hover:text-[#101B35]"
                  >
                    Student / Staff Login
                  </button>
                </div>
              </form>
            )}

            {/* ONE-TIME ADMIN SETUP */}
            {mode === 'admin-setup' && (
              <form onSubmit={handleSetupAdmin} className="space-y-4">
                <p className="text-xs text-slate-600 leading-relaxed">
                  No administrator account exists yet. Create the primary administrator account now;
                  once completed, this setup screen locks automatically.
                </p>
                <div>
                  <label htmlFor="setup-name" className="block text-xs font-semibold text-[#101B35] mb-1">
                    Full Name
                  </label>
                  <input
                    id="setup-name"
                    type="text"
                    required
                    value={setupForm.fullName}
                    onChange={(e) => setSetupForm((p) => ({ ...p, fullName: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="setup-email" className="block text-xs font-semibold text-[#101B35] mb-1">
                    Administrator Email
                  </label>
                  <input
                    id="setup-email"
                    type="email"
                    required
                    value={setupForm.email}
                    onChange={(e) => setSetupForm((p) => ({ ...p, email: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="setup-pw" className="block text-xs font-semibold text-[#101B35] mb-1">
                      Password (8+ chars)
                    </label>
                    <input
                      id="setup-pw"
                      type="password"
                      required
                      minLength={8}
                      value={setupForm.password}
                      onChange={(e) => setSetupForm((p) => ({ ...p, password: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="setup-pw2" className="block text-xs font-semibold text-[#101B35] mb-1">
                      Confirm Password
                    </label>
                    <input
                      id="setup-pw2"
                      type="password"
                      required
                      minLength={8}
                      value={setupForm.confirmPassword}
                      onChange={(e) => setSetupForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-lg bg-[#101B35] text-white text-sm font-semibold hover:bg-[#17274A] disabled:opacity-60"
                >
                  {loading ? 'Initializing...' : 'Initialize Primary Admin'}
                </button>
              </form>
            )}

            {/* ACCEPT ADMIN INVITE */}
            {mode === 'accept-invite' && (
              <form onSubmit={handleAcceptInvite} className="space-y-4">
                <div>
                  <label htmlFor="inv-token" className="block text-xs font-semibold text-[#101B35] mb-1">
                    Invitation Token
                  </label>
                  <input
                    id="inv-token"
                    type="text"
                    required
                    value={inviteForm.token}
                    onChange={(e) => setInviteForm((p) => ({ ...p, token: e.target.value }))}
                    placeholder="Paste secure invitation token"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono focus:border-[#0099B8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="inv-id" className="block text-xs font-semibold text-[#101B35] mb-1">
                    Admin ID (Optional)
                  </label>
                  <input
                    id="inv-id"
                    type="text"
                    value={inviteForm.memberId}
                    onChange={(e) => setInviteForm((p) => ({ ...p, memberId: e.target.value }))}
                    placeholder="ADM-002"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="inv-pw" className="block text-xs font-semibold text-[#101B35] mb-1">
                      Set Password (8+ chars)
                    </label>
                    <input
                      id="inv-pw"
                      type="password"
                      required
                      minLength={8}
                      value={inviteForm.password}
                      onChange={(e) => setInviteForm((p) => ({ ...p, password: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="inv-pw2" className="block text-xs font-semibold text-[#101B35] mb-1">
                      Confirm Password
                    </label>
                    <input
                      id="inv-pw2"
                      type="password"
                      required
                      minLength={8}
                      value={inviteForm.confirmPassword}
                      onChange={(e) => setInviteForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-lg bg-[#101B35] text-white text-sm font-semibold hover:bg-[#17274A] disabled:opacity-60"
                >
                  {loading ? 'Activating...' : 'Activate Administrator Account'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    onChangeMode('admin-login');
                  }}
                  className="text-xs font-medium text-slate-600 hover:text-[#101B35]"
                >
                  Back to Admin Login
                </button>
              </form>
            )}

            {/* FORGOT PASSWORD */}
            {mode === 'forgot' && (
              <form onSubmit={handleForgot} className="space-y-4">
                <div className="flex items-center gap-2 text-xs text-slate-600 mb-1">
                  <KeyRound className="w-4 h-4 text-[#0099B8]" />
                  <span>For your security, responses never disclose whether an email exists.</span>
                </div>
                <div>
                  <label htmlFor="fg-email" className="block text-xs font-semibold text-[#101B35] mb-1.5">
                    Registered Email Address
                  </label>
                  <input
                    id="fg-email"
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="name@college.edu"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-lg bg-[#101B35] text-white text-sm font-semibold hover:bg-[#17274A] disabled:opacity-60"
                >
                  {loading ? 'Submitting...' : 'Request Recovery'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    onChangeMode('login');
                  }}
                  className="text-xs font-medium text-[#0099B8] hover:underline"
                >
                  Return to Sign In
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
