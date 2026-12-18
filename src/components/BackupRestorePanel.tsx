import React, { useRef, useState } from 'react';
import {
  Database,
  Download,
  FileSpreadsheet,
  FileCode2,
  RotateCcw,
  ShieldCheck,
  Upload,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useAppDatabase } from '../hooks/useAppDatabase';
import {
  exportMarksAsCsv,
  exportSnapshotAsJson,
  exportStateAsSql,
  validateBackupPayload,
} from '../services/backupService';
import { formatDateTime } from '../utils/formatters';

import { ConfirmDialog } from './ConfirmDialog';

interface BackupRestorePanelProps {
  scope: 'global' | 'school';
  schoolId?: number;
}

export function BackupRestorePanel({ scope, schoolId }: BackupRestorePanelProps) {
  const { db, updateCalendar, createSnapshot, restoreFromSnapshotJson, notify } = useAppDatabase();
  const [label, setLabel] = useState(
    scope === 'school' ? `School #${schoolId ?? ''} Pre-Publication Snapshot` : 'National Term 2 Snapshot'
  );
  const [pendingRestore, setPendingRestore] = useState<{
    rawJson: string;
    fileName: string;
    summary: { schools: number; users: number; students: number; marks: number };
  } | null>(null);
  const [confirmSnapshot, setConfirmSnapshot] = useState<{
    payloadJson: string;
    expectedChecksum?: string;
    description: string;
    fromUpload?: boolean;
  } | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const visibleBackups = db.backups.filter((b) =>
    scope === 'global' ? true : b.scope === 'school' && b.schoolId === schoolId
  );

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setRestoreError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        const parsed = JSON.parse(text);
        const payloadText = parsed.format === 'edulincore-backup-v1' && parsed.data
          ? JSON.stringify(parsed.data, null, 2)
          : text;
        const expectedChecksum = parsed.format === 'edulincore-backup-v1' ? parsed.checksum : undefined;
        const result = validateBackupPayload(payloadText, expectedChecksum);
        if (!result.valid || !result.recordSummary) {
          setRestoreError(result.error ?? 'Backup validation failed.');
          setPendingRestore(null);
          return;
        }
        setPendingRestore({
          rawJson: payloadText,
          fileName: file.name,
          summary: result.recordSummary,
        });
      } catch {
        setRestoreError('Unable to read backup JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Manual & Scheduled Snapshots */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Point-in-Time Snapshots & Exports
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Create verified checkpoints or export structured JSON, CSV, and SQL archives.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Snapshot Label
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="mt-1.5 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => createSnapshot(scope, label || 'Manual Checkpoint', schoolId, 'manual')}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                Create Verified Snapshot
              </button>
              <button
                type="button"
                onClick={() => {
                  exportMarksAsCsv(db, schoolId);
                  notify('Exported CSV results archive.', 'success');
                }}
                className="inline-flex items-center gap-2 min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  exportStateAsSql(db, schoolId);
                  notify('Generated SQL transaction dump.', 'success');
                }}
                className="inline-flex items-center gap-2 min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                <FileCode2 className="w-4 h-4 text-sky-600" />
                Export SQL
              </button>
            </div>
          </div>

          {scope === 'global' && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Automated Backup Cadence
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                  Last automated run: {formatDateTime(db.calendar.lastAutoBackupAt)}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {(['off', 'daily', 'weekly'] as const).map((cadence) => (
                  <button
                    key={cadence}
                    type="button"
                    onClick={() => {
                      updateCalendar({ autoBackupSchedule: cadence });
                      if (cadence !== 'off') {
                        createSnapshot('global', `Scheduled (${cadence}) Checkpoint`, undefined, 'scheduled');
                      }
                    }}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold capitalize transition-colors ${
                      db.calendar.autoBackupSchedule === cadence
                        ? 'bg-slate-900 dark:bg-blue-700 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {cadence}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Safe Recovery & Verification */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              Verified Point-in-Time Restore
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Upload a JSON snapshot exported by Edulincore. Integrity checksum and schema are verified before overwriting active data.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileUpload}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full min-h-[52px] rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-600 dark:hover:border-blue-500 flex items-center justify-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 transition-colors"
          >
            <Upload className="w-4 h-4 text-blue-600" />
            Select Verified JSON Snapshot File
          </button>

          {restoreError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{restoreError}</span>
            </div>
          )}

          {pendingRestore && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4" />
                <span>Verified: {pendingRestore.fileName}</span>
              </div>
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-mono-num">
                {pendingRestore.summary.schools} schools · {pendingRestore.summary.students} students ·{' '}
                {pendingRestore.summary.marks} marks
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setConfirmSnapshot({
                      payloadJson: pendingRestore.rawJson,
                      description: `Restoring "${pendingRestore.fileName}" (${pendingRestore.summary.students} students, ${pendingRestore.summary.marks} marks) will replace current records.`,
                      fromUpload: true,
                    })
                  }
                  className="min-h-[38px] px-3.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                >
                  Confirm & Restore Dataset
                </button>
                <button
                  type="button"
                  onClick={() => setPendingRestore(null)}
                  className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/50"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Snapshot History Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Saved Recovery Snapshots ({visibleBackups.length})
          </h4>
        </div>

        {visibleBackups.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
            No manual snapshots created in this session yet. Click &ldquo;Create Verified Snapshot&rdquo; above to capture a checkpoint.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3 font-semibold">Checkpoint Label</th>
                  <th className="py-2.5 px-3 font-semibold">Created</th>
                  <th className="py-2.5 px-3 font-semibold">Checksum</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Records</th>
                  <th className="py-2.5 pl-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleBackups.map((snap) => (
                  <tr key={snap.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{snap.label}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {snap.type.toUpperCase()} · {snap.createdBy}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600 dark:text-slate-300">
                      {formatDateTime(snap.createdAt)}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                      {snap.checksum}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-700 dark:text-slate-300">
                      {snap.recordCounts.students} stu · {snap.recordCounts.marks} marks
                    </td>
                    <td className="py-2.5 pl-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => exportSnapshotAsJson(snap)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        JSON
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmSnapshot({
                            payloadJson: snap.payloadJson,
                            expectedChecksum: snap.checksum,
                            description: `Restoring "${snap.label}" (${snap.recordCounts.students} students, ${snap.recordCounts.marks} marks) will replace current active records.`,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 text-white hover:bg-amber-700 font-semibold"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmSnapshot !== null}
        title="Restore Verified Backup Snapshot?"
        description={confirmSnapshot?.description ?? ''}
        confirmLabel="Restore Dataset"
        tone="warning"
        onConfirm={() => {
          if (!confirmSnapshot) return;
          const res = restoreFromSnapshotJson(
            confirmSnapshot.payloadJson,
            confirmSnapshot.expectedChecksum
          );
          if (res.ok && confirmSnapshot.fromUpload) {
            setPendingRestore(null);
          }
          setConfirmSnapshot(null);
        }}
        onCancel={() => setConfirmSnapshot(null)}
      />
    </div>
  );
}
