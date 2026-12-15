/**
 * combat-workmax.ts — веса для единоборств из профиля (workMax).
 * Изолировано. Не трогает bb/strength-sport.
 * Логика: сначала точный workMaxByExercise[id], затем групповой workMax[muscle],
 * затем эвристика от bodyweight/дефолтов.
 */

import { cbEquipmentOf } from './combat-equipment';
import {
  hasCombatWeightData,
  normalizeCombatInventory,
  platePairsToPlateWeights,
  type CombatInventory,
} from './combat-inventory';
import { roundToAvailablePlates } from '../bb/bb-plates.engine';

export type CombatWorkMax = Record<string, number>;
export type CombatWorkMaxByExercise = Record<string, number>;

const DEFAULTS: Record<string, number> = {
  bench_bar: 80,
  row_bar: 70,
  squat: 90,
  front_squat: 85,
  rdl: 80,
  ohp: 50,
  pullup: 0,
  gi_grip_pullup: 0,
  face_pull: 30,
  neck_harness_ext: 10,
  neck_lateral_flex: 8,
  neck_bridge_wrestler: 0,
  plate_pinch: 0,
  landmine_rotation: 20,
  landmine_180: 20,
  pallof_rotation_press: 15,
  suitcase_carry: 24,
  med_ball_throw: 8,
  wrist_roller: 5,
  // новые
  hang_clean: 60,
  high_pull: 60,
  push_press: 55,
  trap_bar_dead: 100,
  zercher_squat: 70,
  nordic_curl: 0,
  glute_ham_raise: 0,
  step_up: 40,
  hip_thrust: 80,
  kb_swing: 24,
  box_jump: 0,
  depth_jump: 0,
  broad_jump: 0,
  med_ball_slam: 8,
  med_ball_rot_throw: 6,
  farmer_carry: 32,
  sled_push: 80,
  sled_pull: 60,
  fat_bar_row: 60,
  towel_pullup: 0,
  rope_climb: 0,
  wrist_flexion: 10,
  wrist_extension: 8,
  neck_flexion: 10,
  neck_rotation: 8,
  deadbug: 0,
  hollow_hold: 0,
  side_plank: 0,
  ab_wheel: 0,
  copenhagen_plank: 0,
  band_external_rotation: 0,
  band_pull_apart: 0,
  ytw_raise: 0,
  single_arm_row: 32,
  landmine_press: 30,
  battle_rope: 0,
  sledge_hammer: 8,
  // G8-review: гантельные базы. row_db — та же тяга одной рукой, что single_arm_row (32);
  // goblet_squat намеренно НЕ выводится из штангового приседа (0.85×quads дал бы
  // 80-100 кг гантель, которых не бывает). Рабочий дефолт — 24 кг; гантель
  // округляется шагом 2 кг (см. weightForCombatExerciseResolved), поэтому
  // двойного 24→25→26 больше нет. Правится вручную в карточке.
  row_db: 32,
  goblet_squat: 24,
};

// маппинг combat id → ключи workMax (групповые)
export const MUSCLE_FOR: Record<string, string> = {
  bench_bar: 'chest',
  row_bar: 'back',
  ohp: 'shoulders',
  pullup: 'back',
  gi_grip_pullup: 'back',
  face_pull: 'shoulders',
  squat: 'quads',
  front_squat: 'quads',
  rdl: 'hamstrings',
  bulgarian_split_heavy: 'quads',
  single_leg_rdl_combat: 'hamstrings',
  cossack_squat: 'quads',
  calf_raise: 'calves',
  neck_harness_ext: 'neck',
  neck_lateral_flex: 'neck',
  neck_bridge_wrestler: 'neck',
  neck_flexion: 'neck',
  neck_rotation: 'neck',
  plate_pinch: 'grip',
  wrist_roller: 'grip',
  wrist_flexion: 'grip',
  wrist_extension: 'grip',
  towel_pullup: 'grip',
  rope_climb: 'grip',
  fat_bar_row: 'back',
  single_arm_row: 'back',
  hang_clean: 'legs',
  high_pull: 'back',
  push_press: 'shoulders',
  trap_bar_dead: 'legs',
  zercher_squat: 'quads',
  nordic_curl: 'hamstrings',
  glute_ham_raise: 'hamstrings',
  step_up: 'quads',
  hip_thrust: 'glutes',
  landmine_rotation: 'core',
  landmine_180: 'core',
  pallof_rotation_press: 'core',
  suitcase_carry: 'core',
  farmer_carry: 'grip',
  sled_push: 'legs',
  sled_pull: 'back',
  med_ball_throw: 'core',
  med_ball_slam: 'core',
  med_ball_rot_throw: 'core',
  deadbug: 'core',
  hollow_hold: 'core',
  side_plank: 'core',
  ab_wheel: 'core',
  copenhagen_plank: 'core',
  band_external_rotation: 'shoulders',
  band_pull_apart: 'shoulders',
  ytw_raise: 'shoulders',
  landmine_press: 'shoulders',
  kb_swing: 'core',
  box_jump: 'legs',
  depth_jump: 'legs',
  broad_jump: 'legs',
  battle_rope: 'core',
  sledge_hammer: 'core',
  // G8: замены того же паттерна (вес считается от группового workMax, не выдуман)
  bench_db: 'chest',
  bench_floor: 'chest',
  pushup: 'chest',
  row_db: 'back',
  row_tbar: 'back',
  seated_row: 'back',
  row_inverted: 'back',
  pulldown: 'back',
  chinup: 'back',
  ohp_seated: 'shoulders',
  db_press: 'shoulders',
  hack_squat: 'quads',
  leg_press: 'quads',
  squat_ssb: 'quads',
  deadlift: 'legs',
  rdl_db: 'hamstrings',
  cable_woodchop: 'core',
  pallof_press: 'core',
  farmer_walk: 'grip',
};

