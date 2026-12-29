/**
 * return-to-training.engine.ts — L-P2: возврат после перерыва (детект простоя по истории).
 *
 * ВАЖНО: это эвристика приложения для плавного возврата, а НЕ медицинская норма,
 * не клиническая рекомендация и не замена решению тренера/врача. Множители объёма/веса
 * и целевой RIR — операционные соглашения продукта (L-P2), подобранные консервативно;
 * при боли, травме или болезни сначала действуют safe-zone/реабилитационные ограничения.
 *
 * Детерминизм: даты разбираются как локальные календарные YYYY-MM-DD (без UTC-сдвига);
 * `today` по умолчанию — локальная сегодняшняя дата.
 */
import { isIsoDate, localIsoDate, parseLocalIsoDate } from '../../core/local-date';

export interface ReturnToTrainingInput {
  /** Дата последней тренировки (YYYY-MM-DD); null/undefined/мусор → режим не активен. */
  lastSessionDate?: string | null;
  /** Сегодняшняя дата (YYYY-MM-DD); по умолчанию — локальная сегодняшняя. */
  today?: string;
  /** false — у пользователя ещё нет истории упражнений (новое упражнение/новичок). */
  hasExerciseHistory?: boolean;
}

export interface ReturnToTrainingResult {
  active: boolean;
  layoffDays: number;
  /** Множитель объёма (подходов) относительно обычного. */
  volumeMultiplier: number;
  /** Множитель стартового веса относительно обычного. */
  weightMultiplier: number;
  /** Добавка к привычному целевому RIR (0 — без изменений, +1…+3 — консервативнее). */
  rirTarget: number;
  /** Честное объяснение на русском (непустое всегда). */
  reason: string;
  thresholds: { mildDays: number; moderateDays: number; longDays: number };
}

/** Пороги простоя (дни) — эвристика приложения L-P2. */
export const RETURN_TO_TRAINING_THRESHOLDS = { mildDays: 7, moderateDays: 14, longDays: 28 } as const;

const NEUTRAL_MULTIPLIERS = { volumeMultiplier: 1, weightMultiplier: 1, rirTarget: 0 } as const;
const MS_PER_DAY = 86_400_000;

/**
 * Календарная разница в днях между двумя локальными ISO-датами (to − from).
 * Считаем по UTC-полуночам из локальных компонент — DST-переходы не сдвигают число дней.
 * Невалидная дата → 0 (evaluateReturnToTraining проверяет валидность отдельно).
 */
export function daysBetweenIso(fromIso: string, toIso: string): number {
  if (!isIsoDate(fromIso) || !isIsoDate(toIso)) return 0;
  const from = parseLocalIsoDate(fromIso)!;
  const to = parseLocalIsoDate(toIso)!;
  const fromUtc = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const toUtc = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((toUtc - fromUtc) / MS_PER_DAY);
}

/**
 * Оценка возврата после перерыва. Эвристика продукта (не медицинская норма):
 *  - нет даты / невалидная дата / hasExerciseHistory === false / простой < 7 дней → active=false, 1/1/0;
 *  - 7–13 дней (лёгкий): объём ×0.85, вес ×0.95, RIR +1;
 *  - 14–27 дней (умеренный): объём ×0.7, вес ×0.9, RIR +2;
 *  - ≥28 дней (длительный): объём ×0.55, вес ×0.85, RIR +3.
 */
export function evaluateReturnToTraining(input: ReturnToTrainingInput): ReturnToTrainingResult {
  const thresholds = { ...RETURN_TO_TRAINING_THRESHOLDS };
  const todayIso = typeof input.today === 'string' && isIsoDate(input.today) ? input.today : localIsoDate();

  const neutral = (layoffDays: number, reason: string): ReturnToTrainingResult => ({
    active: false,
    layoffDays,
    ...NEUTRAL_MULTIPLIERS,
    reason,
    thresholds,
  });

  const lastRaw = input.lastSessionDate;
  if (typeof lastRaw !== 'string' || !isIsoDate(lastRaw)) {
    return neutral(0, 'Нет данных о последней тренировке — режим возврата после перерыва не применяется.');
  }

  const layoffDays = daysBetweenIso(lastRaw, todayIso);

  if (input.hasExerciseHistory === false) {
    return neutral(
      Math.max(0, layoffDays),
      'Нет истории упражнений — режим возврата после перерыва не применяется, начните с привычной нагрузки.',
    );
  }

  if (layoffDays < 0) {
    return neutral(0, 'Дата последней тренировки позже сегодняшней — простой не оценивается, обычный режим.');
  }

  if (layoffDays < thresholds.mildDays) {
    return neutral(
      layoffDays,
      layoffDays === 0
        ? 'Последняя тренировка была сегодня — простой меньше 7 дней, обычный режим.'
        : `С последней тренировки прошло ${layoffDays} дн. — меньше 7 дней, обычный режим.`,
    );
  }

  if (layoffDays < thresholds.moderateDays) {
    return {
      active: true,
      layoffDays,
      volumeMultiplier: 0.85,
      weightMultiplier: 0.95,
      rirTarget: 1,
      reason: `Перерыв ${layoffDays} дн. (7–13): лёгкий возврат — объём ×0.85, вес ×0.95, целевой RIR +1. Эвристика приложения, не медицинская норма.`,
      thresholds,
    };
  }

  if (layoffDays < thresholds.longDays) {
    return {
      active: true,
      layoffDays,
      volumeMultiplier: 0.7,
      weightMultiplier: 0.9,
      rirTarget: 2,
      reason: `Перерыв ${layoffDays} дн. (14–27): умеренный возврат — объём ×0.7, вес ×0.9, целевой RIR +2. Эвристика приложения, не медицинская норма.`,
      thresholds,
    };
  }

  return {
    active: true,
    layoffDays,
    volumeMultiplier: 0.55,
    weightMultiplier: 0.85,
    rirTarget: 3,
    reason: `Перерыв ${layoffDays} дн. (28+): длительный простой — объём ×0.55, вес ×0.85, целевой RIR +3. Эвристика приложения, не медицинская норма.`,
    thresholds,
  };
}
