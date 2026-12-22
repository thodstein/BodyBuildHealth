/**
 * combat-builder.engine.ts — генератор плана для единоборств (бокс/MMA/борьба/кик).
 * Только силовая часть зала. Внешняя нагрузка (ринг/татами) — через OutsideLoad.
 * Приоритеты: шея, хват, кор-ротация, унилатеральные ноги, тяги.
 */
import {
  computeOutsideMetrics,
  outsideVolumeMultiplier,
  outsideFrequencyPenalty,
  isDayConflictWithOutside,
  type OutsideLoad,
} from '../outside-load.engine';
import { getCombatPattern, recommendCombatPattern, type CombatPattern } from './combat-split-patterns';
import {
  phaseForCombatWeekATR,
  rirForCombatPhase,
  repsForCombatPhase,
  isDeloadWeekATR,
  isTaperWeek,
  conjugateMethodForSession,
  postFightWeekIndex,
  clampInSeasonSessions,
  IN_SEASON_SET_SHARE,
  POST_FIGHT_SET_SHARE,
} from './combat-periodization.engine';
import {
  isTaperByFightDate,
  taperVolumeMultiplier,
  buildTaperRationale,
  taperSplitForWeek,
  validateTaperConfig,
  fightWeekIndex,
  recommendTaperWeeks,
} from './combat-taper.engine';
import {
  taperFactLine,
  taperPeakSets,
  trimWeekToSets,
  recomputeSessionDuration,
  recomputeWeekAggregates,
} from './combat-trim';
import {
  weightCutVolumeMultiplier,
  weightCutNutritionForWeek,
  weightCutRehydrationNotes,
  buildWeightCutProtocol,
  weightCutPhaseForWeek,
  weightCutProtocolAudit,
} from './combat-weight-cut.engine';
import {
  conditioningSetCost,
  effectiveWeeklySetBudget,
  MIN_SETS_PER_EXERCISE,
  MAX_TRIM_PASSES_PER_EX,
  MAX_TRIM_ITERATIONS,
} from './combat-budget-constants';
import {
  buildConditioningRationale,
  conditioningModeNotes,
  conditioningSessionsForWeek,
} from './combat-conditioning.engine';
import {
  filterByTierCB,
  filterByInjuryCB,
  selectDiverseCB,
  CB_ANGLE_CLASSES,
  tierForCB,
  gentleFactorForCB,
  repsCapForCB,
  admitCombatExercise,
  HIGH_IMPACT_IDS,
  type CombatAdmitCtx,
} from './combat-selection';
import { accentForDiscipline, accentForFightStyle, styleNarrative } from './combat-specialization';
import { fightEnergyProfile, CUT_WARN_PCT } from './combat-science';
import { tempoForCB, restForCB } from './combat-loading';
import { adaptForPEDsCombat } from './combat-ped-adaptation';
import { filterByMobilityCB, isAxialLoadExerciseCB, isMobilityRestrictedCB } from './combat-mobility';
import { validateSyncCombat, sessionLimitsForCombat } from './combat-limits';
import { applyCombatDUP } from './combat-dup';
import { applyCombatIntensity } from './combat-intensity';
import { weightForCombatExerciseResolved, snapCombatWeightToEquipment } from './combat-workmax';
import { CB_EQUIPMENT, cbEquipmentOf, equipmentAllows } from './combat-equipment';
import { hasCombatWeightData, normalizeCombatInventory } from './combat-inventory';
import { sparringToOutsideLoad, sparringWeeklyLoad, sparringSummary } from './combat-sparring.engine';
import {
  teenCombatGates,
  hasWeightManipulation,
  neckExtensionCutoffKg,
  concussionProtocol,
  sparringSafetyErrors,
  teenNeckIsoFallback,
  NECK_FLEX_EXT_CUTOFF,
} from './combat-safety.engine';
import { weightToClassBoundary, weightClassLine } from './combat-weight-class.engine';
import {
  femaleCutTempoDefault,
  femaleCombatNotes,
  travelPoolFilter,
  travelVolumeMult,
  travelTaperNote,
} from './combat-female-travel.engine';
import { cycleModulationFor } from './combat-female-cycle';
import { isExcludeInjuryCB } from './combat-selection';
import { combatDiaryGroupFor } from './combat-diary.engine';
import { computeRecoveryMultiplier, computeNutritionMultiplier } from '../recovery-budget.engine';
import { COMBAT_LANDMARKS } from './combat-volume';
import {
  volumeGoalBase,
  weekVolumeScale,
  effectiveWeekBudget,
  deloadTypeRules,
  progressionStrategyRule,
  validCalibrationGroups,
  validCalibrationEntries,
} from './combat-volume-strategy';
import { variantRationale, variantConditioningBias, getCombatStyleVariant } from './combat-discipline-variants';
import { getCombatCycle } from './combat-cycle-library';
import { inCombatGroup } from './combat-groups';
import {
  vbtRecommendationCombat,
  vbtHistoryForLift,
  vbtEwma,
  diagnoseVelocityLossCombat,
  vbtTrendForLift,
  atrTransitionHintForTrend,
  combatLossThresholdForGoal,
} from './combat-vbt.engine';
import type { VbtHistoryEntry } from './combat-vbt.engine';
import { coreWeeklyPlan, parseHoldSeconds } from './combat-core.engine';
import { neckWeeklyPlan, neckProgressionFor, NECK_IDS, getNeckMeta } from './combat-neck.engine';
import type {
  CombatInput,
  CombatPlan,
  CombatWeek,
  CombatSession,
  CombatExercise,
  CombatSet,
  CombatPhase,
  CombatPedPhase,
} from './combat.types';

const POOL_BY_TAG: Record<string, string[]> = {
  upper_power: [
    'bench_bar',
    'bench_db',
    'row_bar',
    'row_db',
    'ohp',
    'db_press',
    'pullup',
    'neck_harness_ext',
    'neck_lateral_flex',
    'neck_isometric_front',
    'neck_isometric_side',
    'gi_grip_pullup',
    'face_pull',
    'push_press',
    'landmine_press',
    'fat_bar_row',
    'towel_pullup',
    'band_pull_apart',
    'ytw_raise',
    'single_arm_row',
    // E1.7: ротация/плио доступны и в силовом дне (замена аксессуара, не вставка)
    'landmine_rotation',
    'landmine_180',
    'med_ball_rot_throw',
    'pallof_rotation_press',
    'med_ball_throw',
    'med_ball_slam',
  ],
  lower_power: [
    'squat',
    'goblet_squat',
    'front_squat',
    'rdl',
    'rdl_db',
    'bulgarian_split_heavy',
    'single_leg_rdl_combat',
    'cossack_squat',
    'calf_raise',
    'trap_bar_dead',
    'zercher_squat',
    'nordic_curl',
    'glute_ham_raise',
    'step_up',
    'hip_thrust',
    'kb_swing',
    'landmine_180',
    'med_ball_rot_throw',
    'box_jump',
    'broad_jump',
  ],
  full_power: [
    'bench_bar',
    'bench_db',
    'row_bar',
    'row_db',
    'squat',
    'goblet_squat',
    'rdl',
    'rdl_db',
    'ohp',
    'db_press',
    'pullup',
    'neck_harness_ext',
    'neck_isometric_back',
    'plate_pinch',
    'hang_clean',
    'high_pull',
    'push_press',
    'landmine_press',
    'farmer_carry',
    'kb_swing',
    'hip_thrust',
    'landmine_rotation',
    'med_ball_rot_throw',
    'pallof_rotation_press',
    'box_jump',
  ],
  full_conditioning: [
    'neck_harness_ext',
    'neck_lateral_flex',
    'neck_flexion',
    'neck_rotation',
    'neck_isometric_front',
    'neck_isometric_side',
    'neck_band_rotation_isometric',
    'neck_eccentric_flexion',
    'landmine_rotation',
    'landmine_180',
    'pallof_rotation_press',
    'med_ball_throw',
    'med_ball_slam',
    'med_ball_rot_throw',
    'box_jump',
    'depth_jump',
    'broad_jump',
    'gi_grip_pullup',
    'suitcase_carry',
    'sled_push',
    'sled_pull',
    'deadbug',
    'hollow_hold',
    'side_plank',
    'ab_wheel',
    'copenhagen_plank',
    'battle_rope',
  ],
  neck_grip: [
    'neck_harness_ext',
    'neck_lateral_flex',
    'neck_bridge_wrestler',
    'neck_flexion',
    'neck_rotation',
    'neck_isometric_front',
    'neck_isometric_back',
    'neck_isometric_side',
    'neck_band_rotation_isometric',
    'neck_eccentric_flexion',
    'neck_harness_rotation',
    'gi_grip_pullup',
    'plate_pinch',
    'wrist_roller',
    'wrist_flexion',
    'wrist_extension',
    'towel_pullup',
    'rope_climb',
    'fat_bar_row',
    'farmer_carry',
    'sledge_hammer',
  ],
};

function clampWeeks(w: number): number {
  return Math.max(2, Math.min(12, Math.round(Number(w) || 6)));
}
function clampDays(d: number): number {
  return Math.max(2, Math.min(4, Math.round(Number(d) || 3)));
}

/** Нормализованные недели поездки: целые 1..clampWeeks(weeks), уникальные, по возрастанию. */
function normalizedTravelWeeks(raw: unknown, weeksRaw?: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const maxWeek = clampWeeks(Number(weeksRaw) || 6);
  const set = new Set<number>();
  for (const v of raw) {
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= maxWeek) set.add(n);
  }
  return [...set].sort((a, b) => a - b);
}

const CB_EX_META: Record<string, { name: string; group: string; pattern: string }> = {
  bench_bar: { name: 'Жим лёжа', group: 'chest', pattern: 'horizontal_push' },
  row_bar: { name: 'Тяга штанги', group: 'back', pattern: 'horizontal_pull' },
  ohp: { name: 'Жим стоя', group: 'shoulders', pattern: 'vertical_push' },
  pullup: { name: 'Подтягивания', group: 'back', pattern: 'vertical_pull' },
  neck_harness_ext: { name: 'Шея с упряжью (разгибание)', group: 'neck', pattern: 'isolation' },
  neck_lateral_flex: { name: 'Шея боковая', group: 'neck', pattern: 'isolation' },
  neck_bridge_wrestler: { name: 'Борцовский мост', group: 'neck', pattern: 'isolation' },
  gi_grip_pullup: { name: 'Подтягивания на кимоно', group: 'back', pattern: 'vertical_pull' },
  face_pull: { name: 'Тяга к лицу', group: 'shoulders', pattern: 'isolation' },
  squat: { name: 'Присед', group: 'legs', pattern: 'squat' },
  front_squat: { name: 'Фронт-присед', group: 'legs', pattern: 'squat' },
  rdl: { name: 'Румынская тяга', group: 'legs', pattern: 'hinge' },
  bulgarian_split_heavy: { name: 'Болгарский тяжёлый', group: 'legs', pattern: 'lunge' },
  single_leg_rdl_combat: { name: 'Румынка на одной ноге', group: 'legs', pattern: 'hinge' },
  cossack_squat: { name: 'Казачий присед', group: 'legs', pattern: 'squat' },
  calf_raise: { name: 'Подъёмы на носки', group: 'legs', pattern: 'isolation' },
  plate_pinch: { name: 'Щипок блинов', group: 'grip', pattern: 'isolation' },
  landmine_rotation: { name: 'Лэндмайн ротация', group: 'core', pattern: 'rotation' },
  landmine_180: { name: 'Лэндмайн 180', group: 'core', pattern: 'rotation' },
  pallof_rotation_press: { name: 'Паллоф+ротация', group: 'core', pattern: 'anti_rotation' },
  suitcase_carry: { name: 'Чемодан', group: 'core', pattern: 'carry' },
  med_ball_throw: { name: 'Медбол бросок', group: 'core', pattern: 'plyo' },
  wrist_roller: { name: 'Валик', group: 'grip', pattern: 'isolation' },
  // --- расширение 40 ---
  hang_clean: { name: 'Взятие с виса', group: 'legs', pattern: 'oly' },
  high_pull: { name: 'Высокая тяга', group: 'back', pattern: 'oly' },
  push_press: { name: 'Жимовой швунг', group: 'shoulders', pattern: 'vertical_push' },
  trap_bar_dead: { name: 'Трэп-тяга', group: 'legs', pattern: 'hinge' },
  zercher_squat: { name: 'Зерчер-присед', group: 'legs', pattern: 'squat' },
  nordic_curl: { name: 'Нордик', group: 'legs', pattern: 'hinge' },
  glute_ham_raise: { name: 'GHR', group: 'legs', pattern: 'hinge' },
  step_up: { name: 'Зашагивания', group: 'legs', pattern: 'lunge' },
  hip_thrust: { name: 'Ягодичный мост', group: 'legs', pattern: 'hinge' },
  kb_swing: { name: 'Мах гирей', group: 'core', pattern: 'hinge' },
  box_jump: { name: 'Прыжок на тумбу', group: 'legs', pattern: 'plyo' },
  depth_jump: { name: 'Глубинный прыжок', group: 'legs', pattern: 'plyo' },
  broad_jump: { name: 'Прыжок в длину', group: 'legs', pattern: 'plyo' },
  med_ball_slam: { name: 'Медбол слэм', group: 'core', pattern: 'plyo' },
  med_ball_rot_throw: { name: 'Медбол ротационный бросок', group: 'core', pattern: 'rotation' },
  farmer_carry: { name: 'Фермерская прогулка', group: 'grip', pattern: 'carry' },
  sled_push: { name: 'Сани толкание', group: 'legs', pattern: 'carry' },
  sled_pull: { name: 'Сани тяга', group: 'back', pattern: 'carry' },
  fat_bar_row: { name: 'Тяга толстым грифом', group: 'back', pattern: 'horizontal_pull' },
  towel_pullup: { name: 'Подтягивания на полотенце', group: 'grip', pattern: 'vertical_pull' },
  rope_climb: { name: 'Канат', group: 'grip', pattern: 'vertical_pull' },
  wrist_flexion: { name: 'Сгибания запястий', group: 'grip', pattern: 'isolation' },
  wrist_extension: { name: 'Разгибания запястий', group: 'grip', pattern: 'isolation' },
  neck_flexion: { name: 'Шея сгибание (кивок)', group: 'neck', pattern: 'isolation' },
  neck_rotation: { name: 'Шея ротация с резинкой', group: 'neck', pattern: 'isolation' },
  neck_isometric_front: { name: 'Изометрия шеи фронтальная', group: 'neck', pattern: 'isolation' },
  neck_isometric_back: { name: 'Изометрия затылок', group: 'neck', pattern: 'isolation' },
  neck_isometric_side: { name: 'Изометрия боковая', group: 'neck', pattern: 'isolation' },
  neck_band_rotation_isometric: { name: 'Ротация изометрия с резинкой', group: 'neck', pattern: 'isolation' },
  neck_eccentric_flexion: { name: 'Эксцентрика шеи (3с)', group: 'neck', pattern: 'isolation' },
  neck_harness_rotation: { name: 'Шея ротация с упряжью', group: 'neck', pattern: 'isolation' },
  deadbug: { name: 'Мёртвый жук', group: 'core', pattern: 'anti_extension' },
  hollow_hold: { name: 'Лодочка', group: 'core', pattern: 'anti_extension' },
  side_plank: { name: 'Боковая планка', group: 'core', pattern: 'anti_lateral' },
  ab_wheel: { name: 'Колесо', group: 'core', pattern: 'anti_extension' },
  copenhagen_plank: { name: 'Копенгаген планка', group: 'core', pattern: 'anti_lateral' },
  band_external_rotation: { name: 'Ротация плеча с резинкой', group: 'shoulders', pattern: 'isolation' },
  band_pull_apart: { name: 'Разведения с резинкой', group: 'shoulders', pattern: 'isolation' },
  ytw_raise: { name: 'Y-T-W подъёмы', group: 'shoulders', pattern: 'isolation' },
  single_arm_row: { name: 'Тяга гантели одной', group: 'back', pattern: 'horizontal_pull' },
  landmine_press: { name: 'Лэндмайн жим', group: 'shoulders', pattern: 'vertical_push' },
  battle_rope: { name: 'Канаты', group: 'core', pattern: 'conditioning' },
  sledge_hammer: { name: 'Кувалда по покрышке', group: 'core', pattern: 'rotation' },
  // G8: замены того же движения из каталога (read-only ссылка на exercise-catalog).
  // Группа — зальная группа combat (тяга/оли = legs), паттерн — каталога.
  bench_db: { name: 'Жим гантелей лёжа', group: 'chest', pattern: 'horizontal_push' },
  bench_floor: { name: 'Жим с пола', group: 'chest', pattern: 'horizontal_push' },
  pushup: { name: 'Отжимания от пола', group: 'chest', pattern: 'horizontal_push' },
  row_db: { name: 'Тяга гантели в наклоне', group: 'back', pattern: 'horizontal_pull' },
  row_tbar: { name: 'Тяга Т-грифа', group: 'back', pattern: 'horizontal_pull' },
  seated_row: { name: 'Тяга горизонтального блока', group: 'back', pattern: 'horizontal_pull' },
  row_inverted: { name: 'Тяга в висе', group: 'back', pattern: 'horizontal_pull' },
  pulldown: { name: 'Тяга верхнего блока', group: 'back', pattern: 'vertical_pull' },
  chinup: { name: 'Подтягивания обратным хватом', group: 'back', pattern: 'vertical_pull' },
  ohp_seated: { name: 'Армейский жим сидя', group: 'shoulders', pattern: 'vertical_push' },
  db_press: { name: 'Жим гантелей сидя', group: 'shoulders', pattern: 'vertical_push' },
  hack_squat: { name: 'Гакк-приседания', group: 'legs', pattern: 'squat' },
  leg_press: { name: 'Жим ногами (45°)', group: 'legs', pattern: 'squat' },
  squat_ssb: { name: 'Приседания ССБ', group: 'legs', pattern: 'squat' },
  goblet_squat: { name: 'Кубковый присед', group: 'legs', pattern: 'squat' },
  deadlift: { name: 'Становая тяга (классика)', group: 'legs', pattern: 'hinge' },
  rdl_db: { name: 'Румынская тяга с гантелями', group: 'legs', pattern: 'hinge' },
  cable_woodchop: { name: 'Дровосек на блоке', group: 'core', pattern: 'rotation' },
  pallof_press: { name: 'Паллоф-пресс', group: 'core', pattern: 'anti_rotation' },
  farmer_walk: { name: 'Фермерская прогулка', group: 'grip', pattern: 'carry' },
};
/** Русское имя упражнения по id (для UI: шит замены, точные веса). Фолбэк — сам id. */
export function cbExerciseName(id: string): string {
  return CB_EX_META[id]?.name || id;
}
/** Мета замены: движковая (имя/группа/паттерн) или фолбэк текущей — никогда 'core'/'unknown'. */
export function resolveCombatSwapMeta(
  newId: string,
  fallback: { name: string; group: string; pattern: string },
): { name: string; group: string; pattern: string } {
  const m = CB_EX_META[newId];
  return m ? { name: m.name, group: m.group, pattern: m.pattern } : fallback;
}

/** Потолок списка замены: 8 строк хватает для «того же движения», дальше — шум. */
const CB_SWAP_LIMIT = 8;

/**
 * G8-review: «семья движения» для третьего эшелона замены. Раньше хвост списка
 * добивался любым допустимым id (жим лёжа → жим ногами в тренажёре). Теперь
 * дальше паттерна/группы предлагаются ТОЛЬКО родственные паттерны.
 */
const CB_SWAP_FAMILY: Record<string, string[]> = {
  horizontal_push: ['horizontal_push', 'vertical_push'],
  vertical_push: ['vertical_push', 'horizontal_push'],
  horizontal_pull: ['horizontal_pull', 'vertical_pull'],
  vertical_pull: ['vertical_pull', 'horizontal_pull'],
  squat: ['squat', 'lunge'],
  lunge: ['lunge', 'squat'],
  hinge: ['hinge'],
  carry: ['carry'],
  rotation: ['rotation', 'anti_rotation'],
  anti_rotation: ['anti_rotation', 'rotation'],
  anti_extension: ['anti_extension', 'anti_lateral'],
  anti_lateral: ['anti_lateral', 'anti_extension'],
  plyo: ['plyo'],
  oly: ['oly'],
  isolation: ['isolation'],
  conditioning: ['conditioning'],
};

/** Паттерн движения по id (для замены/тестов; undefined — id вне канона). */
export function cbExercisePattern(id: string): string | undefined {
  return CB_EX_META[id]?.pattern;
}

/**
 * G8: кандидаты замены по паттерну, а не по узкой STRICT-группе (шея/хват/ротация).
 * Порядок: тот же паттерн+группа (`CB_EX_META.pattern`/`group`) → тот же паттерн →
 * та же группа → только родственные паттерны (`CB_SWAP_FAMILY`). Никакого
 * произвольного «остального» хвоста. Каждый кандидат проходит единый admit-гейт
 * (исключения, подросток, травма, мобильность, осевая, lowImpact, оборудование).
 * Текущий id не предлагается; неизвестный id (нет меты) — пустой список.
 */
