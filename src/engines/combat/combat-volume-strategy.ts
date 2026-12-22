/**
 * combat-volume-strategy.ts — объёмные цели, недельное масштабирование бюджета,
 * типы делода и пресеты прогрессии для единоборств (C-P1-4, C-P2-1).
 *
 * ВАЖНО: всё здесь — ПЛАНИРОВОЧНЫЕ ПРАВИЛА движка, а не медицинские нормы и не
 * предписания. Ориентиры объёма (MEV/MAV/MRV) берутся из `combat-volume.ts`
 * (уже существующий канон движка); персональная калибровка — только личный
 * ввод пользователя с проверкой конечности и порядка mev<=mav<=mrv. Калибровка
 * меняет ТОЛЬКО суммарный недельный бюджет (`volumeGoalBase`); групповые проверки
 * MEV/MRV в финализаторе (шея/хват/кор/плио) остаются по базовым ориентирам уровня.
 */
import { COMBAT_LANDMARKS, type Landmarks } from './combat-volume';
import type {
  CombatDeloadType,
  CombatMevCalibration,
  CombatProgressionStrategy,
  CombatVolumeGoal,
  CombatVolumeRamp,
  CombatVolumeWave,
} from './combat.types';

/** Буфер ядра/ротации поверх суммы ориентиров (тот же +4, что был в билдере). */
export const CORE_BUFFER_SETS = 4;

/**
 * Технический предел значений калибровки (сеты/нед на группу) — гард против
 * мусорных/экстремальных чисел в localStorage/входе, НЕ медицинская норма.
 */
export const COMBAT_MEV_CALIBRATION_MAX_SETS = 40;

/**
 * Конечное неотрицательное целое значение калибровки, кламп [0, 40]
 * (технический гард, не норма); мусор/отрицательное/NaN → null.
 */
