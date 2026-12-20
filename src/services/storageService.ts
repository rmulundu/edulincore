import type { AppDatabaseState } from '../types';
import { createSeedDatabase } from './seedData';
import {
  DEFAULT_ADMIN_EMAIL,
  INITIAL_ADMIN_PASSWORD_HASH,
  INITIAL_ADMIN_SALT,
} from '../utils/passwordUtils';

const DB_STORAGE_KEY = 'edulincore_enterprise_db_v1';
const SESSION_STORAGE_KEY = 'edulincore_active_user_id_v1';

function migrateAdminSecurityDefaults(state: AppDatabaseState): { state: AppDatabaseState; changed: boolean } {
  let changed = false;
  const users = state.users.map((u) => {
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
  return changed ? { state: { ...state, users }, changed: true } : { state, changed: false };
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

export function loadSavedUserId(): string | null {
  try {
    return localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveActiveUserId(userId: string | null): void {
  try {
    if (userId) {
      localStorage.setItem(SESSION_STORAGE_KEY, userId);
    } else {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}
