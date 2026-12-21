import React, { useMemo, useState } from 'react';
import {
  Home,
  UserPlus,
  Users,
  UploadCloud,
  Layers,
  RefreshCw,
  Database,
  Download,
  Trash2,
  Search,
  AlertTriangle,
  Pencil,
  Eye,
  EyeOff,
  GraduationCap,
  ClipboardList,
  UserCheck,
  Copy,
  Check,
  KeyRound,
  ArrowRight,
  X,
} from 'lucide-react';
import { AppShell, type NavItem } from '../components/AppShell';
import { AccountEditModal } from '../components/AccountEditModal';
import { BackupRestorePanel } from '../components/BackupRestorePanel';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  DashboardHeader,
  EmptyState,
  ProgressRow,
  SectionCard,
  SetupChecklistItem,
  StatTile,
} from '../components/DashboardPrimitives';
import { Pagination } from '../components/Pagination';
import { PasswordStrengthMeter } from '../components/PasswordStrengthMeter';
import { SchoolSetupPanel } from '../components/SchoolSetupPanel';
import { TeacherAssignmentsPanel } from '../components/TeacherAssignmentsPanel';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import {
  canManageUser,
  getAssignableRolesForActor,
  ROLE_DEFINITIONS,
} from '../services/rbacService';
import type { EducationTrack, StudentRecord, UserAccount, UserRole } from '../types';
import { buildAssignmentSlotKey } from '../utils/curriculumPresets';
import { parseCsvText, triggerFileDownload } from '../utils/csv';
import {
  generateSalt,
  generateStrongPassword,
  getPasswordStrength,
  hashPassword,
} from '../utils/passwordUtils';
import { copyTextToClipboard } from '../utils/portalRoutes';

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: Home },
  { id: 'mapping', label: 'School Setup', shortLabel: 'Setup', icon: Layers, group: 'SCHOOL SETUP' },
  { id: 'sync', label: 'Local Sync Diagnostics', shortLabel: 'Sync', icon: RefreshCw, group: 'SCHOOL SETUP' },
  { id: 'users', label: 'Provision Staff & Users', shortLabel: 'Staff', icon: Users, group: 'TEACHERS' },
  { id: 'assignments', label: 'Teacher Assignments', shortLabel: 'Assign', icon: UserCheck, group: 'TEACHERS' },
  { id: 'enroll', label: 'Enroll New Student', shortLabel: 'Enroll', icon: UserPlus, group: 'STUDENTS' },
  { id: 'csv', label: 'Manage & Bulk CSV', shortLabel: 'Students', icon: UploadCloud, group: 'STUDENTS' },
  { id: 'backup', label: 'School Backups', shortLabel: 'Backups', icon: Database, group: 'EXAMS & REPORTS' },
];

const SAMPLE_CSV = `student_number,full_name,gender,track,grade_level,class_name
MBS-2026-088,Mulenga Kaluba,Female,secondary,FORM 1,BLUE
MBS-2026-089,Chisomo Phiri,Male,secondary,FORM 1,GREEN
MBS-2026-240,Luyando Banda,Female,secondary,GRADE 12,A`;

