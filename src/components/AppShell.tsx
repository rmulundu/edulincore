import React, { useState } from 'react';
import {
  Power,
  Moon,
  Sun,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  CheckCircle2,
  AlertTriangle,
  Info,
  ChevronDown,
  ChevronRight,
  Building2,
  User,
  Link2,
  Check,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { useTheme } from '../hooks/useTheme';
import { ROLE_DEFINITIONS } from '../services/rbacService';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';
import { CloudSyncCard } from './CloudSyncCard';
import { copyTextToClipboard, getPortalMetaByRole, getPortalUrl } from '../utils/portalRoutes';

export interface NavItem {
  id: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  group?: string;
}

interface AppShellProps {
  navItems: NavItem[];
  activeTab: string;
  onTabChange: (id: string) => void;
  portalTitle: string;
  portalSubtitle: string;
  children: React.ReactNode;
}

export function AppShell({
  navItems,
  activeTab,
  onTabChange,
  portalTitle,
  portalSubtitle,
  children,
}: AppShellProps) {
  const { currentUser, db, loginByUserId, logout, toasts, dismissToast, notify } = useAppDatabase();
  const { theme, toggleTheme } = useTheme();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [copiedPortalLink, setCopiedPortalLink] = useState(false);

  if (!currentUser) return null;

  const portalMeta = getPortalMetaByRole(currentUser.role);
  const handleCopyPortalLink = async () => {
    const url = getPortalUrl(portalMeta.slug);
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedPortalLink(true);
      notify(`Copied ${portalMeta.label} login URL.`, 'success');
      window.setTimeout(() => setCopiedPortalLink(false), 2000);
    } else {
      notify('Could not copy portal link automatically.', 'warning');
    }
  };

  const activeNavItem = navItems.find((n) => n.id === activeTab);

  const roleDef = ROLE_DEFINITIONS[currentUser.role];
  const userSchool = db.schools.find((s) => s.id === currentUser.schoolId);

  const toggleGroup = (group: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [group]: !prev[group] }));
  };

  // Group nav items cleanly while keeping ungrouped items at top (like Dashboard)
  const ungrouped = navItems.filter((n) => !n.group);
  const groupNames = Array.from(
    new Set(navItems.map((n) => n.group).filter((g): g is string => Boolean(g)))
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <OfflineIndicator />

      <div className="flex flex-1 min-h-0">
        {/* Clean White Sidebar matching Screenshots 6 & 7 */}
        <aside
          className={`no-print hidden lg:flex flex-col shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all duration-200 ${
            sidebarCollapsed ? 'w-[76px]' : 'w-64'
          }`}
        >
          {/* EduLinCore Brand Bar */}
          <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
            {!sidebarCollapsed && (
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={`${import.meta.env.BASE_URL}assets/aistudio/edulincore_logs_094f07b9.png`}
                  alt="Edulincore"
                  className="w-7 h-7 object-contain shrink-0"
                />
                <span className="text-lg font-extrabold tracking-tight text-blue-700 dark:text-blue-400">
                  EduLinCore
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          </div>

          {/* Profile Block matching Screenshots 6 & 7 */}
          {!sidebarCollapsed && (
            <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold uppercase tracking-tight text-slate-900 dark:text-white truncate">
                  {currentUser.fullName}
                </p>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                  {roleDef.shortLabel}
                </p>
              </div>
            </div>
          )}

          {/* Navigation Menu */}
          <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto" aria-label="Portal Navigation">
            {ungrouped.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === activeTab;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                  title={sidebarCollapsed ? item.label : undefined}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}

            {groupNames.map((groupName) => {
              const items = navItems.filter((n) => n.group === groupName);
              const isOpen = !collapsedGroups[groupName];
              return (
                <div key={groupName} className="pt-1.5">
                  {!sidebarCollapsed && (
                    <button
                      type="button"
                      onClick={() => toggleGroup(groupName)}
                      className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      <span>{groupName}</span>
                      {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    </button>
                  )}
                  {(isOpen || sidebarCollapsed) && (
                    <div className="space-y-0.5 mt-0.5">
                      {items.map((item) => {
                        const Icon = item.icon;
                        const isActive = item.id === activeTab;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onTabChange(item.id)}
                            className={`w-full min-h-[40px] px-3 rounded-xl flex items-center gap-3 text-xs font-semibold transition-colors ${
                              isActive
                                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                            }`}
                            title={sidebarCollapsed ? item.label : undefined}
                          >
                            <Icon className="w-4 h-4 shrink-0" />
                            {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Role Switcher & Crimson Secure Logout matching Screenshots 6 & 7 */}
          {!sidebarCollapsed && (
            <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <CloudSyncCard compact />
              {db.users.length > 1 && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Switch Role Portal
                  </p>
                  <select
                    aria-label="Switch active role portal"
                    value={currentUser.id}
                    onChange={(e) => loginByUserId(e.target.value)}
                    className="mt-1.5 w-full min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200"
                  >
                    {db.users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {ROLE_DEFINITIONS[u.role].shortLabel} — {u.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <button
                type="button"
                onClick={logout}
                className="w-full min-h-[40px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
              >
                <Power className="w-4 h-4" />
                Secure Logout
              </button>
            </div>
          )}
        </aside>

        {/* Main Viewport */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Signature Royal Blue Header matching Screenshots 6 & 7 */}
          <header className="no-print sticky top-0 z-30 h-14 px-3.5 sm:px-6 bg-blue-700 dark:bg-blue-900 text-white flex items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="lg:hidden min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-blue-500/70 bg-blue-800/70 text-white hover:bg-blue-800 transition-colors shrink-0"
                aria-label="Open navigation menu"
                aria-expanded={mobileNavOpen}
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-bold truncate text-white">
                  {portalTitle}
                </h1>
                <p className="lg:hidden text-[11px] text-blue-100 truncate">
                  {activeNavItem?.label ?? portalSubtitle}
                </p>
                <p className="hidden lg:block text-[11px] text-blue-100 truncate">
                  {portalSubtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {userSchool && (
                <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-white mr-1">
                  <Building2 className="w-4 h-4 text-blue-200" />
                  {userSchool.name}
                </span>
              )}

              <button
                type="button"
                onClick={() => void handleCopyPortalLink()}
                className="min-h-[38px] px-2.5 inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-500/70 bg-blue-800/70 text-white hover:bg-blue-800 text-xs font-semibold transition-colors"
                aria-label={`Copy shareable login link for ${portalMeta.label}`}
                title={`Copy ${portalMeta.label} link (#/${portalMeta.slug})`}
              >
                {copiedPortalLink ? <Check className="w-4 h-4 text-emerald-300" /> : <Link2 className="w-4 h-4" />}
                <span className="hidden md:inline">{copiedPortalLink ? 'Copied' : 'Share Link'}</span>
              </button>

              <PWAInstallButton compact />

              <button
                type="button"
                onClick={toggleTheme}
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-blue-500/70 bg-blue-800/70 text-white hover:bg-blue-800 transition-colors"
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </header>

          {/* Portal Content */}
          <main className="flex-1 p-4 sm:p-6 pb-8 max-w-7xl w-full mx-auto animate-page-enter">
            {children}
          </main>
        </div>
      </div>

      {/* Mobile Hamburger Slide-Over Navigation Drawer */}
      {mobileNavOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation Menu"
        >
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={`${import.meta.env.BASE_URL}assets/aistudio/edulincore_logs_094f07b9.png`}
                  alt="Edulincore"
                  className="w-7 h-7 object-contain shrink-0"
                />
                <span className="text-lg font-extrabold tracking-tight text-blue-700 dark:text-blue-400">
                  EduLinCore
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3 shrink-0">
              <div className="w-9 h-9 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold uppercase tracking-tight text-slate-900 dark:text-white truncate">
                  {currentUser.fullName}
                </p>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                  {roleDef.shortLabel}
                  {userSchool ? ` · ${userSchool.name}` : ''}
                </p>
              </div>
            </div>

            <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto" aria-label="Mobile Drawer Navigation">
              {ungrouped.map((item) => {
                const Icon = item.icon;
                const isActive = item.id === activeTab;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onTabChange(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors ${
                      isActive
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}

              {groupNames.map((groupName) => {
                const items = navItems.filter((n) => n.group === groupName);
                const isOpen = !collapsedGroups[groupName];
                return (
                  <div key={groupName} className="pt-1.5">
                    <button
                      type="button"
                      onClick={() => toggleGroup(groupName)}
                      className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      <span>{groupName}</span>
                      {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    </button>
                    {isOpen && (
                      <div className="space-y-0.5 mt-0.5">
                        {items.map((item) => {
                          const Icon = item.icon;
                          const isActive = item.id === activeTab;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                onTabChange(item.id);
                                setMobileNavOpen(false);
                              }}
                              className={`w-full min-h-[40px] px-3 rounded-xl flex items-center gap-3 text-xs font-semibold transition-colors ${
                                isActive
                                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                              }`}
                            >
                              <Icon className="w-4 h-4 shrink-0" />
                              <span className="truncate">{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>

            <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
              <CloudSyncCard compact />
              <button
                type="button"
                onClick={() => void handleCopyPortalLink()}
                className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2 transition-colors"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  {copiedPortalLink ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  )}
                  <span className="truncate">{copiedPortalLink ? 'Link Copied' : 'Copy Portal Link'}</span>
                </span>
                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                  #/{portalMeta.slug}
                </span>
              </button>
              {db.users.length > 1 && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Switch Role Portal
                  </p>
                  <select
                    aria-label="Switch portal role on mobile"
                    value={currentUser.id}
                    onChange={(e) => {
                      loginByUserId(e.target.value);
                      setMobileNavOpen(false);
                    }}
                    className="mt-1.5 w-full min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200"
                  >
                    {db.users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {ROLE_DEFINITIONS[u.role].shortLabel} — {u.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  logout();
                }}
                className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
              >
                <Power className="w-4 h-4" />
                Secure Logout
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Non-blocking In-App Toast Stack */}
      {toasts.length > 0 && (
        <div className="no-print fixed bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)]">
          {toasts.map((t) => (
            <div
              key={t.id}
              role="status"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg px-3.5 py-2.5 flex items-start gap-2.5 text-xs"
            >
              {t.tone === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />}
              {t.tone === 'warning' && <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />}
              {t.tone === 'error' && <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />}
              {t.tone === 'info' && <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />}
              <span className="flex-1 text-slate-800 dark:text-slate-200 font-medium">{t.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
