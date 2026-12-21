import type { AppDatabaseState } from '../types';
import { createSeedDatabase } from './seedData';

const DB_STORAGE_KEY = 'edulincore_enterprise_db_v3';
const LEGACY_DB_STORAGE_KEYS = [
  'edulincore_enterprise_db_v1',
  'edulincore_enterprise_db_v2',
];
const LEGACY_OTP_STORAGE_KEY = 'edulincore_otp_challenges_v1';

function ensureAdminAccountPresent(state: AppDatabaseState): {
  state: AppDatabaseState;
  changed: boolean;
} {
  const hasAdmin = state.users.some((u) => u.role === 'system_admin' && u.active);
  if (hasAdmin) {
    return { state, changed: false };
  }
  const freshAdmin = createSeedDatabase().users[0];
  return {
    state: {
      ...state,
      users: [freshAdmin, ...state.users],
    },
    changed: true,
  };
}

function clearLegacyBrowserKeys(): void {
  try {
    LEGACY_DB_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
    localStorage.removeItem(LEGACY_OTP_STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
}

export function loadDatabase(): AppDatabaseState {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppDatabaseState;
      if (parsed && typeof parsed.version === 'number' && parsed.version >= 3 && Array.isArray(parsed.schools)) {
        const current: AppDatabaseState = {
          ...parsed,
          schoolExamStats: Array.isArray(parsed.schoolExamStats) ? parsed.schoolExamStats : [],
          subjectExamStats: Array.isArray(parsed.subjectExamStats) ? parsed.subjectExamStats : [],
          schoolConfigs: Array.isArray(parsed.schoolConfigs) ? parsed.schoolConfigs : [],
          teacherAssignments: Array.isArray(parsed.teacherAssignments) ? parsed.teacherAssignments : [],
          backups: Array.isArray(parsed.backups) ? parsed.backups : [],
        };
        const checked = ensureAdminAccountPresent(current);
        if (checked.changed) {
          saveDatabase(checked.state);
        }
        return checked.state;
      }
    }
  } catch {
    // Fallback to clean seed if storage is unavailable or corrupted
  }
  // Migrating to v3 resets System Admin credentials back to defaults and clears stale sessions
  clearLegacyBrowserKeys();
  clearSavedSession();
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
  clearLegacyBrowserKeys();
  try {
    localStorage.removeItem(LEGACY_OTP_STORAGE_KEY);
  } catch {
    // Ignore
  }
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

