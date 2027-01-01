/**
 * plasma-timeline.engine.ts — визуальный таймлайн «плазма / полувыведение».
 *
 * Чистая математика кинетики первого порядка: суперпозиция повторных доз
 * (болусные вклады, без всасывания/Vd/биодоступности). Новых медицинских чисел
 * здесь нет: период полувыведения берётся только из данных проекта
 * (PHARMA_DB → pk.halfLifeHours, фолбэк support-db DRUG_DB → pk.halfLifeHours;
 * если поле задано в днях — переводится ×24), а всё остальное — формула.
 *
 * Относительные единицы: 1 = концентрация сразу после одной дозы 1 отн. ед.
 * (doseUnits), без объёма распределения. Вклад дозы ti в момент t ≥ ti:
 * doseUnits · exp(−ln2 · (t − ti) / T½).
 *
 * Это не медицинская рекомендация и не схема дозирования.
 */
import { PHARMA_DB } from '../../core/pharma-database';
import { DRUG_DB } from '../../data/support-db';
import { resolvePedAlias } from '../../data/ped-alias-map';

/** Допустимые границы входных параметров (клэмпятся, кроме T½ ≤ 0/NaN — ошибка). */
export const PLASMA_LIMITS = {
  halfLifeHours: { min: 0.25, max: 720 },
  intervalHours: { min: 0.25, max: 720 },
  doses: { min: 1, max: 60 },
  durationHours: { min: 1, max: 1680 },
  doseUnits: { min: 0.001, max: 1000 },
  maxPoints: 400,
} as const;

export const PLASMA_DISCLAIMER =
  'Расчёт по формуле полувыведения (относительные единицы). Не медицинская рекомендация и не схема дозирования.';

export interface PlasmaInput {
  /** Период полувыведения, часы. Обязателен: конечное положительное число (далее клэмп 0.25–720). */
  halfLifeHours: number;
  /** Доза в относительных единицах; по умолчанию 1. */
  doseUnits?: number;
  /** Интервал между дозами, часы; по умолчанию равен T½. Клэмп 0.25–720. */
  intervalHours?: number;
  /** Число доз (включая первую в t = 0); по умолчанию 1 или выводится из durationHours / intervalHours. Клэмп 1–60. */
  doses?: number;
  /** Длительность окна, часы; по умолчанию max(5·T½, doses · interval). Клэмп 1–1680. */
  durationHours?: number;
}

export interface PlasmaPoint {
  tHours: number;
  level: number;
}

export interface PlasmaTimeline {
  /** Точки кривой (равномерный шаг, первая t = 0, последняя t = duration; ≤ 400 точек). */
  points: PlasmaPoint[];
  /** Максимум уровня в окне (в относительных единицах дозы). */
  peakLevel: number;
  /** Момент первого достижения максимума, часы от старта. */
  peakAtHours: number;
  /** Уровень в конце окна непосредственно перед возможной дозой в t = duration («спад»/минимум окна). */
  troughLevel: number;
  /** Ориентир равновесия: 5·T½, часы. */
  steadyStateHours: number;
  /** Отношение пик / спад; ∞ при переполнении в ноль на длинном окне. */
  cmaxCminRatio: number;
  /** Моменты введения (часы от старта), попавшие в окно [0, duration]. */
  doses: number[];
  /** Пояснение модели; при срабатывании клэмпов содержит оговорку о границах. */
  note: string;
}

const BASE_NOTE =
  'Расчёт по формуле полувыведения (кинетика первого порядка, суперпозиция доз). ' +
  'Относительные единицы: 1 = концентрация сразу после одной дозы (без Vd). ' +
  'Не медицинская рекомендация и не схема дозирования.';
const CLAMPED_NOTE = ' Часть параметров приведена к допустимым границам.';

const isPositiveFinite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const roundTo = (value: number, digits: number): number => {
  const k = 10 ** digits;
  return Math.round(value * k) / k;
};

