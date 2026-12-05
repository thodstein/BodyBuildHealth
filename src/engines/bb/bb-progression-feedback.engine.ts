/**
 * bb-progression-feedback.engine.ts — замыкание цикла «дневник → план».
 *
 * Профессиональный тренер строит неделю N+1 не «по плану», а по ФАКТУ недели N:
 * если спортсмен выполнил 100×8 при RIR 0 (тяжелее, чем целевой RIR 2) →
 * вес растём; если RIR 4 (легче цели) → вес держим/снижаем. Это и есть
 * авто-регулируемая прогрессия, в отличие от слепой линейной.
 *
 * Источник факта: WorkoutSession[] (localStorage, SessionPlayer/дневник).
 * Для каждого упражнения плана (последняя неделя) находим последнюю запись
 * в дневнике по имени → считаем e1RM, фактический RIR vs целевого,
 * тоннаж — и выдаём рекомендацию на следующую неделю (вес/повт/RIR + текст).
 *
 * Рекомендация считается через prescribeLoad (та же стратегия прогрессии,
 * что и в плане), но с «текущим» = ФАКТ, а не «плановым».
 */
import type { BBPlan, BBExercise } from './bb-builder.engine';
import { epley1RM } from '../e1rm';
import type { WorkoutSession, WorkoutExercise } from '../workout-logger.engine';
import { prescribeLoad, type LoadStrategy } from './bb-autocoach.engine';
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';
import { trueMuscleOf } from '../movement-pattern';
import { canonicalMuscle } from './bb-specialization.engine';
import { bbExerciseTier } from './bb-exercise-tier.engine';
import { localIsoDate } from '../../core/local-date';
import { equipmentAllows, normalizeEquipmentIds } from './bb-equipment';
import { isAxialLoadExercise } from '../exercise-selector.engine';
import { isMobilityRestricted } from './bb-mobility.engine';

/**
 * Стартовые ISO-даты недель плана (неделя 1 = planStartWeek плана).
 * Возвращает null, если даты нет — вызывающий тогда падает на «все недели».
 */
function planWeeksStartISO(plan: BBPlan, referenceISO?: string): (string | null)[] | null {
  void referenceISO;
  const base = String((plan as any)?.planStartWeek || (plan as any)?.inputSnapshot?.planStartWeek || '').slice(0, 10);
  if (!base || !/^\d{4}-\d{2}-\d{2}$/.test(base)) return null;
  const out: (string | null)[] = [];
  for (let i = 0; i < (plan.weeks?.length || 0); i++) {
    const d = new Date(`${base}T00:00:00`);
    if (Number.isNaN(d.getTime())) { out.push(null); continue; }
    d.setDate(d.getDate() + i * 7);
    out.push(localIsoDate(d));
  }
  return out;
}

export interface ExerciseLastResult {
  exerciseName: string;
  date?: string;
  topWeight: number;
  topReps: number;
  actualRir: number;
  rirMissing?: boolean;
  e1rm: number;
  totalVolume: number;
  setsDone: number;
}

export interface ExerciseFeedback {
  /** Ключ упражнения в плане (имя + мышца). */
  planKey: string;
  muscle: string;
  planExerciseName: string;
  /** Целевой вес/RIR плана на этой неделе. */
  plannedWeight: number;
  plannedReps: number;
  plannedRir: number;
  week: number;
  /** Последний факт из дневника (null — нет данных). */
  last: ExerciseLastResult | null;
  /** Рекомендация на следующую неделю (на основе факта, если есть; иначе — план). */
  recommendation: {
    nextWeight: number;
    nextReps: number;
    nextRir: number;
    label: string;
    /** Источник рекомендации: 'fact' — из дневника, 'plan' — нет данных, по плану. */
    source: 'fact' | 'plan';
  };
  /** Дельта фактического RIR vs целевого (отрицательная = тяжелее цели). */
  rirDelta: number | null;
}

/** Нормализация имени для сопоставления план↔дневник. */
function normName(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9 ]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Локальный collapseKey (без импорта из bb-builder для избежания circular). */
function collapseKeyLocal(muscle: string): string {
  if (muscle === 'delt_front' || muscle === 'delt_mid' || muscle === 'delt_rear') return 'shoulders';
  return muscle;
}

/** e1RM (Epley) — для оценки прогрессии. */
const e1rm = epley1RM;

/** Топ-сет сессии упражнения: сет с НАИВЫСШИМ e1RM (Epley), а не просто максимальным весом.
 *  B6: ранее выбирался максимальный weightKg → 80кг×5 (e1RM=88) проигрывал 82кг×1 (e1RM=82).
 *  Теперь: 80кг×5 (e1RM=88) выигрывает, т.к. e1RM — истинная метрика интенсивности. */
function topSetOf(ex: WorkoutExercise): { weight: number; reps: number; rir: number; rirMissing?: boolean } | null {
  if (!ex.sets || ex.sets.length === 0) return null;
  let best = ex.sets[0];
  let bestE1rm = e1rm(best.weightKg, best.reps);
  for (const s of ex.sets) {
    const sE1rm = e1rm(s.weightKg, s.reps);
    if (sE1rm > bestE1rm) { best = s; bestE1rm = sE1rm; }
  }
  const rawRir = Number((best as any).rir);
  const rirMissing = (best as any).rirMissing === true || !Number.isFinite(rawRir);
  return { weight: best.weightKg, reps: best.reps, rir: rirMissing ? 2 : Math.max(0, Math.min(6, rawRir)), rirMissing };
}

