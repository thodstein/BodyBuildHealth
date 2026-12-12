/**
 * combat-pro7-engine-gaps.test.ts — PRO-7: пробелы движка, не видимые на экране.
 *
 * 1) `combatPlanId` не хэшировал VBT-входы (`velocityLossPct`,
 *    `velocityLossPerLift`, `vbtHistory`), хотя билдер по ним меняет RIR/вес:
 *    две материально разные сборки получали один id, `saveCombatPlan` затирал историю.
 * 2) Легаси-план без `impactLoad` после правок навсегда оставался без сводки:
 *    `recomputeImpactLoad` выходил по `if (!plan?.impactLoad) return;`.
 * 3) `jumpSets` считал только 3 прыжка (= plyoSets), а `med_ball_slam` не входил
 *    никуда, хотя `lowImpactMode` его запрещает. Теперь jumpSets — ВСЕ
 *    HIGH_IMPACT_IDS (прыжки + слэм), plyoSets — только прыжковое плио.
 * 4) Текстовый отчёт не нёс сводку PRO-6 (ударная нагрузка/режим/раскладка КБЖУ).
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan, combatPlanId } from '../combat-builder.engine';
import { buildCombatReport, finalizeCombatPlan, recomputeImpactLoad } from '../combat-finalize.engine';
import { HIGH_IMPACT_IDS } from '../combat-selection';
import { weekGroupSets } from '../combat-groups';
import { buildMealSchedule } from '../combat-meal-schedule';
import { weightCutNutritionForWeek } from '../combat-weight-cut.engine';
import type { CombatInput, CombatPlan } from '../combat.types';

const base: CombatInput = {
  discipline: 'mma',
  goal: 'power',
  level: 'intermediate',
  weeks: 6,
  daysPerWeek: 3,
  bodyweight: 80,
  conditioningMode: 'auto',
} as CombatInput;

const build = (over: Partial<CombatInput> = {}) =>
  finalizeCombatPlan(buildCombatPlan({ ...base, ...over } as CombatInput));

const raw = (over: Partial<CombatInput> = {}) => buildCombatPlan({ ...base, ...over } as CombatInput);

const factPlyoSets = (plan: CombatPlan) => plan.weeksData.reduce((s, wk) => s + weekGroupSets(wk.sessions, 'plyo'), 0);

const factJumpSets = (plan: CombatPlan) => {
  const ids = new Set<string>(HIGH_IMPACT_IDS);
  return plan.weeksData.reduce(
    (s, wk) =>
      s +
      wk.sessions.reduce(
        (a, sess) => a + sess.exercises.filter((e) => ids.has(e.id)).reduce((x, e) => x + e.sets, 0),
        0,
      ),
    0,
  );
};

/** VBT-лог: убывающая скорость (реальная потеря к последнему подходу). */
const hist = (vels: number[], liftId = 'squat') =>
  vels.map((velocity, i) => ({ liftId, velocity, date: `2026-01-${String(i + 1).padStart(2, '0')}` }));

