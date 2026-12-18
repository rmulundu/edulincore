import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AcademicCalendar,
  AppDatabaseState,
  AuditLogEntry,
  BackupSnapshot,
  ClassMapping,
  EducationTrack,
  GradeMark,
  ModerationSubmission,
  ParentMessage,
  School,
  StudentRecord,
  UserAccount,
  UserRole,
} from '../types';
import {
  loadDatabase,
  loadSavedUserId,
  resetDatabaseToSeed,
  saveActiveUserId,
  saveDatabase,
} from '../services/storageService';
import { createBackupSnapshot, validateBackupPayload } from '../services/backupService';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export interface ToastNotice {
  id: string;
  tone: 'success' | 'info' | 'warning' | 'error';
  message: string;
}

interface AppContextValue {
  db: AppDatabaseState;
  currentUser: UserAccount | null;
  isOnline: boolean;
  pendingSyncCount: number;
  toasts: ToastNotice[];
  notify: (message: string, tone?: ToastNotice['tone']) => void;
  dismissToast: (id: string) => void;
  loginByUserId: (userId: string) => void;
  loginWithCredentials: (email: string, schoolName?: string) => boolean;
  logout: () => void;
  updateCalendar: (patch: Partial<AcademicCalendar>) => void;
  upsertSchool: (school: School) => void;
  upsertUser: (user: UserAccount) => void;
  upsertClassMapping: (mapping: ClassMapping) => void;
  deleteClassMapping: (mappingId: string) => void;
  bulkAddStudents: (students: StudentRecord[]) => number;
  deleteStudent: (studentId: string) => void;
  upsertMarks: (marks: GradeMark[], offlineMode?: boolean) => void;
  resetTermMarks: (
    schoolId: number,
    track: EducationTrack,
    gradeLevel: string,
    className: string,
    term: 'Term 1' | 'Term 2' | 'Term 3',
    subject: string
  ) => number;
  syncPendingMarks: () => number;
  updateModeration: (id: string, status: ModerationSubmission['status'], note: string) => void;
  sendMessage: (msg: Omit<ParentMessage, 'id' | 'sentAt' | 'read'>) => void;
  createSnapshot: (scope: 'global' | 'school', label: string, schoolId?: number, type?: 'manual' | 'scheduled') => BackupSnapshot;
  restoreFromSnapshotJson: (rawJson: string, expectedChecksum?: string) => { ok: boolean; message: string };
  resetDemoData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<AppDatabaseState>(() => loadDatabase());
  const [activeUserId, setActiveUserId] = useState<string | null>(() => loadSavedUserId());
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const isOnline = useOnlineStatus();

  const currentUser = useMemo(
    () => db.users.find((u) => u.id === activeUserId && u.active) ?? null,
    [db.users, activeUserId]
  );

  const pendingSyncCount = useMemo(
    () => db.marks.filter((m) => m.pendingSync).length,
    [db.marks]
  );

