/**
 * arm-mev-topup.test.ts — tendon-гард MEV-floor (2026-11).
 *
 * Старый гард в ensureMevFloor суммировал ВСЕ tendon-сеты недели и при ≥18
 * блокировал добор любой сухожильной мышцы до MEV. После разделения бюджета на
 * conditioning/sport (arm-tendon-budget.engine) это противоречило модели:
 * спортивные сеты (стол/пронация/кисть) глушили добор, даже когда
 * кондиционирование было 0. Теперь ограничивает только
 * conditioningSets >= limit уровня.
 *
 * Дамп arm_4_upper_lower / intermediate / toproll / 8 нед (обычные недели —
 * не делод/тейпер/пик и weekMult ≥ 0.7, мышцы с direct > 0):
 *
 * ДО (старый гард): 37 «мышца-недель» ниже MEV, суммарный дефицит 62 сета.
 *   Н1–Н3, Н5 (по 8 мышц): wrist_extensors 2/6, supinators 4/6, risers 4/6,
 *     brachialis 7/8, biceps_long 5/6, brachioradialis 5/6, grip_support 5/6,
 *     core_anchor 5/6;
 *   Н7 (5 мышц): wrist_extensors 2/6, supinators 4/6, risers 4/6,
 *     grip_support 5/6, core_anchor 5/6.
 *
 * ПОСЛЕ (conditioning 0/16, sport 41–43): 37 «мышца-недель», дефицит 46 сетов.
 *   Н1–Н3 (по 8): wrist_extensors 5/6, supinators 5/6, risers 5/6,
 *     brachialis 7/8, biceps_long 4/6, brachioradialis 5/6, grip_support 5/6,
 *     core_anchor 4/6;
 *   Н5 (8): как Н1–Н3, но biceps_long 5/6;
 *   Н7 (5): wrist_extensors 5/6, biceps_long 4/6, brachioradialis 5/6,
 *     grip_support 5/6, core_anchor 4/6 (brachialis 8/8, supinators и risers 6/6).
 *
 * Число мышц не выросло, дефицит в сетах сократился 62 → 46: tendon-спорт
 * больше не блокирует добор (wrist_extensors 2→5, supinators 4→5/6, risers
 * 4→5/6; в Н7 supinators/risers добираются до MEV), а остаток честно объяснён
 * каноном сессии/капом (6 упражнений / 24 сета). Свободные слоты упражнений
 * фаза 2 отдаёт мышцам с наибольшим остатком дефицита: иначе tendon-добор
 * занимал последний слот и brachialis в Н7 падал до 5/8 (регресс, поймал
 * arm-planner-audit-2026-11). Часть сдвигов (−1 biceps_long/core_anchor) —
 * indirect-aware rebalance: добавленные supinators дают косвенную нагрузку на
 * biceps, и балансировщик срезает прямой сет, чтобы effective остался ≤ MRV.
 */
import { describe, expect, it } from 'vitest';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { aggregateArmVolume, perExerciseCap, sessionLimitsForArm } from '../arm-volume.engine';
import { getArmLandmarks } from '../arm-volume-landmarks.engine';
import { armTendonBudgetFor } from '../arm-tendon-budget.engine';
import { ARM_MUSCLES } from '../arm-types';

const BASE = {
  discipline: 'armwrestling',
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength',
  technique: 'toproll',
  weeks: 8,
} as const;

const make = (input: Record<string, unknown> = {}) =>
  finalizeArmPlan(buildArmPlan({ ...BASE, ...input } as any), { level: 'intermediate' });

function activeWeek(wk: any): boolean {
  return !wk.deload && !wk.taper && wk.phase !== 'deload' && wk.phase !== 'peaking' && Number(wk.weekMult ?? 1) >= 0.7;
}

function weekSets(plan: any, week: number, muscle: string): number {
  const wk = plan.weeks.find((w: any) => w.week === week);
  if (!wk) return 0;
  return wk.sessions.reduce(
    (a: number, s: any) => a + s.exercises.reduce((x: number, e: any) => x + (e.muscle === muscle ? e.sets : 0), 0),
    0,
  );
}

/** Мышцы с прямыми сетами ниже MEV в обычных неделях: {week, muscle, direct, mev}. */
function belowMev(plan: any) {
  const out: Array<{ week: number; muscle: string; direct: number; mev: number }> = [];
  for (const wk of plan.weeks) {
    if (!activeWeek(wk)) continue;
    const agg = aggregateArmVolume([wk]);
    for (const muscle of ARM_MUSCLES) {
      const v = agg[muscle];
      if (!v || v.directSets <= 0) continue;
      const mev = getArmLandmarks('intermediate', muscle).mev;
      if (v.directSets < mev) out.push({ week: wk.week, muscle, direct: v.directSets, mev });
    }
  }
  return out;
}