describe('PRO-7.1 — combatPlanId учитывает VBT-входы (тихая потеря истории)', () => {
  it('только velocityLossPct → разные id; идентичный вход → один id', () => {
    // 15% и 30% дают разный RIR/вес в билдере: материально разные планы
    const light = build({ velocityLossPct: 15 });
    const heavy = build({ velocityLossPct: 30 });
    expect(light.id).not.toBe(heavy.id);
    expect(build({ velocityLossPct: 30 }).id).toBe(heavy.id);
  });

  it('только vbtHistory → разные id; порядок записей не меняет id', () => {
    const dropping = hist([1.0, 0.95, 0.9, 0.85, 0.8, 0.7]);
    const steady = hist([1.0, 1.0, 1.0, 1.0, 1.0, 1.0]);
    const withDrop = build({ vbtHistory: dropping as any });
    const withSteady = build({ vbtHistory: steady as any });
    expect(withDrop.id).not.toBe(withSteady.id);
    // канон — отсортированные пары exercise|date|velocity: тот же лог в другом порядке = тот же план
    expect(build({ vbtHistory: [...dropping].reverse() as any }).id).toBe(withDrop.id);
  });

  it('только velocityLossPerLift → разные id; порядок ключей не меняет id', () => {
    const light = build({ velocityLossPerLift: { squat: 15 } as any });
    const heavy = build({ velocityLossPerLift: { squat: 30 } as any });
    expect(light.id).not.toBe(heavy.id);
    expect(build({ velocityLossPerLift: { bench_bar: 20, squat: 30 } as any }).id).toBe(
      build({ velocityLossPerLift: { squat: 30, bench_bar: 20 } as any }).id,
    );
  });

  it('пустые/неположительные VBT-значения не меняют id (билдер их игнорирует)', () => {
    const plain = build();
    expect(build({ velocityLossPct: 0, vbtHistory: [] as any, velocityLossPerLift: {} as any }).id).toBe(plain.id);
    expect(build({ velocityLossPerLift: { squat: 0 } as any }).id).toBe(plain.id);
    // прямой вызов канона: отсутствие входа = явный null (ключей в хэше нет)
    expect(combatPlanId({ ...base, velocityLossPct: null, vbtHistory: null, velocityLossPerLift: null })).toBe(
      combatPlanId(base),
    );
  });
});

describe('PRO-7.2 — легаси-план без impactLoad получает сводку с нуля', () => {
  it('finalize считает plyo/jump/perWeek по факту недель, hard spar — из входа', () => {
    const plan = raw({
      fightStyle: 'striker',
      sparringLoad: { hardSparSessions: 2, techSparSessions: 0, wrestlingSessions: 0 } as any,
    });
    delete (plan as any).impactLoad;
    const done = finalizeCombatPlan(plan);

    expect(done.impactLoad).toBeTruthy();
    expect(done.impactLoad!.plyoSets).toBe(factPlyoSets(done));
    expect(done.impactLoad!.jumpSets).toBe(factJumpSets(done));
    expect(done.impactLoad!.hardSparSessions).toBe(2);
    expect(done.impactLoad!.perWeek).toEqual(done.weeksData.map((wk) => weekGroupSets(wk.sessions, 'plyo')));
    expect(done.impactLoad!.perWeek.length).toBe(done.weeks);
  });

  it('без спарринг-входа hard spar = 0, сводка всё равно создаётся (не null)', () => {
    const plan = raw();
    delete (plan as any).impactLoad;
    const done = finalizeCombatPlan(plan);
    expect(done.impactLoad).toBeTruthy();
    expect(done.impactLoad!.hardSparSessions).toBe(0);
  });
});

describe('PRO-7.3 — plyoSets = прыжки, jumpSets = ударные сеты (прыжки + слэм)', () => {
  const manualSlam = () => ({
    id: 'med_ball_slam',
    name: 'Слэм медбола',
    group: 'core',
    pattern: 'rotation',
    role: 'accessory',
    character: 'памп',
    sets: 3,
    reps: '10',
    rir: 2,
    weight: 6,
    workSets: [
      { reps: 10, rir: 2, weight: 6 },
      { reps: 10, rir: 2, weight: 6 },
      { reps: 10, rir: 2, weight: 6 },
    ],
    tempo: 'X-0-X-0',
    restSeconds: 60,
  });

  it('билдер считает jumpSets по всем HIGH_IMPACT_IDS, plyoSets — по группе plyo', () => {
    const plan = raw({ fightStyle: 'striker' });
    expect(plan.impactLoad).toBeTruthy();
    expect(plan.impactLoad!.plyoSets).toBe(factPlyoSets(plan));
    expect(plan.impactLoad!.jumpSets).toBe(factJumpSets(plan));
    expect(plan.impactLoad!.jumpSets).toBeGreaterThanOrEqual(plan.impactLoad!.plyoSets);
  });

  it('med_ball_slam в прыжки не входит: без слэма jumpSets = plyoSets, со слэмом — больше', () => {
    const plan = build();
    // базовый план без слэма — «ударные» и «прыжковые» сеты совпадают
    const noSlam = {
      ...plan,
      weeksData: plan.weeksData.map((wk) => ({
        ...wk,
        sessions: wk.sessions.map((s) => ({
          ...s,
          exercises: s.exercises.filter((e) => e.id !== 'med_ball_slam'),
        })),
      })),
    } as CombatPlan;
    recomputeImpactLoad(noSlam);
    expect(noSlam.impactLoad!.jumpSets).toBe(noSlam.impactLoad!.plyoSets);

    // ручная вставка слэма: он HIGH_IMPACT_ID, но НЕ plyo → ударных больше на его сеты
    const withSlam = {
      ...noSlam,
      weeksData: noSlam.weeksData.map((wk) => ({
        ...wk,
        sessions: wk.sessions.map((s) => ({ ...s, exercises: [...s.exercises] })),
      })),
    } as CombatPlan;
    withSlam.weeksData[0].sessions[0].exercises.push(manualSlam() as any);
    recomputeImpactLoad(withSlam);
    expect(withSlam.impactLoad!.jumpSets - withSlam.impactLoad!.plyoSets).toBe(3);
    expect(withSlam.impactLoad!.jumpSets).toBeGreaterThan(withSlam.impactLoad!.plyoSets);
    // plyoSets от слэма не вырос
    expect(withSlam.impactLoad!.plyoSets).toBe(noSlam.impactLoad!.plyoSets);
  });
});

