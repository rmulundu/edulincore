import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './config';
import type {
  AcademicCalendar,
  AppDatabaseState,
  AuditLogEntry,
  ClassMapping,
  GradeMark,
  ModerationSubmission,
  ParentMessage,
  School,
  SchoolAcademicConfig,
  SchoolGradeLevelConfig,
  SchoolSubjectConfig,
  StudentRecord,
  TeacherAssignment,
  UserAccount,
} from '../types';

export interface WorkspaceMeta {
  ownerUid: string;
  ownerEmail: string;
  displayName: string;
  seeded: boolean;
}

export interface WorkspaceSnapshotCallbacks {
  onWorkspaceMeta?: (meta: WorkspaceMeta) => void;
  onCalendar?: (calendar: AcademicCalendar) => void;
  onSchools?: (schools: School[]) => void;
  onDirectory?: (users: UserAccount[]) => void;
  onSchoolConfigs?: (configs: SchoolAcademicConfig[]) => void;
  onClassMappings?: (mappings: ClassMapping[]) => void;
  onTeacherAssignments?: (assignments: TeacherAssignment[]) => void;
  onStudents?: (students: StudentRecord[]) => void;
  onMarks?: (marks: GradeMark[]) => void;
  onModerations?: (moderations: ModerationSubmission[]) => void;
  onMessages?: (messages: ParentMessage[]) => void;
  onAuditLogs?: (logs: AuditLogEntry[]) => void;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function ensureValidDocId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return VALID_ID_REGEX.test(cleaned) ? cleaned : `id_${Date.now()}`;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

function toIsoString(val: unknown, fallback?: string): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.length > 0) {
    return val;
  }
  return fallback ?? new Date().toISOString();
}

function toCalendarPayload(calendar: AcademicCalendar): Record<string, unknown> {
  return stripUndefined({
    academicYear: calendar.academicYear,
    currentTerm: calendar.currentTerm,
    termStartDate: calendar.termStartDate,
    termEndDate: calendar.termEndDate,
    marksEntryDeadline: calendar.marksEntryDeadline,
    moderationWindowOpen: Boolean(calendar.moderationWindowOpen),
    resultsPublished: Boolean(calendar.resultsPublished),
    autoBackupSchedule: calendar.autoBackupSchedule,
    lastAutoBackupAt: calendar.lastAutoBackupAt ?? null,
    updatedAt: serverTimestamp(),
  });
}

function toSchoolPayload(school: School): Record<string, unknown> {
  return stripUndefined({
    id: school.id,
    code: school.code.slice(0, 20),
    name: school.name.slice(0, 150),
    level: school.level,
    district: school.district.slice(0, 80),
    province: school.province.slice(0, 60),
    complianceScore: Math.max(0, Math.min(100, school.complianceScore)),
    gradeSetupDone: Boolean(school.gradeSetupDone),
    lastSyncAt: school.lastSyncAt.slice(0, 40),
    syncStatus: school.syncStatus,
    studentCount: Math.max(0, school.studentCount),
    teacherCount: Math.max(0, school.teacherCount),
    updatedAt: serverTimestamp(),
  });
}

function toDirectoryUserPayload(user: UserAccount): Record<string, unknown> {
  return stripUndefined({
    id: ensureValidDocId(user.id),
    email: user.email.slice(0, 150),
    fullName: user.fullName.slice(0, 150),
    role: user.role,
    schoolId: user.schoolId,
    province: user.province?.slice(0, 60),
    district: user.district?.slice(0, 80),
    studentId: user.studentId ? ensureValidDocId(user.studentId) : undefined,
    childrenIds: user.childrenIds
      ? user.childrenIds.slice(0, 20).map((cid) => ensureValidDocId(cid))
      : undefined,
    levelFocus: user.levelFocus,
    phoneNumber: user.phoneNumber?.slice(0, 30),
    passwordHash: user.passwordHash?.slice(0, 128),
    passwordSalt: user.passwordSalt?.slice(0, 128),
    mustChangePassword: user.mustChangePassword,
    active: Boolean(user.active),
    updatedAt: serverTimestamp(),
  });
}

