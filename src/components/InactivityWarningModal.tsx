import { Clock, LogOut, ShieldAlert } from 'lucide-react';

interface InactivityWarningModalProps {
  secondsLeft: number;
  onStaySignedIn: () => void;
  onSignOut: () => void;
}

export function InactivityWarningModal({
  secondsLeft,
  onStaySignedIn,
  onSignOut,
}: InactivityWarningModalProps) {
  const safeSeconds = Math.max(0, Math.ceil(secondsLeft));

  return (
    <div
      className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="inactivity-warning-title"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-amber-500 text-slate-950 flex items-center gap-2.5">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <h2 id="inactivity-warning-title" className="text-sm font-extrabold">
            Session Expiring Soon
          </h2>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-4 py-3">
            <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug">
              No activity detected. You will be signed out in{' '}
              <span className="font-mono-num font-extrabold text-amber-700 dark:text-amber-300">
                {safeSeconds}s
              </span>
              .
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out Now
            </button>
            <button
              type="button"
              onClick={onStaySignedIn}
              className="min-h-[40px] px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
            >
              Stay Signed In
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
