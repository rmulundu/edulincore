import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Save,
  UserRound,
} from 'lucide-react';
import type { EducationTrack, StudentRecord } from '../../types';
import type { AssessmentType } from '../../utils/markDraftStorage';
import { getAssessmentMeta } from '../../utils/markDraftStorage';
import {
  getPresetRemarksForScore,
  type ComputedGradeResult,
  type CurriculumFramework,
  type ScoreValidationResult,
} from '../../utils/grading';

export interface IndividualEntryDraft {
  ca1: string;
  ca2: string;
  examScore: string;
  ca1Absent: boolean;
  ca2Absent: boolean;
  examAbsent: boolean;
  teacherRemark: string;
}

export interface IndividualEntryRowEval {
  student: StudentRecord;
  draft: IndividualEntryDraft;
  v1: ScoreValidationResult;
  v2: ScoreValidationResult;
  vExam: ScoreValidationResult;
  computed: ComputedGradeResult | null;
  isPublished: boolean;
  isSavedForActive: boolean;
  isDirtyForActive: boolean;
  hasErrorForActive: boolean;
  errorMessage?: string;
}

interface TeacherIndividualEntryProps {
  assessmentType: AssessmentType;
  track: EducationTrack;
  curriculum: CurriculumFramework;
  rows: IndividualEntryRowEval[];
  selectedStudentId: string;
  onSelectStudent: (studentId: string) => void;
  onUpdateDraft: (studentId: string, patch: Partial<IndividualEntryDraft>) => void;
  onSaveSingle: (studentId: string, advanceToNextPending: boolean) => void;
  statusFilter: 'all' | 'pending' | 'saved';
  onStatusFilterChange: (next: 'all' | 'pending' | 'saved') => void;
}

