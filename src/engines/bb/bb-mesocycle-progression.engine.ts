/**
 * bb-mesocycle-progression.engine.ts — cross-mesocycle continuity.
 *
 * Профессиональный инструмент: каждый новый мезоцикл строится на основе предыдущего.
 * - Auto-progress весов: peak-week веса предыдущего плана → стартовые веса +progression
 * - Exercise rotation: упражнения предыдущего мезо → пониженный приоритет в новом
 * - Volume progression: per-muscle volume предыдущего → +1-2 сета (progressive overload)
 * - Cumulative volume tracking: история объёма за N мезоциклов → авто-deload при накоплении
 *
 * Источники: Helms MAAS (progressive overload), Schoenfeld 2017 (volume landmarks),
 * Israetel RP (mesocycle progression templates).
 */
import type { BBPlan } from './bb-builder.engine';
import { getVolumeLandmarks } from '../volume-landmarks.engine';

export interface MesocycleProgression {
  /** Per-muscle peak-week веса из предыдущего плана (кг). */
  peakWeights: Record<string, number>;
  /** Per-muscle total sets из предыдущего плана (для volume progression). */
  previousVolume: Record<string, number>;
  /** Список имён упражнений из предыдущего плана (для rotation avoidance). */
  previousExercises: string[];
  /** Per-muscle recommended volume delta (+сеты). */
  volumeDelta: Record<string, number>;
  /** Рекомендация по deload: true если cumulativeVolume > 1.5× baseline. */
  needsDeload: boolean;
  /** Рекомендуемая прогрессия весов (кг) по мышцам. */
  weightProgression: Record<string, number>;
  /**
   * Волна-3.14: эскалация стартового RIR нового мезо. Если прошлый мезо
   * закончился у отказа (средний RIR primary ≤0.5) — новое мезо начинается
   * на 1 RIR выше (Martikainen 2025: волна RIR 4→1 = постоянный RIR 1 по
   * результату при меньшем RPE; страх перетрена без потери гипертрофии).
   */
  rirEscalation: number;
  /** Кол-во подряд мезоциклов, в которых встречалось упражнение (нормализованное имя → счётчик). */
  exerciseStaleness?: Record<string, number>;
}

/** Волна-3.14: эскалация RIR из прошлого плана (последние 2 рабочие недели, primary). */
export function rirEscalationFromPreviousPlan(previousPlan: BBPlan | null | undefined): number {
  if (!previousPlan || !Array.isArray(previousPlan.weeks) || previousPlan.weeks.length === 0) return 0;
  const nonDeload = previousPlan.weeks.filter(w => !(w as any).deload && String((w as any).phase || '') !== 'deload');
  const tail = nonDeload.slice(-2);
  if (tail.length === 0) return 0;
  const rirs = tail
    .flatMap(w => w.sessions.flatMap(s => s.exercises
      .filter(e => e.role === 'primary')
      .map(e => Number(e.rir))))
    .filter(Number.isFinite);
  if (rirs.length === 0) return 0;
  const mean = rirs.reduce((a, b) => a + b, 0) / rirs.length;
  return mean <= 0.5 ? 1 : 0;
}

/**
 * Извлечь данные прогрессии из предыдущего плана.
 * @param previousPlan — BBPlan предыдущего мезоцикла
 * @param level — уровень атлета (beginner/intermediate/advanced/enhanced)
 * @param goal — цель нового мезо (cut → меньше прогрессия, mass → больше)
 */