// bodyweight эвристики (когда нет workMax)
const BW_COEFF: Record<string, number> = {
  squat: 1.1,
  front_squat: 1.0,
  bench_bar: 1.0,
  row_bar: 0.9,
  ohp: 0.6,
  rdl: 1.0,
  bulgarian_split_heavy: 0.5,
  single_leg_rdl_combat: 0.4,
};

export function getCombatWorkMax(
  exId: string,
  workMaxByExercise?: CombatWorkMaxByExercise | null,
  workMax?: CombatWorkMax | null,
  bodyweight?: number | null,
): number | null {
  // 1) точный по упражнению
  if (workMaxByExercise) {
    // пробуем точный ключ и нормализованный lower
    const exact = workMaxByExercise[exId];
    if (typeof exact === 'number' && Number.isFinite(exact) && exact > 0) return exact;
    const low = workMaxByExercise[exId.toLowerCase()];
    if (typeof low === 'number' && Number.isFinite(low) && low > 0) return low;
  }
  // 2) групповой workMax (chest/back/quads etc)
  if (workMax) {
    const muscle = MUSCLE_FOR[exId];
    if (muscle && typeof workMax[muscle] === 'number' && workMax[muscle] > 0) {
      // для группового — применяем коэф (чтоб не отдавать присед 120 на жим)
      // но для основных — 1:1
      const coeffs: Record<string, number> = {
        chest: exId === 'bench_bar' ? 1 : 0.85,
        back: exId === 'row_bar' || exId === 'pullup' ? 1 : 0.9,
        shoulders: exId === 'ohp' ? 1 : 0.9,
        quads: exId === 'squat' || exId === 'front_squat' ? 1 : 0.85,
        hamstrings: exId === 'rdl' || exId.includes('rdl') ? 1 : 0.85,
      };
      const c = coeffs[muscle] ?? 1;
      return Math.round((workMax[muscle] * c) / 2.5) * 2.5;
    }
    // также пробуем общие ключи squat/bench/deadlift
    const alias: Record<string, string[]> = {
      bench_bar: ['bench', 'chest', 'push'],
      squat: ['squat', 'quads', 'legs'],
      front_squat: ['frontSquat', 'squat', 'quads'],
      rdl: ['deadlift', 'hamstrings', 'hinge'],
      ohp: ['overheadPress', 'shoulders', 'press'],
      row_bar: ['row', 'back'],
      pullup: ['pullup', 'back'],
    };
    const al = alias[exId];
    if (al)
      for (const k of al)
        if (typeof (workMax as any)[k] === 'number' && (workMax as any)[k] > 0) return (workMax as any)[k];
  }
  // 3) bodyweight эвристика
  if (typeof bodyweight === 'number' && Number.isFinite(bodyweight) && bodyweight > 30) {
    const coeff = BW_COEFF[exId];
    if (coeff) return Math.round((bodyweight * coeff) / 2.5) * 2.5;
  }
  // 4) дефолт
  if (DEFAULTS[exId] != null) return DEFAULTS[exId];
  return null;
}

/** Канон гирь, когда своих весов не задали (G8: 8/16/24/32). */
const KB_COMBAT_FALLBACK = [8, 16, 24, 32];

