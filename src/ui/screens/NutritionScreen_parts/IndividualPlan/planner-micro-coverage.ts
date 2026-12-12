/**
 * planner-micro-coverage.ts — Микронутриентный coverage плана питания.
 *
 * FOOD_DB.micros содержит Ca/Fe/Mg/P/K/Na/Zn/Se/витамины/Omega3 на 100г.
 * Этот модуль суммирует микронутриенты по плану, сравнивает с RDA-таргетами
 * (зависят от пола/веса/фазы курса/тренировочного дня) и выявляет дефициты/избытки.
 *
 * RDA-источники: IOM DRI (мужчина 19-50 по умолчанию), скорректировано для
 * бодибилдера (повышенный Mg/Zn при нагрузке, управление Fe на AAS-курсе).
 */

import { getMicroFromFood, getReportMicroFromFood } from './planner-micro-reader';

export interface FoodLike {
  id: string;
  amount: number;
}
export interface FoodDbLike {
  id: string;
  micros?: Record<string, number>;
  electrolytes_100g?: Record<string, number>;
  vitamins_100g?: Record<string, number>;
  trace_elements_100g?: Record<string, number>;
  macro_100g?: Record<string, number>;
}

export type Sex = 'male' | 'female';
export type CyclePhase = 'course' | 'pct' | 'cutting' | 'bridge' | 'recovery' | 'maintenance' | undefined;

export interface MicroTarget {
  nutrient: string;
  target: number;
  unit: string;
}
export interface MicroCoverageEntry {
  nutrient: string;
  actual: number;
  target: number;
  pct: number;
  unit: string;
  status: 'deficit' | 'low' | 'ok' | 'high' | 'unknown';
  /** false = в базе нет данных по нутриенту (не «ноль»): UI обязан писать «нет данных». */
  known?: boolean;
}
export interface MicroCoverageResult {
  totals: Record<string, number>;
  coverage: MicroCoverageEntry[];
  deficits: string[]; // человеко-читаемые warnings для plan notes
  surpluses: string[];
  /** ID продуктов-источников для самого дефицитного нутриента (для prefer-логики следующего дня). */
  topDeficitNutrient: string | null;
  /** Доля нутриентов RDA, по которым в рационе есть данные в базе (0..1). */
  knownRatio?: number;
}

// Канонические RDA (мужчина 19-50, бодибилдер). Размерность — единицы micros в FOOD_DB.
export const RDA_BASE: Record<string, { male: number; female: number; unit: string; label: string }> = {
  Ca: { male: 1000, female: 1000, unit: 'мг', label: 'Кальций' },
  Fe: { male: 8, female: 18, unit: 'мг', label: 'Железо' },
  Mg: { male: 420, female: 320, unit: 'мг', label: 'Магний' },
  Zn: { male: 11, female: 8, unit: 'мг', label: 'Цинк' },
  Se: { male: 55, female: 55, unit: 'мкг', label: 'Селен' },
  K: { male: 3500, female: 3500, unit: 'мг', label: 'Калий' },
  Na: { male: 2300, female: 2300, unit: 'мг', label: 'Натрий' },
  VitC: { male: 90, female: 75, unit: 'мг', label: 'Витамин C' },
  VitD: { male: 15, female: 15, unit: 'мкг', label: 'Витамин D' },
  VitB12: { male: 2.4, female: 2.4, unit: 'мкг', label: 'B12' },
  VitB6: { male: 1.7, female: 1.5, unit: 'мг', label: 'B6' },
  VitB9: { male: 400, female: 400, unit: 'мкг', label: 'Фолат' },
  VitA: { male: 900, female: 700, unit: 'мкг', label: 'Витамин A' },
  VitE: { male: 15, female: 15, unit: 'мг', label: 'Витамин E' },
  VitK: { male: 120, female: 90, unit: 'мкг', label: 'Витамин K' },
  Omega3: { male: 1600, female: 1100, unit: 'мг', label: 'Омега-3' },
};

/** Дополнительные нутриенты (включаются при наличии в рационе или `opts.includeExtended`). */
export const EXTENDED_RDA_BASE: Record<string, { male: number; female: number; unit: string; label: string }> = {
  Cu: { male: 0.9, female: 0.9, unit: 'мг', label: 'Медь' },
  Iodine: { male: 150, female: 150, unit: 'мкг', label: 'Йод' },
  Choline: { male: 550, female: 425, unit: 'мг', label: 'Холин' },
};

