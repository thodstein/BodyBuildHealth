/**
 * closed-loop.ts — двусторонняя связка с «Интеллектуальными тренировками» (ТЗ 7.8):
 *  1) фактический недельный тоннаж с разделением по пучкам → эквивалентные сеты по мышечным группам планера;
 *  2) Velocity Loss % и «1ПМ дня» → авторегуляция объёма/RIR (payload `pri` / `volume`).
 * Контракт хранится локально (Offline-First) и применяется через planner-bridge в UI.
 */
import { buildLoopSummary, loadSessions } from './store';
import type { BiomechLoopSummary } from './store';
import { FULL_BODY_MUSCLES } from './full-body';

export const CLOSED_LOOP_CONTRACT_KEY = 'he_biomech_closed_loop_v1';

/**
 * Группы пучков (ядро биомеханики + 28 групп полного тела, включая proposed) →
 * мышечные ключи планировщика/каталога. Группы без отдельной мышечной цели планировщика
 * (`abdominals`, `pelvic_floor`, `mastication`, `thorax`) честно уходят в `core` (пресс/кор).
 */
export const BUNDLE_GROUP_TO_PLANNER_MUSCLE: Record<string, string> = {
  // нижняя часть тела
  quadriceps: 'legs',
  glutes: 'legs',
  adductors: 'legs',
  hamstrings: 'legs',
  hip_flexors: 'legs',
  hip: 'legs',
  deep_hip_rotators: 'legs',
  calves: 'calves',
  lower_leg: 'calves',
  foot_intrinsic: 'calves',
  // корпус
  chest: 'chest',
  lats: 'back',
  traps: 'back',
  spinal_erectors: 'back',
  deep_spine: 'back',
  neck: 'back',
  deltoids: 'shoulders',
  shoulder_girdle: 'shoulders',
  rotator_cuff: 'shoulders',
  shoulder: 'shoulders',
  biceps: 'arms',
  forearm: 'arms',
  hand_intrinsic: 'arms',
  triceps: 'triceps',
  // кор / служебные группы без отдельной цели планировщика
  abdominals: 'core',
  pelvic_floor: 'core',
  thorax: 'core',
  mastication: 'core',
};

/** Точная карта bundleId → groupId по каталогу полного тела (107 пучков, вкл. 73 proposed). */
const FULL_BODY_BUNDLE_GROUP: ReadonlyMap<string, string> = new Map(
  FULL_BODY_MUSCLES.map((m) => [m.bundleId, m.groupId]),
);

