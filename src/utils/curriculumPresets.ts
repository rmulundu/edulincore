import type {
  CurriculumType,
  EducationTrack,
  SchoolAcademicConfig,
  SchoolGradeLevelConfig,
  SchoolLevel,
  SchoolSubjectConfig,
  TeacherAssignment,
} from '../types';

export interface GradePresetGroup {
  curriculum: CurriculumType;
  track: EducationTrack;
  label: string;
  grades: string[];
}

export interface SubjectPresetGroup {
  curriculum: CurriculumType;
  track: EducationTrack;
  label: string;
  subjects: string[];
}

export const GRADE_LEVEL_PRESETS: GradePresetGroup[] = [
  {
    curriculum: 'OBC',
    track: 'primary',
    label: 'OBC Primary (Grades 1–7)',
    grades: ['GRADE 1', 'GRADE 2', 'GRADE 3', 'GRADE 4', 'GRADE 5', 'GRADE 6', 'GRADE 7'],
  },
  {
    curriculum: 'OBC',
    track: 'secondary',
    label: 'OBC Secondary (Grades 8–12)',
    grades: ['GRADE 8', 'GRADE 9', 'GRADE 10', 'GRADE 11', 'GRADE 12'],
  },
  {
    curriculum: 'CBC',
    track: 'primary',
    label: 'CBC Primary (Grades 1–6)',
    grades: ['GRADE 1', 'GRADE 2', 'GRADE 3', 'GRADE 4', 'GRADE 5', 'GRADE 6'],
  },
  {
    curriculum: 'CBC',
    track: 'secondary',
    label: 'CBC Secondary (Forms 1–6)',
    grades: ['FORM 1', 'FORM 2', 'FORM 3', 'FORM 4', 'FORM 5', 'FORM 6'],
  },
];

export const COMMON_CLASS_STREAMS: string[] = [
  'A',
  'B',
  'C',
  'D',
  'BLUE',
  'RED',
  'GREEN',
  'YELLOW',
  'WHITE',
  'EAST',
  'WEST',
  'NORTH',
  'SOUTH',
];

export const SUBJECT_PRESETS: SubjectPresetGroup[] = [
  {
    curriculum: 'OBC',
    track: 'primary',
    label: 'OBC Primary Subjects',
    subjects: [
      'ENGLISH LANGUAGE',
      'MATHEMATICS',
      'INTEGRATED SCIENCE',
      'SOCIAL STUDIES',
      'CREATIVE & TECHNOLOGY STUDIES',
      'ZAMBIAN LANGUAGES',
      'ICT',
      'RELIGIOUS EDUCATION',
    ],
  },
  {
    curriculum: 'OBC',
    track: 'secondary',
    label: 'OBC Secondary Subjects',
    subjects: [
      'ENGLISH LANGUAGE',
      'MATHEMATICS',
      'ADDITIONAL MATHEMATICS',
      'BIOLOGY',
      'CHEMISTRY',
      'PHYSICS',
      'SCIENCE',
      'CIVIC EDUCATION',
      'GEOGRAPHY',
      'HISTORY',
      'RELIGIOUS EDUCATION',
      'ICT',
      'COMPUTER STUDIES',
      'PRINCIPLES OF ACCOUNTS',
      'COMMERCE',
      'BUSINESS STUDIES',
      'AGRICULTURAL SCIENCE',
      'HOME ECONOMICS',
      'ZAMBIAN LANGUAGES',
      'ART & DESIGN',
      'PHYSICAL EDUCATION',
    ],
  },
  {
    curriculum: 'CBC',
    track: 'primary',
    label: 'CBC Primary Subjects',
    subjects: [
      'ENGLISH LANGUAGE',
      'MATHEMATICS',
      'LITERACY & LANGUAGES',
      'INTEGRATED SCIENCE',
      'SOCIAL STUDIES',
      'EXPRESSIVE ARTS',
      'TECHNOLOGY STUDIES',
      'HOME ECONOMICS & HOSPITALITY',
      'ICT',
      'PHYSICAL EDUCATION',
    ],
  },
  {
    curriculum: 'CBC',
    track: 'secondary',
    label: 'CBC Secondary Subjects (Forms 1–6)',
    subjects: [
      'ENGLISH LANGUAGE',
      'MATHEMATICS',
      'ADDITIONAL MATHEMATICS',
      'ICT',
      'COMPUTER SCIENCE',
      'BIOLOGY',
      'CHEMISTRY',
      'PHYSICS',
      'INTEGRATED SCIENCE',
      'CIVIC EDUCATION',
      'GEOGRAPHY',
      'HISTORY',
      'RELIGIOUS EDUCATION',
      'PRINCIPLES OF ACCOUNTS',
      'COMMERCE',
      'BUSINESS STUDIES',
      'AGRICULTURAL SCIENCE',
      'DESIGN & TECHNOLOGY',
      'HOSPITALITY & TOURISM',
      'FOOD & NUTRITION',
      'ZAMBIAN LANGUAGES',
      'ART & DESIGN',
      'MUSIC',
      'PHYSICAL EDUCATION',
    ],
  },
];

