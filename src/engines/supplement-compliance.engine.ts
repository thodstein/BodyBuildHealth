// ════════════════════════════════════════════════════════════════════════════
//  SUPPLEMENT COMPLIANCE ENGINE — Календарь приёма БАДов + график комплаенса
//  Читает he_support_diary (основной дневник приёма из SupportDiaryView)
//
//  Семантика (F-01, 21.12.2026):
//  • «Сегодня» — всегда календарный день `asOf` (по умолчанию now), а не
//    последняя запись дневника; архивный режим — явный anchor='latest';
//  • дни до старта отслеживания (первая запись планового вещества / первая
//    запись дневника без плана) НЕ считаются пропусками;
//  • день без записи после старта при активном плане = пропуск;
//  • без плана знаменатель дня — вещества, реально записанные в этот день.
// ════════════════════════════════════════════════════════════════════════════
import { intakeDoseUnits } from '../core/support-diary-units';

export interface ComplianceDay {
  date: string;
  total: number;
  taken: number;
  missed: number;
  adherence: number; // 0-100%
  details: { substance: string; taken: boolean; takenUnits?: number; totalUnits?: number }[];
}

export interface ComplianceWeek {
  startDate: string;
  endDate: string;
  days: ComplianceDay[];
  overallAdherence: number;
  totalAssigned: number;
  totalTaken: number;
  totalMissed: number;
  bestDay: ComplianceDay | null;
  worstDay: ComplianceDay | null;
  streak: number; // consecutive days with adherence >= 80%
}

export interface ComplianceSummary {
  weeks: ComplianceWeek[];
  overall7d: number;
  overall30d: number;
  streak: number;
  bestWeek: ComplianceWeek | null;
  today: ComplianceDay | null;
  activeSubstances: { id: string; name: string; dose: string; startedAt: string; adherence7d: number }[];
  bestDay?: ComplianceDay | null;
  worstDay?: ComplianceDay | null;
  avgStreak?: number; // средняя длина серии за период
  totalDaysTracked?: number; // дней с назначениями в окне (после старта)
  missedDoses?: number; // общее количество пропущенных приёмов
  consistencyScore?: number; // оценка стабильности (0-100)
  achievements?: Achievement[];
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  unlockedAt?: string;
  progress?: number;
  category: 'streak' | 'percentage' | 'consistency' | 'milestone';
}

// ────────────────── STORAGE KEYS ──────────────────

const DIARY_KEY = 'he_support_diary';

