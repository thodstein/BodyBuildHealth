/**
 * plan-day-targets.ts — цель дня из активного плана на конкретную ISO-дату.
 *
 * Проблема: `plan-targets-bridge` публикует ОДНО число (dayPlan.totals или среднее
 * по дням), и дневник/отчёт сравнивали с ним любую дату. В плане же есть:
 *  - `weekPlan.days[7]` / `threeDayPlan.days[3]` / `dayPlan` со своим `dayTargets`;
 *  - `isTrainingDay` / `isRefeedDay` у каждого дня;
 *  - календарь рефидов/диет-брейков (`planner-refeed-calendar.engine`) от даты плана;
 *  - углеводная периодизация/тяжёлые дни — их уже учли в `dayTargets` при генерации.
 *
 * Правила резолвера (чистый модуль, без React):
 *  1. План привязан к своей дате сохранения (`plan.date`). Дни плана считаются
 *     смещением от неё: недельный — `diff % 7`, 3-дневный — `diff % 3`, одиночный
 *     `dayPlan` — на каждый день. Для дат раньше даты плана дневной план не
 *     применяется (уходит фолбэк на плоскую цель плана).
 *  2. Тип дня: рефид/диет-брейк из календаря (по цели/% жира/полу) или из самого
 *     дня (`isRefeedDay`, `dietBreakNote`), иначе тренировка/отдых по `isTrainingDay`,
 *     иначе «гибкий день».
 *  3. Рефид из календаря, которого нет в сохранённом дне: цель пересчитывается по
 *     тому же правилу планировщика — белок удержан, углеводы ×2.2, жиры ×0.5
 *     (kcal = 4Б + 9Ж + 4У). Если день уже рефидный — берём его `dayTargets` как есть.
 *  4. Фолбэки: цель дня из плана → плоская цель плана → пользовательские цели →
 *     профильный расчёт (передаёт вызывающий). Никаких калькуляторов в UI.
 */

import type { SavedPlan } from './types';
import type { PlanKbjuTargets } from './plan-targets-bridge';
import { planTargets, readActivePlan } from './planner-plan-archive';
import { buildRefeedCalendar } from './planner-refeed-calendar.engine';
import { isIsoDate, localIsoDate, parseLocalIsoDate } from '../../../../core/local-date';

export type PlanDayKind = 'training' | 'rest' | 'refeed' | 'diet_break' | 'flexible';
export type DayKind = PlanDayKind | 'plan' | 'custom' | 'profile' | 'default';
export type DayTargetSource = 'plan-day' | 'plan-flat' | 'custom' | 'profile' | 'default';

export interface PlanDayPick {
  day: any;
  index: number;
  kind: PlanDayKind;
  isRefeed: boolean;
  date: string;
  note?: string;
}

export interface PlanDayResolution {
  targets: PlanKbjuTargets;
  kind: DayKind;
  source: DayTargetSource;
  date: string;
  label: string;
  isRefeed: boolean;
  note?: string;
}

export interface ResolveDayTargetsInput {
  date: string;
  plan?: SavedPlan | null;
  /** Плоская цель плана (he_plan_kbju_targets) — фолбэк, когда дневной цели нет. */
  flatTargets?: PlanKbjuTargets | null;
  /** Пользовательские цели (custom_targets_v1) — следующий фолбэк (поля fat/fats, carbs/c). */
  customTargets?: {
    kcal: number;
    protein?: number;
    p?: number;
    fats?: number;
    fat?: number;
    f?: number;
    carbs?: number;
    c?: number;
  } | null;
  /** Профильный расчёт (calcNutrition) — последний фолбэк перед дефолтом. */
  profileTargets?: PlanKbjuTargets | null;
  /** Цель/жир/пол для календаря рефидов (из профиля). */
  goal?: string;
  bodyFatPct?: number | null;
  sex?: 'male' | 'female';
}

export function planDayKindLabel(kind: DayKind): string {
  switch (kind) {
    case 'training':
      return '🏋️ тренировка';
    case 'rest':
      return '😴 отдых';
    case 'refeed':
      return '🔄 рефид';
    case 'diet_break':
      return '🏖 диет-брейк';
    case 'flexible':
      return '⚖️ гибкий день';
    case 'custom':
      return '✍ свои цели';
    case 'profile':
      return '👤 профиль';
    case 'plan':
      return '📋 план';
    default:
      return '—';
  }
}

