import type { AppDatabaseState } from '../types';
import { createSeedDatabase } from './seedData';
import {
  DEFAULT_ADMIN_EMAIL,
  INITIAL_ADMIN_PASSWORD_HASH,
  INITIAL_ADMIN_SALT,
} from '../utils/passwordUtils';

const DB_STORAGE_KEY = 'edulincore_enterprise_db_v1';
const SESSION_STORAGE_KEY = 'edulincore_active_user_id_v1';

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
