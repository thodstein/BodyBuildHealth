import { describe, it, expect } from 'vitest';
import { replanArmMesoFromFact, armReplanLines } from '../arm-replan.engine';
import { replanArmMesoFromFact as replanFromIndex, armReplanLines as linesFromIndex } from '../index';
import type { ArmDiarySessionFact, ArmPlan } from '../arm-types';

const PRON = 'Пронация на блоке (90)';
const WRIST = 'Сгибание кисти';
const START = '2026-01-05'; // понедельник

function makeWeek(week: number): any {
  return {
    week,
    phase: 'accumulation',
    sessions: [
      {
        day: 1,
        weekOffset: week - 1,
        character: 'тяж',
        sessionTag: 'TableHeavy',
        durationMin: 45,
        exercises: [
          {
            muscle: 'pronators',
            name: PRON,
            exerciseId: 'pron_90',
            role: 'primary',
            character: 'тяж',
            sets: 3,
            repsRange: [8, 10],
            rir: 2,
            workSets: [
              { reps: 8, rir: 2, weight: 82 },
              { reps: 8, rir: 2, weight: 82 },
              { reps: 8, rir: 2, weight: 82 },
            ],
          },
          {
            muscle: 'wrist_flexors',
            name: WRIST,
            exerciseId: 'wrist_curl_db',
            role: 'accessory',
            character: 'памп',
            sets: 2,
            repsRange: [10, 12],
            rir: 2,
            workSets: [
              { reps: 10, rir: 2, weight: 30 },
              { reps: 10, rir: 2, weight: 30 },
            ],
          },
        ],
      },
    ],
  };
}

function makePlan(weekCount = 4): ArmPlan {
  const weeks: any[] = [];
  for (let w = 1; w <= weekCount; w++) weeks.push(makeWeek(w));
  return {
    pattern: { id: 'arm_3_full', name: 'Test', sessionsPerRotation: 3, rotationDays: 7, schedule: [] } as any,
    weeks,
    rotationMuscleVolume: { pronators: 12, wrist_flexors: 8 },
    rationale: ['Исходное обоснование.'],
    level: 'intermediate',
    discipline: 'armwrestling',
    technique: 'balanced',
    goal: 'strength',
    mrvByMuscle: { pronators: 14, wrist_flexors: 14 },
    inputSnapshot: {
      discipline: 'armwrestling',
      patternId: 'arm_3_full',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: weekCount,
      planStartWeek: START,
      workMax: { pronators: 100, wrist_flexors: 40 },
      progressionStyle: 'auto',
    },
  } as ArmPlan;
}

function fact(
  date: string,
  exercises: Array<{
    name: string;
    sets: Array<{ reps?: number; rir?: number; weightKg?: number; rpe?: number }>;
  }>,
): ArmDiarySessionFact {
  return {
    date,
    exercises: exercises.map((e) => ({ exerciseName: e.name, sets: e.sets })),
  };
}

/** Неделя 1 (2026-01-05..01-11): 3/3 сета, RIR 3 против цели 2 → ahead. */
const aheadFacts: ArmDiarySessionFact[] = [
  fact('2026-01-06', [
    {
      name: PRON,
      sets: [
        { reps: 10, rir: 3, weightKg: 82 },
        { reps: 10, rir: 3, weightKg: 82 },
        { reps: 10, rir: 3, weightKg: 82 },
      ],
    },
  ]),
];

