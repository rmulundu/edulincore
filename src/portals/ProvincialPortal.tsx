import { useMemo, useState } from 'react';
import { BarChart3, Trophy, ShieldAlert, Download, Search } from 'lucide-react';
import { AppShell, type NavItem } from '../components/AppShell';
import { HorizontalBarChart } from '../components/Charts';
import { Pagination } from '../components/Pagination';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { toCsvString, triggerFileDownload } from '../utils/csv';

import { computeCompetitionRanks } from '../utils/grading';

const NAV_ITEMS: NavItem[] = [
  { id: 'analytics', label: 'Provincial Analytics', shortLabel: 'Analytics', icon: BarChart3 },
  { id: 'leaderboard', label: 'Pass-Rate Leaderboard', shortLabel: 'Leaders', icon: Trophy },
  { id: 'compliance', label: 'School Compliance', shortLabel: 'Compliance', icon: ShieldAlert },
];

export default function ProvincialPortal() {
  const { db, currentUser, notify } = useAppDatabase();
  const [activeTab, setActiveTab] = useState('analytics');
  const [provinceFilter, setProvinceFilter] = useState<string>(currentUser?.province ?? 'All');
  const [levelFilter, setLevelFilter] = useState<'All' | 'Primary' | 'Secondary' | 'Combined'>('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebouncedValue(search, 200);

  const provinces = useMemo(
    () => ['All', ...Array.from(new Set(db.schools.map((s) => s.province))).sort()],
    [db.schools]
  );

  const filteredSchools = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return db.schools
      .filter((s) => {
        if (provinceFilter !== 'All' && s.province !== provinceFilter) return false;
        if (levelFilter !== 'All' && s.level !== levelFilter) return false;
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.district.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.complianceScore - a.complianceScore);
  }, [db.schools, provinceFilter, levelFilter, debouncedSearch]);

  const districtSummary = useMemo(() => {
    const map = new Map<string, { district: string; totalScore: number; count: number; learners: number }>();
    filteredSchools.forEach((s) => {
      const existing = map.get(s.district) ?? { district: s.district, totalScore: 0, count: 0, learners: 0 };
      existing.totalScore += s.complianceScore;
      existing.count += 1;
      existing.learners += s.studentCount;
      map.set(s.district, existing);
    });
    return Array.from(map.values()).map((d) => ({
      label: d.district,
      sublabel: `${d.count} school(s) · ${d.learners} learners`,
      value: Math.round(d.totalScore / d.count),
    }));
  }, [filteredSchools]);

  const avgCompliance =
    filteredSchools.length > 0
      ? Math.round(filteredSchools.reduce((s, x) => s + x.complianceScore, 0) / filteredSchools.length)
      : 0;
  const totalLearners = filteredSchools.reduce((s, x) => s + x.studentCount, 0);

  const handleBulkProvincialExport = () => {
    const headers = [
      'school_code',
      'school_name',
      'level',
      'province',
      'district',
      'learners',
      'teachers',
      'compliance_pct',
      'grade_setup_done',
      'sync_status',
    ];
    const rows = filteredSchools.map((s) => [
      s.code,
      s.name,
      s.level,
      s.province,
      s.district,
      s.studentCount,
      s.teacherCount,
      s.complianceScore,
      s.gradeSetupDone ? 'Yes' : 'No',
      s.syncStatus,
    ]);
    triggerFileDownload(
      `provincial-report-${provinceFilter.toLowerCase()}.csv`,
      toCsvString(headers, rows),
      'text/csv;charset=utf-8'
    );
    notify(`Exported ${filteredSchools.length} schools to provincial CSV.`, 'success');
  };

  const schoolRanks = useMemo(
    () => computeCompetitionRanks(filteredSchools, (s) => s.complianceScore),
    [filteredSchools]
  );

  const pageSize = 6;
  const pagedSchools = filteredSchools.slice((page - 1) * pageSize, page * pageSize);

  return (
    <AppShell
      navItems={NAV_ITEMS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      portalTitle="Provincial Education Portal"
      portalSubtitle="Macro District Analytics, Pass-Rate Leaderboards & Compliance"
    >
      <div className="space-y-6">
        {/* Filter Strip */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter by province"
              value={provinceFilter}
              onChange={(e) => {
                setProvinceFilter(e.target.value);
                setPage(1);
              }}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
            >
              {provinces.map((p) => (
                <option key={p} value={p}>
                  {p === 'All' ? 'All Provinces' : `${p} Province`}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by school level"
              value={levelFilter}
              onChange={(e) => {
                setLevelFilter(e.target.value as 'All' | 'Primary' | 'Secondary' | 'Combined');
                setPage(1);
              }}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
            >
              <option value="All">Primary & Secondary</option>
              <option value="Primary">Primary Only</option>
              <option value="Secondary">Secondary Only</option>
              <option value="Combined">Combined Basic</option>
            </select>
          </div>
          <button
            type="button"
            onClick={handleBulkProvincialExport}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
          >
            <Download className="w-4 h-4" />
            Export Provincial CSV
          </button>
        </div>

        {activeTab === 'analytics' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500">Monitored Schools</p>
                <p className="text-2xl font-extrabold font-mono-num mt-1">{filteredSchools.length}</p>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500">Total Learners</p>
                <p className="text-2xl font-extrabold font-mono-num mt-1">
                  {totalLearners.toLocaleString()}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500">Mean Compliance Index</p>
                <p className="text-2xl font-extrabold font-mono-num mt-1 text-blue-700 dark:text-blue-400">
                  {avgCompliance}%
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500">Pending Moderation</p>
                <p className="text-2xl font-extrabold font-mono-num mt-1">
                  {db.moderations.filter((m) => m.status !== 'Approved').length}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <h2 className="text-base font-bold">District Performance & Compliance Comparison</h2>
              <HorizontalBarChart data={districtSummary} />
            </div>
          </div>
        )}

        {activeTab === 'leaderboard' && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-bold">Provincial School Pass-Rate & Readiness Leaderboard</h2>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search school or district..."
                  className="min-h-[38px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2.5 pr-3 font-semibold">Rank</th>
                    <th className="py-2.5 px-3 font-semibold">School</th>
                    <th className="py-2.5 px-3 font-semibold">Track</th>
                    <th className="py-2.5 px-3 font-semibold">District</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Learners</th>
                    <th className="py-2.5 pl-3 font-semibold text-right">Index</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedSchools.map((sch, idx) => {
                    const rankVal = schoolRanks[(page - 1) * pageSize + idx];
                    return (
                      <tr key={sch.id}>
                        <td className="py-2.5 pr-3 font-mono-num font-bold text-slate-700 dark:text-slate-300">
                          #{rankVal ?? (page - 1) * pageSize + idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{sch.name}</p>
                          <p className="text-[11px] text-slate-500 font-mono-num">Code {sch.code}</p>
                        </td>
                        <td className="py-2.5 px-3">{sch.level}</td>
                        <td className="py-2.5 px-3">
                          {sch.district} · {sch.province}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num">{sch.studentCount}</td>
                        <td className="py-2.5 pl-3 text-right font-mono-num font-bold text-blue-700 dark:text-blue-400">
                          {sch.complianceScore}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={pageSize} total={filteredSchools.length} onPageChange={setPage} />
          </div>
        )}

        {activeTab === 'compliance' && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-base font-bold">School Grading & Sync Compliance Audit</h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredSchools.map((sch) => (
                <div key={sch.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-slate-100">{sch.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {sch.district}, {sch.province} · Grade Scale: {sch.gradeSetupDone ? 'Configured' : 'Incomplete'} · Sync: {sch.syncStatus}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 font-mono-num">
                    <span
                      className={`font-semibold ${
                        sch.gradeSetupDone && sch.complianceScore >= 85
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {sch.complianceScore}% Ready
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