export function cbSwapCandidates(id: string, ctx: CombatAdmitCtx): string[] {
  const cur = CB_EX_META[id];
  if (!cur) return [];
  const family = CB_SWAP_FAMILY[cur.pattern] || [];
  const exact: string[] = [];
  const samePattern: string[] = [];
  const sameGroup: string[] = [];
  const kin: string[] = [];
  for (const cand of Object.keys(CB_EQUIPMENT)) {
    if (cand === id) continue;
    const meta = CB_EX_META[cand];
    if (!meta) continue;
    if (meta.pattern === cur.pattern && meta.group === cur.group) exact.push(cand);
    else if (meta.pattern === cur.pattern) samePattern.push(cand);
    else if (meta.group === cur.group) sameGroup.push(cand);
    else if (family.includes(meta.pattern)) kin.push(cand);
  }
  const out: string[] = [];
  for (const cand of [...exact, ...samePattern, ...sameGroup, ...kin]) {
    if (out.length >= CB_SWAP_LIMIT) break;
    if (admitCombatExercise(cand, ctx)) out.push(cand);
  }
  return out;
}
/** RU-подписи ids для rationale/отчёта (видны пользователю в плане). */
const CB_RU_DISC: Record<string, string> = {
  boxing: 'Бокс',
  mma: 'ММА',
  wrestling: 'Борьба',
  kickboxing: 'Кикбоксинг',
  general: 'Общая',
};
const CB_RU_GOAL: Record<string, string> = {
  power: 'взрывная сила',
  endurance: 'выносливость',
  maintenance: 'поддержание',
  camp: 'кэмп к бою',
  weight_cut: 'весогонка',
};
const CB_RU_STYLE: Record<string, string> = { striker: 'ударник', grappler: 'борец', hybrid: 'гибрид' };
const CB_RU_MODEL: Record<string, string> = {
  atr_10: 'ATR 5/3/2',
  linear_12: 'Linear 12',
  linear: 'Linear',
  camp_8: 'Camp 8',
  conjugate: 'Conjugate',
};
const CB_RU_INTERF: Record<string, string> = { high: 'высокая', medium: 'средняя', low: 'низкая' };
const CB_RU_MODE: Record<string, string> = {
  stable: 'стабильно',
  load_cut: 'загрузка-срез',
  moderate_cut: 'плавный срез',
  deplete_reload: 'слив-загрузка',
};
export function cbRuInterference(v: string): string {
  return CB_RU_INTERF[v] || v;
}
/** RU-имена для экспортов (печать/CSV/XLS/ICS/год): теги сессий, фазы года, статусы. */
const CB_RU_SESSION: Record<string, string> = {
  upper_power: 'Верх · тяж',
  lower_power: 'Низ · тяж',
  full_power: 'Фулбоди · тяж',
  full_conditioning: 'Фулбоди + кондиция',
  neck_grip: 'Шея + хват',
  test: 'Тест',
};
export function cbSessionTagName(tag: string): string {
  return CB_RU_SESSION[tag] || tag;
}
export function cbDisciplineName(id: string): string {
  return CB_RU_DISC[id] || id;
}
const CB_RU_APHASE: Record<string, string> = {
  accumulation: 'Накопление',
  transmutation: 'Трансформация',
  realization: 'Реализация',
  transition: 'Переход',
  gpp: 'ОФП',
  power: 'Сила',
  taper: 'Тапер',
  deload: 'Делод',
  conjugate: 'Сопряжённая',
};
export function cbAnnualPhaseName(p: string): string {
  return CB_RU_APHASE[p] || p;
}
const CB_RU_STATUS: Record<string, string> = { built: 'собран', planned: 'запланирован', error: 'ошибка' };
export function cbAnnualStatusName(s: string): string {
  return CB_RU_STATUS[s] || s;
}
const CB_TECHNIQUE: Record<string, string> = {
  bench_bar: 'Жим: лопатки сведены, грудь вверх, стопы в пол',
  row_bar: 'Тяга: нейтральная спина, локти к корпусу',
  ohp: 'Жим стоя: кор напряжён, без прогиба поясницы',
  pullup: 'Подтягивания: тяга грудью к перекладине',
  face_pull: 'Тяга к лицу: трос к лицу, разворот кистей',
  neck_harness_ext: 'Шея: лёгкий вес 5-12кг, без рывков, 12-20 повт',
  neck_lateral_flex: 'Боковая шея: контроль, не форсировать',
  neck_bridge_wrestler: 'Мост: только продвинутым, контроль шеи',
  gi_grip_pullup: 'Хват за кимоно, без раскачки',
  squat: 'Присед: глубина ниже параллели, колени по носкам',
  front_squat: 'Фронт: гриф на груди, локти высоко, вертикально',
  rdl: 'Румынская: таз назад, гриф по ногам',
  bulgarian_split_heavy: 'Болгарский: корпус вертикально, переднее колено над стопой',
  single_leg_rdl_combat: 'Румынка на одной: баланс, таз назад',
  cossack_squat: 'Казачий: глубокий сед в сторону, вторая нога прямая',
  calf_raise: 'Икры: полная амплитуда, пауза вверху',
  plate_pinch: 'Щипок: два блина, удержание 20-40с',
  landmine_rotation: 'Ротация от кора, взрыв, без рывка поясницы',
  landmine_180: 'Лэндмайн 180: дуга над головой, контроль кора',
  pallof_rotation_press: 'Паллоф: анти-ротация, контроль',
  suitcase_carry: 'Чемодан: корпус ровно, без наклона, 30-40м',
  med_ball_throw: 'Медбол: бросок от кора, взрыв 3-5 повт',
  wrist_roller: 'Валик: наматывание, контроль запястий',
  hang_clean: 'Взятие с виса: взрыв бёдрами, быстрый уход',
  high_pull: 'Высокая тяга: локти выше кистей, взрыв',
  push_press: 'Швунг: толчок ногами + дожим',
  trap_bar_dead: 'Трэп: вертикально, колени наружу',
  zercher_squat: 'Зерчер: штанга в сгибах, кор жёстко',
  nordic_curl: 'Нордик: медленно вниз, контроль бицепса бедра',
  glute_ham_raise: 'GHR: таз вперёд, сгибание колен',
  step_up: 'Зашагивания: без отталкивания задней',
  hip_thrust: 'Мост: пауза 1с вверху, таз не переразгибать',
  kb_swing: 'Мах: таз назад, взрыв бёдрами до груди',
  box_jump: 'На тумбу: мягко, колени наружу, 3-5 повт',
  depth_jump: 'С тумбы → взрыв вверх, контакт <0.2с',
  broad_jump: 'В длину: мах руками, приземление мягко',
  med_ball_slam: 'Слэм: над головой → в пол, весь корпус',
  med_ball_rot_throw: 'Ротационный: от бедра, как удар',
  farmer_carry: 'Фермер: грудь вверх, шаги короткие',
  sled_push: 'Сани толкание: корпус 45°, ноги часто',
  sled_pull: 'Тяга саней спиной вперёд, кор жёстко',
  fat_bar_row: 'Толстый гриф: хват без лямок, пауза',
  towel_pullup: 'Полотенце: хват на концах, без раскачки',
  rope_climb: 'Канат: ноги помогают, спуск медленно',
  wrist_flexion: 'Сгибания: предплечье на скамье, только кисть',
  wrist_extension: 'Разгибания: предплечье на скамье, только кисть',
  neck_flexion: 'Кивок вперёд: 12-20 повт, резинка/диск',
  neck_rotation: 'Ротация шеи: медленно, 10-12/сторону',
  neck_isometric_front: 'Изометрия фронт: стена/ладонь 20с, подбородок втянут — Collins −5% сотряс/0.45кг',
  neck_isometric_back: 'Изометрия затылок: стена 20с, без прогиба — Bracing (UFC)',
  neck_isometric_side: 'Боковая изометрия: ладонь на висок 15с/стор',
  neck_band_rotation_isometric: 'Анти-ротация: резинка 15с/стор, кор жёстко',
  neck_eccentric_flexion: 'Эксцентрика 3с вниз, 1с пауза — Fownes-Walpole',
  neck_harness_rotation: 'Ротация с упряжью: 10/стор, 360° контроль',
  deadbug: 'Мёртвый жук: поясница прижата, 8-10/сторону',
  hollow_hold: 'Лодочка: поясница в пол, 20-40с',
  side_plank: 'Боковая: линия тело-прямая, 30-45с',
  ab_wheel: 'Колесо: без прогиба, 6-10 повт',
  copenhagen_plank: 'Копенгаген: боком, нога на скамье, 20-30с',
  band_external_rotation: 'ER: локоть прижат, наружу',
  band_pull_apart: 'Разведения: лопатки сведены, 15-20',
  ytw_raise: 'Y-T-W: лёжа, без рывков, 10-12',
  single_arm_row: 'Одной: упор, тяга к бедру, пауза',
  landmine_press: 'Лэндмайн жим: стоя, корпус стабилен',
  battle_rope: 'Канаты: волна, 20-30с интервал',
  sledge_hammer: 'Кувалда: ротация кора, 8-10/сторону',
};
function getExerciseMeta(id: string): { name: string; group: string; pattern: string; technique?: string } | null {
  const m = CB_EX_META[id];
  if (!m) return { name: id, group: 'core', pattern: 'unknown', technique: CB_TECHNIQUE[id] };
  return { ...m, technique: CB_TECHNIQUE[id] };
}

/** G6: каноническая техника упражнения по id (undefined — подсказки нет). */
export function cbTechniqueFor(id: string): string | undefined {
  return CB_TECHNIQUE[id];
}

/** G6: техника упражнения — явное поле, иначе канон каталога (легаси-планы без
 *  `technique` продолжают получать подсказку). */
export function combatCue(e: { id?: string; technique?: string } | null | undefined): string | undefined {
  if (!e) return undefined;
  if (e.technique) return e.technique;
  return e.id ? CB_TECHNIQUE[e.id] : undefined;
}

/**
 * G6: статус упражнения — `comment` без техники.
 * Новые планы пишут статус в `comment`, а технику в `technique`. Легаси-планы
 * (comment = `<техника>` или `<техника> | <статус>`) — снимаем префикс техники,
 * чтобы UI/печать не показывали подсказку дважды.
 */
export function combatStatus(
  e: { id?: string; comment?: string; technique?: string } | null | undefined,
): string | undefined {
  if (!e?.comment) return undefined;
  if (!e.technique) {
    const cue = combatCue(e);
    if (cue) {
      if (e.comment === cue) return undefined;
      if (e.comment.startsWith(cue)) {
        const rest = e.comment
          .slice(cue.length)
          .replace(/^\s*[|·]\s*/, '')
          .trim();
        return rest || undefined;
      }
    }
  }
  return e.comment;
}

const COMBAT_FALLBACK: Record<string, string> = {
  pallof_rotation_press: 'landmine_rotation',
  neck_bridge_wrestler: 'neck_harness_ext',
  wrist_roller: 'plate_pinch',
  gi_grip_pullup: 'pullup',
  towel_pullup: 'pullup',
  rope_climb: 'pullup',
  fat_bar_row: 'row_bar',
  landmine_press: 'ohp',
  med_ball_rot_throw: 'med_ball_throw',
  sledge_hammer: 'landmine_rotation',
  battle_rope: 'kb_swing',
  sled_push: 'squat',
  sled_pull: 'row_bar',
  nordic_curl: 'rdl',
  glute_ham_raise: 'rdl',
  trap_bar_dead: 'squat',
};

/**
 * G8-review: db-замены базовых движений, когда штанга недоступна. Раньше
 * `equipment:['dumbbell']` просто вырезал bench_bar/row_bar/ohp/… — верхний день
 * оставался без жима и тяги (в пулах не было гантельных баз).
 */
const CB_EQUIP_SUBSTITUTES: Record<string, string> = {
  bench_bar: 'bench_db',
  row_bar: 'row_db',
  ohp: 'db_press',
  squat: 'goblet_squat',
  rdl: 'rdl_db',
};
/** G8-review: гантельные базы в пулах — только для залов с явным оборудованием;
 *  при пустом списке они вырезаются, чтобы легаси-план оставался байт-в-байт. */
const CB_EQUIP_POOL_PEERS = new Set(['bench_db', 'row_db', 'db_press', 'goblet_squat', 'rdl_db']);
const CB_PUSH_PATTERNS = ['horizontal_push', 'vertical_push'];
const CB_PULL_PATTERNS = ['horizontal_pull', 'vertical_pull'];
/** Допустимые базы, если после гейта в пуле не осталось ни одного жима/тяги. */
const CB_BASE_PUSH_PICKS = ['bench_db', 'db_press', 'pushup'];
const CB_BASE_PULL_PICKS = ['row_db', 'row_tbar', 'row_inverted', 'pulldown', 'chinup'];

/** Единый контекст допуска из входа (P0-1…4). */
function admitCtxFor(input: CombatInput): CombatAdmitCtx {
  return {
    excludedExercises: input.excludedExercises,
    age: input.age,
    injuries: input.injuries as any,
    mobilityRestrictions: input.mobilityRestrictions,
    avoidAxialLoad: input.avoidAxialLoad,
    lowImpactMode: input.lowImpactMode,
    equipment: input.equipment,
  };
}
function filterPool(ids: string[], input: CombatInput): string[] {
  let out = [...ids];
  if (input.excludedExercises?.length) {
    const excl = new Set(input.excludedExercises.map((s) => s.toLowerCase()));
    out = out.filter((id) => !excl.has(id.toLowerCase()));
  }
  // P3 teen-гейт 14–15: только изометрия шеи, без моста/динамики/плио/саней (даже при явном уровне)
  if (typeof input.age === 'number' && Number.isFinite(input.age) && input.age <= 15) {
    const teen = teenCombatGates(input.age);
    if (teen.bannedExerciseIds.length) out = out.filter((id) => !teen.bannedExerciseIds.includes(id));
  }
  // G8: снимаем всё, что не влезает в оборудование пользователя, ДО tier/fallback
  // (раньше гейтились только кабель/санки), а fallback-добавки тоже проходят гейт.
  const equipment = input.equipment || [];
  // G8-review: гантельные базы в пулах есть только у залов с явным оборудованием
  if (equipment.length === 0) out = out.filter((id) => !CB_EQUIP_POOL_PEERS.has(id));
  const equipmentBefore = [...out];
  out = out.filter((id) => equipmentAllows(id, equipment));
  const equipmentRemoved = equipmentBefore.filter((id) => !out.includes(id));
  out = filterByTierCB(out, input.level);
  const equipCtx = admitCtxFor(input);
  for (const orig of equipmentRemoved) {
    // G8-review: сначала родственная замена базы (bench_bar→bench_db…) — день не
    // должен потерять жим/тягу/присед вместе со снарядом
    const sub = CB_EQUIP_SUBSTITUTES[orig];
    if (sub && !out.includes(sub) && equipmentAllows(sub, equipment) && admitCombatExercise(sub, equipCtx)) {
      const at = equipmentBefore.indexOf(orig);
      out.splice(Math.min(at < 0 ? out.length : at, out.length), 0, sub);
    }
    const fb = COMBAT_FALLBACK[orig];
    if (fb && !out.includes(fb) && equipmentAllows(fb, equipment)) out.push(fb);
  }
  // G8-review: страховка — пул был про базовый жим/тягу, а базы после гейта нет
  // (не нашлось замены в пуле): добираем допустимого представителя семьи.
  const wantBase = (patterns: string[]) =>
    ids.some((id) => tierForCB(id) === 1 && patterns.includes(getExerciseMeta(id)?.pattern || ''));
  const hasBase = (patterns: string[]) => out.some((id) => patterns.includes(getExerciseMeta(id)?.pattern || ''));
  const ensureBase = (patterns: string[], picks: string[]) => {
    if (!wantBase(patterns) || hasBase(patterns)) return;
    const pick = picks.find(
      (id) => equipmentAllows(id, equipment) && !out.includes(id) && admitCombatExercise(id, equipCtx),
    );
    if (pick) out.unshift(pick);
  };
  ensureBase(CB_PUSH_PATTERNS, CB_BASE_PUSH_PICKS);
  ensureBase(CB_PULL_PATTERNS, CB_BASE_PULL_PICKS);
  const beforeInjury = [...out];
  out = filterByInjuryCB(out, input.injuries as any);
  if (out.length === 0 && (input.injuries || []).length > 0) {
    // безопасный fallback: берём из beforeInjury только те что НЕ исключены
    const safeInjury = beforeInjury.filter((id) => filterByInjuryCB([id], input.injuries as any).length > 0);
    const globalSafe = [
      'landmine_rotation',
      'pallof_rotation_press',
      'plate_pinch',
      'deadbug',
      'side_plank',
      'band_pull_apart',
    ];
    const fallback = safeInjury.length
      ? safeInjury.slice(0, 2)
      : globalSafe.filter((id) => filterByInjuryCB([id], input.injuries as any).length > 0).slice(0, 2);
    out = fallback.length ? fallback : beforeInjury.filter((id) => !isAxialLoadExerciseCB(id)).slice(0, 2);
    if (out.length === 0) out = ['landmine_rotation', 'deadbug'];
  }
  const mob = input.mobilityRestrictions as string[] | undefined;
  const beforeMob = [...out];
  out = filterByMobilityCB(out, mob);
  if (out.length === 0 && mob && mob.length > 0) {
    const safeMob = beforeMob.filter((id) => !isMobilityRestrictedCB(id, mob));
    const globalSafeMob = [
      'landmine_rotation',
      'pallof_rotation_press',
      'plate_pinch',
      'deadbug',
      'side_plank',
      'band_pull_apart',
      'ytw_raise',
    ];
    out = safeMob.length ? safeMob.slice(0, Math.min(3, safeMob.length)) : globalSafeMob.slice(0, 2);
  }
  if (input.avoidAxialLoad) {
    const beforeAxial = [...out];
    out = out.filter((id) => !isAxialLoadExerciseCB(id));
    if (out.length === 0 && beforeAxial.length) {
      const safeAxial = beforeAxial.filter((id) => !isAxialLoadExerciseCB(id));
      const globalSafeAxial = [
        'bulgarian_split_heavy',
        'single_leg_rdl_combat',
        'landmine_rotation',
        'pallof_rotation_press',
        'plate_pinch',
        'deadbug',
        'side_plank',
      ];
      out = safeAxial.length
        ? safeAxial.slice(0, 2)
        : globalSafeAxial.filter((id) => !beforeAxial.includes(id)).slice(0, 2);
      if (out.length === 0) out = ['deadbug', 'side_plank'];
    }
  }
  // P5 travel: отель — только свой вес (верх ограничен честно).
  // PRO-3: стоп-список исключений передаём ВНУТРЬ фильтра — иначе его
  // собственный fallback возвращал deadbug/side_plank даже при травме спины.
  out = travelPoolFilter(out, (input as any).travelMode, [
    ...(input.excludedExercises || []).map(String),
    ...(Array.isArray(input.injuries)
      ? (input.injuries as any[])
          .map((i: any) => (typeof i === 'string' ? i : (i?.id ?? i?.name ?? '')))
          .filter(Boolean)
      : []),
  ]);
  // P0: финальный safety-гейт — ни один fallback/globalSafe не возвращает
  // исключённое, teen-запрещённое, травмированное или недоступное по оборудованию
  const ctx = admitCtxFor(input);
  out = out.filter((id) => admitCombatExercise(id, ctx));
  if (out.length === 0) {
    const lastResort = [
      'deadbug',
      'side_plank',
      'landmine_rotation',
      'pallof_rotation_press',
      'plate_pinch',
      'squat',
      'row_bar',
    ];
    out = lastResort.filter((id) => admitCombatExercise(id, ctx)).slice(0, 2);
  }
  return out;
}
function gentleFactorCB(id: string, injuries: any[] | undefined): number {
  return gentleFactorForCB(id, injuries);
}

export type CombatSemanticRole = 'power' | 'primary' | 'accessory' | 'core';

/**
 * P1: семантическая роль упражнения в сессии — по tier/паттерну/группе, а не по
 * позиции в списке. Раньше `isPrimary = idx < primaryCount`: при pre_exhaust
 * (обратная сортировка) шея/хват/ab_wheel становились «базой» — 4 сета, ramp,
 * топ-сет и защита +50 в триме, — а жим шёл аксессуаром.
 *
 * power — взрывная работа oly/plyo (`hang_clean`, `box_jump`, медбол-бросок/слэм);
 * primary — tier1 база (`bench_bar`, `squat`, `row_bar`); core — анти-экстензия/
 * анти-ротация/анти-латераль и carry; остальное — accessory (в т.ч. вся шея, хват
 * и tier3-баллистика без oly/plyo: `kb_swing`, ротация медболом, кувалда, канаты —
 * это доноры стилевой замены, а не «взрывной блок» дня).
 */
export function roleForCombatExercise(id: string): CombatSemanticRole {
  if (inCombatGroup(id, 'core_anti') || id === 'suitcase_carry') return 'core';
  const pattern = getExerciseMeta(id)?.pattern;
  if (pattern === 'oly' || pattern === 'plyo') return 'power';
  if (tierForCB(id) === 1) return 'primary';
  return 'accessory';
}

/** Ранг роли в порядке сессии. */
const CB_ROLE_RANK: Record<CombatSemanticRole, number> = { power: 0, primary: 1, accessory: 2, core: 3 };
/** pre_exhaust: изоляция ПЕРЕД базой; взрывная работа всё равно первой (её не предутомляют). */
const CB_PRE_EXHAUST_RANK: Record<CombatSemanticRole, number> = { power: 0, accessory: 1, primary: 2, core: 3 };

const roleOf = (id: string) => roleForCombatExercise(id);

/**
 * post_exhaust как пара «база → изоляция той же группы»: сразу за compound идёт
 * первый аксессуар его группы (раньше опция была no-op — тот же `else`, что и
 * compound_first, т.е. UI-обещание не выполнялось).
 */
function pairPostExhaust(ordered: string[]): string[] {
  const out = [...ordered];
  for (let i = 0; i < out.length; i++) {
    if (roleOf(out[i]) !== 'primary') continue;
    const group = getExerciseMeta(out[i])?.group;
    if (!group) continue;
    for (let j = i + 1; j < out.length; j++) {
      if (roleOf(out[j]) !== 'accessory' || getExerciseMeta(out[j])?.group !== group) continue;
      const [pick] = out.splice(j, 1);
      out.splice(i + 1, 0, pick);
      break;
    }
  }
  return out;
}

/**
 * P1: порядок сессии по роли — power → primary → accessory → core.
 * pre_exhaust — accessory → primary (роль базы при этом остаётся primary: ramp,
 * топ-сет и защита ею и определяются). Внутри роли — tier выбранной методики
 * (compound_first: tier1→4, pre_exhaust: дорогие первыми), затем стабильный порядок.
 */
function orderCombatSession(ids: string[], methodology?: string): string[] {
  const preExhaust = methodology === 'pre_exhaust';
  const rank = preExhaust ? CB_PRE_EXHAUST_RANK : CB_ROLE_RANK;
  const tierSign = preExhaust ? -1 : 1;
  const ordered = [...ids].sort((a, b) => {
    const byRole = rank[roleOf(a)] - rank[roleOf(b)];
    if (byRole !== 0) return byRole;
    return tierSign * (tierForCB(a) - tierForCB(b));
  });
  return methodology === 'post_exhaust' ? pairPostExhaust(ordered) : ordered;
}

/**
 * E1.7: слот «самого дешёвого аксессуара» для стилевой замены. Не трогаем
 * базу и взрывную работу (роль primary/power — не позиция в списке), шею, хват,
 * prehab, уже закрытые ротацию/плио и последний стимул своей группы мышц. Из
 * допустимых берём самый высокий tier (он и есть самый дешёвый), при равенстве —
 * дальний по порядку (аксессуар стоит после базы).
 */
function cheapestStyleSlot(chosen: string[], newId: string): number {
  const groupOf = (id: string) => getExerciseMeta(id)?.group || 'core';
  const newGroup = groupOf(newId);
  let slot = -1;
  let slotTier = -1;
  for (let i = 0; i < chosen.length; i++) {
    const id = chosen[i];
    // PRO-8: базу/взрывную работу под стилевую замену не отдаём (роль, а не индекс)
    const role = roleOf(id);
    if (role === 'primary' || role === 'power') continue;
    if (inCombatGroup(id, 'neck') || inCombatGroup(id, 'grip') || inCombatGroup(id, 'prehab')) continue;
    // уже стоящие ротация/плио закрывают свои группы — не отнимаем их ради второй
    if (inCombatGroup(id, 'rotational') || inCombatGroup(id, 'plyo')) continue;
    const grp = groupOf(id);
    if (grp !== newGroup && chosen.filter((x) => groupOf(x) === grp).length <= 1) continue;
    const t = tierForCB(id);
    if (t > slotTier) {
      slot = i;
      slotTier = t;
    }
  }
  return slot;
}

/**
 * PRO-6: безударная замена прыжкового плио для striker при lowImpactMode.
 * Только кандидаты — допуск решают pool и admitCombatExercise.
 */
const LOW_IMPACT_PLYO_SUBSTITUTES_CB = ['med_ball_rot_throw', 'landmine_180', 'battle_rope'];

/**
 * E1.7: стилевая гарантия силового дня. Ротация (striker/hybrid/grappler)
 * и плио (striker) добавляются ЗАМЕНОЙ самого дешёвого аксессуара — число
 * упражнений сессии не растёт. Кандидат обязан быть в отфильтрованном пуле
 * (tier/оборудование/травма/axial) и пройти единый admit-гейт; высокоударное
 * плио не навязываем через graded-травму. Нет кандидата/слота — оставляем
 * сессию как есть, без выдуманных упражнений.
 */
