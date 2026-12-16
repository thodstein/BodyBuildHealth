import { describe, it, expect } from 'vitest';
import { armSetFeedbackFromFacts, armSetFeedbackSummary, armFactSetRir } from '../arm-set-feedback.engine';
import type { ArmPlan, ArmDiarySessionFact } from '../arm-types';
import { SourceFileReader } from './helpers/source-reader';

const PRON = 'Пронация на блоке (90)';
const WRIST = 'Сгибание кисти';

function makePlan(weekCount: 1 | 2 = 1): ArmPlan {
  const w1: any = {
    week: 1,
    phase: 'accumulation',
    sessions: [
      {
        day: 1,
        weekOffset: 0,
        character: 'тяж',
        sessionTag: 'TableHeavy',
        exercises: [
          {
            muscle: 'pronators',
            name: PRON,
            exerciseId: 'pron_90',
            role: 'primary',
            character: 'тяж',
            sets: 3,
            repsRange: [8, 12],
            rir: 2,
            workSets: [{ reps: 10, rir: 2, weight: 50 }],
          },
          {
            muscle: 'wrist_flexors',
            name: WRIST,
            role: 'accessory',
            character: 'памп',
            sets: 4,
            repsRange: [10, 15],
            rir: 2,
            workSets: [{ reps: 12, rir: 2, weight: 30 }],
          },
        ],
      },
    ],
  };
  const w2: any = {
    week: 2,
    phase: 'intensification',
    sessions: [
      {
        day: 1,
        weekOffset: 0,
        character: 'тяж',
        sessionTag: 'TableHeavy',
        exercises: [
          {
            muscle: 'pronators',
            name: PRON,
            exerciseId: 'pron_90',
            role: 'primary',
            character: 'тяж',
            sets: 3,
            repsRange: [6, 10],
            rir: 1,
            workSets: [{ reps: 8, rir: 1, weight: 55 }],
          },
        ],
      },
    ],
  };
  return {
    pattern: {} as any,
    weeks: weekCount === 2 ? [w1, w2] : [w1],
    rotationMuscleVolume: {},
    rationale: [],
  } as ArmPlan;
}

function fact(
  date: string,
  exercises: Array<{ name?: string; exerciseId?: string; sets: any[] }>,
): ArmDiarySessionFact {
  return {
    date,
    exercises: exercises.map((e) => ({
      exerciseName: e.name,
      exerciseId: e.exerciseId,
      sets: e.sets,
    })),
  };
}

const rowFor = (rows: ReturnType<typeof armSetFeedbackFromFacts>, week: number, name = PRON) =>
  rows.find((r) => r.week === week && r.exerciseName === name)!;

