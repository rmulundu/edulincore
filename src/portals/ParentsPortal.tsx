import React, { useMemo, useState } from 'react';
import { Users, Bell, Wallet, MessageSquare, Printer, Send } from 'lucide-react';
import { AppShell, type NavItem } from '../components/AppShell';
import { TermTrendChart } from '../components/Charts';
import { ReportSlipModal } from '../components/ReportSlipModal';
import { useAppDatabase } from '../hooks/useAppDatabase';
import {
  computeStudentClassPosition,
  computeStudentSummary,
  formatOrdinal,
} from '../utils/grading';
import { formatCurrencyZmw, formatDateTime } from '../utils/formatters';

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Children & Alerts', shortLabel: 'Children', icon: Users },
  { id: 'attendance', label: 'Attendance & Fees', shortLabel: 'Clearance', icon: Wallet },
  { id: 'messages', label: 'Teacher Messages', shortLabel: 'Messages', icon: MessageSquare },
];

export default function ParentsPortal() {
  const { db, currentUser, sendMessage } = useAppDatabase();
  const [activeTab, setActiveTab] = useState('overview');
  const [showSlipModal, setShowSlipModal] = useState(false);
  const [messageText, setMessageText] = useState('');

  const children = useMemo(() => {
    const ids = currentUser?.childrenIds ?? ['stu_1', 'stu_3'];
    const matched = db.students.filter((s) => ids.includes(s.id));
    return matched.length > 0 ? matched : db.students.slice(0, 2);
  }, [db.students, currentUser?.childrenIds]);

  const [activeChildId, setActiveChildId] = useState<string>(children[0]?.id ?? '');
  const activeChild = children.find((c) => c.id === activeChildId) ?? children[0];
  const school = db.schools.find((s) => s.id === activeChild?.schoolId);

  const termMarks = useMemo(
    () =>
      db.marks.filter(
        (m) => m.studentId === activeChild?.id && m.term === db.calendar.currentTerm
      ),
    [db.marks, activeChild?.id, db.calendar.currentTerm]
  );

  const summary = useMemo(
    () => computeStudentSummary(activeChild?.track ?? 'primary', termMarks, activeChild?.gradeLevel),
    [activeChild?.track, activeChild?.gradeLevel, termMarks]
  );

  const classPos = useMemo(
    () => computeStudentClassPosition(activeChild, db.students, db.marks, db.calendar.currentTerm),
    [activeChild, db.students, db.marks, db.calendar.currentTerm]
  );

  const termTrend = useMemo(() => {
    const terms: ('Term 1' | 'Term 2' | 'Term 3')[] = ['Term 1', 'Term 2', 'Term 3'];
    return terms
      .map((t) => {
        const list = db.marks.filter((m) => m.studentId === activeChild?.id && m.term === t);
        if (list.length === 0) return null;
        return {
          label: t,
          value: computeStudentSummary(
            activeChild?.track ?? 'primary',
            list,
            activeChild?.gradeLevel
          ).averageScore,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [db.marks, activeChild?.id, activeChild?.track, activeChild?.gradeLevel]);

  const childMessages = useMemo(
    () => db.messages.filter((m) => m.studentId === activeChild?.id),
    [db.messages, activeChild?.id]
  );

  const assignedTeacher = useMemo(() => {
    const cls = db.classMappings.find(
      (c) =>
        c.schoolId === activeChild?.schoolId &&
        c.gradeLevel === activeChild?.gradeLevel &&
        c.className === activeChild?.className
    );
    return (
      db.users.find((u) => u.id === cls?.classTeacherId) ??
      db.users.find((u) => u.role === 'teacher')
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

  if (!activeChild) return null;

  return (
    <AppShell
      navItems={NAV_ITEMS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      portalTitle="Parents & Guardians Portal"
      portalSubtitle="Multi-Child Academic Tracking, Clearance & Teacher Communication"
    >
      <div className={showSlipModal ? 'no-print space-y-6' : 'space-y-6'}>
        {/* Multi-Child Switcher */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {children.map((child) => {
              const selected = child.id === activeChild.id;
              return (
                <button
                  key={child.id}
                  type="button"
                  onClick={() => setActiveChildId(child.id)}
                  className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold transition-colors text-left ${
                    selected
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {child.fullName} · {child.gradeLevel} ({child.track === 'primary' ? 'Primary' : 'Secondary'})
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={termMarks.length === 0}
            onClick={() => setShowSlipModal(true)}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-blue-700 text-white text-xs font-semibold disabled:opacity-40"
          >
            <Printer className="w-4 h-4" />
            View Result Slip
          </button>
        </div>

        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Real-Time Result Alert */}
            <div className="rounded-2xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-4 flex items-start gap-3 text-xs">
              <Bell className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  {db.calendar.currentTerm} Results Published for {activeChild.fullName}
                </p>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                  Current Average: <strong className="font-mono-num">{summary.subjectCount > 0 ? `${summary.averageScore}%` : '—'}</strong> ·{' '}
                  {classPos.position ? `Position ${formatOrdinal(classPos.position)} of ${classPos.totalRanked} · ` : ''}
                  {summary.division} · {summary.passedCount}/{summary.subjectCount} subjects passed.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-base font-bold">Latest Subject Results ({db.calendar.currentTerm})</h2>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {termMarks.map((m) => (
                    <div key={m.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{m.subject}</p>
                        <p className="text-[11px] text-slate-500">{m.teacherRemark}</p>
                      </div>
                      <div className="text-right font-mono-num">
                        <p className="font-bold text-blue-700 dark:text-blue-400">{m.finalScore}%</p>
                        <p className="text-[11px] text-slate-500">Grade {m.gradeCode}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-base font-bold">Term-by-Term Growth</h2>
                <TermTrendChart points={termTrend} />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'attendance' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1">
              <p className="text-xs text-slate-500">Attendance Rate</p>
              <p className="text-2xl font-extrabold font-mono-num">{activeChild.attendanceRate}%</p>
              <p className="text-xs text-slate-500 font-mono-num">
                {activeChild.daysPresent} of {activeChild.daysTotal} school days present
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1">
              <p className="text-xs text-slate-500">Conduct & Discipline</p>
              <p className="text-2xl font-extrabold">{activeChild.conductRating}</p>
              <p className="text-xs text-slate-500">Verified by Class Teacher</p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1">
              <p className="text-xs text-slate-500">Fee & Exam Clearance</p>
              <p
                className={`text-2xl font-extrabold ${
                  activeChild.feeStatus === 'Cleared'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {activeChild.feeStatus}
              </p>
              <p className="text-xs text-slate-500 font-mono-num">
                Balance: {formatCurrencyZmw(activeChild.feeBalanceZmw)}
              </p>
            </div>
          </div>
        )}

        {activeTab === 'messages' && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold">
                Direct Channel · {assignedTeacher?.fullName ?? 'Class Teacher'}
              </h2>
              <p className="text-xs text-slate-500">
                Regarding {activeChild.fullName} ({activeChild.gradeLevel} {activeChild.className})
              </p>
            </div>

            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {childMessages.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">No messages yet. Start a conversation below.</p>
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

            <form onSubmit={handleSendMessage} className="flex gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <input
                type="text"
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder={`Message ${assignedTeacher?.fullName ?? 'teacher'}...`}
                className="flex-1 min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
              >
                <Send className="w-3.5 h-3.5" />
                Send
              </button>
            </form>
          </div>
        )}
      </div>

      {showSlipModal && (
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
