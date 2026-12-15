/**
 * combat-g13-progression.test.ts — G13: прогрессия по факту дневника.
 *
 * Правило: если последний факт по упражнению (28 дней) — верх диапазона повторов
 * плана при RIR<=2, шаг снаряда (+2.5 штанга / +2 гантели-блоки) считается от
 * `fact.lastWeight` и ЗАМЕНЯЕТ программную +2%/2 недели. Кап — +6% к базе плана;
 * факт выше капа не откатывается. Делод/тапер/весогонка/сезон/травма/rtp/acwr
 * dangerous, свой вес/плио/холды — без буста. `diaryFactProgress` — вход сборки,
 * а не часть плана: в снимок/id не попадает. Мезоцикл не бампает тот же id.
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan } from '../combat-builder.engine';
import { combatFactProgress } from '../combat-diary.engine';
import { applyCombatMesocycle } from '../combat-mesocycle';
import type { CombatInput, CombatPlan } from '../combat.types';

const base: CombatInput = {
  discipline: 'mma',
  goal: 'power',
  level: 'intermediate',
  weeks: 6,
  daysPerWeek: 3,
  bodyweight: 80,
  age: 28,
  workMax: { chest: 100 } as any,
} as CombatInput;

const build = (over: Partial<CombatInput> = {}): CombatPlan => buildCombatPlan({ ...base, ...over } as CombatInput);

/** Локальная ISO-дата: не зависит от UTC-сдвига машины (иначе «сегодня» может быть в будущем). */
const isoDaysAgo = (days: number): string => {
  const d = new Date(Date.now() - days * 24 * 3600 * 1000);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};
const recentDate = isoDaysAgo(2);

const exerciseOf = (plan: CombatPlan, id: string, week = 1) =>
  plan.weeksData
    .find((w) => w.week === week)
    ?.sessions.flatMap((s) => s.exercises)
    .find((e) => e.id === id);

const fact = (over: Partial<NonNullable<CombatInput['diaryFactProgress']>[string]> = {}) => ({
  lastWeight: 100,
  lastReps: 10,
  lastRir: 2,
  date: recentDate,
  topOfRange: true,
  ...over,
});
const factMap = (id: string, over: Parameters<typeof fact>[0] = {}) => ({ [id]: fact(over) });

const planWithRange = (id: string, reps: string): CombatPlan =>
  ({
    weeksData: [{ week: 1, phase: 'gpp', sessions: [{ exercises: [{ id, reps }] }] }],
  }) as unknown as CombatPlan;

const factLines = (plan: CombatPlan) => plan.rationale.filter((r) => r.startsWith('Факт:'));

