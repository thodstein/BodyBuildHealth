/**
 * arm-technique-advisor.engine.ts — подсказка техники армрестлинга (hook / toproll / press)
 * по профилю атлета: слабые и сильные зоны, диагностированные «мёртвые точки», профиль
 * силы по хватам, травмы/боль и текущая техника.
 *
 * Чистый детерминированный модуль без storage/UI/Date/сети: только явные входы.
 *
 * Честные границы (важно):
 * - это МОДЕЛЬ ПРОЕКТА (сопоставление требований техники из `arm-biomechanics-wrestling.ts`
 *   с вашим профилем), а НЕ РКИ, не валидированный опросник и не медицинская рекомендация;
 * - техника — навык, который осваивают с тренером; подсказка лишь показывает, какая из трёх
 *   техник меньше опирается на ваши слабые зоны и больше — на сильные;
 * - баллы 0–100 — эвристика для сравнения техник МЕЖДУ СОБОЙ, а не «процент готовности»;
 * - без данных (слабые/сильные зоны, профиль силы, диагностика) рекомендация не выдаётся:
 *   «недостаточно данных» честнее выдуманного выбора;
 * - привычная (текущая) техника получает небольшой бонус и не меняется, если разрыв мал:
 *   смена стиля — это перестройка навыка, а не только мышц.
 */
import { ARM_BIOMECH, type ArmWeakPoint } from './arm-biomechanics.engine';
import { ARM_WRESTLING_TECHNIQUES, type ArmWrestlingTechniqueId } from '../../data/arm-biomechanics-wrestling';
import { ARM_MUSCLES, ARM_MUSCLE_RU, ARM_TECHNIQUE_LABEL, type ArmTechnique } from './arm-types';
import { ARM_MUSCLE_EN } from '../../data/arm-programs-en';
import type { ArmForceGrip, ArmForceProfileSummary } from './arm-force-profile.engine';

export const ARM_TECHNIQUE_ADVISOR_TECHNIQUES: readonly ArmWrestlingTechniqueId[] = Object.freeze([
  'hook',
  'toproll',
  'press',
]);

export const ARM_TECHNIQUE_LABELS_EN: Record<ArmWrestlingTechniqueId, string> = {
  hook: 'Hook',
  toproll: 'Toproll',
  press: 'Press',
};

/** Ключевые хваты профиля силы, на которые опирается каждая техника. */
export const ARM_TECHNIQUE_FORCE_GRIPS: Record<ArmWrestlingTechniqueId, readonly ArmForceGrip[]> = Object.freeze({
  hook: Object.freeze(['cup', 'back', 'hammer'] as ArmForceGrip[]),
  toproll: Object.freeze(['pron', 'rising', 'back'] as ArmForceGrip[]),
  press: Object.freeze(['side', 'back', 'cup'] as ArmForceGrip[]),
});

const FORCE_GRIP_RU: Record<ArmForceGrip, string> = {
  pron: 'пронация (pron)',
  cup: 'cup (сгибание кисти)',
  rising: 'rising (высота костяшек)',
  side: 'side (боковое давление)',
  back: 'back (тяга назад)',
  hammer: 'hammer (нейтральный хват)',
};

const FORCE_GRIP_EN: Record<ArmForceGrip, string> = {
  pron: 'pronation (pron)',
  cup: 'cup (wrist flexion)',
  rising: 'rising (knuckle height)',
  side: 'side pressure',
  back: 'back pressure',
  hammer: 'hammer',
};

/** Короткие EN-подписи 12 «мёртвых точек» (RU-подписи берутся из ARM_BIOMECH[].label). */
export const ARM_DEAD_POINT_LABELS_EN: Record<ArmWeakPoint, string> = {
  cup_start: 'cup start (wrist opens at ReadyGo)',
  cup_hold: 'cup hold under load',
  rising_top: 'rising top (knuckle height)',
  pron_open: 'pronation opening',
  pron_lock: 'pronation lock',
  side_mid: 'side pressure mid-range',
  side_pin: 'side pin',
  sup_cup: 'supination + cup entry',
  sup_drag: 'supination drag to hip',
  back_start: 'back pressure start',
  back_drag: 'back drag',
  contain_fingers: 'finger containment',
};

