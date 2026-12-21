import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Layers,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';
import { EmptyState, SectionCard } from './DashboardPrimitives';
import type { ClassMapping, TeacherAssignment, UserAccount } from '../types';
import { buildAssignmentSlotKey } from '../utils/curriculumPresets';

interface TeacherAssignmentsPanelProps {
  schoolId: number;
  teachers: UserAccount[];
  classMappings: ClassMapping[];
  assignments: TeacherAssignment[];
  onSaveAssignments: (
    incoming: Omit<TeacherAssignment, 'id'>[],
    options?: { reassignConflicts?: boolean }
  ) => { ok: boolean; savedCount: number; reassignedCount: number; conflicts: TeacherAssignment[] };
  onDeleteAssignment: (assignmentId: string) => void;
  onGoToSetup: () => void;
  onGoToUsers: () => void;
  notify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
  initialTeacherId?: string | null;
}

export function TeacherAssignmentsPanel({
  schoolId,
  teachers,
  classMappings,
  assignments,
  onSaveAssignments,
  onDeleteAssignment,
  onGoToSetup,
  onGoToUsers,
  notify,
  initialTeacherId,
}: TeacherAssignmentsPanelProps) {
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(initialTeacherId ?? '');
  const [selectedSubject, setSelectedSubject] = useState<string>('');
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [allowReassign, setAllowReassign] = useState(false);
  const [viewMode, setViewMode] = useState<'by_teacher' | 'by_class'>('by_teacher');

  useEffect(() => {
    if (initialTeacherId && teachers.some((t) => t.id === initialTeacherId)) {
      setSelectedTeacherId(initialTeacherId);
      setViewMode('by_teacher');
    }
  }, [initialTeacherId, teachers]);
  const [pendingDelete, setPendingDelete] = useState<TeacherAssignment | null>(null);
  const [pendingReassignConfirm, setPendingReassignConfirm] = useState<{
    incoming: Omit<TeacherAssignment, 'id'>[];
    conflicts: TeacherAssignment[];
  } | null>(null);

  const activeTeacher = useMemo(
    () => teachers.find((t) => t.id === selectedTeacherId) ?? teachers[0] ?? null,
    [teachers, selectedTeacherId]
  );

  // All distinct subjects currently offered in any configured ClassMapping
  const offeredSubjects = useMemo(() => {
    const set = new Set<string>();
    for (const cls of classMappings) {
      for (const s of cls.subjects) {
        set.add(s);
      }
    }
    return Array.from(set).sort();
  }, [classMappings]);

  const activeSubject = useMemo(
    () =>
      offeredSubjects.includes(selectedSubject)
        ? selectedSubject
        : offeredSubjects[0] ?? '',
    [offeredSubjects, selectedSubject]
  );

  // Only show Grade + Class offerings that actually teach activeSubject
  const eligibleClasses = useMemo(
    () =>
      classMappings
        .filter((cls) => cls.subjects.includes(activeSubject))
        .sort((a, b) =>
          `${a.gradeLevel} ${a.className}`.localeCompare(`${b.gradeLevel} ${b.className}`)
        ),
    [classMappings, activeSubject]
  );

  // Lookup current holder of every (schoolId, track, gradeLevel, className, subject) slot
  const holderBySlot = useMemo(() => {
    const map = new Map<string, TeacherAssignment>();
    for (const a of assignments) {
      map.set(buildAssignmentSlotKey(a), a);
    }
    return map;
  }, [assignments]);

  const totalConfiguredSlots = useMemo(
    () => classMappings.reduce((sum, cls) => sum + cls.subjects.length, 0),
    [classMappings]
  );

  const unassignedSlotsCount = useMemo(() => {
    let missing = 0;
    for (const cls of classMappings) {
      for (const subj of cls.subjects) {
        const key = buildAssignmentSlotKey({
          schoolId,
          track: cls.track,
          gradeLevel: cls.gradeLevel,
          className: cls.className,
          subject: subj,
        });
        if (!holderBySlot.has(key)) missing += 1;
      }
    }
    return missing;
  }, [classMappings, schoolId, holderBySlot]);

  const toggleClassId = (classId: string) => {
    setSelectedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  };

  const handleAssignSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeacher) {
      notify('Register a teacher account first.', 'warning');
      return;
    }
    if (!activeSubject) {
      notify('Select a subject to assign.', 'warning');
      return;
    }
    const chosenClasses = eligibleClasses.filter((c) => selectedClassIds.includes(c.id));
    if (chosenClasses.length === 0) {
      notify('Select at least one Grade + Class for this subject.', 'warning');
      return;
    }

    const incoming: Omit<TeacherAssignment, 'id'>[] = chosenClasses.map((cls) => ({
      teacherId: activeTeacher.id,
      teacherName: activeTeacher.fullName,
      schoolId,
      track: cls.track,
      gradeLevel: cls.gradeLevel,
      className: cls.className,
      subject: activeSubject,
    }));

    const result = onSaveAssignments(incoming, { reassignConflicts: allowReassign });
    if (result.ok) {
      setSelectedClassIds([]);
      setAllowReassign(false);
    } else if (result.conflicts.length > 0) {
      setPendingReassignConfirm({ incoming, conflicts: result.conflicts });
    }
  };

  // Group assignments by teacher for clean audit display
  const assignmentsByTeacher = useMemo(() => {
    const map = new Map<string, TeacherAssignment[]>();
    for (const t of teachers) {
      map.set(t.id, []);
    }
    for (const a of assignments) {
      const list = map.get(a.teacherId) ?? [];
      list.push(a);
      map.set(a.teacherId, list);
    }
    return teachers.map((teacher) => {
      const list = (map.get(teacher.id) ?? []).sort((a, b) => {
        const clsCmp = `${a.gradeLevel} ${a.className}`.localeCompare(`${b.gradeLevel} ${b.className}`);
        return clsCmp !== 0 ? clsCmp : a.subject.localeCompare(b.subject);
      });
      return { teacher, list };
    });
  }, [teachers, assignments]);

  if (teachers.length === 0) {
    return (
      <SectionCard
        title="Teacher Teaching Assignments"
        subtitle="Map registered teachers to exact Grade + Class + Subject slots."
      >
        <EmptyState
          icon={Users}
          title="No teachers registered yet"
          description="Register teachers generally with their name, email, and phone number first, then come back here to assign their classes and subjects."
          actionLabel="Go to Provision Staff & Users"
          onAction={onGoToUsers}
        />
      </SectionCard>
    );
  }

  if (classMappings.length === 0) {
    return (
      <SectionCard
        title="Teacher Teaching Assignments"
        subtitle="Map registered teachers to exact Grade + Class + Subject slots."
      >
        <EmptyState
          icon={Layers}
          title="No class offerings configured yet"
          description="Set up your Grade Levels, Classes/Streams, Subjects, and Class Offerings before assigning teachers."
          actionLabel="Go to School Setup"
          onAction={onGoToSetup}
        />
      </SectionCard>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-slate-500">Registered Teachers</p>
          <p className="text-2xl font-extrabold font-mono-num text-slate-900 dark:text-white mt-1">
            {teachers.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-slate-500">Assigned Class-Subject Slots</p>
          <p className="text-2xl font-extrabold font-mono-num text-blue-700 dark:text-blue-400 mt-1">
            {assignments.length} / {totalConfiguredSlots}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-slate-500">Unassigned Subject Slots</p>
          <p
            className={`text-2xl font-extrabold font-mono-num mt-1 ${
              unassignedSlotsCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {unassignedSlotsCount}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleAssignSubmit} className="lg:col-span-5">
          <SectionCard
            title="Assign Teacher to Classes"
            subtitle="Pick a teacher, choose one subject at a time, and tick the exact classes they teach it in."
          >
            <div className="space-y-4 text-xs">
              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                1. Teacher
                <select
                  value={activeTeacher?.id ?? ''}
                  onChange={(e) => {
                    setSelectedTeacherId(e.target.value);
                    setSelectedClassIds([]);
                  }}
                  className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName}
                      {t.phoneNumber ? ` · ${t.phoneNumber}` : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                2. Subject
                <select
                  value={activeSubject}
                  onChange={(e) => {
                    setSelectedSubject(e.target.value);
                    setSelectedClassIds([]);
                  }}
                  className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                >
                  {offeredSubjects.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
              </label>

              <div className="space-y-2">
                <span className="block font-semibold text-slate-700 dark:text-slate-300">
                  3. Select Grade + Class offerings teaching {activeSubject}
                </span>

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                  {eligibleClasses.map((cls) => {
                    const holder = holderBySlot.get(
                      buildAssignmentSlotKey({
                        schoolId,
                        track: cls.track,
                        gradeLevel: cls.gradeLevel,
                        className: cls.className,
                        subject: activeSubject,
                      })
                    );
                    const ownedBySelected = holder?.teacherId === activeTeacher?.id;
                    const ownedByOther = Boolean(holder && holder.teacherId !== activeTeacher?.id);
                    const checked = selectedClassIds.includes(cls.id);

                    return (
                      <label
                        key={cls.id}
                        className={`flex items-start justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                          ownedBySelected
                            ? 'bg-emerald-50/60 dark:bg-emerald-950/25'
                            : checked
                            ? 'bg-blue-50/60 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            disabled={ownedBySelected}
                            checked={ownedBySelected || checked}
                            onChange={() => toggleClassId(cls.id)}
                            className="mt-0.5 rounded accent-blue-600"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {cls.gradeLevel} · {cls.className}
                            </p>
                            <p className="text-[11px] text-slate-500 capitalize">
                              {cls.curriculum ? `${cls.curriculum} · ` : ''}
                              {cls.track}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          {ownedBySelected ? (
                            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              Assigned
                            </span>
                          ) : ownedByOther ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                              <AlertTriangle className="w-3 h-3" />
                              {holder?.teacherName}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">Available</span>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowReassign}
                  onChange={(e) => setAllowReassign(e.target.checked)}
                  className="rounded accent-amber-600"
                />
                Reassign automatically if another teacher currently holds a checked slot
              </label>

              <button
                type="submit"
                disabled={selectedClassIds.length === 0}
                className="w-full min-h-[42px] rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                Save Teaching Assignment{selectedClassIds.length > 1 ? 's' : ''}
              </button>
            </div>
          </SectionCard>
        </form>

        <div className="lg:col-span-7">
          <SectionCard
            title="Current Teaching Matrix"
            subtitle="Teachers can only enter marks for the exact class and subject slots listed here."
            action={
              <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setViewMode('by_teacher')}
                  className={`px-2.5 py-1 rounded-md font-semibold whitespace-nowrap shrink-0 ${
                    viewMode === 'by_teacher'
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  By Teacher
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('by_class')}
                  className={`px-2.5 py-1 rounded-md font-semibold whitespace-nowrap shrink-0 ${
                    viewMode === 'by_class'
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  By Class
                </button>
              </div>
            }
          >
            {viewMode === 'by_teacher' ? (
              <div className="space-y-4">
                {assignmentsByTeacher.map(({ teacher, list }) => (
                  <div
                    key={teacher.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <UserCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                          {teacher.fullName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {teacher.email}
                          {teacher.phoneNumber ? ` · ${teacher.phoneNumber}` : ''}
                        </p>
                      </div>
                      <span className="text-[11px] font-mono-num text-slate-500 whitespace-nowrap shrink-0">
                        {list.length} slot(s)
                      </span>
                    </div>

                    {list.length === 0 ? (
                      <p className="text-xs text-slate-400">No subjects assigned yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                        {list.map((a) => (
                          <div key={a.id} className="py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {a.gradeLevel} {a.className}
                              </span>
                              <span className="text-slate-400 mx-1.5">→</span>
                              <span className="font-semibold text-blue-700 dark:text-blue-400">
                                {a.subject}
                              </span>
                              <span className="text-[11px] text-slate-400 ml-1.5 capitalize">
                                ({a.track})
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setPendingDelete(a)}
                              aria-label={`Remove ${a.subject} in ${a.gradeLevel} ${a.className}`}
                              className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                {classMappings.map((cls) => (
                  <div
                    key={cls.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        {cls.gradeLevel} · {cls.className}
                      </p>
                      <span className="text-[11px] text-slate-500 capitalize">
                        {cls.curriculum ? `${cls.curriculum} · ` : ''}
                        {cls.track}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {cls.subjects.map((subj) => {
                        const holder = holderBySlot.get(
                          buildAssignmentSlotKey({
                            schoolId,
                            track: cls.track,
                            gradeLevel: cls.gradeLevel,
                            className: cls.className,
                            subject: subj,
                          })
                        );
                        return (
                          <div key={subj} className="py-2 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                              <BookOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              {subj}
                            </span>
                            {holder ? (
                              <span className="font-semibold text-emerald-700 dark:text-emerald-400 text-[11px]">
                                {holder.teacherName}
                              </span>
                            ) : (
                              <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                                Unassigned
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Remove Teaching Assignment?"
        description={
          pendingDelete
            ? `${pendingDelete.teacherName} will no longer be able to enter ${pendingDelete.subject} marks for ${pendingDelete.gradeLevel} ${pendingDelete.className}.`
            : ''
        }
        confirmLabel="Remove"
        tone="danger"
        onConfirm={() => {
          if (pendingDelete) onDeleteAssignment(pendingDelete.id);
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />

      <ConfirmDialog
        open={pendingReassignConfirm !== null}
        title="Reassign Conflicting Slots?"
        description={
          pendingReassignConfirm
            ? `${pendingReassignConfirm.conflicts
                .map((c) => `${c.gradeLevel} ${c.className} · ${c.subject} (currently ${c.teacherName})`)
                .join('; ')} will be transferred to ${activeTeacher?.fullName ?? 'the selected teacher'}.`
            : ''
        }
        confirmLabel="Reassign Slots"
        tone="warning"
        onConfirm={() => {
          if (pendingReassignConfirm) {
            onSaveAssignments(pendingReassignConfirm.incoming, { reassignConflicts: true });
            setSelectedClassIds([]);
          }
          setPendingReassignConfirm(null);
        }}
        onCancel={() => setPendingReassignConfirm(null)}
      />
    </div>
  );
}