describe('arm-set-feedback: статусы и подсказки', () => {
  it('ahead: все сеты сделаны и RIR выше цели на ≥1 → можно повысить вес', () => {
    const facts = [fact('2026-09-02', [{ name: PRON, sets: [1, 2, 3].map(() => ({ reps: 12, rir: 3 })) }])];
    const rows = armSetFeedbackFromFacts({
      plan: makePlan(),
      facts,
      week1Iso: '2026-09-01',
      todayIso: '2026-09-20',
    });
    const r = rowFor(rows, 1);
    expect(r.plannedSets).toBe(3);
    expect(r.doneSets).toBe(3);
    expect(r.missedSets).toBe(0);
    expect(r.targetRir).toBe(2);
    expect(r.actualRir).toBe(3);
    expect(r.actualRpe).toBeUndefined();
    expect(r.deltaRir).toBe(1);
    expect(r.status).toBe('ahead');
    expect(r.suggestion).toContain('можно повысить вес');
    expect(r.suggestion).toContain('RIR 1–2');
  });

  it('on_track: RIR в коридоре ±1 и отдельно — без RIR/RPE (без выдумки тяжести)', () => {
    const inCorridor = armSetFeedbackFromFacts({
      plan: makePlan(),
      facts: [fact('2026-09-02', [{ name: PRON, sets: [1, 2, 3].map(() => ({ reps: 10, rir: 2.5 })) }])],
      week1Iso: '2026-09-01',
      todayIso: '2026-09-20',
    });
    const ok = rowFor(inCorridor, 1);
    expect(ok.status).toBe('on_track');
    expect(ok.actualRir).toBe(2.5);
    expect(ok.deltaRir).toBe(0.5);
    expect(ok.suggestion).toContain('продолжать');

    const noScores = armSetFeedbackFromFacts({
      plan: makePlan(),
      facts: [fact('2026-09-02', [{ name: PRON, sets: [1, 2, 3].map(() => ({ reps: 10 })) }])],
      week1Iso: '2026-09-01',
      todayIso: '2026-09-20',
    });
    const nd = rowFor(noScores, 1);
    expect(nd.status).toBe('on_track');
    expect(nd.actualRir).toBeUndefined();
    expect(nd.actualRpe).toBeUndefined();
    expect(nd.deltaRir).toBeUndefined();
    expect(nd.suggestion).toContain('продолжать');
    expect(nd.suggestion).toContain('RIR/RPE');
  });

  it('behind: RIR ниже цели на ≥1 → оставить вес / повторить неделю, RIR+1', () => {
    const rows = armSetFeedbackFromFacts({
      plan: makePlan(),
      facts: [fact('2026-09-02', [{ name: PRON, sets: [1, 2, 3].map(() => ({ reps: 10, rir: 1 })) }])],
      week1Iso: '2026-09-01',
      todayIso: '2026-09-20',
    });
    const r = rowFor(rows, 1);
    expect(r.status).toBe('behind');
    expect(r.actualRir).toBe(1);
    expect(r.deltaRir).toBe(-1);
    expect(r.suggestion).toContain('оставить вес');
    expect(r.suggestion).toContain('повторить неделю');
    expect(r.suggestion).toContain('RIR+1');
  });

  it('behind: недобранные повторы ниже repsRange перебивают высокий RIR', () => {
    const rows = armSetFeedbackFromFacts({
      plan: makePlan(),
      facts: [fact('2026-09-02', [{ name: PRON, sets: [1, 2, 3].map(() => ({ reps: 6, rir: 3 })) }])],
      week1Iso: '2026-09-01',
      todayIso: '2026-09-20',
    });
    const r = rowFor(rows, 1);
    expect(r.status).toBe('behind');
    expect(r.deltaRir).toBe(1);
    expect(r.suggestion).toContain('повторить неделю');
  });

  it('missed: часть плановых сетов не сделана → добрать/снизить объём, проверить восстановление', () => {
    const rows = armSetFeedbackFromFacts({
      plan: makePlan(),
      facts: [
        fact('2026-09-02', [
          {
            name: WRIST,
            sets: [
              { reps: 12, rir: 2 },
              { reps: 12, rir: 2 },
            ],
          },
        ]),
      ],
      week1Iso: '2026-09-01',
      todayIso: '2026-09-20',
    });
    const r = rowFor(rows, 1, WRIST);
    expect(r.plannedSets).toBe(4);
    expect(r.doneSets).toBe(2);
    expect(r.missedSets).toBe(2);
    expect(r.status).toBe('missed');
    expect(r.suggestion).toContain('добрать');
    expect(r.suggestion).toContain('снизить объём');
    expect(r.suggestion).toContain('проверить восстановление');
  });

  it('no_data: пустой дневник/план безопасны, нет факта → no_data без выдумок', () => {
    const emptyDiary = armSetFeedbackFromFacts({
      plan: makePlan(),
      facts: [],
      week1Iso: '2026-09-01',
      todayIso: '2026-09-20',
    });
    expect(emptyDiary).toHaveLength(2);
    for (const r of emptyDiary) {
      expect(r.status).toBe('no_data');
      expect(r.doneSets).toBe(0);
      expect(r.actualRir).toBeUndefined();
      expect(r.deltaRir).toBeUndefined();
      expect(r.suggestion.toLowerCase()).toContain('нет данных');
    }
    expect(rowFor(emptyDiary, 1).missedSets).toBe(3);
    expect(armSetFeedbackFromFacts(null)).toEqual([]);
    expect(armSetFeedbackFromFacts({ plan: null, facts: [] })).toEqual([]);
    expect(armSetFeedbackFromFacts({})).toEqual([]);
    const noWeeks = { pattern: {} as any, weeks: [], rotationMuscleVolume: {}, rationale: [] } as ArmPlan;
    expect(armSetFeedbackFromFacts({ plan: noWeeks, facts: [] })).toEqual([]);
  });
});