/* ── Веса эвристики (прозрачны для тестов и UI) ────────────────────────────── */

export const ARM_TECHNIQUE_ADVISOR_WEIGHTS = Object.freeze({
  base: 50,
  /** Слабая зона в требованиях техники (за каждую, не больше 2). */
  weakPenalty: 8,
  /** Сильная сторона в требованиях техники (за каждую, не больше 2). */
  strongBonus: 8,
  /** Диагностированная мёртвая точка этой техники (за каждую, не больше 2). */
  deadPointPenalty: 6,
  /** Ключевой хват профиля силы выше медианы ваших замеров. */
  forceHighBonus: 4,
  /** Ключевой хват профиля силы ниже медианы ваших замеров. */
  forceLowPenalty: 4,
  /** Травма/боль мышцы, на которую опирается техника. */
  injuryPenalty: 15,
  /** Привычная (текущая) техника: освоенный навык. */
  currentBonus: 5,
  /** Минимальный балл лучшей техники для рекомендации без текущей. */
  minScore: 58,
  /** Минимальный отрыв от текущей техники (иначе «оставьте текущую»). */
  keepMargin: 4,
  /** Минимальный отрыв лучшей от второй при выборе с нуля / смене. */
  clearMargin: 4,
});

export type ArmTechniqueFitSignalKind =
  'weak' | 'strong' | 'dead_point' | 'force_high' | 'force_low' | 'injury' | 'current';

export interface ArmTechniqueFitSignal {
  kind: ArmTechniqueFitSignalKind;
  /** id мышцы, мёртвой точки или хвата — для тестов/UI, не выводится сырым в текст. */
  key: string;
  /** Вклад в балл (может быть отрицательным). */
  delta: number;
}

export interface ArmTechniqueFitEntry {
  technique: ArmWrestlingTechniqueId;
  labelRu: string;
  labelEn: string;
  /** Балл соответствия 0–100 (сравнение техник между собой, не «процент готовности»). */
  score: number;
  reasonsRu: string[];
  reasonsEn: string[];
  cautionsRu: string[];
  cautionsEn: string[];
  signals: ArmTechniqueFitSignal[];
  /** Мышцы-требования техники (канонические ключи ARM_MUSCLES). */
  keyMuscles: string[];
}

export type ArmTechniqueAdvisorWhy = 'fit' | 'keep_current' | 'insufficient_data' | 'no_clear_edge';

export type ArmTechniqueAdvisorConfidence = 'low' | 'medium' | 'high';

export interface ArmTechniqueRecommendation {
  /** null — рекомендации нет (мало данных или нет явного преимущества). */
  recommended: ArmWrestlingTechniqueId | null;
  why: ArmTechniqueAdvisorWhy;
  confidence: ArmTechniqueAdvisorConfidence;
  /** Сколько валидных точек данных использовано (слабые/сильные зоны, мёртвые точки, хваты, травмы). */
  dataPoints: number;
  entries: ArmTechniqueFitEntry[];
  summaryRu: string;
  summaryEn: string;
  boundariesRu: string;
  boundariesEn: string;
}

export interface ArmTechniqueFitInput {
  /** Текущая (привычная) техника; 'balanced' — без привязки к стилю. */
  currentTechnique?: ArmTechnique | string | null;
  /** Слабые зоны (ключи ARM_MUSCLES, как в ArmBuilderInput.weakPoints). */
  weakMuscles?: readonly string[] | null;
  /** Сильные стороны (ключи ARM_MUSCLES). */
  strongMuscles?: readonly string[] | null;
  /** Диагностированные мёртвые точки (ArmWeakPoint из arm-biomechanics). */
  deadPoints?: readonly string[] | null;
  /** Профиль силы по хватам (например, лучшие значения кг); относительные, не нормы. */
  forceProfile?: Partial<Record<ArmForceGrip, number | null | undefined>> | null;
  /** Травмы/боль: мышца с exclude или volumePct < 60 считается ограничением. */
  injuries?: ReadonlyArray<{ muscle?: string; exclude?: boolean; volumePct?: number | null }> | null;
}