export function extractMesocycleProgression(
  previousPlan: BBPlan,
  level: string = 'intermediate',
  goal: string = 'mass',
  /**
   * Аудит 2026-10 (G10): серия предыдущих мезоциклов (самый свежий первым,
   * previousPlan НЕ входит). Раньше дельта объёма была плоской —
   * aseDelta один раз, поэтому мезо #2 и мезо #10 получали +1/+2 сета
   * одинаково, и progressive overload между мезо не работал. Теперь дельта
   * КУМУЛЯТИВНА: сколько мезоциклов мышца тренировалась, столько базовых
   * шагов, но с предохранителем: суммарная добавка ≤ 50% коридора
   * (MRV−MEV), иначе кумуляция вывела бы мышцу за MRV.
   */
  priorPlans: BBPlan[] = [],
): MesocycleProgression {
  const peakWeights: Record<string, number> = {};
  const previousVolume: Record<string, number> = {};
  const previousExercises: string[] = [];
  const volumeDelta: Record<string, number> = {};
  const weightProgression: Record<string, number> = {};

  // Найти peak-week (неделя с максимальным объёмом, исключая deload/taper)
  const nonDeloadWeeks = previousPlan.weeks.filter(w => !w.deload && w.phase !== 'deload' && w.phase !== 'peaking');
  const peakWeek = nonDeloadWeeks.length > 0
    ? nonDeloadWeeks.reduce((max, w) => {
        const vol = w.sessions.flatMap(s => s.exercises).reduce((sum, e) => sum + e.sets, 0);
        const maxVol = max.sessions.flatMap(s => s.exercises).reduce((sum, e) => sum + e.sets, 0);
        return vol > maxVol ? w : max;
      })
    : previousPlan.weeks[0];

  // Извлечь peak weights и volume per muscle.
  // P0-C2 (мастер-план §3.3): peak weights берём ТОЛЬКО из peak-недели — раньше «самый
  // тяжёлый сет за все недели» мог прийти из делода/пика (псевдо-пик) и прогрессия
  // следующего мезо росла от случайной недели.
  const primaryPeakWeights: Record<string, number> = {};
  const fallbackPeakWeights: Record<string, number> = {};
  for (const w of previousPlan.weeks) {
    const isPeakWeek = w === peakWeek;
    for (const s of w.sessions) {
      for (const ex of s.exercises) {
        if ((ex as any).warmupActivator) continue;
        if (isPeakWeek) {
          // Peak weight: самый тяжёлый work set для каждой мышцы. Предпочитаем primary-базу
          // без высококоэффициентных машин (жим ногами/гакк), чтобы не раздуть workMax.
          const rawWeights = (ex.workSets || []).map(ws => Number(ws.weight)).filter(n => Number.isFinite(n) && n > 0);
          const topWeight = rawWeights.length > 0 ? Math.max(...rawWeights) : 0;
          if (topWeight > 0) {
            const nameLower = String(ex.exerciseName || ex.name || '').toLowerCase();
            const isHighRatioMachine = /жим.*ног|leg.?press|гакк|hack.?squat|смит|smith|тренаж|машин/i.test(nameLower)
              || (ex as any).exerciseType === 'isolation';
            if (ex.role === 'primary' && !isHighRatioMachine) {
              if (!primaryPeakWeights[ex.muscle] || topWeight > primaryPeakWeights[ex.muscle]) {
                primaryPeakWeights[ex.muscle] = topWeight;
              }
            } else if (!isHighRatioMachine || !primaryPeakWeights[ex.muscle]) {
              const adj = /жим.*ног|leg.?press/i.test(nameLower) ? Math.round((topWeight / 2.2) * 10) / 10 : topWeight;
              if (!fallbackPeakWeights[ex.muscle] || adj > fallbackPeakWeights[ex.muscle]) {
                fallbackPeakWeights[ex.muscle] = adj;
              }
            }
          }
        }
        // Volume: суммарные сеты per muscle за весь план
        previousVolume[ex.muscle] = (previousVolume[ex.muscle] || 0) + ex.sets;
        // Exercise names
        const name = ex.exerciseName || ex.name || '';
        if (name && !previousExercises.includes(name)) {
          previousExercises.push(name);
        }
      }
    }
  }
  for (const [m, w] of Object.entries(fallbackPeakWeights)) peakWeights[m] = w;
  for (const [m, w] of Object.entries(primaryPeakWeights)) peakWeights[m] = w;

  // Volume progression: +1-2 сета per muscle (зависит от level и goal)
  const baseDelta = goal === 'cut' ? 0 : goal === 'maintenance' ? 0 : level === 'beginner' ? 1 : level === 'enhanced' ? 2 : 1;
  // G10: кумулятивная дельта по серии мезоциклов + предохранитель по коридору
  // (MRV-MEV). Дедуплицируем по ссылке/подписи, чтобы previousPlan не считался дважды.
  const planSig = (p: BBPlan): string => {
    const id = (p as any).id || (p as any).savedAt || '';
    const firstNames = (p.weeks?.[0]?.sessions || []).flatMap((s) => (s.exercises || []).map((e) => e.name)).slice(0, 6).join('|');
    return `${id}:${p.weeks?.length || 0}:${firstNames}`;
  };
  const seenSigs = new Set<string>();
  const series: BBPlan[] = [];
  for (const p of [previousPlan, ...(Array.isArray(priorPlans) ? priorPlans : [])]) {
    if (!p || !Array.isArray(p.weeks)) continue;
    if (series.includes(p)) continue;
    const sig = planSig(p);
    if (sig !== ':0:' && seenSigs.has(sig)) continue;
    seenSigs.add(sig);
    series.push(p);
    if (series.length >= 12) break;
  }
  const mesoTrained = (muscle: string): number => series.reduce((n, p) => (
    p.weeks.some(w => (w.sessions || []).some(s => (s.exercises || []).some(e => e.muscle === muscle))) ? n + 1 : n
  ), 0);
  const exerciseStaleness: Record<string, number> = {};
  const allExNamesInPrev = new Set(previousExercises.map((x) => (x || '').trim().toLowerCase()).filter(Boolean));
  for (const exNorm of allExNamesInPrev) {
    let run = 0;
    for (const p of series) {
      const has = p.weeks.some((w) =>
        (w.sessions || []).some((s) =>
          (s.exercises || []).some((e) => (e.exerciseName || e.name || '').trim().toLowerCase() === exNorm),
        ),
      );
      if (has) run += 1;
      else break;
    }
    if (run > 0) exerciseStaleness[exNorm] = run;
  }
  for (const muscle of Object.keys(previousVolume)) {
    let delta = baseDelta * Math.max(1, mesoTrained(muscle));
    try {
      const lm = getVolumeLandmarks(level, muscle);
      if (lm && lm.mrv > lm.mev) {
        const cap = Math.floor((lm.mrv - lm.mev) * 0.5);
        delta = Math.min(delta, cap);
      }
    } catch { /* без ландмарта — кумулятивная дельта без предохранителя */ }
    volumeDelta[muscle] = delta;
  }

  // Weight progression: muscle-specific deltas.
  // BUG-FIX: раньше плоский +2.5/+5кг для ВСЕХ мышц — малые мышцы (бицепс, икры, предплечья)
  // не могут прогрессировать +5кг за мезоцикл. Теперь: малые мышцы +1.25кг, большие +2.5-5кг.
  const SMALL_MUSCLES = new Set(['biceps', 'triceps', 'forearms', 'calves', 'abs', 'traps', 'delt_front', 'delt_mid', 'delt_rear']);
  const baseWeightDelta = goal === 'cut' ? 0
    : goal === 'maintenance' ? 1.25
    : level === 'beginner' ? 2.5
    : level === 'enhanced' ? 5
    : level === 'advanced' ? 5
    : 2.5;
  for (const muscle of Object.keys(peakWeights)) {
    // Малые мышцы прогрессируют в 2 раза медленнее (Schoenfeld 2017: малые мышцы меньше силы генерируют)
    weightProgression[muscle] = SMALL_MUSCLES.has(muscle) ? Math.round(baseWeightDelta / 2 * 10) / 10 : baseWeightDelta;
  }

  // Needs deload: если предыдущий план был длинным (≥12 нед) или volume был высоким
  const totalSets = Object.values(previousVolume).reduce((sum, v) => sum + v, 0);
  const avgSetsPerMuscle = totalSets / Math.max(1, Object.keys(previousVolume).length);
  const needsDeload = previousPlan.weeks.length >= 12 || avgSetsPerMuscle > 80;

  return {
    peakWeights,
    previousVolume,
    previousExercises,
    volumeDelta,
    needsDeload,
    weightProgression,
    rirEscalation: rirEscalationFromPreviousPlan(previousPlan),
    exerciseStaleness,
  };
}

