/**
 * diary-helpers.ts — чистые хелперы для встроенных дневников.
 * Без React, без UI, без localStorage. Импортируются тестами и компонентом.
 */

import { ruCount, RU_ENTRIES } from '../../../engines/ru-plural';
import { isIsoDate, localIsoDate, mondayOfIso, parseLocalIsoDate, shiftIsoDate } from '../../../core/local-date';
import { formatProfileDate, localeTag, pick, type Locale } from './profile-i18n';
import {
  heightInputUnitLabel,
  lengthToDisplay,
  weightRateToDisplay,
  weightToDisplay,
  weightUnitLabel,
  type ProfileUnits,
} from './diary-units';

/**
 * Календарный день записи (`YYYY-MM-DD`) без UTC-сдвига: `Date.parse('2026-01-01')`
 * даёт UTC-полночь, и в отрицательных часовых поясах день уезжает на сутки назад.
 * Возвращает null для невалидной/неполной даты.
 */
const entryDayKey = (raw: unknown): string | null => {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(raw ?? ''));
  return m && isIsoDate(m[1]) ? m[1] : null;
};

export type DiaryEntryLike = { id?: string; date: string; fields: { label: string; value: string; unit: string }[] };

export type DiaryKey =
  | 'sleep'
  | 'bp'
  | 'weight'
  | 'measurements'
  | 'injection'
  | 'health'
  | 'symptoms'
  | 'pain'
  | 'neuro'
  | 'acne'
  | 'hemato'
  | 'cardio';

export const PAIN_ZONE_LIST = [
  { id: 'neck', label: 'Шея' },
  { id: 'shoulders', label: 'Плечи' },
  { id: 'elbows', label: 'Локти' },
  { id: 'wrists', label: 'Запястья' },
  { id: 'upper_back', label: 'Грудной отдел' },
  { id: 'lower_back', label: 'Поясница' },
  { id: 'hips', label: 'ТБС' },
  { id: 'knees', label: 'Колени' },
  { id: 'ankles', label: 'Голеностоп' },
] as const;

const PAIN_ZONE_EN: Record<string, string> = {
  neck: 'Neck',
  shoulders: 'Shoulders',
  elbows: 'Elbows',
  wrists: 'Wrists',
  upper_back: 'Upper back',
  lower_back: 'Lower back',
  hips: 'Hips',
  knees: 'Knees',
  ankles: 'Ankles',
};

export interface PainZoneStat {
  zoneId: string;
  label: string;
  avg: number;
  last: number;
  trend: 'up' | 'down' | 'same';
}

export const computeZoneBreakdown = (
  entries: Array<{ zones?: Record<string, number> }>,
  locale: Locale = 'ru',
): PainZoneStat[] =>
  PAIN_ZONE_LIST.map((zone) => {
    const values = entries.map((e) => e.zones?.[zone.id]).filter((v): v is number => Number.isFinite(v));
    const last = values.at(-1) ?? 0;
    const previous = values.at(-2) ?? last;
    return {
      zoneId: zone.id,
      label: locale === 'en' ? (PAIN_ZONE_EN[zone.id] ?? zone.label) : zone.label,
      avg: values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0,
      last,
      trend: last > previous + 0.3 ? 'up' : last < previous - 0.3 ? 'down' : 'same',
    };
  });

export const getMostPainfulZone = (
  entries: Array<{ zones?: Record<string, number> }>,
  locale: Locale = 'ru',
): { label: string; score: number } | null => {
  const stats = computeZoneBreakdown(entries, locale);
  const worst = stats.reduce<PainZoneStat | null>(
    (best, current) => (!best || current.avg > best.avg ? current : best),
    null,
  );
  return worst && worst.avg > 0 ? { label: worst.label, score: Math.round(worst.avg * 10) / 10 } : null;
};

export const computePainImprovementStreak = (
  entries: Array<{ totalScore: number }>,
): { streak: number; trend: 'improving' | 'stable' | 'worsening' } => {
  if (entries.length < 2) return { streak: entries.length, trend: 'stable' };
  let streak = 1;
  let direction: 'improving' | 'worsening' | 'stable' = 'stable';
  for (let i = entries.length - 1; i > 0; i--) {
    const delta = entries[i].totalScore - entries[i - 1].totalScore;
    const next = delta < 0 ? 'improving' : delta > 0 ? 'worsening' : 'stable';
    if (next === 'stable' || (direction !== 'stable' && next !== direction)) break;
    direction = next;
    streak++;
  }
  return { streak, trend: direction };
};

export const computeTimeOfDayBreakdown = (entries: Array<{ timeOfDay?: string; totalScore: number }>) => {
  const groups = new Map<string, number[]>();
  entries.forEach((e) => {
    if (e.timeOfDay) groups.set(e.timeOfDay, [...(groups.get(e.timeOfDay) || []), e.totalScore]);
  });
  return [...groups]
    .map(([label, values]) => ({
      label,
      avgScore: values.reduce((s, v) => s + v, 0) / values.length,
      count: values.length,
    }))
    .sort((a, b) => b.avgScore - a.avgScore);
};

export const computeTriggerFrequency = (entries: Array<{ triggers?: string[] }>) => {
  const total = entries.length || 1;
  const counts = new Map<string, number>();
  entries.flatMap((e) => e.triggers || []).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1));
  return [...counts]
    .map(([trigger, count]) => ({ trigger, count, pct: Math.round((count / total) * 100) }))
    .sort((a, b) => b.count - a.count);
};

export const computePainTypeDistribution = (entries: Array<{ painType?: string; totalScore: number }>) => {
  const groups = new Map<string, number[]>();
  entries.forEach((e) => {
    if (e.painType) groups.set(e.painType, [...(groups.get(e.painType) || []), e.totalScore]);
  });
  return [...groups]
    .map(([type, values]) => ({
      type,
      count: values.length,
      avgScore: values.reduce((s, v) => s + v, 0) / values.length,
    }))
    .sort((a, b) => b.count - a.count);
};

export const computeReliefEffectiveness = (entries: Array<{ relief?: string[]; totalScore: number }>) => {
  const groups = new Map<string, number[]>();
  entries.forEach((e) =>
    (e.relief || []).forEach((method) => groups.set(method, [...(groups.get(method) || []), e.totalScore])),
  );
  return [...groups]
    .map(([method, values]) => ({
      method,
      count: values.length,
      avgScore: values.reduce((s, v) => s + v, 0) / values.length,
      pctWithRelief: Math.round((values.filter((v) => v <= 3).length / values.length) * 100),
    }))
    .sort((a, b) => b.pctWithRelief - a.pctWithRelief);
};

/**
 * Проход 173: «сегодня» — канон `core/local-date`. Здесь жили ТРИ одинаковые
 * копии локального форматирования (`todayIso`, `localDateKey`, `localIso`);
 * имена и сигнатуры сохранены, формула теперь одна.
 */
export const todayIso = (): string => localIsoDate();

const localDateKey = (d: Date): string => localIsoDate(d);

/** Локальный ISO-ключ даты (YYYY-MM-DD). Экспортирован для компонентов, группирующих по неделям. */
export const toLocalIso = (d: Date): string => localDateKey(d);

export const computeStreak = (entries: { date: string }[]): { current: number; best: number; totalDays: number } => {
  if (entries.length === 0) return { current: 0, best: 0, totalDays: 0 };
  const sorted = [...entries].map((e) => e.date).sort();
  const unique = Array.from(new Set(sorted));
  const uniqSet = new Set(unique);
  const today = localIsoDate();
  const yesterday = shiftIsoDate(today, -1);

  // Текущая серия — только по локальным календарным датам (localIsoDate /
  // shiftIsoDate): раньше Date.parse('YYYY-MM-DD') брал UTC-полночь и в
  // отрицательных часовых поясах setHours сдвигал её на предыдущий день.
  let current = 0;
  let cursor = today;
  while (uniqSet.has(cursor)) {
    current += 1;
    cursor = shiftIsoDate(cursor, -1);
  }
  if (current === 0) {
    // Серия не обрывается, если последняя запись была вчера (сегодня ещё не отмечено).
    const lastValid = [...unique].reverse().find((d) => parseLocalIsoDate(d) !== null);
    if (lastValid && lastValid >= yesterday) {
      let cur = lastValid;
      while (uniqSet.has(cur)) {
        current += 1;
        cur = shiftIsoDate(cur, -1);
      }
    }
  }

  // Лучшая серия: соседние валидные даты, отличающиеся ровно на один день.
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of unique) {
    if (parseLocalIsoDate(d) === null) {
      if (run > best) best = run;
      run = 0;
      prev = null;
      continue;
    }
    if (prev !== null && shiftIsoDate(prev, 1) === d) {
      run += 1;
    } else {
      if (run > best) best = run;
      run = 1;
    }
    prev = d;
  }
  if (run > best) best = run;
  return { current, best, totalDays: unique.length };
};

const extractValue = (key: DiaryKey, e: DiaryEntryLike): number | null => {
  if (key === 'sleep') {
    const f = e.fields.find((x) => x.label === 'Часы');
    if (!f) return null;
    const v = parseFloat(f.value);
    return Number.isFinite(v) ? v : null;
  }
  if (key === 'weight') {
    const f = e.fields.find((x) => x.label === 'Вес');
    if (!f) return null;
    const v = parseFloat(f.value);
    return Number.isFinite(v) ? v : null;
  }
  if (key === 'pain' || key === 'acne') {
    // HealthDiary v2 использует label «Боль»/«Акне», legacy — «Суммарно»
    const f = e.fields.find((x) => x.label === 'Суммарно' || x.label === 'Боль' || x.label === 'Акне');
    if (!f) return null;
    const v = parseFloat(f.value);
    return Number.isFinite(v) ? v : null;
  }
  if (key === 'neuro' || key === 'hemato') {
    // HealthDiary v2 использует label «Нейро»/«Гемат», legacy — «Симптомов»
    const f = e.fields.find((x) => x.label === 'Симптомов' || x.label === 'Нейро' || x.label === 'Гемат');
    if (!f) return null;
    const v = parseFloat(f.value);
    return Number.isFinite(v) ? v : null;
  }
  if (key === 'bp') {
    const sys = e.fields.find((x) => x.label === 'Систола');
    const dia = e.fields.find((x) => x.label === 'Диастола');
    if (!sys || !dia) return null;
    const s = parseFloat(sys.value);
    const d = parseFloat(dia.value);
    if (!Number.isFinite(s) || !Number.isFinite(d)) return null;
    return (s + d) / 2;
  }
  return null;
};