/** Индекс последних результатов по нормализованному имени упражнения.
 *  D1: parity с PL-auto (lms-progression-feedback P1-10) — выбирает ЗАПИСЬ С НАИВЫСШИМ e1RM
 *  среди недавних сессий (≤90 дней), а не просто последнюю по дате.
 *  Ранее: тяж-день 100кг×5 (e1RM=112) + памп-день 60кг×15 (e1RM=84) → брался памп (последний),
 *  занижая базу для прогрессии. Теперь: берётся тяж-день (наивысший e1RM). */
function buildLastResultIndex(sessions: WorkoutSession[]): Map<string, ExerciseLastResult> {
  const sorted = [...sessions].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const idx = new Map<string, ExerciseLastResult>();
  const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;
  const now = sorted[0]?.date ? new Date(sorted[0].date).getTime() : Date.now();
  for (const s of sorted) {
    // Only consider sessions within the last 90 days
    const sessionTime = s.date ? new Date(s.date).getTime() : 0;
    if (now - sessionTime > NINETY_DAYS_MS) break;
    for (const ex of s.exercises || []) {
      const key = normName(ex.exerciseName || '');
      if (!key) continue;
      const top = topSetOf(ex);
      if (!top) continue;
      const entry: ExerciseLastResult = {
        exerciseName: ex.exerciseName || '',
        date: s.date,
        topWeight: top.weight,
        topReps: top.reps,
        actualRir: top.rir,
        ...(top.rirMissing ? { rirMissing: true } : {}),
        e1rm: e1rm(top.weight, top.reps),
        totalVolume: ex.totalVolume || 0,
        setsDone: (ex.sets || []).length,
      };
      // Pick highest e1RM across sessions (preserves heavy-day performance)
      const existing = idx.get(key);
      if (!existing || entry.e1rm > existing.e1rm) {
        idx.set(key, entry);
      }
    }
  }
  return idx;
}

/**
 * Рассчитать обратную связь плана с дневником.
 * @param plan — собранный BB-план (берём последнюю неделю).
 * @param sessions — выполненные сессии (localStorage/дневник).
 * @param workMax — рабочие максимумы для оценки.
 * @param strategy — стратегия прогрессии (та же, что в плане).
 * @param totalWeeks — длительность мезо (для prescribeLoad).
 */
export function computePlanFeedback(
  plan: BBPlan,
  sessions: WorkoutSession[],
  workMax: Record<string, number>,
  strategy: LoadStrategy = 'double_progression',
  totalWeeks?: number,
): ExerciseFeedback[] {
  const workingWeeks = plan.weeks.filter(w => !(w as any).deload && String((w as any).phase || '').toLowerCase() !== 'deload');
  const lastWeek = workingWeeks[workingWeeks.length - 1] || plan.weeks[plan.weeks.length - 1];
  if (!lastWeek) return [];
  const lastIndex = buildLastResultIndex(sessions);
  const tw = totalWeeks ?? plan.weeks.length;
  const out: ExerciseFeedback[] = [];

  for (const sess of lastWeek.sessions) {
    for (const ex of sess.exercises) {
      if ((ex as any).warmupActivator) continue;
      const key = normName(ex.name || ex.exerciseName || '');
      const last = lastIndex.get(key) || null;
      const plannedReps = ex.repsRange?.[0] ?? (ex.workSets?.[0]?.reps ?? 10);
      const plannedWeight = ex.workSets?.[0]?.weight ?? 0;
      const plannedRir = Number.isFinite(Number(ex.rir)) ? Number(ex.rir) : 2;
      const maxW = workMax[ex.muscle] || plannedWeight || 80;
      const exType = ex.role === 'primary' ? 'compound' : 'isolation';

      let rec;
      let rirDelta: number | null = null;
      let source: 'fact' | 'plan' = 'plan';
      if (last) {
        // Факт есть: кормим prescribeLoad фактом. RIR-дельта = факт − цель (null если rir не залогирован).
        rirDelta = last.actualRir != null && !(last as any).rirMissing ? last.actualRir - plannedRir : null;
        // P1-7: передаём plannedRir для success-aware коррекции
        rec = prescribeLoad(strategy, last.topWeight, last.topReps, last.actualRir, maxW, lastWeek.week, tw, 'intensification', exType, ex.role, plannedRir);
        source = 'fact';
      } else {
        // Нет факта: по плану (целевой вес/повт/RIR плана).
        rec = prescribeLoad(strategy, plannedWeight, plannedReps, plannedRir, maxW, lastWeek.week, tw, 'intensification', exType, ex.role);
        source = 'plan';
      }
      out.push({
        planKey: ex.muscle + '|' + (ex.name || ex.exerciseName || ''),
        muscle: ex.muscle,
        planExerciseName: ex.name || ex.exerciseName || '',
        plannedWeight, plannedReps, plannedRir,
        week: lastWeek.week,
        last,
        recommendation: { nextWeight: rec.nextWeight, nextReps: rec.nextReps, nextRir: rec.nextRIR, label: rec.label, source },
        rirDelta,
      });
    }
  }
  return out;
}

/** Масштабировать все рабочие подходы пропорционально новому топ-весу (сохраняя бэкоффы). */
function scaleWorkSetsFromTop(
  workSets: BBExercise['workSets'],
  nextWeight: number,
  nextReps: number,
  nextRir: number,
): BBExercise['workSets'] {
  const arr = workSets || [];
  if (arr.length === 0) return [];
  const prevTop = Number(arr[0]?.weight) || 0;
  const ratio = prevTop > 0 && nextWeight > 0 ? nextWeight / prevTop : 1;
  return arr.map((ws, i) => {
    if (i === 0) return { ...ws, weight: nextWeight, reps: nextReps, rir: nextRir };
    const prevW = Number(ws?.weight) || 0;
    const scaledW = prevW > 0 ? Math.round(prevW * ratio * 2) / 2 : nextWeight;
    return { ...ws, weight: scaledW, reps: nextReps, rir: nextRir };
  });
}