function checkInvariants(plan: any) {
  for (const wk of plan.weeks) {
    for (const sess of wk.sessions) {
      const limits = sessionLimitsForArm({
        level: 'intermediate',
        discipline: 'armwrestling',
        sessionTag: sess.sessionTag,
      });
      const total = sess.exercises.reduce((a: number, e: any) => a + (Number(e.sets) || 0), 0);
      expect(total, `Н${wk.week} ${sess.sessionTag}: сумма сетов ≤ maxSets`).toBeLessThanOrEqual(limits.maxSets);
      for (const ex of sess.exercises) {
        expect(ex.sets, `Н${wk.week} ${sess.sessionTag} ${ex.muscle} cap`).toBeLessThanOrEqual(
          perExerciseCap(ex.muscle, 'intermediate'),
        );
        expect(ex.sets, `Н${wk.week} ${sess.sessionTag} ${ex.muscle} sets===workSets`).toBe(ex.workSets.length);
      }
    }
    if (wk.deload || wk.taper || wk.phase === 'peaking') continue;
    const agg = aggregateArmVolume([wk]);
    for (const [m, v] of Object.entries(agg)) {
      const mrv = Number(plan.mrvByMuscle?.[m] ?? getArmLandmarks('intermediate', m).mrv);
      if (!Number.isFinite(mrv)) continue;
      expect(v.effectiveSets, `Н${wk.week} ${m} effective ≤ MRV`).toBeLessThanOrEqual(mrv + 0.01);
    }
  }
}

/** Мини-план для проверки одного гарда: одна обычная неделя, одна сессия. */
function fixtureExercise(muscle: string, sets: number, movementPattern: string, extra: Record<string, unknown> = {}) {
  return {
    muscle,
    name: `fixture_${muscle}`,
    role: 'primary',
    character: 'тяж',
    sets,
    repsRange: [8, 12],
    rir: 2,
    workSets: Array.from({ length: sets }, () => ({ reps: 10, rir: 2, weight: 0 })),
    movementPattern,
    ...extra,
  };
}

function finalizeFixture(exercises: any[]) {
  const plan: any = {
    pattern: { id: 'fixture' },
    weeks: [
      {
        week: 1,
        phase: 'accumulation',
        weekMult: 1,
        sessions: [{ day: 1, weekOffset: 0, character: 'тяж', sessionTag: 'TableHeavy', exercises }],
      },
    ],
    rotationMuscleVolume: {},
    rationale: [],
    level: 'intermediate',
    discipline: 'armwrestling',
    technique: 'balanced',
    goal: 'strength',
    inputSnapshot: {},
    mrvByMuscle: {},
    volumeTargets: {},
  };
  // tableRatio 0 — не превращать Support в TableTech в синтетическом плане.
  return finalizeArmPlan(plan, { level: 'intermediate', tableRatio: 0 });
}