export const computePeriodDelta = (
  key: DiaryKey,
  entries: DiaryEntryLike[],
  locale: Locale = 'ru',
): { label: string; value: string; delta: number; color: string } | null => {
  if (entries.length < 4) return null;
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const half = Math.floor(sorted.length / 2);
  const earlier = sorted.slice(0, half);
  const recent = sorted.slice(half);
  const avg = (arr: DiaryEntryLike[]) => {
    const vals = arr.map((e) => extractValue(key, e)).filter((v): v is number => v !== null);
    return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
  };
  const avgEarlier = avg(earlier);
  const avgRecent = avg(recent);
  if (avgEarlier === null || avgRecent === null) return null;
  const delta = avgRecent - avgEarlier;
  const direction = delta > 0.05 ? '↑' : delta < -0.05 ? '↓' : '=';
  const isPositiveWhenRising = key === 'sleep';
  const isImprovement = isPositiveWhenRising ? delta > 0 : delta < 0;
  const isNeutral = key === 'weight' || key === 'bp';
  const trendColor = Math.abs(delta) < 0.05 ? '#ffffff' : isNeutral ? '#60a5fa' : isImprovement ? '#22c55e' : '#ef4444';
  return {
    label: pick(locale, `Тренд ${half} vs ${sorted.length - half}`, `Trend ${half} vs ${sorted.length - half}`),
    value: `${direction} ${Math.abs(delta).toFixed(1)}`,
    delta,
    color: trendColor,
  };
};

export const computeExtremes = (
  key: DiaryKey,
  entries: DiaryEntryLike[],
): { min: { date: string; value: number } | null; max: { date: string; value: number } | null } => {
  const result: { min: { date: string; value: number } | null; max: { date: string; value: number } | null } = {
    min: null,
    max: null,
  };
  if (entries.length === 0) return result;
  for (const e of entries) {
    const v = extractValue(key, e);
    if (v === null) continue;
    if (!result.min || v < result.min.value) result.min = { date: e.date, value: v };
    if (!result.max || v > result.max.value) result.max = { date: e.date, value: v };
  }
  return result;
};

export const groupEntriesByPeriod = (
  entries: DiaryEntryLike[],
  locale: Locale = 'ru',
): { label: string; entries: DiaryEntryLike[] }[] => {
  if (entries.length === 0) return [];
  const groups: Record<string, DiaryEntryLike[]> = {};
  const order: string[] = [];
  for (const e of entries) {
    // Календарная дата по местному времени: UTC-разбор `new Date('YYYY-MM-DD')`
    // в отрицательных поясах относил запись к соседнему дню/неделе.
    const day = entryDayKey(e.date);
    const key = day ? mondayOfIso(day) : null;
    if (!key) continue;
    if (!groups[key]) {
      groups[key] = [];
      order.push(key);
    }
    groups[key].push(e);
  }
  return order.reverse().map((k) => {
    const start = parseLocalIsoDate(k);
    const end = parseLocalIsoDate(shiftIsoDate(k, 6));
    const fmt = (d: Date | null) =>
      d ? d.toLocaleDateString(localeTag(locale), { day: 'numeric', month: 'short' }) : '';
    return {
      label: pick(locale, `Неделя ${fmt(start)} – ${fmt(end)}`, `Week ${fmt(start)} – ${fmt(end)}`),
      entries: groups[k],
    };
  });
};

export const buildSparkline = (key: DiaryKey, entries: DiaryEntryLike[]): { date: string; value: number }[] => {
  const out: { date: string; value: number }[] = [];
  for (const e of entries) {
    const v = extractValue(key, e);
    if (v !== null) out.push({ date: e.date, value: v });
  }
  return out;
};

export interface DiaryGoals {
  sleepHours: number;
  weightKg: number;
  systolicTarget: number;
}

export const defaultGoals = (): DiaryGoals => ({ sleepHours: 0, weightKg: 0, systolicTarget: 0 });

export const computeSummary = (
  key: DiaryKey,
  entries: DiaryEntryLike[],
  units: ProfileUnits = 'metric',
  locale: Locale = 'ru',
): { label: string; value: string; color: string }[] | null => {
  if (entries.length === 0) return null;
  const out: { label: string; value: string; color: string }[] = [];
  const wUnit = pick(locale, weightUnitLabel(units), weightUnitLabel(units) === 'кг' ? 'kg' : 'lb');
  const lUnit = pick(locale, heightInputUnitLabel(units), heightInputUnitLabel(units) === 'см' ? 'cm' : 'in');
  const rateUnit = pick(locale, 'нед', 'wk');
  const hourUnit = pick(locale, 'ч', 'h');
  if (key === 'sleep') {
    const hours = entries.map((e) => extractValue('sleep', e)).filter((v): v is number => v !== null);
    if (hours.length) {
      const avg = hours.reduce((s, v) => s + v, 0) / hours.length;
      out.push({ label: pick(locale, 'Записей', 'Entries'), value: String(hours.length), color: '#a78bfa' });
      out.push({
        label: pick(locale, 'Среднее', 'Average'),
        value: `${avg.toFixed(1)} ${hourUnit}`,
        color: '#a78bfa',
      });
      out.push({
        label: pick(locale, 'Мин/Макс', 'Min/Max'),
        value: `${Math.min(...hours).toFixed(1)} / ${Math.max(...hours).toFixed(1)}`,
        color: '#a78bfa',
      });
    }
  } else if (key === 'bp') {
    const sys = entries
      .map((e) => parseFloat(e.fields.find((x) => x.label === 'Систола')?.value || 'NaN'))
      .filter(Number.isFinite);
    const dia = entries
      .map((e) => parseFloat(e.fields.find((x) => x.label === 'Диастола')?.value || 'NaN'))
      .filter(Number.isFinite);
    if (sys.length) {
      out.push({ label: pick(locale, 'Записей', 'Entries'), value: String(sys.length), color: '#ef4444' });
      out.push({
        label: pick(locale, 'Ср. сист.', 'Avg systolic'),
        value: `${(sys.reduce((s, v) => s + v, 0) / sys.length).toFixed(0)}`,
        color: '#ef4444',
      });
    }
    if (dia.length) {
      out.push({
        label: pick(locale, 'Ср. диаст.', 'Avg diastolic'),
        value: `${(dia.reduce((s, v) => s + v, 0) / dia.length).toFixed(0)}`,
        color: '#ef4444',
      });
    }
  } else if (key === 'weight') {
    const w = entries.map((e) => extractValue('weight', e)).filter((v): v is number => v !== null);
    if (w.length) {
      const first = w[w.length - 1];
      const last = w[0];
      const delta = last - first;
      out.push({ label: pick(locale, 'Записей', 'Entries'), value: String(w.length), color: '#22c55e' });
      out.push({
        label: pick(locale, 'Текущий', 'Current'),
        value: `${weightToDisplay(last, units).toFixed(1)} ${wUnit}`,
        color: '#22c55e',
      });
      out.push({
        label: pick(locale, 'Δ за период', 'Δ over period'),
        value: `${delta > 0 ? '+' : ''}${weightToDisplay(delta, units).toFixed(1)} ${wUnit}`,
        color: delta > 0 ? '#22c55e' : delta < 0 ? '#ef4444' : '#22c55e',
      });

      // Body fat analysis
      const bfEntries = entries
        .map((e) => e.fields.find((f) => f.label === '% жира'))
        .filter((f): f is { label: string; value: string; unit: string } => !!f && Number.isFinite(parseFloat(f.value)))
        .map((f) => parseFloat(f.value));
      if (bfEntries.length) {
        const lastBf = bfEntries[0];
        const firstBf = bfEntries[bfEntries.length - 1];
        const bfDelta = lastBf - firstBf;
        out.push({
          label: pick(locale, '% жира (текущий)', '% fat (current)'),
          value: `${lastBf.toFixed(1)}%`,
          color: '#f59e0b',
        });
        out.push({
          label: pick(locale, 'Δ % жира', 'Δ % fat'),
          value: `${bfDelta > 0 ? '+' : ''}${bfDelta.toFixed(1)}%`,
          color: bfDelta < 0 ? '#22c55e' : bfDelta > 0 ? '#ef4444' : '#f59e0b',
        });
      }

      // Lean mass analysis
      const lmEntries = entries
        .map((e) => e.fields.find((f) => f.label === 'Мышечная масса'))
        .filter((f): f is { label: string; value: string; unit: string } => !!f && Number.isFinite(parseFloat(f.value)))
        .map((f) => parseFloat(f.value));
      if (lmEntries.length) {
        const lastLm = lmEntries[0];
        const firstLm = lmEntries[lmEntries.length - 1];
        const lmDelta = lastLm - firstLm;
        out.push({
          label: pick(locale, 'Мышечная масса', 'Lean mass'),
          value: `${weightToDisplay(lastLm, units).toFixed(1)} ${wUnit}`,
          color: '#3b82f6',
        });
        out.push({
          label: pick(locale, 'Δ мышц', 'Δ lean mass'),
          value: `${lmDelta > 0 ? '+' : ''}${weightToDisplay(lmDelta, units).toFixed(1)} ${wUnit}`,
          color: lmDelta > 0 ? '#22c55e' : lmDelta < 0 ? '#ef4444' : '#3b82f6',
        });
      }

      // Waist analysis
      const waistEntries = entries
        .map((e) => e.fields.find((f) => f.label === 'Талия'))
        .filter((f): f is { label: string; value: string; unit: string } => !!f && Number.isFinite(parseFloat(f.value)))
        .map((f) => parseFloat(f.value));
      if (waistEntries.length) {
        const lastWaist = waistEntries[0];
        const firstWaist = waistEntries[waistEntries.length - 1];
        const waistDelta = lastWaist - firstWaist;
        out.push({
          label: pick(locale, 'Талия', 'Waist'),
          value: `${lengthToDisplay(lastWaist, units).toFixed(1)} ${lUnit}`,
          color: '#8b5cf6',
        });
        out.push({
          label: pick(locale, 'Δ талия', 'Δ waist'),
          value: `${waistDelta > 0 ? '+' : ''}${lengthToDisplay(waistDelta, units).toFixed(1)} ${lUnit}`,
          color: waistDelta < 0 ? '#22c55e' : waistDelta > 0 ? '#ef4444' : '#8b5cf6',
        });
      }

      // Weekly rate of change
      if (entries.length >= 2) {
        const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
        const daysDiff = (Date.parse(sorted[sorted.length - 1].date) - Date.parse(sorted[0].date)) / 86400000;
        if (daysDiff > 0) {
          const weeklyRate = (delta / daysDiff) * 7;
          out.push({
            label: pick(locale, 'Темп/нед', 'Rate/wk'),
            value: `${weeklyRate > 0 ? '+' : ''}${weightRateToDisplay(weeklyRate, units).toFixed(2)} ${wUnit}/${rateUnit}`,
            color: weeklyRate > 0.5 ? '#ef4444' : weeklyRate < -0.5 ? '#f59e0b' : '#22c55e',
          });
        }
      }
    }
  } else if (key === 'injection' || key === 'symptoms') {
    out.push({ label: pick(locale, 'Записей', 'Entries'), value: String(entries.length), color: '#f59e0b' });
    if (entries[0]) {
      const lastDay = entryDayKey(entries[0].date);
      out.push({
        label: pick(locale, 'Последняя', 'Latest'),
        value: lastDay
          ? formatProfileDate(lastDay, locale) || String(entries[0].date ?? '')
          : String(entries[0].date ?? ''),
        color: '#f59e0b',
      });
    }
  } else if (key === 'pain' || key === 'acne') {
    const totals = entries.map((e) => extractValue(key, e)).filter((v): v is number => v !== null);
    if (totals.length) {
      const avg = totals.reduce((s, v) => s + v, 0) / totals.length;
      const colorByLevel =
        avg < (key === 'pain' ? 20 : 4)
          ? '#22c55e'
          : avg < (key === 'pain' ? 40 : 7)
            ? '#f59e0b'
            : avg < (key === 'pain' ? 60 : 9)
              ? '#f97316'
              : '#ef4444';
      const max = key === 'pain' ? 70 : 12;
      out.push({ label: pick(locale, 'Записей', 'Entries'), value: String(totals.length), color: colorByLevel });
      out.push({
        label: pick(locale, 'Ср. Σ', 'Avg Σ'),
        value: `${avg.toFixed(1)}/${max}`,
        color: colorByLevel,
      });
      out.push({
        label: pick(locale, 'Макс Σ', 'Max Σ'),
        value: `${Math.max(...totals).toFixed(0)}/${max}`,
        color: colorByLevel,
      });
    }
  } else if (key === 'neuro' || key === 'hemato') {
    const scores = entries.map((e) => extractValue(key, e)).filter((v): v is number => v !== null);
    if (scores.length) {
      const avg = scores.reduce((s, v) => s + v, 0) / scores.length;
      const max = key === 'neuro' ? 10 : 8;
      const warnLevel = key === 'neuro' ? 2 : 1;
      const dangerLevel = key === 'neuro' ? 4 : 2;
      const colorByLevel = avg >= dangerLevel ? '#ef4444' : avg >= warnLevel ? '#f59e0b' : '#22c55e';
      out.push({ label: pick(locale, 'Записей', 'Entries'), value: String(scores.length), color: colorByLevel });
      out.push({
        label: pick(locale, 'Ср. симптомов', 'Avg symptoms'),
        value: `${avg.toFixed(1)}/${max}`,
        color: colorByLevel,
      });
      out.push({
        label: pick(locale, 'Макс', 'Max'),
        value: `${Math.max(...scores)}/${max}`,
        color: colorByLevel,
      });
    }
  }
  return out;
};

