import { Printer, X, ShieldCheck } from 'lucide-react';
import type { GradeMark, School, StudentRecord } from '../types';
import {
  computeStudentSummary,
  formatOrdinal,
  getGradingScaleForClass,
} from '../utils/grading';
import { computeChecksum, formatDateTime } from '../utils/formatters';

interface ReportSlipModalProps {
  student: StudentRecord;
  school: School | undefined;
  term: string;
  academicYear: string;
  marks: GradeMark[];
  classPosition?: number | null;
  totalRanked?: number;
  onClose: () => void;
}

export function ReportSlipModal({
  student,
  school,
  term,
  academicYear,
  marks,
  classPosition = null,
  totalRanked = 0,
  onClose,
}: ReportSlipModalProps) {
  const summary = computeStudentSummary(student.track, marks, student.gradeLevel);
  const scaleInfo = getGradingScaleForClass(student.track, student.gradeLevel);
  const verificationHash = computeChecksum(
    `${student.studentNumber}|${term}|${academicYear}|${marks.map((m) => `${m.subject}:${m.finalScore}`).join(',')}`
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto print:static print:inset-auto print:bg-white print:p-0 print:block">
      <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto print:max-w-none print:border-0 print:shadow-none print:rounded-none">
        <div className="no-print flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span>Official Watermarked Result Slip</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 min-h-[38px] px-3.5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              Save PDF / Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
              aria-label="Close result slip"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="print-only-slip relative p-6 sm:p-8 bg-white text-slate-900 overflow-hidden">
          {/* Subtle diagonal security watermark */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-[0.045] -rotate-24"
          >
            <span className="font-display text-5xl sm:text-6xl font-extrabold tracking-widest uppercase text-blue-900">
              EDULINCORE VERIFIED
            </span>
          </div>

          <div className="relative z-10 space-y-5">
            <div className="print-avoid-break flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b-2 border-slate-900 pb-4">
              <div className="flex items-center gap-3">
                <img
                  src={`${import.meta.env.BASE_URL}assets/aistudio/logo_05a60c83.png`}
                  alt="Edulincore Crest"
                  className="w-14 h-14 object-contain rounded-lg"
                />
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-800">
                    Republic of Zambia · Ministry of Education
                  </p>
                  <h2 className="text-xl font-bold text-slate-900">
                    {school?.name ?? 'Registered School'}
                  </h2>
                  <p className="text-xs text-slate-600">
                    {school?.district ?? 'District'} District · {school?.province ?? 'Province'} Province · Code {school?.code ?? '—'}
                  </p>
                </div>
              </div>
              <div className="sm:text-right">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  {student.track === 'primary'
                    ? 'Primary Continuous Assessment Slip'
                    : summary.curriculum === 'cbc'
                    ? 'Secondary CBC Statement of Competency'
                    : 'Secondary OBC Statement of Results'}
                </p>
                <p className="text-xs text-slate-600 mt-0.5 font-mono-num">
                  {academicYear} · {term} · {scaleInfo.title}
                </p>
              </div>
            </div>

            <div className="print-avoid-break grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              <div>
                <p className="text-slate-500">Learner Name</p>
                <p className="font-semibold text-slate-900 mt-0.5">{student.fullName}</p>
              </div>
              <div>
                <p className="text-slate-500">Student Number</p>
                <p className="font-mono-num font-semibold text-slate-900 mt-0.5">{student.studentNumber}</p>
              </div>
              <div>
                <p className="text-slate-500">Grade & Class</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {student.gradeLevel} · {student.className}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Class Position</p>
                <p className="font-mono-num font-semibold text-blue-800 mt-0.5">
                  {classPosition ? `${formatOrdinal(classPosition)} of ${totalRanked}` : '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Attendance</p>
                <p className="font-mono-num font-semibold text-slate-900 mt-0.5">
                  {student.daysPresent}/{student.daysTotal} ({student.attendanceRate}%)
                </p>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-semibold">Subject</th>
                    <th className="py-2.5 px-2.5 font-semibold text-right">CA1</th>
                    <th className="py-2.5 px-2.5 font-semibold text-right">CA2</th>
                    <th className="py-2.5 px-2.5 font-semibold text-right">Exam</th>
                    <th className="py-2.5 px-2.5 font-semibold text-right">Final %</th>
                    <th className="py-2.5 px-2.5 font-semibold text-center">Grade</th>
                    <th className="py-2.5 px-3 font-semibold">Teacher Remark</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {marks.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-4 px-3 text-center text-slate-500">
                        No graded subjects recorded for {term}.
                      </td>
                    </tr>
                  ) : (
                    marks.map((m) => (
                      <tr key={m.id} className="print-avoid-break">
                        <td className="py-2 px-3 font-medium text-slate-900">{m.subject}</td>
                        <td className="py-2 px-2.5 text-right font-mono-num">{m.ca1}</td>
                        <td className="py-2 px-2.5 text-right font-mono-num">{m.ca2}</td>
                        <td className="py-2 px-2.5 text-right font-mono-num">{m.examScore}</td>
                        <td className="py-2 px-2.5 text-right font-mono-num font-bold">{m.finalScore}%</td>
                        <td className="py-2 px-2.5 text-center font-mono-num font-semibold">
                          {m.gradeCode} ({m.gradeLabel})
                        </td>
                        <td className="py-2 px-3 text-slate-600">{m.teacherRemark}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="print-avoid-break grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-t border-slate-200 pt-4">
              <div>
                <p className="text-slate-500">Term Average</p>
                <p className="text-base font-bold font-mono-num text-slate-900">
                  {summary.subjectCount > 0 ? `${summary.averageScore}%` : '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Computed GPA</p>
                <p className="text-base font-bold font-mono-num text-slate-900">
                  {summary.subjectCount > 0 ? summary.gpa.toFixed(2) : '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Subjects Passed</p>
                <p className="text-base font-bold font-mono-num text-slate-900">
                  {summary.passedCount}/{summary.subjectCount}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Award / Standing</p>
                <p className="text-sm font-bold text-blue-800">{summary.division}</p>
              </div>
            </div>

            <div className="print-avoid-break rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[10px] text-slate-600 space-y-1">
              <p className="font-bold text-slate-800 uppercase tracking-wider">
                Official Grading Key — {scaleInfo.title}
              </p>
              <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono-num">
                {scaleInfo.bands.map((b) => (
                  <span key={`${b.gradeCode}-${b.range}`}>
                    {b.range}: Grade {b.gradeCode} ({b.description})
                  </span>
                ))}
              </div>
            </div>

            <div className="print-avoid-break flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-3 border-t border-dashed border-slate-300 text-[11px] text-slate-500">
              <span>Conduct: {student.conductRating} · Clearance: {student.feeStatus}</span>
              <span className="font-mono-num">
                Slip Hash: {verificationHash} · Issued {formatDateTime(new Date().toISOString())}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
