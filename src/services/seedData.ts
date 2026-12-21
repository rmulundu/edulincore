import type { AppDatabaseState } from '../types';
import {
  DEFAULT_ADMIN_EMAIL,
  INITIAL_ADMIN_PASSWORD_HASH,
  INITIAL_ADMIN_SALT,
} from '../utils/passwordUtils';

/**
 * Clean fresh-start database containing only the default System Administrator account.
 * Password is stored strictly as a salted SHA-256 hash and must be changed on first sign-in.
 */
export function createSeedDatabase(): AppDatabaseState {
  const year = String(new Date().getFullYear());
  return {
    version: 3,
    calendar: {
      academicYear: year,
      currentTerm: 'Term 1',
      termStartDate: `${year}-01-12`,
      termEndDate: `${year}-04-10`,
      marksEntryDeadline: `${year}-04-03`,
      moderationWindowOpen: false,
      resultsPublished: false,
      autoBackupSchedule: 'daily',
      lastAutoBackupAt: null,
    },
    schools: [],
    users: [
      {
        id: 'usr_admin_1',
        email: DEFAULT_ADMIN_EMAIL,
        fullName: 'System Administrator',
        role: 'system_admin',
        passwordSalt: INITIAL_ADMIN_SALT,
        passwordHash: INITIAL_ADMIN_PASSWORD_HASH,
        mustChangePassword: true,
        active: true,
      },
    ],
    schoolConfigs: [],
    classMappings: [],
    teacherAssignments: [],
    students: [],
    marks: [],
    moderations: [],
    auditLogs: [],
    messages: [],
    schoolExamStats: [],
    subjectExamStats: [],
    backups: [],
  };
}
