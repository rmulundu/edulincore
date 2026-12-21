export type UserRole =
  | 'system_admin'
  | 'provincial_officer'
  | 'debs_officer'
  | 'headteacher'
  | 'school_it'
  | 'teacher'
  | 'student'
  | 'parent';

export type SchoolLevel = 'Primary' | 'Secondary' | 'Combined';
export type EducationTrack = 'primary' | 'secondary';
export type CurriculumType = 'OBC' | 'CBC';

export interface RoleDefinition {
  role: UserRole;
  label: string;
  shortLabel: string;
  scope: string;
  description: string;
  permissions: Permission[];
}

export type Permission =
  | 'manage_global_config'
  | 'manage_rbac'
  | 'view_audit_logs'
  | 'manage_calendar'
  | 'backup_restore_global'
  | 'backup_restore_school'
  | 'view_province_analytics'
  | 'export_province_reports'
  | 'view_district_analytics'
  | 'moderate_exams'
  | 'manage_school_users'
  | 'bulk_onboard_csv'
  | 'manage_class_mapping'
  | 'enter_grades'
  | 'bulk_upload_grades'
  | 'view_own_results'
  | 'download_result_slip'
  | 'view_children_results'
  | 'message_teachers';

export interface UserAccount {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  schoolId?: number;
  province?: string;
  district?: string;
  studentId?: string;
  childrenIds?: string[];
  levelFocus?: EducationTrack;
  phoneNumber?: string;
  passwordHash?: string;
  passwordSalt?: string;
  mustChangePassword?: boolean;
  active: boolean;
}

export interface AcademicCalendar {
  academicYear: string;
  currentTerm: 'Term 1' | 'Term 2' | 'Term 3';
  termStartDate: string;
  termEndDate: string;
  marksEntryDeadline: string;
  moderationWindowOpen: boolean;
  resultsPublished: boolean;
  autoBackupSchedule: 'off' | 'daily' | 'weekly';
  lastAutoBackupAt: string | null;
}

export interface School {
  id: number;
  code: string;
  name: string;
  level: SchoolLevel;
  district: string;
  province: string;
  complianceScore: number;
  gradeSetupDone: boolean;
  lastSyncAt: string;
  syncStatus: 'Synced' | 'Pending Queue' | 'Attention';
  studentCount: number;
  teacherCount: number;
}

export interface SchoolGradeLevelConfig {
  id: string;
  curriculum: CurriculumType;
  track: EducationTrack;
  name: string; // e.g. 'FORM 1', 'GRADE 12'
}

export interface SchoolSubjectConfig {
  id: string;
  curriculum: CurriculumType;
  track: EducationTrack;
  name: string; // e.g. 'MATHEMATICS', 'ICT'
}

export interface SchoolAcademicConfig {
  schoolId: number;
  enabledCurricula: CurriculumType[];
  gradeLevels: SchoolGradeLevelConfig[];
  classes: string[]; // Independent stream/class names e.g. ['BLUE', 'RED', 'GREEN', 'A']
  subjects: SchoolSubjectConfig[];
  updatedAt: string;
}

export interface ClassMapping {
  id: string;
  schoolId: number;
  track: EducationTrack;
  curriculum?: CurriculumType;
  gradeLevel: string; // e.g. 'GRADE 7', 'FORM 1', 'GRADE 12'
  className: string; // e.g. 'BLUE', 'RED', 'GREEN', 'A'
  classTeacherId?: string;
  subjects: string[];
}

export interface TeacherAssignment {
  id: string;
  teacherId: string;
  teacherName: string;
  schoolId: number;
  track: EducationTrack;
  gradeLevel: string;
  className: string;
  subject: string;
  isHod?: boolean;
}