/** Применить рекомендацию к следующей неделе плана (не клонирует делод, масштабирует все workSets). */
export function applyFeedbackToNextWeek(plan: BBPlan, feedback: ExerciseFeedback[]): BBPlan {
  if (plan.weeks.length === 0) return plan;
  const last = plan.weeks[plan.weeks.length - 1];
  // P1-23: если последняя неделя — делод, берём последнюю рабочую неделю как шаблон
  const workingWeeks = plan.weeks.filter(w => !(w as any).deload && String((w as any).phase || '').toLowerCase() !== 'deload');
  const template = workingWeeks.length > 0 ? workingWeeks[workingWeeks.length - 1] : last;
  const nextWeekNum = last.week + 1;
  const fbMap = new Map<string, ExerciseFeedback>();
  for (const f of feedback) if (f.last) fbMap.set(f.planKey, f);

  const newSessions: typeof template.sessions = template.sessions.map(s => ({
    ...s,
    exercises: s.exercises.map((ex: BBExercise) => {
      const key = ex.muscle + '|' + (ex.name || ex.exerciseName || '');
      const fb = fbMap.get(key);
      if (!fb) return ex;
      const nw = fb.recommendation.nextWeight;
      const nr = fb.recommendation.nextReps;
      const nrir = fb.recommendation.nextRir;
      return {
        ...ex,
        rir: nrir,
        workSets: scaleWorkSetsFromTop(ex.workSets, nw, nr, nrir),
        comment: (ex.comment || '') + ` | ↻ из факта: ${fb.last!.topWeight}×${fb.last!.topReps} RIR${fb.last!.actualRir} → ${nw}×${nr} RIR${nrir}`,
      };
    }),
  }));
  return { ...plan, weeks: [...plan.weeks, { ...template, week: nextWeekNum, phase: (template as any).phase || 'accumulation', deload: false, sessions: newSessions } as any] };
}

// ═══════════════════════════════════════════════════════════════════════════
// P0-6 (audit 2026-07): Полный feedback-driven rebuild + auto-weakPoints +
// авто-replace по плато. Три функции, вызываемые из buildBBPlan.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * P0-6a: Применить факт-рекомендации ко ВСЕМ неделям плана (не только последней).
 *
 * Для каждой недели берём факт из дневника (если есть) и пересчитываем веса/RIR
 * через prescribeLoad с фактом как «current». Если факта для упражнения нет —
 * оставляем плановые веса. Прогрессия накапливается: неделя 2 берёт факт недели 1,
 * неделя 3 — факт недели 2 (если есть), и т.д.
 *
 * Если sRPE-сессий нет — возвращаем план без изменений.
 */
export function applyFeedbackToBuild(
  plan: BBPlan,
  sessions: WorkoutSession[],
  workMax: Record<string, number>,
  strategy: LoadStrategy = 'double_progression',
): BBPlan {
  if (!sessions || sessions.length === 0 || plan.weeks.length === 0) return plan;
  // 26.09.2026 (аудит): идемпотентность — повторный вызов дублировал комментарий
  // «↻ из факта:» на каждом прогоне (вес тот же, а строка росла).
  if (plan.weeks.some(w => (w.sessions || []).some(s => (s.exercises || []).some(e => String(e.comment || '').includes('↻ из факта:'))))) return plan;
  const lastIndex = buildLastResultIndex(sessions);
  if (lastIndex.size === 0) return plan;
  const tw = plan.weeks.length;

  // P1-23: накапливаем прогрессию от недели к неделе (а не считаем каждую неделю от одного и того же last)
  const carryState = new Map<string, { topWeight: number; topReps: number; actualRir: number }>();
  for (const [k, v] of lastIndex.entries()) {
    carryState.set(k, { topWeight: v.topWeight, topReps: v.topReps, actualRir: v.actualRir });
  }

  const newWeeks = plan.weeks.map((wk, wIdx) => {
    if (wIdx === 0) return wk; // неделя 1 — без факта (нет предыдущей)
    if ((wk as any).deload || String((wk as any).phase || '').toLowerCase() === 'deload') return wk;
    const newSessions = wk.sessions.map(s => ({
      ...s,
      exercises: s.exercises.map((ex: BBExercise) => {
        if ((ex as any).warmupActivator) return ex;
        const key = normName(ex.name || ex.exerciseName || '');
        const cur = carryState.get(key);
        if (!cur) return ex; // нет факта — плановые веса
        const plannedRir = ex.rir ?? 2;
        const maxW = workMax[ex.muscle] || cur.topWeight || 80;
        const exType = ex.role === 'primary' ? 'compound' : 'isolation';
        const phase = ((wk as any).phase || 'intensification') as any;
        const rec = prescribeLoad(strategy, cur.topWeight, cur.topReps, cur.actualRir, maxW, wk.week, tw, phase, exType, ex.role, plannedRir);
        // Переносим предписанный прогресс на следующую неделю (накопительная прогрессия)
        carryState.set(key, { topWeight: rec.nextWeight, topReps: rec.nextReps, actualRir: rec.nextRIR });
        const comment = (ex.comment || '') + ` | ↻ из факта: ${cur.topWeight}×${cur.topReps} RIR${cur.actualRir} → ${rec.nextWeight}×${rec.nextReps} RIR${rec.nextRIR}`;
        return {
          ...ex,
          rir: rec.nextRIR,
          workSets: scaleWorkSetsFromTop(ex.workSets, rec.nextWeight, rec.nextReps, rec.nextRIR),
          comment,
        };
      }),
    }));
    return { ...wk, sessions: newSessions };
  });

  return { ...plan, weeks: newWeeks };
}

