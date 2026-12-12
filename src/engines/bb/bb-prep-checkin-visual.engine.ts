/**
 * bb-prep-checkin-visual.engine.ts — Визуальный чек-ин трекер и оценка пропорций
 * категорий бодибилдинга (Mens Open/BB/212, Classic Physique, Men's Physique,
 * Bikini, Wellness, Figure, Women's Physique/BB).
 *
 * Связывает антропометрические замеры, субъективные баллы кондиции/наполненности/
 * симметрии, опциональную сводку геометрии BlazePose (`BbPoseSummary`) и фото-превью
 * в единую оценку готовности и авто-подсказку специализации отстающих зон.
 */

import type { BBContestCategory } from './bb-contest-prep.engine';
import type { BbPoseSummary } from './bb-pose-metrics.engine';

export const PREP_VISUAL_CHECKIN_KEY = 'he_bb_prep_visual_checkins_v1';

export type VisualCategoryInput = BBContestCategory | 'mens_open';

export interface PrepVisualCheckin {
  id: string;
  date: string;
  weeksOut: number;
  weightKg: number;
  waistCm?: number;
  shoulderCm?: number;
  chestCm?: number;
  hipCm?: number;
  thighCm?: number;
  armCm?: number;
  bodyFatPct?: number;
  /** Кондиция / рельеф / детализация (1..5). */
  conditioningScore: number;
  /** Наполненность гликогеном / памповость (1..5). */
  fullnessScore: number;
  /** Симметрия и баланс позинга (1..5). */
  symmetryScore: number;
  /** Сжатый data URL превью позы (опционально). */
  posePhotoDataUrl?: string;
  poseSummary?: BbPoseSummary;
  notes?: string;
}

export interface CategoryProportionTarget {
  category: string;
  label: string;
  /** Целевой индекс плечи/талия (V-taper). */
  shoulderToWaistTarget: number;
  /** Целевой индекс талия/бёдра (X-frame / hourglass). */
  waistToHipTarget?: number;
  /** Целевой индекс бедро/талия. */
  thighToWaistTarget?: number;
  /** Целевой индекс рука/талия. */
  armToWaistTarget?: number;
  priorityMuscles: string[];
}

export interface ProportionMetricResult {
  key: 'shoulder_waist' | 'waist_hip' | 'thigh_waist' | 'arm_waist';
  label: string;
  actual: number;
  target: number;
  ratioToTarget: number;
  status: 'on_target' | 'near_target' | 'needs_focus';
  affectedMuscles: string[];
}

export interface ProportionAnalysis {
  category: string;
  readinessScore: number;
  metrics: ProportionMetricResult[];
  weakestProportions: string[];
  recommendedSpecTargets: string[];
  trendSummary: string | null;
  coachingNotes: string[];
}

