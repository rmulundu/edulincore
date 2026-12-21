import { Download, Printer } from 'lucide-react';
import type { ComputedGradeResult, CurriculumFramework } from '../../utils/grading';
import { formatOrdinal } from '../../utils/grading';
import { triggerFileDownload } from '../../utils/csv';
import type { School, StudentRecord, TeacherAssignment } from '../../types';

export interface ProgressSheetRow {
  student: StudentRecord;
  ca1: number | null;
  ca2: number | null;
  examScore: number | null;
  ca1Absent: boolean;
  ca2Absent: boolean;
  examAbsent: boolean;
  computed: ComputedGradeResult | null;
  rank: number | null;
  isPublished: boolean;
  remark: string;
}

interface TeacherProgressSheetProps {
  school: School | undefined;
  teacherName: string;
  assignment: TeacherAssignment;
  academicYear: string;
  term: 'Term 1' | 'Term 2' | 'Term 3';
  scaleTitle: string;
  curriculum: CurriculumFramework;
  rows: ProgressSheetRow[];
  onEditStudent?: (studentId: string) => void;
}

function formatCellScore(score: number | null, absent: boolean): string {
  if (absent) return 'ABS';
  if (score === null) return '—';
  return String(score);
}

export function TeacherProgressSheet({
  school,
  teacherName,
  assignment,
  academicYear,
  term,
  scaleTitle,
  curriculum,
  rows,
  onEditStudent,
}: TeacherProgressSheetProps) {
  const t1Count = rows.filter((r) => r.ca1 !== null || r.ca1Absent).length;
  const t2Count = rows.filter((r) => r.ca2 !== null || r.ca2Absent).length;
  const examCount = rows.filter((r) => r.examScore !== null || r.examAbsent).length;
  const completeRows = rows.filter((r) => r.computed !== null);
  const scores = completeRows.map((r) => r.computed!.finalScore);
  const meanScore =
    scores.length > 0
      ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
      : null;
  const passCount = completeRows.filter((r) => r.computed!.passed).length;
  const passRate =
    completeRows.length > 0 ? Math.round((passCount / completeRows.length) * 100) : null;
  const highest = scores.length > 0 ? Math.max(...scores) : null;
  const lowest = scores.length > 0 ? Math.min(...scores) : null;

  const handleExportCsv = () => {
    const header = [
      'Student ID',
      'Full Name',
      'Gender',
      'Test 1 (CA1)',
      'Test 2 (CA2)',
      'End of Term Test',
      'Final Score (%)',
      'Position',
      'Grade Code',
      'Grade Label',
      'Status',
      'Remark',
    ];
    const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const body = rows.map((r) => [
      escape(r.student.studentNumber),
      escape(r.student.fullName),
      escape(r.student.gender),
      escape(formatCellScore(r.ca1, r.ca1Absent)),
      escape(formatCellScore(r.ca2, r.ca2Absent)),
      escape(formatCellScore(r.examScore, r.examAbsent)),
      escape(r.computed ? String(r.computed.finalScore) : ''),
      escape(r.rank ? formatOrdinal(r.rank) : ''),
      escape(r.computed ? r.computed.gradeCode : ''),
      escape(r.computed ? r.computed.gradeLabel : ''),
      escape(r.isPublished ? 'Published' : r.ca1 !== null || r.ca2 !== null || r.examScore !== null ? 'In Progress' : 'Pending'),
      escape(r.remark),
    ]);
    const csv = [header.map(escape).join(','), ...body.map((line) => line.join(','))].join('\n');
    const safeSubject = assignment.subject.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
    const safeGrade = `${assignment.gradeLevel}_${assignment.className}`.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
    triggerFileDownload(
      `progress_sheet_${safeGrade}_${safeSubject}_${term.replace(/\s+/g, '')}_${academicYear}.csv`,
      csv,
      'text/csv'
    );
  };

  return (
    <div className="print-only-slip rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      {/* Header Banner */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
            {school?.name ?? 'School Progress Sheet'} · {academicYear} · {term}
          </p>
          <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
            {assignment.gradeLevel} {assignment.className} — {assignment.subject}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Teacher: {teacherName} · {scaleTitle} ({curriculum.toUpperCase()})
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={handleExportCsv}
            className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={() => window.print()}
            className="min-h-[38px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Progress Sheet
          </button>
        </div>
      </div>

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 px-5 py-3.5 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-xs font-mono-num">
        <div>
          <span className="font-sans text-[11px] text-slate-500 block">Enrolled</span>
          <strong className="text-slate-900 dark:text-white">{rows.length}</strong>
        </div>
        <div>
          <span className="font-sans text-[11px] text-slate-500 block">T1 / T2 / Exam</span>
          <strong className="text-slate-900 dark:text-white">
            {t1Count} / {t2Count} / {examCount}
          </strong>
        </div>
        <div>
          <span className="font-sans text-[11px] text-slate-500 block">Published</span>
          <strong className="text-emerald-700 dark:text-emerald-400">
            {completeRows.length} / {rows.length}
          </strong>
        </div>
        <div>
          <span className="font-sans text-[11px] text-slate-500 block">Class Mean</span>
          <strong className="text-blue-700 dark:text-blue-400">
            {meanScore !== null ? `${meanScore}%` : '—'}
          </strong>
        </div>
        <div>
          <span className="font-sans text-[11px] text-slate-500 block">Pass Rate</span>
          <strong className="text-slate-900 dark:text-white">
            {passRate !== null ? `${passRate}%` : '—'}
          </strong>
        </div>
        <div>
          <span className="font-sans text-[11px] text-slate-500 block">High / Low</span>
          <strong className="text-slate-900 dark:text-white">
            {highest !== null && lowest !== null ? `${highest}% / ${lowest}%` : '—'}
          </strong>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500">
          No students enrolled in {assignment.gradeLevel} {assignment.className} yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pl-5 pr-2 font-semibold w-10">#</th>
                <th className="py-2.5 px-2.5 font-semibold">ID Number</th>
                <th className="py-2.5 px-2.5 font-semibold">Learner Name</th>
                <th className="py-2.5 px-2.5 font-semibold text-center">Test 1</th>
                <th className="py-2.5 px-2.5 font-semibold text-center">Test 2</th>
                <th className="py-2.5 px-2.5 font-semibold text-center">Exam</th>
                <th className="py-2.5 px-2.5 font-semibold text-center">Final</th>
                <th className="py-2.5 px-2.5 font-semibold text-center">Pos</th>
                <th className="py-2.5 px-2.5 font-semibold">Grade</th>
                <th className="py-2.5 pl-2.5 pr-5 font-semibold">Status / Remark</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((r, idx) => {
                const hasAny = r.ca1 !== null || r.ca2 !== null || r.examScore !== null || r.ca1Absent || r.ca2Absent || r.examAbsent;
                const isFail = r.computed !== null && !r.computed.passed;
                return (
                  <tr
                    key={r.student.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 pl-5 pr-2 font-mono-num text-slate-400">{idx + 1}</td>
                    <td className="py-2.5 px-2.5 font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {r.student.studentNumber}
                    </td>
                    <td className="py-2.5 px-2.5 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {onEditStudent ? (
                        <button
                          type="button"
                          onClick={() => onEditStudent(r.student.id)}
                          className="text-left hover:text-blue-700 dark:hover:text-blue-400 hover:underline no-print"
                        >
                          {r.student.fullName}
                        </button>
                      ) : (
                        r.student.fullName
                      )}
                      {onEditStudent && <span className="hidden print:inline">{r.student.fullName}</span>}
                    </td>
                    <td className={`py-2.5 px-2.5 text-center font-mono-num ${r.ca1Absent ? 'text-amber-700 dark:text-amber-400 font-semibold' : 'text-slate-700 dark:text-slate-200'}`}>
                      {formatCellScore(r.ca1, r.ca1Absent)}
                    </td>
                    <td className={`py-2.5 px-2.5 text-center font-mono-num ${r.ca2Absent ? 'text-amber-700 dark:text-amber-400 font-semibold' : 'text-slate-700 dark:text-slate-200'}`}>
                      {formatCellScore(r.ca2, r.ca2Absent)}
                    </td>
                    <td className={`py-2.5 px-2.5 text-center font-mono-num ${r.examAbsent ? 'text-amber-700 dark:text-amber-400 font-semibold' : 'text-slate-700 dark:text-slate-200'}`}>
                      {formatCellScore(r.examScore, r.examAbsent)}
                    </td>
                    <td className={`py-2.5 px-2.5 text-center font-mono-num font-bold ${isFail ? 'text-red-600 dark:text-red-400' : r.computed ? 'text-slate-900 dark:text-white' : 'text-slate-400'}`}>
                      {r.computed ? `${r.computed.finalScore}%` : '—'}
                    </td>
                    <td className="py-2.5 px-2.5 text-center font-mono-num text-slate-600 dark:text-slate-300">
                      {r.rank ? formatOrdinal(r.rank) : '—'}
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap font-semibold">
                      {r.computed ? (
                        <span className={isFail ? 'text-red-600 dark:text-red-400' : 'text-blue-700 dark:text-blue-400'}>
                          {r.computed.gradeCode} · {r.computed.gradeLabel}
                        </span>
                      ) : (
                        <span className="text-slate-400 font-normal">
                          {hasAny ? 'In Progress' : 'Pending'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pl-2.5 pr-5 text-[11px] text-slate-600 dark:text-slate-300 max-w-[240px] truncate">
                      {r.remark || (r.computed ? r.computed.remark : hasAny ? 'Awaiting remaining assessments' : '—')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