/**
 * Построить таймлайн относительной концентрации.
 *
 * Валидация/клэмпы:
 * - halfLifeHours: не число / NaN / ≤ 0 → RangeError (период не выдумываем);
 *   конечное положительное значение клэмпится в 0.25–720 ч.
 * - doseUnits: отсутствует/не положительное → 1; положительное клэмпится 0.001–1000.
 * - intervalHours: отсутствует/не положительное → T½; положительное клэмпится 0.25–720.
 * - doses: отсутствует/не положительное → 1 (или floor(duration / interval), если задана длительность);
 *   положительное округляется и клэмпится 1–60.
 * - durationHours: отсутствует/не положительное → max(5·T½, doses · interval); положительное клэмпится 1–1680.
 *
 * Пик — максимум на моментах доз внутри окна; спад — левый предел в конце окна
 * (перед «следующей» дозой, если она приходится ровно на конец окна).
 * Шаг выборки — min(T½/12, duration/200), но не более 400 точек (равномерно, с обоими концами).
 */
export function buildPlasmaTimeline(input: PlasmaInput): PlasmaTimeline {
  if (!input || !isPositiveFinite(input.halfLifeHours)) {
    throw new RangeError('halfLifeHours должно быть конечным положительным числом (часы)');
  }

  let clamped = false;
  const clampTracked = (value: number, min: number, max: number): number => {
    const next = Math.min(max, Math.max(min, value));
    if (next !== value) clamped = true;
    return next;
  };

  const tHalf = clampTracked(input.halfLifeHours, PLASMA_LIMITS.halfLifeHours.min, PLASMA_LIMITS.halfLifeHours.max);

  let doseUnits = 1;
  if (input.doseUnits !== undefined) {
    if (isPositiveFinite(input.doseUnits)) {
      doseUnits = clampTracked(input.doseUnits, PLASMA_LIMITS.doseUnits.min, PLASMA_LIMITS.doseUnits.max);
    } else {
      clamped = true;
    }
  }

  let interval = tHalf;
  if (input.intervalHours !== undefined) {
    if (isPositiveFinite(input.intervalHours)) {
      interval = clampTracked(input.intervalHours, PLASMA_LIMITS.intervalHours.min, PLASMA_LIMITS.intervalHours.max);
    } else {
      clamped = true;
    }
  }

  const hasDuration = isPositiveFinite(input.durationHours);
  if (input.durationHours !== undefined && !hasDuration) clamped = true;
  const hasDoses = isPositiveFinite(input.doses);
  if (input.doses !== undefined && !hasDoses) clamped = true;

  let dosesCount: number;
  let duration: number;

  const resolveDoses = (raw: number): number => {
    const rounded = Math.round(raw);
    const next = clampTracked(rounded, PLASMA_LIMITS.doses.min, PLASMA_LIMITS.doses.max);
    if (next !== raw) clamped = true;
    return next;
  };

  if (hasDuration) {
    duration = clampTracked(
      input.durationHours as number,
      PLASMA_LIMITS.durationHours.min,
      PLASMA_LIMITS.durationHours.max,
    );
    if (hasDoses) {
      dosesCount = resolveDoses(input.doses as number);
    } else {
      const derived = Math.floor(duration / interval);
      dosesCount = clampTracked(derived, PLASMA_LIMITS.doses.min, PLASMA_LIMITS.doses.max);
    }
  } else {
    dosesCount = hasDoses ? resolveDoses(input.doses as number) : 1;
    const autoDuration = Math.max(5 * tHalf, dosesCount * interval);
    duration = clampTracked(autoDuration, PLASMA_LIMITS.durationHours.min, PLASMA_LIMITS.durationHours.max);
  }

  const allDoseTimes: number[] = [];
  for (let i = 0; i < dosesCount; i++) allDoseTimes.push(i * interval);
  const dosesInWindow = allDoseTimes.filter((ti) => ti <= duration);

  const decay = (dt: number): number => Math.exp((-Math.LN2 * dt) / tHalf);

  /** Уровень в момент t с учётом доз в ti ≤ t. */
  const levelAt = (t: number): number => {
    let sum = 0;
    for (const ti of allDoseTimes) {
      if (ti > t) break;
      sum += decay(t - ti);
    }
    return doseUnits * sum;
  };

  /** Левый предел уровня в момент t: дозы ровно в t ещё не учтены (уровень «перед следующей дозой»). */
  const levelBefore = (t: number): number => {
    let sum = 0;
    for (const ti of allDoseTimes) {
      if (ti >= t) break;
      sum += decay(t - ti);
    }
    return doseUnits * sum;
  };

  // Пик — максимум на моментах доз внутри окна (между дозами функция только убывает).
  let peakLevel = 0;
  let peakAtHours = 0;
  for (const ti of dosesInWindow) {
    const level = levelAt(ti);
    if (level > peakLevel) {
      peakLevel = level;
      peakAtHours = ti;
    }
  }

  // Спад — левый предел в конце окна: уровень перед дозой, если она ровно на границе окна.
  const troughLevel = levelBefore(duration);

  const steadyStateHours = 5 * tHalf;
  const cmaxCminRatio = troughLevel > 0 ? peakLevel / troughLevel : Number.POSITIVE_INFINITY;

  // Выборка: шаг min(T½/12, duration/200), равномерно с обоими концами, ≤ 400 точек.
  // Около целого число шагов округляем (шум плавающей точки на границе 200):
  // при duration = 5·T½ шаг ровно T½/40, поэтому точки попадают в T½, 2·T½ и 5·T½ без сдвига.
  const step = Math.min(tHalf / 12, duration / 200);
  const rawSteps = duration / step;
  const nearestSteps = Math.round(rawSteps);
  const stepCount = Math.abs(rawSteps - nearestSteps) < 1e-9 ? nearestSteps : Math.ceil(rawSteps);
  const pointCount = Math.min(PLASMA_LIMITS.maxPoints, Math.max(2, stepCount + 1));
  const points: PlasmaPoint[] = [];
  const denom = pointCount - 1;
  for (let i = 0; i < pointCount; i++) {
    const tHours = i === pointCount - 1 ? duration : (duration * i) / denom;
    points.push({ tHours, level: levelAt(tHours) });
  }

  return {
    points,
    peakLevel,
    peakAtHours,
    troughLevel,
    steadyStateHours,
    cmaxCminRatio,
    doses: dosesInWindow,
    note: clamped ? BASE_NOTE + CLAMPED_NOTE : BASE_NOTE,
  };
}