describe('tendon-гард MEV-floor: conditioning, а не сумма всех tendon-сетов', () => {
  it('tendon-спорт 20 сетов при conditioning 0 не блокирует добор до MEV', () => {
    const plan: any = finalizeFixture([
      fixtureExercise('wrist_flexors', 5, 'cupping'),
      fixtureExercise('pronators', 5, 'pronation'),
      fixtureExercise('wrist_extensors', 4, 'wrist_extension'),
      fixtureExercise('supinators', 4, 'supination'),
      fixtureExercise('risers', 2, 'rising'),
    ]);
    const budget = armTendonBudgetFor(
      plan.weeks[0].sessions.flatMap((s: any) => s.exercises),
      'intermediate',
    );
    expect(budget.conditioningSets).toBe(0);
    expect(budget.sportSets).toBeGreaterThanOrEqual(20);
    // Старый гард (сумма tendon-сетов ≥18) не давал добора вообще: wrist_extensors
    // оставался 4/6. Теперь добор идёт до per-exercise cap 5, а второй слот
    // упирается в maxSets=24 (канон сессии) — честный остаток.
    expect(weekSets(plan, 1, 'wrist_extensors')).toBe(5);
    expect(weekSets(plan, 1, 'wrist_extensors')).toBeGreaterThan(4);
    checkInvariants(plan);
  });

  it('conditioning сверх лимита уровня блокирует добор tendon-мышц', () => {
    const plan: any = finalizeFixture([
      fixtureExercise('wrist_flexors', 5, 'isometric_hold', { isStatic: true, holdSeconds: 15 }),
      fixtureExercise('pronators', 4, 'isometric_hold', { isStatic: true, holdSeconds: 15 }),
      fixtureExercise('wrist_extensors', 4, 'isometric_hold', { isStatic: true, holdSeconds: 15 }),
      fixtureExercise('supinators', 4, 'isometric_hold', { isStatic: true, holdSeconds: 15 }),
      fixtureExercise('risers', 2, 'rising'),
    ]);
    const budget = armTendonBudgetFor(
      plan.weeks[0].sessions.flatMap((s: any) => s.exercises),
      'intermediate',
    );
    expect(budget.conditioningSets).toBe(17);
    expect(budget.limit).toBe(16);
    expect(budget.conditioningSets).toBeGreaterThanOrEqual(budget.limit);
    // Risers 2/6 и wrist_extensors 4/6 — добор не выполняется ни для одной
    // tendon-мышцы, пока кондиционирование выше эвристического лимита.
    expect(weekSets(plan, 1, 'risers')).toBe(2);
    expect(weekSets(plan, 1, 'wrist_extensors')).toBe(4);
    checkInvariants(plan);
  });

  it('arm_4_upper_lower: число мышц ниже MEV не выросло, дефицит в сетах сократился', () => {
    const plan: any = make();
    const below = belowMev(plan);
    const deficit = below.reduce((a, x) => a + (x.mev - x.direct), 0);
    // До фикса: 37 мышца-недель, дефицит 62 (см. шапку файла).
    expect(below.length).toBeLessThanOrEqual(37);
    expect(deficit).toBeLessThan(62);
    // Зафиксированные цифры после фикса.
    expect(below.length).toBe(37);
    expect(deficit).toBe(46);
    // Спортивные tendon-сеты не блокируют добор: в Н1–Н3/Н5 было 2/4/4.
    for (const week of [1, 2, 3, 5]) {
      expect(weekSets(plan, week, 'wrist_extensors'), `Н${week} wrist_extensors`).toBeGreaterThanOrEqual(5);
      expect(weekSets(plan, week, 'supinators'), `Н${week} supinators`).toBeGreaterThanOrEqual(5);
      expect(weekSets(plan, week, 'risers'), `Н${week} risers`).toBeGreaterThanOrEqual(5);
    }
    // Н7 — неделя, ради которой слоты отдаются большему дефициту: brachialis 8/8,
    // supinators/risers 6/6 (иначе добор съедал слот и brachialis падал до 5/8).
    expect(weekSets(plan, 7, 'brachialis')).toBeGreaterThanOrEqual(8);
    expect(weekSets(plan, 7, 'supinators')).toBeGreaterThanOrEqual(6);
    expect(weekSets(plan, 7, 'risers')).toBeGreaterThanOrEqual(6);
    checkInvariants(plan);
  });

  it('остаток ниже MEV получает одну honest-строку на мышцу (после floor/капа/rebalance)', () => {
    const plan: any = make();
    const honest = plan.rationale.filter((l: string) => l.includes('ниже MEV после floor/капа/rebalance'));
    expect(honest.length).toBeGreaterThan(0);
    // Одна строка на мышцу, а не на каждую неделю.
    for (const mus of ['biceps_long', 'core_anchor', 'wrist_extensors', 'brachioradialis', 'grip_support']) {
      expect(honest.filter((l: string) => l.startsWith(`${mus}:`)).length, mus).toBe(1);
    }
  });
});

/**
 * MEV-floor, фаза 2 (второе упражнение группы замены) — аудит 2026-11.
 *
 * Фаза 2 добавляла упражнение из каталога, копируя baseSet донора: band и
 * bodyweight получали килограммы донора, а изометрия/холд (`..._iso`,
 * `..._hold`) — рабочие повторы донора и разминочную рампу. Инварианты после
 * фикса: band/bodyweight — weight 0 на всех workSets; iso/hold — статика
 * repsRange [1,1], workSets[].reps 1, holdSeconds > 0, isStatic и без
 * warmupSets; sets всегда равно workSets.length (объём-меняющие пассы режут их
 * синхронно).
 *
 * 9 планов (3 уровня × 3 паттерна). Наличие MEV-floor-упражнений в каждом плане
 * не гарантировано (beginner/arm_5_specialized даёт 0), поэтому инвариант
 * проверяется на всех найденных, а невхолостую теста фиксируют суммарные
 * счётчики (на 2026-11: 103 упражнения, из них 9 iso/hold и 13 band).
 */
const MEV_FLOOR_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
const MEV_FLOOR_PATTERNS = ['arm_4_upper_lower', 'arm_3_full', 'arm_5_specialized'] as const;
/**
 * WorkMax задан намеренно: без него донор тоже весит 0 и проверка «band не
 * наследует вес донора» была бы вхолостую. Это ровно тот случай, на котором
 * ловился баг.
 */
