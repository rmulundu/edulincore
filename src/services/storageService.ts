import type { AppDatabaseState } from '../types';
import { createSeedDatabase } from './seedData';
import {
  DEFAULT_ADMIN_EMAIL,
  INITIAL_ADMIN_PASSWORD_HASH,
  INITIAL_ADMIN_SALT,
} from '../utils/passwordUtils';

const DB_STORAGE_KEY = 'edulincore_enterprise_db_v1';

const LEGACY_DEMO_USER_IDS = new Set([
  'usr_prov_1',
  'usr_debs_1',
  'usr_it_5',
  'usr_tch_30',
  'usr_tch_32',
  'usr_stu_1',
  'usr_stu_3',
  'usr_par_1',
]);

function migrateAdminSecurityDefaults(state: AppDatabaseState): { state: AppDatabaseState; changed: boolean } {
  let changed = false;

  const filteredUsers = state.users.filter((u) => {
    if (LEGACY_DEMO_USER_IDS.has(u.id)) {
      changed = true;
      return false;
    }
    return true;
  });

  const users = filteredUsers.map((u) => {
    if (u.role === 'system_admin' && !u.passwordHash && u.mustChangePassword === undefined) {
      changed = true;
      return {
        ...u,
        email: u.email || DEFAULT_ADMIN_EMAIL,
        passwordSalt: INITIAL_ADMIN_SALT,
        passwordHash: INITIAL_ADMIN_PASSWORD_HASH,
        mustChangePassword: true,
      };
    }
    return u;
  });

  const classMappings = state.classMappings.map((cm) => {
    if (cm.classTeacherId && LEGACY_DEMO_USER_IDS.has(cm.classTeacherId)) {
      changed = true;
      const { classTeacherId: _removed, ...rest } = cm;
      return rest;
    }
    return cm;
  });

  const teacherAssignments = state.teacherAssignments.filter((ta) => {
    if (LEGACY_DEMO_USER_IDS.has(ta.teacherId)) {
      changed = true;
      return false;
    }
    return true;
  });

  const students = state.students.map((st) => {
    if (st.parentId && LEGACY_DEMO_USER_IDS.has(st.parentId)) {
      changed = true;
      const { parentId: _removed, ...rest } = st;
      return rest;
    }
    return st;
  });

  const messages = state.messages.filter((msg) => {
    if (LEGACY_DEMO_USER_IDS.has(msg.parentId) || LEGACY_DEMO_USER_IDS.has(msg.teacherId)) {
      changed = true;
      return false;
    }
    return true;
  });

  return changed
    ? {
        state: {
          ...state,
          users,
          classMappings,
          teacherAssignments,
          students,
          messages,
        },
        changed: true,
      }
    : { state, changed: false };
}

export function loadDatabase(): AppDatabaseState {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppDatabaseState;
      if (parsed && typeof parsed.version === 'number' && Array.isArray(parsed.schools)) {
        let current = parsed;
        let dirty = false;
        if (!Array.isArray(parsed.schoolExamStats) || !Array.isArray(parsed.subjectExamStats)) {
          const seeded = createSeedDatabase();
          current = {
            ...current,
            schools: seeded.schools,
            schoolExamStats: seeded.schoolExamStats,
            subjectExamStats: seeded.subjectExamStats,
          };
          dirty = true;
        }
        const migrated = migrateAdminSecurityDefaults(current);
        if (migrated.changed) {
          current = migrated.state;
          dirty = true;
        }
        if (dirty) {
          saveDatabase(current);
        }
        return current;
      }
    }
  } catch {
    // Fallback to clean seed if storage is unavailable or corrupted
  }
  const seeded = createSeedDatabase();
  saveDatabase(seeded);
  return seeded;
}

