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
import { buildWLMeetPlan, validateAttemptSequence, IWF_ENTRY_TOTAL_MARGIN_KG } from './strength-sport-attempts.engine';

const MOCK_NOTE = 'Mock-старт: 3+3 попытки, 1 кг, 20-кг правило; симуляция, не реальный старт';

// Mock-неделя (explicit-разметка или сгенерированная mock-сессия): карточка
// строится из ФАКТИЧЕСКИХ заявок недели, иначе при attemptsFromForecast/aggressive
// карточка (от attemptMax) расходилась с планом.
export function mockMeetFromExplicitWeek(
  week: StrengthSportWeek | undefined,
  strategy: WLStrategy,
  opts?: { entryTotalKg?: number; snatchMax?: number; cleanJerkMax?: number },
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
  const warmupsOf = (id: string, opener: number) => {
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
            // WarmSet не хранит pct (рампа считается от веса) → выводим % от
            // opener. Раньше карточка печатала «0%×5» для mock из цикла.
            pct: (() => {
              const raw = Number(w.pct);
              if (Number.isFinite(raw) && raw > 0) return raw > 1 ? raw / 100 : raw;
              return opener > 0 ? Number(w.weight) / opener : 0;
            })(),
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
  const snatchWarmup = warmupsOf('snatch', snatch[0]);
  const cleanJerkWarmup = warmupsOf('clean_and_jerk', cleanJerk[0]);
  return {
    strategy,
    week: week.week,
    snatch,
    cleanJerk,
    total: snatch[2] + cleanJerk[2],
    warnings: buildMockWarnings(snatch, cleanJerk, opts),
    snatchWarmup,
    cleanJerkWarmup,
    note: `Mock-старт: заявки из фактических синглов недели ${week.week} (симуляция, не реальный старт)`,
  };
}

function buildMockWarnings(
  snatch: [number, number, number],
  cleanJerk: [number, number, number],
  opts?: { entryTotalKg?: number; snatchMax?: number; cleanJerkMax?: number },
): string[] {
  const warnings: string[] = [];
  const declaredTotal =
    opts?.entryTotalKg != null ? opts.entryTotalKg : (Number(opts?.snatchMax) || 0) + (Number(opts?.cleanJerkMax) || 0);
  if (declaredTotal > 0) {
    const openerSum = snatch[0] + cleanJerk[0];
    const minOpenerSum = declaredTotal - IWF_ENTRY_TOTAL_MARGIN_KG;
    if (openerSum < minOpenerSum) {
      warnings.push(
        `IWF 20-кг правило: сумма первых попыток ${openerSum} кг < заявленный тотал −20 (${minOpenerSum} кг). Поднимите opener или заявите меньший entry total.`,
      );
    }
  }
  warnings.push(
    ...validateAttemptSequence(
      { opener: snatch[0], second: snatch[1], third: snatch[2] },
      { declarationKg: Number(opts?.snatchMax) || 0, lift: 'snatch', entryTotalKg: opts?.entryTotalKg },
    ),
  );
  warnings.push(
    ...validateAttemptSequence(
      { opener: cleanJerk[0], second: cleanJerk[1], third: cleanJerk[2] },
      { declarationKg: Number(opts?.cleanJerkMax) || 0, lift: 'cleanJerk', entryTotalKg: opts?.entryTotalKg },
    ),
  );
  return warnings;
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
