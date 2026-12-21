import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Check,
  ClipboardCheck,
  Download,
  GitCompareArrows,
  PieChart,
  RotateCcw,
  Search,
  Table2,
  TrendingDown,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { AppShell, type NavItem } from '../components/AppShell';
import {
  GroupedComparisonChart,
  HorizontalBarChart,
  StackedDistributionBar,
} from '../components/Charts';
import { DashboardHeader, EmptyState } from '../components/DashboardPrimitives';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import type { EducationTrack, SchoolExamStat, SubjectExamStat } from '../types';
import { toCsvString, triggerFileDownload } from '../utils/csv';
import { formatDateTime } from '../utils/formatters';
import {
  CBC_SECONDARY_SCALE,
  OBC_SECONDARY_SCALE,
  computeCompetitionRanks,
  inferCurriculumFramework,
  type CurriculumFramework,
} from '../utils/grading';

const NAV_ITEMS: NavItem[] = [
  {
    id: 'district_analysis',
    label: 'District Analysis',
    shortLabel: 'District',
    icon: BarChart3,
    group: 'DISTRICT OVERVIEW',
  },
  {
    id: 'consolidated',
    label: 'District Consolidated',
    shortLabel: 'Consolidated',
    icon: Table2,
    group: 'DISTRICT OVERVIEW',
  },
  {
    id: 'rankings',
    label: 'School Rankings',
    shortLabel: 'Rankings',
    icon: Trophy,
    group: 'SCHOOL PERFORMANCE',
  },
  {
    id: 'comparisons',
    label: 'School Comparisons',
    shortLabel: 'Compare',
    icon: GitCompareArrows,
    group: 'SCHOOL PERFORMANCE',
  },
  {
    id: 'subjects',
    label: 'Subject Analysis',
    shortLabel: 'Subjects',
    icon: BookOpen,
    group: 'SUBJECTS & CHARTS',
  },
  {
    id: 'charts',
    label: 'Candidature & Charts',
    shortLabel: 'Charts',
    icon: PieChart,
    group: 'SUBJECTS & CHARTS',
  },
  {
    id: 'moderation',
    label: 'Exam Moderation',
    shortLabel: 'Moderation',
    icon: ClipboardCheck,
    group: 'GOVERNANCE',
  },
];

type RankSortKey =
  | 'passRate'
  | 'meanScore'
  | 'boysPassRate'
  | 'girlsPassRate'
  | 'lowestAbsenteeism';

interface ComputedSchoolRow extends SchoolExamStat {
  curriculum: CurriculumFramework;
  enteredTotal: number;
  satTotal: number;
  absentTotal: number;
  absenteeismRate: number;
  passedTotal: number;
  passRate: number;
  boysPassRate: number | null;
  girlsPassRate: number | null;
}

interface AggregatedSubjectRow {
  subject: string;
  track: EducationTrack;
  schoolsReporting: number;
  enteredBoys: number;
  enteredGirls: number;
  enteredTotal: number;
  satBoys: number;
  satGirls: number;
  satTotal: number;
  absentTotal: number;
  absenteeismRate: number;
  passedBoys: number;
  passedGirls: number;
  passedTotal: number;
  boysPassRate: number | null;
  girlsPassRate: number | null;
  passRate: number;
  meanScore: number;
  distinctions: number;
  merits: number;
  credits: number;
  passes: number;
  fails: number;
}

const round1 = (val: number): number => Math.round(val * 10) / 10;

function computeSchoolMetrics(stat: SchoolExamStat): ComputedSchoolRow {
  const enteredTotal = stat.enteredBoys + stat.enteredGirls;
  const satTotal = stat.satBoys + stat.satGirls;
  const absentTotal = stat.absentBoys + stat.absentGirls;
  const passedTotal = stat.passedBoys + stat.passedGirls;
  return {
    ...stat,
    curriculum: inferCurriculumFramework(stat.track, stat.gradeLevel),
    enteredTotal,
    satTotal,
    absentTotal,
    absenteeismRate: enteredTotal > 0 ? round1((absentTotal / enteredTotal) * 100) : 0,
    passedTotal,
    passRate: satTotal > 0 ? round1((passedTotal / satTotal) * 100) : 0,
    boysPassRate: stat.satBoys > 0 ? round1((stat.passedBoys / stat.satBoys) * 100) : null,
    girlsPassRate: stat.satGirls > 0 ? round1((stat.passedGirls / stat.satGirls) * 100) : null,
  };
}

function formatPct(val: number | null): string {
  return val === null ? 'N/A' : `${val.toFixed(1)}%`;
}

