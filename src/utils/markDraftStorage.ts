/**
 * Local persistence for in-progress per-assessment mark entries (Test 1, Test 2, End of Term Exam)
 * before all 3 components are finalized and published to `db.marks` / Firestore.
 *
 * Strictly preserves blank vs 0 vs absent semantics:
 * - `null` / `undefined` means "not yet entered" (Pending)
 * - `0` with `absent: true` means "learner was absent for that assessment"
 * - `0`–`100` with `absent: false` means "real entered score"
 */

export type AssessmentType = 'ca1' | 'ca2' | 'examScore' | 'full';

export interface AssessmentDraftRecord {
  ca1?: number | null;
  ca2?: number | null;
  examScore?: number | null;
  ca1Absent?: boolean;
  ca2Absent?: boolean;
  examAbsent?: boolean;
  teacherRemark?: string;
  updatedAt: string;
}

const DRAFTS_STORAGE_KEY = 'edulincore_teacher_assessment_drafts_v1';

export type AssessmentDraftMap = Record<string, AssessmentDraftRecord>;

export function buildDraftSlotKey(
  schoolId: number,
  academicYear: string,
  term: string,
  subject: string,
  studentId: string
): string {
  return `${schoolId}::${academicYear.trim()}::${term}::${subject.trim().toLowerCase()}::${studentId}`;
}

export function loadAssessmentDrafts(): AssessmentDraftMap {
  try {
    const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return parsed as AssessmentDraftMap;
  } catch {
    return {};
  }
}

export function saveAssessmentDrafts(map: AssessmentDraftMap): void {
  try {
    localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function isAbsentRemark(remark: string | undefined, assessmentLabel: string): boolean {
  if (!remark) return false;
  return remark.toLowerCase().includes(`absent for ${assessmentLabel.toLowerCase()}`);
}

export function getAssessmentMeta(type: AssessmentType): {
  label: string;
  shortLabel: string;
  weightLabel: string;
} {
  switch (type) {
    case 'ca1':
      return { label: 'Test 1', shortLabel: 'T1', weightLabel: 'Continuous Assessment 1' };
    case 'ca2':
      return { label: 'Test 2', shortLabel: 'T2', weightLabel: 'Continuous Assessment 2' };
    case 'examScore':
      return { label: 'End of Term Test', shortLabel: 'Exam', weightLabel: 'Summative Exam' };
    case 'full':
    default:
      return {
        label: 'Full Term Sheet',
        shortLabel: 'All 3',
        weightLabel: 'Test 1 + Test 2 + End of Term Test',
      };
  }
}
