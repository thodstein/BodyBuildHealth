/**
 * arm-annual.ts — блок-билдер для годового плана (как strength-sport-annual).
 * Интегрируется в annual-training/block-builders через case 'ARM'.
 */
import type { ArmBuilderInput, ArmInjury, ArmPlan } from './arm-types';
import { ARM_MUSCLES } from './arm-types';
import { ARM_SESSION_TAG_LABEL } from './arm-day-types';
import { buildArmPlan } from './arm-builder.engine';
import { finalizeArmPlan } from './arm-finalize.engine';
import { applyArmTaperToWeeks, buildArmTaperCurve } from './arm-taper.engine';
import { getArmCycle, fitCycleToWeeks } from './arm-cycle-library.engine';
import { refreshArmPlanSnapshot } from './arm-plan-snapshot.engine';
import { suggestCycleForMacroPhase } from './arm-cycle-selector.engine';
import { ARM_PHASE_PRESETS, consentPreview } from './arm-pro5-ux.engine';
import { superSeriesYear } from './arm-calendar.engine';
import type { UserProgram, UserWeek } from '../user-program/user-program.types';
import { createBlank } from '../user-program/program-store';

/**
 * workMax для следующего ARM-блока из фактических весов последней рабочей недели
 * предыдущего (годовая автосборка, §5 P2). Явный workMax в конфиге важнее.
 * Берём только weight>0: резина/свой вес не становятся «максимумом».
 *
 * 2026-12-16 (мульти-блочный workMaxAuto, parity #10): auto-наследование
 * прогрессирует от факта прошлого блока — `progressedArmWorkMaxFromPlan`.
 * `workMaxFromArmPlan` остаётся точным контрактом для явного snapshot:
 *  - ключи из `inputSnapshot.workMax` не завышаются инференсом (weekLoadMult/
 *    синглы 0.92× уже внутри блочного веса — это не новый максимум);
 *  - инференс работает только для ключей, которых в snapshot нет.
 * Auto-прогрессия включается флагом `workMaxAuto` в `annual-training/block-builders`
 * и не ломает явный transfer-контракт (downstream с явным workMax = ровно он).
 */

/** Русские подписи фаз годового блока (в UI/заголовках не должно быть
 *  сырых токенов base/strength/peaking/transition). */
const YEAR_PHASE_RU: Record<string, string> = {
  base: 'База',
  strength: 'Сила',
  peaking: 'Пик',
  transition: 'Переход',
};
/** Фазы ARM-макро в rationale (внутренние значения: hypertrophy/strength/peaking/transition). */
const MACRO_PHASE_RU: Record<string, string> = {
  hypertrophy: 'база (гипертрофия)',
  strength: 'сила',
  peaking: 'пик',
  transition: 'переход',
};

/** Доля рабочего веса от максимума по характеру дня (как arm-builder:
 *  тяж 82%, техника 60%, памп 68%, лёгкое 65%). */
function armCharacterPct(character: unknown): number {
  const ch = String(character || '');
  return ch.includes('тяж') ? 0.82 : ch.includes('техник') ? 0.6 : ch.includes('памп') ? 0.68 : 0.65;
}

/** Инференс максимумов по фактическим весам последней рабочей недели плана
 *  (не deload/taper/peaking). Фильтры пригодности подходов общие для
 *  `workMaxFromArmPlan` и `progressedArmWorkMaxFromPlan`. Ключи канонические. */
function inferArmWorkMaxFromLastWorkingWeek(plan: ArmPlan | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  try {
    const weeks = Array.isArray(plan?.weeks) ? plan!.weeks : [];
    if (!weeks.length) return out;
    const working = weeks.filter((w) => !w.deload && !w.taper && w.phase !== 'peaking');
    const wk = working[working.length - 1] || weeks[weeks.length - 1];
    for (const sess of wk.sessions || []) {
      for (const ex of sess.exercises || []) {
        const key = canonicalArmWorkMaxKey(ex.muscle);
        // Изометрические/статические упражнения и синглы не годятся для обратного
        // расчёта максимума: pct дня/техника другие, получится завышение на 10–15%
        // (review 2026-12).
        if ((ex as any).loadMode === 'isometric' || (ex as any).isStatic) continue;
        const usable = (ex.workSets || []).filter(
          (ws) =>
            (ws.reps == null || (String(ws.reps).toUpperCase() !== 'AMRAP' && Number(ws.reps) > 1)) &&
            ws.technique !== 'stress_single' &&
            ws.technique !== 'isometric',
        );
        const top = Math.max(0, ...usable.map((ws) => Number(ws.weight) || 0));
        if (!(top > 0)) continue;
        const inferred = Math.round((top / armCharacterPct((ex as any).character)) * 2) / 2;
        out[key] = Math.max(out[key] || 0, inferred);
      }
    }
  } catch {
    /* автосборка не должна ломать блок */
  }
  return out;
}