function applyStylePowerCoverage(chosen: string[], tag: string, pool: string[], input: CombatInput): string[] {
  if (tag !== 'upper_power' && tag !== 'lower_power' && tag !== 'full_power') return chosen;
  const style = (input.fightStyle as string | undefined) || 'hybrid';
  const wantRotation = style === 'striker' || style === 'hybrid' || style === 'grappler';
  const wantPlyo = style === 'striker';
  if (!wantRotation && !wantPlyo) return chosen;
  const out = [...chosen];
  const ctx = admitCtxFor(input);
  const classes = CB_ANGLE_CLASSES[tag] || {};
  const tryAdd = (candidates: string[], group: 'rotational' | 'plyo'): void => {
    if (out.some((id) => inCombatGroup(id, group))) return;
    for (const cand of candidates) {
      if (out.includes(cand) || !pool.includes(cand)) continue;
      if (!admitCombatExercise(cand, ctx)) continue;
      if (group === 'plyo' && gentleFactorCB(cand, input.injuries as any) < 1) continue;
      const slot = cheapestStyleSlot(out, cand);
      if (slot < 0) continue;
      out[slot] = cand;
      return;
    }
  };
  if (wantRotation) {
    // grappler — медбол (бросок от бедра/клинча), ударникам — лэндмайн/медбол по классам дня
    const rotCands =
      style === 'grappler'
        ? (classes.rotation || []).filter((id) => id.startsWith('med_ball'))
        : classes.rotation || [];
    tryAdd(rotCands, 'rotational');
  }
  if (wantPlyo) {
    // PRO-6: при «меньше ударной нагрузки» ударник вместо прыжков получает
    // безударные броски/ротацию — только если они есть в пуле и допустимы.
    tryAdd(input.lowImpactMode === true ? LOW_IMPACT_PLYO_SUBSTITUTES_CB : classes.plyo || [], 'plyo');
  }
  return out;
}

/** Шаг округления веса: 2.5 кг, для лёгких снарядов (шея/хват <20 кг) — 0.5 кг. */
function roundWeightCB(v: number, small = false): number {
  const step = small ? 0.5 : 2.5;
  return Math.round(v / step) * step;
}

/** P1: вес по полной цепочке сборки (goal × outside × female × equipment × округление).
 *  Экспорт — чтобы UI-замена упражнения считала те же числа, что билдер. */
export function weightForCombatExercise(id: string, input: CombatInput, goal: string): number {
  const goalMult = goal === 'weight_cut' ? 0.92 : goal === 'maintenance' ? 0.95 : 1;
  const outsideMult = outsideVolumeMultiplier(input.outsideLoad as OutsideLoad) || 1;
  const bodyweightIds = new Set([
    'pullup',
    'gi_grip_pullup',
    'towel_pullup',
    'rope_climb',
    'box_jump',
    'depth_jump',
    'broad_jump',
    'deadbug',
    'hollow_hold',
    'side_plank',
    'ab_wheel',
    'copenhagen_plank',
    'neck_bridge_wrestler',
    'plate_pinch',
    'wrist_roller',
    'wrist_flexion',
    'wrist_extension',
    'band_external_rotation',
    'band_pull_apart',
    'ytw_raise',
    'neck_isometric_front',
    'neck_isometric_back',
    'neck_isometric_side',
    'neck_band_rotation_isometric',
    'neck_eccentric_flexion',
    'neck_harness_rotation',
    // G8: замены того же паттерна — свой вес, а не 50 кг из дефолта
    'pushup',
    'chinup',
    'row_inverted',
  ]);
  if (bodyweightIds.has(id) || id.includes('pinch')) return 0;
  let w = weightForCombatExerciseResolved(id, {
    workMaxByExercise: input.workMaxByExercise ?? null,
    workMax: input.workMax ?? null,
    bodyweight: input.bodyweight ?? null,
    goalMult,
    outsideMult,
  });
  // female — шея/хват/carry 12-30% ниже (антропометрия + хват, как strength female 0.90)
  if (input.sex === 'female') {
    if (id.includes('neck')) w = Math.round((w * 0.7) / 2.5) * 2.5;
    else if (id.includes('grip') || id.includes('wrist') || id.includes('pinch')) w = Math.round((w * 0.8) / 2.5) * 2.5;
    else if (
      id.includes('carry') ||
      id.includes('farmer') ||
      id.includes('yoke') ||
      id.includes('farmers') ||
      id.includes('suitcase')
    )
      w = Math.round((w * 0.9) / 2.5) * 2.5;
    else if (id.includes('bench') || id.includes('ohp') || id.includes('press') || id.includes('log'))
      w = Math.round((w * 0.88) / 2.5) * 2.5;
  }
  // G8: НЕ режем вес за «отсутствие кабеля/саней» — это был документированный
  // дефект (squat/row/ohp/rdl/kb проседали ×0.85-0.9 просто из-за пустого тега).
  // Недоступное по снаряду упражнение теперь не попадает в пул (equipmentAllows),
  // а female/outside/injury-множители остаются выше.
  return snapCombatWeightToEquipment(id, w, input.equipment, input.equipmentInventory);
}

/** Э2.2: разминочная лестница 40/60/75/85% (было 1 сет 50%). */
function buildWarmupLadder(weight: number, tempo: string): CombatSet[] {
  if (!(weight > 20)) return [];
  const pct = (p: number) => roundWeightCB(weight * p, weight < 40);
  const out: CombatSet[] = [{ reps: 8, rir: 5, weight: pct(0.4), tempo, restSeconds: 60 }];
  if (weight > 30) out.push({ reps: 5, rir: 5, weight: pct(0.6), tempo, restSeconds: 60 });
  if (weight > 40) out.push({ reps: 3, rir: 5, weight: pct(0.75), tempo, restSeconds: 60 });
  if (weight > 100) out.push({ reps: 2, rir: 5, weight: pct(0.85), tempo, restSeconds: 60 });
  return out;
}

function buildWorkSets(
  reps: [number, number],
  sets: number,
  rir: number,
  weight: number,
  isHeavy: boolean,
  backOff = false,
): CombatSet[] {
  const rep = Math.round((reps[0] + reps[1]) / 2);
  const out: CombatSet[] = [];
  for (let i = 0; i < sets; i++) {
    // Э2.2: топ-сет + бэкоффы 90% (только тяж-база, ≥3 сетов)
    const w = backOff && i > 0 ? roundWeightCB(weight * 0.9, weight < 20) : weight;
    out.push({ reps: rep, rir, weight: w, tempo: isHeavy ? '2-0-X-0' : '2-0-1-0', restSeconds: isHeavy ? 150 : 75 });
  }
  return out;
}

/**
 * Э5.7: недельный срез объёма по фазе цикла (лютеиновая/менструальная).
 * Работает на уровне НЕДЕЛИ: −7%/−10% от суммарных сетов держатся как
 * проценты (округление на отдельном упражнении при 2-3 сетах их «съедало»).
 * Пол упражнения — 2 сета, порядок детерминированный (самый объёмный первым).
 */
function applyFemaleCycleVolumeCut(sessions: CombatSession[], mult: number): void {
  if (!(mult < 1)) return;
  const totalOf = () => sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + e.sets, 0), 0);
  const start = totalOf();
  if (start <= 0) return;
  const target = Math.max(1, Math.round(start * mult));
  let guard = 0;
  while (totalOf() > target && guard++ < 500) {
    let pick: CombatExercise | null = null;
    for (const s of sessions) {
      for (const e of s.exercises) {
        if (e.sets <= 2) continue;
        if (!pick || e.sets > pick.sets) pick = e;
      }
    }
    if (!pick) break;
    pick.sets -= 1;
    pick.workSets = pick.workSets.slice(0, pick.sets);
    while (pick.workSets.length < pick.sets)
      pick.workSets.push({ reps: 5, rir: Math.max(3, pick.rir), weight: pick.weight });
  }
}

/**
 * P1: HRV вне optimal → RIR+1 у ВСЕХ упражнений недели, включая автодобавки
 * ядра/шеи (они собираются после основной петли). Работает на уровне недели,
 * делод/тапер вызов не делают. Заголовок и сеты держим синхронными.
 */
function applyHrvRirBump(sessions: CombatSession[], rirAdd: number): void {
  if (!(rirAdd > 0)) return;
  for (const sess of sessions)
    for (const ex of sess.exercises) {
      ex.rir = Math.min(4, (Number(ex.rir) || 0) + rirAdd);
      ex.workSets = (ex.workSets || []).map((s) => ({ ...s, rir: ex.rir }));
    }
}

/** PRO-8: канонические reps шеи для холда. Если упражнения нет в недельном
 *  плане уровня (например, teen-фолбэк front у level 2), берём его собственный
 *  рецепт из базы уровней, а не подставляем диапазон повторов. */
function neckIsoRepsFor(id: string, level: string, w: number, phase?: string): string | undefined {
  const weekly = neckWeeklyPlan(level, w, phase).find((x) => x.id === id);
  if (weekly) return weekly.reps;
  for (const l of [1, 4]) {
    const fb = neckProgressionFor(l).exercises.find((x) => x.id === id);
    if (fb) return fb.reps;
  }
  return undefined;
}

export const MINOR_PED_ERROR = 'PED-контекст недоступен для возраста <18 — обратитесь к врачу';

export interface CombatPedContext {
  peds: string[] | undefined;
  pedDoses: Record<string, number> | undefined;
  courseIntensity: 'mild' | 'moderate' | 'heavy' | undefined;
  phase: CombatPedPhase | null;
  /** true для pct/off: PED-надбавка объёма не применяется. */
  suppressed: boolean;
  /** Эффективные вещества (после учёта фазы). */
  activePeds: string[];
  /** Сырые вещества из peds и положительных ключей pedDoses — до подавления фазой
   *  (для гейтов возраста/предупреждений и классов в rationale). */
  rawPeds: string[];
}

/**
 * C-P1-2: эффективные PED-аргументы для адаптера объёма и гейтов.
 *  - pct/off → вещества/дозы/интенсивность отключены (PED-надбавка не применяется);
 *  - cruise → вещества/дозы остаются, courseIntensity снят;
 *  - on/undefined → текущее поведение без изменений.
 */
export function combatPedContext(input: Partial<CombatInput> | null | undefined): CombatPedContext {
  const rawPeds: string[] = [];
  const pushRaw = (s: string) => {
    const t = s.trim();
    if (t && !rawPeds.includes(t)) rawPeds.push(t);
  };
  if (Array.isArray(input?.peds)) {
    for (const p of input!.peds as unknown[]) if (typeof p === 'string') pushRaw(p);
  }
  const rawDoses =
    input?.pedDoses && typeof input.pedDoses === 'object' ? (input.pedDoses as Record<string, unknown>) : null;
  if (rawDoses) {
    for (const [k, v] of Object.entries(rawDoses)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) pushRaw(k);
    }
  }
  const phase = (input?.pedPhase as CombatPedPhase | undefined) || null;
  const doses = (input?.pedDoses as Record<string, number> | undefined) ?? undefined;
  if (phase === 'pct' || phase === 'off') {
    return {
      peds: undefined,
      pedDoses: undefined,
      courseIntensity: undefined,
      phase,
      suppressed: true,
      activePeds: [],
      rawPeds,
    };
  }
  if (phase === 'cruise') {
    return {
      peds: input?.peds,
      pedDoses: doses,
      courseIntensity: undefined,
      phase,
      suppressed: false,
      activePeds: rawPeds,
      rawPeds,
    };
  }
  return {
    peds: input?.peds,
    pedDoses: doses,
    courseIntensity: input?.courseIntensity,
    phase,
    suppressed: false,
    activePeds: rawPeds,
    rawPeds,
  };
}

/** Классы веществ для строки PED-контекста (без доз/мг). */
function pedClassLabels(peds: string[] | undefined, doses?: Record<string, number> | null): string {
  const tokens = [
    ...(peds || []).map((p) => String(p).toLowerCase()),
    ...Object.keys(doses || {}).map((k) => k.toLowerCase()),
  ];
  const has = (keys: string[]) => tokens.some((t) => keys.some((k) => t.includes(k)));
  const classes: string[] = [];
  if (
    has([
      'aas',
      'test',
      'tren',
      'deca',
      'nand',
      'bold',
      'eq',
      'primo',
      'mast',
      'drol',
      'anavar',
      'winstrol',
      'oxan',
      'stan',
      'npp',
      'sustanon',
      'enanthate',
      'cypionate',
      'propionate',
      'drostanolone',
    ])
  )
    classes.push('ААС');
  if (tokens.some((t) => t === 'gh' || t === 'hgh' || t.includes('growth'))) classes.push('ГР');
  if (tokens.some((t) => t === 'ins' || t.includes('insulin'))) classes.push('инсулин');
  if (has(['mgf'])) classes.push('MGF');
  if (has(['igf'])) classes.push('IGF-1');
  return classes.length ? classes.join('/') : 'без веществ';
}

/**
 * C-P1-4: срез сетов сессии под лимит длительности (мин). Аксессуары первыми,
 * затем по убыванию сетов; пол — MIN_SETS_PER_EXERCISE (2) на упражнение.
 * Мутирует сессию; возвращает факт длительности и shortfall (не влезли в лимит).
 */
export function enforceCombatSessionDuration(
  sess: CombatSession,
  limitMin: number,
): { duration: number; shortfall: boolean } {
  let duration = recomputeSessionDuration(sess);
  if (!(Number.isFinite(limitMin) && limitMin > 0) || duration <= limitMin) {
    return { duration, shortfall: false };
  }
  const order = [...(sess.exercises || [])].sort((a, b) => {
    if (a.role !== b.role) return a.role === 'accessory' ? -1 : 1;
    return b.sets - a.sets;
  });
  let guard = 0;
  while (duration > limitMin && guard++ < MAX_TRIM_ITERATIONS) {
    let changed = false;
    for (const ex of order) {
      if (ex.sets > MIN_SETS_PER_EXERCISE) {
        ex.sets -= 1;
        ex.workSets = (ex.workSets || []).slice(0, ex.sets);
        while (ex.workSets.length < ex.sets) {
          ex.workSets.push({ reps: 5, rir: 2, weight: ex.weight } as any);
        }
        changed = true;
        break;
      }
    }
    if (!changed) break;
    duration = recomputeSessionDuration(sess);
  }
  return { duration, shortfall: duration > limitMin };
}

/**
 * G11-review: недельный бюджет сетов — ОДИН расчёт на сборку и финализатор.
 * Финализатор пересчитывает бюджет по снимку, чтобы неделя «в сезоне» держала
 * обещанные ≤40% и после prehab/readiness (раньше это была инлайн-IIFE в
 * `buildCombatPlan`, и финализация не могла повторить число).
 * Формула перенесена без изменений: MAV уровня + 4 × PED × lab × outside ×
 * recovery × nutrition × ACWR × travel.
 */
export function combatWeeklySetBudget(input: CombatInput): number {
  const discipline = input.discipline || 'general';
  const effectiveOutsideLoad: OutsideLoad | null = input.sparringLoad
    ? sparringToOutsideLoad(input.sparringLoad as any, discipline)
    : (input.outsideLoad as OutsideLoad) || null;
  const outsideSessions = effectiveOutsideLoad?.sessionsPerWeek ?? 0;
  const level = input.level || 'intermediate';
  const goal = input.goal || (outsideSessions >= 4 ? 'maintenance' : 'power');
  const recoveryMult = computeRecoveryMultiplier({
    bodyFat: input.bodyFat,
    leanMass: input.leanMass,
    hrvMs: input.hrvMs,
    sleepHours: input.sleepHours,
    stressLevel: input.stressLevel,
    hrvGrade: (input as any).hrvGrade,
  });
  const nutritionMult = computeNutritionMultiplier({
    calorieSurplus: input.calorieSurplus,
    proteinPerKg: input.proteinPerKg,
    female: input.sex === 'female',
  });
  const outsideMult = outsideVolumeMultiplier(effectiveOutsideLoad as OutsideLoad) || 1;
  const acwrMult =
    input.acwr?.zone === 'dangerous'
      ? 0.6
      : input.acwr?.zone === 'caution'
        ? 0.85
        : input.acwr?.zone === 'undertrained'
          ? 1.1
          : 1;
  const pedCtx = combatPedContext(input);
  const ped = adaptForPEDsCombat(
    pedCtx.peds,
    pedCtx.pedDoses as any,
    pedCtx.courseIntensity,
    discipline as any,
    goal as any,
  );
  // C-P1-4/P1-6: цель объёма/личная калибровка включают базу по метрике (mev/mav/mrv);
  // без них — прежняя формула MAV+4 байт-в-байт.
  const calGroups = validCalibrationGroups(level, input.mevCalibration);
  const useGoalBase = !!input.volumeGoal || calGroups.length > 0;
  let base: number;
  if (useGoalBase) {
    base = Math.round(volumeGoalBase(level, input.volumeGoal || 'mav', input.mevCalibration) * ped.mrvMult);
  } else {
    // база — сумма MAV по уровню (вместо магического 112)
    const lm = (COMBAT_LANDMARKS as any)[level] as Record<string, { mav: number }> | undefined;
    const baseMav = lm ? Object.values(lm).reduce((s, v) => s + (v.mav || 0), 0) : 64;
    // + небольшой запас для core/ротации (max 5)
    base = Math.round((baseMav + 4) * ped.mrvMult);
  }
  // P1-33: NaN-гард — NaN от профиля отключал enforcement бюджета молча
  const labRaw = Number(input.labMrvMultiplier);
  const lab = Number.isFinite(labRaw) && labRaw > 0 ? Math.max(0.5, Math.min(1.5, labRaw)) : 1;
  // кламп произведения чтобы не эксплодить при stacking 0.6*0.6*0.6 → 0.21
  const effRecovery = Number.isFinite(recoveryMult) ? Math.max(0.6, Math.min(1.15, recoveryMult)) : 1;
  const effNutrition = Number.isFinite(nutritionMult) ? Math.max(0.7, Math.min(1.1, nutritionMult)) : 1;
  const effOutside = Number.isFinite(outsideMult) ? Math.max(0.55, Math.min(1, outsideMult)) : 1;
  const effAcwr = Math.max(0.6, Math.min(1.1, acwrMult));
  // C-P1-6: при явном списке недель поездки глобальный travelMode не умножает базу —
  // ×0.9 применяется только к перечисленным неделям в scaledWeekBudgetFor.
  const hasTravelList = normalizedTravelWeeks(input.travelWeeks, input.weeks).length > 0;
  const effTravel = hasTravelList ? 1 : travelVolumeMult((input as any).travelMode);
  return Math.round(base * lab * effOutside * effRecovery * effNutrition * effAcwr * effTravel);
}

/**
 * G11: факт-строка режима «в сезоне» по неделям — один канон на сборку и
 * финализацию. Финализатор пересчитывает её после prehab/readiness: если чек-ин
 * поднял RIR выше 2, строка называет фактический диапазон, а не «1-2».
 */
export function combatInSeasonRationaleLine(weeksData: CombatWeek[], weeklyBudget: number): string | null {
  const seasonWeeks = weeksData.filter((w) => w.inSeason);
  if (!seasonWeeks.length) return null;
  const sessionsN = Math.max(...seasonWeeks.map((w) => w.sessions.length));
  const maxSets = Math.max(...seasonWeeks.map((w) => w.totalSets || 0));
  const pctBudget = weeklyBudget > 0 ? Math.round((maxSets / weeklyBudget) * 100) : 0;
  const heavyRir = seasonWeeks.flatMap((w) =>
    w.sessions.flatMap((s) => s.exercises.filter((e) => e.character === 'тяж').map((e) => e.rir)),
  );
  // Диапазон берём по факту: цель режима 1–2, но профиль цели (maintenance/
  // weight_cut) или чек-ин готовности могут поднять его выше — тогда называем
  // фактический RIR, а не цель.
  const rirMax = heavyRir.length ? Math.max(...heavyRir) : 2;
  const rirText = rirMax <= 2 ? 'RIR 1-2' : `RIR ${Math.min(...heavyRir)}-${rirMax}`;
  const volText = pctBudget <= 40 ? 'объём ≤40% бюджета' : `объём ${pctBudget}% бюджета (цель ≤40%, минимум структуры)`;
  const sessWord = sessionsN === 1 ? 'сессия' : 'сессии';
  return `Режим в сезоне: ${sessionsN} ${sessWord}, ${volText}, вес рабочих недель, ${rirText}; %1RM не заявляем`;
}

/**
 * G2/G13: значения тестовой недели из снимка плана — один канон для загрузки
 * плана (гидратация стейта) и старта пересборки после remount. Только валидные
 * положительные числа; мусор/строки не превращаются в 0 кг.
 */
export function combatTestPersistenceFromSnapshot(snapshot: any): {
  testWeekEvery: number;
  testWeekResults: Record<string, number>;
  workMaxByExercise: Record<string, number>;
} {
  const snap = snapshot && typeof snapshot === 'object' ? snapshot : {};
  const everyRaw = Number(snap.testWeekEvery);
  const every = Number.isFinite(everyRaw) && everyRaw > 0 ? Math.round(everyRaw) : 0;
  const numericMap = (raw: any): Record<string, number> => {
    const out: Record<string, number> = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [k, v] of Object.entries(raw)) {
      const n = Number(v);
      if (typeof k === 'string' && k.trim() && Number.isFinite(n) && n > 0) out[k] = n;
    }
    return out;
  };
  return {
    testWeekEvery: every,
    testWeekResults: numericMap(snap.testWeekResults),
    workMaxByExercise: numericMap(snap.workMaxByExercise),
  };
}

/**
 * G2: подтверждённые тестом максимумы вливаются в СУЩЕСТВУЮЩУЮ карту профиля
 * (и текущее состояние визарда), а не заменяют её: чужие упражнения (incline и
 * т.п.) остаются. Максимум — по каждому id; мусор/ноль отбрасываются.
 */
export function mergeCombatTestWorkMax(
  existing: Record<string, number> | null | undefined,
  patch: Record<string, number> | null | undefined,
  state?: Record<string, number> | null | undefined,
): Record<string, number> {
  const out: Record<string, number> = {};
  const apply = (src: Record<string, number> | null | undefined) => {
    if (!src || typeof src !== 'object' || Array.isArray(src)) return;
    for (const [k, v] of Object.entries(src)) {
      const n = Number(v);
      if (!k.trim() || !Number.isFinite(n) || n <= 0) continue;
      out[k] = Math.max(out[k] || 0, n);
    }
  };
  apply(existing);
  apply(state);
  apply(patch);
  return out;
}