export const ARM_TECHNIQUE_ADVISOR_BOUNDARIES_RU =
  'Модель проекта: сопоставление требований техники (мышцы, мёртвые точки, векторы) с вашими слабыми/сильными зонами, ' +
  'профилем силы и травмами. Это не РКИ, не валидированный опросник и не медицинская рекомендация: техника — навык, ' +
  'который осваивают с тренером; решение принимает атлет.';

export const ARM_TECHNIQUE_ADVISOR_BOUNDARIES_EN =
  'Project model: matching technique demands (muscles, dead points, vectors) against your weak/strong points, ' +
  'force profile and injuries. Not an RCT, not a validated questionnaire and not medical advice: technique is a skill ' +
  'learned with a coach; the athlete decides.';

/* ── Нормализация входов ───────────────────────────────────────────────────── */

const MUSCLE_SET = new Set<string>(ARM_MUSCLES as readonly string[]);
const TECHNIQUE_SET = new Set<string>(ARM_TECHNIQUE_ADVISOR_TECHNIQUES as readonly string[]);
const FORCE_GRIPS: readonly ArmForceGrip[] = ['pron', 'cup', 'rising', 'side', 'back', 'hammer'];
const MAX_MUSCLE_ITEMS = 8;

function cleanMuscles(list: readonly unknown[] | null | undefined): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const raw of list) {
    if (typeof raw !== 'string') continue;
    const m = raw.trim().toLowerCase();
    if (!MUSCLE_SET.has(m) || out.includes(m)) continue;
    out.push(m);
    if (out.length >= MAX_MUSCLE_ITEMS) break;
  }
  return out;
}

function cleanDeadPoints(list: readonly unknown[] | null | undefined): ArmWeakPoint[] {
  if (!Array.isArray(list)) return [];
  const out: ArmWeakPoint[] = [];
  for (const raw of list) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim();
    if (!Object.prototype.hasOwnProperty.call(ARM_BIOMECH, id) || out.includes(id as ArmWeakPoint)) continue;
    out.push(id as ArmWeakPoint);
    if (out.length >= 12) break;
  }
  return out;
}

/** Строгое число > 0: только number или числовая строка (boolean/array/null отклоняются). */
function toPositiveNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return null;
}

/** Строгое конечное число (для volumePct): boolean/array отклоняются. */
function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function cleanForceProfile(raw: Partial<Record<ArmForceGrip, number | null | undefined>> | null | undefined) {
  const out: Partial<Record<ArmForceGrip, number>> = {};
  let count = 0;
  if (!raw || typeof raw !== 'object') return { values: out, count };
  for (const g of FORCE_GRIPS) {
    const v = toPositiveNumber((raw as Record<string, unknown>)[g]);
    if (v !== null) {
      out[g] = v;
      count++;
    }
  }
  return { values: out, count };
}

/** Мышцы с ограничением из-за травмы/боли (exclude или volumePct < 60). */
function cleanInjuredMuscles(
  injuries: ReadonlyArray<{ muscle?: string; exclude?: boolean; volumePct?: number | null }> | null | undefined,
): string[] {
  if (!Array.isArray(injuries)) return [];
  const out: string[] = [];
  for (const inj of injuries) {
    if (!inj || typeof inj !== 'object') continue;
    const m = typeof inj.muscle === 'string' ? inj.muscle.trim().toLowerCase() : '';
    if (!MUSCLE_SET.has(m) || out.includes(m)) continue;
    const excluded = inj.exclude === true;
    const pct = toFiniteNumber(inj.volumePct);
    const lowVolume = pct !== null && pct < 60;
    if (excluded || lowVolume) out.push(m);
  }
  return out;
}

