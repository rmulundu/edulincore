import { useEffect, useState } from 'react';
import { ArrowRight, Check, Copy, X } from 'lucide-react';
import type { UserRole } from '../types';
import {
  copyTextToClipboard,
  getPortalUrl,
  PORTAL_ROUTES,
  type PortalRouteMeta,
} from '../utils/portalRoutes';

interface PortalLinksPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPortal: (entry: PortalRouteMeta) => void;
  onCopied?: (message: string) => void;
}

export function PortalLinksPanel({
  isOpen,
  onClose,
  onOpenPortal,
  onCopied,
}: PortalLinksPanelProps) {
  const [copiedRole, setCopiedRole] = useState<UserRole | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const schoolPortals = PORTAL_ROUTES.filter((p) => p.category === 'school');
  const adminPortals = PORTAL_ROUTES.filter((p) => p.category === 'admin');

  const handleCopy = async (entry: PortalRouteMeta) => {
    const ok = await copyTextToClipboard(getPortalUrl(entry.slug));
    if (ok) {
      setCopiedRole(entry.role);
      onCopied?.(`Copied ${entry.label} link.`);
      window.setTimeout(() => {
        setCopiedRole((curr) => (curr === entry.role ? null : curr));
      }, 2000);
    }
  };

  const renderRow = (entry: PortalRouteMeta) => {
    const isCopied = copiedRole === entry.role;
    return (
      <div
        key={entry.role}
        className="flex items-center justify-between gap-3 py-3"
      >
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
            {entry.label}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopy(entry)}
            className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              isCopied
                ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            aria-label={`Copy link for ${entry.label}`}
          >
            {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{isCopied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPortal(entry);
            }}
            className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-600 dark:hover:border-blue-500 text-slate-900 dark:text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Open</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="portal-directory-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2
              id="portal-directory-title"
              className="text-lg font-bold text-slate-900 dark:text-white"
            >
              Direct Portal Links
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Jump directly to a role login screen or copy a shareable link.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            aria-label="Close portal links"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 pb-1">
            School Portals
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-b border-slate-100 dark:border-slate-800">
            {schoolPortals.map(renderRow)}
          </div>
        </div>

        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 pb-1">
            Administrative Portals
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-b border-slate-100 dark:border-slate-800">
            {adminPortals.map(renderRow)}
          </div>
        </div>
      </div>
    </div>
  );
}
