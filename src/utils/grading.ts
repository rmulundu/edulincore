import type { EducationTrack, GradeMark, StudentRecord } from '../types';

export type CurriculumFramework = 'cbc' | 'obc';

export interface GradingScaleBand {
  range: string;
  gradeCode: string;
  description: string;
  passed: boolean;
}

export const CBC_SECONDARY_SCALE: GradingScaleBand[] = [
  { range: '70–100%', gradeCode: '1', description: 'Outstanding', passed: true },
  { range: '60–69%', gradeCode: '2', description: 'Advanced', passed: true },
  { range: '50–59%', gradeCode: '3', description: 'Basic', passed: true },
  { range: '40–49%', gradeCode: '4', description: 'Satisfactory', passed: true },
  { range: '0–39%', gradeCode: '5', description: 'Unsatisfactory', passed: false },
];

export const OBC_SECONDARY_SCALE: GradingScaleBand[] = [
  { range: '75–100%', gradeCode: '1', description: 'Distinction', passed: true },
  { range: '70–74%', gradeCode: '2', description: 'Distinction', passed: true },
  { range: '65–69%', gradeCode: '3', description: 'Merit', passed: true },
  { range: '60–64%', gradeCode: '4', description: 'Merit', passed: true },
  { range: '55–59%', gradeCode: '5', description: 'Credit', passed: true },
  { range: '50–54%', gradeCode: '6', description: 'Credit', passed: true },
  { range: '45–49%', gradeCode: '7', description: 'Satisfactory (Pass)', passed: true },
  { range: '40–44%', gradeCode: '8', description: 'Satisfactory (Pass)', passed: true },
  { range: '0–39%', gradeCode: '9', description: 'Unsatisfactory (Fail)', passed: false },
];

export const PRIMARY_SCALE: GradingScaleBand[] = [
  { range: '75–100%', gradeCode: '1', description: 'Distinction', passed: true },
  { range: '60–74%', gradeCode: '2', description: 'Merit', passed: true },
  { range: '50–59%', gradeCode: '3', description: 'Credit', passed: true },
  { range: '40–49%', gradeCode: '4', description: 'Pass', passed: true },
  { range: '0–39%', gradeCode: 'F', description: 'Unsatisfactory', passed: false },
];

export function inferCurriculumFramework(
  track: EducationTrack,
  gradeLevel?: string | null
): CurriculumFramework {
  const normalized = (gradeLevel ?? '').trim().toLowerCase();
  if (normalized) {
    if (/\bform\s*[1-6]\b|\bf[1-6]\b/i.test(normalized)) {
      return 'cbc';
    }
    if (/\bgrade\s*(10|11|12|8|9|7)\b/i.test(normalized)) {
      return 'obc';
    }
    if (track === 'primary' && /\bgrade\s*[1-6]\b/i.test(normalized)) {
      return 'cbc';
    }
  }
  return 'obc';
}

export function getGradingScaleForClass(
  track: EducationTrack,
  gradeLevel?: string | null
): { curriculum: CurriculumFramework; title: string; bands: GradingScaleBand[] } {
  const curriculum = inferCurriculumFramework(track, gradeLevel);
  if (track === 'primary') {
    return {
      curriculum,
      title: curriculum === 'cbc' ? 'Primary CBC (Grades 1–6)' : 'Primary OBC (Grade 7)',
      bands: PRIMARY_SCALE,
    };
  }
  if (curriculum === 'cbc') {
    return {
      curriculum: 'cbc',
      title: 'ECZ CBC Secondary (Forms 1–6)',
      bands: CBC_SECONDARY_SCALE,
    };
  }
  return {
    curriculum: 'obc',
    title: 'ECZ OBC Secondary (Grades 10–12)',
    bands: OBC_SECONDARY_SCALE,
  };
}

export interface ComputedGradeResult {
  finalScore: number;
  gradeCode: string;
  gradeLabel: string;
  gpaPoints: number;
  remark: string;
  passed: boolean;
}

export interface ScoreValidationResult {
  valid: boolean;
  value: number | null;
  error?: string;
}

/**
 * Deterministic preset teacher remarks organized by achievement band.
 * Supports both OBC and CBC terminology with zero AI dependencies.
 */
export const PRESET_TEACHER_REMARKS: Record<
  'distinction' | 'merit' | 'credit' | 'pass' | 'fail',
  string[]
