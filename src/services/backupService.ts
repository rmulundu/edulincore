import type { AppDatabaseState, BackupSnapshot } from '../types';
import { computeChecksum } from '../utils/formatters';
import { toCsvString, triggerFileDownload } from '../utils/csv';
import { computeStudentClassPosition, formatOrdinal } from '../utils/grading';

export interface RestoreValidationResult {
  valid: boolean;
  error?: string;
  parsedState?: AppDatabaseState;
  checksumVerified?: boolean;
  recordSummary?: {
    schools: number;
    users: number;
    students: number;
    marks: number;
  };
}

export function createBackupSnapshot(
  state: AppDatabaseState,
  options: {
    createdBy: string;
    scope: 'global' | 'school';
    schoolId?: number;
    label: string;
    type: 'manual' | 'scheduled';
  }
): BackupSnapshot {
  const scopedPayload: AppDatabaseState =
    options.scope === 'school' && options.schoolId
      ? {
          ...state,
          schools: state.schools.filter((s) => s.id === options.schoolId),
          users: state.users.filter((u) => u.schoolId === options.schoolId),
          schoolConfigs: (state.schoolConfigs ?? []).filter((c) => c.schoolId === options.schoolId),
          classMappings: state.classMappings.filter((c) => c.schoolId === options.schoolId),
          teacherAssignments: state.teacherAssignments.filter((t) => t.schoolId === options.schoolId),
          students: state.students.filter((st) => st.schoolId === options.schoolId),
          marks: state.marks.filter((m) => m.schoolId === options.schoolId),
          moderations: state.moderations.filter((mod) => mod.schoolId === options.schoolId),
          backups: [],
        }
      : {
          ...state,
          backups: [],
        };

  const payloadJson = JSON.stringify(scopedPayload, null, 2);
  const checksum = computeChecksum(payloadJson);

  return {
    id: `bkp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    createdBy: options.createdBy,
    scope: options.scope,
    schoolId: options.schoolId,
    label: options.label,
    type: options.type,
    checksum,
    recordCounts: {
      schools: scopedPayload.schools.length,
      users: scopedPayload.users.length,
      students: scopedPayload.students.length,
      marks: scopedPayload.marks.length,
      auditLogs: scopedPayload.auditLogs.length,
    },
    payloadJson,
  };
}

export function validateBackupPayload(
  rawJson: string,
  expectedChecksum?: string
): RestoreValidationResult {
  try {
    const parsed = JSON.parse(rawJson) as AppDatabaseState;
    if (
      !parsed ||
      typeof parsed.version !== 'number' ||
      !Array.isArray(parsed.schools) ||
      !Array.isArray(parsed.students) ||
      !Array.isArray(parsed.marks) ||
      !parsed.calendar
    ) {
      return {
        valid: false,
        error: 'Schema mismatch: missing required Edulincore tables (calendar, schools, students, marks).',
      };
    }

    const actualChecksum = computeChecksum(rawJson);
    const checksumVerified = expectedChecksum ? actualChecksum === expectedChecksum : true;

    if (!checksumVerified) {
      return {
        valid: false,
        checksumVerified: false,
        error: 'Integrity verification failed: snapshot checksum mismatch.',
      };
    }

    return {
      valid: true,
      parsedState: parsed,
      checksumVerified,
      recordSummary: {
        schools: parsed.schools.length,
        users: parsed.users?.length ?? 0,
        students: parsed.students.length,
        marks: parsed.marks.length,
      },
    };
  } catch {
    return {
      valid: false,
      error: 'Invalid JSON syntax in backup file.',
    };
  }
}

export function exportSnapshotAsJson(snapshot: BackupSnapshot): void {
  const envelope = JSON.stringify(
    {
      format: 'edulincore-backup-v1',
      id: snapshot.id,
      createdAt: snapshot.createdAt,
      createdBy: snapshot.createdBy,
      scope: snapshot.scope,
      checksum: snapshot.checksum,
      data: JSON.parse(snapshot.payloadJson),
    },
    null,
    2
  );
  triggerFileDownload(`edulincore-${snapshot.scope}-${snapshot.id}.json`, envelope, 'application/json');
}

export function exportMarksAsCsv(state: AppDatabaseState, schoolId?: number): void {
  const filteredMarks = schoolId ? state.marks.filter((m) => m.schoolId === schoolId) : state.marks;
  const studentMap = new Map(state.students.map((s) => [s.id, s]));
  const schoolMap = new Map(state.schools.map((sc) => [sc.id, sc]));

  const headers = [
    'school',
    'student_number',
    'student_name',
    'track',
    'grade_level',
    'class_name',
    'term',
    'class_position',
    'subject',
    'ca1',
    'ca2',
    'exam_score',
    'final_score',
    'grade_code',
    'grade_label',
    'teacher_remark',
    'updated_at',
  ];

  const rows = filteredMarks.map((m) => {
    const stu = studentMap.get(m.studentId);
    const sch = schoolMap.get(m.schoolId);
    const pos = computeStudentClassPosition(stu, state.students, state.marks, m.term);
    return [
      sch?.name ?? m.schoolId,
      stu?.studentNumber ?? m.studentId,
      stu?.fullName ?? 'Unknown',
      m.track,
      stu?.gradeLevel ?? '',
      stu?.className ?? '',
      m.term,
      pos.position ? `${formatOrdinal(pos.position)} of ${pos.totalRanked}` : 'Ungraded',
      m.subject,
      m.ca1,
      m.ca2,
      m.examScore,
      m.finalScore,
      m.gradeCode,
      m.gradeLabel,
      m.teacherRemark,
      m.updatedAt,
    ];
  });

  triggerFileDownload(
    `edulincore-results-export-${schoolId ?? 'global'}.csv`,
    toCsvString(headers, rows),
    'text/csv;charset=utf-8'
  );
}

export function exportStateAsSql(state: AppDatabaseState, schoolId?: number): void {
  const esc = (v: string | number | boolean | null | undefined): string => {
    if (v === null || v === undefined) return 'NULL';
    if (typeof v === 'number') return String(v);
    if (typeof v === 'boolean') return v ? '1' : '0';
    return `'${String(v).replace(/'/g, "''")}'`;
  };

  const schools = schoolId ? state.schools.filter((s) => s.id === schoolId) : state.schools;
  const students = schoolId ? state.students.filter((s) => s.schoolId === schoolId) : state.students;
  const marks = schoolId ? state.marks.filter((m) => m.schoolId === schoolId) : state.marks;

  const lines: string[] = [
    '-- Edulincore Enterprise Backup SQL Dump',
    `-- Generated At: ${new Date().toISOString()}`,
    `-- Scope: ${schoolId ? `School #${schoolId}` : 'Global'}`,
    'START TRANSACTION;',
    '',
  ];

  schools.forEach((s) => {
    lines.push(
      `INSERT INTO schools (id, school_code, school_name, school_level, district, province, compliance_score) VALUES (${s.id}, ${esc(s.code)}, ${esc(s.name)}, ${esc(s.level)}, ${esc(s.district)}, ${esc(s.province)}, ${s.complianceScore});`
    );
  });

  lines.push('');
  students.forEach((st) => {
    lines.push(
      `INSERT INTO students (id, school_id, student_number, full_name, track, grade_level, class_name, attendance_rate, fee_balance_zmw) VALUES (${esc(st.id)}, ${st.schoolId}, ${esc(st.studentNumber)}, ${esc(st.fullName)}, ${esc(st.track)}, ${esc(st.gradeLevel)}, ${esc(st.className)}, ${st.attendanceRate}, ${st.feeBalanceZmw});`
    );
  });

  lines.push('');
  marks.forEach((m) => {
    lines.push(
      `INSERT INTO grade_marks (id, student_id, school_id, track, academic_year, term, subject, ca1, ca2, exam_score, final_score, grade_code) VALUES (${esc(m.id)}, ${esc(m.studentId)}, ${m.schoolId}, ${esc(m.track)}, ${esc(m.academicYear)}, ${esc(m.term)}, ${esc(m.subject)}, ${m.ca1}, ${m.ca2}, ${m.examScore}, ${m.finalScore}, ${esc(m.gradeCode)});`
    );
  });

  lines.push('', 'COMMIT;');
  triggerFileDownload(`edulincore-dump-${schoolId ?? 'global'}.sql`, lines.join('\n'), 'application/sql');
}