export function workMaxFromArmPlan(plan: ArmPlan | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  try {
    // Явный максимум блока — точный: инференс по весу не знает weekLoadMult и
    // синглов (0.92×), из-за чего следующий блок получал завышенный максимум
    // (review 2026-12). Инферим только ключи, которых в снапшоте нет.
    const explicit = armWorkMaxOnly((plan?.inputSnapshot as any)?.workMax);
    // Точный ключ важнее legacy-алиаса: если профиль хранит и `wrist:70`, и
    // `wrist_flexors:60`, планировщик берёт 60 (exact wins), значит наследник
    // не должен получать 70 из алиаса (review 2026-12).
    const exactKeys = new Set<string>();
    for (const [k, v] of Object.entries(explicit)) {
      const key = canonicalArmWorkMaxKey(k);
      if (k === key) {
        out[key] = v;
        exactKeys.add(key);
      }
    }
    for (const [k, v] of Object.entries(explicit)) {
      const key = canonicalArmWorkMaxKey(k);
      if (k !== key && !exactKeys.has(key)) out[key] = v;
    }
    const inferred = inferArmWorkMaxFromLastWorkingWeek(plan);
    for (const [key, v] of Object.entries(inferred)) {
      if (Number(out[key]) > 0) continue;
      out[key] = v;
    }
  } catch {
    /* автосборка не должна ломать блок */
  }
  return out;
}

/**
 * workMax для auto-наследуемого следующего ARM-блока (мульти-блочная годовая
 * сборка): база — `workMaxFromArmPlan` (явный snapshot + инференс недостающих
 * ключей), затем прогрессия от фактических весов последней рабочей недели
 * предыдущего блока.
 *
 * Кап роста +15%/блок (`maxGrowthPct`, 15 по умолчанию) — безопасная эвристика
 * практики, а не доказанная норма: фактические веса — реальные данные атлета,
 * кап лишь не даёт одному блоку утащить максимум следующего больше чем на 15%
 * (weekLoadMult/техника/памп). Ключи ARM-мышц (канонические) без пригодных
 * рабочих весов сохраняют базу. Никогда не опускаем значение ниже базы: если
 * факт ниже базы, остаётся база (авто-делода нет). Расчёт идёт только от
 * прошлого плана и не зависит от downstream-конфига, поэтому повторная сборка
 * идемпотентна (не компаундит прогрессию дважды).
 */
export function progressedArmWorkMaxFromPlan(
  plan: ArmPlan | null | undefined,
  opts?: { maxGrowthPct?: number },
): Record<string, number> {
  const baseline = workMaxFromArmPlan(plan);
  const out: Record<string, number> = { ...baseline };
  try {
    const actuals = inferArmWorkMaxFromLastWorkingWeek(plan);
    const rawPct = opts?.maxGrowthPct;
    const growthPct = typeof rawPct === 'number' && Number.isFinite(rawPct) ? rawPct : 15;
    for (const [key, actual] of Object.entries(actuals)) {
      if (!isArmWorkMaxKey(key) || !(actual > 0)) continue;
      const base = Number(baseline[key]) || 0;
      if (base > 0) {
        // Шаг 0.5 кг — как у весов/инференса максимума.
        const cap = Math.round(base * (1 + growthPct / 100) * 2) / 2;
        // Факт ниже базы → остаётся база (не авто-делод); выше капа → кап.
        out[key] = Math.max(base, Math.min(actual, cap));
      } else {
        out[key] = actual;
      }
    }
  } catch {
    /* автосборка не должна ломать блок */
  }
  return out;
}

/** Есть ли в workMax хоть один положительный максимум (пустой объект = данных нет). */
export function hasArmWorkMaxData(workMax: Record<string, number> | null | undefined): boolean {
  if (!workMax || typeof workMax !== 'object') return false;
  return Object.values(workMax).some((v) => Number(v) > 0);
}

const ARM_WORKMAX_ALIASES = new Set(['wrist', 'grip', 'pron', 'sup', 'biceps_short']);

/** Legacy-алиас → каноническая мышца ARM (для переноса/инференса workMax). */
const ARM_WORKMAX_CANON: Record<string, string> = {
  wrist: 'wrist_flexors',
  grip: 'grip_support',
  pron: 'pronators',
  sup: 'supinators',
  biceps_short: 'biceps_long',
};

export function canonicalArmWorkMaxKey(key: string): string {
  return ARM_WORKMAX_CANON[key] || key;
}

/** Ключ workMax относится к ARM-планировщику (мышца или legacy-алиас), а не к BB. */
export function isArmWorkMaxKey(key: string): boolean {
  return ARM_MUSCLES.includes(key as any) || ARM_WORKMAX_ALIASES.has(key);
}

/**
 * Отфильтровать максимумы других направлений из профиля: BB-ключи
 * (chest/back/legs/…) не должны попадать в ARM-план, годовой перенос
 * и строку «WorkMax…» (нашёл live-прогон, 2026-12).
 */
export function armWorkMaxOnly(workMax: Record<string, number> | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(workMax || {})) {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0 && isArmWorkMaxKey(k)) out[k] = n;
  }
  return out;
}

/**
 * workMax для следующего ARM-блока годовой сборки: явный workMax профиля
 * важнее, без него — прогрессия от предыдущего собранного блока
 * (`progressedArmWorkMaxFromPlan`: база прошлого блока + фактический рост
 * последней рабочей недели, кап +15%/блок). Чистая функция: превью
 * «Собрать год» и persisted-план считают перенос одинаково.
 */