describe('arm-replan: замороженный префикс и календарный fromWeek', () => {
  it('по умолчанию fromWeek — первая незавершённая неделя по planStartWeek/todayIso', () => {
    const plan = makePlan(4);
    const snapshot = JSON.parse(JSON.stringify(plan));
    // 2026-01-18 — конец недели 2 (01-12..01-18): недели 1–2 завершены → fromWeek 3.
    const res = replanArmMesoFromFact(plan, aheadFacts, { todayIso: '2026-01-18' });
    expect(res.fromWeek).toBe(3);
    expect(res.frozenWeeks).toBe(2);
    expect(res.rebuiltWeeks).toBe(2);
    expect(res.changed).toBe(true);
    // Прожитые недели байт-в-байт, входной план не мутирован.
    expect(res.plan.weeks.slice(0, 2)).toEqual(plan.weeks.slice(0, 2));
    expect(plan).toEqual(snapshot);
    expect(res.plan.weeks).toHaveLength(4);
    // Недели 3–4 получили шаг веса, недели 1–2 — нет.
    expect(res.plan.weeks[0].sessions[0].exercises[0].workSets[0].weight).toBe(82);
    expect(res.plan.weeks[2].sessions[0].exercises[0].workSets[0].weight).toBeGreaterThan(82);
  });

  it('до старта плана fromWeek = 1, после конца плана — no-op', () => {
    const plan = makePlan(4);
    const before = replanArmMesoFromFact(plan, aheadFacts, { todayIso: '2026-01-04' });
    expect(before.fromWeek).toBe(1);
    expect(before.frozenWeeks).toBe(0);
    expect(before.changed).toBe(true);
    expect(before.rebuiltWeeks).toBe(4);

    const after = replanArmMesoFromFact(plan, aheadFacts, { todayIso: '2026-02-10' });
    expect(after.fromWeek).toBe(5);
    expect(after.changed).toBe(false);
    expect(after.changes).toEqual([]);
    expect(after.plan).toEqual(plan);
  });

  it('keepFrozen: false пересчитывает с первой недели без заморозки', () => {
    const plan = makePlan(4);
    const res = replanArmMesoFromFact(plan, aheadFacts, { keepFrozen: false, todayIso: '2026-01-18' });
    expect(res.fromWeek).toBe(1);
    expect(res.frozenWeeks).toBe(0);
    expect(res.rebuiltWeeks).toBe(4);
    expect(res.plan.weeks[0].sessions[0].exercises[0].workSets[0].weight).toBeGreaterThan(82);
  });
});

describe('arm-replan: факт ahead / behind / missed', () => {
  it('ahead → шаг веса вперёд на остаток, sets === workSets, rationale в плане', () => {
    const plan = makePlan(4);
    const res = replanArmMesoFromFact(plan, aheadFacts, { fromWeek: 2 });
    expect(res.fromWeek).toBe(2);
    expect(res.frozenWeeks).toBe(1);
    expect(res.rebuiltWeeks).toBe(3);
    expect(res.changed).toBe(true);
    expect(res.changes.join(' ')).toContain('вес');
    expect(res.rationale.join(' ')).toContain('Пересчёт с недели 2 по факту');
    expect(res.plan.rationale.join(' ')).toContain('Пересчёт с недели 2 по факту');

    const frozenPron = res.plan.weeks[0].sessions[0].exercises[0];
    expect(frozenPron.workSets[0].weight).toBe(82);
    for (const wk of res.plan.weeks.slice(1)) {
      const ex = wk.sessions[0].exercises[0];
      expect(ex.workSets.every((ws: any) => ws.weight > 82)).toBe(true);
      expect(ex.workSets.every((ws: any) => ws.weight <= 100)).toBe(true);
      expect(ex.sets).toBe(ex.workSets.length);
    }
    // Упражнение без факта (wrist) не трогаем.
    expect(res.plan.weeks[1].sessions[0].exercises[1].workSets[0].weight).toBe(30);
    // armReplanLines = rationale + changes.
    expect(armReplanLines(res)).toEqual([...res.rationale, ...res.changes]);
  });

  it('behind и missed → вес без накрутки, RIR+1 (кап 5), префикс не тронут', () => {
    const behindFacts: ArmDiarySessionFact[] = [
      fact('2026-01-06', [
        {
          name: PRON,
          sets: [
            { reps: 8, rir: 1 },
            { reps: 8, rir: 1 },
            { reps: 8, rir: 1 },
          ],
        },
      ]),
    ];
    const rb = replanArmMesoFromFact(makePlan(4), behindFacts, { fromWeek: 2 });
    expect(rb.changed).toBe(true);
    const w2b = rb.plan.weeks[1].sessions[0].exercises[0];
    expect(w2b.workSets.every((ws: any) => ws.weight === 82)).toBe(true);
    expect(w2b.rir).toBe(3);
    expect(w2b.workSets.every((ws: any) => ws.rir === 3)).toBe(true);
    expect(rb.plan.weeks[0].sessions[0].exercises[0].rir).toBe(2);
    expect(rb.changes.join(' ')).toContain('RIR+1');

    const missedFacts: ArmDiarySessionFact[] = [
      fact('2026-01-06', [
        {
          name: PRON,
          sets: [
            { reps: 8, rir: 2 },
            { reps: 8, rir: 2 },
          ],
        },
      ]),
    ];
    const rm = replanArmMesoFromFact(makePlan(4), missedFacts, { fromWeek: 2 });
    expect(rm.changed).toBe(true);
    const w2m = rm.plan.weeks[1].sessions[0].exercises[0];
    expect(w2m.workSets.every((ws: any) => ws.weight === 82)).toBe(true);
    expect(w2m.rir).toBe(3);
    expect(rm.changes.join(' ')).toContain('RIR+1');
  });

  it('RIR-практика не превышает кап 5', () => {
    const plan = makePlan(4);
    plan.weeks[0].sessions[0].exercises[0].rir = 5;
    for (const ws of plan.weeks[0].sessions[0].exercises[0].workSets) ws.rir = 5;
    const behindFacts: ArmDiarySessionFact[] = [
      fact('2026-01-06', [
        {
          name: PRON,
          sets: [
            { reps: 8, rir: 1 },
            { reps: 8, rir: 1 },
            { reps: 8, rir: 1 },
          ],
        },
      ]),
    ];
    const res = replanArmMesoFromFact(plan, behindFacts, { fromWeek: 2 });
    const w2 = res.plan.weeks[1].sessions[0].exercises[0];
    expect(w2.rir).toBeLessThanOrEqual(5);
    expect(w2.workSets.every((ws: any) => ws.rir <= 5)).toBe(true);
  });
});