export function saveDatabase(state: AppDatabaseState): { ok: boolean; error?: string } {
  try {
    localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch (err) {
    const message =
      err instanceof DOMException && err.name === 'QuotaExceededError'
        ? 'Browser storage quota exceeded. Export a JSON backup and clear older snapshots.'
        : 'Unable to persist data to browser storage.';
    return { ok: false, error: message };
  }
}

export function resetDatabaseToSeed(): AppDatabaseState {
  const seeded = createSeedDatabase();
  saveDatabase(seeded);
  return seeded;
}

export const SESSION_STORAGE_KEY = 'edulincore_session_v2';
const LEGACY_USER_ID_KEY = 'edulincore_active_user_id_v1';

// Default browser inactivity timeout: 15 minutes
export const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000;
// Show countdown warning 60 seconds before signing out
export const WARNING_BEFORE_TIMEOUT_MS = 60 * 1000;

export interface BrowserSession {
  userId: string;
  loginAt: number;
  lastActivityAt: number;
  remember: boolean;
}

function parseSession(raw: string | null): BrowserSession | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<BrowserSession>;
    if (
      parsed &&
      typeof parsed.userId === 'string' &&
      parsed.userId.length > 0 &&
      typeof parsed.loginAt === 'number' &&
      typeof parsed.lastActivityAt === 'number'
    ) {
      return {
        userId: parsed.userId,
        loginAt: parsed.loginAt,
        lastActivityAt: parsed.lastActivityAt,
        remember: Boolean(parsed.remember),
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function clearSavedSession(): void {
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    localStorage.removeItem(LEGACY_USER_ID_KEY);
  } catch {
    // Ignore
  }
}

export function isSessionExpired(
  session: BrowserSession,
  now = Date.now(),
  timeoutMs = INACTIVITY_TIMEOUT_MS
): boolean {
  return now - session.lastActivityAt >= timeoutMs;
}

export function loadSavedSession(): {
  session: BrowserSession | null;
  expired: boolean;
} {
  try {
    // Clear legacy permanent session key so users migrate to timed browser sessions
    if (localStorage.getItem(LEGACY_USER_ID_KEY)) {
      localStorage.removeItem(LEGACY_USER_ID_KEY);
    }
  } catch {
    // Ignore
  }

  let session: BrowserSession | null = null;
  try {
    session = parseSession(sessionStorage.getItem(SESSION_STORAGE_KEY));
  } catch {
    session = null;
  }
  if (!session) {
    try {
      session = parseSession(localStorage.getItem(SESSION_STORAGE_KEY));
    } catch {
      session = null;
    }
  }

  if (!session) {
    return { session: null, expired: false };
  }

  if (isSessionExpired(session)) {
    clearSavedSession();
    return { session: null, expired: true };
  }

  return { session, expired: false };
}

export function loadSavedUserId(): string | null {
  return loadSavedSession().session?.userId ?? null;
}

export function saveActiveSession(
  userId: string,
  options?: { remember?: boolean; now?: number }
): BrowserSession {
  const now = options?.now ?? Date.now();
  const remember = Boolean(options?.remember);
  const session: BrowserSession = {
    userId,
    loginAt: now,
    lastActivityAt: now,
    remember,
  };
  clearSavedSession();
  try {
    const serialized = JSON.stringify(session);
    if (remember) {
      localStorage.setItem(SESSION_STORAGE_KEY, serialized);
    } else {
      sessionStorage.setItem(SESSION_STORAGE_KEY, serialized);
    }
  } catch {
    // Ignore storage failures
  }
  return session;
}

export function touchActiveSession(now = Date.now()): BrowserSession | null {
  const { session } = loadSavedSession();
  if (!session) return null;
  const updated: BrowserSession = {
    ...session,
    lastActivityAt: now,
  };
  try {
    const serialized = JSON.stringify(updated);
    if (updated.remember) {
      localStorage.setItem(SESSION_STORAGE_KEY, serialized);
    } else {
      sessionStorage.setItem(SESSION_STORAGE_KEY, serialized);
    }
  } catch {
    // Ignore
  }
  return updated;
}

export function saveActiveUserId(userId: string | null): void {
  if (userId) {
    saveActiveSession(userId, { remember: false });
  } else {
    clearSavedSession();
  }
}