> = {
  distinction: [
    'Excellent mastery of concepts',
    'Outstanding exam performance',
    'Consistently exceptional analytical work',
    'Keep up this exemplary academic standard',
  ],
  merit: [
    'Strong steady progress',
    'Commendable subject command',
    'Above average proficiency; aim for Distinction',
    'Well-prepared and attentive in class',
  ],
  credit: [
    'Good effort; keep practicing',
    'Solid credit standard',
    'Capable of higher scores with regular revision',
    'Consistent classwork; strengthen exam technique',
  ],
  pass: [
    'Satisfactory; revise weak topics',
    'Marginal pass; deepen daily practice',
    'Minimum pass achieved; attend extra tutorials',
    'Needs stronger focus on foundational topics',
  ],
  fail: [
    'Requires remedial support',
    'Below pass mark; intervention needed',
    'Urgent revision and parent-teacher follow-up required',
    'Incomplete grasp of core concepts; remedial scheduled',
  ],
};

export const PRESET_CBC_REMARKS: Record<
  'outstanding' | 'advanced' | 'basic' | 'satisfactory' | 'unsatisfactory',
  string[]
> = {
  outstanding: [
    'Outstanding competence across all learning outcomes',
    'Applies skills independently at an exemplary level',
    'Exceptional critical thinking and practical execution',
    'Keep up this outstanding CBC standard',
  ],
  advanced: [
    'Advanced competence; consistent grasp of concepts',
    'Strong practical and analytical proficiency',
    'Capable of Outstanding level with deeper extension tasks',
    'Well-prepared and active in competence tasks',
  ],
  basic: [
    'Basic competency achieved; continue guided practice',
    'Meets core learning outcomes satisfactorily',
    'Solid foundation; strengthen application exercises',
    'Steady effort; revise key practical topics',
  ],
  satisfactory: [
    'Satisfactory baseline; target Basic competence next term',
    'Requires additional practice on core competencies',
    'Minimum competency met; attend structured revision',
    'Focus on strengthening foundational skills',
  ],
  unsatisfactory: [
    'Unsatisfactory competency; remedial intervention required',
    'Below expected outcome; individualized support scheduled',
    'Urgent revision and parent-teacher follow-up needed',
    'Incomplete grasp of basic concepts; extra coaching advised',
  ],
};

export function getPresetRemarksForScore(
  score: number | null,
  curriculum: CurriculumFramework = 'obc'
): string[] {
  if (curriculum === 'cbc') {
    if (score === null || !Number.isFinite(score)) {
      return [
        ...PRESET_CBC_REMARKS.outstanding,
        ...PRESET_CBC_REMARKS.advanced,
        ...PRESET_CBC_REMARKS.basic,
        ...PRESET_CBC_REMARKS.satisfactory,
        ...PRESET_CBC_REMARKS.unsatisfactory,
      ];
    }
    if (score >= 70) return PRESET_CBC_REMARKS.outstanding;
    if (score >= 60) return PRESET_CBC_REMARKS.advanced;
    if (score >= 50) return PRESET_CBC_REMARKS.basic;
    if (score >= 40) return PRESET_CBC_REMARKS.satisfactory;
    return PRESET_CBC_REMARKS.unsatisfactory;
  }

  if (score === null || !Number.isFinite(score)) {
    return [
      ...PRESET_TEACHER_REMARKS.distinction,
      ...PRESET_TEACHER_REMARKS.merit,
      ...PRESET_TEACHER_REMARKS.credit,
      ...PRESET_TEACHER_REMARKS.pass,
      ...PRESET_TEACHER_REMARKS.fail,
    ];
  }
  if (score >= 75) return PRESET_TEACHER_REMARKS.distinction;
  if (score >= 60) return PRESET_TEACHER_REMARKS.merit;
  if (score >= 50) return PRESET_TEACHER_REMARKS.credit;
  if (score >= 40) return PRESET_TEACHER_REMARKS.pass;
  return PRESET_TEACHER_REMARKS.fail;
}

/**
 * Validates raw score input without coercing blank fields to 0 or hiding invalid input.
 * - Blank / null / undefined => { valid: true, value: null }
 * - Actual 0 / '0' => { valid: true, value: 0 }
 * - Rejects negative numbers, > maxScore, NaN, Infinity, or non-numeric characters
 */
