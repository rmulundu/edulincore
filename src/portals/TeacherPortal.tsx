import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardEdit,
  Clock3,
  Download,
  FileSpreadsheet,
  Filter,
  GraduationCap,
  Home,
  Layers,
  RotateCcw,
  Save,
  Search,
  Upload,
  UserRound,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AppShell, type NavItem } from '../components/AppShell';
import { HorizontalBarChart } from '../components/Charts';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  EmptyState,
  ProgressRow,
  SectionCard,
  StatTile,
} from '../components/DashboardPrimitives';
import {
  TeacherIndividualEntry,
  type IndividualEntryDraft,
  type IndividualEntryRowEval,
} from '../components/teacher/TeacherIndividualEntry';
import {
  TeacherProgressSheet,
  type ProgressSheetRow,
} from '../components/teacher/TeacherProgressSheet';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import type { EducationTrack, GradeMark, TeacherAssignment } from '../types';
import { getAssignmentsForTeacher } from '../utils/curriculumPresets';
import { parseCsvText, triggerFileDownload } from '../utils/csv';
import {
  computeCompetitionRanks,
  computeSubjectGrade,
  formatOrdinal,
  getGradingScaleForClass,
  getPresetRemarksForScore,
  parseValidScore,
} from '../utils/grading';
import {
  buildDraftSlotKey,
  getAssessmentMeta,
  loadAssessmentDrafts,
  saveAssessmentDrafts,
  type AssessmentDraftMap,
  type AssessmentDraftRecord,
  type AssessmentType,
} from '../utils/markDraftStorage';

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Dashboard', shortLabel: 'Dashboard', icon: Home },
  { id: 'gradebook', label: 'Mark Entry Portal', shortLabel: 'Marks', icon: ClipboardEdit },
  { id: 'progress', label: 'Progress Sheets', shortLabel: 'Sheets', icon: FileSpreadsheet },
  { id: 'analytics', label: 'Performance Analysis', shortLabel: 'Analytics', icon: BarChart3 },
];

type EntryMode = 'batch' | 'individual' | 'csv';
type StatusFilter = 'all' | 'pending' | 'saved';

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

function resolveSavedOrDraftValue(
  draftVal: number | null | undefined,
  existingVal: number | undefined
): number | null {
  if (typeof draftVal === 'number' && Number.isFinite(draftVal)) return draftVal;
  if (draftVal === null) return null;
  if (typeof existingVal === 'number' && Number.isFinite(existingVal)) return existingVal;
  return null;
}

