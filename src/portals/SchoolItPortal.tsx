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
  Wallet,
  Send,
  Trash2,
  Search,
  AlertTriangle,
  Pencil,
  Eye,
  EyeOff,
  GraduationCap,
  ClipboardList,
} from 'lucide-react';
import { AppShell, type NavItem } from '../components/AppShell';
import { AccountEditModal } from '../components/AccountEditModal';
import { BackupRestorePanel } from '../components/BackupRestorePanel';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  DashboardHeader,
  ProgressRow,
  SectionCard,
  SetupChecklistItem,
  StatTile,
} from '../components/DashboardPrimitives';
import { Pagination } from '../components/Pagination';
import { PasswordStrengthMeter } from '../components/PasswordStrengthMeter';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import {
  canManageUser,
  getAssignableRolesForActor,
  ROLE_DEFINITIONS,
} from '../services/rbacService';
import type { EducationTrack, StudentRecord, UserAccount, UserRole } from '../types';
import { parseCsvText, triggerFileDownload } from '../utils/csv';
import {
  generateSalt,
  generateStrongPassword,
  getPasswordStrength,
  hashPassword,
} from '../utils/passwordUtils';

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: Home },
  { id: 'enroll', label: 'Enroll New Student', shortLabel: 'Enroll', icon: UserPlus, group: 'STUDENTS' },
  { id: 'csv', label: 'Manage & Bulk CSV', shortLabel: 'Students', icon: UploadCloud, group: 'STUDENTS' },
  { id: 'users', label: 'Provision Staff & Users', shortLabel: 'Teachers', icon: Users, group: 'TEACHERS' },
  { id: 'mapping', label: 'Classes & Subjects', shortLabel: 'Setup', icon: Layers, group: 'SCHOOL SETUP' },
  { id: 'sync', label: 'Local Sync Diagnostics', shortLabel: 'Sync', icon: RefreshCw, group: 'SCHOOL SETUP' },
  { id: 'backup', label: 'School Backups', shortLabel: 'Backups', icon: Database, group: 'EXAMS & REPORTS' },
];

const SAMPLE_CSV = `student_number,full_name,gender,track,grade_level,class_name
MBS-2026-088,Mulenga Kaluba,Female,primary,GRADE 7,BLUE
MBS-2026-089,Chisomo Phiri,Male,primary,GRADE 7,BLUE
MBS-2026-240,Luyando Banda,Female,secondary,GRADE 10,10 GREEN`;

