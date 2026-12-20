import React, { useMemo, useState } from 'react';
import {
  Sliders,
  ShieldCheck,
  History,
  CalendarDays,
  Database,
  Plus,
  Search,
  RotateCcw,
  KeyRound,
  Pencil,
  Trash2,
} from 'lucide-react';
import { AppShell, type NavItem } from '../components/AppShell';
import { AccountEditModal } from '../components/AccountEditModal';
import { BackupRestorePanel } from '../components/BackupRestorePanel';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FirstLoginSetupModal } from '../components/FirstLoginSetupModal';
import { Pagination } from '../components/Pagination';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { ROLE_DEFINITIONS } from '../services/rbacService';
import type { School, SchoolLevel, UserAccount, UserRole } from '../types';
import { formatDateTime } from '../utils/formatters';

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Global Config & Calendar', shortLabel: 'Config', icon: CalendarDays },
  { id: 'rbac', label: 'Roles & Permissions', shortLabel: 'RBAC', icon: ShieldCheck },
  { id: 'audit', label: 'System Audit Logs', shortLabel: 'Audit', icon: History },
  { id: 'backup', label: 'Backup & Restore', shortLabel: 'Backups', icon: Database },
];

export default function SystemAdminPortal() {
  const { db, currentUser, updateCalendar, upsertSchool, upsertUser, deleteUser, resetDemoData, notify } = useAppDatabase();
  const [activeTab, setActiveTab] = useState('overview');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [manageCredentialsOpen, setManageCredentialsOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [pendingDeleteUser, setPendingDeleteUser] = useState<UserAccount | null>(null);
  const [auditSearch, setAuditSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'info' | 'warning' | 'critical'>('all');
  const [auditPage, setAuditPage] = useState(1);

  const [newSchoolName, setNewSchoolName] = useState('');
  const [newSchoolCode, setNewSchoolCode] = useState('');
  const [newSchoolLevel, setNewSchoolLevel] = useState<SchoolLevel>('Combined');
  const [newSchoolDistrict, setNewSchoolDistrict] = useState('Mansa');
  const [newSchoolProvince, setNewSchoolProvince] = useState('Luapula');

  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('debs_officer');

  const debouncedAuditSearch = useDebouncedValue(auditSearch, 200);

  const filteredLogs = useMemo(() => {
    const q = debouncedAuditSearch.trim().toLowerCase();
    return db.auditLogs.filter((log) => {
      if (severityFilter !== 'all' && log.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.target.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q)
      );
    });
  }, [db.auditLogs, debouncedAuditSearch, severityFilter]);

  const pageSize = 8;
  const pagedLogs = filteredLogs.slice((auditPage - 1) * pageSize, auditPage * pageSize);

  const handleAddSchool = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newSchoolName.trim();
    const code = newSchoolCode.trim();
    if (!name || !code) {
      notify('Enter both School Name and EMIS/Center Code.', 'warning');
      return;
    }
    if (db.schools.some((s) => s.code.toLowerCase() === code.toLowerCase())) {
      notify(`School EMIS code "${code}" is already registered.`, 'error');
      return;
    }
    const school: School = {
      id: Math.max(100, ...db.schools.map((s) => s.id)) + 1,
      code,
      name,
      level: newSchoolLevel,
      district: newSchoolDistrict.trim() || 'Lusaka',
      province: newSchoolProvince.trim() || 'Lusaka',
      pricingPlan: 'First Plan',
      paymentStatus: 'Paid',
      complianceScore: 100,
      gradeSetupDone: true,
      lastSyncAt: new Date().toISOString(),
      syncStatus: 'Synced',
      studentCount: 0,
      teacherCount: 0,
    };
    upsertSchool(school);
    setNewSchoolName('');
    setNewSchoolCode('');
  };

  const handleCreateUser = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newUserName.trim();
    const email = newUserEmail.trim();
    if (!name || !email) {
      notify('Enter both full name and email address.', 'warning');
      return;
    }
    if (db.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      notify(`Account email "${email}" already exists.`, 'error');
      return;
    }
    const user: UserAccount = {
      id: `usr_${Date.now()}`,
      fullName: name,
      email,
      role: newUserRole,
      province: 'Luapula',
      district: 'Mansa',
      schoolId: newUserRole === 'school_it' || newUserRole === 'teacher' ? 5 : undefined,
      active: true,
    };
    upsertUser(user);
    setNewUserName('');
    setNewUserEmail('');
  };

  return (
    <AppShell
      navItems={NAV_ITEMS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      portalTitle="System Administration Portal"
      portalSubtitle="Global Platform Governance, Calendar, RBAC & Disaster Recovery"
    >
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Registered Schools</p>
              <p className="text-2xl font-extrabold font-mono-num mt-1">{db.schools.length}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Primary, Secondary & Combined
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Active User Accounts</p>
              <p className="text-2xl font-extrabold font-mono-num mt-1">
                {db.users.filter((u) => u.active).length}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Across 7 RBAC tiers
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Learner Enrollments</p>
              <p className="text-2xl font-extrabold font-mono-num mt-1">{db.students.length}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono-num">
                {db.marks.length} grade records
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Active Term</p>
              <p className="text-2xl font-extrabold font-mono-num mt-1 text-blue-700 dark:text-blue-400">
                {db.calendar.currentTerm}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Year {db.calendar.academicYear} · {db.calendar.resultsPublished ? 'Results Live' : 'Draft'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Academic Calendar Setup */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-blue-600" />
                  Academic Calendar & Publication Controls
                </h2>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Seed
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Academic Year
                  <input
                    type="text"
                    value={db.calendar.academicYear}
                    onChange={(e) => updateCalendar({ academicYear: e.target.value })}
                    className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
                  />
                </label>

                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Current Term
                  <select
                    value={db.calendar.currentTerm}
                    onChange={(e) =>
                      updateCalendar({ currentTerm: e.target.value as 'Term 1' | 'Term 2' | 'Term 3' })
                    }
                    className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    <option value="Term 1">Term 1</option>
                    <option value="Term 2">Term 2</option>
                    <option value="Term 3">Term 3</option>
                  </select>
                </label>

                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Marks Entry Deadline
                  <input
                    type="date"
                    value={db.calendar.marksEntryDeadline}
                    onChange={(e) => updateCalendar({ marksEntryDeadline: e.target.value })}
                    className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
                  />
                </label>

                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Term End Date
                  <input
                    type="date"
                    value={db.calendar.termEndDate}
                    onChange={(e) => updateCalendar({ termEndDate: e.target.value })}
                    className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
                  />
                </label>
              </div>

              <div className="pt-2 space-y-2.5 text-xs">
                <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 cursor-pointer">
                  <span className="font-semibold">DEBS Exam Moderation Window</span>
                  <input
                    type="checkbox"
                    checked={db.calendar.moderationWindowOpen}
                    onChange={(e) => updateCalendar({ moderationWindowOpen: e.target.checked })}
                    className="w-4 h-4 accent-blue-700"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 cursor-pointer">
                  <span className="font-semibold">Publish Official Result Slips to Student & Parent Portals</span>
                  <input
                    type="checkbox"
                    checked={db.calendar.resultsPublished}
                    onChange={(e) => updateCalendar({ resultsPublished: e.target.checked })}
                    className="w-4 h-4 accent-blue-700"
                  />
                </label>
              </div>
            </div>

            {/* Register School */}
            <form
              onSubmit={handleAddSchool}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <h2 className="text-base font-bold flex items-center gap-2">
                <Plus className="w-4 h-4 text-blue-600" />
                Register Institution
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="sm:col-span-2 block font-semibold text-slate-700 dark:text-slate-300">
                  School Name
                  <input
                    type="text"
                    required
                    value={newSchoolName}
                    onChange={(e) => setNewSchoolName(e.target.value)}
                    className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </label>
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  EMIS / Center Code
                  <input
                    type="text"
                    required
                    value={newSchoolCode}
                    onChange={(e) => setNewSchoolCode(e.target.value)}
                    className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
                  />
                </label>
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Education Level
                  <select
                    value={newSchoolLevel}
                    onChange={(e) => setNewSchoolLevel(e.target.value as SchoolLevel)}
                    className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    <option value="Primary">Primary (CBC G1–6 · OBC G1–7)</option>
                    <option value="Secondary">Secondary (CBC Forms 1–6 · OBC G10–12)</option>
                    <option value="Combined">Combined Primary & Secondary</option>
                  </select>
                </label>
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  District
                  <input
                    type="text"
                    value={newSchoolDistrict}
                    onChange={(e) => setNewSchoolDistrict(e.target.value)}
                    className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </label>
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Province
                  <input
                    type="text"
                    value={newSchoolProvince}
                    onChange={(e) => setNewSchoolProvince(e.target.value)}
                    className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </label>
              </div>

              <button
                type="submit"
                className="w-full min-h-[42px] rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors"
              >
                Add School to Registry
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'rbac' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreateUser}
              className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5"
            >
              <h2 className="text-base font-bold">Provision Role Account</h2>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Full Name
                <input
                  type="text"
                  required
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Email Address
                <input
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Assigned Role
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  {Object.values(ROLE_DEFINITIONS).map((r) => (
                    <option key={r.role} value={r.role}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className="w-full min-h-[42px] rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
              >
                Create Account
              </button>
            </form>

            <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold">Active RBAC Accounts ({db.users.length})</h2>
                <button
                  type="button"
                  onClick={() => setManageCredentialsOpen(true)}
                  className="min-h-[34px] px-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  My Profile & Password
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-3 font-semibold">User</th>
                      <th className="py-2 px-3 font-semibold">Role</th>
                      <th className="py-2 px-3 font-semibold">Scope</th>
                      <th className="py-2 px-3 font-semibold text-right">Status</th>
                      <th className="py-2 pl-3 font-semibold text-right">Account</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {db.users.map((u) => (
                      <tr key={u.id}>
                        <td className="py-2.5 pr-3">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{u.fullName}</p>
                          <p className="text-[11px] text-slate-500">{u.email}</p>
                        </td>
                        <td className="py-2.5 px-3 font-medium">{ROLE_DEFINITIONS[u.role].shortLabel}</td>
                        <td className="py-2.5 px-3 text-slate-500">{ROLE_DEFINITIONS[u.role].scope}</td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => upsertUser({ ...u, active: !u.active })}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                              u.active
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                                : 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-400'
                            }`}
                          >
                            {u.active ? 'Active' : 'Suspended'}
                          </button>
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingUser(u)}
                              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                            {currentUser?.id !== u.id && (
                              <button
                                type="button"
                                onClick={() => setPendingDeleteUser(u)}
                                className="p-1.5 rounded-md border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-600 dark:text-red-400"
                                aria-label={`Delete ${u.fullName}`}
                                title={`Delete ${u.fullName}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Permission Matrix Reference */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-bold">Enterprise RBAC Permission Matrix</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {Object.values(ROLE_DEFINITIONS).map((def) => (
                <div key={def.role} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5">
                  <p className="font-bold text-slate-900 dark:text-slate-100">{def.label}</p>
                  <p className="text-[11px] text-slate-500">{def.description}</p>
                  <p className="text-[11px] font-mono-num text-blue-700 dark:text-blue-400 pt-1">
                    {def.permissions.join(' · ')}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'audit' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-bold">Immutable Audit Trail ({filteredLogs.length})</h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={auditSearch}
                  onChange={(e) => {
                    setAuditSearch(e.target.value);
                    setAuditPage(1);
                  }}
                  placeholder="Filter actor, action, target..."
                  className="min-h-[38px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <select
                value={severityFilter}
                onChange={(e) => {
                  setSeverityFilter(e.target.value as 'all' | 'info' | 'warning' | 'critical');
                  setAuditPage(1);
                }}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              >
                <option value="all">All Severities</option>
                <option value="info">Info</option>
                <option value="warning">Warning</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Timestamp</th>
                  <th className="py-2 px-3 font-semibold">Actor</th>
                  <th className="py-2 px-3 font-semibold">Action & Target</th>
                  <th className="py-2 pl-3 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3 font-mono-num text-[11px] text-slate-500 whitespace-nowrap">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{log.actorName}</p>
                      <p className="text-[11px] text-slate-500">{ROLE_DEFINITIONS[log.actorRole].shortLabel}</p>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`font-mono-num text-[11px] font-bold ${
                          log.severity === 'critical'
                            ? 'text-red-600 dark:text-red-400'
                            : log.severity === 'warning'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-blue-700 dark:text-blue-400'
                        }`}
                      >
                        {log.action}
                      </span>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">{log.target}</p>
                    </td>
                    <td className="py-2.5 pl-3 text-slate-600 dark:text-slate-400">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination page={auditPage} pageSize={pageSize} total={filteredLogs.length} onPageChange={setAuditPage} />
        </div>
      )}

      {activeTab === 'backup' && <BackupRestorePanel scope="global" />}

      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset Platform to Default Dataset?"
        description="This will erase any newly added students, gradebook marks, users, and custom schools created in this browser session and restore the original seed records."
        confirmLabel="Reset All Data"
        tone="danger"
        onConfirm={() => {
          resetDemoData();
          setConfirmResetOpen(false);
        }}
        onCancel={() => setConfirmResetOpen(false)}
      />

      {manageCredentialsOpen && (
        <FirstLoginSetupModal
          mode="manage"
          onClose={() => setManageCredentialsOpen(false)}
        />
      )}

      {editingUser && (
        <AccountEditModal
          user={editingUser}
          onClose={() => setEditingUser(null)}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteUser)}
        title="Delete User Account?"
        description={
          pendingDeleteUser
            ? `Permanently remove ${pendingDeleteUser.fullName} (${pendingDeleteUser.email}) from the system directory?`
            : ''
        }
        confirmLabel="Delete Account"
        tone="danger"
        onConfirm={() => {
          if (pendingDeleteUser) {
            deleteUser(pendingDeleteUser.id);
          }
          setPendingDeleteUser(null);
        }}
        onCancel={() => setPendingDeleteUser(null)}
      />
    </AppShell>
  );
}