function fmtLevel(value: number): string {
  if (!Number.isFinite(value)) return '∞';
  if (Math.abs(value) >= 100) return String(Math.round(value));
  if (Math.abs(value) >= 10) return value.toFixed(1);
  return value.toFixed(2);
}

function fmtHours(value: number): string {
  if (!Number.isFinite(value)) return '∞';
  return `${roundTo(value, 1)} ч`;
}

/** Короткая сводка таймлайна: пик, спад, равновесие + оговорка «не дозирование». */
export function plasmaSummaryText(timeline: PlasmaTimeline): string {
  const peak = fmtLevel(timeline.peakLevel);
  const trough = fmtLevel(timeline.troughLevel);
  const ratio = Number.isFinite(timeline.cmaxCminRatio) ? fmtLevel(timeline.cmaxCminRatio) : '∞';
  const at = fmtHours(timeline.peakAtHours);
  const steady = fmtHours(timeline.steadyStateHours);
  return (
    `Пик: ${peak} отн. ед. (через ${at}). ` +
    `Спад: ${trough} отн. ед. (пик/спад ${ratio}). ` +
    `Равновесие: ≈ ${steady} (5·T½). ` +
    'Расчёт по формуле полувыведения, не дозирование.'
  );
}

export interface PlasmaHalfLifeSource {
  hours: number;
  source: string;
}

export interface PlasmaSubstance {
  id: string;
  name: string;
  halfLifeHours: number;
  source: string;
}