export const CATEGORY_PROPORTION_TARGETS: Record<string, CategoryProportionTarget> = {
  mens_bb: {
    category: 'mens_bb',
    label: 'Бодибилдинг (Open / Pro)',
    shoulderToWaistTarget: 1.62,
    thighToWaistTarget: 0.85,
    armToWaistTarget: 0.56,
    priorityMuscles: ['chest', 'back', 'quads', 'shoulders', 'biceps', 'triceps'],
  },
  mens_open: {
    category: 'mens_open',
    label: 'Бодибилдинг Open',
    shoulderToWaistTarget: 1.62,
    thighToWaistTarget: 0.85,
    armToWaistTarget: 0.56,
    priorityMuscles: ['chest', 'back', 'quads', 'shoulders', 'biceps', 'triceps'],
  },
  bb_212: {
    category: 'bb_212',
    label: 'Бодибилдинг 212',
    shoulderToWaistTarget: 1.60,
    thighToWaistTarget: 0.84,
    armToWaistTarget: 0.55,
    priorityMuscles: ['chest', 'back', 'quads', 'shoulders', 'calves'],
  },
  classic_physique: {
    category: 'classic_physique',
    label: 'Classic Physique',
    shoulderToWaistTarget: 1.64,
    thighToWaistTarget: 0.80,
    armToWaistTarget: 0.54,
    priorityMuscles: ['shoulders', 'back', 'chest', 'quads', 'biceps'],
  },
  mens_physique: {
    category: 'mens_physique',
    label: "Men's Physique",
    shoulderToWaistTarget: 1.66,
    armToWaistTarget: 0.52,
    priorityMuscles: ['shoulders', 'back', 'chest', 'abs'],
  },
  bikini: {
    category: 'bikini',
    label: 'Bikini',
    shoulderToWaistTarget: 1.46,
    waistToHipTarget: 0.67,
    thighToWaistTarget: 0.78,
    priorityMuscles: ['glutes', 'hamstrings', 'shoulders', 'back'],
  },
  wellness: {
    category: 'wellness',
    label: 'Wellness',
    shoulderToWaistTarget: 1.44,
    waistToHipTarget: 0.63,
    thighToWaistTarget: 0.88,
    priorityMuscles: ['glutes', 'quads', 'hamstrings', 'shoulders'],
  },
  figure: {
    category: 'figure',
    label: 'Figure',
    shoulderToWaistTarget: 1.56,
    waistToHipTarget: 0.70,
    thighToWaistTarget: 0.80,
    priorityMuscles: ['shoulders', 'back', 'quads', 'glutes'],
  },
  womens_physique: {
    category: 'womens_physique',
    label: "Women's Physique",
    shoulderToWaistTarget: 1.58,
    waistToHipTarget: 0.71,
    thighToWaistTarget: 0.82,
    priorityMuscles: ['back', 'shoulders', 'quads', 'hamstrings', 'glutes'],
  },
  womens_bb: {
    category: 'womens_bb',
    label: "Women's Bodybuilding",
    shoulderToWaistTarget: 1.60,
    thighToWaistTarget: 0.84,
    armToWaistTarget: 0.52,
    priorityMuscles: ['back', 'quads', 'shoulders', 'chest', 'glutes'],
  },
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function getProportionTarget(category: string): CategoryProportionTarget {
  return CATEGORY_PROPORTION_TARGETS[category] || CATEGORY_PROPORTION_TARGETS.classic_physique;
}

/** Оценить пропорции, симметрию и готовность по визуальному чек-ину и прошлой истории. */
export function analyzePrepVisualCheckin(
  checkin: PrepVisualCheckin,
  category: VisualCategoryInput,
  history: PrepVisualCheckin[] = [],
): ProportionAnalysis {
  const target = getProportionTarget(category);
  const metrics: ProportionMetricResult[] = [];
  const weakSet = new Set<string>();
  const coachingNotes: string[] = [];

  const waist = Number(checkin.waistCm || 0);
  const shoulder = Number(checkin.shoulderCm || 0);
  const hip = Number(checkin.hipCm || 0);
  const thigh = Number(checkin.thighCm || 0);
  const arm = Number(checkin.armCm || 0);

  if (waist > 35 && shoulder > 50) {
    const actual = round2(shoulder / waist);
    const ratioToTarget = actual / target.shoulderToWaistTarget;
    const status = ratioToTarget >= 0.98 ? 'on_target' : ratioToTarget >= 0.92 ? 'near_target' : 'needs_focus';
    metrics.push({
      key: 'shoulder_waist',
      label: 'Плечи / Талия (V-taper)',
      actual,
      target: target.shoulderToWaistTarget,
      ratioToTarget: round2(ratioToTarget),
      status,
      affectedMuscles: ['shoulders', 'back'],
    });
    if (status === 'needs_focus') {
      weakSet.add('shoulders');
      weakSet.add('back');
      coachingNotes.push(`V-taper ${actual} ниже целевого ${target.shoulderToWaistTarget}: приоритет средним дельтам и ширине спины.`);
    }
  }

  if (waist > 35 && hip > 50 && target.waistToHipTarget) {
    const actual = round2(waist / hip);
    // Для WHR меньше/ближе к target лучше (узкая талия при объёме бёдер/ягодиц)
    const ratioToTarget = target.waistToHipTarget / actual;
    const status = actual <= target.waistToHipTarget * 1.03 ? 'on_target' : actual <= target.waistToHipTarget * 1.10 ? 'near_target' : 'needs_focus';
    metrics.push({
      key: 'waist_hip',
      label: 'Талия / Бёдра (WHR)',
      actual,
      target: target.waistToHipTarget,
      ratioToTarget: round2(ratioToTarget),
      status,
      affectedMuscles: ['glutes', 'hamstrings'],
    });
    if (status === 'needs_focus') {
      weakSet.add('glutes');
      weakSet.add('hamstrings');
      coachingNotes.push(`Соотношение талия/бёдра ${actual} выше целевого ${target.waistToHipTarget}: усилить верх ягодиц и заднюю цепь.`);
    }
  }

  if (waist > 35 && thigh > 30 && target.thighToWaistTarget) {
    const actual = round2(thigh / waist);
    const ratioToTarget = actual / target.thighToWaistTarget;
    const status = ratioToTarget >= 0.97 ? 'on_target' : ratioToTarget >= 0.90 ? 'near_target' : 'needs_focus';
    metrics.push({
      key: 'thigh_waist',
      label: 'Бедро / Талия',
      actual,
      target: target.thighToWaistTarget,
      ratioToTarget: round2(ratioToTarget),
      status,
      affectedMuscles: category === 'wellness' ? ['quads', 'glutes', 'hamstrings'] : ['quads', 'hamstrings'],
    });
    if (status === 'needs_focus') {
      weakSet.add('quads');
      weakSet.add('hamstrings');
      coachingNotes.push(`Объём бедра/талия (${actual}) отстаёт от ориентира ${target.thighToWaistTarget}: добавить акцент на квадрицепсы и бицепс бедра.`);
    }
  }

  if (waist > 35 && arm > 20 && target.armToWaistTarget) {
    const actual = round2(arm / waist);
    const ratioToTarget = actual / target.armToWaistTarget;
    const status = ratioToTarget >= 0.97 ? 'on_target' : ratioToTarget >= 0.90 ? 'near_target' : 'needs_focus';
    metrics.push({
      key: 'arm_waist',
      label: 'Рука / Талия',
      actual,
      target: target.armToWaistTarget,
      ratioToTarget: round2(ratioToTarget),
      status,
      affectedMuscles: ['biceps', 'triceps'],
    });
    if (status === 'needs_focus') {
      weakSet.add('biceps');
      weakSet.add('triceps');
      coachingNotes.push(`Индекс руки/талия (${actual}) ниже ${target.armToWaistTarget}: добавить объём на бицепс и трицепс.`);
    }
  }

  if (checkin.poseSummary) {
    const ps = checkin.poseSummary;
    if (ps.pelvicDropLevel === 'notable' || ps.pelvicDropLevel === 'borderline') {
      weakSet.add('glutes');
      coachingNotes.push(`BlazePose выявил перекос таза (${ps.pelvicDropPct ?? '?'}%): добавить унилатеральные выпады и отведения.`);
    }
    if (ps.hipShiftLevel === 'notable' || ps.hipShiftLevel === 'borderline') {
      weakSet.add('glutes');
      weakSet.add('quads');
      coachingNotes.push(`BlazePose выявил сдвиг таза (${ps.hipShiftPct ?? '?'}%): усилить симметричный контроль и одностороннюю работу.`);
    }
    if (ps.valgusLevel === 'notable') {
      weakSet.add('glutes');
      coachingNotes.push(`BlazePose выявил вальгус колена (${ps.valgusDeg ?? '?'}°): добавить укрепление средних ягодичных.`);
    }
  }

  const cond = clamp(Number(checkin.conditioningScore) || 3, 1, 5);
  const full = clamp(Number(checkin.fullnessScore) || 3, 1, 5);
  const sym = clamp(Number(checkin.symmetryScore) || 3, 1, 5);
  const subjectivePct = ((cond * 0.45 + full * 0.30 + sym * 0.25) / 5) * 100;

  const propScores = metrics.map((m) => clamp(m.ratioToTarget, 0.7, 1.05));
  const propPct =
    propScores.length > 0
      ? (propScores.reduce((a, b) => a + Math.min(1, b), 0) / propScores.length) * 100
      : subjectivePct;

  const readinessScore = Math.round(clamp(subjectivePct * 0.65 + propPct * 0.35, 10, 100));

  if (cond <= 2 && checkin.weeksOut <= 4) {
    coachingNotes.push('До шоу ≤4 недель при низкой детализации (≤2/5): проверьте шаги NEAT и плотность дефицита.');
  }
  if (full <= 2 && cond >= 4) {
    coachingNotes.push('Мышцы плоские при высокой кондиции: запланируйте рефид или умеренную углеводную загрузку.');
  }
  if (coachingNotes.length === 0) {
    coachingNotes.push('Пропорции и визуальная динамика в целевом коридоре категории.');
  }

  // Тренд к предыдущему чек-ину
  const prev = history
    .filter((h) => h.id !== checkin.id && String(h.date || '') <= String(checkin.date || ''))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0];
  let trendSummary: string | null = null;
  if (prev) {
    const dw = Math.round((checkin.weightKg - prev.weightKg) * 10) / 10;
    const dwaist =
      checkin.waistCm != null && prev.waistCm != null
        ? Math.round((checkin.waistCm - prev.waistCm) * 10) / 10
        : null;
    const parts = [`вес ${dw >= 0 ? '+' : ''}${dw} кг`];
    if (dwaist != null) parts.push(`талия ${dwaist >= 0 ? '+' : ''}${dwaist} см`);
    if (checkin.conditioningScore !== prev.conditioningScore) {
      const dc = checkin.conditioningScore - prev.conditioningScore;
      parts.push(`рельеф ${dc > 0 ? '+' : ''}${dc}`);
    }
    trendSummary = `К чек-ину ${prev.date}: ${parts.join(' · ')}`;
  }

  const weakestProportions = [...weakSet];
  const recommendedSpecTargets =
    weakestProportions.length > 0 ? weakestProportions.slice(0, 3) : target.priorityMuscles.slice(0, 2);

  return {
    category,
    readinessScore,
    metrics,
    weakestProportions,
    recommendedSpecTargets,
    trendSummary,
    coachingNotes,
  };
}

