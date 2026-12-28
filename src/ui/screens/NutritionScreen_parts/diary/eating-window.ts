/**
 * eating-window.ts — окно питания и оценка голода по фактическим временам приёмов.
 *
 * Зачем: у записей дневника уже есть штамп времени (`diary-item-stamp`), а в профиле —
 * `dietType: 'intermittent_fasting'` / `fastingWindow` и время сна (`lifestyle.bedtime`).
 * Раньше эти данные нигде не связывались: человек на 16/8 не видел, уложился ли он в окно,
 * а «поздний» приём перед сном никак не отмечался.
 *
 * Правила (чистая функция, без калькуляторов и новых полей ввода):
 *  - окно — от первого приёма до последнего; если приёмы пересекают полночь
 *    (например, 12:00 → 00:30), берётся наибольший круговой разрыв, а окно
 *    считается через полночь, а не как 23 часа от 00:30 до 23:30;
 *  - один приём или отсутствие времени — честный статус «недостаточно данных»/«нет данных»;
 *  - голод оценивается как 24 ч − окно (оценка, а не измерение);
 *  - поздние приёмы — в пределах 2 ч до сна или в первые 4 ч после сна (если время сна
 *    известно); без времени сна не выдумываем «поздний» порог.
 */

import { isValidItemTime } from './diary-item-stamp';

export interface EatingWindowEntry {
  time: string;
  minutes: number;
  meal: string;
  name?: string;
}

export interface EatingWindowOptions {
  /** Часы голода из профиля (16 для 16/8); null — цель не задана. */
  fastingTargetHours?: number | null;
  /** Время сна 'HH:MM' из профиля; null — не задано. */
  bedtime?: string | null;
}

export interface EatingWindowResult {
  status: 'ok' | 'insufficient' | 'no_time';
  timedCount: number;
  totalItems: number;
  firstTime: string | null;
  lastTime: string | null;
  crossesMidnight: boolean;
  windowMinutes: number | null;
  windowLabel: string | null;
  /** Оценка голода (24 ч − окно), часов; null при отсутствии данных. */
  fastingHours: number | null;
  fastingTargetHours: number | null;
  targetWindowMinutes: number | null;
  overTarget: boolean;
  lateMeals: Array<{ time: string; meal: string; name?: string }>;
  note: string;
}

function timeToMinutes(time: string): number | null {
  if (!isValidItemTime(time)) return null;
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export function formatDurationMinutes(min: number | null | undefined): string {
  if (min === null || min === undefined || !Number.isFinite(min)) return '—';
  const total = Math.max(0, Math.round(min));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0 && m > 0) return `${h} ч ${m} мин`;
  if (h > 0) return `${h} ч`;
  return `${m} мин`;
}

/** Извлечь цель по голоду и время сна из настроек профиля. */
export function getFastingProfileOptions(profileSettings: any): {
  fastingTargetHours: number | null;
  bedtime: string | null;
} {
  const s =
    profileSettings?.settings && typeof profileSettings.settings === 'object'
      ? profileSettings.settings
      : profileSettings;
  const nutrition = s?.nutrition;
  const lifestyle = s?.lifestyle;
  const rawTarget = Number(nutrition?.fastingWindow ?? nutrition?.fastingHours ?? s?.fastingWindow);
  let fastingTargetHours: number | null =
    Number.isFinite(rawTarget) && rawTarget > 0 && rawTarget < 24 ? rawTarget : null;
  const dietType = String(nutrition?.dietType || s?.dietType || '').toLowerCase();
  if (fastingTargetHours === null && dietType === 'intermittent_fasting') {
    fastingTargetHours = 16; // стандартное 16/8, если часы не указаны
  }
  const bed = lifestyle?.bedtime;
  const bedtime = isValidItemTime(bed) ? bed : null;
  return { fastingTargetHours, bedtime };
}

/**
 * Анализ окна питания за день.
 * `dayMeals` — объект приёмов дневника (`{ Завтрак: [{ time, name }] }`).
 */
