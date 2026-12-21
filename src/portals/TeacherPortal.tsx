import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpenCheck,
  Upload,
  BarChart3,
  Save,
  WifiOff,
  Search,
  RotateCcw,
  AlertTriangle,
  Printer,
  Home,
  Users,
  Layers,
  ClipboardCheck,
} from 'lucide-react';
import { AppShell, type NavItem } from '../components/AppShell';
import { HorizontalBarChart } from '../components/Charts';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  DashboardHeader,
  EmptyState,
  ProgressRow,
  SectionCard,
  StatTile,
} from '../components/DashboardPrimitives';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import type { EducationTrack, GradeMark } from '../types';
import {
  computeCompetitionRanks,
  computeSubjectGrade,
  formatOrdinal,
  getGradingScaleForClass,
  getPresetRemarksForScore,
  parseValidScore,
} from '../utils/grading';
import { getAssignmentsForTeacher } from '../utils/curriculumPresets';
import { parseCsvText } from '../utils/csv';

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Classroom Dashboard', shortLabel: 'Dashboard', icon: Home },
  { id: 'gradebook', label: 'Fast Gradebook', shortLabel: 'Grades', icon: BookOpenCheck },
  { id: 'bulk', label: 'Bulk Marks Upload', shortLabel: 'Bulk CSV', icon: Upload },
  { id: 'analytics', label: 'Class Analytics', shortLabel: 'Analytics', icon: BarChart3 },
];

interface DraftRow {
  ca1: string;
  ca2: string;
  examScore: string;
  teacherRemark: string;
}

interface ParsedCsvMarkRow {
  lineNumber: number;
  studentNumber: string;
  studentId?: string;
  studentName?: string;
  track?: EducationTrack;
  gradeLevel?: string;
  schoolId?: number;
  ca1: number | null;
  ca2: number | null;
  examScore: number | null;
  error?: string;
  willOverwrite?: boolean;
}