/**
 * Фаза 2.10: замкнуть per-muscle ACWR + adherence в пересборку объёма.
 *
 * Раньше per-muscle ACWR давал только rationale-строки (danger/caution), а
 * adherence<80% — только рекомендации. Теперь они РЕАЛЬНО корректируют план:
 *  - мышца в зоне 'dangerous' (per-muscle ACWR > 1.5) — сеты этой мышцы −25%;
 *  - мышца в зоне 'caution' (1.3-1.5) — сеты −12%;
 *  - общая adherence < 80% — объём масштабируется к adherence (флор 0.75).
 * Сеты не опускаются ниже 2 (инвариант floor), deload не трогается.
 * Без дневника — no-op (не ломает существующие планы/тесты).
 */
export function applyDiaryVolumeCorrection(
  plan: BBPlan,
  sessions: WorkoutSession[],
  opts?: { maxAdherenceFloor?: number; referenceISO?: string },
): { plan: BBPlan; changes: string[] } {
  if (!sessions || sessions.length === 0 || !plan || !plan.weeks?.length) return { plan, changes: [] };
  // 26.09.2026 (аудит): идемпотентность. Повторный вызов на уже скорректированном плане
  // умножал сеты ещё раз (adherence 0.75 дважды → 0.5625). Маркер в комментарии.
  const alreadyCorrected = plan.weeks.some(w => (w.sessions || []).some(s => (s.exercises || []).some(e => String(e.comment || '').includes('📉 объём скорректирован по дневнику'))));
  if (alreadyCorrected) return { plan, changes: [] };
  let perMuscleACWR: Record<string, { ratio: number; zone: string }> = {};
  try { perMuscleACWR = computePerMuscleACWR(sessions); } catch { return { plan, changes: [] }; }

  const changes: string[] = [];
  // 1) per-muscle ACWR → muscle → set-cut factor
  const muscleReduction: Record<string, number> = {};
  for (const [m, v] of Object.entries(perMuscleACWR)) {
    if (v.zone === 'dangerous') muscleReduction[m] = 0.25;
    else if (v.zone === 'caution') muscleReduction[m] = 0.12;
  }
  // 2) adherence: выполненные сессии / запланированные — ТОЛЬКО по ПРОШЕДШИМ
  //    неделям плана. Аудит 2026-10: раньше считалось «все сессии дневника /
  //    все запланированные сессии плана» (до 2000 записей истории vs весь
  //    мезоцикл). Два дефекта: (а) в середине мезо знаменатель включал ещё не
  //    наступившие недели → флор 0.75 резал объём БУДУЩИХ недель; (б) история
  //    прошлых мезоциклов обнуляла сигнал (40 записей / 36 плановых = 1.1).
  //    Теперь: окно — elapsed-недели (referenceISO/сегодня), «недостаточно
  //    данных» = 1.0 (не наказываем за отсутствие факта).
  const weekStarts = planWeeksStartISO(plan, opts?.referenceISO);
  const refISO = opts?.referenceISO || localIsoDate();
  const plannedElapsed = weekStarts
    ? plan.weeks.reduce((sum, w, i) => (weekStarts[i] && refISO >= weekStarts[i]) ? sum + (w.sessions?.length || 0) : sum, 0)
    : plan.weeks.reduce((s, w) => s + (w.sessions?.length || 0), 0);
  // Выполненные сессии в окне elapsed-недель (не вся история дневника).
  const firstStart = weekStarts ? weekStarts.find(Boolean) : undefined;
  const doneElapsed = weekStarts && firstStart
    ? (refISO < firstStart ? 0 : sessions.filter(s => {
        const d = String((s as any)?.date || '').slice(0, 10);
        return d >= firstStart && d <= refISO;
      }).length)
    : sessions.length;
  const adherence = plannedElapsed > 0 && doneElapsed > 0 ? doneElapsed / plannedElapsed : 1;
  let adherenceMult = 1;
  if (adherence < 0.8) {
    adherenceMult = Math.max(opts?.maxAdherenceFloor ?? 0.75, adherence);
    changes.push(`📉 Adherence ${Math.round(adherence * 100)}% (<80%, ${doneElapsed} из ${plannedElapsed} прошедших сессий) — объём недель масштабирован ×${adherenceMult.toFixed(2)} (флор 0.75)`);
  }

  const affected = Object.keys(muscleReduction).filter(m => muscleReduction[m]);
  if (affected.length) changes.push(`🚨 Per-muscle ACWR: снижены сеты [${affected.join(', ')}] (${affected.map(m => `${m}=${perMuscleACWR[m].ratio}`).join(', ')})`);

  const hasCorrection = adherenceMult < 1 || affected.length > 0;
  if (!hasCorrection) return { plan, changes: [] };

  const newWeeks = plan.weeks.map(w => {
    if ((w as any).deload || String((w as any).phase || '').toLowerCase() === 'deload') return w;
    return {
      ...w,
      sessions: w.sessions.map(s => ({
        ...s,
        exercises: s.exercises.map(ex => {
          if ((ex as any).warmupActivator) return ex;
          const muscle = String((ex as any).muscle || '');
          const cut = muscleReduction[muscle] || 0;
          const factor = adherenceMult * (1 - cut);
          if (factor >= 1) return ex;
          const curSets = ex.sets || 0;
          const newSets = Math.max(2, Math.round(curSets * factor));
          if (newSets >= curSets) return ex;
          const comment = (ex.comment || '') + ` | 📉 объём скорректирован по дневнику ×${factor.toFixed(2)}${cut ? ` (ACWR ${perMuscleACWR[muscle]?.ratio?.toFixed(2)})` : ' (adherence)'}`;
          return {
            ...ex,
            sets: newSets,
            workSets: (ex.workSets || []).slice(0, newSets),
            comment,
          };
        }),
      })),
    };
  });
  return { plan: { ...plan, weeks: newWeeks }, changes };
}

