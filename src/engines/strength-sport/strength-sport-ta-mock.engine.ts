/**
 * strength-sport-ta-mock.engine.ts — mock-старт ТА (3 + 3 попытки).
 *
 * Симуляция соревновательного дня по канону заявок: те же проценты/округление
 * и правила IWF, что в buildWLMeetPlan (1 кг, +1 кг, 20-кг правило).
 * Источники: IWF TCRR 2025 §6.6.2-6.6.5; Everett 2016 (Catalyst) — opener/jumps.
 * Чистый движок, без UI/storage; это симуляция, а не реальный старт.
 */
import type { StrengthSportWorkMax, StrengthSportMockMeet, StrengthSportWeek } from './strength-sport.types';
import type { WLStrategy } from './strength-sport-attempts.engine';
import { buildWLMeetPlan } from './strength-sport-attempts.engine';

const MOCK_NOTE = 'Mock-старт: 3+3 попытки, 1 кг, 20-кг правило; симуляция, не реальный старт';

// Mock-неделя (explicit-разметка или сгенерированная mock-сессия): карточка
// строится из ФАКТИЧЕСКИХ заявок недели, иначе при attemptsFromForecast/aggressive
// карточка (от attemptMax) расходилась с планом.
export function mockMeetFromExplicitWeek(
  week: StrengthSportWeek | undefined,
  strategy: WLStrategy,
): StrengthSportMockMeet | null {
  if (!week) return null;
  const attemptsOf = (id: string): [number, number, number] | null => {
    // Сессия mock_meet — источник заявок; остальные сессии (обычные синглы) только потом.
    const ordered = [
      ...week.sessions.filter((s) => s.sessionTag === 'mock_meet'),
      ...week.sessions.filter((s) => s.sessionTag !== 'mock_meet'),
    ];
    for (const sess of ordered) {
      for (const ex of sess.exercises) {
        if (ex.id !== id) continue;
        const singles = (ex.workSets || [])
          .filter((s) => Number(s.reps) === 1)
          .map((s) => Number(s.weight))
          .filter((w) => Number.isFinite(w) && w > 0);
        if (singles.length >= 3)
          return [singles[singles.length - 3], singles[singles.length - 2], singles[singles.length - 1]];
      }
    }
    return null;
  };
  const warmupsOf = (id: string) => {
    const ordered = [
      ...week.sessions.filter((s) => s.sessionTag === 'mock_meet'),
      ...week.sessions.filter((s) => s.sessionTag !== 'mock_meet'),
    ];
    for (const sess of ordered) {
      for (const ex of sess.exercises) {
        if (ex.id !== id) continue;
        const sets = (ex.warmupSets || []).filter((w) => Number(w.weight) > 0);
        if (sets.length)
          return sets.map((w) => ({
            pct: (Number(w.pct) || 0) / 100,
            weight: Number(w.weight),
            reps: Number(w.reps) || 1,
          }));
      }
    }
    return undefined;
  };

  const snatch = attemptsOf('snatch');
  const cleanJerk = attemptsOf('clean_and_jerk');
  if (!snatch || !cleanJerk) return null;
  const snatchWarmup = warmupsOf('snatch');
  const cleanJerkWarmup = warmupsOf('clean_and_jerk');
  return {
    strategy,
    week: week.week,
    snatch,
    cleanJerk,
    total: snatch[2] + cleanJerk[2],
    warnings: [],
    snatchWarmup,
    cleanJerkWarmup,
    note: `Mock-старт: заявки из фактических синглов недели ${week.week} (симуляция, не реальный старт)`,
  };
}

export function buildMockMeet(
  wm: StrengthSportWorkMax,
  strategy: WLStrategy = 'balanced',
  entryTotalKg?: number,
): StrengthSportMockMeet | null {
  const snatch = wm?.snatch;
  const cleanJerk = wm?.cleanJerk;
  if (snatch == null || !Number.isFinite(snatch) || snatch <= 0) return null;
  if (cleanJerk == null || !Number.isFinite(cleanJerk) || cleanJerk <= 0) return null;
  const plan = buildWLMeetPlan(snatch, cleanJerk, strategy, { entryTotalKg });
  if (!plan) return null;
  return {
    strategy: plan.strategy,
    snatch: [plan.snatch.opener, plan.snatch.second, plan.snatch.third],
    cleanJerk: [plan.cleanJerk.opener, plan.cleanJerk.second, plan.cleanJerk.third],
    // Тотал mock-старта — сумма третьих попыток; Sinclair здесь не считаем (нет bodyweight).
    total: plan.snatch.third + plan.cleanJerk.third,
    warnings: plan.rulesWarnings ?? (plan.entryRuleWarning ? [plan.entryRuleWarning] : []),
    note: MOCK_NOTE,
    snatchWarmup: plan.snatch.warmup,
    cleanJerkWarmup: plan.cleanJerk.warmup,
  };
}