export default function TeacherPortal() {
  const { db, currentUser, isOnline, upsertMarks, resetTermMarks, notify } = useAppDatabase();
  const schoolId = currentUser?.schoolId ?? 0;

  const [activeTab, setActiveTab] = useState('overview');
  const [term, setTerm] = useState<'Term 1' | 'Term 2' | 'Term 3'>(db.calendar.currentTerm);
  const [offlineQueueTest, setOfflineQueueTest] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');
  const debouncedSearch = useDebouncedValue(studentSearch, 180);

  // Strict RBAC scope: teachers can only view/enter marks for their exact assigned class-subject slots
  const myAssignments = useMemo(
    () => getAssignmentsForTeacher(db.teacherAssignments, schoolId, currentUser?.id),
    [db.teacherAssignments, schoolId, currentUser?.id]
  );

  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>('');
  const activeAssignment =
    myAssignments.find((a) => a.id === selectedAssignmentId) ?? myAssignments[0] ?? null;

  const track: EducationTrack = activeAssignment?.track ?? currentUser?.levelFocus ?? 'secondary';
  const activeSubject = activeAssignment?.subject ?? '';

  const activeClass = useMemo(() => {
    if (!activeAssignment) return null;
    return (
      db.classMappings.find(
        (c) =>
          c.schoolId === schoolId &&
          c.track === activeAssignment.track &&
          c.gradeLevel === activeAssignment.gradeLevel &&
          c.className === activeAssignment.className
      ) ?? null
    );
  }, [db.classMappings, schoolId, activeAssignment]);

  const classStudents = useMemo(() => {
    if (!activeAssignment) return [];
    return db.students.filter(
      (s) =>
        s.schoolId === schoolId &&
        s.track === activeAssignment.track &&
        s.gradeLevel === activeAssignment.gradeLevel &&
        s.className === activeAssignment.className
    );
  }, [db.students, schoolId, activeAssignment]);

  const visibleStudents = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return classStudents;
    return classStudents.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.studentNumber.toLowerCase().includes(q)
    );
  }, [classStudents, debouncedSearch]);

  const [drafts, setDrafts] = useState<Record<string, DraftRow>>({});
  const [bulkCsv, setBulkCsv] = useState(
    'student_number,ca1,ca2,exam_score\nMBS-2026-001,85,88,84\nMBS-2026-002,64,66,61'
  );
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmBulkOverwriteOpen, setConfirmBulkOverwriteOpen] = useState(false);

  // Refs for Enter-key vertical cell navigation: `${studentId}_${col}`
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const contextKey = (studentId: string) =>
    `${studentId}__${term}__${activeSubject}`;

  const getSavedMark = (studentId: string): GradeMark | undefined =>
    db.marks.find(
      (m) => m.studentId === studentId && m.term === term && m.subject === activeSubject
    );

  const getRowDraft = (studentId: string): DraftRow => {
    const key = contextKey(studentId);
    if (drafts[key]) return drafts[key];
    const existing = getSavedMark(studentId);
    if (existing) {
      return {
        ca1: String(existing.ca1),
        ca2: String(existing.ca2),
        examScore: String(existing.examScore),
        teacherRemark: existing.teacherRemark,
      };
    }
    // Ungraded learner: strictly blank (null semantics), NEVER fabricated default marks
    return { ca1: '', ca2: '', examScore: '', teacherRemark: '' };
  };

  const updateDraft = (studentId: string, patch: Partial<DraftRow>) => {
    const key = contextKey(studentId);
    const current = getRowDraft(studentId);
    setDrafts((prev) => ({
      ...prev,
      [key]: { ...current, ...patch },
    }));
  };

  const evaluateRow = (studentId: string) => {
    const row = getRowDraft(studentId);
    const existing = getSavedMark(studentId);

    const v1 = parseValidScore(row.ca1, 100);
    const v2 = parseValidScore(row.ca2, 100);
    const vExam = parseValidScore(row.examScore, 100);

    const allBlank =
      row.ca1.trim() === '' && row.ca2.trim() === '' && row.examScore.trim() === '';
    const allFilled =
      v1.valid &&
      v1.value !== null &&
      v2.valid &&
      v2.value !== null &&
      vExam.valid &&
      vExam.value !== null;

    const hasCellError = !v1.valid || !v2.valid || !vExam.valid;
    const isIncomplete = !allBlank && !allFilled && !hasCellError;
    const errorMessage = v1.error ?? v2.error ?? vExam.error ?? (isIncomplete ? 'Enter CA1, CA2 & Exam or clear all 3.' : undefined);

    const computed =
      allFilled && v1.value !== null && v2.value !== null && vExam.value !== null
        ? computeSubjectGrade(track, v1.value, v2.value, vExam.value, activeAssignment?.gradeLevel)
        : null;

    const isDirty = existing
      ? row.ca1 !== String(existing.ca1) ||
        row.ca2 !== String(existing.ca2) ||
        row.examScore !== String(existing.examScore) ||
        row.teacherRemark.trim() !== existing.teacherRemark.trim()
      : !allBlank || row.teacherRemark.trim() !== '';

    return {
      row,
      existing,
      v1,
      v2,
      vExam,
      allBlank,
      allFilled,
      hasCellError,
      isIncomplete,
      errorMessage,
      computed,
      isDirty,
    };
  };

  // Evaluate all class students for consistent ranks, summary metrics, and validation
  const evaluatedRows = useMemo(() => {
    return classStudents.map((stu) => ({
      student: stu,
      ...evaluateRow(stu.id),
    }));
  }, [classStudents, drafts, db.marks, term, activeSubject, track]);

  const classRanks = useMemo(() => {
    const ranks = computeCompetitionRanks(
      evaluatedRows,
      (r) => (r.computed ? r.computed.finalScore : null)
    );
    const map = new Map<string, number | null>();
    evaluatedRows.forEach((r, idx) => map.set(r.student.id, ranks[idx]));
    return map;
  }, [evaluatedRows]);

  const gradebookStats = useMemo(() => {
    const graded = evaluatedRows.filter((r) => r.computed !== null);
    const invalidCount = evaluatedRows.filter((r) => r.hasCellError || r.isIncomplete).length;
    const dirtyCount = evaluatedRows.filter((r) => r.isDirty).length;
    const missingCount = evaluatedRows.filter((r) => r.allBlank).length;
    const failingCount = graded.filter((r) => (r.computed?.finalScore ?? 0) < 40).length;
    const meanScore =
      graded.length > 0
        ? Math.round(
            (graded.reduce((s, r) => s + (r.computed?.finalScore ?? 0), 0) / graded.length) * 10
          ) / 10
        : null;

    return {
      gradedCount: graded.length,
      invalidCount,
      dirtyCount,
      missingCount,
      failingCount,
      meanScore,
    };
  }, [evaluatedRows]);

  const handleSaveClassMarks = () => {
    if (!activeAssignment) {
      notify('No teaching assignment selected.', 'warning');
      return;
    }

    const invalidRows = evaluatedRows.filter((r) => r.hasCellError || r.isIncomplete);
    if (invalidRows.length > 0) {
      notify(
        `Fix ${invalidRows.length} invalid or incomplete row(s) before saving (scores must be 0–100).`,
        'error'
      );
      return;
    }

    const payload: GradeMark[] = [];
    for (const item of evaluatedRows) {
      if (!item.allFilled || !item.computed || item.v1.value === null || item.v2.value === null || item.vExam.value === null) {
        continue;
      }
      payload.push({
        id:
          item.existing?.id ??
          `m_${item.student.id}_${term.replace(/\s+/g, '')}_${activeSubject}`,
        studentId: item.student.id,
        schoolId,
        track,
        academicYear: db.calendar.academicYear,
        term,
        subject: activeSubject,
        ca1: item.v1.value,
        ca2: item.v2.value,
        examScore: item.vExam.value,
        finalScore: item.computed.finalScore,
        gradeCode: item.computed.gradeCode,
        gradeLabel: item.computed.gradeLabel,
        gpaPoints: item.computed.gpaPoints,
        teacherRemark: item.row.teacherRemark.trim() || item.computed.remark,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.fullName ?? 'Teacher',
      });
    }

    if (payload.length === 0) {
      notify('No complete student scores entered to save.', 'warning');
      return;
    }

    upsertMarks(payload, offlineQueueTest || !isOnline);
    // Clear drafts for saved students so dirty markers reset cleanly
    setDrafts((prev) => {
      const next = { ...prev };
      for (const p of payload) {
        delete next[contextKey(p.studentId)];
      }
      return next;
    });
  };

  const handleConfirmResetTermMarks = () => {
    if (!activeAssignment) return;
    resetTermMarks(
      schoolId,
      activeAssignment.track,
      activeAssignment.gradeLevel,
      activeAssignment.className,
      term,
      activeAssignment.subject
    );
    setDrafts((prev) => {
      const next = { ...prev };
      classStudents.forEach((s) => delete next[contextKey(s.id)]);
      return next;
    });
    setConfirmResetOpen(false);
  };

  const handleScoreKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    col: 'ca1' | 'ca2' | 'examScore' | 'teacherRemark'
  ) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const nextStu = visibleStudents[rowIndex + 1];
    if (nextStu) {
      const target = inputRefs.current[`${nextStu.id}_${col}`];
      if (target) {
        target.focus();
        target.select();
      }
    }
  };

  // Validate Bulk CSV rows strictly against the active assignment's exact class roster
  const parsedBulkPreview = useMemo<ParsedCsvMarkRow[]>(() => {
    if (!activeAssignment) return [];
    const parsed = parseCsvText(bulkCsv);
    const byNumber = new Map(classStudents.map((s) => [s.studentNumber.toLowerCase(), s]));

    return parsed.rows.map((r, idx) => {
      const num = (r.student_number || '').trim();
      const stu = byNumber.get(num.toLowerCase());
      if (!num) {
        return { lineNumber: idx + 2, studentNumber: '', ca1: null, ca2: null, examScore: null, error: 'Missing student_number' };
      }
      if (!stu) {
        return {
          lineNumber: idx + 2,
          studentNumber: num,
          ca1: null,
          ca2: null,
          examScore: null,
          error: `Student is not enrolled in ${activeAssignment.gradeLevel} ${activeAssignment.className}`,
        };
      }
      const c1 = parseValidScore(r.ca1, 100);
      const c2 = parseValidScore(r.ca2, 100);
      const ex = parseValidScore(r.exam_score, 100);

      if (!c1.valid || c1.value === null) {
        return { lineNumber: idx + 2, studentNumber: num, studentName: stu.fullName, ca1: null, ca2: null, examScore: null, error: c1.error ?? 'Missing CA1' };
      }
      if (!c2.valid || c2.value === null) {
        return { lineNumber: idx + 2, studentNumber: num, studentName: stu.fullName, ca1: null, ca2: null, examScore: null, error: c2.error ?? 'Missing CA2' };
      }
      if (!ex.valid || ex.value === null) {
        return { lineNumber: idx + 2, studentNumber: num, studentName: stu.fullName, ca1: null, ca2: null, examScore: null, error: ex.error ?? 'Missing Exam score' };
      }

      const existing = db.marks.some(
        (m) => m.studentId === stu.id && m.term === term && m.subject === activeSubject
      );

      return {
        lineNumber: idx + 2,
        studentNumber: stu.studentNumber,
        studentId: stu.id,
        studentName: stu.fullName,
        track: stu.track,
        gradeLevel: stu.gradeLevel,
        schoolId: stu.schoolId,
        ca1: c1.value,
        ca2: c2.value,
        examScore: ex.value,
        willOverwrite: existing,
      };
    });
  }, [bulkCsv, classStudents, db.marks, term, activeSubject, activeAssignment]);

  const executeBulkImport = () => {
    if (!activeAssignment) {
      notify('No teaching assignment selected.', 'warning');
      return;
    }
    const validRows = parsedBulkPreview.filter((r) => !r.error && r.studentId && r.ca1 !== null && r.ca2 !== null && r.examScore !== null);
    if (validRows.length === 0) {
      notify('No valid rows found in CSV to import.', 'warning');
      return;
    }
    const payload: GradeMark[] = validRows.map((r) => {
      const stuTrack = r.track ?? track;
      const computed = computeSubjectGrade(stuTrack, r.ca1!, r.ca2!, r.examScore!, r.gradeLevel ?? activeClass?.gradeLevel);
      return {
        id: `m_${r.studentId}_${term.replace(/\s+/g, '')}_${activeSubject}`,
        studentId: r.studentId!,
        schoolId: r.schoolId ?? schoolId,
        track: stuTrack,
        academicYear: db.calendar.academicYear,
        term,
        subject: activeSubject,
        ca1: r.ca1!,
        ca2: r.ca2!,
        examScore: r.examScore!,
        finalScore: computed.finalScore,
        gradeCode: computed.gradeCode,
        gradeLabel: computed.gradeLabel,
        gpaPoints: computed.gpaPoints,
        teacherRemark: computed.remark,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.fullName ?? 'Teacher',
      };
    });

    upsertMarks(payload, offlineQueueTest || !isOnline);
    setConfirmBulkOverwriteOpen(false);
  };

  const handleBulkImportClick = () => {
    const validRows = parsedBulkPreview.filter((r) => !r.error);
    if (validRows.length === 0) {
      notify('Resolve CSV errors before importing.', 'error');
      return;
    }
    const overwrites = validRows.filter((r) => r.willOverwrite).length;
    if (overwrites > 0) {
      setConfirmBulkOverwriteOpen(true);
    } else {
      executeBulkImport();
    }
  };

  const activeScale = useMemo(
    () => getGradingScaleForClass(track, activeAssignment?.gradeLevel ?? activeClass?.gradeLevel),
    [track, activeAssignment?.gradeLevel, activeClass?.gradeLevel]
  );

  const bandDistribution = useMemo(() => {
    const graded = evaluatedRows.filter((r) => r.computed !== null);
    return activeScale.bands.map((band) => ({
      ...band,
      count: graded.filter((r) => r.computed?.gradeCode === band.gradeCode).length,
    }));
  }, [evaluatedRows, activeScale]);

  const classAnalytics = useMemo(() => {
    return evaluatedRows
      .filter((r) => r.computed !== null)
      .map((r) => ({
        label: r.student.fullName,
        sublabel: `Rank ${formatOrdinal(classRanks.get(r.student.id))} · Grade ${r.computed!.gradeCode} (${r.computed!.gradeLabel})`,
        value: r.computed!.finalScore,
      }));
  }, [evaluatedRows, classRanks]);

  return (
    <AppShell
      navItems={NAV_ITEMS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      portalTitle="Teacher Gradebook Portal"
      portalSubtitle="Offline-First Continuous Assessment, Automated Grading & Rule-Based Remarks"
    >
      <div className="space-y-6">
        {activeTab === 'overview' && (() => {
          const allSchoolStudents = db.students.filter((s) => s.schoolId === schoolId);
          const uniqueAssignedClasses = new Set(
            myAssignments.map((a) => `${a.track}::${a.gradeLevel}::${a.className}`)
          );
          const uniqueAssignedSubjects = new Set(myAssignments.map((a) => a.subject));
          const totalAssignedLearners = myAssignments.reduce((acc, a) => {
            const count = allSchoolStudents.filter(
              (s) =>
                s.track === a.track &&
                s.gradeLevel === a.gradeLevel &&
                s.className === a.className
            ).length;
            return acc + count;
          }, 0);
          const termMarksForMySlots = db.marks.filter((m) =>
            m.schoolId === schoolId &&
            m.term === term &&
            myAssignments.some(
              (a) =>
                a.subject === m.subject &&
                a.track === m.track &&
                allSchoolStudents.some(
                  (s) =>
                    s.id === m.studentId &&
                    s.gradeLevel === a.gradeLevel &&
                    s.className === a.className
                )
            )
          );
          const queuedCount = db.marks.filter(
            (m) => m.schoolId === schoolId && m.pendingSync
          ).length;
          const school = db.schools.find((s) => s.id === schoolId);

          return (
            <div className="space-y-6">
              <DashboardHeader
                scopeLabel={school ? school.name : 'Classroom Tier'}
                metaText={`${term} · ${db.calendar.academicYear}`}
                title="Teacher Classroom Dashboard"
                subtitle="Enter continuous assessment and exam scores strictly for your assigned classes and subjects."
                actions={
                  <>
                    <button
                      type="button"
                      disabled={myAssignments.length === 0}
                      onClick={() => setActiveTab('gradebook')}
                      className="min-h-[40px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <BookOpenCheck className="w-4 h-4" />
                      Open Gradebook
                    </button>
                    <button
                      type="button"
                      disabled={myAssignments.length === 0}
                      onClick={() => setActiveTab('bulk')}
                      className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-4 h-4" />
                      Bulk CSV
                    </button>
                  </>
                }
              />

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatTile
                  label="Assigned Classes"
                  value={uniqueAssignedClasses.size}
                  icon={Layers}
                  tone="primary"
                  caption={`${myAssignments.length} total slot(s)`}
                />
                <StatTile
                  label="Assigned Subjects"
                  value={uniqueAssignedSubjects.size}
                  icon={Users}
                  caption="Scoped by school setup"
                />
                <StatTile
                  label="Marks Entered"
                  value={termMarksForMySlots.length}
                  icon={ClipboardCheck}
                  tone={termMarksForMySlots.length > 0 ? 'success' : 'default'}
                  caption={
                    totalAssignedLearners > 0
                      ? `of ${totalAssignedLearners} expected`
                      : `${term} · ${db.calendar.academicYear}`
                  }
                />
                <StatTile
                  label="Queued Offline"
                  value={queuedCount}
                  icon={WifiOff}
                  tone={queuedCount > 0 ? 'warning' : 'default'}
                  caption={isOnline ? 'Online · Auto-sync ready' : 'Offline mode active'}
                />
              </div>

              <SectionCard
                title="My Assigned Classes & Subjects"
                subtitle="Only the exact class-subject slots assigned to you appear below — zero conflicts with other teachers"
              >
                {myAssignments.length === 0 ? (
                  <EmptyState
                    icon={Layers}
                    title="No teaching assignments yet"
                    description="Ask your Headteacher or School IT Officer to map your assigned Grade + Class + Subject slots before entering marks. You can also click your name in the sidebar anytime to review or update your profile details."
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {myAssignments.map((assignment) => {
                      const slotStudents = allSchoolStudents.filter(
                        (s) =>
                          s.track === assignment.track &&
                          s.gradeLevel === assignment.gradeLevel &&
                          s.className === assignment.className
                      );
                      const expectedMarks = slotStudents.length;
                      const enteredMarks = db.marks.filter(
                        (m) =>
                          m.schoolId === schoolId &&
                          m.term === term &&
                          m.subject === assignment.subject &&
                          slotStudents.some((s) => s.id === m.studentId)
                      ).length;
                      const pct =
                        expectedMarks > 0
                          ? Math.round((enteredMarks / expectedMarks) * 100)
                          : 0;
                      return (
                        <div
                          key={assignment.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-bold text-slate-900 dark:text-white">
                                {assignment.gradeLevel} · {assignment.className}
                              </p>
                              <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                                {assignment.subject}
                              </p>
                              <p className="text-[11px] text-slate-500 capitalize">
                                {assignment.track} · {slotStudents.length} learner(s)
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedAssignmentId(assignment.id);
                                setActiveTab('gradebook');
                              }}
                              className="min-h-[34px] px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold whitespace-nowrap shrink-0"
                            >
                              Enter Marks
                            </button>
                          </div>
                          <ProgressRow
                            label={`${term} completion`}
                            countText={`${enteredMarks} / ${expectedMarks}`}
                            percent={pct}
                            barClassName={
                              pct >= 100
                                ? 'bg-emerald-600 dark:bg-emerald-500'
                                : 'bg-blue-600 dark:bg-blue-500'
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </SectionCard>
            </div>
          );
        })()}

        {/* Assignment-Scoped Selector (shown for Gradebook / Bulk / Analytics tabs) */}
        {activeTab !== 'overview' && myAssignments.length === 0 && (
          <SectionCard
            title="Marks Entry Locked"
            subtitle="No classes or subjects have been assigned to your account."
          >
            <EmptyState
              icon={Layers}
              title="No teaching assignments found"
              description="Your Headteacher or School IT Officer must assign your exact classes and subjects before you can enter marks or import scores."
            />
          </SectionCard>
        )}

        {activeTab !== 'overview' && myAssignments.length > 0 && (
        <div className="no-print rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <label className="inline-flex items-center gap-2 font-semibold text-slate-600 dark:text-slate-300">
              <span className="whitespace-nowrap">My Assignment</span>
              <select
                aria-label="Select assigned class and subject"
                value={activeAssignment?.id ?? ''}
                onChange={(e) => setSelectedAssignmentId(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold text-slate-900 dark:text-white"
              >
                {myAssignments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.gradeLevel} {a.className} — {a.subject} ({a.track})
                  </option>
                ))}
              </select>
            </label>

            <select
              aria-label="Select term"
              value={term}
              onChange={(e) => setTerm(e.target.value as 'Term 1' | 'Term 2' | 'Term 3')}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
            >
              <option value="Term 1">Term 1</option>
              <option value="Term 2">Term 2</option>
              <option value="Term 3">Term 3</option>
            </select>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={offlineQueueTest}
              onChange={(e) => setOfflineQueueTest(e.target.checked)}
              className="w-4 h-4 accent-amber-600"
            />
            <WifiOff className="w-3.5 h-3.5 text-amber-600" />
            Queue Offline Entry
          </label>
        </div>
        )}

        {activeTab === 'gradebook' && activeAssignment && (
          <div className="print-only-slip rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {activeAssignment.gradeLevel} {activeAssignment.className} · {activeAssignment.subject} ({term})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {track === 'primary'
                    ? 'Primary Weighting: CA1 (20%) + CA2 (20%) + Exam (60%)'
                    : 'Secondary ECZ Weighting: CA1 (15%) + CA2 (15%) + Exam (70%)'}
                  {' · '}
                  Press <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono-num">Tab</kbd> across or{' '}
                  <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono-num">Enter</kbd> down.
                </p>
              </div>

              <div className="no-print flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Filter learner or ID..."
                    aria-label="Filter learners in gradebook"
                    className="min-h-[38px] pl-8 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Term Marks
                </button>
                <button
                  type="button"
                  onClick={handleSaveClassMarks}
                  disabled={gradebookStats.invalidCount > 0}
                  className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  Save Class Marks
                </button>
              </div>
            </div>

            {/* Summary Status Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 font-mono-num">
              <div>
                <span className="font-sans text-slate-500 dark:text-slate-400 block text-[11px]">Graded / Total</span>
                <strong className="text-slate-900 dark:text-white">
                  {gradebookStats.gradedCount} / {classStudents.length}
                </strong>
              </div>
              <div>
                <span className="font-sans text-slate-500 dark:text-slate-400 block text-[11px]">Class Mean</span>
                <strong className="text-blue-700 dark:text-blue-400">
                  {gradebookStats.meanScore !== null ? `${gradebookStats.meanScore}%` : '—'}
                </strong>
              </div>
              <div>
                <span className="font-sans text-slate-500 dark:text-slate-400 block text-[11px]">Missing Marks</span>
                <strong className={gradebookStats.missingCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-900 dark:text-white'}>
                  {gradebookStats.missingCount}
                </strong>
              </div>
              <div>
                <span className="font-sans text-slate-500 dark:text-slate-400 block text-[11px]">Below 40% (Fail)</span>
                <strong className={gradebookStats.failingCount > 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white'}>
                  {gradebookStats.failingCount}
                </strong>
              </div>
              <div>
                <span className="font-sans text-slate-500 dark:text-slate-400 block text-[11px]">Unsaved Edits</span>
                <strong className={gradebookStats.dirtyCount > 0 ? 'text-blue-700 dark:text-blue-400' : 'text-slate-900 dark:text-white'}>
                  {gradebookStats.dirtyCount}
                </strong>
              </div>
            </div>

            {/* Active Curriculum Grading Scale Reference */}
            <div className="no-print rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/25 px-3.5 py-2.5 text-[11px] flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="font-bold text-blue-900 dark:text-blue-300 uppercase tracking-wider">
                {activeScale.title}:
              </span>
              <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono-num text-slate-700 dark:text-slate-300">
                {activeScale.bands.map((b) => (
                  <span key={b.gradeCode}>
                    <strong>{b.range}</strong> = {b.gradeCode} ({b.description})
                  </span>
                ))}
              </div>
            </div>

            {classStudents.length === 0 ? (
              <p className="text-xs text-slate-500 py-6">
                No students enrolled in this class yet. Onboard learners from the School IT portal.
              </p>
            ) : visibleStudents.length === 0 ? (
              <p className="text-xs text-slate-500 py-6">
                No learners match &ldquo;{debouncedSearch}&rdquo;.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pr-3 font-semibold">Learner</th>
                      <th className="py-2.5 px-2 font-semibold text-right">CA 1</th>
                      <th className="py-2.5 px-2 font-semibold text-right">CA 2</th>
                      <th className="py-2.5 px-2 font-semibold text-right">Exam</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Final</th>
                      <th className="py-2.5 px-2 font-semibold text-center">Pos</th>
                      <th className="py-2.5 px-3 font-semibold">Grade</th>
                      <th className="py-2.5 pl-3 font-semibold">Preset & Custom Remark</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {visibleStudents.map((stu, rowIdx) => {
                      const ev = evaluateRow(stu.id);
                      const rank = classRanks.get(stu.id);
                      const isFail = ev.computed !== null && !ev.computed.passed;
                      const presetOptions = getPresetRemarksForScore(
                        ev.computed?.finalScore ?? null,
                        activeScale.curriculum
                      );

                      return (
                        <tr
                          key={stu.id}
                          className={
                            ev.hasCellError || ev.isIncomplete
                              ? 'bg-red-50/50 dark:bg-red-950/20'
                              : ev.isDirty
                              ? 'bg-blue-50/40 dark:bg-blue-950/20'
                              : undefined
                          }
                        >
                          <td className="py-2.5 pr-3">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {stu.fullName}
                              </span>
                              {ev.isDirty && (
                                <span className="no-print text-[10px] font-bold text-blue-700 dark:text-blue-400">
                                  • Unsaved
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-mono-num text-slate-500">{stu.studentNumber}</p>
                            {ev.errorMessage && (
                              <p className="text-[10px] font-semibold text-red-600 dark:text-red-400 mt-0.5">
                                {ev.errorMessage}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            <input
                              ref={(el) => {
                                inputRefs.current[`${stu.id}_ca1`] = el;
                              }}
                              type="text"
                              inputMode="numeric"
                              aria-label={`${stu.fullName} CA1`}
                              value={ev.row.ca1}
                              placeholder="—"
                              onKeyDown={(e) => handleScoreKeyDown(e, rowIdx, 'ca1')}
                              onChange={(e) => updateDraft(stu.id, { ca1: e.target.value })}
                              className={`w-16 min-h-[36px] px-2 text-right rounded-lg border font-mono-num ${
                                !ev.v1.valid
                                  ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'
                              }`}
                            />
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            <input
                              ref={(el) => {
                                inputRefs.current[`${stu.id}_ca2`] = el;
                              }}
                              type="text"
                              inputMode="numeric"
                              aria-label={`${stu.fullName} CA2`}
                              value={ev.row.ca2}
                              placeholder="—"
                              onKeyDown={(e) => handleScoreKeyDown(e, rowIdx, 'ca2')}
                              onChange={(e) => updateDraft(stu.id, { ca2: e.target.value })}
                              className={`w-16 min-h-[36px] px-2 text-right rounded-lg border font-mono-num ${
                                !ev.v2.valid
                                  ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'
                              }`}
                            />
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            <input
                              ref={(el) => {
                                inputRefs.current[`${stu.id}_examScore`] = el;
                              }}
                              type="text"
                              inputMode="numeric"
                              aria-label={`${stu.fullName} Exam`}
                              value={ev.row.examScore}
                              placeholder="—"
                              onKeyDown={(e) => handleScoreKeyDown(e, rowIdx, 'examScore')}
                              onChange={(e) => updateDraft(stu.id, { examScore: e.target.value })}
                              className={`w-16 min-h-[36px] px-2 text-right rounded-lg border font-mono-num ${
                                !ev.vExam.valid
                                  ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'
                              }`}
                            />
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                              ev.computed === null
                                ? 'text-slate-400'
                                : isFail
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {ev.computed ? `${ev.computed.finalScore}%` : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono-num font-semibold text-slate-600 dark:text-slate-300">
                            {formatOrdinal(rank)}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num font-semibold whitespace-nowrap">
                            {ev.computed ? (
                              <span
                                className={
                                  isFail
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-blue-700 dark:text-blue-400'
                                }
                              >
                                {ev.computed.gradeCode} · {ev.computed.gradeLabel}
                              </span>
                            ) : (
                              <span className="text-amber-600 dark:text-amber-400 font-sans">
                                Missing
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pl-3 min-w-[260px]">
                            <div className="flex flex-col sm:flex-row gap-1.5">
                              <select
                                aria-label={`${stu.fullName} preset remark`}
                                value=""
                                onChange={(e) => {
                                  if (e.target.value) {
                                    updateDraft(stu.id, { teacherRemark: e.target.value });
                                  }
                                }}
                                className="no-print sm:w-36 min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                              >
                                <option value="">Preset comment…</option>
                                {presetOptions.map((txt) => (
                                  <option key={txt} value={txt}>
                                    {txt}
                                  </option>
                                ))}
                              </select>
                              <input
                                ref={(el) => {
                                  inputRefs.current[`${stu.id}_teacherRemark`] = el;
                                }}
                                type="text"
                                value={ev.row.teacherRemark}
                                placeholder={ev.computed ? ev.computed.remark : 'Enter scores first'}
                                onKeyDown={(e) => handleScoreKeyDown(e, rowIdx, 'teacherRemark')}
                                onChange={(e) => updateDraft(stu.id, { teacherRemark: e.target.value })}
                                className="flex-1 min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'bulk' && activeAssignment && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold">
                Bulk Gradebook CSV Upload ({activeAssignment.gradeLevel} {activeAssignment.className} · {activeAssignment.subject} · {term})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload or paste CSV with columns <code className="font-mono-num">student_number,ca1,ca2,exam_score</code>. All scores are validated strictly between 0 and 100.
              </p>
            </div>
            <textarea
              rows={6}
              value={bulkCsv}
              onChange={(e) => setBulkCsv(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num text-xs"
            />

            {/* Validation Preview */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono-num">
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  Valid rows: {parsedBulkPreview.filter((r) => !r.error).length}
                </span>
                <span className="text-amber-700 dark:text-amber-400 font-semibold">
                  Will overwrite existing: {parsedBulkPreview.filter((r) => !r.error && r.willOverwrite).length}
                </span>
                <span className="text-red-700 dark:text-red-400 font-semibold">
                  Rejected rows: {parsedBulkPreview.filter((r) => Boolean(r.error)).length}
                </span>
              </div>
              {parsedBulkPreview.some((r) => r.error) && (
                <div className="space-y-1 pt-1 border-t border-slate-200 dark:border-slate-700">
                  {parsedBulkPreview
                    .filter((r) => r.error)
                    .slice(0, 5)
                    .map((r) => (
                      <p key={r.lineNumber} className="text-[11px] text-red-600 dark:text-red-400 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        Line {r.lineNumber} ({r.studentNumber || 'blank ID'}): {r.error}
                      </p>
                    ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleBulkImportClick}
              className="min-h-[42px] px-5 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
            >
              Compute Grades & Import Valid Rows
            </button>
          </div>
        )}

        {activeTab === 'analytics' && activeAssignment && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">
                  Subject Mastery Distribution · {activeAssignment.subject} ({term})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeScale.title} · {activeAssignment.gradeLevel} {activeAssignment.className}
                </p>
              </div>
              <span className="text-xs font-mono-num font-semibold text-slate-600 dark:text-slate-300">
                Class Mean: {gradebookStats.meanScore !== null ? `${gradebookStats.meanScore}%` : 'No graded learners'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
              {bandDistribution.map((b) => (
                <div
                  key={`${b.gradeCode}-${b.range}`}
                  className={`rounded-xl border p-3 text-xs ${
                    !b.passed
                      ? 'border-red-200 dark:border-red-900/50 bg-red-50/50 dark:bg-red-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-mono-num">
                    <span className="font-bold text-slate-900 dark:text-white">Grade {b.gradeCode}</span>
                    <span className="text-[11px] text-slate-500">{b.range}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{b.description}</p>
                  <p className="text-lg font-extrabold font-mono-num text-blue-700 dark:text-blue-400 mt-1">
                    {b.count}
                  </p>
                </div>
              ))}
            </div>

            {classAnalytics.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                No graded students recorded yet for {activeSubject} ({term}).
              </p>
            ) : (
              <HorizontalBarChart data={classAnalytics} />
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset Term Marks?"
        description={`This will permanently clear all saved ${activeAssignment?.subject ?? ''} marks for ${activeAssignment?.gradeLevel ?? ''} ${activeAssignment?.className ?? ''} in ${term}. This action cannot be undone unless you restore a backup snapshot.`}
        confirmLabel="Clear Saved Marks"
        tone="danger"
        onConfirm={handleConfirmResetTermMarks}
        onCancel={() => setConfirmResetOpen(false)}
      />

      <ConfirmDialog
        open={confirmBulkOverwriteOpen}
        title="Overwrite Existing Student Marks?"
        description={`${parsedBulkPreview.filter((r) => !r.error && r.willOverwrite).length} learner(s) in this CSV already have saved ${activeSubject} scores for ${term}. Confirm to overwrite those records.`}
        confirmLabel="Overwrite & Import"
        tone="warning"
        onConfirm={executeBulkImport}
        onCancel={() => setConfirmBulkOverwriteOpen(false)}
      />
    </AppShell>
  );
}