function median(values: readonly number[]): number {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function muscleRu(m: string): string {
  return ARM_MUSCLE_RU[m] || m;
}
function muscleEn(m: string): string {
  return ARM_MUSCLE_EN[m] || m;
}

function techLabelRu(id: ArmWrestlingTechniqueId): string {
  return ARM_TECHNIQUE_LABEL[id] || id;
}
function techLabelEn(id: ArmWrestlingTechniqueId): string {
  return ARM_TECHNIQUE_LABELS_EN[id];
}

/** Требования техники (мышцы) из справочника `ARM_WRESTLING_TECHNIQUES`. */
export function armTechniqueAdvisorDemandMuscles(id: ArmWrestlingTechniqueId): string[] {
  const def = ARM_WRESTLING_TECHNIQUES.find((t) => t.id === id);
  return def ? def.muscles.filter((m) => MUSCLE_SET.has(m)) : [];
}

/** Мёртвые точки техники из справочника `ARM_WRESTLING_TECHNIQUES`. */
export function armTechniqueAdvisorDeadPoints(id: ArmWrestlingTechniqueId): ArmWeakPoint[] {
  const def = ARM_WRESTLING_TECHNIQUES.find((t) => t.id === id);
  return def ? def.weakPoints.slice() : [];
}

/* ── Основная функция ──────────────────────────────────────────────────────── */

export function recommendArmTechnique(input: ArmTechniqueFitInput | null | undefined): ArmTechniqueRecommendation {
  const W = ARM_TECHNIQUE_ADVISOR_WEIGHTS;
  const src = input && typeof input === 'object' ? input : {};
  const weak = cleanMuscles(src.weakMuscles);
  // Слабая зона не может одновременно считаться сильной: приоритет у слабой (безопаснее).
  const strong = cleanMuscles(src.strongMuscles).filter((m) => !weak.includes(m));
  const dead = cleanDeadPoints(src.deadPoints);
  const { values: force, count: forceCount } = cleanForceProfile(src.forceProfile);
  const injured = cleanInjuredMuscles(src.injuries);
  const forceVals = Object.values(force) as number[];
  const forceMed = forceVals.length >= 2 ? median(forceVals) : null;

  const rawCurrent = typeof src.currentTechnique === 'string' ? src.currentTechnique.trim().toLowerCase() : '';
  const currentKnown: ArmWrestlingTechniqueId | null = TECHNIQUE_SET.has(rawCurrent)
    ? (rawCurrent as ArmWrestlingTechniqueId)
    : null;
  const hasCurrent = currentKnown !== null;

  const entries: ArmTechniqueFitEntry[] = ARM_TECHNIQUE_ADVISOR_TECHNIQUES.map((id) => {
    const keyMuscles = armTechniqueAdvisorDemandMuscles(id);
    const techDead = armTechniqueAdvisorDeadPoints(id);
    const reasonsRu: string[] = [];
    const reasonsEn: string[] = [];
    const cautionsRu: string[] = [];
    const cautionsEn: string[] = [];
    const signals: ArmTechniqueFitSignal[] = [];
    let delta = 0;

    // 1) Слабые зоны в требованиях техники (не больше 2 учитываются в балле).
    const weakHits = weak.filter((m) => keyMuscles.includes(m)).slice(0, 2);
    for (const m of weakHits) {
      delta -= W.weakPenalty;
      signals.push({ kind: 'weak', key: m, delta: -W.weakPenalty });
      cautionsRu.push(`Слабая зона «${muscleRu(m)}» входит в требования техники ${techLabelRu(id)}.`);
      cautionsEn.push(`Weak point "${muscleEn(m)}" is one of the demands of ${techLabelEn(id)}.`);
    }
    // 2) Сильные стороны в требованиях техники (не больше 2).
    const strongHits = strong.filter((m) => keyMuscles.includes(m)).slice(0, 2);
    for (const m of strongHits) {
      delta += W.strongBonus;
      signals.push({ kind: 'strong', key: m, delta: W.strongBonus });
      reasonsRu.push(`Сильная сторона «${muscleRu(m)}» — ключевая мышца техники ${techLabelRu(id)}.`);
      reasonsEn.push(`Strong point "${muscleEn(m)}" is a key muscle of ${techLabelEn(id)}.`);
    }
    // 3) Диагностированные мёртвые точки этой техники (не больше 2).
    const deadHits = dead.filter((wp) => techDead.includes(wp)).slice(0, 2);
    for (const wp of deadHits) {
      delta -= W.deadPointPenalty;
      signals.push({ kind: 'dead_point', key: wp, delta: -W.deadPointPenalty });
      cautionsRu.push(`Диагностирована мёртвая точка «${ARM_BIOMECH[wp].label}».`);
      cautionsEn.push(`Diagnosed dead point: "${ARM_DEAD_POINT_LABELS_EN[wp]}".`);
    }
    // 4) Профиль силы: ключевые хваты выше/ниже медианы ваших замеров (нужно ≥2 значений).
    if (forceMed != null) {
      for (const g of ARM_TECHNIQUE_FORCE_GRIPS[id]) {
        const v = force[g];
        if (v == null) continue;
        if (v > forceMed) {
          delta += W.forceHighBonus;
          signals.push({ kind: 'force_high', key: g, delta: W.forceHighBonus });
          reasonsRu.push(`Профиль силы: хват ${FORCE_GRIP_RU[g]} выше медианы ваших замеров (${v}).`);
          reasonsEn.push(`Force profile: ${FORCE_GRIP_EN[g]} is above the median of your measurements (${v}).`);
        } else if (v < forceMed) {
          delta -= W.forceLowPenalty;
          signals.push({ kind: 'force_low', key: g, delta: -W.forceLowPenalty });
          cautionsRu.push(`Профиль силы: хват ${FORCE_GRIP_RU[g]} ниже медианы ваших замеров (${v}).`);
          cautionsEn.push(`Force profile: ${FORCE_GRIP_EN[g]} is below the median of your measurements (${v}).`);
        }
      }
    }
    // 5) Травмы/боль в мышцах техники (учитывается один раз).
    const injuredHits = injured.filter((m) => keyMuscles.includes(m));
    if (injuredHits.length > 0) {
      delta -= W.injuryPenalty;
      signals.push({ kind: 'injury', key: injuredHits[0], delta: -W.injuryPenalty });
      cautionsRu.push(
        `Травма/боль затрагивает мышцу техники «${muscleRu(injuredHits[0])}» — нагрузка ограничена, согласуйте с врачом.`,
      );
      cautionsEn.push(
        `Injury/pain affects the technique muscle "${muscleEn(injuredHits[0])}" — loading is restricted, check with a doctor.`,
      );
    }
    // 6) Привычная техника: освоенный навык.
    if (currentKnown === id) {
      delta += W.currentBonus;
      signals.push({ kind: 'current', key: id, delta: W.currentBonus });
      reasonsRu.push(`Текущая техника ${techLabelRu(id)}: привычный навык получает небольшой бонус.`);
      reasonsEn.push(`Current technique ${techLabelEn(id)}: familiar skill gets a small bonus.`);
    }

    const score = Math.max(0, Math.min(100, Math.round(W.base + delta)));
    return {
      technique: id,
      labelRu: techLabelRu(id),
      labelEn: techLabelEn(id),
      score,
      reasonsRu,
      reasonsEn,
      cautionsRu,
      cautionsEn,
      signals,
      keyMuscles,
    };
  });

  const order = new Map<ArmWrestlingTechniqueId, number>(ARM_TECHNIQUE_ADVISOR_TECHNIQUES.map((id, idx) => [id, idx]));
  const sorted = entries.slice().sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (order.get(a.technique) || 0) - (order.get(b.technique) || 0);
  });

  const dataPoints = weak.length + strong.length + dead.length + forceCount + injured.length;
  const confidence: ArmTechniqueAdvisorConfidence = dataPoints >= 5 ? 'high' : dataPoints >= 2 ? 'medium' : 'low';

  const best = sorted[0];
  const second = sorted[1];
  let recommended: ArmWrestlingTechniqueId | null = null;
  // Балл именно рекомендованной техники (в keep_current это балл текущей, а не лучшей).
  let recommendedScore = 0;
  let why: ArmTechniqueAdvisorWhy = 'insufficient_data';

  if (dataPoints === 0 || confidence === 'low') {
    recommended = null;
    why = 'insufficient_data';
  } else if (hasCurrent && currentKnown) {
    const curEntry = entries.find((e) => e.technique === currentKnown)!;
    if (best.score - curEntry.score < W.keepMargin) {
      recommended = currentKnown;
      recommendedScore = curEntry.score;
      why = 'keep_current';
    } else if (best.score >= W.minScore && best.score - second.score >= W.clearMargin) {
      recommended = best.technique;
      recommendedScore = best.score;
      why = 'fit';
    } else {
      recommended = null;
      why = 'no_clear_edge';
    }
  } else {
    // current = balanced / не задана: выбираем с нуля, только при явном отрыве.
    if (best.score >= W.minScore && best.score - second.score >= W.clearMargin) {
      recommended = best.technique;
      recommendedScore = best.score;
      why = 'fit';
    } else {
      recommended = null;
      why = 'no_clear_edge';
    }
  }

  const bestLabelRu = techLabelRu(best.technique);
  const bestLabelEn = techLabelEn(best.technique);
  let summaryRu: string;
  let summaryEn: string;
  if (why === 'insufficient_data') {
    summaryRu =
      'Недостаточно данных для подсказки техники: отметьте слабые и сильные зоны, замеры профиля силы или пройдите диагностику.';
    summaryEn =
      'Not enough data to suggest a technique: mark weak and strong points, add force-profile measurements or run diagnostics.';
  } else if (why === 'keep_current' && recommended) {
    summaryRu = `Оставьте текущую технику ${techLabelRu(recommended)}: профиль не даёт явного преимущества другой (${recommendedScore}/100).`;
    summaryEn = `Keep your current technique ${techLabelEn(recommended)}: the profile shows no clear advantage for another one (${recommendedScore}/100).`;
  } else if (why === 'fit' && recommended) {
    summaryRu = `Рекомендуется техника ${techLabelRu(recommended)}: лучшее соответствие профилю (${recommendedScore}/100; данных: ${dataPoints}).`;
    summaryEn = `Recommended technique ${techLabelEn(recommended)}: best fit to your profile (${recommendedScore}/100; data points: ${dataPoints}).`;
  } else {
    summaryRu = `Явного преимущества у техник нет (лучший кандидат — ${bestLabelRu}, ${best.score}/100): оставьте текущую и добирайте слабые зоны.`;
    summaryEn = `No clear edge between techniques (best candidate — ${bestLabelEn}, ${best.score}/100): keep your current style and build up weak points.`;
  }

  return {
    recommended,
    why,
    confidence,
    dataPoints,
    entries: sorted,
    summaryRu,
    summaryEn,
    boundariesRu: ARM_TECHNIQUE_ADVISOR_BOUNDARIES_RU,
    boundariesEn: ARM_TECHNIQUE_ADVISOR_BOUNDARIES_EN,
  };
}