/**
 * G8: шаг снаряда для СГЕНЕРИРОВАННЫХ весов. Применяется только когда список
 * оборудования или инвентарь заданы явно; пустой/отсутствующий список без
 * инвентаря — легаси-поведение (байт-в-байт те же планы).
 *
 *  • штанга — `roundToAvailablePlates` по инвентарю (гриф + блины): ближайший
 *    реально достижимый вес. Гриф не задан или набора нет — прежний шаг 2.5 кг
 *    (канон билдера, roundWeightCB): без грифа абсолютный вес не определить;
 *  • гантели — ближайший вес из инвентаря (`dbSteps`), иначе 2 кг: канона шага
 *    гантелей в репо нет, 2 кг — реальный шаг стоек (1.25 кг — это блин на
 *    гриф, а не гантель);
 *  • гиря — ближайшая из инвентаря (`kbWeights`), иначе 8/16/24/32 кг (гирь
 *    22.5/25 кг не бывает). Потолок 32 кг осознанный: 40 кг снапнется в 32, а
 *    не в несуществующую/недоступную гирю; вес выше 32 — повод вписать точный
 *    workMax, а не ждать 40 из эвристики;
 *  • тренажёр/блок — 2 кг;
 *  • резинки/свой вес/санки/прочее — без изменений (кг там не дробятся).
 *
 * Инвентарь — это «что физически есть в зале», не медицинская норма. Значения
 * по умолчанию не подставляются: нет инвентаря — прежний снап по классу.
 * Функция идемпотентна.
 */
export function snapCombatWeightToEquipment(
  id: string,
  weight: number,
  equipment?: string[] | null,
  inventory?: CombatInventory | null,
): number {
  if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) return weight;
  const equipmentGiven = Array.isArray(equipment) && equipment.length > 0;
  const inv = normalizeCombatInventory(inventory);
  if (!equipmentGiven && !hasCombatWeightData(inv)) return weight;
  switch (cbEquipmentOf(id)) {
    case 'barbell': {
      // Без грифа абсолютный вес неизвестен: блины без «нуля» дали бы недостижимый
      // итог (50 кг из 10 кг при паре 25), поэтому остаёмся на легаси-шаге 2.5.
      if (inv?.barWeight == null) return Math.round(weight / 2.5) * 2.5;
      return roundToAvailablePlates(weight, platePairsToPlateWeights(inv.platePairs), inv.barWeight);
    }
    case 'dumbbell':
      return inv?.dbSteps?.length ? nearestCombatWeight(inv.dbSteps, weight) : Math.round(weight / 2) * 2;
    case 'kettlebell':
      return nearestCombatWeight(inv?.kbWeights?.length ? inv.kbWeights : KB_COMBAT_FALLBACK, weight);
    case 'machine':
    case 'cable':
      return Math.round(weight / 2) * 2;
    default:
      return weight;
  }
}

/** Ближайшее доступное значение; при равенстве — меньшее (список отсортирован). */
function nearestCombatWeight(values: number[], weight: number): number {
  let best = values[0];
  for (const v of values) if (Math.abs(v - weight) < Math.abs(best - weight)) best = v;
  return best;
}

export function weightForCombatExerciseResolved(
  exId: string,
  opts: {
    workMaxByExercise?: CombatWorkMaxByExercise | null;
    workMax?: CombatWorkMax | null;
    bodyweight?: number | null;
    goalMult?: number;
    outsideMult?: number;
  },
): number {
  const bw = getCombatWorkMax(exId, opts.workMaxByExercise, opts.workMax, opts.bodyweight);
  const base = bw ?? DEFAULTS[exId] ?? 50;
  const gm = opts.goalMult ?? 1;
  const om = opts.outsideMult != null && opts.outsideMult < 0.75 ? 0.93 : 1;
  // bodyweight / hold / self-loaded: pullup, pinch и валик — упражнения БЕЗ
  // внешнего веса. PRO-3: `roller` добавлен в условие — раньше он не проходил
  // внешний guard (нет 'pullup'/'pinch'/'carry' в id) и доезжал до DEFAULTS=5кг,
  // хотя combat-builder считает тот же валик нулевым (bodyweightIds).
  if (exId.includes('pullup') || exId.includes('pinch') || exId.includes('roller')) return 0;
  if (exId.includes('carry') && exId !== 'suitcase_carry') {
    // carry — вес сохраняем
  }
  const raw = base * gm * om;
  // G8: гантель живёт на шаге 2 кг, а не на штанговых 2.5. Общий 2.5-шаг давал
  // дефолт гоблета 24 → 25, после чего снап по оборудованию превращал 25 в 26:
  // спортсмен получал «26 кг» там, где посчитано 24. Округляем шагом снаряда
  // сразу (снап ниже остаётся идемпотентным).
  if (cbEquipmentOf(exId) === 'dumbbell') return Math.round(raw / 2) * 2;
  return Math.round(raw / 2.5) * 2.5;
}
