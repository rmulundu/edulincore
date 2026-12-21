import { useMemo, useState } from 'react';
import {
  Award,
  CalendarCheck,
  FileText,
  GraduationCap,
  Printer,
  TrendingUp,
} from 'lucide-react';
import { AppShell, type NavItem } from '../components/AppShell';
import { HorizontalBarChart, TermTrendChart } from '../components/Charts';
import {
  DashboardHeader,
  EmptyState,
  SectionCard,
  StatTile,
} from '../components/DashboardPrimitives';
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
  const [selectedTerm, setSelectedTerm] = useState<'Term 1' | 'Term 2' | 'Term 3'>(
    db.calendar.currentTerm
  );
  const [showSlipModal, setShowSlipModal] = useState(false);

  const student = db.students.find((s) => s.id === currentUser?.studentId) ?? null;
  const school = db.schools.find((sc) => sc.id === (student?.schoolId ?? currentUser?.schoolId));

  const termMarks = useMemo(
    () =>
      student
        ? db.marks.filter((m) => m.studentId === student.id && m.term === selectedTerm)
        : [],
    [db.marks, student, selectedTerm]
  );

  const summary = useMemo(
    () => computeStudentSummary(student?.track ?? 'primary', termMarks, student?.gradeLevel),
    [student?.track, student?.gradeLevel, termMarks]
  );

  const classPos = useMemo(
    () =>
      student
        ? computeStudentClassPosition(student, db.students, db.marks, selectedTerm)
        : { position: null, totalRanked: 0 },
    [student, db.students, db.marks, selectedTerm]
  );

  const termTrend = useMemo(() => {
    if (!student) return [];
    const terms: ('Term 1' | 'Term 2' | 'Term 3')[] = ['Term 1', 'Term 2', 'Term 3'];
    return terms
      .map((t) => {
        const list = db.marks.filter((m) => m.studentId === student.id && m.term === t);
        if (list.length === 0) return null;
        const avg = computeStudentSummary(student.track, list, student.gradeLevel).averageScore;
        return { label: t, value: avg };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [db.marks, student]);

  return (
    <AppShell
      navItems={NAV_ITEMS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      portalTitle="Student Academic Portal"
      portalSubtitle={
        student
          ? `${student.fullName} · ${student.gradeLevel} ${student.className}`
          : school?.name ?? 'Personal Results & Academic Progress'
      }
    >
      {!student ? (
        <EmptyState
          icon={GraduationCap}
          title="No learner record linked yet"
          description="Your student account is active, but it has not been linked to an enrolled learner record yet. Contact your Headteacher or School IT Officer to complete linking."
        />
      ) : (
        <div className={showSlipModal ? 'no-print space-y-6' : 'space-y-6'}>
          <DashboardHeader
            scopeLabel={school ? school.name : 'Learner Portal'}
            metaText={`${student.gradeLevel} ${student.className} · ${student.studentNumber}`}
            title={`Welcome, ${student.fullName.split(' ')[0]}`}
            subtitle="Track your term mean score, class standing, subject breakdowns, attendance, and printable result slips."
            actions={
              <button
                type="button"
                disabled={termMarks.length === 0}
                onClick={() => setShowSlipModal(true)}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-blue-700 text-white text-xs font-semibold hover:opacity-95 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4" />
                Result Slip PDF
              </button>
            }
          />

          {/* Term Switcher */}
          <div className="no-print flex flex-wrap items-center gap-2">
            {(['Term 1', 'Term 2', 'Term 3'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSelectedTerm(t)}
                className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold transition-colors ${
                  selectedTerm === t
                    ? 'bg-blue-700 text-white'
                    : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatTile
                  label="Term Mean Score"
                  value={summary.subjectCount > 0 ? `${summary.averageScore}%` : '—'}
                  icon={TrendingUp}
                  tone="primary"
                  caption={`${selectedTerm} · ${db.calendar.academicYear}`}
                />
                <StatTile
                  label="Term GPA & Position"
                  value={summary.subjectCount > 0 ? summary.gpa.toFixed(2) : '—'}
                  icon={Award}
                  caption={
                    classPos.position
                      ? `Rank ${formatOrdinal(classPos.position)} of ${classPos.totalRanked}`
                      : 'Position pending'
                  }
                />
                <StatTile
                  label="Attendance Rate"
                  value={`${student.attendanceRate}%`}
                  icon={CalendarCheck}
                  tone={student.attendanceRate >= 90 ? 'success' : 'warning'}
                  caption={`${student.daysPresent}/${student.daysTotal} school days`}
                />
                <StatTile
                  label="Academic Standing"
                  value={summary.subjectCount > 0 ? summary.division : 'Pending'}
                  icon={GraduationCap}
                  caption={`Conduct: ${student.conductRating}`}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <SectionCard
                  className="lg:col-span-7"
                  title={`Subject Performance (${selectedTerm})`}
                  subtitle="Final weighted score combining CA1, CA2, and Examination"
                >
                  {termMarks.length === 0 ? (
                    <EmptyState
                      icon={FileText}
                      title={`No marks published for ${selectedTerm}`}
                      description="Once your teachers save and publish results for this term, your subject breakdown will appear here."
                    />
                  ) : (
                    <HorizontalBarChart
                      data={termMarks.map((m) => ({
                        label: m.subject,
                        sublabel: `Grade ${m.gradeCode} · ${m.gradeLabel}`,
                        value: m.finalScore,
                      }))}
                    />
                  )}
                </SectionCard>

                <SectionCard
                  className="lg:col-span-5"
                  title="Term-by-Term Growth"
                  subtitle="Mean score trend across academic terms"
                >
                  {termTrend.length === 0 ? (
                    <p className="text-xs text-slate-500 py-8 text-center">
                      No term records available yet to plot progression.
                    </p>
                  ) : (
                    <TermTrendChart points={termTrend} />
                  )}
                </SectionCard>
              </div>
            </div>
          )}

          {activeTab === 'slips' && (
            <SectionCard
              title={`${selectedTerm} Examination & Continuous Assessment Slip`}
              subtitle={`${db.calendar.academicYear} · ${student.gradeLevel} ${student.className}`}
            >
              {termMarks.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title={`No published grades for ${selectedTerm}`}
                  description="Select another term above or check back once your school publishes term results."
                />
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
                          <td className="py-2.5 pl-3 text-slate-600 dark:text-slate-400">
                            {m.teacherRemark}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}

          {activeTab === 'trends' && (
            <SectionCard
              title="Term-by-Term Mean Score Progression"
              subtitle="Historical average score across published terms"
            >
              {termTrend.length === 0 ? (
                <EmptyState
                  icon={TrendingUp}
                  title="No progression data yet"
                  description="As results are published across Term 1, Term 2, and Term 3, your growth chart will appear here."
                />
              ) : (
                <TermTrendChart points={termTrend} />
              )}
            </SectionCard>
          )}
        </div>
      )}

      {showSlipModal && student && (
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