describe('arm-set-feedback: RIR/RPE поля', () => {
  it('armFactSetRir: rir (включая 0) приоритетнее; иначе 10 − rpe при rpe 1..10', () => {
    expect(armFactSetRir({ rir: 0 })).toBeNull(); // legacy-заглушка без RPE → null (core/rir-honesty)
    expect(armFactSetRir({ rir: 2, rpe: 7 })).toBe(2);
    expect(armFactSetRir({ rir: 0, rpe: 10 })).toBe(0); // измеренный отказ
    expect(armFactSetRir({ rir: 0, rpe: 7 })).toBe(3); // RIR 0 + RPE 7 → RIR 3
    expect(armFactSetRir({ rpe: 7 })).toBe(3);
    expect(armFactSetRir({ rpe: 10 })).toBe(0);
    expect(armFactSetRir({ rpe: 0 })).toBeNull();
    expect(armFactSetRir({ rpe: 12 })).toBeNull();
    expect(armFactSetRir({ rir: 0, rpe: 7, rirMissing: true } as any)).toBeNull();
    expect(armFactSetRir(null)).toBeNull();
  });

  it('RPE-only: actualRir = 10 − RPE, actualRpe записан', () => {
    const rows = armSetFeedbackFromFacts({
      plan: makePlan(),
      facts: [fact('2026-09-02', [{ name: PRON, sets: [1, 2, 3].map(() => ({ reps: 10, rpe: 7 })) }])],
      week1Iso: '2026-09-01',
      todayIso: '2026-09-20',
    });
    const r = rowFor(rows, 1);
    expect(r.actualRpe).toBe(7);
    expect(r.actualRir).toBe(3);
    expect(r.deltaRir).toBe(1);
    expect(r.status).toBe('ahead');
  });

  it('RIR-only: actualRpe не выдумывается; явный RIR 0 — валидный отказ', () => {
    const easy = armSetFeedbackFromFacts({
      plan: makePlan(),
      facts: [fact('2026-09-02', [{ name: PRON, sets: [1, 2, 3].map(() => ({ reps: 10, rir: 3 })) }])],
      week1Iso: '2026-09-01',
      todayIso: '2026-09-20',
    });
    const rEasy = rowFor(easy, 1);
    expect(rEasy.actualRir).toBe(3);
    expect(rEasy.actualRpe).toBeUndefined();
    expect(rEasy.status).toBe('ahead');

    const failure = armSetFeedbackFromFacts({
      plan: makePlan(),
      facts: [fact('2026-09-02', [{ name: PRON, sets: [1, 2, 3].map(() => ({ reps: 10, rir: 0, rpe: 10 })) }])],
      week1Iso: '2026-09-01',
      todayIso: '2026-09-20',
    });
    const rFail = rowFor(failure, 1);
    expect(rFail.actualRir).toBe(0);
    expect(rFail.deltaRir).toBe(-2);
    expect(rFail.status).toBe('behind');

    // legacy rir:0 без RPE — не измерение: статус не «behind», RIR не выдуман
    const legacy = armSetFeedbackFromFacts({
      plan: makePlan(),
      facts: [fact('2026-09-02', [{ name: PRON, sets: [1, 2, 3].map(() => ({ reps: 10, rir: 0 })) }])],
      week1Iso: '2026-09-01',
      todayIso: '2026-09-20',
    });
    const rLegacy = rowFor(legacy, 1);
    expect(rLegacy.actualRir).toBeUndefined();
    expect(rLegacy.status).not.toBe('behind');
  });

  it('смешанные сеты: rir приоритетнее rpe, warmup исключён', () => {
    const sets = [
      { reps: 10, rir: 0, rpe: 5, isWarmup: true }, // warmup — мимо
      { reps: 10, rir: 1, rpe: 7 }, // rir 1 (rpe 7 в среднем RPE)
      { reps: 10, rpe: 8 }, // RIR 2 из RPE
      { reps: 10, rir: 3 }, // RIR 3, RPE отсутствует
    ];
    const rows = armSetFeedbackFromFacts({
      plan: makePlan(),
      facts: [fact('2026-09-02', [{ name: PRON, sets }])],
      week1Iso: '2026-09-01',
      todayIso: '2026-09-20',
    });
    const r = rowFor(rows, 1);
    expect(r.doneSets).toBe(3);
    expect(r.actualRir).toBe(2); // (1 + 2 + 3) / 3
    expect(r.actualRpe).toBe(7.5); // (7 + 8) / 2
    expect(r.deltaRir).toBe(0);
    expect(r.status).toBe('on_track');
  });

  it('rpe 0 и rirMissing-заполнитель не считаются отказом', () => {
    const rows = armSetFeedbackFromFacts({
      plan: makePlan(),
      facts: [
        fact('2026-09-02', [
          {
            name: PRON,
            sets: [
              { reps: 10, rpe: 0 },
              { reps: 10, rir: 0, rpe: 8, rirMissing: true } as any, // rirMissing → null (не отказ)
              { reps: 10, rir: 2 },
            ],
          },
        ]),
      ],
      week1Iso: '2026-09-01',
      todayIso: '2026-09-20',
    });
    const r = rowFor(rows, 1);
    expect(r.actualRir).toBe(2); // (2 + 2) / 2, сет с rpe 0 пропущен
    expect(r.status).toBe('on_track');
  });
});