export function analyzeEatingWindow(
  dayMeals: Record<string, any[]> | null | undefined,
  opts: EatingWindowOptions = {},
): EatingWindowResult {
  const entries: EatingWindowEntry[] = [];
  let totalItems = 0;
  for (const [meal, items] of Object.entries(dayMeals || {})) {
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      totalItems++;
      if (!isValidItemTime(item.time)) continue;
      const minutes = timeToMinutes(item.time);
      if (minutes === null) continue;
      entries.push({
        time: item.time,
        minutes,
        meal,
        name: typeof item.name === 'string' ? item.name : undefined,
      });
    }
  }

  const fastingTargetRaw = Number(opts.fastingTargetHours);
  const fastingTargetHours =
    Number.isFinite(fastingTargetRaw) && fastingTargetRaw > 0 && fastingTargetRaw < 24 ? fastingTargetRaw : null;
  const targetWindowMinutes = fastingTargetHours !== null ? Math.round((24 - fastingTargetHours) * 60) : null;
  const bedMinutes = opts.bedtime ? timeToMinutes(opts.bedtime) : null;

  const lateMeals: Array<{ time: string; meal: string; name?: string }> = [];
  if (bedMinutes !== null) {
    for (const e of entries) {
      const untilBed = (bedMinutes - e.minutes + 1440) % 1440;
      const afterBed = (e.minutes - bedMinutes + 1440) % 1440;
      // ≤2 ч до сна или ≤4 ч после сна (ночной перекус) — предупреждаем, не запрещаем.
      if (untilBed <= 120 || afterBed <= 240) {
        lateMeals.push({ time: e.time, meal: e.meal, name: e.name });
      }
    }
  }
  // Одинаковые время+приём не дублируем (два продукта в одном приёме).
  const seenLate = new Set<string>();
  const uniqueLate = lateMeals.filter((l) => {
    const key = `${l.time}|${l.meal}`;
    if (seenLate.has(key)) return false;
    seenLate.add(key);
    return true;
  });

  if (totalItems === 0 || entries.length === 0) {
    return {
      status: 'no_time',
      timedCount: 0,
      totalItems,
      firstTime: null,
      lastTime: null,
      crossesMidnight: false,
      windowMinutes: null,
      windowLabel: null,
      fastingHours: null,
      fastingTargetHours,
      targetWindowMinutes,
      overTarget: false,
      lateMeals: uniqueLate,
      note: totalItems === 0 ? 'Приёмов за день нет' : 'Нет данных о времени приёмов',
    };
  }

  const sorted = [...entries].sort((a, b) => a.minutes - b.minutes);
  if (sorted.length === 1) {
    return {
      status: 'insufficient',
      timedCount: 1,
      totalItems,
      firstTime: sorted[0].time,
      lastTime: sorted[0].time,
      crossesMidnight: false,
      windowMinutes: null,
      windowLabel: null,
      fastingHours: null,
      fastingTargetHours,
      targetWindowMinutes,
      overTarget: false,
      lateMeals: uniqueLate,
      note: 'Недостаточно данных: время указано у одного приёма',
    };
  }

  // Наибольший круговой разрыв между соседними приёмами — это и есть «голодное» окно.
  let maxGap = -1;
  let gapBeforeIndex = sorted.length - 1;
  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i].minutes;
    const next = i === sorted.length - 1 ? sorted[0].minutes + 1440 : sorted[i + 1].minutes;
    const gap = next - cur;
    if (gap > maxGap) {
      maxGap = gap;
      gapBeforeIndex = i;
    }
  }
  const startEntry = sorted[(gapBeforeIndex + 1) % sorted.length];
  const endEntry = sorted[gapBeforeIndex];
  const windowMinutes = Math.max(0, 1440 - maxGap);
  const crossesMidnight = endEntry.minutes < startEntry.minutes;
  const fastingHours = Math.round(((1440 - windowMinutes) / 60) * 10) / 10;
  const overTarget = targetWindowMinutes !== null && windowMinutes > targetWindowMinutes;
  const windowLabel = `${startEntry.time}–${endEntry.time}${crossesMidnight ? ' (через полночь)' : ''} · ${formatDurationMinutes(windowMinutes)}`;

  const notes: string[] = [];
  if (fastingTargetHours !== null) {
    notes.push(
      overTarget
        ? `Окно шире цели ${fastingTargetHours} ч голода: ешьте в окне ${formatDurationMinutes(targetWindowMinutes)}`
        : `Окно укладывается в цель ${fastingTargetHours} ч голода`,
    );
  } else {
    notes.push(`Оценка голода: ${fastingHours} ч (24 ч − окно)`);
  }
  if (uniqueLate.length > 0) {
    notes.push(
      `Поздние приёмы: ${uniqueLate.map((l) => `${l.time} (${l.meal})`).join(', ')} — в пределах 2 ч до сна/4 ч после`,
    );
  }

  return {
    status: 'ok',
    timedCount: entries.length,
    totalItems,
    firstTime: startEntry.time,
    lastTime: endEntry.time,
    crossesMidnight,
    windowMinutes,
    windowLabel,
    fastingHours,
    fastingTargetHours,
    targetWindowMinutes,
    overTarget,
    lateMeals: uniqueLate,
    note: notes.join('. '),
  };
}