export function buildCombatPlan(input: CombatInput): CombatPlan {
  const weeks = clampWeeks(input.weeks);
  const daysPerWeek = clampDays(input.daysPerWeek);
  const discipline = input.discipline || 'general';
  // sparring декомпозиция — приоритет над generic outsideLoad, type ring/mat по дисциплине
  const effectiveOutsideLoad: OutsideLoad | null = input.sparringLoad
    ? sparringToOutsideLoad(input.sparringLoad as any, discipline)
    : (input.outsideLoad as OutsideLoad) || null;
  const outsideSessions = effectiveOutsideLoad?.sessionsPerWeek ?? 0;
  const level = input.level || 'intermediate';
  const goal = input.goal || (outsideSessions >= 4 ? 'maintenance' : 'power');
  // G11: режим «в сезоне» читается только при явном значении — без него сборка
  // прежняя (id/снимок/недели не меняются).
  const inSeasonMode = input.seasonMode === 'in_season';
  const inSeasonSessionCap = clampInSeasonSessions(input.inSeasonSessions);
  // P1: градация HRV из профиля. Финализатор печатает «HRV … RIR+1» — это
  // единственный источник истины для надбавки, чтобы строка не была обещанием.
  const hrvGradeInput = (input as any).hrvGrade as string | undefined;
  const hrvRirAdd = hrvGradeInput && hrvGradeInput !== 'optimal' ? 1 : 0;

  let pattern: CombatPattern | undefined = input.patternId ? getCombatPattern(input.patternId) : undefined;
  const patternLevelMismatch = !!pattern && !pattern.level.includes(level);
  if (!pattern || pattern.sessionsPerRotation !== daysPerWeek || patternLevelMismatch) {
    pattern = recommendCombatPattern(daysPerWeek, outsideSessions, level);
  }
  const outsideMetrics = computeOutsideMetrics(effectiveOutsideLoad as OutsideLoad);
  const freqPenalty = outsideFrequencyPenalty(effectiveOutsideLoad as OutsideLoad);
  // форсим снижение частоты зала при высокой внезальной даже при явном patternId (C-P0-6) — градированный 0.5/1
  // high 4× + 2520 load = 0.5, high 5×/2500+ =1
  let forceDowngraded = false;
  const origPatternId = pattern.id;
  if ((outsideSessions >= 4 || freqPenalty >= 0.5) && pattern.sessionsPerRotation >= 4) {
    const downgraded = recommendCombatPattern(3, outsideSessions, level);
    if (downgraded.sessionsPerRotation < pattern.sessionsPerRotation) {
      pattern = downgraded;
      forceDowngraded = true;
    }
  }
  const recoveryMult = computeRecoveryMultiplier({
    bodyFat: input.bodyFat,
    leanMass: input.leanMass,
    hrvMs: input.hrvMs,
    sleepHours: input.sleepHours,
    stressLevel: input.stressLevel,
    hrvGrade: (input as any).hrvGrade,
  });
  const nutritionMult = computeNutritionMultiplier({
    calorieSurplus: input.calorieSurplus,
    proteinPerKg: input.proteinPerKg,
    female: input.sex === 'female',
  });
  const outsideMult = outsideVolumeMultiplier(effectiveOutsideLoad as OutsideLoad) || 1;
  const acwrMult =
    input.acwr?.zone === 'dangerous'
      ? 0.6
      : input.acwr?.zone === 'caution'
        ? 0.85
        : input.acwr?.zone === 'undertrained'
          ? 1.1
          : 1;
  const weeklyBudget = combatWeeklySetBudget(input);

  // C-P1-2: эффективный PED-контекст (pct/off отключают надбавку; cruise снимает интенсивность).
  const pedCtx = combatPedContext(input);
  const pedInfo = adaptForPEDsCombat(
    pedCtx.peds,
    pedCtx.pedDoses as any,
    pedCtx.courseIntensity,
    discipline as any,
    goal as any,
  );
  const hasRawPeds = pedCtx.rawPeds.length > 0;
  const hasEffectivePeds = pedCtx.activePeds.length > 0;
  const pedLineNeeded = hasRawPeds || hasEffectivePeds || !!input.pedPhase;
  // C-P1-5: вариант стиля валиден только для своей дисциплины; чужой/неизвестный
  // игнорируется (не влияет на кондицию/rationale/id) и даёт честный warning.
  const styleVariantInfo = input.styleVariant ? getCombatStyleVariant(input.styleVariant) : null;
  const styleVariantValid = !!styleVariantInfo && styleVariantInfo.parent === discipline;
  const styleVariantRejected = !!input.styleVariant && !styleVariantValid;
  // C-P1-5: вариант стиля — при conditioningMode='auto' кондиция берёт модальность варианта.
  const variantBias =
    input.conditioningMode === 'auto' && styleVariantValid ? variantConditioningBias(input.styleVariant) : null;
  const effectiveCondMode = variantBias || input.conditioningMode;
  // C-P1-4: лимит длительности сессии (мин).
  const maxSessionLimitRaw = Number(input.maxSessionMinutes);
  const maxSessionLimit = Number.isFinite(maxSessionLimitRaw) && maxSessionLimitRaw > 0 ? maxSessionLimitRaw : null;
  // C-P1-6: недели поездки/отеля (1-based); список авторитетнее глобального travelMode.
  const travelWeeksNorm = normalizedTravelWeeks(input.travelWeeks, weeks);
  const travelWeekSet = new Set(travelWeeksNorm);
  const hasTravelList = travelWeeksNorm.length > 0;
  const globalHotelTravel = !hasTravelList && input.travelMode === 'hotel';
  const isTravelWeekAt = (w: number): boolean => (hasTravelList ? travelWeekSet.has(w) : input.travelMode === 'hotel');
  // C-P1-1: источник — готовая программа.
  const sourceTpl = input.sourceTemplate?.id ? getCombatCycle(String(input.sourceTemplate.id)) : null;
  const calGroups = validCalibrationGroups(level, input.mevCalibration);

  const periodModelEarly = input.periodizationModel || (goal === 'camp' ? 'camp_8' : weeks >= 9 ? 'atr_10' : 'linear');
  const taperCfg = input.fightDate
    ? ({
        fightDate: input.fightDate,
        taperWeeks: input.taperWeeks || (goal === 'camp' ? 2 : 1),
        startDate: input.startDate || null,
      } as any)
    : null;
  // G11: переходная неделя после боя — только при валидной дате и если в плане
  // осталось место (бой не заканчивает план). Иначе неделю не выдумываем.
  const postFightWeek = taperCfg?.fightDate ? postFightWeekIndex(taperCfg.fightDate, taperCfg.startDate, weeks) : null;
  const wcProtocol =
    input.weightCutProtocol ||
    (goal === 'weight_cut' && input.weightCutKg
      ? buildWeightCutProtocol(input.weightCutKg, { startWeightKg: input.bodyweight } as any)
      : null);
  // PRO-4 review: окно весогонки — по НЕДЕЛЕ БОЯ, а не по длине плана. При плане
  // 8 нед и бое в 5-й «fight_week» иначе попадал на 8-ю (после боя), а недели 6-8
  // получали бы фазу весогонки, которой уже нет.
  const wcWeeks = taperCfg?.fightDate ? fightWeekIndex(taperCfg.fightDate, taperCfg.startDate, weeks) : weeks;
  // G10: авто-делод из триггеров мониторинга. Кандидат обязан быть реально
  // рабочей неделей И не соседствовать с делодом/тапером/после боя/сезоном:
  // два делода подряд — не разгрузка, а дыра в цикле. Если запрошенная неделя
  // занята, ищем ближайшую следующую подходящую; нет такой — делода нет.
  const autoDeloadRequested = Number(input.autoDeloadWeek);
  const autoDeloadAppliedRequested = Number(input.autoDeloadAppliedWeek);
  const autoDeloadBasePhase = (wk: number): CombatPhase =>
    phaseForCombatWeekATR(wk, weeks, goal, periodModelEarly as any) as CombatPhase;
  const autoDeloadBlocked = (wk: number): boolean => {
    if (wk < 1 || wk > weeks) return false;
    const p = autoDeloadBasePhase(wk);
    if (p === 'deload' || p === 'taper' || p === 'realization') return true;
    if (postFightWeek != null && wk === postFightWeek) return true;
    if (taperCfg?.fightDate && isTaperByFightDate(wk, weeks, taperCfg)) return true;
    return inSeasonMode;
  };
  const autoDeloadAppliedValid =
    Number.isInteger(autoDeloadAppliedRequested) &&
    autoDeloadAppliedRequested >= 1 &&
    autoDeloadAppliedRequested < weeks;
  let autoDeloadWeek: number | null = null;
  if (
    autoDeloadAppliedValid &&
    !inSeasonMode &&
    !autoDeloadBlocked(autoDeloadAppliedRequested) &&
    !autoDeloadBlocked(autoDeloadAppliedRequested - 1) &&
    !autoDeloadBlocked(autoDeloadAppliedRequested + 1)
  ) {
    // Уже применённый делод сохраняем как есть: пересборка с теми же входами не
    // назначает второй делод и не «переезжает» на соседнюю неделю. Если старый
    // план конфликтует с натуральным делодом — ниже сработает обычный поиск.
    autoDeloadWeek = autoDeloadAppliedRequested;
  } else if (
    Number.isInteger(autoDeloadRequested) &&
    autoDeloadRequested >= 1 &&
    autoDeloadRequested <= weeks &&
    !inSeasonMode
  ) {
    for (let wk = autoDeloadRequested; wk < weeks; wk++) {
      if (!autoDeloadBlocked(wk) && !autoDeloadBlocked(wk - 1) && !autoDeloadBlocked(wk + 1)) {
        autoDeloadWeek = wk;
        break;
      }
    }
  }
  const autoDeloadReasons = Array.isArray(input.autoDeloadReasons)
    ? input.autoDeloadReasons
        .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
        .map((r) => r.trim())
        .slice(0, 6)
    : [];
  const rationale: string[] = [];
  if (autoDeloadWeek != null)
    rationale.push(
      `Авто-делод нед ${autoDeloadWeek}: ${autoDeloadReasons.length ? autoDeloadReasons.join(' · ') : 'триггер мониторинга'} — фазы ATR после сдвинуты`,
    );
  if (forceDowngraded)
    rationale.push(
      `Частота зала снижена ${origPatternId}→${pattern.id} из-за высокой внезальной ${outsideSessions}×/нед (sparring) — перегруз предотвращён`,
    );
  if (patternLevelMismatch) rationale.push(`Сплит ${input.patternId} не для уровня «${level}» — взят ${pattern.name}`);
  rationale.push(
    `Дисциплина: ${CB_RU_DISC[discipline] || discipline} · стиль ${CB_RU_STYLE[input.fightStyle as string] || input.fightStyle || 'гибрид'} · цель ${CB_RU_GOAL[goal] || goal} · ${weeks} нед · ${pattern.name} · модель ${CB_RU_MODEL[periodModelEarly] || periodModelEarly}`,
  );
  rationale.push(styleNarrative(input.fightStyle as any, discipline as any));
  const variantLine = styleVariantValid ? variantRationale(input.styleVariant) : null;
  if (variantLine) rationale.push(variantLine);
  if (input.sourceTemplate?.id) {
    const modeRu = input.sourceTemplate.mode === 'faithful' ? 'точно по шаблону' : 'адаптировано';
    const srcName = sourceTpl?.name || String(input.sourceTemplate.id);
    const srcAuthor = sourceTpl?.author ? ` (${sourceTpl.author})` : '';
    const srcNotes = Array.isArray(input.sourceTemplate.notes)
      ? input.sourceTemplate.notes.filter((n) => typeof n === 'string' && n.trim().length > 0).join('; ')
      : '';
    rationale.push(
      `Источник: готовая программа «${srcName}»${srcAuthor} · режим ${modeRu}${srcNotes ? ` · ${srcNotes}` : ''}`,
    );
  }
  const rampSet = input.volumeRamp && input.volumeRamp !== 'off' ? input.volumeRamp : null;
  const waveSet = input.volumeWave && input.volumeWave !== 'off' ? input.volumeWave : null;
  if (input.volumeGoal || rampSet || waveSet) {
    const parts = [`цель ${String(input.volumeGoal || 'mav').toUpperCase()}`];
    if (rampSet) parts.push(`рампа ${rampSet}`);
    if (waveSet) parts.push(`волна ${waveSet}`);
    const tail =
      rampSet || waveSet
        ? ' — недельный бюджет масштабируется по неделям (правило планировщика)'
        : ' — база бюджета по цели объёма (правило планировщика)';
    rationale.push(`Объём: ${parts.join(' · ')}${tail}`);
  }
  if (calGroups.length > 0) {
    rationale.push(`MEV-калибровка (личная, не норматив): групп ${calGroups.length}`);
  }
  if (input.progressionStrategy && input.progressionStrategy !== 'standard') {
    rationale.push(
      `Прогрессия (${input.progressionStrategy}): ${progressionStrategyRule(input.progressionStrategy).note}`,
    );
  }
  if (maxSessionLimit != null) {
    rationale.push(
      `Лимит сессии: ≤${maxSessionLimit} мин — сеты аксессуаров режутся первыми (мин ${MIN_SETS_PER_EXERCISE} сета/упр)`,
    );
  }
  if (travelWeeksNorm.length > 0) {
    rationale.push(
      `Отель-недели: ${travelWeeksNorm.join(', ')} — только свой вес, объём ×${travelVolumeMult('hotel')} в эти недели`,
    );
  }
  if (pedLineNeeded) {
    const classes = pedCtx.suppressed
      ? pedClassLabels(pedCtx.rawPeds, input.pedDoses)
      : pedClassLabels(pedCtx.activePeds, pedCtx.pedDoses);
    const phaseText = pedCtx.phase || (hasEffectivePeds ? 'on' : 'не указана');
    const tail = pedCtx.suppressed
      ? 'PED-надбавка объёма не применяется; образовательная поправка, не назначение'
      : 'в пределах дисциплинарного капа; образовательная поправка, не назначение';
    rationale.push(
      `PED-контекст: классы ${classes} · фаза ${phaseText} · множитель объёма ×${pedInfo.mrvMult.toFixed(2)} (${tail})`,
    );
  }
  // Э5.4: профиль энергосистем по длительности поединка (честные источники движка)
  if (typeof input.fightMinutes === 'number' && Number.isFinite(input.fightMinutes) && input.fightMinutes > 0) {
    try {
      const prof = fightEnergyProfile(input.fightMinutes);
      rationale.push(
        `Поединок ~${prof.minutes} мин: аэроб ${Math.round(prof.aerobic * 100)}% / АТФ-ФК ${Math.round(prof.alactic * 100)}% / гликолиз ${Math.round(prof.glycolytic * 100)}% (ЧСС ~${prof.hrPct}%, лактат ~${prof.lactate} ммоль/л) — ${prof.source}`,
      );
    } catch {
      /* no-op */
    }
  }
  if (input.sparringLoad) rationale.push(sparringSummary(input.sparringLoad));
  if (outsideMetrics)
    rationale.push(
      `Вне зала: ${outsideMetrics.weeklyLoad} load (${cbRuInterference(outsideMetrics.interference)}) → объём зала ×${outsideMetrics.volumeMultiplier}`,
    );
  rationale.push(
    `Recovery ×${recoveryMult.toFixed(2)} · Nutrition ×${nutritionMult.toFixed(2)}${acwrMult !== 1 ? ` · ACWR ×${acwrMult.toFixed(2)}` : ''}${globalHotelTravel ? ' · Travel ×0.9' : ''} · Budget ${weeklyBudget}`,
  );
  // P5: женские ноты + travel-нота в rationale (без новой математики)
  for (const n of femaleCombatNotes({
    sex: input.sex,
    lutealPhase: !!(input as any).lutealPhase,
    weightCutKg: input.weightCutKg,
    bodyweightKg: input.bodyweight,
  }))
    rationale.push(n);
  // Э5.7: модуляция по фазе цикла — только female + фаза из лога (иначе байт-в-байт)
  const femaleCycleMod = input.sex === 'female' ? cycleModulationFor(input.cyclePhase) : null;
  if (femaleCycleMod) rationale.push(femaleCycleMod.note);
  // При явном списке недель поездки глобальная hotel-нота не дублирует «Отель-недели».
  const travelNote = hasTravelList ? null : travelTaperNote((input as any).travelMode, !!input.fightDate);
  if (travelNote) rationale.push(travelNote);
  // №4: слабая сторона из диагностики — след в rationale (унилатеральная добивка)
  if ((input as any).weakSide === 'left' || (input as any).weakSide === 'right') {
    const sideRu = (input as any).weakSide === 'left' ? 'левая' : 'правая';
    rationale.push(
      `Асимметрия: слабее ${sideRu} сторона (из диагностики) → унилатеральная добивка слабой стороне (болгарский/румынка одной/тяга одной)`,
    );
  }
  // P1-20: снижение ×0.85 применяется только при goal=weight_cut — rationale больше не врёт
  if (input.weightCutKg && input.weightCutKg > 0 && !wcProtocol && goal === 'weight_cut')
    rationale.push(`Весогонка: −${input.weightCutKg} кг → объём ×0.85, без отказа`);
  if (wcProtocol) {
    // PRO-3: в строке печатаем СКОЛЬКО НЕДЕЛЬ реально отдаёт план, а не только
    // weeksOut протокола — фазы (camp/taper/fight_week) строятся от длины плана.
    const delivered = Math.min(wcWeeks, wcProtocol.weeksOut);
    rationale.push(
      `Протокол весогонки: ${wcProtocol.targetLossKg}кг за ${wcProtocol.weeksOut}нед · в плане ${delivered}нед · вода ${CB_RU_MODE[wcProtocol.waterMode] || wcProtocol.waterMode} · Na ${CB_RU_MODE[wcProtocol.sodiumMode] || wcProtocol.sodiumMode} · угли ${CB_RU_MODE[wcProtocol.carbMode] || wcProtocol.carbMode}${wcProtocol.heatSessions ? ' · сауна' : ''}`,
    );
    // PRO-7: без массы не выдумываем 80 кг — строка КБЖУ не печатается.
    const bwNut = Number(input.bodyweight);
    const nut =
      Number.isFinite(bwNut) && bwNut > 30
        ? weightCutNutritionForWeek(1, wcWeeks, wcProtocol, bwNut, input.sex as any)
        : null;
    if (nut && nut.kcal)
      rationale.push(
        `Питание W1: ${nut.kcal}ккал P${nut.proteinG}/C${nut.carbsG} · вода ${nut.waterMl}мл Na ${nut.sodiumMg}мг`,
      );
    rationale.push(weightCutRehydrationNotes(wcProtocol.targetLossKg)[0]);
  }
  if (taperCfg) {
    // P1-32: подросткам сауна не советуется (teen-гейт запрещает манипуляции)
    const teenForRationale = teenCombatGates(input.age).isTeen;
    const taperLines = buildTaperRationale(taperCfg, weeks);
    if (teenForRationale) {
      rationale.push(...taperLines.filter((l) => !/саун/i.test(l)));
      rationale.push('Подросток 14–15: сауна/водные манипуляции в тапере исключены (teen-гейт)');
    } else {
      rationale.push(...taperLines);
    }
    // P1: раздельные кривые + рекомендуемая длительность — одной строкой, калибровки не трогаем
    const recTw = recommendTaperWeeks(daysPerWeek, outsideSessions);
    const splitFw = fightWeekIndex(taperCfg.fightDate, taperCfg.startDate, weeks);
    const splitEx = taperSplitForWeek(splitFw, weeks, taperCfg, false);
    rationale.push(
      `Тапер-сплит fight week: зал ×${splitEx.sc} · кондиция ×${splitEx.cond} · hard spar ×${splitEx.sparringHard} (интенсивность 90–95%, частота та же) · рекомендовано ${recTw}нед от объёма ${daysPerWeek + outsideSessions}×/нед`,
    );
  }
  if (effectiveCondMode !== 'off')
    rationale.push(...buildConditioningRationale(goal, outsideSessions, weeks, effectiveCondMode));
  // P6: MCV-критерий перехода ATR — EWMA-тренд скорости по штанговым лифтам (баллистика не калибрована — скип)
  if (Array.isArray(input.vbtHistory) && (input.vbtHistory as unknown[]).length >= 6) {
    try {
      for (const lift of ['squat', 'bench_bar', 'row_bar']) {
        const t = vbtTrendForLift(input.vbtHistory as VbtHistoryEntry[], lift);
        const hint = atrTransitionHintForTrend(lift, t.changePct);
        if (hint) rationale.push(hint);
      }
    } catch {
      /* no-op */
    }
  }

  const weeksData: CombatWeek[] = [];
  // periodization model: atr_10 для >=9 нед, иначе linear; camp → camp_8; conjugate явный
  const periodModel = input.periodizationModel || (goal === 'camp' ? 'camp_8' : weeks >= 9 ? 'atr_10' : 'linear');
  // Э1.4: карта дневникового тренда e1RM по группам (28д) — авторегуляция веса/RIR
  const diaryTrendMap = new Map<string, number>();
  if (Array.isArray((input as any).diaryTrendCB)) {
    for (const t of (input as any).diaryTrendCB) {
      if (t?.group && typeof t.changePct === 'number' && Number.isFinite(t.changePct))
        diaryTrendMap.set(String(t.group), t.changePct);
    }
  }
  if (diaryTrendMap.size) rationale.push('Дневник: тренд e1RM 28д по группам учтён (просадка >5% → вес −5%, RIR+1)');
  // G13: дневниковый факт по упражнению — верх диапазона при RIR<=2 заменяет
  // программную прогрессию (не суммируется); строка в rationale — один раз.
  const factProgress: NonNullable<CombatInput['diaryFactProgress']> = input.diaryFactProgress || {};
  // G13: база до мезо-бампа — кап +6% меряется от неё, а не от уже поднятого мезоциклом веса.
  const factBaseMap: NonNullable<CombatInput['diaryFactBase']> = input.diaryFactBase || {};
  const factLogged = new Set<string>();
  // Прогрессия +2%/2нед у снарядов с шагом стойки (гантели/гиря/тренажёр/блок):
  // если %-прибавка не переводит вес на следующий шаг, неделя честно попадает сюда.
  const progressionBlockedByStep = new Map<string, number[]>();
  const hasEquipmentWeightGrid =
    (Array.isArray(input.equipment) && input.equipment.length > 0) ||
    hasCombatWeightData(normalizeCombatInventory(input.equipmentInventory));
  // C-P1-4: shortfall-предупреждения лимита длительности сессии (добавляются в warnings после петли).
  const sessionLimitWarnings: string[] = [];
  // C-P2-1: состояние стратегий прогрессии wave/block (детерминированно, по id упражнения).
  const waveBaseWeights = new Map<string, number>();
  const blockProgressionState = new Map<string, { lastPhase: string; base: number; steps: number }>();
  const progressionStrategy = input.progressionStrategy || 'standard';
  const bumpCombatWeight = (id: string, base: number, progMult: number, w: number): number => {
    const eqClass = cbEquipmentOf(id);
    const stepGear = eqClass === 'dumbbell' || eqClass === 'kettlebell' || eqClass === 'machine' || eqClass === 'cable';
    const candidate = roundWeightCB(base * progMult, base < 20);
    let snapped = snapCombatWeightToEquipment(id, candidate, input.equipment, input.equipmentInventory);
    if (stepGear && hasEquipmentWeightGrid && !(snapped > base)) {
      const rawSnapped = snapCombatWeightToEquipment(id, base * progMult, input.equipment, input.equipmentInventory);
      if (rawSnapped > base) snapped = rawSnapped;
    }
    if (snapped > base) return snapped;
    if (stepGear) {
      const blockedWeeks = progressionBlockedByStep.get(id) || [];
      if (!blockedWeeks.includes(w)) blockedWeeks.push(w);
      progressionBlockedByStep.set(id, blockedWeeks);
    }
    return base;
  };
  for (let w = 1; w <= weeks; w++) {
    // G10: форс-делод на триггерной неделе; после неё — сдвиг фаз ATR на неделю
    // от БАЗОВОГО канона, но без второго делода и без потери реализации:
    //  • натуральный делод после сдвига не дублируем — его фазу пропускаем;
    //  • realization/taper оставляем на своих неделях, иначе цикл теряет тапер.
    let phase: CombatPhase;
    if (autoDeloadWeek != null && w === autoDeloadWeek) phase = 'deload';
    else if (autoDeloadWeek != null && w > autoDeloadWeek && periodModel === 'atr_10') {
      const baseW = autoDeloadBasePhase(w);
      const prevW = autoDeloadBasePhase(w - 1);
      if (baseW === 'realization' || baseW === 'taper') phase = baseW;
      else if (prevW === 'deload') phase = baseW;
      else phase = prevW;
    } else phase = autoDeloadBasePhase(w);
    let deload = phase === 'deload';
    let taper = phase === 'taper' || phase === 'realization';
    // fightDate override: тапер к бою важнее ATR
    if (taperCfg && isTaperByFightDate(w, weeks, taperCfg)) {
      taper = true;
      deload = false;
      phase = 'taper';
    }
    // P1-21: при дате боя флаг taper действителен ТОЛЬКО в окне тапера — иначе
    // ATR-realization вне окна обещал «объём ↓ 35-55%», а среза не было
    if (taperCfg && taper && !isTaperByFightDate(w, weeks, taperCfg)) taper = false;
    // G11: неделя после боя — переходный делод (объём срежется до 40% пика ниже).
    const isPostFight = postFightWeek != null && w === postFightWeek;
    if (isPostFight) {
      phase = 'deload';
      deload = true;
      taper = false;
    }
    // G11: в сезоне делода/тапера нет — неделя идёт рабочим профилем (RIR тяжёлых
    // 1–2), вес остаётся весом рабочих недель (снижение не выдумываем). Окно
    // реального тапера к назначенному бою не отменяем: иначе бой без тапера.
    const inTaperWindow = !!taperCfg && isTaperByFightDate(w, weeks, taperCfg);
    const inSeasonWeek = inSeasonMode && !isPostFight && !inTaperWindow;
    if (inSeasonWeek) {
      if (phase === 'deload' || phase === 'taper' || phase === 'realization') phase = 'power';
      deload = false;
      taper = false;
    }
    // G10: триггерная неделя остаётся делодом (элигибельность уже исключила
    // тапер/после боя/сезон), флаги синхронны с фазой.
    if (autoDeloadWeek != null && w === autoDeloadWeek) {
      phase = 'deload';
      deload = true;
      taper = false;
    }
    // нормализуем phase для отображения: realization → taper (совместимость), accumulation→gpp etc при linear? оставляем как есть для ATR, для linear маппим
    if (periodModel === 'linear' || periodModel === 'camp_8') {
      // linear использует gpp/power/taper/deload — уже верные
    } else if (periodModel === 'atr_10' && phase === 'accumulation') phase = 'accumulation';
    // conjugate оставляет 'conjugate'
    const condSessionsWeek =
      effectiveCondMode !== 'off'
        ? conditioningSessionsForWeek(w, phase as any, goal, outsideSessions, effectiveCondMode)
        : [];
    const sessions: CombatSession[] = [];
    let conjLogged = false;
    let trainingSlots = 0;
    for (let d = 0; d < 7; d++) {
      const slot = pattern.schedule[d];
      if (!slot || slot.kind !== 'тренировка') continue;
      // G11: в сезоне — только первые N тренировочных слотов, паттерн и упражнения те же.
      if (inSeasonWeek && trainingSlots >= inSeasonSessionCap) break;
      trainingSlots++;
      const tag = slot.sessionTag || 'full_power';
      const character = slot.character as any;
      // outside конфликт: тяж ноги/плио за день до high вне зала → делаем памп (расширено: full_conditioning тоже плио)
      const conflict = isDayConflictWithOutside(d, effectiveOutsideLoad as OutsideLoad);
      const isLegOrPlyo = tag === 'lower_power' || tag === 'full_power' || tag === 'full_conditioning';
      const effectiveCharacter = conflict && isLegOrPlyo && character === 'тяж' ? 'памп' : character;
      const poolIds = POOL_BY_TAG[tag] || POOL_BY_TAG.full_power;
      // C-P1-6: неделя поездки — пул только «свой вес» (клон входа, без мутации input).
      // Список travelWeeks авторитетнее глобального travelMode: вне списка hotel-пул не применяется.
      const travelWeek = isTravelWeekAt(w);
      const poolInput: CombatInput =
        travelWeek && (input as any).travelMode !== 'hotel'
          ? ({ ...input, travelMode: 'hotel' } as CombatInput)
          : !travelWeek && (input as any).travelMode === 'hotel'
            ? ({ ...input, travelMode: 'off' } as CombatInput)
            : input;
      let pool = filterPool(poolIds, poolInput);
      /** Минимальный размер сессии (база + 1) — это НЕ роль упражнения. */
      const minSessionSize = effectiveCharacter === 'тяж' ? 3 : 2;
      const total = 5;
      // P1-6: кап упражнения — единый источник (было 6 при лимите 4/5)
      const perExCap = sessionLimitsForCombat(level, hasEffectivePeds).perExerciseCap;
      const favSet = new Set((input.favoriteExercises || []).map((s) => s.toLowerCase()));
      let chosen = selectDiverseCB(pool, tag, total, favSet);
      if (tag === 'full_conditioning' && !chosen.some((id) => id.includes('neck'))) {
        // P0-1: вставка идёт через единый admit-гейт (teen-бан/травма/исключение/
        // мобильность/оборудование) — раньше unshift обходил filterPool
        const ctx = admitCtxFor(input);
        let neckPick: string | null = 'neck_harness_ext';
        if (typeof input.age === 'number' && Number.isFinite(input.age) && input.age <= 15)
          neckPick = teenNeckIsoFallback('neck_harness_ext');
        if (neckPick && admitCombatExercise(neckPick, ctx) && !chosen.includes(neckPick)) {
          chosen.unshift(neckPick);
          chosen.splice(total);
        }
      }
      if (chosen.length < minSessionSize + 1) {
        for (const id of pool) {
          if (chosen.length >= total) break;
          if (!chosen.includes(id)) chosen.push(id);
        }
      }
      // E1.7: ротация/плио силового дня — замена самого дешёвого аксессуара,
      // а не вставка сверх total/maxExercises (иначе плывут бюджеты и трим).
      chosen = applyStylePowerCoverage(chosen, tag, pool, input);
      // P1: порядок — по семантической роли (power → primary → accessory → core),
      // а не по позиции в списке: шея, вставленная unshift, остаётся аксессуаром,
      // взрывная работа (oly/plyo) стоит до базы — её не делают на уставших ногах.
      chosen = orderCombatSession(chosen, input.methodology);
      const exercises: CombatExercise[] = [];
      for (let idx = 0; idx < chosen.length; idx++) {
        const id = chosen[idx];
        const meta = getExerciseMeta(id) || { name: id, group: 'core', pattern: 'unknown' };
        // P1: роль — по tier/паттерну (roleForCombatExercise), а не по индексу.
        // Базой считается только tier1: шея/хват/ядро ею не становятся даже при
        // pre_exhaust, где они стоят ПЕРЕД базой.
        const semanticRole = roleOf(id);
        const isPrimary = semanticRole === 'primary';
        const isPower = semanticRole === 'power';
        // reps/rir через ATR-aware (совместимо с linear)
        // PRO-6: combat-progression удалён — repsForCombatPhase/rirForCombatPhase
        // всегда возвращают число, прежние fallback-ветки были недостижимы.
        let reps: [number, number] = repsForCombatPhase(phase as any, effectiveCharacter as any, goal);
        let rir = rirForCombatPhase(phase as any, effectiveCharacter as any, goal);
        // Э2.4: conjugate — ME/DE/RE по сессиям (единый канон combat-periodization;
        // раньше conjugateMethodForSession был мёртв, модель меняла только фазу)
        const conjMethod = periodModel === 'conjugate' && !deload && !taper ? conjugateMethodForSession(tag, w) : null;
        if (conjMethod === 'max_effort') {
          reps = [1, 3];
          rir = Math.min(rir, 2);
        } else if (conjMethod === 'dynamic_effort') {
          reps = [3, 5];
        } else if (conjMethod === 'repetition_method') {
          reps = [8, 12];
          rir = Math.min(4, rir + 1);
        }
        if (conjMethod && !conjLogged) {
          conjLogged = true;
          rationale.push(`Сопряжённая ротация W${w}: сессии ME/DE/RE (макс/динамик/повторы)`);
        }
        // PRO-8: изометрии ядра/шеи — время, а не повторы. В пулах они есть, и без
        // этого прохода холд терялся: сессия печатала «3×12-20» без секунд.
        const neckMeta = getNeckMeta(id);
        const isIsoId =
          neckMeta?.mode === 'isometric' || ['hollow_hold', 'side_plank', 'copenhagen_plank', 'plank'].includes(id);
        let isoReps: string | undefined;
        if (isIsoId) {
          isoReps = neckMeta
            ? neckIsoRepsFor(id, level, w, phase)
            : coreWeeklyPlan(level, w, phase).find((p: any) => (p.exercises || []).includes(id))?.reps;
        }
        const isoHoldSec = isIsoId ? parseHoldSeconds(isoReps) : null;
        if (isoHoldSec != null) reps = [1, 1];
        // PRO-8: зальные правила поверх фазы. Прыжковое плио не тренируют на 12-20
        // повторов (это уже не плио), а шея не «тяжёлая база» на 6-10 — в технике
        // зоны записан диапазон 12-20 повт. Режем до честных диапазонов; холды
        // (время) не трогаем — у них reps=1 и holdSeconds.
        if (meta.pattern === 'plyo' && isoHoldSec == null) {
          reps = [3, 5];
          rir = Math.max(2, Math.min(rir, 3));
        } else if (meta.group === 'neck' && !id.includes('bridge') && isoHoldSec == null) {
          reps = [12, 20];
          rir = Math.max(2, Math.min(rir, 3));
        }
        let sets = effectiveCharacter === 'тяж' ? (isPrimary ? 4 : 3) : deload || taper ? 2 : 3;
        const accentMap = accentForDiscipline(discipline as any);
        const accentKey = id.includes('neck')
          ? 'neck'
          : id.includes('grip') || id.includes('pinch') || id.includes('wrist')
            ? 'grip'
            : id.includes('landmine') || id.includes('pallof') || id.includes('med_ball') || id.includes('rotation')
              ? 'rotational'
              : tag.includes('lower') || tag.includes('full')
                ? 'legs'
                : 'push';
        const accMult = (accentMap as any)[accentKey] || 1;
        if (accMult !== 1) sets = Math.max(2, Math.min(perExCap, Math.round(sets * accMult)));
        // fightStyle: striker→rotational+plyo+contrast, grappler→neck/grip+unilateral — детально (P1-4)
        const fs = (input.fightStyle as string | undefined) || 'hybrid';
        const styleMap = accentForFightStyle(fs as any, discipline as any);
        // striker: rotational, plyo
        if (fs === 'striker') {
          if (id.includes('landmine') || id.includes('med_ball') || id.includes('sledge') || id.includes('rotation'))
            sets = Math.min(perExCap, sets + 1);
          if (
            id.includes('box_jump') ||
            id.includes('depth_jump') ||
            id.includes('broad_jump') ||
            id.includes('med_ball_throw') ||
            id.includes('sledge_hammer') ||
            id.includes('battle_rope')
          ) {
            const m = (styleMap as any).plyo || 1;
            if (m !== 1) sets = Math.max(2, Math.min(perExCap, Math.round(sets * m)));
            else sets = Math.min(perExCap, sets + 1);
          }
        } else if (fs === 'grappler') {
          if (
            id.includes('neck') ||
            id.includes('grip') ||
            id.includes('wrist') ||
            id.includes('towel') ||
            id.includes('rope') ||
            id.includes('pullup') ||
            id.includes('farmer') ||
            id.includes('fat_bar')
          )
            sets = Math.min(perExCap, sets + 1);
          if (
            id.includes('bulgarian') ||
            id.includes('single_leg_rdl') ||
            id.includes('cossack') ||
            id.includes('step_up') ||
            id.includes('farmer')
          ) {
            const m = (styleMap as any).unilateral || 1.15;
            sets = Math.max(2, Math.min(perExCap, Math.round(sets * m)));
          }
        }
        // весогонка + тапер: ISSN — дефицит и тапер умножаются (Helms), не min. Для делода — только wcm.
        // после недели боя весогонки нет: множитель и фаза дальше не применяются
        const wcm = wcProtocol && w <= wcWeeks ? weightCutVolumeMultiplier(w, wcWeeks, wcProtocol) : 1;
        const legacyWc = !wcProtocol && goal === 'weight_cut' ? 0.85 : 1;
        const tmult = taper && !deload ? (taperCfg ? taperVolumeMultiplier(w, weeks, taperCfg, false) : 0.62) : 1;
        let effCut = 1;
        if (!deload && wcProtocol && taper) effCut = Math.max(0.3, wcm * tmult);
        else if (wcProtocol) effCut = wcm;
        else if (legacyWc < 1) effCut = legacyWc;
        else if (taper && !deload) effCut = tmult;
        if (effCut < 1) sets = Math.max(2, Math.round(sets * effCut));
        // Wilson 2012: interference нога-специфична — вне зала бьёт по приседу/тяге, верх почти не трогает
        if (outsideMult < 0.75 && sets > 2) {
          const isLegs =
            tag.includes('lower') ||
            tag.includes('full') ||
            [
              'squat',
              'front_squat',
              'rdl',
              'bulgarian',
              'cossack',
              'trap_bar',
              'zercher',
              'nordic',
              'glute_ham',
              'step_up',
              'hip_thrust',
              'calf_raise',
              'sled_push',
              'sled_pull',
            ].some((k) => id.includes(k));
          if (isLegs) sets = Math.max(2, sets - 1);
        }
        // кондиция: компенсация доп нагрузки — 1 сет если есть конди-сессии, минимум 2 (фикc P0-2)
        if (condSessionsWeek.length > 0 && sets > 2) sets = Math.max(2, sets - 1);
        if (acwrMult < 1 && sets > 2) sets = Math.max(2, Math.round(sets * acwrMult));
        else if (acwrMult > 1 && sets < perExCap) sets = Math.min(perExCap, sets + 1);
        if (deload) sets = Math.max(2, Math.round(sets * 0.6));
        // Э5.7: женская модуляция по фазе цикла — RIR здесь, объём недельным
        // срезом ниже (округление на упражнении «съедало» −5–10% на малых сетах)
        if (femaleCycleMod) {
          if (femaleCycleMod.rirAdd) rir = Math.min(4, rir + femaleCycleMod.rirAdd);
          if (femaleCycleMod.rirMin !== null) rir = Math.max(rir, femaleCycleMod.rirMin);
        }
        const gentle = gentleFactorCB(id, input.injuries as any);
        let weight = weightForCombatExercise(id, input, goal);
        if (gentle < 1) {
          weight = Math.round((weight * gentle) / 2.5) * 2.5;
          rir = Math.min(4, rir + 1);
          reps = [reps[0] + 1, reps[1] + 1] as any;
        }
        // repsCap для graded (как BB: 15 для knee squat etc)
        const cap = repsCapForCB(id, input.injuries as any);
        if (cap != null && reps[1] > cap) {
          const low = Math.min(reps[0], Math.max(5, cap - 4));
          reps = [low, cap] as any;
        }
        // Э2.1: недельная double progression — +2% каждые 2 недели (делод/тапер/
        // весогонка нейтральны, кап +6% за цикл; малые снаряды шагом 0.5 кг).
        // G13: факт «верх диапазона при RIR<=2» ЗАМЕНЯЕТ эту прогрессию: шаг
        // снаряда (+2.5 штанга / +2 гантели-блоки) от последнего факта, кап +6%
        // к базе до прогрессии. Факт выше капа не откатываем.
        const factEntry = factProgress[id];
        const factTop = factEntry?.topOfRange === true;
        let factApplied = false;
        let factPreWeight = weight;
        if (factTop) {
          const factOk =
            !deload &&
            !taper &&
            goal !== 'weight_cut' &&
            !inSeasonWeek &&
            gentle >= 1 &&
            weight > 0 &&
            isoHoldSec == null &&
            meta.pattern !== 'plyo' &&
            cbEquipmentOf(id) !== 'bodyweight' &&
            !input.rtpIncomplete &&
            input.acwr?.zone !== 'dangerous';
          if (factOk) {
            const pre = weight;
            const rawLast = Number(factEntry.lastWeight);
            // Якорь — последний факт (или база, если факта/веса нет): шаг не
            // накапливается от предыдущего плана, successive facts двигают вес.
            const factLast = Number.isFinite(rawLast) && rawLast > 0 ? rawLast : pre;
            const eq = cbEquipmentOf(id);
            const step = eq === 'dumbbell' || eq === 'machine' || eq === 'cable' ? 2 : 2.5;
            // G13: кап +6% — от базы ДО мезо-бампа (diaryFactBase); если базы нет,
            // прежнее поведение — от текущего веса сборки.
            const rawBase = Number(factBaseMap[id]);
            const capBase = Number.isFinite(rawBase) && rawBase > 0 ? rawBase : pre;
            // Без второго округления: гантель/блок живут на шаге 2 кг, штанга — 2.5;
            // финальный snapCombatWeightToEquipment ниже остаётся единственным снапом.
            let target = Math.min(factLast + step, roundWeightCB(capBase * 1.06, capBase < 20));
            if (step !== 2) target = roundWeightCB(target, capBase < 20);
            weight = Math.max(target, pre, factLast);
            factPreWeight = pre;
            factApplied = true;
          }
        } else if (weight > 0 && !deload && !taper && goal !== 'weight_cut') {
          if (progressionStrategy === 'standard') {
            const progMult = Math.min(1.06, 1 + 0.02 * Math.floor((w - 1) / 2));
            if (progMult > 1) {
              const eqClass = cbEquipmentOf(id);
              const stepGear =
                eqClass === 'dumbbell' || eqClass === 'kettlebell' || eqClass === 'machine' || eqClass === 'cable';
              const candidate = roundWeightCB(weight * progMult, weight < 20);
              let snapped = snapCombatWeightToEquipment(id, candidate, input.equipment, input.equipmentInventory);
              // 2.5-округление (штанговый шаг) съедает +2%/+4% у шага 2 кг/стойки:
              // проверяем неокруглённый кандидат по реальной сетке снаряда, прежде чем
              // объявлять прогрессию упёршейся в шаг.
              if (stepGear && hasEquipmentWeightGrid && !(snapped > weight)) {
                const rawSnapped = snapCombatWeightToEquipment(
                  id,
                  weight * progMult,
                  input.equipment,
                  input.equipmentInventory,
                );
                if (rawSnapped > weight) snapped = rawSnapped;
              }
              if (snapped > weight) {
                weight = snapped;
              } else if (stepGear) {
                const blockedWeeks = progressionBlockedByStep.get(id) || [];
                if (!blockedWeeks.includes(w)) blockedWeeks.push(w);
                progressionBlockedByStep.set(id, blockedWeeks);
              }
            }
          } else if (progressionStrategy === 'wave') {
            // C-P2-1: волна — база по упражнению; чётные рабочие недели +1 шаг, нечётные база.
            let base = waveBaseWeights.get(id);
            if (base == null) {
              base = weight;
              waveBaseWeights.set(id, base);
            }
            if (base > 0) {
              weight = w % 2 === 0 ? bumpCombatWeight(id, base, 1.02, w) : base;
            }
          } else if (progressionStrategy === 'block') {
            // C-P2-1: блок — вес постоянен внутри фазового блока; +1 шаг на смене фазы
            // относительно предыдущей не-делод/не-тапер недели (кап +6%).
            const phaseKey = String(phase);
            let st = blockProgressionState.get(id);
            if (!st) {
              st = { lastPhase: phaseKey, base: weight, steps: 0 };
              blockProgressionState.set(id, st);
            } else if (st.lastPhase !== phaseKey) {
              st.steps = Math.min(3, st.steps + 1);
              st.lastPhase = phaseKey;
            }
            if (st.base > 0) {
              const progMult = st.steps > 0 ? Math.min(1.06, 1 + 0.02 * st.steps) : 1;
              weight = progMult > 1 ? bumpCombatWeight(id, st.base, progMult, w) : st.base;
            }
          }
          // 'double': календарная надбавка не применяется — только факт дневника (ветка factTop выше).
        }
        // Э1.4: дневниковая авторегуляция — просадка группы e1RM >5% снижает вес и повышает RIR
        if (weight > 0 && !deload && !taper) {
          const dg = combatDiaryGroupFor(id);
          const ch = dg ? diaryTrendMap.get(dg) : undefined;
          if (typeof ch === 'number' && ch < -5) {
            weight = roundWeightCB(weight * 0.95, weight < 20);
            rir = Math.min(4, rir + 1);
          }
        }
        // ACWR / velocity корректировка (VBT per-exercise EWMA приоритетнее скаляра)
        const perLiftLoss = (input.velocityLossPerLift as Record<string, number> | undefined)?.[id];
        const vbtHist = input.vbtHistory as VbtHistoryEntry[] | undefined;
        let vLossEffective: number | undefined = undefined;
        if (typeof perLiftLoss === 'number' && Number.isFinite(perLiftLoss) && perLiftLoss > 0) {
          vLossEffective = perLiftLoss;
        } else if (Array.isArray(vbtHist) && vbtHist.length) {
          try {
            const vels = vbtHistoryForLift(vbtHist, id);
            if (vels.length >= 2) {
              const best = Math.max(...vels.slice(-7, -1));
              const last = vels[vels.length - 1];
              // P6: порог по цели (power/camp 20, endurance 30), а не дефолт 20 везде
              const d = diagnoseVelocityLossCombat(best, last, combatLossThresholdForGoal(goal), weight, id);
              if (d.lossPct > 15) vLossEffective = d.lossPct;
            }
          } catch {}
        }
        const vLoss = vLossEffective ?? (input.velocityLossPct as number | undefined);
        // P1-27: незавершённый RTP — интенсивность ограничена (RIR≥3)
        if (input.rtpIncomplete) rir = Math.max(3, rir);
        if (input.acwr?.zone === 'dangerous') rir = Math.min(4, rir + 2);
        else if (input.acwr?.zone === 'caution') rir = Math.min(4, rir + 1);
        else if (typeof vLoss === 'number' && vLoss > 0) {
          const rec = vbtRecommendationCombat(vLoss);
          if (rec.rirAdd > 0) rir = Math.min(4, rir + rec.rirAdd);
          if (rec.volumeMult < 1 && weight > 0) {
            const wMult = rec.volumeMult <= 0.85 ? 0.95 : 0.97;
            weight = Math.round((weight * wMult) / 2.5) * 2.5;
          }
        }
        // P1: HRV вне optimal — RIR+1 на всю неделю (одно место, после сборки
        // сессий: покрывает и автодобавки ядра/шеи). Финализатор печатает
        // «HRV … RIR+1», и обещание обязано исполняться.
        // G8: финальный шаг снаряда. Ставим ПОСЛЕ gentle/прогрессии/дневника/VBT:
        // 2.5-округление ниже ломало шаг гантелей (12.48 → 12.5) и гири (24 → 25).
        // Пустой список оборудования — snap возвращает вес как есть (легаси байт-в-байт).
        weight = snapCombatWeightToEquipment(id, weight, input.equipment, input.equipmentInventory);
        // G13: строка — фактическая дельта после капа и снапа снаряда (не всегда
        // +2.5: кап на лёгком весе даёт +0.5, гантель — +2). Считаем от веса до
        // прогрессии, один раз на упражнение.
        if (factApplied && weight > factPreWeight && !factLogged.has(id)) {
          factLogged.add(id);
          const delta = Math.round((weight - factPreWeight) * 10) / 10;
          rationale.push(`Факт: ${id} верх диапазона при RIR<=2 → +${delta} кг`);
        }
        const isTopSetBase = isPrimary && effectiveCharacter === 'тяж';
        const workSets = buildWorkSets(
          reps,
          sets,
          rir,
          weight,
          isTopSetBase,
          isTopSetBase && sets >= 3 && !deload && !taper,
        );
        let tempo = tempoForCB(id, isPrimary, effectiveCharacter as any);
        let rest = restForCB(isPrimary, effectiveCharacter as any, id);
        // fightStyle волна: striker — ротация взрыв X-0-X-0 / grappler — хват с паузой
        const fsWave = input.fightStyle as string | undefined;
        const isRot =
          id.includes('landmine') || id.includes('med_ball') || id.includes('sledge') || id.includes('rotation');
        const isGripId =
          id.includes('grip') ||
          id.includes('pinch') ||
          id.includes('wrist') ||
          id.includes('towel') ||
          id.includes('rope');
        if (fsWave === 'striker' && isRot) {
          tempo = 'X-0-X-0';
          rest = Math.max(60, rest - 15);
        } else if (fsWave === 'grappler' && isGripId) {
          tempo = '2-1-1-0';
          rest = rest + 15;
        }
        // Э2.4: conjugate-темп (DE — взрыв, ME — контроль)
        if (conjMethod === 'dynamic_effort') tempo = 'X-0-X-0';
        else if (conjMethod === 'max_effort') tempo = '2-0-X-0';
        const wcPhaseLocal = wcProtocol && w <= wcWeeks ? weightCutPhaseForWeek(w, wcWeeks, wcProtocol) : null;
        const wcComment =
          wcPhaseLocal === 'fight_week'
            ? 'Fight week: вода 2л/Na1.5г/угли 1г/кг → взвешивание → рефид 8г/кг + 150% воды (контроль ЖКТ)'
            : wcPhaseLocal === 'taper'
              ? 'Весогонка тапер: угли 1г/кг, вода 8л (load) → слив'
              : null;
        const ex: CombatExercise = {
          id,
          name: meta.name,
          group: meta.group,
          pattern: meta.pattern,
          role: isPrimary ? 'primary' : 'accessory',
          character: deload ? 'лёг' : (effectiveCharacter as any),
          sets,
          reps: isoHoldSec != null ? String(isoReps || `${isoHoldSec}с`) : `${reps[0]}-${reps[1]}`,
          rir,
          weight,
          ...(isoHoldSec != null ? { holdSeconds: isoHoldSec } : {}),
          workSets: workSets.map((s) => ({
            ...s,
            tempo,
            restSeconds: rest,
            ...(isoHoldSec != null ? { holdSeconds: isoHoldSec } : {}),
          })),
          // P1: ramp — у базы и у взрывной работы (power идёт первой в сессии,
          // без разминочной лестницы тяжёлое взятие/прыжки делать нельзя).
          // G8: разминочная лестница тоже по шагу снаряда (гиря 9.5 кг не существует)
          warmupSets:
            isPrimary || isPower
              ? buildWarmupLadder(weight, tempo).map((ws) => ({
                  ...ws,
                  weight: snapCombatWeightToEquipment(id, ws.weight, input.equipment, input.equipmentInventory),
                }))
              : [],
          tempo,
          restSeconds: rest,
          comment:
            conflict && isLegOrPlyo
              ? 'Снижена интенсивность: завтра высокая внезальная'
              : wcComment
                ? wcComment
                : deload
                  ? 'Делод'
                  : taper
                    ? 'Тапер к бою: объём ↓ 35-55%, интенсивность 90-95%, спарринг ↓'
                    : gentle < 1
                      ? 'Щадящий: снижен вес, +RIR'
                      : undefined,
          // G6: техника — отдельное поле, статус выше с подсказкой не смешивается
          technique: meta.technique || undefined,
        };
        exercises.push(ex);
      }
      if (exercises.length === 0) continue; // P0: полностью отфильтрованная сессия не попадает в план
      sessions.push({
        day: d + 1,
        week: w,
        sessionTag: tag,
        character: deload ? 'лёг' : (effectiveCharacter as any),
        exercises,
        // P1: реальная длительность считается после всех правок недели
        // (recomputeSessionDuration), а не «упражнений×10+10».
        durationMin: 0,
      });
    }
    sessions.sort((a, b) => a.day - b.day);
    // P1-4 Core 4 функции — гарантия (если не делод/тапер, до 4 сетов)
    const coreAntiCount = sessions
      .flatMap((s) => s.exercises)
      .filter((e) =>
        [
          'deadbug',
          'hollow_hold',
          'side_plank',
          'ab_wheel',
          'copenhagen_plank',
          'pallof_rotation_press',
          'suitcase_carry',
        ].includes(e.id),
      )
      .reduce((a, e) => a + e.sets, 0);
    if (coreAntiCount < 4 && !deload && !taper) {
      const target =
        sessions.find((s) => s.sessionTag.includes('upper_power') || s.sessionTag.includes('full_power')) ||
        sessions[0];
      if (target && target.exercises.length < 8 && target.exercises.reduce((a, e) => a + e.sets, 0) < 22) {
        // выбираем недостающую функцию — с прогрессией уровня/фазы
        const needExt = !sessions
          .flatMap((s) => s.exercises)
          .some((e) => ['deadbug', 'hollow_hold', 'ab_wheel'].includes(e.id));
        // PRO-8: анти-ротацию закрывает только анти-ротационный лифт (pallof/
        // landmine). Броски/канаты — ротационная мощность, они не заменяют
        // anti-rotation, иначе автодобавка молча пропускает функцию ядра.
        // Дубли при этом режет presentCoreIds ниже.
        const needRot = !sessions
          .flatMap((s) => s.exercises)
          .some((e) => ['pallof_rotation_press', 'landmine_rotation', 'landmine_180'].includes(e.id));
        const needLat = !sessions
          .flatMap((s) => s.exercises)
          .some((e) => ['side_plank', 'copenhagen_plank', 'suitcase_carry'].includes(e.id));
        const corePlans = coreWeeklyPlan(level, w, phase);
        let prog: any = null;
        if (needExt) prog = corePlans.find((p: any) => p.function === 'anti_extension') || corePlans[0];
        else if (needRot) prog = corePlans.find((p: any) => p.function === 'anti_rotation') || corePlans[1];
        else if (needLat) prog = corePlans.find((p: any) => p.function === 'anti_lateral') || corePlans[2];
        else prog = corePlans[0];
        // G8: кабель-гейт больше не отдельная ветка — pallof блокирует общий admit
        // (equipmentAllows), альтернативу ниже ищем тем же admit-контекстом.
        const coreAdmitCtx = admitCtxFor(input);
        let coreId: string = prog.exercises[0];
        // P0-3: авто-core проходит единый admit-гейт (травма спины/исключение/
        // мобильность/оборудование) — при блокировке ищем допустимую альтернативу,
        // иначе не добавляем
        if (!admitCombatExercise(coreId, coreAdmitCtx)) {
          const alt = corePlans.find((p: any) =>
            (p.exercises || []).some((x: string) => admitCombatExercise(x, coreAdmitCtx)),
          );
          if (alt) {
            prog = alt;
            coreId = (alt.exercises as string[]).find((x: string) => admitCombatExercise(x, coreAdmitCtx)) || coreId;
          }
        }
        // PRO-8: не дублируем уже стоящее упражнение (в pre_exhaust ротация могла
        // прийти из пула, и автодобавка ставила второй такой же id).
        const presentCoreIds = new Set(sessions.flatMap((s) => s.exercises.map((e) => e.id)));
        if (presentCoreIds.has(coreId)) {
          const altId = corePlans
            .flatMap((p: any) => p.exercises || [])
            .find((x: string) => !presentCoreIds.has(x) && admitCombatExercise(x, coreAdmitCtx));
          if (altId) {
            coreId = altId;
            // Дозировка (сеты/reps/rest/холд) обязана идти от той функции, из
            // которой взята альтернатива, а не от старого `prog`.
            prog = corePlans.find((p: any) => (p.exercises || []).includes(altId)) || prog;
          }
        }
        if (admitCombatExercise(coreId, coreAdmitCtx) && !presentCoreIds.has(coreId)) {
          const coreMeta = getExerciseMeta(coreId) || {
            name: coreId,
            group: 'core',
            pattern: prog.function || 'anti_extension',
          };
          const coreHoldSec = parseHoldSeconds(prog.reps);
          const isHold = coreHoldSec != null;
          const repsNum = isHold ? 1 : parseInt(prog.reps) || 8;
          // PRO-8: автодобавка ядра тоже уважает снаряд — landmine/carry не 0 кг.
          const coreWeight = weightForCombatExercise(coreId, input, goal);
          const coreEx: any = {
            id: coreId,
            name: coreMeta.name,
            group: 'core',
            pattern: coreMeta.pattern,
            role: 'accessory',
            character: 'памп',
            sets: prog.sets,
            reps: prog.reps,
            rir: 3,
            weight: coreWeight,
            holdSeconds: coreHoldSec ?? undefined,
            workSets: Array.from({ length: prog.sets }, () => ({
              reps: repsNum,
              rir: 3,
              weight: coreWeight,
              tempo: '2-1-1-0',
              restSeconds: prog.rest,
              ...(coreHoldSec != null ? { holdSeconds: coreHoldSec } : {}),
            })),
            tempo: '2-1-1-0',
            restSeconds: prog.rest,
            comment: `Core Boxing Science: ${prog.function} L${prog.level} (${prog.cue}) — авто`,
          };
          target.exercises.push(coreEx);
        }
      }
    }
    // P0-3 Neck 2.0 auto — Collins + BJSM Delphi 4 плоскости, как core (если не делод/тапер и <4 сетов шеи или missing plane)
    const neckSets = sessions
      .flatMap((s) => s.exercises)
      .filter((e) => e.id.includes('neck'))
      .reduce((a, e) => a + e.sets, 0);
    const neckIds = sessions
      .flatMap((s) => s.exercises)
      .filter((e) => e.id.includes('neck'))
      .map((e) => e.id);
    const hasFlex = neckIds.some((id) =>
      ['neck_flexion', 'neck_isometric_front', 'neck_eccentric_flexion'].includes(id),
    );
    const hasExt = neckIds.some((id) =>
      ['neck_harness_ext', 'neck_bridge_wrestler', 'neck_isometric_back'].includes(id),
    );
    const hasLat = neckIds.some((id) => ['neck_lateral_flex', 'neck_isometric_side'].includes(id));
    const hasRot = neckIds.some((id) =>
      ['neck_rotation', 'neck_harness_rotation', 'neck_band_rotation_isometric'].includes(id),
    );
    const neckNeed = neckSets < 4 || !hasFlex || !hasExt || !hasLat || !hasRot;
    if (neckNeed && !deload && !taper) {
      // P1-31: предпочитаем выделенную шея-сессию, затем кондицию, затем верх
      const targetNeck =
        sessions.find((s) => s.sessionTag.includes('neck_grip')) ||
        sessions.find((s) => s.sessionTag.includes('full_conditioning')) ||
        sessions.find((s) => s.sessionTag.includes('upper_power')) ||
        sessions[0];
      if (targetNeck && targetNeck.exercises.length < 8 && targetNeck.exercises.reduce((a, e) => a + e.sets, 0) < 22) {
        // №4: override уровня шеи из диагностики (1–4) важнее автовыбора; teen — только изометрия
        const ovr = (input as any).neckLevelOverride;
        const ovrLvl =
          typeof ovr === 'number' && Number.isFinite(ovr) ? Math.max(1, Math.min(4, Math.round(ovr))) : null;
        const neckPlan =
          ovrLvl != null
            ? (() => {
                try {
                  return neckProgressionFor(ovrLvl).exercises;
                } catch {
                  return neckWeeklyPlan(level, w, phase);
                }
              })()
            : neckWeeklyPlan(level, w, phase);
        if (ovrLvl != null) rationale.push(`Шея: уровень L${ovrLvl} из диагностики (override автовыбора)`);
        // P1-31: добиваем ВСЕ missing плоскости, а не одну за неделю (финализатор
        // потом вечно предупреждал о неполной мультипланарности), в пределах лимитов сессии
        const neckAdmitCtx = admitCtxFor(input);
        const isTeenNeck = teenCombatGates(input.age).isTeen;
        const pickForPlane = (has: boolean, ids: string[], fallback: string): string | null => {
          if (has) return null;
          return neckPlan.find((e) => ids.includes(e.id))?.id || fallback;
        };
        const planeCandidates: (string | null)[] = [
          pickForPlane(
            hasFlex,
            ['neck_flexion', 'neck_isometric_front', 'neck_eccentric_flexion'],
            'neck_isometric_front',
          ),
          pickForPlane(hasExt, ['neck_harness_ext', 'neck_isometric_back'], 'neck_harness_ext'),
          hasLat ? null : 'neck_isometric_side',
          hasRot ? null : 'neck_band_rotation_isometric',
        ];
        const planePicks: string[] = [];
        for (let cand of planeCandidates) {
          if (!cand) continue;
          if (isTeenNeck) {
            const fb = teenNeckIsoFallback(cand);
            if (fb !== cand) {
              rationale.push(`Шея teen: динамика ${cand} → изометрия ${fb}`);
              cand = fb;
            }
          }
          if (!admitCombatExercise(cand, neckAdmitCtx)) {
            const isoAlts = [
              'neck_isometric_front',
              'neck_isometric_back',
              'neck_isometric_side',
              'neck_band_rotation_isometric',
            ];
            cand =
              isoAlts.find(
                (x) => admitCombatExercise(x, neckAdmitCtx) && !targetNeck.exercises.some((e) => e.id === x),
              ) || null;
          }
          if (!cand || targetNeck.exercises.some((e) => e.id === cand)) continue;
          planePicks.push(cand);
        }
        // все плоскости уже есть, но объём шеи < MEV — добираем упражнение из плана
        if (!planePicks.length && neckSets < 4) {
          const topUp = neckPlan[0]?.id;
          if (topUp && admitCombatExercise(topUp, neckAdmitCtx) && !targetNeck.exercises.some((e) => e.id === topUp))
            planePicks.push(topUp);
        }
        for (const pick of planePicks) {
          const neckProg = neckPlan.find((p) => p.id === pick);
          const setsN = neckProg ? neckProg.sets : 2;
          const roomSets = targetNeck.exercises.reduce((a, e) => a + e.sets, 0);
          // P1-31: не превышаем лимиты сессии (было: сеты добавляемого не учитывались → 23 > 22)
          if (targetNeck.exercises.length >= 8 || roomSets + setsN > 22) break;
          const nm = getExerciseMeta(pick) || { name: pick, group: 'neck', pattern: 'isolation' };
          const repsN = neckProg ? neckProg.reps : (neckIsoRepsFor(pick, level, w, phase) ?? '15с/стор');
          // PRO-8: холд — только изометрия по мете. Эксцентрика «8-10 (3с вниз)»
          // раньше ловилась парсером «3с» и превращалась в холд 3 секунды.
          const neckMetaN = getNeckMeta(pick);
          const neckHoldSec = neckMetaN?.mode === 'isometric' ? parseHoldSeconds(repsN) : null;
          const isHoldN = neckHoldSec != null;
          const repsNumN = isHoldN ? 1 : parseInt(repsN) || 12;
          // PRO-8: шея с упряжью/блином — не 0 кг; изометрии остаются 0.
          const neckWeight = weightForCombatExercise(pick, input, goal);
          targetNeck.exercises.push({
            id: pick,
            name: nm.name,
            group: 'neck',
            pattern: nm.pattern,
            role: 'accessory' as const,
            character: 'памп' as const,
            sets: setsN,
            reps: repsN,
            rir: 3,
            weight: neckWeight,
            holdSeconds: neckHoldSec ?? undefined,
            workSets: Array.from({ length: setsN }, () => ({
              reps: repsNumN,
              rir: 3,
              weight: neckWeight,
              tempo: '2-1-1-0',
              restSeconds: 60,
              ...(neckHoldSec != null ? { holdSeconds: neckHoldSec } : {}),
            })),
            tempo: '2-1-1-0',
            restSeconds: 60,
            comment: `Шея Collins 2.0: ${pick} — авто 4 плоскости (Iron Neck ${hasFlex ? '' : 'flex '} ${hasExt ? '' : 'ext '} ${hasLat ? '' : 'lat '} ${hasRot ? '' : 'rot '})`,
          } as any);
        }
      }
    }
    // Э5.7: срез объёма недели по фазе цикла — проценты держатся на неделе
    // (на упражнении −7%/−10% округлялись до нуля при 2-3 сетах);
    // делод/тапер уже лёгкие — повторно не режем
    if (femaleCycleMod && !deload && !taper) applyFemaleCycleVolumeCut(sessions, femaleCycleMod.volumeMult);
    // P1: HRV вне optimal — RIR+1 на всю неделю (кроме делода/тапера): обещание
    // финализатора «HRV … RIR+1» исполняется здесь, одним местом.
    if (!deload && !taper) applyHrvRirBump(sessions, hrvRirAdd);
    // P1: длительность — по факту сетов/отдыха и после автодобавок ядра/шеи.
    for (const sess of sessions) recomputeSessionDuration(sess);
    // C-P1-4: лимит длительности сессии — сеты аксессуаров режутся первыми (пол 2 сета/упр).
    if (maxSessionLimit != null) {
      for (const sess of sessions) {
        const res = enforceCombatSessionDuration(sess, maxSessionLimit);
        if (res.shortfall) {
          sessionLimitWarnings.push(
            `Нед ${w} ${sess.sessionTag}: длительность ${res.duration} мин > лимита ${maxSessionLimit} мин (минимум ${MIN_SETS_PER_EXERCISE} сета/упр)`,
          );
        }
      }
    }
    const totalSets = sessions.reduce((s, sess) => s + sess.exercises.reduce((a, e) => a + e.sets, 0), 0);
    const totalTonnage = sessions.reduce(
      (s, sess) => s + sess.exercises.reduce((a, e) => a + e.workSets.reduce((x, ws) => x + ws.weight * ws.reps, 0), 0),
      0,
    );
    weeksData.push({
      week: w,
      phase,
      deload,
      taper,
      sessions,
      totalSets,
      totalTonnage,
      outsideLoad: outsideMetrics?.weeklyLoad,
      // G11: поля добавляются только когда режим/неделя реально есть — старые
      // планы не получают новых ключей (байт-в-байт).
      ...(inSeasonWeek ? { inSeason: true } : {}),
      ...(isPostFight ? { postFight: true } : {}),
    });
  }

  // Одна честная строка: где плановая +2%/2нед не смогла поднять вес из-за шага
  // снаряда (без медицинских утверждений — только факт сетки весов).
  if (progressionBlockedByStep.size > 0) {
    const blockedIds = [...progressionBlockedByStep.keys()].join(', ');
    rationale.push(
      `📈 Прогрессия упирается в шаг снаряда: ${blockedIds} — укажите точный workMax или следующий вес в инвентаре.`,
    );
  }

  // conditioning (отдельно от зала, не ломает сессии)
  let conditioningPlan: any = null;
  if (effectiveCondMode !== 'off') {
    const sessionsPerWeek = weeksData.map((wk) =>
      conditioningSessionsForWeek(wk.week, wk.phase as any, goal, outsideSessions, effectiveCondMode),
    );
    conditioningPlan = { weeks, sessions: sessionsPerWeek };
    // PRO-4: выбранный режим может отсутствовать в фазе — говорим это, а не молчим
    rationale.push(
      ...conditioningModeNotes(
        goal,
        weeksData.map((wk) => wk.phase as any),
        outsideSessions,
        effectiveCondMode,
      ),
    );
  }

  const dupRationale: string[] = [];
  if (input.dupMode && input.dupMode !== 'off') {
    const tmp: any = { weeksData, rationale: dupRationale };
    applyCombatDUP(tmp as any, input.dupMode as any);
    rationale.push(...dupRationale);
  }
  const intRationale: string[] = [];
  if (input.intensityTech && input.intensityTech !== 'none') {
    const tmp: any = { weeksData, rationale: intRationale };
    applyCombatIntensity(tmp as any, input.intensityTech as any);
    rationale.push(...intRationale);
  }

  // бюджет enforcement с учётом кондиции: каждый зал-сет ≠ кондиция-мин, 12мин zone2 ≈1 сет
  // Все числа бюджета — именованные в combat-budget-constants (E1.6), чтобы
  // их смысл и источник не терялись в инлайне.
  const warnings: string[] = [];
  const errors: string[] = [];
  warnings.push(...sessionLimitWarnings);
  // C-P1-2: женщина + PED-контекст — только наблюдение врача/анализы, без схем.
  if (input.sex === 'female' && hasRawPeds) {
    warnings.push('Женщина + PED-контекст: только наблюдение врача и контроль анализов, схемы/дозы не назначаются');
  }
  // C-P1-2: минорный гейт — PED-контекст недоступен <18 (сырые вещества/дозы,
  // даже если фаза pct/off подавляет надбавку объёма).
  if (typeof input.age === 'number' && Number.isFinite(input.age) && input.age < 18 && hasRawPeds) {
    if (!errors.includes(MINOR_PED_ERROR)) errors.push(MINOR_PED_ERROR);
  }
  if (styleVariantRejected) {
    warnings.push(
      `Вариант стиля ${styleVariantInfo?.label || String(input.styleVariant)} не относится к дисциплине ${CB_RU_DISC[discipline] || discipline} — проигнорирован`,
    );
  }

  // C-P2-1: тип делода — сеты/RIR/вес на делод-неделях (не после боя и не тапер).
  if (input.deloadType && input.deloadType !== 'standard') {
    const dRule = deloadTypeRules(input.deloadType);
    let appliedDeloadWeeks = 0;
    for (const wk of weeksData) {
      if (!wk.deload || wk.postFight || wk.taper) continue;
      appliedDeloadWeeks++;
      const before = wk.totalSets || 0;
      const target = Math.round(before * dRule.setsMult);
      const res = trimWeekToSets(wk, target);
      if (res.shortfall > 0) {
        warnings.push(
          `Нед ${wk.week}: делод-тип ${input.deloadType} срезал ${before}→${res.achieved} сетов (цель ${target}, минимум структуры)`,
        );
      }
      if (dRule.rirFloor != null) {
        for (const sess of wk.sessions) {
          for (const ex of sess.exercises) {
            const nextRir = Math.min(5, Math.max(Number(ex.rir) || 0, dRule.rirFloor));
            ex.rir = nextRir;
            ex.workSets = (ex.workSets || []).map((ws) => ({ ...ws, rir: nextRir }));
          }
        }
      }
      if (dRule.weightMult !== 1) {
        const roundHalf = (v: number) => Math.round(v / 0.5) * 0.5;
        for (const sess of wk.sessions) {
          for (const ex of sess.exercises) {
            if (!(Number(ex.weight) > 0)) continue;
            const nw = Math.max(0.5, roundHalf(Number(ex.weight) * dRule.weightMult));
            if (!Number.isFinite(nw)) continue;
            ex.weight = nw;
            ex.workSets = (ex.workSets || []).map((ws) => ({ ...ws, weight: nw }));
            if (Array.isArray(ex.warmupSets) && ex.warmupSets.length) {
              ex.warmupSets = ex.warmupSets.map((ws) => ({
                ...ws,
                weight: Number(ws.weight) > 0 ? Math.max(0.5, roundHalf(Number(ws.weight) * dRule.weightMult)) : 0,
              }));
            }
          }
        }
      }
      recomputeWeekAggregates(wk);
      for (const sess of wk.sessions) recomputeSessionDuration(sess);
    }
    if (appliedDeloadWeeks > 0) {
      rationale.push(
        `Делод-тип ${input.deloadType}: сеты ×${dRule.setsMult}${dRule.rirFloor != null ? `, RIR ≥${dRule.rirFloor}` : ''}, вес ×${dRule.weightMult} — ${dRule.note}`,
      );
    }
  }

  // C-P1-4: единый расчёт недельного бюджета с рампой/волной/отелем — один канон
  // для trim-цикла и предупреждений о недоборе (иначе warning сравнивал бы с базой).
  const scaledWeekBudgetFor = (wk: CombatWeek): { weekBudget: number; scaled: boolean } => {
    const weekScale =
      wk.inSeason || wk.postFight
        ? 1
        : weekVolumeScale(wk.week, weeks, wk.phase, !!wk.deload, !!wk.taper, input.volumeRamp, input.volumeWave);
    let weekBudget = effectiveWeekBudget(weeklyBudget, weekScale);
    let scaled = weekScale !== 1;
    // Явный список недель поездки: ×0.9 только для перечисленных недель (база без глобального ×0.9).
    if (hasTravelList && travelWeekSet.has(wk.week)) {
      weekBudget = Math.round(weekBudget * travelVolumeMult('hotel'));
      scaled = true;
    }
    return { weekBudget, scaled };
  };

  for (const wk of weeksData) {
    // G11: неделя в сезоне — объём ≤40% недельного бюджета. Срез идёт ДО
    // бюджет-трима, иначе enforcement/его warning спорили бы с целью сезона.
    if (wk.inSeason) {
      const target = Math.round(weeklyBudget * IN_SEASON_SET_SHARE);
      const before = wk.totalSets || 0;
      const res = trimWeekToSets(wk, target);
      if (res.shortfall > 0) {
        warnings.push(
          `Нед ${wk.week}: режим в сезоне срезал ${before}→${res.achieved} сетов (цель ${target}, минимум структуры)`,
        );
      }
    }
    const condForWk =
      effectiveCondMode !== 'off'
        ? conditioningSessionsForWeek(wk.week, wk.phase as any, goal, outsideSessions, effectiveCondMode)
        : [];
    const condCost = conditioningSetCost(condForWk as any);
    // C-P1-4: недельный бюджет масштабируется рампой/волной (делод/тапер/сезон — 1);
    // недели поездки (при глобальном travelMode!=='hotel') дополнительно ×0.9.
    const { weekBudget } = scaledWeekBudgetFor(wk);
    const effectiveBudget = effectiveWeeklySetBudget(weekBudget, condCost);
    let total = wk.totalSets || 0;
    if (total > effectiveBudget) {
      // собираем все упражнения недели, сортируем: accessory first, затем по убыванию sets
      const allEx: Array<{ sess: CombatSession; ex: CombatExercise }> = [];
      for (const sess of wk.sessions) for (const ex of sess.exercises) allEx.push({ sess, ex });
      allEx.sort((a, b) => {
        if (a.ex.role !== b.ex.role) return a.ex.role === 'accessory' ? -1 : 1;
        return b.ex.sets - a.ex.sets;
      });
      let idx = 0;
      while (total > effectiveBudget && idx < allEx.length * MAX_TRIM_PASSES_PER_EX) {
        const cur = allEx[idx % allEx.length];
        if (cur.ex.sets > MIN_SETS_PER_EXERCISE) {
          cur.ex.sets -= 1;
          cur.ex.workSets = cur.ex.workSets.slice(0, cur.ex.sets);
          if (cur.ex.workSets.length < cur.ex.sets) {
            while (cur.ex.workSets.length < cur.ex.sets)
              cur.ex.workSets.push({ reps: 5, rir: 2, weight: cur.ex.weight } as any);
          }
          total -= 1;
          wk.totalSets = total;
        }
        idx++;
        // защита от бесконечности
        if (idx > MAX_TRIM_ITERATIONS) break;
      }
      // пересчёт тоннажа/длительностей после обрезки
      recomputeWeekAggregates(wk);
      for (const sess of wk.sessions) recomputeSessionDuration(sess);
    }
  }

  // PRO-6: честная сводка ударной нагрузки по ФАКТУ плана (после бюджетного
  // трима). Без порогов и гейтов — валидированной кумулятивной метрики для
  // единоборств нет (инструментальные капы мерят peak acceleration, не план).
  // PRO-7: plyoSets — только прыжковое плио (группа plyo, 3 id), а jumpSets —
  // ВСЕ высокоударные сеты (HIGH_IMPACT_IDS: прыжки + med_ball_slam): слэм
  // запрещён lowImpactMode и обязан учитываться в «ударных сетах».
  const impactPerWeek = weeksData.map((wk) =>
    wk.sessions.reduce(
      (a, sess) => a + sess.exercises.filter((e) => inCombatGroup(e.id, 'plyo')).reduce((x, e) => x + e.sets, 0),
      0,
    ),
  );
  const impactIds = new Set<string>(HIGH_IMPACT_IDS);
  const impactLoad = {
    plyoSets: impactPerWeek.reduce((a, b) => a + b, 0),
    jumpSets: weeksData.reduce(
      (a, wk) =>
        a +
        wk.sessions.reduce(
          (x, sess) => x + sess.exercises.filter((e) => impactIds.has(e.id)).reduce((y, e) => y + e.sets, 0),
          0,
        ),
      0,
    ),
    hardSparSessions: input.sparringLoad?.hardSparSessions || 0,
    perWeek: impactPerWeek,
  };

  // Тапер РЕАЛЬНО срезает объём до своей же кривой (Bosquet −41…−60%), а не только
  // помечает неделю флагом: 4-дневный сплит упирался в пол 2 сета/упражнение, и
  // бой-неделя выходила 71% пика при обещанных 45–55% — гейт ниже блокировал план.
  // Трим идёт ДО гейтов, чтобы предупреждения о бюджете/объёме видели факт.
  let taperPeak = 0;
  if (
    taperCfg &&
    taperCfg.fightDate &&
    validateTaperConfig(input.fightDate, input.startDate ?? null, input.taperWeeks).length === 0
  ) {
    const fw = fightWeekIndex(taperCfg.fightDate, taperCfg.startDate, weeks);
    // пик — тот же критерий, что у гейта: недели до предтапера, без делода/тапера
    taperPeak = taperPeakSets(weeksData, fw);
    if (taperPeak > 0) {
      for (const wk of weeksData) {
        if (!wk.taper) continue;
        const sc = taperSplitForWeek(wk.week, weeks, taperCfg, !!wk.deload).sc;
        if (!(sc > 0) || sc >= 1) continue;
        const target = Math.round(taperPeak * sc);
        const before = wk.totalSets || 0;
        const res = trimWeekToSets(wk, target);
        // Дошли до цели — тихо; не смогли (защищённые стимулы/пол структуры) — честный
        // warning, но НЕ error: план остаётся рабочим, а гейт ниже скажет своё.
        if (res.shortfall > 0) {
          warnings.push(
            `Нед ${wk.week}: тапер срезал ${before}→${res.achieved} сетов (цель ${target}, минимум структуры)`,
          );
        }
      }
      const fact = taperFactLine(weeksData, fw, taperPeak);
      if (fact) rationale.push(fact);
    }
  }
  // G11: переходная неделя после боя — делод, объём ≤40% тапер-пика, вес без
  // снижения. Цель считается от пика (taperPeakSets), а не от соседней недели.
  if (postFightWeek != null) {
    const pf = weeksData.find((w) => w.week === postFightWeek);
    if (pf && taperPeak > 0) {
      const target = Math.round(taperPeak * POST_FIGHT_SET_SHARE);
      const res = trimWeekToSets(pf, target);
      const pct = Math.round(((res.achieved || 0) / taperPeak) * 100);
      if (res.shortfall > 0) {
        warnings.push(
          `Нед ${pf.week}: после боя срезал до ${res.achieved} сетов (цель ${target} = 40% пика ${taperPeak}, минимум структуры)`,
        );
      }
      rationale.push(
        `После боя (нед ${pf.week}): переходная неделя — объём ${res.achieved} сетов = ${pct}% тапер-пика ${taperPeak} (цель ${target} сетов), вес без снижения (прогрессия цикла не начисляется)`,
      );
    } else if (pf && taperPeak <= 0) {
      // Пик не измерим (бой в 1–2-й неделе плана): объём не нормируем и не врём про %.
      rationale.push(
        `После боя (нед ${pf.week}): переходная неделя — тапер-пик не измерим (нет рабочих недель до тапера), объём не нормируем`,
      );
    }
  } else if (taperCfg?.fightDate && validateTaperConfig(input.fightDate, input.startDate ?? null).length === 0) {
    // Бой заканчивает план — недели после боя нет, и выдумывать её нельзя.
    rationale.push(
      'После боя: в плане нет недели после боя — нужен отдельный переходный блок (объём ↓, лёгкие сессии)',
    );
  }
  // G11: факт по неделям «в сезоне» — число сессий, доля бюджета, вес и RIR.
  if (inSeasonMode) {
    const seasonLine = combatInSeasonRationaleLine(weeksData, weeklyBudget);
    if (seasonLine) rationale.push(seasonLine);
  }
  // P1: финальные агрегаты и длительности — ВСЕГДА и ПОСЛЕ всех мутаций
  // (DUP/интенсивы/бюджет-трим/тапер-трим). Раньше totalTonnage считался до DUP
  // и пересчитывался только в ветке бюджет-трима, а durationMin не пересчитывался
  // вообще — печать/ICS/UI показывали числа, не связанные с фактическими сетами.
  for (const wk of weeksData) {
    for (const sess of wk.sessions) recomputeSessionDuration(sess);
    recomputeWeekAggregates(wk);
  }
  // P1-гейт: мусорные даты боя — error, а не молчаливый totalWeeks
  if (input.fightDate) {
    for (const e of validateTaperConfig(input.fightDate, input.startDate ?? null, input.taperWeeks)) errors.push(e);
  }
  if (outsideMetrics && outsideMetrics.weeklyLoad > 1500 && pattern.sessionsPerRotation >= 4) {
    warnings.push(
      `Высокая внезальная ${outsideMetrics.weeklyLoad} + ${pattern.sessionsPerRotation}× зал — перегруз. Рекомендуем 2-3× зал.`,
    );
    // P1-гейт: перегруз с 4× залом — блокирующий (а не только warning)
    errors.push(
      `Перегруз: внезальная ${outsideMetrics.weeklyLoad} + ${pattern.sessionsPerRotation}× зал — снизьте зал до 2–3× или внезальную`,
    );
  }
  // PRO-4 review: с протоколом весогонки объём реально режет weightCutVolumeMultiplier —
  // утверждение «объём не снижен» было бы ложью.
  if (input.weightCutKg && input.weightCutKg > 3 && goal !== 'weight_cut' && !wcProtocol) {
    warnings.push(`Весогонка ${input.weightCutKg} кг без режима weight_cut — объём не снижен должным образом.`);
  }
  // P1-гейт: сгонка >5% массы без weight_cut-режима — блок (ISSN).
  // PRO-3: порог берём из единого канона combat-science (CUT_WARN_PCT), а не
  // инлайновым литералом — комментарий канона обещал «единый источник», но ни
  // один движок его не читал, и правка порога молча не действовала бы.
  if (input.weightCutKg && input.bodyweight && input.bodyweight > 30 && goal !== 'weight_cut') {
    const pct = input.weightCutKg / input.bodyweight;
    if (pct > CUT_WARN_PCT)
      errors.push(
        `Сгонка ${(pct * 100).toFixed(1)}% массы без режима weight_cut — включите weight_cut или уменьшите до ≤${Math.round(CUT_WARN_PCT * 100)}%`,
      );
  }
  // P1-гейт: same-day взвешивание + сгонка >5% — блок (нет времени на регидратацию, GSSI/ISSN)
  if (wcProtocol?.weighInType === 'same_day_2h' && input.weightCutKg && input.bodyweight && input.bodyweight > 30) {
    const pct = input.weightCutKg / input.bodyweight;
    if (pct > CUT_WARN_PCT)
      errors.push(
        `Same-day взвешивание (1–2ч) + сгонка ${(pct * 100).toFixed(1)}% >${Math.round(CUT_WARN_PCT * 100)}% — нет времени на регидратацию, режьте до ≤${Math.round(CUT_WARN_PCT * 100)}%`,
      );
  }
  // P1-гейт: шея ниже MEV при жёстких спаррингах — блок (Collins: шея = защита)
  {
    const hardSpar = (input.sparringLoad as any)?.hardSparSessions || 0;
    if (hardSpar > 0) {
      const lmNeck = (COMBAT_LANDMARKS as any)[level]?.neck;
      const mev = lmNeck?.mev ?? 6;
      // G11-review: недели в сезоне/после боя не блокируем (объём снижен намеренно),
      // но и не пропускаем молча: дефицит шеи при hard spar — это риск, о нём
      // говорим warning'ом с фактическим числом сетов.
      const lowNeckLowWeeks: Array<{ week: number; neckSets: number; kind: string }> = [];
      const badWeek = weeksData.find((wk) => {
        if (wk.deload || wk.taper) return false;
        const neckSets = wk.sessions.reduce(
          (s, sess) => s + sess.exercises.filter((e) => e.id.includes('neck')).reduce((a, e) => a + e.sets, 0),
          0,
        );
        if (neckSets >= mev) return false;
        if (wk.inSeason || wk.postFight) {
          lowNeckLowWeeks.push({
            week: wk.week,
            neckSets,
            kind: wk.inSeason ? 'режим в сезоне' : 'переходная неделя после боя',
          });
          return false;
        }
        return true;
      });
      if (badWeek)
        errors.push(
          `Hard spar ${hardSpar}×/нед при шее ниже MEV ${mev} (нед ${badWeek.week}) — добавьте шею или уберите hard spar`,
        );
      // Одна честная строка (как и error выше), а не warning на каждую неделю сезона.
      const lowNeck = lowNeckLowWeeks[0];
      if (lowNeck)
        warnings.push(
          `Нед ${lowNeck.week}: ${lowNeck.kind} — шея ${lowNeck.neckSets} < MEV ${mev} при hard spar ${hardSpar}×/нед: объём снижен намеренно, но защиту шеи доберите или уберите hard spar`,
        );
    }
  }
  // P1-гейт: HIIT-нагрузка ≥4×/нед (lactic/aerobic-high + hard spar) — разнос ≥36ч невозможен (Ruddock)
  {
    const hardSpar = (input.sparringLoad as any)?.hardSparSessions || 0;
    let maxHiit = hardSpar;
    if (effectiveCondMode !== 'off') {
      for (const wk of weeksData) {
        const cond = conditioningSessionsForWeek(
          wk.week,
          wk.phase as any,
          goal,
          outsideSessions,
          effectiveCondMode,
        ).filter((c) => c.modality === 'lactic' || (c.modality === 'alactic' && (c.rpe || 0) >= 8)).length;
        if (hardSpar + cond > maxHiit) maxHiit = hardSpar + cond;
      }
    }
    if (maxHiit >= 4)
      errors.push(
        `HIIT-нагрузка ${maxHiit}×/нед (hard spar + lactic/alactic) — разнос ≥36ч невозможен, снизьте до ≤3×`,
      );
  }
  // P1: hard spar в fight week — запрет (дни 9–5 только technical 50%); при тапере 2нед — warning про последний hard spar.
  // Гейт потребляет taperSplitForWeek().sparringHard: 0 во всех тапер-неделях = некуда деть hard (tw1) → error;
  // есть неделя 0.5 (tw2, дни 14–10) → warning. Без taperCfg сплит нейтрален (1) — гейт молчит.
  if (taperCfg && (input.sparringLoad as any)?.hardSparSessions > 0) {
    const splits = weeksData.map((wk) => taperSplitForWeek(wk.week, weeks, taperCfg, !!wk.deload).sparringHard);
    const hasZero = splits.some((s) => s === 0);
    const hasHalf = splits.some((s) => s === 0.5);
    if (hasZero && !hasHalf)
      errors.push('Hard spar в fight week (тапер 1нед) запрещён — только technical 50%, дриллинг полным объёмом');
    else if (hasZero && hasHalf)
      warnings.push('Последний hard spar — за 10–14 дней до боя (дни 14–10), дальше только technical 50%');
  }
  // проверка шеи: группа neck или id содержит neck
  const hasNeck = weeksData.some((w) =>
    w.sessions.some((s) => s.exercises.some((e) => e.group === 'neck' || e.id.includes('neck'))),
  );
  if (!hasNeck) warnings.push('Шея не покрыта ни в одной сессии — добавьте neck_harness.');
  // бюджет warning с учётом кондиции
  for (const wk of weeksData) {
    // G11: в сезоне и после боя объём снижен намеренно (≤40% бюджета/пика) —
    // бюджетный warning тут не совет, а шум.
    if (wk.inSeason || wk.postFight) continue;
    const condForWk =
      effectiveCondMode !== 'off'
        ? conditioningSessionsForWeek(wk.week, wk.phase as any, goal, outsideSessions, effectiveCondMode)
        : [];
    const condCost = conditioningSetCost(condForWk as any);
    const { weekBudget, scaled } = scaledWeekBudgetFor(wk);
    const effectiveBudget = effectiveWeeklySetBudget(weekBudget, condCost);
    if ((wk.totalSets || 0) > effectiveBudget) {
      warnings.push(
        `Нед ${wk.week}: ${wk.totalSets} сетов > бюджета ${effectiveBudget} (цель недели ${effectiveBudget}; зал ${weeklyBudget}${scaled ? ' × масштаб недели' : ''} - кондиц ${condCost}).`,
      );
      break;
    }
  }

  // P1-гейт: fight-week объём >65% пика при дате боя — блок (Bosquet: −41…−60%, интенсивность та же)
  if (
    taperCfg &&
    taperCfg.fightDate &&
    // PRO-4: при невалидной дате боя тапер не строится (и не тримится) — гейт
    // «тапер недостаточен» тогда врёт про причину; дата уже названа ошибкой выше.
    validateTaperConfig(input.fightDate, input.startDate ?? null, input.taperWeeks).length === 0
  ) {
    const fw = fightWeekIndex(taperCfg.fightDate, taperCfg.startDate, weeks);
    const fwData = weeksData.find((w) => w.week === fw);
    if (fwData && !fwData.deload) {
      const peak = Math.max(
        0,
        ...weeksData.filter((w) => w.week < fw - 1 && !w.deload && !w.taper).map((w) => w.totalSets || 0),
      );
      const fwSets = fwData.totalSets || 0;
      if (peak > 0 && fwSets > peak * 0.65) {
        errors.push(
          `Fight week (нед ${fw}): ${fwSets} сетов >65% пика ${peak} — трим тапера не смог (минимум структуры: база ≥2 сета, шея/хват/core держат последний стимул), срежьте объём вручную (Bosquet −41…−60%)`,
        );
      }
    }
  }

  // P3: teen-гейт + concussion-протокол + спарринг-гейты (мед-блок)
  {
    const hardSpar = (input.sparringLoad as any)?.hardSparSessions || 0;
    const teen = teenCombatGates(input.age);
    const manip = hasWeightManipulation(wcProtocol);
    if (teen.isTeen) {
      if (hardSpar > 0) errors.push('Подросток 14–15: hard spar запрещён — только technical/дриллинг');
      if (manip)
        errors.push('Подросток 14–15: весогонка-манипуляции запрещены (вода-load / Na-срез / угле-слив / сауна)');
      if (input.weightCutKg && input.weightCutKg > 0 && !manip)
        warnings.push(
          'Подросток: любая сгонка — только gradual под врачом, без RWL (Frontiers 2025: RWL запрещён <18)',
        );
    }
    const conc = concussionProtocol(input.concussionHistory);
    // P1-27: RTP-гейт — начатый и не завершённый протокол возврата блокирует hard spar
    if (input.rtpIncomplete) {
      if (hardSpar > 0) errors.push('RTP не завершён — hard spar запрещён до прохождения всех ступеней возврата');
      warnings.push(
        'RTP не завершён: интенсивность ограничена RIR≥3, hard spar снят (покой→аэробка→тех→контакт→полный)',
      );
    }
    if (conc.stage === 'blocked') {
      errors.push(
        `Сотрясения ×${Math.round(input.concussionHistory || 0)} за 12 мес — сборка заблокирована до врача (return-протокол: покой → аэробка → тех-работа → спарринг)`,
      );
    } else if (conc.stage === 'limited' && hardSpar > conc.maxHardSpar) {
      errors.push(
        `1 сотрясение за 12 мес: hard spar ${hardSpar}× > лимита ${conc.maxHardSpar}× — снизьте до technical`,
      );
    }
    // flex/ext-баланс шеи: cutoff из ЕДИНОГО канона combat-safety
    // (NECK_FLEX_EXT_CUTOFF, Kelshaw 2024) — литерал 0.74 был третьей копией
    // числа и расходился бы с ConcussionProtocol.
    if (
      typeof input.neckFlexExtRatio === 'number' &&
      Number.isFinite(input.neckFlexExtRatio) &&
      input.neckFlexExtRatio > 0
    ) {
      if (input.neckFlexExtRatio > NECK_FLEX_EXT_CUTOFF) {
        if (hardSpar > 0)
          errors.push(
            `Шея flex/ext ${input.neckFlexExtRatio.toFixed(2)} >${NECK_FLEX_EXT_CUTOFF} (риск ×3) при hard spar — сначала экстензия`,
          );
        else
          warnings.push(
            `Шея flex/ext ${input.neckFlexExtRatio.toFixed(2)} >${NECK_FLEX_EXT_CUTOFF} — добейте экстензию (cutoff подростков регби)`,
          );
      }
    }
    // измеренная экстензия vs cutoff 3.71 N/кг
    const cutoff = neckExtensionCutoffKg(input.bodyweight);
    if (
      cutoff != null &&
      typeof input.neckExtensionKg === 'number' &&
      input.neckExtensionKg > 0 &&
      input.neckExtensionKg < cutoff
    ) {
      if (hardSpar > 0)
        errors.push(
          `Экстензия шеи ${input.neckExtensionKg}кг < cutoff ${cutoff}кг (3.71 N/кг) при hard spar — сначала сила шеи`,
        );
      else
        warnings.push(
          `Экстензия шеи ${input.neckExtensionKg}кг < cutoff ${cutoff}кг — приоритет экстензии (Collins −5%/0.45кг)`,
        );
    }
    // спарринг-гейты к делоду/ACWR/HRV/шее/травме (fight-week покрыт P1 taper-split гейтом: tw1 error / tw2 warning)
    const lmNeck = (COMBAT_LANDMARKS as any)[level]?.neck;
    const mevNeck = lmNeck?.mev ?? 6;
    const neckBelowMev = weeksData.some((wk) => {
      // G11: в сезоне и после боя неделя намеренно лёгкая — MEV-недобор не дефект.
      if (wk.deload || wk.taper || wk.inSeason || wk.postFight) return false;
      const ns = wk.sessions.reduce(
        (s, sess) => s + sess.exercises.filter((e) => e.id.includes('neck')).reduce((a, e) => a + e.sets, 0),
        0,
      );
      return ns < mevNeck;
    });
    const hasExclude = Array.isArray(input.injuries) && input.injuries.some(isExcludeInjuryCB);
    const hasDeloadWeek = weeksData.some((w) => w.deload);
    // P1-1: делод-недели СНИМАЮТ hard spar по дизайну (taper-split), а не блокируют
    // весь план — раньше любой план ≥5 нед с делодом был «ошибкой» на hard spar
    if (hardSpar > 0 && hasDeloadWeek)
      warnings.push('Hard spar не ставится в делод-недели — там только technical/дриллинг (авто)');
    for (const e of sparringSafetyErrors(hardSpar, {
      isFightWeek: false, // fight-week покрыт отдельным taper-гейтом ниже (taper-split)
      isDeloadWeek: false, // см. P1-1: делод снимает sparring, а не блокирует
      isTaperWeek: false,
      acwrZone: input.acwr?.zone ?? null,
      hrvGrade: (input as any).hrvGrade ?? null,
      neckBelowMev,
      hasExcludeInjury: hasExclude,
    }))
      errors.push(e);
  }

  // P4: весовые категории + ISSN-чеклист весогонки (поверх P1-гейтов, без дублей)
  {
    const bw = input.bodyweight;
    const cut = input.weightCutKg || 0;
    const limit = (input as any).weightClassLimitKg;
    if (typeof limit === 'number' && Number.isFinite(limit) && limit > 30 && bw && bw > 30 && cut > 0) {
      const d = weightToClassBoundary(bw, cut, limit);
      if (d != null && d < 0)
        errors.push(
          `Сгонка ${cut} кг не доводит до лимита ${limit} кг (не хватает ${Math.abs(d)} кг) — увеличьте сгонку или смените категорию`,
        );
      // ISSN: вне кэмпа держать +12–15% к лимиту максимум
      if (bw > limit * 1.15)
        warnings.push(
          `Вес ${bw} кг — +${Math.round((bw / limit - 1) * 100)}% к лимиту ${limit} кг (ISSN: вне кэмпа держать +12–15% максимум, выше — длинная сгонка)`,
        );
      const line = weightClassLine(bw, cut, limit, (input as any).weightClass);
      if (line) rationale.push(line);
    }
    // ISSN-чеклист протокола: мед-пункты → errors, советы → warnings (дедуп с P1-гейтами)
    if (wcProtocol) {
      const wcOpts = { bodyweightKg: bw, sex: input.sex as any, planWeeks: wcWeeks };
      // PRO-4 review: severity берётся из АУДИТА, а не из подстрок текста. Раньше
      // «мед-блоком» считалось только наличие 'врач'/'подтвержд'/'короче протокола',
      // и, например, same-day >3кг (ошибка ISSN) уходило в warning — план не блокировался.
      const audit = weightCutProtocolAudit(wcProtocol, wcOpts);
      for (const e of audit.errors) if (!errors.includes(e)) errors.push(e);
      for (const w of audit.warnings) if (!warnings.includes(w)) warnings.push(w);
    }
  }

  // P5: лютеиновая пометка + same-day × отель (не совмещать)
  if ((input as any).lutealPhase && input.sex === 'female')
    warnings.push('Лютеиновая фаза: задержка воды +0.5–1 кг — вес оценивайте по среднему за 7 дней');
  // №4: слабая сторона без унилатеральных ног — предупреждение с указанием стороны
  if ((input as any).weakSide === 'left' || (input as any).weakSide === 'right') {
    const sideRu = (input as any).weakSide === 'left' ? 'левой' : 'правой';
    const uniTotal = weeksData.reduce(
      (s, wk) =>
        s +
        wk.sessions.reduce(
          (a, sess) =>
            a +
            sess.exercises
              .filter((e) =>
                ['bulgarian_split_heavy', 'single_leg_rdl_combat', 'cossack_squat', 'step_up'].includes(e.id),
              )
              .reduce((x, e) => x + e.sets, 0),
          0,
        ),
      0,
    );
    if (uniTotal === 0)
      warnings.push(
        `Асимметрия (${sideRu} слабее): нет унилатеральных ног в плане — добавьте болгарский/казачий/step-up для слабой стороны`,
      );
  }
  if (globalHotelTravel) warnings.push('Отель: только свой вес — верх ограничен, объём ×0.9 (поддержание)');
  if ((hasTravelList || globalHotelTravel) && wcProtocol?.weighInType === 'same_day_2h') {
    errors.push('Отель + same-day взвешивание — не совмещать: нет зала и нет времени на регидратацию');
  }

  // `bodyweightKg` — нормализованный алиас: потребители (скрининг LEA, карточка
  // лагеря, пороги сгона) читают именно это поле, а в CombatInput оно
  // называется `bodyweight`. Раньше алиаса не было — все падали в фолбэк.
  const snap: any = {
    ...input,
    bodyweightKg: (input as any)?.bodyweightKg ?? input?.bodyweight ?? null,
    outsideLoad: effectiveOutsideLoad,
    weightCutProtocol: wcProtocol || (input as any).weightCutProtocol || null,
    // PRO-4: тепловой блок ленты лагеря читает эти поля из снимка. 3 — «15–20′×3/нед»
    // из протокола (рекомендация ISSN), а не число фактически выполненных сессий.
    heatSessions: !!wcProtocol?.heatSessions,
    heatSessionsCount: wcProtocol?.heatSessions ? 3 : 0,
  };
  // Дневниковые кэши — вход сборки, а не часть плана: в снимке они раздувают каждую
  // сохранённую запись (квота 20 планов), а самому плану не нужны.
  delete snap.diaryTrendCB;
  delete snap.diaryLastResultIndex;
  delete snap.diaryFactProgress;
  delete snap.diaryFactBase;
  // PRO-6: false/undefined не должны менять снимок (и id) — поле живёт только
  // при включённом режиме, как и в combatPlanId.
  if (snap.lowImpactMode !== true) delete snap.lowImpactMode;
  // G14: структурный бой — только при включении; false не меняет снимок/id.
  if (snap.fightSim !== true) delete snap.fightSim;
  // G10: авто-делод живёт в снимке/id только когда реально применён; reasons —
  // текст для rationale (в id не входят). applied-маркер — вход пересборки, не план.
  delete snap.autoDeloadAppliedWeek;
  if (autoDeloadWeek == null) {
    delete snap.autoDeloadWeek;
    delete snap.autoDeloadReasons;
  } else {
    snap.autoDeloadWeek = autoDeloadWeek;
    if (autoDeloadReasons.length) snap.autoDeloadReasons = autoDeloadReasons;
    else delete snap.autoDeloadReasons;
  }
  // G11: режим «в сезоне» — поля живут в снимке (и id) только при включённом
  // режиме; off/undefined — байт-в-байт прежний снимок старых планов.
  if (snap.seasonMode !== 'in_season') {
    delete snap.seasonMode;
    delete snap.inSeasonSessions;
  } else if (snap.inSeasonSessions == null) {
    delete snap.inSeasonSessions;
  } else {
    // в снимок — то же число, что читает сборка и хэш id (кламп 1–2)
    snap.inSeasonSessions = inSeasonSessionCap;
  }
  // C-P1-5: чужой/неизвестный styleVariant игнорируется сборкой и не остаётся
  // в снимке (иначе батарея/объяснения считали бы вариант активным).
  if (input.styleVariant && !styleVariantValid) delete snap.styleVariant;
  // C-P1-6: список недель поездки — только нормализованный (1..clampWeeks);
  // пустой список = как без поля (старый id/снимок). Явный список авторитетнее
  // глобального travelMode — снимок не держит hotel-режим всего плана.
  if (travelWeeksNorm.length > 0) {
    snap.travelWeeks = travelWeeksNorm;
    delete snap.travelMode;
  } else {
    delete snap.travelWeeks;
  }
  const plan: CombatPlan = {
    id: combatPlanId({ ...snap, discipline, goal, level, weeks, patternId: pattern.id }),
    discipline,
    goal: goal as any,
    level: level as any,
    weeks,
    patternId: pattern.id,
    // PRO-4: целевая версия миграции combat-storage (там v<3 → 3), иначе снимок
    // пишется без version и версия появляется только после чтения из localStorage.
    version: 3,
    weeksData,
    outsideMetrics,
    impactLoad,
    conditioning: conditioningPlan,
    validation: { ok: errors.length === 0, warnings, errors },
    rationale,
    inputSnapshot: snap,
  } as any;
  // C-P1-1: происхождение плана — готовая программа (шаблон ищем в библиотеке циклов;
  // если не нашли — всё равно фиксируем id/режим, чтобы UI не терял источник).
  if (input.sourceTemplate?.id) {
    plan.source = {
      kind: 'ready_template',
      templateId: String(input.sourceTemplate.id),
      templateName: sourceTpl?.name,
      author: sourceTpl?.author,
      mode: input.sourceTemplate.mode,
      notes: input.sourceTemplate.notes,
    };
  }
  return plan;
}