export function parseValidScore(raw: string | number | null | undefined, maxScore = 100): ScoreValidationResult {
  if (raw === null || raw === undefined) {
    return { valid: true, value: null };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return { valid: false, value: null, error: 'Score must be a valid number.' };
    }
    if (raw < 0 || raw > maxScore) {
      return { valid: false, value: null, error: `Score must be between 0 and ${maxScore}.` };
    }
    return { valid: true, value: Math.round(raw) };
  }

  const trimmed = raw.trim();
  if (trimmed === '') {
    return { valid: true, value: null };
  }
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return { valid: false, value: null, error: 'Numeric characters only (0–100).' };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    return { valid: false, value: null, error: 'Invalid numeric score.' };
  }
  if (num < 0) {
    return { valid: false, value: null, error: 'Negative scores are not allowed.' };
  }
  if (num > maxScore) {
    return { valid: false, value: null, error: `Score cannot exceed ${maxScore}.` };
  }
  return { valid: true, value: Math.round(num) };
}

/**
 * Computes weighted score and official Zambian Primary / Secondary grading
 * aligned strictly with both:
 * - Competence-Based Curriculum (CBC): Primary Grades 1–6 & Secondary Forms 1–6
 *   Forms 1–6 ECZ CBC Scale: 70–100 = 1 Outstanding, 60–69 = 2 Advanced, 50–59 = 3 Basic, 40–49 = 4 Satisfactory, 0–39 = 5 Unsatisfactory
 * - Outcome-Based Curriculum (OBC, through 2028): Primary Grades 1–7 & Secondary Grades 10–12
 *   Grades 10–12 ECZ OBC Scale: 75–100 = 1 Distinction, 70–74 = 2 Distinction, 65–69 = 3 Merit, 60–64 = 4 Merit,
 *   55–59 = 5 Credit, 50–54 = 6 Credit, 45–49 = 7 Satisfactory (Pass), 40–44 = 8 Satisfactory (Pass), 0–39 = 9 Unsatisfactory (Fail)
 */
export function computeSubjectGrade(
  track: EducationTrack,
  ca1Raw: number,
  ca2Raw: number,
  examRaw: number,
  gradeLevel?: string | null
): ComputedGradeResult {
  const ca1 = clampScore(ca1Raw);
  const ca2 = clampScore(ca2Raw);
  const exam = clampScore(examRaw);
  const curriculum = inferCurriculumFramework(track, gradeLevel);

  if (track === 'primary') {
    const finalScore = Math.round(ca1 * 0.2 + ca2 * 0.2 + exam * 0.6);
    if (finalScore >= 75) {
      return { finalScore, gradeCode: '1', gradeLabel: 'Distinction', gpaPoints: 4.0, remark: 'Excellent mastery of concepts', passed: true };
    }
    if (finalScore >= 60) {
      return { finalScore, gradeCode: '2', gradeLabel: 'Merit', gpaPoints: 3.3, remark: 'Strong steady progress', passed: true };
    }
    if (finalScore >= 50) {
      return { finalScore, gradeCode: '3', gradeLabel: 'Credit', gpaPoints: 2.7, remark: 'Good effort; keep practicing', passed: true };
    }
    if (finalScore >= 40) {
      return { finalScore, gradeCode: '4', gradeLabel: 'Pass', gpaPoints: 2.0, remark: 'Satisfactory; revise weak topics', passed: true };
    }
    return { finalScore, gradeCode: 'F', gradeLabel: 'Unsatisfactory', gpaPoints: 0.5, remark: 'Requires remedial support', passed: false };
  }

  const finalScore = Math.round(ca1 * 0.15 + ca2 * 0.15 + exam * 0.7);

  // Secondary CBC (Forms 1–6) — ECZ Competence-Based Grading System (1–5)
  if (curriculum === 'cbc') {
    if (finalScore >= 70) {
      return { finalScore, gradeCode: '1', gradeLabel: 'Outstanding', gpaPoints: 4.0, remark: 'Outstanding competence across learning outcomes', passed: true };
    }
    if (finalScore >= 60) {
      return { finalScore, gradeCode: '2', gradeLabel: 'Advanced', gpaPoints: 3.3, remark: 'Advanced competence; consistent grasp of concepts', passed: true };
    }
    if (finalScore >= 50) {
      return { finalScore, gradeCode: '3', gradeLabel: 'Basic', gpaPoints: 2.6, remark: 'Basic competency achieved; continue guided practice', passed: true };
    }
    if (finalScore >= 40) {
      return { finalScore, gradeCode: '4', gradeLabel: 'Satisfactory', gpaPoints: 2.0, remark: 'Satisfactory baseline; target Basic competence next term', passed: true };
    }
    return { finalScore, gradeCode: '5', gradeLabel: 'Unsatisfactory', gpaPoints: 0.0, remark: 'Unsatisfactory competency; remedial intervention required', passed: false };
  }

  // Secondary OBC (Grades 10–12) — ECZ 9-point Grading Scale
  if (finalScore >= 75) {
    return { finalScore, gradeCode: '1', gradeLabel: 'Distinction', gpaPoints: 4.0, remark: 'Outstanding exam performance', passed: true };
  }
  if (finalScore >= 70) {
    return { finalScore, gradeCode: '2', gradeLabel: 'Distinction', gpaPoints: 3.8, remark: 'Very strong analytical work', passed: true };
  }
  if (finalScore >= 65) {
    return { finalScore, gradeCode: '3', gradeLabel: 'Merit', gpaPoints: 3.5, remark: 'Commendable subject command', passed: true };
  }
  if (finalScore >= 60) {
    return { finalScore, gradeCode: '4', gradeLabel: 'Merit', gpaPoints: 3.1, remark: 'Above average proficiency', passed: true };
  }
  if (finalScore >= 55) {
    return { finalScore, gradeCode: '5', gradeLabel: 'Credit', gpaPoints: 2.7, remark: 'Solid credit standard', passed: true };
  }
  if (finalScore >= 50) {
    return { finalScore, gradeCode: '6', gradeLabel: 'Credit', gpaPoints: 2.3, remark: 'Consistent credit level', passed: true };
  }
  if (finalScore >= 45) {
    return { finalScore, gradeCode: '7', gradeLabel: 'Satisfactory (Pass)', gpaPoints: 1.8, remark: 'Satisfactory pass; deepen revision', passed: true };
  }
  if (finalScore >= 40) {
    return { finalScore, gradeCode: '8', gradeLabel: 'Satisfactory (Pass)', gpaPoints: 1.3, remark: 'Satisfactory minimum pass; target weak areas', passed: true };
  }
  return { finalScore, gradeCode: '9', gradeLabel: 'Unsatisfactory (Fail)', gpaPoints: 0.0, remark: 'Unsatisfactory; remedial intervention needed', passed: false };
}

