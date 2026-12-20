import type { Permission, RoleDefinition, UserAccount, UserRole } from '../types';

export const ROLE_DEFINITIONS: Record<UserRole, RoleDefinition> = {
  system_admin: {
    role: 'system_admin',
    label: 'System Administrator',
    shortLabel: 'System Admin',
    scope: 'National / Platform-Wide',
    description: 'Global configuration, RBAC policies, audit logs, academic calendar, and disaster recovery.',
    permissions: [
      'manage_global_config',
      'manage_rbac',
      'view_audit_logs',
      'manage_calendar',
      'backup_restore_global',
      'view_province_analytics',
      'view_district_analytics',
    ],
  },
  provincial_officer: {
    role: 'provincial_officer',
    label: 'Provincial Education Officer',
    shortLabel: 'Provincial HQ',
    scope: 'Province Level',
    description: 'Macro-level analytics across districts, pass-rate leaderboards, compliance, and bulk exports.',
    permissions: [
      'view_province_analytics',
      'export_province_reports',
      'view_district_analytics',
    ],
  },
  debs_officer: {
    role: 'debs_officer',
    label: 'District Education Board (DEBS)',
    shortLabel: 'DEBS Office',
    scope: 'District Level',
    description: 'District school tracking, exam moderation approvals, teacher oversight, and summary exports.',
    permissions: [
      'view_district_analytics',
      'moderate_exams',
    ],
  },
  headteacher: {
    role: 'headteacher',
    label: 'Headteacher',
    shortLabel: 'Headteacher',
    scope: 'School Level (Executive)',
    description: 'School oversight, staff and user provisioning for the assigned school, student enrollment, class setup, and results review.',
    permissions: [
      'manage_school_users',
      'bulk_onboard_csv',
      'manage_class_mapping',
      'backup_restore_school',
    ],
  },
  school_it: {
    role: 'school_it',
    label: 'School IT & Examinations Officer',
    shortLabel: 'School IT',
    scope: 'School Level (Primary & Secondary)',
    description: 'User provisioning, bulk CSV onboarding, class/subject mapping, sync triage, and school backups.',
    permissions: [
      'manage_school_users',
      'bulk_onboard_csv',
      'manage_class_mapping',
      'backup_restore_school',
    ],
  },
  teacher: {
    role: 'teacher',
    label: 'Class / Subject Teacher',
    shortLabel: 'Teacher',
    scope: 'Primary (CBC G1–6 / OBC G1–7) & Secondary (CBC Forms 1–6 / OBC G10–12)',
    description: 'Fast offline-first gradebook entry, bulk mark import, continuous assessment, and remarks.',
    permissions: [
      'enter_grades',
      'bulk_upload_grades',
      'message_teachers',
    ],
  },
  student: {
    role: 'student',
    label: 'Student Portal',
    shortLabel: 'Student',
    scope: 'Learner Self-Service',
    description: 'Term-by-term results, watermarked official PDF slips, trend charts, and subject analytics.',
    permissions: [
      'view_own_results',
      'download_result_slip',
    ],
  },
  parent: {
    role: 'parent',
    label: 'Parents & Guardians Portal',
    shortLabel: 'Parents',
    scope: 'Family & Guardian View',
    description: 'Multi-child switcher, result alerts, attendance & conduct, fee clearance, and teacher chat.',
    permissions: [
      'view_children_results',
      'download_result_slip',
      'message_teachers',
    ],
  },
};

export const SCHOOL_SCOPED_ROLES: UserRole[] = [
  'headteacher',
  'school_it',
  'teacher',
  'student',
  'parent',
];

export function isSchoolScopedRole(role: UserRole): boolean {
  return SCHOOL_SCOPED_ROLES.includes(role);
}

export function getAssignableRolesForActor(actorRole: UserRole): UserRole[] {
  if (actorRole === 'system_admin') {
    return [
      'headteacher',
      'school_it',
      'provincial_officer',
      'debs_officer',
      'teacher',
      'student',
      'parent',
      'system_admin',
    ];
  }
  if (actorRole === 'headteacher') {
    return ['school_it', 'teacher', 'student', 'parent'];
  }
  if (actorRole === 'school_it') {
    return ['teacher', 'student', 'parent', 'school_it'];
  }
  return [];
}

export function canManageUser(actor: UserAccount | null, target: UserAccount): boolean {
  if (!actor || !actor.active) return false;
  if (actor.role === 'system_admin') return true;
  if (actor.id === target.id) return true;
  if (actor.role === 'headteacher') {
    return (
      Boolean(actor.schoolId) &&
      target.schoolId === actor.schoolId &&
      ['school_it', 'teacher', 'student', 'parent'].includes(target.role)
    );
  }
  if (actor.role === 'school_it') {
    return (
      Boolean(actor.schoolId) &&
      target.schoolId === actor.schoolId &&
      ['school_it', 'teacher', 'student', 'parent'].includes(target.role)
    );
  }
  return false;
}

export function hasPermission(user: UserAccount | null, permission: Permission): boolean {
  if (!user || !user.active) return false;
  return ROLE_DEFINITIONS[user.role].permissions.includes(permission);
}

export function canAccessPortal(user: UserAccount | null, portalRole: UserRole): boolean {
  if (!user || !user.active) return false;
  return user.role === portalRole;
}

export function getRoleOptions(): RoleDefinition[] {
  return Object.values(ROLE_DEFINITIONS);
}