describe('arm-set-feedback: сопоставление плана и недель', () => {
  it('exerciseId приоритетнее имени; нормализация имени; чужие упражнения игнорируются', () => {
    const rows = armSetFeedbackFromFacts({
      plan: makePlan(),
      facts: [
        fact('2026-09-02', [
          { exerciseId: 'pron_90', name: 'Другое название', sets: [1, 2, 3].map(() => ({ reps: 10, rir: 2 })) },
          { name: 'сгибание кисти', sets: [1, 2, 3, 4].map(() => ({ reps: 12, rir: 2 })) },
          {
            name: 'Чужое упражнение',
            sets: [
              { reps: 10, rir: 0 },
              { reps: 10, rir: 0 },
            ],
          },
        ]),
      ],
      week1Iso: '2026-09-01',
      todayIso: '2026-09-20',
    });
    expect(rows).toHaveLength(2);
    expect(rowFor(rows, 1).doneSets).toBe(3);
    expect(rowFor(rows, 1).status).toBe('on_track');
    expect(rowFor(rows, 1, WRIST).doneSets).toBe(4);
    expect(rowFor(rows, 1, WRIST).status).toBe('on_track');
  });

  it('неделя по календарю от week1Iso; будущие недели (end > todayIso) пропускаются', () => {
    const facts = [
      fact('2026-09-02', [{ name: PRON, sets: [1, 2, 3].map(() => ({ reps: 10, rir: 2 })) }]),
      fact('2026-09-09', [{ name: PRON, sets: [1, 2, 3].map(() => ({ reps: 8, rir: 1 })) }]),
    ];
    const both = armSetFeedbackFromFacts({ plan: makePlan(2), facts, week1Iso: '2026-09-01', todayIso: '2026-09-20' });
    expect(rowFor(both, 1).actualRir).toBe(2);
    expect(rowFor(both, 2).targetRir).toBe(1);
    expect(rowFor(both, 2).actualRir).toBe(1);
    expect(rowFor(both, 2).deltaRir).toBe(0);
    expect(rowFor(both, 2).status).toBe('on_track');

    const midWeek = armSetFeedbackFromFacts({
      plan: makePlan(2),
      facts,
      week1Iso: '2026-09-01',
      todayIso: '2026-09-10',
    });
    expect(midWeek.some((r) => r.week === 2)).toBe(false);
    expect(midWeek.some((r) => r.week === 1)).toBe(true);

    const beforeStart = armSetFeedbackFromFacts({
      plan: makePlan(2),
      facts,
      week1Iso: '2026-09-01',
      todayIso: '2026-09-05',
    });
    expect(beforeStart).toEqual([]);
  });

  it('без week1Iso: однонедельный план и явное week у сессии; иначе честный no_data', () => {
    const oneWeek = armSetFeedbackFromFacts({
      plan: makePlan(1),
      facts: [fact('2030-01-01', [{ name: PRON, sets: [1, 2, 3].map(() => ({ reps: 10, rir: 2 })) }])],
      todayIso: '2030-01-10',
    });
    expect(rowFor(oneWeek, 1).doneSets).toBe(3);
    expect(rowFor(oneWeek, 1).status).toBe('on_track');
    expect(rowFor(oneWeek, 1, WRIST).status).toBe('no_data');

    const explicitWeek = armSetFeedbackFromFacts({
      plan: makePlan(2),
      facts: [
        { ...fact('2026-09-09', [{ name: PRON, sets: [1, 2, 3].map(() => ({ reps: 8, rir: 1 })) }]), week: 2 } as any,
      ],
    });
    expect(rowFor(explicitWeek, 2).doneSets).toBe(3);
    expect(rowFor(explicitWeek, 2).status).toBe('on_track');
    expect(rowFor(explicitWeek, 1).status).toBe('no_data');

    const unmapped = armSetFeedbackFromFacts({
      plan: makePlan(2),
      facts: [fact('2026-09-09', [{ name: PRON, sets: [{ reps: 8, rir: 1 }] }])],
    });
    expect(unmapped.every((r) => r.status === 'no_data')).toBe(true);
    expect(unmapped).toHaveLength(3);
  });
});