export const targetHit = (
  key: DiaryKey,
  entries: DiaryEntryLike[],
  goals: DiaryGoals,
  units: ProfileUnits = 'metric',
  locale: Locale = 'ru',
): { onTarget: boolean; details: string } | null => {
  const last = entries[0];
  if (!last) return null;
  const wUnit = pick(locale, weightUnitLabel(units), weightUnitLabel(units) === 'кг' ? 'kg' : 'lb');
  if (key === 'sleep' && goals.sleepHours > 0) {
    const hours = extractValue('sleep', last);
    if (hours === null) return null;
    const onTarget = hours >= goals.sleepHours;
    return {
      onTarget,
      details: pick(
        locale,
        `${hours.toFixed(1)} ч / цель ${goals.sleepHours} ч`,
        `${hours.toFixed(1)} h / goal ${goals.sleepHours} h`,
      ),
    };
  }
  if (key === 'weight' && goals.weightKg > 0) {
    const w = extractValue('weight', last);
    if (w === null) return null;
    const diff = w - goals.weightKg;
    const onTarget = Math.abs(diff) <= 0.5;
    const goalDisplay = units === 'imperial' ? weightToDisplay(goals.weightKg, units).toFixed(1) : goals.weightKg;
    return {
      onTarget,
      details: pick(
        locale,
        `${weightToDisplay(w, units).toFixed(1)} ${wUnit} / цель ${goalDisplay} ${wUnit} (Δ ${
          diff > 0 ? '+' : ''
        }${weightToDisplay(diff, units).toFixed(1)})`,
        `${weightToDisplay(w, units).toFixed(1)} ${wUnit} / goal ${goalDisplay} ${wUnit} (Δ ${
          diff > 0 ? '+' : ''
        }${weightToDisplay(diff, units).toFixed(1)})`,
      ),
    };
  }
  if (key === 'bp' && goals.systolicTarget > 0) {
    const sys = last.fields.find((x) => x.label === 'Систола')?.value;
    if (!sys) return null;
    const n = parseFloat(sys);
    if (!Number.isFinite(n)) return null;
    return {
      onTarget: n <= goals.systolicTarget,
      details: pick(
        locale,
        `${n.toFixed(0)} / цель ≤ ${goals.systolicTarget}`,
        `${n.toFixed(0)} / goal ≤ ${goals.systolicTarget}`,
      ),
    };
  }
  return null;
};