export default function DebsPortal() {
  const { db, currentUser, updateModeration, notify } = useAppDatabase();
  const [activeTab, setActiveTab] = useState('district_analysis');
  const [districtFilter, setDistrictFilter] = useState(currentUser?.district ?? 'All');
  const [trackFilter, setTrackFilter] = useState<'all' | EducationTrack>('all');
  const [curriculumFilter, setCurriculumFilter] = useState<'all' | CurriculumFramework>('all');
  const [termFilter, setTermFilter] = useState<'Term 1' | 'Term 2' | 'Term 3'>(db.calendar.currentTerm);
  const [consolidatedSearch, setConsolidatedSearch] = useState('');
  const debouncedConsolidatedSearch = useDebouncedValue(consolidatedSearch, 180);
  const [rankSort, setRankSort] = useState<RankSortKey>('passRate');
  const [subjectSchoolFilter, setSubjectSchoolFilter] = useState<string>('all');
  const [comparedIds, setComparedIds] = useState<string[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const districts = useMemo(
    () => [
      'All',
      ...Array.from(
        new Set([
          ...db.schools.map((s) => s.district),
          ...db.schoolExamStats.map((s) => s.district),
        ])
      ).sort(),
    ],
    [db.schools, db.schoolExamStats]
  );

  const filteredSchoolStats = useMemo<ComputedSchoolRow[]>(() => {
    return db.schoolExamStats
      .filter((s) =>
        districtFilter === 'All' ? true : s.district.toLowerCase() === districtFilter.toLowerCase()
      )
      .filter((s) => (trackFilter === 'all' ? true : s.track === trackFilter))
      .filter((s) =>
        curriculumFilter === 'all'
          ? true
          : inferCurriculumFramework(s.track, s.gradeLevel) === curriculumFilter
      )
      .filter((s) => s.term === termFilter)
      .map(computeSchoolMetrics);
  }, [db.schoolExamStats, districtFilter, trackFilter, curriculumFilter, termFilter]);

  // Keep compared school selection sensible whenever district/track filters change
  useEffect(() => {
    const validIds = new Set(filteredSchoolStats.map((s) => s.id));
    setComparedIds((prev) => {
      const kept = prev.filter((id) => validIds.has(id));
      if (kept.length >= 2) return kept;
      const sorted = [...filteredSchoolStats].sort((a, b) => b.passRate - a.passRate);
      if (sorted.length === 0) return [];
      if (sorted.length <= 3) return sorted.map((s) => s.id);
      const midIndex = Math.floor(sorted.length / 2);
      return [sorted[0].id, sorted[midIndex].id, sorted[sorted.length - 1].id];
    });
  }, [filteredSchoolStats]);

  // District Aggregate KPIs
  const districtTotals = useMemo(() => {
    const totals = filteredSchoolStats.reduce(
      (acc, s) => {
        acc.enteredBoys += s.enteredBoys;
        acc.enteredGirls += s.enteredGirls;
        acc.enteredTotal += s.enteredTotal;
        acc.satBoys += s.satBoys;
        acc.satGirls += s.satGirls;
        acc.satTotal += s.satTotal;
        acc.absentBoys += s.absentBoys;
        acc.absentGirls += s.absentGirls;
        acc.absentTotal += s.absentTotal;
        acc.passedBoys += s.passedBoys;
        acc.passedGirls += s.passedGirls;
        acc.passedTotal += s.passedTotal;
        acc.distinctions += s.distinctions;
        acc.merits += s.merits;
        acc.credits += s.credits;
        acc.passes += s.passes;
        acc.fails += s.fails;
        acc.weightedMeanSum += s.meanScore * s.satTotal;
        return acc;
      },
      {
        enteredBoys: 0,
        enteredGirls: 0,
        enteredTotal: 0,
        satBoys: 0,
        satGirls: 0,
        satTotal: 0,
        absentBoys: 0,
        absentGirls: 0,
        absentTotal: 0,
        passedBoys: 0,
        passedGirls: 0,
        passedTotal: 0,
        distinctions: 0,
        merits: 0,
        credits: 0,
        passes: 0,
        fails: 0,
        weightedMeanSum: 0,
      }
    );

    return {
      ...totals,
      schoolCount: filteredSchoolStats.length,
      absenteeismRate:
        totals.enteredTotal > 0 ? round1((totals.absentTotal / totals.enteredTotal) * 100) : 0,
      boysAbsenteeismRate:
        totals.enteredBoys > 0 ? round1((totals.absentBoys / totals.enteredBoys) * 100) : null,
      girlsAbsenteeismRate:
        totals.enteredGirls > 0 ? round1((totals.absentGirls / totals.enteredGirls) * 100) : null,
      passRate: totals.satTotal > 0 ? round1((totals.passedTotal / totals.satTotal) * 100) : 0,
      boysPassRate:
        totals.satBoys > 0 ? round1((totals.passedBoys / totals.satBoys) * 100) : null,
      girlsPassRate:
        totals.satGirls > 0 ? round1((totals.passedGirls / totals.satGirls) * 100) : null,
      meanScore:
        totals.satTotal > 0 ? round1(totals.weightedMeanSum / totals.satTotal) : 0,
    };
  }, [filteredSchoolStats]);

  // Primary vs Secondary Track Summary & CBC vs OBC Curriculum Summary
  const trackSummaries = useMemo(() => {
    return (['primary', 'secondary'] as const).map((track) => {
      const rows = filteredSchoolStats.filter((s) => s.track === track);
      const entered = rows.reduce((a, b) => a + b.enteredTotal, 0);
      const sat = rows.reduce((a, b) => a + b.satTotal, 0);
      const absent = rows.reduce((a, b) => a + b.absentTotal, 0);
      const passed = rows.reduce((a, b) => a + b.passedTotal, 0);
      const meanWeighted = rows.reduce((a, b) => a + b.meanScore * b.satTotal, 0);
      return {
        track,
        label:
          track === 'primary'
            ? 'Primary Level (CBC G1–6 · OBC G1–7)'
            : 'Secondary Level (CBC Forms 1–6 · OBC G10–12)',
        schools: rows.length,
        entered,
        sat,
        absent,
        absenteeismRate: entered > 0 ? round1((absent / entered) * 100) : 0,
        passRate: sat > 0 ? round1((passed / sat) * 100) : 0,
        meanScore: sat > 0 ? round1(meanWeighted / sat) : 0,
      };
    });
  }, [filteredSchoolStats]);

  const curriculumSummaries = useMemo(() => {
    return (['cbc', 'obc'] as const).map((curr) => {
      const rows = filteredSchoolStats.filter((s) => s.curriculum === curr);
      const entered = rows.reduce((a, b) => a + b.enteredTotal, 0);
      const sat = rows.reduce((a, b) => a + b.satTotal, 0);
      const absent = rows.reduce((a, b) => a + b.absentTotal, 0);
      const passed = rows.reduce((a, b) => a + b.passedTotal, 0);
      const meanWeighted = rows.reduce((a, b) => a + b.meanScore * b.satTotal, 0);
      return {
        curriculum: curr,
        title:
          curr === 'cbc'
            ? 'Competence-Based Curriculum (CBC · Forms 1–6 / G1–6)'
            : 'Outcome-Based Curriculum (OBC · Grades 10–12 / G7 until 2028)',
        schools: rows.length,
        entered,
        sat,
        absent,
        absenteeismRate: entered > 0 ? round1((absent / entered) * 100) : 0,
        passRate: sat > 0 ? round1((passed / sat) * 100) : 0,
        meanScore: sat > 0 ? round1(meanWeighted / sat) : 0,
      };
    });
  }, [filteredSchoolStats]);

  const bandLabels = useMemo(() => {
    if (curriculumFilter === 'cbc') {
      return {
        b1: 'G1 Outstanding',
        b2: 'G2 Advanced',
        b3: 'G3 Basic',
        b4: 'G4 Satisfactory',
        b5: 'G5 Unsatisfactory',
        compactHeader: 'G1 Out / G2 Adv / G3 Bas / G4 Sat / G5 Uns',
        subtitle: 'ECZ CBC competence bands across Grade 1 (70–100%) through Grade 5 (0–39%)',
        kpiHighlight: 'Outstanding · Advanced',
      };
    }
    if (curriculumFilter === 'obc') {
      return {
        b1: 'Distinction (G1–2)',
        b2: 'Merit (G3–4)',
        b3: 'Credit (G5–6)',
        b4: 'Satisfactory Pass (G7–8)',
        b5: 'Unsatisfactory Fail (G9)',
        compactHeader: 'Dist / Mer / Cred / Sat Pass / Fail',
        subtitle: 'ECZ OBC 9-point grade bands (Grades 10–12 & Primary Grade 7)',
        kpiHighlight: 'Distinctions · Merits',
      };
    }
    return {
      b1: 'Distinction / Outstanding',
      b2: 'Merit / Advanced',
      b3: 'Credit / Basic',
      b4: 'Satisfactory / Pass',
      b5: 'Unsatisfactory / Fail',
      compactHeader: 'G1-Dist / G2-Mer / G3-Cred / Sat-Pass / Fail',
      subtitle: 'Combined CBC (Grades 1–5) and OBC (Grades 1–9) candidate distribution',
      kpiHighlight: 'Top Band · 2nd Band',
    };
  }, [curriculumFilter]);

  // Consolidated Table Filtering
  const consolidatedRows = useMemo(() => {
    const q = debouncedConsolidatedSearch.trim().toLowerCase();
    if (!q) return filteredSchoolStats;
    return filteredSchoolStats.filter(
      (s) =>
        s.schoolName.toLowerCase().includes(q) ||
        s.schoolCode.toLowerCase().includes(q) ||
        s.gradeLevel.toLowerCase().includes(q) ||
        s.curriculum.toLowerCase().includes(q)
    );
  }, [filteredSchoolStats, debouncedConsolidatedSearch]);

  // Top Highest, Top Lowest & Full Performance Ranking
  const topHighestSchools = useMemo(() => {
    const sorted = [...filteredSchoolStats]
      .sort((a, b) => b.passRate - a.passRate || b.meanScore - a.meanScore)
      .slice(0, 4);
    const ranks = computeCompetitionRanks(sorted, (s) => s.passRate * 1000 + s.meanScore);
    return sorted.map((school, idx) => ({ school, rank: ranks[idx] ?? idx + 1 }));
  }, [filteredSchoolStats]);

  const topLowestSchools = useMemo(() => {
    const sorted = [...filteredSchoolStats]
      .sort((a, b) => a.passRate - b.passRate || a.meanScore - b.meanScore)
      .slice(0, 4);
    const ranks = computeCompetitionRanks(sorted, (s) => s.passRate * 1000 + s.meanScore, true);
    return sorted.map((school, idx) => ({ school, rank: ranks[idx] ?? idx + 1 }));
  }, [filteredSchoolStats]);

  const rankedSchools = useMemo(() => {
    const sorted = [...filteredSchoolStats].sort((a, b) => {
      switch (rankSort) {
        case 'meanScore':
          return b.meanScore - a.meanScore || b.passRate - a.passRate;
        case 'boysPassRate':
          return (b.boysPassRate ?? -1) - (a.boysPassRate ?? -1);
        case 'girlsPassRate':
          return (b.girlsPassRate ?? -1) - (a.girlsPassRate ?? -1);
        case 'lowestAbsenteeism':
          return a.absenteeismRate - b.absenteeismRate || b.passRate - a.passRate;
        case 'passRate':
        default:
          return b.passRate - a.passRate || b.meanScore - a.meanScore;
      }
    });

    const ranks = computeCompetitionRanks(
      sorted,
      (s) => {
        switch (rankSort) {
          case 'meanScore':
            return s.meanScore * 1000 + s.passRate;
          case 'boysPassRate':
            return s.boysPassRate ?? null;
          case 'girlsPassRate':
            return s.girlsPassRate ?? null;
          case 'lowestAbsenteeism':
            return s.absenteeismRate * 1000 - s.passRate;
          case 'passRate':
          default:
            return s.passRate * 1000 + s.meanScore;
        }
      },
      rankSort === 'lowestAbsenteeism'
    );

    return sorted.map((school, idx) => ({ school, rank: ranks[idx] }));
  }, [filteredSchoolStats, rankSort]);

  // Filtered Subject Stats & District Aggregation
  const availableSubjectSchools = useMemo(() => {
    const map = new Map<number, string>();
    db.subjectExamStats
      .filter((s) =>
        districtFilter === 'All' ? true : s.district.toLowerCase() === districtFilter.toLowerCase()
      )
      .filter((s) => (trackFilter === 'all' ? true : s.track === trackFilter))
      .filter((s) => s.term === termFilter)
      .forEach((s) => map.set(s.schoolId, s.schoolName));
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [db.subjectExamStats, districtFilter, trackFilter, termFilter]);

  const filteredRawSubjects = useMemo<SubjectExamStat[]>(() => {
    return db.subjectExamStats
      .filter((s) =>
        districtFilter === 'All' ? true : s.district.toLowerCase() === districtFilter.toLowerCase()
      )
      .filter((s) => (trackFilter === 'all' ? true : s.track === trackFilter))
      .filter((s) => s.term === termFilter)
      .filter((s) =>
        subjectSchoolFilter === 'all' ? true : String(s.schoolId) === subjectSchoolFilter
      );
  }, [db.subjectExamStats, districtFilter, trackFilter, termFilter, subjectSchoolFilter]);

  const aggregatedSubjects = useMemo<AggregatedSubjectRow[]>(() => {
    const grouped = new Map<string, SubjectExamStat[]>();
    filteredRawSubjects.forEach((row) => {
      const key = `${row.subject}__${row.track}`;
      const list = grouped.get(key) ?? [];
      list.push(row);
      grouped.set(key, list);
    });

    const rows: AggregatedSubjectRow[] = [];
    grouped.forEach((list) => {
      const first = list[0];
      const enteredBoys = list.reduce((a, b) => a + b.enteredBoys, 0);
      const enteredGirls = list.reduce((a, b) => a + b.enteredGirls, 0);
      const enteredTotal = enteredBoys + enteredGirls;
      const satBoys = list.reduce((a, b) => a + b.satBoys, 0);
      const satGirls = list.reduce((a, b) => a + b.satGirls, 0);
      const satTotal = satBoys + satGirls;
      const absentTotal = enteredTotal - satTotal;
      const passedBoys = list.reduce((a, b) => a + b.passedBoys, 0);
      const passedGirls = list.reduce((a, b) => a + b.passedGirls, 0);
      const passedTotal = passedBoys + passedGirls;
      const weightedMean = list.reduce((a, b) => a + b.meanScore * (b.satBoys + b.satGirls), 0);

      rows.push({
        subject: first.subject,
        track: first.track,
        schoolsReporting: new Set(list.map((x) => x.schoolId)).size,
        enteredBoys,
        enteredGirls,
        enteredTotal,
        satBoys,
        satGirls,
        satTotal,
        absentTotal,
        absenteeismRate: enteredTotal > 0 ? round1((absentTotal / enteredTotal) * 100) : 0,
        passedBoys,
        passedGirls,
        passedTotal,
        boysPassRate: satBoys > 0 ? round1((passedBoys / satBoys) * 100) : null,
        girlsPassRate: satGirls > 0 ? round1((passedGirls / satGirls) * 100) : null,
        passRate: satTotal > 0 ? round1((passedTotal / satTotal) * 100) : 0,
        meanScore: satTotal > 0 ? round1(weightedMean / satTotal) : 0,
        distinctions: list.reduce((a, b) => a + b.distinctions, 0),
        merits: list.reduce((a, b) => a + b.merits, 0),
        credits: list.reduce((a, b) => a + b.credits, 0),
        passes: list.reduce((a, b) => a + b.passes, 0),
        fails: list.reduce((a, b) => a + b.fails, 0),
      });
    });

    return rows.sort((a, b) => b.passRate - a.passRate);
  }, [filteredRawSubjects]);

  // Compared Schools
  const comparedSchools = useMemo(
    () => filteredSchoolStats.filter((s) => comparedIds.includes(s.id)),
    [filteredSchoolStats, comparedIds]
  );

  const comparedSubjectsOverlap = useMemo(() => {
    const selectedSchoolIds = new Set(comparedSchools.map((s) => s.schoolId));
    const subjectsSet = new Set<string>();
    const lookup = new Map<string, SubjectExamStat>();

    db.subjectExamStats
      .filter((s) => s.term === termFilter && selectedSchoolIds.has(s.schoolId))
      .forEach((row) => {
        subjectsSet.add(row.subject);
        lookup.set(`${row.schoolId}__${row.subject}`, row);
      });

    return {
      subjects: Array.from(subjectsSet).sort(),
      lookup,
    };
  }, [db.subjectExamStats, comparedSchools, termFilter]);

  const toggleComparedSchool = (id: string) => {
    setComparedIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 2) {
          notify('Select at least 2 schools to compare.', 'warning');
          return prev;
        }
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 4) {
        notify('You can compare up to 4 schools side by side.', 'warning');
        return prev;
      }
      return [...prev, id];
    });
  };

  // Moderations
  const districtModerations = useMemo(
    () =>
      db.moderations
        .filter((m) =>
          districtFilter === 'All' ? true : m.district.toLowerCase() === districtFilter.toLowerCase()
        )
        .filter((m) => (trackFilter === 'all' ? true : m.track === trackFilter))
        .filter((m) => m.term === termFilter),
    [db.moderations, districtFilter, trackFilter, termFilter]
  );

  // CSV Exports
  const exportConsolidatedCsv = () => {
    const headers = [
      'school_code',
      'school_name',
      'district',
      'curriculum',
      'track',
      'grade_level',
      'term',
      'entered_boys',
      'entered_girls',
      'entered_total',
      'sat_boys',
      'sat_girls',
      'sat_total',
      'absent_boys',
      'absent_girls',
      'absent_total',
      'absenteeism_pct',
      'passed_boys',
      'passed_girls',
      'passed_total',
      'boys_pass_pct',
      'girls_pass_pct',
      'overall_pass_pct',
      'mean_score_pct',
      'band_1_distinction_or_outstanding',
      'band_2_merit_or_advanced',
      'band_3_credit_or_basic',
      'band_4_satisfactory_pass',
      'band_5_unsatisfactory_fail',
    ];

    const rows = filteredSchoolStats.map((s) => [
      s.schoolCode,
      s.schoolName,
      s.district,
      s.curriculum.toUpperCase(),
      s.track,
      s.gradeLevel,
      s.term,
      s.enteredBoys,
      s.enteredGirls,
      s.enteredTotal,
      s.satBoys,
      s.satGirls,
      s.satTotal,
      s.absentBoys,
      s.absentGirls,
      s.absentTotal,
      s.absenteeismRate,
      s.passedBoys,
      s.passedGirls,
      s.passedTotal,
      s.boysPassRate ?? 'N/A',
      s.girlsPassRate ?? 'N/A',
      s.passRate,
      s.meanScore,
      s.distinctions,
      s.merits,
      s.credits,
      s.passes,
      s.fails,
    ]);

    triggerFileDownload(
      `debs-${districtFilter.toLowerCase()}-consolidated-${termFilter.replace(' ', '-').toLowerCase()}.csv`,
      toCsvString(headers, rows),
      'text/csv;charset=utf-8'
    );
    notify(`Exported District Consolidated Workbook (${districtFilter}).`, 'success');
  };

  const exportSubjectAnalysisCsv = () => {
    const headers = [
      'subject',
      'track',
      'schools_reporting',
      'entered_boys',
      'entered_girls',
      'entered_total',
      'sat_boys',
      'sat_girls',
      'sat_total',
      'absent_total',
      'absenteeism_pct',
      'passed_boys',
      'passed_girls',
      'passed_total',
      'boys_pass_pct',
      'girls_pass_pct',
      'overall_pass_pct',
      'mean_score_pct',
      'distinctions',
      'merits',
      'credits',
      'passes',
      'fails',
    ];
    const rows = aggregatedSubjects.map((r) => [
      r.subject,
      r.track,
      r.schoolsReporting,
      r.enteredBoys,
      r.enteredGirls,
      r.enteredTotal,
      r.satBoys,
      r.satGirls,
      r.satTotal,
      r.absentTotal,
      r.absenteeismRate,
      r.passedBoys,
      r.passedGirls,
      r.passedTotal,
      r.boysPassRate ?? 'N/A',
      r.girlsPassRate ?? 'N/A',
      r.passRate,
      r.meanScore,
      r.distinctions,
      r.merits,
      r.credits,
      r.passes,
      r.fails,
    ]);
    triggerFileDownload(
      `debs-${districtFilter.toLowerCase()}-subject-analysis-${termFilter.replace(' ', '-').toLowerCase()}.csv`,
      toCsvString(headers, rows),
      'text/csv;charset=utf-8'
    );
    notify(`Exported Subject Analysis CSV (${districtFilter}).`, 'success');
  };

  const maxAbsenteeismScale = useMemo(() => {
    const peak = Math.max(10, ...filteredSchoolStats.map((s) => s.absenteeismRate));
    return Math.min(100, Math.ceil(peak / 5) * 5 + 5);
  }, [filteredSchoolStats]);

  return (
    <AppShell
      navItems={NAV_ITEMS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      portalTitle="District Education Board (DEBS)"
      portalSubtitle="District Examination Analysis Workbook, Rankings, Subject Breakdown & Moderation"
    >
      <div className="space-y-6">
        <DashboardHeader
          scopeLabel={districtFilter === 'All' ? 'District Education Tier' : `${districtFilter} District`}
          metaText={`${termFilter} · ${db.calendar.academicYear}`}
          title="District Examination & Moderation Dashboard"
          subtitle="Review district pass rates, gender parity, CBC & OBC cohort breakdowns, subject gaps, and moderation submissions."
          actions={
            <>
              <button
                type="button"
                disabled={filteredSchoolStats.length === 0}
                onClick={exportConsolidatedCsv}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                Consolidated CSV
              </button>
              <button
                type="button"
                disabled={aggregatedSubjects.length === 0}
                onClick={exportSubjectAnalysisCsv}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                Subjects CSV
              </button>
            </>
          }
        />

        {/* Global Workbook Filter Toolbar */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-wrap items-center gap-3">
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
            District
            <select
              value={districtFilter}
              onChange={(e) => {
                setDistrictFilter(e.target.value);
                setSubjectSchoolFilter('all');
              }}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              {districts.map((d) => (
                <option key={d} value={d}>
                  {d === 'All' ? 'All Districts' : `${d} District`}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
            Level
            <select
              value={trackFilter}
              onChange={(e) => setTrackFilter(e.target.value as 'all' | EducationTrack)}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              <option value="all">Primary & Secondary</option>
              <option value="primary">Primary (CBC G1–6 · OBC G1–7)</option>
              <option value="secondary">Secondary (CBC Forms 1–6 · OBC G10–12)</option>
            </select>
          </label>

          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
            Curriculum
            <select
              value={curriculumFilter}
              onChange={(e) => setCurriculumFilter(e.target.value as 'all' | CurriculumFramework)}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              <option value="all">All Curricula (OBC & CBC)</option>
              <option value="cbc">CBC (Forms 1–6 · G1–6)</option>
              <option value="obc">OBC (Grades 10–12 · G7)</option>
            </select>
          </label>

          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
            Term
            <select
              value={termFilter}
              onChange={(e) => setTermFilter(e.target.value as 'Term 1' | 'Term 2' | 'Term 3')}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              <option value="Term 1">Term 1 ({db.calendar.academicYear})</option>
              <option value="Term 2">Term 2 ({db.calendar.academicYear})</option>
              <option value="Term 3">Term 3 ({db.calendar.academicYear})</option>
            </select>
          </label>
        </div>

        {/* Empty State */}
        {filteredSchoolStats.length === 0 && activeTab !== 'moderation' && (
          <EmptyState
            icon={BarChart3}
            title={`No examination records for ${districtFilter === 'All' ? 'any district' : `${districtFilter} District`} (${termFilter})`}
            description="Once registered schools upload and submit moderated examination batches, pass-rate analytics, gender parity tables, rankings, and subject breakdowns will appear here."
            secondaryAction={
              <div className="flex flex-wrap items-center justify-center gap-2">
                {curriculumFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setCurriculumFilter('all')}
                    className="min-h-[38px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
                  >
                    Show All Curricula
                  </button>
                )}
                {districtFilter !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setDistrictFilter('All')}
                    className="min-h-[38px] px-4 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                  >
                    View All Districts
                  </button>
                )}
              </div>
            }
          />
        )}

        {/* 1. DISTRICT ANALYSIS */}
        {activeTab === 'district_analysis' && filteredSchoolStats.length > 0 && (
          <div className="space-y-6">
            {/* Top District KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Candidates Entered
                </p>
                <p className="text-2xl font-extrabold font-mono-num text-slate-900 dark:text-white">
                  {districtTotals.enteredTotal.toLocaleString()}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  {districtTotals.schoolCount} schools · {districtTotals.enteredBoys}B / {districtTotals.enteredGirls}G
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Sat & Absenteeism Rate
                </p>
                <p className="text-2xl font-extrabold font-mono-num text-slate-900 dark:text-white">
                  {districtTotals.satTotal.toLocaleString()}{' '}
                  <span className="text-sm font-bold text-amber-600 dark:text-amber-400">
                    ({districtTotals.absenteeismRate}% abs)
                  </span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  {districtTotals.absentTotal} absent ({districtTotals.absentBoys}B / {districtTotals.absentGirls}G)
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  District Pass Rate
                </p>
                <p className="text-2xl font-extrabold font-mono-num text-blue-700 dark:text-blue-400">
                  {districtTotals.passRate}%
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  Boys {formatPct(districtTotals.boysPassRate)} · Girls {formatPct(districtTotals.girlsPassRate)}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Mean Score & Quality Passes
                </p>
                <p className="text-2xl font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400">
                  {districtTotals.meanScore}%
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  {districtTotals.distinctions} / {districtTotals.merits} ({bandLabels.kpiHighlight})
                </p>
              </div>
            </div>

            {/* Grade Quality Distribution */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    District Quality & Grade Distribution ({districtFilter})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {bandLabels.subtitle}
                  </p>
                </div>
                <span className="text-xs font-mono-num font-bold text-slate-700 dark:text-slate-200">
                  {districtTotals.passedTotal} Passed / {districtTotals.satTotal} Sat
                </span>
              </div>
              <StackedDistributionBar
                segments={[
                  { label: bandLabels.b1, count: districtTotals.distinctions, colorClass: 'bg-emerald-600 dark:bg-emerald-500' },
                  { label: bandLabels.b2, count: districtTotals.merits, colorClass: 'bg-blue-600 dark:bg-blue-500' },
                  { label: bandLabels.b3, count: districtTotals.credits, colorClass: 'bg-cyan-600 dark:bg-cyan-500' },
                  { label: bandLabels.b4, count: districtTotals.passes, colorClass: 'bg-amber-500 dark:bg-amber-400' },
                  { label: bandLabels.b5, count: districtTotals.fails, colorClass: 'bg-red-500 dark:bg-red-500' },
                ]}
              />
            </div>

            {/* Gender Analysis Table + Primary vs Secondary Split */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Gender Parity Analysis (Boys vs Girls)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Comparison of registration, attendance, absenteeism, and pass rates by gender
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th className="py-2 pr-3 font-semibold">Cohort</th>
                        <th className="py-2 px-2 text-right font-semibold">Entered</th>
                        <th className="py-2 px-2 text-right font-semibold">Sat</th>
                        <th className="py-2 px-2 text-right font-semibold">Absent</th>
                        <th className="py-2 px-2 text-right font-semibold">Abs %</th>
                        <th className="py-2 px-2 text-right font-semibold">Passed</th>
                        <th className="py-2 pl-2 text-right font-semibold">Pass %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num">
                      <tr>
                        <td className="py-2.5 pr-3 font-sans font-semibold text-blue-700 dark:text-blue-400">
                          Boys (Male)
                        </td>
                        <td className="py-2.5 px-2 text-right">{districtTotals.enteredBoys}</td>
                        <td className="py-2.5 px-2 text-right">{districtTotals.satBoys}</td>
                        <td className="py-2.5 px-2 text-right">{districtTotals.absentBoys}</td>
                        <td className="py-2.5 px-2 text-right text-amber-700 dark:text-amber-400">
                          {formatPct(districtTotals.boysAbsenteeismRate)}
                        </td>
                        <td className="py-2.5 px-2 text-right">{districtTotals.passedBoys}</td>
                        <td className="py-2.5 pl-2 text-right font-bold text-slate-900 dark:text-white">
                          {formatPct(districtTotals.boysPassRate)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 font-sans font-semibold text-cyan-700 dark:text-cyan-400">
                          Girls (Female)
                        </td>
                        <td className="py-2.5 px-2 text-right">{districtTotals.enteredGirls}</td>
                        <td className="py-2.5 px-2 text-right">{districtTotals.satGirls}</td>
                        <td className="py-2.5 px-2 text-right">{districtTotals.absentGirls}</td>
                        <td className="py-2.5 px-2 text-right text-amber-700 dark:text-amber-400">
                          {formatPct(districtTotals.girlsAbsenteeismRate)}
                        </td>
                        <td className="py-2.5 px-2 text-right">{districtTotals.passedGirls}</td>
                        <td className="py-2.5 pl-2 text-right font-bold text-slate-900 dark:text-white">
                          {formatPct(districtTotals.girlsPassRate)}
                        </td>
                      </tr>
                      <tr className="bg-slate-50 dark:bg-slate-800/50 font-bold">
                        <td className="py-2.5 pr-3 font-sans text-slate-900 dark:text-white">
                          District Total
                        </td>
                        <td className="py-2.5 px-2 text-right">{districtTotals.enteredTotal}</td>
                        <td className="py-2.5 px-2 text-right">{districtTotals.satTotal}</td>
                        <td className="py-2.5 px-2 text-right">{districtTotals.absentTotal}</td>
                        <td className="py-2.5 px-2 text-right">{districtTotals.absenteeismRate}%</td>
                        <td className="py-2.5 px-2 text-right">{districtTotals.passedTotal}</td>
                        <td className="py-2.5 pl-2 text-right text-blue-700 dark:text-blue-400">
                          {districtTotals.passRate}%
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Education Track Summary (Primary vs Secondary)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Segmented performance overview across Primary (CBC G1–6 / OBC G1–7) and Secondary (CBC Forms 1–6 / OBC G10–12)
                  </p>
                </div>
                <div className="space-y-3">
                  {trackSummaries.map((tr) => (
                    <div
                      key={tr.track}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {tr.label}
                        </span>
                        <span className="text-xs font-mono-num font-bold text-blue-700 dark:text-blue-400">
                          {tr.schools} school(s)
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-xs">
                        <div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Entered / Sat</p>
                          <p className="font-mono-num font-bold text-slate-900 dark:text-white">
                            {tr.entered} / {tr.sat}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Absenteeism</p>
                          <p className="font-mono-num font-bold text-amber-700 dark:text-amber-400">
                            {tr.absenteeismRate}%
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Pass Rate</p>
                          <p className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                            {tr.passRate}%
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Mean Score</p>
                          <p className="font-mono-num font-bold text-slate-900 dark:text-white">
                            {tr.meanScore}%
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Zambian Curriculum Cohort Analysis (CBC vs OBC) & Official Grading Scales */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Curriculum Cohort Breakdown (CBC vs OBC)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Dual-curriculum analysis across Competence-Based Curriculum (Forms 1–6 / G1–6) and Outcome-Based Curriculum (Grades 10–12 / G7 until 2028)
                  </p>
                </div>
                <div className="space-y-3">
                  {curriculumSummaries.map((cs) => (
                    <div
                      key={cs.curriculum}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {cs.title}
                        </span>
                        <span className="text-xs font-mono-num font-bold text-blue-700 dark:text-blue-400">
                          {cs.schools} batch(es)
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-xs">
                        <div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Entered / Sat</p>
                          <p className="font-mono-num font-bold text-slate-900 dark:text-white">
                            {cs.entered} / {cs.sat}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Absenteeism</p>
                          <p className="font-mono-num font-bold text-amber-700 dark:text-amber-400">
                            {cs.absenteeismRate}%
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Pass Rate</p>
                          <p className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                            {cs.passRate}%
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Mean Score</p>
                          <p className="font-mono-num font-bold text-slate-900 dark:text-white">
                            {cs.meanScore}%
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Official ECZ Grading Scales (CBC & OBC)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    District moderation reference benchmarks for Secondary Forms 1–6 (CBC) and Grades 10–12 (OBC)
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
                    <p className="text-xs font-bold text-blue-700 dark:text-blue-400">
                      CBC (Forms 1–6 · Grades 1–5)
                    </p>
                    <div className="space-y-1 text-[11px]">
                      {CBC_SECONDARY_SCALE.map((band) => (
                        <div key={band.gradeCode} className="flex items-center justify-between gap-2">
                          <span className="font-mono-num text-slate-600 dark:text-slate-300">
                            {band.range}
                          </span>
                          <span
                            className={`font-semibold ${
                              band.passed
                                ? 'text-slate-900 dark:text-white'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            Grade {band.gradeCode} – {band.description}
                          </span>
                        </div>
                      ))}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200 dark:border-slate-700">
                      Certificate rule: Satisfactory (≥40%) in 6 subjects incl. English with ≥1 Basic (≥50%), OR 5 subjects incl. English with ≥2 Basic.
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
                    <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      OBC (Grades 10–12 · Grades 1–9)
                    </p>
                    <div className="space-y-1 text-[11px]">
                      {OBC_SECONDARY_SCALE.map((band) => (
                        <div key={band.gradeCode} className="flex items-center justify-between gap-2">
                          <span className="font-mono-num text-slate-600 dark:text-slate-300">
                            {band.range}
                          </span>
                          <span
                            className={`font-semibold ${
                              band.passed
                                ? 'text-slate-900 dark:text-white'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            Grade {band.gradeCode} – {band.description}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 2. DISTRICT CONSOLIDATED MATRIX */}
        {activeTab === 'consolidated' && filteredSchoolStats.length > 0 && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  District Consolidated Examination Sheet ({districtFilter})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Full school-by-school workbook across Entered, Sat, Absent, Absenteeism %, Pass Rates, Mean Score, and Grade Bands
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={consolidatedSearch}
                    onChange={(e) => setConsolidatedSearch(e.target.value)}
                    placeholder="Filter school or code..."
                    aria-label="Filter consolidated schools"
                    className="min-h-[36px] pl-8 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={exportConsolidatedCsv}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-[11px] text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-2.5 px-3 font-bold sticky left-0 bg-slate-100 dark:bg-slate-800 z-10 min-w-[180px]">
                      School / Grade
                    </th>
                    <th className="py-2.5 px-2 text-right font-bold" colSpan={3}>
                      Entered (B / G / Tot)
                    </th>
                    <th className="py-2.5 px-2 text-right font-bold" colSpan={3}>
                      Sat (B / G / Tot)
                    </th>
                    <th className="py-2.5 px-2 text-right font-bold" colSpan={2}>
                      Absent / %
                    </th>
                    <th className="py-2.5 px-2 text-right font-bold" colSpan={3}>
                      Pass % (B / G / All)
                    </th>
                    <th className="py-2.5 px-2 text-right font-bold">Mean</th>
                    <th className="py-2.5 px-3 text-right font-bold">{bandLabels.compactHeader}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num">
                  {consolidatedRows.map((s) => (
                    <tr
                      key={s.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-3 font-sans sticky left-0 bg-white dark:bg-slate-900 z-10">
                        <p className="font-bold text-slate-900 dark:text-white truncate max-w-[200px]">
                          {s.schoolName}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          {s.schoolCode} · {s.curriculum.toUpperCase()} · {s.gradeLevel} ·{' '}
                          {s.track === 'primary' ? 'Primary' : 'Secondary'}
                        </p>
                      </td>
                      <td className="py-2.5 px-1.5 text-right text-slate-600 dark:text-slate-300">{s.enteredBoys}</td>
                      <td className="py-2.5 px-1.5 text-right text-slate-600 dark:text-slate-300">{s.enteredGirls}</td>
                      <td className="py-2.5 px-2 text-right font-bold text-slate-900 dark:text-white">{s.enteredTotal}</td>

                      <td className="py-2.5 px-1.5 text-right text-slate-600 dark:text-slate-300">{s.satBoys}</td>
                      <td className="py-2.5 px-1.5 text-right text-slate-600 dark:text-slate-300">{s.satGirls}</td>
                      <td className="py-2.5 px-2 text-right font-bold text-slate-900 dark:text-white">{s.satTotal}</td>

                      <td className="py-2.5 px-1.5 text-right text-slate-600 dark:text-slate-300">{s.absentTotal}</td>
                      <td className="py-2.5 px-2 text-right font-semibold text-amber-700 dark:text-amber-400">
                        {s.absenteeismRate}%
                      </td>

                      <td className="py-2.5 px-1.5 text-right">{formatPct(s.boysPassRate)}</td>
                      <td className="py-2.5 px-1.5 text-right">{formatPct(s.girlsPassRate)}</td>
                      <td
                        className={`py-2.5 px-2 text-right font-bold ${
                          s.passRate >= 80
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : s.passRate < 65
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-blue-700 dark:text-blue-400'
                        }`}
                      >
                        {s.passRate}%
                      </td>

                      <td className="py-2.5 px-2 text-right font-semibold">{s.meanScore}%</td>
                      <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {s.distinctions} / {s.merits} / {s.credits} / {s.passes} /{' '}
                        <span className="text-red-600 dark:text-red-400 font-semibold">{s.fails}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-blue-50/70 dark:bg-blue-950/40 font-mono-num font-bold text-slate-900 dark:text-white border-t border-slate-300 dark:border-slate-700">
                    <td className="py-3 px-3 font-sans sticky left-0 bg-blue-50 dark:bg-blue-950/80 z-10">
                      DISTRICT SUMMARY ({filteredSchoolStats.length} Schools)
                    </td>
                    <td className="py-3 px-1.5 text-right">{districtTotals.enteredBoys}</td>
                    <td className="py-3 px-1.5 text-right">{districtTotals.enteredGirls}</td>
                    <td className="py-3 px-2 text-right">{districtTotals.enteredTotal}</td>
                    <td className="py-3 px-1.5 text-right">{districtTotals.satBoys}</td>
                    <td className="py-3 px-1.5 text-right">{districtTotals.satGirls}</td>
                    <td className="py-3 px-2 text-right">{districtTotals.satTotal}</td>
                    <td className="py-3 px-1.5 text-right">{districtTotals.absentTotal}</td>
                    <td className="py-3 px-2 text-right text-amber-700 dark:text-amber-400">
                      {districtTotals.absenteeismRate}%
                    </td>
                    <td className="py-3 px-1.5 text-right">{formatPct(districtTotals.boysPassRate)}</td>
                    <td className="py-3 px-1.5 text-right">{formatPct(districtTotals.girlsPassRate)}</td>
                    <td className="py-3 px-2 text-right text-blue-700 dark:text-blue-400">
                      {districtTotals.passRate}%
                    </td>
                    <td className="py-3 px-2 text-right">{districtTotals.meanScore}%</td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      {districtTotals.distinctions} / {districtTotals.merits} / {districtTotals.credits} /{' '}
                      {districtTotals.passes} / {districtTotals.fails}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}

        {/* 3. TOP HIGHEST, TOP LOWEST & RANKING BY PERFORMANCE */}
        {activeTab === 'rankings' && filteredSchoolStats.length > 0 && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Top Highest Performing Schools */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                      <TrendingUp className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        Top Highest Performing Schools
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Leading schools ranked by pass rate and mean score
                      </p>
                    </div>
                  </div>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {topHighestSchools.map(({ school: s, rank }) => (
                    <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white text-xs font-extrabold font-mono-num flex items-center justify-center shrink-0">
                          #{rank}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {s.schoolName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                            {s.curriculum.toUpperCase()} · {s.gradeLevel} · {s.satTotal} sat · {s.distinctions}{' '}
                            {s.curriculum === 'cbc' ? 'outstanding' : 'distinctions'}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-mono-num">
                        <p className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400">
                          {s.passRate}%
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Mean {s.meanScore}%
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Top Lowest Performing Schools */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-400 flex items-center justify-center">
                      <TrendingDown className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        Top Lowest Performing Schools
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Priority schools flagged for DEBS academic support & attendance follow-up
                      </p>
                    </div>
                  </div>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {topLowestSchools.map(({ school: s, rank }) => (
                    <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-red-600 text-white text-xs font-extrabold font-mono-num flex items-center justify-center shrink-0">
                          #{rank}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {s.schoolName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                            {s.absenteeismRate}% abs · {s.fails}{' '}
                            {s.curriculum === 'cbc' ? 'unsatisfactory' : 'fails'} · {s.curriculum.toUpperCase()}{' '}
                            {s.gradeLevel}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-mono-num">
                        <p className="text-sm font-extrabold text-red-700 dark:text-red-400">
                          {s.passRate}%
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Mean {s.meanScore}%
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Complete Ranking by Performing */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Ranking by School Performance ({districtFilter})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Sort complete district league table across pass rates, mean score, gender, or attendance
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['passRate', 'Overall Pass %'],
                      ['meanScore', 'Mean Score %'],
                      ['boysPassRate', 'Boys Pass %'],
                      ['girlsPassRate', 'Girls Pass %'],
                      ['lowestAbsenteeism', 'Lowest Abs %'],
                    ] as [RankSortKey, string][]
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRankSort(key)}
                      className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold transition-colors ${
                        rankSort === key
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pr-3 font-semibold">Rank</th>
                      <th className="py-2.5 px-3 font-semibold">School</th>
                      <th className="py-2.5 px-2 font-semibold">Level</th>
                      <th className="py-2.5 px-2 text-right font-semibold">Sat / Ent</th>
                      <th className="py-2.5 px-2 text-right font-semibold">Abs %</th>
                      <th className="py-2.5 px-2 text-right font-semibold">Boys %</th>
                      <th className="py-2.5 px-2 text-right font-semibold">Girls %</th>
                      <th className="py-2.5 px-2 text-right font-semibold">Mean %</th>
                      <th className="py-2.5 pl-3 text-right font-semibold">Pass Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num">
                    {rankedSchools.map(({ school: s, rank }) => (
                      <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 pr-3 font-bold text-slate-900 dark:text-white">
                          {rank !== null ? `#${rank}` : '—'}
                        </td>
                        <td className="py-3 px-3 font-sans">
                          <p className="font-bold text-slate-900 dark:text-white">{s.schoolName}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {s.district} · Code {s.schoolCode}
                          </p>
                        </td>
                        <td className="py-3 px-2 font-sans text-slate-600 dark:text-slate-300">
                          {s.curriculum.toUpperCase()} · {s.gradeLevel}
                        </td>
                        <td className="py-3 px-2 text-right">
                          {s.satTotal} / {s.enteredTotal}
                        </td>
                        <td className="py-3 px-2 text-right text-amber-700 dark:text-amber-400">
                          {s.absenteeismRate}%
                        </td>
                        <td className="py-3 px-2 text-right">{formatPct(s.boysPassRate)}</td>
                        <td className="py-3 px-2 text-right">{formatPct(s.girlsPassRate)}</td>
                        <td className="py-3 px-2 text-right">{s.meanScore}%</td>
                        <td className="py-3 pl-3 text-right font-extrabold text-blue-700 dark:text-blue-400">
                          {s.passRate}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 4. SCHOOL COMPARISONS */}
        {activeTab === 'comparisons' && filteredSchoolStats.length > 0 && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Select Schools to Compare (2 to 4 Schools)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Compare pass rates, gender parity, absenteeism, mean scores, and overlapping subject results side by side
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {filteredSchoolStats.map((s) => {
                  const selected = comparedIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleComparedSchool(s.id)}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-colors ${
                        selected
                          ? 'bg-blue-700 border-blue-700 text-white'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {s.schoolName} ({s.passRate}%)
                    </button>
                  );
                })}
              </div>
            </div>

            {comparedSchools.length >= 2 && (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Performance Comparison (Pass Rate vs Mean vs Absenteeism)
                    </h3>
                    <GroupedComparisonChart
                      unit="%"
                      maxVal={100}
                      items={comparedSchools.map((s) => ({
                        label: s.schoolName,
                        values: [
                          { name: 'Pass Rate', value: s.passRate, colorClass: 'bg-blue-600 dark:bg-blue-500' },
                          { name: 'Mean Score', value: s.meanScore, colorClass: 'bg-emerald-600 dark:bg-emerald-500' },
                          { name: 'Absenteeism', value: s.absenteeismRate, colorClass: 'bg-amber-500 dark:bg-amber-400' },
                        ],
                      }))}
                    />
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Gender Pass Rate Comparison (Boys vs Girls)
                    </h3>
                    <GroupedComparisonChart
                      unit="%"
                      maxVal={100}
                      items={comparedSchools.map((s) => ({
                        label: s.schoolName,
                        values: [
                          { name: 'Boys Pass %', value: s.boysPassRate ?? 0, colorClass: 'bg-blue-600 dark:bg-blue-500' },
                          { name: 'Girls Pass %', value: s.girlsPassRate ?? 0, colorClass: 'bg-cyan-600 dark:bg-cyan-500' },
                        ],
                      }))}
                    />
                  </div>
                </div>

                {/* Side-by-side Metrics Table */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Side-by-Side School Indicator Matrix
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 pr-4 font-semibold">Metric</th>
                          {comparedSchools.map((s) => (
                            <th key={s.id} className="py-2.5 px-3 text-right font-bold text-slate-900 dark:text-white">
                              {s.schoolName}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num">
                        <tr>
                          <td className="py-2.5 pr-4 font-sans font-semibold text-slate-600 dark:text-slate-300">
                            Curriculum & Grade
                          </td>
                          {comparedSchools.map((s) => (
                            <td key={s.id} className="py-2.5 px-3 text-right font-sans">
                              {s.curriculum.toUpperCase()} · {s.track === 'primary' ? 'Primary' : 'Secondary'} ·{' '}
                              {s.gradeLevel}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="py-2.5 pr-4 font-sans font-semibold text-slate-600 dark:text-slate-300">
                            Entered (Boys / Girls / Total)
                          </td>
                          {comparedSchools.map((s) => (
                            <td key={s.id} className="py-2.5 px-3 text-right">
                              {s.enteredBoys} / {s.enteredGirls} / <strong>{s.enteredTotal}</strong>
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="py-2.5 pr-4 font-sans font-semibold text-slate-600 dark:text-slate-300">
                            Sat Candidates
                          </td>
                          {comparedSchools.map((s) => (
                            <td key={s.id} className="py-2.5 px-3 text-right">{s.satTotal}</td>
                          ))}
                        </tr>
                        <tr>
                          <td className="py-2.5 pr-4 font-sans font-semibold text-slate-600 dark:text-slate-300">
                            Absent & Absenteeism Rate
                          </td>
                          {comparedSchools.map((s) => (
                            <td key={s.id} className="py-2.5 px-3 text-right text-amber-700 dark:text-amber-400">
                              {s.absentTotal} ({s.absenteeismRate}%)
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="py-2.5 pr-4 font-sans font-semibold text-slate-600 dark:text-slate-300">
                            Boys Pass Rate
                          </td>
                          {comparedSchools.map((s) => (
                            <td key={s.id} className="py-2.5 px-3 text-right">{formatPct(s.boysPassRate)}</td>
                          ))}
                        </tr>
                        <tr>
                          <td className="py-2.5 pr-4 font-sans font-semibold text-slate-600 dark:text-slate-300">
                            Girls Pass Rate
                          </td>
                          {comparedSchools.map((s) => (
                            <td key={s.id} className="py-2.5 px-3 text-right">{formatPct(s.girlsPassRate)}</td>
                          ))}
                        </tr>
                        <tr>
                          <td className="py-2.5 pr-4 font-sans font-semibold text-slate-600 dark:text-slate-300">
                            Overall Pass Rate
                          </td>
                          {comparedSchools.map((s) => (
                            <td key={s.id} className="py-2.5 px-3 text-right font-extrabold text-blue-700 dark:text-blue-400">
                              {s.passRate}%
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="py-2.5 pr-4 font-sans font-semibold text-slate-600 dark:text-slate-300">
                            Mean Score
                          </td>
                          {comparedSchools.map((s) => (
                            <td key={s.id} className="py-2.5 px-3 text-right font-bold">{s.meanScore}%</td>
                          ))}
                        </tr>
                        <tr>
                          <td className="py-2.5 pr-4 font-sans font-semibold text-slate-600 dark:text-slate-300">
                            {curriculumFilter === 'cbc'
                              ? 'Outstanding (G1) / Unsatisfactory (G5)'
                              : 'Top Band (G1) / Unsatisfactory'}
                          </td>
                          {comparedSchools.map((s) => (
                            <td key={s.id} className="py-2.5 px-3 text-right">
                              <span className="text-emerald-700 dark:text-emerald-400">{s.distinctions}</span> /{' '}
                              <span className="text-red-700 dark:text-red-400">{s.fails}</span>
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Subject Overlap Comparison */}
                {comparedSubjectsOverlap.subjects.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Subject-Level Comparison Across Selected Schools
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                            <th className="py-2 pr-3 font-semibold">Subject</th>
                            {comparedSchools.map((s) => (
                              <th key={s.id} className="py-2 px-3 text-right font-bold text-slate-900 dark:text-white">
                                {s.schoolName} (Pass % / Mean)
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num">
                          {comparedSubjectsOverlap.subjects.map((subj) => (
                            <tr key={subj}>
                              <td className="py-2.5 pr-3 font-sans font-semibold text-slate-900 dark:text-white">
                                {subj}
                              </td>
                              {comparedSchools.map((s) => {
                                const rec = comparedSubjectsOverlap.lookup.get(`${s.schoolId}__${subj}`);
                                if (!rec) {
                                  return (
                                    <td key={s.id} className="py-2.5 px-3 text-right text-slate-400">
                                      —
                                    </td>
                                  );
                                }
                                const sat = rec.satBoys + rec.satGirls;
                                const passPct = sat > 0 ? round1(((rec.passedBoys + rec.passedGirls) / sat) * 100) : 0;
                                return (
                                  <td key={s.id} className="py-2.5 px-3 text-right">
                                    <strong className="text-blue-700 dark:text-blue-400">{passPct}%</strong>{' '}
                                    <span className="text-slate-500 dark:text-slate-400">({rec.meanScore}%)</span>
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* 5. SUBJECT ANALYSIS */}
        {activeTab === 'subjects' && filteredSchoolStats.length > 0 && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Subject Examination Analysis
                </h2>
                <select
                  aria-label="Filter subject analysis by school"
                  value={subjectSchoolFilter}
                  onChange={(e) => setSubjectSchoolFilter(e.target.value)}
                  className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                >
                  <option value="all">All Schools in {districtFilter}</option>
                  {availableSubjectSchools.map(([id, name]) => (
                    <option key={id} value={String(id)}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={exportSubjectAnalysisCsv}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
              >
                <Download className="w-3.5 h-3.5" />
                Export Subject CSV
              </button>
            </div>

            {aggregatedSubjects.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No granular subject breakdown uploaded for this filter scope yet. Subject analytics appear automatically once school examination data or marks are recorded.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Subject Pass Rate Ranking (%)
                    </h3>
                    <HorizontalBarChart
                      data={aggregatedSubjects.map((r) => ({
                        label: r.subject,
                        sublabel: `${r.track === 'primary' ? 'Primary' : 'Secondary'} · Mean ${r.meanScore}%`,
                        value: r.passRate,
                      }))}
                    />
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Subject Gender Pass Rate (Boys vs Girls)
                    </h3>
                    <GroupedComparisonChart
                      unit="%"
                      maxVal={100}
                      items={aggregatedSubjects.map((r) => ({
                        label: `${r.subject} (${r.track === 'primary' ? 'Primary' : 'Secondary'})`,
                        values: [
                          { name: 'Boys Pass %', value: r.boysPassRate ?? 0, colorClass: 'bg-blue-600 dark:bg-blue-500' },
                          { name: 'Girls Pass %', value: r.girlsPassRate ?? 0, colorClass: 'bg-cyan-600 dark:bg-cyan-500' },
                        ],
                      }))}
                    />
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Subject Consolidated Table
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 pr-3 font-semibold">Subject</th>
                          <th className="py-2.5 px-2 font-semibold">Track</th>
                          <th className="py-2.5 px-2 text-right font-semibold">Entered</th>
                          <th className="py-2.5 px-2 text-right font-semibold">Sat</th>
                          <th className="py-2.5 px-2 text-right font-semibold">Abs %</th>
                          <th className="py-2.5 px-2 text-right font-semibold">Boys %</th>
                          <th className="py-2.5 px-2 text-right font-semibold">Girls %</th>
                          <th className="py-2.5 px-2 text-right font-semibold">Pass %</th>
                          <th className="py-2.5 px-2 text-right font-semibold">Mean %</th>
                          <th className="py-2.5 pl-3 text-right font-semibold">D / M / C / P / F</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num">
                        {aggregatedSubjects.map((r) => (
                          <tr key={`${r.subject}_${r.track}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 pr-3 font-sans font-bold text-slate-900 dark:text-white">
                              {r.subject}
                              <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                                {r.schoolsReporting} school(s)
                              </span>
                            </td>
                            <td className="py-2.5 px-2 font-sans capitalize text-slate-600 dark:text-slate-300">
                              {r.track}
                            </td>
                            <td className="py-2.5 px-2 text-right">{r.enteredTotal}</td>
                            <td className="py-2.5 px-2 text-right">{r.satTotal}</td>
                            <td className="py-2.5 px-2 text-right text-amber-700 dark:text-amber-400">
                              {r.absenteeismRate}%
                            </td>
                            <td className="py-2.5 px-2 text-right">{formatPct(r.boysPassRate)}</td>
                            <td className="py-2.5 px-2 text-right">{formatPct(r.girlsPassRate)}</td>
                            <td className="py-2.5 px-2 text-right font-extrabold text-blue-700 dark:text-blue-400">
                              {r.passRate}%
                            </td>
                            <td className="py-2.5 px-2 text-right">{r.meanScore}%</td>
                            <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                              {r.distinctions} / {r.merits} / {r.credits} / {r.passes} /{' '}
                              <span className="text-red-600 dark:text-red-400 font-semibold">{r.fails}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* 6. CANDIDATURE, GENDER, ABSENTEEISM & PASS RATE CHARTS */}
        {activeTab === 'charts' && filteredSchoolStats.length > 0 && (
          <div className="space-y-6">
            {/* Gender Candidature Share Bar */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    District Gender Candidature Distribution ({districtFilter})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Total boys vs girls entered across all moderated examination centres
                  </p>
                </div>
                <span className="text-xs font-mono-num font-bold text-slate-700 dark:text-slate-200">
                  {districtTotals.enteredTotal} Candidates Entered
                </span>
              </div>
              <StackedDistributionBar
                segments={[
                  { label: 'Boys Entered', count: districtTotals.enteredBoys, colorClass: 'bg-blue-600 dark:bg-blue-500' },
                  { label: 'Girls Entered', count: districtTotals.enteredGirls, colorClass: 'bg-cyan-600 dark:bg-cyan-500' },
                ]}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Candidature Chart */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Candidature Chart (Entered vs Sat vs Absent)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Candidate turnout per examination centre
                  </p>
                </div>
                <GroupedComparisonChart
                  items={filteredSchoolStats.map((s) => ({
                    label: s.schoolName,
                    values: [
                      { name: 'Entered', value: s.enteredTotal, colorClass: 'bg-slate-500 dark:bg-slate-400' },
                      { name: 'Sat', value: s.satTotal, colorClass: 'bg-blue-600 dark:bg-blue-500' },
                      { name: 'Absent', value: s.absentTotal, colorClass: 'bg-amber-500 dark:bg-amber-400' },
                    ],
                  }))}
                />
              </div>

              {/* Gender Pass Rate Chart */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Gender Performance Chart (Boys vs Girls Pass Rate)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pass rate parity across schools (single-sex schools show enrolled gender)
                  </p>
                </div>
                <GroupedComparisonChart
                  unit="%"
                  maxVal={100}
                  items={filteredSchoolStats.map((s) => ({
                    label: s.schoolName,
                    values: [
                      { name: 'Boys %', value: s.boysPassRate ?? 0, colorClass: 'bg-blue-600 dark:bg-blue-500' },
                      { name: 'Girls %', value: s.girlsPassRate ?? 0, colorClass: 'bg-cyan-600 dark:bg-cyan-500' },
                    ],
                  }))}
                />
              </div>

              {/* Absenteeism Rate Chart */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Absenteeism Rate by School (%)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Schools sorted from highest absenteeism to lowest (bar scale max {maxAbsenteeismScale}%)
                  </p>
                </div>
                <HorizontalBarChart
                  maxVal={maxAbsenteeismScale}
                  barColorClass="bg-amber-600 dark:bg-amber-500"
                  data={[...filteredSchoolStats]
                    .sort((a, b) => b.absenteeismRate - a.absenteeismRate)
                    .map((s) => ({
                      label: s.schoolName,
                      sublabel: `${s.absentTotal} absent of ${s.enteredTotal}`,
                      value: s.absenteeismRate,
                    }))}
                />
              </div>

              {/* Overall Pass Rate Chart */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Overall Pass Rate by School (%)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Percentage of sat candidates achieving passing grades
                  </p>
                </div>
                <HorizontalBarChart
                  maxVal={100}
                  barColorClass="bg-blue-600 dark:bg-blue-500"
                  data={[...filteredSchoolStats]
                    .sort((a, b) => b.passRate - a.passRate)
                    .map((s) => ({
                      label: s.schoolName,
                      sublabel: `Mean ${s.meanScore}% · ${s.passedTotal}/${s.satTotal} passed`,
                      value: s.passRate,
                    }))}
                />
              </div>
            </div>
          </div>
        )}

        {/* 7. EXAM MODERATION */}
        {activeTab === 'moderation' && (
          <div className="space-y-4">
            {districtModerations.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No moderation submissions match the current District / Level / Term filter.
              </div>
            ) : (
              districtModerations.map((mod) => {
                const noteDraft = notes[mod.id] ?? mod.moderatorNote;
                return (
                  <div
                    key={mod.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div>
                        <p className="text-base font-bold text-slate-900 dark:text-white">
                          {mod.schoolName} · {mod.gradeLevel}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {mod.track.toUpperCase()} Track · {mod.term} · Submitted by {mod.submittedBy} (
                          {formatDateTime(mod.submittedAt)})
                        </p>
                      </div>
                      <span
                        className={`text-xs font-bold px-2.5 py-1 rounded-md self-start ${
                          mod.status === 'Approved'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                            : mod.status === 'Returned for Correction'
                            ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-400'
                            : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {mod.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-3 text-xs bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3">
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Candidates</p>
                        <p className="text-base font-bold font-mono-num">{mod.candidatesCount}</p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Pass Rate</p>
                        <p className="text-base font-bold font-mono-num">{mod.passRate}%</p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Mean Score</p>
                        <p className="text-base font-bold font-mono-num">{mod.meanScore}%</p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        aria-label="Moderator remarks"
                        value={noteDraft}
                        onChange={(e) => setNotes((prev) => ({ ...prev, [mod.id]: e.target.value }))}
                        placeholder="Add DEBS moderation remarks..."
                        className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => updateModeration(mod.id, 'Approved', noteDraft)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                      >
                        <Check className="w-4 h-4" />
                        Approve Batch
                      </button>
                      <button
                        type="button"
                        onClick={() => updateModeration(mod.id, 'Returned for Correction', noteDraft)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-xl border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Return
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