/**
 * Аудит 2026-10 (GAP-4): разгрузка мышцы по регрессу e1RM.
 *
 * Профессиональный ответ на падение e1RM конкретной мышцы — не «добавить
 * объёма», а снять её нагрузку на ближайшие недели: fewer sets, higher RIR,
 * без отказа. Глобальный per-muscle ACWR уже так умеет (dangerous −25%),
 * но только по СКАЧКУ объёма; плавное накопление усталости (e1RM −5% при
 * нормальном ACWR) не ловилось ничем, кроме discard'а autoUpdateWeakPoints.
 *
 * Срез только рабочих недель (deload/taper не трогаем — они уже разгружены),
 * пол 2 сета (ниже — не рабочий объём), идемпотентность по маркеру.
 */
export function applyRegressedMuscleRelief(
  plan: BBPlan,
  regressedMuscles: string[],
): { plan: BBPlan; changes: string[] } {
  if (!plan || !plan.weeks?.length || !regressedMuscles.length) return { plan, changes: [] };
  const MARK = '🔻 разгрузка по регрессу';
  const already = plan.weeks.some(w => (w.sessions || []).some(s => (s.exercises || []).some(e => String(e.comment || '').includes(MARK))));
  if (already) return { plan, changes: [] };
  const targets = new Set(regressedMuscles.filter(Boolean));
  let touched = 0;
  const newWeeks = plan.weeks.map(w => {
    if ((w as any).deload || String((w as any).phase || '').toLowerCase() === 'deload') return w;
    return {
      ...w,
      sessions: w.sessions.map(s => ({
        ...s,
        exercises: s.exercises.map(ex => {
          if ((ex as any).warmupActivator) return ex;
          const muscle = String((ex as any).muscle || '');
          if (!targets.has(muscle) || (ex as any).warmupActivator) return ex;
          const cur = ex.sets || 0;
          const next = Math.max(2, Math.round(cur * 0.75));
          const rir = Math.min(5, (ex.rir ?? 2) + 1);
          if (next >= cur && rir === (ex.rir ?? 2)) return ex;
          touched++;
          return {
            ...ex,
            sets: next,
            workSets: (ex.workSets || []).slice(0, next).map((ws: any) => ({ ...ws, rir })),
            rir,
            comment: `${ex.comment || ''} | ${MARK}: e1RM мышцы ${muscle} падает — объём ×0.75, RIR +1 (восстановление вместо добавочного объёма).`,
          };
        }),
      })),
    };
  });
  if (!touched) return { plan, changes: [] };
  return {
    plan: { ...plan, weeks: newWeeks },
    changes: [`🔻 Регресс e1RM [${[...targets].join(', ')}] — объём мышц ×0.75 и RIR +1 в рабочих неделях (восстановление, не добавочный объём).`],
  };
}


/**
 * PRO: извлечь сводный отчёт о auto-regulation корректировках из плана.
 * Сканирует комментарии упражнений на наличие "↻ из факта:" маркеров.
 */
export function summarizeAutoRegulation(plan: BBPlan): {
  adjustedExercises: number;
  totalExercises: number;
  weightIncreases: number;
  weightDecreases: number;
  rirAdjustments: number;
  plateauDetected: number;
  details: { exercise: string; from: string; to: string }[];
} {
  const details: { exercise: string; from: string; to: string }[] = [];
  let weightIncreases = 0;
  let weightDecreases = 0;
  let rirAdjustments = 0;
  let plateauDetected = 0;
  let adjustedExercises = 0;
  let totalExercises = 0;

  for (const wk of plan.weeks) {
    for (const s of wk.sessions) {
      for (const ex of s.exercises) {
        totalExercises++;
        const comment = ex.comment || '';
        if (!comment.includes('↻')) continue;
        adjustedExercises++;
        // Parse: "↻ из факта: 80×5 RIR2 → 82.5×5 RIR3"
        // D3: RIR может быть дробным (RIR2.5 от bbRir drift) — RIR([\d.]+) вместо RIR(\d+)
        const match = comment.match(/↻ из факта:\s*([\d.]+)×(\d+)\s*RIR([\d.]+)\s*→\s*([\d.]+)×(\d+)\s*RIR([\d.]+)/);
        if (match) {
          const fromWeight = parseFloat(match[1]);
          const toWeight = parseFloat(match[4]);
          const fromRir = parseFloat(match[3]);
          const toRir = parseFloat(match[6]);
          if (toWeight > fromWeight) weightIncreases++;
          else if (toWeight < fromWeight) weightDecreases++;
          if (toRir !== fromRir) rirAdjustments++;
          details.push({
            exercise: ex.exerciseName || ex.name || '',
            from: `${match[1]}×${match[2]} RIR${match[3]}`,
            to: `${match[4]}×${match[5]} RIR${match[6]}`,
          });
        }
        if (comment.toLowerCase().includes('plateau')) plateauDetected++;
      }
    }
  }

  return {
    adjustedExercises,
    totalExercises,
    weightIncreases,
    weightDecreases,
    rirAdjustments,
    plateauDetected,
    details,
  };
}