export const detectAnomalies = (
  key: DiaryKey,
  entries: DiaryEntryLike[],
  units: ProfileUnits = 'metric',
  locale: Locale = 'ru',
): { date: string; severity: 'warn' | 'danger'; message: string }[] => {
  const issues: { date: string; severity: 'warn' | 'danger'; message: string }[] = [];
  if (entries.length === 0) return issues;
  const t = (ru: string, en: string) => pick(locale, ru, en);
  const wUnit = pick(locale, weightUnitLabel(units), weightUnitLabel(units) === 'кг' ? 'kg' : 'lb');
  if (key === 'weight') {
    // Скачки веса между соседними днями (в пределах 2 дней) и нереалистичные значения
    const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
    const vals: { date: string; w: number }[] = [];
    for (const e of sorted) {
      const w = extractValue('weight', e);
      if (w !== null && Number.isFinite(w)) vals.push({ date: e.date, w });
    }
    for (let i = 1; i < vals.length; i++) {
      const prevMs = Date.parse(vals[i - 1].date);
      const curMs = Date.parse(vals[i].date);
      if (!Number.isFinite(prevMs) || !Number.isFinite(curMs)) continue;
      const dayDiff = (curMs - prevMs) / 86400000;
      if (dayDiff <= 0 || dayDiff > 2) continue; // пропуски в ведении не считаем скачком
      const delta = vals[i].w - vals[i - 1].w;
      const pct = vals[i - 1].w > 0 ? (Math.abs(delta) / vals[i - 1].w) * 100 : 0;
      const deltaDisplay = weightToDisplay(delta, units).toFixed(1);
      if (pct >= 5 || Math.abs(delta) >= 5) {
        issues.push({
          date: vals[i].date,
          severity: 'danger',
          message: t(
            `Скачок веса ${delta > 0 ? '+' : ''}${deltaDisplay} ${wUnit} за день`,
            `Weight jump ${delta > 0 ? '+' : ''}${deltaDisplay} ${wUnit} in a day`,
          ),
        });
      } else if (pct >= 2 || Math.abs(delta) >= 2) {
        issues.push({
          date: vals[i].date,
          severity: 'warn',
          message: t(
            `Скачок веса ${delta > 0 ? '+' : ''}${deltaDisplay} ${wUnit} за день`,
            `Weight jump ${delta > 0 ? '+' : ''}${deltaDisplay} ${wUnit} in a day`,
          ),
        });
      }
    }
    for (const e of sorted) {
      const w = extractValue('weight', e);
      if (w !== null && (w < 25 || w > 350)) {
        issues.push({
          date: e.date,
          severity: 'warn',
          message: t(
            `Вес ${weightToDisplay(w, units).toFixed(1)} ${wUnit} вне правдоподобного диапазона (${weightToDisplay(25, units)}–${weightToDisplay(350, units)})`,
            `Weight ${weightToDisplay(w, units).toFixed(1)} ${wUnit} outside plausible range (${weightToDisplay(25, units)}–${weightToDisplay(350, units)})`,
          ),
        });
      }
    }
    return issues;
  }
  for (const e of entries) {
    if (key === 'bp') {
      const sys = parseFloat(e.fields.find((x) => x.label === 'Систола')?.value || 'NaN');
      const dia = parseFloat(e.fields.find((x) => x.label === 'Диастола')?.value || 'NaN');
      const pulse = parseFloat(e.fields.find((x) => x.label === 'Пульс')?.value || 'NaN');
      if (Number.isFinite(sys) && sys >= 160)
        issues.push({
          date: e.date,
          severity: 'danger',
          message: t(`АД ${sys.toFixed(0)} (высокая систола)`, `BP ${sys.toFixed(0)} (high systolic)`),
        });
      else if (Number.isFinite(sys) && sys >= 140)
        issues.push({
          date: e.date,
          severity: 'warn',
          message: t(`АД ${sys.toFixed(0)} (умеренно повышено)`, `BP ${sys.toFixed(0)} (moderately elevated)`),
        });
      if (Number.isFinite(dia) && dia >= 100)
        issues.push({
          date: e.date,
          severity: 'danger',
          message: t(`Диастола ${dia.toFixed(0)} (высокая)`, `Diastolic ${dia.toFixed(0)} (high)`),
        });
      else if (Number.isFinite(dia) && dia >= 90)
        issues.push({
          date: e.date,
          severity: 'warn',
          message: t(
            `Диастола ${dia.toFixed(0)} (умеренно повышено)`,
            `Diastolic ${dia.toFixed(0)} (moderately elevated)`,
          ),
        });
      if (Number.isFinite(pulse) && pulse >= 100)
        issues.push({
          date: e.date,
          severity: 'warn',
          message: t(`Пульс ${pulse.toFixed(0)} (тахикардия)`, `Pulse ${pulse.toFixed(0)} (tachycardia)`),
        });
      if (Number.isFinite(pulse) && pulse < 50 && pulse > 0)
        issues.push({
          date: e.date,
          severity: 'warn',
          message: t(`Пульс ${pulse.toFixed(0)} (брадикардия)`, `Pulse ${pulse.toFixed(0)} (bradycardia)`),
        });
    } else if (key === 'sleep') {
      const hours = parseFloat(e.fields.find((x) => x.label === 'Часы')?.value || 'NaN');
      const quality = parseFloat(e.fields.find((x) => x.label === 'Качество')?.value || 'NaN');
      const latency = parseFloat(e.fields.find((x) => x.label === 'Латентность')?.value || 'NaN');
      const alcohol = e.fields.find((x) => x.label === 'Алкоголь')?.value === 'да';
      if (Number.isFinite(hours) && hours < 5)
        issues.push({
          date: e.date,
          severity: 'danger',
          message: t(`Сон ${hours.toFixed(1)} ч (очень мало)`, `Sleep ${hours.toFixed(1)} h (very little)`),
        });
      else if (Number.isFinite(hours) && hours < 6)
        issues.push({
          date: e.date,
          severity: 'warn',
          message: t(`Сон ${hours.toFixed(1)} ч (мало)`, `Sleep ${hours.toFixed(1)} h (little)`),
        });
      if (Number.isFinite(quality) && quality <= 1)
        issues.push({
          date: e.date,
          severity: 'danger',
          message: t('Качество сна 1/5 (критично низкое)', 'Sleep quality 1/5 (critically low)'),
        });
      else if (Number.isFinite(quality) && quality === 2)
        issues.push({
          date: e.date,
          severity: 'warn',
          message: t('Качество сна 2/5 (низкое)', 'Sleep quality 2/5 (low)'),
        });
      if (Number.isFinite(latency) && latency > 45)
        issues.push({
          date: e.date,
          severity: 'warn',
          message: t(`Засыпание ${latency.toFixed(0)} мин (долгое)`, `Sleep latency ${latency.toFixed(0)} min (long)`),
        });
      if (alcohol && Number.isFinite(quality) && quality <= 2)
        issues.push({
          date: e.date,
          severity: 'warn',
          message: t('Алкоголь + плохое качество сна', 'Alcohol + poor sleep quality'),
        });
    } else if (key === 'pain') {
      const total = extractValue('pain', e);
      const painMax = PAIN_ZONE_LIST.length * 10;
      if (total !== null && total >= 60)
        issues.push({
          date: e.date,
          severity: 'danger',
          message: t(
            `Боль Σ=${total.toFixed(0)}/${painMax} (критично)`,
            `Pain Σ=${total.toFixed(0)}/${painMax} (critical)`,
          ),
        });
      else if (total !== null && total >= 40)
        issues.push({
          date: e.date,
          severity: 'warn',
          message: t(
            `Боль Σ=${total.toFixed(0)}/${painMax} (выражено)`,
            `Pain Σ=${total.toFixed(0)}/${painMax} (severe)`,
          ),
        });
    } else if (key === 'neuro') {
      const sc = extractValue('neuro', e);
      if (sc !== null && sc >= 6)
        issues.push({
          date: e.date,
          severity: 'danger',
          message: t(`Нейро Σ=${sc.toFixed(0)}/10 (тяжёлое)`, `Neuro Σ=${sc.toFixed(0)}/10 (severe)`),
        });
      else if (sc !== null && sc >= 4)
        issues.push({
          date: e.date,
          severity: 'warn',
          message: t(`Нейро Σ=${sc.toFixed(0)}/10 (умеренно)`, `Neuro Σ=${sc.toFixed(0)}/10 (moderate)`),
        });
    } else if (key === 'acne') {
      const total = extractValue('acne', e);
      if (total !== null && total >= 9)
        issues.push({
          date: e.date,
          severity: 'danger',
          message: t(`Акне Σ=${total.toFixed(0)}/12 (тяжёлое)`, `Acne Σ=${total.toFixed(0)}/12 (severe)`),
        });
      else if (total !== null && total >= 7)
        issues.push({
          date: e.date,
          severity: 'warn',
          message: t(`Акне Σ=${total.toFixed(0)}/12 (выражено)`, `Acne Σ=${total.toFixed(0)}/12 (marked)`),
        });
    } else if (key === 'hemato') {
      const sc = extractValue('hemato', e);
      if (sc !== null && sc >= 3)
        issues.push({
          date: e.date,
          severity: 'danger',
          message: t(`Гемат Σ=${sc.toFixed(0)}/8 (требуется ОАК)`, `Hemato Σ=${sc.toFixed(0)}/8 (CBC needed)`),
        });
    }
  }
  return issues;
};

export const filterByRange = (entries: DiaryEntryLike[], rangeDays: 'all' | '7' | '30' | '90'): DiaryEntryLike[] => {
  if (rangeDays === 'all') return entries;
  // Календарное окно: сегодня и (N-1) предыдущих дней по местному календарю.
  const cutoff = shiftIsoDate(localIsoDate(), -(Number(rangeDays) - 1));
  return entries.filter((e) => {
    const day = entryDayKey(e.date);
    if (!day) return true;
    return day >= cutoff;
  });
};

// ─── Сравнение с прошлой неделей ──────────────────────────────────────────

export const compareWithLastWeek = (
  entries: { date: string; value: number }[],
): {
  thisWeek: { mean: number; count: number } | null;
  lastWeek: { mean: number; count: number } | null;
  delta: number | null;
  pct: number | null;
  better: 'up' | 'down' | 'same' | null;
} => {
  if (entries.length < 2) return { thisWeek: null, lastWeek: null, delta: null, pct: null, better: null };
  // Границы недель — календарные дни: эта неделя = сегодня и 6 дней до,
  // прошлая = 7 дней перед ней. UTC-разбор дат путал границы в поясах.
  const today = localIsoDate();
  const thisStart = shiftIsoDate(today, -6);
  const lastStart = shiftIsoDate(today, -13);
  const thisWeekValues: number[] = [];
  const lastWeekValues: number[] = [];
  for (const e of entries) {
    const day = entryDayKey(e.date);
    if (!day || !Number.isFinite(e.value)) continue;
    if (day >= thisStart) thisWeekValues.push(e.value);
    else if (day >= lastStart) lastWeekValues.push(e.value);
  }
  if (thisWeekValues.length === 0 && lastWeekValues.length === 0) {
    return { thisWeek: null, lastWeek: null, delta: null, pct: null, better: null };
  }
  const avg = (arr: number[]) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : null);
  const thisMean = avg(thisWeekValues);
  const lastMean = avg(lastWeekValues);
  const delta = thisMean !== null && lastMean !== null ? thisMean - lastMean : null;
  const pct = delta !== null && lastMean !== null && lastMean !== 0 ? (delta / lastMean) * 100 : null;
  let better: 'up' | 'down' | 'same' | null = null;
  if (delta === null || Math.abs(delta) < 0.05) better = 'same';
  else better = delta > 0 ? 'up' : 'down';
  return {
    thisWeek: thisMean !== null ? { mean: thisMean, count: thisWeekValues.length } : null,
    lastWeek: lastMean !== null ? { mean: lastMean, count: lastWeekValues.length } : null,
    delta,
    pct,
    better,
  };
};

// ─── Сортировка и пагинация для таблицы ──────────────────────────────────

export type SortDir = 'asc' | 'desc';
export interface SortState {
  key: string;
  dir: SortDir;
}

export const sortEntries = (entries: DiaryEntryLike[], sort: SortState): DiaryEntryLike[] => {
  const sorted = [...entries];
  sorted.sort((a, b) => {
    let av: number | string = a.date;
    let bv: number | string = b.date;
    if (sort.key === 'date') {
      av = a.date;
      bv = b.date;
    } else {
      const af = a.fields.find((f) => f.label === sort.key);
      const bf = b.fields.find((f) => f.label === sort.key);
      const an = af ? parseFloat(af.value) : NaN;
      const bn = bf ? parseFloat(bf.value) : NaN;
      if (Number.isFinite(an) && Number.isFinite(bn)) {
        av = an;
        bv = bn;
      } else {
        av = af?.value || '';
        bv = bf?.value || '';
      }
    }
    if (av < bv) return sort.dir === 'asc' ? -1 : 1;
    if (av > bv) return sort.dir === 'asc' ? 1 : -1;
    return 0;
  });
  return sorted;
};

export const paginate = <T>(
  items: T[],
  page: number,
  pageSize: number,
): { pageItems: T[]; totalPages: number; pageStart: number; pageEnd: number; total: number } => {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const pageEnd = Math.min(pageStart + pageSize, total);
  return { pageItems: items.slice(pageStart, pageEnd), totalPages, pageStart, pageEnd, total };
};

// ─── Корреляция между двумя дневниками ──────────────────────────────────

export const pearsonCorrelation = (x: number[], y: number[]): { r: number; n: number } | null => {
  const n = Math.min(x.length, y.length);
  if (n < 3) return null;
  const xs = x.slice(0, n);
  const ys = y.slice(0, n);
  const xm = xs.reduce((s, v) => s + v, 0) / n;
  const ym = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0,
    dx = 0,
    dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - xm;
    const b = ys[i] - ym;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const denom = Math.sqrt(dx * dy);
  if (denom === 0) return null;
  return { r: num / denom, n };
};