describe('arm-replan: детерминизм, no-op и причины', () => {
  it('детерминизм и отсутствие мутации входного плана', () => {
    const plan = makePlan(4);
    const original = JSON.stringify(plan);
    const a = replanArmMesoFromFact(plan, aheadFacts, { fromWeek: 2, reason: 'pain' });
    const b = replanArmMesoFromFact(plan, aheadFacts, { fromWeek: 2, reason: 'pain' });
    expect(a).toEqual(b);
    expect(JSON.stringify(plan)).toBe(original);
    expect(a).not.toBe(b);
    expect(a.plan).not.toBe(plan);
    expect(a.plan.weeks).not.toBe(plan.weeks);
  });

  it('пустые факты / нет недель / fromWeek >= последней недели → no-op', () => {
    const plan = makePlan(4);
    const original = JSON.parse(JSON.stringify(plan));

    const noFacts = replanArmMesoFromFact(plan, [], { fromWeek: 2 });
    expect(noFacts.changed).toBe(false);
    expect(noFacts.changes).toEqual([]);
    expect(noFacts.plan).toEqual(plan);
    expect(noFacts.fromWeek).toBe(2);

    const emptyPlan = { ...makePlan(4), weeks: [] } as ArmPlan;
    const noWeeks = replanArmMesoFromFact(emptyPlan, aheadFacts, { fromWeek: 2 });
    expect(noWeeks.changed).toBe(false);
    expect(noWeeks.changes).toEqual([]);

    const lastWeek = replanArmMesoFromFact(plan, aheadFacts, { fromWeek: 4 });
    expect(lastWeek.changed).toBe(false);
    expect(lastWeek.changes).toEqual([]);
    expect(lastWeek.plan).toEqual(plan);

    const beyond = replanArmMesoFromFact(plan, aheadFacts, { fromWeek: 99 });
    expect(beyond.changed).toBe(false);
    expect(beyond.plan).toEqual(plan);
    expect(plan).toEqual(original);
  });

  it('reason pain: caps возврата к нагрузке + RIR+1, rationale содержит pain', () => {
    const plan = makePlan(4) as any;
    plan.inputSnapshot.returnToLoad = {
      phase: 'low_load',
      allowed: true,
      maxLoadPct: 40,
      minRir: 3,
      maxHoldSeconds: 30,
    };
    const res = replanArmMesoFromFact(plan, aheadFacts, { fromWeek: 2, reason: 'pain' });
    expect(res.changed).toBe(true);
    expect(res.rationale.join(' ')).toContain('pain');
    expect(res.rationale.join(' ').toLowerCase()).toContain('возврат к нагрузке');
    expect(res.changes.join(' ').toLowerCase()).toContain('возврат к нагрузке');
    expect(res.plan.returnToLoadApplied?.applied).toBe(true);
    // workMax pronators 100 × 40% = 40; wrist_flexors 40 × 40% = 16 (floor 0.5).
    const w2 = res.plan.weeks[1].sessions[0];
    expect(w2.exercises[0].workSets.every((ws: any) => ws.weight <= 40)).toBe(true);
    expect(w2.exercises[0].workSets.every((ws: any) => ws.weight === 40)).toBe(true);
    expect(w2.exercises[1].workSets.every((ws: any) => ws.weight <= 16)).toBe(true);
    expect(w2.exercises[0].rir).toBeGreaterThanOrEqual(3);
    expect(w2.exercises[0].workSets.every((ws: any) => ws.rir >= 3)).toBe(true);
    // Замороженная неделя 1 не получила caps.
    expect(res.plan.weeks[0].sessions[0].exercises[0].workSets[0].weight).toBe(82);
    expect(res.plan.weeks[0].sessions[0].exercises[0].rir).toBe(2);
  });

  it('reason missed отключает накрутку веса; time/equipment отражаются в rationale', () => {
    const plan = makePlan(4);
    const missed = replanArmMesoFromFact(plan, aheadFacts, { fromWeek: 2, reason: 'missed' });
    expect(missed.rationale.join(' ')).toContain('missed');
    expect(missed.plan.weeks[1].sessions[0].exercises[0].workSets[0].weight).toBe(82);
    expect(missed.changes.join(' ')).not.toContain('вес');

    const timeRes = replanArmMesoFromFact(plan, aheadFacts, { fromWeek: 2, reason: 'time' });
    expect(timeRes.rationale.join(' ')).toContain('time');
    const equipRes = replanArmMesoFromFact(plan, aheadFacts, { fromWeek: 2, reason: 'equipment' });
    expect(equipRes.rationale.join(' ')).toContain('equipment');
  });
});