export function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export interface StudentSummaryMetrics {
  averageScore: number;
  gpa: number;
  bestSixAggregate: number | null;
  division: string;
  passedCount: number;
  subjectCount: number;
  curriculum: CurriculumFramework;
}

export function computeStudentSummary(
  track: EducationTrack,
  marks: GradeMark[],
  gradeLevel?: string | null
): StudentSummaryMetrics {
  const curriculum = inferCurriculumFramework(track, gradeLevel);
  const validMarks = marks.filter(
    (m) => Number.isFinite(m.finalScore) && Number.isFinite(m.gpaPoints)
  );

  if (validMarks.length === 0) {
    return {
      averageScore: 0,
      gpa: 0,
      bestSixAggregate: null,
      division: 'No Marks Recorded',
      passedCount: 0,
      subjectCount: 0,
      curriculum,
    };
  }

  const totalScore = validMarks.reduce((sum, m) => sum + m.finalScore, 0);
  const totalGpa = validMarks.reduce((sum, m) => sum + m.gpaPoints, 0);
  const passedCount = validMarks.filter((m) => m.finalScore >= 40).length;
  const averageScore = Math.round((totalScore / validMarks.length) * 10) / 10;
  const gpa = Math.round((totalGpa / validMarks.length) * 100) / 100;

  if (track === 'primary') {
    let division = 'Division 4 (Pass)';
    if (averageScore >= 75 && passedCount === validMarks.length) division = 'Division 1 (Distinction)';
    else if (averageScore >= 60 && passedCount >= Math.ceil(validMarks.length * 0.75)) division = 'Division 2 (Merit)';
    else if (averageScore >= 50 && passedCount >= Math.ceil(validMarks.length * 0.6)) division = 'Division 3 (Credit)';
    else if (passedCount < Math.ceil(validMarks.length * 0.5)) division = 'Needs Remedial Progression';

    return {
      averageScore,
      gpa,
      bestSixAggregate: null,
      division,
      passedCount,
      subjectCount: validMarks.length,
      curriculum,
    };
  }

  const numericCodes = validMarks
    .map((m) => Number(m.gradeCode))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);

  const bestSix = numericCodes.slice(0, 6);
  const bestSixAggregate =
    bestSix.length >= 6
      ? bestSix.reduce((s, n) => s + n, 0)
      : bestSix.length > 0
      ? Math.round((bestSix.reduce((s, n) => s + n, 0) / bestSix.length) * 6)
      : null;

  // CBC Forms 1–6 Certificate of Secondary Education rules (ECZ official chart)
  if (curriculum === 'cbc') {
    const basicOrBetterCount = validMarks.filter((m) => m.finalScore >= 50).length;
    const englishMark = validMarks.find((m) => m.subject.toUpperCase().includes('ENGLISH'));
    const englishPassed = englishMark ? englishMark.finalScore >= 40 : false;

    const qualifiesConditionA = passedCount >= 6 && englishPassed && basicOrBetterCount >= 1;
    const qualifiesConditionB = passedCount >= 5 && englishPassed && basicOrBetterCount >= 2;

    let division = 'Unsatisfactory';
    if (qualifiesConditionA || qualifiesConditionB) {
      if (averageScore >= 70) division = 'Certificate of Secondary Education (Outstanding)';
      else if (averageScore >= 60) division = 'Certificate of Secondary Education (Advanced)';
      else if (averageScore >= 50) division = 'Certificate of Secondary Education (Basic)';
      else division = 'Certificate of Secondary Education (Satisfactory)';
    } else if (passedCount >= 1) {
      division =
        validMarks.length < 5
          ? 'In-Progress CBC Profile'
          : 'Statement of Competency (CBC)';
    }

    return {
      averageScore,
      gpa,
      bestSixAggregate,
      division,
      passedCount,
      subjectCount: validMarks.length,
      curriculum: 'cbc',
    };
  }

  // OBC Grades 10–12 best-6 points aggregate (ECZ 1–9 scale)
  let division = 'Statement of Results';
  if (bestSixAggregate !== null) {
    if (bestSixAggregate <= 12 && passedCount >= 6) division = 'Division I (School Certificate)';
    else if (bestSixAggregate <= 24 && passedCount >= 5) division = 'Division II (School Certificate)';
    else if (bestSixAggregate <= 36 && passedCount >= 5) division = 'Division III (School Certificate)';
    else if (passedCount >= 1) division = 'GCE Statement';
    else division = 'Unsatisfactory (Fail)';
  }

  return {
    averageScore,
    gpa,
    bestSixAggregate,
    division,
    passedCount,
    subjectCount: validMarks.length,
    curriculum: 'obc',
  };
}

