/**
 * bb-autocoach.engine.ts — PRO-ББ тренерские алгоритмы (загрузка стратегий, делод-протоколы,
 * RIR-drift, feeder-сеты, прогрессивная перегрузка, распределение упражнений по фазам).
 *
 * Вынесено из BbAutoConstructor.tsx для чистоты UI.
 */
import type { BBWeek, BBSession, BBExercise, BBPlan } from './bb-builder.engine';
import { defaultWorkMax } from './bb-builder.engine';
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';
import { PHASE_CONFIGS } from '../periodization';
import { classifyBackExercise } from './bb-back-quality.engine';
import { reconcileSchemeComments, reconcileSchemeCommentsIn } from './bb-scheme-comment-reconcile';

/* ──────────── BB phase ──────────── */
export type BBPhase = 'accumulation' | 'intensification' | 'deload' | 'peaking';

/* ──────────── Load strategies ──────────── */
export type LoadStrategy =
  | 'double_progression'
  | 'linear'
  | 'wave'
  | 'rpe_based'
  | 'top_set_backoff'
  | 'dynamic_double'
  | 'rep_goal'
  | 'step_loading';

export interface LoadStrategyPrescription {
  nextWeight: number;
  nextReps: number;
  nextRIR: number;
  label: string;
}

function prescribeLoadCore(
  strategy: LoadStrategy,
  currentWeight: number,
  currentReps: number,
  currentRIR: number,
  maxWeight: number,
  week: number,
  totalWeeks: number,
  phase: string,
  exType?: string,
  role?: 'primary' | 'accessory',
  /** P1-7 (audit 2026-07): целевой RIR плана. Если задан, prescribeLoad корректирует
   *  прогрессию по отклонению факта от цели: RIR≥planned+1 → +reps/+weight,
   *  RIR≤planned−2 → −5% weight (too heavy). */
  plannedRir?: number,
  /** Фаза 1.3: микрозагрузка — доступные микропластины (1.25 кг) для компаундов. */
  microPlates?: boolean,
  /** Опциональный прогресс внутри текущей фазы (для rpe_based). */
  phaseProgressOpts?: { phaseWeek?: number; phaseWeeksTotal?: number },
): LoadStrategyPrescription {
  // P1-7: success-aware коррекция по RIR-отклонению факта от цели.
  // Если plannedRir задан — корректируем прогрессию.
  if (plannedRir != null) {
    const rirDeviation = currentRIR - plannedRir;
    if (rirDeviation >= 2) {
      // Слишком легко (RIR на 2+ выше цели) → +1 rep или +weight
      return {
        nextWeight: currentWeight,
        nextReps: currentReps + 1,
        nextRIR: Math.max(0, plannedRir - 1),
        label: `Успех: RIR${currentRIR} > цели ${plannedRir} → +1 повтор`,
      };
    }
    if (rirDeviation <= -2) {
      // Слишком тяжело (RIR на 2+ ниже цели) → −5% weight, сохранить reps
      // Фаза 1.3: микрозагрузка — снижение к доступной пластине, а не жёсткие −5%.
      const plate = plateStepFor(exType, role, microPlates);
      const reduced = roundToPlate(currentWeight * 0.95, plate);
      return {
        nextWeight: reduced,
        nextReps: currentReps,
        nextRIR: Math.min(5, plannedRir + 1),
        label: `Перегруз: RIR${currentRIR} < цели ${plannedRir} → −5% вес`,
      };
    }
    // RIR в пределах ±1 от цели → нормальная прогрессия (fallthrough)
  }
  switch (strategy) {
    case 'double_progression': {
      // repCap зависит от типа упражнения: изоляция/кабель → выше repCap
      // (малые мышцы прогрессируют через повторы дольше до weight jump).
      // Compound: accumulation=12, intensification=8 (стандарт).
      // Isolation/cable: accumulation=15, intensification=12.
      const isIsol = exType === 'isolation' || exType === 'cable' || exType === 'machine' || role === 'accessory';
      let repCap: number;
      if (phase === 'peaking') {
        repCap = isIsol ? 10 : 6;
      } else if (currentReps > 15) {
        repCap = Math.max(isIsol ? 20 : 16, currentReps);
      } else {
        repCap = isIsol ? (phase === 'intensification' ? 12 : 15) : phase === 'intensification' ? 8 : 12;
      }
      if (currentReps < repCap) {
        return {
          nextWeight: currentWeight,
          nextReps: currentReps + 1,
          nextRIR: Math.max(0, currentRIR - 1),
          label: `Добейте ${currentReps + 1} повторов (цель ${repCap})`,
        };
      }
      const plate = plateStepFor(exType, role, microPlates);
      const safeJump = roundToPlate(currentWeight + plate, plate);
      const resetReps = phase === 'peaking' ? (isIsol ? 8 : Math.max(3, repCap - 2)) : Math.max(6, repCap - 4);
      return {
        nextWeight: safeJump,
        nextReps: resetReps,
        nextRIR: Math.max(0, currentRIR - 1),
        label: `Повысьте вес до ${safeJump} кг`,
      };
    }
    case 'linear': {
      const phaseMult = week < totalWeeks * 0.75 ? 1.0 : 0.5;
      const typeBase: Record<string, number> = {
        compound: 2.5,
        machine_compound: 1.5,
        cable: 1.25,
        machine: 1.0,
        isolation: 1.0,
        accessory: 0.5,
      };
      const baseIncr = typeBase[exType || 'compound'] ?? (role === 'accessory' ? 0.5 : 1.5);
      const plate = plateStepFor(exType, role, microPlates);
      const step = phaseMult < 1 ? Math.min(plate, Math.max(0.5, baseIncr * phaseMult)) : plate;
      const increment = Math.max(step, baseIncr * phaseMult);
      const roundedNext = roundToPlate(currentWeight + increment, step);
      return {
        nextWeight: roundedNext,
        nextReps: currentReps,
        nextRIR: Math.max(0, currentRIR - 1),
        label: `Линейная +${increment.toFixed(1)} кг/нед`,
      };
    }
    case 'wave': {
      const pos = (week - 1) % 3;
      const waveMult = pos === 0 ? 1.05 : pos === 1 ? 1.0 : 0.92;
      const plate = plateStepFor(exType, role, microPlates);
      return {
        nextWeight: roundToPlate(currentWeight * waveMult, plate),
        nextReps: currentReps,
        nextRIR: currentRIR,
        label: `Волновая: нед ${week}`,
      };
    }
    case 'rpe_based': {
      const phaseStartRir: Record<string, [number, number]> = {
        accumulation: [3, 1],
        intensification: [2, 0],
        peaking: [1, 0],
        deload: [4, 4],
      };
      const rirRange = phaseStartRir[phase] || [2, 0];
      const pw = phaseProgressOpts?.phaseWeek;
      const pt = phaseProgressOpts?.phaseWeeksTotal;
      const phaseProgress =
        pw != null && pt != null
          ? pt > 1
            ? Math.max(0, Math.min(1, (pw - 1) / (pt - 1)))
            : 0
          : totalWeeks > 1
            ? (week - 1) / (totalWeeks - 1)
            : 0;
      const targetRir = Math.max(0, Math.round(rirRange[0] - phaseProgress * (rirRange[0] - rirRange[1])));
      const rirDelta = currentRIR - targetRir;
      const weightMult = rirDelta >= 1 ? 1.025 : rirDelta <= -1 ? 0.97 : 1.0;
      return {
        nextWeight: Math.round(currentWeight * weightMult * 10) / 10,
        nextReps: currentReps,
        nextRIR: targetRir,
        label: `RPE: RIR ${currentRIR} → target ${targetRir}`,
      };
    }
    case 'top_set_backoff': {
      const plate = plateStepFor(exType, role, microPlates);
      const isPrimary = role === 'primary' || exType === 'compound';
      const step = isPrimary ? plate : Math.max(0.5, plate * 0.5);
      const stepUp = currentWeight > 0 ? roundToPlate(currentWeight + step, step) : currentWeight;
      const targetReps =
        phase === 'peaking' ? Math.max(4, Math.min(6, currentReps)) : Math.max(6, Math.min(10, currentReps));
      return {
        nextWeight: stepUp,
        nextReps: targetReps,
        nextRIR: Math.max(1, currentRIR),
        label: `Топ-сет ${stepUp}кг + бэк-офф −12%`,
      };
    }
    case 'dynamic_double': {
      const isIsol = exType === 'isolation' || exType === 'cable' || exType === 'machine' || role === 'accessory';
      const cap = isIsol ? 15 : phase === 'peaking' ? 6 : phase === 'intensification' ? 8 : 12;
      const plate = plateStepFor(exType, role, microPlates);
      if (currentReps >= cap) {
        const nextW = roundToPlate(currentWeight + plate, plate);
        return {
          nextWeight: nextW,
          nextReps: Math.max(5, cap - 3),
          nextRIR: currentRIR,
          label: `Динамическая 2×прогрессия → ${nextW}кг`,
        };
      }
      return {
        nextWeight: currentWeight,
        nextReps: currentReps + 1,
        nextRIR: Math.max(0, currentRIR - (week % 2 === 0 ? 1 : 0)),
        label: `Динамическая: +1 повтор в сете (${currentReps + 1})`,
      };
    }
    case 'rep_goal': {
      const isIsol = exType === 'isolation' || exType === 'cable' || role === 'accessory';
      const setGoal = isIsol ? 14 : 10;
      const plate = plateStepFor(exType, role, microPlates);
      if (currentReps >= setGoal) {
        const nextW = roundToPlate(currentWeight + plate, plate);
        return {
          nextWeight: nextW,
          nextReps: Math.max(6, setGoal - 3),
          nextRIR: currentRIR,
          label: `Rep Goal достигнут → ${nextW}кг`,
        };
      }
      return {
        nextWeight: currentWeight,
        nextReps: Math.min(setGoal, currentReps + 2),
        nextRIR: currentRIR,
        label: `Rep Goal: ${currentReps + 2} повторов`,
      };
    }
    case 'step_loading': {
      const stepInBlock = (week - 1) % 3;
      const plate = plateStepFor(exType, role, microPlates);
      if (week > 1 && stepInBlock === 0) {
        const nextW = roundToPlate(currentWeight + plate, plate);
        return {
          nextWeight: nextW,
          nextReps: Math.max(6, currentReps - 2),
          nextRIR: Math.max(1, currentRIR),
          label: `Step-loading шаг ${nextW}кг`,
        };
      }
      return {
        nextWeight: currentWeight,
        nextReps: currentReps + 1,
        nextRIR: currentRIR,
        label: `Step-loading: накопление повторов (${currentReps + 1})`,
      };
    }
    default:
      return { nextWeight: currentWeight, nextReps: currentReps, nextRIR: currentRIR, label: 'Продолжайте по плану' };
  }
}

/** Потолок веса по workMax: шаг пластины вниз, чтобы не превысить рабочий максимум. */
function clampPrescriptionToWorkMax(
  weight: number,
  maxWeight: number,
  exType?: string,
  role?: 'primary' | 'accessory',
  microPlates?: boolean,
): number {
  if (!Number.isFinite(weight) || weight <= 0) return weight;
  if (!Number.isFinite(maxWeight) || maxWeight <= 0) return weight;
  if (weight <= maxWeight + 1e-9) return weight;
  const step = plateStepFor(exType, role, microPlates);
  const safeStep = Number.isFinite(step) && step > 0 ? step : 2.5;
  const down = Math.floor((maxWeight + 1e-9) / safeStep) * safeStep;
  const cap = down > 0 ? down : maxWeight;
  return Math.min(weight, Math.round(cap * 10) / 10);
}

/**
 * Публичная обёртка prescribeLoad: считает стратегию и ГАРАНТИРУЕТ, что следующий вес
 * не превышает переданный `maxWeight` (workMax) — M-05/P1-4 аудита 2026-12-21.
 * Раньше параметр maxWeight объявлялся, но не читался: двойная прогрессия/линейная
 * могли уводить вес выше рабочего максимума на W2+.
 */