describe('arm-replan: кап workMax и инварианты остатка', () => {
  it('шаг веса упирается в workMax (пол 0.5 кг) и не превышает его', () => {
    const plan = makePlan(4) as any;
    plan.inputSnapshot.workMax.pronators = 82.5;
    plan.inputSnapshot.cyclePctPerWeek = 2.5;
    const res = replanArmMesoFromFact(plan, aheadFacts, { fromWeek: 2 });
    expect(res.changed).toBe(true);
    expect(res.changes.join(' ')).toContain('кап workMax');
    for (const wk of res.plan.weeks.slice(1)) {
      const ex = wk.sessions[0].exercises[0];
      expect(ex.workSets.every((ws: any) => ws.weight <= 82.5)).toBe(true);
      expect(ex.workSets.every((ws: any) => ws.weight === 82.5)).toBe(true);
    }
    expect(res.plan.weeks[0].sessions[0].exercises[0].workSets[0].weight).toBe(82);
  });

  it('без известного workMax вес не накручивается', () => {
    const plan = makePlan(4) as any;
    delete plan.inputSnapshot.workMax.pronators;
    const res = replanArmMesoFromFact(plan, aheadFacts, { fromWeek: 2 });
    expect(res.plan.weeks[1].sessions[0].exercises[0].workSets[0].weight).toBe(82);
  });

  it('sets синхронизируется с workSets в остатке; веса не отрицательные', () => {
    const plan = makePlan(4);
    plan.weeks[2].sessions[0].exercises[1].sets = 4; // рассинхрон в пересчитываемой неделе
    const res = replanArmMesoFromFact(plan, aheadFacts, { fromWeek: 2 });
    expect(res.changed).toBe(true);
    expect(res.plan.weeks[2].sessions[0].exercises[1].sets).toBe(
      res.plan.weeks[2].sessions[0].exercises[1].workSets.length,
    );
    expect(res.changes.join(' ')).toContain('sets 4→2');
    for (const wk of res.plan.weeks.slice(1)) {
      for (const sess of wk.sessions) {
        for (const ex of sess.exercises) {
          expect(ex.sets).toBe(ex.workSets.length);
          expect(ex.workSets.every((ws: any) => Number(ws.weight) >= 0)).toBe(true);
        }
      }
    }
  });

  it('экспорт через index доступен', () => {
    expect(replanFromIndex).toBe(replanArmMesoFromFact);
    expect(linesFromIndex).toBe(armReplanLines);
  });
});

