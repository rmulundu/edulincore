import React, { useMemo, useState } from 'react';
import {
  Building2,
  CalendarDays,
  Database,
  Eye,
  EyeOff,
  GraduationCap,
  History,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sliders,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { AppShell, type NavItem } from '../components/AppShell';
import { AccountEditModal } from '../components/AccountEditModal';
import { BackupRestorePanel } from '../components/BackupRestorePanel';
import { HorizontalBarChart } from '../components/Charts';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  DashboardHeader,
  EmptyState,
  ProgressRow,
  SectionCard,
  SetupChecklistItem,
  StatTile,
} from '../components/DashboardPrimitives';
import { FirstLoginSetupModal } from '../components/FirstLoginSetupModal';
import { Pagination } from '../components/Pagination';
import { PasswordStrengthMeter } from '../components/PasswordStrengthMeter';
import { SchoolDetailsModal } from '../components/SchoolDetailsModal';
import { SchoolFormModal } from '../components/SchoolFormModal';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import {
  getAssignableRolesForActor,
  isSchoolScopedRole,
  ROLE_DEFINITIONS,
} from '../services/rbacService';
import type { School, SchoolLevel, UserAccount, UserRole } from '../types';
import { formatDateTime } from '../utils/formatters';
import {
  generateSalt,
  generateStrongPassword,
  getPasswordStrength,
  hashPassword,
} from '../utils/passwordUtils';

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Global Config & Calendar', shortLabel: 'Config', icon: CalendarDays },
  { id: 'schools', label: 'Schools Registry', shortLabel: 'Schools', icon: Building2 },
  { id: 'rbac', label: 'Roles & Permissions', shortLabel: 'Users', icon: ShieldCheck },
  { id: 'audit', label: 'System Audit Logs', shortLabel: 'Audit', icon: History },
  { id: 'backup', label: 'Backup & Restore', shortLabel: 'Backups', icon: Database },
];