export interface StudentRecord {
  id: string;
  studentNumber: string;
  fullName: string;
  gender: 'Male' | 'Female';
  schoolId: number;
  track: EducationTrack;
  gradeLevel: string;
  className: string;
  parentId?: string;
  attendanceRate: number;
  daysPresent: number;
  daysTotal: number;
  conductRating: 'Exemplary' | 'Good' | 'Satisfactory' | 'Needs Review';
  feeStatus: 'Cleared' | 'Partial Balance' | 'Balance Due';
  feeBalanceZmw: number;
}

export interface GradeMark {
  id: string;
  studentId: string;
  schoolId: number;
  track: EducationTrack;
  academicYear: string;
  term: 'Term 1' | 'Term 2' | 'Term 3';
  subject: string;
  ca1: number; // Continuous Assessment 1 (0-100)
  ca2: number; // Continuous Assessment 2 (0-100)
  examScore: number; // End of Term Exam (0-100)
  finalScore: number; // Weighted final score (0-100)
  gradeCode: string; // Primary: 1-4 or A-D; Secondary ECZ: 1-9 (Distinction..Fail)
  gradeLabel: string;
  gpaPoints: number;
  teacherRemark: string;
  updatedAt: string;
  updatedBy: string;
  pendingSync?: boolean;
}

export interface ModerationSubmission {
  id: string;
  schoolId: number;
  schoolName: string;
  district: string;
  province: string;
  track: EducationTrack;
  gradeLevel: string;
  term: 'Term 1' | 'Term 2' | 'Term 3';
  candidatesCount: number;
  passRate: number;
  meanScore: number;
  submittedBy: string;
  submittedAt: string;
  status: 'Pending Review' | 'Approved' | 'Returned for Correction';
  moderatorNote: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  target: string;
  details: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface ParentMessage {
  id: string;
  parentId: string;
  parentName: string;
  teacherId: string;
  teacherName: string;
  studentId: string;
  studentName: string;
  senderRole: 'parent' | 'teacher';
  body: string;
  sentAt: string;
  read: boolean;
}

export interface BackupSnapshot {
  id: string;
  createdAt: string;
  createdBy: string;
  scope: 'global' | 'school';
  schoolId?: number;
  label: string;
  type: 'manual' | 'scheduled';
  checksum: string;
  recordCounts: {
    schools: number;
    users: number;
    students: number;
    marks: number;
    auditLogs: number;
  };
  payloadJson: string;
}

export interface SchoolExamStat {
  id: string;
  schoolId: number;
  schoolName: string;
  schoolCode: string;
  district: string;
  province: string;
  track: EducationTrack;
  gradeLevel: string;
  term: 'Term 1' | 'Term 2' | 'Term 3';
  enteredBoys: number;
  enteredGirls: number;
  satBoys: number;
  satGirls: number;
  absentBoys: number;
  absentGirls: number;
  passedBoys: number;
  passedGirls: number;
  distinctions: number;
  merits: number;
  credits: number;
  passes: number;
  fails: number;
  meanScore: number;
}

export interface SubjectExamStat {
  id: string;
  schoolId: number;
  schoolName: string;
  district: string;
  track: EducationTrack;
  term: 'Term 1' | 'Term 2' | 'Term 3';
  subject: string;
  enteredBoys: number;
  enteredGirls: number;
  satBoys: number;
  satGirls: number;
  passedBoys: number;
  passedGirls: number;
  distinctions: number;
  merits: number;
  credits: number;
  passes: number;
  fails: number;
  meanScore: number;
}

export interface AppDatabaseState {
  version: number;
  calendar: AcademicCalendar;
  schools: School[];
  users: UserAccount[];
  schoolConfigs: SchoolAcademicConfig[];
  classMappings: ClassMapping[];
  teacherAssignments: TeacherAssignment[];
  students: StudentRecord[];
  marks: GradeMark[];
  moderations: ModerationSubmission[];
  schoolExamStats: SchoolExamStat[];
  subjectExamStats: SubjectExamStat[];
  auditLogs: AuditLogEntry[];
  messages: ParentMessage[];
  backups: BackupSnapshot[];
}