function toSchoolConfigPayload(config: SchoolAcademicConfig): Record<string, unknown> {
  return stripUndefined({
    schoolId: config.schoolId,
    enabledCurricula: config.enabledCurricula.slice(0, 2),
    gradeLevels: config.gradeLevels.slice(0, 30).map((g) => ({
      id: ensureValidDocId(g.id),
      curriculum: g.curriculum,
      track: g.track,
      name: g.name.slice(0, 40),
    })),
    classes: config.classes.slice(0, 40).map((c) => c.slice(0, 40)),
    subjects: config.subjects.slice(0, 80).map((s) => ({
      id: ensureValidDocId(s.id),
      curriculum: s.curriculum,
      track: s.track,
      name: s.name.slice(0, 100),
    })),
    updatedAt: serverTimestamp(),
  });
}

function toClassMappingPayload(mapping: ClassMapping): Record<string, unknown> {
  return stripUndefined({
    id: ensureValidDocId(mapping.id),
    schoolId: mapping.schoolId,
    track: mapping.track,
    curriculum: mapping.curriculum,
    gradeLevel: mapping.gradeLevel.slice(0, 30),
    className: mapping.className.slice(0, 50),
    classTeacherId: mapping.classTeacherId ? ensureValidDocId(mapping.classTeacherId) : undefined,
    subjects: mapping.subjects.slice(0, 25).map((s) => s.slice(0, 100)),
    updatedAt: serverTimestamp(),
  });
}

function toTeacherAssignmentPayload(assignment: TeacherAssignment): Record<string, unknown> {
  return stripUndefined({
    id: ensureValidDocId(assignment.id),
    teacherId: ensureValidDocId(assignment.teacherId),
    teacherName: assignment.teacherName.slice(0, 150),
    schoolId: assignment.schoolId,
    track: assignment.track,
    gradeLevel: assignment.gradeLevel.slice(0, 30),
    className: assignment.className.slice(0, 50),
    subject: assignment.subject.slice(0, 100),
    isHod: assignment.isHod ?? false,
    updatedAt: serverTimestamp(),
  });
}

function toStudentPayload(student: StudentRecord): Record<string, unknown> {
  return stripUndefined({
    id: ensureValidDocId(student.id),
    studentNumber: student.studentNumber.slice(0, 40),
    fullName: student.fullName.slice(0, 150),
    gender: student.gender,
    schoolId: student.schoolId,
    track: student.track,
    gradeLevel: student.gradeLevel.slice(0, 30),
    className: student.className.slice(0, 50),
    parentId: student.parentId ? ensureValidDocId(student.parentId) : undefined,
    attendanceRate: Math.max(0, Math.min(100, student.attendanceRate)),
    daysPresent: Math.max(0, Math.min(400, student.daysPresent)),
    daysTotal: Math.max(0, Math.min(400, student.daysTotal)),
    conductRating: student.conductRating,
    feeStatus: student.feeStatus,
    feeBalanceZmw: Math.max(0, student.feeBalanceZmw),
    updatedAt: serverTimestamp(),
  });
}

function toMarkPayload(mark: GradeMark): Record<string, unknown> {
  return stripUndefined({
    id: ensureValidDocId(mark.id),
    studentId: ensureValidDocId(mark.studentId),
    schoolId: mark.schoolId,
    track: mark.track,
    academicYear: mark.academicYear.slice(0, 9),
    term: mark.term,
    subject: mark.subject.slice(0, 100),
    ca1: Math.max(0, Math.min(100, mark.ca1)),
    ca2: Math.max(0, Math.min(100, mark.ca2)),
    examScore: Math.max(0, Math.min(100, mark.examScore)),
    finalScore: Math.max(0, Math.min(100, mark.finalScore)),
    gradeCode: mark.gradeCode.slice(0, 4),
    gradeLabel: mark.gradeLabel.slice(0, 40),
    gpaPoints: Math.max(0, Math.min(4.0, mark.gpaPoints)),
    teacherRemark: mark.teacherRemark.slice(0, 255),
    updatedBy: mark.updatedBy.slice(0, 150),
    pendingSync: mark.pendingSync ?? false,
    updatedAt: serverTimestamp(),
  });
}

function toModerationPayload(mod: ModerationSubmission): Record<string, unknown> {
  return stripUndefined({
    id: ensureValidDocId(mod.id),
    schoolId: mod.schoolId,
    schoolName: mod.schoolName.slice(0, 150),
    district: mod.district.slice(0, 80),
    province: mod.province.slice(0, 60),
    track: mod.track,
    gradeLevel: mod.gradeLevel.slice(0, 30),
    term: mod.term,
    candidatesCount: Math.max(0, mod.candidatesCount),
    passRate: Math.max(0, Math.min(100, mod.passRate)),
    meanScore: Math.max(0, Math.min(100, mod.meanScore)),
    submittedBy: mod.submittedBy.slice(0, 150),
    submittedAt: mod.submittedAt.slice(0, 40),
    status: mod.status,
    moderatorNote: mod.moderatorNote.slice(0, 1000),
    updatedAt: serverTimestamp(),
  });
}

