import type { UserRole } from '../types';

export interface PortalRouteMeta {
  role: UserRole;
  slug: string;
  label: string;
  shortLabel: string;
  description: string;
  category: 'school' | 'admin';
  aliases?: string[];
}

export const PORTAL_ROUTES: PortalRouteMeta[] = [
  {
    role: 'teacher',
    slug: 'teacher',
    label: 'Teacher Portal',
    shortLabel: 'Teacher',
    description: 'CBC & OBC gradebook entry, class analytics, and learner reports.',
    category: 'school',
    aliases: ['teachers'],
  },
  {
    role: 'student',
    slug: 'student',
    label: 'Student Portal',
    shortLabel: 'Student',
    description: 'Personal results overview, term report slips, and attendance.',
    category: 'school',
    aliases: ['students'],
  },
  {
    role: 'parent',
    slug: 'parent',
    label: 'Parent & Guardian Portal',
    shortLabel: 'Parent',
    description: 'Track children’s progress, fee status, and message teachers.',
    category: 'school',
    aliases: ['parents', 'guardian'],
  },
  {
    role: 'headteacher',
    slug: 'headteacher',
    label: 'Headteacher Portal',
    shortLabel: 'Headteacher',
    description: 'School oversight, staff accounts, learners, classes, and results.',
    category: 'school',
    aliases: ['head', 'principal', 'head-teacher'],
  },
  {
    role: 'school_it',
    slug: 'school-it',
    label: 'School IT Portal',
    shortLabel: 'School IT',
    description: 'Student enrollment, class mappings, staff accounts, and backups.',
    category: 'school',
    aliases: ['it', 'schoolit'],
  },
  {
    role: 'debs_officer',
    slug: 'debs',
    label: 'DEBS District Portal',
    shortLabel: 'DEBS',
    description: 'District exam moderation, CBC/OBC analysis, and school oversight.',
    category: 'admin',
    aliases: ['district'],
  },
  {
    role: 'provincial_officer',
    slug: 'provincial',
    label: 'Provincial Education Portal',
    shortLabel: 'PEO',
    description: 'Provincial performance benchmarking and district exports.',
    category: 'admin',
    aliases: ['peo', 'province'],
  },
  {
    role: 'system_admin',
    slug: 'admin',
    label: 'System Admin Portal',
    shortLabel: 'System Admin',
    description: 'Global academic calendar, schools, directory, and audit logs.',
    category: 'admin',
    aliases: ['system-admin', 'sysadmin'],
  },
];

export type ParsedPortalRoute =
  | { screen: 'landing'; role: null }
  | { screen: 'school_login'; role: UserRole | '' }
  | { screen: 'admin_login'; role: 'system_admin' | 'provincial_officer' | 'debs_officer' }
  | { screen: 'forgot_password'; role: null };

export function getPortalMetaByRole(role: UserRole): PortalRouteMeta {
  return PORTAL_ROUTES.find((r) => r.role === role) ?? PORTAL_ROUTES[0];
}

export function getPortalHashForRole(role: UserRole): string {
  return `#/${getPortalMetaByRole(role).slug}`;
}

export function getPortalUrl(slugOrRole: string): string {
  const byRole = PORTAL_ROUTES.find((r) => r.role === slugOrRole);
  const slug = byRole ? byRole.slug : slugOrRole.replace(/^#?\/?/, '');
  if (typeof window === 'undefined') {
    return `#/${slug}`;
  }
  const base = `${window.location.origin}${window.location.pathname}${window.location.search}`;
  return slug ? `${base}#/${slug}` : `${base}#/`;
}

export function parsePortalHash(rawHash: string): ParsedPortalRoute {
  const cleaned = rawHash.replace(/^#\/?/, '').trim().toLowerCase().split('?')[0].replace(/\/+$/, '');
  if (!cleaned || cleaned === 'home') {
    return { screen: 'landing', role: null };
  }
  if (cleaned === 'login' || cleaned === 'school-login' || cleaned === 'school') {
    return { screen: 'school_login', role: '' };
  }
  if (cleaned === 'forgot-password' || cleaned === 'reset') {
    return { screen: 'forgot_password', role: null };
  }

  const matched = PORTAL_ROUTES.find(
    (entry) => entry.slug === cleaned || (entry.aliases && entry.aliases.includes(cleaned))
  );

  if (matched) {
    if (matched.category === 'admin') {
      return {
        screen: 'admin_login',
        role: matched.role as 'system_admin' | 'provincial_officer' | 'debs_officer',
      };
    }
    return { screen: 'school_login', role: matched.role };
  }

  return { screen: 'landing', role: null };
}

export function setPortalHash(hash: string): void {
  if (typeof window === 'undefined') return;
  const normalized = hash.startsWith('#') ? hash : `#${hash}`;
  if (window.location.hash !== normalized) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${normalized}`);
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy for restricted iframe contexts
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.className = 'fixed -top-full -left-full opacity-0 pointer-events-none';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
