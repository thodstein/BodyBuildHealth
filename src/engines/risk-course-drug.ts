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
import { weeklyDose } from './pharma-frequency';
import { courseSignature } from './tz-snapshot';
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

const WEEKLY_TZ_CLASSES = new Set(['aas', 'glp1']);

/**
 * Каноническая доза строки курса для TZ-модели (`getDoseFactor`):
 * AAS/GLP-1 ждут мг/нед, GH/инсулин/термо/тиреоид/SARM/ПКТ — суточную дозу
 * (МЕ/сут, мкг/сут, мг/сут). Строка без `doseUnit` и `frequency`
 * (легаси-снапшоты/фикстуры) уже задана в единицах класса — возвращается
 * сырая `doseValue`; иначе недельная `weeklyDose` (fallback raw, если
 * единица/частота дали 0), а не-AAS/GLP-1 делятся на 7.
 */
export function courseEntryTzDose(
  doseValue: number | string | null | undefined,
  doseUnit: string | null | undefined,
  frequency: number | string | null | undefined,
  drugClass: string,
): number {
  const raw = Number(doseValue);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  const hasUnit = typeof doseUnit === 'string' && doseUnit.trim() !== '';
  const hasFreq =
    frequency !== undefined &&
    frequency !== null &&
    String(frequency).trim() !== '' &&
    !(typeof frequency === 'number' && frequency <= 0);
  if (!hasUnit && !hasFreq) return raw;
  const weeklyRaw = weeklyDose(raw, doseUnit ?? undefined, frequency ?? undefined);
  const weekly = Number.isFinite(weeklyRaw) && weeklyRaw > 0 ? weeklyRaw : raw;
  const cls = String(drugClass || '').toLowerCase();
  return WEEKLY_TZ_CLASSES.has(cls) ? weekly : weekly / 7;
}

/**
 * Подпись снапшота по фактическому списку смоделированных препаратов
 * (`courseToTzDrugs` / `buildTzInput(...).drugs`): канонический id + доза.
 * Тот же формат, что `courseSignature`, чтобы «Риски» и калькулятор
 * подписывали снапшот одной формулой; пустой список → ''.
 */