/** FNV-1a 32-bit — стабильный между вызовами и между сессиями. */
function fnv1a(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(7, '0');
}

/**
 * Канонический вид значения для id/хэшей: примитивы — как есть; массивы — как
 * множества (примитивы сортируются, объекты — по канонической JSON-строке);
 * объекты — отсортированные пары ключ:значение. Порядок вставки не влияет.
 * Один сериализатор для combatPlanId и combatMesocycleHash.
 */
export function canonicalInputValue(v: any): any {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) {
    const items = v.map(canonicalInputValue);
    const primitive = items.every((i) => i === null || typeof i !== 'object');
    if (primitive) return [...items].sort((a, b) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0));
    return items.map((i) => JSON.stringify(i)).sort();
  }
  if (typeof v === 'object')
    return Object.keys(v)
      .sort()
      .map((k) => [k, canonicalInputValue(v[k])]);
  return v;
}

/** Травмы: порядок не значим. Ключ — location|severity|mode (+ блок-флаг exclude/type:
 *  он меняет фильтрацию упражнений и обязан различать id). */
export function canonicalInjuries(list: any): any {
  if (!Array.isArray(list) || list.length === 0) return list == null ? null : [];
  return list
    .map((it: any) =>
      typeof it === 'string'
        ? it
        : [
            it?.location ?? it?.joint ?? it?.id ?? '',
            it?.severity ?? '',
            it?.mode ?? '',
            it?.exclude === true || it?.type === 'exclude' ? '1' : '0',
            it?.type ?? '',
          ].join('|'),
    )
    .sort();
}