// Пороги покрытия: <70% = deficit (warning), 70-90% = low, 90-150% = ok, >upperLimit = high.
const DEFICIT_PCT = 70;
const LOW_PCT = 90;
// Верхние пределы (только для нутриентов с риском избытка).
// Расширено: VitC (UL 2000мг), Ca (UL 2500мг), Mg (UL 350мг из добавок), Omega3 (6000мг).
const UPPER_LIMIT: Record<string, number> = {
  Na: 5000, // мг — гипертензия
  Se: 400, // мкг — токсичность
  Fe: 45, // мг — overload (особенно на AAS-курсе)
  VitA: 3000, // мкг — гипервитаминоз
  VitD: 100, // мкг
  Zn: 40, // мг
  Cu: 10, // мг — IOM UL
  Iodine: 1100, // мкг — IOM UL
  Choline: 3500, // мг — IOM UL
  VitC: 2000, // мг — IOM UL
  Ca: 2500, // мг — IOM UL
  Mg: 350, // мг из добавок (IOM UL)
  Omega3: 6000, // мг EPA+DHA — FDA/EFSA
};

/**
 * Таргеты с поправкой на фазу курса/тренировочный день, возраст и жизненный этап.
 * - course/AAS: Fe снижен (гематокрит), Mg/Zn повышены (андрогенная нагрузка).
 * - cutting: Na нижний порог снижен (потовые потери), K важнее.
 * - тренировочный день: Na таргет выше (потовые потери).
 */
export function getMicroTargets(
  sex: Sex,
  weightKg: number,
  phase: CyclePhase,
  isTrainingDay: boolean,
  opts?: { lifeStage?: string; age?: number; includeExtended?: boolean },
): MicroTarget[] {
  const s = sex || 'male';
  const stage = opts?.lifeStage || 'none';
  const age = Number(opts?.age) || 30;
  const entries = opts?.includeExtended
    ? { ...RDA_BASE, ...EXTENDED_RDA_BASE }
    : RDA_BASE;
  return Object.entries(entries).map(([nutrient, v]) => {
    let target = s === 'male' ? v.male : v.female;
    if (s === 'female') {
      if (stage === 'pregnancy') {
        if (nutrient === 'Fe') target = 27;
        else if (nutrient === 'VitB9') target = 600;
        else if (nutrient === 'Iodine') target = 220;
        else if (nutrient === 'Choline') target = 450;
      } else if (stage === 'lactation') {
        if (nutrient === 'Fe') target = 9;
        else if (nutrient === 'VitB9') target = 500;
        else if (nutrient === 'Iodine') target = 290;
        else if (nutrient === 'Choline') target = 550;
        else if (nutrient === 'VitA') target = 1300;
      } else if (stage === 'menopause' || age >= 51) {
        if (nutrient === 'Fe') target = 8;
        else if (nutrient === 'Ca') target = 1200;
      }
    } else if (age >= 71 && nutrient === 'Ca') {
      target = 1200;
    }
    if (age >= 71 && nutrient === 'VitD') target = 20;

    // Поправки по фазе
    if (nutrient === 'Fe' && (phase === 'course' || phase === 'recovery')) {
      target = s === 'male' ? 6 : 12; // ниже на AAS (гематокрит)
    }
    if (nutrient === 'Mg' && (phase === 'course' || phase === 'recovery' || isTrainingDay)) {
      target = Math.round(target * 1.15); // мышечная/андрогенная нагрузка
    }
    if (nutrient === 'Zn' && (phase === 'course' || phase === 'recovery')) {
      target = Math.round(target * 1.25); // андрогенная поддержка
    }
    // Натрий: тренировочный день — выше (потеря с потом ~1г/ч тренинга)
    if (nutrient === 'Na') {
      if (isTrainingDay) target = Math.max(target, 3000 + Math.round(weightKg * 5));
    }
    if (nutrient === 'K') {
      target = Math.max(target, 3500 + (isTrainingDay ? 500 : 0));
    }
    // Омега-3: на курсе выше (противовоспалительное)
    if (nutrient === 'Omega3' && (phase === 'course' || phase === 'pct')) {
      target = Math.round(target * 1.3);
    }
    const roundedTarget = target < 10 ? Math.round(target * 10) / 10 : Math.round(target);
    return { nutrient, target: roundedTarget, unit: v.unit };
  });
}