export interface ClosedLoopContract {
  schemaVersion: 1;
  generatedAt: number;
  weeklyBundleTonnageKg: Record<string, number>;
  perMuscleTonnageKg: Record<string, number>;
  muscleSharePct: Record<string, number>;
  /** Эквивалентные недельные сеты по фактически нагруженным группам (4–18 на группу). */
  equivalentWeeklySets: Record<string, number>;
  sessionsCount: number;
  avgScore: number;
  latestVelocityLossPct: number;
  latestEstimated1RMKg: number;
  recommendedLoadKg: number;
  recommendedRir: number;
  /** Множитель объёма для применения к плану. */
  volumeMult: number;
  /** Сдвиг RIR (положительный — облегчить, отрицательный — интенсифицировать). */
  rirShift: number;
  note: string;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** Строит локальный контракт Closed-Loop из текущих сессий и дневника. */
export function buildClosedLoopContract(summary?: BiomechLoopSummary | null): ClosedLoopContract {
  const loop = summary ?? buildLoopSummary();
  const bundleTonnage = loop.weeklyBundleTonnageKg ?? {};
  const perMuscle: Record<string, number> = {};
  for (const [bundle, kg] of Object.entries(bundleTonnage)) {
    if (!(kg > 0)) continue;
    // Имя пучка из store — id пучка; группу определяем по каталогу.
    const group = bundleGroupOf(bundle);
    const plannerMuscle = BUNDLE_GROUP_TO_PLANNER_MUSCLE[group] ?? 'core';
    perMuscle[plannerMuscle] = (perMuscle[plannerMuscle] ?? 0) + kg;
  }
  for (const k of Object.keys(perMuscle)) perMuscle[k] = round1(perMuscle[k]);
  const total = Object.values(perMuscle).reduce((a, b) => a + b, 0);
  const shares: Record<string, number> = {};
  for (const [k, v] of Object.entries(perMuscle)) shares[k] = total > 0 ? round1((v / total) * 100) : 0;

  // Недельная цель ~60 рабочих сетов распределяется пропорционально фактическому тоннажу
  // по активным группам (в пределах 4–18 сетов на группу).
  const weeklyTargetSets = 60;
  const equivalentWeeklySets: Record<string, number> = {};
  for (const [k, v] of Object.entries(perMuscle)) {
    const share = total > 0 ? v / total : 0;
    equivalentWeeklySets[k] = Math.max(4, Math.min(18, Math.round(share * weeklyTargetSets)));
  }

  // Последняя сессия: VL%, 1ПМ дня и рекомендации VBT.
  const sessions = [...loadSessions()].sort((a, b) => a.created_at - b.created_at);
  const last = sessions[sessions.length - 1];
  let latestVL = 0;
  let latest1RM = 0;
  if (last) {
    try {
      const vbt = JSON.parse(last.vbt_summary_json || '{}');
      latestVL = Math.max(0, Number(vbt.velocityLossPct) || 0);
      latest1RM = Math.max(0, Number(vbt.estimated1RMKg) || 0);
    } catch {
      /* ignore */
    }
  }
  const auto = loop.autoregulation;
  let volumeMult = 1;
  let rirShift = 0;
  if (latestVL > 30) {
    volumeMult = 0.85;
    rirShift = 1;
  } else if (latestVL > 22) {
    volumeMult = 0.92;
    rirShift = 1;
  } else if (latestVL > 15) {
    volumeMult = 1;
    rirShift = 0;
  } else if (last && latestVL > 0) {
    volumeMult = 1.05;
    rirShift = -1;
  }
  if (loop.avgScore > 0 && loop.avgScore < 65 && rirShift < 1) {
    rirShift = 1;
    volumeMult = Math.min(volumeMult, 0.95);
  }
  const note =
    last == null
      ? 'Нет сессий биомеханики: контракт пуст, планировщик не изменён.'
      : latestVL > 22
        ? `Velocity Loss ${latestVL.toFixed(0)}% — объём ×${volumeMult}, RIR +${rirShift}; распределение по фактическим пучкам.`
        : latestVL > 0
          ? `Velocity Loss ${latestVL.toFixed(0)}% в целевом коридоре — объём ×${volumeMult}, RIR ${rirShift >= 0 ? '+' : ''}${rirShift}.`
          : 'VBT-падение скорости не зафиксировано — применена только корректировка распределения тоннажа.';

  return {
    schemaVersion: 1,
    generatedAt: Date.now(),
    weeklyBundleTonnageKg: bundleTonnage,
    perMuscleTonnageKg: perMuscle,
    muscleSharePct: shares,
    equivalentWeeklySets,
    sessionsCount: loop.sessionsCount,
    avgScore: loop.avgScore,
    latestVelocityLossPct: round1(latestVL),
    latestEstimated1RMKg: round1(latest1RM),
    recommendedLoadKg: auto?.recommendedLoadKg ?? 0,
    recommendedRir: auto?.recommendedRir ?? 2,
    volumeMult: Math.round(volumeMult * 100) / 100,
    rirShift,
    note,
  };
}

function bundleGroupOf(bundleId: string): string {
  // 1) Точный каталог полного тела (107 пучков, вкл. proposed-группы: forearm, rotator_cuff, deep_spine…).
  const fromCatalog = FULL_BODY_BUNDLE_GROUP.get(bundleId);
  if (fromCatalog) return fromCatalog;
  // 2) Эвристика по имени — для свободных/легаси id вне каталога (сохранено прежнее поведение).
  if (bundleId.includes('quadriceps') || bundleId.includes('vastus') || bundleId.includes('rectus_femoris'))
    return 'quadriceps';
  if (bundleId.includes('glute')) return 'glutes';
  if (bundleId.includes('adductor')) return 'adductors';
  if (bundleId.includes('femoris') || bundleId.includes('semitendinosus')) return 'hamstrings';
  if (bundleId.includes('gastrocnemius') || bundleId.includes('soleus') || bundleId.includes('tibialis'))
    return 'calves';
  if (bundleId.includes('pectoralis')) return 'chest';
  if (bundleId.includes('latissimus') || bundleId.includes('dorsi')) return 'lats';
  if (bundleId.includes('trapezius')) return 'traps';
  if (bundleId.includes('erector')) return 'spinal_erectors';
  if (bundleId.includes('deltoideus')) return 'deltoids';
  if (bundleId.includes('brachii') || bundleId.includes('brachialis')) {
    if (bundleId.startsWith('triceps') || bundleId.includes('triceps')) return 'triceps';
    return 'biceps';
  }
  return 'core';
}

/** Сохраняет контракт в локальное хранилище (offline). */
export function saveClosedLoopContract(contract: ClosedLoopContract): boolean {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CLOSED_LOOP_CONTRACT_KEY, JSON.stringify(contract));
    return true;
  } catch {
    return false;
  }
}