describe('G13 · combatFactProgress — верх диапазона при RIR<=2', () => {
  it('8 повторов при диапазоне 5-8 и RIR2 → topOfRange', () => {
    const prog = combatFactProgress(planWithRange('bench_bar', '5-8'), [
      { date: recentDate, exerciseId: 'bench_bar', sets: [{ weight: 100, reps: 8, rir: 2 }] },
    ]);
    expect(prog.bench_bar).toMatchObject({
      lastWeight: 100,
      lastReps: 8,
      lastRir: 2,
      date: recentDate,
      topOfRange: true,
    });
  });

  it('RIR3 или 7/8 повторов — не верх диапазона', () => {
    const rir3 = combatFactProgress(planWithRange('bench_bar', '5-8'), [
      { date: recentDate, exerciseId: 'bench_bar', sets: [{ weight: 100, reps: 8, rir: 3 }] },
    ]);
    expect(rir3.bench_bar.topOfRange).toBe(false);
    const seven = combatFactProgress(planWithRange('bench_bar', '5-8'), [
      { date: recentDate, exerciseId: 'bench_bar', sets: [{ weight: 100, reps: 7, rir: 2 }] },
    ]);
    expect(seven.bench_bar.topOfRange).toBe(false);
  });

  it('нет RIR — не верх (не выдумываем отказ), lastRir = -1', () => {
    const prog = combatFactProgress(planWithRange('bench_bar', '5-8'), [
      { date: recentDate, exerciseId: 'bench_bar', sets: [{ weight: 100, reps: 8 }] },
    ]);
    expect(prog.bench_bar.lastRir).toBe(-1);
    expect(prog.bench_bar.topOfRange).toBe(false);
  });

  it('берёт последнюю дату в окне 28д, а не лучшую старую', () => {
    const prog = combatFactProgress(planWithRange('bench_bar', '5-8'), [
      { date: isoDaysAgo(10), exerciseId: 'bench_bar', sets: [{ weight: 100, reps: 8, rir: 1 }] },
      { date: recentDate, exerciseId: 'bench_bar', sets: [{ weight: 90, reps: 6, rir: 1 }] },
    ]);
    expect(prog.bench_bar.lastReps).toBe(6);
    expect(prog.bench_bar.lastWeight).toBe(90);
    expect(prog.bench_bar.topOfRange).toBe(false);
  });

  it('при равных повторах берёт больший вес (топ-сет, не бэкофф)', () => {
    const prog = combatFactProgress(planWithRange('bench_bar', '5-8'), [
      {
        date: recentDate,
        exerciseId: 'bench_bar',
        sets: [
          { weight: 90, reps: 8, rir: 2 },
          { weight: 100, reps: 8, rir: 2 },
          { weight: 105, reps: 6, rir: 2 },
        ],
      },
    ]);
    expect(prog.bench_bar).toMatchObject({ lastWeight: 100, lastReps: 8, topOfRange: true });
  });

  it('холды/время (30с, 20-30с/сторону) — не диапазон повторов: упражнение игнор', () => {
    const prog = combatFactProgress(planWithRange('side_plank', '30с + 30м'), [
      { date: recentDate, exerciseId: 'side_plank', sets: [{ weight: 10, reps: 30, rir: 1 }] },
    ]);
    expect(prog).toEqual({});
  });

  it('живой формат тренировки (exercises + weightKg) нормализуется и находится', () => {
    const prog = combatFactProgress(planWithRange('bench_bar', '5-8'), [
      {
        date: recentDate,
        exercises: [{ exerciseId: 'bench_bar', sets: [{ weightKg: 100, reps: 8, rir: 1 }] }],
      },
    ]);
    expect(prog.bench_bar).toMatchObject({ lastWeight: 100, lastReps: 8, topOfRange: true });
  });

  it('матчит русское имя игрока («Жим лёжа») к id плана bench_bar', () => {
    const logs = [{ date: recentDate, exerciseId: 'Жим лёжа', sets: [{ weight: 100, reps: 8, rir: 2 }] }];
    expect(combatFactProgress(planWithRange('bench_bar', '5-8'), logs).bench_bar).toMatchObject({
      lastWeight: 100,
      lastReps: 8,
      topOfRange: true,
    });
    const byName = [{ date: recentDate, exerciseName: 'Жим лёжа', sets: [{ weight: 100, reps: 8, rir: 2 }] }];
    expect(combatFactProgress(planWithRange('bench_bar', '5-8'), byName).bench_bar).toMatchObject({
      topOfRange: true,
      lastWeight: 100,
    });
  });

  it('rirMissing=true не даёт topOfRange, но вес/повторы остаются якорем факта', () => {
    const prog = combatFactProgress(planWithRange('bench_bar', '5-8'), [
      { date: recentDate, exerciseId: 'bench_bar', sets: [{ weight: 100, reps: 8, rir: 2, rirMissing: true }] },
    ]);
    expect(prog.bench_bar).toMatchObject({
      lastWeight: 100,
      lastReps: 8,
      lastRir: -1,
      topOfRange: false,
    });
    const missingPlan = build({ diaryFactProgress: prog as any });
    expect(exerciseOf(missingPlan, 'bench_bar', 1)?.weight).toBe(100); // шага нет
    const okPlan = build({ diaryFactProgress: factMap('bench_bar') as any });
    expect(exerciseOf(okPlan, 'bench_bar', 1)?.weight).toBe(102.5); // RIR2 → шаг
  });

  it('G13 кап +6% — от pre-meso базы: 100 + факт 105 после мезо-бампа ≤106%, не 107.5', () => {
    const baseInput: CombatInput = {
      ...base,
      workMaxByExercise: { bench_bar: 100 } as any,
      diaryFactProgress: undefined,
    } as CombatInput;
    const prev = buildCombatPlan(baseInput);
    const meso = applyCombatMesocycle(prev, baseInput) as CombatInput;
    expect((meso as any).workMaxByExercise?.bench_bar).toBe(102.5);
    const facts = factMap('bench_bar', { lastWeight: 105, lastReps: 10 }) as any;
    const capped = buildCombatPlan({
      ...meso,
      diaryFactProgress: facts,
      diaryFactBase: { bench_bar: 100 },
    } as CombatInput);
    const cappedWeight = exerciseOf(capped, 'bench_bar', 1)?.weight;
    expect(cappedWeight).toBeLessThanOrEqual(106);
    expect(cappedWeight).toBe(105);
    // без pre-meso базы кап считается от 102.5 и даёт 107.5 — регресс-маркер
    const uncapped = buildCombatPlan({ ...meso, diaryFactProgress: facts } as CombatInput);
    expect(exerciseOf(uncapped, 'bench_bar', 1)?.weight).toBe(107.5);
  });

  it('нет плана/логов/диапазона — {}', () => {
    const logs = [{ date: recentDate, exerciseId: 'bench_bar', sets: [{ weight: 100, reps: 8, rir: 2 }] }];
    expect(combatFactProgress(null, logs)).toEqual({});
    expect(combatFactProgress(planWithRange('bench_bar', '5-8'), [])).toEqual({});
    expect(combatFactProgress(planWithRange('bench_bar', '5-8'), null as any)).toEqual({});
  });
});