/**
 * Единицы микро — канон в `planner-micro-reader.getMicroFromFood` (там же г→мг для Omega3
 * и IU→мкг для VitD). Здесь нормализации НЕТ: раньше стояла повторная «v < 100 → v*1000»,
 * и она применялась к уже нормализованным миллиграммам, то есть к продуктам с малым
 * содержанием ω-3 (брокколи 50 мг/100, индейка 40 мг/100, рис 10 мг/100) — они
 * превращались в 50 000 / 40 000 / 10 000 мг. Итог: на любом дне с овощами отчёт печатал
 * «⚠ Омега-3: 94 730 мг > верхнего предела 6 000 мг — избыток» при фактических 1 124 мг
 * (56% RDA), то есть скрывал реальный дефицит и советовал убрать рыбу.
 */
function normalizeMicroValue(_key: string, value: number): number {
  return value;
}

/** Суммировать микронутриенты по всем items плана. Единый читатель — planner-micro-reader
 *  (раньше читал только food.micros и «не видел» v2-контейнеры: отчёт покрытия расходился
 *  снотами движка на одном дне). */
export function sumMicros(
  items: FoodLike[],
  foodDb: FoodDbLike[],
  reader: (food: any, key: string) => number = getMicroFromFood,
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const it of items) {
    const food = foodDb.find((f) => f.id === it.id);
    if (!food) continue;
    const r = (it.amount || 0) / 100;
    const keys = new Set<string>([
      ...Object.keys(food.micros || {}),
      ...Object.keys(food.electrolytes_100g || {}),
      ...Object.keys(food.vitamins_100g || {}),
      ...Object.keys(food.trace_elements_100g || {}),
      ...Object.keys(food.macro_100g || {}),
      ...Object.keys(RDA_BASE),
    ]);
    for (const k of keys) {
      const nv = normalizeMicroValue(k, reader(food as any, k));
      if (nv) totals[k] = (totals[k] || 0) + nv * r;
    }
  }
  for (const k of Object.keys(totals)) totals[k] = Math.round(totals[k] * 10) / 10;
  return totals;
}

/**
 * FIX button-audit (#1): ОТЧЁТНЫЙ сумматор дня — тот же цикл, но A/E/K читаются полным
 * читателем (`getReportMicroFromFood`: micros + vitamins_100g). Движковые стадии подбора
 * продолжают звать `sumMicros` с каноническим читателем, поэтому состав дня не меняется,
 * а карточка покрытия больше не пишет ложный «0 %» по витаминам, которые в базе есть.
 */
export function sumMicrosForReport(items: FoodLike[], foodDb: FoodDbLike[]): Record<string, number> {
  return sumMicros(items, foodDb, getReportMicroFromFood);
}

const NUTRIENT_LABEL: Record<string, string> = Object.fromEntries(
  Object.entries({ ...RDA_BASE, ...EXTENDED_RDA_BASE }).map(([k, v]) => [k, v.label]),
);

/**
 * Анализ покрытия: сравнивает totals с таргетами, формирует warnings.
 */
