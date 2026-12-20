import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  History,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  Phone,
  Mail,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type { UserRole } from '../types';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { useTheme } from '../hooks/useTheme';
import { PWAInstallButton } from './PWAInstallButton';
import { PortalLinksPanel } from './PortalLinksPanel';
import {
  getPortalHashForRole,
  getPortalMetaByRole,
  parsePortalHash,
  setPortalHash,
  type PortalRouteMeta,
} from '../utils/portalRoutes';
import { verifyPasswordHash } from '../utils/passwordUtils';

type AuthScreen = 'landing' | 'school_login' | 'admin_login' | 'forgot_password';
type AdminRoleOption = 'system_admin' | 'provincial_officer' | 'debs_officer';

function GoogleIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.3a7.18 7.18 0 0 1 0-4.6V6.6H1.28a12 12 0 0 0 0 10.8l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.6l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
      />
    </svg>
  );
}

export function LandingAuthView() {
  const {
    db,
    loginByUserId,
    signInWithGoogle,
    signOutGoogle,
    cloudBusy,
    notify,
    sessionExpiredNotice,
    clearSessionExpiredNotice,
  } = useAppDatabase();
  const { theme, toggleTheme } = useTheme();

  const initialRoute = useMemo(
    () => (typeof window !== 'undefined' ? parsePortalHash(window.location.hash) : { screen: 'landing' as const, role: null }),
    []
  );

  const [screen, setScreen] = useState<AuthScreen>(initialRoute.screen);
  const [selectedRole, setSelectedRole] = useState<UserRole | ''>(
    initialRoute.screen === 'school_login' ? initialRoute.role : ''
  );
  const [adminRole, setAdminRole] = useState<AdminRoleOption>(
    initialRoute.screen === 'admin_login' ? initialRoute.role : 'system_admin'
  );
  const [schoolName, setSchoolName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const [contactExpanded, setContactExpanded] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Sync login view when URL hash changes (Back/Forward or opening a shared link)
  useEffect(() => {
    const handleHashChange = () => {
      const parsed = parsePortalHash(window.location.hash);
      setAuthError(null);
      setPassword('');
      setScreen(parsed.screen);
      if (parsed.screen === 'school_login') {
        setSelectedRole(parsed.role);
      } else if (parsed.screen === 'admin_login') {
        setAdminRole(parsed.role);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const openPortalEntry = (entry: PortalRouteMeta) => {
    setMobileMenuOpen(false);
    setAuthError(null);
    setPassword('');
    setPortalHash(`#/${entry.slug}`);
    if (entry.category === 'admin') {
      setAdminRole(entry.role as AdminRoleOption);
      setScreen('admin_login');
    } else {
      setSelectedRole(entry.role);
      setScreen('school_login');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openSchoolLogin = (role?: UserRole | '') => {
    setMobileMenuOpen(false);
    setAuthError(null);
    setPassword('');
    const nextRole = role ?? '';
    setSelectedRole(nextRole);
    setScreen('school_login');
    setPortalHash(nextRole ? getPortalHashForRole(nextRole) : '#/login');
  };

  const openAdminLogin = (role?: AdminRoleOption) => {
    setMobileMenuOpen(false);
    setAuthError(null);
    setPassword('');
    const nextRole = role ?? adminRole;
    setAdminRole(nextRole);
    setScreen('admin_login');
    setPortalHash(getPortalHashForRole(nextRole));
  };

  const goLanding = () => {
    setMobileMenuOpen(false);
    setAuthError(null);
    setPassword('');
    setScreen('landing');
    setPortalHash('#/');
  };

  const goForgotPassword = () => {
    setAuthError(null);
    setPassword('');
    setScreen('forgot_password');
    setPortalHash('#/forgot-password');
  };

  const navigateToSection = (sectionId: string) => {
    setMobileMenuOpen(false);
    if (sectionId === 'about') {
      setAboutExpanded(true);
    }
    if (sectionId === 'contact') {
      setContactExpanded(true);
    }
    if (screen !== 'landing') {
      setScreen('landing');
      setPortalHash('#/');
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 20);
    }
  };

  const handleSchoolSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const needle = identifier.trim().toLowerCase();
    if (!needle) {
      setAuthError('Please enter your email, phone number, or ID number.');
      return;
    }

    const matched = db.users.find((u) => {
      if (!u.active) return false;
      if (selectedRole && u.role !== selectedRole) return false;
      if (u.role === 'system_admin' || u.role === 'provincial_officer' || u.role === 'debs_officer') {
        return false;
      }
      const matchesIdentifier =
        u.email.toLowerCase() === needle ||
        (u.phoneNumber && u.phoneNumber.toLowerCase() === needle) ||
        (u.studentId && u.studentId.toLowerCase() === needle);
      if (!matchesIdentifier) return false;
      if (schoolName.trim() && u.schoolId) {
        const sch = db.schools.find((s) => s.id === u.schoolId);
        if (sch && !sch.name.toLowerCase().includes(schoolName.trim().toLowerCase())) {
          return false;
        }
      }
      return true;
    });

    if (!matched) {
      setAuthError('No matching institutional account found. Please verify your role, school name, and credentials.');
      notify('Account lookup did not match. Verify your details.', 'error');
      return;
    }

    if (matched.passwordHash && matched.passwordSalt) {
      if (!password) {
        setAuthError('Please enter your password.');
        return;
      }
      const ok = await verifyPasswordHash(password, matched.passwordSalt, matched.passwordHash);
      if (!ok) {
        setAuthError('Incorrect password for this account.');
        notify('Incorrect password. Please try again.', 'error');
        return;
      }
    }

    clearSessionExpiredNotice();
    loginByUserId(matched.id, { remember: rememberDevice });
  };

  const handleAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const needle = identifier.trim().toLowerCase();
    if (!needle) {
      setAuthError('Please enter your administrator email or phone number.');
      return;
    }

    const matched = db.users.find(
      (u) =>
        u.active &&
        u.role === adminRole &&
        (u.email.toLowerCase() === needle ||
          (u.phoneNumber && u.phoneNumber.toLowerCase() === needle))
    );

    if (!matched) {
      setAuthError('Invalid credentials for the selected administrative role.');
      notify('Administrative credentials did not match the selected role.', 'error');
      return;
    }

    if (matched.passwordHash && matched.passwordSalt) {
      if (!password) {
        setAuthError('Please enter your administrator password.');
        return;
      }
      const ok = await verifyPasswordHash(password, matched.passwordSalt, matched.passwordHash);
      if (!ok) {
        setAuthError('Incorrect password for this administrator account.');
        notify('Incorrect password. Please try again.', 'error');
        return;
      }
    }

    clearSessionExpiredNotice();
    loginByUserId(matched.id, { remember: rememberDevice });
  };

  const handleGooglePortalSignIn = async (scope: 'school' | 'admin') => {
    setAuthError(null);
    const googleUser = await signInWithGoogle({ remember: rememberDevice });
    if (!googleUser) return;

    if (!googleUser.email || !googleUser.emailVerified) {
      setAuthError('Please use a verified Google account.');
      await signOutGoogle({ silent: true });
      return;
    }

    const needle = googleUser.email.trim().toLowerCase();
    const matched = db.users.find((u) => {
      if (!u.active) return false;
      if (u.email.toLowerCase() !== needle) return false;
      if (scope === 'admin') {
        return u.role === adminRole;
      }
      if (u.role === 'system_admin' || u.role === 'provincial_officer' || u.role === 'debs_officer') {
        return false;
      }
      if (selectedRole && u.role !== selectedRole) {
        return false;
      }
      if (schoolName.trim() && u.schoolId) {
        const sch = db.schools.find((s) => s.id === u.schoolId);
        if (sch && !sch.name.toLowerCase().includes(schoolName.trim().toLowerCase())) {
          return false;
        }
      }
      return true;
    });

    if (!matched) {
      setAuthError(`No active account matches ${googleUser.email} for this portal.`);
      await signOutGoogle({ silent: true });
      return;
    }

    clearSessionExpiredNotice();
    loginByUserId(matched.id, { remember: rememberDevice });
  };

  if (screen === 'school_login') {
    const activeMeta = selectedRole ? getPortalMetaByRole(selectedRole) : null;
    const activeHeading = activeMeta ? activeMeta.label : 'School Login';

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
        <header className="bg-white/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={goLanding}
              className="flex items-center gap-2 shrink-0 text-left"
            >
              <img
                src={`${import.meta.env.BASE_URL}assets/aistudio/edulincore_logs_094f07b9.png`}
                alt="Edulincore"
                className="w-7 h-7 object-contain"
              />
              <span className="text-base font-extrabold tracking-tight text-blue-900 dark:text-blue-300">
                Edulincore
              </span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                aria-label="Toggle light or dark mode"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={goLanding}
                className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Home</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 flex flex-col justify-center items-center px-4 py-10">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-7 space-y-5">
            <h1 className="text-2xl font-bold text-center text-slate-900 dark:text-white">
              {activeHeading}
            </h1>

            {sessionExpiredNotice && (
              <div
                role="status"
                className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2"
              >
                <span>{sessionExpiredNotice}</span>
                <button
                  type="button"
                  onClick={clearSessionExpiredNotice}
                  className="text-amber-700 dark:text-amber-300 hover:opacity-75 shrink-0"
                  aria-label="Dismiss session notice"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <form onSubmit={handleSchoolSignIn} className="space-y-4">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Role
                <select
                  value={selectedRole}
                  onChange={(e) => {
                    const nextRole = e.target.value as UserRole | '';
                    setSelectedRole(nextRole);
                    setPortalHash(nextRole ? getPortalHashForRole(nextRole) : '#/login');
                  }}
                  className="mt-1.5 w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">-- Choose Role --</option>
                  <option value="headteacher">Headteacher</option>
                  <option value="school_it">School IT Officer</option>
                  <option value="teacher">Teacher</option>
                  <option value="student">Student</option>
                  <option value="parent">Parent / Guardian</option>
                </select>
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                School
                <input
                  type="text"
                  list="edulincore-schools-list"
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  autoComplete="organization"
                  className="mt-1.5 w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <datalist id="edulincore-schools-list">
                  {db.schools.map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Email, Phone, or ID
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoComplete="username"
                  className="mt-1.5 w-full min-h-[42px] px-3 rounded-lg border border-blue-200 dark:border-slate-700 bg-blue-50/50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Password
                <div className="relative mt-1.5">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    className="w-full min-h-[42px] pl-3 pr-10 rounded-lg border border-blue-200 dark:border-slate-700 bg-blue-50/50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <div className="flex items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="rounded border-slate-300 accent-blue-600"
                  />
                  Remember device
                </label>
                <button
                  type="button"
                  onClick={goForgotPassword}
                  className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
                >
                  Forgot password?
                </button>
              </div>

              {authError && (
                <p className="text-xs text-red-600 dark:text-red-400 font-medium">{authError}</p>
              )}

              <button
                type="submit"
                className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
              >
                Sign In
              </button>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200 dark:border-slate-700" />
                </div>
                <div className="relative flex justify-center text-[11px] uppercase tracking-wider">
                  <span className="bg-white dark:bg-slate-900 px-2 text-slate-400">or</span>
                </div>
              </div>

              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => void handleGooglePortalSignIn('school')}
                className="w-full min-h-[42px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
              >
                <GoogleIcon />
                <span>Continue with Google</span>
              </button>
            </form>
          </div>
        </main>

        <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-4 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          Edulincore © {new Date().getFullYear()}. All Rights Reserved. | Contact: 0977323918 |{' '}
          <button type="button" onClick={() => navigateToSection('contact')} className="text-blue-600 dark:text-blue-400 hover:underline">
            Contact Support
          </button>
        </footer>
      </div>
    );
  }

  if (screen === 'admin_login') {
    const activeAdminMeta = getPortalMetaByRole(adminRole);

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
        {/* Dark Admin Navbar */}
        <header className="bg-slate-950 text-white border-b border-slate-800 relative">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={goLanding}
              className="flex items-center gap-2 shrink-0 text-left"
            >
              <img
                src={`${import.meta.env.BASE_URL}assets/aistudio/edulincore_logs_094f07b9.png`}
                alt="Edulincore"
                className="w-7 h-7 object-contain"
              />
              <span className="text-base font-bold tracking-tight text-white">
                Edulincore
              </span>
            </button>

            <nav className="hidden md:flex items-center gap-5 text-sm text-slate-300">
              <button type="button" onClick={goLanding} className="hover:text-white">
                Home
              </button>
              <button type="button" onClick={() => navigateToSection('about')} className="hover:text-white">
                About
              </button>
              <button type="button" onClick={() => navigateToSection('contact')} className="hover:text-white">
                Contact
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white"
                aria-label="Toggle light or dark mode"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </nav>

            <div className="flex md:hidden items-center gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800"
                aria-label="Toggle light or dark mode"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800"
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={mobileMenuOpen}
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <nav
              aria-label="Mobile Admin Navigation"
              className="md:hidden border-t border-slate-800 bg-slate-950 px-4 py-3 space-y-1.5"
            >
              <button
                type="button"
                onClick={goLanding}
                className="w-full min-h-[40px] px-3 rounded-lg text-left text-sm font-medium text-slate-200 hover:bg-slate-900"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => navigateToSection('about')}
                className="w-full min-h-[40px] px-3 rounded-lg text-left text-sm font-medium text-slate-200 hover:bg-slate-900"
              >
                About
              </button>
              <button
                type="button"
                onClick={() => navigateToSection('contact')}
                className="w-full min-h-[40px] px-3 rounded-lg text-left text-sm font-medium text-slate-200 hover:bg-slate-900"
              >
                Contact
              </button>
            </nav>
          )}
        </header>

        <main className="flex-1 flex flex-col items-center justify-center px-4 py-10 space-y-5">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-7 space-y-5">
            <h1 className="text-2xl font-bold text-center text-slate-900 dark:text-white">
              {activeAdminMeta.label}
            </h1>

            {sessionExpiredNotice && (
              <div
                role="status"
                className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2"
              >
                <span>{sessionExpiredNotice}</span>
                <button
                  type="button"
                  onClick={clearSessionExpiredNotice}
                  className="text-amber-700 dark:text-amber-300 hover:opacity-75 shrink-0"
                  aria-label="Dismiss session notice"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <form onSubmit={handleAdminSignIn} className="space-y-4">
              <label className="block text-xs font-semibold text-blue-900 dark:text-blue-300">
                Role
                <select
                  value={adminRole}
                  onChange={(e) => {
                    const nextRole = e.target.value as AdminRoleOption;
                    setAdminRole(nextRole);
                    setPortalHash(getPortalHashForRole(nextRole));
                  }}
                  className="mt-1.5 w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="system_admin">System Admin</option>
                  <option value="provincial_officer">PEO</option>
                  <option value="debs_officer">DEBS</option>
                </select>
              </label>

              <label className="block text-xs font-semibold text-blue-900 dark:text-blue-300">
                Email or Phone
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoComplete="username"
                  className="mt-1.5 w-full min-h-[42px] px-3 rounded-lg border border-blue-200 dark:border-slate-700 bg-blue-50/50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>

              <label className="block text-xs font-semibold text-blue-900 dark:text-blue-300">
                Password
                <div className="relative mt-1.5">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    className="w-full min-h-[42px] pl-3 pr-10 rounded-lg border border-blue-200 dark:border-slate-700 bg-blue-50/50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <div className="flex items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="rounded border-slate-300 accent-blue-600"
                  />
                  Remember device
                </label>
                <button
                  type="button"
                  onClick={goForgotPassword}
                  className="text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Forgot password?
                </button>
              </div>

              {authError && (
                <p className="text-xs text-red-600 dark:text-red-400 font-medium">{authError}</p>
              )}

              <button
                type="submit"
                className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                Sign In
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200 dark:border-slate-700" />
                </div>
                <div className="relative flex justify-center text-[11px] uppercase tracking-wider">
                  <span className="bg-white dark:bg-slate-900 px-2 text-slate-400">or</span>
                </div>
              </div>

              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => void handleGooglePortalSignIn('admin')}
                className="w-full min-h-[42px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
              >
                <GoogleIcon />
                <span>Continue with Google</span>
              </button>
            </form>
          </div>

          <button
            type="button"
            onClick={() => openSchoolLogin('')}
            className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline"
          >
            School Login
          </button>
        </main>

        <footer className="border-t border-slate-200 dark:border-slate-800 py-4 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          Edulincore © {new Date().getFullYear()}. All Rights Reserved. | Contact: 0977323918 |{' '}
          <button type="button" onClick={() => navigateToSection('contact')} className="text-blue-600 hover:underline">
            Contact Support
          </button>
        </footer>
      </div>
    );
  }

  if (screen === 'forgot_password') {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
        <header className="bg-white/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={goLanding}
              className="flex items-center gap-2 shrink-0 text-left"
            >
              <img
                src={`${import.meta.env.BASE_URL}assets/aistudio/edulincore_logs_094f07b9.png`}
                alt="Edulincore"
                className="w-7 h-7 object-contain"
              />
              <span className="text-base font-extrabold tracking-tight text-blue-900 dark:text-blue-300">
                Edulincore
              </span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                aria-label="Toggle light or dark mode"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={goLanding}
                className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Home</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-10">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-7 space-y-5">
            <h1 className="text-xl font-bold text-center text-slate-900 dark:text-white">
              Reset Password
            </h1>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setResetSent(true);
                notify('Password reset request logged for verification.', 'success');
              }}
              className="space-y-4"
            >
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Email or Phone
                <input
                  type="text"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  autoComplete="email"
                  className="mt-1.5 w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>

              {resetSent && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-lg">
                  Reset request recorded. Contact your School IT Officer or Edulincore Support (0977323918) for immediate activation.
                </p>
              )}

              <button
                type="submit"
                className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
              >
                Send Reset Request
              </button>
            </form>

            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setResetSent(false);
                  openSchoolLogin('');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 underline underline-offset-2 hover:text-slate-900 dark:hover:text-white"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to School Login
              </button>
            </div>
          </div>
        </main>

        <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-4 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          Edulincore © {new Date().getFullYear()}. All Rights Reserved. | Contact: 0977323918
        </footer>
      </div>
    );
  }

  // Default Landing Page (Exact Original Edulincore Layout & Color Branding)
  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Clean White Header with Mobile Hamburger Menu */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-100 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <a href="#home" className="flex items-center gap-2.5 shrink-0">
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/edulincore_logs_094f07b9.png`}
              alt="Edulincore Emblem"
              className="h-9 w-9 object-contain"
            />
            <div className="leading-tight">
              <span className="block text-base font-extrabold tracking-tight text-blue-900 dark:text-blue-300">
                Edulincore
              </span>
              <span className="block text-[9px] font-semibold tracking-wider text-blue-600 dark:text-blue-400 uppercase">
                Innovating your digital future
              </span>
            </div>
          </a>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-700 dark:text-slate-200">
            <button type="button" onClick={() => navigateToSection('home')} className="hover:text-blue-700 dark:hover:text-blue-400">
              Home
            </button>
            <button type="button" onClick={() => navigateToSection('about')} className="hover:text-blue-700 dark:hover:text-blue-400">
              About
            </button>
            <button type="button" onClick={() => navigateToSection('contact')} className="hover:text-blue-700 dark:hover:text-blue-400">
              Contact
            </button>
            <div className="flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-slate-800">
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={toggleTheme}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                aria-label="Toggle light or dark mode"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </nav>

          {/* Mobile Controls & Hamburger Menu Button */}
          <div className="flex md:hidden items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              aria-label="Toggle light or dark mode"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Hamburger Dropdown Menu */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile Navigation"
            className="md:hidden border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 space-y-1.5 shadow-sm"
          >
            <button
              type="button"
              onClick={() => navigateToSection('home')}
              className="w-full min-h-[42px] px-3 rounded-xl text-left text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('about')}
              className="w-full min-h-[42px] px-3 rounded-xl text-left text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              About
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('contact')}
              className="w-full min-h-[42px] px-3 rounded-xl text-left text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Contact
            </button>
            <div className="pt-2 mt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <PWAInstallButton compact />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openSchoolLogin('')}
                  className="min-h-[36px] px-3 rounded-lg bg-blue-900 text-white text-xs font-semibold"
                >
                  School Login
                </button>
                <button
                  type="button"
                  onClick={() => openAdminLogin()}
                  className="min-h-[36px] px-3 rounded-lg border border-blue-900 dark:border-blue-400 text-blue-900 dark:text-blue-300 text-xs font-semibold"
                >
                  Admin
                </button>
              </div>
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1">
        {/* Clean Centered Hero Section */}
        <section
          id="home"
          className="bg-gradient-to-b from-slate-50/80 via-white to-slate-50/60 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 pt-12 sm:pt-16 pb-12 px-4 sm:px-6"
        >
          <div className="max-w-4xl mx-auto text-center space-y-5">
            <div className="space-y-2">
              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-blue-900 dark:text-blue-300">
                Edulincore Technologies
              </h1>
              <p className="text-xs sm:text-sm font-bold tracking-[0.2em] uppercase text-blue-600 dark:text-blue-400">
                INNOVATING YOUR DIGITAL FUTURE
              </p>
            </div>

            <div className="pt-2 space-y-2.5">
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                Student Results Management System
              </h2>
              <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
                Make school management easy and keep student records organized with Edulincore.
              </p>
            </div>

            <div className="pt-3 flex flex-wrap items-center justify-center gap-3.5">
              <button
                type="button"
                onClick={() => openSchoolLogin('')}
                className="min-h-[46px] px-7 rounded-lg bg-blue-900 hover:bg-blue-950 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-sm transition-colors"
              >
                School Login
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => openAdminLogin()}
                className="min-h-[46px] px-7 rounded-lg border border-blue-900 dark:border-blue-400 bg-white dark:bg-slate-900 text-blue-900 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                Admin Login
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="max-w-5xl mx-auto mt-9">
            <PortalLinksPanel
              onOpenPortal={openPortalEntry}
              onCopied={(msg) => notify(msg, 'success')}
            />
          </div>
        </section>

        {/* Collapsible About, Curriculum Alignment, History, Vision, Core Values & Contact Section */}
        <section id="about" className="py-10 px-4 sm:px-6 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="max-w-5xl mx-auto space-y-6">
            {/* Compact Expand / Collapse Bar */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
              <div className="space-y-0.5">
                <h2 className="text-sm sm:text-base font-extrabold text-blue-900 dark:text-blue-300">
                  About Edulincore · Vision, OBC & CBC Curriculum, History & Core Values
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Developed in 2023 · Evaluated & used by Zambian schools across Primary, Secondary & DEBS offices
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAboutExpanded((v) => !v)}
                aria-expanded={aboutExpanded}
                aria-label={aboutExpanded ? 'Hide institutional overview' : 'Expand institutional overview'}
                className="self-start sm:self-auto shrink-0 min-h-[36px] px-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <span className="font-mono-num text-base leading-none">{aboutExpanded ? '-' : '+'}</span>
                <span>{aboutExpanded ? 'Hide' : 'Expand'}</span>
              </button>
            </div>

            {aboutExpanded && (
              <div className="space-y-8">
                {/* Detailed About + Vision */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3.5 shadow-sm">
                <span className="inline-block px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[11px] font-bold uppercase tracking-wider text-blue-900 dark:text-blue-300">
                  About Edulincore Technologies
                </span>
                <h2 className="text-xl sm:text-2xl font-extrabold text-blue-900 dark:text-blue-300">
                  Aligned Strictly with the Zambian Dual-Curriculum Framework
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Edulincore Technologies is a dedicated Student Results Management System tailored for Zambian Primary, Secondary, and Combined schools, as well as District (DEBS) and Provincial education offices. It operates in full alignment with Zambia’s concurrent curricula: the <strong>Outcome-Based Curriculum (OBC)</strong> for <strong>Grades 1–7</strong> and <strong>Grades 10–12</strong> running through <strong>2028</strong>, alongside the new <strong>Competence-Based Curriculum (CBC)</strong> spanning <strong>Primary Grades 1–6</strong> and <strong>Secondary Forms 1–6</strong>.
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Developed in <strong>2023</strong>, Edulincore was created to eliminate manual broadsheet errors, end-of-term calculation bottlenecks, and fragmented paper registers. Since its initial rollout, the platform has been rigorously evaluated alongside teachers, school IT officers, and headteachers—and schools have continued using it in live academic cycles for continuous assessment, automated division and GPA computation, class rankings, and verified parent report slips.
                </p>
              </div>

              <div className="lg:col-span-5 rounded-2xl border border-blue-900/15 dark:border-blue-800/60 bg-blue-900 text-white p-6 flex flex-col justify-between space-y-5 shadow-sm">
                <div className="space-y-3">
                  <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
                    <Compass className="w-5 h-5 text-blue-100" />
                  </div>
                  <p className="text-[11px] font-bold uppercase tracking-widest text-blue-200">
                    Our Vision
                  </p>
                  <h3 className="text-lg sm:text-xl font-extrabold leading-snug text-white">
                    Empowering every Zambian school across OBC and CBC with trustworthy academic records.
                  </h3>
                  <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
                    To become Zambia’s trusted digital backbone for school results management—supporting both Outcome-Based and Competence-Based pathways while connecting teachers, learners, parents, school IT teams, and education boards with accurate, timely academic insight.
                  </p>
                </div>
                <div className="pt-3 border-t border-white/15 flex items-center justify-between text-xs text-blue-100">
                  <span className="font-semibold">Developed 2023</span>
                  <span className="font-mono-num">OBC (to 2028) & CBC (G1–6 · F1–6)</span>
                </div>
              </div>
            </div>

            {/* Zambian Curriculum Alignment Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-blue-900 dark:text-blue-300">
                    Strict Zambian Curriculum Alignment (OBC & CBC)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Built to run Zambia’s transition period seamlessly in one unified system
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[11px] font-bold font-mono-num text-blue-900 dark:text-blue-300 self-start sm:self-auto">
                  Dual-Track · Up to 2028 & Beyond
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-blue-900 dark:text-blue-300">
                      Outcome-Based Curriculum (OBC)
                    </span>
                    <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-[10px] font-bold font-mono-num text-amber-800 dark:text-amber-300">
                      Active Until 2028
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 font-mono-num">
                    Primary: Grades 1–7 · Secondary: Grades 10–12
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Supports remaining OBC cohorts through the 2028 phase-out with continuous assessment weighting, 1–9 secondary division scoring, broadsheets, and verified term report slips.
                  </p>
                </div>

                <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-blue-900 dark:text-blue-300">
                      Competence-Based Curriculum (CBC)
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold font-mono-num text-emerald-800 dark:text-emerald-300">
                      New National Standard
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 font-mono-num">
                    Primary: Grades 1–6 · Secondary: Forms 1–6
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Runs side by side with OBC for Zambia’s reformed six-year Primary (Grades 1–6) and six-year Secondary (Forms 1–6) structure, tracking formative competence assessments and learner progression.
                  </p>
                </div>
              </div>
            </div>

            {/* History Timeline */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-sm">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-300 flex items-center justify-center shrink-0">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-blue-900 dark:text-blue-300">
                    Our History & Institutional Journey
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    From 2023 engineering and school evaluation to concurrent OBC & CBC adoption
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-1.5">
                  <span className="inline-block text-[11px] font-bold font-mono-num text-blue-700 dark:text-blue-400">
                    2023 · DEVELOPMENT
                  </span>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Engineered for Zambian Schools
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Edulincore was developed in 2023 to give Zambian schools a fast, dependable results platform built around Ministry of Education continuous assessment and national grading standards.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-1.5">
                  <span className="inline-block text-[11px] font-bold font-mono-num text-blue-700 dark:text-blue-400">
                    FIELD EVALUATION
                  </span>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Evaluated by Schools & Educators
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Evaluated in live school terms alongside teachers, school IT officers, and headteachers—validating gradebook accuracy, CSV onboarding, report slip printing, and offline reliability.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-1.5">
                  <span className="inline-block text-[11px] font-bold font-mono-num text-blue-700 dark:text-blue-400">
                    LIVE ADOPTION · OBC & CBC
                  </span>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Supporting Transition Through 2028
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Schools have continued using Edulincore across active terms—seamlessly managing OBC cohorts (Grades 1–7 & 10–12 until 2028) alongside the new CBC structure (Grades 1–6 & Forms 1–6).
                  </p>
                </div>
              </div>
            </div>

            {/* Core Values */}
            <div className="space-y-4">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-blue-900 dark:text-blue-300">
                  Core Values
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  The principles guiding every update and school deployment
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 shadow-sm">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-300 flex items-center justify-center">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Integrity & Accuracy
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Every score, tied class rank, GPA, and division follows strict deterministic formulas with verified report outputs.
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 shadow-sm">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-300 flex items-center justify-center">
                    <Zap className="w-4 h-4" />
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Speed & Resilience
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Engineered to stay fast on standard school hardware and resilient when internet connectivity fluctuates.
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 shadow-sm">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-300 flex items-center justify-center">
                    <Users className="w-4 h-4" />
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Educator-First Simplicity
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Intuitive portals tailored to real roles—teachers, students, parents, IT officers, DEBS, and provincial leadership.
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 shadow-sm">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-300 flex items-center justify-center">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Accountability & Trust
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Role-based access, checksum-verified backups, and clear audit trails protect every institution’s records.
                  </p>
                </div>
              </div>
            </div>
              </div>
            )}

            {/* Collapsible Contact & Institutional Onboarding */}
            <div
              id="contact"
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4 space-y-4 shadow-sm"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h3 className="text-sm sm:text-base font-extrabold text-blue-900 dark:text-blue-300">
                    Support & Institutional Onboarding
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Direct school onboarding, evaluation walkthroughs & snapshot support
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setContactExpanded((v) => !v)}
                  aria-expanded={contactExpanded}
                  aria-label={contactExpanded ? 'Hide support contact details' : 'Expand support contact details'}
                  className="self-start sm:self-auto shrink-0 min-h-[36px] px-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <span className="font-mono-num text-base leading-none">{contactExpanded ? '-' : '+'}</span>
                  <span>{contactExpanded ? 'Hide' : 'Expand'}</span>
                </button>
              </div>

              {contactExpanded && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
                    Ready to onboard your school, schedule an evaluation walkthrough, or recover institutional backup snapshots? Reach our technical team directly.
                  </p>
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                    <p className="flex items-center gap-2 font-mono-num">
                      <Phone className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                      0977323918
                    </p>
                    <p className="flex items-center gap-2">
                      <Mail className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                      support@edulincore.com
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-5 px-4 sm:px-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>Edulincore © {new Date().getFullYear()}. All Rights Reserved.</p>
          <div className="flex items-center gap-4">
            <span>Contact: 0977323918</span>
            <span>support@edulincore.com</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
