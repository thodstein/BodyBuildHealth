/**
 * combat-pro4-review-fixes.test.ts — review-фиксы PRO-4 (ревью прошлого раунда).
 *
 *  1. BLOCKER: `combatPlanId` не различал taperWeeks/favorite/excluded/avoidAxial/
 *     mobility/travel/cycle/course/sleep/stress/labMrv/calorie/protein/bodyFat/
 *     leanMass; массивы хэшировались в порядке вставки, а daysPerWeek — сырым
 *     (5 и 4 давали разные id при одинаковом плане). Канонический сериализатор.
 *  2. MAJOR: severity весогонки выводилась из подстрок текста ('врач' и т.п.),
 *     из-за чего same-day >3кг (ошибка ISSN) уходила в warning и план не
 *     блокировался. Теперь severity — только из аудита.
 *  3. MAJOR: окно весогонки считалось по длине плана, а не по неделе боя —
 *     при плане 8 нед и бое в 5-й «fight_week» попадал на 8-ю (после боя).
 *  4. MINOR: combatMesocycleHash чувствителен к порядку ключей workMax*.
 *  5. MINOR: в тапере/делоде оставались советы «добавьте изометрию»/«core anti».
 *  6. MINOR: cluster оставлял заголовочный RIR (сеты 2, ex.rir — прежний).
 *  7. MINOR: «объём не снижен» при наличии протокола весогонки (объём режется).
 *  8. MINOR: тоннаж графика оценивался weight×sets×max(reps), а не totalTonnage.
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { combatMesocycleHash } from '../combat-mesocycle';
import { applyCombatIntensity } from '../combat-intensity';
import { buildCampSeries } from '../combat-graphs';
import { buildWeightCutProtocol } from '../combat-weight-cut.engine';
import type { CombatInput } from '../combat.types';

const START = '2026-01-05';
const base: CombatInput = {
  discipline: 'mma',
  goal: 'power',
  level: 'intermediate',
  weeks: 6,
  daysPerWeek: 3,
  bodyweight: 80,
  startDate: START,
} as CombatInput;

const build = (over: Partial<CombatInput> = {}) => buildCombatPlan({ ...base, ...over } as CombatInput);

function iso(offsetDays: number): string {
  const d = new Date(`${START}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

const allEx = (plan: ReturnType<typeof buildCombatPlan>) =>
  plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises));

describe('1. id различает значимые входы (BLOCKER)', () => {
  it('taperWeeks 1 vs 2', () => {
    expect(build({ taperWeeks: 1 }).id).not.toBe(build({ taperWeeks: 2 }).id);
  });

  it('favoriteExercises [a] vs [b]', () => {
    expect(build({ favoriteExercises: ['a'] }).id).not.toBe(build({ favoriteExercises: ['b'] }).id);
  });

  it('avoidAxialLoad true vs false', () => {
    expect(build({ avoidAxialLoad: true }).id).not.toBe(build({ avoidAxialLoad: false }).id);
  });

  it('mobilityRestrictions [knee] vs []', () => {
    expect(build({ mobilityRestrictions: ['knee'] }).id).not.toBe(build({ mobilityRestrictions: [] }).id);
  });

  it('travel/cycle/course/sleep/stress/labMrv/calorie/protein/bodyFat/leanMass — все в id', () => {
    const variants: Array<Partial<CombatInput>> = [
      { travelMode: 'hotel' },
      { cyclePhase: 'luteal' },
      { courseIntensity: 'heavy' },
      { sleepHours: 5 },
      { stressLevel: 9 },
      { labMrvMultiplier: 1.2 },
      { calorieSurplus: 300 },
      { proteinPerKg: 1.6 },
      { bodyFat: 14 },
      { leanMass: 66 },
    ];
    const baseId = build().id;
    for (const v of variants) {
      expect(build(v).id, Object.keys(v)[0]).not.toBe(baseId);
    }
  });

  it('excludedExercises тоже различаются', () => {
    expect(build({ excludedExercises: ['squat'] }).id).not.toBe(build({ excludedExercises: ['bench_bar'] }).id);
  });

  it('порядок equipment не меняет id (массив — множество)', () => {
    const a = build({ equipment: ['barbell', 'cable'] });
    const b = build({ equipment: ['cable', 'barbell'] });
    expect(a.id).toBe(b.id);
  });

  it('порядок injuries не меняет id, но exclude-флаг — меняет', () => {
    const a = build({
      injuries: [
        { location: 'knee', severity: 'medium', mode: 'graded' },
        { location: 'shoulder', severity: 'high', mode: 'exclude' },
      ],
    } as any);
    const b = build({
      injuries: [
        { location: 'shoulder', severity: 'high', mode: 'exclude' },
        { location: 'knee', severity: 'medium', mode: 'graded' },
      ],
    } as any);
    expect(a.id).toBe(b.id);
    const c = build({ injuries: [{ location: 'knee', severity: 'medium', mode: 'graded', exclude: true }] } as any);
    const d = build({ injuries: [{ location: 'knee', severity: 'medium', mode: 'graded', exclude: false }] } as any);
    expect(c.id).not.toBe(d.id);
  });

  it('daysPerWeek 5 и 4 клампятся в 4 → один id; sleepHours 5 vs 8 — разные', () => {
    expect(build({ daysPerWeek: 5 }).id).toBe(build({ daysPerWeek: 4 }).id);
    expect(build({ sleepHours: 5 }).id).not.toBe(build({ sleepHours: 8 }).id);
  });
});

describe('2. severity весогонки — из аудита, а не из подстрок', () => {
  it('same-day >3кг (ошибка ISSN) блокирует план, а не уходит в warning', () => {
    // weightCutKg НЕ задан — P1-гейт same-day молчит, значит сигнал может прийти
    // только из аудита протокола. Было: warning (в тексте нет 'врач'/'короче протокола').
    const proto = {
      targetLossKg: 4,
      weeksOut: 8,
      waterMode: 'stable',
      sodiumMode: 'stable',
      carbMode: 'stable',
      weighInType: 'same_day_2h',
    } as any;
    const plan = build({ goal: 'camp', weightCutProtocol: proto });
    const errors = plan.validation?.errors || [];
    const warnings = plan.validation?.warnings || [];
    expect(errors.some((e) => e.includes('Same-day'))).toBe(true);
    expect(warnings.some((w) => w.includes('Same-day'))).toBe(false);
  });

  it('«>5кг при <8 нед» — теперь error (мед-гейт обязан блокировать)', () => {
    const proto = {
      targetLossKg: 6,
      weeksOut: 6,
      waterMode: 'stable',
      sodiumMode: 'stable',
      carbMode: 'stable',
    } as any;
    const plan = build({ goal: 'weight_cut', weeks: 6, weightCutKg: 6, weightCutProtocol: proto });
    expect((plan.validation?.errors || []).some((e) => e.includes('≥8 нед'))).toBe(true);
    expect((plan.validation?.warnings || []).some((w) => w.includes('≥8 нед'))).toBe(false);
  });
});

describe('3. окно весогонки = неделя боя, а не длина плана', () => {
  // план 8 нед, бой в неделе 5: старт 05.01 + 4*7+5 дней = 05.01 + 33
  const fightDate = iso(4 * 7 + 5);
  const proto = buildWeightCutProtocol(5, { startWeightKg: 80 })!;
  const plan = build({
    weeks: 8,
    goal: 'power',
    weightCutKg: 5,
    weightCutProtocol: proto,
    fightDate,
    taperWeeks: 1,
  });

  it('неделя 5 — fight_week (комментарий), недели 6-8 — обычные', () => {
    const wk5 = plan.weeksData.find((w) => w.week === 5)!;
    expect(wk5.sessions.flatMap((s) => s.exercises).some((e) => e.comment?.includes('Fight week'))).toBe(true);
    for (const week of [6, 7, 8]) {
      const exs = plan.weeksData.find((w) => w.week === week)!.sessions.flatMap((s) => s.exercises);
      expect(
        exs.some((e) => e.comment?.includes('Fight week') || e.comment?.includes('Весогонка тапер')),
        `нед ${week}`,
      ).toBe(false);
    }
  });

  it('rationale называет окно 5 нед («в плане 5нед»), а не 8', () => {
    const line = plan.rationale.find((r) => r.includes('Протокол весогонки'))!;
    expect(line).toContain('в плане 5нед');
  });
});

describe('4. combatMesocycleHash не зависит от порядка ключей workMax*', () => {
  it('переставленные карты → один хэш', () => {
    const a = combatMesocycleHash({
      ...base,
      workMax: { chest: 100, back: 140 } as any,
      workMaxByExercise: { bench_bar: 100, squat: 150 } as any,
    } as CombatInput);
    const b = combatMesocycleHash({
      ...base,
      workMax: { back: 140, chest: 100 } as any,
      workMaxByExercise: { squat: 150, bench_bar: 100 } as any,
    } as CombatInput);
    expect(a).toBe(b);
  });
});

describe('5. в тапере/делоде нет советов «добавьте объём»', () => {
  it('мультипланарность и core anti: факт без «добавьте»; на обычной неделе — с советом', () => {
    const plan = buildCombatPlan({
      ...base,
      weeks: 6,
      fightDate: iso(6 * 7 - 1),
      taperWeeks: 1,
    } as CombatInput);
    const fw = 6;
    // ломаем мультипланарность и core в боевой неделе и в обычной (нед 2)
    for (const week of [2, fw]) {
      const wk = plan.weeksData.find((w) => w.week === week)!;
      for (const sess of wk.sessions) {
        sess.exercises = sess.exercises.filter((e) => !e.id.includes('neck') || e.id === 'neck_harness_ext');
        sess.exercises = sess.exercises.filter(
          (e) =>
            ![
              'deadbug',
              'hollow_hold',
              'side_plank',
              'ab_wheel',
              'copenhagen_plank',
              'pallof_rotation_press',
              'suitcase_carry',
            ].includes(e.id),
        );
      }
    }
    const fin = finalizeCombatPlan(plan);
    const warnings = fin.validation?.warnings || [];
    expect(
      warnings.some((w) => w.startsWith(`Нед ${fw}:`) && w.includes('добавьте изометрию')),
      'тапер',
    ).toBe(false);
    expect(
      warnings.some((w) => w.startsWith(`Нед ${fw}:`) && w.includes('добавьте deadbug')),
      'тапер',
    ).toBe(false);
    expect(
      warnings.some((w) => w.startsWith('Нед 2:') && w.includes('добавьте изометрию')),
      'обычная',
    ).toBe(true);
    expect(
      warnings.some((w) => w.startsWith('Нед 2:') && w.includes('добавьте deadbug')),
      'обычная',
    ).toBe(true);
  });
});

describe('6. cluster синхронизирует заголовочный RIR', () => {
  it('у затронутого упражнения ex.rir === 2 и все сеты 2', () => {
    const plan = build();
    applyCombatIntensity(plan as any, 'cluster');
    const hit = allEx(plan).find(
      (e) =>
        ['squat', 'bench_bar', 'row_bar', 'trap_bar_dead', 'push_press'].includes(e.id) &&
        e.comment?.includes('Cluster'),
    );
    expect(hit).toBeTruthy();
    expect(hit!.rir).toBe(2);
    expect(hit!.workSets.every((s) => s.rir === 2)).toBe(true);
  });
});

describe('7. «объём не снижен» не врёт при наличии протокола', () => {
  const proto = buildWeightCutProtocol(5, { startWeightKg: 80 })!;
  it('goal camp + протокол → нет строки; без протокола — есть', () => {
    const withProto = build({ goal: 'camp', weightCutKg: 5, weightCutProtocol: proto });
    expect((withProto.validation?.warnings || []).some((w) => w.includes('объём не снижен'))).toBe(false);
    const withoutProto = build({ goal: 'camp', weightCutKg: 5 });
    expect((withoutProto.validation?.warnings || []).some((w) => w.includes('объём не снижен'))).toBe(true);
  });
});

describe('8. тоннаж графика = фактическому totalTonnage', () => {
  it('каждая неделя серии совпадает с wk.totalTonnage', () => {
    const plan = finalizeCombatPlan(build());
    const series = buildCampSeries(plan);
    for (const p of series.points) {
      const wk = plan.weeksData.find((w) => w.week === p.week)!;
      expect(p.tonnage, `нед ${p.week}`).toBe(Math.round(wk.totalTonnage as number));
    }
  });
});
