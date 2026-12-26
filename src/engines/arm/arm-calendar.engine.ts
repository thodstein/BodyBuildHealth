/**
 * arm-calendar.engine.ts — TOP T8: Super Series календарь + весогонка-синк.
 *
 * Источники: WAF Worlds 2026 — 26.10–07.11.2026, Нью-Дели (WAF Rules & Regulations
 * version 2026; даты года берите из календаря событий `arm-competition-calendar.engine` —
 * здесь нет хардкода месяца), East-vs-West supermatch-серия (пик под дату), Armlifting
 * Super Series (этапы по имплементам), план весогонки 0.5/0.4 %/нед (своя — reuse идеей,
 * не импортом).
 *
 * Вход: дата старта + приоритет (A/B/C) + вес/цель. Выход: обратный отсчёт,
 * фаза, тейпер-окно, весогонка-статус, календарные вехи.
 * Календарная дата — только через core/local-date (UTC-парсь ломал недели в UTC+X).
 */

import { parseLocalIsoDate } from '../../core/local-date';
import {
  assessArmWeightCut,
  formatArmWeightCutGuardNote,
  type ArmWeightCutGuardResult,
} from './arm-weight-cut-guard.engine';

export type CalPriority = 'A' | 'B' | 'C';
export type CalPhase = 'base' | 'strength' | 'taper' | 'peak' | 'past';
export type CalSeries = 'waf_worlds' | 'east_vs_west' | 'super_series' | 'local';

export interface ArmCalendarInput {
  startIso?: string; // дата старта
  fromIso?: string; // откуда считаем (по умолчанию сегодня)
  priority?: string; // A/B/C
  series?: string;
  startKg?: number;
  targetKg?: number;
  sex?: string;
  totalWeeks?: number; // горизонт годового шаблона (default 52)
  /** P0-2: возраст/наблюдение/методы — включает youth/safety-гейт весогонки. */
  ageYears?: number;
  methods?: readonly string[];
  supervisedByDoctor?: boolean;
  guardianConsent?: boolean;
  plannedRatePctPerWeek?: number;
}

export interface ArmCalendar {
  weeksOut: number; // ≥0; 0 = старт прошёл/эта неделя
  phase: CalPhase;
  taperWeeks: number; // длина тейпера (A=3, B=2, C=0 встроен)
  taperNote: string;
  cut: {
    lossKg: number;
    weeklyLossKg: number;
    ratePct: number;
    targetRate: number;
    status: string;
    note: string;
    /** P0-2: результат safety-гейта весогонки (если передан возраст/методы). */
    guard?: ArmWeightCutGuardResult;
  };
  milestones: string[];
  note: string;
  stages: YearStage[];
}

const DAY = 86400000;

function num(v: unknown, fb: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
}

/** 26.10.2026 было→стало: `new Date('YYYY-MM-DD')` парсит date-only как UTC-полночь —
 * в UTC+X ранним утром weeksOut округлялся ceil'ом на +1 неделя. Канон проекта —
 * core/local-date (parseLocalIsoDate — локальный полдень, localIsoDate — локальный день). */