const MEV_FLOOR_WORK_MAX = {
  wrist_flexors: 40,
  wrist_extensors: 30,
  pronators: 30,
  supinators: 25,
  risers: 20,
  ulnar_deviators: 15,
  radial_deviators: 15,
  thumb: 15,
  grip_support: 60,
  grip_pinch: 40,
  grip_crush: 50,
  brachialis: 30,
  biceps_long: 25,
  brachioradialis: 25,
  side_pressure: 35,
  back_pressure: 80,
  shoulder_stab: 10,
  core_anchor: 20,
} as const;

interface MevFloorItem {
  tag: string;
  ex: any;
}

function mevFloorExercises(plan: any, prefix: string): MevFloorItem[] {
  const out: MevFloorItem[] = [];
  for (const wk of plan.weeks)
    for (const sess of wk.sessions)
      for (const ex of sess.exercises) {
        if (ex.provenanceSource !== 'arm-finalize:mev-floor') continue;
        out.push({ tag: `${prefix}/Н${wk.week}/${sess.sessionTag}/${ex.muscle}`, ex });
      }
  return out;
}

/** iso/hold по любому из признаков: флаг, movementPattern или id упражнения. */
function isIsoOrHold(ex: any): boolean {
  const pattern = String(ex.movementPattern || '');
  const id = String(ex.exerciseId || ex.id || '');
  return ex.isStatic === true || /iso|hold/i.test(pattern) || /iso|hold/i.test(id);
}

describe('MEV-floor фаза 2: band/bodyweight без веса, iso/hold — статика', () => {
  it('9 планов (3 уровня × 3 паттерна): инварианты на всех MEV-floor упражнениях', () => {
    const all: MevFloorItem[] = [];
    for (const level of MEV_FLOOR_LEVELS) {
      for (const patternId of MEV_FLOOR_PATTERNS) {
        const plan: any = finalizeArmPlan(
          buildArmPlan({ ...BASE, level, patternId, workMax: { ...MEV_FLOOR_WORK_MAX } } as any),
          { level },
        );
        const items = mevFloorExercises(plan, `${level}/${patternId}`);
        // 0 допустим не в каждом плане: инвариант проверяется на найденных.
        all.push(...items);

        for (const { tag, ex } of items) {
          // Объём и workSets обязаны совпадать: enforceSessionLimits/rebalance
          // режут их одной операцией, иначе sets врёт о реальной работе.
          expect(ex.sets, `${tag}: sets === workSets.length`).toBe(ex.workSets.length);

          if (ex.equipment === 'band' || ex.equipment === 'bodyweight') {
            expect(
              ex.workSets.every((ws: any) => ws.weight === 0),
              `${tag}: ${ex.equipment} не наследует вес донора`,
            ).toBe(true);
          }

          if (isIsoOrHold(ex)) {
            expect(ex.isStatic, `${tag}: iso isStatic`).toBe(true);
            expect(ex.repsRange, `${tag}: iso repsRange [1,1]`).toEqual([1, 1]);
            expect(
              ex.workSets.every((ws: any) => ws.reps === 1),
              `${tag}: iso workSets[].reps === 1`,
            ).toBe(true);
            expect(Number(ex.holdSeconds), `${tag}: iso holdSeconds > 0`).toBeGreaterThan(0);
            expect(ex.warmupSets, `${tag}: у изометрии нет разминочной рампы`).toBeUndefined();
          }
        }
      }
    }

    // Хотя бы один из 9 планов обязан дать MEV-floor-упражнения, и оба
    // инварианта должны быть представлены — иначе тест прошёл бы вхолостую.
    expect(all.length, 'MEV-floor упражнения найдены хотя бы в одном плане').toBeGreaterThan(0);
    expect(
      all.some(({ ex }) => isIsoOrHold(ex)),
      'есть iso/hold MEV-floor',
    ).toBe(true);
    expect(
      all.some(({ ex }) => ex.equipment === 'band' || ex.equipment === 'bodyweight'),
      'есть band/bodyweight MEV-floor',
    ).toBe(true);
    // Контроль невхолостую: внешний снаряд с workMax действительно получает
    // килограммы, значит band-проверка выше — не «все веса и так нули».
    expect(
      all.some(
        ({ ex }) =>
          ex.equipment !== 'band' &&
          ex.equipment !== 'bodyweight' &&
          ex.workSets.some((ws: any) => Number(ws.weight) > 0),
      ),
      'внешний снаряд получает вес (band-инвариант не вхолостую)',
    ).toBe(true);
  });
});