function toMessagePayload(msg: ParentMessage): Record<string, unknown> {
  return stripUndefined({
    id: ensureValidDocId(msg.id),
    parentId: ensureValidDocId(msg.parentId),
    parentName: msg.parentName.slice(0, 150),
    teacherId: ensureValidDocId(msg.teacherId),
    teacherName: msg.teacherName.slice(0, 150),
    studentId: ensureValidDocId(msg.studentId),
    studentName: msg.studentName.slice(0, 150),
    senderRole: msg.senderRole,
    body: msg.body.slice(0, 2000),
    sentAt: msg.sentAt.slice(0, 40),
    read: Boolean(msg.read),
    createdAt: serverTimestamp(),
  });
}

function toAuditLogPayload(entry: AuditLogEntry): Record<string, unknown> {
  return stripUndefined({
    id: ensureValidDocId(entry.id),
    timestamp: entry.timestamp.slice(0, 40),
    actorName: entry.actorName.slice(0, 150),
    actorRole: entry.actorRole,
    action: entry.action.slice(0, 100),
    target: entry.target.slice(0, 200),
    details: entry.details.slice(0, 1000),
    severity: entry.severity,
    createdAt: serverTimestamp(),
  });
}

export async function ensureWorkspace(user: User): Promise<WorkspaceMeta> {
  const path = `workspaces/${user.uid}`;
  const ref = doc(db, 'workspaces', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        ownerUid: String(data.ownerUid ?? user.uid),
        ownerEmail: String(data.ownerEmail ?? user.email ?? ''),
        displayName: String(data.displayName ?? user.displayName ?? 'Edulincore Workspace'),
        seeded: Boolean(data.seeded),
      };
    }
    const displayName = (user.displayName || user.email?.split('@')[0] || 'Edulincore Workspace').slice(0, 120);
    await setDoc(ref, {
      ownerUid: user.uid,
      ownerEmail: (user.email ?? 'owner@edulincore.app').slice(0, 150),
      displayName,
      seeded: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      ownerUid: user.uid,
      ownerEmail: user.email ?? '',
      displayName,
      seeded: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

interface BatchWriteOp {
  path: string;
  docRef: ReturnType<typeof doc>;
  data: Record<string, unknown>;
}

async function commitInChunks(ops: BatchWriteOp[], chunkSize = 350): Promise<void> {
  for (let i = 0; i < ops.length; i += chunkSize) {
    const slice = ops.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const op of slice) {
      batch.set(op.docRef, op.data);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, slice[0]?.path ?? null);
    }
  }
}

/**
 * Explicitly pushes local workspace records to Firestore in chunked atomic batches.
 * Guarded by user action only — never invoked automatically on mount or empty snapshot.
 */