/**
 * PRO-7: VBT-входы в каноническом виде для combatPlanId. Билдер читает
 * `velocityLossPct` (скаляр), `velocityLossPerLift` (per-id) и `vbtHistory`
 * (EWMA по лифту) — они меняют RIR/вес, но раньше не входили в id: две
 * материально разные сборки получали один id и `saveCombatPlan` затирал историю.
 * История — отсортированные пары `exercise|date|velocity`, чтобы порядок лога
 * не менял id. `null` — входа нет (undefined/пустая история/неположительные
 * значения, которые билдер игнорирует): id планов без VBT остаётся прежним.
 */
function canonicalVbtInputs(input: any): {
  velocityLossPct: number | null;
  velocityLossPerLift: any;
  vbtHistory: any;
} | null {
  const rawLoss = input?.velocityLossPct;
  const lossPct = typeof rawLoss === 'number' && Number.isFinite(rawLoss) && rawLoss > 0 ? rawLoss : null;

  const rawPerLift = input?.velocityLossPerLift;
  const perLiftObj: Record<string, number> = {};
  if (rawPerLift && typeof rawPerLift === 'object') {
    for (const [k, v] of Object.entries(rawPerLift)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) perLiftObj[k] = v;
    }
  }
  const perLift = Object.keys(perLiftObj).length ? canonicalInputValue(perLiftObj) : null;

  const rawHist = input?.vbtHistory;
  const hist =
    Array.isArray(rawHist) && rawHist.length
      ? canonicalInputValue(rawHist.map((e: any) => `${e?.liftId ?? ''}|${e?.date ?? ''}|${e?.velocity ?? ''}`))
      : null;

  if (lossPct == null && perLift == null && hist == null) return null;
  return { velocityLossPct: lossPct, velocityLossPerLift: perLift, vbtHistory: hist };
}

