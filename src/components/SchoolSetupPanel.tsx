import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  GraduationCap,
  Layers,
  LayoutGrid,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';
import { EmptyState, SectionCard } from './DashboardPrimitives';
import type {
  ClassMapping,
  CurriculumType,
  EducationTrack,
  School,
  SchoolAcademicConfig,
} from '../types';
import {
  COMMON_CLASS_STREAMS,
  createEmptySchoolConfig,
  getGradePresetsForSchool,
  getSubjectPresetsForSchool,
  getTracksForSchoolLevel,
  makeGradeLevelConfig,
  makeSubjectConfig,
  normalizeCatalogLabel,
} from '../utils/curriculumPresets';

type SetupStep = 'grades' | 'classes' | 'subjects' | 'mappings';

interface SchoolSetupPanelProps {
  school: School | undefined;
  schoolId: number;
  config: SchoolAcademicConfig | undefined;
  classMappings: ClassMapping[];
  onSaveConfig: (next: SchoolAcademicConfig) => void;
  onSaveClassMapping: (mapping: ClassMapping) => void;
  onDeleteClassMapping: (mappingId: string) => void;
  notify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

export function SchoolSetupPanel({
  school,
  schoolId,
  config,
  classMappings,
  onSaveConfig,
  onSaveClassMapping,
  onDeleteClassMapping,
  notify,
}: SchoolSetupPanelProps) {
  const effectiveConfig: SchoolAcademicConfig = useMemo(
    () => config ?? createEmptySchoolConfig(schoolId, ['CBC']),
    [config, schoolId]
  );

  const allowedTracks = useMemo(
    () => getTracksForSchoolLevel(school?.level),
    [school?.level]
  );

  const [step, setStep] = useState<SetupStep>('grades');
  const [customGradeName, setCustomGradeName] = useState('');
  const [customGradeCurriculum, setCustomGradeCurriculum] = useState<CurriculumType>(
    effectiveConfig.enabledCurricula[0] ?? 'CBC'
  );
  const [customGradeTrack, setCustomGradeTrack] = useState<EducationTrack>(
    allowedTracks[0] ?? 'secondary'
  );

  const [customClassName, setCustomClassName] = useState('');

  const [customSubjectName, setCustomSubjectName] = useState('');
  const [customSubjectCurriculum, setCustomSubjectCurriculum] = useState<CurriculumType>(
    effectiveConfig.enabledCurricula[0] ?? 'CBC'
  );
  const [customSubjectTrack, setCustomSubjectTrack] = useState<EducationTrack>(
    allowedTracks[0] ?? 'secondary'
  );

  // Step 4: Grade + Class -> Subject mapping state
  const [editingMappingId, setEditingMappingId] = useState<string | null>(null);
  const [selectedGradeId, setSelectedGradeId] = useState<string>('');
  const [selectedClassName, setSelectedClassName] = useState<string>('');
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [confirmDeleteClass, setConfirmDeleteClass] = useState<{
    id: string;
    label: string;
  } | null>(null);

  const gradePresets = useMemo(
    () => getGradePresetsForSchool(effectiveConfig.enabledCurricula, school?.level),
    [effectiveConfig.enabledCurricula, school?.level]
  );

  const subjectPresets = useMemo(
    () => getSubjectPresetsForSchool(effectiveConfig.enabledCurricula, school?.level),
    [effectiveConfig.enabledCurricula, school?.level]
  );

  const activeGrade = useMemo(
    () =>
      effectiveConfig.gradeLevels.find((g) => g.id === selectedGradeId) ??
      effectiveConfig.gradeLevels[0] ??
      null,
    [effectiveConfig.gradeLevels, selectedGradeId]
  );

  const activeStream = useMemo(
    () =>
      effectiveConfig.classes.includes(selectedClassName)
        ? selectedClassName
        : effectiveConfig.classes[0] ?? '',
    [effectiveConfig.classes, selectedClassName]
  );

  // Candidate subjects matching the chosen grade's track (and curriculum first, with option to include any configured subject)
  const matchingSubjectsForGrade = useMemo(() => {
    if (!activeGrade) return [];
    const exact = effectiveConfig.subjects.filter(
      (s) => s.track === activeGrade.track && s.curriculum === activeGrade.curriculum
    );
    const sameTrackOtherCurriculum = effectiveConfig.subjects.filter(
      (s) => s.track === activeGrade.track && s.curriculum !== activeGrade.curriculum
    );
    const seen = new Set<string>();
    const combined: string[] = [];
    for (const s of [...exact, ...sameTrackOtherCurriculum]) {
      if (!seen.has(s.name)) {
        seen.add(s.name);
        combined.push(s.name);
      }
    }
    return combined;
  }, [activeGrade, effectiveConfig.subjects]);

  const toggleCurriculum = (curr: CurriculumType) => {
    const exists = effectiveConfig.enabledCurricula.includes(curr);
    let nextCurricula: CurriculumType[];
    if (exists) {
      if (effectiveConfig.enabledCurricula.length === 1) {
        notify('Keep at least one curriculum selected (OBC or CBC).', 'warning');
        return;
      }
      nextCurricula = effectiveConfig.enabledCurricula.filter((c) => c !== curr);
    } else {
      nextCurricula = [...effectiveConfig.enabledCurricula, curr].sort();
    }
    onSaveConfig({ ...effectiveConfig, enabledCurricula: nextCurricula });
    if (!nextCurricula.includes(customGradeCurriculum)) {
      setCustomGradeCurriculum(nextCurricula[0]);
    }
    if (!nextCurricula.includes(customSubjectCurriculum)) {
      setCustomSubjectCurriculum(nextCurricula[0]);
    }
    notify(`Active curriculum updated to ${nextCurricula.join(' + ')}.`, 'success');
  };

  // --- Step 1: Grade Levels ---
  const addGrade = (curriculum: CurriculumType, track: EducationTrack, rawName: string) => {
    const clean = normalizeCatalogLabel(rawName);
    if (!clean) return;
    const item = makeGradeLevelConfig(curriculum, track, clean);
    if (effectiveConfig.gradeLevels.some((g) => g.id === item.id)) {
      notify(`${clean} (${curriculum}) is already added.`, 'info');
      return;
    }
    onSaveConfig({
      ...effectiveConfig,
      gradeLevels: [...effectiveConfig.gradeLevels, item],
    });
  };

  const addAllGradePreset = (curriculum: CurriculumType, track: EducationTrack, grades: string[]) => {
    const existingIds = new Set(effectiveConfig.gradeLevels.map((g) => g.id));
    const additions = grades
      .map((g) => makeGradeLevelConfig(curriculum, track, g))
      .filter((item) => !existingIds.has(item.id));
    if (additions.length === 0) {
      notify('All grade levels from this preset are already configured.', 'info');
      return;
    }
    onSaveConfig({
      ...effectiveConfig,
      gradeLevels: [...effectiveConfig.gradeLevels, ...additions],
    });
    notify(`Added ${additions.length} ${curriculum} ${track} grade level(s).`, 'success');
  };

  const removeGrade = (id: string) => {
    onSaveConfig({
      ...effectiveConfig,
      gradeLevels: effectiveConfig.gradeLevels.filter((g) => g.id !== id),
    });
  };

  const handleCustomGradeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customGradeName.trim()) return;
    addGrade(customGradeCurriculum, customGradeTrack, customGradeName);
    setCustomGradeName('');
  };

  // --- Step 2: Classes / Streams ---
  const addStream = (rawName: string) => {
    const clean = normalizeCatalogLabel(rawName);
    if (!clean) return;
    if (effectiveConfig.classes.includes(clean)) {
      notify(`Class stream "${clean}" already exists.`, 'info');
      return;
    }
    onSaveConfig({
      ...effectiveConfig,
      classes: [...effectiveConfig.classes, clean],
    });
  };

  const removeStream = (name: string) => {
    onSaveConfig({
      ...effectiveConfig,
      classes: effectiveConfig.classes.filter((c) => c !== name),
    });
  };

  const handleCustomClassSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customClassName.trim()) return;
    const parts = customClassName
      .split(',')
      .map((p) => normalizeCatalogLabel(p))
      .filter(Boolean);
    const existingSet = new Set(effectiveConfig.classes);
    const additions = parts.filter((p) => !existingSet.has(p));
    if (additions.length === 0) {
      notify('Those class stream names are already added.', 'info');
      return;
    }
    onSaveConfig({
      ...effectiveConfig,
      classes: [...effectiveConfig.classes, ...additions],
    });
    setCustomClassName('');
    notify(`Added ${additions.length} class stream(s).`, 'success');
  };

  // --- Step 3: Subjects ---
  const addSubject = (curriculum: CurriculumType, track: EducationTrack, rawName: string) => {
    const clean = normalizeCatalogLabel(rawName);
    if (!clean) return;
    const item = makeSubjectConfig(curriculum, track, clean);
    if (effectiveConfig.subjects.some((s) => s.id === item.id)) {
      notify(`${clean} (${curriculum}) is already added.`, 'info');
      return;
    }
    onSaveConfig({
      ...effectiveConfig,
      subjects: [...effectiveConfig.subjects, item],
    });
  };

  const addAllSubjectPreset = (
    curriculum: CurriculumType,
    track: EducationTrack,
    subjects: string[]
  ) => {
    const existingIds = new Set(effectiveConfig.subjects.map((s) => s.id));
    const additions = subjects
      .map((s) => makeSubjectConfig(curriculum, track, s))
      .filter((item) => !existingIds.has(item.id));
    if (additions.length === 0) {
      notify('All subjects from this preset are already added.', 'info');
      return;
    }
    onSaveConfig({
      ...effectiveConfig,
      subjects: [...effectiveConfig.subjects, ...additions],
    });
    notify(`Added ${additions.length} ${curriculum} ${track} subject(s).`, 'success');
  };

  const removeSubject = (id: string) => {
    onSaveConfig({
      ...effectiveConfig,
      subjects: effectiveConfig.subjects.filter((s) => s.id !== id),
    });
  };

  const handleCustomSubjectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customSubjectName.trim()) return;
    addSubject(customSubjectCurriculum, customSubjectTrack, customSubjectName);
    setCustomSubjectName('');
  };

  // --- Step 4: Grade + Class -> Subject Mapping ---
  const toggleMappingSubject = (subjName: string) => {
    setSelectedSubjects((prev) =>
      prev.includes(subjName) ? prev.filter((s) => s !== subjName) : [...prev, subjName]
    );
  };

  const handleEditMapping = (cls: ClassMapping) => {
    const matchGrade =
      effectiveConfig.gradeLevels.find(
        (g) => g.name === cls.gradeLevel && g.track === cls.track
      ) ?? effectiveConfig.gradeLevels.find((g) => g.name === cls.gradeLevel);
    if (matchGrade) {
      setSelectedGradeId(matchGrade.id);
    }
    setSelectedClassName(cls.className);
    setSelectedSubjects(cls.subjects);
    setEditingMappingId(cls.id);
    setStep('mappings');
  };

  const resetMappingEditor = () => {
    setEditingMappingId(null);
    setSelectedSubjects([]);
  };

  const handleSaveMapping = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGrade) {
      notify('Add at least one Grade Level in Step 1 first.', 'warning');
      return;
    }
    if (!activeStream) {
      notify('Add at least one Class / Stream in Step 2 first.', 'warning');
      return;
    }
    if (selectedSubjects.length === 0) {
      notify('Select at least one subject taught in this Grade + Class.', 'warning');
      return;
    }

    const existing = classMappings.find(
      (c) =>
        c.id !== editingMappingId &&
        c.track === activeGrade.track &&
        c.gradeLevel === activeGrade.name &&
        c.className === activeStream
    );

    const targetId = editingMappingId ?? existing?.id ?? `cls_${Date.now()}`;
    onSaveClassMapping({
      id: targetId,
      schoolId,
      track: activeGrade.track,
      curriculum: activeGrade.curriculum,
      gradeLevel: activeGrade.name,
      className: activeStream,
      classTeacherId: existing?.classTeacherId,
      subjects: [...selectedSubjects].sort(),
    });
    setEditingMappingId(null);
    setSelectedSubjects([]);
  };

  const tabs: { id: SetupStep; label: string; count: number; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'grades', label: '1. Grade Levels', count: effectiveConfig.gradeLevels.length, icon: GraduationCap },
    { id: 'classes', label: '2. Classes / Streams', count: effectiveConfig.classes.length, icon: LayoutGrid },
    { id: 'subjects', label: '3. Subjects', count: effectiveConfig.subjects.length, icon: BookOpen },
    { id: 'mappings', label: '4. Class Offerings', count: classMappings.length, icon: Layers },
  ];

  return (
    <div className="space-y-6">
      {/* Curriculum Selector Bar */}
      <SectionCard
        title="Curriculum Framework"
        subtitle={
          school?.level === 'Combined'
            ? 'Combined school detected: select OBC, CBC, or both to load the right grade levels and subject presets.'
            : 'Choose the curriculum offered by this school to streamline grade levels and subject setup.'
        }
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
            {([
              {
                key: 'CBC' as CurriculumType,
                title: 'CBC — Competence-Based',
                desc: 'Primary Grades 1–6 · Secondary Forms 1–6',
              },
              {
                key: 'OBC' as CurriculumType,
                title: 'OBC — Outcome-Based',
                desc: 'Primary Grades 1–7 · Secondary Grades 8–12',
              },
            ]).map((item) => {
              const active = effectiveConfig.enabledCurricula.includes(item.key);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleCurriculum(item.key)}
                  aria-pressed={active}
                  className={`text-left rounded-xl border px-4 py-3 flex items-start justify-between gap-3 transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35 dark:border-blue-500'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{item.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</p>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                      active
                        ? 'bg-blue-700 border-blue-700 text-white'
                        : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                    }`}
                  >
                    {active && <Check className="w-3.5 h-3.5" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </SectionCard>

      {/* Independent Stepped Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = step === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStep(tab.id)}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-blue-700 text-white'
                  : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              <span
                className={`font-mono-num text-[11px] ${
                  isActive ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* STEP 1: Independent Grade Level Setting */}
      {step === 'grades' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <SectionCard
              title="Add Grade / Form Levels"
              subtitle="Grade levels are configured independently so streams and subjects can reuse them cleanly."
            >
              <div className="space-y-4">
                {gradePresets.map((group) => (
                  <div
                    key={`${group.curriculum}_${group.track}`}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {group.label}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          addAllGradePreset(group.curriculum, group.track, group.grades)
                        }
                        className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        Add all
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {group.grades.map((gName) => {
                        const isAdded = effectiveConfig.gradeLevels.some(
                          (g) =>
                            g.curriculum === group.curriculum &&
                            g.track === group.track &&
                            g.name === gName
                        );
                        return (
                          <button
                            key={gName}
                            type="button"
                            onClick={() =>
                              isAdded
                                ? removeGrade(
                                    effectiveConfig.gradeLevels.find(
                                      (g) =>
                                        g.curriculum === group.curriculum &&
                                        g.track === group.track &&
                                        g.name === gName
                                    )!.id
                                  )
                                : addGrade(group.curriculum, group.track, gName)
                            }
                            className={`min-h-[34px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                              isAdded
                                ? 'bg-blue-700 border-blue-700 text-white'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                            }`}
                          >
                            {isAdded ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                            {gName}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <form
                  onSubmit={handleCustomGradeSubmit}
                  className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
                >
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Add custom grade level
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
                    <select
                      aria-label="Custom grade curriculum"
                      value={customGradeCurriculum}
                      onChange={(e) => setCustomGradeCurriculum(e.target.value as CurriculumType)}
                      className="sm:col-span-3 min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                    >
                      {effectiveConfig.enabledCurricula.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Custom grade track"
                      value={customGradeTrack}
                      onChange={(e) => setCustomGradeTrack(e.target.value as EducationTrack)}
                      className="sm:col-span-3 min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold capitalize"
                    >
                      {allowedTracks.map((t) => (
                        <option key={t} value={t}>
                          {t === 'primary' ? 'Primary' : 'Secondary'}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={customGradeName}
                      onChange={(e) => setCustomGradeName(e.target.value)}
                      placeholder="e.g. RECEPTION or FORM 1"
                      className="sm:col-span-4 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                    <button
                      type="submit"
                      className="sm:col-span-2 min-h-[40px] px-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-semibold whitespace-nowrap shrink-0"
                    >
                      Add
                    </button>
                  </div>
                </form>
              </div>
            </SectionCard>
          </div>

          <div className="lg:col-span-5">
            <SectionCard
              title={`Configured Grade Levels (${effectiveConfig.gradeLevels.length})`}
              subtitle="Available for class offerings and learner enrollment"
            >
              {effectiveConfig.gradeLevels.length === 0 ? (
                <EmptyState
                  icon={GraduationCap}
                  title="No grade levels added"
                  description="Select one or more presets on the left or add a custom grade level."
                />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {effectiveConfig.gradeLevels.map((g) => (
                    <div key={g.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white">{g.name}</p>
                        <p className="text-[11px] text-slate-500 capitalize">
                          {g.curriculum} · {g.track}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeGrade(g.id)}
                        aria-label={`Remove ${g.name}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {effectiveConfig.gradeLevels.length > 0 && (
                <div className="pt-4 mt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setStep('classes')}
                    className="min-h-[38px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Next: Classes / Streams
                  </button>
                </div>
              )}
            </SectionCard>
          </div>
        </div>
      )}

      {/* STEP 2: Independent Classes / Streams Setting */}
      {step === 'classes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7">
            <SectionCard
              title="Add Classes / Streams"
              subtitle="Define stream names once (e.g. BLUE, RED, GREEN, A) and reuse them across every grade level."
            >
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {COMMON_CLASS_STREAMS.map((stream) => {
                    const isAdded = effectiveConfig.classes.includes(stream);
                    return (
                      <button
                        key={stream}
                        type="button"
                        onClick={() => (isAdded ? removeStream(stream) : addStream(stream))}
                        className={`min-h-[36px] px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                          isAdded
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                        }`}
                      >
                        {isAdded ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                        {stream}
                      </button>
                    );
                  })}
                </div>

                <form
                  onSubmit={handleCustomClassSubmit}
                  className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row gap-2.5 text-xs"
                >
                  <input
                    type="text"
                    value={customClassName}
                    onChange={(e) => setCustomClassName(e.target.value)}
                    placeholder="Custom stream names (comma-separated, e.g. GOLD, SILVER)"
                    className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-semibold whitespace-nowrap shrink-0"
                  >
                    Add Stream
                  </button>
                </form>
              </div>
            </SectionCard>
          </div>

          <div className="lg:col-span-5">
            <SectionCard
              title={`Configured Streams (${effectiveConfig.classes.length})`}
              subtitle="Combine with any Grade Level in Step 4"
            >
              {effectiveConfig.classes.length === 0 ? (
                <EmptyState
                  icon={LayoutGrid}
                  title="No class streams added"
                  description="Pick common streams like BLUE, RED, GREEN, A or enter custom names."
                />
              ) : (
                <div className="flex flex-wrap gap-2">
                  {effectiveConfig.classes.map((cls) => (
                    <span
                      key={cls}
                      className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
                    >
                      {cls}
                      <button
                        type="button"
                        onClick={() => removeStream(cls)}
                        aria-label={`Remove stream ${cls}`}
                        className="p-0.5 rounded text-slate-400 hover:text-red-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {effectiveConfig.classes.length > 0 && (
                <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setStep('subjects')}
                    className="min-h-[38px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Next: Subjects
                  </button>
                </div>
              )}
            </SectionCard>
          </div>
        </div>
      )}

      {/* STEP 3: Independent Subjects Setting */}
      {step === 'subjects' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <SectionCard
              title="Add School Subjects"
              subtitle="Build the master subject catalog for this school based on its selected curriculum."
            >
              <div className="space-y-4">
                {subjectPresets.map((group) => (
                  <div
                    key={`${group.curriculum}_${group.track}`}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {group.label}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          addAllSubjectPreset(group.curriculum, group.track, group.subjects)
                        }
                        className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        Add all
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {group.subjects.map((subj) => {
                        const existing = effectiveConfig.subjects.find(
                          (s) =>
                            s.curriculum === group.curriculum &&
                            s.track === group.track &&
                            s.name === subj
                        );
                        return (
                          <button
                            key={subj}
                            type="button"
                            onClick={() =>
                              existing
                                ? removeSubject(existing.id)
                                : addSubject(group.curriculum, group.track, subj)
                            }
                            className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                              existing
                                ? 'bg-blue-700 border-blue-700 text-white'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                            }`}
                          >
                            {existing ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                            {subj}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <form
                  onSubmit={handleCustomSubjectSubmit}
                  className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
                >
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Add custom subject
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
                    <select
                      aria-label="Custom subject curriculum"
                      value={customSubjectCurriculum}
                      onChange={(e) => setCustomSubjectCurriculum(e.target.value as CurriculumType)}
                      className="sm:col-span-3 min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                    >
                      {effectiveConfig.enabledCurricula.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Custom subject track"
                      value={customSubjectTrack}
                      onChange={(e) => setCustomSubjectTrack(e.target.value as EducationTrack)}
                      className="sm:col-span-3 min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                    >
                      {allowedTracks.map((t) => (
                        <option key={t} value={t}>
                          {t === 'primary' ? 'Primary' : 'Secondary'}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={customSubjectName}
                      onChange={(e) => setCustomSubjectName(e.target.value)}
                      placeholder="e.g. FRENCH or MUSIC"
                      className="sm:col-span-4 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                    <button
                      type="submit"
                      className="sm:col-span-2 min-h-[40px] px-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-semibold whitespace-nowrap shrink-0"
                    >
                      Add
                    </button>
                  </div>
                </form>
              </div>
            </SectionCard>
          </div>

          <div className="lg:col-span-5">
            <SectionCard
              title={`Configured Subjects (${effectiveConfig.subjects.length})`}
              subtitle="Ready to link to Grade + Class offerings"
            >
              {effectiveConfig.subjects.length === 0 ? (
                <EmptyState
                  icon={BookOpen}
                  title="No subjects added"
                  description="Select presets on the left or add a custom subject."
                />
              ) : (
                <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {effectiveConfig.subjects.map((s) => (
                    <div key={s.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">
                          {s.name}
                        </p>
                        <p className="text-[11px] text-slate-500 capitalize">
                          {s.curriculum} · {s.track}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeSubject(s.id)}
                        aria-label={`Remove ${s.name}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {effectiveConfig.subjects.length > 0 && (
                <div className="pt-4 mt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setStep('mappings')}
                    className="min-h-[38px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Next: Map Grade + Class Subjects
                  </button>
                </div>
              )}
            </SectionCard>
          </div>
        </div>
      )}

      {/* STEP 4: Combine Grade Level + Class + Subjects into ClassMapping */}
      {step === 'mappings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSaveMapping} className="lg:col-span-5 space-y-4">
            <SectionCard
              title={editingMappingId ? 'Edit Class Offering' : 'Map Subjects to Grade + Class'}
              subtitle="Combine only the grade levels, classes, and subjects you set up in Steps 1–3."
            >
              {effectiveConfig.gradeLevels.length === 0 ||
              effectiveConfig.classes.length === 0 ||
              effectiveConfig.subjects.length === 0 ? (
                <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
                  <p>Complete these independent lists first before creating class offerings:</p>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-100 dark:border-slate-800">
                      <span>1. Grade Levels ({effectiveConfig.gradeLevels.length})</span>
                      <button
                        type="button"
                        onClick={() => setStep('grades')}
                        className="font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        {effectiveConfig.gradeLevels.length > 0 ? 'Edit' : 'Add Grades'}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-100 dark:border-slate-800">
                      <span>2. Classes / Streams ({effectiveConfig.classes.length})</span>
                      <button
                        type="button"
                        onClick={() => setStep('classes')}
                        className="font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        {effectiveConfig.classes.length > 0 ? 'Edit' : 'Add Streams'}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2">
                      <span>3. Subjects ({effectiveConfig.subjects.length})</span>
                      <button
                        type="button"
                        onClick={() => setStep('subjects')}
                        className="font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        {effectiveConfig.subjects.length > 0 ? 'Edit' : 'Add Subjects'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block font-semibold text-slate-700 dark:text-slate-300">
                      Grade / Form Level
                      <select
                        value={activeGrade?.id ?? ''}
                        onChange={(e) => {
                          setSelectedGradeId(e.target.value);
                          setSelectedSubjects([]);
                          setEditingMappingId(null);
                        }}
                        className="mt-1 w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                      >
                        {effectiveConfig.gradeLevels.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name} ({g.curriculum})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300">
                      Class / Stream
                      <select
                        value={activeStream}
                        onChange={(e) => {
                          setSelectedClassName(e.target.value);
                          setEditingMappingId(null);
                        }}
                        className="mt-1 w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                      >
                        {effectiveConfig.classes.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        Subjects taught in {activeGrade?.name} {activeStream} ({selectedSubjects.length})
                      </span>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedSubjects(matchingSubjectsForGrade)}
                          className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          Select all
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedSubjects([])}
                          className="text-[11px] font-semibold text-slate-500 hover:underline"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    {matchingSubjectsForGrade.length === 0 ? (
                      <p className="text-[11px] text-amber-700 dark:text-amber-400 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 p-3">
                        No {activeGrade?.track} subjects found yet. Add subjects for {activeGrade?.track} in Step 3.
                      </p>
                    ) : (
                      <div className="max-h-60 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 p-2.5">
                        {matchingSubjectsForGrade.map((subj) => {
                          const checked = selectedSubjects.includes(subj);
                          return (
                            <label
                              key={subj}
                              className={`flex items-center gap-2 px-2.5 py-2 rounded-lg cursor-pointer text-[11px] font-semibold transition-colors ${
                                checked
                                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300'
                                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleMappingSubject(subj)}
                                className="rounded accent-blue-600"
                              />
                              <span className="truncate">{subj}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="flex-1 min-h-[42px] rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                    >
                      {editingMappingId
                        ? `Update ${activeGrade?.name} ${activeStream}`
                        : `Save ${activeGrade?.name} ${activeStream}`}
                    </button>
                    {editingMappingId && (
                      <button
                        type="button"
                        onClick={resetMappingEditor}
                        className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              )}
            </SectionCard>
          </form>

          <div className="lg:col-span-7">
            <SectionCard
              title={`Configured Class Offerings (${classMappings.length})`}
              subtitle="Learners enrolled in each Grade + Class automatically inherit these exact subjects."
            >
              {classMappings.length === 0 ? (
                <EmptyState
                  icon={Layers}
                  title="No Grade + Class offerings yet"
                  description="Pick a Grade Level, Class Stream, and its subjects on the left to publish an offering."
                />
              ) : (
                <div className="space-y-3">
                  {classMappings.map((cls) => (
                    <div
                      key={cls.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {cls.gradeLevel} · {cls.className}
                          </p>
                          <p className="text-[11px] text-slate-500 capitalize">
                            {cls.curriculum ? `${cls.curriculum} · ` : ''}
                            {cls.track} · {cls.subjects.length} subject(s)
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleEditMapping(cls)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3 h-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteClass({
                                id: cls.id,
                                label: `${cls.gradeLevel} ${cls.className}`,
                              })
                            }
                            aria-label={`Delete class ${cls.gradeLevel} ${cls.className}`}
                            className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {cls.subjects.join(' · ')}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteClass !== null}
        title="Delete Class Offering?"
        description={`Removing ${confirmDeleteClass?.label ?? ''} will also clear any teacher assignments linked strictly to this class.`}
        confirmLabel="Delete Offering"
        tone="danger"
        onConfirm={() => {
          if (confirmDeleteClass) onDeleteClassMapping(confirmDeleteClass.id);
          setConfirmDeleteClass(null);
        }}
        onCancel={() => setConfirmDeleteClass(null)}
      />
    </div>
  );
}