describe('G13 · билдер: факт заменяет программную +2%/2 недели', () => {
  it('верх диапазона RIR2: +2.5 кг вместо +2%/2нед, без сложения', () => {
    const old = build();
    const p = build({ diaryFactProgress: factMap('bench_bar') as any });
    // было: W1 100, W3 102.5, W5 105 — теперь шаг факта один и тот же
    expect(exerciseOf(p, 'bench_bar', 1)?.weight).toBe(102.5);
    expect(exerciseOf(p, 'bench_bar', 3)?.weight).toBe(102.5);
    expect(exerciseOf(p, 'bench_bar', 5)?.weight).toBe(102.5);
    expect(exerciseOf(old, 'bench_bar', 5)?.weight).toBe(105);
    const lines = factLines(p);
    expect(lines).toEqual(['Факт: bench_bar верх диапазона при RIR<=2 → +2.5 кг']);
  });

  it('гантель/блок — шаг 2 кг (не 2.5), финальный снап не переокругляет', () => {
    const p = build({ diaryFactProgress: factMap('face_pull', { lastWeight: 30 }) as any });
    // face_pull: cable, 30 кг, диапазон W1 6-10
    expect(exerciseOf(p, 'face_pull', 1)?.weight).toBe(32);
    expect(exerciseOf(p, 'face_pull', 5)?.weight).toBe(32);
    expect(factLines(p)).toEqual(['Факт: face_pull верх диапазона при RIR<=2 → +2 кг']);
  });

  it('кап +6% к базе (шея 10 кг: +2.5 → только 10.5, строка — фактическая +0.5)', () => {
    const p = build({ diaryFactProgress: factMap('neck_harness_ext', { lastWeight: 10, lastReps: 20 }) as any });
    expect(exerciseOf(p, 'neck_harness_ext', 1)?.weight).toBe(10.5);
    expect(exerciseOf(p, 'neck_harness_ext', 5)?.weight).toBe(10.5);
    expect(factLines(p)).toEqual(['Факт: neck_harness_ext верх диапазона при RIR<=2 → +0.5 кг']);
  });

  it('факт-якорь: successive facts двигают вес, но не больше одного шага и идемпотентно', () => {
    // предыдущий факт уже 102.5: билдер не начинает снова от базы 100 + шаг
    const nextFact = build({ diaryFactProgress: factMap('bench_bar', { lastWeight: 102.5 }) as any });
    expect(exerciseOf(nextFact, 'bench_bar', 1)?.weight).toBe(105);
    // тот же факт повторно — тот же вес (не +2.5 ещё раз)
    const repeated = build({ diaryFactProgress: factMap('bench_bar', { lastWeight: 102.5 }) as any });
    expect(exerciseOf(repeated, 'bench_bar', 1)?.weight).toBe(105);
    expect(repeated.id).toBe(nextFact.id);
    // и факт выше капа не откатывается вниз
    const strong = build({ diaryFactProgress: factMap('bench_bar', { lastWeight: 120 }) as any });
    expect(exerciseOf(strong, 'bench_bar', 1)?.weight).toBe(120);
  });

  it('RIR3 / 7 повторов — old behavior (программная прогрессия), строки «Факт» нет', () => {
    const rir3 = combatFactProgress(build(), [
      { date: recentDate, exerciseId: 'bench_bar', sets: [{ weight: 100, reps: 10, rir: 3 }] },
    ]);
    const p3 = build({ diaryFactProgress: rir3 as any });
    expect(exerciseOf(p3, 'bench_bar', 1)?.weight).toBe(100);
    expect(exerciseOf(p3, 'bench_bar', 5)?.weight).toBe(105);
    expect(factLines(p3)).toEqual([]);

    const seven = combatFactProgress(build(), [
      { date: recentDate, exerciseId: 'bench_bar', sets: [{ weight: 100, reps: 7, rir: 2 }] },
    ]);
    const p7 = build({ diaryFactProgress: seven as any });
    expect(exerciseOf(p7, 'bench_bar', 1)?.weight).toBe(100);
    expect(exerciseOf(p7, 'bench_bar', 5)?.weight).toBe(105);
    expect(factLines(p7)).toEqual([]);
  });
});

