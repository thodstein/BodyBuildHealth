/**
 * weekly-checkin.engine.ts — R-01 / R-09 / R-11: детерминированный недельный чек-ин.
 *
 * Считает тренд веса (средние двух 7-дневных окон), среднее питание за 7 дней,
 * энергобаланс по тренду и адаптивную цель калорий под цель (снижение / поддержание / набор),
 * плюс делит недельную калорийность на тренировочные дни и дни отдыха.
 *
 * Чистый расчёт без wall-clock и RNG: окно отсчитывается от `today` (если задан и валиден)
 * или от самой свежей даты в сериях. 7700 ккал/кг — стандартное приближение пересчёта
 * тренда веса в суточный энергобаланс (не медицинская норма). Пороги темпа
 * (−0,25…−1,0 кг/нед для снижения, +0,1…+0,6 для набора, ±0,3 для поддержания) —
 * эвристика приложения. Отсутствующие данные честно дают null / insufficient_data, а не нули.
 */
import { isIsoDate, shiftIsoDate } from '../../core/local-date';

export interface CheckInPoint {
  date: string;
  valueKg?: number;
  kcal?: number;
  proteinG?: number;
}

export interface WeeklyCheckInInput {
  weightSeries: { date: string; weightKg: number }[];
  intakeSeries: { date: string; kcal: number; proteinG?: number }[];
  targetWeightKg?: number | null;
  goal?: 'lose' | 'maintain' | 'gain';
  currentTargetKcal?: number | null;
  trainingDaysPerWeek?: number;
  today?: string;
  strengthDeltas?: { exercise: string; deltaPct: number }[];
  /** Опциональная цель белка (г/кг веса): без неё белок только показывается, но не флагуется. */
  proteinTargetGPerKg?: number;
}

export interface WeeklyCheckInResult {
  hasData: boolean;
  windowDays: number;
  weightTrendKgPerWeek: number | null;
  avgKcal: number | null;
  avgProteinG: number | null;
  energyBalanceKcalPerDay: number | null;
  suggestedTargetKcal: number | null;
  action: 'decrease' | 'increase' | 'hold' | 'insufficient_data';
  etaWeeks: number | null;
  confidence: 'low' | 'medium' | 'high';
  trainingDayKcal: number | null;
  restDayKcal: number | null;
  flags: { id: string; text: string; tone: 'ok' | 'warn' | 'danger' | 'info' }[];
  suggestions: { id: string; text: string }[];
  reason: string;
}

type Flag = WeeklyCheckInResult['flags'][number];
type Suggestion = WeeklyCheckInResult['suggestions'][number];
type Action = WeeklyCheckInResult['action'];
type Tone = Flag['tone'];
type Goal = 'lose' | 'maintain' | 'gain';

interface WeightPoint {
  date: string;
  kg: number;
}

interface IntakeDay {
  date: string;
  kcal: number;
  proteinG?: number;
}

const WINDOW_DAYS = 7;
const LOOKBACK_DAYS = 2 * WINDOW_DAYS; // 14 дней: текущее 7-дневное окно + предыдущее
/** Стандартное приближение пересчёта тренда веса в энергию (не медицинская норма). */
const KCAL_PER_KG = 7700;
const MIN_KCAL = 1;
const MAX_DAY_KCAL = 20000;

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const round1 = (v: number): number => Math.round(v * 10) / 10;
const round2 = (v: number): number => Math.round(v * 100) / 100;

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

/** Номер календарного дня по UTC-полуночам из компонент ISO-даты (без DST-сдвигов). */
function isoDayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

function normalizeWeights(series: WeeklyCheckInInput['weightSeries'] | undefined): WeightPoint[] {
  if (!Array.isArray(series)) return [];
  const byDate = new Map<string, number>();
  for (const raw of series) {
    if (!raw || typeof raw !== 'object') continue;
    const date = raw.date;
    const kg = raw.weightKg;
    if (typeof date !== 'string' || !isIsoDate(date)) continue;
    if (!isFiniteNumber(kg) || kg <= 0) continue;
    byDate.set(date, kg);
  }
  return [...byDate.entries()].map(([date, kg]) => ({ date, kg })).sort((a, b) => a.date.localeCompare(b.date));
}