export function prescribeLoad(
  strategy: LoadStrategy,
  currentWeight: number,
  currentReps: number,
  currentRIR: number,
  maxWeight: number,
  week: number,
  totalWeeks: number,
  phase: string,
  exType?: string,
  role?: 'primary' | 'accessory',
  plannedRir?: number,
  microPlates?: boolean,
  phaseProgressOpts?: { phaseWeek?: number; phaseWeeksTotal?: number },
): LoadStrategyPrescription {
  const raw = prescribeLoadCore(
    strategy,
    currentWeight,
    currentReps,
    currentRIR,
    maxWeight,
    week,
    totalWeeks,
    phase,
    exType,
    role,
    plannedRir,
    microPlates,
    phaseProgressOpts,
  );
  const clamped = clampPrescriptionToWorkMax(raw.nextWeight, maxWeight, exType, role, microPlates);
  if (clamped === raw.nextWeight) return raw;
  return { ...raw, nextWeight: clamped, label: `${raw.label} (потолок workMax)` };
}

/** Округление веса к доступной пластине (микрозагрузка). */
export function roundToPlate(weight: number, plateStep: number = 2.5): number {
  if (!Number.isFinite(weight) || weight <= 0) return 0;
  const step = Number.isFinite(plateStep) && plateStep > 0 ? plateStep : 2.5;
  return Math.round((weight + 0.0001) / step) * step;
}

/** Пластиночный шаг для упражнения: compound/штанга → 2.5, микропластины → 1.25, изоляция/кабель/машина/подсобка → 1.0. */
export function plateStepFor(exType?: string, role?: 'primary' | 'accessory', microPlates = false): number {
  if (microPlates) return 1.25;
  const isLight =
    exType === 'isolation' ||
    exType === 'cable' ||
    exType === 'machine' ||
    exType === 'accessory' ||
    role === 'accessory';
  if (isLight) return 1.0;
  return 2.5;
}

/* ──────────── Deload protocols ──────────── */
export type DeloadType = 'pump' | 'neural' | 'full_rest' | 'mini';

export interface DeloadProtocol {
  type: DeloadType;
  volumeMultiplier: number;
  intensityMultiplier: number;
  rirTarget: number;
  repRange: [number, number];
  restSeconds: number;
  keepOriginalReps?: boolean;
  description: string;
  instructions: string;
}

export const DELOAD_PROTOCOLS: Record<DeloadType, DeloadProtocol> = {
  // Bell 2023 Delphi (PMID 37730925), Coleman 2024 (PMID 38274324), Rogerson 2024
  // (PMID 38499934): делод — управление усталостью, не обязательный стимул.
  // Coleman: полная неделя отдыха не улучшила гипертрофию, а сила стала хуже →
  // сохраняем паттерны и часть интенсивности. Rogerson: делод каждые 5.6±2.3 нед,
  // RIR↑, частота та же. Pancar 2026 (PMID 41730991): делод не навредил, бонуса нет.
  pump: {
    type: 'pump',
    volumeMultiplier: 0.5,
    intensityMultiplier: 0.75,
    rirTarget: 4,
    repRange: [10, 15],
    restSeconds: 75,
    description: 'Разгрузка (объём −50%)',
    instructions: '50% объёма, 75% веса, RIR 4, отдых 75с (Bell 2023).',
  },
  neural: {
    type: 'neural',
    volumeMultiplier: 0.4,
    intensityMultiplier: 0.7,
    rirTarget: 3,
    repRange: [3, 5],
    restSeconds: 180,
    description: 'Нейральная разгрузка',
    instructions: '40% объёма, 70% веса, отдых 3мин.',
  },
  full_rest: {
    type: 'full_rest',
    volumeMultiplier: 0.2,
    intensityMultiplier: 0.4,
    rirTarget: 5,
    repRange: [10, 12],
    restSeconds: 60,
    description: 'Полный отдых',
    instructions: '20% объёма, 40% веса.',
  },
  mini: {
    type: 'mini',
    volumeMultiplier: 0.7,
    intensityMultiplier: 0.92,
    rirTarget: 3,
    repRange: [6, 12],
    restSeconds: 120,
    keepOriginalReps: true,
    description: 'Мини-делоад',
    instructions: '70% объёма, 92% веса, RIR 3.',
  },
};

/**
 * Волна-2.3 (единая таблица делоада): ЕДИНСТВЕННЫЙ resolver BB-протокола
 * разгрузки. Раньше cycle-to-plan делал `DELOAD_PROTOCOLS[deloadType || 'pump']`
 * — неизвестный legacy-токен давал `undefined` (краш в applyDeloadToWeek).
 * Здесь: алиасы (pump/deload/full/full_rest/neural/mini), дефолт pump.
 * PL-таблица `getDeloadOverride` (phase-periodization) — отдельный домен
 * (repRange-оверрайды по PL-целям), НЕ дубль: BB-протокол описывает неделю
 * целиком (объём/интенсивность/RIR/отдых/repRange).
 */
export function resolveDeloadProtocol(type?: DeloadType | string): DeloadProtocol {
  const t = String(type || '')
    .toLowerCase()
    .trim();
  const alias: Record<string, DeloadType> = {
    pump: 'pump',
    deload: 'pump',
    разгрузка: 'pump',
    neural: 'neural',
    нейро: 'neural',
    нейральная: 'neural',
    full_rest: 'full_rest',
    full: 'full_rest',
    rest: 'full_rest',
    полный: 'full_rest',
    mini: 'mini',
    мини: 'mini',
  };
  const key = alias[t] || 'pump';
  return DELOAD_PROTOCOLS[key];
}

const DELOAD_SWAP_MAP: Record<string, string> = {
  'жим штанги лёжа': 'жим гантелей лёжа',
  'жим гантелей лёжа': 'жим в тренажёре',
  'жим стоя': 'жим гантелей сидя',
  'присед со штангой': 'жим ногами',
  'становая тяга': 'румынская тяга с гантелями',
  'тяга в наклоне': 'тяга верхнего блока',
  подтягивания: 'тяга верхнего блока',
  'армейский жим': 'жим гантелей сидя',
};

function findDeloadSwap(exName: string): string | null {
  const n = (exName || '').toLowerCase().trim();
  if (!n) return null;
  for (const [heavy, light] of Object.entries(DELOAD_SWAP_MAP)) {
    const h = heavy.toLowerCase();
    if (n.includes(h) || (n.length >= 6 && h.includes(n))) return light;
  }
  return null;
}

/**
 * Делоад недели. Волна-1.10 (Bell 2023 / Rogerson 2024 Delphi): упражнения
 * СОХРАНЯЮТСЯ на разгрузке — снижаются объём/интенсивность/RIR, частота и
 * выбор движений те же (моторный паттерн не меняется, техника не деградирует).
 * Pancar 2026: сам делод бонуса не даёт — это инструмент управления усталостью.
 * Свап на лёгкие варианты (DELOAD_SWAP_MAP) — только явный opt-in
 * `{ swapExercises: true }` (например, при суставных ограничениях/травмах).
 */
export function applyDeloadToWeek(week: BBWeek, protocol: DeloadProtocol, opts?: { swapExercises?: boolean }): BBWeek {
  const swapExercises = opts?.swapExercises === true;
  const w2 = JSON.parse(JSON.stringify(week)) as BBWeek;
  for (const s of w2.sessions) {
    for (const e of s.exercises) {
      if ((e as any).warmupActivator) continue;
      const minDeloadSets = 1;
      const swapName = swapExercises ? findDeloadSwap(e.exerciseName || e.name || '') : null;
      if (swapName) {
        const swapEx = (EXERCISE_CATALOG as any).find(
          (ex: any) =>
            (ex.name || '').toLowerCase().includes(swapName.toLowerCase()) ||
            swapName.toLowerCase().includes((ex.name || '').toLowerCase()),
        );
        if (swapEx) {
          e.name = swapEx.name;
          e.exerciseName = swapEx.name;
          e.muscle = swapEx.targetMuscle || e.muscle;
          if (!protocol.keepOriginalReps) e.repsRange = [protocol.repRange[0], protocol.repRange[1]];
          e.sets = Math.max(minDeloadSets, Math.round(e.sets * protocol.volumeMultiplier));
          e.rir = protocol.rirTarget;
          e.restSeconds = protocol.restSeconds;
          (e as any).tempoSpec = '2-0-1-0';
          const originalSets = e.workSets.slice();
          e.workSets = originalSets.slice(0, e.sets);
          while (e.workSets.length < e.sets) {
            e.workSets.push({
              ...(originalSets[originalSets.length - 1] || {
                reps: protocol.repRange[0],
                rir: protocol.rirTarget,
                weight: 0,
              }),
            });
          }
          for (const ws of e.workSets) {
            if (!protocol.keepOriginalReps) ws.reps = Math.round((protocol.repRange[0] + protocol.repRange[1]) / 2);
            ws.rir = protocol.rirTarget;
            ws.weight = Math.round(ws.weight * protocol.intensityMultiplier * 10) / 10;
            ws.restSeconds = protocol.restSeconds;
            (ws as any).tempo = '2-0-1-0';
            delete (ws as any).technique;
            delete (ws as any).miniSets;
          }
          if (typeof e.comment === 'string') {
            e.comment = e.comment
              .replace(/^\[[^\]]+\]\s*/i, `[Разгрузка${protocol.description ? ' · ' + protocol.description : ''}] `)
              .trim();
          }
          continue;
        }
      }
      e.sets = Math.max(minDeloadSets, Math.round(e.sets * protocol.volumeMultiplier));
      e.rir = protocol.rirTarget;
      e.restSeconds = protocol.restSeconds;
      (e as any).tempoSpec = '2-0-1-0';
      if (!protocol.keepOriginalReps) e.repsRange = [protocol.repRange[0], protocol.repRange[1]];
      const originalSets = e.workSets.slice();
      e.workSets = originalSets.slice(0, e.sets);
      while (e.workSets.length < e.sets) {
        e.workSets.push({
          ...(originalSets[originalSets.length - 1] || {
            reps: protocol.repRange[0],
            rir: protocol.rirTarget,
            weight: 0,
          }),
        });
      }
      for (const ws of e.workSets) {
        if (!protocol.keepOriginalReps) ws.reps = Math.round((protocol.repRange[0] + protocol.repRange[1]) / 2);
        ws.rir = protocol.rirTarget;
        ws.weight = Math.round(ws.weight * protocol.intensityMultiplier * 10) / 10;
        ws.restSeconds = protocol.restSeconds;
        (ws as any).tempo = '2-0-1-0';
        delete (ws as any).technique;
        delete (ws as any).miniSets;
      }
      if (typeof e.comment === 'string') {
        e.comment = e.comment
          .replace(/^\[[^\]]+\]\s*/i, `[Разгрузка${protocol.description ? ' · ' + protocol.description : ''}] `)
          .trim();
      }
    }
  }
  return w2;
}

/* ──────────── Волна 5.3: структурные флаги разгрузки ──────────── */
/** Legacy-паттерн deload-маркера в комментарии. Единственный сайт парсинга:
 *  фолбэк для планов из storage (флаг `isDeloadLike` появился в Волне 5.3).
 *  Свежие планы несут структурный флаг — потребители читают его. */
export const DELOAD_COMMENT_RE = /разгруз|deload/i;

/**
 * Волна 5.3 (BB-AUTO-EXHAUSTIVE-PRO): единый детектор недели-разгрузки.
 * Структурные признаки — `isDeloadLike` (писут билдер/cycle-to-plan/autocoach/
 * overreaching-проход), `deload`-флаг и `phase==='deload'`. Комментарий —
 * ТОЛЬКО legacy-фолбэк для планов из storage (раньше 4 сайта финализатора
 * парсили `/разгруз|deload/` каждый сам).
 */