describe('G13 · гейты: делод/тапер/весогонка/сезон/травма/свой вес/холд/плио', () => {
  it('делод и тапер не бустят (вес как до прогрессии)', () => {
    const p = build({ diaryFactProgress: factMap('bench_bar') as any });
    expect(exerciseOf(p, 'bench_bar', 4)?.weight).toBe(100); // deload
    expect(exerciseOf(p, 'bench_bar', 6)?.weight).toBe(100); // taper
    // рабочие недели при этом получили факт-шаг
    expect(exerciseOf(p, 'bench_bar', 1)?.weight).toBe(102.5);
  });

  it('weight_cut: без буста и без строки «Факт»', () => {
    const cutBase = { ...base, goal: 'weight_cut' as const };
    const old = buildCombatPlan(cutBase);
    const p = buildCombatPlan({
      ...cutBase,
      diaryFactProgress: factMap('bench_bar', { lastWeight: 92.5, lastReps: 8 }) as any,
    });
    expect(exerciseOf(p, 'bench_bar', 1)?.weight).toBe(exerciseOf(old, 'bench_bar', 1)?.weight);
    expect(JSON.stringify(p.weeksData)).toBe(JSON.stringify(old.weeksData));
    expect(factLines(p)).toEqual([]);
  });

  it('in-season: без буста и без строки «Факт» (факт-путь не подменяет неделю)', () => {
    const seasonBase = { ...base, seasonMode: 'in_season' as const };
    const old = buildCombatPlan(seasonBase);
    const p = buildCombatPlan({ ...seasonBase, diaryFactProgress: factMap('bench_bar') as any });
    const weights = (plan: CombatPlan) =>
      plan.weeksData.map((w) => exerciseOf(plan, 'bench_bar', w.week)?.weight ?? null);
    // в сезоне факт не бустит: все недели остаются на весе до прогрессии
    expect(weights(p)).toEqual([100, 100, 100, 100, 100, 100]);
    // старая программная прогрессия в сезоне была — значит гейт действительно что-то отключает
    expect(weights(old)).toContain(105);
    expect(factLines(p)).toEqual([]);
  });

  it('травма (gentle < 1): вес щадящий, факт не добавляется', () => {
    const p = build({
      injuries: [{ location: 'shoulder', severity: 'low' }] as any,
      diaryFactProgress: factMap('bench_bar', { lastWeight: 65 }) as any,
    });
    expect(exerciseOf(p, 'bench_bar', 1)?.weight).toBe(65);
    expect(factLines(p)).toEqual([]);
  });

  it('rtpIncomplete / ACWR dangerous — RIR вынужденно высокий, факт-шага нет', () => {
    const rtp = build({ rtpIncomplete: true, diaryFactProgress: factMap('bench_bar') as any });
    expect(exerciseOf(rtp, 'bench_bar', 1)?.weight).toBe(100);
    expect(factLines(rtp)).toEqual([]);

    const danger = build({
      acwr: { ratio: 1.6, zone: 'dangerous' } as any,
      diaryFactProgress: factMap('bench_bar') as any,
    });
    expect(exerciseOf(danger, 'bench_bar', 1)?.weight).toBe(100);
    expect(factLines(danger)).toEqual([]);
  });

  it('свой вес / холд / плио — вес 0, буста нет', () => {
    const p = build({
      diaryFactProgress: {
        gi_grip_pullup: fact({ lastWeight: 0 }),
        side_plank: fact({ lastWeight: 20, lastReps: 30 }),
        box_jump: fact({ lastWeight: 20, lastReps: 5 }),
      } as any,
    });
    expect(exerciseOf(p, 'gi_grip_pullup', 1)?.weight).toBe(0);
    expect(exerciseOf(p, 'side_plank', 1)?.weight).toBe(0);
    expect(exerciseOf(p, 'box_jump', 1)?.weight).toBe(0);
    expect(factLines(p)).toEqual([]);
  });
});