describe('arm-set-feedback: summary, детерминизм, чистота', () => {
  it('armSetFeedbackSummary: агрегаты и статусы; пустой вход', () => {
    const rows = armSetFeedbackFromFacts({
      plan: makePlan(2),
      facts: [
        fact('2026-09-02', [
          { name: PRON, sets: [1, 2, 3].map(() => ({ reps: 12, rir: 3 })) }, // ahead
          {
            name: WRIST,
            sets: [
              { reps: 12, rir: 2 },
              { reps: 12, rir: 2 },
            ],
          }, // missed 2/4
        ]),
      ],
      week1Iso: '2026-09-01',
      todayIso: '2026-09-20',
    });
    const lines = armSetFeedbackSummary(rows);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('выполнено 5/10 (50%)');
    expect(lines[0]).toContain('недобор 5');
    expect(lines[1]).toContain('ahead 1');
    expect(lines[1]).toContain('on_track 0');
    expect(lines[1]).toContain('behind 0');
    expect(lines[1]).toContain('missed 1');
    expect(lines[1]).toContain('no_data 1');

    expect(armSetFeedbackSummary([]).length).toBeGreaterThan(0);
    expect(armSetFeedbackSummary([])[0]).toContain('Нет');
    expect(armSetFeedbackSummary(null)[0]).toContain('Нет');
    expect(armSetFeedbackSummary(undefined)[0]).toContain('Нет');
  });

  it('детерминизм: тот же вход и обратный порядок факт-сессий дают одинаковый результат', () => {
    const facts = [
      fact('2026-09-02', [{ name: PRON, sets: [1, 2, 3].map(() => ({ reps: 10, rir: 2 })) }]),
      fact('2026-09-03', [{ name: WRIST, sets: [1, 2, 3, 4].map(() => ({ reps: 12, rir: 2 })) }]),
    ];
    const input = { plan: makePlan(2), week1Iso: '2026-09-01', todayIso: '2026-09-20' };
    const a = armSetFeedbackFromFacts({ ...input, facts });
    const b = armSetFeedbackFromFacts({ ...input, facts });
    const c = armSetFeedbackFromFacts({ ...input, facts: [...facts].reverse() });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).toBe(JSON.stringify(c));
  });

  it('чистота: в движке нет Date.now/Math.random; экспорт добавлен в баррель', () => {
    const src = new SourceFileReader('src/engines/arm/arm-set-feedback.engine.ts').text;
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/\bDate\.now\b|Math\.random\s*\(/);
    const barrel = new SourceFileReader('src/engines/arm/index.ts').text;
    expect(barrel).toContain("export * from './arm-set-feedback.engine';");
  });
});