interface DiaryEntry {
  date: string;
  substances: Record<
    string,
    { taken: boolean; dose?: string; timeSlot?: string; sideEffects?: string[]; doses?: unknown }
  >;
  notes?: string;
  complianceNotes?: string;
  mood?: number;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function isValidIsoDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function loadDiary(): DiaryEntry[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(DIARY_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    const out: DiaryEntry[] = [];
    for (const raw of parsed) {
      if (!isPlainObject(raw) || !isValidIsoDate(raw.date) || !isPlainObject(raw.substances)) continue;
      const substances: DiaryEntry['substances'] = {};
      for (const [id, v] of Object.entries(raw.substances)) {
        if (!isPlainObject(v)) continue;
        const rec: DiaryEntry['substances'][string] = { taken: Boolean(v.taken) };
        if (typeof v.dose === 'string') rec.dose = v.dose;
        if (typeof v.timeSlot === 'string') rec.timeSlot = v.timeSlot;
        if (Array.isArray(v.sideEffects))
          rec.sideEffects = v.sideEffects.filter((x): x is string => typeof x === 'string');
        if (Array.isArray(v.doses)) rec.doses = v.doses;
        substances[id] = rec;
      }
      out.push({ date: raw.date, substances });
    }
    return out;
  } catch {
    return [];
  }
}

function getAllSubstanceIds(diary: DiaryEntry[]): string[] {
  const ids = new Set<string>();
  for (const entry of diary) {
    for (const id of Object.keys(entry.substances)) ids.add(id);
  }
  return Array.from(ids);
}

function getDoseForSubstance(diary: DiaryEntry[], subId: string): string {
  const sorted = [...diary].sort((a, b) => a.date.localeCompare(b.date));
  for (const entry of sorted) {
    const s = entry.substances[subId];
    if (s?.dose) return s.dose;
  }
  return '';
}

function getStartDateForSubstance(diary: DiaryEntry[], subId: string): string {
  let earliest = '';
  for (const entry of diary) {
    if (entry.substances[subId] && (!earliest || entry.date < earliest)) earliest = entry.date;
  }
  return earliest;
}

function formatDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function parseIsoLocal(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function parseAsOf(asOf?: Date | string): Date {
  if (asOf instanceof Date && Number.isFinite(asOf.getTime())) return startOfLocalDay(asOf);
  if (typeof asOf === 'string' && isValidIsoDate(asOf)) return parseIsoLocal(asOf);
  return startOfLocalDay(new Date());
}

// ────────────────── COMPLIANCE CALCULATION ──────────────────

/**
 * Вычислить комплаенс из he_support_diary.
 * @param daysBack - период анализа (по умолчанию 30 дней)
 * @param planSubs - список плановых веществ. Если пуст, используются вещества из записей.
 * @param asOf - дата, на которую считается «сегодня» (по умолчанию now).
 * @param anchor - 'today' (по умолчанию): окно заканчивается сегодня; 'latest': архивный режим — последняя запись дневника.
 */
export function computeCompliance(
  daysBack: number = 30,
  planSubs?: string[],
  asOf?: Date | string,
  anchor: 'today' | 'latest' = 'today',
): ComplianceSummary {
  const diary = loadDiary();
  const baseNow = parseAsOf(asOf);
  const todayBase = formatDateLocal(baseNow);

  let endDate = baseNow;
  if (anchor === 'latest') {
    let latest = '';
    for (const e of diary) {
      if (e.date <= todayBase && e.date > latest) latest = e.date;
    }
    if (latest) endDate = parseIsoLocal(latest);
  }
  const todayStr = formatDateLocal(endDate);
  const span = Math.max(1, Math.trunc(Number(daysBack)) || 30);

  const windowDates: string[] = [];
  for (let i = span - 1; i >= 0; i--) {
    const d = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() - i);
    windowDates.push(formatDateLocal(d));
  }

  const diaryUpToEnd = diary.filter((e) => e.date <= todayStr);
  const byDate = new Map<string, DiaryEntry>();
  for (const e of diaryUpToEnd) if (!byDate.has(e.date)) byDate.set(e.date, e);

  const plan = Array.from(
    new Set((planSubs || []).filter((x): x is string => typeof x === 'string' && x.trim().length > 0)),
  );
  const hasPlan = plan.length > 0;
  const planSet = new Set(plan);

  // Старт отслеживания: первая запись планового вещества (или первая запись с
  // веществами без плана). Если записей ещё нет — считаем с сегодняшнего дня.
  let trackingStart = todayStr;
  const hasSubstanceKeys = (e: DiaryEntry) => Object.keys(e.substances).length > 0;
  for (const e of diaryUpToEnd) {
    const relevant = hasPlan ? Object.keys(e.substances).some((id) => planSet.has(id)) : hasSubstanceKeys(e);
    if (relevant && e.date < trackingStart) trackingStart = e.date;
  }

  const subIds = hasPlan ? plan : getAllSubstanceIds(diaryUpToEnd).sort();
  const firstSeenById = new Map<string, string>();
  for (const id of subIds) firstSeenById.set(id, getStartDateForSubstance(diaryUpToEnd, id));

  const allDays: ComplianceDay[] = windowDates.map((dateStr) => {
    const entry = byDate.get(dateStr);
    let dayIds: string[];
    if (dateStr < trackingStart) {
      dayIds = [];
    } else if (hasPlan) {
      dayIds = subIds;
    } else {
      dayIds = entry ? Object.keys(entry.substances) : [];
    }
    let total = 0;
    let taken = 0;
    const details = dayIds.map((id) => {
      const u = intakeDoseUnits(entry?.substances[id]);
      total += u.total;
      taken += u.taken;
      return {
        substance: id,
        taken: u.taken > 0 && u.taken >= u.total,
        takenUnits: u.taken,
        totalUnits: u.total,
      };
    });
    return {
      date: dateStr,
      total,
      taken,
      missed: total - taken,
      adherence: total > 0 ? Math.round((taken / total) * 100) : 0,
      details,
    };
  });

  const assignedDays = allDays.filter((d) => d.total > 0);
  const todayDay = allDays[allDays.length - 1];
  const today: ComplianceDay = todayDay
    ? { ...todayDay, details: todayDay.details.map((d) => ({ ...d })) }
    : { date: todayStr, total: 0, taken: 0, missed: 0, adherence: 0, details: [] };

  const weeks: ComplianceWeek[] = [];
  for (let w = 0; w < allDays.length; w += 7) {
    const weekDays = allDays.slice(w, Math.min(w + 7, allDays.length));
    if (weekDays.length === 0) continue;
    const totalAssigned = weekDays.reduce((s, d) => s + d.total, 0);
    const totalTaken = weekDays.reduce((s, d) => s + d.taken, 0);
    const overallAdherence = totalAssigned > 0 ? Math.round((totalTaken / totalAssigned) * 100) : 0;
    const weekAssigned = weekDays.filter((d) => d.total > 0);
    weeks.push({
      startDate: weekDays[0].date,
      endDate: weekDays[weekDays.length - 1].date,
      days: weekDays,
      overallAdherence,
      totalAssigned,
      totalTaken,
      totalMissed: totalAssigned - totalTaken,
      bestDay: weekAssigned.reduce(
        (best, d) => (d.adherence > (best?.adherence ?? -1) ? d : best),
        null as ComplianceDay | null,
      ),
      worstDay: weekAssigned.reduce(
        (worst, d) => (d.adherence < (worst?.adherence ?? 101) ? d : worst),
        null as ComplianceDay | null,
      ),
      streak: computeStreak(allDays, weekDays[weekDays.length - 1].date),
    });
  }

  // 7d / 30d adherence (знаменатель — только дни с назначениями)
  const last7d = allDays.slice(-7);
  const total7d = last7d.reduce((s, d) => s + d.total, 0);
  const taken7d = last7d.reduce((s, d) => s + d.taken, 0);
  const overall7d = total7d > 0 ? Math.round((taken7d / total7d) * 100) : 0;

  const total30d = allDays.reduce((s, d) => s + d.total, 0);
  const taken30d = allDays.reduce((s, d) => s + d.taken, 0);
  const overall30d = total30d > 0 ? Math.round((taken30d / total30d) * 100) : 0;

  const streak = computeStreak(allDays, todayStr);

  // Per-substance adherence (7d)
  const activeSubstances = subIds.map((id) => {
    let taken7 = 0;
    let total7 = 0;
    if (hasPlan) {
      for (const d of last7d) {
        if (d.total === 0) continue;
        const dd = d.details.find((x) => x.substance === id);
        const unitsTotal = dd?.totalUnits ?? 1;
        const unitsTaken = dd?.takenUnits ?? (dd?.taken ? 1 : 0);
        total7 += unitsTotal;
        taken7 += unitsTaken;
      }
    } else {
      const first = firstSeenById.get(id) || todayStr;
      for (const d of last7d) {
        if (d.date < first) continue;
        total7++;
        if (intakeDoseUnits(byDate.get(d.date)?.substances[id]).taken > 0) taken7++;
      }
    }
    return {
      id,
      name: id,
      dose: getDoseForSubstance(diaryUpToEnd, id),
      startedAt: firstSeenById.get(id) || '',
      adherence7d: total7 > 0 ? Math.round((taken7 / total7) * 100) : 0,
    };
  });

  const bestDay = assignedDays.reduce(
    (b, d) => (d.adherence > (b?.adherence ?? -1) ? d : b),
    null as ComplianceDay | null,
  );
  const worstDay = assignedDays.reduce(
    (w, d) => (d.adherence < (w?.adherence ?? 101) ? d : w),
    null as ComplianceDay | null,
  );

  // Средняя длина серии (по дням с назначениями)
  let streakCount = 0;
  let streakSum = 0;
  let streakNum = 0;
  for (const d of allDays) {
    if (d.total > 0 && d.adherence >= 80) {
      streakCount++;
    } else {
      if (streakCount > 0) {
        streakSum += streakCount;
        streakNum++;
        streakCount = 0;
      }
    }
  }
  if (streakCount > 0) {
    streakSum += streakCount;
    streakNum++;
  }
  const avgStreak = streakNum > 0 ? Math.round(streakSum / streakNum) : 0;

  const missedDoses = assignedDays.reduce((sum, d) => sum + d.missed, 0);

  const adherences = assignedDays.map((d) => d.adherence);
  const mean = adherences.reduce((a, b) => a + b, 0) / (adherences.length || 1);
  const variance = adherences.reduce((sum, a) => sum + Math.pow(a - mean, 2), 0) / (adherences.length || 1);
  const stdDev = Math.sqrt(variance);
  const consistencyScore = adherences.length > 0 ? Math.round(100 - stdDev) : 0;

  // Достижения
  const achievements: Achievement[] = [];
  if (streak >= 7) {
    achievements.push({
      id: 'streak_7',
      title: 'Неделя силы',
      description: '7 дней подряд с комплаенсом ≥80%',
      icon: '🔥',
      category: 'streak',
      unlockedAt: new Date().toISOString(),
    });
  } else {
    achievements.push({
      id: 'streak_7',
      title: 'Неделя силы',
      description: '7 дней подряд с комплаенсом ≥80%',
      icon: '🔥',
      category: 'streak',
      progress: Math.min(100, Math.round((streak / 7) * 100)),
    });
  }
  if (streak >= 30) {
    achievements.push({
      id: 'streak_30',
      title: 'Месяц дисциплины',
      description: '30 дней подряд с комплаенсом ≥80%',
      icon: '🏆',
      category: 'streak',
      unlockedAt: new Date().toISOString(),
    });
  }
  if (total30d > 0 && overall30d >= 90) {
    achievements.push({
      id: 'percent_90',
      title: 'Золотой стандарт',
      description: 'Комплаенс ≥90% за 30 дней',
      icon: '🥇',
      category: 'percentage',
      unlockedAt: new Date().toISOString(),
    });
  }
  if (adherences.length > 0 && consistencyScore >= 80) {
    achievements.push({
      id: 'consistent',
      title: 'Стабильность',
      description: 'Оценка стабильности ≥80%',
      icon: '📊',
      category: 'consistency',
      unlockedAt: new Date().toISOString(),
    });
  }
  if (assignedDays.length >= 100) {
    achievements.push({
      id: 'milestone_100',
      title: 'Сотня',
      description: '100 дней отслеживания',
      icon: '💯',
      category: 'milestone',
      unlockedAt: new Date().toISOString(),
    });
  }

  return {
    weeks,
    overall7d,
    overall30d,
    streak,
    bestWeek: weeks.reduce(
      (b: ComplianceWeek | null, w: ComplianceWeek) =>
        w.totalAssigned > 0 && w.overallAdherence > (b?.overallAdherence ?? -1) ? w : b,
      null as ComplianceWeek | null,
    ),
    today,
    activeSubstances,
    bestDay,
    worstDay,
    avgStreak,
    totalDaysTracked: assignedDays.length,
    missedDoses,
    consistencyScore: Math.max(0, Math.min(100, consistencyScore)),
    achievements,
  };
}

function computeStreak(allDays: ComplianceDay[], fromDate: string): number {
  const fromIdx = allDays.findIndex((d) => d.date === fromDate);
  if (fromIdx < 0) return 0;
  let streak = 0;
  for (let i = fromIdx; i >= 0; i--) {
    if (allDays[i].total > 0 && allDays[i].adherence >= 80) streak++;
    else break;
  }
  return streak;
}

export function getComplianceWeekLabel(w: ComplianceWeek, locale: 'ru' | 'en' = 'ru'): string {
  const s = new Date(w.startDate + 'T00:00:00');
  const e = new Date(w.endDate + 'T00:00:00');
  const months =
    locale === 'en'
      ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
      : ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  if (s.getMonth() === e.getMonth()) {
    return `${s.getDate()}-${e.getDate()} ${months[e.getMonth()]}`;
  }
  return `${s.getDate()} ${months[s.getMonth()]} - ${e.getDate()} ${months[e.getMonth()]}`;
}