/** Корреляция между двумя дневниками по датам (только совпадающие даты). */
export const crossCorrelation = (
  a: { date: string; value: number }[],
  b: { date: string; value: number }[],
): { r: number; n: number; positive: boolean; strength: 'weak' | 'moderate' | 'strong' } | null => {
  const map = new Map(a.map((p) => [p.date, p.value]));
  const pairs: { x: number; y: number }[] = [];
  for (const p of b) {
    const av = map.get(p.date);
    if (av !== undefined && Number.isFinite(av) && Number.isFinite(p.value)) {
      pairs.push({ x: av, y: p.value });
    }
  }
  if (pairs.length < 3) return null;
  const xs = pairs.map((p) => p.x);
  const ys = pairs.map((p) => p.y);
  const res = pearsonCorrelation(xs, ys);
  if (!res) return null;
  const ar = Math.abs(res.r);
  const strength: 'weak' | 'moderate' | 'strong' = ar >= 0.7 ? 'strong' : ar >= 0.4 ? 'moderate' : 'weak';
  return { r: res.r, n: res.n, positive: res.r > 0, strength };
};

/** Лагованная корреляция: как b в будущем связан с a в прошлом (lag дней). */
export const laggedCorrelation = (
  a: { date: string; value: number }[],
  b: { date: string; value: number }[],
  lagDays: number,
): { r: number; n: number; positive: boolean; strength: 'weak' | 'moderate' | 'strong' } | null => {
  const aMap = new Map(a.map((p) => [p.date, p.value]));
  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of b) {
    // Проход 173: сдвиг на N дней назад — арифметика над date-only строкой
    // (`shiftIsoDate`), а не UTC-вырез из Date. Раньше битая дата ещё и роняла
    // корреляцию исключением `toISOString` на Invalid Date.
    const targetDate = shiftIsoDate(p.date, -lagDays);
    const av = aMap.get(targetDate);
    if (av !== undefined && Number.isFinite(av) && Number.isFinite(p.value)) {
      xs.push(av);
      ys.push(p.value);
    }
  }
  const res = pearsonCorrelation(xs, ys);
  if (!res) return null;
  const ar = Math.abs(res.r);
  const strength: 'weak' | 'moderate' | 'strong' = ar >= 0.7 ? 'strong' : ar >= 0.4 ? 'moderate' : 'weak';
  return { r: res.r, n: res.n, positive: res.r > 0, strength };
};

/** Расширенная корреляция между парой дневников с интерпретацией. */
export interface CrossCorrResult {
  aKey: DiaryKey;
  bKey: DiaryKey;
  r: number;
  n: number;
  positive: boolean;
  strength: 'weak' | 'moderate' | 'strong';
  label: string;
  interpretation: string;
}

/** Предопределённые пары дневников для корреляционного анализа. */
export const CORRELATION_PAIRS: { a: DiaryKey; b: DiaryKey; label: string; description: string }[] = [
  { a: 'sleep', b: 'weight', label: 'Сон ↔ Вес', description: 'Недосып повышает кортизол → удержание воды/аппетит' },
  { a: 'sleep', b: 'bp', label: 'Сон ↔ АД', description: 'Мало сна → повышение систолического/диастолического' },
  { a: 'sleep', b: 'bp', label: 'Сон ↔ Пульс', description: 'Дефицит сна → повышение пульса в покое (HRV ↓)' },
  {
    a: 'sleep',
    b: 'pain',
    label: 'Сон ↔ Боль',
    description: 'Плохой сон → снижение порога боли / хроническая боль → бессонница',
  },
  { a: 'sleep', b: 'neuro', label: 'Сон ↔ Нейро', description: 'Качество сна ↔ когнитивная нагрузка / настроение' },
  { a: 'weight', b: 'bp', label: 'Вес ↔ АД', description: 'Избыточный вес → гипертензия; потеря веса → нормализация' },
  { a: 'weight', b: 'cardio', label: 'Вес ↔ Кардио', description: 'Кардио облегчает дефицит калорий → потеря веса' },
  { a: 'bp', b: 'cardio', label: 'АД ↔ Кардио', description: 'Регулярное кардио → снижение АД (пост-эффект)' },
  {
    a: 'sleep',
    b: 'cardio',
    label: 'Сон ↔ Кардио',
    description: 'Кардио улучшает качество сна; но позднее — может мешать',
  },
  { a: 'weight', b: 'pain', label: 'Вес ↔ Боль', description: 'Избыточный вес → нагрузка на суставы/поясницу' },
  {
    a: 'injection',
    b: 'pain',
    label: 'Инъекции ↔ Боль',
    description: 'Частые уколы в одной зоне → локальная воспаленность/боль',
  },
  {
    a: 'injection',
    b: 'health',
    label: 'Инъекции ↔ Здоровье',
    description: 'Побочные эффекты препаратов → симптомы здоровья',
  },
];

const CORRELATION_LABELS_EN: Record<string, string> = {
  'Сон ↔ Вес': 'Sleep ↔ Weight',
  'Сон ↔ АД': 'Sleep ↔ BP',
  'Сон ↔ Пульс': 'Sleep ↔ Pulse',
  'Сон ↔ Боль': 'Sleep ↔ Pain',
  'Сон ↔ Нейро': 'Sleep ↔ Neuro',
  'Вес ↔ АД': 'Weight ↔ BP',
  'Вес ↔ Кардио': 'Weight ↔ Cardio',
  'АД ↔ Кардио': 'BP ↔ Cardio',
  'Сон ↔ Кардио': 'Sleep ↔ Cardio',
  'Вес ↔ Боль': 'Weight ↔ Pain',
  'Инъекции ↔ Боль': 'Injections ↔ Pain',
  'Инъекции ↔ Здоровье': 'Injections ↔ Health',
};

const CORRELATION_DESC_EN: Record<string, string> = {
  'Недосып повышает кортизол → удержание воды/аппетит': 'Sleep debt raises cortisol → water retention/appetite',
  'Мало сна → повышение систолического/диастолического': 'Little sleep → higher systolic/diastolic',
  'Дефицит сна → повышение пульса в покое (HRV ↓)': 'Sleep deficit → higher resting pulse (HRV ↓)',
  'Плохой сон → снижение порога боли / хроническая боль → бессонница':
    'Poor sleep → lower pain threshold / chronic pain → insomnia',
  'Качество сна ↔ когнитивная нагрузка / настроение': 'Sleep quality ↔ cognitive load / mood',
  'Избыточный вес → гипертензия; потеря веса → нормализация':
    'Excess weight → hypertension; weight loss → normalization',
  'Кардио облегчает дефицит калорий → потеря веса': 'Cardio eases calorie deficit → weight loss',
  'Регулярное кардио → снижение АД (пост-эффект)': 'Regular cardio → lower BP (post-exercise effect)',
  'Кардио улучшает качество сна; но позднее — может мешать':
    'Cardio improves sleep quality; but late sessions may interfere',
  'Избыточный вес → нагрузка на суставы/поясницу': 'Excess weight → load on joints/lower back',
  'Частые уколы в одной зоне → локальная воспаленность/боль':
    'Frequent injections in one zone → local inflammation/pain',
  'Побочные эффекты препаратов → симптомы здоровья': 'Substance side effects → health symptoms',
};

/** Вычисляет все заданные корреляции между дневниками. */
export const computeAllCorrelations = (
  diaries: Record<DiaryKey, { date: string; value: number }[]>,
  pairs: { a: DiaryKey; b: DiaryKey; label: string; description: string }[] = CORRELATION_PAIRS,
  locale: Locale = 'ru',
): CrossCorrResult[] => {
  return pairs
    .map(({ a, b, label: pairLabel, description }) => {
      const dataA = diaries[a];
      const dataB = diaries[b];
      if (!dataA?.length || !dataB?.length) return null;
      const corr = crossCorrelation(dataA, dataB);
      if (!corr) return null;
      const baseDescription = locale === 'en' ? (CORRELATION_DESC_EN[description] ?? description) : description;
      let interpretation = baseDescription;
      if (corr.strength === 'strong')
        interpretation +=
          '. ' +
          pick(
            locale,
            (corr.positive ? 'Прямая связь' : 'Обратная связь') + ' (сильная)',
            (corr.positive ? 'Direct relationship' : 'Inverse relationship') + ' (strong)',
          );
      else if (corr.strength === 'moderate')
        interpretation +=
          '. ' +
          pick(
            locale,
            (corr.positive ? 'Прямая' : 'Обратная') + ' связь (умеренная)',
            (corr.positive ? 'Direct' : 'Inverse') + ' relationship (moderate)',
          );
      else
        interpretation += '. ' + pick(locale, 'Связь слабая / незначительна', 'Relationship is weak / not significant');
      const label = locale === 'en' ? (CORRELATION_LABELS_EN[pairLabel] ?? pairLabel) : pairLabel;
      return { ...corr, aKey: a, bKey: b, label, interpretation };
    })
    .filter((x): x is CrossCorrResult => x !== null && 'label' in x);
};

/** Группирует корреляции по силе для удобного отображения. */
export const groupCorrelationsByStrength = (
  corrs: CrossCorrResult[],
): Record<'strong' | 'moderate' | 'weak', CrossCorrResult[]> => ({
  strong: corrs.filter((c) => c.strength === 'strong'),
  moderate: corrs.filter((c) => c.strength === 'moderate'),
  weak: corrs.filter((c) => c.strength === 'weak'),
});

// ─── Заполненность дневников за сегодня ──────────────────────────────────

export const dailyCompletion = (
  keys: { key: DiaryKey; hasEntry: boolean; lastDate?: string }[],
): { filled: number; total: number; pct: number; missing: DiaryKey[] } => {
  // Проход 173: «сегодня» — канон календаря. Прежний второй ключ был UTC-датой
  // (`toISOString`) и путал заполненность утром; теперь день один, и вторая
  // проверка была бы дублем того же значения — убрана.
  const today = todayIso();
  const isToday = (date?: string) => date === today;
  const filled = keys.filter((k) => k.hasEntry && isToday(k.lastDate)).length;
  const missing = keys.filter((k) => !k.hasEntry || !isToday(k.lastDate)).map((k) => k.key);
  return { filled, total: keys.length, pct: keys.length > 0 ? Math.round((filled / keys.length) * 100) : 0, missing };
};