export function calWeeksOut(fromIso?: string, startIso?: string): number {
  try {
    const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
    const parseDay = (iso: string): Date | null => (DATE_ONLY.test(iso) ? parseLocalIsoDate(iso) : new Date(iso));
    const from = fromIso ? parseDay(fromIso) : new Date();
    const to = startIso ? parseDay(startIso) : new Date();
    if (!from || !to || Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 8;
    return Math.max(0, Math.ceil((to.getTime() - from.getTime()) / (7 * DAY)));
  } catch {
    return 8;
  }
}

function normPrio(v: unknown): CalPriority {
  // Волна 21 (review): дефолт календаря = 'A', как builder/UI (раньше 'B').
  const s = String(v || 'A').toUpperCase();
  return s === 'B' ? 'B' : s === 'C' ? 'C' : 'A';
}

function normSeries(v: unknown): CalSeries {
  const s = String(v || 'local').toLowerCase();
  if (s.includes('waf') || s.includes('world')) return 'waf_worlds';
  if (s.includes('east') || s.includes('west') || s.includes('supermatch')) return 'east_vs_west';
  if (s.includes('super_series') || s.includes('super-series') || s.includes('armlift')) return 'super_series';
  return 'local';
}

function taperFor(p: CalPriority): number {
  return p === 'A' ? 3 : p === 'B' ? 2 : 0;
}

function phaseFor(weeksOut: number, taperWeeks: number): CalPhase {
  if (weeksOut <= 0) return 'past';
  if (weeksOut <= 1) return 'peak';
  if (weeksOut <= 1 + taperWeeks) return 'taper';
  if (weeksOut <= 8) return 'strength';
  return 'base';
}

function cutStatus(rate: number, target: number, lossKg: number): string {
  if (lossKg <= 0) return 'no_data';
  if (rate > target * 1.3) return 'too_fast';
  if (rate < target * 0.55) return 'too_slow';
  return 'on_track';
}

export function buildArmCalendar(input: ArmCalendarInput = {}): ArmCalendar {
  const prio = normPrio(input.priority);
  const series = normSeries(input.series);
  const weeksOut = calWeeksOut(input.fromIso, input.startIso);
  const taperWeeks = taperFor(prio);
  const phase = phaseFor(weeksOut, taperWeeks);
  // Весогонка (паритет planWeightCut, без импорта)
  const start = num(input.startKg, 0);
  const target = num(input.targetKg, 0);
  const sex = String(input.sex || 'male').toLowerCase() === 'female' ? 'female' : 'male';
  const targetRate = sex === 'female' ? 0.4 : 0.5;
  let lossKg = 0;
  let weeklyLossKg = 0;
  let ratePct = 0;
  if (start > target && target > 0 && weeksOut > 0) {
    lossKg = Math.round((start - target) * 10) / 10;
    weeklyLossKg = Math.round((lossKg / Math.max(1, weeksOut)) * 100) / 100;
    ratePct = Math.round((weeklyLossKg / start) * 100 * 100) / 100;
  }
  const status = cutStatus(ratePct, targetRate, lossKg);
  const cutNote =
    status === 'no_data'
      ? 'Нет сгонки: вес в категории или нет цели.'
      : status === 'too_fast'
        ? `Темп ${ratePct}%/нед выше цели ${targetRate}% — риск силы, добавить ккал.`
        : status === 'too_slow'
          ? `Темп ${ratePct}%/нед ниже цели — не успеете, начать раньше.`
          : `Сгонка ${lossKg} кг за ${weeksOut} нед (−${weeklyLossKg} кг/нед) — в плане.`;
  const wantsGuard =
    input.ageYears != null ||
    (Array.isArray(input.methods) && input.methods.length > 0) ||
    input.supervisedByDoctor != null ||
    input.guardianConsent != null ||
    input.plannedRatePctPerWeek != null;
  const guard = wantsGuard
    ? assessArmWeightCut({
        ageYears: input.ageYears,
        sex,
        startWeightKg: input.startKg,
        targetWeightKg: input.targetKg,
        weeksUntilWeighIn: weeksOut,
        plannedRatePctPerWeek: input.plannedRatePctPerWeek,
        methods: input.methods,
        supervisedByDoctor: input.supervisedByDoctor,
        guardianConsent: input.guardianConsent,
      })
    : undefined;
  const finalStatus = guard && !guard.allowed ? guard.status : status;
  const finalCutNote =
    guard && !guard.allowed
      ? `${guard.label}${guard.blockedReasons.length ? ` — ${guard.blockedReasons[0]}` : ''}`
      : cutNote;
  const taperNote =
    prio === 'C'
      ? 'Приоритет C: встроен в подготовку, отдельного тейпера нет.'
      : `Тейпер ${taperWeeks} нед (${prio}): объём ×0.65→×0.45, RIR+1/+2, side минимум, contest-sim в конце.`;
  const seriesNote =
    series === 'waf_worlds'
      ? 'WAF Worlds 2026 (26.10–07.11.2026, Нью-Дели): взвешивание за 24–30ч без допуска, L/R — разные дни.'
      : series === 'east_vs_west'
        ? 'East-vs-West: supermatch best-of-5/6, drain-план на поздние раунды.'
        : series === 'super_series'
          ? 'Super Series: этапы по имплементам — лестница + попытки 90/96/102 на каждый.'
          : 'Локальный старт: обкатка процедуры + Table-IQ журнал.';
  const milestones = [
    `T-${weeksOut} нед: фаза ${phase} (${seriesNote})`,
    taperWeeks > 0 ? `Тейпер последние ${taperWeeks} нед.` : 'Без отдельного тейпера (C).',
    lossKg > 0 ? `Вес: ${finalCutNote}` : 'Вес: в категории.',
    ...(guard ? [`Безопасность весогонки: ${formatArmWeightCutGuardNote(guard)}`] : []),
    'Финал: contest-sim неделя + чеклист (магнезия/ремень/60с на выход).',
  ];
  return {
    weeksOut,
    phase,
    taperWeeks,
    taperNote,
    cut: {
      lossKg,
      weeklyLossKg,
      ratePct,
      targetRate,
      status: finalStatus,
      note: finalCutNote,
      ...(guard ? { guard } : {}),
    },
    milestones,
    note: `До старта ${weeksOut} нед (${phase}, ${prio}) · ${taperNote} ${finalCutNote}`,
    stages: superSeriesYear(series, (input as any).totalWeeks ?? 52).stages,
  };
}

export interface YearStage {
  name: string;
  weeks: number;
  priority: CalPriority;
  focus: string;
}

export interface YearTemplate {
  series: CalSeries;
  stages: YearStage[];
  totalWeeks: number;
  note: string;
}

/**
 * TOP wave-4: годовой шаблон под серию.
 * waf_worlds — пик под дату WAF Worlds (в 2026 — 26.10–07.11.2026): база → сила 12 → тейпер 3 (A) → пик 1.
 * east_vs_west — лагерь под supermatch: база → сила 8 → тейпер 2 → пик 1.
 * super_series — ротация имплементов RT → Axle → Pinch/Hub → финал (A).
 * local — один базовый блок. Остаток недель уходит в базу впереди.
 */
export function superSeriesYear(series: string, totalWeeks = 52): YearTemplate {
  const s = normSeries(series);
  const total = Math.max(4, Math.min(52, Math.round(Number(totalWeeks) || 52)));
  const tail: YearStage[] =
    s === 'waf_worlds'
      ? [
          { name: 'Сила к Worlds', weeks: 12, priority: 'B', focus: 'пронация/rising/hook-дриллы RPE8–9' },
          { name: 'Тейпер Worlds', weeks: 3, priority: 'A', focus: 'объём ×0.65→×0.45, side минимум' },
          { name: 'Пик Worlds', weeks: 1, priority: 'A', focus: 'contest-sim + взвешивание за 24–30ч' },
        ]
      : s === 'east_vs_west'
        ? [
            { name: 'Лагерь supermatch', weeks: 8, priority: 'B', focus: 'TUT-матчап + drain на поздние раунды' },
            { name: 'Тейпер', weeks: 2, priority: 'B', focus: 'техника + изометрия 10с' },
            { name: 'Пик supermatch', weeks: 1, priority: 'A', focus: 'best-of-5/6, процедура Ready→Go' },
          ]
        : s === 'super_series'
          ? [
              { name: 'Этап RT', weeks: 8, priority: 'B', focus: 'support-объём RPE7 + лестница' },
              { name: 'Этап Axle', weeks: 6, priority: 'B', focus: 'трансфер RT→Axle ×1.35' },
              { name: 'Этап Pinch/Hub', weeks: 6, priority: 'C', focus: 'щипок + большой палец, встроен' },
              { name: 'Финал', weeks: 4, priority: 'A', focus: 'тейпер 2 + пик, попытки 90/96/102' },
            ]
          : [];
  const tailSum = tail.reduce((a, t) => a + t.weeks, 0);
  // Хвост длиннее запрошенного года: сжимаем stages пропорционально (мин. 1 нед),
  // иначе UI «12 недель» получал 16/24 и макро totalWeeks расходился с суммой блоков
  // (аудит 2026-12). Приоритеты/порядок сохраняем.
  let fitted = tail;
  let squeezed = false;
  if (tailSum > total && tail.length > 0) {
    squeezed = true;
    const n = tail.length;
    const budget = Math.max(0, total - n);
    const wSum = Math.max(1, tailSum);
    const raw = tail.map((t) => (budget * t.weeks) / wSum);
    const weeks = tail.map((_, i) => 1 + Math.floor(raw[i]));
    let rem = total - weeks.reduce((a, b) => a + b, 0);
    const order = raw.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac);
    for (let k = 0; rem > 0; k++) {
      weeks[order[k % n].i] += 1;
      rem--;
    }
    fitted = tail.map((t, i) => ({ ...t, weeks: weeks[i] }));
  }
  const baseWeeks = Math.max(0, total - fitted.reduce((a, t) => a + t.weeks, 0));
  const stages: YearStage[] = [
    ...(baseWeeks > 0
      ? [{ name: 'База', weeks: baseWeeks, priority: 'C' as CalPriority, focus: 'техника RPE7, стол 3/2/1, сухожилия' }]
      : []),
    ...fitted,
  ];
  return {
    series: s,
    stages,
    totalWeeks: stages.reduce((a, t) => a + t.weeks, 0),
    note: `${s}: ${stages.map((t) => `${t.name} ${t.weeks}н(${t.priority})`).join(' → ')}${squeezed ? ' · хвост сжат под горизонт' : ''}`,
  };
}