/**
 * Перевод сводки профиля силы (`summarizeArmForceProfile`) в относительные значения по хватам
 * для подсказки техники: берётся максимум из лучших/последних L/R по каждому хвату.
 * Пустой/отсутствующий профиль → undefined (подсказка просто не учитывает силу хватов).
 */
export function armTechniqueAdvisorForceFromSummary(
  summary: ArmForceProfileSummary | null | undefined,
): Partial<Record<ArmForceGrip, number>> | undefined {
  if (!summary || !Array.isArray(summary.grips) || summary.grips.length === 0) return undefined;
  const out: Partial<Record<ArmForceGrip, number>> = {};
  for (const g of summary.grips) {
    if (!g || !FORCE_GRIPS.includes(g.grip)) continue;
    const vals = [g.bestLeft, g.bestRight, g.latestLeft, g.latestRight].filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0,
    );
    if (vals.length > 0) out[g.grip] = Math.max(...vals);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Короткая сводка для применения в планировщике: какую технику ставить и почему (RU/EN). */
export function armTechniqueRecommendationApplyLabel(
  rec: ArmTechniqueRecommendation | null | undefined,
  locale: 'ru' | 'en' = 'ru',
): string {
  if (!rec || !rec.recommended) return '';
  const en = locale === 'en';
  const score = rec.entries.find((e) => e.technique === rec.recommended)?.score ?? 0;
  return en
    ? `Apply: ${ARM_TECHNIQUE_LABELS_EN[rec.recommended]} — ${score}/100`
    : `Применить: ${techLabelRu(rec.recommended)} — ${score}/100`;
}
