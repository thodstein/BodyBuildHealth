/**
 * next-set-coach.engine.ts — единая рекомендация «следующий подход».
 *
 * Сводит в одно место то, что раньше жило разрозненными эвристиками в UI:
 * отклонение RPE/RIR от цели, прошлый лучший результат, VBT-совет и готовность.
 * Правила:
 *  - рекомендация ничего не пишет в план и не применяется молча (решение за пользователем);
 *  - RIR не выдумывается: нет назначенного RIR — `rir: null`;
 *  - шаг веса приходит из профиля зала;
 *  - в красной зоне готовности вес не повышается.
 */

export interface CoachTarget {
  weight: number;
  reps: number;
  rir?: number | null;
}

export interface CoachLastSet {
  weight: number;
  reps: number;
  rpe?: number | null;
  rir?: number | null;
  rirMissing?: boolean;
  setType?: string | null;
}

export interface CoachVbtAdvice {
  nextWeight?: number | null;
  reason?: string | null;
  actionable?: boolean;
}

export interface NextSetSuggestion {
  weight: number;
  reps: number;
  rir: number | null;
  deltaWeight: number;
  deltaReps: number;
  /** Можно применить к незаписанному подходу (отличается от текущего плана). */
  actionable: boolean;
  source: 'plan' | 'rpe' | 'rir' | 'vbt' | 'repeat' | 'readiness';
  reason: string;
  label: string;
}

export interface NextSetInput {
  target: CoachTarget;
  lastSet?: CoachLastSet | null;
  previousBest?: { weight?: number; reps?: number; e1rm?: number } | null;
  /** Положительный шаг веса, кг (из профиля зала; по умолчанию 2.5). */
  stepKg?: number;
  vbt?: CoachVbtAdvice | null;
  readinessLevel?: 'green' | 'yellow' | 'red';
}

function clampWeight(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(500, Math.round(n * 100) / 100));
}

function clampReps(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(100, Math.round(n)));
}

function cleanRir(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 10) return null;
  return Math.round(n);
}

