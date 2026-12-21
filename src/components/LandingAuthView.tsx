import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Mail,
  Menu,
  Moon,
  Phone,
  Sun,
  X,
} from 'lucide-react';
import type { UserRole } from '../types';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { useTheme } from '../hooks/useTheme';
import { PWAInstallButton } from './PWAInstallButton';
import { PortalLinksPanel } from './PortalLinksPanel';
import { ForgotPasswordView } from './ForgotPasswordView';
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
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const [portalMenuOpen, setPortalMenuOpen] = useState(false);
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
      <ForgotPasswordView
        onGoLanding={goLanding}
        onGoLogin={(role, email) => {
          if (email) {
            setIdentifier(email);
          }
          if (role === 'system_admin' || role === 'provincial_officer' || role === 'debs_officer') {
            openAdminLogin(role);
          } else {
            openSchoolLogin(role ?? '');
          }
        }}
      />
    );
  }

  // Clean, Airy Landing Page
  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Clean 3-Zone Header */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigateToSection('home')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left"
          >
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/edulincore_logs_094f07b9.png`}
              alt="Edulincore emblem"
              referrerPolicy="no-referrer"
              className="h-8 w-8 object-contain"
            />
            <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
              Edulincore
            </span>
          </button>

          {/* Zone 2: Concise Single-Line Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <button
              type="button"
              onClick={() => navigateToSection('home')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('about')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              About
            </button>
            <button
              type="button"
              onClick={() => setPortalMenuOpen(true)}
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Portals
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('contact')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Contact
            </button>
          </nav>

          {/* Zone 3: Theme Toggle & Primary Action */}
          <div className="hidden md:flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
              aria-label="Toggle light or dark mode"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => openSchoolLogin('')}
              className="min-h-[38px] px-4 rounded-lg bg-blue-900 hover:bg-blue-950 dark:bg-blue-700 dark:hover:bg-blue-600 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          </div>

          {/* Mobile Controls */}
          <div className="flex md:hidden items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Toggle light or dark mode"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile Navigation"
            className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-3 space-y-1"
          >
            <button
              type="button"
              onClick={() => navigateToSection('home')}
              className="w-full min-h-[44px] px-3 rounded-lg text-left text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('about')}
              className="w-full min-h-[44px] px-3 rounded-lg text-left text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900"
            >
              About
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setPortalMenuOpen(true);
              }}
              className="w-full min-h-[44px] px-3 rounded-lg text-left text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900"
            >
              Portals
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('contact')}
              className="w-full min-h-[44px] px-3 rounded-lg text-left text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900"
            >
              Contact
            </button>
            <div className="pt-2 mt-1 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
              <button
                type="button"
                onClick={() => openSchoolLogin('')}
                className="flex-1 min-h-[42px] px-4 rounded-lg bg-blue-900 hover:bg-blue-950 text-white text-sm font-semibold whitespace-nowrap"
              >
                School Login
              </button>
              <button
                type="button"
                onClick={() => openAdminLogin()}
                className="flex-1 min-h-[42px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-sm font-semibold whitespace-nowrap"
              >
                Admin Login
              </button>
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1">
        {/* Clean, Spacious Hero */}
        <section
          id="home"
          className="px-4 sm:px-8 pt-20 sm:pt-28 pb-16 sm:pb-24 bg-slate-50/60 dark:bg-slate-950"
        >
          <div className="max-w-4xl mx-auto text-center space-y-5">
            <div className="space-y-2">
              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-blue-900 dark:text-blue-300 [text-wrap:balance]">
                Edulincore Technologies
              </h1>
              <p className="text-xs sm:text-sm font-bold tracking-[0.2em] uppercase text-blue-600 dark:text-blue-400">
                INNOVATING YOUR DIGITAL FUTURE
              </p>
            </div>

            <div className="pt-2 space-y-2.5">
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white [text-wrap:balance]">
                Student Results Management System
              </h2>
              <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
                Make school management easy and keep student records organized with Edulincore.
              </p>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => openSchoolLogin('')}
                className="w-full sm:w-auto min-h-[46px] px-7 rounded-lg bg-blue-900 hover:bg-blue-950 dark:bg-blue-700 dark:hover:bg-blue-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <span>School Login</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => openAdminLogin()}
                className="w-full sm:w-auto min-h-[46px] px-7 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Admin Login</span>
              </button>
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setPortalMenuOpen(true)}
                className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-blue-800 dark:hover:text-blue-300 underline underline-offset-4 transition-colors"
              >
                <span>Open a direct role portal</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* Quiet 3-Column Overview (No Card Walls) */}
        <section
          id="about"
          className="px-4 sm:px-8 py-16 sm:py-20 border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/40"
        >
          <div className="max-w-5xl mx-auto space-y-12">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
              <div className="space-y-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  OBC & CBC Aligned
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Supports Outcome-Based grades (1–7 and 10–12 through 2028) side by side with Competence-Based Primary (1–6) and Secondary (Forms 1–6).
                </p>
              </div>

              <div className="space-y-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Dedicated Role Workspaces
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Tailored dashboards for teachers, learners, parents, school IT, headteachers, DEBS, and provincial education officers.
                </p>
              </div>

              <div className="space-y-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Built for Live School Terms
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Offline-ready gradebooks, automatic rankings and divisions, CSV onboarding, and verified backups with full audit history.
                </p>
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setAboutExpanded((v) => !v)}
                aria-expanded={aboutExpanded}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-900 dark:text-blue-400 hover:underline underline-offset-4"
              >
                <span>{aboutExpanded ? 'Hide institutional overview' : 'Read about our history & mission'}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${aboutExpanded ? 'rotate-180' : ''}`}
                />
              </button>

              {aboutExpanded && (
                <div className="mt-8 pt-8 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-10 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  <div className="space-y-3">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      Developed in 2023 for Zambian Schools
                    </h3>
                    <p>
                      Edulincore was created to replace error-prone manual broadsheets and fragmented term registers. It has been evaluated alongside teachers, school IT officers, and headteachers during live academic cycles.
                    </p>
                  </div>
                  <div className="space-y-3">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      Our Vision
                    </h3>
                    <p>
                      To provide every Primary, Secondary, Combined school, and district education office with accurate, timely, and trustworthy academic records across both OBC and CBC pathways.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Minimal Contact Band */}
        <section
          id="contact"
          className="px-4 sm:px-8 py-14 border-t border-slate-200/80 dark:border-slate-800/80"
        >
          <div className="max-w-5xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Need help onboarding your school?
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Reach our team for school setup, walkthroughs, or backup recovery support.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-6 text-sm font-medium shrink-0">
              <a
                href="tel:0977323918"
                className="inline-flex items-center gap-2 text-slate-800 dark:text-slate-200 hover:text-blue-800 dark:hover:text-blue-400 font-mono-num whitespace-nowrap"
              >
                <Phone className="w-4 h-4 text-slate-400" />
                <span>0977323918</span>
              </a>
              <a
                href="mailto:support@edulincore.com"
                className="inline-flex items-center gap-2 text-slate-800 dark:text-slate-200 hover:text-blue-800 dark:hover:text-blue-400 whitespace-nowrap"
              >
                <Mail className="w-4 h-4 text-slate-400" />
                <span>support@edulincore.com</span>
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200/80 dark:border-slate-800/80 py-6 px-4 sm:px-8 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>Edulincore © {new Date().getFullYear()}. All rights reserved.</p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setPortalMenuOpen(true)}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap"
            >
              Direct Portals
            </button>
            <PWAInstallButton compact />
          </div>
        </div>
      </footer>

      {/* On-Demand Direct Portal Links Modal */}
      <PortalLinksPanel
        isOpen={portalMenuOpen}
        onClose={() => setPortalMenuOpen(false)}
        onOpenPortal={openPortalEntry}
        onCopied={(msg) => notify(msg, 'success')}
      />
    </div>
  );
}
