import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  History,
  Menu,
  Moon,
  Pause,
  Play,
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
import {
  formatEventDateRange,
  getDailyZambianCalendarHighlight,
  type ZambianCalendarEvent,
  type ZambianTermScope,
} from '../utils/zambianCalendar';
import { PWAInstallButton } from './PWAInstallButton';
import { CloudSyncCard } from './CloudSyncCard';

type AuthScreen = 'landing' | 'school_login' | 'admin_login' | 'forgot_password';
type AdminRoleOption = 'system_admin' | 'provincial_officer' | 'debs_officer';

export function LandingAuthView() {
  const { db, loginByUserId, notify } = useAppDatabase();
  const { theme, toggleTheme } = useTheme();

  const [screen, setScreen] = useState<AuthScreen>('landing');
  const [selectedRole, setSelectedRole] = useState<UserRole | ''>('');
  const [adminRole, setAdminRole] = useState<AdminRoleOption>('system_admin');
  const [schoolName, setSchoolName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [calendarFilter, setCalendarFilter] = useState<'upcoming' | ZambianTermScope | 'public_holidays'>('upcoming');
  const [eventsExpanded, setEventsExpanded] = useState(true);
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const [contactExpanded, setContactExpanded] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [eventsTickerPaused, setEventsTickerPaused] = useState(false);
  const [eventsHoverPaused, setEventsHoverPaused] = useState(false);
  const [isDraggingEvents, setIsDraggingEvents] = useState(false);

  const eventsScrollRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef({ active: false, startX: 0, startScrollLeft: 0 });
  const subpixelScrollRef = useRef(0);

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
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 20);
    }
  };

  const handleSchoolSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const needle = identifier.trim().toLowerCase();
    const matched = db.users.find((u) => {
      if (!u.active) return false;
      if (selectedRole && u.role !== selectedRole) return false;
      const matchesIdentifier =
        !needle ||
        u.email.toLowerCase() === needle ||
        (u.phoneNumber && u.phoneNumber.toLowerCase() === needle) ||
        u.fullName.toLowerCase().includes(needle);
      if (!matchesIdentifier) return false;
      if (schoolName.trim() && u.schoolId) {
        const sch = db.schools.find((s) => s.id === u.schoolId);
        if (sch && !sch.name.toLowerCase().includes(schoolName.trim().toLowerCase())) {
          return false;
        }
      }
      return true;
    });

    if (matched) {
      loginByUserId(matched.id);
      return;
    }

    if (selectedRole) {
      const roleMatch = db.users.find((u) => u.role === selectedRole && u.active);
      if (roleMatch && !needle) {
        loginByUserId(roleMatch.id);
        return;
      }
    }

    setAuthError('No matching institutional account found. Please verify your role, school name, and credentials.');
    notify('Account lookup did not match. Verify your details.', 'error');
  };

  const handleAdminSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const needle = identifier.trim().toLowerCase();
    const matched = db.users.find(
      (u) =>
        u.active &&
        u.role === adminRole &&
        (!needle ||
          u.email.toLowerCase() === needle ||
          (u.phoneNumber && u.phoneNumber.toLowerCase() === needle) ||
          u.fullName.toLowerCase().includes(needle))
    );

    if (matched) {
      loginByUserId(matched.id);
      return;
    }

    setAuthError('Invalid credentials for the selected administrative role.');
    notify('Administrative credentials did not match the selected role.', 'error');
  };

  const dailyCalendar = useMemo(
    () => getDailyZambianCalendarHighlight(new Date(), db.calendar),
    [db.calendar]
  );

  const visibleCalendarEvents = useMemo<ZambianCalendarEvent[]>(() => {
    switch (calendarFilter) {
      case 'Term 1':
      case 'Term 2':
      case 'Term 3':
        return dailyCalendar.allEvents.filter((ev) => ev.term === calendarFilter);
      case 'public_holidays':
        return dailyCalendar.allEvents.filter((ev) => ev.category === 'Public Holiday');
      case 'upcoming':
      default:
        return dailyCalendar.upcomingEvents;
    }
  }, [calendarFilter, dailyCalendar]);

  useEffect(() => {
    const el = eventsScrollRef.current;
    if (el) {
      el.scrollLeft = 0;
      subpixelScrollRef.current = 0;
    }
  }, [calendarFilter]);

  useEffect(() => {
    if (!eventsExpanded) return;
    if (visibleCalendarEvents.length <= 1) return;
    if (eventsTickerPaused || eventsHoverPaused || isDraggingEvents) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    let frameId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const el = eventsScrollRef.current;
      const dt = Math.min(64, now - lastTime);
      lastTime = now;

      if (el) {
        const halfWidth = el.scrollWidth / 2;
        if (halfWidth > 0) {
          subpixelScrollRef.current += dt * 0.045;
          if (subpixelScrollRef.current >= 1) {
            const px = Math.floor(subpixelScrollRef.current);
            subpixelScrollRef.current -= px;
            el.scrollLeft += px;
            if (el.scrollLeft >= halfWidth) {
              el.scrollLeft -= halfWidth;
            }
          }
        }
      }
      frameId = window.requestAnimationFrame(step);
    };

    frameId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frameId);
  }, [eventsExpanded, visibleCalendarEvents.length, eventsTickerPaused, eventsHoverPaused, isDraggingEvents]);

  const slideEventsBy = (direction: -1 | 1) => {
    const el = eventsScrollRef.current;
    if (!el) return;
    const halfWidth = el.scrollWidth / 2;
    const stepPx = 314;

    if (direction === -1 && el.scrollLeft < stepPx && halfWidth > 0) {
      el.scrollLeft += halfWidth;
    } else if (direction === 1 && halfWidth > 0 && el.scrollLeft + stepPx >= halfWidth * 1.5) {
      el.scrollLeft -= halfWidth;
    }
    el.scrollBy({ left: direction * stepPx, behavior: 'smooth' });
  };

  const handleEventsScrollWrap = () => {
    const el = eventsScrollRef.current;
    if (!el || visibleCalendarEvents.length <= 1 || isDraggingEvents) return;
    const halfWidth = el.scrollWidth / 2;
    if (halfWidth <= 0) return;
    if (el.scrollLeft >= halfWidth) {
      el.scrollLeft -= halfWidth;
    }
  };

  const handleEventsPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    const el = eventsScrollRef.current;
    if (!el) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
    };
    setIsDraggingEvents(true);
    el.setPointerCapture(e.pointerId);
  };

  const handleEventsPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const el = eventsScrollRef.current;
    if (!el) return;
    const dx = e.clientX - dragStateRef.current.startX;
    let nextScroll = dragStateRef.current.startScrollLeft - dx;
    const halfWidth = el.scrollWidth / 2;
    if (halfWidth > 0) {
      if (nextScroll < 0) {
        nextScroll += halfWidth;
        dragStateRef.current.startX = e.clientX;
        dragStateRef.current.startScrollLeft = nextScroll;
      } else if (nextScroll >= halfWidth) {
        nextScroll -= halfWidth;
        dragStateRef.current.startX = e.clientX;
        dragStateRef.current.startScrollLeft = nextScroll;
      }
    }
    el.scrollLeft = nextScroll;
  };

  const endEventsDrag = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDraggingEvents(false);
    if (e && eventsScrollRef.current?.hasPointerCapture(e.pointerId)) {
      eventsScrollRef.current.releasePointerCapture(e.pointerId);
    }
  };

  if (screen === 'school_login') {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-center items-center px-4 py-10">
        <div className="w-full max-w-md space-y-6">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-7 space-y-5">
            <div className="text-center space-y-1">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                School Portal Login
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sign in to your institutional account
              </p>
            </div>

            <form onSubmit={handleSchoolSignIn} className="space-y-4">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Select Role
                <select
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value as UserRole | '')}
                  className="mt-1.5 w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">-- Choose Role --</option>
                  <option value="school_it">School IT Officer</option>
                  <option value="teacher">Teacher (Primary & Secondary)</option>
                  <option value="student">Student</option>
                  <option value="parent">Parent / Guardian</option>
                </select>
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                School Name
                <input
                  type="text"
                  list="edulincore-schools-list"
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  placeholder="Enter exact school name"
                  className="mt-1.5 w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <datalist id="edulincore-schools-list">
                  {db.schools.map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Email, Phone, or ID Number
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. teacher@mansabasic.edu.zm or 0977323918"
                  className="mt-1.5 w-full min-h-[42px] px-3 rounded-lg border border-blue-200 dark:border-slate-700 bg-blue-50/50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Password
                  <div className="relative mt-1.5">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••"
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
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Students can leave password blank if not required.
                </p>
              </div>

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setScreen('forgot_password');
                  }}
                  className="text-blue-600 dark:text-blue-400 font-medium underline underline-offset-2 hover:text-blue-700"
                >
                  Forgot Password?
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
            </form>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
              <CloudSyncCard />
            </div>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setScreen('landing');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 underline underline-offset-2 hover:text-slate-900 dark:hover:text-white"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Return to Home
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (screen === 'admin_login') {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
        {/* Dark Admin Navbar matching original design */}
        <header className="bg-slate-950 text-white border-b border-slate-800 relative">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setScreen('landing');
              }}
              className="text-base font-bold tracking-tight text-white"
            >
              Edulincore
            </button>

            <nav className="hidden md:flex items-center gap-5 text-sm text-slate-300">
              <button type="button" onClick={() => setScreen('landing')} className="hover:text-white">
                Home
              </button>
              <button type="button" onClick={() => navigateToSection('about')} className="hover:text-white">
                About
              </button>
              <button type="button" onClick={() => navigateToSection('contact')} className="hover:text-white">
                Contact
              </button>
            </nav>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>

          {mobileMenuOpen && (
            <nav
              aria-label="Mobile Admin Navigation"
              className="md:hidden border-t border-slate-800 bg-slate-950 px-4 py-3 space-y-1.5"
            >
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setScreen('landing');
                }}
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

        <main className="flex-1 flex flex-col items-center justify-center px-4 py-10 space-y-6">
          <div className="text-center space-y-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              System Administration
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Sign in with your administrative credentials.
            </p>
          </div>

          <form
            onSubmit={handleAdminSignIn}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-6 space-y-4"
          >
            <label className="block text-xs font-semibold text-blue-900 dark:text-blue-300">
              Role
              <select
                value={adminRole}
                onChange={(e) => setAdminRole(e.target.value as AdminRoleOption)}
                className="mt-1.5 w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="system_admin">System Admin</option>
                <option value="provincial_officer">PEO</option>
                <option value="debs_officer">DEBS</option>
              </select>
            </label>

            <label className="block text-xs font-semibold text-blue-900 dark:text-blue-300">
              Administrator Email or Phone
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="admin@edulincore.com or 0977323918"
                className="mt-1.5 w-full min-h-[42px] px-3 rounded-lg border border-blue-200 dark:border-slate-700 bg-blue-50/50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            <label className="block text-xs font-semibold text-blue-900 dark:text-blue-300">
              Password
              <div className="relative mt-1.5">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••"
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

            <div className="flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberDevice}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                  className="rounded border-slate-300 accent-blue-600"
                />
                Remember this device
              </label>
              <button
                type="button"
                onClick={() => setScreen('forgot_password')}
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
              Sign In as Admin
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            <CloudSyncCard />
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400">
            Looking for school logins?{' '}
            <button
              type="button"
              onClick={() => {
                setAuthError(null);
                setScreen('school_login');
              }}
              className="text-blue-600 dark:text-blue-400 font-semibold hover:underline"
            >
              Switch to School Portal
            </button>
          </p>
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
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-7 space-y-5">
          <div className="text-center space-y-1">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">Reset Account Password</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Enter your registered institutional email or phone to request a reset code from your School IT Officer.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setResetSent(true);
              notify('Password reset request logged for verification.', 'success');
            }}
            className="space-y-4"
          >
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Registered Email or Phone
              <input
                type="text"
                required
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="e.g. teacher@mansabasic.edu.zm"
                className="mt-1.5 w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>

            {resetSent && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-lg">
                Reset request recorded. Contact your School IT Officer or Edulincore Support (0977323918) for immediate activation.
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
            >
              Send Reset Request
            </button>
          </form>

          <div className="text-center">
            <button
              type="button"
              onClick={() => {
                setResetSent(false);
                setScreen('school_login');
              }}
              className="text-xs text-slate-600 dark:text-slate-400 underline underline-offset-2"
            >
              ← Back to School Login
            </button>
          </div>
        </div>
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
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAuthError(null);
                    setScreen('school_login');
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-blue-900 text-white text-xs font-semibold"
                >
                  School Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAuthError(null);
                    setScreen('admin_login');
                  }}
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
        {/* Centered Hero Section Matching Screenshot 3 */}
        <section
          id="home"
          className="bg-gradient-to-b from-slate-50/80 via-white to-slate-50/60 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 pt-14 sm:pt-20 pb-14 px-4 sm:px-6"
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
                onClick={() => {
                  setAuthError(null);
                  setScreen('school_login');
                }}
                className="min-h-[46px] px-7 rounded-lg bg-blue-900 hover:bg-blue-950 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-sm transition-colors"
              >
                School Login
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setScreen('admin_login');
                }}
                className="min-h-[46px] px-7 rounded-lg border border-blue-900 dark:border-blue-400 bg-white dark:bg-slate-900 text-blue-900 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                Admin Login
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Daily Events — Zambian School Calendar Box */}
          <div id="daily-events" className="max-w-5xl mx-auto mt-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm p-5 sm:p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <CalendarDays className="w-4 h-4 text-blue-900 dark:text-blue-400 shrink-0" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-blue-900 dark:text-blue-300">
                    DAILY EVENTS · ZAMBIAN SCHOOL CALENDAR ({new Date().getFullYear()})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEventsExpanded((v) => !v)}
                  aria-expanded={eventsExpanded}
                  aria-label={eventsExpanded ? 'Hide Daily Events' : 'Expand Daily Events'}
                  title={eventsExpanded ? 'Hide (-)' : 'Expand (+)'}
                  className="md:hidden min-h-[30px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  <span className="font-mono-num text-sm leading-none">{eventsExpanded ? '-' : '+'}</span>
                  <span>{eventsExpanded ? 'Hide' : 'Expand'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {eventsExpanded && (
                  <>
                    {(
                      [
                        ['upcoming', 'Daily & Upcoming'],
                        ['Term 1', 'Term 1'],
                        ['Term 2', 'Term 2'],
                        ['Term 3', 'Term 3'],
                        ['public_holidays', 'Public Holidays'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setCalendarFilter(key)}
                        className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors ${
                          calendarFilter === key
                            ? 'bg-blue-900 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                    <div className="flex items-center gap-1 pl-1">
                      <button
                        type="button"
                        onClick={() => slideEventsBy(-1)}
                        className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                        aria-label="Slide events left"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => slideEventsBy(1)}
                        className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                        aria-label="Slide events right"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEventsTickerPaused((prev) => !prev)}
                        className="min-h-[30px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                        aria-label={eventsTickerPaused ? 'Resume event animation' : 'Pause event animation'}
                      >
                        {eventsTickerPaused ? (
                          <>
                            <Play className="w-3 h-3" />
                            Play
                          </>
                        ) : (
                          <>
                            <Pause className="w-3 h-3" />
                            Pause
                          </>
                        )}
                      </button>
                    </div>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setEventsExpanded((v) => !v)}
                  aria-expanded={eventsExpanded}
                  aria-label={eventsExpanded ? 'Hide Daily Events' : 'Expand Daily Events'}
                  title={eventsExpanded ? 'Hide (-)' : 'Expand (+)'}
                  className="hidden md:inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                >
                  <span className="font-mono-num text-sm leading-none">{eventsExpanded ? '-' : '+'}</span>
                  <span>{eventsExpanded ? 'Hide' : 'Expand'}</span>
                </button>
              </div>
            </div>

            {eventsExpanded && (
              <div className="space-y-4">

            {/* Today's Live Status Strip */}
            <div className="rounded-xl border border-blue-100 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-blue-900 dark:text-blue-200">
                  {dailyCalendar.statusHeadline}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {dailyCalendar.statusDetail}
                </p>
              </div>
              <div className="shrink-0 flex items-center gap-2 text-[11px] font-mono-num">
                <span className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 font-semibold text-blue-900 dark:text-blue-300">
                  {dailyCalendar.activeTermLabel}
                </span>
                <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
                  {dailyCalendar.formattedToday}
                </span>
              </div>
            </div>

            {/* Auto-Sliding & Manually Draggable / Swipeable Calendar Event Strip */}
            <div
              ref={eventsScrollRef}
              onMouseEnter={() => setEventsHoverPaused(true)}
              onMouseLeave={() => {
                setEventsHoverPaused(false);
                endEventsDrag();
              }}
              onPointerDown={handleEventsPointerDown}
              onPointerMove={handleEventsPointerMove}
              onPointerUp={endEventsDrag}
              onPointerCancel={endEventsDrag}
              onScroll={handleEventsScrollWrap}
              className="overflow-x-auto no-scrollbar cursor-grab active:cursor-grabbing select-none"
            >
              <div key={calendarFilter} className="flex w-max">
                {(visibleCalendarEvents.length > 1
                  ? [...visibleCalendarEvents, ...visibleCalendarEvents]
                  : visibleCalendarEvents
                ).map((ev, idx) => {
                  const isActiveToday =
                    dailyCalendar.todayIso >= ev.startDate && dailyCalendar.todayIso <= ev.endDate;
                  const categoryColors: Record<ZambianCalendarEvent['category'], string> = {
                    'Term Date':
                      'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
                    'Public Holiday':
                      'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
                    Assessment:
                      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
                  };
                  const staggerClasses = [
                    '',
                    'stagger-delay-1',
                    'stagger-delay-2',
                    'stagger-delay-3',
                    'stagger-delay-4',
                    'stagger-delay-5',
                  ];
                  const staggerClass =
                    staggerClasses[Math.min(idx % visibleCalendarEvents.length, staggerClasses.length - 1)];

                  return (
                    <div
                      key={`${ev.id}-${idx}`}
                      className={`w-[275px] sm:w-[300px] mr-3.5 shrink-0 rounded-xl border px-4 py-3 space-y-1.5 transition-colors animate-event-stagger ${staggerClass} ${
                        isActiveToday
                          ? 'border-blue-600 dark:border-blue-500 bg-blue-50/50 dark:bg-blue-950/25'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold font-mono-num text-blue-800 dark:text-blue-300">
                          {formatEventDateRange(ev.startDate, ev.endDate)} · {ev.term}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${categoryColors[ev.category]}`}
                        >
                          {isActiveToday ? 'Active Today' : ev.category}
                        </span>
                      </div>
                      <p className="text-xs font-extrabold text-blue-900 dark:text-blue-200 truncate">
                        {ev.title}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                        {ev.description}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
              </div>
            )}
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