export default function SystemAdminPortal() {
  const {
    db,
    currentUser,
    firebaseUser,
    updateCalendar,
    upsertUser,
    deleteUser,
    resetWorkspaceToDefaults,
    notify,
  } = useAppDatabase();
  const [activeTab, setActiveTab] = useState('overview');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resettingWorkspace, setResettingWorkspace] = useState(false);
  const [manageCredentialsOpen, setManageCredentialsOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [pendingDeleteUser, setPendingDeleteUser] = useState<UserAccount | null>(null);

  // School management state
  const [schoolModalOpen, setSchoolModalOpen] = useState(false);
  const [editingSchool, setEditingSchool] = useState<School | null>(null);
  const [viewingSchoolId, setViewingSchoolId] = useState<number | null>(null);
  const [schoolSearch, setSchoolSearch] = useState('');
  const [schoolLevelFilter, setSchoolLevelFilter] = useState<'all' | SchoolLevel>('all');
  const debouncedSchoolSearch = useDebouncedValue(schoolSearch, 200);

  // User provisioning & directory filter state
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('headteacher');
  const [newUserSchoolId, setNewUserSchoolId] = useState('');
  const [newUserProvince, setNewUserProvince] = useState('');
  const [newUserDistrict, setNewUserDistrict] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newUserMustChange, setNewUserMustChange] = useState(true);
  const [creatingUser, setCreatingUser] = useState(false);

  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const debouncedUserSearch = useDebouncedValue(userSearch, 200);

  // Audit state
  const [auditSearch, setAuditSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'info' | 'warning' | 'critical'>(
    'all'
  );
  const [auditPage, setAuditPage] = useState(1);
  const debouncedAuditSearch = useDebouncedValue(auditSearch, 200);

  const viewingSchool = useMemo(
    () => (viewingSchoolId !== null ? db.schools.find((s) => s.id === viewingSchoolId) ?? null : null),
    [db.schools, viewingSchoolId]
  );

  const filteredSchools = useMemo(() => {
    const q = debouncedSchoolSearch.trim().toLowerCase();
    return db.schools.filter((s) => {
      if (schoolLevelFilter !== 'all' && s.level !== schoolLevelFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.district.toLowerCase().includes(q) ||
        s.province.toLowerCase().includes(q)
      );
    });
  }, [db.schools, debouncedSchoolSearch, schoolLevelFilter]);

  const filteredUsers = useMemo(() => {
    const q = debouncedUserSearch.trim().toLowerCase();
    return db.users.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (!q) return true;
      const schoolName = u.schoolId
        ? db.schools.find((s) => s.id === u.schoolId)?.name.toLowerCase() ?? ''
        : '';
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.district?.toLowerCase().includes(q) ?? false) ||
        (u.province?.toLowerCase().includes(q) ?? false) ||
        schoolName.includes(q)
      );
    });
  }, [db.users, db.schools, debouncedUserSearch, userRoleFilter]);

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

  const roleCounts = useMemo(() => {
    const counts: Record<UserRole, number> = {
      system_admin: 0,
      provincial_officer: 0,
      debs_officer: 0,
      headteacher: 0,
      school_it: 0,
      teacher: 0,
      student: 0,
      parent: 0,
    };
    for (const u of db.users) {
      counts[u.role] += 1;
    }
    return counts;
  }, [db.users]);

  const provinceCoverage = useMemo(() => {
    const map = new Map<string, { schools: number; learners: number }>();
    for (const s of db.schools) {
      const entry = map.get(s.province) ?? { schools: 0, learners: 0 };
      entry.schools += 1;
      entry.learners += s.studentCount;
      map.set(s.province, entry);
    }
    return Array.from(map.entries())
      .map(([province, stats]) => ({
        label: `${province} Province`,
        sublabel: `${stats.learners.toLocaleString()} enrolled capacity`,
        value: stats.schools,
      }))
      .sort((a, b) => b.value - a.value);
  }, [db.schools]);

  const maxProvinceSchools = useMemo(
    () => Math.max(1, ...provinceCoverage.map((p) => p.value)),
    [provinceCoverage]
  );

  const activeAccountCount = db.users.filter((u) => u.active).length;
  const schoolsWithHead = useMemo(
    () =>
      new Set(
        db.users
          .filter((u) => u.role === 'headteacher' && u.schoolId)
          .map((u) => u.schoolId as number)
      ).size,
    [db.users]
  );
  const schoolsWithIt = useMemo(
    () =>
      new Set(
        db.users
          .filter((u) => u.role === 'school_it' && u.schoolId)
          .map((u) => u.schoolId as number)
      ).size,
    [db.users]
  );
  const setupCompleteCount =
    (db.schools.length > 0 ? 1 : 0) +
    (roleCounts.headteacher > 0 ? 1 : 0) +
    (roleCounts.school_it > 0 ? 1 : 0) +
    (roleCounts.provincial_officer + roleCounts.debs_officer > 0 ? 1 : 0);

  const assignableRoles = getAssignableRolesForActor('system_admin');
  const needsSchool = isSchoolScopedRole(newUserRole);
  const needsProvince = newUserRole === 'provincial_officer' || newUserRole === 'debs_officer';
  const needsDistrict = newUserRole === 'debs_officer';

  const getUserScopeLabel = (u: UserAccount): string => {
    if (isSchoolScopedRole(u.role)) {
      const sch = db.schools.find((s) => s.id === u.schoolId);
      return sch ? `${sch.name} (${sch.code})` : 'Unassigned school';
    }
    if (u.role === 'debs_officer') {
      return [u.district, u.province].filter(Boolean).join(', ') || 'District';
    }
    if (u.role === 'provincial_officer') {
      return u.province ? `${u.province} Province` : 'Province';
    }
    return ROLE_DEFINITIONS[u.role].scope;
  };

  const handleOpenAddSchoolStaff = (school: School, role: UserRole) => {
    setViewingSchoolId(null);
    setNewUserRole(role);
    setNewUserSchoolId(String(school.id));
    setNewUserProvince(school.province);
    setNewUserDistrict(school.district);
    setActiveTab('rbac');
  };

  const handleGenerateUserPassword = () => {
    setNewUserPassword(generateStrongPassword(12));
    setShowNewPassword(true);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newUserName.trim();
    const email = newUserEmail.trim().toLowerCase();
    if (!name || !email || !email.includes('@')) {
      notify('Enter both full name and a valid email address.', 'warning');
      return;
    }
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      notify(`Account email "${email}" already exists.`, 'error');
      return;
    }
    if (needsSchool && !newUserSchoolId) {
      notify('Select a registered school for this account.', 'warning');
      return;
    }
    if (needsProvince && !newUserProvince.trim()) {
      notify('Enter the assigned province.', 'warning');
      return;
    }
    if (needsDistrict && !newUserDistrict.trim()) {
      notify('Enter the assigned district.', 'warning');
      return;
    }
    if (newUserPassword) {
      const strength = getPasswordStrength(newUserPassword);
      if (newUserPassword.length < 8 || strength.score < 2) {
        notify('Use a stronger password (8+ chars with letters, numbers, or symbols).', 'warning');
        return;
      }
    }

    const schoolIdNum = needsSchool ? Number(newUserSchoolId) : undefined;
    const matchedSchool = schoolIdNum ? db.schools.find((s) => s.id === schoolIdNum) : undefined;

    setCreatingUser(true);
    try {
      const user: UserAccount = {
        id: `usr_${Date.now()}`,
        fullName: name,
        email,
        phoneNumber: newUserPhone.trim() || undefined,
        role: newUserRole,
        schoolId: schoolIdNum,
        province: needsSchool
          ? matchedSchool?.province
          : needsProvince
          ? newUserProvince.trim()
          : undefined,
        district: needsSchool
          ? matchedSchool?.district
          : needsDistrict
          ? newUserDistrict.trim()
          : undefined,
        mustChangePassword: newUserPassword ? newUserMustChange : false,
        active: true,
      };
      if (newUserPassword) {
        const salt = generateSalt();
        user.passwordSalt = salt;
        user.passwordHash = await hashPassword(newUserPassword, salt);
      }
      if (upsertUser(user)) {
        setNewUserName('');
        setNewUserEmail('');
        setNewUserPhone('');
        setNewUserPassword('');
      }
    } finally {
      setCreatingUser(false);
    }
  };

  return (
    <AppShell
      navItems={NAV_ITEMS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      portalTitle="System Administration Portal"
      portalSubtitle="Schools, Leadership Accounts, Calendar, RBAC & Disaster Recovery"
    >
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <DashboardHeader
            scopeLabel="National Governance Tier"
            metaText={`${db.calendar.currentTerm} · ${db.calendar.academicYear}`}
            title="System Administration Dashboard"
            subtitle="Register institutions, appoint school and regional leadership, publish term calendars, and oversee system security."
            actions={
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingSchool(null);
                    setSchoolModalOpen(true);
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Register School
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('rbac')}
                  className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-4 h-4" />
                  Add Account
                </button>
              </>
            }
          />

          {/* Top Governance KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatTile
              label="Registered Schools"
              value={db.schools.length}
              icon={Building2}
              tone="primary"
              actionLabel={db.schools.length === 0 ? 'Register first school' : 'Open registry'}
              onClick={() => setActiveTab('schools')}
            />
            <StatTile
              label="Active User Accounts"
              value={activeAccountCount}
              icon={Users}
              actionLabel="Manage directory"
              onClick={() => setActiveTab('rbac')}
            />
            <StatTile
              label="Enrolled Learners"
              value={db.students.length.toLocaleString()}
              icon={GraduationCap}
              caption={`${db.marks.length.toLocaleString()} grade records`}
            />
            <StatTile
              label="Active Term"
              value={db.calendar.currentTerm}
              icon={CalendarDays}
              tone={db.calendar.resultsPublished ? 'success' : 'default'}
              caption={`${db.calendar.academicYear} · ${db.calendar.resultsPublished ? 'Results Published' : 'Draft Mode'}`}
            />
          </div>

          {/* Setup Checklist shown cleanly while platform is being initialized */}
          {setupCompleteCount < 4 && (
            <SectionCard
              title="Initial Platform Setup Checklist"
              subtitle={`${setupCompleteCount} of 4 foundational milestones complete. Once a school has a Headteacher or School IT account, they manage their own teachers, learners, and parents.`}
            >
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                <SetupChecklistItem
                  stepNumber={1}
                  title="Register your first school"
                  description="Add the school name, EMIS center code, education level, district, and province."
                  done={db.schools.length > 0}
                  actionLabel="Register School"
                  onAction={() => {
                    setEditingSchool(null);
                    setSchoolModalOpen(true);
                  }}
                />
                <SetupChecklistItem
                  stepNumber={2}
                  title="Assign a Headteacher"
                  description="Appoint a Headteacher to oversee school-level operations and staff accounts."
                  done={roleCounts.headteacher > 0}
                  actionLabel="Add Headteacher"
                  onAction={() => {
                    setNewUserRole('headteacher');
                    setActiveTab('rbac');
                  }}
                />
                <SetupChecklistItem
                  stepNumber={3}
                  title="Assign a School IT Officer"
                  description="Delegate class mapping, bulk CSV student enrollment, and local sync diagnostics."
                  done={roleCounts.school_it > 0}
                  actionLabel="Add School IT"
                  onAction={() => {
                    setNewUserRole('school_it');
                    setActiveTab('rbac');
                  }}
                />
                <SetupChecklistItem
                  stepNumber={4}
                  title="Add Provincial (PEO) & District (DEBS) Officers"
                  description="Enable provincial pass-rate tracking and district exam moderation."
                  done={roleCounts.provincial_officer + roleCounts.debs_officer > 0}
                  actionLabel="Add Officer"
                  onAction={() => {
                    setNewUserRole('debs_officer');
                    setActiveTab('rbac');
                  }}
                />
              </div>
            </SectionCard>
          )}

          {/* Coverage & Role Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <SectionCard
              className="lg:col-span-7"
              title="Provincial School Coverage"
              subtitle="Distribution of registered institutions across Zambia's provinces"
              action={
                db.schools.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setActiveTab('schools')}
                    className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    View all
                  </button>
                ) : null
              }
            >
              {provinceCoverage.length === 0 ? (
                <EmptyState
                  icon={Building2}
                  title="No schools registered yet"
                  description="Your database is clean and ready. Register your first school to start organizing leadership accounts and tracking provincial coverage."
                  actionLabel="Register First School"
                  onAction={() => {
                    setEditingSchool(null);
                    setSchoolModalOpen(true);
                  }}
                />
              ) : (
                <HorizontalBarChart
                  data={provinceCoverage}
                  unit={provinceCoverage.some((p) => p.value > 1) ? ' schools' : ''}
                  maxVal={maxProvinceSchools}
                />
              )}
            </SectionCard>

            <SectionCard
              className="lg:col-span-5"
              title="Leadership & Account Coverage"
              subtitle="Provisioned accounts across platform governance tiers"
            >
              <div className="space-y-3.5">
                <ProgressRow
                  label="Schools with Headteacher"
                  countText={`${schoolsWithHead} / ${db.schools.length}`}
                  percent={db.schools.length > 0 ? (schoolsWithHead / db.schools.length) * 100 : 0}
                  barClassName="bg-emerald-600 dark:bg-emerald-500"
                />
                <ProgressRow
                  label="Schools with School IT"
                  countText={`${schoolsWithIt} / ${db.schools.length}`}
                  percent={db.schools.length > 0 ? (schoolsWithIt / db.schools.length) * 100 : 0}
                  barClassName="bg-blue-600 dark:bg-blue-500"
                />
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">PEO Officers</p>
                    <p className="text-lg font-extrabold font-mono-num text-slate-900 dark:text-white mt-0.5">
                      {roleCounts.provincial_officer}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">DEBS Officers</p>
                    <p className="text-lg font-extrabold font-mono-num text-slate-900 dark:text-white mt-0.5">
                      {roleCounts.debs_officer}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Teachers</p>
                    <p className="text-lg font-extrabold font-mono-num text-slate-900 dark:text-white mt-0.5">
                      {roleCounts.teacher}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Students & Parents</p>
                    <p className="text-lg font-extrabold font-mono-num text-slate-900 dark:text-white mt-0.5">
                      {roleCounts.student + roleCounts.parent}
                    </p>
                  </div>
                </div>
              </div>
            </SectionCard>
          </div>

          {/* Academic Calendar & Recent Audit */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <SectionCard
              className="lg:col-span-6"
              title="Academic Calendar & Publication Controls"
              subtitle="Control active term dates, DEBS moderation window, and result slip visibility."
              action={
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:underline whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Accounts
                </button>
              }
            >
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

              <div className="pt-1 space-y-2 text-xs">
                <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 cursor-pointer">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    DEBS Exam Moderation Window
                  </span>
                  <input
                    type="checkbox"
                    checked={db.calendar.moderationWindowOpen}
                    onChange={(e) => updateCalendar({ moderationWindowOpen: e.target.checked })}
                    className="w-4 h-4 accent-blue-700"
                  />
                </label>
                <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 cursor-pointer">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Publish Official Result Slips to Student & Parent Portals
                  </span>
                  <input
                    type="checkbox"
                    checked={db.calendar.resultsPublished}
                    onChange={(e) => updateCalendar({ resultsPublished: e.target.checked })}
                    className="w-4 h-4 accent-blue-700"
                  />
                </label>
              </div>
            </SectionCard>

            <SectionCard
              className="lg:col-span-6"
              title="Recent Security & Admin Activity"
              subtitle="Latest audited events across schools and directory accounts"
              action={
                db.auditLogs.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setActiveTab('audit')}
                    className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    Full log
                  </button>
                ) : null
              }
            >
              {db.auditLogs.length === 0 ? (
                <div className="py-10 text-center space-y-1.5">
                  <Sliders className="w-5 h-5 text-slate-400 mx-auto" />
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    No audit activity recorded yet
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    School registrations, account edits, and password resets will appear here.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {db.auditLogs.slice(0, 6).map((log) => (
                    <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          <span
                            className={`font-mono-num text-[11px] mr-1.5 ${
                              log.severity === 'critical'
                                ? 'text-red-600 dark:text-red-400'
                                : log.severity === 'warning'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-blue-700 dark:text-blue-400'
                            }`}
                          >
                            {log.action}
                          </span>
                          {log.target}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {log.actorName} · {log.details}
                        </p>
                      </div>
                      <span className="text-[10px] font-mono-num text-slate-400 whitespace-nowrap shrink-0">
                        {formatDateTime(log.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        </div>
      )}

      {activeTab === 'schools' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">
                  Registered Schools ({filteredSchools.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Register schools, view details, edit information, and assign Headteachers or School IT officers.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingSchool(null);
                  setSchoolModalOpen(true);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <Plus className="w-4 h-4" />
                Register School
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={schoolSearch}
                  onChange={(e) => setSchoolSearch(e.target.value)}
                  placeholder="Search name, EMIS code, district, or province..."
                  className="w-full min-h-[38px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <select
                value={schoolLevelFilter}
                onChange={(e) => setSchoolLevelFilter(e.target.value as 'all' | SchoolLevel)}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              >
                <option value="all">All Levels</option>
                <option value="Primary">Primary</option>
                <option value="Secondary">Secondary</option>
                <option value="Combined">Combined</option>
              </select>
            </div>

            {filteredSchools.length === 0 ? (
              <EmptyState
                icon={Building2}
                title={
                  db.schools.length === 0
                    ? 'No schools registered yet'
                    : 'No schools match this filter'
                }
                description={
                  db.schools.length === 0
                    ? 'Add your first school to start assigning Headteachers, School IT officers, and regional oversight.'
                    : 'Try clearing the search query or switching the education level filter.'
                }
                actionLabel={db.schools.length === 0 ? 'Register First School' : undefined}
                onAction={
                  db.schools.length === 0
                    ? () => {
                        setEditingSchool(null);
                        setSchoolModalOpen(true);
                      }
                    : undefined
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2.5 pr-3 font-semibold">School & EMIS</th>
                      <th className="py-2.5 px-3 font-semibold">Location</th>
                      <th className="py-2.5 px-3 font-semibold">Leadership</th>
                      <th className="py-2.5 px-3 font-semibold">Compliance & Sync</th>
                      <th className="py-2.5 pl-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredSchools.map((s) => {
                      const ht = db.users.find(
                        (u) => u.schoolId === s.id && u.role === 'headteacher'
                      );
                      const it = db.users.find(
                        (u) => u.schoolId === s.id && u.role === 'school_it'
                      );
                      return (
                        <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-3 pr-3">
                            <p className="font-bold text-slate-900 dark:text-slate-100">{s.name}</p>
                            <p className="text-[11px] text-slate-500 font-mono-num">
                              {s.code} · {s.level}
                            </p>
                          </td>
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                            {s.district}, {s.province}
                          </td>
                          <td className="py-3 px-3 space-y-0.5 text-[11px]">
                            <p className={ht ? 'text-slate-800 dark:text-slate-200' : 'text-slate-400'}>
                              Head: {ht ? ht.fullName : 'Unassigned'}
                            </p>
                            <p className={it ? 'text-slate-800 dark:text-slate-200' : 'text-slate-400'}>
                              IT: {it ? it.fullName : 'Unassigned'}
                            </p>
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-medium font-mono-num">{s.complianceScore}%</p>
                            <span
                              className={`text-[11px] font-semibold ${
                                s.syncStatus === 'Synced'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : s.syncStatus === 'Pending Queue'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-red-700 dark:text-red-400'
                              }`}
                            >
                              {s.syncStatus}
                            </span>
                          </td>
                          <td className="py-3 pl-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setViewingSchoolId(s.id)}
                                className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-[11px] font-semibold text-blue-800 dark:text-blue-200 inline-flex items-center gap-1"
                              >
                                <UserCheck className="w-3 h-3" />
                                View
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSchool(s);
                                  setSchoolModalOpen(true);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                              >
                                <Pencil className="w-3 h-3" />
                                Edit
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'rbac' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreateUser}
              className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5 text-xs"
            >
              <h2 className="text-base font-bold">Provision Account</h2>

              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                Role
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  {assignableRoles.map((roleKey) => (
                    <option key={roleKey} value={roleKey}>
                      {ROLE_DEFINITIONS[roleKey].label}
                    </option>
                  ))}
                </select>
              </label>

              {needsSchool && (
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Assigned School
                  <select
                    required
                    value={newUserSchoolId}
                    onChange={(e) => setNewUserSchoolId(e.target.value)}
                    className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    <option value="">-- Select School --</option>
                    {db.schools.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {needsProvince && (
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Province
                  <input
                    type="text"
                    required
                    value={newUserProvince}
                    onChange={(e) => setNewUserProvince(e.target.value)}
                    className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </label>
              )}

              {needsDistrict && (
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  District
                  <input
                    type="text"
                    required
                    value={newUserDistrict}
                    onChange={(e) => setNewUserDistrict(e.target.value)}
                    className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </label>
              )}

              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                Full Name
                <input
                  type="text"
                  required
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>

              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                Email Address
                <input
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>

              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                Phone Number (optional)
                <input
                  type="tel"
                  value={newUserPhone}
                  onChange={(e) => setNewUserPhone(e.target.value)}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Initial Password (optional)
                  </span>
                  <button
                    type="button"
                    onClick={handleGenerateUserPassword}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Generate
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    autoComplete="new-password"
                    className="w-full min-h-[40px] pl-3 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <PasswordStrengthMeter password={newUserPassword} />
              </div>

              {newUserPassword && (
                <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newUserMustChange}
                    onChange={(e) => setNewUserMustChange(e.target.checked)}
                    className="rounded border-slate-300 accent-blue-600"
                  />
                  Require change on first login
                </label>
              )}

              <button
                type="submit"
                disabled={creatingUser}
                className="w-full min-h-[42px] rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-60"
              >
                {creatingUser ? 'Creating...' : 'Create Account'}
              </button>
            </form>

            <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold">
                  Directory Accounts ({filteredUsers.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setManageCredentialsOpen(true)}
                  className="min-h-[34px] px-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  My Profile & Password
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search name, email, school, district, or province..."
                    className="w-full min-h-[38px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
                <select
                  value={userRoleFilter}
                  onChange={(e) => setUserRoleFilter(e.target.value as 'all' | UserRole)}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="all">All Roles</option>
                  {Object.values(ROLE_DEFINITIONS).map((r) => (
                    <option key={r.role} value={r.role}>
                      {r.shortLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-3 font-semibold">User</th>
                      <th className="py-2 px-3 font-semibold">Role</th>
                      <th className="py-2 px-3 font-semibold">Assigned Scope</th>
                      <th className="py-2 px-3 font-semibold text-right">Status</th>
                      <th className="py-2 pl-3 font-semibold text-right">Account</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredUsers.map((u) => (
                      <tr key={u.id}>
                        <td className="py-2.5 pr-3">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {u.fullName}
                          </p>
                          <p className="text-[11px] text-slate-500">{u.email}</p>
                        </td>
                        <td className="py-2.5 px-3 font-medium">
                          {ROLE_DEFINITIONS[u.role].shortLabel}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500">{getUserScopeLabel(u)}</td>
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
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {Object.values(ROLE_DEFINITIONS).map((def) => (
                <div
                  key={def.role}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5"
                >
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
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {log.actorName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {ROLE_DEFINITIONS[log.actorRole].shortLabel}
                      </p>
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

          <Pagination
            page={auditPage}
            pageSize={pageSize}
            total={filteredLogs.length}
            onPageChange={setAuditPage}
          />
        </div>
      )}

      {activeTab === 'backup' && <BackupRestorePanel scope="global" />}

      {schoolModalOpen && (
        <SchoolFormModal
          school={editingSchool}
          onClose={() => {
            setSchoolModalOpen(false);
            setEditingSchool(null);
          }}
        />
      )}

      {viewingSchool && (
        <SchoolDetailsModal
          school={viewingSchool}
          onClose={() => setViewingSchoolId(null)}
          onEditSchool={(s) => {
            setViewingSchoolId(null);
            setEditingSchool(s);
            setSchoolModalOpen(true);
          }}
          onProvisionSchoolUser={handleOpenAddSchoolStaff}
          onEditUser={(u) => {
            setViewingSchoolId(null);
            setEditingUser(u);
          }}
        />
      )}

      <ConfirmDialog
        open={confirmResetOpen}
        title="Clear All Accounts & Reset to Defaults?"
        description={
          firebaseUser
            ? 'This permanently deletes all non-default accounts, schools, classes, learners, marks, moderations, and messages from both this browser and your connected Google Firebase workspace, restoring only the default System Admin account (admin@edulincore.com).'
            : 'This permanently clears all accounts, schools, classes, learners, marks, and messages in this browser and restores only the default System Admin account (admin@edulincore.com). Connect Google Cloud Sync first if you also want to clear live Firestore records.'
        }
        confirmLabel={resettingWorkspace ? 'Clearing...' : 'Clear & Reset'}
        tone="danger"
        onConfirm={() => {
          setResettingWorkspace(true);
          void resetWorkspaceToDefaults().finally(() => {
            setResettingWorkspace(false);
            setConfirmResetOpen(false);
          });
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