export function isDeloadLikeWeek(week: BBWeek): boolean {
  const w = week as BBWeek & Record<string, unknown>;
  if (w.isDeloadLike === true || w.deload === true) return true;
  if (String(w.phase || '').toLowerCase() === 'deload') return true;
  return ((w.sessions || []) as BBSession[]).some((session) =>
    (session.exercises || []).some((exercise) => DELOAD_COMMENT_RE.test(String((exercise as any).comment || ''))),
  );
}

/* ──────────── RIR drift within phase ──────────── */
/**
 * RIR дрейф внутри фазы: RIR снижается на 1 каждые N недель внутри фазы.
 * ЕДИНАЯ формула с bbRir (bb-builder): drift = floor(weekInPhase/2) —
 * W2→−1, W4→−2 (дрейф каждые 2 недели). Ранее использовалось
 * floor((weekInPhase-1)/2), что давало медленнее снижение и рассинхрон с bbRir.
 * @param baseRir — базовый RIR фазы (из PHASE_RIR)
 * @param weekInPhase — номер недели внутри текущей фазы (1-based)
 * @param phaseWeeks — общая длительность фазы
 */
export function rirDrift(baseRir: [number, number], weekInPhase: number, phaseWeeks: number): number {
  const [start, end] = baseRir;
  if (phaseWeeks <= 1) return start;
  const drift = Math.floor(weekInPhase / 2); // единая формула с bbRir
  return Math.max(end, start - drift);
}

/* ──────────── Intensity techniques (P6) — КАНОНИЧЕСКИЙ РЕЕСТР ДВИЖКА ──────────── */
// UI-каталог расширенных техник — `bb-intensity-techniques.ts` (bfr, lengthened_partials и т.д.)
// Bridge отображения — `bb-technique-display.ts` (обе системы имён).
/**
 * Реальные intensity techniques, применяемые к финальному подходу упражнения.
 * Каждая техника модифицирует reps/tempo/weight/notes упражнения.
 *
 * rest_pause: 1×8+15s+1×3-4+15s+1×3-4 = 1 «сет» из 14-16 reps
 * drop_set: 1×10+30s+1×6(-20%)+30s+1×4(-20%) = 1 «сет» из 20 reps
 * myo_reps: 1×12-15+3-5 mini-сетов × 3-5 reps (5с отдых) = 21-30 reps
 * pause_rep: +2-3с пауза в нижней точке (модифицирует tempo)
 * mechanical_drop: смена угла без отдыха
 *
 * Волна 5.5 (BB-AUTO-EXHAUSTIVE-PRO): философия — ТАЙМ-ЭФФЕКТИВНОСТЬ, не
 * превосходство. Sødal 2023 (drop-set ≈ традиционные подходы: SMD 0.155,
 * 95% CI −0.199..0.509, p=0.392 — разницы нет),
 * Havers 2026 / Tsartsapakis 2026 (rest-pause — небольшой плюс при равном
 * числе сетов), Enes 2025 (темп/техника минимально влияют при равном усилии).
 */
export type IntensityTechnique =
  'rest_pause' | 'drop_set' | 'myo_reps' | 'pause_rep' | 'mechanical_drop' | 'negative' | 'twenty_ones' | 'none';

export interface IntensityTechniqueMeta {
  type: IntensityTechnique;
  label: string;
  appliesTo: ('compound' | 'isolation' | 'accessory')[];
  /** Фазы, в которых техника уместна */
  phases: BBPhase[];
  /** Описание для UI */
  description: string;
}

export const INTENSITY_TECHNIQUES: Record<IntensityTechnique, IntensityTechniqueMeta> = {
  none: {
    type: 'none',
    label: 'Без техники',
    appliesTo: ['compound', 'isolation', 'accessory'],
    phases: ['accumulation', 'intensification', 'deload', 'peaking'],
    description: 'Стандартное выполнение.',
  },
  rest_pause: {
    type: 'rest_pause',
    label: 'Rest-pause',
    appliesTo: ['compound', 'isolation'],
    phases: ['intensification'],
    description:
      'Финальный сет: 1×8 → 15с отдых → 1×3-4 → 15с → 1×3-4. Итого 14-16 reps в 1 «сете». Тайм-эффективность: больше объёма за то же время (Sødal 2023: SMD 0.155, 95% CI −0.199..0.509, p=0.392 — разницы нет).',
  },
  drop_set: {
    type: 'drop_set',
    label: 'Drop-set',
    appliesTo: ['isolation', 'accessory'],
    phases: ['intensification', 'accumulation'],
    description:
      'Финальный сет: 1×10 → -20% веса → 1×6 → -20% → 1×4. 3 дропа без полного отдыха. Гипертрофия ≈ традиционным подходам (Sødal 2023: SMD 0.155, 95% CI −0.199..0.509, p=0.392) — экономия времени, не превосходство.',
  },
  myo_reps: {
    type: 'myo_reps',
    label: 'Myo-reps',
    appliesTo: ['isolation', 'accessory'],
    phases: ['accumulation', 'intensification'],
    description:
      '1×12-15 (активация) → 5с × 3-5 mini-сетов по 3-5 reps. Итого 21-30 reps. Тайм-эффективность: меньше «полных» подходов, стимул сопоставим.',
  },
  pause_rep: {
    type: 'pause_rep',
    label: 'Pause-rep',
    appliesTo: ['compound', 'isolation'],
    phases: ['accumulation', 'intensification', 'peaking'],
    description: 'Пауза 1-3с в нижней точке каждого повторения (модифицирует tempo).',
  },
  mechanical_drop: {
    type: 'mechanical_drop',
    label: 'Mechanical drop',
    appliesTo: ['compound', 'isolation'],
    phases: ['intensification', 'peaking'],
    description: 'Смена угла/хвата без отдыха: наклон → горизонт → снизу (для жима).',
  },
  negative: {
    type: 'negative',
    label: 'Негативы (3-4с)',
    appliesTo: ['compound', 'isolation', 'accessory'],
    phases: ['accumulation', 'intensification'],
    description:
      'Эксцентрик 3-4с на каждом повторении; последние 1-2 повтора — с полным контролем (Schoenfeld 2021: растянутая фаза → гипертрофия).',
  },
  twenty_ones: {
    type: 'twenty_ones',
    label: '21s (7-7-7)',
    appliesTo: ['isolation'],
    phases: ['accumulation', 'intensification'],
    description:
      'Один подход = 21 повтор: 7 нижних частичных + 7 верхних частичных + 7 полных. Классика для бицепса (пик и объём).',
  },
};

/** Дефолтные техники по фазам (для primary упражнений).
 *  P0-2 (audit 2026-07): accumulation → 'none' (раньше 'pause_rep').
 *  Накопление идёт через ПРОГРЕССИЮ ОБЪЁМА, а не через pause_rep на ВСЕх primary —
 *  pause_rep повышает RPE без роста процентов и истощает восстановление в 8-12 нед мезо
 *  (Grgic 2021 failure-set frequency; Helms 2018). Техники — только в intensification/peaking. */
export const DEFAULT_TECHNIQUE_BY_PHASE: Record<BBPhase, IntensityTechnique> = {
  accumulation: 'none',
  intensification: 'rest_pause',
  peaking: 'none',
  deload: 'none',
};

/**
 * Применить intensity technique к упражнению. Модифицирует workSets + comments.
 * Не меняет sets/rir (они фазо-корректные из buildSession) — только reps/tempo/notes.
 */
/** Техники, реализуемые applyIntensityTechniqueToExercise, но не входящие в базовый
 *  авто-каталог IntensityTechnique (выбираются явно: rep-schemes/UI). */
type ExtendedTechnique = 'lengthened_partials' | 'rest_pause_cluster';

function applyIntensityTechniqueToExercise(
  e: BBExercise,
  technique: IntensityTechnique | ExtendedTechnique,
  _phase: BBPhase,
): void {
  if (technique === 'none' || e.workSets.length === 0) return;
  const lastSet = e.workSets[e.workSets.length - 1];
  const baseWeight = lastSet.weight;
  const baseReps = lastSet.reps;

  switch (technique) {
    case 'rest_pause': {
      // 1×8+15s+1×3-4+15s+1×3-4 — сохраняем в miniSets + маркируем lastSet.technique
      // (workSets.length остаётся равным e.sets, чтобы syncBBPlanSetShape не срезал технику).
      lastSet.technique = 'rest_pause';
      (lastSet as any).miniSets = [
        { reps: 3, rir: lastSet.rir, weight: baseWeight, tempo: '2-0-1-0', restSeconds: 15 },
        { reps: 3, rir: lastSet.rir, weight: baseWeight, tempo: '2-0-1-0', restSeconds: 15 },
      ];
      if (!e.comment || !e.comment.includes('Rest-pause')) {
        e.comment = (e.comment || '') + (e.comment ? ' · ' : '') + '🎯 Rest-pause финальный сет (1× + 15с×3 + 15с×3)';
      }
      break;
    }
    case 'drop_set': {
      // 1×10 → (0-5с сброс) −20% → 1×6 → −20% → 1×4 (Sødal 2023: SMD 0.155, p=0.392 — без превосходства)
      const dsRir = Math.min(1, lastSet.rir);
      lastSet.technique = 'drop_set';
      (lastSet as any).miniSets = [
        { reps: 6, rir: dsRir, weight: Math.round(baseWeight * 0.8 * 10) / 10, tempo: '2-0-1-0', restSeconds: 5 },
        { reps: 4, rir: dsRir, weight: Math.round(baseWeight * 0.64 * 10) / 10, tempo: '2-0-1-0', restSeconds: 5 },
      ];
      if (!e.comment || !e.comment.includes('Drop-set')) {
        e.comment = (e.comment || '') + (e.comment ? ' · ' : '') + '🎯 Drop-set (−20%×2 без паузы, экономия времени)';
      }
      break;
    }
    case 'myo_reps': {
      // 1×12-15 (активация — последний set) + 4 mini-сета × 4 reps × 5с отдых
      const miniCount = 4;
      lastSet.technique = 'myo_rep';
      (lastSet as any).miniSets = Array.from({ length: miniCount }, () => ({
        reps: 4,
        rir: lastSet.rir,
        weight: baseWeight,
        tempo: '1-0-1-0',
        restSeconds: 5,
      }));
      if (!e.comment || !e.comment.includes('Myo-reps')) {
        e.comment = (e.comment || '') + (e.comment ? ' · ' : '') + `🎯 Myo-reps (×${miniCount} mini)`;
      }
      break;
    }
    case 'pause_rep': {
      // Модифицируем tempo всех подходов: +2с в нижней точке (tempo[1])
      for (const ws of e.workSets) {
        const tParts = (ws.tempo || '2-1-1-0').split('-');
        if (tParts.length === 4) {
          tParts[1] = String(Math.max(1, parseInt(tParts[1] || '1') + 2));
          ws.tempo = tParts.join('-');
        }
      }
      lastSet.technique = 'pause_rep';
      if (!e.comment || !e.comment.includes('Pause-rep')) {
        e.comment = (e.comment || '') + (e.comment ? ' · ' : '') + '🎯 Pause-rep (пауза 2-3с в нижней точке)';
      }
      break;
    }
    case 'mechanical_drop': {
      // 2 смены угла/хвата без отдыха на финальном сете
      lastSet.technique = 'mechanical_drop';
      (lastSet as any).miniSets = [
        { reps: Math.max(6, baseReps - 2), rir: lastSet.rir, weight: baseWeight, tempo: '2-0-1-0', restSeconds: 0 },
        { reps: Math.max(6, baseReps - 4), rir: lastSet.rir, weight: baseWeight, tempo: '2-0-1-0', restSeconds: 0 },
      ];
      if (!e.comment || !e.comment.includes('Mechanical drop')) {
        e.comment = (e.comment || '') + (e.comment ? ' · ' : '') + '🎯 Mechanical drop (смена угла)';
      }
      break;
    }
    case 'negative': {
      // Негативы: эксцентрик 3-4с на всех подходах (темп 4-2-1-0),
      // последний подход — до «отказа» в растянутой фазе с контролем.
      for (const ws of e.workSets) {
        ws.tempo = '4-2-1-0';
      }
      lastSet.technique = 'negative';
      if (!e.comment || !e.comment.includes('Негативы')) {
        e.comment =
          (e.comment || '') +
          (e.comment ? ' · ' : '') +
          '🎯 Негативы: 3-4с опускание, последние 1-2 повтора с контролем';
      }
      break;
    }
    case 'twenty_ones': {
      // 21s: только бицепс-изоляции (7 нижних + 7 верхних + 7 полных).
      // На другие мышцы техника не навешивается (методика бицепса).
      if (e.muscle !== 'biceps') break;
      lastSet.technique = 'twenty_ones';
      lastSet.reps = 21;
      lastSet.tempo = '2-1-1-0';
      if (!e.comment || !e.comment.includes('21s')) {
        e.comment = (e.comment || '') + (e.comment ? ' · ' : '') + '🎯 21s: 7 нижних + 7 верхних + 7 полных повторов';
      }
      break;
    }
    case 'lengthened_partials': {
      // Частичные в растянутой позиции (Wolf 2023/2025, Pedrosa) — сразу после
      // отказа без паузы тем же весом в нижней половине амплитуды.
      lastSet.technique = 'lengthened_partials';
      (lastSet as any).miniSets = [
        { reps: 6, rir: 0, weight: baseWeight, tempo: '2-1-1-0', restSeconds: 0, technique: 'lengthened_partials' },
      ];
      if (!e.comment || !e.comment.includes('Lengthened')) {
        e.comment =
          (e.comment || '') +
          (e.comment ? ' · ' : '') +
          '🧩 Lengthened partials: сразу после отказа тем же весом в растянутой позиции';
      }
      break;
    }
    case 'rest_pause_cluster': {
      // Кластерный rest-pause (Haff): 2+2+2 повтора с 15с отдыха — сила + качество техники.
      lastSet.technique = 'rest_pause_cluster';
      (lastSet as any).miniSets = [
        {
          reps: 2,
          rir: lastSet.rir,
          weight: baseWeight,
          tempo: '2-0-1-0',
          restSeconds: 15,
          technique: 'rest_pause_cluster',
        },
        {
          reps: 2,
          rir: lastSet.rir,
          weight: baseWeight,
          tempo: '2-0-1-0',
          restSeconds: 15,
          technique: 'rest_pause_cluster',
        },
      ];
      if (!e.comment || !e.comment.includes('Кластер')) {
        e.comment = (e.comment || '') + (e.comment ? ' · ' : '') + '🎯 Кластерный rest-pause: 2+2+2 с 15с отдыха';
      }
      break;
    }
  }
  // Волна-1.7 (темп-конвейер): техника меняет workSets[].tempo — синхронизируем
  // tempoSpec, иначе карточки/печать показывают старый темп (расхождение каналов).
  const firstTempo = e.workSets[0]?.tempo;
  if (firstTempo) (e as any).tempoSpec = firstTempo;
}