export function nextArmWorkMax(
  prevPlan: ArmPlan | null | undefined,
  explicit?: Record<string, number> | null,
): Record<string, number> {
  const inherited = prevPlan ? progressedArmWorkMaxFromPlan(prevPlan) : {};
  const given = explicit || {};
  // Паритет с buildAnnualBlock: per-key merge, явные положительные значения
  // важнее наследования; чужие (BB) ключи и нули не переносятся, алиасы
  // канонизируются, чтобы не дублировать wrist + wrist_flexors.
  const clean: Record<string, number> = {};
  const exact = new Set<string>();
  for (const [k, v] of Object.entries(given)) {
    if (!(Number(v) > 0) || !isArmWorkMaxKey(k)) continue;
    const key = canonicalArmWorkMaxKey(k);
    if (k === key) {
      clean[key] = Number(v);
      exact.add(key);
    }
  }
  for (const [k, v] of Object.entries(given)) {
    if (!(Number(v) > 0) || !isArmWorkMaxKey(k)) continue;
    const key = canonicalArmWorkMaxKey(k);
    if (k !== key && !exact.has(key)) clean[key] = Number(v);
  }
  return { ...inherited, ...clean };
}

export interface ArmAnnualBuildResult {
  blockKey: string;
  kind: 'ARM';
  weeks: UserWeek[];
  program: UserProgram;
  armPlan: ArmPlan | null;
  warnings: string[];
  taperApplied: boolean;
  peakApplied: boolean;
}

/** Русская display-подпись тега сессии ARM (машинный тег хранится в armMetadata.sessionTag). */
function armSessionTagDisplay(tag: string): string {
  const raw = String(tag || '');
  if (!raw) return '';
  if (Object.prototype.hasOwnProperty.call(ARM_SESSION_TAG_LABEL, raw)) return ARM_SESSION_TAG_LABEL[raw];
  if (raw.toLowerCase() === 'test') return 'Тест';
  return raw;
}

export function armPlanToUserWeeks(plan: ArmPlan): UserWeek[] {
  return plan.weeks.map((wk, idx) => ({
    week: idx + 1,
    phase:
      wk.phase === 'accumulation'
        ? 'accumulation'
        : wk.phase === 'intensification'
          ? 'intensification'
          : wk.phase === 'peaking'
            ? 'peaking'
            : 'deload',
    deload: !!wk.deload,
    armMetadata: {
      tableRatio: wk.tableRatio ?? null,
      deload: !!wk.deload,
      taper: !!wk.taper,
    },
    sessions: wk.sessions.map((sess, si) => ({
      id: `arm-w${idx + 1}-s${si + 1}`,
      // name/focus — display-подписи (UserSession.name/focus в типах — свободный текст);
      // машинный тег программы остаётся в armMetadata.sessionTag.
      name: armSessionTagDisplay(sess.sessionTag),
      focus: armSessionTagDisplay(sess.sessionTag),
      dayOfWeek: (sess.day - 1) % 7,
      character: sess.character === 'техника' ? 'лёг' : sess.character,
      estimatedMin: sess.durationMin,
      armMetadata: {
        sessionTag: sess.sessionTag,
        tableTime: !!sess.tableTime,
        tableRatio: sess.tableRatio ?? null,
        weekOffset: sess.weekOffset,
      },
      blocks: sess.exercises.map((ex, ei) => ({
        id: `arm-w${idx + 1}-s${si + 1}-b${ei + 1}`,
        type: ex.role === 'primary' ? 'compound' : 'accessory',
        exerciseName: ex.name,
        muscle: ex.muscle,
        role: ex.role,
        sets: ex.workSets.map((ws) => ({
          reps: ws.reps,
          rir: ws.rir,
          restSec: ws.restSeconds,
          weight: ws.weight,
          tempo: ws.tempo,
          holdSeconds: ws.holdSeconds,
        })),
        rationale: ex.rationale,
        note: ex.comment,
        // Разминочная рампа не должна исчезать при переносе в UserProgram:
        // годовой/ручной план читает warmupSets из UserBlock (аудит 2026-12).
        ...(ex.warmupSets && ex.warmupSets.length ? { warmupSets: ex.warmupSets } : {}),
        character: ex.character === 'техника' ? 'лёг' : ex.character,
        repsRange: ex.repsRange,
        tempoSpec: ex.tempoSpec,
        armMetadata: {
          exerciseId: ex.exerciseId ?? null,
          equipment: ex.equipment ?? null,
          movementPattern: ex.movementPattern ?? null,
          substitutionGroup: ex.substitutionGroup ?? null,
          isTable: !!ex.isTable,
          isStatic: !!ex.isStatic,
          workingAngle: ex.workingAngle ?? null,
          loadMode: ex.loadMode ?? null,
          provenance: ex.provenance ?? null,
          provenanceSource: ex.provenanceSource ?? null,
        },
      })),
    })),
  }));
}