describe('G13 · мезоцикл: нет двойного бампа факт-упражнения', () => {
  it('hash change + fact: workMax id не бампается, вес растёт ровно на один шаг', () => {
    const prev = build({ workMaxByExercise: { bench_bar: 100 } as any, conditioningMode: 'off' });
    const nextInput = {
      ...base,
      weeks: 8,
      conditioningMode: 'off',
      workMaxByExercise: { bench_bar: 100 },
      diaryFactProgress: factMap('bench_bar'),
    } as CombatInput;
    const meso = applyCombatMesocycle(prev, nextInput);
    // мезоцикл не добавил +2.5 к работе с фактом
    expect((meso as any).workMaxByExercise.bench_bar).toBe(100);
    const p = buildCombatPlan(meso);
    expect(exerciseOf(p, 'bench_bar', 1)?.weight).toBe(102.5);
    expect(exerciseOf(p, 'bench_bar', 5)?.weight).toBe(102.5); // не 105
  });

  it('групповой workMax: мезо-бамп не складывается с фактом (вес не 105)', () => {
    const prev = build({ workMax: { chest: 100 } as any, conditioningMode: 'off' });
    const nextInput = {
      ...base,
      weeks: 8,
      conditioningMode: 'off',
      workMax: { chest: 100 } as any,
      diaryFactProgress: factMap('bench_bar'),
    } as CombatInput;
    const meso = applyCombatMesocycle(prev, nextInput);
    const p = buildCombatPlan(meso);
    expect(exerciseOf(p, 'bench_bar', 1)?.weight).toBe(102.5);
  });
});