/**
 * Применить прогрессию к workMax: peak weight + progression delta.
 * @param workMax — текущий workMax (может быть пустым)
 * @param progression — данные из предыдущего мезо
 * @returns обновлённый workMax с прогрессией
 */
export function applyWeightProgression(
  workMax: Record<string, number>,
  progression: MesocycleProgression,
): Record<string, number> {
  const result = { ...workMax };
  for (const [muscle, peakW] of Object.entries(progression.peakWeights)) {
    const delta = progression.weightProgression[muscle] || 0;
    const progressed = peakW + delta;
    // Не снижать существующий workMax, только повышать
    if (!result[muscle] || result[muscle] < progressed) {
      result[muscle] = Math.round(progressed * 10) / 10;
    }
  }
  return result;
}

/**
 * Проверить, было ли упражнение в предыдущем мезоцикле.
 * Используется для rotation avoidance — понижаем приоритет повторов.
 */
export function wasInPreviousMeso(exerciseName: string, progression: MesocycleProgression): boolean {
  const name = (exerciseName || '').trim().toLowerCase();
  if (!name) return false;
  return progression.previousExercises.some(prev => {
    const p = (prev || '').trim().toLowerCase();
    if (!p) return false;
    return p === name || p.includes(name) || name.includes(p);
  });
}

/**
 * Рекомендация по объёму для мышцы с учётом предыдущего мезо.
 * @param muscle — целевая мышца
 * @param baseTarget — базовый target volume (из volume-landmarks)
 * @param progression — данные из предыдущего мезо
 * @param mrvCap — опциональный верхний потолок (MRV)
 * @returns скорректированный target volume
 */
export function applyVolumeProgression(
  muscle: string,
  baseTarget: number,
  progression: MesocycleProgression,
  mrvCap?: number,
): number {
  const delta = progression.volumeDelta[muscle] || 0;
  const raw = Math.round(baseTarget + delta);
  const nonNeg = Math.max(0, raw);
  return typeof mrvCap === 'number' && Number.isFinite(mrvCap) && mrvCap > 0 ? Math.min(nonNeg, Math.round(mrvCap)) : nonNeg;
}