/* ──────────── Feeder sets ──────────── */
export interface FeederSet {
  muscle: string;
  exercise: string;
  sets: number;
  reps: number;
  notes: string;
}

/**
 * Feeder-сеты для слабых групп — ежедневная низкообъёмная высокочастотная работа.
 *
 * D1 (мастер-план §3.2): `equipment` больше не игнорируется — вариант фидера выбирается
 * под доступный инвентарь (гантели/штанга/блок/машина/резинка/свой вес). Без данных об
 * оборудовании (`[]`) поведение прежнее (первый вариант) — обратная совместимость.
 */
export function suggestFeeders(weakPoints: string[], equipment: string[]): FeederSet[] {
  const feeders: FeederSet[] = [];
  const pick = (variants: Array<{ needs: string[]; set: FeederSet }>): FeederSet | null => {
    if (!equipment || equipment.length === 0) return variants[0].set;
    const eq = new Set(equipment.map((e) => String(e).toLowerCase()));
    const hit = variants.find((v) => v.needs.some((n) => n === 'any' || eq.has(n)));
    return hit ? hit.set : null;
  };
  const add = (v: FeederSet | null) => {
    if (v) feeders.push(v);
  };
  for (const wp of weakPoints) {
    switch (wp) {
      case 'calves':
        add(
          pick([
            {
              needs: ['any'],
              set: {
                muscle: 'calves',
                exercise: 'Подъём на носки стоя',
                sets: 3,
                reps: 15,
                notes: 'Каждый день по 3×15. Разные углы стоп.',
              },
            },
          ]),
        );
        break;
      case 'abs':
        add(
          pick([
            {
              needs: ['any'],
              set: {
                muscle: 'abs',
                exercise: 'Скручивания',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15. Медленно, пиковое сокращение вверху. Прогрессия: +2 повт/нед.',
              },
            },
          ]),
        );
        break;
      case 'arms':
      case 'biceps':
        add(
          pick([
            {
              needs: ['dumbbell'],
              set: {
                muscle: 'biceps',
                exercise: 'Сгибания рук с гантелью (лёгкий вес)',
                sets: 3,
                reps: 12,
                notes: 'Ежедневно 3×12, RIR 3, гантель 10-15 кг.',
              },
            },
            {
              needs: ['barbell'],
              set: {
                muscle: 'biceps',
                exercise: 'Сгибания рук со штангой (лёгкий вес)',
                sets: 3,
                reps: 12,
                notes: 'Ежедневно 3×12, RIR 3, пустой гриф/10-15 кг.',
              },
            },
            {
              needs: ['cable'],
              set: {
                muscle: 'biceps',
                exercise: 'Сгибания рук на нижнем блоке (лёгкий)',
                sets: 3,
                reps: 12,
                notes: 'Ежедневно 3×12, RIR 3.',
              },
            },
            {
              needs: ['band'],
              set: {
                muscle: 'biceps',
                exercise: 'Сгибания рук с резинкой (лёгкая)',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3.',
              },
            },
          ]),
        );
        break;
      case 'triceps':
        add(
          pick([
            {
              needs: ['cable'],
              set: {
                muscle: 'triceps',
                exercise: 'Разгибания рук на блоке (лёгкий)',
                sets: 3,
                reps: 12,
                notes: 'Ежедневно 3×12, RIR 3, смена рукояти.',
              },
            },
            {
              needs: ['dumbbell'],
              set: {
                muscle: 'triceps',
                exercise: 'Разгибания рук с гантелью из-за головы (лёгкий)',
                sets: 3,
                reps: 12,
                notes: 'Ежедневно 3×12, RIR 3.',
              },
            },
            {
              needs: ['bodyweight'],
              set: {
                muscle: 'triceps',
                exercise: 'Отжимания узким хватом (с колен)',
                sets: 3,
                reps: 12,
                notes: 'Ежедневно 3×12, RIR 3.',
              },
            },
          ]),
        );
        break;
      case 'side_delts':
      case 'delt_mid':
      case 'shoulders':
        add(
          pick([
            {
              needs: ['dumbbell'],
              set: {
                muscle: 'shoulders',
                exercise: 'Махи гантелями в стороны',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3. Не заваливать корпус.',
              },
            },
            {
              needs: ['cable'],
              set: {
                muscle: 'shoulders',
                exercise: 'Махи в стороны на блоке',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3.',
              },
            },
            {
              needs: ['band'],
              set: {
                muscle: 'shoulders',
                exercise: 'Махи в стороны с резинкой',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3.',
              },
            },
          ]),
        );
        break;
      case 'delt_front':
        add(
          pick([
            {
              needs: ['dumbbell'],
              set: {
                muscle: 'shoulders',
                exercise: 'Подъём гантелей перед собой',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3. Поочерёдно или одновременно.',
              },
            },
            {
              needs: ['barbell'],
              set: {
                muscle: 'shoulders',
                exercise: 'Подъём штанги перед собой (лёгкий)',
                sets: 3,
                reps: 12,
                notes: 'Ежедневно 3×12, RIR 3.',
              },
            },
            {
              needs: ['band'],
              set: {
                muscle: 'shoulders',
                exercise: 'Подъём резинки перед собой',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3.',
              },
            },
          ]),
        );
        break;
      case 'delt_rear':
      case 'rear_delts':
      case 'rear_delt':
        add(
          pick([
            {
              needs: ['dumbbell'],
              set: {
                muscle: 'shoulders',
                exercise: 'Махи гантелями в наклоне',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3. Акцент на заднюю дельту, не широчайшие.',
              },
            },
            {
              needs: ['cable'],
              set: {
                muscle: 'shoulders',
                exercise: 'Разведения на блоке в наклоне',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3.',
              },
            },
            {
              needs: ['band'],
              set: {
                muscle: 'shoulders',
                exercise: 'Разведения с резинкой в наклоне',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3.',
              },
            },
          ]),
        );
        break;
      case 'upper_chest':
      case 'chest_upper':
      case 'chest_mid':
      case 'mid_chest':
      case 'chest':
        add(
          pick([
            {
              needs: ['dumbbell'],
              set: {
                muscle: 'chest',
                exercise: 'Разводка гантелями на наклонной',
                sets: 3,
                reps: 12,
                notes: 'Ежедневно 3×12, RIR 3. Акцент на растянутую позицию.',
              },
            },
            {
              needs: ['cable'],
              set: {
                muscle: 'chest',
                exercise: 'Сведения на блоке (снизу-вверх)',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3.',
              },
            },
            {
              needs: ['band'],
              set: {
                muscle: 'chest',
                exercise: 'Разведения с резинкой на наклонной',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3.',
              },
            },
            {
              needs: ['bodyweight'],
              set: {
                muscle: 'chest',
                exercise: 'Отжимания с ногами на возвышении',
                sets: 3,
                reps: 12,
                notes: 'Ежедневно 3×12, RIR 3 — верх груди.',
              },
            },
          ]),
        );
        break;
      case 'chest_lower':
        add(
          pick([
            {
              needs: ['dumbbell'],
              set: {
                muscle: 'chest',
                exercise: 'Разводка гантелей на скамье с отрицательным наклоном',
                sets: 3,
                reps: 12,
                notes: 'Ежедневно 3×12, RIR 3. Акцент на нижнюю часть груди.',
              },
            },
            {
              needs: ['bodyweight'],
              set: {
                muscle: 'chest',
                exercise: 'Отжимания на брусьях/от скамьи (корпус вертикальнее)',
                sets: 3,
                reps: 12,
                notes: 'Ежедневно 3×12, RIR 3 — низ груди.',
              },
            },
          ]),
        );
        break;
      case 'back':
      case 'back_width':
        add(
          pick([
            {
              needs: ['band', 'cable'],
              set: {
                muscle: 'back',
                exercise: 'Тяга резины/блока к лицу',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3. Для ширины спины и задней дельты.',
              },
            },
            {
              needs: ['bodyweight'],
              set: {
                muscle: 'back',
                exercise: 'Подтягивания/австралийские подтягивания (лёгкие)',
                sets: 3,
                reps: 8,
                notes: 'Ежедневно 3×8, RIR 3 — ширина спины.',
              },
            },
          ]),
        );
        break;
      case 'back_thickness':
      case 'upper_back':
      case 'lats_thickness':
        add(
          pick([
            {
              needs: ['band', 'cable'],
              set: {
                muscle: 'back',
                exercise: 'Тяга резины к поясу сидя',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3. Для толщины спины (горизонтальная тяга).',
              },
            },
            {
              needs: ['bodyweight'],
              set: {
                muscle: 'back',
                exercise: 'Австралийские подтягивания (низкая перекладина)',
                sets: 3,
                reps: 10,
                notes: 'Ежедневно 3×10, RIR 3 — толщина спины.',
              },
            },
          ]),
        );
        break;
      case 'forearms':
        add(
          pick([
            {
              needs: ['barbell'],
              set: {
                muscle: 'forearms',
                exercise: 'Сгибания кистей со штангой',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3. Хват снизу.',
              },
            },
            {
              needs: ['dumbbell'],
              set: {
                muscle: 'forearms',
                exercise: 'Сгибания кистей с гантелями',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3. Хват снизу.',
              },
            },
          ]),
        );
        break;
      case 'traps':
        add(
          pick([
            {
              needs: ['dumbbell'],
              set: {
                muscle: 'traps',
                exercise: 'Шраги с гантелями (лёгкий)',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3. Задержка 1 сек вверху.',
              },
            },
            {
              needs: ['barbell'],
              set: {
                muscle: 'traps',
                exercise: 'Шраги со штангой (лёгкий)',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3.',
              },
            },
            {
              needs: ['machine'],
              set: {
                muscle: 'traps',
                exercise: 'Шраги в тренажёре (лёгкий)',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3.',
              },
            },
          ]),
        );
        break;
      case 'glutes':
        add(
          pick([
            {
              needs: ['any'],
              set: {
                muscle: 'glutes',
                exercise: 'Ягодичный мостик (свой вес)',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, пиковое сокращение 2 сек вверху.',
              },
            },
          ]),
        );
        break;
      case 'quads':
        add(
          pick([
            {
              needs: ['machine'],
              set: {
                muscle: 'quads',
                exercise: 'Разгибания ног на тренажёре (лёгкий)',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3. Медленная негативная фаза.',
              },
            },
            {
              needs: ['dumbbell', 'barbell'],
              set: {
                muscle: 'quads',
                exercise: 'Выпады/приседания с лёгким весом',
                sets: 3,
                reps: 12,
                notes: 'Ежедневно 3×12, RIR 3.',
              },
            },
            {
              needs: ['bodyweight'],
              set: {
                muscle: 'quads',
                exercise: 'Приседания с собственным весом',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3, медленный темп.',
              },
            },
          ]),
        );
        break;
      case 'hamstrings':
        add(
          pick([
            {
              needs: ['machine'],
              set: {
                muscle: 'hamstrings',
                exercise: 'Сгибания ног на тренажёре (лёгкий)',
                sets: 3,
                reps: 15,
                notes: 'Ежедневно 3×15, RIR 3. Контроль негатива.',
              },
            },
            {
              needs: ['dumbbell', 'barbell'],
              set: {
                muscle: 'hamstrings',
                exercise: 'Румынская тяга (лёгкая)',
                sets: 3,
                reps: 12,
                notes: 'Ежедневно 3×12, RIR 3. Контроль негатива.',
              },
            },
          ]),
        );
        break;
      // BB-18: эти зоны сознательно БЕЗ ежедневного фидера (не «забыты»):
      //  - lower_back — ежедневная экстензия поясницы = риск, работаем объёмом в плане;
      //  - neck — нет безопасного ежедневного изолирующего движения (шлем/петля — не для всех);
      //  - adductors — и так грузятся приседом/выпадами, отдельный фидер избыточен.
      case 'lower_back':
      case 'neck':
      case 'adductors':
        break;
    }
  }
  return feeders;
}