export function tzDrugListSignature(
  drugs: ReadonlyArray<{ drugName?: string; dose?: number }> | null | undefined,
): string {
  return courseSignature((drugs || []).map((d) => ({ id: d?.drugName || '', dose: Number(d?.dose) || 0 })));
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
 * Нулевые и нечисловые дозы пропускаются (не подменяются «средними»);
 * доза приводится к единицам класса (`courseEntryTzDose`), а не сырым
 * `doseValue`.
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
    const rawDose = Number(c?.doseValue);
    if (!Number.isFinite(rawDose) || rawDose <= 0) continue;
    const m = classifyCourseDrug(c.substanceId || '');
    const dose = courseEntryTzDose(rawDose, c.doseUnit, c.frequency, m.drugClass);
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

function finiteNum(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Генотипы профиля (`settings.health.genetics`: COMT `Met/Met`, MTHFR `TT`,
 * AGTR1 `CC`, NOS3 `TT`, ESR1 `PvuII+`) → ключи механизм-модели TZ.
 * Ступени взяты из канона репозитория (`GENETIC_MULTIPLIERS` / `GENETIC_TABLE`):
 * берём только генотип верхней ступени, чтобы не завышать риск гетерозиготами.
 * SRD5A2 не мапим: V7 и TZ трактуют его активность в разные стороны — без
 * однозначного канона вклад не подставляем.
 */
export function profileGeneticsToTz(prof: any): TzSpecInput['genetics'] {
  const src = prof?.health?.genetics ?? prof?.genetics;
  if (!src || typeof src !== 'object') return undefined;
  const out: NonNullable<TzSpecInput['genetics']> = {};
  const comt = src.COMT ?? src.comt;
  if (comt === 'Met/Met' || comt === 'slow') out.comt = 'slow';
  const mthfr = src.MTHFR ?? src.mthfr;
  if (mthfr === 'TT' || mthfr === 'c677t') out.mthfr = 'c677t';
  const agtr1 = src.AGTR1 ?? src.agtr1;
  if (agtr1 === 'CC' || agtr1 === 'high') out.agtr1 = 'high';
  const nos3 = src.NOS3 ?? src.nos3;
  if (nos3 === 'TT' || nos3 === 'low') out.nos3 = 'low';
  const esr1 = src.ESR1 ?? src.esr1;
  if (esr1 === 'PvuII+' || esr1 === 'high') out.esr1 = 'high';
  const cyp19a1 = src.CYP19A1 ?? src.cyp19a1;
  if (cyp19a1 === 'high') out.cyp19a1 = 'high';
  const srd5a2 = src.SRD5A2 ?? src.srd5a2;
  if (srd5a2 === 'hypersensitive') out.srd5a2 = 'hypersensitive';
  const ar = src.AR ?? src.ar;
  if (ar === 'high') out.ar = 'high';
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Модификаторы профиля (тренировки/питание/генетика) для TZ-входа — из
 * канонической схемы `UnifiedSettings` (`training.daysPerWeek/minutesPerSession`,
 * `nutrition.proteinPerKg/fiberG/omega3G/sodiumG/potassiumG`,
 * `health.genetics`) с фолбэком на легаси-ключи (`workoutsPerWeek`,
 * `proteinGPerKg`, `omega3`). Отсутствующие поля берут значения профиля по
 * умолчанию, а не штрафные (старый `omega3 ? 1.5 : 0.5` давал +5% всем, у кого
 * булев флаг не стоял). Без профиля поля не задаются.
 */
export function courseProfileModifiers(prof: any): TzProfileModifiers {
  if (!prof) return {};
  const days =
    finiteNum(prof?.training?.daysPerWeek) ??
    finiteNum(prof?.lifestyle?.workoutsPerWeek) ??
    finiteNum(prof?.workoutsPerWeek);
  const minutes =
    finiteNum(prof?.training?.minutesPerSession) ??
    finiteNum(prof?.lifestyle?.avgWorkoutMinutes) ??
    finiteNum(prof?.avgWorkoutMinutes);
  let training: TzProfileModifiers['training'];
  if (days !== undefined || minutes !== undefined) {
    const d = days ?? 3;
    const m = minutes ?? 60;
    training = { hasHIIT: d >= 4, weeklyMinutes: d * m, volumeTonnes: 8000, lissMinutesPerWeek: 60 };
  }
  const n = prof?.nutrition;
  let nutrition: TzProfileModifiers['nutrition'];
  if (n && typeof n === 'object') {
    const proteinPerKg = finiteNum(n.proteinPerKg) ?? finiteNum(n.proteinGPerKg) ?? 1.8;
    const fiberG = finiteNum(n.fiberG) ?? 25;
    const omega3G = finiteNum(n.omega3G) ?? (n.omega3 === false ? 0.5 : 1.5);
    const sodiumMg = finiteNum(n.sodiumMg);
    const potassiumMg = finiteNum(n.potassiumMg);
    const sodiumG = finiteNum(n.sodiumG) ?? (sodiumMg && sodiumMg > 0 ? sodiumMg / 1000 : 3.5);
    const potassiumG = finiteNum(n.potassiumG) ?? (potassiumMg && potassiumMg > 0 ? potassiumMg / 1000 : 3.0);
    const waterL = finiteNum(prof?.lifestyle?.dailyWaterLiters) ?? finiteNum(n.waterL) ?? 2;
    const calories = finiteNum(n.calories) ?? 2500;
    nutrition = {
      proteinPerKg,
      fiberG,
      omega3G,
      sodiumG,
      potassiumG,
      waterL,
      calories,
    };
  }
  return { training, nutrition, genetics: profileGeneticsToTz(prof) };
}