export function analyzeMicroCoverage(
  microTotals: Record<string, number>,
  sex: Sex,
  weightKg: number,
  phase: CyclePhase,
  isTrainingDay: boolean,
  calciumTargetOverride?: number,
  sodiumTargetOverride?: number,
  opts?: { lifeStage?: string; age?: number; includeExtended?: boolean },
): MicroCoverageResult {
  const allTargets = getMicroTargets(sex, weightKg, phase, isTrainingDay, {
    ...opts,
    includeExtended: true,
  });
  const targets = allTargets.filter(
    (t) =>
      !(t.nutrient in EXTENDED_RDA_BASE) ||
      Boolean(opts?.includeExtended) ||
      Object.prototype.hasOwnProperty.call(microTotals, t.nutrient),
  );
  const coverage: MicroCoverageEntry[] = [];
  const deficits: string[] = [];
  const surpluses: string[] = [];
  let knownCount = 0;

  for (const t of targets) {
    if (t.nutrient === 'Ca' && calciumTargetOverride !== undefined) t.target = calciumTargetOverride;
    if (t.nutrient === 'Na' && sodiumTargetOverride !== undefined) t.target = sodiumTargetOverride;
    const known = Object.prototype.hasOwnProperty.call(microTotals, t.nutrient);
    if (known) knownCount++;
    const actual = known ? microTotals[t.nutrient] || 0 : 0;
    const pct = known ? Math.round((actual / Math.max(0.1, t.target)) * 100) : 0;
    const upper = UPPER_LIMIT[t.nutrient];
    let status: MicroCoverageEntry['status'] = 'ok';
    // §3F-честность: Mg-«предел» 350 мг — UL IOM для ДОБАВОК, не для еды; на еде он
    // флагался «избытком» на каждом дне (526–1690 мг из рациона) — не применяем.
    const _supplementOnlyUL = t.nutrient === 'Mg';
    if (!known) status = 'unknown';
    else if (pct < DEFICIT_PCT) status = 'deficit';
    else if (pct < LOW_PCT) status = 'low';
    else if (upper !== undefined && !_supplementOnlyUL && actual > upper) status = 'high';
    const fmtActual = t.target < 10 ? Math.round(actual * 10) / 10 : Math.round(actual);
    coverage.push({
      nutrient: t.nutrient,
      actual: fmtActual,
      target: t.target,
      pct,
      unit: t.unit,
      status,
      known,
    });

    const label = NUTRIENT_LABEL[t.nutrient] || t.nutrient;
    if (known && status === 'deficit') {
      const gap = t.target < 10 ? Math.round((t.target - actual) * 10) / 10 : Math.round(t.target - actual);
      deficits.push(
        `⚠ ${label}: ${fmtActual}${t.unit} / ${t.target}${t.unit} (${pct}%) — дефицит −${gap}${t.unit}`,
      );
    } else if (known && status === 'high') {
      surpluses.push(`⚠ ${label}: ${fmtActual}${t.unit} > верхнего предела ${upper}${t.unit} — избыток`);
    }
  }

  // Самый дефицитный нутриент (для prefer-логики следующего дня)
  let topDeficitNutrient: string | null = null;
  let worstPct = 100;
  for (const c of coverage) {
    if (c.status === 'deficit' && c.pct < worstPct) {
      worstPct = c.pct;
      topDeficitNutrient = c.nutrient;
    }
  }

  const knownRatio = Math.round((knownCount / Math.max(1, targets.length)) * 100) / 100;
  return { totals: microTotals, coverage, deficits, surpluses, topDeficitNutrient, knownRatio };
}

// P2-fix: NUTRIENT_SOURCES удалён как мёртвый — prefer-пулы живут в planner-micro-pools
// (MICRO_SOURCE_POOLS + microDeficitToPreferIds), а эта карта никем не читалась
// (комментарий «используется движком» был неверным).

/**
 * §8.35 (QG37): нутриенты, дефицит которых закрывается ДОБАВКОЙ, а не едой.
 *
 * Витамин D физиологически не закрывается едой ежедневно: 100 г лосося — 67% нормы,
 * сардины дают 5 мкг/100 г, а плану нужен адрес каждый день. Движок ставит ноту
 * «Витамин D3 2000 IU/день» на КАЖДЫЙ день (стек добавок), поэтому при оценке
 * качества дня дефицит D не считается «дырой»: у него есть адрес. Витрина покрытия
 * при этом остаётся честной — там по-прежнему видно пищевое значение (и это правильно:
 * человек должен видеть, сколько D пришло из тарелки, а не из капсулы).
 *
 * Список намеренно короткий и явный: добавить сюда нутриент можно только решением
 * владельца (как с QG18), иначе это тихое «повышение оценки».
 */
export const SUPPLEMENT_ADDRESSED: ReadonlySet<string> = new Set(['VitD']);

/** «Дыра» дня для оси `micro`: ниже 70% И нет адреса-добавки. */
export function lowCountForScore(coverage: Array<{ nutrient: string; pct: number }> | undefined): number {
  if (!Array.isArray(coverage)) return 0;
  return coverage.filter((c) => (c.pct || 0) < 70 && !SUPPLEMENT_ADDRESSED.has(String(c.nutrient))).length;
}