export function armPlanToUserProgram(
  plan: ArmPlan,
  opts?: { title?: string; goal?: string; level?: string },
): UserProgram {
  const weeks = armPlanToUserWeeks(plan);
  const program = createBlank('arm');
  program.meta.title = opts?.title ?? 'Арм-план';
  program.meta.goal = opts?.goal ?? 'strength';
  program.meta.level = opts?.level ?? 'intermediate';
  program.meta.weeks = weeks.length;
  program.meta.daysPerWeek = weeks[0]?.sessions.length ?? program.meta.daysPerWeek;
  if (program.arm) {
    program.arm = {
      ...program.arm,
      weeks,
      microcycleTemplate: {
        daySlots: (weeks[0]?.sessions ?? []).map((session, index) => ({
          day: index + 1,
          label: session.name,
          muscles: [],
        })),
      },
    };
  }
  return program;
}

export function buildArmBlock(
  block: {
    blockKey: string;
    weeks: number;
    phase: string;
    description?: string;
    competitionId?: string;
    weightClass?: string;
  },
  config: Partial<ArmBuilderInput> & {
    taperWeeks?: number;
    taperEnabled?: boolean;
    competitionPriority?: 'A' | 'B' | 'C';
  },
  opts?: {
    level?: string;
    discipline?: 'armwrestling' | 'armlifting' | 'hybrid';
    ageYears?: number;
    bodyFat?: number;
    leanMass?: number;
    hrvMs?: number;
    sleepHours?: number;
    stressLevel?: number;
    daysPerWeek?: number;
    planStartWeek?: string;
    competitionDate?: string;
    injuries?: ArmInjury[];
    mobilityRestrictions?: string[];
    favoriteExercises?: string[];
    excludedExercises?: string[];
    equipment?: string[];
    sex?: 'male' | 'female';
    workMax?: Record<string, number>;
    // PRO-PLAN / калибровка: фолбэк, если поля не заданы в config (config важнее).
    progressionStyle?: ArmBuilderInput['progressionStyle'];
    peaks?: ArmBuilderInput['peaks'];
    calibration?: ArmBuilderInput['calibration'];
    calibrationPending?: ArmBuilderInput['calibrationPending'];
    bicepsEmphasis?: ArmBuilderInput['bicepsEmphasis'];
    rotationMode?: ArmBuilderInput['rotationMode'];
    intensityTechniques?: ArmBuilderInput['intensityTechniques'];
    legsAnchor?: ArmBuilderInput['legsAnchor'];
    checkins?: ArmBuilderInput['checkins'];
    readinessStatus?: ArmBuilderInput['readinessStatus'];
    shoulderPriority?: ArmBuilderInput['shoulderPriority'];
    bench?: ArmBuilderInput['bench'];
    diary?: ArmBuilderInput['diary'];
    readinessAutoApply?: ArmBuilderInput['readinessAutoApply'];
    returnToLoad?: ArmBuilderInput['returnToLoad'];
    mevFloorZeroMuscles?: ArmBuilderInput['mevFloorZeroMuscles'];
    sparring?: ArmBuilderInput['sparring'];
    // Волна 20: live-фолбэки UI/хаба (config важнее opts; без них — как раньше).
    bodyWeightKg?: ArmBuilderInput['bodyWeightKg'];
    targetWeightKg?: ArmBuilderInput['targetWeightKg'];
    diarySessions?: ArmBuilderInput['diarySessions'];
    workMaxByExercise?: ArmBuilderInput['workMaxByExercise'];
    painMonitor?: ArmBuilderInput['painMonitor'];
    acwrDangerMuscles?: ArmBuilderInput['acwrDangerMuscles'];
    mevCalibration?: ArmBuilderInput['mevCalibration'];
    adaptiveTaper?: ArmBuilderInput['adaptiveTaper'];
    acwrRatio?: ArmBuilderInput['acwrRatio'];
    bouts?: ArmBuilderInput['bouts'];
    previousPlan?: ArmBuilderInput['previousPlan'];
  },
): ArmAnnualBuildResult {
  const weeks = Math.max(1, Math.min(52, block.weeks || 4));
  const discipline = (config.discipline as any) || opts?.discipline || 'armwrestling';
  // WAF-приоритет: A → peaking + taper 3н, B → 2н, C → без taper (встроен)
  const prio = (config as any).competitionPriority || (block.phase === 'peaking' ? 'A' : 'B');
  const defaultTaper = prio === 'A' ? 3 : prio === 'B' ? 2 : 0;
  const input: ArmBuilderInput = {
    discipline: discipline as any,
    patternId: config.patternId || (discipline === 'armlifting' ? 'grip_3_support' : 'arm_4_upper_lower'),
    level: config.level || opts?.level || 'intermediate',
    // Цель блока решает фаза года: накопление/база/гипертрофия — гипертрофия
    // (объём), intensification/strength — сила, peaking/transition/deload — как
    // есть. Явный config.goal важнее фазы.
    goal: (() => {
      const g = String((config as any).goal || '').toLowerCase();
      if (['strength', 'peaking', 'hypertrophy', 'endurance', 'maintenance'].includes(g)) return g as any;
      if (block.phase === 'accumulation' || block.phase === 'base' || block.phase === 'hypertrophy')
        return 'hypertrophy';
      if (block.phase === 'intensification' || block.phase === 'strength') return 'strength';
      if (block.phase === 'peaking' || block.phase === 'peak' || block.phase === 'competition') return 'peaking';
      if (block.phase === 'transition' || block.phase === 'deload') return 'maintenance';
      if (block.phase === 'endurance') return 'endurance';
      return 'strength';
    })(),
    technique: (config.technique as any) || 'balanced',
    weeks,
    gripFocus: config.gripFocus as any,
    gripImplement: config.gripImplement as any,
    // Пустой config.workMax не должен глушить opts.workMax (иначе профиль из
    // MacrocyclePanel теряется, когда блок создан с workMax: {}).
    workMax: (() => {
      const fromCfg = armWorkMaxOnly(config.workMax);
      return Object.keys(fromCfg).length ? fromCfg : armWorkMaxOnly(opts?.workMax);
    })(),
    weakPoints: config.weakPoints,
    focusGroup: config.focusGroup,
    specialization: !!config.specialization,
    equipment: config.equipment ?? opts?.equipment,
    injuries: config.injuries ?? opts?.injuries,
    // 26.10.2026 было→стало: годовая сборка теряла ограничения мобильности и
    // списки избранного/исключённого — UI-профиль шёл в обычный buildArmPlan
    // (handleBuild), но не в buildArmBlock. Теперь патч профиля доезжает целиком.
    mobilityRestrictions: config.mobilityRestrictions ?? opts?.mobilityRestrictions,
    favoriteExercises: config.favoriteExercises ?? opts?.favoriteExercises,
    excludedExercises: config.excludedExercises ?? opts?.excludedExercises,
    planStartWeek: config.planStartWeek ?? opts?.planStartWeek,
    sex: (config.sex ?? opts?.sex) as any,
    weightClass: (config as any).weightClass || (block as any).weightClass,
    // Аудит 2026-12 (reviewer): годовой ARM терял профиль восстановления и возраст —
    // recoveryMult=1, masters-deload выключен, лимиты сессии как у свежего атлета.
    // opts — фолбэк из MacrocyclePanel; явный config важнее.
    bodyFat: (config as any).bodyFat ?? opts?.bodyFat,
    leanMass: (config as any).leanMass ?? opts?.leanMass,
    hrvMs: (config as any).hrvMs ?? opts?.hrvMs,
    sleepHours: (config as any).sleepHours ?? opts?.sleepHours,
    stressLevel: (config as any).stressLevel ?? opts?.stressLevel,
    ageYears: (config as any).ageYears ?? opts?.ageYears,
    daysPerWeek: (config as any).daysPerWeek ?? opts?.daysPerWeek,
    // Даты: без competitionDate годовой блок не включал losing-gate (review 2026-12).
    competitionDateIso: (config as any).competitionDate ?? (config as any).competitionDateIso ?? opts?.competitionDate,
    // Safety-входы конструктора: иначе годовой блок терял ось/разминку/боль
    // локтя/кап hook/тест-неделю/частоту (аудит 2026-12).
    axisCheck: (config as any).axisCheck,
    warmupDone: (config as any).warmupDone,
    elbowPain: (config as any).elbowPain,
    hookCapSets: (config as any).hookCapSets,
    testWeekEvery: (config as any).testWeekEvery,
    coveragePriority: (config as any).coveragePriority,
    // TOP wave-6: сквозные поля (опциональны, билдер gated)
    oppStyle: (config as any).oppStyle,
    oppHand: (config as any).oppHand,
    weightDeltaKg: (config as any).weightDeltaKg,
    rfd: (config as any).rfd,
    gripPhase: (config as any).gripPhase,
    ladderFrom: (config as any).ladderFrom,
    ladderValue: (config as any).ladderValue,
    contestSim: (config as any).contestSim,
    leftKg: (config as any).leftKg,
    rightKg: (config as any).rightKg,
    // Интернет-циклы R4: годовой мост в деле — блок умеет строиться именным
    // циклом (фазы/тейпер-пресет/коррекция берутся из библиотеки).
    cycleId: (config as any).cycleId,
    cycleConsent: (config as any).cycleConsent,
    correctionPct: (config as any).correctionPct,
    // PRO-5: раздельные ставки + RPE/синглы/safety (билдер gated, без них — как раньше)
    cyclePctPerWeek: (config as any).cyclePctPerWeek,
    mesoRatePct: (config as any).mesoRatePct,
    rpeParity: (config as any).rpeParity,
    larrattStepKg: (config as any).larrattStepKg,
    cocWorking: (config as any).cocWorking,
    flatPyramid: (config as any).flatPyramid,
    flatPyramidWeightKg: (config as any).flatPyramidWeightKg,
    bloodflow: (config as any).bloodflow,
    pumpkinArm: (config as any).pumpkinArm,
    neverFail: (config as any).neverFail,
    heavySingles: (config as any).heavySingles,
    brzenkMode: (config as any).brzenkMode,
    akimovHook: (config as any).akimovHook,
    compPeriod: (config as any).compPeriod,
    medleyId: (config as any).medleyId,
    medleyAttempts: (config as any).medleyAttempts,
    forMode: (config as any).forMode,
    forSpecialization: (config as any).forSpecialization,
    // 28.11.2026 (BB-auto parity): годовой ARM-блок терял PRO-PLAN/PRO-5/калибровку —
    // progressionStyle, peaks, calibration/Pending, bicepsEmphasis, rotationMode,
    // intensityTechniques, legsAnchor, checkins, readinessStatus, shoulderPriority,
    // bench и diary не доезжали до buildArmPlan. config важнее, opts — фолбэк.
    progressionStyle: config.progressionStyle ?? opts?.progressionStyle,
    peaks: config.peaks ?? opts?.peaks,
    calibration: config.calibration ?? opts?.calibration,
    calibrationPending: config.calibrationPending ?? opts?.calibrationPending,
    bicepsEmphasis: config.bicepsEmphasis ?? opts?.bicepsEmphasis,
    rotationMode: config.rotationMode ?? opts?.rotationMode,
    intensityTechniques: config.intensityTechniques ?? opts?.intensityTechniques,
    legsAnchor: config.legsAnchor ?? opts?.legsAnchor,
    checkins: config.checkins ?? opts?.checkins,
    readinessStatus: config.readinessStatus ?? opts?.readinessStatus,
    readinessAutoApply: config.readinessAutoApply ?? opts?.readinessAutoApply,
    returnToLoad: config.returnToLoad ?? opts?.returnToLoad,
    mevFloorZeroMuscles: config.mevFloorZeroMuscles ?? opts?.mevFloorZeroMuscles,
    sparring: config.sparring ?? opts?.sparring,
    shoulderPriority: config.shoulderPriority ?? opts?.shoulderPriority,
    bench: config.bench ?? opts?.bench,
    diary: config.diary ?? opts?.diary,
    // Волна 20: годовой блок терял контекст ArmBuilderInput из config/opts —
    // вес/цель/дата старта, пара-класс/суперматч/ремень, RFD/динамика, CNS-гард,
    // стол/топливо/CNS-факт, фолы/id стола, блоки специализации, факт-контур
    // (diarySessions/previousPlan), календарь серии. config важнее opts;
    // отсутствующие поля = undefined (дефолтов не добавляем, JSON-снапшот как раньше).
    bodyWeightKg: config.bodyWeightKg ?? opts?.bodyWeightKg,
    targetWeightKg: config.targetWeightKg ?? opts?.targetWeightKg,
    dominantArm: config.dominantArm,
    paraClass: config.paraClass,
    supermatch: config.supermatch,
    strapExpected: config.strapExpected,
    explosivePct: config.explosivePct,
    fastPct: config.fastPct,
    slowIndex: config.slowIndex,
    cnsCheck: config.cnsCheck,
    heavyGripThisWeek: config.heavyGripThisWeek,
    plannedHeavy: config.plannedHeavy,
    hoursSinceHeavyPull: config.hoursSinceHeavyPull,
    bouts: config.bouts ?? opts?.bouts,
    diarySessions: config.diarySessions ?? opts?.diarySessions,
    previousPlan: config.previousPlan ?? opts?.previousPlan,
    specializationSchedule: config.specializationSchedule,
    calStartIso: config.calStartIso,
    calPriority: config.calPriority,
    calSeries: config.calSeries,
    foulIds: config.foulIds,
    tableSession: config.tableSession,
    tendonFuel: config.tendonFuel,
    // Волна 20: live-данные хаба/факта реально участвуют в сборке (gated в движке;
    // без них план байт-в-байт как раньше). config важнее opts.
    painMonitor: config.painMonitor ?? opts?.painMonitor,
    acwrDangerMuscles: config.acwrDangerMuscles ?? opts?.acwrDangerMuscles,
    mevCalibration: config.mevCalibration ?? opts?.mevCalibration,
    adaptiveTaper: config.adaptiveTaper ?? opts?.adaptiveTaper,
    acwrRatio: config.acwrRatio ?? opts?.acwrRatio,
    workMaxByExercise: config.workMaxByExercise ?? opts?.workMaxByExercise,
    // Волна 20: остальные сквозные поля ArmBuilderInput больше не теряются в году
    // (gated в движке; без них — как раньше).
    tableTimeRatio: config.tableTimeRatio,
    pedDoses: config.pedDoses,
    courseIntensity: config.courseIntensity,
    enableHumerusGuard: config.enableHumerusGuard,
    arm: config.arm,
    trackCsv: config.trackCsv,
    gripWeek: config.gripWeek,
    gripAuto: config.gripAuto,
    // 2026-12-16 (топ-волна 2): BB-паритет lab/nutrition — годовой блок тоже
    // уважает labMrvMultiplier/labWarnings и нутри-множители; config важнее opts.
    labMrvMultiplier: (config as any).labMrvMultiplier ?? (opts as any)?.labMrvMultiplier,
    labWarnings: (config as any).labWarnings ?? (opts as any)?.labWarnings,
    calorieSurplus: (config as any).calorieSurplus ?? (opts as any)?.calorieSurplus,
    proteinPerKg: (config as any).proteinPerKg ?? (opts as any)?.proteinPerKg,
  } as ArmBuilderInput;

  let plan: any = buildArmPlan(input);
  plan = finalizeArmPlan(plan, { level: input.level });

  // taper — WAF-специфичный (практика, не РКИ): A 3н 0.85/0.65/0.45 side×0.7/0.5/0.3, B 2н, C 0.
  // Ориентир: Winwood 2026 (PMID 42611173) — в weightlifting тейпер 5–9 дней и объём
  // −40–45% по самоотчётам атлетов; WAF-тейпер 3 нед — практика, не РКИ.
  // Исключение: non-classic пресет цикла — тейпер уже наложен финализатором
  // (хвост размечен [arm-taper:]), годовая классика поверх не идёт, иначе
  // срез ляжет не на те недели (маркированные пропускаются точечно).
  let taperApplied = false;
  const taperWeeksEff = config.taperEnabled ? (config.taperWeeks ?? defaultTaper) : 0;
  if (taperWeeksEff > 0) {
    let cycleOwnsTaper = false;
    try {
      const cid = String((config as any).cycleId || '');
      const preset = getArmCycle(cid)?.taperPreset;
      // Волна 21 (review): как builder/finalize — цикл реально применён только
      // при exact-fit или явном согласии; иначе идёт классический тейпер.
      const fitExact = !!cid && fitCycleToWeeks(cid, weeks).fit === 'exact';
      const cycleConsent = (config as any).cycleConsent === true || (opts as any)?.cycleConsent === true;
      cycleOwnsTaper = !!preset && preset !== 'classic' && preset !== 'none' && (fitExact || cycleConsent);
    } catch {
      cycleOwnsTaper = false;
    }
    if (cycleOwnsTaper) {
      taperApplied = true; // тейпер есть — наложен пресетом цикла в finalize
    } else {
      const curve = buildArmTaperCurve({ taperWeeks: taperWeeksEff, gripFocus: config.gripFocus as any });
      // 26.10.2026 было→стало: билдер уже применил микроцикл-множитель
      // (weekMult 0.45 для peaking / 0.6 для deload), а кривая тейпера считает
      // проценты ОТ БАЗЫ. Двойной срез давал пик ≈0.45×0.45 = 20% базы.
      // Возвращаем хвостовые недели к базе (÷weekMult), затем накладываем кривую.
      const tail = plan.weeks.slice(Math.max(0, plan.weeks.length - curve.length));
      for (const wk of tail) {
        const m = Number((wk as any).weekMult);
        if (!Number.isFinite(m) || m <= 0 || m >= 1) continue;
        for (const sess of wk.sessions) {
          for (const ex of sess.exercises) {
            const before = Number(ex.sets) || 0;
            const after = Math.max(1, Math.round(before / m));
            // Нормализация УВЕЛИЧИВАЕТ сеты (×1/m) — workSets нужно добить
            // клонами последнего сета, иначе sets !== workSets.length и
            // finishArmPlan напишет validation error (нашёл review 2026-11).
            if (after > ex.workSets.length) {
              const last = ex.workSets[ex.workSets.length - 1];
              while (ex.workSets.length < after) {
                ex.workSets.push(last ? { ...last } : { reps: ex.repsRange[0], rir: 3, weight: 0 });
              }
            } else {
              ex.workSets = ex.workSets.slice(0, after);
            }
            ex.sets = after;
          }
        }
        (wk as any).weekMult = 1;
      }
      applyArmTaperToWeeks(plan.weeks, curve);
      taperApplied = true;
    }
  }

  plan = refreshArmPlanSnapshot(plan, input.level);
  const weeksOut = armPlanToUserWeeks(plan);
  const warnings: string[] = [];
  if (plan.validation?.blocked?.length) warnings.push(...plan.validation.blocked);
  if (plan.validation && !plan.validation.valid) warnings.push(...(plan.validation.warnings || []));
  // PRO-5 P7: consent-превью цикла в warnings блока (было/стало без захода в конструктор).
  try {
    const cid = String((config as any).cycleId || '');
    const c = cid ? getArmCycle(cid) : undefined;
    if (c) {
      const prev = consentPreview({
        fit: fitCycleToWeeks(cid, weeks).fit,
        cycleWeeks: c.weeks,
        targetWeeks: weeks,
        cycleName: c.name,
      });
      for (const line of prev.lines) warnings.push(`Цикл: ${line}`);
    }
  } catch {
    /* опционально */
  }
  // PRO-5 P5: годовая лестница — фазовый пресет блока виден в warnings
  // (объём/RIR уже заданы goal-маппингом выше; здесь только честная подпись).
  try {
    const key = block.phase === 'peaking' ? 'peaking' : block.phase === 'transition' ? 'off_season' : 'strength_power';
    const preset = ARM_PHASE_PRESETS[key];
    if (preset) warnings.push(`Фаза года «${YEAR_PHASE_RU[block.phase] || block.phase}»: ${preset.note}`);
  } catch {
    /* опционально */
  }

  // 26.10.2026 было→стало: configHash считался здесь своим stableHash'ом (массив-replacer
  // в JSON.stringify слепнул к вложенным ключам), но annual-training/block-builders
  // ВСЕГДА перетирал его своим configHashOf(...) — поле было мёртвым. Убран дубль;
  // stale-детекция блока живёт в block-builders.

  return {
    blockKey: block.blockKey,
    kind: 'ARM',
    weeks: weeksOut,
    program: armPlanToUserProgram(plan, {
      title: `Блок: ${block.description ?? YEAR_PHASE_RU[block.phase] ?? block.phase} (${weeks} нед)`,
      goal: input.goal,
      level: input.level,
    }),
    armPlan: plan,
    warnings,
    taperApplied,
    peakApplied: block.phase === 'peaking',
  };
}