export default function SchoolItPortal() {
  const {
    db,
    currentUser,
    pendingSyncCount,
    upsertUser,
    deleteUser,
    upsertClassMapping,
    deleteClassMapping,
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
  const [confirmDeleteClass, setConfirmDeleteClass] = useState<{ id: string; label: string } | null>(null);
  const [confirmCsvImportOpen, setConfirmCsvImportOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [pendingDeleteUser, setPendingDeleteUser] = useState<UserAccount | null>(null);

  // Payment Evidence form state
  const [invoiceType, setInvoiceType] = useState('General payment');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentDate, setPaymentDate] = useState('2026-12-18');
  const [paymentNotes, setPaymentNotes] = useState('');

  // New Student Admission form state
  const [stuNumber, setStuNumber] = useState('');
  const [stuFullName, setStuFullName] = useState('');
  const [stuGender, setStuGender] = useState<'Male' | 'Female' | ''>('');
  const [stuDob, setStuDob] = useState('');
  const [stuTrack, setStuTrack] = useState<EducationTrack>('primary');
  const [stuGrade, setStuGrade] = useState('GRADE 7');
  const [stuClass, setStuClass] = useState('BLUE');

  // Provision User state
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffPhone, setNewStaffPhone] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<UserRole>('teacher');
  const [newStaffTrack, setNewStaffTrack] = useState<EducationTrack>('primary');
  const [newStaffPassword, setNewStaffPassword] = useState('');
  const [showStaffPassword, setShowStaffPassword] = useState(false);
  const [staffMustChange, setStaffMustChange] = useState(true);
  const [savingStaff, setSavingStaff] = useState(false);

  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [newGradeLevel, setNewGradeLevel] = useState('GRADE 8');
  const [newClassName, setNewClassName] = useState('8A');
  const [newClassTrack, setNewClassTrack] = useState<EducationTrack>('secondary');
  const [newClassSubjects, setNewClassSubjects] = useState(
    'MATHEMATICS, ENGLISH LANGUAGE, INTEGRATED SCIENCE, SOCIAL STUDIES'
  );

  const schoolUsers = useMemo(() => {
    const q = debouncedUserSearch.trim().toLowerCase();
    return db.users.filter((u) => {
      if (u.schoolId !== schoolId) return false;
      if (!q) return true;
      return u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    });
  }, [db.users, schoolId, debouncedUserSearch]);

  const schoolClasses = useMemo(
    () => db.classMappings.filter((c) => c.schoolId === schoolId),
    [db.classMappings, schoolId]
  );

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
    const valid: StudentRecord[] = [];
    const errors: { line: number; reason: string }[] = [];
    let duplicateCount = 0;

    parsedCsv.rows.forEach((r, idx) => {
      const num = (r.student_number || '').trim();
      const name = (r.full_name || '').trim();
      const grade = (r.grade_level || '').trim();
      const cls = (r.class_name || '').trim();
      if (!num || !name || !grade || !cls) {
        errors.push({ line: idx + 2, reason: 'Missing required field (student_number, full_name, grade_level, or class_name)' });
        return;
      }
      const key = num.toLowerCase();
      if (existingIds.has(key) || seenInCsv.has(key)) {
        duplicateCount += 1;
        return;
      }
      seenInCsv.add(key);
      valid.push({
        id: `stu_csv_${Date.now()}_${idx}`,
        studentNumber: num,
        fullName: name,
        gender: r.gender?.toLowerCase().startsWith('f') ? 'Female' : 'Male',
        schoolId,
        track: r.track?.toLowerCase() === 'secondary' ? 'secondary' : 'primary',
        gradeLevel: grade.toUpperCase(),
        className: cls.toUpperCase(),
        attendanceRate: 95,
        daysPresent: 57,
        daysTotal: 60,
        conductRating: 'Good',
        feeStatus: 'Cleared',
        feeBalanceZmw: 0,
      });
    });

    return { valid, errors, duplicateCount };
  }, [parsedCsv.rows, db.students, schoolId]);

  const handlePaymentEvidenceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(paymentAmount);
    if (!Number.isFinite(amt) || amt <= 0 || !paymentRef.trim()) {
      notify('Enter a valid positive payment amount and transaction reference.', 'warning');
      return;
    }
    if (school) {
      upsertSchool({
        ...school,
        paymentStatus: 'Paid',
      });
    }
    notify(`Payment evidence (${paymentRef.trim()}) submitted for verification.`, 'success');
    setPaymentAmount('');
    setPaymentRef('');
    setPaymentNotes('');
  };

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
    if (!stuFullName.trim() || !stuGender || !stuGrade.trim() || !stuClass.trim()) {
      notify('Please fill in learner full name, gender, grade, and class.', 'warning');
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
      track: stuTrack,
      gradeLevel: stuGrade.trim().toUpperCase(),
      className: stuClass.trim().toUpperCase(),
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

  const handleProvisionUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !school) {
      notify('Your account is not linked to a registered school yet.', 'error');
      return;
    }
    const name = newStaffName.trim();
    const email = newStaffEmail.trim().toLowerCase();
    if (!name || !email || !email.includes('@')) {
      notify('Enter both full name and a valid school email.', 'warning');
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
    if (newStaffPassword) {
      const strength = getPasswordStrength(newStaffPassword);
      if (newStaffPassword.length < 8 || strength.score < 2) {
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
        phoneNumber: newStaffPhone.trim() || undefined,
        role: newStaffRole,
        schoolId,
        district: school.district,
        province: school.province,
        levelFocus: newStaffTrack,
        mustChangePassword: newStaffPassword ? staffMustChange : false,
        active: true,
      };
      if (newStaffPassword) {
        const salt = generateSalt();
        account.passwordSalt = salt;
        account.passwordHash = await hashPassword(newStaffPassword, salt);
      }
      if (upsertUser(account)) {
        setNewStaffName('');
        setNewStaffEmail('');
        setNewStaffPhone('');
        setNewStaffPassword('');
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

  const handleSaveClassMapping = (e: React.FormEvent) => {
    e.preventDefault();
    const subjects = newClassSubjects
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const grade = newGradeLevel.trim().toUpperCase();
    const clsName = newClassName.trim().toUpperCase();
    if (!grade || !clsName || subjects.length === 0) {
      notify('Enter grade level, class name, and at least one subject.', 'warning');
      return;
    }
    const duplicateClass = schoolClasses.some(
      (c) => c.track === newClassTrack && c.gradeLevel === grade && c.className === clsName
    );
    if (duplicateClass) {
      notify(`Class ${grade} ${clsName} already exists for ${newClassTrack}.`, 'warning');
      return;
    }
    upsertClassMapping({
      id: `cls_${Date.now()}`,
      schoolId,
      track: newClassTrack,
      gradeLevel: grade,
      className: clsName,
      subjects,
    });
    setNewClassName('');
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
          (allSchoolStudents.length > 0 ? 1 : 0) +
          (school?.gradeSetupDone ? 1 : 0);

        return (
          <div className="space-y-6">
            <DashboardHeader
              scopeLabel={isHeadteacher ? 'School Executive Tier' : 'School IT Operations Tier'}
              metaText={
                school
                  ? `${school.code} · ${db.calendar.currentTerm} ${db.calendar.academicYear}`
                  : `${db.calendar.currentTerm} ${db.calendar.academicYear}`
              }
              title={isHeadteacher ? 'Headteacher Dashboard' : 'School IT Dashboard'}
              subtitle={
                isHeadteacher
                  ? 'Oversee school staff, learner enrollments, configured classes, and examination readiness.'
                  : 'Configure classes and subjects, onboard staff and learners via CSV, monitor sync status, and manage backups.'
              }
              actions={
                <>
                  <button
                    type="button"
                    onClick={() => setActiveTab('users')}
                    className="min-h-[40px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Users className="w-4 h-4" />
                    Add Staff / User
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
                label="School Accounts"
                value={allSchoolUsers.length}
                icon={Users}
                tone="primary"
                actionLabel="Manage directory"
                onClick={() => setActiveTab('users')}
              />
              <StatTile
                label="Enrolled Students"
                value={allSchoolStudents.length}
                icon={GraduationCap}
                actionLabel="Open registry"
                onClick={() => setActiveTab('csv')}
              />
              <StatTile
                label="Configured Classes"
                value={schoolClasses.length}
                icon={Layers}
                actionLabel="Classes & subjects"
                onClick={() => setActiveTab('mapping')}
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
                    title="Configure classes & subjects"
                    description="Create Primary (Grades 1–7) or Secondary (Forms 1–6 / Grades 10–12) classes."
                    done={schoolClasses.length > 0}
                    actionLabel="Set Up Classes"
                    onAction={() => setActiveTab('mapping')}
                  />
                  <SetupChecklistItem
                    stepNumber={2}
                    title="Add teachers & school staff"
                    description="Provision accounts for teachers, students, and parents within this school."
                    done={teacherCount > 0}
                    actionLabel="Add Teachers"
                    onAction={() => setActiveTab('users')}
                  />
                  <SetupChecklistItem
                    stepNumber={3}
                    title="Enroll learners"
                    description="Register students individually or import an entire roster via CSV."
                    done={allSchoolStudents.length > 0}
                    actionLabel="Enroll Students"
                    onAction={() => setActiveTab('enroll')}
                  />
                  <SetupChecklistItem
                    stepNumber={4}
                    title="Verify grading & sync readiness"
                    description="Confirm ECZ grade-scale configuration and check offline queue health."
                    done={Boolean(school?.gradeSetupDone)}
                    actionLabel="Open Sync"
                    onAction={() => setActiveTab('sync')}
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

            {/* School Account & Billing */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-400 flex items-center justify-center">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">School Account</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Current plan and payment information
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-2.5 py-1 rounded-md text-xs font-bold ${
                    school?.paymentStatus === 'Paid'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                      : 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-400'
                  }`}
                >
                  {school?.paymentStatus ?? 'Unpaid'}
                </span>
                <button
                  type="button"
                  onClick={() => document.getElementById('payment-evidence-form')?.scrollIntoView({ behavior: 'smooth' })}
                  className="min-h-[36px] px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  Make Payment
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">AMOUNT DUE</p>
                <p className="text-lg font-extrabold font-mono-num mt-1">K150.00</p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">AMOUNT PAID</p>
                <p className="text-lg font-extrabold font-mono-num mt-1">
                  {school?.paymentStatus === 'Paid' ? 'K150.00' : 'K0.00'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">OUTSTANDING BALANCE</p>
                <p className="text-lg font-extrabold font-mono-num text-red-600 dark:text-red-400 mt-1">
                  {school?.paymentStatus === 'Paid' ? 'K0.00' : 'K150.00'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">CURRENT PLAN</p>
                <p className="text-base font-extrabold mt-1">{school?.pricingPlan ?? 'Starter Promotion'}</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400">
              <strong className="text-slate-800 dark:text-slate-200">Plan Charge:</strong> K150.00 ·{' '}
              <strong className="text-slate-800 dark:text-slate-200">Plan Code:</strong> starter_promotion ·{' '}
              <strong className="text-slate-800 dark:text-slate-200">Billing:</strong> Term ·{' '}
              <strong className="text-slate-800 dark:text-slate-200">Last Payment:</strong> 14 Sep 2026
            </p>

            <form
              id="payment-evidence-form"
              onSubmit={handlePaymentEvidenceSubmit}
              className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3"
            >
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">Submit Payment Evidence</h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Record a transaction so an administrator can verify it against the school account.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Invoice
                  <select
                    value={invoiceType}
                    onChange={(e) => setInvoiceType(e.target.value)}
                    className="mt-1 w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="General payment">General payment</option>
                    <option value="Term 2 Subscription">Term 2 Subscription</option>
                  </select>
                </label>
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Amount
                  <input
                    type="number"
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    placeholder="150.00"
                    className="mt-1 w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono-num"
                  />
                </label>
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Transaction Reference
                  <input
                    type="text"
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    placeholder="MM-2026-8841"
                    className="mt-1 w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono-num"
                  />
                </label>
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Payment Date
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="mt-1 w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono-num"
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Message or Notes
                <textarea
                  rows={2}
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  placeholder="Optional payment details"
                  className="mt-1 w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </label>

              <button
                type="submit"
                className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                <Send className="w-3.5 h-3.5" />
                Submit for Verification
              </button>
            </form>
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
              Register learner credentials seamlessly into the school database system.
            </p>
          </div>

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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Track
                <select
                  value={stuTrack}
                  onChange={(e) => setStuTrack(e.target.value as EducationTrack)}
                  className="mt-1.5 w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="primary">Primary (CBC G1–6 · OBC G1–7)</option>
                  <option value="secondary">Secondary (CBC Forms 1–6 · OBC G10–12)</option>
                </select>
              </label>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Grade / Form
                <input
                  type="text"
                  required
                  list={stuTrack === 'primary' ? 'zm-primary-grades' : 'zm-secondary-grades'}
                  value={stuGrade}
                  onChange={(e) => setStuGrade(e.target.value)}
                  placeholder={stuTrack === 'primary' ? 'e.g. Grade 6 or Grade 7' : 'e.g. Form 1 or Grade 11'}
                  className="mt-1.5 w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
                <datalist id="zm-primary-grades">
                  <option value="Grade 1" />
                  <option value="Grade 2" />
                  <option value="Grade 3" />
                  <option value="Grade 4" />
                  <option value="Grade 5" />
                  <option value="Grade 6" />
                  <option value="Grade 7" />
                </datalist>
                <datalist id="zm-secondary-grades">
                  <option value="Form 1" />
                  <option value="Form 2" />
                  <option value="Form 3" />
                  <option value="Form 4" />
                  <option value="Form 5" />
                  <option value="Form 6" />
                  <option value="Grade 10" />
                  <option value="Grade 11" />
                  <option value="Grade 12" />
                </datalist>
              </label>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Class
                <input
                  type="text"
                  required
                  value={stuClass}
                  onChange={(e) => setStuClass(e.target.value)}
                  className="mt-1.5 w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </label>
            </div>

            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
            >
              Enroll Student
            </button>
          </form>
        </div>
      )}

      {activeTab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleProvisionUser}
            className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5 text-xs"
          >
            <div>
              <h2 className="text-base font-bold">Add School Account</h2>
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
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </label>
            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              School Email
              <input
                type="email"
                required
                value={newStaffEmail}
                onChange={(e) => setNewStaffEmail(e.target.value)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </label>
            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Phone (optional)
              <input
                type="tel"
                value={newStaffPhone}
                onChange={(e) => setNewStaffPhone(e.target.value)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </label>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                Role
                <select
                  value={newStaffRole}
                  onChange={(e) => setNewStaffRole(e.target.value as UserRole)}
                  className="mt-1 w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  {assignableRoles.map((roleKey) => (
                    <option key={roleKey} value={roleKey}>
                      {ROLE_DEFINITIONS[roleKey].shortLabel}
                    </option>
                  ))}
                </select>
              </label>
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
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Initial Password (optional)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setNewStaffPassword(generateStrongPassword(12));
                    setShowStaffPassword(true);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                >
                  <RefreshCw className="w-3 h-3" />
                  Generate
                </button>
              </div>
              <div className="relative">
                <input
                  type={showStaffPassword ? 'text' : 'password'}
                  value={newStaffPassword}
                  onChange={(e) => setNewStaffPassword(e.target.value)}
                  autoComplete="new-password"
                  className="w-full min-h-[40px] pl-3 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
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
            {newStaffPassword && (
              <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={staffMustChange}
                  onChange={(e) => setStaffMustChange(e.target.checked)}
                  className="rounded border-slate-300 accent-blue-600"
                />
                Require change on first login
              </label>
            )}
            <button
              type="submit"
              disabled={savingStaff || !school}
              className="w-full min-h-[42px] rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50"
            >
              {savingStaff ? 'Saving...' : 'Provision User'}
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
                  return (
                    <div key={u.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {u.fullName}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {u.email} · {ROLE_DEFINITIONS[u.role].shortLabel}
                          {u.levelFocus ? ` · ${u.levelFocus}` : ''}
                          {u.phoneNumber ? ` · ${u.phoneNumber}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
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

      {activeTab === 'mapping' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveClassMapping}
            className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5"
          >
            <h2 className="text-base font-bold">Configure Class & Subject Mapping</h2>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="block font-semibold">
                Track
                <select
                  value={newClassTrack}
                  onChange={(e) => setNewClassTrack(e.target.value as EducationTrack)}
                  className="mt-1 w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="primary">Primary (CBC G1–6 · OBC G1–7)</option>
                  <option value="secondary">Secondary (CBC Forms 1–6 · OBC G10–12)</option>
                </select>
              </label>
              <label className="block font-semibold">
                Grade / Form Level
                <input
                  type="text"
                  required
                  list={newClassTrack === 'primary' ? 'zm-map-primary-grades' : 'zm-map-secondary-grades'}
                  value={newGradeLevel}
                  onChange={(e) => setNewGradeLevel(e.target.value)}
                  placeholder={newClassTrack === 'primary' ? 'e.g. Grade 6 or Grade 7' : 'e.g. Form 1 or Grade 11'}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <datalist id="zm-map-primary-grades">
                  <option value="Grade 1" />
                  <option value="Grade 2" />
                  <option value="Grade 3" />
                  <option value="Grade 4" />
                  <option value="Grade 5" />
                  <option value="Grade 6" />
                  <option value="Grade 7" />
                </datalist>
                <datalist id="zm-map-secondary-grades">
                  <option value="Form 1" />
                  <option value="Form 2" />
                  <option value="Form 3" />
                  <option value="Form 4" />
                  <option value="Form 5" />
                  <option value="Form 6" />
                  <option value="Grade 10" />
                  <option value="Grade 11" />
                  <option value="Grade 12" />
                </datalist>
              </label>
            </div>
            <label className="block text-xs font-semibold">
              Stream / Class Name
              <input
                type="text"
                required
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                placeholder="e.g. 8A or BLUE"
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </label>
            <label className="block text-xs font-semibold">
              Subjects (comma-separated)
              <textarea
                rows={3}
                value={newClassSubjects}
                onChange={(e) => setNewClassSubjects(e.target.value)}
                className="mt-1 w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </label>
            <button
              type="submit"
              className="w-full min-h-[42px] rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
            >
              Save Class Mapping
            </button>
          </form>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-bold">Configured Classes ({schoolClasses.length})</h2>
            <div className="space-y-3">
              {schoolClasses.map((cls) => (
                <div
                  key={cls.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold">
                      {cls.gradeLevel} · {cls.className}
                    </p>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 uppercase">
                        {cls.track}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteClass({
                            id: cls.id,
                            label: `${cls.gradeLevel} ${cls.className}`,
                          })
                        }
                        aria-label={`Delete class ${cls.gradeLevel} ${cls.className}`}
                        className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {cls.subjects.join(' · ')}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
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
        open={confirmDeleteClass !== null}
        title="Delete Class Mapping?"
        description={`Are you sure you want to remove ${confirmDeleteClass?.label ?? ''} from the school class setup?`}
        confirmLabel="Delete Class"
        tone="danger"
        onConfirm={() => {
          if (confirmDeleteClass) deleteClassMapping(confirmDeleteClass.id);
          setConfirmDeleteClass(null);
        }}
        onCancel={() => setConfirmDeleteClass(null)}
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