// ─── Темп-цели: «спать ≥7ч минимум 5 дней из 7 последних» ─────────────

export interface PaceTarget {
  weeklyDays: number; // сколько дней за неделю (1..7)
  windowDays: number; // сколько дней рассматриваем (обычно 7)
}

export const PACE_TARGETS: Partial<Record<DiaryKey, PaceTarget>> = {
  sleep: { weeklyDays: 5, windowDays: 7 },
  weight: { weeklyDays: 3, windowDays: 7 },
  bp: { weeklyDays: 3, windowDays: 7 },
  pain: { weeklyDays: 3, windowDays: 7 },
  neuro: { weeklyDays: 3, windowDays: 7 },
  acne: { weeklyDays: 3, windowDays: 7 },
  hemato: { weeklyDays: 3, windowDays: 7 },
};

export const computePace = (
  key: DiaryKey,
  entries: { date: string }[],
): { target: PaceTarget | null; achieved: number; needed: number; pct: number; ok: boolean } | null => {
  const t = PACE_TARGETS[key];
  if (!t) return null;
  // Окно — календарные дни (сегодня и windowDays-1 предыдущих).
  const cutoff = shiftIsoDate(localIsoDate(), -(t.windowDays - 1));
  const inWindow = entries.filter((e) => {
    const day = entryDayKey(e.date);
    return !!day && day >= cutoff;
  });
  // Считаем уникальные дни
  const uniqDays = new Set(inWindow.map((e) => e.date));
  return {
    target: t,
    achieved: uniqDays.size,
    needed: t.weeklyDays,
    pct: Math.round((uniqDays.size / t.weeklyDays) * 100),
    ok: uniqDays.size >= t.weeklyDays,
  };
};

// ─── Streak (серия дней подряд) — алиас для обратной совместимости ──────
/** @deprecated используйте computeStreak(entries).current — единая реализация */
export const currentStreak = (entries: { date: string }[]): number => computeStreak(entries).current;

// ─── Статистика распределения ──────────────────────────────────────────────

export interface DistributionStats {
  count: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  stdDev: number;
  p25: number;
  p75: number;
  iqr: number;
}

export const computeDistribution = (values: number[]): DistributionStats | null => {
  const v = values.filter((x) => Number.isFinite(x));
  if (v.length < 2) return null;
  const sorted = [...v].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const sum = v.reduce((s, x) => s + x, 0);
  const mean = sum / v.length;
  const variance = v.reduce((s, x) => s + (x - mean) ** 2, 0) / v.length;
  const stdDev = Math.sqrt(variance);
  const q = (p: number) => {
    const idx = (sorted.length - 1) * p;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  };
  const median = q(0.5);
  const p25 = q(0.25);
  const p75 = q(0.75);
  return { count: v.length, min, max, mean, median, stdDev, p25, p75, iqr: p75 - p25 };
};

// ─── Зоны нормы по типу дневника ───────────────────────────────────────────

export interface NormalRange {
  low: number;
  high: number;
  warnLow?: number;
  warnHigh?: number;
  unit: string;
  description: string;
}

const PAIN_MAX = PAIN_ZONE_LIST.length * 10;
const NORMAL_RANGES: Partial<Record<DiaryKey, NormalRange>> = {
  sleep: { low: 7, high: 9, warnLow: 6, warnHigh: 10, unit: 'ч', description: 'Норма сна для взрослого: 7–9 ч' },
  bp: {
    low: 90,
    high: 120,
    warnLow: 80,
    warnHigh: 140,
    unit: 'мм рт.ст.',
    description: 'Норма систолического АД: 90–120',
  },
  weight: { low: 50, high: 120, unit: 'кг', description: 'Вес в пределах нормы ИМТ' },
  pain: {
    low: 0,
    high: 20,
    warnLow: 0,
    warnHigh: 40,
    unit: `/${PAIN_MAX}`,
    description: `Боль в суставах: ≤20 из ${PAIN_MAX}`,
  },
  neuro: { low: 0, high: 1, warnLow: 0, warnHigh: 4, unit: '/10', description: 'Нейросимптомы: ≤1 из 10' },
  acne: { low: 0, high: 3, warnLow: 0, warnHigh: 7, unit: '/12', description: 'Акне: ≤3 из 12' },
  hemato: { low: 0, high: 1, warnLow: 0, warnHigh: 2, unit: '/8', description: 'Гематологические симптомы: ≤1 из 8' },
};

const NORMAL_RANGES_EN: Partial<Record<DiaryKey, NormalRange>> = {
  sleep: { low: 7, high: 9, warnLow: 6, warnHigh: 10, unit: 'h', description: 'Adult sleep norm: 7–9 h' },
  bp: {
    low: 90,
    high: 120,
    warnLow: 80,
    warnHigh: 140,
    unit: 'mmHg',
    description: 'Systolic BP norm: 90–120',
  },
  weight: { low: 50, high: 120, unit: 'kg', description: 'Weight within normal BMI' },
  pain: {
    low: 0,
    high: 20,
    warnLow: 0,
    warnHigh: 40,
    unit: `/${PAIN_MAX}`,
    description: `Joint pain: ≤20 of ${PAIN_MAX}`,
  },
  neuro: { low: 0, high: 1, warnLow: 0, warnHigh: 4, unit: '/10', description: 'Neuro symptoms: ≤1 of 10' },
  acne: { low: 0, high: 3, warnLow: 0, warnHigh: 7, unit: '/12', description: 'Acne: ≤3 of 12' },
  hemato: { low: 0, high: 1, warnLow: 0, warnHigh: 2, unit: '/8', description: 'Hematologic symptoms: ≤1 of 8' },
};

export const getNormalRange = (key: DiaryKey, locale: Locale = 'ru'): NormalRange | null => {
  if (locale === 'en') return NORMAL_RANGES_EN[key] || null;
  return NORMAL_RANGES[key] || null;
};

export const classifyValue = (key: DiaryKey, value: number): 'normal' | 'warn' | 'danger' | 'unknown' => {
  const r = NORMAL_RANGES[key];
  if (!r) return 'unknown';
  if (value >= r.low && value <= r.high) return 'normal';
  if (r.warnLow !== undefined && value < r.warnLow) return 'danger';
  if (r.warnHigh !== undefined && value > r.warnHigh) return 'danger';
  return 'warn';
};

// ─── Гистограмма по неделям ────────────────────────────────────────────────

export interface WeeklyHistogramGoal {
  key: DiaryKey;
  target: number;
  label: string;
  color: string;
}

export interface WeeklyHistogramEntry {
  weekStart: string;
  count: number;
  sum: number;
  mean: number;
  min: number;
  max: number;
  goal?: WeeklyHistogramGoal;
  goalStatus?: 'above' | 'below' | 'met' | 'exceeded';
}

export const buildWeeklyHistogram = (
  values: { date: string; value: number }[],
  goals?: WeeklyHistogramGoal[],
): WeeklyHistogramEntry[] => {
  if (values.length === 0) return [];
  const groups: Record<string, number[]> = {};
  for (const v of values) {
    const day = entryDayKey(v.date);
    const d = day ? parseLocalIsoDate(day) : null;
    if (!day || !d) continue;
    const dow = d.getDay() === 0 ? 6 : d.getDay() - 1;
    const key = shiftIsoDate(day, -dow);
    if (!groups[key]) groups[key] = [];
    if (Number.isFinite(v.value)) groups[key].push(v.value);
  }
  const result: WeeklyHistogramEntry[] = [];
  for (const k of Object.keys(groups).sort()) {
    const arr = groups[k];
    if (arr.length === 0) continue;
    const mean = arr.reduce((s, v) => s + v, 0) / arr.length;
    const goal = goals?.find((g) => g.key === 'weight' || g.key === 'sleep' || g.key === 'bp' || g.key === 'cardio');
    let goalStatus: WeeklyHistogramEntry['goalStatus'] = undefined;
    if (goal && Number.isFinite(mean)) {
      if (mean >= goal.target * 1.1) goalStatus = 'exceeded';
      else if (mean >= goal.target) goalStatus = 'met';
      else if (mean >= goal.target * 0.8) goalStatus = 'below';
      else goalStatus = 'below';
    }
    result.push({
      weekStart: k,
      count: arr.length,
      sum: arr.reduce((s, v) => s + v, 0),
      mean,
      min: Math.min(...arr),
      max: Math.max(...arr),
      goal,
      goalStatus,
    });
  }
  return result;
};

// ─── Распределение по часам суток (для дневников с полем «время») ─────────

export const buildHourDistribution = (dates: string[]): { hour: number; count: number }[] => {
  const counts = new Array(24).fill(0);
  for (const d of dates) {
    const date = new Date(d);
    if (isNaN(date.getTime())) continue;
    counts[date.getHours()]++;
  }
  return counts.map((c, i) => ({ hour: i, count: c }));
};

// ─── Экспорт SVG в PNG через Canvas ────────────────────────────────────────
// АПК: <a download> в WebView не сохраняет — PNG-Blob уходит в Documents + Share.

export const exportSvgAsPng = (svgEl: SVGSVGElement, filename: string) => {
  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(svgEl);
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => {
    const w = svgEl.clientWidth || svgEl.viewBox.baseVal.width || 600;
    const h = svgEl.clientHeight || svgEl.viewBox.baseVal.height || 200;
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      URL.revokeObjectURL(url);
      return;
    }
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((pngBlob) => {
      if (!pngBlob) {
        URL.revokeObjectURL(url);
        return;
      }
      void import('../../../core/apk-share')
        .then(({ saveBlobApk }) => saveBlobApk(filename, pngBlob))
        .then(() => {
          setTimeout(() => {
            URL.revokeObjectURL(url);
          }, 500);
        });
    }, 'image/png');
  };
  img.onerror = () => URL.revokeObjectURL(url);
  img.src = url;
};

// ─── Экспорт SVG как файл ──────────────────────────────────────────────────