export interface ArmYearBlock {
  blockKey: string;
  weeks: number;
  phase: 'base' | 'strength' | 'peaking' | 'transition';
  priority: 'A' | 'B' | 'C';
  focus: string;
}

/**
 * TOP wave-6: год из шаблона серии → блоки для buildArmBlock.
 * Приоритет A → peaking, B → strength, C → base. Чистая функция.
 */
export function buildArmYearBlocks(
  series: string,
  totalWeeks = 52,
  baseConfig: Record<string, unknown> = {},
  opts: { suggestCycles?: boolean; discipline?: string } = {},
): ArmYearBlock[] {
  const tpl = superSeriesYear(series, totalWeeks);
  return tpl.stages.map((st, i) => {
    const phase = (
      st.priority === 'A' ? 'peaking' : st.priority === 'B' ? 'strength' : 'base'
    ) as ArmYearBlock['phase'];
    // R6 opt-in: блоки несут рекомендованный именной цикл (потребитель
    // annualBlockCycleSuggestion). По умолчанию выключено — байт-в-байт.
    let cycleFields: Record<string, unknown> = {};
    if (opts.suggestCycles) {
      try {
        const s = annualBlockCycleSuggestion(phase, opts.discipline || 'armwrestling');
        cycleFields = { suggestedCycleId: s.cycleId, suggestedCycleNote: s.note };
      } catch {
        cycleFields = {};
      }
    }
    return {
      blockKey: `arm-${tpl.series}-${i + 1}`,
      weeks: st.weeks,
      phase,
      priority: st.priority,
      focus: st.focus,
      ...baseConfig,
      ...cycleFields,
    };
  }) as ArmYearBlock[];
}