export default function TeacherPortal() {
  const { db, currentUser, isOnline, upsertMarks, resetTermMarks, notify } = useAppDatabase();
  const schoolId = currentUser?.schoolId ?? 0;
  const school = db.schools.find((s) => s.id === schoolId);

  const [activeTab, setActiveTab] = useState('overview');
  const [academicYear, setAcademicYear] = useState(db.calendar.academicYear);
  const [term, setTerm] = useState<'Term 1' | 'Term 2' | 'Term 3'>(db.calendar.currentTerm);
  const [assessmentType, setAssessmentType] = useState<AssessmentType>('ca1');
  const [entryMode, setEntryMode] = useState<EntryMode>('batch');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [filtersExpanded, setFiltersExpanded] = useState(true);
  const [filtersApplied, setFiltersApplied] = useState(false);

  const [offlineQueueMode, setOfflineQueueMode] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');
  const debouncedSearch = useDebouncedValue(studentSearch, 180);

  // Strict RBAC scope: teachers can only view/enter marks for their exact assigned class-subject slots
  const myAssignments = useMemo(
    () => getAssignmentsForTeacher(db.teacherAssignments, schoolId, currentUser?.id),
    [db.teacherAssignments, schoolId, currentUser?.id]
  );

  // Cascading filter selections (strictly derived from myAssignments)
  const [selectedGrade, setSelectedGrade] = useState<string>('');
  const [selectedClassName, setSelectedClassName] = useState<string>('');
  const [selectedSubject, setSelectedSubject] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');

  const availableYears = useMemo(() => {
    const years = new Set<string>([db.calendar.academicYear]);
    const numericYear = Number(db.calendar.academicYear);
    if (Number.isFinite(numericYear)) {
      years.add(String(numericYear - 1));
    }
    db.marks.forEach((m) => {
      if (m.schoolId === schoolId && m.academicYear) years.add(m.academicYear);
    });
    return Array.from(years).sort().reverse();
  }, [db.calendar.academicYear, db.marks, schoolId]);

  const assignedGrades = useMemo(() => {
    const set = new Set<string>();
    myAssignments.forEach((a) => set.add(a.gradeLevel));
    return Array.from(set).sort();
  }, [myAssignments]);

  const effectiveGrade = assignedGrades.includes(selectedGrade)
    ? selectedGrade
    : assignedGrades[0] ?? '';

  const assignedClassesForGrade = useMemo(() => {
    const set = new Set<string>();
    myAssignments
      .filter((a) => a.gradeLevel === effectiveGrade)
      .forEach((a) => set.add(a.className));
    return Array.from(set).sort();
  }, [myAssignments, effectiveGrade]);

  const effectiveClassName = assignedClassesForGrade.includes(selectedClassName)
    ? selectedClassName
    : assignedClassesForGrade[0] ?? '';

  const assignedSubjectsForClass = useMemo(() => {
    const set = new Set<string>();
    myAssignments
      .filter((a) => a.gradeLevel === effectiveGrade && a.className === effectiveClassName)
      .forEach((a) => set.add(a.subject));
    return Array.from(set).sort();
  }, [myAssignments, effectiveGrade, effectiveClassName]);

  const effectiveSubject = assignedSubjectsForClass.includes(selectedSubject)
    ? selectedSubject
    : assignedSubjectsForClass[0] ?? '';

  const activeAssignment: TeacherAssignment | null = useMemo(
    () =>
      myAssignments.find(
        (a) =>
          a.gradeLevel === effectiveGrade &&
          a.className === effectiveClassName &&
          a.subject === effectiveSubject
      ) ??
      myAssignments[0] ??
      null,
    [myAssignments, effectiveGrade, effectiveClassName, effectiveSubject]
  );

  const track: EducationTrack = activeAssignment?.track ?? currentUser?.levelFocus ?? 'secondary';
  const activeSubject = activeAssignment?.subject ?? '';

  const operatingModeLabel = useMemo(() => {
    const tracks = new Set(myAssignments.map((a) => a.track));
    if (tracks.size > 1) return 'HYBRID (PRIMARY & SECONDARY)';
    if (tracks.has('primary')) return 'PRIMARY LEVEL MODE';
    if (tracks.has('secondary')) return 'SECONDARY LEVEL MODE';
    return currentUser?.levelFocus === 'primary'
      ? 'PRIMARY LEVEL MODE'
      : 'SECONDARY LEVEL MODE';
  }, [myAssignments, currentUser?.levelFocus]);

  const operatingLevelShort = useMemo(() => {
    const tracks = new Set(myAssignments.map((a) => a.track));
    if (tracks.size > 1) return 'HYBRID';
    if (tracks.has('primary')) return 'PRIMARY';
    if (tracks.has('secondary')) return 'SECONDARY';
    return (currentUser?.levelFocus ?? 'secondary').toUpperCase();
  }, [myAssignments, currentUser?.levelFocus]);

  const classStudents = useMemo(() => {
    if (!activeAssignment) return [];
    return db.students
      .filter(
        (s) =>
          s.schoolId === schoolId &&
          s.track === activeAssignment.track &&
          s.gradeLevel === activeAssignment.gradeLevel &&
          s.className === activeAssignment.className
      )
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [db.students, schoolId, activeAssignment]);

  // Persistent per-assessment draft store (Test 1, Test 2, Exam)
  const [savedDrafts, setSavedDrafts] = useState<AssessmentDraftMap>(() => loadAssessmentDrafts());
  // Unsaved in-form input edits
  const [unsavedInputs, setUnsavedInputs] = useState<Record<string, IndividualEntryDraft>>({});

  const [bulkCsv, setBulkCsv] = useState('student_number,ca1,ca2,exam_score\n');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmBulkOverwriteOpen, setConfirmBulkOverwriteOpen] = useState(false);

  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const draftKey = (studentId: string) =>
    buildDraftSlotKey(schoolId, academicYear, term, activeSubject, studentId);

  const getPublishedMark = (studentId: string): GradeMark | undefined =>
    db.marks.find(
      (m) =>
        m.studentId === studentId &&
        m.schoolId === schoolId &&
        m.academicYear === academicYear &&
        m.term === term &&
        m.subject === activeSubject
    );

  const getSavedRecord = (studentId: string): AssessmentDraftRecord | undefined =>
    savedDrafts[draftKey(studentId)];

  const getBaselineDraft = (studentId: string): IndividualEntryDraft => {
    const existing = getPublishedMark(studentId);
    const saved = getSavedRecord(studentId);

    const ca1 = resolveSavedOrDraftValue(saved?.ca1, existing?.ca1);
    const ca2 = resolveSavedOrDraftValue(saved?.ca2, existing?.ca2);
    const examScore = resolveSavedOrDraftValue(saved?.examScore, existing?.examScore);

    return {
      ca1: ca1 !== null ? String(ca1) : '',
      ca2: ca2 !== null ? String(ca2) : '',
      examScore: examScore !== null ? String(examScore) : '',
      ca1Absent: Boolean(saved?.ca1Absent),
      ca2Absent: Boolean(saved?.ca2Absent),
      examAbsent: Boolean(saved?.examAbsent),
      teacherRemark: saved?.teacherRemark ?? existing?.teacherRemark ?? '',
    };
  };

  const getRowDraft = (studentId: string): IndividualEntryDraft => {
    const key = draftKey(studentId);
    return unsavedInputs[key] ?? getBaselineDraft(studentId);
  };

  const updateRowDraft = (studentId: string, patch: Partial<IndividualEntryDraft>) => {
    const key = draftKey(studentId);
    const current = getRowDraft(studentId);
    setUnsavedInputs((prev) => ({
      ...prev,
      [key]: { ...current, ...patch },
    }));
  };

  const activeScale = useMemo(
    () => getGradingScaleForClass(track, activeAssignment?.gradeLevel),
    [track, activeAssignment?.gradeLevel]
  );

  // Evaluate every learner in the active assignment
  const evaluatedRows = useMemo(() => {
    return classStudents.map((stu) => {
      const draft = getRowDraft(stu.id);
      const baseline = getBaselineDraft(stu.id);
      const existing = getPublishedMark(stu.id);

      const v1 = parseValidScore(draft.ca1, 100);
      const v2 = parseValidScore(draft.ca2, 100);
      const vExam = parseValidScore(draft.examScore, 100);

      const allFilled =
        v1.valid &&
        v1.value !== null &&
        v2.valid &&
        v2.value !== null &&
        vExam.valid &&
        vExam.value !== null;

      const computed =
        allFilled && v1.value !== null && v2.value !== null && vExam.value !== null
          ? computeSubjectGrade(track, v1.value, v2.value, vExam.value, activeAssignment?.gradeLevel)
          : null;

      // Saved state for the currently chosen assessment type
      const ca1Saved = baseline.ca1.trim() !== '' || baseline.ca1Absent;
      const ca2Saved = baseline.ca2.trim() !== '' || baseline.ca2Absent;
      const examSaved = baseline.examScore.trim() !== '' || baseline.examAbsent;

      const isSavedForActive =
        assessmentType === 'ca1'
          ? ca1Saved
          : assessmentType === 'ca2'
          ? ca2Saved
          : assessmentType === 'examScore'
          ? examSaved
          : Boolean(existing) || (ca1Saved && ca2Saved && examSaved);

      const isDirtyForActive =
        assessmentType === 'ca1'
          ? draft.ca1 !== baseline.ca1 ||
            draft.ca1Absent !== baseline.ca1Absent ||
            draft.teacherRemark !== baseline.teacherRemark
          : assessmentType === 'ca2'
          ? draft.ca2 !== baseline.ca2 ||
            draft.ca2Absent !== baseline.ca2Absent ||
            draft.teacherRemark !== baseline.teacherRemark
          : assessmentType === 'examScore'
          ? draft.examScore !== baseline.examScore ||
            draft.examAbsent !== baseline.examAbsent ||
            draft.teacherRemark !== baseline.teacherRemark
          : draft.ca1 !== baseline.ca1 ||
            draft.ca2 !== baseline.ca2 ||
            draft.examScore !== baseline.examScore ||
            draft.ca1Absent !== baseline.ca1Absent ||
            draft.ca2Absent !== baseline.ca2Absent ||
            draft.examAbsent !== baseline.examAbsent ||
            draft.teacherRemark !== baseline.teacherRemark;

      const allBlank =
        draft.ca1.trim() === '' && draft.ca2.trim() === '' && draft.examScore.trim() === '';

      const hasErrorForActive =
        assessmentType === 'ca1'
          ? !v1.valid
          : assessmentType === 'ca2'
          ? !v2.valid
          : assessmentType === 'examScore'
          ? !vExam.valid
          : !v1.valid || !v2.valid || !vExam.valid || (!allBlank && !allFilled);

      const errorMessage =
        assessmentType === 'ca1'
          ? v1.error
          : assessmentType === 'ca2'
          ? v2.error
          : assessmentType === 'examScore'
          ? vExam.error
          : v1.error ??
            v2.error ??
            vExam.error ??
            (!allBlank && !allFilled ? 'Enter Test 1, Test 2 & Exam or switch to a single assessment.' : undefined);

      return {
        student: stu,
        draft,
        baseline,
        existing,
        v1,
        v2,
        vExam,
        allFilled,
        computed,
        isPublished: Boolean(existing),
        isSavedForActive,
        isDirtyForActive,
        hasErrorForActive,
        errorMessage,
      };
    });
  }, [
    classStudents,
    unsavedInputs,
    savedDrafts,
    db.marks,
    schoolId,
    academicYear,
    term,
    activeSubject,
    track,
    assessmentType,
    activeAssignment?.gradeLevel,
  ]);

  const classRanks = useMemo(() => {
    const ranks = computeCompetitionRanks(evaluatedRows, (r) =>
      r.computed ? r.computed.finalScore : null
    );
    const map = new Map<string, number | null>();
    evaluatedRows.forEach((r, idx) => map.set(r.student.id, ranks[idx]));
    return map;
  }, [evaluatedRows]);

  const gradebookStats = useMemo(() => {
    const savedCount = evaluatedRows.filter((r) => r.isSavedForActive).length;
    const pendingCount = evaluatedRows.length - savedCount;
    const dirtyCount = evaluatedRows.filter((r) => r.isDirtyForActive).length;
    const invalidCount = evaluatedRows.filter((r) => r.hasErrorForActive).length;
    const completeRows = evaluatedRows.filter((r) => r.computed !== null);
    const failingCount = completeRows.filter((r) => (r.computed?.finalScore ?? 0) < 40).length;
    const passCount = completeRows.filter((r) => r.computed?.passed).length;
    const meanScore =
      completeRows.length > 0
        ? Math.round(
            (completeRows.reduce((s, r) => s + (r.computed?.finalScore ?? 0), 0) /
              completeRows.length) *
              10
          ) / 10
        : null;
    const passRate =
      completeRows.length > 0
        ? Math.round((passCount / completeRows.length) * 100)
        : null;

    const avgFor = (vals: (number | null)[]) => {
      const nums = vals.filter((v): v is number => v !== null);
      if (nums.length === 0) return null;
      return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
    };

    return {
      savedCount,
      pendingCount,
      dirtyCount,
      invalidCount,
      completeCount: completeRows.length,
      failingCount,
      meanScore,
      passRate,
      t1Mean: avgFor(evaluatedRows.map((r) => (r.v1.valid ? r.v1.value : null))),
      t2Mean: avgFor(evaluatedRows.map((r) => (r.v2.valid ? r.v2.value : null))),
      examMean: avgFor(evaluatedRows.map((r) => (r.vExam.valid ? r.vExam.value : null))),
    };
  }, [evaluatedRows]);

  const visibleEvaluatedRows = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return evaluatedRows.filter((r) => {
      if (statusFilter === 'pending' && r.isSavedForActive) return false;
      if (statusFilter === 'saved' && !r.isSavedForActive) return false;
      if (!q) return true;
      return (
        r.student.fullName.toLowerCase().includes(q) ||
        r.student.studentNumber.toLowerCase().includes(q)
      );
    });
  }, [evaluatedRows, statusFilter, debouncedSearch]);

  const persistRows = (
    targetRows: typeof evaluatedRows,
    mode: 'batch' | 'single'
  ): boolean => {
    if (!activeAssignment) {
      notify('Select an assigned class and subject first.', 'warning');
      return false;
    }

    const errors = targetRows.filter((r) => r.hasErrorForActive);
    if (errors.length > 0) {
      notify(
        `Fix ${errors.length} invalid score row(s) before saving (0–100 only).`,
        'error'
      );
      return false;
    }

    const nextDrafts: AssessmentDraftMap = { ...savedDrafts };
    const publishPayload: GradeMark[] = [];
    const clearedKeys: string[] = [];
    let draftSavedCount = 0;

    for (const item of targetRows) {
      const key = draftKey(item.student.id);
      const ca1Num = item.v1.valid ? item.v1.value : null;
      const ca2Num = item.v2.valid ? item.v2.value : null;
      const examNum = item.vExam.valid ? item.vExam.value : null;

      const hasAnyValue =
        ca1Num !== null ||
        ca2Num !== null ||
        examNum !== null ||
        item.draft.ca1Absent ||
        item.draft.ca2Absent ||
        item.draft.examAbsent;

      if (!hasAnyValue) continue;
      if (mode === 'batch' && !item.isDirtyForActive) continue;

      nextDrafts[key] = {
        ca1: ca1Num,
        ca2: ca2Num,
        examScore: examNum,
        ca1Absent: item.draft.ca1Absent,
        ca2Absent: item.draft.ca2Absent,
        examAbsent: item.draft.examAbsent,
        teacherRemark: item.draft.teacherRemark.trim(),
        updatedAt: new Date().toISOString(),
      };
      clearedKeys.push(key);
      draftSavedCount += 1;

      if (ca1Num !== null && ca2Num !== null && examNum !== null) {
        const computed = computeSubjectGrade(
          track,
          ca1Num,
          ca2Num,
          examNum,
          activeAssignment.gradeLevel
        );
        publishPayload.push({
          id:
            item.existing?.id ??
            `m_${item.student.id}_${academicYear}_${term.replace(/\s+/g, '')}_${activeSubject}`,
          studentId: item.student.id,
          schoolId,
          track,
          academicYear,
          term,
          subject: activeSubject,
          ca1: ca1Num,
          ca2: ca2Num,
          examScore: examNum,
          finalScore: computed.finalScore,
          gradeCode: computed.gradeCode,
          gradeLabel: computed.gradeLabel,
          gpaPoints: computed.gpaPoints,
          teacherRemark: item.draft.teacherRemark.trim() || computed.remark,
          updatedAt: new Date().toISOString(),
          updatedBy: currentUser?.fullName ?? 'Teacher',
        });
      }
    }

    if (draftSavedCount === 0 && publishPayload.length === 0) {
      notify('No entered or modified marks to save.', 'warning');
      return false;
    }

    setSavedDrafts(nextDrafts);
    saveAssessmentDrafts(nextDrafts);

    setUnsavedInputs((prev) => {
      const next = { ...prev };
      clearedKeys.forEach((k) => delete next[k]);
      return next;
    });

    if (publishPayload.length > 0) {
      upsertMarks(publishPayload, offlineQueueMode || !isOnline);
    } else {
      const meta = getAssessmentMeta(assessmentType);
      notify(
        `Saved ${meta.label} for ${draftSavedCount} learner(s). Final grades publish automatically once Test 1, Test 2 & End of Term Test are all recorded.`,
        'success'
      );
    }
    return true;
  };

  const handleSaveBatch = () => {
    const dirtyRows = evaluatedRows.filter((r) => r.isDirtyForActive);
    const target = dirtyRows.length > 0 ? dirtyRows : evaluatedRows;
    persistRows(target, 'batch');
  };

  const handleSaveSingleStudent = (studentId: string, advanceToNextPending: boolean) => {
    const row = evaluatedRows.find((r) => r.student.id === studentId);
    if (!row) return;
    const saved = persistRows([row], 'single');
    if (saved && advanceToNextPending) {
      const currentIdx = evaluatedRows.findIndex((r) => r.student.id === studentId);
      const nextPending =
        evaluatedRows.slice(currentIdx + 1).find((r) => !r.isSavedForActive) ??
        evaluatedRows.find((r) => r.student.id !== studentId && !r.isSavedForActive);
      if (nextPending) {
        setSelectedStudentId(nextPending.student.id);
      } else {
        notify('All learners in this class now have saved marks!', 'success');
      }
    }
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
    const nextDrafts = { ...savedDrafts };
    const nextUnsaved = { ...unsavedInputs };
    classStudents.forEach((s) => {
      const k = draftKey(s.id);
      delete nextDrafts[k];
      delete nextUnsaved[k];
    });
    setSavedDrafts(nextDrafts);
    saveAssessmentDrafts(nextDrafts);
    setUnsavedInputs(nextUnsaved);
    setConfirmResetOpen(false);
  };

  const handleScoreKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    col: 'single' | 'ca1' | 'ca2' | 'examScore' | 'teacherRemark'
  ) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const nextRow = visibleEvaluatedRows[rowIndex + 1];
    if (nextRow) {
      const target = inputRefs.current[`${nextRow.student.id}_${col}`];
      if (target) {
        target.focus();
        target.select();
      }
    }
  };

  const handleToggleAbsent = (
    studentId: string,
    field: 'ca1' | 'ca2' | 'examScore',
    checked: boolean
  ) => {
    const label = getAssessmentMeta(field).label;
    const absentKey = field === 'ca1' ? 'ca1Absent' : field === 'ca2' ? 'ca2Absent' : 'examAbsent';
    const current = getRowDraft(studentId);
    if (checked) {
      updateRowDraft(studentId, {
        [field]: '0',
        [absentKey]: true,
        teacherRemark: current.teacherRemark.trim()
          ? current.teacherRemark
          : `Absent for ${label}`,
      });
    } else {
      updateRowDraft(studentId, {
        [field]: '',
        [absentKey]: false,
      });
    }
  };

  const handleOpenAllocation = (
    assignment: TeacherAssignment,
    targetTab: 'gradebook' | 'progress' | 'analytics' = 'gradebook',
    mode: EntryMode = 'batch',
    studentId?: string
  ) => {
    setSelectedGrade(assignment.gradeLevel);
    setSelectedClassName(assignment.className);
    setSelectedSubject(assignment.subject);
    setEntryMode(mode);
    setFiltersApplied(true);
    setFiltersExpanded(false);
    if (studentId) {
      setSelectedStudentId(studentId);
    }
    setActiveTab(targetTab);
  };

  const handleResetFilters = () => {
    setAcademicYear(db.calendar.academicYear);
    setTerm(db.calendar.currentTerm);
    setAssessmentType('ca1');
    setStatusFilter('all');
    setStudentSearch('');
    setFiltersExpanded(true);
    setFiltersApplied(false);
  };

  const handleDownloadClassCsvTemplate = () => {
    if (!activeAssignment) return;
    const header = 'student_number,full_name,ca1,ca2,exam_score';
    const lines = classStudents.map((s) => {
      const base = getBaselineDraft(s.id);
      return `${s.studentNumber},"${s.fullName.replace(/"/g, '""')}",${base.ca1},${base.ca2},${base.examScore}`;
    });
    const safeName = `${activeAssignment.gradeLevel}_${activeAssignment.className}_${activeAssignment.subject}`
      .replace(/[^a-z0-9]+/gi, '_')
      .toLowerCase();
    triggerFileDownload(`marks_template_${safeName}.csv`, [header, ...lines].join('\n'), 'text/csv');
  };

  // Validate Bulk CSV strictly against the selected assignment roster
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
          error: `Not enrolled in ${activeAssignment.gradeLevel} ${activeAssignment.className}`,
        };
      }
      const c1 = parseValidScore(r.ca1, 100);
      const c2 = parseValidScore(r.ca2, 100);
      const ex = parseValidScore(r.exam_score, 100);
      if (!c1.valid || c1.value === null) {
        return { lineNumber: idx + 2, studentNumber: num, studentName: stu.fullName, ca1: null, ca2: null, examScore: null, error: c1.error ?? 'Missing Test 1 (ca1)' };
      }
      if (!c2.valid || c2.value === null) {
        return { lineNumber: idx + 2, studentNumber: num, studentName: stu.fullName, ca1: null, ca2: null, examScore: null, error: c2.error ?? 'Missing Test 2 (ca2)' };
      }
      if (!ex.valid || ex.value === null) {
        return { lineNumber: idx + 2, studentNumber: num, studentName: stu.fullName, ca1: null, ca2: null, examScore: null, error: ex.error ?? 'Missing Exam (exam_score)' };
      }

      const existing = Boolean(getPublishedMark(stu.id));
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
  }, [bulkCsv, classStudents, db.marks, academicYear, term, activeSubject, activeAssignment]);

  const executeBulkImport = () => {
    if (!activeAssignment) return;
    const validRows = parsedBulkPreview.filter(
      (r) => !r.error && r.studentId && r.ca1 !== null && r.ca2 !== null && r.examScore !== null
    );
    if (validRows.length === 0) {
      notify('No valid rows found in CSV to import.', 'warning');
      return;
    }

    const nextDrafts: AssessmentDraftMap = { ...savedDrafts };
    const payload: GradeMark[] = validRows.map((r) => {
      const stuTrack = r.track ?? track;
      const computed = computeSubjectGrade(
        stuTrack,
        r.ca1!,
        r.ca2!,
        r.examScore!,
        r.gradeLevel ?? activeAssignment.gradeLevel
      );
      nextDrafts[draftKey(r.studentId!)] = {
        ca1: r.ca1!,
        ca2: r.ca2!,
        examScore: r.examScore!,
        teacherRemark: computed.remark,
        updatedAt: new Date().toISOString(),
      };
      return {
        id: `m_${r.studentId}_${academicYear}_${term.replace(/\s+/g, '')}_${activeSubject}`,
        studentId: r.studentId!,
        schoolId: r.schoolId ?? schoolId,
        track: stuTrack,
        academicYear,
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

    setSavedDrafts(nextDrafts);
    saveAssessmentDrafts(nextDrafts);
    upsertMarks(payload, offlineQueueMode || !isOnline);
    setConfirmBulkOverwriteOpen(false);
  };

  const handleBulkImportClick = () => {
    const validRows = parsedBulkPreview.filter((r) => !r.error);
    if (validRows.length === 0) {
      notify('Resolve CSV errors before importing.', 'error');
      return;
    }
    if (validRows.some((r) => r.willOverwrite)) {
      setConfirmBulkOverwriteOpen(true);
    } else {
      executeBulkImport();
    }
  };

  const progressRows: ProgressSheetRow[] = useMemo(
    () =>
      evaluatedRows.map((r) => ({
        student: r.student,
        ca1: r.v1.valid ? r.v1.value : null,
        ca2: r.v2.valid ? r.v2.value : null,
        examScore: r.vExam.valid ? r.vExam.value : null,
        ca1Absent: r.draft.ca1Absent,
        ca2Absent: r.draft.ca2Absent,
        examAbsent: r.draft.examAbsent,
        computed: r.computed,
        rank: classRanks.get(r.student.id) ?? null,
        isPublished: r.isPublished,
        remark: r.draft.teacherRemark,
      })),
    [evaluatedRows, classRanks]
  );

  const individualRows: IndividualEntryRowEval[] = useMemo(
    () =>
      evaluatedRows.map((r) => ({
        student: r.student,
        draft: r.draft,
        v1: r.v1,
        v2: r.v2,
        vExam: r.vExam,
        computed: r.computed,
        isPublished: r.isPublished,
        isSavedForActive: r.isSavedForActive,
        isDirtyForActive: r.isDirtyForActive,
        hasErrorForActive: r.hasErrorForActive,
        errorMessage: r.errorMessage,
      })),
    [evaluatedRows]
  );

  const bandDistribution = useMemo(() => {
    const graded = evaluatedRows.filter((r) => r.computed !== null);
    return activeScale.bands.map((band) => ({
      ...band,
      count: graded.filter((r) => r.computed?.gradeCode === band.gradeCode).length,
    }));
  }, [evaluatedRows, activeScale]);

  const classAnalytics = useMemo(
    () =>
      evaluatedRows
        .filter((r) => r.computed !== null)
        .map((r) => ({
          label: r.student.fullName,
          sublabel: `Rank ${formatOrdinal(classRanks.get(r.student.id))} · Grade ${r.computed!.gradeCode} (${r.computed!.gradeLabel})`,
          value: r.computed!.finalScore,
        })),
    [evaluatedRows, classRanks]
  );

  const remedialStudents = useMemo(
    () => evaluatedRows.filter((r) => r.computed !== null && !r.computed.passed),
    [evaluatedRows]
  );

  const activeMeta = getAssessmentMeta(assessmentType);
  const queuedCount = db.marks.filter((m) => m.schoolId === schoolId && m.pendingSync).length;

  return (
    <AppShell
      navItems={NAV_ITEMS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      portalTitle={school ? school.name : 'Teacher Portal'}
      portalSubtitle="Hybrid Mark Entry, Progress Sheets & Subject Analytics"
    >
      <div className="space-y-6">
        {/* ======================== TAB 1: DASHBOARD ======================== */}
        {activeTab === 'overview' && (() => {
          const allSchoolStudents = db.students.filter((s) => s.schoolId === schoolId);
          const uniqueClasses = new Set(
            myAssignments.map((a) => `${a.track}::${a.gradeLevel}::${a.className}`)
          );
          const totalLearners = myAssignments.reduce(
            (sum, a) =>
              sum +
              allSchoolStudents.filter(
                (s) =>
                  s.track === a.track &&
                  s.gradeLevel === a.gradeLevel &&
                  s.className === a.className
              ).length,
            0
          );

          return (
            <div className="space-y-6">
              {/* Welcome Hero Banner (matching Screenshot 1, elevated) */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                    {school?.name ?? 'Teacher Workspace'} · {academicYear} · {term}
                  </p>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                    Welcome back, {currentUser?.fullName ?? 'Teacher'}!
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    Manage your assigned classes, record assessments online or offline, and generate progress sheets.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <span className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-900 text-blue-700 dark:text-blue-300 text-[11px] font-bold tracking-wide whitespace-nowrap">
                    {operatingModeLabel}
                  </span>
                  <button
                    type="button"
                    disabled={myAssignments.length === 0}
                    onClick={() => {
                      setFiltersExpanded(true);
                      setActiveTab('gradebook');
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <ClipboardEdit className="w-4 h-4" />
                    Enter Marks
                  </button>
                </div>
              </div>

              {/* KPI Row */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatTile
                  label="Subject Allocations"
                  value={myAssignments.length}
                  icon={BookOpen}
                  tone="primary"
                  caption={`${uniqueClasses.size} unique class(es)`}
                />
                <StatTile
                  label="Operating Level"
                  value={operatingLevelShort}
                  icon={GraduationCap}
                  caption="Assigned curriculum scope"
                />
                <StatTile
                  label="Total Learners"
                  value={totalLearners}
                  icon={Users}
                  caption="Across your allocations"
                />
                <StatTile
                  label="System Status"
                  value={isOnline ? (queuedCount > 0 ? `${queuedCount} Queued` : 'Active Online') : 'Offline Mode'}
                  icon={isOnline ? Wifi : WifiOff}
                  tone={queuedCount > 0 ? 'warning' : isOnline ? 'success' : 'warning'}
                  caption={isOnline ? 'Cloud sync enabled' : 'Saves locally until online'}
                />
              </div>

              {/* 2-Column Allocations Table + Quick Shortcuts */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8">
                  <SectionCard
                    title="Your Class & Subject Allocations"
                    subtitle="Select any allocation below to open Mark Entry pre-loaded for that exact class and subject"
                  >
                    {myAssignments.length === 0 ? (
                      <EmptyState
                        icon={Layers}
                        title="No teaching assignments yet"
                        description="Ask your Headteacher or School IT Officer to map your assigned Grade + Class + Subject slots before entering marks. You can also click your name in the sidebar anytime to review or update your profile details."
                      />
                    ) : (
                      <div className="overflow-x-auto -mx-5">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="border-y border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              <th className="py-2.5 pl-5 pr-3 font-semibold">Grade / Level</th>
                              <th className="py-2.5 px-3 font-semibold">Class</th>
                              <th className="py-2.5 px-3 font-semibold">Subject</th>
                              <th className="py-2.5 px-3 font-semibold min-w-[130px]">{term} Progress</th>
                              <th className="py-2.5 pl-3 pr-5 font-semibold text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {myAssignments.map((assignment) => {
                              const slotStudents = allSchoolStudents.filter(
                                (s) =>
                                  s.track === assignment.track &&
                                  s.gradeLevel === assignment.gradeLevel &&
                                  s.className === assignment.className
                              );
                              const publishedCount = db.marks.filter(
                                (m) =>
                                  m.schoolId === schoolId &&
                                  m.academicYear === academicYear &&
                                  m.term === term &&
                                  m.subject === assignment.subject &&
                                  slotStudents.some((s) => s.id === m.studentId)
                              ).length;
                              const pct =
                                slotStudents.length > 0
                                  ? Math.round((publishedCount / slotStudents.length) * 100)
                                  : 0;
                              return (
                                <tr
                                  key={assignment.id}
                                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                                >
                                  <td className="py-3 pl-5 pr-3 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                                    {assignment.gradeLevel}
                                    <span className="block text-[10px] font-medium text-slate-500 capitalize">
                                      {assignment.track}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                                    {assignment.className}
                                  </td>
                                  <td className="py-3 px-3">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenAllocation(assignment, 'gradebook', 'batch')}
                                      className="font-semibold text-blue-700 dark:text-blue-400 hover:underline text-left"
                                    >
                                      {assignment.subject}
                                    </button>
                                  </td>
                                  <td className="py-3 px-3">
                                    <ProgressRow
                                      label={`${publishedCount}/${slotStudents.length}`}
                                      countText={`${pct}%`}
                                      percent={pct}
                                      barClassName={
                                        pct >= 100
                                          ? 'bg-emerald-600 dark:bg-emerald-500'
                                          : 'bg-blue-600 dark:bg-blue-500'
                                      }
                                    />
                                  </td>
                                  <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenAllocation(assignment, 'gradebook', 'batch')}
                                      className="min-h-[32px] px-3 rounded-lg bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                    >
                                      Open
                                      <ArrowRight className="w-3 h-3" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </SectionCard>
                </div>

                <div className="lg:col-span-4">
                  <SectionCard title="Quick Shortcuts" subtitle="Jump straight into daily recording tools">
                    <div className="space-y-2.5">
                      {[
                        {
                          label: 'Mark Entry Portal',
                          desc: 'Test 1, Test 2, Exam & Full Sheet',
                          icon: ClipboardEdit,
                          color: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300',
                          action: () => {
                            setEntryMode('batch');
                            setFiltersExpanded(true);
                            setActiveTab('gradebook');
                          },
                        },
                        {
                          label: 'Progress Sheet Reports',
                          desc: 'Printable class broadsheets & CSV',
                          icon: FileSpreadsheet,
                          color: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
                          action: () => setActiveTab('progress'),
                        },
                        {
                          label: 'Performance Analysis',
                          desc: 'Mean scores, bands & remedial list',
                          icon: BarChart3,
                          color: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
                          action: () => setActiveTab('analytics'),
                        },
                        {
                          label: 'Bulk CSV Upload',
                          desc: 'Import scores from spreadsheet',
                          icon: Upload,
                          color: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
                          action: () => {
                            setEntryMode('csv');
                            setFiltersApplied(true);
                            setActiveTab('gradebook');
                          },
                        },
                      ].map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          disabled={myAssignments.length === 0}
                          onClick={item.action}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 hover:bg-slate-100/80 dark:hover:bg-slate-800 disabled:opacity-50 p-3 flex items-center gap-3 text-left transition-colors"
                        >
                          <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${item.color}`}>
                            <item.icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {item.label}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {item.desc}
                            </p>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </SectionCard>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Lockout for unassigned teacher on working tabs */}
        {activeTab !== 'overview' && myAssignments.length === 0 && (
          <SectionCard
            title="Workspace Locked"
            subtitle="No classes or subjects have been assigned to your account."
          >
            <EmptyState
              icon={Layers}
              title="No teaching assignments found"
              description="Your Headteacher or School IT Officer must assign your exact classes and subjects before you can enter marks, print progress sheets, or analyze scores."
            />
          </SectionCard>
        )}

        {/* ======================== TAB 2: MARK ENTRY PORTAL ======================== */}
        {activeTab === 'gradebook' && activeAssignment && (
          <div className="space-y-5">
            {/* Collapsible Assessment Filters Card (matching Screenshots 2–5) */}
            <div className="no-print rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setFiltersExpanded((v) => !v)}
                  className="flex items-center gap-3 text-left min-w-0"
                >
                  <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                    <Filter className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      Assessment Filters
                    </p>
                    <p className="text-xs font-semibold text-blue-700 dark:text-blue-400 truncate">
                      {activeAssignment.gradeLevel} · Class {activeAssignment.className} · {activeAssignment.subject} · {term} · {activeMeta.label}
                    </p>
                  </div>
                </button>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!filtersExpanded && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="min-h-[34px] px-3 rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset All
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setFiltersExpanded((v) => !v)}
                    className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    {filtersExpanded ? 'Collapse' : 'Expand'}
                    {filtersExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {filtersExpanded && (
                <div className="px-5 pb-5 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
                    <label className="block font-bold uppercase tracking-wider text-[11px] text-slate-500 dark:text-slate-400">
                      Academic Year
                      <select
                        value={academicYear}
                        onChange={(e) => setAcademicYear(e.target.value)}
                        className="mt-1.5 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-white normal-case tracking-normal"
                      >
                        {availableYears.map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block font-bold uppercase tracking-wider text-[11px] text-slate-500 dark:text-slate-400">
                      Term
                      <select
                        value={term}
                        onChange={(e) => setTerm(e.target.value as 'Term 1' | 'Term 2' | 'Term 3')}
                        className="mt-1.5 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-white normal-case tracking-normal"
                      >
                        <option value="Term 1">Term 1</option>
                        <option value="Term 2">Term 2</option>
                        <option value="Term 3">Term 3</option>
                      </select>
                    </label>

                    <label className="block font-bold uppercase tracking-wider text-[11px] text-slate-500 dark:text-slate-400">
                      Grade Level
                      <select
                        value={effectiveGrade}
                        onChange={(e) => {
                          setSelectedGrade(e.target.value);
                          setSelectedClassName('');
                          setSelectedSubject('');
                        }}
                        className="mt-1.5 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-white normal-case tracking-normal"
                      >
                        {assignedGrades.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block font-bold uppercase tracking-wider text-[11px] text-slate-500 dark:text-slate-400">
                      Class Stream
                      <select
                        value={effectiveClassName}
                        onChange={(e) => {
                          setSelectedClassName(e.target.value);
                          setSelectedSubject('');
                        }}
                        className="mt-1.5 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-white normal-case tracking-normal"
                      >
                        {assignedClassesForGrade.map((cls) => (
                          <option key={cls} value={cls}>
                            {cls}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block font-bold uppercase tracking-wider text-[11px] text-slate-500 dark:text-slate-400">
                      Subject
                      <select
                        value={effectiveSubject}
                        onChange={(e) => setSelectedSubject(e.target.value)}
                        className="mt-1.5 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-white normal-case tracking-normal"
                      >
                        {assignedSubjectsForClass.map((subj) => (
                          <option key={subj} value={subj}>
                            {subj}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block font-bold uppercase tracking-wider text-[11px] text-slate-500 dark:text-slate-400">
                      Assessment Type
                      <select
                        value={assessmentType}
                        onChange={(e) => setAssessmentType(e.target.value as AssessmentType)}
                        className="mt-1.5 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-white normal-case tracking-normal"
                      >
                        <option value="ca1">Test 1 (CA 1)</option>
                        <option value="ca2">Test 2 (CA 2)</option>
                        <option value="examScore">End of Term Test (Exam)</option>
                        <option value="full">Full Sheet (Test 1 + Test 2 + Exam)</option>
                      </select>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {track === 'primary'
                        ? 'Primary Weighting: Test 1 (20%) + Test 2 (20%) + Exam (60%)'
                        : 'Secondary ECZ Weighting: Test 1 (15%) + Test 2 (15%) + Exam (70%)'}
                      {' · '}Only your assigned classes and subjects are listed.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300"
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFiltersApplied(true);
                          setFiltersExpanded(false);
                        }}
                        className="min-h-[38px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Search className="w-3.5 h-3.5" />
                        Load Mark Sheet
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Mark Entry Action Bar + Active Mode */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              {/* Top Toolbar (matching Screenshots 4 & 5, cleaned into crisp single alignment) */}
              <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        Mark Entry
                      </h2>
                      <span className="px-2.5 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 text-[11px] font-bold font-mono-num">
                        Pending: {gradebookStats.pendingCount}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold font-mono-num">
                        Saved: {gradebookStats.savedCount}
                      </span>
                      {gradebookStats.dirtyCount > 0 && (
                        <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-900 text-blue-700 dark:text-blue-300 text-[11px] font-bold font-mono-num">
                          Unsaved: {gradebookStats.dirtyCount}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {assessmentType === 'full'
                        ? 'Enter Test 1, Test 2, and Exam together. Press Enter to move down, Tab across.'
                        : `Recording ${activeMeta.label}. Saves immediately as draft and publishes final ECZ grade once all 3 assessments exist.`}
                    </p>
                  </div>

                  {/* Mode Switcher */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-1 bg-slate-50 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setEntryMode('batch');
                          setFiltersApplied(true);
                        }}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                          entryMode === 'batch'
                            ? 'bg-blue-700 text-white'
                            : 'text-slate-700 dark:text-slate-300 hover:text-slate-900'
                        }`}
                      >
                        <Layers className="w-3.5 h-3.5" />
                        Batch Entry
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEntryMode('individual');
                          setFiltersApplied(true);
                        }}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                          entryMode === 'individual'
                            ? 'bg-blue-700 text-white'
                            : 'text-slate-700 dark:text-slate-300 hover:text-slate-900'
                        }`}
                      >
                        <UserRound className="w-3.5 h-3.5" />
                        Individual
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEntryMode('csv');
                          setFiltersApplied(true);
                        }}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                          entryMode === 'csv'
                            ? 'bg-blue-700 text-white'
                            : 'text-slate-700 dark:text-slate-300 hover:text-slate-900'
                        }`}
                      >
                        <Upload className="w-3.5 h-3.5" />
                        CSV Import
                      </button>
                    </div>

                    {entryMode === 'batch' && (
                      <button
                        type="button"
                        disabled={gradebookStats.invalidCount > 0}
                        onClick={handleSaveBatch}
                        className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Save className="w-4 h-4" />
                        {gradebookStats.dirtyCount > 0
                          ? `Save Batch (${gradebookStats.dirtyCount})`
                          : 'Save Batch'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Secondary Control Row (Pending/Saved filter, search, offline toggle, reset) */}
                {entryMode === 'batch' && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800 text-xs">
                        {([
                          { id: 'all', label: `All (${evaluatedRows.length})`, icon: null },
                          { id: 'pending', label: `Pending (${gradebookStats.pendingCount})`, icon: Clock3 },
                          { id: 'saved', label: `Saved (${gradebookStats.savedCount})`, icon: CheckCircle2 },
                        ] as const).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setStatusFilter(tab.id)}
                            className={`px-2.5 py-1.5 rounded-md font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                              statusFilter === tab.id
                                ? tab.id === 'pending'
                                  ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300'
                                  : tab.id === 'saved'
                                  ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                                  : 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {tab.icon && <tab.icon className="w-3 h-3" />}
                            {tab.label}
                          </button>
                        ))}
                      </div>

                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={studentSearch}
                          onChange={(e) => setStudentSearch(e.target.value)}
                          placeholder="Search name or ID..."
                          aria-label="Filter learners in mark entry"
                          className="min-h-[34px] pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={offlineQueueMode}
                          onChange={(e) => setOfflineQueueMode(e.target.checked)}
                          className="w-3.5 h-3.5 accent-amber-600"
                        />
                        <WifiOff className="w-3.5 h-3.5 text-amber-600" />
                        Queue Offline
                      </label>

                      <button
                        type="button"
                        onClick={() => setConfirmResetOpen(true)}
                        className="min-h-[34px] px-3 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reset Marks
                      </button>
                    </div>
                  </div>
                )}

                {/* Grading Scale Reference (Full Sheet mode) */}
                {entryMode === 'batch' && assessmentType === 'full' && (
                  <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/25 px-3.5 py-2.5 text-[11px] flex flex-wrap items-center gap-x-4 gap-y-1">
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
                )}
              </div>

              {/* ---------------- MODE A: BATCH ENTRY ---------------- */}
              {entryMode === 'batch' && (
                !filtersApplied && filtersExpanded ? (
                  <div className="p-10 text-center space-y-2">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      Ready to record {activeMeta.label} for {activeAssignment.gradeLevel} {activeAssignment.className}
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Confirm the filters above and click <strong>Load Mark Sheet</strong> (or jump straight in below).
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setFiltersApplied(true);
                        setFiltersExpanded(false);
                      }}
                      className="mt-2 min-h-[38px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      Start Batch Entry
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : classStudents.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No learners enrolled in {activeAssignment.gradeLevel} {activeAssignment.className} yet. Enroll students from School IT Portal first.
                  </div>
                ) : visibleEvaluatedRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No learners match the current filter.
                  </div>
                ) : assessmentType !== 'full' ? (
                  /* ---------- SINGLE-ASSESSMENT CLEAN TABLE (matching Screenshot 5!) ---------- */
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <th className="py-3 pl-5 pr-3 font-semibold">ID Number</th>
                          <th className="py-3 px-3 font-semibold">Student Name</th>
                          <th className="py-3 px-3 font-semibold text-center">Score Entry ({activeMeta.shortLabel})</th>
                          <th className="py-3 px-3 font-semibold text-center">Mark Absent</th>
                          <th className="py-3 px-3 font-semibold text-center">Other Assessments</th>
                          <th className="py-3 pl-3 pr-5 font-semibold text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {visibleEvaluatedRows.map((item, rowIdx) => {
                          const isAbs =
                            assessmentType === 'ca1'
                              ? item.draft.ca1Absent
                              : assessmentType === 'ca2'
                              ? item.draft.ca2Absent
                              : item.draft.examAbsent;
                          const val = item.draft[assessmentType];
                          const fieldValid =
                            assessmentType === 'ca1'
                              ? item.v1.valid
                              : assessmentType === 'ca2'
                              ? item.v2.valid
                              : item.vExam.valid;

                          return (
                            <tr
                              key={item.student.id}
                              className={
                                !fieldValid
                                  ? 'bg-red-50/60 dark:bg-red-950/20'
                                  : item.isDirtyForActive
                                  ? 'bg-blue-50/40 dark:bg-blue-950/20'
                                  : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                              }
                            >
                              <td className="py-3 pl-5 pr-3 font-mono-num text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {item.student.studentNumber}
                              </td>
                              <td className="py-3 px-3">
                                <p className="font-bold text-slate-900 dark:text-slate-100">
                                  {item.student.fullName}
                                </p>
                                {!fieldValid && item.errorMessage && (
                                  <p className="text-[10px] font-semibold text-red-600 dark:text-red-400 mt-0.5">
                                    {item.errorMessage}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 px-3 text-center">
                                <input
                                  ref={(el) => {
                                    inputRefs.current[`${item.student.id}_single`] = el;
                                  }}
                                  type="text"
                                  inputMode="numeric"
                                  disabled={isAbs}
                                  aria-label={`${item.student.fullName} ${activeMeta.label}`}
                                  value={val}
                                  placeholder="—"
                                  onKeyDown={(e) => handleScoreKeyDown(e, rowIdx, 'single')}
                                  onChange={(e) =>
                                    updateRowDraft(item.student.id, {
                                      [assessmentType]: e.target.value,
                                    })
                                  }
                                  className={`w-24 min-h-[40px] px-2 text-center rounded-xl border font-mono-num text-sm font-bold disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                                    !fieldValid
                                      ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white'
                                  }`}
                                />
                              </td>
                              <td className="py-3 px-3 text-center">
                                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-300">
                                  <input
                                    type="checkbox"
                                    checked={isAbs}
                                    onChange={(e) =>
                                      handleToggleAbsent(item.student.id, assessmentType, e.target.checked)
                                    }
                                    className="w-4 h-4 accent-amber-600 rounded"
                                  />
                                  <span className="text-[11px] font-medium">Absent</span>
                                </label>
                              </td>
                              <td className="py-3 px-3 text-center font-mono-num text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                T1: <strong className="text-slate-700 dark:text-slate-200">{item.draft.ca1Absent ? 'ABS' : item.draft.ca1 || '—'}</strong>
                                {' · '}
                                T2: <strong className="text-slate-700 dark:text-slate-200">{item.draft.ca2Absent ? 'ABS' : item.draft.ca2 || '—'}</strong>
                                {' · '}
                                EX: <strong className="text-slate-700 dark:text-slate-200">{item.draft.examAbsent ? 'ABS' : item.draft.examScore || '—'}</strong>
                              </td>
                              <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                                {item.isDirtyForActive ? (
                                  <span className="text-[11px] font-bold text-blue-700 dark:text-blue-400">
                                    Unsaved
                                  </span>
                                ) : isAbs ? (
                                  <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                                    Absent
                                  </span>
                                ) : item.computed && item.isPublished ? (
                                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                    Published · {item.computed.finalScore}%
                                  </span>
                                ) : item.isSavedForActive ? (
                                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                    Saved (Draft)
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-medium text-slate-400">
                                    Pending
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  /* ---------- FULL SHEET MODE (All 3 + Final + Pos + Grade + Remarks) ---------- */
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <th className="py-3 pl-5 pr-3 font-semibold">Learner</th>
                          <th className="py-3 px-2 font-semibold text-center">Test 1</th>
                          <th className="py-3 px-2 font-semibold text-center">Test 2</th>
                          <th className="py-3 px-2 font-semibold text-center">Exam</th>
                          <th className="py-3 px-2.5 font-semibold text-right">Final</th>
                          <th className="py-3 px-2 font-semibold text-center">Pos</th>
                          <th className="py-3 px-2.5 font-semibold">Grade</th>
                          <th className="py-3 pl-2.5 pr-5 font-semibold">Preset & Custom Remark</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {visibleEvaluatedRows.map((ev, rowIdx) => {
                          const rank = classRanks.get(ev.student.id);
                          const isFail = ev.computed !== null && !ev.computed.passed;
                          const presetOptions = getPresetRemarksForScore(
                            ev.computed?.finalScore ?? null,
                            activeScale.curriculum
                          );
                          return (
                            <tr
                              key={ev.student.id}
                              className={
                                ev.hasErrorForActive
                                  ? 'bg-red-50/50 dark:bg-red-950/20'
                                  : ev.isDirtyForActive
                                  ? 'bg-blue-50/40 dark:bg-blue-950/20'
                                  : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/30'
                              }
                            >
                              <td className="py-2.5 pl-5 pr-3">
                                <p className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                  {ev.student.fullName}
                                  {ev.isDirtyForActive && (
                                    <span className="ml-1.5 text-[10px] font-bold text-blue-700 dark:text-blue-400">
                                      • Unsaved
                                    </span>
                                  )}
                                </p>
                                <p className="text-[11px] font-mono-num text-slate-500">
                                  {ev.student.studentNumber}
                                </p>
                                {ev.errorMessage && (
                                  <p className="text-[10px] font-semibold text-red-600 dark:text-red-400 mt-0.5">
                                    {ev.errorMessage}
                                  </p>
                                )}
                              </td>
                              {(['ca1', 'ca2', 'examScore'] as const).map((field) => {
                                const valid =
                                  field === 'ca1'
                                    ? ev.v1.valid
                                    : field === 'ca2'
                                    ? ev.v2.valid
                                    : ev.vExam.valid;
                                const isAbs =
                                  field === 'ca1'
                                    ? ev.draft.ca1Absent
                                    : field === 'ca2'
                                    ? ev.draft.ca2Absent
                                    : ev.draft.examAbsent;
                                return (
                                  <td key={field} className="py-2.5 px-2 text-center">
                                    <input
                                      ref={(el) => {
                                        inputRefs.current[`${ev.student.id}_${field}`] = el;
                                      }}
                                      type="text"
                                      inputMode="numeric"
                                      disabled={isAbs}
                                      aria-label={`${ev.student.fullName} ${getAssessmentMeta(field).label}`}
                                      value={ev.draft[field]}
                                      placeholder="—"
                                      onKeyDown={(e) => handleScoreKeyDown(e, rowIdx, field)}
                                      onChange={(e) =>
                                        updateRowDraft(ev.student.id, { [field]: e.target.value })
                                      }
                                      className={`w-16 min-h-[36px] px-2 text-center rounded-lg border font-mono-num font-semibold disabled:opacity-50 ${
                                        !valid
                                          ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-700'
                                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'
                                      }`}
                                    />
                                  </td>
                                );
                              })}
                              <td
                                className={`py-2.5 px-2.5 text-right font-mono-num font-bold ${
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
                              <td className="py-2.5 px-2.5 font-semibold whitespace-nowrap">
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
                                  <span className="text-slate-400 font-normal">Pending</span>
                                )}
                              </td>
                              <td className="py-2.5 pl-2.5 pr-5 min-w-[260px]">
                                <div className="flex flex-col sm:flex-row gap-1.5">
                                  <select
                                    aria-label={`${ev.student.fullName} preset remark`}
                                    value=""
                                    onChange={(e) => {
                                      if (e.target.value) {
                                        updateRowDraft(ev.student.id, {
                                          teacherRemark: e.target.value,
                                        });
                                      }
                                    }}
                                    className="sm:w-36 min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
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
                                      inputRefs.current[`${ev.student.id}_teacherRemark`] = el;
                                    }}
                                    type="text"
                                    value={ev.draft.teacherRemark}
                                    placeholder={
                                      ev.computed ? ev.computed.remark : 'Optional remark'
                                    }
                                    onKeyDown={(e) =>
                                      handleScoreKeyDown(e, rowIdx, 'teacherRemark')
                                    }
                                    onChange={(e) =>
                                      updateRowDraft(ev.student.id, {
                                        teacherRemark: e.target.value,
                                      })
                                    }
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
                )
              )}

              {/* ---------------- MODE B: INDIVIDUAL STUDENT ---------------- */}
              {entryMode === 'individual' && (
                <TeacherIndividualEntry
                  assessmentType={assessmentType}
                  track={track}
                  curriculum={activeScale.curriculum}
                  rows={individualRows}
                  selectedStudentId={selectedStudentId || classStudents[0]?.id || ''}
                  onSelectStudent={setSelectedStudentId}
                  onUpdateDraft={updateRowDraft}
                  onSaveSingle={handleSaveSingleStudent}
                  statusFilter={statusFilter}
                  onStatusFilterChange={setStatusFilter}
                />
              )}

              {/* ---------------- MODE C: BULK CSV IMPORT ---------------- */}
              {entryMode === 'csv' && (
                <div className="p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Bulk CSV Scores Import ({activeAssignment.gradeLevel} {activeAssignment.className} · {activeAssignment.subject})
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Paste or upload CSV rows with columns <code className="font-mono-num">student_number,ca1,ca2,exam_score</code>. Scores must be between 0 and 100.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadClassCsvTemplate}
                      disabled={classStudents.length === 0}
                      className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Class Template
                    </button>
                  </div>

                  <textarea
                    rows={7}
                    value={bulkCsv}
                    onChange={(e) => setBulkCsv(e.target.value)}
                    placeholder="student_number,ca1,ca2,exam_score"
                    className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num text-xs"
                  />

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
                      <div className="space-y-1 pt-1.5 border-t border-slate-200 dark:border-slate-700">
                        {parsedBulkPreview
                          .filter((r) => r.error)
                          .slice(0, 5)
                          .map((r) => (
                            <p
                              key={r.lineNumber}
                              className="text-[11px] text-red-600 dark:text-red-400 flex items-center gap-1.5"
                            >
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
                    className="min-h-[42px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Upload className="w-4 h-4" />
                    Compute Grades & Import Valid Rows
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ======================== TAB 3: PROGRESS SHEETS ======================== */}
        {activeTab === 'progress' && activeAssignment && (
          <div className="space-y-5">
            <div className="no-print rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-600 dark:text-slate-300">
                  Allocation
                  <select
                    value={activeAssignment.id}
                    onChange={(e) => {
                      const next = myAssignments.find((a) => a.id === e.target.value);
                      if (next) {
                        setSelectedGrade(next.gradeLevel);
                        setSelectedClassName(next.className);
                        setSelectedSubject(next.subject);
                      }
                    }}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold text-slate-900 dark:text-white"
                  >
                    {myAssignments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.gradeLevel} {a.className} — {a.subject}
                      </option>
                    ))}
                  </select>
                </label>

                <select
                  aria-label="Progress sheet year"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                >
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Progress sheet term"
                  value={term}
                  onChange={(e) => setTerm(e.target.value as 'Term 1' | 'Term 2' | 'Term 3')}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                >
                  <option value="Term 1">Term 1</option>
                  <option value="Term 2">Term 2</option>
                  <option value="Term 3">Term 3</option>
                </select>
              </div>
            </div>

            <TeacherProgressSheet
              school={school}
              teacherName={currentUser?.fullName ?? 'Teacher'}
              assignment={activeAssignment}
              academicYear={academicYear}
              term={term}
              scaleTitle={activeScale.title}
              curriculum={activeScale.curriculum}
              rows={progressRows}
              onEditStudent={(stuId) => {
                setSelectedStudentId(stuId);
                setEntryMode('individual');
                setFiltersApplied(true);
                setActiveTab('gradebook');
              }}
            />
          </div>
        )}

        {/* ======================== TAB 4: PERFORMANCE ANALYSIS ======================== */}
        {activeTab === 'analytics' && activeAssignment && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-600 dark:text-slate-300">
                  Allocation
                  <select
                    value={activeAssignment.id}
                    onChange={(e) => {
                      const next = myAssignments.find((a) => a.id === e.target.value);
                      if (next) {
                        setSelectedGrade(next.gradeLevel);
                        setSelectedClassName(next.className);
                        setSelectedSubject(next.subject);
                      }
                    }}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold text-slate-900 dark:text-white"
                  >
                    {myAssignments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.gradeLevel} {a.className} — {a.subject}
                      </option>
                    ))}
                  </select>
                </label>

                <select
                  aria-label="Analytics term"
                  value={term}
                  onChange={(e) => setTerm(e.target.value as 'Term 1' | 'Term 2' | 'Term 3')}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                >
                  <option value="Term 1">Term 1</option>
                  <option value="Term 2">Term 2</option>
                  <option value="Term 3">Term 3</option>
                </select>
              </div>
              <span className="text-slate-500 font-medium">
                {activeScale.title}
              </span>
            </div>

            {/* Assessment Mean Comparison */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <StatTile
                label="Test 1 Average"
                value={gradebookStats.t1Mean !== null ? `${gradebookStats.t1Mean}%` : '—'}
                icon={ClipboardEdit}
                caption="Continuous Assessment 1"
              />
              <StatTile
                label="Test 2 Average"
                value={gradebookStats.t2Mean !== null ? `${gradebookStats.t2Mean}%` : '—'}
                icon={ClipboardEdit}
                caption="Continuous Assessment 2"
              />
              <StatTile
                label="Exam Average"
                value={gradebookStats.examMean !== null ? `${gradebookStats.examMean}%` : '—'}
                icon={BookOpenCheck}
                caption="End of Term Test"
              />
              <StatTile
                label="Final Mean / Pass Rate"
                value={gradebookStats.meanScore !== null ? `${gradebookStats.meanScore}%` : '—'}
                icon={BarChart3}
                tone={gradebookStats.passRate !== null && gradebookStats.passRate >= 70 ? 'success' : 'primary'}
                caption={
                  gradebookStats.passRate !== null
                    ? `${gradebookStats.passRate}% pass rate · ${gradebookStats.completeCount} published`
                    : 'Awaiting all 3 assessments'
                }
              />
            </div>

            {/* Grade Band Distribution */}
            <SectionCard
              title={`Grade Distribution · ${activeAssignment.subject}`}
              subtitle={`${activeAssignment.gradeLevel} ${activeAssignment.className} · ${term} ${academicYear}`}
            >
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
                      <span className="font-bold text-slate-900 dark:text-white">
                        Grade {b.gradeCode}
                      </span>
                      <span className="text-[11px] text-slate-500">{b.range}</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                      {b.description}
                    </p>
                    <p className="text-lg font-extrabold font-mono-num text-blue-700 dark:text-blue-400 mt-1">
                      {b.count}
                    </p>
                  </div>
                ))}
              </div>
            </SectionCard>

            {/* Learner Ranking Chart */}
            <SectionCard
              title="Learner Final Score Ranking"
              subtitle="Based on learners with all 3 assessments recorded"
            >
              {classAnalytics.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  No finalized grades yet for {activeSubject} ({term}). Enter Test 1, Test 2, and End of Term Test in Mark Entry Portal to view the ranking chart.
                </p>
              ) : (
                <HorizontalBarChart data={classAnalytics} />
              )}
            </SectionCard>

            {/* Remedial Intervention Table */}
            {remedialStudents.length > 0 && (
              <SectionCard
                title={`Learners Needing Remedial Support (${remedialStudents.length})`}
                subtitle="Final weighted score below 40%"
              >
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {remedialStudents.map((item) => (
                    <div
                      key={item.student.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-bold text-slate-900 dark:text-white">
                          {item.student.fullName}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono-num">
                          {item.student.studentNumber} · Final: {item.computed!.finalScore}% (Grade {item.computed!.gradeCode})
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenAllocation(activeAssignment, 'gradebook', 'individual', item.student.id)}
                        className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold"
                      >
                        Review Marks
                      </button>
                    </div>
                  ))}
                </div>
              </SectionCard>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset Term Marks?"
        description={`This will permanently clear all saved ${activeAssignment?.subject ?? ''} marks and local drafts for ${activeAssignment?.gradeLevel ?? ''} ${activeAssignment?.className ?? ''} in ${term} (${academicYear}).`}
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