export function TeacherIndividualEntry({
  assessmentType,
  track,
  curriculum,
  rows,
  selectedStudentId,
  onSelectStudent,
  onUpdateDraft,
  onSaveSingle,
  statusFilter,
  onStatusFilterChange,
}: TeacherIndividualEntryProps) {
  const filteredRows = rows.filter((r) => {
    if (statusFilter === 'pending') return !r.isSavedForActive;
    if (statusFilter === 'saved') return r.isSavedForActive;
    return true;
  });

  const activeList = filteredRows.length > 0 ? filteredRows : rows;
  const activeIdx = Math.max(
    0,
    activeList.findIndex((r) => r.student.id === selectedStudentId)
  );
  const current = activeList[activeIdx] ?? null;

  if (!current) {
    return (
      <div className="p-8 text-center text-xs text-slate-500">
        No students available in this class yet.
      </div>
    );
  }

  const meta = getAssessmentMeta(assessmentType);
  const pendingCount = rows.filter((r) => !r.isSavedForActive).length;
  const savedCount = rows.filter((r) => r.isSavedForActive).length;
  const isSingle = assessmentType !== 'full';

  const activeScoreValue =
    assessmentType === 'ca1'
      ? current.v1.value
      : assessmentType === 'ca2'
      ? current.v2.value
      : assessmentType === 'examScore'
      ? current.vExam.value
      : current.computed?.finalScore ?? null;

  const presetOptions = getPresetRemarksForScore(activeScoreValue, curriculum);

  const goPrev = () => {
    if (activeIdx > 0) onSelectStudent(activeList[activeIdx - 1].student.id);
  };

  const goNext = () => {
    if (activeIdx < activeList.length - 1) onSelectStudent(activeList[activeIdx + 1].student.id);
  };

  const toggleAbsentField = (field: 'ca1' | 'ca2' | 'examScore', checked: boolean) => {
    const label = getAssessmentMeta(field).label;
    const absentKey = field === 'ca1' ? 'ca1Absent' : field === 'ca2' ? 'ca2Absent' : 'examAbsent';
    if (checked) {
      onUpdateDraft(current.student.id, {
        [field]: '0',
        [absentKey]: true,
        teacherRemark: current.draft.teacherRemark.trim()
          ? current.draft.teacherRemark
          : `Absent for ${label}`,
      });
    } else {
      onUpdateDraft(current.student.id, {
        [field]: '',
        [absentKey]: false,
      });
    }
  };

  return (
    <div className="p-5 space-y-5">
      {/* Picker + Prev/Next Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          <select
            aria-label="Filter individual learners by status"
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value as 'all' | 'pending' | 'saved')}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
          >
            <option value="all">All Learners ({rows.length})</option>
            <option value="pending">Pending ({pendingCount})</option>
            <option value="saved">Saved ({savedCount})</option>
          </select>

          <select
            aria-label="Choose learner"
            value={current.student.id}
            onChange={(e) => onSelectStudent(e.target.value)}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold flex-1 min-w-[200px] max-w-md"
          >
            {activeList.map((r) => (
              <option key={r.student.id} value={r.student.id}>
                {r.student.studentNumber} — {r.student.fullName}{' '}
                {r.isSavedForActive ? '(Saved)' : '(Pending)'}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-mono-num text-slate-500 mr-1">
            {activeIdx + 1} / {activeList.length}
          </span>
          <button
            type="button"
            disabled={activeIdx <= 0}
            onClick={goPrev}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Prev
          </button>
          <button
            type="button"
            disabled={activeIdx >= activeList.length - 1}
            onClick={goNext}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1"
          >
            Next
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Focused Learner Card */}
      <div className="max-w-2xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
              <UserRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                {current.student.fullName}
              </h3>
              <p className="text-xs text-slate-500 font-mono-num">
                {current.student.studentNumber} · {current.student.gender} · {current.student.gradeLevel} {current.student.className}
              </p>
            </div>
          </div>

          <span
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 ${
              current.isDirtyForActive
                ? 'bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300'
                : current.isSavedForActive
                ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
            }`}
          >
            {current.isDirtyForActive
              ? 'Unsaved Changes'
              : current.isSavedForActive
              ? 'Saved'
              : 'Pending Entry'}
          </span>
        </div>

        {/* Inputs */}
        {isSingle ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                {meta.label} Score (0–100)
                <input
                  type="text"
                  inputMode="numeric"
                  disabled={
                    assessmentType === 'ca1'
                      ? current.draft.ca1Absent
                      : assessmentType === 'ca2'
                      ? current.draft.ca2Absent
                      : current.draft.examAbsent
                  }
                  value={
                    assessmentType === 'ca1'
                      ? current.draft.ca1
                      : assessmentType === 'ca2'
                      ? current.draft.ca2
                      : current.draft.examScore
                  }
                  onChange={(e) =>
                    onUpdateDraft(current.student.id, { [assessmentType]: e.target.value })
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !current.hasErrorForActive) {
                      e.preventDefault();
                      onSaveSingle(current.student.id, true);
                    }
                  }}
                  placeholder="Enter 0–100"
                  className="mt-1.5 w-full min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-lg font-bold font-mono-num text-center disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>

              <label className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={
                    assessmentType === 'ca1'
                      ? current.draft.ca1Absent
                      : assessmentType === 'ca2'
                      ? current.draft.ca2Absent
                      : current.draft.examAbsent
                  }
                  onChange={(e) => toggleAbsentField(assessmentType, e.target.checked)}
                  className="w-4 h-4 accent-amber-600"
                />
                Mark Absent for {meta.label}
              </label>
            </div>

            {/* Existing Context Summary */}
            <div className="grid grid-cols-3 gap-2.5 text-xs font-mono-num">
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-center">
                <span className="font-sans text-[10px] uppercase text-slate-500 block">Test 1</span>
                <strong>{current.draft.ca1Absent ? 'ABS' : current.draft.ca1 || '—'}</strong>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-center">
                <span className="font-sans text-[10px] uppercase text-slate-500 block">Test 2</span>
                <strong>{current.draft.ca2Absent ? 'ABS' : current.draft.ca2 || '—'}</strong>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-center">
                <span className="font-sans text-[10px] uppercase text-slate-500 block">Exam</span>
                <strong>{current.draft.examAbsent ? 'ABS' : current.draft.examScore || '—'}</strong>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(['ca1', 'ca2', 'examScore'] as const).map((field) => {
              const label = getAssessmentMeta(field).label;
              const isAbs =
                field === 'ca1'
                  ? current.draft.ca1Absent
                  : field === 'ca2'
                  ? current.draft.ca2Absent
                  : current.draft.examAbsent;
              const val = current.draft[field];
              const fieldValid =
                field === 'ca1'
                  ? current.v1.valid
                  : field === 'ca2'
                  ? current.v2.valid
                  : current.vExam.valid;
              return (
                <div
                  key={field}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 space-y-2"
                >
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">
                    {label}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={isAbs}
                    value={val}
                    onChange={(e) => onUpdateDraft(current.student.id, { [field]: e.target.value })}
                    placeholder="0–100"
                    className={`w-full min-h-[42px] px-3 rounded-lg border text-center font-mono-num text-sm font-bold disabled:opacity-50 ${
                      !fieldValid
                        ? 'border-red-500 bg-red-50 dark:bg-red-950/30 text-red-700'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'
                    }`}
                  />
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isAbs}
                      onChange={(e) => toggleAbsentField(field, e.target.checked)}
                      className="w-3.5 h-3.5 accent-amber-600"
                    />
                    Absent
                  </label>
                </div>
              );
            })}
          </div>
        )}

        {/* Live Final Grade Preview */}
        {current.computed && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-blue-800 dark:text-blue-300">
                Computed {track === 'primary' ? 'Primary (20/20/60)' : 'Secondary ECZ (15/15/70)'} Grade
              </p>
              <p className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5">
                {current.computed.finalScore}% · Grade {current.computed.gradeCode} ({current.computed.gradeLabel})
              </p>
            </div>
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          </div>
        )}

        {/* Remark */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Teacher Remark (optional)
            </label>
            <select
              aria-label="Choose preset remark"
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  onUpdateDraft(current.student.id, { teacherRemark: e.target.value });
                }
              }}
              className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium"
            >
              <option value="">Insert preset comment…</option>
              {presetOptions.map((txt) => (
                <option key={txt} value={txt}>
                  {txt}
                </option>
              ))}
            </select>
          </div>
          <input
            type="text"
            value={current.draft.teacherRemark}
            onChange={(e) =>
              onUpdateDraft(current.student.id, { teacherRemark: e.target.value })
            }
            placeholder={
              current.computed
                ? current.computed.remark
                : 'Add an optional note or choose a preset comment above'
            }
            className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          />
        </div>

        {current.errorMessage && (
          <p className="text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl px-3 py-2">
            {current.errorMessage}
          </p>
        )}

        {/* Save Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            disabled={current.hasErrorForActive}
            onClick={() => onSaveSingle(current.student.id, false)}
            className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            Save Student Mark
          </button>
          <button
            type="button"
            disabled={current.hasErrorForActive}
            onClick={() => onSaveSingle(current.student.id, true)}
            className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            Save & Next Pending
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