describe('arm-replan: ставка прогрессии snapshot (mirror arm-builder)', () => {
  function planWithSnapshot(weekCount: number, snapshot: Record<string, unknown>): ArmPlan {
    const plan = makePlan(weekCount) as any;
    plan.inputSnapshot = { ...plan.inputSnapshot, ...snapshot };
    return plan as ArmPlan;
  }

  it('auto без явной ставки и цикла → дефолт 0.5%/нед (source: авто-дефолт arm-builder)', () => {
    const res = replanArmMesoFromFact(planWithSnapshot(4, { progressionStyle: 'auto' }), aheadFacts, { fromWeek: 2 });
    expect(res.changed).toBe(true);
    expect(res.plan.weeks[1].sessions[0].exercises[0].workSets[0].weight).toBe(82.5);
    const lines = armReplanLines(res).join('\n');
    expect(lines).toContain('auto +0.5%/нед (дефолт arm-builder)');
    expect(lines).not.toMatch(/linear \+/);
  });

  it('явная линейная ставка (progressionStyle linear + cyclePctPerWeek 2) → linear +2%/нед, вес по 2%', () => {
    const res = replanArmMesoFromFact(
      planWithSnapshot(4, { progressionStyle: 'linear', cyclePctPerWeek: 2 }),
      aheadFacts,
      { fromWeek: 2 },
    );
    expect(res.changed).toBe(true);
    // 82 × 1.02 = 83.64 → округление до 0.5 кг = 83.5
    expect(res.plan.weeks[1].sessions[0].exercises[0].workSets[0].weight).toBe(83.5);
    const lines = armReplanLines(res).join('\n');
    expect(lines).toContain('linear +2%/нед (явная ставка)');
    expect(lines).not.toContain('дефолт arm-builder');
  });

  it('цикл с дефолтом 0 (brzenk_1_1) + linear без ставки → фактический 0%, не +0.5%/нед', () => {
    const res = replanArmMesoFromFact(
      planWithSnapshot(8, { progressionStyle: 'linear', cycleId: 'brzenk_1_1' }),
      aheadFacts,
      { fromWeek: 2 },
    );
    expect(res.changed).toBe(false);
    expect(res.plan.weeks[1].sessions[0].exercises[0].workSets[0].weight).toBe(82);
    const lines = armReplanLines(res).join('\n');
    expect(lines).toMatch(/0%\/нед/);
    expect(lines).not.toMatch(/\+0\.5%\/нед/);
    expect(lines).not.toMatch(/linear \+/);
  });

  it('цикл с дефолтом 0 (brzenk_1_1) + auto → mirror builder: авто-дефолт 0.5, не «дефолт цикла»', () => {
    const res = replanArmMesoFromFact(
      planWithSnapshot(8, { progressionStyle: 'auto', cycleId: 'brzenk_1_1' }),
      aheadFacts,
      { fromWeek: 2 },
    );
    expect(res.changed).toBe(true);
    expect(res.plan.weeks[1].sessions[0].exercises[0].workSets[0].weight).toBe(82.5);
    const lines = armReplanLines(res).join('\n');
    expect(lines).toContain('auto +0.5%/нед (дефолт arm-builder)');
    expect(lines).not.toMatch(/дефолт цикла/);
  });

  it('cycle fit exact (strengthlog_8, 8 нед) → дефолт цикла 0.5%/нед, source цикла (не auto/linear)', () => {
    const res = replanArmMesoFromFact(
      planWithSnapshot(8, { progressionStyle: 'auto', cycleId: 'strengthlog_8' }),
      aheadFacts,
      { fromWeek: 2 },
    );
    expect(res.changed).toBe(true);
    expect(res.plan.weeks[1].sessions[0].exercises[0].workSets[0].weight).toBe(82.5);
    const lines = armReplanLines(res).join('\n');
    expect(lines).toContain('дефолт цикла strengthlog_8 +0.5%/нед');
    expect(lines).not.toContain('дефолт arm-builder');
    expect(lines).not.toMatch(/linear \+/);
  });

  it('cycle fit без consent (4 нед vs 8) → дефолт цикла не применяется; с cycleConsent — применяется', () => {
    const noConsent = replanArmMesoFromFact(
      planWithSnapshot(4, { progressionStyle: 'auto', cycleId: 'strengthlog_8' }),
      aheadFacts,
      { fromWeek: 2 },
    );
    expect(armReplanLines(noConsent).join('\n')).toContain('дефолт arm-builder');
    expect(armReplanLines(noConsent).join('\n')).not.toMatch(/дефолт цикла/);
    const consent = replanArmMesoFromFact(
      planWithSnapshot(4, { progressionStyle: 'auto', cycleId: 'strengthlog_8', cycleConsent: true }),
      aheadFacts,
      { fromWeek: 2 },
    );
    expect(armReplanLines(consent).join('\n')).toContain('дефолт цикла strengthlog_8 +0.5%/нед');
  });

  it('явный 0 (cyclePctPerWeek: 0) → 0%/нед, вес не растёт; никаких +0.5/+2.5% в rationale', () => {
    const res = replanArmMesoFromFact(
      planWithSnapshot(4, { progressionStyle: 'auto', cyclePctPerWeek: 0 }),
      aheadFacts,
      { fromWeek: 2 },
    );
    expect(res.changed).toBe(false);
    expect(res.changes).toEqual([]);
    expect(res.plan.weeks[1].sessions[0].exercises[0].workSets[0].weight).toBe(82);
    const lines = armReplanLines(res).join('\n');
    expect(lines).toMatch(/0%\/нед/);
    expect(lines).not.toMatch(/\+0\.5%\/нед/);
    expect(lines).not.toMatch(/\+2\.5%/);
    expect(lines).not.toContain('мезо-ставка');
  });

  it('только mesoRatePct (кросс-мезо) не подменяет недельный шаг → 0%/нед', () => {
    const res = replanArmMesoFromFact(planWithSnapshot(4, { progressionStyle: 'auto', mesoRatePct: 2 }), aheadFacts, {
      fromWeek: 2,
    });
    expect(res.changed).toBe(false);
    expect(res.plan.weeks[1].sessions[0].exercises[0].workSets[0].weight).toBe(82);
    const lines = armReplanLines(res).join('\n');
    expect(lines).toMatch(/0%\/нед/);
    expect(lines).not.toMatch(/мезо-ставка/);
    expect(lines).not.toMatch(/\+0\.5%\/нед/);
  });

  it('double: шаг +2.5% между блоками (честный source), не linear/+0.5', () => {
    const res = replanArmMesoFromFact(
      planWithSnapshot(8, { progressionStyle: 'double', cyclePctPerWeek: 0 }),
      aheadFacts,
      { fromWeek: 2 },
    );
    expect(res.changed).toBe(true);
    expect(res.plan.weeks[1].sessions[0].exercises[0].workSets[0].weight).toBe(84);
    const lines = armReplanLines(res).join('\n');
    expect(lines).toContain('double +2.5% между блоками');
    expect(lines).not.toMatch(/linear \+/);
    expect(lines).not.toMatch(/\+0\.5%\/нед/);
  });

  it('wave: шаг — реальная явная базовая ставка builder (+2%/нед), без выдуманного +1.5%/блок', () => {
    const res = replanArmMesoFromFact(
      planWithSnapshot(8, { progressionStyle: 'wave', cyclePctPerWeek: 2 }),
      aheadFacts,
      { fromWeek: 2 },
    );
    expect(res.changed).toBe(true);
    // 82 × 1.02 = 83.64 → округление до 0.5 кг = 83.5
    expect(res.plan.weeks[1].sessions[0].exercises[0].workSets[0].weight).toBe(83.5);
    const lines = armReplanLines(res).join('\n');
    expect(lines).toContain('wave +2%/нед (базовая ставка builder, явная');
    expect(lines).toMatch(/блочный шаг \+1\.5% не моделируется/);
    expect(lines).not.toContain('wave +1.5% за блок');
    expect(lines).not.toMatch(/linear \+/);
    expect(lines).not.toMatch(/\+0\.5%\/нед/);
  });

  it('wave без явной ставки: база builder 0%/нед — вес не накручивается, +1.5%/блок не выдумывается', () => {
    const res = replanArmMesoFromFact(planWithSnapshot(8, { progressionStyle: 'wave' }), aheadFacts, { fromWeek: 2 });
    expect(res.changed).toBe(false);
    expect(res.plan.weeks[1].sessions[0].exercises[0].workSets[0].weight).toBe(82);
    const lines = armReplanLines(res).join('\n');
    expect(lines).toMatch(/wave: ставка 0%\/нед/);
    expect(lines).toMatch(/блочный шаг builder \+1\.5% не моделируется/);
    expect(lines).not.toMatch(/\+1\.5%\/нед/);
    expect(lines).not.toMatch(/\+0\.5%\/нед/);
  });

  it('wave + cycleId (fit exact): дефолт цикла в builder только для auto — wave остаётся 0%/нед', () => {
    const res = replanArmMesoFromFact(
      planWithSnapshot(8, { progressionStyle: 'wave', cycleId: 'strengthlog_8' }),
      aheadFacts,
      { fromWeek: 2 },
    );
    expect(res.changed).toBe(false);
    expect(res.plan.weeks[1].sessions[0].exercises[0].workSets[0].weight).toBe(82);
    const lines = armReplanLines(res).join('\n');
    expect(lines).toMatch(/wave: ставка 0%\/нед/);
    expect(lines).not.toMatch(/дефолт цикла/);
    expect(lines).not.toMatch(/\+1\.5%\/нед/);
  });

  it('reason pain + returnToLoad: forwarding snapshot.workMaxByExercise (exercise-only max) режет вес остатка по cap', () => {
    const plan = makePlan(4) as any;
    // Мышечного workMax для pronators нет — только per-exercise максимум по exerciseId.
    delete plan.inputSnapshot.workMax.pronators;
    plan.inputSnapshot.workMaxByExercise = { pron_90: 100 };
    plan.inputSnapshot.returnToLoad = {
      phase: 'low_load',
      allowed: true,
      maxLoadPct: 40,
      minRir: 3,
      maxHoldSeconds: 30,
    };
    // Инъецированный тяжёлый сет в остатке (неделя 3) — должен быть обрезан до cap.
    plan.weeks[2].sessions[0].exercises[0].workSets[0].weight = 90;
    const res = replanArmMesoFromFact(plan, aheadFacts, { fromWeek: 2, reason: 'pain' });
    expect(res.changed).toBe(true);
    expect(res.plan.returnToLoadApplied?.applied).toBe(true);
    // cap = floor_to_0.5(100 × 40%) = 40 кг; без forwarding (baseMax=0) вес 90 остался бы.
    for (const wk of res.plan.weeks.slice(1)) {
      for (const ws of wk.sessions[0].exercises[0].workSets) {
        expect(Number(ws.weight)).toBeLessThanOrEqual(40);
      }
    }
    expect(res.plan.weeks[2].sessions[0].exercises[0].workSets[0].weight).toBe(40);
    // wrist_flexors: мышевый workMax 40 × 40% = 16 — прежний путь капа цел.
    for (const wk of res.plan.weeks.slice(1)) {
      for (const ws of wk.sessions[0].exercises[1].workSets) {
        expect(Number(ws.weight)).toBeLessThanOrEqual(16);
      }
    }
  });
});
