/**
 * risk-course-drug.ts — единая классификация препаратов курса для
 * механизм-ориентированной модели риска (TZ spec).
 *
 * Раньше `LabsScreen` собирал TZ-вход по первому препарату курса и суммарной
 * дозе всех препаратов, а вклад остальных терялся. Теперь и «Риски», и «Анализы»
 * передают в `calculateTzSpecRisk` полный список `drugs` в одном формате,
 * а поддержку/модификаторы профиля читают одним способом.
 */
import { DRUG_CLASSES, type DrugInput, type TzSpecInput } from './risk-engine-tz-spec';
import { DRUG_DB } from '../data/support-db';
import { resolvePedAlias } from '../data/ped-alias-map';
import type { CourseEntry } from '../core/types';

export type CourseDrugClass = 'aas' | 'gh' | 'insulin' | 'thermo' | 'thyroid' | 'glp1' | 'sarm' | 'pct';

/** Класс/форма/канон препарата по id из склада (DRUG_DB) — единый резолвер для UI и модели. */
export function classifyCourseDrug(substanceId: string): {
  drugClass: CourseDrugClass;
  form: 'inject' | 'oral';
  canon: string;
} {
  const id = (substanceId || '').toLowerCase();
  const canon = resolvePedAlias(id) || id;
  const entry = (DRUG_DB as any)?.[canon] || (DRUG_DB as any)?.[id];
  const rawClass = typeof entry?.class === 'string' ? entry.class : '';
  const drugClass = (rawClass in DRUG_CLASSES ? rawClass : 'aas') as CourseDrugClass;
  const form = entry?.form === 'oral' ? 'oral' : 'inject';
  return { drugClass, form: form as 'inject' | 'oral', canon: canon || 'unknown' };
}

/** Старт окна: undefined остаётся undefined (движок трактует его как неделю 1). */
function mergeStart(a?: number, b?: number): number | undefined {
  if (a == null) return b;
  if (b == null) return a;
  return Math.min(a, b);
}

/**
 * Конец окна: undefined означает «до конца курса» (движок берёт duration),
 * поэтому при слиянии он поглощает явный конец — так же, как max().
 */
function mergeEnd(a?: number, b?: number): number | undefined {
  if (a == null || b == null) return undefined;
  return Math.max(a, b);
}

/**
 * Препараты курса → `DrugInput[]` для `calculateTzSpecRisk` / таймлайна.
 * Нулевые и нечисловые дозы пропускаются (не подменяются «средними»).
 *
 * Разбитый курс (`test_enan 1–8` + `test_enan 9–16`) или дубли строк одного
 * вещества склеиваются в одну запись: движок суммирует вклад каждого элемента
 * `drugs` и считает `combinations = drugs.length`, поэтому две строки одного
 * препарата задваивали риск и завышали комбинационный множитель. Окно
 * расширяется до [min start; max end], доза — максимальная из строк (не
 * занижаем риск), класс/форма — из канона DRUG_DB. Так же дедуплицирует
 * калькулятор (`buildTzInput`).
 */
export function courseToTzDrugs(course: readonly CourseEntry[] | null | undefined): DrugInput[] {
  if (!course || course.length === 0) return [];
  const byName = new Map<string, DrugInput>();
  for (const c of course) {
    const dose = Number(c?.doseValue);
    if (!Number.isFinite(dose) || dose <= 0) continue;
    const m = classifyCourseDrug(c.substanceId || '');
    const prev = byName.get(m.canon);
    if (!prev) {
      byName.set(m.canon, {
        drugClass: m.drugClass as DrugInput['drugClass'],
        drugName: m.canon,
        dose,
        form: m.form,
        startWeek: c.startWeek,
        endWeek: c.endWeek,
      });
      continue;
    }
    prev.dose = Math.max(prev.dose, dose);
    prev.startWeek = mergeStart(prev.startWeek, c.startWeek);
    prev.endWeek = mergeEnd(prev.endWeek, c.endWeek);
  }
  return [...byName.values()];
}

/**
 * Поддержка из `localStorage.he_support_risk`: вещества + процедуры
 * (кровопускание/эритроцитаферез), в нижнем регистре — как в калькуляторе
 * поддержки и вкладке «Риски». Пустой/битый JSON → [].
 */
export function readSupportIds(raw?: string | null): string[] {
  let text = raw;
  if (text === undefined) {
    try {
      if (typeof localStorage === 'undefined') return [];
      text = localStorage.getItem('he_support_risk');
    } catch {
      return [];
    }
  }
  if (!text) return [];
  try {
    const sr = JSON.parse(text);
    if (!sr || typeof sr !== 'object') return [];
    const list = (v: unknown): string[] => (Array.isArray(v) ? v.map((id) => String(id).toLowerCase()) : []);
    return [...list((sr as any).subs), ...list((sr as any).procedures)];
  } catch {
    return [];
  }
}

export interface TzProfileModifiers {
  training?: TzSpecInput['training'];
  nutrition?: TzSpecInput['nutrition'];
  genetics?: TzSpecInput['genetics'];
}

/**
 * Модификаторы профиля (тренировки/питание/генетика) для TZ-входа — тот же
 * расчёт, что в «Рисках» и калькуляторе; без профиля поля не задаются.
 */
export function courseProfileModifiers(prof: any): TzProfileModifiers {
  const training = prof?.lifestyle
    ? {
        hasHIIT: (prof.lifestyle.workoutsPerWeek || 3) >= 4,
        weeklyMinutes: (prof.lifestyle.workoutsPerWeek || 3) * (prof.lifestyle.avgWorkoutMinutes || 60),
        volumeTonnes: 8000,
        lissMinutesPerWeek: 60,
      }
    : undefined;
  const nutrition = prof?.nutrition
    ? {
        proteinPerKg: prof.nutrition.proteinGPerKg || 1.8,
        fiberG: prof.nutrition.fiberG || 25,
        omega3G: prof.nutrition.omega3 ? 1.5 : 0.5,
        sodiumG: (prof.nutrition.sodiumMg || 3000) / 1000,
        potassiumG: (prof.nutrition.potassiumMg || 3000) / 1000,
        waterL: prof.nutrition.waterL || 2,
        calories: prof.nutrition.calories || 2500,
      }
    : undefined;
  return { training, nutrition, genetics: prof?.genetics };
}