describe('PRO-7.4 — текстовый отчёт несёт сводку PRO-6 (только при наличии данных)', () => {
  it('impact + режим + раскладка КБЖУ недели 1 — реальные числа движка', () => {
    const plan = build({
      goal: 'weight_cut',
      weightCutKg: 4,
      weeks: 6,
      sex: 'male',
      sparringLoad: { hardSparSessions: 2, techSparSessions: 0, wrestlingSessions: 0 } as any,
      lowImpactMode: true,
    });
    const txt = buildCombatReport(plan);

    expect(txt).toContain(
      `Ударная нагрузка: ударных сетов ${plan.impactLoad!.jumpSets} (прыжки ${plan.impactLoad!.plyoSets}) · hard spar 2/нед (из входа) · без порога`,
    );
    expect(txt).toContain('Режим: меньше ударной нагрузки');
    expect(txt).toContain('Раскладка КБЖУ (неделя 1, пример): ');

    // числа раскладки = buildMealSchedule от КБЖУ протокола, без «типичных» граммов
    const proto = (plan.inputSnapshot as any).weightCutProtocol;
    const nut = weightCutNutritionForWeek(1, plan.weeks, proto, 80, 'male');
    expect(nut.kcal).not.toBeNull();
    const fatG = Math.round((nut.kcal! - nut.proteinG! * 4 - nut.carbsG! * 4) / 9);
    const schedule = buildMealSchedule({ kcal: nut.kcal!, proteinG: nut.proteinG!, carbsG: nut.carbsG!, fatG })!;
    expect(schedule).toBeTruthy();
    const b = schedule.slots[0];
    expect(txt).toContain(`${b.title} ${b.time} — ${b.kcal} ккал Б${b.proteinG} Ж${b.fatG} У${b.carbsG}`);
    expect(txt).not.toContain('undefined');
    expect(txt).not.toContain('NaN');
  });

  it('без impactLoad/режима/протокола строк нет', () => {
    const plan = build();
    const stripped = {
      ...plan,
      impactLoad: null,
      inputSnapshot: { ...(plan.inputSnapshot as any), weightCutProtocol: null, lowImpactMode: undefined },
    } as CombatPlan;
    const txt = buildCombatReport(stripped);
    expect(txt).not.toContain('Ударная нагрузка:');
    expect(txt).not.toContain('Режим: меньше ударной нагрузки');
    expect(txt).not.toContain('Раскладка КБЖУ');
  });

  it('легаси weight_cut без протокола в снимке: раскладки нет (не выдумываем КБЖУ)', () => {
    const plan = build({ goal: 'weight_cut', weightCutKg: 4, weeks: 6 });
    expect((plan.inputSnapshot as any).weightCutProtocol).toBeTruthy();
    (plan.inputSnapshot as any).weightCutProtocol = null;
    expect(buildCombatReport(plan)).not.toContain('Раскладка КБЖУ');
  });
});