function normalizeIntake(series: WeeklyCheckInInput['intakeSeries'] | undefined): IntakeDay[] {
  if (!Array.isArray(series)) return [];
  const byDate = new Map<string, IntakeDay>();
  for (const raw of series) {
    if (!raw || typeof raw !== 'object') continue;
    const date = raw.date;
    const kcal = raw.kcal;
    if (typeof date !== 'string' || !isIsoDate(date)) continue;
    if (!isFiniteNumber(kcal) || kcal <= 0 || kcal >= MAX_DAY_KCAL) continue;
    const proteinG = isFiniteNumber(raw.proteinG) && raw.proteinG >= 0 ? raw.proteinG : undefined;
    byDate.set(date, proteinG === undefined ? { date, kcal } : { date, kcal, proteinG });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function normalizeStrengthDeltas(
  items: WeeklyCheckInInput['strengthDeltas'] | undefined,
): { exercise: string; deltaPct: number }[] {
  if (!Array.isArray(items)) return [];
  const out: { exercise: string; deltaPct: number }[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const exercise = typeof item.exercise === 'string' ? item.exercise.trim() : '';
    if (!exercise || !isFiniteNumber(item.deltaPct)) continue;
    out.push({ exercise, deltaPct: round1(item.deltaPct) });
  }
  return out;
}

function resolveAnchor(today: string | undefined, weights: WeightPoint[], intake: IntakeDay[]): string | null {
  if (typeof today === 'string' && isIsoDate(today)) return today;
  let latest: string | null = null;
  for (const w of weights) if (latest === null || w.date > latest) latest = w.date;
  for (const d of intake) if (latest === null || d.date > latest) latest = d.date;
  return latest;
}

/**
 * Цель калорий: шаг в пределах ±15% от базы, округление до 25 ккал
 * (округлённое значение остаётся внутри границ; для очень малых баз — целое ≥ 1).
 */
function roundSuggestedTarget(raw: number, baseline: number): number {
  const lo = baseline * 0.85;
  const hi = baseline * 1.15;
  const bounded = Math.min(hi, Math.max(lo, raw));
  if (hi - lo >= 25) {
    let rounded = Math.round(bounded / 25) * 25;
    if (rounded > hi) rounded = Math.floor(hi / 25) * 25;
    if (rounded < lo) rounded = Math.ceil(lo / 25) * 25;
    if (rounded >= lo && rounded <= hi && rounded > 0) return rounded;
  }
  return Math.max(MIN_KCAL, Math.round(bounded));
}

/**
 * Распределение недельной калорийности между тренировочными днями и днями отдыха.
 *
 * `carbShiftPct` (по умолчанию 10) — сдвиг в процентах: тренировочный день получает
 * daily × (1 + shift), дни отдыха — остаток недели, поделённый поровну (недельная сумма
 * сохраняется). Если `trainingDays <= 0` или `restDays <= 0` — равное распределение
 * weeklyKcal на все переданные дни. Если сумма дней ≤ 0 или неделя ≤ 0 — нули.
 * `weeklyTotal` — фактическая сумма округлённых дневных целей (отличается от входа
 * не более чем на restDays/2 ккал из-за округления).
 */
export function distributeTrainingDayTargets(
  weeklyKcal: number,
  trainingDays: number,
  restDays: number,
  carbShiftPct: number = 10,
): { trainingDayKcal: number; restDayKcal: number; weeklyTotal: number } {
  const weekly = isFiniteNumber(weeklyKcal) && weeklyKcal > 0 ? weeklyKcal : 0;
  const td = isFiniteNumber(trainingDays) ? Math.max(0, Math.floor(trainingDays)) : 0;
  const rd = isFiniteNumber(restDays) ? Math.max(0, Math.floor(restDays)) : 0;
  const totalDays = td + rd;
  if (weekly <= 0 || totalDays <= 0) return { trainingDayKcal: 0, restDayKcal: 0, weeklyTotal: 0 };

  const daily = weekly / totalDays;
  const shiftPct = isFiniteNumber(carbShiftPct) ? Math.min(50, Math.max(0, carbShiftPct)) : 10;
  const shift = shiftPct / 100;

  let trainingRaw = daily;
  let restRaw = daily;
  if (td > 0 && rd > 0 && shift > 0) {
    trainingRaw = daily * (1 + shift);
    restRaw = (weekly - trainingRaw * td) / rd;
    if (!(restRaw > 0)) {
      // сдвиг не должен уводить день отдыха в минус
      trainingRaw = daily;
      restRaw = daily;
    }
  }

  const trainingDayKcal = Math.round(trainingRaw);
  let restDayKcal: number;
  if (td > 0 && rd > 0 && shift > 0) {
    // детерминированное распределение остатка округления: подгоняем день отдыха под недельную сумму
    restDayKcal = Math.round((weekly - trainingDayKcal * td) / rd);
  } else {
    restDayKcal = Math.round(restRaw);
  }
  const weeklyTotal = trainingDayKcal * td + restDayKcal * rd;
  return { trainingDayKcal, restDayKcal, weeklyTotal };
}

export function buildWeeklyCheckIn(input: WeeklyCheckInInput): WeeklyCheckInResult {
  const weights = normalizeWeights(input?.weightSeries);
  const intake = normalizeIntake(input?.intakeSeries);
  const strength = normalizeStrengthDeltas(input?.strengthDeltas);
  const hasData = weights.length > 0 || intake.length > 0;
  const anchor = resolveAnchor(input?.today, weights, intake);

  if (anchor === null) {
    return {
      hasData: false,
      windowDays: WINDOW_DAYS,
      weightTrendKgPerWeek: null,
      avgKcal: null,
      avgProteinG: null,
      energyBalanceKcalPerDay: null,
      suggestedTargetKcal: null,
      action: 'insufficient_data',
      etaWeeks: null,
      confidence: 'low',
      trainingDayKcal: null,
      restDayKcal: null,
      flags: [
        {
          id: 'no_data',
          text: 'Данных для чек-ина нет — добавьте взвешивания и записи питания за последние 7 дней.',
          tone: 'info',
        },
      ],
      suggestions: [
        {
          id: 'log_basics',
          text: 'Взвешивайтесь 4–7 раз в неделю и записывайте питание минимум 3 дня из 7 — тогда появятся тренд веса и энергобаланс.',
        },
      ],
      reason: 'Нет данных для расчёта: добавьте взвешивания и записи питания за последние 7 дней.',
    };
  }

  const flags: Flag[] = [];
  const suggestions: Suggestion[] = [];
  const addFlag = (id: string, text: string, tone: Tone): void => {
    if (!flags.some((f) => f.id === id)) flags.push({ id, text, tone });
  };
  const addSuggestion = (id: string, text: string): void => {
    if (!suggestions.some((s) => s.id === id)) suggestions.push({ id, text });
  };

  const windowStart = shiftIsoDate(anchor, -(WINDOW_DAYS - 1));
  const prevWindowStart = shiftIsoDate(anchor, -(LOOKBACK_DAYS - 1));

  const weightsWindow = weights.filter((p) => p.date >= prevWindowStart && p.date <= anchor);
  const curWeights = weights.filter((p) => p.date >= windowStart && p.date <= anchor);
  const prevWeights = weights.filter((p) => p.date >= prevWindowStart && p.date < windowStart);
  const intakeWindow = intake.filter((d) => d.date >= windowStart && d.date <= anchor);

  const latestWeightPoint = [...weights].reverse().find((p) => p.date <= anchor) ?? null;
  const currentKg = latestWeightPoint ? latestWeightPoint.kg : null;

  // Тренд веса: разница средних текущего и предыдущего 7-дневных окон = кг/нед.
  const spanDays =
    weightsWindow.length >= 2
      ? isoDayNumber(weightsWindow[weightsWindow.length - 1].date) - isoDayNumber(weightsWindow[0].date)
      : 0;
  let weightTrendKgPerWeek: number | null = null;
  if (weightsWindow.length >= 4 && spanDays >= WINDOW_DAYS && curWeights.length > 0 && prevWeights.length > 0) {
    const avgCur = mean(curWeights.map((p) => p.kg));
    const avgPrev = mean(prevWeights.map((p) => p.kg));
    if (avgCur !== null && avgPrev !== null) weightTrendKgPerWeek = round2(avgCur - avgPrev);
  }

  // Среднее питание за последние 7 дней: минимум 3 валидных дня.
  const avgKcalRaw = intakeWindow.length >= 3 ? mean(intakeWindow.map((d) => d.kcal)) : null;
  const avgKcal = avgKcalRaw === null ? null : Math.round(avgKcalRaw);
  const proteinValues = intakeWindow.filter((d) => isFiniteNumber(d.proteinG)).map((d) => d.proteinG as number);
  const avgProteinRaw = mean(proteinValues);
  const avgProteinG = avgProteinRaw === null ? null : round1(avgProteinRaw);

  // Энергобаланс: положительный — профицит (вес растёт), отрицательный — дефицит.
  const energyBalanceKcalPerDay =
    weightTrendKgPerWeek !== null ? Math.round((weightTrendKgPerWeek * KCAL_PER_KG) / 7) : null;

  let confidence: WeeklyCheckInResult['confidence'] = 'low';
  if (weightTrendKgPerWeek !== null) {
    if (weightsWindow.length >= 14 && intakeWindow.length >= 5) confidence = 'high';
    else if (weightsWindow.length >= 7 && intakeWindow.length >= 3) confidence = 'medium';
  }

  if (weightTrendKgPerWeek === null) {
    addFlag(
      'insufficient_weight',
      `Недостаточно взвешиваний для тренда: нужно ≥4 точек за ≥7 дней (сейчас ${weightsWindow.length} за 14 дней).`,
      'info',
    );
    addSuggestion(
      'add_weighins',
      'Взвешивайтесь чаще (4–7 раз в неделю) — тренд считается по средним двух 7-дневных окон.',
    );
  }
  if (avgKcal === null) {
    addFlag(
      'insufficient_intake',
      `Недостаточно дней питания за последние 7 дней: нужно ≥3 (сейчас ${intakeWindow.length}).`,
      'info',
    );
    addSuggestion('add_intake', 'Записывайте калории минимум 3 дня из 7 — иначе среднее питание не оценить.');
  }

  const goal: Goal | null =
    input?.goal === 'lose' || input?.goal === 'gain' || input?.goal === 'maintain' ? input.goal : null;
  const effectiveGoal: Goal = goal ?? 'maintain';
  const goalLabel =
    goal === 'lose'
      ? 'снижение'
      : goal === 'gain'
        ? 'набор'
        : goal === 'maintain'
          ? 'поддержание'
          : 'цель не задана (как поддержание)';

  let action: Action = 'insufficient_data';
  let suggestedTargetKcal: number | null = null;
  let etaWeeks: number | null = null;
  let reason = '';
  let softLanding = false;

  if (weightTrendKgPerWeek === null || avgKcal === null) {
    const missing: string[] = [];
    if (weightTrendKgPerWeek === null) missing.push('тренд веса (нужно ≥4 взвешиваний за ≥7 дней)');
    if (avgKcal === null) missing.push('среднее питание (нужно ≥3 дня за 7 дней)');
    reason = `Недостаточно данных: ${missing.join(' и ')}.`;
  } else {
    const trend = weightTrendKgPerWeek;
    const baseline =
      isFiniteNumber(input?.currentTargetKcal) && input.currentTargetKcal > 0
        ? Math.round(input.currentTargetKcal)
        : avgKcal;
    const targetWeight = isFiniteNumber(input?.targetWeightKg) ? input.targetWeightKg : null;
    const nearTarget =
      goal === 'lose' && targetWeight !== null && currentKg !== null && Math.abs(currentKg - targetWeight) <= 1.5;

    let nextAction: Action = 'hold';
    let rawTarget = baseline;

    if (nearTarget && targetWeight !== null && currentKg !== null) {
      softLanding = true;
      const deficit = energyBalanceKcalPerDay !== null && energyBalanceKcalPerDay < 0 ? -energyBalanceKcalPerDay : 0;
      rawTarget = baseline + deficit * 0.5;
      nextAction = rawTarget - baseline >= 12.5 ? 'increase' : 'hold';
      if (nextAction === 'hold') rawTarget = baseline;
      addFlag(
        'soft_landing',
        `До целевого веса осталось ${round2(Math.abs(currentKg - targetWeight))} кг (≤1,5 кг) — сократите дефицит наполовину или удерживайте текущую калорийность.`,
        'info',
      );
      addSuggestion(
        'soft_landing_step',
        'Плавный выход из дефицита: добавьте примерно половину суточного дефицита (или переходите на поддержку) и следите за весом ещё 1–2 недели.',
      );
    } else if (effectiveGoal === 'lose') {
      if (trend >= -0.25) {
        nextAction = 'decrease';
        rawTarget = baseline * 0.9;
      } else if (trend <= -1.0) {
        nextAction = 'increase';
        rawTarget = baseline * 1.1;
      }
    } else if (effectiveGoal === 'gain') {
      if (trend <= 0.1) {
        nextAction = 'increase';
        rawTarget = baseline * 1.1;
      } else if (trend >= 0.6) {
        nextAction = 'decrease';
        rawTarget = baseline * (trend >= 0.8 ? 0.9 : 0.95);
      }
    } else {
      if (trend > 0.3) {
        nextAction = 'decrease';
        rawTarget = baseline * 0.95;
      } else if (trend < -0.3) {
        nextAction = 'increase';
        rawTarget = baseline * 1.05;
      }
    }

    if (nextAction === 'hold') {
      action = 'hold';
      suggestedTargetKcal = Math.round(baseline);
    } else {
      suggestedTargetKcal = roundSuggestedTarget(rawTarget, baseline);
      action = suggestedTargetKcal === Math.round(baseline) ? 'hold' : nextAction;
    }

    let why: string;
    if (nearTarget) {
      why =
        action === 'hold'
          ? `Цель «${goalLabel}»: до цели ≤1,5 кг — дефицит минимален, удерживаем ${suggestedTargetKcal} ккал/сут.`
          : `Цель «${goalLabel}»: до цели ≤1,5 кг — сокращаем дефицит наполовину, ориентир ${suggestedTargetKcal} ккал/сут.`;
    } else if (action === 'hold') {
      const corridor =
        effectiveGoal === 'lose' ? '0,25–1,0 кг/нед' : effectiveGoal === 'gain' ? '0,1–0,6 кг/нед' : '±0,3 кг/нед';
      why = `Цель «${goalLabel}»: темп в коридоре (${corridor}) — удерживаем ${suggestedTargetKcal} ккал/сут.`;
    } else if (effectiveGoal === 'lose') {
      why =
        action === 'decrease'
          ? `Цель «${goalLabel}»: вес снижается медленнее 0,25 кг/нед — уменьшаем цель на 10%, ориентир ${suggestedTargetKcal} ккал/сут.`
          : `Цель «${goalLabel}»: темп быстрее 1,0 кг/нед — повышаем цель на 10%, ориентир ${suggestedTargetKcal} ккал/сут.`;
    } else if (effectiveGoal === 'gain') {
      why =
        action === 'increase'
          ? `Цель «${goalLabel}»: прирост ≤0,1 кг/нед — повышаем цель на 10%, ориентир ${suggestedTargetKcal} ккал/сут.`
          : `Цель «${goalLabel}»: прирост слишком быстрый — снижаем цель на ${trend >= 0.8 ? 10 : 5}%, ориентир ${suggestedTargetKcal} ккал/сут.`;
    } else {
      why =
        action === 'decrease'
          ? `Цель «${goalLabel}»: тренд выше +0,3 кг/нед — снижаем цель на 5%, ориентир ${suggestedTargetKcal} ккал/сут.`
          : `Цель «${goalLabel}»: тренд ниже −0,3 кг/нед — повышаем цель на 5%, ориентир ${suggestedTargetKcal} ккал/сут.`;
    }

    if (action === 'decrease' && suggestedTargetKcal !== null) {
      addSuggestion(
        'reduce_target',
        `Снизьте целевые калории на ${Math.max(0, baseline - suggestedTargetKcal)} ккал/сут — до ${suggestedTargetKcal} ккал/сут.`,
      );
    } else if (action === 'increase' && suggestedTargetKcal !== null) {
      addSuggestion(
        'raise_target',
        `Повысьте целевые калории на ${Math.max(0, suggestedTargetKcal - baseline)} ккал/сут — до ${suggestedTargetKcal} ккал/сут.`,
      );
    }

    if (effectiveGoal === 'lose' && trend <= -1.0) {
      addFlag(
        'too_fast_loss',
        `Слишком быстрый темп снижения: ${trend.toFixed(2)} кг/нед (порог −1,00 кг/нед) — выше риск потери мышц.`,
        'warn',
      );
      addSuggestion(
        'slow_down_loss',
        'Поднимите калорийность на 5–10% и проверьте восстановление: мышцы и сила важнее скорости весов.',
      );
    }
    if (effectiveGoal === 'gain' && trend >= 0.6) {
      addFlag(
        'too_fast_gain',
        `Слишком быстрый набор: ${trend.toFixed(2)} кг/нед (порог +0,60 кг/нед) — вероятно, растёт лишний жир.`,
        'warn',
      );
      addSuggestion('slow_gain', 'Снизьте профицит на 5–10% — темп набора 0,1–0,6 кг/нед.');
    }

    if (goal !== null && targetWeight !== null && currentKg !== null && Math.abs(trend) >= 0.01) {
      const distance = targetWeight - currentKg;
      if (Math.abs(distance) > 0.05 && distance * trend > 0) {
        etaWeeks = round1(Math.abs(distance) / Math.abs(trend));
      }
    }

    if (action === 'hold' && !softLanding) {
      addFlag(
        'on_track',
        `Темп веса в целевом коридоре — цель ${suggestedTargetKcal} ккал/сут можно удерживать.`,
        'ok',
      );
    }

    const balanceText =
      energyBalanceKcalPerDay !== null ? `${energyBalanceKcalPerDay > 0 ? '+' : ''}${energyBalanceKcalPerDay}` : '—';
    const trendText = trend > 0 ? `+${trend.toFixed(2)}` : trend.toFixed(2);
    reason = `Тренд веса ${trendText} кг/нед (средние 7-дневных окон), среднее питание ${avgKcal} ккал/сут, энергобаланс ${balanceText} ккал/сут (${KCAL_PER_KG} ккал/кг — приближение). ${why}`;
  }

  // R-09: сила падает на дефиците — сигнал замедлиться.
  const negativeStrength = strength
    .filter((d) => d.deltaPct < 0)
    .sort((a, b) => a.deltaPct - b.deltaPct || a.exercise.localeCompare(b.exercise));
  if (negativeStrength.length > 0 && weightTrendKgPerWeek !== null && weightTrendKgPerWeek < 0) {
    const top = negativeStrength
      .slice(0, 3)
      .map((d) => `${d.exercise} ${d.deltaPct.toFixed(1)}%`)
      .join(', ');
    addFlag('strength_falling', `Сила падает на дефиците: ${top}.`, 'warn');
    addSuggestion(
      'slow_deficit',
      'Замедлите темп снижения веса (или сделайте паузу на поддержке) и проверьте сон, белок и восстановление — сила важнее скорости весов.',
    );
  }

  // Белок ниже цели — только если цель белка явно задана (порог 1,6 г/кг и т.п. не выдумываем).
  const proteinTargetGPerKg =
    isFiniteNumber(input?.proteinTargetGPerKg) && input.proteinTargetGPerKg > 0 ? input.proteinTargetGPerKg : null;
  if (proteinTargetGPerKg !== null && avgProteinG !== null && currentKg !== null) {
    const proteinTargetG = Math.round(proteinTargetGPerKg * currentKg);
    if (avgProteinG < proteinTargetG) {
      addFlag(
        'protein_low',
        `Белок ниже цели: в среднем ${avgProteinG} г/сут при цели ~${proteinTargetG} г (${proteinTargetGPerKg} г/кг × ${round1(currentKg)} кг).`,
        'info',
      );
      addSuggestion('protein_up', 'Добавьте 1–2 порции белковых продуктов (или белок в приёмы) до целевого уровня.');
    }
  }

  let trainingDayKcal: number | null = null;
  let restDayKcal: number | null = null;
  const tdRaw = input?.trainingDaysPerWeek;
  if (suggestedTargetKcal !== null && isFiniteNumber(tdRaw)) {
    const td = Math.max(0, Math.min(WINDOW_DAYS, Math.round(tdRaw)));
    if (td > 0) {
      const split = distributeTrainingDayTargets(suggestedTargetKcal * WINDOW_DAYS, td, WINDOW_DAYS - td);
      trainingDayKcal = split.trainingDayKcal;
      restDayKcal = split.restDayKcal;
    }
  }

  return {
    hasData,
    windowDays: WINDOW_DAYS,
    weightTrendKgPerWeek,
    avgKcal,
    avgProteinG,
    energyBalanceKcalPerDay,
    suggestedTargetKcal,
    action,
    etaWeeks,
    confidence,
    trainingDayKcal,
    restDayKcal,
    flags,
    suggestions,
    reason,
  };
}