/* ──────────── Exercise type allocation per phase ──────────── */

/* Аудит 2026-10: `phaseExerciseMix` удалён — дубль `PHASE_CONFIGS[phase].exerciseMix`
 * (phase-periodization.ts) значением-в-значение, 0 потребителей. Единственный
 * источник активации оборудования по фазе — `PHASE_EQUIPMENT_PREF` (bb-builder),
 * который читает те же `PHASE_CONFIGS`. */

/* ──────────── Garbage volume detection ──────────── */
export interface GarbageVolume {
  exerciseName: string;
  muscle: string;
  sessionTag: string;
  reason: string;
}

/**
 * Определить «мусорный» объём: упражнения, где целевая мышца не совпадает
 * с тегом сессии, или упражнения, дублирующие механический паттерн.
 */
export function detectGarbageVolume(
  weeks: BBWeek[],
  weakPoints: string[],
  opts?: {
    level?: string;
    trainingYears?: number;
    focusGroup?: string;
    specialization?: boolean;
    specializationTargets?: string[];
  },
): GarbageVolume[] {
  const garbage: GarbageVolume[] = [];
  // Канонизация слабых групп + фокус/специализация: delt_mid → shoulders, chest_upper → chest и т.д.
  const allWeak = [
    ...(weakPoints || []),
    ...(opts?.specializationTargets || []),
    ...(opts?.focusGroup ? [opts.focusGroup] : []),
  ];
  const weakCanonical = new Set(
    allWeak.map((w) => {
      const v = String(w).toLowerCase();
      if (v === 'delt_front' || v === 'delt_mid' || v === 'delt_rear') return 'shoulders';
      if (v === 'chest_upper' || v === 'chest_lower') return 'chest';
      if (v === 'back_width' || v === 'back_thickness') return 'back';
      return v;
    }),
  );
  const isWeak = (muscle: string) =>
    weakCanonical.has(String(muscle).toLowerCase()) ||
    weakPoints.includes(muscle) ||
    (opts?.focusGroup && String(muscle).toLowerCase() === String(opts.focusGroup).toLowerCase()) ||
    (opts?.specializationTargets || []).includes(muscle);
  for (const w of weeks) {
    const seenPatterns: Map<string, number> = new Map();
    for (const s of w.sessions) {
      // Разминочные упражнения — не мусор (не входят в объём).
      for (const e of s.exercises) {
        if ((e as any).warmupActivator) continue;
        // Упражнение вне тега сессии (кросс-мышечный занос). Раньше IIFE этого
        // правила заканчивался безусловным `return true` — ветка была
        // недостижима и правило никогда не срабатывало (аудит 2026-10).
        // Теперь набор запрещённых мышц 1-в-1 повторяет TAG-гигиену финализатора
        // (bb-finalize: TAG hygiene), т.е. отчёт показывает ровно то, что
        // гигиена физически уберёт. Теги без чёткого мышечного профиля
        // (Upper/FullBody/Torso/Limbs/Arms/Glutes*) остаются пермиссивными:
        // там разные группы в одной сессии — норма дизайна.
        const tagRelevant = s.sessionTag
          ? (() => {
              const t = s.sessionTag.toLowerCase();
              if (t.includes('push')) return !['back', 'quads', 'hamstrings', 'glutes', 'calves'].includes(e.muscle);
              if (t.includes('pull')) return !['chest', 'quads', 'hamstrings', 'glutes', 'calves'].includes(e.muscle);
              if (t.includes('legs') || t.includes('lower'))
                return !['chest', 'back', 'shoulders', 'triceps'].includes(e.muscle);
              return true; // upper/fullbody/torso/limbs/arms — пермиссивно
            })()
          : true;
        if (!tagRelevant && !isWeak(e.muscle)) {
          garbage.push({
            exerciseName: e.name,
            muscle: e.muscle,
            sessionTag: s.sessionTag || '',
            reason: `Мышца ${e.muscle} не входит в тег сессии ${s.sessionTag}`,
          });
        }
        // Дублирование механического паттерна: два жима/тяги в одной сессии (кроме слабых групп).
        // Для спины используем нашу функциональную классификацию (vertical_pull объединяет
        // подтягивания/верхний блок), для остальных — movementPattern каталога.
        // Для рук используем substitutionGroup (трицепс: long vs pushdown — разные головки,
        // бицепс: hammer vs curl — брахиалис vs бицепс) — иначе французский жим + блок
        // ложно считались одним паттерном isolation_arms.
        let pattern: string | null = null;
        let subGroup: string | null = null;
        if (e.muscle === 'back') {
          pattern = classifyBackExercise(e.name).pattern;
        } else {
          const catalogEx = EXERCISE_CATALOG.find((x) => x.name === e.name);
          pattern = (catalogEx?.movementPattern as string) || null;
          subGroup = (catalogEx as any)?.substitutionGroup || null;
        }
        // Для изоляций разный subGroup — не дубль (французский overhead vs блок pushdown,
        // разводка гантелей chest_iso vs кроссовер chest_iso_upper, YTЛ vs lateral raise).
        // Иначе broad isolation_chest/isolation_shoulders ложно считали все изоляции одной мышцы дублем.
        if (subGroup && pattern && pattern.startsWith('isolation')) {
          pattern = `${pattern}:${subGroup}`;
        }
        // Compound-паттерны (horizontal_push, heavy_row, squat...) НЕ считаются
        // мусором: разные углы/снаряды одного compound — это нормальная ББ-практика
        // (жим лёжа + жим гантелей). Дубль-сигнал важен только для изоляций/финишей
        // (isolation_*, pump) и повторяющихся back-паттернов вертикальной тяги.
        const isCompoundPattern =
          pattern !== null &&
          pattern !== 'other' &&
          /push|row|squat|hinge|deadlift|press|pull\b|vertical|horizontal|compound|press_.*(squat|bench)/i.test(
            pattern,
          );
        if (pattern && pattern !== 'other' && !isCompoundPattern) {
          // Ключ включает мышцу: forearms-изоляция не конфликтует с biceps-изоляцией.
          const key = `${s.day}-${e.muscle}-${pattern}`;
          // Икры — исключение: стоя (икроножная) + сидя (камбаловидная) — это ДВА разных
          // упражнения по ТЗ, оба обязательны в день ног. Не считаем дублем.
          const calvesByDesign = e.muscle === 'calves' && /носк|calf/i.test(e.name || '');
          const cnt = seenPatterns.get(key) || 0;
          // Разрешаем 2 изоляции одной мышцы/паттерна в сессии (разные углы/односторонние),
          // только 3-я считается мусором. Слабые группы — скип.
          if (cnt >= 2 && !isWeak(e.muscle) && !calvesByDesign) {
            garbage.push({
              exerciseName: e.name,
              muscle: e.muscle,
              sessionTag: s.sessionTag || '',
              reason: `Дублирование паттерна ${pattern} для ${e.muscle} — 2 изоляции на сессию достаточно`,
            });
          }
          seenPatterns.set(key, cnt + 1);
        }
      }
    }
  }
  return garbage;
}

/* ──────────── ЕДИНЫЙ ДВИЖОК ФАЗ (P1) ──────────── */

export interface PostPhaseInput {
  plan: BBPlan;
  totalWeeks: number;
  workMax: Record<string, number>;
  loadStrategy?: LoadStrategy;
  autoDeload?: boolean;
  deloadType?: DeloadType;
  /** `null` = ACWR не измерен (нет sRPE-данных): это НЕ 0 и НЕ норма 1.0 —
   *  просто нет основания для ACWR-делоада (ядро P3-5 аудита 2026-11). */
  acwrRatio?: number | null;
  autoRegResult?: {
    volumeMultiplier: number;
    topSetPctMultiplier: number;
    rirShift: number;
    /** Readiness требует разгрузку, а не только снижение объёма. */
    deload?: boolean;
  };
  /** FIX-5: если true — НЕ перераспределять фазы повторно (buildBBPlan уже сделал это).
   *  Пост-обработка применяет только фазо-специфичные темп/повторы/отдых/делод/авто-рег,
   *  но НЕ пересчитывает distributePhases и НЕ перезаписывает prescribeLoad (buildBBPlan).
   */
  skipPhaseRedistribution?: boolean;
  /** P6: применять intensity technique к primary упражнениям (rest_pause, drop_set, etc.).
   *  Если не задано — берётся из DEFAULT_TECHNIQUE_BY_PHASE[phase] автоматически. */
  intensityTechnique?: IntensityTechnique;
  /** P8: слабые группы для auto-feeder (ежедневные добивки). */
  weakPoints?: string[];
  /** Уровень атлета — для гейта проф-методик (новичку интенсив-техники не нужны). */
  level?: string;
}