export function suggestNextSet(input: NextSetInput): NextSetSuggestion {
  const target = {
    weight: clampWeight(Number(input.target?.weight) || 0),
    reps: clampReps(Number(input.target?.reps) || 1),
    rir: cleanRir(input.target?.rir),
  };
  const stepRaw = Number(input.stepKg);
  const step = Number.isFinite(stepRaw) && stepRaw > 0 ? Math.max(0.25, Math.min(50, stepRaw)) : 2.5;
  const last = input.lastSet ?? null;
  const readiness = input.readinessLevel ?? 'green';

  let weight = target.weight;
  let reps = target.reps;
  let source: NextSetSuggestion['source'] = 'plan';
  let reason = 'По плану';

  const lastWeight = last ? clampWeight(Number(last.weight) || 0) : 0;
  const lastReps = last ? clampReps(Number(last.reps) || 1) : 0;
  const isWarmupLast = String(last?.setType ?? '').toLowerCase() === 'warmup';

  if (last && isWarmupLast) {
    // Разминочный подход не задаёт рабочий вес — следующий идёт по плану.
    source = 'plan';
    reason = 'После разминочного — по плану';
  } else if (last) {
    const rpe = Number(last.rpe);
    const rpeKnown = Number.isFinite(rpe) && rpe > 0;
    const lastRir = cleanRir(last.rir);
    const rirKnown = !last.rirMissing && lastRir !== null;

    // 1) Явно измеренный RPE важнее: сравниваем с целевым RPE = 10 − RIR.
    if (target.rir !== null && rpeKnown) {
      const targetRpe = 10 - target.rir;
      const delta = rpe - targetRpe;
      weight = lastWeight;
      reps = lastReps;
      if (delta > 1) {
        weight = clampWeight(lastWeight - step);
        source = 'rpe';
        reason = `RPE ${rpe} выше цели ${targetRpe} → −${step} кг`;
      } else if (delta < -1) {
        weight = clampWeight(lastWeight + step);
        source = 'rpe';
        reason = `RPE ${rpe} ниже цели ${targetRpe} → +${step} кг`;
      } else {
        source = 'repeat';
        reason = `RPE ${rpe} в цели ${targetRpe} → держим ${lastWeight} кг`;
        if (lastReps < target.reps) {
          reps = target.reps;
          reason = `RPE ${rpe} в цели → держим вес, добираем повторы до ${target.reps}`;
        }
      }
    } else if (target.rir !== null && rirKnown) {
      // 2) Измеренный RIR (без RPE): ниже цели — тяжелее, выше цели на 2+ — легче.
      const lastRirVal = lastRir as number;
      const diff = target.rir - lastRirVal; // >0 — было тяжелее цели
      weight = lastWeight;
      reps = lastReps;
      if (diff > 0) {
        weight = clampWeight(lastWeight - step);
        source = 'rir';
        reason = `RIR ${lastRirVal} ниже цели ${target.rir} → −${step} кг`;
      } else if (diff < -1) {
        weight = clampWeight(lastWeight + step);
        source = 'rir';
        reason = `RIR ${lastRirVal} выше цели ${target.rir} → +${step} кг`;
      } else {
        source = 'repeat';
        reason = `RIR ${lastRirVal} в цели ${target.rir} → держим ${lastWeight} кг`;
        if (lastReps < target.reps) reps = target.reps;
      }
    } else {
      // 3) Оценки нагрузки нет — не выдумываем: повторяем фактический вес,
      //    при недоборе повторов цель — добрать плановые повторы.
      weight = lastWeight;
      reps = lastReps < target.reps ? target.reps : lastReps;
      source = 'repeat';
      reason =
        lastReps < target.reps
          ? `Без оценки нагрузки → тот же вес ${lastWeight} кг, цель ${target.reps} повт.`
          : `Без оценки нагрузки → повтор ${lastWeight}×${lastReps}`;
    }
  } else if (input.previousBest && Number(input.previousBest.weight) > 0) {
    // Первый подход: подсказка о прошлом результате остаётся в UI отдельно;
    // рекомендация — план (не подменяем прескрипцию прошлым максимумом).
    source = 'plan';
    reason = 'По плану';
  }

  // VBT-совет (если передан и реально меняет вес) важнее RPE-эвристики: он
  // учитывает потерю скорости в уже сделанных подходах этой сессии.
  const vbtWeightRaw = Number(input.vbt?.nextWeight);
  if (input.vbt && Number.isFinite(vbtWeightRaw) && vbtWeightRaw >= 0) {
    const vbtWeight = clampWeight(vbtWeightRaw);
    if (Math.abs(vbtWeight - weight) >= 0.01 || input.vbt.actionable === true) {
      weight = vbtWeight;
      source = 'vbt';
      reason = String(input.vbt.reason ?? '').trim() || `VBT → ${vbtWeight} кг`;
    }
  }

  // Красная зона готовности: не повышаем вес относительно прошлого подхода/плана.
  if (readiness === 'red') {
    const ceiling = last && !isWarmupLast ? lastWeight : target.weight;
    if (weight > ceiling) {
      weight = ceiling;
      source = 'readiness';
      reason = `${reason} · готовность красная: без увеличения веса`;
    }
  }

  weight = clampWeight(weight);
  reps = clampReps(reps);
  const rir = target.rir;
  const deltaWeight = Math.round((weight - target.weight) * 100) / 100;
  const deltaReps = reps - target.reps;
  const actionable = Math.abs(deltaWeight) >= 0.01 || deltaReps !== 0;
  const rirLabel = rir === null ? 'RIR —' : `RIR ${rir}`;
  return {
    weight,
    reps,
    rir,
    deltaWeight,
    deltaReps,
    actionable,
    source,
    reason,
    label: `${weight}×${reps} · ${rirLabel}`,
  };
}