export const exportSvgAsFile = (svgEl: SVGSVGElement, filename: string) => {
  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(svgEl);
  // АПК: <a download> в WebView не сохраняет — SVG-текст в Documents + Share.
  void import('../../../core/apk-share').then(({ saveTextFileApk }) =>
    saveTextFileApk(filename, svgString, 'image/svg+xml;charset=utf-8'),
  );
};

// ─── Сводный балл сна (0-100) ────────────────────────────────────────────

export interface SleepScoreBreakdown {
  label: string;
  pct: number;
  ok: boolean;
  detail: string;
}
export interface SleepScore {
  score: number;
  breakdown: SleepScoreBreakdown[];
}
export interface SleepScoreGoals {
  targetHours: number;
  targetQuality: number;
  targetLatency: number;
  targetAwakenings: number;
}

export const computeSleepScore = (
  entries: DiaryEntryLike[],
  goals: SleepScoreGoals,
  locale: Locale = 'ru',
): SleepScore | null => {
  if (entries.length === 0) return null;
  const avg = (arr: number[]) => arr.reduce((s, v) => s + v, 0) / arr.length;
  const hoursVals = entries.map((e) => extractValue('sleep', e)).filter((v): v is number => v !== null);
  if (hoursVals.length === 0) return null;
  const qualityVals = entries
    .map((e) => parseFloat(e.fields.find((f) => f.label === 'Качество')?.value || 'NaN'))
    .filter(Number.isFinite);
  const latencyVals = entries
    .map((e) => parseFloat(e.fields.find((f) => f.label === 'Латентность')?.value || 'NaN'))
    .filter(Number.isFinite);
  const awakeningVals = entries
    .map((e) => parseFloat(e.fields.find((f) => f.label === 'Пробуждений')?.value || 'NaN'))
    .filter(Number.isFinite);
  const avgHours = avg(hoursVals);
  const avgQuality = qualityVals.length ? avg(qualityVals) : 0;
  const avgLatency = latencyVals.length ? avg(latencyVals) : goals.targetLatency;
  const avgAwakenings = awakeningVals.length ? avg(awakeningVals) : goals.targetAwakenings;
  const clamp = (v: number) => Math.max(0, Math.min(100, v));
  const hoursPct = clamp((avgHours / Math.max(0.1, goals.targetHours)) * 100);
  const qualityPct = clamp((avgQuality / Math.max(0.1, goals.targetQuality)) * 100);
  const latencyPct = clamp((goals.targetLatency / Math.max(1, avgLatency)) * 100);
  const awakeningsPct = clamp((goals.targetAwakenings / Math.max(0.1, avgAwakenings)) * 100);
  const breakdown: SleepScoreBreakdown[] = [
    {
      label: pick(locale, 'Часы', 'Hours'),
      pct: hoursPct,
      ok: avgHours >= goals.targetHours,
      detail: `${avgHours.toFixed(1)} / ${goals.targetHours} ${pick(locale, 'ч', 'h')}`,
    },
    {
      label: pick(locale, 'Качество', 'Quality'),
      pct: qualityPct,
      ok: avgQuality >= goals.targetQuality,
      detail: `${avgQuality.toFixed(1)} / ${goals.targetQuality}`,
    },
    {
      label: pick(locale, 'Засыпание', 'Latency'),
      pct: latencyPct,
      ok: avgLatency <= goals.targetLatency,
      detail: `${avgLatency.toFixed(0)} / ≤ ${goals.targetLatency} ${pick(locale, 'мин', 'min')}`,
    },
    {
      label: pick(locale, 'Пробуждения', 'Awakenings'),
      pct: awakeningsPct,
      ok: avgAwakenings <= goals.targetAwakenings,
      detail: `${avgAwakenings.toFixed(1)} / ≤ ${goals.targetAwakenings}`,
    },
  ];
  return { score: Math.round(breakdown.reduce((s, b) => s + b.pct, 0) / 4), breakdown };
};

// ─── Средние по дням недели ──────────────────────────────────────────────

export interface WeekdayAvg {
  dayName: string;
  idx: number;
  avgHours: number | null;
  avgQuality: number | null;
  count: number;
}

export const computeWeekdayAverages = (entries: DiaryEntryLike[], locale: Locale = 'ru'): WeekdayAvg[] => {
  const days: { dayName: string; idx: number; hours: number[]; quality: number[] }[] = [
    { dayName: 'Пн', idx: 1, hours: [], quality: [] },
    { dayName: 'Вт', idx: 2, hours: [], quality: [] },
    { dayName: 'Ср', idx: 3, hours: [], quality: [] },
    { dayName: 'Чт', idx: 4, hours: [], quality: [] },
    { dayName: 'Пт', idx: 5, hours: [], quality: [] },
    { dayName: 'Сб', idx: 6, hours: [], quality: [] },
    { dayName: 'Вс', idx: 0, hours: [], quality: [] },
  ];
  const daysEn: Record<string, string> = {
    Пн: 'Mon',
    Вт: 'Tue',
    Ср: 'Wed',
    Чт: 'Thu',
    Пт: 'Fri',
    Сб: 'Sat',
    Вс: 'Sun',
  };
  for (const e of entries) {
    // Локальный календарный день: UTC-полночь `YYYY-MM-DD` в поясах западнее
    // UTC давала предыдущий день недели.
    const local = parseLocalIsoDate(entryDayKey(e.date) ?? '');
    if (!local) continue;
    const day = days.find((x) => x.idx === local.getDay());
    if (!day) continue;
    const h = extractValue('sleep', e);
    const q = parseFloat(e.fields.find((f) => f.label === 'Качество')?.value || 'NaN');
    if (h !== null) day.hours.push(h);
    if (Number.isFinite(q)) day.quality.push(q);
  }
  return days.map((d) => ({
    dayName: locale === 'en' ? (daysEn[d.dayName] ?? d.dayName) : d.dayName,
    idx: d.idx,
    avgHours: d.hours.length ? d.hours.reduce((s, v) => s + v, 0) / d.hours.length : null,
    avgQuality: d.quality.length ? d.quality.reduce((s, v) => s + v, 0) / d.quality.length : null,
    count: d.hours.length,
  }));
};

// ─── Календарь-хитмап сна ────────────────────────────────────────────────

export interface CalendarCell {
  date: string;
  hours: number | null;
  quality: number | null;
}

export const buildSleepCalendar = (entries: DiaryEntryLike[], days: number): CalendarCell[] => {
  const out: CalendarCell[] = [];
  const byDate = new Map<string, DiaryEntryLike>();
  for (const e of entries) byDate.set(e.date, e);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = localDateKey(d);
    const e = byDate.get(key);
    let hours: number | null = null;
    let quality: number | null = null;
    if (e) {
      hours = extractValue('sleep', e);
      const q = parseFloat(e.fields.find((f) => f.label === 'Качество')?.value || 'NaN');
      quality = Number.isFinite(q) ? q : null;
    }
    out.push({ date: key, hours, quality });
  }
  return out;
};

export type SleepCellLevel = 'none' | 'bad' | 'low' | 'good' | 'great' | 'high';

export const sleepCellLevel = (hours: number | null, quality: number | null): SleepCellLevel => {
  if (hours === null) return 'none';
  if (hours < 6) return 'bad';
  if (hours < 7) return 'low';
  if (hours <= 9) return quality !== null && quality >= 4 ? 'great' : 'good';
  return 'high';
};

// ─── Тренды метрик: эта неделя vs прошлая ────────────────────────────────

export interface MetricTrend {
  label: string;
  thisWeek: number | null;
  lastWeek: number | null;
  delta: number | null;
  betterWhenUp: boolean;
}

export const computeSleepTrends = (entries: DiaryEntryLike[], locale: Locale = 'ru'): MetricTrend[] => {
  const metrics = ['Часы', 'Качество', 'Латентность', 'Пробуждений'] as const;
  const labelsEn: Record<string, string> = {
    Часы: 'Hours',
    Качество: 'Quality',
    Латентность: 'Latency',
    Пробуждений: 'Awakenings',
  };
  const today = localIsoDate();
  const thisStart = shiftIsoDate(today, -6);
  const lastStart = shiftIsoDate(today, -13);
  const avg = (arr: number[]) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : null);
  return metrics.map((label) => {
    const thisVals: number[] = [];
    const lastVals: number[] = [];
    for (const e of entries) {
      const day = entryDayKey(e.date);
      if (!day) continue;
      const f = e.fields.find((x) => x.label === label);
      if (!f) continue;
      const v = parseFloat(f.value);
      if (!Number.isFinite(v)) continue;
      if (day >= thisStart) thisVals.push(v);
      else if (day >= lastStart) lastVals.push(v);
    }
    const thisWeek = avg(thisVals);
    const lastWeek = avg(lastVals);
    const delta = thisWeek !== null && lastWeek !== null ? thisWeek - lastWeek : null;
    const betterWhenUp = label === 'Часы' || label === 'Качество';
    return {
      label: locale === 'en' ? (labelsEn[label] ?? label) : label,
      thisWeek,
      lastWeek,
      delta,
      betterWhenUp,
    };
  });
};

/* ── Тренды веса: скользящее среднее и линейная регрессия (чистые функции) ── */

export interface TrendPoint {
  date: string;
  value: number;
}

/** Скользящее среднее по окну (trailing). Возвращает [] если точек < window. */
export function movingAverage(points: TrendPoint[], window: number): TrendPoint[] {
  if (window < 1 || !points.length || points.length < window) return [];
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const out: TrendPoint[] = [];
  for (let i = window - 1; i < sorted.length; i++) {
    let sum = 0;
    for (let j = i - window + 1; j <= i; j++) sum += sorted[j].value;
    out.push({ date: sorted[i].date, value: sum / window });
  }
  return out;
}