export async function pushWorkspaceState(ownerUid: string, state: AppDatabaseState): Promise<void> {
  const wsPath = `workspaces/${ownerUid}`;
  const ops: BatchWriteOp[] = [];

  ops.push({
    path: `${wsPath}/settings/calendar`,
    docRef: doc(db, 'workspaces', ownerUid, 'settings', 'calendar'),
    data: toCalendarPayload(state.calendar),
  });

  for (const school of state.schools) {
    const id = String(school.id);
    ops.push({
      path: `${wsPath}/schools/${id}`,
      docRef: doc(db, 'workspaces', ownerUid, 'schools', id),
      data: toSchoolPayload(school),
    });
  }

  for (const user of state.users) {
    const id = ensureValidDocId(user.id);
    ops.push({
      path: `${wsPath}/directory/${id}`,
      docRef: doc(db, 'workspaces', ownerUid, 'directory', id),
      data: toDirectoryUserPayload(user),
    });
  }

  for (const config of state.schoolConfigs ?? []) {
    const id = String(config.schoolId);
    ops.push({
      path: `${wsPath}/schoolConfigs/${id}`,
      docRef: doc(db, 'workspaces', ownerUid, 'schoolConfigs', id),
      data: toSchoolConfigPayload(config),
    });
  }

  for (const mapping of state.classMappings) {
    const id = ensureValidDocId(mapping.id);
    ops.push({
      path: `${wsPath}/classMappings/${id}`,
      docRef: doc(db, 'workspaces', ownerUid, 'classMappings', id),
      data: toClassMappingPayload(mapping),
    });
  }

  for (const assignment of state.teacherAssignments ?? []) {
    const id = ensureValidDocId(assignment.id);
    ops.push({
      path: `${wsPath}/teacherAssignments/${id}`,
      docRef: doc(db, 'workspaces', ownerUid, 'teacherAssignments', id),
      data: toTeacherAssignmentPayload(assignment),
    });
  }

  for (const student of state.students) {
    const id = ensureValidDocId(student.id);
    ops.push({
      path: `${wsPath}/students/${id}`,
      docRef: doc(db, 'workspaces', ownerUid, 'students', id),
      data: toStudentPayload(student),
    });
  }

  for (const mark of state.marks) {
    const id = ensureValidDocId(mark.id);
    ops.push({
      path: `${wsPath}/marks/${id}`,
      docRef: doc(db, 'workspaces', ownerUid, 'marks', id),
      data: toMarkPayload({ ...mark, pendingSync: false }),
    });
  }

  for (const mod of state.moderations) {
    const id = ensureValidDocId(mod.id);
    ops.push({
      path: `${wsPath}/moderations/${id}`,
      docRef: doc(db, 'workspaces', ownerUid, 'moderations', id),
      data: toModerationPayload(mod),
    });
  }

  for (const msg of state.messages) {
    const id = ensureValidDocId(msg.id);
    ops.push({
      path: `${wsPath}/messages/${id}`,
      docRef: doc(db, 'workspaces', ownerUid, 'messages', id),
      data: toMessagePayload(msg),
    });
  }

  for (const entry of state.auditLogs.slice(0, 60)) {
    const id = ensureValidDocId(entry.id);
    ops.push({
      path: `${wsPath}/auditLogs/${id}`,
      docRef: doc(db, 'workspaces', ownerUid, 'auditLogs', id),
      data: toAuditLogPayload(entry),
    });
  }

  await commitInChunks(ops);

  try {
    await updateDoc(doc(db, 'workspaces', ownerUid), {
      seeded: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, wsPath);
  }
}

export function subscribeWorkspace(
  ownerUid: string,
  callbacks: WorkspaceSnapshotCallbacks,
  onError: (err: unknown, path: string) => void
): Unsubscribe {
  const wsPath = `workspaces/${ownerUid}`;
  const unsubscribers: Unsubscribe[] = [];

  unsubscribers.push(
    onSnapshot(
      doc(db, 'workspaces', ownerUid),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        callbacks.onWorkspaceMeta?.({
          ownerUid: String(data.ownerUid ?? ownerUid),
          ownerEmail: String(data.ownerEmail ?? ''),
          displayName: String(data.displayName ?? 'Edulincore Workspace'),
          seeded: Boolean(data.seeded),
        });
      },
      (err) => onError(err, wsPath)
    )
  );

  unsubscribers.push(
    onSnapshot(
      doc(db, 'workspaces', ownerUid, 'settings', 'calendar'),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        callbacks.onCalendar?.({
          academicYear: String(data.academicYear),
          currentTerm: data.currentTerm as AcademicCalendar['currentTerm'],
          termStartDate: String(data.termStartDate ?? ''),
          termEndDate: String(data.termEndDate ?? ''),
          marksEntryDeadline: String(data.marksEntryDeadline ?? ''),
          moderationWindowOpen: Boolean(data.moderationWindowOpen),
          resultsPublished: Boolean(data.resultsPublished),
          autoBackupSchedule: data.autoBackupSchedule as AcademicCalendar['autoBackupSchedule'],
          lastAutoBackupAt: data.lastAutoBackupAt ? String(data.lastAutoBackupAt) : null,
        });
      },
      (err) => onError(err, `${wsPath}/settings/calendar`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'workspaces', ownerUid, 'schools'), limit(100)),
      (snap) => {
        if (snap.empty) return;
        const schools: School[] = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: Number(x.id),
            code: String(x.code),
            name: String(x.name),
            level: x.level as School['level'],
            district: String(x.district),
            province: String(x.province),
            complianceScore: Number(x.complianceScore),
            gradeSetupDone: Boolean(x.gradeSetupDone),
            lastSyncAt: String(x.lastSyncAt),
            syncStatus: x.syncStatus as School['syncStatus'],
            studentCount: Number(x.studentCount),
            teacherCount: Number(x.teacherCount),
          };
        });
        callbacks.onSchools?.(schools);
      },
      (err) => onError(err, `${wsPath}/schools`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'workspaces', ownerUid, 'directory'), limit(200)),
      (snap) => {
        if (snap.empty) return;
        const users: UserAccount[] = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: String(x.id),
            email: String(x.email),
            fullName: String(x.fullName),
            role: x.role as UserAccount['role'],
            schoolId: typeof x.schoolId === 'number' ? x.schoolId : undefined,
            province: typeof x.province === 'string' ? x.province : undefined,
            district: typeof x.district === 'string' ? x.district : undefined,
            studentId: typeof x.studentId === 'string' ? x.studentId : undefined,
            childrenIds: Array.isArray(x.childrenIds) ? x.childrenIds.map(String) : undefined,
            levelFocus: x.levelFocus as UserAccount['levelFocus'],
            phoneNumber: typeof x.phoneNumber === 'string' ? x.phoneNumber : undefined,
            passwordHash: typeof x.passwordHash === 'string' ? x.passwordHash : undefined,
            passwordSalt: typeof x.passwordSalt === 'string' ? x.passwordSalt : undefined,
            mustChangePassword: typeof x.mustChangePassword === 'boolean' ? x.mustChangePassword : undefined,
            active: Boolean(x.active),
          };
        });
        callbacks.onDirectory?.(users);
      },
      (err) => onError(err, `${wsPath}/directory`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'workspaces', ownerUid, 'schoolConfigs'), limit(100)),
      (snap) => {
        if (snap.empty) return;
        const configs: SchoolAcademicConfig[] = snap.docs.map((d) => {
          const x = d.data();
          return {
            schoolId: Number(x.schoolId),
            enabledCurricula: Array.isArray(x.enabledCurricula)
              ? (x.enabledCurricula.map(String).filter((c) => c === 'OBC' || c === 'CBC') as SchoolAcademicConfig['enabledCurricula'])
              : ['CBC'],
            gradeLevels: Array.isArray(x.gradeLevels)
              ? (x.gradeLevels as SchoolGradeLevelConfig[]).map((g) => ({
                  id: String(g.id),
                  curriculum: g.curriculum === 'OBC' ? 'OBC' : 'CBC',
                  track: g.track === 'primary' ? 'primary' : 'secondary',
                  name: String(g.name),
                }))
              : [],
            classes: Array.isArray(x.classes) ? x.classes.map(String) : [],
            subjects: Array.isArray(x.subjects)
              ? (x.subjects as SchoolSubjectConfig[]).map((s) => ({
                  id: String(s.id),
                  curriculum: s.curriculum === 'OBC' ? 'OBC' : 'CBC',
                  track: s.track === 'primary' ? 'primary' : 'secondary',
                  name: String(s.name),
                }))
              : [],
            updatedAt: toIsoString(x.updatedAt),
          };
        });
        callbacks.onSchoolConfigs?.(configs);
      },
      (err) => onError(err, `${wsPath}/schoolConfigs`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'workspaces', ownerUid, 'classMappings'), limit(150)),
      (snap) => {
        if (snap.empty) return;
        const mappings: ClassMapping[] = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: String(x.id),
            schoolId: Number(x.schoolId),
            track: x.track as ClassMapping['track'],
            curriculum: x.curriculum === 'OBC' || x.curriculum === 'CBC' ? x.curriculum : undefined,
            gradeLevel: String(x.gradeLevel),
            className: String(x.className),
            classTeacherId: typeof x.classTeacherId === 'string' ? x.classTeacherId : undefined,
            subjects: Array.isArray(x.subjects) ? x.subjects.map(String) : [],
          };
        });
        callbacks.onClassMappings?.(mappings);
      },
      (err) => onError(err, `${wsPath}/classMappings`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'workspaces', ownerUid, 'teacherAssignments'), limit(300)),
      (snap) => {
        if (snap.empty) return;
        const assignments: TeacherAssignment[] = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: String(x.id),
            teacherId: String(x.teacherId),
            teacherName: String(x.teacherName),
            schoolId: Number(x.schoolId),
            track: x.track as TeacherAssignment['track'],
            gradeLevel: String(x.gradeLevel),
            className: String(x.className),
            subject: String(x.subject),
            isHod: typeof x.isHod === 'boolean' ? x.isHod : undefined,
          };
        });
        callbacks.onTeacherAssignments?.(assignments);
      },
      (err) => onError(err, `${wsPath}/teacherAssignments`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'workspaces', ownerUid, 'students'), limit(500)),
      (snap) => {
        if (snap.empty) return;
        const students: StudentRecord[] = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: String(x.id),
            studentNumber: String(x.studentNumber),
            fullName: String(x.fullName),
            gender: x.gender as StudentRecord['gender'],
            schoolId: Number(x.schoolId),
            track: x.track as StudentRecord['track'],
            gradeLevel: String(x.gradeLevel),
            className: String(x.className),
            parentId: typeof x.parentId === 'string' ? x.parentId : undefined,
            attendanceRate: Number(x.attendanceRate),
            daysPresent: Number(x.daysPresent),
            daysTotal: Number(x.daysTotal),
            conductRating: x.conductRating as StudentRecord['conductRating'],
            feeStatus: x.feeStatus as StudentRecord['feeStatus'],
            feeBalanceZmw: Number(x.feeBalanceZmw),
          };
        });
        callbacks.onStudents?.(students);
      },
      (err) => onError(err, `${wsPath}/students`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'workspaces', ownerUid, 'marks'), limit(500)),
      (snap) => {
        if (snap.empty) return;
        const marks: GradeMark[] = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: String(x.id),
            studentId: String(x.studentId),
            schoolId: Number(x.schoolId),
            track: x.track as GradeMark['track'],
            academicYear: String(x.academicYear),
            term: x.term as GradeMark['term'],
            subject: String(x.subject),
            ca1: Number(x.ca1),
            ca2: Number(x.ca2),
            examScore: Number(x.examScore),
            finalScore: Number(x.finalScore),
            gradeCode: String(x.gradeCode),
            gradeLabel: String(x.gradeLabel),
            gpaPoints: Number(x.gpaPoints),
            teacherRemark: String(x.teacherRemark ?? ''),
            updatedAt: toIsoString(x.updatedAt),
            updatedBy: String(x.updatedBy ?? ''),
            pendingSync: false,
          };
        });
        callbacks.onMarks?.(marks);
      },
      (err) => onError(err, `${wsPath}/marks`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'workspaces', ownerUid, 'moderations'), limit(100)),
      (snap) => {
        if (snap.empty) return;
        const mods: ModerationSubmission[] = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: String(x.id),
            schoolId: Number(x.schoolId),
            schoolName: String(x.schoolName),
            district: String(x.district),
            province: String(x.province),
            track: x.track as ModerationSubmission['track'],
            gradeLevel: String(x.gradeLevel),
            term: x.term as ModerationSubmission['term'],
            candidatesCount: Number(x.candidatesCount),
            passRate: Number(x.passRate),
            meanScore: Number(x.meanScore),
            submittedBy: String(x.submittedBy),
            submittedAt: String(x.submittedAt),
            status: x.status as ModerationSubmission['status'],
            moderatorNote: String(x.moderatorNote ?? ''),
          };
        });
        callbacks.onModerations?.(mods);
      },
      (err) => onError(err, `${wsPath}/moderations`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'workspaces', ownerUid, 'messages'), limit(200)),
      (snap) => {
        if (snap.empty) return;
        const messages: ParentMessage[] = snap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: String(x.id),
              parentId: String(x.parentId),
              parentName: String(x.parentName),
              teacherId: String(x.teacherId),
              teacherName: String(x.teacherName),
              studentId: String(x.studentId),
              studentName: String(x.studentName),
              senderRole: x.senderRole as ParentMessage['senderRole'],
              body: String(x.body),
              sentAt: String(x.sentAt),
              read: Boolean(x.read),
            };
          })
          .sort((a, b) => a.sentAt.localeCompare(b.sentAt));
        callbacks.onMessages?.(messages);
      },
      (err) => onError(err, `${wsPath}/messages`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'workspaces', ownerUid, 'auditLogs'), limit(100)),
      (snap) => {
        if (snap.empty) return;
        const logs: AuditLogEntry[] = snap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: String(x.id),
              timestamp: String(x.timestamp),
              actorName: String(x.actorName),
              actorRole: x.actorRole as AuditLogEntry['actorRole'],
              action: String(x.action),
              target: String(x.target),
              details: String(x.details),
              severity: x.severity as AuditLogEntry['severity'],
            };
          })
          .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
        callbacks.onAuditLogs?.(logs);
      },
      (err) => onError(err, `${wsPath}/auditLogs`)
    )
  );

  return () => {
    for (const unsub of unsubscribers) {
      unsub();
    }
  };
}