/**
 * Единая пост-обработка BB-плана (фазы, темп, повторы, стратегия, авто-делод, autoReg).
 * Вызывается ПОСЛЕ buildBBPlan(). Заменяет дублирующую логику из BbAutoConstructor.
 * phase-periodization.ts — канонический источник RIR/объёма/темпа/повторов по фазам.
 *
 * Что делает поверх buildBBPlan():
 *  1. Фазо-специфичные диапазоны повторений (вместо характер-базированных charReps)
 *  2. Фазо-специфичный темп и отдых (вместо характер-базированных tempoFor/REST_BY_CHARACTER)
 *  3. RIR-дрейф внутри фазы (rirDrift — плавное снижение RIR)
 *  4. Стратегия прогрессии нагрузки (prescribeLoad: doubleProg/linear/wave/rpe)
 *  5. Структурированные делод-протоколы (pump/neural/full_rest) при ACWR>1.5 (P0-7: 1.3→caution, 1.5→enforce)
 *  6. Авто-регуляция (readiness → volumeMultiplier, weight, rirShift)
 */
export function applyPostPhaseProcessing(input: PostPhaseInput): BBPlan {
  const { plan, totalWeeks, workMax, loadStrategy, autoDeload, deloadType, acwrRatio, autoRegResult } = input;

  // P0-7 (audit 2026-07): enforce deload только при ACWR>1.5 (danger zone).
  // 1.3-1.5 = caution (display only, handled in buildBBPlan rationale).
  const needsDeload = !!autoDeload && acwrRatio != null && acwrRatio > 1.5;
  // Аудит 2026-09: выбранный тип разгрузки применяется НЕ только при ACWR-делоаде,
  // но и к ПЛАНОВЫМ deload-неделям фазы — раньше выбор pump/neural/full_rest/mini
  // не влиял ни на что, если авто-делод не сработал (жалоба «методика не применяется»).
  // Дефолт 'pump' совпадает с профилем фазы deload (×0.5/×0.55/RIR4) — no-op.
  const explicitDeloadType = !!deloadType && String(deloadType) !== 'pump' && String(deloadType) !== 'разгрузка';
  const deloadProtocol =
    needsDeload && deloadType
      ? resolveDeloadProtocol(deloadType)
      : explicitDeloadType
        ? resolveDeloadProtocol(deloadType)
        : null;

  // FIX-5: источник фаз владеет разметкой — берём phase/deload из плана как есть.
  const phaseMap = new Map<number, string>();
  // P0-9 (аудит 2026-09): legacy-ветка пересборки фаз удалена — ВСЕ продовые
  // вызывающие (bb-builder, cycle-to-plan ×2) и тесты передают
  // skipPhaseRedistribution: true: источник фаз всегда владеет разметкой,
  // иначе двойное распределение рассинхронизировало план.
  for (const week of plan.weeks) {
    const raw = String((week as any).phase || '').toLowerCase();
    const phase =
      raw === 'deload' || (week as any).deload
        ? 'deload'
        : raw === 'peaking' || raw === 'peak'
          ? 'peaking'
          : raw === 'intensification'
            ? 'intensification'
            : raw === 'resensitization'
              ? 'resensitization'
              : raw === 'metabolite'
                ? 'metabolite'
                : 'accumulation';
    phaseMap.set(week.week, phase);
  }
  for (let wk = 1; wk <= totalWeeks; wk++) {
    if (!phaseMap.has(wk)) phaseMap.set(wk, 'accumulation');
  }

  // Счётчик недель в каждой фазе (для RIR-дрейфа)
  const phaseWeekTotals: Record<string, number> = {};
  for (let wk = 1; wk <= totalWeeks; wk++) {
    const ph = phaseMap.get(wk) || 'accumulation';
    phaseWeekTotals[ph] = (phaseWeekTotals[ph] || 0) + 1;
  }

  let lastPhase = '';
  let weeksInPhase = 0;

  const weeks = structuredClone(plan.weeks);

  /** Обновить комментарий упражнения после пост-обработки. */
  // P1: упрощено — не переписываем, только дополняем фазой (buildSession уже выставил всё).
  const rebuildComment = (e: BBExercise, phaseName: string) => {
    // Сохраняем оригинальный комментарий из buildSession, только добавляем метку фазы
    const oldComment = e.comment || '';
    const phaseTag = `[${phaseName}]`;
    if (!oldComment.includes(phaseTag)) {
      e.comment = oldComment ? `${oldComment} · ${phaseTag}` : phaseTag;
    }
  };

  const EXTRA_PHASE_CONFIGS: Record<string, typeof PHASE_CONFIGS.accumulation> = {
    resensitization: {
      ...PHASE_CONFIGS.accumulation,
      volumeMultiplier: 0.65,
      rirRange: [3, 2],
      repRange: [10, 14],
      restBase: 90,
      intensityMultiplier: 0.78,
      tempo: '3-1-1-0',
    },
    metabolite: {
      ...PHASE_CONFIGS.accumulation,
      volumeMultiplier: 1.05,
      rirRange: [2, 1],
      repRange: [15, 25],
      restBase: 40,
      intensityMultiplier: 0.68,
      tempo: '2-0-1-0',
    },
  };

  for (const w of weeks) {
    const ph = phaseMap.get(w.week) || 'accumulation';
    const cfg = PHASE_CONFIGS[ph as keyof typeof PHASE_CONFIGS] || EXTRA_PHASE_CONFIGS[ph];
    if (!cfg) continue;
    // Волна 5.3: структурный флаг ставится там же, где пишется `[Разгрузка]`
    // в комментарии (rebuildComment ниже) — потребители (finalize) читают флаг.
    if (ph === 'deload') (w as any).isDeloadLike = true;

    if (ph !== lastPhase) {
      weeksInPhase = 1;
      lastPhase = ph;
    } else {
      weeksInPhase++;
    }

    const phaseWeeksTotal = phaseWeekTotals[ph] || 1;

    if ((needsDeload || explicitDeloadType) && ph === 'deload' && deloadProtocol) {
      // Структурированный делод-протокол: neural (тяжёлая неврологическая на 3-5 только для compound,
      // изоляции 10-12 × >=2 сета), mini (~70% рабочих сетов и ~92% рабочих весов от не-deload недели),
      // full_rest (активное восстановление 2×10-12 на базовых движениях без 1-сетовых огрызков).
      const prevWorkWeek = weeks
        .slice(0, weeks.indexOf(w))
        .reverse()
        .find((pw) => {
          const pph = phaseMap.get(pw.week) || 'accumulation';
          return pph !== 'deload' && !(pw as any).deload;
        });
      const findPrevEx = (e: BBExercise) =>
        prevWorkWeek?.sessions
          .flatMap((ps) => ps.exercises)
          .find((pe) => pe.name === e.name && pe.muscle === e.muscle) ||
        prevWorkWeek?.sessions.flatMap((ps) => ps.exercises).find((pe) => pe.muscle === e.muscle && pe.role === e.role);
      for (const s of w.sessions) {
        if (deloadProtocol.type === 'full_rest') {
          // Оставляем основные движения (primary или 1 на мышцу) в формате 2×10-12 @ ~45% веса
          const seenMuscles = new Set<string>();
          s.exercises = s.exercises.filter((e) => {
            if ((e as any).warmupActivator) return true;
            if (e.role === 'primary') {
              seenMuscles.add(e.muscle);
              return true;
            }
            if (!seenMuscles.has(e.muscle)) {
              seenMuscles.add(e.muscle);
              return true;
            }
            return false;
          });
        }
        for (const e of s.exercises) {
          if ((e as any).warmupActivator) continue;
          const prevEx = findPrevEx(e);
          const isIso =
            String((e as any).exerciseType || (e as any).type || '').toLowerCase() === 'isolation' ||
            e.role === 'accessory';
          const baseSets = prevEx?.sets || Math.round(e.sets / Math.max(0.3, cfg.volumeMultiplier));
          if (deloadProtocol.type === 'full_rest') {
            e.sets = 2;
          } else if (deloadProtocol.type === 'neural') {
            e.sets = Math.max(2, Math.round(baseSets * deloadProtocol.volumeMultiplier));
          } else {
            e.sets = Math.max(2, Math.round(baseSets * deloadProtocol.volumeMultiplier));
          }
          const template = e.workSets[e.workSets.length - 1] || {
            reps: e.repsRange[0],
            rir: e.rir,
            weight: 0,
          };
          e.workSets = e.workSets.slice(0, e.sets);
          while (e.workSets.length < e.sets) e.workSets.push({ ...template });

          const useIsoRanges = deloadProtocol.type === 'neural' && isIso;
          const targetLo = useIsoRanges ? 10 : deloadProtocol.repRange?.[0];
          const targetHi = useIsoRanges ? 12 : deloadProtocol.repRange?.[1];
          const midRep =
            Number.isFinite(targetLo) && Number.isFinite(targetHi)
              ? Math.round(((targetLo as number) + (targetHi as number)) / 2)
              : null;
          if (!deloadProtocol.keepOriginalReps && Number.isFinite(targetLo) && Number.isFinite(targetHi)) {
            e.repsRange = [targetLo as number, targetHi as number];
          }
          if (Number.isFinite(deloadProtocol.restSeconds)) {
            e.restSeconds = useIsoRanges ? 90 : deloadProtocol.restSeconds;
          }
          const prevTopW = prevEx?.workSets?.[0]?.weight || 0;
          for (const ws of e.workSets) {
            if (
              prevTopW > 0 &&
              (deloadProtocol.type === 'mini' ||
                deloadProtocol.type === 'full_rest' ||
                deloadProtocol.type === 'neural')
            ) {
              const rawW = prevTopW * deloadProtocol.intensityMultiplier;
              ws.weight = Math.max(2.5, Math.round(rawW * 10) / 10);
            } else {
              const protocolMult = deloadProtocol.intensityMultiplier / cfg.intensityMultiplier;
              if (ws.weight > 0 && protocolMult !== 1) {
                ws.weight = Math.max(2.5, Math.round(ws.weight * protocolMult * 10) / 10);
              }
            }
            if (!deloadProtocol.keepOriginalReps && midRep != null) {
              ws.reps = midRep;
            }
            if (Number.isFinite(e.restSeconds)) {
              ws.restSeconds = e.restSeconds;
            }
            if (Number.isFinite(deloadProtocol.rirTarget) && ws.rir < deloadProtocol.rirTarget)
              ws.rir = deloadProtocol.rirTarget;
          }
          if (Number.isFinite(deloadProtocol.rirTarget) && e.rir < deloadProtocol.rirTarget)
            e.rir = deloadProtocol.rirTarget;
          rebuildComment(
            e,
            deloadProtocol.type !== 'pump' ? `${cfg.label} · ${deloadProtocol.description}` : cfg.label,
          );
        }
      }
    } else if (
      loadStrategy &&
      ph !== 'deload' &&
      !((input as any).skipDoubleProgressionApplied && loadStrategy === 'double_progression' && w.week > 1)
    ) {
      const prevWorkWeek =
        w.week > 1
          ? weeks
              .slice(0, weeks.indexOf(w))
              .reverse()
              .find((pw) => {
                const pph = phaseMap.get(pw.week) || 'accumulation';
                return pph === ph && pph !== 'deload' && !(pw as any).deload;
              })
          : undefined;
      const phaseStartWeek = weeks.find(
        (pw) => (phaseMap.get(pw.week) || 'accumulation') === ph && !(pw as any).deload,
      );
      const findInSession = (targetWk: BBWeek | undefined, sess: BBSession, ex: BBExercise) => {
        if (!targetWk) return undefined;
        const siCur = w.sessions.indexOf(sess);
        const sameSess =
          (siCur >= 0 && targetWk.sessions[siCur]) ||
          targetWk.sessions.find((ps) => ps.sessionTag === sess.sessionTag && ps.character === sess.character) ||
          targetWk.sessions.find((ps) => ps.character === sess.character);
        return (
          sameSess?.exercises.find(
            (pe) => pe.name === ex.name && pe.muscle === ex.muscle && pe.character === ex.character,
          ) ||
          targetWk.sessions
            .flatMap((ps) => ps.exercises)
            .find((pe) => pe.name === ex.name && pe.muscle === ex.muscle && pe.character === ex.character)
        );
      };
      for (const s of w.sessions) {
        for (const e of s.exercises) {
          if ((e as any).warmupActivator) continue;
          const prevEx = findInSession(prevWorkWeek, s, e);
          if (loadStrategy === 'top_set_backoff' && e.workSets.length >= 2 && e.workSets[0].weight > 0) {
            const refW = prevEx?.workSets?.[0]?.weight || e.workSets[0].weight;
            const refR = prevEx?.workSets?.[0]?.reps || e.workSets[0].reps;
            const maxW = workMax[e.muscle] || defaultWorkMax(e.muscle);
            const prescr = prevEx
              ? prescribeLoad(
                  'top_set_backoff',
                  refW,
                  refR,
                  e.rir,
                  maxW,
                  w.week,
                  totalWeeks,
                  ph,
                  (e as any).exerciseType,
                  e.role,
                  undefined,
                  undefined,
                  { phaseWeek: weeksInPhase, phaseWeeksTotal },
                )
              : { nextWeight: refW, nextReps: refR, nextRIR: e.rir, label: '' };
            const topW = Math.round(prescr.nextWeight * 10) / 10;
            const backoffW = Math.max(2.5, roundToPlate(topW * 0.88, plateStepFor((e as any).exerciseType, e.role)));
            e.workSets[0].weight = topW;
            e.workSets[0].reps = prescr.nextReps;
            for (let si = 1; si < e.workSets.length; si++) {
              if (e.workSets[si].weight > 0) e.workSets[si].weight = Math.min(topW, backoffW);
              e.workSets[si].reps = Math.min(20, prescr.nextReps + 2);
            }
            continue;
          }
          if (w.week === 1 || !prevEx) continue;
          const basePhaseEx = findInSession(phaseStartWeek, s, e) || prevEx;
          for (let si = 0; si < e.workSets.length; si++) {
            const ws = e.workSets[si];
            const waveBaseWs =
              basePhaseEx?.workSets?.[si] || basePhaseEx?.workSets?.[basePhaseEx.workSets.length - 1] || ws;
            const prevWs = prevEx?.workSets?.[si] || prevEx?.workSets?.[prevEx.workSets.length - 1] || ws;
            const refWs = loadStrategy === 'wave' ? waveBaseWs : prevWs;
            if (refWs.weight <= 0) continue;
            const maxW = workMax[e.muscle] || defaultWorkMax(e.muscle);
            const prescr = prescribeLoad(
              loadStrategy,
              refWs.weight,
              refWs.reps,
              e.rir,
              maxW,
              w.week,
              totalWeeks,
              ph,
              (e as any).exerciseType,
              e.role,
              undefined,
              undefined,
              { phaseWeek: weeksInPhase, phaseWeeksTotal },
            );
            ws.weight = Math.round(prescr.nextWeight * 10) / 10;
            if (
              loadStrategy === 'double_progression' ||
              loadStrategy === 'dynamic_double' ||
              loadStrategy === 'rep_goal' ||
              loadStrategy === 'step_loading'
            ) {
              ws.reps = prescr.nextReps;
            }
            if (loadStrategy === 'rpe_based') {
              ws.rir = prescr.nextRIR;
            }
          }
          if (loadStrategy === 'rpe_based' && e.workSets[0]) {
            e.rir = e.workSets[0].rir;
          }
        }
      }
    }

    // Every source, including faithful programs, receives an explicit phase
    // marker even when no load strategy or intensity technique is selected.
    const alreadyDeloadTagged =
      (needsDeload || explicitDeloadType) && ph === 'deload' && deloadProtocol && deloadProtocol.type !== 'pump';
    if (!alreadyDeloadTagged) {
      for (const session of w.sessions) {
        for (const exercise of session.exercises) rebuildComment(exercise, cfg.label);
      }
    }

    // P6: intensity-techniques — применяется с учётом методики и группы.
    // drop_set/myo_reps/twenty_ones → последняя изоляция группы (accessory), не compound.
    // rest_pause → primary compound. pause_rep/negative/mechanical_drop → primary.
    // Техника может быть в середине сессии, если методика требует (pre_exhaust), но отображается корректно.
    // BUG-FIX (audit 2026-08): интенсив-техники — проф-методика, новичку не нужны
    // (отказные протоколы повышают RPE без роста процентов и истощают восстановление).
    const lv = String(input.level || (plan as any).level || 'intermediate');
    const techAlias: Record<string, IntensityTechnique | ExtendedTechnique> = {
      dropset: 'drop_set',
      myo_rep: 'myo_reps',
    };
    const rawTech =
      lv === 'beginner' || (w as any).phase === 'deload' || (w as any).deload || (w as any).taper
        ? 'none'
        : (input as any).intensityTechnique;
    let technique = (techAlias[String(rawTech || '')] || rawTech) as IntensityTechnique | ExtendedTechnique | undefined;
    const canonPhase: BBPhase = (ph === 'resensitization' || ph === 'metabolite' ? 'accumulation' : ph) as BBPhase;
    if (!technique) {
      const def = DEFAULT_TECHNIQUE_BY_PHASE[canonPhase] || 'none';
      // P0-1/P0-5: rest_pause по умолчанию — только advanced/enhanced (intermediate — drop_set).
      technique = def === 'rest_pause' && lv === 'intermediate' ? 'drop_set' : def;
    }
    if (lv === 'intermediate' && (technique === 'rest_pause' || technique === 'myo_reps')) {
      technique = 'drop_set';
    }
    if (technique && technique !== 'none') {
      const meta = INTENSITY_TECHNIQUES[technique as IntensityTechnique];
      if (!meta || meta.phases.includes(canonPhase)) {
        for (const s of w.sessions) {
          // Группируем по мышце, чтобы техника была на логичном упражнении, а не на 2/5 подряд
          const byMuscle = new Map<string, typeof s.exercises>();
          for (const e of s.exercises) {
            const list = byMuscle.get(e.muscle) || [];
            list.push(e);
            byMuscle.set(e.muscle, list);
          }
          for (const [_muscle, list] of byMuscle) {
            let target: any = null;
            if (
              technique === 'drop_set' ||
              technique === 'myo_reps' ||
              technique === 'twenty_ones' ||
              technique === 'lengthened_partials'
            ) {
              // Последняя изоляция группы
              const isolations = list.filter(
                (e: any) =>
                  !e.warmupActivator &&
                  e.role === 'accessory' &&
                  (e.exerciseType === 'isolation' ||
                    e.type === 'isolation' ||
                    /curl|fly|raise|extension|pushdown|crunch|шраг|сгибан|разгибан|мах|сведен|отведен/i.test(
                      e.name || '',
                    )),
              );
              target = isolations.length
                ? isolations[isolations.length - 1]
                : list.filter((e: any) => !e.warmupActivator && e.role === 'accessory').pop();
              if (!target && technique === 'twenty_ones') target = list.filter((e: any) => !e.warmupActivator).pop();
            } else if (technique === 'rest_pause' || technique === 'rest_pause_cluster') {
              target = list.find((e: any) => e.role === 'primary' && !e.warmupActivator);
            } else {
              // pause_rep, mechanical_drop, negative — primary compound
              target = list.find((e: any) => e.role === 'primary' && !e.warmupActivator);
              if (!target) target = list.find((e: any) => !e.warmupActivator);
            }
            if (!target || target.warmupActivator) continue;
            if (meta) {
              if ((technique === 'drop_set' || technique === 'myo_reps') && target.role !== 'accessory') continue;
            }
            applyIntensityTechniqueToExercise(target, technique, canonPhase);
          }
        }
      }
    }
  }

  // P8 auto-feeder удалён (аудит 2026-11): он игнорировал инвентарь
  // (`suggestFeeders(weakPoints, [])`), вставлял упражнения вне каталога
  // (валидатор → equipment_unknown_exercise) и работал только в первой неделе,
  // дублируя фидер-сеты билдера (bb-builder:3910-3982: оборудование, все недели,
  // дедуп по имени). Единственный пайплайн фидеров — в билдере.

  // Авто-регуляция (последний слой — поверх всего)
  if (autoRegResult) {
    const phaseLabels: Record<string, string> = {
      accumulation: 'Накопление',
      intensification: 'Интенсификация',
      deload: 'Разгрузка',
      peaking: 'Пик',
      resensitization: 'Ресенситизация',
      metabolite: 'Метаболит',
    };
    // Readiness-deload — не просто ×0.6 объёма: помечаем первую рабочую
    // неделю и накладываем протокол, иначе deload:true не создавал разгрузку.
    if (autoRegResult.deload && !weeks.some((w) => (w as any).autoRegDeload === true)) {
      const deloadIdx = weeks.findIndex(
        (w) =>
          w.deload !== true && w.phase !== 'deload' && (w as any).taper !== true && (w as any).taperApplied !== true,
      );
      if (deloadIdx >= 0) {
        const protocol = resolveDeloadProtocol(deloadType);
        const dw = applyDeloadToWeek(weeks[deloadIdx], protocol);
        (dw as any).deload = true;
        (dw as any).phase = 'deload';
        (dw as any).isDeloadLike = true;
        (dw as any).autoRegDeload = true;
        weeks[deloadIdx] = dw;
        phaseMap.set(dw.week, 'deload');
      }
    }
    for (const w of weeks) {
      const ph = phaseMap.get(w.week) || 'accumulation';
      // Deload/taper не режем повторно авторегуляцией: иначе ×0.6 поверх
      // делода создавал 1-сетовые упражнения.
      if (ph === 'deload' || (w as any).taper === true || (w as any).taperApplied === true) continue;
      for (const s of w.sessions) {
        for (const e of s.exercises) {
          if ((e as any).warmupActivator) continue;
          const originalSets = Math.max(1, Number(e.sets) || 1);
          const regulatedSets = Math.max(1, Math.round(originalSets * autoRegResult.volumeMultiplier));
          // Не создавать одиночные сеты из многоподходных упражнений.
          e.sets = originalSets >= 2 ? Math.max(2, regulatedSets) : regulatedSets;
          // Аудит 2026-11: у упражнений из UI-инъекций (свопы/добивки) мог
          // отсутствовать workSets — раньше здесь был TypeError при сборке.
          const prevSets = Array.isArray(e.workSets) ? e.workSets : [];
          const template = prevSets[prevSets.length - 1] || {
            reps: e.repsRange[0],
            rir: e.rir,
            weight: 0,
          };
          e.workSets = prevSets.slice(0, e.sets);
          while (e.workSets.length < e.sets) e.workSets.push({ ...template });
          // topSetPctMultiplier относится только к топ-сету (первый подход),
          // а не ко всем рабочим подходам.
          if (autoRegResult.topSetPctMultiplier !== 1 && e.workSets.length > 0) {
            const allEqual = e.workSets.every((ws) => Math.abs(ws.weight - e.workSets[0].weight) < 0.05);
            if (allEqual && autoRegResult.topSetPctMultiplier < 1) {
              for (const ws of e.workSets) {
                ws.weight = Math.round(ws.weight * autoRegResult.topSetPctMultiplier * 10) / 10;
              }
            } else {
              e.workSets[0].weight = Math.round(e.workSets[0].weight * autoRegResult.topSetPctMultiplier * 10) / 10;
            }
          }
          const baseRir = Number.isFinite(Number(e.rir)) ? Number(e.rir) : 2;
          e.rir = Math.max(0, Math.min(5, baseRir + autoRegResult.rirShift));
          // RIR живёт и в рабочих подходах, и в комментарии; раньше менялся
          // только e.rir, а workSets/комментарий продолжали обещать старый RIR.
          for (const ws of e.workSets) {
            const wsRir = Number.isFinite(Number(ws.rir)) ? Number(ws.rir) : baseRir;
            ws.rir = Math.max(0, Math.min(5, wsRir + autoRegResult.rirShift));
          }
          // RIR-shift — это «оставить больше в запасе», а не «поднять интенсивность».
          // Раньше диапазон повторений урезался (8-12 → 6-10), что противоречило
          // и сдвигу RIR, и readiness-логике; объём/вес уже отрегулированы выше.
          rebuildComment(e, phaseLabels[ph] || ph);
          if (autoRegResult.rirShift !== 0) {
            // Старый «RIR 2» рядом с новым режимом — ложь. Переписываем точное
            // значение, а сдвиг фиксируем отдельной пометкой.
            const synced = String(e.comment || '')
              .replace(/\bRIR\s*\d+(?:\s*[-–]\s*\d+)?/gi, `RIR ${e.rir}`)
              .trim();
            const actualShift = Math.max(0, e.rir - baseRir);
            const shiftNote = `RIR +${actualShift} по готовности`;
            e.comment =
              actualShift <= 0
                ? synced
                : synced.includes(shiftNote)
                  ? synced
                  : `${synced ? `${synced} · ` : ''}${shiftNote}`;
          }
        }
      }
    }
  }

  // H: авто-регуляция по готовности множит сеты ВСЕХ упражнений недели — в том
  // числе тех, кому схема объёма уже назначила фиксированное число. Без сверки
  // комментарий продолжал обещать «GVT 10×10 (5×10)» при 4 сетах после ×0.7
  // (замер: 509 расхождений на 24 сборках, включая рост при ×1.1).
  {
    const schemeFix = reconcileSchemeComments({ weeks } as any, {
      reason: (a, m) => `объём по готовности: ${a} из ${m} сетов`,
    });
    if (schemeFix.fixed > 0) {
      const rationale = [...((plan as any).rationale || [])];
      for (const [label, n] of Object.entries(schemeFix.byLabel)) {
        rationale.push(
          `🎛 ${label}: авто-регуляция изменила число сетов у ${n} упр. — цифра в комментарии приведена к факту.`,
        );
      }
      return { ...plan, weeks, rationale };
    }
  }

  return { ...plan, weeks };
}

