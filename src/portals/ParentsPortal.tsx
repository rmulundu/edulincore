import React, { useMemo, useState } from 'react';
import {
  Award,
  CalendarCheck,
  MessageSquare,
  Printer,
  Send,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { AppShell, type NavItem } from '../components/AppShell';
import { TermTrendChart } from '../components/Charts';
import {
  DashboardHeader,
  EmptyState,
  SectionCard,
  StatTile,
} from '../components/DashboardPrimitives';
import { ReportSlipModal } from '../components/ReportSlipModal';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { formatCurrencyZmw, formatDateTime } from '../utils/formatters';
import {
  computeStudentClassPosition,
  computeStudentSummary,
  formatOrdinal,
} from '../utils/grading';

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Family Dashboard', shortLabel: 'Dashboard', icon: Users },
  { id: 'attendance', label: 'Attendance & Fees', shortLabel: 'Clearance', icon: Wallet },
  { id: 'messages', label: 'Teacher Messages', shortLabel: 'Messages', icon: MessageSquare },
];

export default function ParentsPortal() {
  const { db, currentUser, sendMessage } = useAppDatabase();
  const [activeTab, setActiveTab] = useState('overview');
  const [showSlipModal, setShowSlipModal] = useState(false);
  const [messageText, setMessageText] = useState('');

  const children = useMemo(() => {
    const ids = currentUser?.childrenIds ?? [];
    if (ids.length === 0) return [];
    return db.students.filter((s) => ids.includes(s.id));
  }, [db.students, currentUser?.childrenIds]);

  const [activeChildId, setActiveChildId] = useState<string>(children[0]?.id ?? '');
  const activeChild = children.find((c) => c.id === activeChildId) ?? children[0] ?? null;
  const school = db.schools.find((s) => s.id === (activeChild?.schoolId ?? currentUser?.schoolId));

  const termMarks = useMemo(
    () =>
      activeChild
        ? db.marks.filter(
            (m) => m.studentId === activeChild.id && m.term === db.calendar.currentTerm
          )
        : [],
    [db.marks, activeChild, db.calendar.currentTerm]
  );

  const summary = useMemo(
    () => computeStudentSummary(activeChild?.track ?? 'primary', termMarks, activeChild?.gradeLevel),
    [activeChild?.track, activeChild?.gradeLevel, termMarks]
  );

  const classPos = useMemo(
    () =>
      activeChild
        ? computeStudentClassPosition(activeChild, db.students, db.marks, db.calendar.currentTerm)
        : { position: null, totalRanked: 0 },
    [activeChild, db.students, db.marks, db.calendar.currentTerm]
  );

  const termTrend = useMemo(() => {
    if (!activeChild) return [];
    const terms: ('Term 1' | 'Term 2' | 'Term 3')[] = ['Term 1', 'Term 2', 'Term 3'];
    return terms
      .map((t) => {
        const list = db.marks.filter((m) => m.studentId === activeChild.id && m.term === t);
        if (list.length === 0) return null;
        return {
          label: t,
          value: computeStudentSummary(activeChild.track, list, activeChild.gradeLevel).averageScore,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [db.marks, activeChild]);

  const childMessages = useMemo(
    () => (activeChild ? db.messages.filter((m) => m.studentId === activeChild.id) : []),
    [db.messages, activeChild]
  );

  const assignedTeacher = useMemo(() => {
    if (!activeChild) return undefined;
    const cls = db.classMappings.find(
      (c) =>
        c.schoolId === activeChild.schoolId &&
        c.gradeLevel === activeChild.gradeLevel &&
        c.className === activeChild.className
    );
    return (
      db.users.find((u) => u.id === cls?.classTeacherId) ??
      db.users.find((u) => u.schoolId === activeChild.schoolId && u.role === 'teacher')
    );
  }, [db.classMappings, db.users, activeChild]);

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageText.trim() || !activeChild || !currentUser) return;
    sendMessage({
      parentId: currentUser.id,
      parentName: currentUser.fullName,
      teacherId: assignedTeacher?.id ?? 'unassigned',
      teacherName: assignedTeacher?.fullName ?? 'Class Teacher',
      studentId: activeChild.id,
      studentName: activeChild.fullName,
      senderRole: 'parent',
      body: messageText.trim(),
    });
    setMessageText('');
  };

  return (
    <AppShell
      navItems={NAV_ITEMS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      portalTitle="Parents & Guardians Portal"
      portalSubtitle={
        school
          ? `${school.name} · Academic Tracking & Clearance`
          : 'Multi-Child Academic Tracking, Clearance & Teacher Communication'
      }
    >
      {!activeChild ? (
        <EmptyState
          icon={Users}
          title="No linked children found"
          description="Your parent account is active, but no learners are linked to your profile yet. Please ask your child's school IT officer or Headteacher to link your children."
        />
      ) : (
        <div className={showSlipModal ? 'no-print space-y-6' : 'space-y-6'}>
          <DashboardHeader
            scopeLabel={school ? school.name : 'Family Portal'}
            metaText={`${db.calendar.currentTerm} · ${db.calendar.academicYear}`}
            title="Parent & Guardian Dashboard"
            subtitle="Monitor academic progress, attendance, fee clearance, and direct updates from your child's class teacher."
            actions={
              <button
                type="button"
                disabled={termMarks.length === 0}
                onClick={() => setShowSlipModal(true)}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-blue-700 text-white text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4" />
                Result Slip PDF
              </button>
            }
          />

          {/* Multi-Child Switcher */}
          {children.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {children.map((child) => {
                const selected = child.id === activeChild.id;
                return (
                  <button
                    key={child.id}
                    type="button"
                    onClick={() => setActiveChildId(child.id)}
                    className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors ${
                      selected
                        ? 'bg-blue-700 text-white'
                        : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {child.fullName} · {child.gradeLevel}
                  </button>
                );
              })}
            </div>
          )}

          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatTile
                  label="Term Average"
                  value={summary.subjectCount > 0 ? `${summary.averageScore}%` : '—'}
                  icon={TrendingUp}
                  tone="primary"
                  caption={`${summary.passedCount}/${summary.subjectCount} passed`}
                />
                <StatTile
                  label="Class Position"
                  value={
                    classPos.position
                      ? formatOrdinal(classPos.position)
                      : '—'
                  }
                  icon={Award}
                  caption={
                    classPos.totalRanked > 0
                      ? `Out of ${classPos.totalRanked} learners`
                      : 'Pending publication'
                  }
                />
                <StatTile
                  label="Attendance Rate"
                  value={`${activeChild.attendanceRate}%`}
                  icon={CalendarCheck}
                  tone={activeChild.attendanceRate >= 90 ? 'success' : 'warning'}
                  caption={`${activeChild.daysPresent}/${activeChild.daysTotal} days present`}
                />
                <StatTile
                  label="Fee Clearance"
                  value={activeChild.feeStatus}
                  icon={Wallet}
                  tone={activeChild.feeStatus === 'Cleared' ? 'success' : 'warning'}
                  caption={`Balance ${formatCurrencyZmw(activeChild.feeBalanceZmw)}`}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <SectionCard
                  className="lg:col-span-6"
                  title={`Subject Results (${db.calendar.currentTerm})`}
                  subtitle={`${activeChild.fullName} · ${activeChild.gradeLevel} ${activeChild.className}`}
                >
                  {termMarks.length === 0 ? (
                    <p className="text-xs text-slate-500 py-8 text-center">
                      No results published for {db.calendar.currentTerm} yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {termMarks.map((m) => (
                        <div key={m.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-slate-100">
                              {m.subject}
                            </p>
                            <p className="text-[11px] text-slate-500">{m.teacherRemark}</p>
                          </div>
                          <div className="text-right font-mono-num shrink-0">
                            <p className="font-bold text-blue-700 dark:text-blue-400">
                              {m.finalScore}%
                            </p>
                            <p className="text-[11px] text-slate-500">Grade {m.gradeCode}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </SectionCard>

                <SectionCard
                  className="lg:col-span-6"
                  title="Term-by-Term Growth"
                  subtitle="Average score trend across academic terms"
                >
                  {termTrend.length === 0 ? (
                    <p className="text-xs text-slate-500 py-8 text-center">
                      Progression chart will appear once term results are published.
                    </p>
                  ) : (
                    <TermTrendChart points={termTrend} />
                  )}
                </SectionCard>
              </div>
            </div>
          )}

          {activeTab === 'attendance' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <StatTile
                label="Attendance Rate"
                value={`${activeChild.attendanceRate}%`}
                icon={CalendarCheck}
                tone={activeChild.attendanceRate >= 90 ? 'success' : 'warning'}
                caption={`${activeChild.daysPresent} of ${activeChild.daysTotal} school days present`}
              />
              <StatTile
                label="Conduct & Discipline"
                value={activeChild.conductRating}
                icon={Award}
                caption="Verified by Class Teacher"
              />
              <StatTile
                label="Fee & Exam Clearance"
                value={activeChild.feeStatus}
                icon={Wallet}
                tone={activeChild.feeStatus === 'Cleared' ? 'success' : 'warning'}
                caption={`Balance: ${formatCurrencyZmw(activeChild.feeBalanceZmw)}`}
              />
            </div>
          )}

          {activeTab === 'messages' && (
            <SectionCard
              title={`Direct Channel · ${assignedTeacher?.fullName ?? 'Class Teacher'}`}
              subtitle={`Regarding ${activeChild.fullName} (${activeChild.gradeLevel} ${activeChild.className})`}
            >
              <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                {childMessages.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">
                    No messages yet. Start a conversation below.
                  </p>
                ) : (
                  childMessages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-xl p-3 text-xs max-w-xl ${
                        m.senderRole === 'parent'
                          ? 'ml-auto bg-blue-700 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      <p className="font-semibold">
                        {m.senderRole === 'parent' ? 'You' : m.teacherName}
                      </p>
                      <p className="mt-1">{m.body}</p>
                      <p className="text-[10px] opacity-75 mt-1 font-mono-num">
                        {formatDateTime(m.sentAt)}
                      </p>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={handleSendMessage}
                className="flex gap-2 pt-3 border-t border-slate-200 dark:border-slate-800"
              >
                <input
                  type="text"
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder={`Message ${assignedTeacher?.fullName ?? 'teacher'}...`}
                  className="flex-1 min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </form>
            </SectionCard>
          )}
        </div>
      )}

      {showSlipModal && activeChild && (
        <ReportSlipModal
          student={activeChild}
          school={school}
          term={db.calendar.currentTerm}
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