export async function syncCalendar(ownerUid: string, calendar: AcademicCalendar): Promise<void> {
  const path = `workspaces/${ownerUid}/settings/calendar`;
  try {
    await setDoc(doc(db, 'workspaces', ownerUid, 'settings', 'calendar'), toCalendarPayload(calendar));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncSchool(ownerUid: string, school: School): Promise<void> {
  const id = String(school.id);
  const path = `workspaces/${ownerUid}/schools/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', ownerUid, 'schools', id), toSchoolPayload(school));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncDirectoryUser(ownerUid: string, user: UserAccount): Promise<void> {
  const id = ensureValidDocId(user.id);
  const path = `workspaces/${ownerUid}/directory/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', ownerUid, 'directory', id), toDirectoryUserPayload(user));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncDirectoryUsersBatch(ownerUid: string, users: UserAccount[]): Promise<void> {
  if (users.length === 0) return;
  const ops: BatchWriteOp[] = users.map((user) => {
    const id = ensureValidDocId(user.id);
    return {
      path: `workspaces/${ownerUid}/directory/${id}`,
      docRef: doc(db, 'workspaces', ownerUid, 'directory', id),
      data: toDirectoryUserPayload(user),
    };
  });
  await commitInChunks(ops);
}

export async function removeDirectoryUser(ownerUid: string, userId: string): Promise<void> {
  const id = ensureValidDocId(userId);
  const path = `workspaces/${ownerUid}/directory/${id}`;
  try {
    await deleteDoc(doc(db, 'workspaces', ownerUid, 'directory', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncSchoolConfig(ownerUid: string, config: SchoolAcademicConfig): Promise<void> {
  const id = String(config.schoolId);
  const path = `workspaces/${ownerUid}/schoolConfigs/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', ownerUid, 'schoolConfigs', id), toSchoolConfigPayload(config));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncClassMapping(ownerUid: string, mapping: ClassMapping): Promise<void> {
  const id = ensureValidDocId(mapping.id);
  const path = `workspaces/${ownerUid}/classMappings/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', ownerUid, 'classMappings', id), toClassMappingPayload(mapping));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeClassMapping(ownerUid: string, mappingId: string): Promise<void> {
  const id = ensureValidDocId(mappingId);
  const path = `workspaces/${ownerUid}/classMappings/${id}`;
  try {
    await deleteDoc(doc(db, 'workspaces', ownerUid, 'classMappings', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncTeacherAssignmentsBatch(
  ownerUid: string,
  assignments: TeacherAssignment[]
): Promise<void> {
  if (assignments.length === 0) return;
  const ops: BatchWriteOp[] = assignments.map((assignment) => {
    const id = ensureValidDocId(assignment.id);
    return {
      path: `workspaces/${ownerUid}/teacherAssignments/${id}`,
      docRef: doc(db, 'workspaces', ownerUid, 'teacherAssignments', id),
      data: toTeacherAssignmentPayload(assignment),
    };
  });
  await commitInChunks(ops);
}

export async function removeTeacherAssignment(
  ownerUid: string,
  assignmentId: string
): Promise<void> {
  const id = ensureValidDocId(assignmentId);
  const path = `workspaces/${ownerUid}/teacherAssignments/${id}`;
  try {
    await deleteDoc(doc(db, 'workspaces', ownerUid, 'teacherAssignments', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function removeTeacherAssignmentsBatch(
  ownerUid: string,
  assignmentIds: string[]
): Promise<void> {
  if (assignmentIds.length === 0) return;
  try {
    for (let i = 0; i < assignmentIds.length; i += 350) {
      const slice = assignmentIds.slice(i, i + 350);
      const batch = writeBatch(db);
      for (const aid of slice) {
        batch.delete(doc(db, 'workspaces', ownerUid, 'teacherAssignments', ensureValidDocId(aid)));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `workspaces/${ownerUid}/teacherAssignments`);
  }
}

export async function syncStudentsBatch(ownerUid: string, students: StudentRecord[]): Promise<void> {
  if (students.length === 0) return;
  const ops: BatchWriteOp[] = students.map((student) => {
    const id = ensureValidDocId(student.id);
    return {
      path: `workspaces/${ownerUid}/students/${id}`,
      docRef: doc(db, 'workspaces', ownerUid, 'students', id),
      data: toStudentPayload(student),
    };
  });
  await commitInChunks(ops);
}

export async function removeStudentWithMarks(
  ownerUid: string,
  studentId: string,
  markIds: string[]
): Promise<void> {
  const sid = ensureValidDocId(studentId);
  const path = `workspaces/${ownerUid}/students/${sid}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'workspaces', ownerUid, 'students', sid));
    for (const mid of markIds) {
      batch.delete(doc(db, 'workspaces', ownerUid, 'marks', ensureValidDocId(mid)));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncMarksBatch(ownerUid: string, marks: GradeMark[]): Promise<void> {
  if (marks.length === 0) return;
  const ops: BatchWriteOp[] = marks.map((mark) => {
    const id = ensureValidDocId(mark.id);
    return {
      path: `workspaces/${ownerUid}/marks/${id}`,
      docRef: doc(db, 'workspaces', ownerUid, 'marks', id),
      data: toMarkPayload({ ...mark, pendingSync: false }),
    };
  });
  await commitInChunks(ops);
}

export async function removeMarksBatch(ownerUid: string, markIds: string[]): Promise<void> {
  if (markIds.length === 0) return;
  try {
    for (let i = 0; i < markIds.length; i += 350) {
      const slice = markIds.slice(i, i + 350);
      const batch = writeBatch(db);
      for (const mid of slice) {
        batch.delete(doc(db, 'workspaces', ownerUid, 'marks', ensureValidDocId(mid)));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `workspaces/${ownerUid}/marks`);
  }
}

export async function syncModeration(ownerUid: string, mod: ModerationSubmission): Promise<void> {
  const id = ensureValidDocId(mod.id);
  const path = `workspaces/${ownerUid}/moderations/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', ownerUid, 'moderations', id), toModerationPayload(mod));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncMessage(ownerUid: string, msg: ParentMessage): Promise<void> {
  const id = ensureValidDocId(msg.id);
  const path = `workspaces/${ownerUid}/messages/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', ownerUid, 'messages', id), toMessagePayload(msg));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncAuditLog(ownerUid: string, entry: AuditLogEntry): Promise<void> {
  const id = ensureValidDocId(entry.id);
  const path = `workspaces/${ownerUid}/auditLogs/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', ownerUid, 'auditLogs', id), toAuditLogPayload(entry));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Deletes all non-immutable workspace documents (directory, schools, classMappings,
 * students, marks, moderations, messages) and writes the clean default System Admin
 * account and academic calendar. Immutable auditLogs remain preserved per firestore.rules.
 */
export async function resetCloudWorkspaceToDefaults(
  ownerUid: string,
  freshState: AppDatabaseState,
  auditEntry: AuditLogEntry
): Promise<{ deletedCount: number }> {
  const collectionsToClear = [
    'directory',
    'schools',
    'schoolConfigs',
    'classMappings',
    'teacherAssignments',
    'students',
    'marks',
    'moderations',
    'messages',
  ] as const;

  let deletedCount = 0;

  for (const colName of collectionsToClear) {
    const colRef = collection(db, 'workspaces', ownerUid, colName);
    const snap = await getDocs(query(colRef, limit(500)));
    if (snap.empty) continue;
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 350) {
      const slice = docs.slice(i, i + 350);
      const batch = writeBatch(db);
      for (const d of slice) {
        batch.delete(d.ref);
      }
      try {
        await batch.commit();
        deletedCount += slice.length;
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `workspaces/${ownerUid}/${colName}`);
      }
    }
  }

  const ops: BatchWriteOp[] = [
    {
      path: `workspaces/${ownerUid}/settings/calendar`,
      docRef: doc(db, 'workspaces', ownerUid, 'settings', 'calendar'),
      data: toCalendarPayload(freshState.calendar),
    },
    ...freshState.users.map((user) => {
      const id = ensureValidDocId(user.id);
      return {
        path: `workspaces/${ownerUid}/directory/${id}`,
        docRef: doc(db, 'workspaces', ownerUid, 'directory', id),
        data: toDirectoryUserPayload(user),
      };
    }),
    {
      path: `workspaces/${ownerUid}/auditLogs/${ensureValidDocId(auditEntry.id)}`,
      docRef: doc(db, 'workspaces', ownerUid, 'auditLogs', ensureValidDocId(auditEntry.id)),
      data: toAuditLogPayload(auditEntry),
    },
  ];

  await commitInChunks(ops);

  try {
    await updateDoc(doc(db, 'workspaces', ownerUid), {
      seeded: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `workspaces/${ownerUid}`);
  }

  return { deletedCount };
}