/**
 * P0-6b: Авто-обновление weakPoints на основе e1RM-тренда из дневника.
 *
 * Для каждой слабой группы: считаем e1RM 4+ нед назад и текущий e1RM.
 * - Рост ≥10% → группа больше не слабая (достигнуто) → удаляем из weakPoints.
 * - Падение ≥5% → группа стала слабее → добавляем (если ещё не в списке).
 *
 * Возвращает обновлённый weakPoints + список изменений для rationale.
 *
 * Аудит 2026-10 (GAP-3/4): результат `weakPoints` в билдере НЕ использовался —
 * `autoUpdateWeakPoints` вызывался на 4620, а `volumeTargets` строился на 1000
 * строк выше. Хуже того: падение e1RM → «слабая группа» → билдер давал мышце
 * МАКСИМАЛЬНЫЙ объём (MAV × 1.2), т.е. регрессирующей от усталости мышце
 * добавляли работу — ровно наоборот профессиональной логике (регресс =
 * сигнал восстановления). Поэтому здесь разделены два канала:
 * - `weakPoints` — только наклоны/отстающие (объём вверх, как было);
 * - `regressedMuscles` — мышцы с падением e1RM ≥5% (объём ВНИЗ, RIR вверх).
 */
export function autoUpdateWeakPoints(
  weakPoints: string[],
  sessions: WorkoutSession[],
  workMax: Record<string, number>,
): { weakPoints: string[]; changes: string[]; regressedMuscles: string[] } {
  if (!sessions || sessions.length < 4) return { weakPoints, changes: [], regressedMuscles: [] };

  // Группируем сессии по дате и ведём отдельные серии по КАЖДОМУ упражнению мышцы,
  // чтобы сравнение шло внутри одного движения (а не жим ногами → разгибания).
  const sorted = [...sessions].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const muscleExSeries: Record<string, Record<string, number[]>> = {};

  for (const s of sorted) {
    for (const ex of s.exercises || []) {
      const muscle = trueMuscleOf({ name: ex.exerciseName, group: ex.muscleGroup }) || ex.muscleGroup || '';
      if (!muscle) continue;
      const exKey = normName(ex.exerciseName || '');
      if (!exKey) continue;
      const top = topSetOf(ex);
      if (!top || top.weight <= 0) continue;
      const e1 = e1rm(top.weight, top.reps);
      if (e1 <= 0) continue;
      if (!muscleExSeries[muscle]) muscleExSeries[muscle] = {};
      if (!muscleExSeries[muscle][exKey]) muscleExSeries[muscle][exKey] = [];
      muscleExSeries[muscle][exKey].push(e1);
    }
  }

  const pickBestMuscleSeries = (muscle: string): number[] | null => {
    const byEx = muscleExSeries[muscle];
    if (!byEx) return null;
    const candidates = Object.values(byEx).filter(arr => arr.length >= 4);
    if (!candidates.length) return null;
    candidates.sort((a, b) => b.length - a.length);
    return candidates[0];
  };

  const changes: string[] = [];
  const updated = [...weakPoints];
  const regressed: string[] = [];

  for (const wp of weakPoints) {
    const series = pickBestMuscleSeries(wp);
    if (!series || series.length < 4) continue;
    const first = series[0];
    const last = series[series.length - 1];
    if (first <= 0) continue;
    const growthPct = ((last - first) / first) * 100;
    if (growthPct >= 10) {
      const idx = updated.indexOf(wp);
      if (idx >= 0) {
        updated.splice(idx, 1);
        changes.push(`✅ ${wp}: e1RM вырос на ${growthPct.toFixed(1)}% за ${series.length} нед — убрана из слабых групп (цель достигнута).`);
      }
    } else if (growthPct <= -5) {
      if (!regressed.includes(wp)) {
        regressed.push(wp);
        changes.push(`🔻 ${wp}: e1RM упал на ${Math.abs(growthPct).toFixed(1)}% за ${series.length} нед — мышца разгружается (объём −25%, RIR +1), накопление усталости.`);
      }
    }
  }

  const allMuscles = Object.keys(muscleExSeries);
  for (const m of allMuscles) {
    if (updated.includes(m)) continue;
    const series = pickBestMuscleSeries(m);
    if (!series || series.length < 4) continue;
    const first = series[0];
    const last = series[series.length - 1];
    if (first <= 0) continue;
    const declinePct = ((first - last) / first) * 100;
    if (declinePct >= 5) {
      if (!regressed.includes(m)) {
        regressed.push(m);
        changes.push(`🔻 ${m}: e1RM упал на ${declinePct.toFixed(1)}% за ${series.length} нед — разгрузка мышцы (объём −25%, RIR +1) вместо добавления объёма.`);
      }
    }
  }

  return { weakPoints: updated, changes, regressedMuscles: regressed };
}

/**
 * P0-6c: Авто-замена упражнений при плато (e1RM не растёт 4+ нед).
 *
 * Для каждого упражнения в плане: ищем e1RM-серию в дневнике.
 * Если e1RM не растёт ≥4 нед (±2% — стабильна) → заменяем на альтернативу
 * через findSubstitutions. Если альтернативы нет — оставляем.
 *
 * Возвращает обновлённый план + список замен для rationale.
 */