describe('G13 · идемпотентность и стабильность плана', () => {
  it('повторная сборка с тем же фактом не бустит второй раз: id и веса те же', () => {
    const facts = factMap('bench_bar') as any;
    const first = build({ diaryFactProgress: facts });
    const second = build({ diaryFactProgress: facts });
    expect(second.id).toBe(first.id);
    expect(JSON.stringify(second.weeksData)).toBe(JSON.stringify(first.weeksData));
    expect(exerciseOf(second, 'bench_bar', 1)?.weight).toBe(102.5);
  });

  it('diaryFactProgress не входит в снимок/id плана', () => {
    const p = build({ diaryFactProgress: factMap('bench_bar') as any });
    const snap = p.inputSnapshot as any;
    expect('diaryFactProgress' in snap).toBe(false);
    expect(JSON.stringify(snap)).not.toContain('diaryFactProgress');
    // id считается по значимым входам, а не по дневниковому кэшу
    expect(p.id).toBe(build().id);
  });

  it('без логов — {} и план байт-в-байт как раньше (id закреплён)', () => {
    const plain = build();
    const emptyFact = combatFactProgress(plain, []);
    expect(emptyFact).toEqual({});
    const withEmpty = build({ diaryFactProgress: emptyFact as any });
    expect(withEmpty.id).toBe(plain.id);
    expect(JSON.stringify(withEmpty.weeksData)).toBe(JSON.stringify(plain.weeksData));
    // пин конфигурации: base (mma/power/intermediate/6×3/80кг/workMax chest 100)
    expect(plain.id).toBe('cb_1d87lwp');
  });
});

describe('G13 · плановая прогрессия +2%/2нед и шаг снаряда', () => {
  const stepLines = (plan: CombatPlan) =>
    plan.rationale.filter((r) => r.startsWith('📈 Прогрессия упирается в шаг снаряда:'));

  it('24 кг гантель остаётся 24 из-за стойки [20,24,28] — rationale называет id', () => {
    const p = build({
      equipment: ['dumbbell'],
      equipmentInventory: { dbSteps: [20, 24, 28] },
    });
    expect(exerciseOf(p, 'goblet_squat', 1)?.weight).toBe(24);
    expect(exerciseOf(p, 'goblet_squat', 3)?.weight).toBe(24);
    expect(exerciseOf(p, 'goblet_squat', 5)?.weight).toBe(24);
    const lines = stepLines(p);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('goblet_squat');
    expect(lines[0]).toContain('укажите точный workMax или следующий вес в инвентаре');
  });

  it('стойка [20,22,24,26]: при множителе 1.06 (нед 7) прогрессия доходит до 26', () => {
    const p = build({
      weeks: 10,
      equipment: ['dumbbell'],
      equipmentInventory: { dbSteps: [20, 22, 24, 26] },
    });
    expect(exerciseOf(p, 'goblet_squat', 3)?.weight).toBe(24);
    expect(exerciseOf(p, 'goblet_squat', 7)?.weight).toBe(26);
  });

  it('штанга 2.5 кг идёт штатно — строки про шаг снаряда нет', () => {
    const p = build({ equipment: ['barbell'] });
    expect(exerciseOf(p, 'bench_bar', 3)?.weight).toBe(102.5);
    expect(exerciseOf(p, 'bench_bar', 5)?.weight).toBe(105);
    expect(stepLines(p)).toEqual([]);
  });

  it('weight_cut: прогрессия не применяется — строки нет', () => {
    const p = build({
      goal: 'weight_cut',
      equipment: ['dumbbell'],
      equipmentInventory: { dbSteps: [20, 24, 28] },
    });
    expect(stepLines(p)).toEqual([]);
  });

  it('тапер-неделя: прогрессия не применяется — строки нет', () => {
    const p = build({
      goal: 'camp',
      weeks: 3,
      equipment: ['dumbbell'],
      equipmentInventory: { dbSteps: [20, 24, 28] },
    });
    expect(p.weeksData.find((w) => w.week === 3)?.taper).toBe(true);
    expect(stepLines(p)).toEqual([]);
  });

  it('делод-неделя: прогрессия не применяется — строки нет', () => {
    const p = build({
      weeks: 4,
      periodizationModel: 'conjugate',
      equipment: ['dumbbell'],
      equipmentInventory: { dbSteps: [20, 24, 28] },
    } as any);
    expect(p.weeksData.find((w) => w.week === 3)?.deload).toBe(true);
    expect(stepLines(p)).toEqual([]);
  });
});