/**
 * Идентификатор плана = хеш ЗНАЧИМЫХ входов (не Date.now/random).
 * Одинаковый вход → одинаковый id: планы можно диффать, дедуплицировать
 * в хранилище и в годовом плане, а rebuild с теми же параметрами идемпотентен.
 * В `savedAt` отдельно пишется факт времени сохранения.
 */
export function combatPlanId(input: any): string {
  const rawMaxSession = Number(input?.maxSessionMinutes);
  const maxSessionMinutesKey = Number.isFinite(rawMaxSession) && rawMaxSession > 0 ? rawMaxSession : null;
  const calRaw = input?.mevCalibration;
  // Только валидные группы ориентиров уровня в каноническом санированном виде
  // (кламп [0,40]); невалидная/чужая калибровка ведёт себя как отсутствие поля.
  const calEntries = validCalibrationEntries(input?.level || 'intermediate', calRaw);
  const hasCal = Object.keys(calEntries).length > 0;
  const travelKey = normalizedTravelWeeks(input?.travelWeeks, input?.weeks);
  const srcTpl = input?.sourceTemplate?.id
    ? {
        id: input.sourceTemplate.id,
        mode: input.sourceTemplate.mode ?? null,
        notes: input.sourceTemplate.notes ?? null,
      }
    : null;
  const stable = {
    discipline: input?.discipline,
    goal: input?.goal,
    level: input?.level,
    // PRO-4 review: в id — КЛАМПЛЕННЫЕ значения (билдер всё равно клампит вход),
    // иначе 5 и 4 дней в неделю давали разные id при одинаковом плане
    weeks: clampWeeks(input?.weeks),
    daysPerWeek: clampDays(input?.daysPerWeek),
    patternId: input?.patternId,
    periodizationModel: input?.periodizationModel,
    methodology: input?.methodology,
    dupMode: input?.dupMode,
    intensityTech: input?.intensityTech,
    conditioningMode: input?.conditioningMode,
    fightDate: input?.fightDate || null,
    startDate: input?.startDate || null,
    weightClassLimitKg: input?.weightClassLimitKg ?? null,
    weightClassRuleset: input?.weightClassRuleset || null,
    weightCutKg: input?.weightCutKg ?? null,
    // было `bodybodyKg` — поле не существует, поэтому вес тела НЕ попадал в
    // снимок, а значит и в детерминированный id плана: два плана с разным весом
    // получали один id. Исправлено (combat-science: 5%/8% пороги сгона).
    bodyweightKg: input?.bodyweightKg ?? input?.bodyweight ?? null,
    sex: input?.sex,
    age: input?.age,
    fightStyle: input?.fightStyle || null,
    // P1-23: workMaxByExercise входил в план, но не в id — разные точные веса
    // получали один id и затирали друг друга в истории
    // PRO-4: объекты в стабильной форме — порядок ключей не должен менять id
    workMax: canonicalInputValue(input?.workMax || null),
    workMaxByExercise: canonicalInputValue(input?.workMaxByExercise || null),
    equipment: canonicalInputValue(input?.equipment || null),
    // PRO-4: материально разные сборки больше не делят id (saveCombatPlan затирал
    // историю по id): внешняя/спарринг-нагрузка, ACWR, HRV, травмы, опции протокола
    // весогонки (вода/Na/угли/сауна/ORS/клетчатка/шаги), PED-дозы, длительность боя.
    outsideLoad: canonicalInputValue(input?.outsideLoad || null),
    sparringLoad: canonicalInputValue(input?.sparringLoad || null),
    acwr: canonicalInputValue(input?.acwr || null),
    hrvMs: input?.hrvMs ?? null,
    hrvGrade: input?.hrvGrade ?? null,
    injuries: canonicalInjuries(input?.injuries),
    // только значимые опции протокола: свободный текст notes не должен менять id
    weightCutProtocol: canonicalInputValue(
      input?.weightCutProtocol
        ? {
            targetLossKg: input.weightCutProtocol.targetLossKg,
            weeksOut: input.weightCutProtocol.weeksOut,
            startWeightKg: input.weightCutProtocol.startWeightKg ?? null,
            waterMode: input.weightCutProtocol.waterMode,
            sodiumMode: input.weightCutProtocol.sodiumMode,
            carbMode: input.weightCutProtocol.carbMode,
            heatSessions: !!input.weightCutProtocol.heatSessions,
            weighInType: input.weightCutProtocol.weighInType ?? null,
            fiberGPerDay: input.weightCutProtocol.fiberGPerDay ?? null,
            orsSodiumMmolPerDl: input.weightCutProtocol.orsSodiumMmolPerDl ?? null,
            confirmedManipulation: !!input.weightCutProtocol.confirmedManipulation,
            dailyStepsTarget: input.weightCutProtocol.dailyStepsTarget ?? null,
          }
        : null,
    ),
    peds: canonicalInputValue(input?.peds || null),
    pedDoses: canonicalInputValue(input?.pedDoses || null),
    fightMinutes: input?.fightMinutes ?? null,
    // PRO-4 review: остальные значимые входы, которые раньше молча терялись и
    // давали ОДИН id двум материально разным сборкам (история затиралась)
    taperWeeks: input?.taperWeeks ?? null,
    favoriteExercises: canonicalInputValue(input?.favoriteExercises || null),
    excludedExercises: canonicalInputValue(input?.excludedExercises || null),
    avoidAxialLoad: input?.avoidAxialLoad ?? null,
    // PRO-6: ключ добавляется только при включённом режиме — id планов без него
    // (undefined/false) остаётся прежним.
    ...(input?.lowImpactMode === true ? { lowImpactMode: true } : {}),
    // G14: структурный блок боя — ключ только при включении, id старых планов
    // не меняется.
    ...(input?.fightSim === true ? { fightSim: true } : {}),
    // G8: инвентарь меняет шаг веса — в id только когда задан (старые планы
    // без инвентаря сохраняют прежний id).
    ...(input?.equipmentInventory ? { equipmentInventory: canonicalInputValue(input.equipmentInventory) } : {}),
    // G11: режим «в сезоне» — ключи только при явно включённом режиме, поэтому
    // id старых планов (без сезона) не меняется. inSeasonSessions — только если
    // задан; дефолт 2 и явная 2 дают разные id, как и прочие optional-входы.
    ...(input?.seasonMode === 'in_season' ? { seasonMode: 'in_season' } : {}),
    ...(input?.seasonMode === 'in_season' && input?.inSeasonSessions != null
      ? { inSeasonSessions: clampInSeasonSessions(input.inSeasonSessions) }
      : {}),
    mobilityRestrictions: canonicalInputValue(input?.mobilityRestrictions || null),
    // Явный список недель поездки авторитетнее глобального переключателя.
    travelMode: travelKey.length > 0 ? null : input?.travelMode || null,
    cyclePhase: input?.cyclePhase || null,
    courseIntensity: input?.courseIntensity || null,
    sleepHours: input?.sleepHours ?? null,
    stressLevel: input?.stressLevel ?? null,
    labMrvMultiplier: input?.labMrvMultiplier ?? null,
    calorieSurplus: input?.calorieSurplus ?? null,
    proteinPerKg: input?.proteinPerKg ?? null,
    bodyFat: input?.bodyFat ?? null,
    leanMass: input?.leanMass ?? null,
    // дополнительные материально значимые входы: меняют RIR/шею/гейты плана
    lutealPhase: input?.lutealPhase ?? null,
    weakSide: input?.weakSide || null,
    neckLevelOverride: input?.neckLevelOverride ?? null,
    rtpIncomplete: input?.rtpIncomplete ?? null,
    concussionHistory: input?.concussionHistory ?? null,
    neckExtensionKg: input?.neckExtensionKg ?? null,
    neckFlexExtRatio: input?.neckFlexExtRatio ?? null,
    weightClass: input?.weightClass || null,
    // PRO-7: VBT-входы (скаляр, per-lift, история) — см. canonicalVbtInputs.
    ...(canonicalVbtInputs(input) ?? {}),
    // G2/G10: новые опции входят в id только при явном значении — старые планы
    // (без тестовой недели/авто-делода) сохраняют прежний id байт-в-байт.
    ...(Number(input?.testWeekEvery) > 0 ? { testWeekEvery: Number(input.testWeekEvery) } : {}),
    ...(Number(input?.testWeekOffset) > 0 ? { testWeekOffset: Number(input.testWeekOffset) } : {}),
    ...(Number(input?.autoDeloadWeek) > 0 ? { autoDeloadWeek: Number(input.autoDeloadWeek) } : {}),
    // C-P1/P2: новые опциональные входы — ключи только при явном не-дефолтном
    // значении; старые планы без них сохраняют id байт-в-байт.
    // C-P1-5: вариант стиля входит в id только если относится к дисциплине —
    // чужой/неизвестный игнорируется сборкой и не плодит новый id.
    ...(input?.styleVariant && getCombatStyleVariant(input.styleVariant)?.parent === input?.discipline
      ? { styleVariant: input.styleVariant }
      : {}),
    ...(input?.volumeGoal ? { volumeGoal: input.volumeGoal } : {}),
    ...(input?.volumeRamp && input.volumeRamp !== 'off' ? { volumeRamp: input.volumeRamp } : {}),
    ...(input?.volumeWave && input.volumeWave !== 'off' ? { volumeWave: input.volumeWave } : {}),
    ...(maxSessionMinutesKey != null ? { maxSessionMinutes: maxSessionMinutesKey } : {}),
    ...(input?.progressionStrategy && input.progressionStrategy !== 'standard'
      ? { progressionStrategy: input.progressionStrategy }
      : {}),
    ...(input?.deloadType && input.deloadType !== 'standard' ? { deloadType: input.deloadType } : {}),
    ...(input?.pedPhase && input.pedPhase !== 'on' ? { pedPhase: input.pedPhase } : {}),
    ...(srcTpl ? { sourceTemplate: canonicalInputValue(srcTpl) } : {}),
    ...(hasCal ? { mevCalibration: canonicalInputValue(calEntries) } : {}),
    ...(travelKey.length ? { travelWeeks: travelKey } : {}),
  };
  return `cb_${fnv1a(JSON.stringify(stable))}`;
}