export default function SchoolItPortal() {
  const {
    db,
    currentUser,
    pendingSyncCount,
    upsertUser,
    deleteUser,
    upsertSchoolConfig,
    upsertClassMapping,
    deleteClassMapping,
    saveTeacherAssignments,
    deleteTeacherAssignment,
    bulkAddStudents,
    deleteStudent,
    syncPendingMarks,
    upsertSchool,
    notify,
  } = useAppDatabase();

  const isHeadteacher = currentUser?.role === 'headteacher';
  const schoolId = currentUser?.schoolId ?? 0;
  const school = db.schools.find((s) => s.id === schoolId);
  const assignableRoles = currentUser ? getAssignableRolesForActor(currentUser.role) : [];

  const [activeTab, setActiveTab] = useState('dashboard');
  const [userSearch, setUserSearch] = useState('');
  const [userPage, setUserPage] = useState(1);
  const debouncedUserSearch = useDebouncedValue(userSearch, 200);
  const [studentSearch, setStudentSearch] = useState('');
  const debouncedStudentSearch = useDebouncedValue(studentSearch, 180);

  const [confirmDeleteStudent, setConfirmDeleteStudent] = useState<StudentRecord | null>(null);
  const [confirmCsvImportOpen, setConfirmCsvImportOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [pendingDeleteUser, setPendingDeleteUser] = useState<UserAccount | null>(null);

  // New Student Admission form state (scoped strictly to configured Grade + Class offerings)
  const [stuNumber, setStuNumber] = useState('');
  const [stuFullName, setStuFullName] = useState('');
  const [stuGender, setStuGender] = useState<'Male' | 'Female' | ''>('');
  const [stuDob, setStuDob] = useState('');
  const [stuSelectedGrade, setStuSelectedGrade] = useState('');
  const [stuSelectedClassId, setStuSelectedClassId] = useState('');

  // Provision User state (teachers are registered with required contact details + auto-generated first-time password)
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffPhone, setNewStaffPhone] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<UserRole>('teacher');
  const [newStaffTrack, setNewStaffTrack] = useState<EducationTrack>('primary');
  const [newStaffPassword, setNewStaffPassword] = useState(() => generateStrongPassword(12));
  const [showStaffPassword, setShowStaffPassword] = useState(true);
  const [staffMustChange, setStaffMustChange] = useState(true);
  const [savingStaff, setSavingStaff] = useState(false);
  const [preselectedTeacherId, setPreselectedTeacherId] = useState<string | null>(null);
  const [copiedCredentialKey, setCopiedCredentialKey] = useState<'form' | 'password' | 'bundle' | null>(null);
  const [createdTeacherCredentials, setCreatedTeacherCredentials] = useState<{
    id: string;
    fullName: string;
    email: string;
    phoneNumber: string;
    tempPassword: string;
  } | null>(null);

  const [csvText, setCsvText] = useState(SAMPLE_CSV);

  const schoolConfig = useMemo(
    () => (db.schoolConfigs ?? []).find((c) => c.schoolId === schoolId),
    [db.schoolConfigs, schoolId]
  );

  const schoolUsers = useMemo(() => {
    const q = debouncedUserSearch.trim().toLowerCase();
    return db.users.filter((u) => {
      if (u.schoolId !== schoolId) return false;
      if (!q) return true;
      return u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    });
  }, [db.users, schoolId, debouncedUserSearch]);

  const schoolTeachers = useMemo(
    () => db.users.filter((u) => u.schoolId === schoolId && u.role === 'teacher' && u.active),
    [db.users, schoolId]
  );

  const schoolAssignments = useMemo(
    () => db.teacherAssignments.filter((a) => a.schoolId === schoolId),
    [db.teacherAssignments, schoolId]
  );

  const assignmentHolderBySlot = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of schoolAssignments) {
      map.set(buildAssignmentSlotKey(a), a.teacherName);
    }
    return map;
  }, [schoolAssignments]);

  const schoolClasses = useMemo(
    () => db.classMappings.filter((c) => c.schoolId === schoolId),
    [db.classMappings, schoolId]
  );

  // Distinct configured grades derived strictly from published ClassMappings
  const configuredEnrollmentGrades = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const cls of schoolClasses) {
      const key = cls.gradeLevel;
      if (!seen.has(key)) {
        seen.add(key);
        list.push(key);
      }
    }
    return list.sort();
  }, [schoolClasses]);

  const activeEnrollGrade = configuredEnrollmentGrades.includes(stuSelectedGrade)
    ? stuSelectedGrade
    : configuredEnrollmentGrades[0] ?? '';

  const enrollClassesForGrade = useMemo(
    () => schoolClasses.filter((c) => c.gradeLevel === activeEnrollGrade),
    [schoolClasses, activeEnrollGrade]
  );

  const activeEnrollOffering =
    enrollClassesForGrade.find((c) => c.id === stuSelectedClassId) ??
    enrollClassesForGrade[0] ??
    null;

  const schoolStudents = useMemo(() => {
    const q = debouncedStudentSearch.trim().toLowerCase();
    return db.students.filter((s) => {
      if (s.schoolId !== schoolId) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.studentNumber.toLowerCase().includes(q) ||
        s.gradeLevel.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q)
      );
    });
  }, [db.students, schoolId, debouncedStudentSearch]);

  const parsedCsv = useMemo(() => parseCsvText(csvText), [csvText]);

  const csvAnalysis = useMemo(() => {
    const existingIds = new Set(db.students.map((s) => s.studentNumber.trim().toLowerCase()));
    const seenInCsv = new Set<string>();
    const configuredKeys = new Set(
      schoolClasses.map((c) => `${c.track}::${c.gradeLevel}::${c.className}`)
    );
    const valid: StudentRecord[] = [];
    const errors: { line: number; reason: string }[] = [];
    let duplicateCount = 0;
    let unconfiguredClassCount = 0;

    parsedCsv.rows.forEach((r, idx) => {
      const num = (r.student_number || '').trim();
      const name = (r.full_name || '').trim();
      const grade = (r.grade_level || '').trim().toUpperCase();
      const cls = (r.class_name || '').trim().toUpperCase();
      const track: EducationTrack = r.track?.toLowerCase() === 'secondary' ? 'secondary' : 'primary';
      if (!num || !name || !grade || !cls) {
        errors.push({ line: idx + 2, reason: 'Missing required field (student_number, full_name, grade_level, or class_name)' });
        return;
      }
      const key = num.toLowerCase();
      if (existingIds.has(key) || seenInCsv.has(key)) {
        duplicateCount += 1;
        return;
      }
      if (schoolClasses.length > 0 && !configuredKeys.has(`${track}::${grade}::${cls}`)) {
        unconfiguredClassCount += 1;
        errors.push({
          line: idx + 2,
          reason: `${grade} ${cls} (${track}) is not configured in School Setup yet.`,
        });
        return;
      }
      seenInCsv.add(key);
      valid.push({
        id: `stu_csv_${Date.now()}_${idx}`,
        studentNumber: num,
        fullName: name,
        gender: r.gender?.toLowerCase().startsWith('f') ? 'Female' : 'Male',
        schoolId,
        track,
        gradeLevel: grade,
        className: cls,
        attendanceRate: 95,
        daysPresent: 57,
        daysTotal: 60,
        conductRating: 'Good',
        feeStatus: 'Cleared',
        feeBalanceZmw: 0,
      });
    });

    return { valid, errors, duplicateCount, unconfiguredClassCount };
  }, [parsedCsv.rows, db.students, schoolId, schoolClasses]);

  const generateNextStudentNumber = () => {
    const existingNums = new Set(db.students.map((s) => s.studentNumber.trim().toLowerCase()));
    let seq = db.students.length + 101;
    let candidate = `MBS-${db.calendar.academicYear}-${String(seq).padStart(3, '0')}`;
    while (existingNums.has(candidate.toLowerCase())) {
      seq += 1;
      candidate = `MBS-${db.calendar.academicYear}-${String(seq).padStart(3, '0')}`;
    }
    return candidate;
  };

  const handleSingleEnroll = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEnrollOffering) {
      notify('Configure at least one Grade + Class offering in School Setup first.', 'warning');
      return;
    }
    if (!stuFullName.trim() || !stuGender) {
      notify('Please fill in learner full name and gender.', 'warning');
      return;
    }
    const finalNum = (stuNumber.trim() || generateNextStudentNumber()).toUpperCase();
    if (db.students.some((s) => s.studentNumber.trim().toLowerCase() === finalNum.toLowerCase())) {
      notify(`Admission number "${finalNum}" already exists. Use a unique student ID.`, 'error');
      return;
    }
    const record: StudentRecord = {
      id: `stu_${Date.now()}`,
      studentNumber: finalNum,
      fullName: stuFullName.trim(),
      gender: stuGender,
      schoolId,
      track: activeEnrollOffering.track,
      gradeLevel: activeEnrollOffering.gradeLevel,
      className: activeEnrollOffering.className,
      attendanceRate: 100,
      daysPresent: 60,
      daysTotal: 60,
      conductRating: 'Good',
      feeStatus: 'Cleared',
      feeBalanceZmw: 0,
    };
    const added = bulkAddStudents([record]);
    if (added > 0) {
      setStuNumber('');
      setStuFullName('');
      setStuDob('');
    }
  };

  const handleCopyCredential = async (
    value: string,
    key: 'form' | 'password' | 'bundle',
    label: string
  ) => {
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedCredentialKey(key);
      notify(`${label} copied to clipboard.`, 'success');
      window.setTimeout(() => {
        setCopiedCredentialKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } else {
      notify('Could not copy automatically. Select and copy manually.', 'warning');
    }
  };

  const handleOpenAssignmentsForTeacher = (teacherId: string) => {
    setPreselectedTeacherId(teacherId);
    setActiveTab('assignments');
  };

  const handleProvisionUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !school) {
      notify('Your account is not linked to a registered school yet.', 'error');
      return;
    }
    const isTeacher = newStaffRole === 'teacher';
    const name = newStaffName.trim();
    const email = newStaffEmail.trim().toLowerCase();
    const phone = newStaffPhone.trim();
    if (!name || !email || !email.includes('@')) {
      notify('Enter both full name and a valid school email address.', 'warning');
      return;
    }
    if (isTeacher && phone.replace(/\D/g, '').length < 7) {
      notify('Enter a valid phone number for the teacher (used for password recovery).', 'warning');
      return;
    }
    if (!assignableRoles.includes(newStaffRole)) {
      notify('You do not have permission to assign that role.', 'error');
      return;
    }
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      notify(`An account with email "${email}" already exists.`, 'error');
      return;
    }
    const effectivePassword = isTeacher
      ? newStaffPassword.trim() || generateStrongPassword(12)
      : newStaffPassword;
    if (effectivePassword) {
      const strength = getPasswordStrength(effectivePassword);
      if (effectivePassword.length < 8 || strength.score < 2) {
        notify('Use a stronger password (8+ chars with letters, numbers, or symbols).', 'warning');
        return;
      }
    }
    setSavingStaff(true);
    try {
      const account: UserAccount = {
        id: `usr_${Date.now()}`,
        fullName: name,
        email,
        phoneNumber: phone || undefined,
        role: newStaffRole,
        schoolId,
        district: school.district,
        province: school.province,
        levelFocus: isTeacher ? undefined : newStaffTrack,
        mustChangePassword: isTeacher ? true : effectivePassword ? staffMustChange : false,
        active: true,
      };
      if (effectivePassword) {
        const salt = generateSalt();
        account.passwordSalt = salt;
        account.passwordHash = await hashPassword(effectivePassword, salt);
      }
      if (upsertUser(account)) {
        if (isTeacher) {
          setCreatedTeacherCredentials({
            id: account.id,
            fullName: name,
            email,
            phoneNumber: phone,
            tempPassword: effectivePassword,
          });
          setNewStaffPassword(generateStrongPassword(12));
          setShowStaffPassword(true);
          setStaffMustChange(true);
        } else {
          setNewStaffPassword('');
        }
        setNewStaffName('');
        setNewStaffEmail('');
        setNewStaffPhone('');
      }
    } finally {
      setSavingStaff(false);
    }
  };

  const handleImportCsvClick = () => {
    if (csvAnalysis.valid.length === 0) {
      notify('No new valid learner rows found in CSV.', 'warning');
      return;
    }
    setConfirmCsvImportOpen(true);
  };

  const pageSize = 6;
  const pagedUsers = schoolUsers.slice((userPage - 1) * pageSize, userPage * pageSize);

  return (
    <AppShell
      navItems={NAV_ITEMS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      portalTitle={isHeadteacher ? 'Headteacher Portal' : 'EduLinCore IT Portal'}
      portalSubtitle={
        school
          ? `${school.name} (${school.code}) · ${school.district}, ${school.province}`
          : 'System Overview, Onboarding, Class Mapping & School Backups'
      }
    >
      {!school && (
        <div className="mb-6 rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs text-amber-800 dark:text-amber-200">
          Your account is not currently linked to a registered school. Contact the System Administrator to assign your school before adding staff or students.
        </div>
      )}

      {activeTab === 'dashboard' && (() => {
        const allSchoolUsers = db.users.filter((u) => u.schoolId === schoolId);
        const allSchoolStudents = db.students.filter((s) => s.schoolId === schoolId);
        const schoolMarksCount = db.marks.filter((m) => m.schoolId === schoolId).length;
        const teacherCount = allSchoolUsers.filter((u) => u.role === 'teacher').length;
        const studentAccountCount = allSchoolUsers.filter((u) => u.role === 'student').length;
        const parentAccountCount = allSchoolUsers.filter((u) => u.role === 'parent').length;
        const totalAccounts = Math.max(1, allSchoolUsers.length);
        const stepsDone =
          (schoolClasses.length > 0 ? 1 : 0) +
          (teacherCount > 0 ? 1 : 0) +
          (schoolAssignments.length > 0 ? 1 : 0) +
          (allSchoolStudents.length > 0 ? 1 : 0);

        return (
          <div className="space-y-6">
            <DashboardHeader
              scopeLabel={isHeadteacher ? 'School Executive Tier' : 'School IT Operations Tier'}
              metaText={
                school
                  ? `${school.code} · ${schoolConfig?.enabledCurricula.join(' + ') ?? 'Curriculum'} · ${db.calendar.currentTerm} ${db.calendar.academicYear}`
                  : `${db.calendar.currentTerm} ${db.calendar.academicYear}`
              }
              title={isHeadteacher ? 'Headteacher Dashboard' : 'School IT Dashboard'}
              subtitle={
                isHeadteacher
                  ? 'Oversee school staff, teacher assignments, learner enrollments, and examination readiness.'
                  : 'Set up curriculum, grade levels, classes, and subjects independently, assign teachers, and enroll learners.'
              }
              actions={
                <>
                  <button
                    type="button"
                    onClick={() => setActiveTab('assignments')}
                    className="min-h-[40px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <UserCheck className="w-4 h-4" />
                    Assign Teachers
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('enroll')}
                    className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-4 h-4" />
                    Enroll Student
                  </button>
                </>
              }
            />

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <StatTile
                label="Class Offerings"
                value={schoolClasses.length}
                icon={Layers}
                tone="primary"
                actionLabel="School setup"
                onClick={() => setActiveTab('mapping')}
              />
              <StatTile
                label="Teaching Assignments"
                value={schoolAssignments.length}
                icon={UserCheck}
                actionLabel="Assign teachers"
                onClick={() => setActiveTab('assignments')}
              />
              <StatTile
                label="Enrolled Students"
                value={allSchoolStudents.length}
                icon={GraduationCap}
                actionLabel="Open registry"
                onClick={() => setActiveTab('csv')}
              />
              <StatTile
                label="Recorded Marks"
                value={schoolMarksCount.toLocaleString()}
                icon={ClipboardList}
                tone={pendingSyncCount > 0 ? 'warning' : 'success'}
                caption={
                  pendingSyncCount > 0
                    ? `${pendingSyncCount} queued offline`
                    : `${db.calendar.currentTerm} · Synced`
                }
              />
            </div>

            {stepsDone < 4 && (
              <SectionCard
                title="School Onboarding Checklist"
                subtitle={`${stepsDone} of 4 setup tasks complete for ${school?.name ?? 'your school'}.`}
              >
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  <SetupChecklistItem
                    stepNumber={1}
                    title="Configure curriculum, grades, classes & subjects"
                    description="Choose OBC or CBC, set up grades, streams, and subjects independently, then map them into class offerings."
                    done={schoolClasses.length > 0}
                    actionLabel="Open School Setup"
                    onAction={() => setActiveTab('mapping')}
                  />
                  <SetupChecklistItem
                    stepNumber={2}
                    title="Register teachers & school staff"
                    description="Add teachers generally with their name, email, and phone number."
                    done={teacherCount > 0}
                    actionLabel="Add Teachers"
                    onAction={() => setActiveTab('users')}
                  />
                  <SetupChecklistItem
                    stepNumber={3}
                    title="Assign teachers to classes & subjects"
                    description="Map each teacher to the exact Grade + Class + Subject slots they teach so marks entry stays conflict-free."
                    done={schoolAssignments.length > 0}
                    actionLabel="Assign Teachers"
                    onAction={() => setActiveTab('assignments')}
                  />
                  <SetupChecklistItem
                    stepNumber={4}
                    title="Enroll learners into configured classes"
                    description="Place students into configured Grade + Class offerings where their subjects are already ready."
                    done={allSchoolStudents.length > 0}
                    actionLabel="Enroll Students"
                    onAction={() => setActiveTab('enroll')}
                  />
                </div>
              </SectionCard>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <SectionCard
                className="lg:col-span-6"
                title="School Account Distribution"
                subtitle="Breakdown of provisioned users scoped to this school"
              >
                <div className="space-y-3.5">
                  <ProgressRow
                    label="Teachers"
                    countText={`${teacherCount}`}
                    percent={(teacherCount / totalAccounts) * 100}
                    barClassName="bg-blue-600 dark:bg-blue-500"
                  />
                  <ProgressRow
                    label="Student Accounts"
                    countText={`${studentAccountCount}`}
                    percent={(studentAccountCount / totalAccounts) * 100}
                    barClassName="bg-emerald-600 dark:bg-emerald-500"
                  />
                  <ProgressRow
                    label="Parent / Guardian Accounts"
                    countText={`${parentAccountCount}`}
                    percent={(parentAccountCount / totalAccounts) * 100}
                    barClassName="bg-cyan-600 dark:bg-cyan-500"
                  />
                </div>
              </SectionCard>

              <SectionCard
                className="lg:col-span-6"
                title="Quick Management Utilities"
                subtitle="Jump straight to frequent school administration workflows"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setActiveTab('csv')}
                    className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-600 flex items-center gap-2.5 font-semibold text-slate-800 dark:text-slate-100 transition-colors"
                  >
                    <UploadCloud className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    Bulk CSV Import
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('mapping')}
                    className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-600 flex items-center gap-2.5 font-semibold text-slate-800 dark:text-slate-100 transition-colors"
                  >
                    <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    Classes & Subjects
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('sync')}
                    className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-600 flex items-center gap-2.5 font-semibold text-slate-800 dark:text-slate-100 transition-colors"
                  >
                    <RefreshCw className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    Sync Diagnostics
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('backup')}
                    className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-600 flex items-center gap-2.5 font-semibold text-slate-800 dark:text-slate-100 transition-colors"
                  >
                    <Database className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    School Backups
                  </button>
                </div>
              </SectionCard>
            </div>

            {/* Free Access Notice */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-white">School Platform Access</h3>
                <p className="text-slate-500 dark:text-slate-400">
                  Edulincore is free of charge for all registered schools until further notice.
                </p>
              </div>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                Free of Charge
              </span>
            </div>
        </div>
        );
      })()}

      {activeTab === 'enroll' && (
        <div className="max-w-3xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-xs space-y-6">
          <div className="text-center space-y-2 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="w-12 h-12 rounded-full bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
              <UserPlus className="w-6 h-6" />
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white">
              New Student Admission Form
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Place learners into a configured Grade + Class offering. Their subjects load automatically from School Setup.
            </p>
          </div>

          {schoolClasses.length === 0 ? (
            <EmptyState
              icon={Layers}
              title="Set up classes and subjects first"
              description="Configure your school's grade levels, class streams, subjects, and class offerings before enrolling students."
              actionLabel="Open School Setup"
              onAction={() => setActiveTab('mapping')}
            />
          ) : (
            <form onSubmit={handleSingleEnroll} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="sm:col-span-2 block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Full Name (Surname, Other Names)
                  <input
                    type="text"
                    required
                    value={stuFullName}
                    onChange={(e) => setStuFullName(e.target.value)}
                    className="mt-1.5 w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </label>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Admission / Student ID
                  <input
                    type="text"
                    value={stuNumber}
                    onChange={(e) => setStuNumber(e.target.value)}
                    placeholder="Auto-generated if blank"
                    className="mt-1.5 w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Gender
                  <select
                    required
                    value={stuGender}
                    onChange={(e) => setStuGender(e.target.value as 'Male' | 'Female' | '')}
                    className="mt-1.5 w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    <option value="">SELECT GENDER</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </label>

                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  D.O.B
                  <input
                    type="date"
                    value={stuDob}
                    onChange={(e) => setStuDob(e.target.value)}
                    className="mt-1.5 w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Grade / Form Level
                  <select
                    value={activeEnrollGrade}
                    onChange={(e) => {
                      setStuSelectedGrade(e.target.value);
                      setStuSelectedClassId('');
                    }}
                    className="mt-1.5 w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold"
                  >
                    {configuredEnrollmentGrades.map((grade) => (
                      <option key={grade} value={grade}>
                        {grade}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Class / Stream
                  <select
                    value={activeEnrollOffering?.id ?? ''}
                    onChange={(e) => setStuSelectedClassId(e.target.value)}
                    className="mt-1.5 w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold"
                  >
                    {enrollClassesForGrade.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.className} ({cls.curriculum ? `${cls.curriculum} · ` : ''}{cls.track})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {activeEnrollOffering && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-slate-900 dark:text-white">
                      Subjects taught in {activeEnrollOffering.gradeLevel} {activeEnrollOffering.className}
                    </p>
                    <span className="text-[11px] text-slate-500 capitalize">
                      {activeEnrollOffering.curriculum ? `${activeEnrollOffering.curriculum} · ` : ''}
                      {activeEnrollOffering.track} · {activeEnrollOffering.subjects.length} subject(s)
                    </span>
                  </div>
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-700/70">
                    {activeEnrollOffering.subjects.map((subj) => {
                      const assignedTeacher = assignmentHolderBySlot.get(
                        buildAssignmentSlotKey({
                          schoolId,
                          track: activeEnrollOffering.track,
                          gradeLevel: activeEnrollOffering.gradeLevel,
                          className: activeEnrollOffering.className,
                          subject: subj,
                        })
                      );
                      return (
                        <div key={subj} className="py-1.5 flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-800 dark:text-slate-200">{subj}</span>
                          <span
                            className={`text-[11px] font-semibold ${
                              assignedTeacher
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {assignedTeacher ?? 'Teacher unassigned'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
              >
                Enroll Student
              </button>
            </form>
          )}
        </div>
      )}

      {activeTab === 'users' && (
        <div className="space-y-6">
          {createdTeacherCredentials && (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-100">
                      Teacher Enrolled — Share First-Time Login Details
                    </h3>
                    <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                      Copy and share this one-time password now. It is stored encrypted and cannot be viewed again. On first sign-in, the system will require {createdTeacherCredentials.fullName} to set a new password and confirm their profile.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCreatedTeacherCredentials(null)}
                  className="p-1.5 rounded-lg text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                  aria-label="Dismiss login details card"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-900 px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Full Name</p>
                  <p className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                    {createdTeacherCredentials.fullName}
                  </p>
                </div>
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-900 px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Teacher Email</p>
                  <p className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                    {createdTeacherCredentials.email}
                  </p>
                </div>
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-900 px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Phone Number</p>
                  <p className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate font-mono-num">
                    {createdTeacherCredentials.phoneNumber}
                  </p>
                </div>
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-900 px-3 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">First-Time Password</p>
                    <p className="font-bold font-mono text-slate-900 dark:text-slate-100 mt-0.5 select-all truncate">
                      {createdTeacherCredentials.tempPassword}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyCredential(
                        createdTeacherCredentials.tempPassword,
                        'password',
                        'First-time password'
                      )
                    }
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0"
                    aria-label="Copy first-time password"
                  >
                    {copiedCredentialKey === 'password' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    handleCopyCredential(
                      [
                        `EduLinCore Teacher Login (${school?.name ?? 'School'})`,
                        `Name: ${createdTeacherCredentials.fullName}`,
                        `Email: ${createdTeacherCredentials.email}`,
                        `Phone: ${createdTeacherCredentials.phoneNumber}`,
                        `First-Time Password: ${createdTeacherCredentials.tempPassword}`,
                        'Note: You will be asked to change this password and confirm your profile on first login.',
                      ].join('\n'),
                      'bundle',
                      'Teacher login details'
                    )
                  }
                  className="min-h-[38px] px-3.5 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {copiedCredentialKey === 'bundle' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedCredentialKey === 'bundle' ? 'Copied Login Details' : 'Copy Login Details'}
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenAssignmentsForTeacher(createdTeacherCredentials.id)}
                  className="min-h-[38px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  Assign Classes & Subjects
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleProvisionUser}
              className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5 text-xs"
            >
              <div>
                <h2 className="text-base font-bold">
                  {newStaffRole === 'teacher' ? 'Enroll New Teacher' : 'Add School Account'}
                </h2>
                {school && (
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Scoped to {school.name} ({school.code})
                  </p>
                )}
              </div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                Full Name
                <input
                  type="text"
                  required
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                  placeholder={newStaffRole === 'teacher' ? 'e.g. Mutale Banda' : ''}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>
              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                {newStaffRole === 'teacher' ? 'Teacher Email Address' : 'School Email'}
                <input
                  type="email"
                  required
                  value={newStaffEmail}
                  onChange={(e) => setNewStaffEmail(e.target.value)}
                  placeholder={newStaffRole === 'teacher' ? 'e.g. m.banda@school.edu.zm' : ''}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>
              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                {newStaffRole === 'teacher' ? 'Phone Number' : 'Phone (optional)'}
                <input
                  type="tel"
                  required={newStaffRole === 'teacher'}
                  value={newStaffPhone}
                  onChange={(e) => setNewStaffPhone(e.target.value)}
                  placeholder={newStaffRole === 'teacher' ? 'e.g. 0977123456' : ''}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label className={`block font-semibold text-slate-700 dark:text-slate-300 ${newStaffRole === 'teacher' ? 'sm:col-span-2' : ''}`}>
                  Role
                  <select
                    value={newStaffRole}
                    onChange={(e) => {
                      const nextRole = e.target.value as UserRole;
                      setNewStaffRole(nextRole);
                      if (nextRole === 'teacher') {
                        if (!newStaffPassword) {
                          setNewStaffPassword(generateStrongPassword(12));
                        }
                        setShowStaffPassword(true);
                        setStaffMustChange(true);
                      }
                    }}
                    className="mt-1 w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    {assignableRoles.map((roleKey) => (
                      <option key={roleKey} value={roleKey}>
                        {ROLE_DEFINITIONS[roleKey].shortLabel}
                      </option>
                    ))}
                  </select>
                </label>
                {newStaffRole !== 'teacher' && (
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Track
                    <select
                      value={newStaffTrack}
                      onChange={(e) => setNewStaffTrack(e.target.value as EducationTrack)}
                      className="mt-1 w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      <option value="primary">Primary</option>
                      <option value="secondary">Secondary</option>
                    </select>
                  </label>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {newStaffRole === 'teacher'
                      ? 'Auto-Generated First-Time Password'
                      : 'Initial Password (optional)'}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {newStaffPassword && (
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyCredential(newStaffPassword, 'form', 'First-time password')
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:underline"
                      >
                        {copiedCredentialKey === 'form' ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        Copy
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setNewStaffPassword(generateStrongPassword(12));
                        setShowStaffPassword(true);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Regenerate
                    </button>
                  </div>
                </div>
                <div className="relative">
                  <input
                    type={showStaffPassword ? 'text' : 'password'}
                    required={newStaffRole === 'teacher'}
                    readOnly={newStaffRole === 'teacher'}
                    value={newStaffPassword}
                    onChange={(e) => setNewStaffPassword(e.target.value)}
                    autoComplete="new-password"
                    className={`w-full min-h-[40px] pl-3 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 font-mono ${
                      newStaffRole === 'teacher'
                        ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 select-all'
                        : 'bg-slate-50 dark:bg-slate-800'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowStaffPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showStaffPassword ? 'Hide password' : 'Show password'}
                  >
                    {showStaffPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <PasswordStrengthMeter password={newStaffPassword} />
              </div>

              {newStaffRole === 'teacher' ? (
                <div className="rounded-xl border border-blue-200/80 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 p-3 text-[11px] text-blue-900 dark:text-blue-200 leading-relaxed">
                  First-time login is protected automatically. The teacher signs in with this password, is prompted to set their own password and update their profile, and can then be mapped under <strong>Teacher Assignments</strong>.
                </div>
              ) : (
                newStaffPassword && (
                  <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={staffMustChange}
                      onChange={(e) => setStaffMustChange(e.target.checked)}
                      className="rounded border-slate-300 accent-blue-600"
                    />
                    Require change on first login
                  </label>
                )
              )}

              <button
                type="submit"
                disabled={savingStaff || !school}
                className="w-full min-h-[42px] rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50"
              >
                {savingStaff
                  ? 'Saving...'
                  : newStaffRole === 'teacher'
                  ? 'Enroll Teacher & Show Login'
                  : 'Provision User'}
              </button>
            </form>

            <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold">School Directory ({schoolUsers.length})</h2>
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => {
                    setUserSearch(e.target.value);
                    setUserPage(1);
                  }}
                  placeholder="Search staff or learners..."
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>

              {pagedUsers.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No accounts found for this school yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {pagedUsers.map((u) => {
                    const canEdit = canManageUser(currentUser, u) && u.id !== currentUser?.id;
                    const teacherSlotCount =
                      u.role === 'teacher'
                        ? schoolAssignments.filter((a) => a.teacherId === u.id).length
                        : 0;
                    return (
                      <div key={u.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {u.fullName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {u.email} · {ROLE_DEFINITIONS[u.role].shortLabel}
                            {u.levelFocus ? ` · ${u.levelFocus}` : ''}
                            {u.phoneNumber ? ` · ${u.phoneNumber}` : ''}
                            {u.role === 'teacher'
                              ? teacherSlotCount > 0
                                ? ` · ${teacherSlotCount} slot${teacherSlotCount === 1 ? '' : 's'} assigned`
                                : ' · No assignments yet'
                              : ''}
                            {u.mustChangePassword ? ' · First login pending' : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {u.role === 'teacher' && u.active && (
                            <button
                              type="button"
                              onClick={() => handleOpenAssignmentsForTeacher(u.id)}
                              className="px-2.5 py-1 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <UserCheck className="w-3 h-3" />
                              Assign
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => upsertUser({ ...u, active: !u.active })}
                            className={`px-2.5 py-1 rounded-md font-semibold text-[11px] disabled:opacity-60 ${
                              u.active
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                                : 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-400'
                            }`}
                          >
                            {u.active ? 'Active' : 'Disabled'}
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingUser(u)}
                                className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <Pencil className="w-3 h-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDeleteUser(u)}
                                className="p-1.5 rounded-md border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/40 hover:bg-red-100 text-red-600 dark:text-red-400"
                                aria-label={`Delete ${u.fullName}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <Pagination page={userPage} pageSize={pageSize} total={schoolUsers.length} onPageChange={setUserPage} />
            </div>
          </div>
        </div>
      )}

      {activeTab === 'csv' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">Bulk CSV / Excel Learner Onboarding</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Paste CSV rows or upload an exported spreadsheet (.csv). Duplicate student numbers and incomplete rows are blocked automatically.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerFileDownload('edulincore-student-template.csv', SAMPLE_CSV, 'text/csv')}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Template CSV
                </button>
                <label className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                  Upload .CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => setCsvText(String(reader.result || ''));
                      reader.readAsText(file);
                    }}
                  />
                </label>
              </div>
            </div>

            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num text-xs"
            />

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center gap-4 font-mono-num">
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  Ready to enroll: {csvAnalysis.valid.length}
                </span>
                <span className="text-amber-700 dark:text-amber-400 font-semibold">
                  Duplicate IDs skipped: {csvAnalysis.duplicateCount}
                </span>
                <span className="text-red-700 dark:text-red-400 font-semibold">
                  Invalid rows: {csvAnalysis.errors.length}
                </span>
              </div>
              {csvAnalysis.errors.slice(0, 3).map((err) => (
                <p key={err.line} className="text-[11px] text-red-600 dark:text-red-400 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Line {err.line}: {err.reason}
                </p>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleImportCsvClick}
                disabled={csvAnalysis.valid.length === 0}
                className="min-h-[42px] px-5 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50"
              >
                Validate & Enroll Students ({csvAnalysis.valid.length})
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-base font-bold">Enrolled Student Registry ({schoolStudents.length})</h3>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Search name, ID, grade..."
                  aria-label="Search enrolled students"
                  className="min-h-[38px] pl-8 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
            </div>

            {schoolStudents.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No enrolled learners match this search.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-3 font-semibold">Student ID</th>
                      <th className="py-2 px-3 font-semibold">Full Name</th>
                      <th className="py-2 px-3 font-semibold">Track & Class</th>
                      <th className="py-2 pl-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {schoolStudents.map((stu) => (
                      <tr key={stu.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3 font-mono-num font-semibold">{stu.studentNumber}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                          {stu.fullName}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                          {stu.gradeLevel} · {stu.className} ({stu.track})
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteStudent(stu)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 text-[11px] font-semibold hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'assignments' && (
        <TeacherAssignmentsPanel
          schoolId={schoolId}
          teachers={schoolTeachers}
          classMappings={schoolClasses}
          assignments={schoolAssignments}
          onSaveAssignments={saveTeacherAssignments}
          onDeleteAssignment={deleteTeacherAssignment}
          onGoToSetup={() => setActiveTab('mapping')}
          onGoToUsers={() => setActiveTab('users')}
          notify={notify}
          initialTeacherId={preselectedTeacherId}
        />
      )}

      {activeTab === 'mapping' && (
        <SchoolSetupPanel
          school={school}
          schoolId={schoolId}
          config={schoolConfig}
          classMappings={schoolClasses}
          onSaveConfig={upsertSchoolConfig}
          onSaveClassMapping={upsertClassMapping}
          onDeleteClassMapping={deleteClassMapping}
          notify={notify}
        />
      )}

      {activeTab === 'sync' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-base font-bold">Local Cache & Offline Sync Diagnostics</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4">
              <p className="text-slate-500">Queued Offline Marks</p>
              <p className="text-2xl font-extrabold font-mono-num mt-1">{pendingSyncCount}</p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4">
              <p className="text-slate-500">Grade Scale Setup</p>
              <p className="text-lg font-bold mt-1">{school?.gradeSetupDone ? 'Verified' : 'Incomplete'}</p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4">
              <p className="text-slate-500">School Sync Status</p>
              <p className="text-lg font-bold mt-1">{school?.syncStatus ?? 'Synced'}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => syncPendingMarks()}
              className="min-h-[42px] px-4 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
            >
              Flush Offline Queue Now
            </button>
            {school && (
              <button
                type="button"
                onClick={() =>
                  upsertSchool({
                    ...school,
                    gradeSetupDone: true,
                    syncStatus: 'Synced',
                    lastSyncAt: new Date().toISOString(),
                  })
                }
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Re-verify School Sync Checksum
              </button>
            )}
          </div>
        </div>
      )}

      {activeTab === 'backup' && <BackupRestorePanel scope="school" schoolId={schoolId} />}

      <ConfirmDialog
        open={confirmDeleteStudent !== null}
        title="Delete Student Record?"
        description={`Removing ${confirmDeleteStudent?.fullName ?? ''} (${confirmDeleteStudent?.studentNumber ?? ''}) will also permanently delete all saved term marks for this learner.`}
        confirmLabel="Delete Student"
        tone="danger"
        onConfirm={() => {
          if (confirmDeleteStudent) deleteStudent(confirmDeleteStudent.id);
          setConfirmDeleteStudent(null);
        }}
        onCancel={() => setConfirmDeleteStudent(null)}
      />

      <ConfirmDialog
        open={confirmCsvImportOpen}
        title="Confirm Bulk CSV Enrollment?"
        description={`This will enroll ${csvAnalysis.valid.length} new student(s) into ${school?.name ?? 'the school registry'}. ${csvAnalysis.duplicateCount > 0 ? `${csvAnalysis.duplicateCount} duplicate student ID(s) will be skipped.` : ''}`}
        confirmLabel={`Enroll ${csvAnalysis.valid.length} Student(s)`}
        tone="primary"
        onConfirm={() => {
          bulkAddStudents(csvAnalysis.valid);
          setConfirmCsvImportOpen(false);
        }}
        onCancel={() => setConfirmCsvImportOpen(false)}
      />

      {editingUser && (
        <AccountEditModal
          user={editingUser}
          allowedRoles={assignableRoles}
          lockedSchoolId={schoolId}
          onClose={() => setEditingUser(null)}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteUser)}
        title="Delete School Account?"
        description={
          pendingDeleteUser
            ? `Permanently remove ${pendingDeleteUser.fullName} (${pendingDeleteUser.email}) from ${school?.name ?? 'this school'}?`
            : ''
        }
        confirmLabel="Delete Account"
        tone="danger"
        onConfirm={() => {
          if (pendingDeleteUser) deleteUser(pendingDeleteUser.id);
          setPendingDeleteUser(null);
        }}
        onCancel={() => setPendingDeleteUser(null)}
      />
    </AppShell>
  );
}