export function readClosedLoopContract(): ClosedLoopContract | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(CLOSED_LOOP_CONTRACT_KEY);
    return raw ? (JSON.parse(raw) as ClosedLoopContract) : null;
  } catch {
    return null;
  }
}

/** Payload для planner-bridge kind='pri' (работает и для ББ, и для ПЛ). */
export function buildAutoregApplyPayload(contract: ClosedLoopContract): {
  kind: 'pri';
  label: string;
  data: { volumeMult: number; rirShift: number };
} {
  return {
    kind: 'pri',
    label:
      `Биомеханика: объём ×${contract.volumeMult.toFixed(2)}, RIR ${contract.rirShift >= 0 ? '+' : ''}${contract.rirShift}` +
      (contract.latestVelocityLossPct > 0 ? ` (VL ${contract.latestVelocityLossPct}%)` : ''),
    data: { volumeMult: contract.volumeMult, rirShift: contract.rirShift },
  };
}

/**
 * Payload для planner-bridge kind='volume' (ББ): сеты по фактически нагруженным группам.
 * Если распределение пустое — возвращает null (не отправляем фиктивный объём).
 */
export function buildVolumeApplyPayload(contract: ClosedLoopContract): {
  kind: 'volume';
  label: string;
  data: { sets: Record<string, number>; label: string };
} | null {
  if (!contract || Object.keys(contract.equivalentWeeklySets).length === 0) return null;
  return {
    kind: 'volume',
    label: `Биомеханика · фактический тоннаж по пучкам (${Object.keys(contract.perMuscleTonnageKg).length} групп)`,
    data: {
      sets: { ...contract.equivalentWeeklySets },
      label: `факт. тоннаж по пучкам, сессий: ${contract.sessionsCount}`,
    },
  };
}

/** Сводка контракта для UI (краткие строки). */
export function closedLoopSummaryLines(contract: ClosedLoopContract): string[] {
  const lines: string[] = [contract.note];
  const sets = Object.entries(contract.equivalentWeeklySets);
  if (sets.length) lines.push('Эквивалентные сеты: ' + sets.map(([m, s]) => `${m} ${s}`).join(' · '));
  if (contract.latestEstimated1RMKg > 0)
    lines.push(
      `1ПМ дня (LVP/VBT): ${contract.latestEstimated1RMKg} кг · рек. вес ${contract.recommendedLoadKg} кг · RIR ${contract.recommendedRir}`,
    );
  return lines;
}
