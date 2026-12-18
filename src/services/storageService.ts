import type { AppDatabaseState } from '../types';
import { createSeedDatabase } from './seedData';

const DB_STORAGE_KEY = 'edulincore_enterprise_db_v1';
const SESSION_STORAGE_KEY = 'edulincore_active_user_id_v1';

export function loadDatabase(): AppDatabaseState {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppDatabaseState;
      if (parsed && typeof parsed.version === 'number' && Array.isArray(parsed.schools)) {
        if (!Array.isArray(parsed.schoolExamStats) || !Array.isArray(parsed.subjectExamStats)) {
          const seeded = createSeedDatabase();
          const merged: AppDatabaseState = {
            ...parsed,
            schools: seeded.schools,
            schoolExamStats: seeded.schoolExamStats,
            subjectExamStats: seeded.subjectExamStats,
          };
          saveDatabase(merged);
          return merged;
        }
        return parsed;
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