/**
 * Превью-блоки серии → ArmMacrocycle для общего годового плана.
 * Единый источник: тот же список блоков, что идёт в buildArmBlock, поэтому
 * годовой план (annualPlanFromMacro) и превью не расходятся по фазам/неделям.
 */
export function armYearBlocksToMacro(
  blocks: Array<{
    weeks: number;
    phase: 'base' | 'strength' | 'peaking' | 'transition';
    priority: 'A' | 'B' | 'C';
    focus: string;
    blockKey: string;
  }>,
  totalWeeks?: number,
): import('./arm-macrocycle.engine').ArmMacrocycle {
  const phaseMap = { base: 'hypertrophy', strength: 'strength', peaking: 'peaking', transition: 'transition' } as const;
  let offset = 0;
  const macroBlocks = blocks.map((b) => {
    const blk = {
      phase: phaseMap[b.phase] as 'hypertrophy' | 'strength' | 'peaking' | 'transition',
      weeks: Math.max(1, Math.round(b.weeks || 1)),
      weekOffset: offset,
      description: `${b.focus} · приоритет ${b.priority}`,
      competitionId: b.blockKey,
      competitionPriority: b.priority,
    } as any;
    offset += blk.weeks;
    return blk;
  });
  const total = Math.max(4, Math.min(52, totalWeeks ?? offset));
  return {
    type: 'arm',
    blocks: macroBlocks,
    totalWeeks: total,
    rationale: [
      `Арм-макро ${total} нед: ${macroBlocks
        .map((b: any) => `${MACRO_PHASE_RU[b.phase] || b.phase} ${b.weeks}н`)
        .join(' → ')}`,
    ],
  };
}

/**
 * Интернет-циклы R5: совет именного цикла для годового блока — потребитель
 * suggestCycleForMacroPhase без залезания в чужие UI (MacrocyclePanel —
 * shared). Возвращает первый подходящий + строку для rationale/печати.
 * 'base' маппится на hypertrophy (объёмная база).
 */
export function annualBlockCycleSuggestion(
  phase: 'base' | 'strength' | 'peaking' | 'transition',
  discipline = 'armwrestling',
): { cycleId: string; note: string } {
  const macro = phase === 'base' ? 'hypertrophy' : phase;
  const ids = suggestCycleForMacroPhase(macro, discipline);
  const top = getArmCycle(ids[0]);
  return {
    cycleId: ids[0],
    note: top
      ? `Годовой блок «${YEAR_PHASE_RU[phase] || phase}» → цикл ${top.name} (${top.weeks} нед, ${top.rpe})`
      : `Годовой блок «${YEAR_PHASE_RU[phase] || phase}» → цикл ${ids[0]}`,
  };
}