/**
 * Standard competition ranking (1, 1, 3) handling ties and null/ungraded values safely.
 */
export function computeCompetitionRanks<T>(
  items: T[],
  getValue: (item: T) => number | null | undefined,
  ascending = false
): (number | null)[] {
  const indexed = items
    .map((item, idx) => {
      const val = getValue(item);
      return {
        idx,
        val: typeof val === 'number' && Number.isFinite(val) ? val : null,
      };
    });

  const valid = indexed
    .filter((x): x is { idx: number; val: number } => x.val !== null)
    .sort((a, b) => (ascending ? a.val - b.val : b.val - a.val));

  const ranks: (number | null)[] = Array(items.length).fill(null);
  let lastVal: number | null = null;
  let lastRank = 0;

  valid.forEach((entry, pos) => {
    if (lastVal !== null && entry.val === lastVal) {
      ranks[entry.idx] = lastRank;
    } else {
      lastRank = pos + 1;
      lastVal = entry.val;
      ranks[entry.idx] = lastRank;
    }
  });

  return ranks;
}

export function formatOrdinal(rank: number | null | undefined): string {
  if (rank === null || rank === undefined || !Number.isFinite(rank)) return '—';
  const mod100 = rank % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${rank}th`;
  switch (rank % 10) {
    case 1:
      return `${rank}st`;
    case 2:
      return `${rank}nd`;
    case 3:
      return `${rank}rd`;
    default:
      return `${rank}th`;
  }
}

/**
 * Computes consistent class position for a given student within their class & term.
 */
export function computeStudentClassPosition(
  student: StudentRecord | undefined,
  allStudents: StudentRecord[],
  allMarks: GradeMark[],
  term: string
): { position: number | null; totalRanked: number } {
  if (!student) return { position: null, totalRanked: 0 };

  const classmates = allStudents.filter(
    (s) =>
      s.schoolId === student.schoolId &&
      s.track === student.track &&
      s.gradeLevel === student.gradeLevel &&
      s.className === student.className
  );

  const averages = classmates.map((mate) => {
    const mateMarks = allMarks.filter((m) => m.studentId === mate.id && m.term === term);
    if (mateMarks.length === 0) return { id: mate.id, avg: null };
    return {
      id: mate.id,
      avg: computeStudentSummary(mate.track, mateMarks, mate.gradeLevel).averageScore,
    };
  });

  const ranks = computeCompetitionRanks(averages, (x) => x.avg);
  const myIndex = averages.findIndex((x) => x.id === student.id);
  const totalRanked = ranks.filter((r) => r !== null).length;

  return {
    position: myIndex >= 0 ? ranks[myIndex] : null,
    totalRanked,
  };
}