  const notify = useCallback((message: string, tone: ToastNotice['tone'] = 'info') => {
    const id = `tst_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const commitDb = useCallback(
    (updater: (prev: AppDatabaseState) => AppDatabaseState) => {
      setDb((prev) => {
        const next = updater(prev);
        const result = saveDatabase(next);
        if (!result.ok && result.error) {
          notify(result.error, 'error');
        }
        return next;
      });
    },
    [notify]
  );

  const appendAudit = (
    state: AppDatabaseState,
    actorName: string,
    actorRole: UserRole,
    action: string,
    target: string,
    details: string,
    severity: AuditLogEntry['severity'] = 'info'
  ): AuditLogEntry[] => {
    const entry: AuditLogEntry = {
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      timestamp: new Date().toISOString(),
      actorName,
      actorRole,
      action,
      target,
      details,
      severity,
    };
    return [entry, ...state.auditLogs].slice(0, 120);
  };

  // Auto-sync queued teacher gradebook entries when connection returns
  useEffect(() => {
    if (isOnline && pendingSyncCount > 0) {
      commitDb((prev) => ({
        ...prev,
        marks: prev.marks.map((m) => (m.pendingSync ? { ...m, pendingSync: false } : m)),
        auditLogs: appendAudit(
          prev,
          currentUser?.fullName ?? 'Offline Sync Service',
          currentUser?.role ?? 'teacher',
          'OFFLINE_QUEUE_SYNC',
          `${pendingSyncCount} gradebook entries`,
          'Automatically synchronized offline marks after connectivity restored.',
          'info'
        ),
      }));
      notify(`Synced ${pendingSyncCount} offline gradebook entries.`, 'success');
    }
  }, [isOnline, pendingSyncCount, commitDb, currentUser, notify]);

  const loginByUserId = useCallback(
    (userId: string) => {
      const user = db.users.find((u) => u.id === userId && u.active);
      if (!user) return;
      saveActiveUserId(user.id);
      setActiveUserId(user.id);
      notify(`Signed in as ${user.fullName}`, 'success');
    },
    [db.users, notify]
  );

  const loginWithCredentials = useCallback(
    (email: string, schoolName?: string): boolean => {
      const needle = email.trim().toLowerCase();
      let candidate = db.users.find((u) => u.email.toLowerCase() === needle && u.active);
      if (!candidate) return false;
      if (schoolName && candidate.schoolId) {
        const school = db.schools.find((s) => s.id === candidate!.schoolId);
        if (school && !school.name.toLowerCase().includes(schoolName.trim().toLowerCase())) {
          return false;
        }
      }
      saveActiveUserId(candidate.id);
      setActiveUserId(candidate.id);
      notify(`Welcome back, ${candidate.fullName}`, 'success');
      return true;
    },
    [db.users, db.schools, notify]
  );

  const logout = useCallback(() => {
    saveActiveUserId(null);
    setActiveUserId(null);
    notify('Signed out cleanly.', 'info');
  }, [notify]);

  const updateCalendar = useCallback(
    (patch: Partial<AcademicCalendar>) => {
      commitDb((prev) => ({
        ...prev,
        calendar: { ...prev.calendar, ...patch },
        auditLogs: appendAudit(
          prev,
          currentUser?.fullName ?? 'System Admin',
          currentUser?.role ?? 'system_admin',
          'CALENDAR_UPDATED',
          `${patch.academicYear ?? prev.calendar.academicYear} · ${patch.currentTerm ?? prev.calendar.currentTerm}`,
          'Updated academic term dates or publication controls.',
          'info'
        ),
      }));
      notify('Academic calendar configuration saved.', 'success');
    },
    [commitDb, currentUser, notify]
  );

  const upsertSchool = useCallback(
    (school: School) => {
      commitDb((prev) => {
        const exists = prev.schools.some((s) => s.id === school.id);
        const schools = exists
          ? prev.schools.map((s) => (s.id === school.id ? school : s))
          : [school, ...prev.schools];
        return {
          ...prev,
          schools,
          auditLogs: appendAudit(
            prev,
            currentUser?.fullName ?? 'Admin',
            currentUser?.role ?? 'system_admin',
            exists ? 'SCHOOL_UPDATED' : 'SCHOOL_CREATED',
            school.name,
            `${school.level} · ${school.district}, ${school.province}`,
            'info'
          ),
        };
      });
      notify(`Saved ${school.name}.`, 'success');
    },
    [commitDb, currentUser, notify]
  );

  const upsertUser = useCallback(
    (user: UserAccount) => {
      commitDb((prev) => {
        const exists = prev.users.some((u) => u.id === user.id);
        const users = exists
          ? prev.users.map((u) => (u.id === user.id ? user : u))
          : [user, ...prev.users];
        return {
          ...prev,
          users,
          auditLogs: appendAudit(
            prev,
            currentUser?.fullName ?? 'Admin',
            currentUser?.role ?? 'school_it',
            exists ? 'USER_UPDATED' : 'USER_PROVISIONED',
            `${user.fullName} (${user.role})`,
            `Account status: ${user.active ? 'Active' : 'Suspended'}`,
            'info'
          ),
        };
      });
      notify(`Account saved for ${user.fullName}.`, 'success');
    },
    [commitDb, currentUser, notify]
  );

  const upsertClassMapping = useCallback(
    (mapping: ClassMapping) => {
      commitDb((prev) => {
        const exists = prev.classMappings.some((c) => c.id === mapping.id);
        const classMappings = exists
          ? prev.classMappings.map((c) => (c.id === mapping.id ? mapping : c))
          : [...prev.classMappings, mapping];
        return {
          ...prev,
          classMappings,
          auditLogs: appendAudit(
            prev,
            currentUser?.fullName ?? 'School IT',
            currentUser?.role ?? 'school_it',
            'CLASS_MAPPING_SAVED',
            `${mapping.gradeLevel} ${mapping.className}`,
            `Mapped ${mapping.subjects.length} subjects (${mapping.track}).`,
            'info'
          ),
        };
      });
      notify(`Updated ${mapping.gradeLevel} ${mapping.className} subjects.`, 'success');
    },
    [commitDb, currentUser, notify]
  );

  const deleteClassMapping = useCallback(
    (mappingId: string) => {
      const target = db.classMappings.find((c) => c.id === mappingId);
      if (!target) return;
      commitDb((prev) => ({
        ...prev,
        classMappings: prev.classMappings.filter((c) => c.id !== mappingId),
        auditLogs: appendAudit(
          prev,
          currentUser?.fullName ?? 'School IT',
          currentUser?.role ?? 'school_it',
          'CLASS_MAPPING_DELETED',
          `${target.gradeLevel} ${target.className}`,
          `Removed ${target.track} class mapping.`,
          'warning'
        ),
      }));
      notify(`Deleted class ${target.gradeLevel} ${target.className}.`, 'info');
    },
    [db.classMappings, commitDb, currentUser, notify]
  );

  const bulkAddStudents = useCallback(
    (incoming: StudentRecord[]): number => {
      let added = 0;
      let duplicateOrInvalid = 0;
      commitDb((prev) => {
        const seenNums = new Set(prev.students.map((s) => s.studentNumber.trim().toLowerCase()));
        const uniqueNew: StudentRecord[] = [];
        for (const s of incoming) {
          const num = s.studentNumber.trim();
          const name = s.fullName.trim();
          if (!num || !name || !s.gradeLevel.trim() || !s.className.trim()) {
            duplicateOrInvalid += 1;
            continue;
          }
          const key = num.toLowerCase();
          if (seenNums.has(key)) {
            duplicateOrInvalid += 1;
            continue;
          }
          seenNums.add(key);
          uniqueNew.push({ ...s, studentNumber: num, fullName: name });
        }
        added = uniqueNew.length;
        if (added === 0) return prev;
        return {
          ...prev,
          students: [...uniqueNew, ...prev.students],
          auditLogs: appendAudit(
            prev,
            currentUser?.fullName ?? 'School IT',
            currentUser?.role ?? 'school_it',
            'STUDENT_ENROLLMENT',
            `${added} learner record(s)`,
            `Enrolled ${added} unique learner(s) (${duplicateOrInvalid} duplicate/invalid skipped).`,
            'info'
          ),
        };
      });
      if (added > 0) {
        notify(
          duplicateOrInvalid > 0
            ? `Enrolled ${added} student(s). Skipped ${duplicateOrInvalid} duplicate or incomplete row(s).`
            : `Enrolled ${added} student(s).`,
          'success'
        );
      } else {
        notify('No new unique students enrolled (duplicate ID or missing required fields).', 'warning');
      }
      return added;
    },
    [commitDb, currentUser, notify]
  );

  const deleteStudent = useCallback(
    (studentId: string) => {
      const target = db.students.find((s) => s.id === studentId);
      if (!target) return;
      commitDb((prev) => ({
        ...prev,
        students: prev.students.filter((s) => s.id !== studentId),
        marks: prev.marks.filter((m) => m.studentId !== studentId),
        auditLogs: appendAudit(
          prev,
          currentUser?.fullName ?? 'School IT',
          currentUser?.role ?? 'school_it',
          'STUDENT_DELETED',
          `${target.fullName} (${target.studentNumber})`,
          `Removed learner and associated grade marks from ${target.gradeLevel} ${target.className}.`,
          'warning'
        ),
      }));
      notify(`Removed ${target.fullName} (${target.studentNumber}).`, 'info');
    },
    [db.students, commitDb, currentUser, notify]
  );

  const upsertMarks = useCallback(
    (incomingMarks: GradeMark[], offlineMode = false) => {
      const validMarks = incomingMarks.filter(
        (m) =>
          Number.isFinite(m.ca1) &&
          m.ca1 >= 0 &&
          m.ca1 <= 100 &&
          Number.isFinite(m.ca2) &&
          m.ca2 >= 0 &&
          m.ca2 <= 100 &&
          Number.isFinite(m.examScore) &&
          m.examScore >= 0 &&
          m.examScore <= 100 &&
          Number.isFinite(m.finalScore)
      );
      if (validMarks.length === 0) {
        notify('No valid marks (0–100) to save.', 'warning');
        return;
      }
      commitDb((prev) => {
        const map = new Map(prev.marks.map((m) => [m.id, m]));
        for (const m of validMarks) {
          map.set(m.id, { ...m, pendingSync: offlineMode || !isOnline });
        }
        return {
          ...prev,
          marks: Array.from(map.values()),
          auditLogs: appendAudit(
            prev,
            currentUser?.fullName ?? 'Teacher',
            currentUser?.role ?? 'teacher',
            offlineMode || !isOnline ? 'OFFLINE_MARKS_QUEUED' : 'MARKS_PUBLISHED',
            `${validMarks.length} subject mark(s)`,
            offlineMode || !isOnline
              ? 'Stored locally in offline gradebook queue pending sync.'
              : 'Saved directly to verified academic record.',
            'info'
          ),
        };
      });
      notify(
        offlineMode || !isOnline
          ? `Saved ${validMarks.length} mark(s) offline — queued for automatic sync.`
          : `Saved ${validMarks.length} gradebook mark(s).`,
        offlineMode || !isOnline ? 'warning' : 'success'
      );
    },
    [commitDb, currentUser, isOnline, notify]
  );

  const resetTermMarks = useCallback(
    (
      schoolId: number,
      track: EducationTrack,
      gradeLevel: string,
      className: string,
      term: 'Term 1' | 'Term 2' | 'Term 3',
      subject: string
    ): number => {
      const targetStudentIds = new Set(
        db.students
          .filter(
            (s) =>
              s.schoolId === schoolId &&
              s.track === track &&
              s.gradeLevel === gradeLevel &&
              s.className === className
          )
          .map((s) => s.id)
      );
      const removedCount = db.marks.filter(
        (m) => targetStudentIds.has(m.studentId) && m.term === term && m.subject === subject
      ).length;
      if (removedCount === 0) {
        notify(`No saved ${subject} marks found for ${gradeLevel} ${className} (${term}).`, 'info');
        return 0;
      }
      commitDb((prev) => ({
        ...prev,
        marks: prev.marks.filter(
          (m) => !(targetStudentIds.has(m.studentId) && m.term === term && m.subject === subject)
        ),
        auditLogs: appendAudit(
          prev,
          currentUser?.fullName ?? 'Teacher',
          currentUser?.role ?? 'teacher',
          'TERM_MARKS_RESET',
          `${gradeLevel} ${className} · ${subject} (${term})`,
          `Reset ${removedCount} saved mark record(s).`,
          'warning'
        ),
      }));
      notify(`Cleared ${removedCount} saved ${subject} mark(s) for ${term}.`, 'info');
      return removedCount;
    },
    [db.students, db.marks, commitDb, currentUser, notify]
  );

  const syncPendingMarks = useCallback((): number => {
    const count = db.marks.filter((m) => m.pendingSync).length;
    if (count === 0) return 0;
    commitDb((prev) => ({
      ...prev,
      marks: prev.marks.map((m) => (m.pendingSync ? { ...m, pendingSync: false } : m)),
      auditLogs: appendAudit(
        prev,
        currentUser?.fullName ?? 'Teacher',
        currentUser?.role ?? 'teacher',
        'MANUAL_SYNC_COMPLETED',
        `${count} queued marks`,
        'Synchronized local gradebook queue.',
        'info'
      ),
    }));
    notify(`Synchronized ${count} queued gradebook marks.`, 'success');
    return count;
  }, [db.marks, commitDb, currentUser, notify]);

  const updateModeration = useCallback(
    (id: string, status: ModerationSubmission['status'], note: string) => {
      commitDb((prev) => {
        const targetMod = prev.moderations.find((m) => m.id === id);
        return {
          ...prev,
          moderations: prev.moderations.map((m) =>
            m.id === id ? { ...m, status, moderatorNote: note } : m
          ),
          auditLogs: appendAudit(
            prev,
            currentUser?.fullName ?? 'DEBS Officer',
            currentUser?.role ?? 'debs_officer',
            'EXAM_MODERATION_ACTION',
            targetMod ? `${targetMod.schoolName} · ${targetMod.gradeLevel}` : id,
            `Status set to ${status}. ${note}`,
            status === 'Returned for Correction' ? 'warning' : 'info'
          ),
        };
      });
      notify(`Moderation batch marked as ${status}.`, status === 'Approved' ? 'success' : 'warning');
    },
    [commitDb, currentUser, notify]
  );

  const sendMessage = useCallback(
    (msg: Omit<ParentMessage, 'id' | 'sentAt' | 'read'>) => {
      const full: ParentMessage = {
        ...msg,
        id: `msg_${Date.now()}`,
        sentAt: new Date().toISOString(),
        read: false,
      };
      commitDb((prev) => ({
        ...prev,
        messages: [...prev.messages, full],
      }));
      notify('Message delivered.', 'success');
    },
    [commitDb, notify]
  );

  const createSnapshot = useCallback(
    (
      scope: 'global' | 'school',
      label: string,
      schoolId?: number,
      type: 'manual' | 'scheduled' = 'manual'
    ): BackupSnapshot => {
      const snapshot = createBackupSnapshot(db, {
        createdBy: currentUser?.fullName ?? 'System Operator',
        scope,
        schoolId,
        label,
        type,
      });
      commitDb((prev) => ({
        ...prev,
        calendar:
          type === 'scheduled'
            ? { ...prev.calendar, lastAutoBackupAt: snapshot.createdAt }
            : prev.calendar,
        backups: [snapshot, ...prev.backups].slice(0, 15),
        auditLogs: appendAudit(
          prev,
          currentUser?.fullName ?? 'System Operator',
          currentUser?.role ?? 'system_admin',
          'SNAPSHOT_CREATED',
          `${scope.toUpperCase()} · ${label}`,
          `Checksum ${snapshot.checksum} (${snapshot.recordCounts.marks} marks, ${snapshot.recordCounts.students} students).`,
          'info'
        ),
      }));
      notify(`Snapshot "${label}" created and verified.`, 'success');
      return snapshot;
    },
    [db, commitDb, currentUser, notify]
  );

  const restoreFromSnapshotJson = useCallback(
    (rawJson: string, expectedChecksum?: string): { ok: boolean; message: string } => {
      const validation = validateBackupPayload(rawJson, expectedChecksum);
      if (!validation.valid || !validation.parsedState) {
        notify(validation.error ?? 'Backup restore validation failed.', 'error');
        return { ok: false, message: validation.error ?? 'Invalid snapshot.' };
      }

      const restored = validation.parsedState;
      commitDb((prev) => ({
        ...restored,
        schoolExamStats: restored.schoolExamStats ?? prev.schoolExamStats,
        subjectExamStats: restored.subjectExamStats ?? prev.subjectExamStats,
        backups: prev.backups,
        auditLogs: appendAudit(
          restored,
          currentUser?.fullName ?? 'System Operator',
          currentUser?.role ?? 'system_admin',
          'POINT_IN_TIME_RESTORE',
          `Restored ${restored.students.length} students & ${restored.marks.length} marks`,
          'Completed integrity-checked recovery from verified backup snapshot.',
          'critical'
        ),
      }));
      notify('Data recovery completed cleanly with checksum verification.', 'success');
      return {
        ok: true,
        message: `Restored ${restored.schools.length} schools, ${restored.students.length} students, and ${restored.marks.length} grade entries.`,
      };
    },
    [commitDb, currentUser, notify]
  );

  const resetDemoData = useCallback(() => {
    const fresh = resetDatabaseToSeed();
    setDb(fresh);
    notify('Workspace reset to default verified Zambian school dataset.', 'info');
  }, [notify]);

  const value: AppContextValue = {
    db,
    currentUser,
    isOnline,
    pendingSyncCount,
    toasts,
    notify,
    dismissToast,
    loginByUserId,
    loginWithCredentials,
    logout,
    updateCalendar,
    upsertSchool,
    upsertUser,
    upsertClassMapping,
    deleteClassMapping,
    bulkAddStudents,
    deleteStudent,
    upsertMarks,
    resetTermMarks,
    syncPendingMarks,
    updateModeration,
    sendMessage,
    createSnapshot,
    restoreFromSnapshotJson,
    resetDemoData,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppDatabase(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppDatabase must be used inside AppProvider');
  return ctx;
}
