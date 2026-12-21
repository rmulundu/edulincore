import { useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  ClipboardCheck,
  Download,
  GraduationCap,
  Search,
  ShieldAlert,
  Trophy,
} from 'lucide-react';
import { AppShell, type NavItem } from '../components/AppShell';
import { HorizontalBarChart } from '../components/Charts';
import {
  DashboardHeader,
  EmptyState,
  ProgressRow,
  SectionCard,
  StatTile,
} from '../components/DashboardPrimitives';
import { Pagination } from '../components/Pagination';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { toCsvString, triggerFileDownload } from '../utils/csv';
import { computeCompetitionRanks } from '../utils/grading';

const NAV_ITEMS: NavItem[] = [
  { id: 'analytics', label: 'Provincial Dashboard', shortLabel: 'Dashboard', icon: BarChart3 },
  { id: 'leaderboard', label: 'School Leaderboard', shortLabel: 'Leaders', icon: Trophy },
  { id: 'compliance', label: 'Compliance Audit', shortLabel: 'Compliance', icon: ShieldAlert },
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
    return Array.from(map.values())
      .map((d) => ({
        label: d.district,
        sublabel: `${d.count} school(s) · ${d.learners.toLocaleString()} learners`,
        value: Math.round(d.totalScore / d.count),
      }))
      .sort((a, b) => b.value - a.value);
  }, [filteredSchools]);

  const trackBreakdown = useMemo(() => {
    const primary = filteredSchools.filter((s) => s.level === 'Primary').length;
    const secondary = filteredSchools.filter((s) => s.level === 'Secondary').length;
    const combined = filteredSchools.filter((s) => s.level === 'Combined').length;
    return { primary, secondary, combined };
  }, [filteredSchools]);

  const syncHealth = useMemo(() => {
    const synced = filteredSchools.filter((s) => s.syncStatus === 'Synced').length;
    const pending = filteredSchools.filter((s) => s.syncStatus === 'Pending Queue').length;
    const attention = filteredSchools.filter((s) => s.syncStatus === 'Attention').length;
    const setupDone = filteredSchools.filter((s) => s.gradeSetupDone).length;
    return { synced, pending, attention, setupDone };
  }, [filteredSchools]);

  const avgCompliance =
    filteredSchools.length > 0
      ? Math.round(filteredSchools.reduce((s, x) => s + x.complianceScore, 0) / filteredSchools.length)
      : 0;
  const totalLearners = filteredSchools.reduce((s, x) => s + x.studentCount, 0);
  const districtCount = new Set(filteredSchools.map((s) => s.district)).size;
  const pendingModerations = db.moderations.filter((m) => {
    if (provinceFilter !== 'All' && m.province !== provinceFilter) return false;
    return m.status !== 'Approved';
  }).length;

  const handleBulkProvincialExport = () => {
    if (filteredSchools.length === 0) {
      notify('No school records available to export yet.', 'warning');
      return;
    }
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

  const pageSize = 8;
  const pagedSchools = filteredSchools.slice((page - 1) * pageSize, page * pageSize);

  return (
    <AppShell
      navItems={NAV_ITEMS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      portalTitle="Provincial Education Portal"
      portalSubtitle="Provincial Oversight, District Analytics & School Readiness"
    >
      <div className="space-y-6">
        <DashboardHeader
          scopeLabel={provinceFilter === 'All' ? 'Provincial Education Tier' : `${provinceFilter} Province`}
          metaText={`${db.calendar.currentTerm} · ${db.calendar.academicYear}`}
          title="Provincial Oversight Dashboard"
          subtitle="Monitor district compliance, school level mix, grading readiness, and pending examination moderations."
          actions={
            <button
              type="button"
              disabled={filteredSchools.length === 0}
              onClick={handleBulkProvincialExport}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          }
        />

        {/* Scope Filters */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-wrap items-center gap-3">
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
            Province
            <select
              aria-label="Filter by province"
              value={provinceFilter}
              onChange={(e) => {
                setProvinceFilter(e.target.value);
                setPage(1);
              }}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              {provinces.map((p) => (
                <option key={p} value={p}>
                  {p === 'All' ? 'All Provinces' : `${p} Province`}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
            Level
            <select
              aria-label="Filter by school level"
              value={levelFilter}
              onChange={(e) => {
                setLevelFilter(e.target.value as 'All' | 'Primary' | 'Secondary' | 'Combined');
                setPage(1);
              }}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              <option value="All">All Levels</option>
              <option value="Primary">Primary Only</option>
              <option value="Secondary">Secondary Only</option>
              <option value="Combined">Combined Basic</option>
            </select>
          </label>
        </div>

        {activeTab === 'analytics' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <StatTile
                label="Monitored Schools"
                value={filteredSchools.length}
                icon={Building2}
                tone="primary"
                caption={`${districtCount} district(s)`}
              />
              <StatTile
                label="Reported Learners"
                value={totalLearners.toLocaleString()}
                icon={GraduationCap}
                caption="Total enrolled capacity"
              />
              <StatTile
                label="Mean Compliance Index"
                value={filteredSchools.length > 0 ? `${avgCompliance}%` : '—'}
                icon={BarChart3}
                tone={
                  filteredSchools.length === 0
                    ? 'default'
                    : avgCompliance >= 85
                    ? 'success'
                    : 'warning'
                }
                caption={`${syncHealth.setupDone}/${filteredSchools.length} grading setups verified`}
              />
              <StatTile
                label="Pending Moderation"
                value={pendingModerations}
                icon={ClipboardCheck}
                tone={pendingModerations > 0 ? 'warning' : 'default'}
                caption="Awaiting DEBS approval"
              />
            </div>

            {filteredSchools.length === 0 ? (
              <EmptyState
                icon={Building2}
                title="No provincial school data yet"
                description="Once the System Administrator registers schools in this province, district performance charts, compliance scores, and readiness rankings will appear here automatically."
              />
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <SectionCard
                  className="lg:col-span-7"
                  title="District Compliance Comparison"
                  subtitle="Mean readiness score aggregated across registered schools per district"
                >
                  <HorizontalBarChart data={districtSummary} />
                </SectionCard>

                <SectionCard
                  className="lg:col-span-5"
                  title="School Track Mix & Sync Health"
                  subtitle="Education tier composition and reporting connectivity"
                >
                  <div className="space-y-3.5">
                    <ProgressRow
                      label="Primary Schools"
                      countText={`${trackBreakdown.primary}`}
                      percent={(trackBreakdown.primary / filteredSchools.length) * 100}
                    />
                    <ProgressRow
                      label="Secondary Schools"
                      countText={`${trackBreakdown.secondary}`}
                      percent={(trackBreakdown.secondary / filteredSchools.length) * 100}
                      barClassName="bg-cyan-600 dark:bg-cyan-500"
                    />
                    <ProgressRow
                      label="Combined Basic"
                      countText={`${trackBreakdown.combined}`}
                      percent={(trackBreakdown.combined / filteredSchools.length) * 100}
                      barClassName="bg-emerald-600 dark:bg-emerald-500"
                    />
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-xs font-mono-num">
                      <div>
                        <p className="font-sans text-slate-500 text-[11px]">Synced</p>
                        <p className="font-extrabold text-lg text-emerald-700 dark:text-emerald-400">
                          {syncHealth.synced}
                        </p>
                      </div>
                      <div>
                        <p className="font-sans text-slate-500 text-[11px]">Queued</p>
                        <p className="font-extrabold text-lg text-amber-600 dark:text-amber-400">
                          {syncHealth.pending}
                        </p>
                      </div>
                      <div>
                        <p className="font-sans text-slate-500 text-[11px]">Attention</p>
                        <p className="font-extrabold text-lg text-red-600 dark:text-red-400">
                          {syncHealth.attention}
                        </p>
                      </div>
                    </div>
                  </div>
                </SectionCard>
              </div>
            )}
          </div>
        )}

        {activeTab === 'leaderboard' && (
          <SectionCard
            title="Provincial School Readiness Leaderboard"
            subtitle="Ranked by verified grading setup and sync compliance index"
            action={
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
            }
          >
            {pagedSchools.length === 0 ? (
              <EmptyState
                icon={Trophy}
                title="No schools to rank yet"
                description="Registered schools matching the active filters will be ranked here by readiness and compliance."
              />
            ) : (
              <>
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
                          <tr key={sch.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 pr-3 font-mono-num font-bold text-slate-700 dark:text-slate-300">
                              #{rankVal ?? (page - 1) * pageSize + idx + 1}
                            </td>
                            <td className="py-2.5 px-3">
                              <p className="font-semibold text-slate-900 dark:text-slate-100">
                                {sch.name}
                              </p>
                              <p className="text-[11px] text-slate-500 font-mono-num">
                                EMIS {sch.code}
                              </p>
                            </td>
                            <td className="py-2.5 px-3">{sch.level}</td>
                            <td className="py-2.5 px-3">
                              {sch.district} · {sch.province}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num">
                              {sch.studentCount.toLocaleString()}
                            </td>
                            <td className="py-2.5 pl-3 text-right font-mono-num font-bold text-blue-700 dark:text-blue-400">
                              {sch.complianceScore}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={page}
                  pageSize={pageSize}
                  total={filteredSchools.length}
                  onPageChange={setPage}
                />
              </>
            )}
          </SectionCard>
        )}

        {activeTab === 'compliance' && (
          <SectionCard
            title="School Grading & Sync Compliance Audit"
            subtitle="Track which schools have completed grade-scale configuration and synced marks"
          >
            {filteredSchools.length === 0 ? (
              <EmptyState
                icon={ShieldAlert}
                title="No schools in audit scope"
                description="Once schools are added to this province, their grade-scale setup and sync status will be listed here."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredSchools.map((sch) => (
                  <div
                    key={sch.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900 dark:text-slate-100">{sch.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {sch.district}, {sch.province} · Grade Scale:{' '}
                        {sch.gradeSetupDone ? 'Configured' : 'Incomplete'} · Sync: {sch.syncStatus}
                      </p>
                    </div>
                    <span
                      className={`font-mono-num font-semibold shrink-0 ${
                        sch.gradeSetupDone && sch.complianceScore >= 85
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {sch.complianceScore}% Ready
                    </span>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        )}
      </div>
    </AppShell>
  );
}