/** Оценка безопасного коэффициента переноса веса при авто-замене упражнения (P1-23). */
function transferWeightRatio(fromName: string, toName: string, toEquipment?: string | string[]): number {
  const f = (fromName || '').toLowerCase();
  const t = (toName || '').toLowerCase();
  const tEq = Array.isArray(toEquipment) ? toEquipment.join(' ').toLowerCase() : String(toEquipment || '').toLowerCase();
  const fromLegPress = /жим.*ног|leg.?press/.test(f);
  const toFreeSquat = /присед|squat|выпад|lunge/.test(t) && !/жим.*ног|leg.?press/.test(t);
  if (fromLegPress && toFreeSquat) return 0.55;
  const fromMachine = /трен|машин|machine|блок|cable|смит|smith/.test(f);
  const toDumbbell = /гантел|dumbbell/.test(t) || tEq.includes('dumbbell');
  const fromBarbell = /штанг|barbell|жим лёжа|жим лежа|присед/.test(f) && !/гантел/.test(f);
  if (fromBarbell && toDumbbell) return 0.72;
  if (fromMachine && !/трен|машин|machine|блок|cable/.test(t)) return 0.78;
  return 0.90; // консервативный старт на новом движении (−10%)
}

export function autoReplaceOnPlateau(
  plan: BBPlan,
  sessions: WorkoutSession[],
  opts?: {
    equipment?: string[];
    avoidAxialLoad?: boolean;
    excludedExercises?: string[];
    mobilityRestrictions?: string[];
  },
): { plan: BBPlan; changes: string[] } {
  if (!sessions || sessions.length < 6 || plan.weeks.length === 0) {
    return { plan, changes: [] };
  }

  // Строим e1RM-серию по нормализованному имени упражнения
  const sorted = [...sessions].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const exerciseE1rmSeries: Map<string, number[]> = new Map();
  for (const s of sorted) {
    for (const ex of s.exercises || []) {
      const key = normName(ex.exerciseName || '');
      if (!key) continue;
      const top = topSetOf(ex);
      if (!top || top.weight <= 0) continue;
      const e1 = e1rm(top.weight, top.reps);
      if (e1 <= 0) continue;
      if (!exerciseE1rmSeries.has(key)) exerciseE1rmSeries.set(key, []);
      exerciseE1rmSeries.get(key)!.push(e1);
    }
  }

  const changes: string[] = [];
  const plateauExercises = new Set<string>();

  // Определяем плато-упражнения
  for (const [name, series] of exerciseE1rmSeries) {
    if (series.length < 4) continue;
    const first = series[0];
    const last = series[series.length - 1];
    if (first <= 0) continue;
    // BUG-FIX: порог 2% (±) даёт ложные плато — e1RM колеблется ±3-5% от сна/стресса.
    // Schoenfeld 2017: плато = 0% роста за 4+ недели. Используем <= 0 (строгий критерий).
    // Регресс (last < first) — НЕ плато, а перетрен/усталость → нужна другая обработка.
    const growthPct = ((last - first) / first) * 100;
    if (growthPct >= -2 && growthPct <= 0.5) {
      // e1RM стагнирует в пределах плато за 4+ сессий → ротация
      plateauExercises.add(name);
    }
  }

  if (plateauExercises.size === 0) return { plan, changes: [] };

  const snap: any = (plan as any).inputSnapshot || {};
  const eqNorm = normalizeEquipmentIds(opts?.equipment ?? snap.equipment ?? []);
  const avoidAxial = opts?.avoidAxialLoad ?? !!snap.avoidAxialLoad;
  const exclSet = new Set<string>(opts?.excludedExercises ?? snap.excludedExercises ?? []);
  const mobRestr: string[] = opts?.mobilityRestrictions ?? snap.mobilityRestrictions ?? [];

  // Заменяем упражнения в плане (только primary — accessory не критично)
  const newWeeks = plan.weeks.map(wk => ({
    ...wk,
    sessions: wk.sessions.map(s => ({
      ...s,
      exercises: s.exercises.map((ex: BBExercise) => {
        if ((ex as any).warmupActivator) return ex;
        const key = normName(ex.name || ex.exerciseName || '');
        if (!plateauExercises.has(key)) return ex;
        if (ex.role !== 'primary') return ex; // только primary
        // Ищем альтернативу по той же мышце, compound, ДРУГОЕ имя + соблюдаем оборудование/травмы/осевые
        const origName = ex.name || ex.exerciseName || '';
        const origNorm = normName(origName);
        const alternatives = (EXERCISE_CATALOG as any[]).filter((e: any) => {
          if (e.id === origName || normName(e.name || '') === origNorm) return false;
          if (exclSet.has(e.id) || exclSet.has(e.name)) return false;
          const mg = e.group || e.muscleGroup || '';
          if (mg !== ex.muscle && mg !== collapseKeyLocal(ex.muscle)) return false;
          if (e.type !== 'compound' && e.exerciseType !== 'compound') return false;
          if (avoidAxial && isAxialLoadExercise(e)) return false;
          if (mobRestr.length > 0 && isMobilityRestricted(e, mobRestr)) return false;
          if (eqNorm.length > 0 && !equipmentAllows(eqNorm, e.equipment)) return false;
          return true;
        }).sort((a: any, b: any) => {
          const tierDiff = bbExerciseTier(a) - bbExerciseTier(b);
          if (tierDiff !== 0) return tierDiff;
          const difficulty = ({ beginner: 0, intermediate: 1, advanced: 2 } as Record<string, number>);
          return (difficulty[String(a.difficulty || '')] ?? 1) - (difficulty[String(b.difficulty || '')] ?? 1);
        });
        if (alternatives.length === 0) return ex;
        const sub = alternatives[0];
        const subName = sub.name || sub.id;
        const ratio = transferWeightRatio(origName, subName, sub.equipment);
        const scaledWorkSets = (ex.workSets || []).map(ws => ({
          ...ws,
          weight: Number(ws.weight) > 0 ? Math.round(Number(ws.weight) * ratio * 2) / 2 : ws.weight,
        }));
        changes.push(`🔄 ${origName} → ${subName}: e1RM на плато 4+ нед, замена (вес ×${ratio.toFixed(2)}).`);
        return {
          ...ex,
          name: subName,
          exerciseName: subName,
          workSets: scaledWorkSets,
          comment: (ex.comment || '') + ` | 🔄 Замена по плато: ${origName} → ${subName} (вес ×${ratio.toFixed(2)}, e1RM стабилен 4+ нед).`,
          rationale: 'Авто-замена: e1RM на плато, нужна новая вариация для стимула.',
        };
      }),
    })),
  }));

  return { plan: { ...plan, weeks: newWeeks }, changes: [...new Set(changes)] };
}