/** Загрузить историю визуальных чек-инов из localStorage. */
export function loadPrepVisualCheckins(): PrepVisualCheckin[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(PREP_VISUAL_CHECKIN_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PrepVisualCheckin[]) : [];
  } catch {
    return [];
  }
}

/** Сохранить/обновить визуальный чек-ин (при переполнении quota сбрасывает фото-превью). */
export function savePrepVisualCheckin(entry: PrepVisualCheckin): PrepVisualCheckin[] {
  const existing = loadPrepVisualCheckins();
  const next = [...existing.filter((x) => x.id !== entry.id), entry]
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
    .slice(-24);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PREP_VISUAL_CHECKIN_KEY, JSON.stringify(next));
    }
  } catch {
    try {
      const stripped = next.map((x) => ({ ...x, posePhotoDataUrl: undefined }));
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(PREP_VISUAL_CHECKIN_KEY, JSON.stringify(stripped));
      }
      return stripped;
    } catch {
      /* noop */
    }
  }
  return next;
}

/** Удалить визуальный чек-ин по id. */
export function deletePrepVisualCheckin(id: string): PrepVisualCheckin[] {
  const next = loadPrepVisualCheckins().filter((x) => x.id !== id);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PREP_VISUAL_CHECKIN_KEY, JSON.stringify(next));
    }
  } catch {
    /* noop */
  }
  return next;
}
