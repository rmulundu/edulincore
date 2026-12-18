import { useMemo, useState } from 'react';
import { GraduationCap, FileText, TrendingUp, Printer } from 'lucide-react';
import { AppShell, type NavItem } from '../components/AppShell';
import { HorizontalBarChart, TermTrendChart } from '../components/Charts';
import { ReportSlipModal } from '../components/ReportSlipModal';
import { useAppDatabase } from '../hooks/useAppDatabase';
import {
  computeStudentClassPosition,
  computeStudentSummary,
  formatOrdinal,
} from '../utils/grading';

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Academic Dashboard', shortLabel: 'Dashboard', icon: GraduationCap },
  { id: 'slips', label: 'Term Result Slips', shortLabel: 'Results', icon: FileText },
  { id: 'trends', label: 'Performance Analytics', shortLabel: 'Trends', icon: TrendingUp },
];

export default function StudentPortal() {
  const { db, currentUser } = useAppDatabase();
  const [activeTab, setActiveTab] = useState('overview');
  const [selectedTerm, setSelectedTerm] = useState<'Term 1' | 'Term 2' | 'Term 3'>('Term 2');
  const [showSlipModal, setShowSlipModal] = useState(false);

  const student =
    db.students.find((s) => s.id === currentUser?.studentId) ?? db.students[0];
  const school = db.schools.find((sc) => sc.id === student?.schoolId);

  const termMarks = useMemo(
    () =>
      db.marks.filter(
        (m) => m.studentId === student?.id && m.term === selectedTerm
      ),
    [db.marks, student?.id, selectedTerm]
  );

  const summary = useMemo(
    () => computeStudentSummary(student?.track ?? 'primary', termMarks, student?.gradeLevel),
    [student?.track, student?.gradeLevel, termMarks]
  );

  const classPos = useMemo(
    () => computeStudentClassPosition(student, db.students, db.marks, selectedTerm),
    [student, db.students, db.marks, selectedTerm]
  );

  const termTrend = useMemo(() => {
    const terms: ('Term 1' | 'Term 2' | 'Term 3')[] = ['Term 1', 'Term 2', 'Term 3'];
    return terms
      .map((t) => {
        const list = db.marks.filter((m) => m.studentId === student?.id && m.term === t);
        if (list.length === 0) return null;
        const avg = computeStudentSummary(
          student?.track ?? 'primary',
          list,
          student?.gradeLevel
        ).averageScore;
        return { label: t, value: avg };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [db.marks, student?.id, student?.track, student?.gradeLevel]);

  if (!student) return null;

  return (
    <AppShell
      navItems={NAV_ITEMS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      portalTitle="Student Academic Portal"
      portalSubtitle={`${student.fullName} · ${student.gradeLevel} ${student.className}`}
    >
      <div className={showSlipModal ? 'no-print space-y-6' : 'space-y-6'}>
        {/* Term Switcher + Official Slip Trigger */}
        <div className="no-print rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {(['Term 1', 'Term 2', 'Term 3'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSelectedTerm(t)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors ${
                  selectedTerm === t
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={termMarks.length === 0}
            onClick={() => setShowSlipModal(true)}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-blue-700 text-white text-xs font-semibold hover:opacity-95 disabled:opacity-40"
          >
            <Printer className="w-4 h-4" />
            Official Watermarked PDF Slip
          </button>
        </div>

        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500">Term Mean Score</p>
                <p className="text-2xl font-extrabold font-mono-num mt-1 text-blue-700 dark:text-blue-400">
                  {summary.subjectCount > 0 ? `${summary.averageScore}%` : '—'}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">{selectedTerm} · {db.calendar.academicYear}</p>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500">Term GPA & Rank</p>
                <p className="text-2xl font-extrabold font-mono-num mt-1">
                  {summary.subjectCount > 0 ? summary.gpa.toFixed(2) : '—'}
                </p>
                <p className="text-[11px] text-slate-500 mt-1 font-mono-num">
                  Position: {classPos.position ? `${formatOrdinal(classPos.position)} of ${classPos.totalRanked}` : '—'}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500">Attendance</p>
                <p className="text-2xl font-extrabold font-mono-num mt-1">{student.attendanceRate}%</p>
                <p className="text-[11px] text-slate-500 mt-1 font-mono-num">
                  {student.daysPresent}/{student.daysTotal} days
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500">Academic Standing</p>
                <p className="text-sm font-bold mt-1.5 text-slate-900 dark:text-white">{summary.division}</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Conduct: {student.conductRating}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <h2 className="text-base font-bold">Subject Breakdown ({selectedTerm})</h2>
              {termMarks.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">No marks published for {selectedTerm} yet.</p>
              ) : (
                <HorizontalBarChart
                  data={termMarks.map((m) => ({
                    label: m.subject,
                    sublabel: `Grade ${m.gradeCode} · ${m.gradeLabel}`,
                    value: m.finalScore,
                  }))}
                />
              )}
            </div>
          </div>
        )}

        {activeTab === 'slips' && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-base font-bold">
              {selectedTerm} Examination & Continuous Assessment Slip
            </h2>
            {termMarks.length === 0 ? (
              <p className="text-xs text-slate-500 py-6">No published grades found for {selectedTerm}.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2.5 pr-3 font-semibold">Subject</th>
                      <th className="py-2.5 px-2.5 font-semibold text-right">CA1</th>
                      <th className="py-2.5 px-2.5 font-semibold text-right">CA2</th>
                      <th className="py-2.5 px-2.5 font-semibold text-right">Exam</th>
                      <th className="py-2.5 px-2.5 font-semibold text-right">Final</th>
                      <th className="py-2.5 px-2.5 font-semibold">Grade</th>
                      <th className="py-2.5 pl-3 font-semibold">Remark</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {termMarks.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2.5 pr-3 font-semibold">{m.subject}</td>
                        <td className="py-2.5 px-2.5 text-right font-mono-num">{m.ca1}</td>
                        <td className="py-2.5 px-2.5 text-right font-mono-num">{m.ca2}</td>
                        <td className="py-2.5 px-2.5 text-right font-mono-num">{m.examScore}</td>
                        <td className="py-2.5 px-2.5 text-right font-mono-num font-bold text-blue-700 dark:text-blue-400">
                          {m.finalScore}%
                        </td>
                        <td className="py-2.5 px-2.5 font-mono-num">
                          {m.gradeCode} ({m.gradeLabel})
                        </td>
                        <td className="py-2.5 pl-3 text-slate-600 dark:text-slate-400">{m.teacherRemark}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'trends' && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-base font-bold">Term-by-Term Mean Score Progression</h2>
            {termTrend.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No term records available yet to plot progression.</p>
            ) : (
              <TermTrendChart points={termTrend} />
            )}
          </div>
        )}
      </div>

      {showSlipModal && (
        <ReportSlipModal
          student={student}
          school={school}
          term={selectedTerm}
          academicYear={db.calendar.academicYear}
          marks={termMarks}
          classPosition={classPos.position}
          totalRanked={classPos.totalRanked}
          onClose={() => setShowSlipModal(false)}
        />
      )}
    </AppShell>
  );
}