/** Пересчитывает валидацию по ФАКТУ плана (а не отдаёт сохранённую билдером).
 *  Нужен после любой мутации плана — иначе `validate*` пропускает испорченный план. */
export function validateCombatPlan(plan: CombatPlan): { ok: boolean; warnings: string[]; errors: string[] } {
  if (!plan) return { ok: true, warnings: [], errors: [] };
  const errors: string[] = [];
  const warnings: string[] = [];
  // C-P1-2: минорный гейт — сырой PED-контекст недоступен <18 (блок плана,
  // независимо от подавления фазы pct/off).
  {
    const snapInput = plan.inputSnapshot as CombatInput | undefined;
    const pedCtx = combatPedContext(snapInput);
    if (
      typeof snapInput?.age === 'number' &&
      Number.isFinite(snapInput.age) &&
      snapInput.age < 18 &&
      pedCtx.rawPeds.length > 0 &&
      !errors.includes(MINOR_PED_ERROR)
    ) {
      errors.push(MINOR_PED_ERROR);
    }
  }
  const weeks = plan.weeksData || [];
  if (weeks.length !== plan.weeks) errors.push(`Число недель ${weeks.length} ≠ заявлено ${plan.weeks}`);
  for (const wk of weeks) {
    for (const sess of wk.sessions || []) {
      for (const ex of sess.exercises || []) {
        if (ex.workSets && ex.workSets.length !== ex.sets)
          errors.push(`Нед ${wk.week} ${ex.name}: workSets ${ex.workSets.length} ≠ sets ${ex.sets}`);
        if (!Number.isFinite(ex.sets) || ex.sets < 1) errors.push(`Нед ${wk.week} ${ex.name}: sets=${ex.sets}`);
        if (!Number.isFinite(ex.weight) || ex.weight < 0) errors.push(`Нед ${wk.week} ${ex.name}: вес ${ex.weight}`);
        if (!Number.isFinite(ex.rir) || ex.rir < 0 || ex.rir > 5)
          errors.push(`Нед ${wk.week} ${ex.name}: RIR ${ex.rir}`);
      }
    }
    if (typeof wk.totalSets === 'number') {
      const fact = (wk.sessions || []).reduce((s, sess) => s + sess.exercises.reduce((a, e) => a + e.sets, 0), 0);
      if (fact !== wk.totalSets) errors.push(`Нед ${wk.week}: totalSets ${wk.totalSets} ≠ факт ${fact}`);
    }
  }
  // PRO-6: режим «меньше ударной нагрузки» не должен молча обходиться ручной
  // заменой через лист — список замены фильтруется admit-гейтом, а валидатор
  // называет фактически попавшие в план высокоударные id.
  if (plan.inputSnapshot?.lowImpactMode === true) {
    const used = new Set(
      weeks.flatMap((wk) => (wk.sessions || []).flatMap((sess) => (sess.exercises || []).map((e) => e.id))),
    );
    const impactIds = HIGH_IMPACT_IDS.filter((id) => used.has(id));
    if (impactIds.length)
      warnings.push(
        `Режим «меньше ударной нагрузки»: в плане есть прыжковое плио/слэм (${impactIds.join(
          ', ',
        )}) — замените упражнение`,
      );
  }
  for (const e of validateSyncCombat(plan)) warnings.push(e);
  // Сохранённые warnings/errors переносим: они рождаются входными гейтами сборки
  // (мед-блок, границы категории, делод-спарринг и т.п.) и структурно не
  // пересчитываются. Свежесть обеспечивается ре-сборкой (build) — правки
  // упражнений входные гейты не отменяют. Наборы дедуплицируются (Set ниже).
  // PRO-6: impact-warning пересчитывается по факту — старая копия из снимка не должна
  // пережить удаление высокоударного упражнения.
  const saved = (plan.validation?.warnings || []).filter((w) => !w.startsWith('Режим «меньше ударной нагрузки»:'));
  for (const w of saved) if (!warnings.includes(w)) warnings.push(w);
  const savedErr = plan.validation?.errors || [];
  for (const e of savedErr) if (!errors.includes(e)) errors.push(e);
  return { ok: errors.length === 0, warnings: [...new Set(warnings)], errors: [...new Set(errors)] };
}
