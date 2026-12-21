import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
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
  SchoolAcademicConfig,
  StudentRecord,
  TeacherAssignment,
  UserAccount,
  UserRole,
} from '../types';
import {
  clearSavedSession,
  INACTIVITY_TIMEOUT_MS,
  loadDatabase,
  loadSavedSession,
  resetDatabaseToSeed,
  saveActiveSession,
  saveDatabase,
  SESSION_STORAGE_KEY,
  touchActiveSession,
  WARNING_BEFORE_TIMEOUT_MS,
} from '../services/storageService';
import { createBackupSnapshot, validateBackupPayload } from '../services/backupService';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { auth, googleProvider } from '../firebase/config';
import {
  ensureWorkspace,
  pushWorkspaceState,
  removeClassMapping,
  removeDirectoryUser,
  removeMarksBatch,
  removeStudentWithMarks,
  removeTeacherAssignment,
  removeTeacherAssignmentsBatch,
  resetCloudWorkspaceToDefaults,
  subscribeWorkspace,
  syncAuditLog,
  syncCalendar,
  syncClassMapping,
  syncDirectoryUser,
  syncDirectoryUsersBatch,
  syncMarksBatch,
  syncMessage,
  syncModeration,
  syncSchool,
  syncSchoolConfig,
  syncStudentsBatch,
  syncTeacherAssignmentsBatch,
} from '../firebase/firestoreService';
import { buildAssignmentSlotKey } from '../utils/curriculumPresets';
import { canManageUser, getAssignableRolesForActor } from '../services/rbacService';
import { consumeVerifiedOtpChallenge } from '../services/otpService';
import { getPortalHashForRole, setPortalHash } from '../utils/portalRoutes';

export interface ToastNotice {
  id: string;
  tone: 'success' | 'info' | 'warning' | 'error';
  message: string;
}

export type CloudSyncState = 'local' | 'connecting' | 'synced' | 'error';

