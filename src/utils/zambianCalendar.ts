import type { AcademicCalendar } from '../types';

export type ZambianEventCategory = 'Term Date' | 'Public Holiday' | 'Assessment';
export type ZambianTermScope = 'Term 1' | 'Term 2' | 'Term 3';

export interface ZambianCalendarEvent {
  id: string;
  title: string;
  description: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  term: ZambianTermScope;
  category: ZambianEventCategory;
}

export interface DailyCalendarHighlight {
  todayIso: string;
  formattedToday: string;
  activeTermLabel: string;
  statusHeadline: string;
  statusDetail: string;
  todayEvents: ZambianCalendarEvent[];
  upcomingEvents: ZambianCalendarEvent[];
  allEvents: ZambianCalendarEvent[];
}

function toIsoDate(year: number, month1To12: number, day: number): string {
  return `${year}-${String(month1To12).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Anonymous Gregorian Easter algorithm for Good Friday / Easter Monday school breaks.
 */
function getEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

function shiftDays(date: Date, days: number): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  return d;
}

function dateToIso(d: Date): string {
  return toIsoDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/**
 * Returns the Nth weekday (0=Sun..6=Sat) in a given 1-indexed month.
 */
function getNthWeekdayOfMonth(year: number, month1To12: number, weekday: number, nth: number): Date {
  const first = new Date(year, month1To12 - 1, 1);
  const offset = (weekday - first.getDay() + 7) % 7;
  return new Date(year, month1To12 - 1, 1 + offset + (nth - 1) * 7);
}

function formatShortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('en-ZM', { day: 'numeric', month: 'short' });
}

export function formatEventDateRange(startIso: string, endIso: string): string {
  if (startIso === endIso) return formatShortDate(startIso);
  const [y1, m1] = startIso.split('-');
  const [y2, m2] = endIso.split('-');
  if (y1 === y2 && m1 === m2) {
    const startDay = Number(startIso.split('-')[2]);
    return `${startDay} – ${formatShortDate(endIso)}`;
  }
  return `${formatShortDate(startIso)} – ${formatShortDate(endIso)}`;
}

/**
 * Generates Zambian Ministry of Education school term dates and official public holidays for a given year.
 */
export function buildZambianSchoolCalendar(
  year: number,
  configuredCalendar?: AcademicCalendar
): ZambianCalendarEvent[] {
  const easter = getEasterSunday(year);
  const goodFriday = shiftDays(easter, -2);
  const easterMonday = shiftDays(easter, 1);

  const term1Start = getNthWeekdayOfMonth(year, 1, 1, 2); // 2nd Monday of Jan
  const term1Mid = shiftDays(term1Start, 35); // Mid-term break ~week 6
  const term1End = shiftDays(term1Start, 88); // ~13 weeks

  const term2Start = getNthWeekdayOfMonth(year, 5, 1, 1); // 1st Monday of May (after Labour Day)
  if (term2Start.getDate() === 1) {
    term2Start.setDate(2);
  }
  const term2Mid = shiftDays(term2Start, 39);
  const heroesDay = getNthWeekdayOfMonth(year, 7, 1, 1); // 1st Monday of July
  const unityDay = shiftDays(heroesDay, 1); // Tuesday after Heroes' Day
  const farmersDay = getNthWeekdayOfMonth(year, 8, 1, 1); // 1st Monday of August
  const term2End = shiftDays(farmersDay, 4); // Friday of Farmers' Day week

  const term3Start = getNthWeekdayOfMonth(year, 9, 1, 1); // 1st Monday of September
  const term3End = getNthWeekdayOfMonth(year, 12, 5, 1); // 1st Friday of December

  const events: ZambianCalendarEvent[] = [
    // TERM 1 & JANUARY
    {
      id: `zm_${year}_new_year`,
      title: "New Year's Day",
      description: 'National public holiday observed nationwide before schools open.',
      startDate: toIsoDate(year, 1, 1),
      endDate: toIsoDate(year, 1, 1),
      term: 'Term 1',
      category: 'Public Holiday',
    },
    {
      id: `zm_${year}_t1_open`,
      title: 'Term 1 Opening Day',
      description: 'Schools reopen nationwide for Primary (CBC G1–6 / OBC G1–7) and Secondary (CBC Forms 1–6 / OBC G10–12) learners.',
      startDate: dateToIso(term1Start),
      endDate: dateToIso(term1Start),
      term: 'Term 1',
      category: 'Term Date',
    },
    {
      id: `zm_${year}_t1_ca1`,
      title: 'Term 1 Continuous Assessment & Mid-Term',
      description: 'School-based continuous assessment (CA1) entry and mid-term break.',
      startDate: dateToIso(term1Mid),
      endDate: dateToIso(shiftDays(term1Mid, 4)),
      term: 'Term 1',
      category: 'Assessment',
    },
    {
      id: `zm_${year}_womens_day`,
      title: "International Women's Day",
      description: 'National public holiday observed across all Zambian schools.',
      startDate: toIsoDate(year, 3, 8),
      endDate: toIsoDate(year, 3, 8),
      term: 'Term 1',
      category: 'Public Holiday',
    },
    {
      id: `zm_${year}_youth_day`,
      title: 'Youth Day Celebrations',
      description: 'National Youth Day commemoration and co-curricular assemblies.',
      startDate: toIsoDate(year, 3, 12),
      endDate: toIsoDate(year, 3, 12),
      term: 'Term 1',
      category: 'Public Holiday',
    },
    {
      id: `zm_${year}_easter`,
      title: 'Easter Holiday Break',
      description: 'Good Friday through Easter Monday public school holidays.',
      startDate: dateToIso(goodFriday),
      endDate: dateToIso(easterMonday),
      term: 'Term 1',
      category: 'Public Holiday',
    },
    {
      id: `zm_${year}_t1_close`,
      title: 'Term 1 End-of-Term Exams & Closing',
      description: 'Finalization of Term 1 marks, class ranks, and report slip distribution.',
      startDate: dateToIso(shiftDays(term1End, -4)),
      endDate: dateToIso(term1End),
      term: 'Term 1',
      category: 'Term Date',
    },
    {
      id: `zm_${year}_kenneth_kaunda_day`,
      title: 'Kenneth Kaunda Day',
      description: 'Public holiday honouring Zambia’s founding president during Term 1–2 recess.',
      startDate: toIsoDate(year, 4, 28),
      endDate: toIsoDate(year, 4, 28),
      term: 'Term 1',
      category: 'Public Holiday',
    },

    // TERM 2
    {
      id: `zm_${year}_labour_day`,
      title: 'Labour Day Holiday',
      description: 'National public holiday preceding Term 2 school reopening.',
      startDate: toIsoDate(year, 5, 1),
      endDate: toIsoDate(year, 5, 1),
      term: 'Term 2',
      category: 'Public Holiday',
    },
    {
      id: `zm_${year}_t2_open`,
      title: 'Term 2 Opening Day',
      description: 'Beginning of Term 2 academic classes across Primary and Secondary schools.',
      startDate: dateToIso(term2Start),
      endDate: dateToIso(term2Start),
      term: 'Term 2',
      category: 'Term Date',
    },
    {
      id: `zm_${year}_africa_freedom`,
      title: 'Africa Freedom Day',
      description: 'National public holiday; schools remain closed.',
      startDate: toIsoDate(year, 5, 25),
      endDate: toIsoDate(year, 5, 25),
      term: 'Term 2',
      category: 'Public Holiday',
    },
    {
      id: `zm_${year}_t2_mid`,
      title: 'Term 2 Mid-Term Assessment Break',
      description: 'Mid-term continuous assessment review and short school break.',
      startDate: dateToIso(term2Mid),
      endDate: dateToIso(shiftDays(term2Mid, 4)),
      term: 'Term 2',
      category: 'Assessment',
    },
    {
      id: `zm_${year}_heroes_unity`,
      title: 'Heroes’ Day & Unity Day',
      description: 'Two-day national public holiday observed nationwide in July.',
      startDate: dateToIso(heroesDay),
      endDate: dateToIso(unityDay),
      term: 'Term 2',
      category: 'Public Holiday',
    },
    {
      id: `zm_${year}_farmers_day`,
      title: 'Farmers’ Day Holiday',
      description: 'First Monday of August national public holiday.',
      startDate: dateToIso(farmersDay),
      endDate: dateToIso(farmersDay),
      term: 'Term 2',
      category: 'Public Holiday',
    },
    {
      id: `zm_${year}_t2_close`,
      title: 'Term 2 Closing & Report Issuance',
      description: 'Term 2 broadsheet consolidation and learner report slips issued.',
      startDate: dateToIso(term2End),
      endDate: dateToIso(term2End),
      term: 'Term 2',
      category: 'Term Date',
    },

    // TERM 3
    {
      id: `zm_${year}_t3_open`,
      title: 'Term 3 Opening Day',
      description: 'Schools reopen for final term instruction, assessments, and end-of-year preparation.',
      startDate: dateToIso(term3Start),
      endDate: dateToIso(term3Start),
      term: 'Term 3',
      category: 'Term Date',
    },
    {
      id: `zm_${year}_prayer_day`,
      title: 'National Day of Prayer & Reconciliation',
      description: 'Public holiday observed across Zambia on 18 October.',
      startDate: toIsoDate(year, 10, 18),
      endDate: toIsoDate(year, 10, 18),
      term: 'Term 3',
      category: 'Public Holiday',
    },
    {
      id: `zm_${year}_independence`,
      title: 'Zambia Independence Day',
      description: '24 October national celebration and public holiday.',
      startDate: toIsoDate(year, 10, 24),
      endDate: toIsoDate(year, 10, 24),
      term: 'Term 3',
      category: 'Public Holiday',
    },
    {
      id: `zm_${year}_t3_close`,
      title: 'Term 3 Closing & Annual Promotion Results',
      description: 'End-of-year mark entry lock, class promotions, and official report cards.',
      startDate: dateToIso(term3End),
      endDate: dateToIso(term3End),
      term: 'Term 3',
      category: 'Term Date',
    },
    {
      id: `zm_${year}_christmas_day`,
      title: 'Christmas Day & Boxing Day',
      description: 'National public holidays during the annual December school break.',
      startDate: toIsoDate(year, 12, 25),
      endDate: toIsoDate(year, 12, 26),
      term: 'Term 3',
      category: 'Public Holiday',
    },
  ];

  // Include configured Marks Entry Deadline from System Admin calendar if set for this year
  if (
    configuredCalendar &&
    configuredCalendar.marksEntryDeadline &&
    configuredCalendar.marksEntryDeadline.startsWith(String(year))
  ) {
    const deadlineTerm: ZambianTermScope =
      configuredCalendar.currentTerm === 'Term 1' ||
      configuredCalendar.currentTerm === 'Term 2' ||
      configuredCalendar.currentTerm === 'Term 3'
        ? configuredCalendar.currentTerm
        : 'Term 2';

    events.push({
      id: `zm_${year}_configured_marks_deadline`,
      title: `${deadlineTerm} Marks Entry Deadline`,
      description: `Institutional deadline for CA1, CA2, and Exam mark submission (${configuredCalendar.academicYear}).`,
      startDate: configuredCalendar.marksEntryDeadline,
      endDate: configuredCalendar.marksEntryDeadline,
      term: deadlineTerm,
      category: 'Assessment',
    });
  }

  return events.sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function getDailyZambianCalendarHighlight(
  now = new Date(),
  configuredCalendar?: AcademicCalendar
): DailyCalendarHighlight {
  const year = now.getFullYear();
  const todayIso = dateToIso(now);
  const formattedToday = now.toLocaleDateString('en-ZM', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const thisYearEvents = buildZambianSchoolCalendar(year, configuredCalendar);
  const nextYearEvents = buildZambianSchoolCalendar(year + 1, configuredCalendar);
  const combined = [...thisYearEvents, ...nextYearEvents];

  const todayEvents = thisYearEvents.filter(
    (ev) => todayIso >= ev.startDate && todayIso <= ev.endDate
  );

  // Determine current Zambian school calendar term/recess window
  const t1Open = thisYearEvents.find((e) => e.id.endsWith('_t1_open'))?.startDate ?? `${year}-01-12`;
  const t1Close = thisYearEvents.find((e) => e.id.endsWith('_t1_close'))?.endDate ?? `${year}-04-10`;
  const t2Open = thisYearEvents.find((e) => e.id.endsWith('_t2_open'))?.startDate ?? `${year}-05-04`;
  const t2Close = thisYearEvents.find((e) => e.id.endsWith('_t2_close'))?.endDate ?? `${year}-08-07`;
  const t3Open = thisYearEvents.find((e) => e.id.endsWith('_t3_open'))?.startDate ?? `${year}-09-07`;
  const t3Close = thisYearEvents.find((e) => e.id.endsWith('_t3_close'))?.endDate ?? `${year}-12-04`;

  let activeTermLabel = 'School Holiday Recess';
  if (todayIso >= t1Open && todayIso <= t1Close) activeTermLabel = 'Term 1 In Session';
  else if (todayIso >= t2Open && todayIso <= t2Close) activeTermLabel = 'Term 2 In Session';
  else if (todayIso >= t3Open && todayIso <= t3Close) activeTermLabel = 'Term 3 In Session';
  else if (todayIso > t1Close && todayIso < t2Open) activeTermLabel = 'April School Holiday';
  else if (todayIso > t2Close && todayIso < t3Open) activeTermLabel = 'August School Holiday';
  else activeTermLabel = 'December Annual Recess';

  const upcomingPool = combined.filter((ev) => ev.endDate >= todayIso);
  const upcomingEvents = upcomingPool.slice(0, 6);

  const primaryToday = todayEvents[0] ?? upcomingEvents[0];
  const nextMilestone = upcomingPool.find((ev) => ev.startDate > todayIso) ?? upcomingEvents[0];

  let statusHeadline = `${activeTermLabel} · ${formattedToday}`;
  let statusDetail = 'Ministry of Education (Zambia) national school calendar schedule.';

  if (todayEvents.length > 0) {
    statusHeadline = `Today: ${todayEvents[0].title}`;
    statusDetail = todayEvents[0].description;
  } else if (nextMilestone) {
    const startDt = new Date(`${nextMilestone.startDate}T00:00:00`);
    const todayDt = new Date(`${todayIso}T00:00:00`);
    const diffDays = Math.max(1, Math.round((startDt.getTime() - todayDt.getTime()) / 86400000));
    statusHeadline = `Next Event in ${diffDays} day${diffDays === 1 ? '' : 's'}: ${nextMilestone.title}`;
    statusDetail = `${formatEventDateRange(nextMilestone.startDate, nextMilestone.endDate)} — ${nextMilestone.description}`;
  } else if (primaryToday) {
    statusHeadline = primaryToday.title;
    statusDetail = primaryToday.description;
  }

  return {
    todayIso,
    formattedToday,
    activeTermLabel,
    statusHeadline,
    statusDetail,
    todayEvents,
    upcomingEvents,
    allEvents: thisYearEvents,
  };
}