/**
 * Окно авто-taper (`applyTaperToFinalWeeks`): индексы недель `[start, end)`.
 * `null` — авто-taper не применяется (план <4 нед, prep-разметка, делод в
 * середине плана, источник со своим делодом).
 *
 * Функция вынесена, чтобы проходы, которые ДОБАВЛЯЮТ объём, могли спросить то же
 * окно: тайпер идёт ПОСЛЕ билдера и ужимает каждое упражнение до
 * `max(2, round(sets × mult))` — лишнее упражнение в taper-неделе поднимает её
 * «пол» и ломает монотонность окна (замер: fullbody_3/8 нед — недели ×0.75 и
 * ×0.50 стали равны 73 = 73 после добивки плеч).
 */
export function taperWindowOf(plan: BBPlan): { start: number; end: number } | null {
  if (!plan || plan.weeks.length < 4) return null; // taper только для планов ≥4 нед

  // 🏁 Contest prep guard: план уже размечен фазами contest prep (contestPhase /
  // peakWeek / prepProtocol) — его последние недели уже управляются каноническим
  // движком (applyTrainingTaperToBBPlan / applyContestPrepToBBPlan: taper-кривая,
  // RIR 2-4, пик-неделя). Авто-taper финализатора здесь НЕ нужен — повторное
  // применение даёт двойное снижение объёма поверх prep-кривой (0.5×0.6 и хуже).
  const isPrepMarked = (w: any): boolean =>
    w.peakWeek === true ||
    (typeof w.prepProtocol === 'string' && w.prepProtocol.length > 0) ||
    w.contestPhase === 'taper' ||
    w.contestPhase === 'peak_week';
  if (plan.weeks.some(isPrepMarked)) return null;

  // Найти последнюю deload-неделю (если есть) — taper применяется к неделям ДО неё.
  // Если deload нет — taper к последним 2-3 неделям.
  // Ф1.1 (CYCLE-SYSTEM-FULL-AUDIT): если deload в СЕРЕДИНЕ плана (после него
  // >2 рабочих недель), источник управляет своей периодизацией сам (циклы
  // cycle-bb-* с meta.deloadWeeks) — авто-taper «3 недели перед серединным
  // делодом» давал taper-метки на W2-W4 рабочего мезоцикла.
  const weeks = plan.weeks;
  let lastDeloadIdx = -1;
  for (let i = weeks.length - 1; i >= 0; i--) {
    // Явная фаза имеет приоритет над эвристикой объёма: пользовательский или
    // импортированный deload может сохранять больше 60% сетов.
    if (weeks[i].deload === true || weeks[i].phase === 'deload') {
      lastDeloadIdx = i;
      break;
    }
    // Fallback для старых планов без phase/deload-флага.
    const totalSets = weeks[i].sessions.flatMap((s) => s.exercises).reduce((sum, e) => sum + e.sets, 0);
    const prevSets =
      i > 0 ? weeks[i - 1].sessions.flatMap((s) => s.exercises).reduce((sum, e) => sum + e.sets, 0) : totalSets;
    if (totalSets < prevSets * 0.6) {
      lastDeloadIdx = i;
      break;
    }
  }
  if (lastDeloadIdx >= 0 && weeks.length - 1 - lastDeloadIdx > 2) return null;
  // Ф1.1: источник управляет своей периодизацией (cycle-convert с meta.deloadWeeks —
  // ставит plan.sourceDeloads) — авто-taper «3 недели перед финальным делодом»
  // резал блок повторного набора после серединного делода (cycle-bb-08 [5,9]).
  // Generic-планы (distributePhases) НЕ помечаются — их taper-окно сохранено.
  const explicitDeloads = weeks.filter((w) => w.deload === true || w.phase === 'deload').length;
  if ((plan as any).sourceDeloads && explicitDeloads >= 1) return null;

  // Taper-окно: 3 недели перед deload (или концом плана) — длина берётся из
  // plan.weeks.length. Параметр _totalWeeks оставлен для совместимости API
  // (вызовы/тесты передают длину плана) и будущего использования (Bosquet 2005, Helms 2022).
  // RIR shift и tempo swap добавлены для проф-уровня (fix A6).
  const taperEnd = lastDeloadIdx >= 0 ? lastDeloadIdx : weeks.length;
  // Аудит 2026-10: taper НЕ должен покрывать ВЕСЬ план. Для 4-недельного плана
  // (taperEnd=3, т.е. 3 рабочие недели перед делодом) окно [0..3) делало taper
  // все 3 рабочие недели — accumulation/intensification недель не оставалось.
  // Оставляем ≥1 рабочую неделю до taper: длина окна ≤ taperEnd−1, профиль
  // берётся с КОНЦА (глубокий ×0.50 — всегда последняя неделя перед делодом).
  const taperLen = Math.min(3, Math.max(1, taperEnd - 1));
  const taperStart = Math.max(0, taperEnd - taperLen);
  if (taperEnd - taperStart < 2) return null; // недостаточно нед для taper
  return { start: taperStart, end: taperEnd };
}