interface AppContextValue {
  db: AppDatabaseState;
  currentUser: UserAccount | null;
  isOnline: boolean;
  pendingSyncCount: number;
  firebaseUser: User | null;
  cloudSyncState: CloudSyncState;
  cloudSeeded: boolean;
  cloudBusy: boolean;
  toasts: ToastNotice[];
  notify: (message: string, tone?: ToastNotice['tone']) => void;
  dismissToast: (id: string) => void;
  signInWithGoogle: (options?: { remember?: boolean }) => Promise<User | null>;
  signOutGoogle: (options?: { silent?: boolean }) => Promise<void>;
  pushLocalToCloud: () => Promise<void>;
  sessionExpiredNotice: string | null;
  clearSessionExpiredNotice: () => void;
  inactivitySecondsLeft: number | null;
  staySignedIn: () => void;
  loginByUserId: (userId: string, options?: { remember?: boolean }) => void;
  loginWithCredentials: (email: string, schoolName?: string, options?: { remember?: boolean }) => boolean;
  logout: (reason?: 'manual' | 'inactivity') => void;
  updateCalendar: (patch: Partial<AcademicCalendar>) => void;
  upsertSchool: (school: School) => void;
  upsertUser: (user: UserAccount) => boolean;
  updateOwnProfile: (patch: {
    fullName: string;
    email: string;
    phoneNumber?: string;
    passwordHash?: string;
    passwordSalt?: string;
  }) => boolean;
  sendFirebaseResetEmail: (email: string) => Promise<{ ok: boolean; error?: string }>;
  recordAuditEvent: (
    action: string,
    target: string,
    details: string,
    severity?: AuditLogEntry['severity'],
    actorOverride?: { name: string; role: UserRole }
  ) => void;
  issueTemporaryPasswordReset: (params: {
    userId: string;
    passwordSalt: string;
    passwordHash: string;
  }) => UserAccount | null;
  completeOtpPasswordReset: (params: {
    userId: string;
    passwordSalt: string;
    passwordHash: string;
    challengeId: string;
    gatewayDelivered: boolean;
    auditDetails?: string;
  }) => UserAccount | null;
  deleteUser: (userId: string) => void;
  bulkUpdateUsers: (users: UserAccount[], auditAction?: string, auditDetails?: string) => Promise<void>;
  upsertSchoolConfig: (config: SchoolAcademicConfig) => void;
  upsertClassMapping: (mapping: ClassMapping) => void;
  deleteClassMapping: (mappingId: string) => void;
  saveTeacherAssignments: (
    assignments: Omit<TeacherAssignment, 'id'>[],
    options?: { reassignConflicts?: boolean }
  ) => { ok: boolean; savedCount: number; reassignedCount: number; conflicts: TeacherAssignment[] };
  deleteTeacherAssignment: (assignmentId: string) => void;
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
  resetWorkspaceToDefaults: () => Promise<{ ok: boolean; cloudCleared: boolean; deletedCount: number }>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<AppDatabaseState>(() => loadDatabase());
  const initialSessionRef = useRef<{ userId: string | null; expired: boolean } | null>(null);
  if (!initialSessionRef.current) {
    const loaded = loadSavedSession();
    initialSessionRef.current = {
      userId: loaded.session?.userId ?? null,
      expired: loaded.expired,
    };
  }
  const [activeUserId, setActiveUserId] = useState<string | null>(initialSessionRef.current.userId);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string | null>(
    initialSessionRef.current.expired
      ? 'You were signed out due to inactivity. Please sign in again.'
      : null
  );
  const [inactivitySecondsLeft, setInactivitySecondsLeft] = useState<number | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cloudSyncState, setCloudSyncState] = useState<CloudSyncState>('local');
  const [cloudSeeded, setCloudSeeded] = useState(false);
  const [cloudBusy, setCloudBusy] = useState(false);
  const isOnline = useOnlineStatus();
  const lastActivityRef = useRef<number>(Date.now());
  const lastPersistTouchRef = useRef<number>(0);

  const dbRef = useRef(db);
  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  const cloudReadyRef = useRef<{ uid: string | null; seeded: boolean; online: boolean }>({
    uid: null,
    seeded: false,
    online: isOnline,
  });
  useEffect(() => {
    cloudReadyRef.current = {
      uid: firebaseUser?.emailVerified ? firebaseUser.uid : null,
      seeded: cloudSeeded,
      online: isOnline,
    };
  }, [firebaseUser, cloudSeeded, isOnline]);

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

  const mergeRemote = useCallback(
    (patch: (prev: AppDatabaseState) => AppDatabaseState) => {
      setDb((prev) => {
        const next = patch(prev);
        saveDatabase(next);
        return next;
      });
    },
    []
  );

  const runCloudTask = useCallback(
    (task: (uid: string) => Promise<void>) => {
      const { uid, seeded, online } = cloudReadyRef.current;
      if (!uid || !seeded || !online) return;
      task(uid).catch((err) => {
        setCloudSyncState('error');
        const msg = err instanceof Error ? err.message : String(err);
        let display = 'Cloud sync failed. Saved locally.';
        try {
          const parsed = JSON.parse(msg) as { error?: string };
          if (parsed.error) display = `Cloud sync issue: ${parsed.error}`;
        } catch {
          display = `Cloud sync issue: ${msg}`;
        }
        notify(display, 'warning');
      });
    },
    [notify]
  );

  // Listen for Firebase Auth state changes
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setCloudSeeded(false);
        setCloudSyncState('local');
      }
    });
    return () => unsub();
  }, []);

  // Ensure workspace and subscribe to live Firestore updates once signed in with verified email and online
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    if (!firebaseUser.emailVerified) {
      setCloudSyncState('error');
      notify('Please use a verified Google account to enable live cloud sync.', 'warning');
      return;
    }
    if (!isOnline) {
      setCloudSyncState('local');
      return;
    }

    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    setCloudSyncState('connecting');

    ensureWorkspace(firebaseUser)
      .then((meta) => {
        if (cancelled) return;
        setCloudSeeded(meta.seeded);
        unsubscribe = subscribeWorkspace(
          firebaseUser.uid,
          {
            onWorkspaceMeta: (m) => {
              setCloudSeeded(m.seeded);
              setCloudSyncState('synced');
            },
            onCalendar: (calendar) => mergeRemote((prev) => ({ ...prev, calendar })),
            onSchools: (schools) => mergeRemote((prev) => ({ ...prev, schools })),
            onDirectory: (users) => mergeRemote((prev) => ({ ...prev, users })),
            onSchoolConfigs: (schoolConfigs) => mergeRemote((prev) => ({ ...prev, schoolConfigs })),
            onClassMappings: (classMappings) => mergeRemote((prev) => ({ ...prev, classMappings })),
            onTeacherAssignments: (teacherAssignments) =>
              mergeRemote((prev) => ({ ...prev, teacherAssignments })),
            onStudents: (students) => mergeRemote((prev) => ({ ...prev, students })),
            onMarks: (marks) => mergeRemote((prev) => ({ ...prev, marks })),
            onModerations: (moderations) => mergeRemote((prev) => ({ ...prev, moderations })),
            onMessages: (messages) => mergeRemote((prev) => ({ ...prev, messages })),
            onAuditLogs: (auditLogs) => mergeRemote((prev) => ({ ...prev, auditLogs })),
          },
          () => {
            if (!cancelled) {
              setCloudSyncState('error');
            }
          }
        );
        setCloudSyncState('synced');
      })
      .catch(() => {
        if (!cancelled) {
          setCloudSyncState('error');
          notify('Could not reach Firebase Firestore right now. Continuing in local mode until reconnected.', 'warning');
        }
      });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [authReady, firebaseUser, isOnline, mergeRemote, notify]);

  const signInWithGoogle = useCallback(
    async (options?: { remember?: boolean }): Promise<User | null> => {
      setCloudBusy(true);
      try {
        await setPersistence(
          auth,
          options?.remember ? browserLocalPersistence : browserSessionPersistence
        );
        const cred = await signInWithPopup(auth, googleProvider);
        notify(
          `Connected Google account: ${cred.user.email ?? cred.user.displayName ?? 'Verified User'}`,
          'success'
        );
        return cred.user;
      } catch (err) {
        const code = (err as { code?: string })?.code ?? '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          notify('Google sign-in cancelled.', 'info');
        } else {
          notify('Google sign-in failed. Ensure pop-ups are allowed and try again.', 'error');
        }
        return null;
      } finally {
        setCloudBusy(false);
      }
    },
    [notify]
  );

  const signOutGoogle = useCallback(
    async (options?: { silent?: boolean }) => {
      setCloudBusy(true);
      try {
        await signOut(auth);
        setCloudSeeded(false);
        setCloudSyncState('local');
        if (!options?.silent) {
          notify('Disconnected from Firebase cloud sync. Using local storage.', 'info');
        }
      } catch {
        if (!options?.silent) {
          notify('Could not disconnect Google account.', 'error');
        }
      } finally {
        setCloudBusy(false);
      }
    },
    [notify]
  );

  const pushLocalToCloud = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      notify('Sign in with a verified Google account first.', 'warning');
      return;
    }
    setCloudBusy(true);
    setCloudSyncState('connecting');
    try {
      await ensureWorkspace(firebaseUser);
      await pushWorkspaceState(firebaseUser.uid, dbRef.current);
      setCloudSeeded(true);
      setCloudSyncState('synced');
      notify('Live Firebase database initialized and synced with your records.', 'success');
    } catch {
      setCloudSyncState('error');
      notify('Failed to push records to Firebase. Check your connection and try again.', 'error');
    } finally {
      setCloudBusy(false);
    }
  }, [firebaseUser, notify]);

  const makeAuditEntry = (
    actorName: string,
    actorRole: UserRole,
    action: string,
    target: string,
    details: string,
    severity: AuditLogEntry['severity'] = 'info'
  ): AuditLogEntry => ({
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    timestamp: new Date().toISOString(),
    actorName,
    actorRole,
    action,
    target,
    details,
    severity,
  });

  const appendAudit = (
    state: AppDatabaseState,
    actorName: string,
    actorRole: UserRole,
    action: string,
    target: string,
    details: string,
    severity: AuditLogEntry['severity'] = 'info'
  ): AuditLogEntry[] => {
    const entry = makeAuditEntry(actorName, actorRole, action, target, details, severity);
    return [entry, ...state.auditLogs].slice(0, 120);
  };

  // Auto-sync queued teacher gradebook entries when connection returns
  useEffect(() => {
    if (isOnline && pendingSyncCount > 0) {
      const queuedMarks = dbRef.current.marks
        .filter((m) => m.pendingSync)
        .map((m) => ({ ...m, pendingSync: false }));
      const entry = makeAuditEntry(
        currentUser?.fullName ?? 'Offline Sync Service',
        currentUser?.role ?? 'teacher',
        'OFFLINE_QUEUE_SYNC',
        `${pendingSyncCount} gradebook entries`,
        'Automatically synchronized offline marks after connectivity restored.',
        'info'
      );
      commitDb((prev) => ({
        ...prev,
        marks: prev.marks.map((m) => (m.pendingSync ? { ...m, pendingSync: false } : m)),
        auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
      }));
      runCloudTask(async (uid) => {
        await syncMarksBatch(uid, queuedMarks);
        await syncAuditLog(uid, entry);
      });
      notify(`Synced ${pendingSyncCount} offline gradebook entries.`, 'success');
    }
  }, [isOnline, pendingSyncCount, commitDb, currentUser, notify, runCloudTask]);

  useEffect(() => {
    if (currentUser) {
      setPortalHash(getPortalHashForRole(currentUser.role));
    }
  }, [currentUser]);

  const clearSessionExpiredNotice = useCallback(() => {
    setSessionExpiredNotice(null);
  }, []);

  const loginByUserId = useCallback(
    (userId: string, options?: { remember?: boolean }) => {
      const user = db.users.find((u) => u.id === userId && u.active);
      if (!user) return;
      const now = Date.now();
      saveActiveSession(user.id, { remember: options?.remember, now });
      lastActivityRef.current = now;
      lastPersistTouchRef.current = now;
      setInactivitySecondsLeft(null);
      setSessionExpiredNotice(null);
      setActiveUserId(user.id);
      setPortalHash(getPortalHashForRole(user.role));
      notify(`Signed in as ${user.fullName}`, 'success');
    },
    [db.users, notify]
  );

  const loginWithCredentials = useCallback(
    (email: string, schoolName?: string, options?: { remember?: boolean }): boolean => {
      const needle = email.trim().toLowerCase();
      const candidate = db.users.find((u) => u.email.toLowerCase() === needle && u.active);
      if (!candidate) return false;
      if (schoolName && candidate.schoolId) {
        const school = db.schools.find((s) => s.id === candidate.schoolId);
        if (school && !school.name.toLowerCase().includes(schoolName.trim().toLowerCase())) {
          return false;
        }
      }
      const now = Date.now();
      saveActiveSession(candidate.id, { remember: options?.remember, now });
      lastActivityRef.current = now;
      lastPersistTouchRef.current = now;
      setInactivitySecondsLeft(null);
      setSessionExpiredNotice(null);
      setActiveUserId(candidate.id);
      setPortalHash(getPortalHashForRole(candidate.role));
      notify(`Welcome back, ${candidate.fullName}`, 'success');
      return true;
    },
    [db.users, db.schools, notify]
  );

  const logout = useCallback(
    (reason: 'manual' | 'inactivity' = 'manual') => {
      const lastRole = currentUser?.role;
      clearSavedSession();
      setInactivitySecondsLeft(null);
      setActiveUserId(null);
      if (lastRole) {
        setPortalHash(getPortalHashForRole(lastRole));
      }
      if (reason === 'inactivity') {
        const notice = 'You were signed out due to inactivity. Please sign in again.';
        setSessionExpiredNotice(notice);
        notify(notice, 'warning');
        if (auth.currentUser) {
          void signOut(auth).catch(() => undefined);
          setCloudSeeded(false);
          setCloudSyncState('local');
        }
      } else {
        setSessionExpiredNotice(null);
        notify('Signed out cleanly.', 'info');
      }
    },
    [currentUser?.role, notify]
  );

  const staySignedIn = useCallback(() => {
    const now = Date.now();
    lastActivityRef.current = now;
    lastPersistTouchRef.current = now;
    setInactivitySecondsLeft(null);
    touchActiveSession(now);
  }, []);

  // Browser inactivity monitor: warns 60s before timeout, syncs across tabs, checks on wake
  useEffect(() => {
    if (!currentUser) {
      setInactivitySecondsLeft(null);
      return;
    }

    const loaded = loadSavedSession();
    lastActivityRef.current = loaded.session?.lastActivityAt ?? Date.now();

    const recordActivity = () => {
      const now = Date.now();
      lastActivityRef.current = now;
      setInactivitySecondsLeft((prev) => (prev !== null ? null : prev));
      if (now - lastPersistTouchRef.current >= 15000) {
        lastPersistTouchRef.current = now;
        touchActiveSession(now);
      }
    };

    const evaluateSession = () => {
      const now = Date.now();
      const stored = loadSavedSession();
      if (stored.expired) {
        logout('inactivity');
        return;
      }
      const effectiveLastActivity = stored.session
        ? Math.max(lastActivityRef.current, stored.session.lastActivityAt)
        : lastActivityRef.current;
      lastActivityRef.current = effectiveLastActivity;

      const remainingMs = INACTIVITY_TIMEOUT_MS - (now - effectiveLastActivity);
      if (remainingMs <= 0) {
        logout('inactivity');
      } else if (remainingMs <= WARNING_BEFORE_TIMEOUT_MS) {
        setInactivitySecondsLeft(Math.ceil(remainingMs / 1000));
      } else {
        setInactivitySecondsLeft((prev) => (prev !== null ? null : prev));
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== SESSION_STORAGE_KEY) return;
      if (!event.newValue) {
        setInactivitySecondsLeft(null);
        setActiveUserId(null);
        return;
      }
      try {
        const parsed = JSON.parse(event.newValue) as { lastActivityAt?: number; userId?: string };
        if (typeof parsed.lastActivityAt === 'number') {
          lastActivityRef.current = Math.max(lastActivityRef.current, parsed.lastActivityAt);
          setInactivitySecondsLeft((prev) => (prev !== null ? null : prev));
        }
      } catch {
        // Ignore malformed storage payloads
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        evaluateSession();
      }
    };

    const events: (keyof WindowEventMap)[] = [
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
      'pointerdown',
    ];
    for (const ev of events) {
      window.addEventListener(ev, recordActivity, { passive: true });
    }
    window.addEventListener('storage', handleStorage);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const interval = window.setInterval(evaluateSession, 1000);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, recordActivity);
      }
      window.removeEventListener('storage', handleStorage);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(interval);
    };
  }, [currentUser, logout]);

  const updateCalendar = useCallback(
    (patch: Partial<AcademicCalendar>) => {
      const nextCalendar: AcademicCalendar = { ...dbRef.current.calendar, ...patch };
      const entry = makeAuditEntry(
        currentUser?.fullName ?? 'System Admin',
        currentUser?.role ?? 'system_admin',
        'CALENDAR_UPDATED',
        `${patch.academicYear ?? nextCalendar.academicYear} · ${patch.currentTerm ?? nextCalendar.currentTerm}`,
        'Updated academic term dates or publication controls.',
        'info'
      );
      commitDb((prev) => ({
        ...prev,
        calendar: { ...prev.calendar, ...patch },
        auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
      }));
      runCloudTask(async (uid) => {
        await syncCalendar(uid, nextCalendar);
        await syncAuditLog(uid, entry);
      });
      notify('Academic calendar configuration saved.', 'success');
    },
    [commitDb, currentUser, notify, runCloudTask]
  );

  const upsertSchool = useCallback(
    (school: School) => {
      const exists = dbRef.current.schools.some((s) => s.id === school.id);
      const entry = makeAuditEntry(
        currentUser?.fullName ?? 'Admin',
        currentUser?.role ?? 'system_admin',
        exists ? 'SCHOOL_UPDATED' : 'SCHOOL_CREATED',
        school.name,
        `${school.level} · ${school.district}, ${school.province}`,
        'info'
      );
      commitDb((prev) => {
        const schools = prev.schools.some((s) => s.id === school.id)
          ? prev.schools.map((s) => (s.id === school.id ? school : s))
          : [school, ...prev.schools];
        return {
          ...prev,
          schools,
          auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
        };
      });
      runCloudTask(async (uid) => {
        await syncSchool(uid, school);
        await syncAuditLog(uid, entry);
      });
      notify(`Saved ${school.name}.`, 'success');
    },
    [commitDb, currentUser, notify, runCloudTask]
  );

  const upsertUser = useCallback(
    (user: UserAccount): boolean => {
      const existing = dbRef.current.users.find((u) => u.id === user.id);
      if (currentUser && currentUser.role !== 'system_admin') {
        const assignable = getAssignableRolesForActor(currentUser.role);
        if (existing && !canManageUser(currentUser, existing)) {
          notify('You can only update accounts belonging to your own school.', 'error');
          return false;
        }
        if (currentUser.id !== user.id) {
          if (!assignable.includes(user.role)) {
            notify('You do not have permission to assign that role.', 'error');
            return false;
          }
          if (!currentUser.schoolId || user.schoolId !== currentUser.schoolId) {
            notify('School staff can only create or edit users in their own school.', 'error');
            return false;
          }
        }
      }
      const duplicateEmail = dbRef.current.users.some(
        (u) => u.id !== user.id && u.email.toLowerCase() === user.email.trim().toLowerCase()
      );
      if (duplicateEmail) {
        notify(`Account email "${user.email}" is already in use.`, 'error');
        return false;
      }
      const exists = Boolean(existing);
      const entry = makeAuditEntry(
        currentUser?.fullName ?? 'Admin',
        currentUser?.role ?? 'school_it',
        exists ? 'USER_UPDATED' : 'USER_PROVISIONED',
        `${user.fullName} (${user.role})`,
        `Account status: ${user.active ? 'Active' : 'Suspended'}`,
        'info'
      );
      commitDb((prev) => {
        const users = prev.users.some((u) => u.id === user.id)
          ? prev.users.map((u) => (u.id === user.id ? user : u))
          : [user, ...prev.users];
        return {
          ...prev,
          users,
          auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
        };
      });
      runCloudTask(async (uid) => {
        await syncDirectoryUser(uid, user);
        await syncAuditLog(uid, entry);
      });
      notify(`Account saved for ${user.fullName}.`, 'success');
      return true;
    },
    [commitDb, currentUser, notify, runCloudTask]
  );

  const updateOwnProfile = useCallback(
    (patch: {
      fullName: string;
      email: string;
      phoneNumber?: string;
      passwordHash?: string;
      passwordSalt?: string;
    }): boolean => {
      if (!currentUser) return false;
      const cleanEmail = patch.email.trim().toLowerCase();
      if (
        dbRef.current.users.some(
          (u) => u.id !== currentUser.id && u.email.toLowerCase() === cleanEmail
        )
      ) {
        notify('That email address is already used by another account.', 'error');
        return false;
      }
      const updated: UserAccount = {
        ...currentUser,
        fullName: patch.fullName.trim(),
        email: cleanEmail,
        phoneNumber: patch.phoneNumber?.trim() || undefined,
      };
      if (patch.passwordHash && patch.passwordSalt) {
        updated.passwordHash = patch.passwordHash;
        updated.passwordSalt = patch.passwordSalt;
        updated.mustChangePassword = false;
      }
      const entry = makeAuditEntry(
        updated.fullName,
        updated.role,
        'SELF_PROFILE_UPDATED',
        updated.email,
        patch.passwordHash
          ? 'Updated personal profile details and password.'
          : 'Updated personal profile details.',
        'info'
      );
      commitDb((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.id === updated.id ? updated : u)),
        auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
      }));
      runCloudTask(async (uid) => {
        await syncDirectoryUser(uid, updated);
        await syncAuditLog(uid, entry);
      });
      notify('Your profile has been updated.', 'success');
      return true;
    },
    [commitDb, currentUser, notify, runCloudTask]
  );

  const sendFirebaseResetEmail = useCallback(
    async (email: string): Promise<{ ok: boolean; error?: string }> => {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        return { ok: false, error: 'Enter a valid email address.' };
      }
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        notify(`Password reset link sent to ${cleanEmail}.`, 'success');
        return { ok: true };
      } catch (err) {
        const code = (err as { code?: string })?.code ?? '';
        if (code === 'auth/user-not-found') {
          // Anti-enumeration: report neutral confirmation
          notify(`If ${cleanEmail} is linked with Firebase Auth, a reset link has been sent.`, 'info');
          return { ok: true };
        }
        if (code === 'auth/invalid-email') {
          return { ok: false, error: 'Enter a valid email address.' };
        }
        if (code === 'auth/too-many-requests') {
          return { ok: false, error: 'Too many requests. Please wait a few minutes and try again.' };
        }
        return { ok: false, error: 'Could not send reset email right now. Use the 6-digit OTP option.' };
      }
    },
    [notify]
  );

  const recordAuditEvent = useCallback(
    (
      action: string,
      target: string,
      details: string,
      severity: AuditLogEntry['severity'] = 'info',
      actorOverride?: { name: string; role: UserRole }
    ) => {
      const entry = makeAuditEntry(
        actorOverride?.name ?? currentUser?.fullName ?? 'Account Recovery',
        actorOverride?.role ?? currentUser?.role ?? 'student',
        action,
        target,
        details,
        severity
      );
      commitDb((prev) => ({
        ...prev,
        auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
      }));
      runCloudTask(async (uid) => {
        await syncAuditLog(uid, entry);
      });
    },
    [commitDb, currentUser, runCloudTask]
  );

  const issueTemporaryPasswordReset = useCallback(
    ({
      userId,
      passwordSalt,
      passwordHash,
    }: {
      userId: string;
      passwordSalt: string;
      passwordHash: string;
    }): UserAccount | null => {
      const target = dbRef.current.users.find((u) => u.id === userId && u.active);
      if (!target) return null;

      const updated: UserAccount = {
        ...target,
        passwordSalt,
        passwordHash,
        mustChangePassword: true,
      };
      const entry = makeAuditEntry(
        target.fullName,
        target.role,
        'TEMP_PASSWORD_ISSUED',
        target.email,
        'Confirmed identity and reset account to a short-time system-generated password.',
        'warning'
      );
      commitDb((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.id === target.id ? updated : u)),
        auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
      }));
      runCloudTask(async (uid) => {
        await syncDirectoryUser(uid, updated);
        await syncAuditLog(uid, entry);
      });
      clearSavedSession();
      setActiveUserId(null);
      return updated;
    },
    [commitDb, runCloudTask]
  );

  const completeOtpPasswordReset = useCallback(
    ({
      userId,
      passwordSalt,
      passwordHash,
      challengeId,
      gatewayDelivered,
      auditDetails,
    }: {
      userId: string;
      passwordSalt: string;
      passwordHash: string;
      challengeId: string;
      gatewayDelivered: boolean;
      auditDetails?: string;
    }): UserAccount | null => {
      const target = dbRef.current.users.find((u) => u.id === userId && u.active);
      if (!target) return null;

      if (!gatewayDelivered) {
        const consumed = consumeVerifiedOtpChallenge(userId, challengeId);
        if (!consumed) {
          notify('Reset verification expired. Please start again.', 'error');
          return null;
        }
      }

      const updated: UserAccount = {
        ...target,
        passwordSalt,
        passwordHash,
        mustChangePassword: false,
      };
      const entry = makeAuditEntry(
        target.fullName,
        target.role,
        'PASSWORD_RESET_COMPLETED',
        target.email,
        auditDetails ?? 'Completed password reset via verified 6-digit OTP.',
        'warning'
      );
      commitDb((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.id === target.id ? updated : u)),
        auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
      }));
      runCloudTask(async (uid) => {
        await syncDirectoryUser(uid, updated);
        await syncAuditLog(uid, entry);
      });
      clearSavedSession();
      setActiveUserId(null);
      notify('Password updated. Sign in with your new password.', 'success');
      return updated;
    },
    [commitDb, notify, runCloudTask]
  );

  const deleteUser = useCallback(
    (userId: string) => {
      const target = dbRef.current.users.find((u) => u.id === userId);
      if (!target) return;
      if (currentUser?.id === userId) {
        notify('You cannot delete the currently signed-in account.', 'warning');
        return;
      }
      if (currentUser && !canManageUser(currentUser, target)) {
        notify('You do not have permission to delete this account.', 'error');
        return;
      }
      if (
        target.role === 'system_admin' &&
        dbRef.current.users.filter((u) => u.role === 'system_admin').length <= 1
      ) {
        notify('At least one System Admin account must remain.', 'warning');
        return;
      }
      const orphanedAssignmentIds = dbRef.current.teacherAssignments
        .filter((a) => a.teacherId === userId)
        .map((a) => a.id);
      const entry = makeAuditEntry(
        currentUser?.fullName ?? 'Admin',
        currentUser?.role ?? 'system_admin',
        'USER_DELETED',
        `${target.fullName} (${target.role})`,
        orphanedAssignmentIds.length > 0
          ? `Deleted account ${target.email} and cleared ${orphanedAssignmentIds.length} teaching assignment(s).`
          : `Deleted account ${target.email}.`,
        'warning'
      );
      commitDb((prev) => ({
        ...prev,
        users: prev.users.filter((u) => u.id !== userId),
        teacherAssignments: prev.teacherAssignments.filter((a) => a.teacherId !== userId),
        auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
      }));
      runCloudTask(async (uid) => {
        await removeDirectoryUser(uid, userId);
        if (orphanedAssignmentIds.length > 0) {
          await removeTeacherAssignmentsBatch(uid, orphanedAssignmentIds);
        }
        await syncAuditLog(uid, entry);
      });
      notify(`Deleted account ${target.fullName}.`, 'info');
    },
    [commitDb, currentUser, notify, runCloudTask]
  );

  const bulkUpdateUsers = useCallback(
    async (
      updatedUsers: UserAccount[],
      auditAction = 'SYSTEM_CREDENTIALS_UPDATED',
      auditDetails = `Updated profile details and credentials for ${updatedUsers.length} account(s).`
    ) => {
      if (updatedUsers.length === 0) return;
      const entry = makeAuditEntry(
        currentUser?.fullName ?? 'System Admin',
        currentUser?.role ?? 'system_admin',
        auditAction,
        `${updatedUsers.length} system account(s)`,
        auditDetails,
        'info'
      );
      const updatedMap = new Map(updatedUsers.map((u) => [u.id, u]));
      commitDb((prev) => ({
        ...prev,
        users: prev.users.map((u) => updatedMap.get(u.id) ?? u),
        auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
      }));

      const { uid, seeded, online } = cloudReadyRef.current;
      if (uid && online) {
        try {
          if (seeded) {
            await syncDirectoryUsersBatch(uid, updatedUsers);
            await syncAuditLog(uid, entry);
          } else {
            const nextState: AppDatabaseState = {
              ...dbRef.current,
              users: dbRef.current.users.map((u) => updatedMap.get(u.id) ?? u),
              auditLogs: [entry, ...dbRef.current.auditLogs].slice(0, 120),
            };
            await pushWorkspaceState(uid, nextState);
            setCloudSeeded(true);
          }
          setCloudSyncState('synced');
          notify('Profiles and credentials officially saved to Firebase database.', 'success');
          return;
        } catch {
          setCloudSyncState('error');
          notify('Saved locally. Cloud sync failed—please retry from Cloud Sync.', 'warning');
          return;
        }
      }

      notify('Profiles and credentials saved locally. Connect Google Cloud Sync to commit officially to Firebase.', 'success');
    },
    [commitDb, currentUser, notify]
  );

  const upsertSchoolConfig = useCallback(
    (config: SchoolAcademicConfig) => {
      const normalized: SchoolAcademicConfig = {
        ...config,
        updatedAt: new Date().toISOString(),
      };
      const entry = makeAuditEntry(
        currentUser?.fullName ?? 'School IT',
        currentUser?.role ?? 'school_it',
        'SCHOOL_CONFIG_UPDATED',
        `School #${normalized.schoolId}`,
        `Curricula: ${normalized.enabledCurricula.join(' + ')} · ${normalized.gradeLevels.length} grade(s), ${normalized.classes.length} class stream(s), ${normalized.subjects.length} subject(s).`,
        'info'
      );
      commitDb((prev) => {
        const currentList = prev.schoolConfigs ?? [];
        const exists = currentList.some((c) => c.schoolId === normalized.schoolId);
        const schoolConfigs = exists
          ? currentList.map((c) => (c.schoolId === normalized.schoolId ? normalized : c))
          : [...currentList, normalized];
        return {
          ...prev,
          schoolConfigs,
          auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
        };
      });
      runCloudTask(async (uid) => {
        await syncSchoolConfig(uid, normalized);
        await syncAuditLog(uid, entry);
      });
    },
    [commitDb, currentUser, runCloudTask]
  );

  const upsertClassMapping = useCallback(
    (mapping: ClassMapping) => {
      const allowedSubjects = new Set(mapping.subjects.map((s) => s.trim().toUpperCase()));
      const removedAssignmentIds = dbRef.current.teacherAssignments
        .filter(
          (a) =>
            a.schoolId === mapping.schoolId &&
            a.track === mapping.track &&
            a.gradeLevel === mapping.gradeLevel &&
            a.className === mapping.className &&
            !allowedSubjects.has(a.subject.trim().toUpperCase())
        )
        .map((a) => a.id);

      const entry = makeAuditEntry(
        currentUser?.fullName ?? 'School IT',
        currentUser?.role ?? 'school_it',
        'CLASS_MAPPING_SAVED',
        `${mapping.gradeLevel} ${mapping.className}`,
        `Mapped ${mapping.subjects.length} subjects (${mapping.track}${mapping.curriculum ? ` · ${mapping.curriculum}` : ''}).`,
        'info'
      );
      commitDb((prev) => {
        const exists = prev.classMappings.some((c) => c.id === mapping.id);
        const classMappings = exists
          ? prev.classMappings.map((c) => (c.id === mapping.id ? mapping : c))
          : [...prev.classMappings, mapping];
        const removedSet = new Set(removedAssignmentIds);
        return {
          ...prev,
          classMappings,
          teacherAssignments: prev.teacherAssignments.filter((a) => !removedSet.has(a.id)),
          auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
        };
      });
      runCloudTask(async (uid) => {
        await syncClassMapping(uid, mapping);
        if (removedAssignmentIds.length > 0) {
          await removeTeacherAssignmentsBatch(uid, removedAssignmentIds);
        }
        await syncAuditLog(uid, entry);
      });
      notify(`Updated ${mapping.gradeLevel} ${mapping.className} subjects.`, 'success');
    },
    [commitDb, currentUser, notify, runCloudTask]
  );

  const deleteClassMapping = useCallback(
    (mappingId: string) => {
      const target = dbRef.current.classMappings.find((c) => c.id === mappingId);
      if (!target) return;
      const orphanedIds = dbRef.current.teacherAssignments
        .filter(
          (a) =>
            a.schoolId === target.schoolId &&
            a.track === target.track &&
            a.gradeLevel === target.gradeLevel &&
            a.className === target.className
        )
        .map((a) => a.id);
      const entry = makeAuditEntry(
        currentUser?.fullName ?? 'School IT',
        currentUser?.role ?? 'school_it',
        'CLASS_MAPPING_DELETED',
        `${target.gradeLevel} ${target.className}`,
        orphanedIds.length > 0
          ? `Removed ${target.track} class mapping and ${orphanedIds.length} linked teacher assignment(s).`
          : `Removed ${target.track} class mapping.`,
        'warning'
      );
      const orphanSet = new Set(orphanedIds);
      commitDb((prev) => ({
        ...prev,
        classMappings: prev.classMappings.filter((c) => c.id !== mappingId),
        teacherAssignments: prev.teacherAssignments.filter((a) => !orphanSet.has(a.id)),
        auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
      }));
      runCloudTask(async (uid) => {
        await removeClassMapping(uid, mappingId);
        if (orphanedIds.length > 0) {
          await removeTeacherAssignmentsBatch(uid, orphanedIds);
        }
        await syncAuditLog(uid, entry);
      });
      notify(`Deleted class ${target.gradeLevel} ${target.className}.`, 'info');
    },
    [commitDb, currentUser, notify, runCloudTask]
  );

  const saveTeacherAssignments = useCallback(
    (
      incoming: Omit<TeacherAssignment, 'id'>[],
      options?: { reassignConflicts?: boolean }
    ): { ok: boolean; savedCount: number; reassignedCount: number; conflicts: TeacherAssignment[] } => {
      if (incoming.length === 0) {
        return { ok: false, savedCount: 0, reassignedCount: 0, conflicts: [] };
      }
      const existing = dbRef.current.teacherAssignments;
      const bySlot = new Map<string, TeacherAssignment>();
      for (const a of existing) {
        bySlot.set(buildAssignmentSlotKey(a), a);
      }

      const conflicts: TeacherAssignment[] = [];
      const toUpsert: TeacherAssignment[] = [];
      const toDeleteIds: string[] = [];
      let reassignedCount = 0;

      for (const raw of incoming) {
        const key = buildAssignmentSlotKey(raw);
        const currentHolder = bySlot.get(key);
        if (currentHolder && currentHolder.teacherId !== raw.teacherId) {
          if (!options?.reassignConflicts) {
            conflicts.push(currentHolder);
            continue;
          }
          toDeleteIds.push(currentHolder.id);
          reassignedCount += 1;
        }
        if (currentHolder && currentHolder.teacherId === raw.teacherId) {
          // Already assigned to the exact same teacher — skip duplicate
          continue;
        }
        const safeId = `ta_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const created: TeacherAssignment = { ...raw, id: safeId };
        toUpsert.push(created);
        bySlot.set(key, created);
      }

      if (conflicts.length > 0 && !options?.reassignConflicts) {
        notify(
          `${conflicts.length} selected class-subject slot(s) already belong to another teacher.`,
          'warning'
        );
        return { ok: false, savedCount: 0, reassignedCount: 0, conflicts };
      }

      if (toUpsert.length === 0) {
        notify('Selected assignments are already saved for this teacher.', 'info');
        return { ok: true, savedCount: 0, reassignedCount: 0, conflicts: [] };
      }

      const deleteSet = new Set(toDeleteIds);
      const entry = makeAuditEntry(
        currentUser?.fullName ?? 'School IT',
        currentUser?.role ?? 'school_it',
        'TEACHER_ASSIGNMENTS_SAVED',
        `${toUpsert[0].teacherName}`,
        `Assigned ${toUpsert.length} class-subject slot(s)${reassignedCount > 0 ? ` (${reassignedCount} reassigned)` : ''}.`,
        reassignedCount > 0 ? 'warning' : 'info'
      );

      commitDb((prev) => ({
        ...prev,
        teacherAssignments: [
          ...prev.teacherAssignments.filter((a) => !deleteSet.has(a.id)),
          ...toUpsert,
        ],
        auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
      }));
      runCloudTask(async (uid) => {
        if (toDeleteIds.length > 0) {
          await removeTeacherAssignmentsBatch(uid, toDeleteIds);
        }
        await syncTeacherAssignmentsBatch(uid, toUpsert);
        await syncAuditLog(uid, entry);
      });
      notify(
        reassignedCount > 0
          ? `Saved ${toUpsert.length} assignment(s) (${reassignedCount} reassigned).`
          : `Saved ${toUpsert.length} teaching assignment(s).`,
        'success'
      );
      return { ok: true, savedCount: toUpsert.length, reassignedCount, conflicts: [] };
    },
    [commitDb, currentUser, notify, runCloudTask]
  );

  const deleteTeacherAssignment = useCallback(
    (assignmentId: string) => {
      const target = dbRef.current.teacherAssignments.find((a) => a.id === assignmentId);
      if (!target) return;
      const entry = makeAuditEntry(
        currentUser?.fullName ?? 'School IT',
        currentUser?.role ?? 'school_it',
        'TEACHER_ASSIGNMENT_REMOVED',
        `${target.teacherName} · ${target.gradeLevel} ${target.className}`,
        `Removed ${target.subject} teaching assignment.`,
        'info'
      );
      commitDb((prev) => ({
        ...prev,
        teacherAssignments: prev.teacherAssignments.filter((a) => a.id !== assignmentId),
        auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
      }));
      runCloudTask(async (uid) => {
        await removeTeacherAssignment(uid, assignmentId);
        await syncAuditLog(uid, entry);
      });
      notify(`Removed ${target.subject} from ${target.teacherName} (${target.gradeLevel} ${target.className}).`, 'info');
    },
    [commitDb, currentUser, notify, runCloudTask]
  );

  const bulkAddStudents = useCallback(
    (incoming: StudentRecord[]): number => {
      const seenNums = new Set(dbRef.current.students.map((s) => s.studentNumber.trim().toLowerCase()));
      const uniqueNew: StudentRecord[] = [];
      let duplicateOrInvalid = 0;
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
      const added = uniqueNew.length;
      if (added > 0) {
        const entry = makeAuditEntry(
          currentUser?.fullName ?? 'School IT',
          currentUser?.role ?? 'school_it',
          'STUDENT_ENROLLMENT',
          `${added} learner record(s)`,
          `Enrolled ${added} unique learner(s) (${duplicateOrInvalid} duplicate/invalid skipped).`,
          'info'
        );
        commitDb((prev) => ({
          ...prev,
          students: [...uniqueNew, ...prev.students],
          auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
        }));
        runCloudTask(async (uid) => {
          await syncStudentsBatch(uid, uniqueNew);
          await syncAuditLog(uid, entry);
        });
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
    [commitDb, currentUser, notify, runCloudTask]
  );

  const deleteStudent = useCallback(
    (studentId: string) => {
      const target = db.students.find((s) => s.id === studentId);
      if (!target) return;
      const markIds = db.marks.filter((m) => m.studentId === studentId).map((m) => m.id);
      const entry = makeAuditEntry(
        currentUser?.fullName ?? 'School IT',
        currentUser?.role ?? 'school_it',
        'STUDENT_DELETED',
        `${target.fullName} (${target.studentNumber})`,
        `Removed learner and associated grade marks from ${target.gradeLevel} ${target.className}.`,
        'warning'
      );
      commitDb((prev) => ({
        ...prev,
        students: prev.students.filter((s) => s.id !== studentId),
        marks: prev.marks.filter((m) => m.studentId !== studentId),
        auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
      }));
      runCloudTask(async (uid) => {
        await removeStudentWithMarks(uid, studentId, markIds);
        await syncAuditLog(uid, entry);
      });
      notify(`Removed ${target.fullName} (${target.studentNumber}).`, 'info');
    },
    [db.students, db.marks, commitDb, currentUser, notify, runCloudTask]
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
      const queueOffline = offlineMode || !isOnline;
      const entry = makeAuditEntry(
        currentUser?.fullName ?? 'Teacher',
        currentUser?.role ?? 'teacher',
        queueOffline ? 'OFFLINE_MARKS_QUEUED' : 'MARKS_PUBLISHED',
        `${validMarks.length} subject mark(s)`,
        queueOffline
          ? 'Stored locally in offline gradebook queue pending sync.'
          : 'Saved directly to verified academic record.',
        'info'
      );
      commitDb((prev) => {
        const map = new Map(prev.marks.map((m) => [m.id, m]));
        for (const m of validMarks) {
          map.set(m.id, { ...m, pendingSync: queueOffline });
        }
        return {
          ...prev,
          marks: Array.from(map.values()),
          auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
        };
      });
      if (!queueOffline) {
        runCloudTask(async (uid) => {
          await syncMarksBatch(uid, validMarks);
          await syncAuditLog(uid, entry);
        });
      }
      notify(
        queueOffline
          ? `Saved ${validMarks.length} mark(s) offline — queued for automatic sync.`
          : `Saved ${validMarks.length} gradebook mark(s).`,
        queueOffline ? 'warning' : 'success'
      );
    },
    [commitDb, currentUser, isOnline, notify, runCloudTask]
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
      const removedIds = db.marks
        .filter((m) => targetStudentIds.has(m.studentId) && m.term === term && m.subject === subject)
        .map((m) => m.id);
      const removedCount = removedIds.length;
      if (removedCount === 0) {
        notify(`No saved ${subject} marks found for ${gradeLevel} ${className} (${term}).`, 'info');
        return 0;
      }
      const entry = makeAuditEntry(
        currentUser?.fullName ?? 'Teacher',
        currentUser?.role ?? 'teacher',
        'TERM_MARKS_RESET',
        `${gradeLevel} ${className} · ${subject} (${term})`,
        `Reset ${removedCount} saved mark record(s).`,
        'warning'
      );
      commitDb((prev) => ({
        ...prev,
        marks: prev.marks.filter(
          (m) => !(targetStudentIds.has(m.studentId) && m.term === term && m.subject === subject)
        ),
        auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
      }));
      runCloudTask(async (uid) => {
        await removeMarksBatch(uid, removedIds);
        await syncAuditLog(uid, entry);
      });
      notify(`Cleared ${removedCount} saved ${subject} mark(s) for ${term}.`, 'info');
      return removedCount;
    },
    [db.students, db.marks, commitDb, currentUser, notify, runCloudTask]
  );

  const syncPendingMarks = useCallback((): number => {
    const queued = db.marks.filter((m) => m.pendingSync).map((m) => ({ ...m, pendingSync: false }));
    const count = queued.length;
    if (count === 0) return 0;
    const entry = makeAuditEntry(
      currentUser?.fullName ?? 'Teacher',
      currentUser?.role ?? 'teacher',
      'MANUAL_SYNC_COMPLETED',
      `${count} queued marks`,
      'Synchronized local gradebook queue.',
      'info'
    );
    commitDb((prev) => ({
      ...prev,
      marks: prev.marks.map((m) => (m.pendingSync ? { ...m, pendingSync: false } : m)),
      auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
    }));
    runCloudTask(async (uid) => {
      await syncMarksBatch(uid, queued);
      await syncAuditLog(uid, entry);
    });
    notify(`Synchronized ${count} queued gradebook marks.`, 'success');
    return count;
  }, [db.marks, commitDb, currentUser, notify, runCloudTask]);

  const updateModeration = useCallback(
    (id: string, status: ModerationSubmission['status'], note: string) => {
      const existingMod = dbRef.current.moderations.find((m) => m.id === id);
      const updatedMod: ModerationSubmission | undefined = existingMod
        ? { ...existingMod, status, moderatorNote: note }
        : undefined;
      const entry = makeAuditEntry(
        currentUser?.fullName ?? 'DEBS Officer',
        currentUser?.role ?? 'debs_officer',
        'EXAM_MODERATION_ACTION',
        existingMod ? `${existingMod.schoolName} · ${existingMod.gradeLevel}` : id,
        `Status set to ${status}. ${note}`,
        status === 'Returned for Correction' ? 'warning' : 'info'
      );
      commitDb((prev) => ({
        ...prev,
        moderations: prev.moderations.map((m) =>
          m.id === id ? { ...m, status, moderatorNote: note } : m
        ),
        auditLogs: [entry, ...prev.auditLogs].slice(0, 120),
      }));
      if (updatedMod) {
        runCloudTask(async (uid) => {
          await syncModeration(uid, updatedMod);
          await syncAuditLog(uid, entry);
        });
      }
      notify(`Moderation batch marked as ${status}.`, status === 'Approved' ? 'success' : 'warning');
    },
    [commitDb, currentUser, notify, runCloudTask]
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
      runCloudTask(async (uid) => {
        await syncMessage(uid, full);
      });
      notify('Message delivered.', 'success');
    },
    [commitDb, notify, runCloudTask]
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
    notify('Workspace reset to clean defaults with default System Admin account.', 'info');
  }, [notify]);

  const resetWorkspaceToDefaults = useCallback(async (): Promise<{
    ok: boolean;
    cloudCleared: boolean;
    deletedCount: number;
  }> => {
    const fresh = resetDatabaseToSeed();
    const auditEntry = makeAuditEntry(
      currentUser?.fullName ?? 'System Administrator',
      currentUser?.role ?? 'system_admin',
      'WORKSPACE_RESET_TO_DEFAULTS',
      'All Accounts & Schools',
      'Cleared accounts, schools, learners, classes, and marks. Restored default System Admin account.',
      'critical'
    );
    const nextState: AppDatabaseState = {
      ...fresh,
      auditLogs: [auditEntry],
    };

    let cloudCleared = false;
    let deletedCount = 0;

    if (firebaseUser && firebaseUser.emailVerified && isOnline) {
      setCloudBusy(true);
      setCloudSyncState('connecting');
      try {
        await ensureWorkspace(firebaseUser);
        const result = await resetCloudWorkspaceToDefaults(firebaseUser.uid, fresh, auditEntry);
        deletedCount = result.deletedCount;
        cloudCleared = true;
        setCloudSeeded(true);
        setCloudSyncState('synced');
      } catch {
        setCloudSyncState('error');
        notify('Local data cleared, but cloud reset failed. Reconnect Google Cloud Sync and retry.', 'warning');
      } finally {
        setCloudBusy(false);
      }
    }

    saveDatabase(nextState);
    setDb(nextState);
    clearSavedSession();
    setInactivitySecondsLeft(null);
    setActiveUserId(null);
    setPortalHash(getPortalHashForRole('system_admin'));

    notify(
      cloudCleared
        ? `Cleared ${deletedCount} cloud record(s) and local data. Sign in as admin@edulincore.com.`
        : 'All local accounts and records cleared. Sign in as admin@edulincore.com.',
      'success'
    );
    return { ok: true, cloudCleared, deletedCount };
  }, [currentUser, firebaseUser, isOnline, notify]);

  const value: AppContextValue = {
    db,
    currentUser,
    isOnline,
    pendingSyncCount,
    firebaseUser,
    cloudSyncState,
    cloudSeeded,
    cloudBusy,
    toasts,
    notify,
    dismissToast,
    signInWithGoogle,
    signOutGoogle,
    pushLocalToCloud,
    sessionExpiredNotice,
    clearSessionExpiredNotice,
    inactivitySecondsLeft,
    staySignedIn,
    loginByUserId,
    loginWithCredentials,
    logout,
    updateCalendar,
    upsertSchool,
    upsertUser,
    updateOwnProfile,
    sendFirebaseResetEmail,
    recordAuditEvent,
    issueTemporaryPasswordReset,
    completeOtpPasswordReset,
    deleteUser,
    bulkUpdateUsers,
    upsertSchoolConfig,
    upsertClassMapping,
    deleteClassMapping,
    saveTeacherAssignments,
    deleteTeacherAssignment,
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
    resetWorkspaceToDefaults,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppDatabase(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppDatabase must be used inside AppProvider');
  return ctx;
}