/** Разница дат в календарных днях (локально, без UTC-сдвигов). */
export function isoDayDiff(fromIso: string, toIso: string): number | null {
  const a = parseLocalIsoDate(fromIso);
  const b = parseLocalIsoDate(toIso);
  if (!a || !b || !isIsoDate(fromIso) || !isIsoDate(toIso)) return null;
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

function pos(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Нормализация плоской цели плана/профиля ({kcal, protein, fats, carbs}). */
export function normalizeFlatTargets(raw: unknown): PlanKbjuTargets | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const kcal = pos(o.kcal ?? o.calories);
  if (kcal <= 0) return null;
  return {
    kcal: Math.round(kcal),
    protein: Math.round(pos(o.protein ?? o.p)),
    fats: Math.round(pos(o.fats ?? o.f ?? o.fat)),
    carbs: Math.round(pos(o.carbs ?? o.c)),
  };
}

/** Цель дня из объекта дня плана (`dayTargets`, иначе `totals`). */
export function dayTargetsFromDay(day: any): PlanKbjuTargets | null {
  const dt = day?.dayTargets;
  if (dt && pos(dt.kcal) > 0) {
    return {
      kcal: Math.round(pos(dt.kcal)),
      protein: Math.round(pos(dt.p ?? dt.protein)),
      fats: Math.round(pos(dt.f ?? dt.fats)),
      carbs: Math.round(pos(dt.c ?? dt.carbs)),
    };
  }
  const totals = day?.totals;
  if (totals && pos(totals.kcal) > 0) {
    return {
      kcal: Math.round(pos(totals.kcal)),
      protein: Math.round(pos(totals.p ?? totals.protein)),
      fats: Math.round(pos(totals.f ?? totals.fats)),
      carbs: Math.round(pos(totals.c ?? totals.carbs)),
    };
  }
  return null;
}

/** Рефид-день по правилу планировщика: белок удержан, углеводы ×2.2, жиры ×0.5. */
export function applyRefeedTransform(base: PlanKbjuTargets): PlanKbjuTargets {
  const protein = Math.round(pos(base.protein));
  const fats = Math.round(pos(base.fats) * 0.5);
  const carbs = Math.round(pos(base.carbs) * 2.2);
  const kcal = Math.round(protein * 4 + fats * 9 + carbs * 4);
  return { kcal, protein, fats, carbs };
}

function calendarKindFor(
  plan: SavedPlan,
  date: string,
  diffDays: number,
  opts: { goal?: string; bodyFatPct?: number | null; sex?: 'male' | 'female' },
): PlanDayKind | null {
  const goal = String(opts.goal || '').toLowerCase();
  if (!goal) return null;
  if (!(goal === 'cutting' || goal === 'fat_loss' || goal === 'recomposition')) return null;
  const horizonWeeks = Math.max(1, Math.min(26, Math.ceil((diffDays + 1) / 7) + 1));
  try {
    const cal = buildRefeedCalendar({
      goal,
      startDate: plan.date,
      horizonWeeks,
      bodyFatPct: opts.bodyFatPct ?? undefined,
      sex: opts.sex,
    });
    if (cal.mode === 'none') return null;
    for (const week of cal.weeks) {
      if (date >= week.dateStart && date <= week.dateEnd) {
        if (week.isDietBreak) return 'diet_break';
        if (week.refeedDates.includes(date)) return 'refeed';
        return null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function kindFromDay(day: any): PlanDayKind {
  if (day?.isRefeedDay || day?.refeedNote) return 'refeed';
  if (day?.dietBreakNote) return 'diet_break';
  if (day?.isTrainingDay === true) return 'training';
  if (day?.isTrainingDay === false) return 'rest';
  return 'flexible';
}

/** Подобрать день плана под календарную дату (или null, если дата раньше плана/нет дней). */
export function pickPlanDayForDate(
  plan: SavedPlan | null | undefined,
  date: string,
  opts: { goal?: string; bodyFatPct?: number | null; sex?: 'male' | 'female' } = {},
): PlanDayPick | null {
  if (!plan || !isIsoDate(date)) return null;
  const planDate = isIsoDate(plan.date) ? plan.date : '';
  if (!planDate) return null;
  const diff = isoDayDiff(planDate, date);
  if (diff === null || diff < 0) return null;

  const weekDays = Array.isArray(plan.weekPlan?.days) ? plan.weekPlan.days : null;
  const threeDays = Array.isArray(plan.threeDayPlan?.days) ? plan.threeDayPlan.days : null;
  let day: any = null;
  let index = 0;
  if (weekDays && weekDays.length >= 7) {
    index = diff % 7;
    day = weekDays[index];
  } else if (threeDays && threeDays.length >= 3) {
    index = diff % 3;
    day = threeDays[index];
  } else if (plan.dayPlan) {
    index = 0;
    day = plan.dayPlan;
  }
  if (!day || typeof day !== 'object') return null;

  const fromDay = kindFromDay(day);
  const fromCalendar = calendarKindFor(plan, date, diff, opts);
  let kind: PlanDayKind = fromDay;
  let note: string | undefined;
  if (fromCalendar === 'diet_break') {
    kind = 'diet_break';
    note = '🏖 Диет-брейк: неделя на поддержании — перебор относительно дефицита не штрафуем.';
  } else if (fromCalendar === 'refeed') {
    kind = 'refeed';
    note =
      '🔄 Рефид-день: калории к поддержанию, углеводы выше, жиры ниже — перебор относительно дефицита не штрафуем.';
  } else if (fromDay === 'refeed') {
    note = '🔄 Рефид-день плана: цель дня уже учитывает повышенные углеводы.';
  } else if (fromDay === 'diet_break') {
    note = '🏖 Диет-брейк в плане: цель дня на поддержании.';
  }
  const isRefeed = kind === 'refeed' || kind === 'diet_break';
  return { day, index, kind, isRefeed, date, note };
}

/** Последний сохранённый план, если активный ещё не выбран (старые данные). */
export function readPlanForDiary(): SavedPlan | null {
  const active = readActivePlan();
  if (active) return active;
  try {
    const raw = JSON.parse(localStorage.getItem('he_saved_nutrition_plans') || '[]');
    if (Array.isArray(raw) && raw.length > 0 && raw[0] && typeof raw[0] === 'object') {
      return raw[0] as SavedPlan;
    }
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Цель дня на дату с фолбэками: день плана → плоская цель плана → свои цели → профиль.
 * Возвращает null, только если нет ни одного источника (вызывающий возьмёт дефолт).
 */
export function resolveDayTargetsForDate(input: ResolveDayTargetsInput): PlanDayResolution | null {
  const { date } = input;
  if (!isIsoDate(date)) return null;

  const picked = input.plan
    ? pickPlanDayForDate(input.plan, date, {
        goal: input.goal,
        bodyFatPct: input.bodyFatPct,
        sex: input.sex,
      })
    : null;
  if (picked) {
    const base = dayTargetsFromDay(picked.day);
    if (base) {
      // Календарь говорит «рефид», а сохранённый день не рефидный — приводим цель
      // к правилу рефида (иначе день рефида сравнивался бы с дефицитной целью).
      const targets = picked.kind === 'refeed' && !picked.day?.isRefeedDay ? applyRefeedTransform(base) : base;
      return {
        targets,
        kind: picked.kind,
        source: 'plan-day',
        date,
        label: planDayKindLabel(picked.kind),
        isRefeed: picked.isRefeed,
        note: picked.note,
      };
    }
  }

  const flat =
    normalizeFlatTargets(input.flatTargets) ?? (input.plan ? normalizeFlatTargets(planTargets(input.plan)) : null);
  if (flat) {
    return {
      targets: flat,
      kind: 'plan',
      source: 'plan-flat',
      date,
      label: planDayKindLabel('plan'),
      isRefeed: false,
    };
  }

  const custom = normalizeFlatTargets(input.customTargets);
  if (custom) {
    return {
      targets: custom,
      kind: 'custom',
      source: 'custom',
      date,
      label: planDayKindLabel('custom'),
      isRefeed: false,
    };
  }

  const profile = normalizeFlatTargets(input.profileTargets);
  if (profile) {
    return {
      targets: profile,
      kind: 'profile',
      source: 'profile',
      date,
      label: planDayKindLabel('profile'),
      isRefeed: false,
    };
  }

  return null;
}

/** Сегодняшняя дата по локальному календарю (для дефолтного якоря плана). */
export function todayIsoForTargets(): string {
  return localIsoDate();
}