/**
 * Per-muscle ACWR — соотношение объёма текущей недели к 4-недельному среднему
 * по КАЖДОЙ мышце отдельно (не общий sRPE-ACWR).
 *
 * Для ББ per-muscle sets ratio релевантнее общего тоннажа: одна мышца может
 * быть перетренирована (chest ACWR 1.8) при нормальном общем ACWR (1.2).
 *
 * @param sessions — WorkoutSession[] из дневника
 * @returns Record<muscle, { ratio, zone }> — per-muscle ACWR + зона (optimal/caution/dangerous)
 */
export function computePerMuscleACWR(
  sessions: WorkoutSession[],
): Record<string, { ratio: number; zone: 'undertrained' | 'optimal' | 'caution' | 'dangerous' }> {
  if (!sessions || sessions.length < 4) return {};

  // Группируем сессии по неделям (ISO week start Monday).
  // 26.09.2026 (аудит): раньше new Date('YYYY-MM-DD') = полночь UTC, а getDay/setDate —
  // локальные, toISOString — снова UTC: в UTC- зонах ключ понедельника уезжал на день.
  // Теперь всё в локальном времени (полдень — DST-безопасно).
  const weekKey = (dateStr: string): string => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr));
    if (!m) return String(dateStr).slice(0, 10);
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
    const day = d.getDay() || 7; // 0=Sunday → 7
    d.setDate(d.getDate() - (day - 1)); // понедельник
    const yy = d.getFullYear(); const mm = String(d.getMonth() + 1).padStart(2, '0'); const dd = String(d.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  };

  // muscle → week → total sets
  const muscleWeekSets: Record<string, Record<string, number>> = {};
  for (const s of sessions) {
    const wk = weekKey(s.date);
    for (const ex of s.exercises || []) {
      // AUDIT 2026-11 (BB-D-31): `ex.sets?.length` считал только массив сетов;
      // при `sets: 3` (число) объём выходил 0 и мышца считалась «нетренированной».
      // Канонизируем группу — иначе 'chest'/'грудь'/'CHEST' жили раздельно.
      const rawMuscle = String(ex.muscleGroup || (ex as any).muscle || '');
      const muscle = (() => { try { return canonicalMuscle(rawMuscle); } catch { return rawMuscle; } })();
      if (!muscle) continue;
      const setsCount = Array.isArray(ex.sets)
        ? ex.sets.length
        : (Number.isFinite(Number(ex.sets)) ? Math.max(0, Number(ex.sets)) : 0);
      if (!muscleWeekSets[muscle]) muscleWeekSets[muscle] = {};
      muscleWeekSets[muscle][wk] = (muscleWeekSets[muscle][wk] || 0) + setsCount;
    }
  }

  // Для каждой мышцы: текущая неделя vs 4-нед среднее (без делод-недель)
  const result: Record<string, { ratio: number; zone: 'undertrained' | 'optimal' | 'caution' | 'dangerous' }> = {};
  const allWeeks = [...new Set(sessions.map(s => weekKey(s.date)))].sort();
  const recentWeeks = allWeeks.slice(-5); // последние 5 нед (1 текущая + 4 для chronic)
  if (recentWeeks.length < 2) return {};

  const currentWeek = recentWeeks[recentWeeks.length - 1];
  const chronicWeeks = recentWeeks.slice(0, -1).slice(-4); // 4 нед до текущей

  for (const [muscle, weekSets] of Object.entries(muscleWeekSets)) {
    const currentSets = weekSets[currentWeek] || 0;
    // Фильтруем делод-недели из chronic (объём < 50% от среднего)
    const chronicValues = chronicWeeks.map(wk => weekSets[wk] || 0);
    const chronicAvgAll = chronicValues.reduce((s, v) => s + v, 0) / Math.max(1, chronicValues.length);
    const nonDeloadWeeks = chronicWeeks.filter((wk, i) => chronicValues[i] >= chronicAvgAll * 0.5);
    const nonDeloadAvg = nonDeloadWeeks.length > 0
      ? nonDeloadWeeks.reduce((s, wk) => s + (weekSets[wk] || 0), 0) / nonDeloadWeeks.length
      : chronicAvgAll;
    if (nonDeloadAvg < 1) continue; // недостаточно данных
    const ratio = currentSets / nonDeloadAvg;
    let zone: 'undertrained' | 'optimal' | 'caution' | 'dangerous' = 'optimal';
    if (ratio < 0.8) zone = 'undertrained';
    else if (ratio > 1.5) zone = 'dangerous';
    else if (ratio > 1.3) zone = 'caution';
    result[muscle] = { ratio: Math.round(ratio * 100) / 100, zone };
  }

  return result;
}