/**
 * Taper protocol — постепенное снижение объёма за 2-3 нед до пика/соревнования.
 *
 * В отличие от deload (резкое −50% объём, −25% интенсивность за 1 нед),
 * taper снижает объём ПОСТЕПЕННО (−25%/нед) при СОХРАНЕНИИ интенсивности.
 * Цель: снизить утомление, сохранив адаптацию (Bosquet 2005 meta-analysis:
 * 2-3 нед taper → +2-3% производительность; объём −25%/нед, интенсивность 100%).
 *
 * Применяется к последним 2-3 неделям плана ПЕРЕД финальным deload (или вместо
 * deload если план заканчивается peaking без deload).
 */
export function applyTaperToFinalWeeks(plan: BBPlan, _totalWeeks: number, opts?: { goal?: string }): BBPlan {
  if (!plan || plan.weeks.length < 4) return plan; // taper только для планов ≥4 нед

  const win = taperWindowOf(plan);
  if (!win) return plan;
  const weeks = plan.weeks;
  const taperStart = win.start;
  const taperEnd = win.end;
  const taperLen = taperEnd - taperStart;
  const profileShift = Math.max(0, 3 - taperLen);

  const isStrengthGoal =
    opts?.goal === 'strength_mass' || opts?.goal === 'strength' || (plan as any).goal === 'strength_mass';
  const TAPER_VOLUME = [1.0, 0.75, 0.5];
  const TAPER_RIR_SHIFT = [0, 1, 2];
  // Bosquet 2005 + Helms 2022: на финальном тапере убираем тяжёлые эксцентрики (без 4-2-2-0), сохраняем чёткий контролируемый темп 2-0-1-0.
  const TAPER_TEMPO = isStrengthGoal ? ['2-0-1-0', '2-1-1-0', '2-0-1-0'] : ['3-1-1-0', '2-1-1-0', '2-0-1-0'];

  const newWeeks = weeks.map((w, idx) => {
    if (idx < taperStart || idx >= taperEnd) return w; // не taper-неделя
    if ((w as any).taperApplied === true) return w;
    const curSets = w.sessions.flatMap((s) => s.exercises).reduce((sum, e) => sum + e.sets, 0);
    const prevSets =
      idx > 0 ? weeks[idx - 1].sessions.flatMap((s) => s.exercises).reduce((sum, e) => sum + e.sets, 0) : curSets;
    if (w.deload === true || w.phase === 'deload' || curSets < prevSets * 0.6) return w; // уже deload-неделя — не taper
    const taperWeek = idx - taperStart + profileShift; // профиль с конца окна
    const volumeMult = TAPER_VOLUME[taperWeek] ?? 0.5;
    const rirShift = TAPER_RIR_SHIFT[taperWeek] ?? 2;
    const taperTempo = TAPER_TEMPO[Math.min(taperWeek, TAPER_TEMPO.length - 1)] ?? '2-0-1-0';
    const intensityMult = 1.0; // вес сохраняется (Bosquet 2005)
    const isRealTaper = volumeMult < 1 || rirShift > 0;
    const taperNote = isRealTaper
      ? ` | 📉 Taper: объём ×${volumeMult}, RIR +${rirShift}, темп ${taperTempo} (Bosquet 2005, Helms 2022).`
      : '';
    const newSessions = w.sessions.map((s) => ({
      ...s,
      exercises: s.exercises.map((e) => {
        if ((e as any).warmupActivator) return e;
        // Минимум 2 сета для многоподходных, но сохраняем намеренные 1-сетовые (DC/HIT/widowmaker).
        const minSets = (e.sets || 0) <= 1 ? 1 : 2;
        const sets = Math.max(minSets, Math.round(e.sets * volumeMult));
        const source = e.workSets || [];
        const template = source[source.length - 1] || { reps: e.repsRange[0], rir: e.rir, weight: 0 };
        const workSets = Array.from({ length: sets }, (_, setIndex) => ({
          ...(source[setIndex] || template),
          weight: Math.round((source[setIndex]?.weight ?? template.weight) * intensityMult * 10) / 10,
          rir: Math.min(5, (source[setIndex]?.rir ?? template.rir) + rirShift),
          ...(isRealTaper ? { tempo: taperTempo } : {}),
        }));
        return {
          ...e,
          sets,
          workSets,
          rir: Math.min(5, e.rir + rirShift),
          ...(isRealTaper ? { tempoSpec: taperTempo } : {}),
          comment: (e.comment || '') + taperNote,
        };
      }),
    }));
    return { ...w, sessions: newSessions, taper: true, taperApplied: true, taperVolumeMult: volumeMult };
  });

  // H: тапер режет объём ПОСЛЕ билдера — комментарий схемы обязан отражать факт,
  // иначе на тапер-неделе висит «GVT 10×10 (5×10)» при 3 сетах.
  reconcileSchemeCommentsIn(newWeeks, { reason: (a, m) => `тапер: ${a} из ${m} сетов` });

  return { ...plan, weeks: newWeeks };
}
