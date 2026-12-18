import { WifiOff, RefreshCw } from 'lucide-react';
import { useAppDatabase } from '../hooks/useAppDatabase';

export function OfflineIndicator() {
  const { isOnline, pendingSyncCount, syncPendingMarks } = useAppDatabase();

  if (isOnline && pendingSyncCount === 0) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print border-b border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/60 px-4 py-2 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2"
    >
      <div className="flex items-center gap-2">
        <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
        <span>
          {!isOnline
            ? 'Offline Mode — Viewing cached academic records. Gradebook edits are queued safely.'
            : `${pendingSyncCount} offline gradebook record(s) awaiting sync.`}
        </span>
      </div>
      {isOnline && pendingSyncCount > 0 && (
        <button
          type="button"
          onClick={() => syncPendingMarks()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-600 text-white font-semibold hover:bg-amber-700 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Sync Now
        </button>
      )}
    </div>
  );
}