export function calibrationSetValue(v: unknown): number | null {
  if (v == null || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(COMBAT_MEV_CALIBRATION_MAX_SETS, Math.max(0, Math.round(n)));
}

/** Валидная запись калибровки: значения клампятся в [0, 40], порядок mev<=mav<=mrv обязателен. */
export function validCalibrationEntry(
  entry: { mev?: unknown; mav?: unknown; mrv?: unknown } | null | undefined,
): { mev: number; mav: number; mrv: number } | null {
  if (!entry || typeof entry !== 'object') return null;
  const mev = calibrationSetValue(entry.mev);
  const mav = calibrationSetValue(entry.mav);
  const mrv = calibrationSetValue(entry.mrv);
  if (mev == null || mav == null || mrv == null) return null;
  if (!(mev <= mav && mav <= mrv)) return null;
  return { mev, mav, mrv };
}

function landmarksFor(level: string): Record<string, Landmarks> {
  const lm = (COMBAT_LANDMARKS as any)?.[level] || (COMBAT_LANDMARKS as any)?.intermediate;
  return (lm || {}) as Record<string, Landmarks>;
}

/** Валидные (применяемые) группы калибровки в рамках известных ориентиров уровня. */
export function validCalibrationGroups(level: string, calibration?: CombatMevCalibration | null): string[] {
  if (!calibration || typeof calibration !== 'object' || Array.isArray(calibration)) return [];
  const base = landmarksFor(level);
  const out: string[] = [];
  for (const group of Object.keys(base)) {
    if (validCalibrationEntry((calibration as any)[group])) out.push(group);
  }
  return out;
}

/**
 * Канонические санированные записи калибровки: только группы ориентиров уровня,
 * значения кламплены в [0, 40] и упорядочены. Пустой объект — валидных групп нет.
 */
export function validCalibrationEntries(
  level: string,
  calibration?: CombatMevCalibration | null,
): Record<string, { mev: number; mav: number; mrv: number }> {
  const out: Record<string, { mev: number; mav: number; mrv: number }> = {};
  if (!calibration || typeof calibration !== 'object' || Array.isArray(calibration)) return out;
  const base = landmarksFor(level);
  for (const group of Object.keys(base)) {
    const entry = validCalibrationEntry((calibration as any)[group]);
    if (entry) out[group] = entry;
  }
  return out;
}

/**
 * База недельного бюджета сетов по цели объёма (mev/mav/mrv) + 4 буфера ядра.
 * Для каждой группы уровня: валидная персональная калибровка важнее ориентира
 * `COMBAT_LANDMARKS[level]`; невалидная запись игнорируется (берётся ориентир).
 * Калибровка влияет только на эту сумму недельного бюджета — групповые проверки
 * MEV/MRV в финализаторе (шея/хват/кор/плио) по-прежнему используют базовые
 * ориентиры уровня из `COMBAT_LANDMARKS`.
 * Вызывать только когда volumeGoal или непустая калибровка заданы.
 */
export function volumeGoalBase(
  level: string,
  volumeGoal: CombatVolumeGoal | string | null | undefined = 'mav',
  calibration?: CombatMevCalibration | null,
): number {
  const base = landmarksFor(level);
  const metric: keyof Landmarks = volumeGoal === 'mev' || volumeGoal === 'mrv' ? volumeGoal : 'mav';
  let sum = 0;
  for (const [group, landmark] of Object.entries(base)) {
    const cal = validCalibrationEntry(calibration?.[group]);
    const chosen = cal || landmark;
    const value = Number(chosen?.[metric]);
    if (Number.isFinite(value) && value > 0) sum += value;
  }
  return sum + CORE_BUFFER_SETS;
}

/**
 * Множитель недельного бюджета [0.8, 1] от рампы/волны (планировочное правило).
 *  - off/off → 1; делод/тапер/реализация → 1 (там своя кривая среза);
 *  - linear: 0.85 → 1.0 линейно от недели 1 к последней;
 *  - step: первая половина плана 0.88, вторая 1.0;
 *  - weekly: нечётные недели 0.9, чётные 1.0;
 *  - biweekly: двухнедельные блоки — недели 1–2 блока 0.9, недели 3–4 — 1.0, далее чередование блоков;
 *  - рампа × волна, кламп [0.8, 1].
 */
export function weekVolumeScale(
  week: number,
  weeks: number,
  phase: string | null | undefined,
  deload: boolean,
  taper: boolean,
  ramp?: CombatVolumeRamp | null,
  wave?: CombatVolumeWave | null,
): number {
  const r = ramp || 'off';
  const v = wave || 'off';
  if (r === 'off' && v === 'off') return 1;
  if (deload || taper || phase === 'deload' || phase === 'taper' || phase === 'realization') return 1;
  const w = Math.max(1, Math.round(Number(week) || 1));
  const total = Math.max(1, Math.round(Number(weeks) || 1));
  let rampMult = 1;
  if (r === 'linear') rampMult = 0.85 + 0.15 * ((w - 1) / Math.max(1, total - 1));
  else if (r === 'step') rampMult = w <= Math.ceil(total / 2) ? 0.88 : 1;
  let waveMult = 1;
  if (v === 'weekly') waveMult = w % 2 === 1 ? 0.9 : 1;
  else if (v === 'biweekly') {
    const block = Math.floor((w - 1) / 2);
    waveMult = block % 2 === 0 ? 0.9 : 1;
  }
  return Math.max(0.8, Math.min(1, rampMult * waveMult));
}

/** Недельный бюджет после применения множителя (округление до целого сета). */
export function effectiveWeekBudget(weeklyBudget: number, scale: number): number {
  const base = Number(weeklyBudget);
  if (!Number.isFinite(base)) return 0;
  const s = Number.isFinite(scale) ? scale : 1;
  return Math.round(base * s);
}

export interface CombatDeloadRule {
  setsMult: number;
  rirFloor: number | null;
  weightMult: number;
  note: string;
}

/** Пресеты типа разгрузочной недели — планировочные правила, не медицинские нормы. */
export const DELOAD_TYPE_RULES: Record<CombatDeloadType, CombatDeloadRule> = {
  standard: {
    setsMult: 1,
    rirFloor: null,
    weightMult: 1,
    note: 'Стандартный делод: объём и вес как в базовой сборке (текущее поведение).',
  },
  pump: {
    setsMult: 0.7,
    rirFloor: 3,
    weightMult: 0.85,
    note: 'Памп-делод (планировочный пресет): сеты ×0.7, вес ×0.85, RIR ≥3 — кровоток/техника без тяжёлой нагрузки.',
  },
  neural: {
    setsMult: 0.55,
    rirFloor: 3,
    weightMult: 0.95,
    note: 'Нейральный делод (планировочный пресет): сеты ×0.55, вес ×0.95, RIR ≥3 — разгрузка без потери интенсивности.',
  },
  full_rest: {
    setsMult: 0.35,
    rirFloor: 4,
    weightMult: 0.6,
    note: 'Полный отдых (планировочный пресет): сеты ×0.35, вес ×0.6, RIR ≥4 — восстановительная неделя; минимум структуры сохраняется (не ноль).',
  },
  mini: {
    setsMult: 0.8,
    rirFloor: 3,
    weightMult: 0.9,
    note: 'Мини-делод (планировочный пресет): сеты ×0.8, вес ×0.9, RIR ≥3 — короткая разгрузка.',
  },
};

export function deloadTypeRules(type?: CombatDeloadType | string | null): CombatDeloadRule {
  return (DELOAD_TYPE_RULES as any)[String(type || 'standard')] || DELOAD_TYPE_RULES.standard;
}

export interface CombatProgressionRule {
  id: CombatProgressionStrategy;
  label: string;
  /** Календарная надбавка +2%/2нед (текущее поведение standard). */
  timeBasedBump: boolean;
  /** Дневниковый факт (верх диапазона при RIR<=2) разрешён. */
  diaryFact: boolean;
  note: string;
}

/**
 * Пресеты прогрессии веса — планировочные правила движка, не медицинские нормы.
 *  - standard: текущее поведение (+2%/2нед по календарю, факт дневника заменяет шаг);
 *  - double: без календарной надбавки — только факт дневника;
 *  - wave: чётные рабочие недели +1 шаг над базой, нечётные — база;
 *  - block: вес постоянен внутри фазового блока, +1 шаг на переходе фазы.
 */
export const PROGRESSION_STRATEGY_RULES: Record<CombatProgressionStrategy, CombatProgressionRule> = {
  standard: {
    id: 'standard',
    label: 'Стандарт',
    timeBasedBump: true,
    diaryFact: true,
    note: 'Стандарт: календарная надбавка +2%/2 нед (шаг со 3-й недели, кап +6%) в рабочих неделях; факт дневника (верх диапазона при RIR ≤2) заменяет шаг; делод/тапер/весогонка — без надбавки.',
  },
  double: {
    id: 'double',
    label: 'Двойная прогрессия',
    timeBasedBump: false,
    diaryFact: true,
    note: 'Двойная прогрессия (планировочный пресет): календарная надбавка +2%/2 нед не применяется; вес растёт только по факту дневника (верх диапазона при RIR ≤2), иначе держится базовым.',
  },
  wave: {
    id: 'wave',
    label: 'Волна',
    timeBasedBump: false,
    diaryFact: true,
    note: 'Волна (планировочный пресет): нечётные рабочие недели — базовый вес, чётные — один шаг +2% от базы (без накопления); делод/тапер/весогонка — базовый вес.',
  },
  block: {
    id: 'block',
    label: 'Блок',
    timeBasedBump: false,
    diaryFact: true,
    note: 'Блок (планировочный пресет): вес постоянен внутри фазового блока, +1 шаг +2% на переходе фазы (кап +6%); делод/тапер/весогонка — базовый вес.',
  },
};

export function progressionStrategyRule(strategy?: CombatProgressionStrategy | string | null): CombatProgressionRule {
  return (PROGRESSION_STRATEGY_RULES as any)[String(strategy || 'standard')] || PROGRESSION_STRATEGY_RULES.standard;
}
