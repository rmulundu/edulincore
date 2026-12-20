import { useState } from 'react';
import { Cloud, CloudUpload, Loader2, LogOut } from 'lucide-react';
import { useAppDatabase } from '../hooks/useAppDatabase';

interface CloudSyncCardProps {
  compact?: boolean;
}

export function CloudSyncCard({ compact = false }: CloudSyncCardProps) {
  const {
    firebaseUser,
    cloudSeeded,
    cloudBusy,
    signInWithGoogle,
    signOutGoogle,
    pushLocalToCloud,
  } = useAppDatabase();
  const [rememberDevice, setRememberDevice] = useState(false);

  if (!firebaseUser) {
    return (
      <div className="space-y-1.5">
        <button
          type="button"
          onClick={() => void signInWithGoogle({ remember: rememberDevice })}
          disabled={cloudBusy}
          className={`w-full ${
            compact ? 'min-h-[38px] px-3 text-xs' : 'min-h-[42px] px-3.5 text-sm'
          } rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60`}
        >
          {cloudBusy ? (
            <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
          ) : (
            <Cloud className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          )}
          <span>{compact ? 'Connect Cloud Sync' : 'Connect Google for Live Cloud Sync'}</span>
        </button>
        <label className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={rememberDevice}
            onChange={(e) => setRememberDevice(e.target.checked)}
            className="rounded border-slate-300 accent-blue-600"
          />
          Remember device
        </label>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/70 bg-blue-50/70 dark:bg-blue-950/40 p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Cloud className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-900 dark:text-white truncate">
              {firebaseUser.displayName || 'Google Account'}
            </p>
            <p className="text-[10px] text-slate-600 dark:text-slate-300 truncate">
              {firebaseUser.email}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void signOutGoogle()}
          disabled={cloudBusy}
          className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors shrink-0"
          aria-label="Disconnect Google cloud account"
          title="Disconnect Google account"
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>

      {!cloudSeeded ? (
        <button
          type="button"
          onClick={() => void pushLocalToCloud()}
          disabled={cloudBusy}
          className="w-full min-h-[34px] px-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
        >
          {cloudBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudUpload className="w-3.5 h-3.5" />}
          <span>Upload Local Data to Cloud</span>
        </button>
      ) : (
        <p className="text-[10px] font-semibold text-blue-800 dark:text-blue-300 px-0.5">
          Firebase cloud database active across devices
        </p>
      )}
    </div>
  );
}
