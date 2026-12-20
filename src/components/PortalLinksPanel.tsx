import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  Copy,
  GraduationCap,
  Landmark,
  Link2,
  Server,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { UserRole } from '../types';
import {
  copyTextToClipboard,
  getPortalUrl,
  PORTAL_ROUTES,
  type PortalRouteMeta,
} from '../utils/portalRoutes';

const PORTAL_ICONS: Record<UserRole, LucideIcon> = {
  teacher: BookOpen,
  student: GraduationCap,
  parent: Users,
  headteacher: UserCheck,
  school_it: Server,
  debs_officer: Building2,
  provincial_officer: Landmark,
  system_admin: ShieldCheck,
};

interface PortalLinksPanelProps {
  onOpenPortal: (entry: PortalRouteMeta) => void;
  onCopied?: (message: string) => void;
}

export function PortalLinksPanel({ onOpenPortal, onCopied }: PortalLinksPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const [copiedRole, setCopiedRole] = useState<UserRole | null>(null);

  const schoolPortals = PORTAL_ROUTES.filter((p) => p.category === 'school');
  const adminPortals = PORTAL_ROUTES.filter((p) => p.category === 'admin');

  const handleCopy = async (entry: PortalRouteMeta) => {
    const url = getPortalUrl(entry.slug);
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedRole(entry.role);
      onCopied?.(`Copied ${entry.label} link.`);
      window.setTimeout(() => {
        setCopiedRole((curr) => (curr === entry.role ? null : curr));
      }, 2000);
    }
  };

  const renderCard = (entry: PortalRouteMeta) => {
    const isCopied = copiedRole === entry.role;
    const Icon = PORTAL_ICONS[entry.role];

    return (
      <div
        key={entry.role}
        className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800/80 hover:border-blue-300 dark:hover:border-blue-700 p-4 flex flex-col justify-between gap-3.5 transition-all"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-100/80 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300 flex items-center justify-center shrink-0">
            <Icon className="w-4 h-4" />
          </div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white leading-snug truncate">
            {entry.label}
          </h4>
        </div>

        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => onOpenPortal(entry)}
            className="flex-1 min-h-[36px] px-3 rounded-lg bg-blue-900 hover:bg-blue-950 dark:bg-blue-700 dark:hover:bg-blue-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <span>Open</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleCopy(entry)}
            className={`min-h-[36px] min-w-[36px] rounded-lg border inline-flex items-center justify-center transition-colors ${
              isCopied
                ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            aria-label={`Copy link for ${entry.label}`}
            title={`Copy ${entry.label} link`}
          >
            {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      id="portal-links"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 sm:px-6 py-5 space-y-5 shadow-sm"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
            <h3 className="text-sm sm:text-base font-extrabold text-blue-900 dark:text-blue-300">
              Portals
            </h3>
          </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-label={expanded ? 'Hide direct portal links' : 'Expand direct portal links'}
          className="self-start sm:self-auto shrink-0 min-h-[34px] px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
        >
          <span className="font-mono-num text-base leading-none">{expanded ? '-' : '+'}</span>
          <span>{expanded ? 'Hide' : 'Expand'}</span>
        </button>
      </div>

      {expanded && (
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-5">
          <div className="space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              School Portals
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {schoolPortals.map(renderCard)}
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Administrative Portals
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {adminPortals.map(renderCard)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