export function normalizeCatalogLabel(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toUpperCase();
}

export function getTracksForSchoolLevel(level?: SchoolLevel): EducationTrack[] {
  if (level === 'Primary') return ['primary'];
  if (level === 'Secondary') return ['secondary'];
  return ['primary', 'secondary'];
}

export function getGradePresetsForSchool(
  enabledCurricula: CurriculumType[],
  level?: SchoolLevel
): GradePresetGroup[] {
  const tracks = getTracksForSchoolLevel(level);
  return GRADE_LEVEL_PRESETS.filter(
    (g) => enabledCurricula.includes(g.curriculum) && tracks.includes(g.track)
  );
}

export function getSubjectPresetsForSchool(
  enabledCurricula: CurriculumType[],
  level?: SchoolLevel
): SubjectPresetGroup[] {
  const tracks = getTracksForSchoolLevel(level);
  return SUBJECT_PRESETS.filter(
    (s) => enabledCurricula.includes(s.curriculum) && tracks.includes(s.track)
  );
}

export function createEmptySchoolConfig(
  schoolId: number,
  defaultCurricula: CurriculumType[] = ['CBC']
): SchoolAcademicConfig {
  return {
    schoolId,
    enabledCurricula: defaultCurricula.length > 0 ? defaultCurricula : ['CBC'],
    gradeLevels: [],
    classes: [],
    subjects: [],
    updatedAt: new Date().toISOString(),
  };
}

export function makeGradeLevelId(curriculum: CurriculumType, track: EducationTrack, name: string): string {
  const slug = normalizeCatalogLabel(name).replace(/[^A-Z0-9]+/g, '_').toLowerCase();
  return `grd_${curriculum.toLowerCase()}_${track}_${slug}`;
}

export function makeSubjectId(curriculum: CurriculumType, track: EducationTrack, name: string): string {
  const slug = normalizeCatalogLabel(name).replace(/[^A-Z0-9]+/g, '_').toLowerCase();
  return `sbj_${curriculum.toLowerCase()}_${track}_${slug}`;
}

export function makeGradeLevelConfig(
  curriculum: CurriculumType,
  track: EducationTrack,
  rawName: string
): SchoolGradeLevelConfig {
  const name = normalizeCatalogLabel(rawName);
  return {
    id: makeGradeLevelId(curriculum, track, name),
    curriculum,
    track,
    name,
  };
}

export function makeSubjectConfig(
  curriculum: CurriculumType,
  track: EducationTrack,
  rawName: string
): SchoolSubjectConfig {
  const name = normalizeCatalogLabel(rawName);
  return {
    id: makeSubjectId(curriculum, track, name),
    curriculum,
    track,
    name,
  };
}

/**
 * Canonical slot key enforcing one teacher per (school, track, gradeLevel, className, subject).
 */
export function buildAssignmentSlotKey(slot: {
  schoolId: number;
  track: EducationTrack;
  gradeLevel: string;
  className: string;
  subject: string;
}): string {
  return [
    slot.schoolId,
    slot.track,
    normalizeCatalogLabel(slot.gradeLevel),
    normalizeCatalogLabel(slot.className),
    normalizeCatalogLabel(slot.subject),
  ].join('::');
}

export function findConflictingAssignment(
  assignments: TeacherAssignment[],
  candidate: {
    id?: string;
    teacherId: string;
    schoolId: number;
    track: EducationTrack;
    gradeLevel: string;
    className: string;
    subject: string;
  }
): TeacherAssignment | null {
  const key = buildAssignmentSlotKey(candidate);
  return (
    assignments.find(
      (a) =>
        a.id !== candidate.id &&
        buildAssignmentSlotKey(a) === key &&
        a.teacherId !== candidate.teacherId
    ) ?? null
  );
}

export function getAssignmentsForTeacher(
  assignments: TeacherAssignment[],
  schoolId: number,
  teacherId: string | undefined
): TeacherAssignment[] {
  if (!teacherId || !schoolId) return [];
  return assignments
    .filter((a) => a.schoolId === schoolId && a.teacherId === teacherId)
    .sort((a, b) => {
      const clsCmp = `${a.gradeLevel} ${a.className}`.localeCompare(`${b.gradeLevel} ${b.className}`);
      return clsCmp !== 0 ? clsCmp : a.subject.localeCompare(b.subject);
    });
}