interface ParsedHalfLife {
  hours: number;
  field: string;
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null;

/**
 * Прочитать T½ из записи с полем pk:
 * - pk.halfLifeHours (часы) — основной формат данных проекта;
 * - pk.halfLifeDays / pk.tHalfDays (сутки) — перевод ×24, если запись задана в днях.
 * Нет поля/не положительное число → null (значение не выдумывается).
 */
function readHalfLife(entry: unknown): ParsedHalfLife | null {
  const rec = asRecord(entry);
  const pk = asRecord(rec?.pk);
  if (!pk) return null;
  if (isPositiveFinite(pk.halfLifeHours)) {
    return { hours: pk.halfLifeHours, field: 'pk.halfLifeHours' };
  }
  if (isPositiveFinite(pk.halfLifeDays)) {
    return { hours: pk.halfLifeDays * 24, field: 'pk.halfLifeDays ×24' };
  }
  if (isPositiveFinite(pk.tHalfDays)) {
    return { hours: pk.tHalfDays * 24, field: 'pk.tHalfDays ×24' };
  }
  return null;
}

function readName(entry: unknown): string | null {
  const rec = asRecord(entry);
  if (typeof rec?.name === 'string' && rec.name.trim()) return rec.name.trim();
  return null;
}

const PHARMA_INDEX = PHARMA_DB as Record<string, unknown>;
const DRUG_INDEX = DRUG_DB as Record<string, unknown>;

/**
 * Период полувыведения вещества из данных проекта.
 * Приоритет: PHARMA_DB (pk.halfLifeHours), затем support-db DRUG_DB (pk.halfLifeHours).
 * id нормализуется через resolvePedAlias (алиасы вроде dianabol → methand).
 * Нет поля → null; ничего не выдумывается.
 */
export function resolveHalfLifeHours(substanceId: string): PlasmaHalfLifeSource | null {
  if (typeof substanceId !== 'string' || !substanceId.trim()) return null;
  const key = resolvePedAlias(substanceId);
  if (!key) return null;

  const pharmaEntry = PHARMA_INDEX[key];
  const fromPharma = readHalfLife(pharmaEntry);
  if (fromPharma) return { hours: fromPharma.hours, source: `PHARMA_DB · ${fromPharma.field}` };

  const drugEntry = DRUG_INDEX[key];
  const fromDrug = readHalfLife(drugEntry);
  if (fromDrug) return { hours: fromDrug.hours, source: `DRUG_DB · ${fromDrug.field}` };

  return null;
}

/**
 * Список веществ проекта, для которых есть T½ в данных (PHARMA_DB, затем DRUG_DB).
 * Сортировка детерминированная: по T½ по возрастанию, затем по id.
 * limit по умолчанию 60; не положительный/NaN → 60; максимум 200.
 */
export function listPlasmaSubstances(limit: number = 60): PlasmaSubstance[] {
  const byId = new Map<string, PlasmaSubstance>();

  for (const [id, entry] of Object.entries(PHARMA_INDEX)) {
    const half = readHalfLife(entry);
    if (!half) continue;
    byId.set(id, {
      id,
      name: readName(entry) ?? id,
      halfLifeHours: half.hours,
      source: `PHARMA_DB · ${half.field}`,
    });
  }

  for (const [id, entry] of Object.entries(DRUG_INDEX)) {
    if (byId.has(id)) continue;
    const half = readHalfLife(entry);
    if (!half) continue;
    byId.set(id, {
      id,
      name: readName(entry) ?? id,
      halfLifeHours: half.hours,
      source: `DRUG_DB · ${half.field}`,
    });
  }

  const sorted = Array.from(byId.values()).sort((a, b) => {
    if (a.halfLifeHours !== b.halfLifeHours) return a.halfLifeHours - b.halfLifeHours;
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });

  const effectiveLimit =
    typeof limit === 'number' && Number.isFinite(limit) && limit > 0 ? Math.min(200, Math.floor(limit)) : 60;
  return sorted.slice(0, effectiveLimit);
}