/** Линейная регрессия по датам (X в днях от первой точки). */
export function fitLinearTrend(
  points: TrendPoint[],
): { slopePerDay: number; intercept: number; r2: number; startX: number; startY: number } | null {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 2) return null;
  const x0 = +new Date(sorted[0].date) / 86400000;
  const days = sorted.map((p) => +new Date(p.date) / 86400000 - x0);
  const n = days.length;
  const meanX = days.reduce((s, v) => s + v, 0) / n;
  const meanY = sorted.reduce((s, p) => s + p.value, 0) / n;
  let num = 0,
    den = 0;
  for (let i = 0; i < n; i++) {
    num += (days[i] - meanX) * (sorted[i].value - meanY);
    den += (days[i] - meanX) * (days[i] - meanX);
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = meanY - slope * meanX;
  let ssRes = 0,
    ssTot = 0;
  for (let i = 0; i < n; i++) {
    const pred = intercept + slope * days[i];
    ssRes += (sorted[i].value - pred) ** 2;
  }
  for (let i = 0; i < n; i++) ssTot += (sorted[i].value - meanY) ** 2;
  const r2 = ssTot === 0 ? 1 : 1 - ssRes / ssTot;
  return { slopePerDay: slope, intercept, r2, startX: x0, startY: sorted[0].value };
}

/** Прогноз значения на абсолютную дату (X = дни от эпохи). */
export function projectToDate(
  fit: { slopePerDay: number; intercept: number; startX: number },
  dateIso: string,
): number {
  const x = +new Date(dateIso) / 86400000;
  return fit.intercept + fit.slopePerDay * (x - fit.startX);
}

/** Количество дней до достижения target (null если тренд не в ту сторону). */
export function daysToTarget(
  fit: { slopePerDay: number; intercept: number; startX: number },
  todayIsoStr: string,
  target: number,
): number | null {
  if (Math.abs(fit.slopePerDay) < 1e-9) return null;
  const xToday = +new Date(todayIsoStr) / 86400000;
  const targetX = (target - fit.intercept) / fit.slopePerDay + fit.startX;
  const days = targetX - xToday;
  if (days < 0) return null;
  return Math.ceil(days);
}

/* ── Сводки по неделям/месяцам, темп к дате, heatmap веса ── */

/** Локальный ISO (без сдвига UTC). Проход 173: делегирует канону. */
const localIso = (d: Date) => localIsoDate(d);

/** Понедельник недели для даты (ISO). */
export function weekStartOf(dateISO: string): string {
  const d = new Date(dateISO + 'T00:00:00');
  if (Number.isNaN(+d)) return dateISO;
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  return localIso(d);
}

export interface WeekSummary {
  weekStart: string;
  count: number;
  mean: number;
  delta: number | null; // Δ к предыдущей (более ранней) неделе
}

/** Средний вес по неделям (понедельник → воскресенье), последние недели первыми. */
export function weeklySummaries(entries: { date: string; weight: number }[], weeks = 12): WeekSummary[] {
  const byWeek = new Map<string, { sum: number; count: number }>();
  for (const e of entries) {
    if (!e || !e.date || !Number.isFinite(e.weight) || e.weight <= 0) continue;
    const ws = weekStartOf(e.date);
    const cur = byWeek.get(ws) || { sum: 0, count: 0 };
    cur.sum += e.weight;
    cur.count += 1;
    byWeek.set(ws, cur);
  }
  const keys = [...byWeek.keys()].sort().reverse().slice(0, weeks);
  const out: WeekSummary[] = [];
  for (let i = 0; i < keys.length; i++) {
    const ws = keys[i];
    const { sum, count } = byWeek.get(ws)!;
    const mean = sum / count;
    const older = keys[i + 1];
    const delta = older !== undefined ? mean - byWeek.get(older)!.sum / byWeek.get(older)!.count : null;
    out.push({ weekStart: ws, count, mean, delta });
  }
  return out;
}

export interface MonthSummary {
  month: string; // 'YYYY-MM'
  count: number;
  mean: number;
  delta: number | null;
}

/** Средний вес по месяцам, последние месяцы первыми. */
export function monthlySummaries(entries: { date: string; weight: number }[], months = 6): MonthSummary[] {
  const byMonth = new Map<string, { sum: number; count: number }>();
  for (const e of entries) {
    if (!e || !e.date || !Number.isFinite(e.weight) || e.weight <= 0) continue;
    const m = e.date.slice(0, 7);
    const cur = byMonth.get(m) || { sum: 0, count: 0 };
    cur.sum += e.weight;
    cur.count += 1;
    byMonth.set(m, cur);
  }
  const keys = [...byMonth.keys()].sort().reverse().slice(0, months);
  const out: MonthSummary[] = [];
  for (let i = 0; i < keys.length; i++) {
    const m = keys[i];
    const { sum, count } = byMonth.get(m)!;
    const mean = sum / count;
    const older = keys[i + 1];
    const delta = older !== undefined ? mean - byMonth.get(older)!.sum / byMonth.get(older)!.count : null;
    out.push({ month: m, count, mean, delta });
  }
  return out;
}

/** Нужный темп (кг/нед) для достижения цели к дате. null если дата в прошлом или невалидна. */
export function paceToTarget(
  currentKg: number,
  targetKg: number,
  targetDate: string,
): { kgPerWeek: number; kgTotal: number; days: number } | null {
  const days = Math.ceil((+new Date(targetDate + 'T00:00:00') - Date.now()) / 86400000);
  if (!Number.isFinite(days) || days <= 0) return null;
  const kgTotal = targetKg - currentKg;
  return { kgPerWeek: kgTotal / (days / 7), kgTotal, days };
}

export interface HeatmapCell {
  date: string;
  value: number;
  pct: number; // 0..1 относительно min/max всех значений
}

/** Календарная сетка веса: weeks × 7 дней (Пн..Вс), null = нет записи. */
export function weightHeatmap(
  entries: { date: string; weight: number }[],
  weeks = 12,
): { cells: (HeatmapCell | null)[][]; min: number; max: number } | null {
  const byDate = new Map<string, number>();
  for (const e of entries) {
    if (e && e.date && Number.isFinite(e.weight) && e.weight > 0) byDate.set(e.date, e.weight);
  }
  const values = [...byDate.values()];
  if (!values.length) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const today = new Date();
  const todayIsoLoc = localIso(today);
  const todayDow = (today.getDay() + 6) % 7; // Пн=0
  const thisMonday = new Date(today);
  thisMonday.setDate(today.getDate() - todayDow);
  const cells: (HeatmapCell | null)[][] = [];
  for (let w = 0; w < weeks; w++) {
    const row: (HeatmapCell | null)[] = [];
    for (let d = 0; d < 7; d++) {
      const day = new Date(thisMonday);
      day.setDate(thisMonday.getDate() - (weeks - 1 - w) * 7 + d);
      const iso = localIso(day);
      if (iso > todayIsoLoc) {
        row.push(null);
        continue;
      }
      const value = byDate.get(iso);
      row.push(value !== undefined ? { date: iso, value, pct: span === 0 ? 0.5 : (value - min) / span } : null);
    }
    cells.push(row);
  }
  return { cells, min, max };
}

/* ── Unified PDF Export for All Diaries ────────────────────────────────────── */

export interface DiaryExportData {
  title: string;
  entries: DiaryEntryLike[];
  meta?: Record<string, string>;
}

const escHtml = (v: unknown): string => {
  const map: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(v ?? '').replace(/[&<>"']/g, (x) => map[x] || x);
};

const entryToHtmlTable = (entries: DiaryEntryLike[], title: string): string => {
  if (!entries.length) return `<h3>${escHtml(title)}</h3><p>Нет записей</p>`;
  const allFields = new Set<string>();
  entries.forEach((e) => e.fields.forEach((f) => allFields.add(f.label)));
  const fields = [...allFields].sort();
  const rowsHtml = entries
    .map(
      (e) =>
        `<tr><td>${escHtml(e.date)}</td>${fields
          .map((f) => {
            const val = e.fields.find((x) => x.label === f)?.value ?? '—';
            return `<td>${escHtml(val)}</td>`;
          })
          .join('')}</tr>`,
    )
    .join('');
  return `
    <h3>${escHtml(title)} (${ruCount(entries.length, RU_ENTRIES)})</h3>
    <table style="border-collapse:collapse;width:100%;margin-bottom:24px;font-size:11px">
      <thead><tr style="background:#f3f4f6"><th style="border:1px solid #ddd;padding:6px">Дата</th>${fields
        .map((f) => `<th style="border:1px solid #ddd;padding:6px">${escHtml(f)}</th>`)
        .join('')}</tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  `;
};

/** Собирает HTML для экспорта всех дневников в PDF (печать — через printHtmlApk у вызывающего). */
export const exportAllDiariesPdf = (diaries: DiaryExportData[], filename = 'diaries-all.pdf'): string => {
  const html = `
<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escHtml(filename.replace('.pdf', ''))}</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 24px; color: #111; line-height: 1.4; }
    h1 { font-size: 20px; margin-bottom: 8px; color: #111; }
    h2 { font-size: 16px; margin: 20px 0 8px; color: #333; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px; }
    h3 { font-size: 14px; margin: 16px 0 8px; color: #374151; }
    p { margin: 8px 0; color: #6b7280; font-size: 12px; }
    table { page-break-inside: auto; }
    tr { page-break-inside: avoid; page-break-after: auto; }
    td, th { border: 1px solid #ddd; padding: 5px 8px; vertical-align: top; }
    .meta { background: #f9fafb; padding: 12px; border-radius: 8px; margin-bottom: 16px; font-size: 12px; }
    .meta-row { display: flex; justify-content: space-between; margin: 4px 0; }
    .meta-label { color: #6b7280; }
    .meta-value { font-weight: 600; color: #111; }
    @media print {
      @page { margin: 16mm; }
      body { margin: 0; }
      h1, h2, h3 { page-break-after: avoid; }
    }
  </style>
</head>
<body>
  <h1>${escHtml(filename.replace('.pdf', ''))}</h1>
  <div class="meta">
    <div class="meta-row"><span class="meta-label">Дата создания:</span> <span class="meta-value">${new Date().toLocaleString('ru-RU')}</span></div>
    <div class="meta-row"><span class="meta-label">Всего дневников:</span> <span class="meta-value">${diaries.length}</span></div>
  </div>
  ${diaries.map((d) => entryToHtmlTable(d.entries, d.title)).join('')}
  ${diaries.flatMap((d) => Object.entries(d.meta || {}).map(([k, v]) => `<h2>${escHtml(k)}</h2><p>${escHtml(v)}</p>`)).join('')}
</body>
</html>
  `;
  return html;
};

export const escapeHtml = (v: unknown): string =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c,
  );
