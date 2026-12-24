import { describe, expect, it } from 'vitest';
import type { UserWeek } from '../../user-program/user-program.types';
import type { PlanWeightEntry } from '../../bb/bb-weight-calibration.engine';
import {
  collectDiaryTopWeights,
  collectUserProgramWeightEntries,
  recalibrateUserWeeksWeights,
  seedWeightsFromDiary,
} from '../manual-bb-weight-calibration.engine';

function makeWeeks(): UserWeek[] {
  return [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: 's-1',
          name: 'День 1',
          focus: 'Upper / Lower',
          blocks: [
            {
              id: 'bench-1',
              type: 'compound',
              exerciseName: 'Жим штанги лёжа',
              muscle: 'chest',
              role: 'primary',
              sets: [
                { reps: 8, rir: 2, weight: 80, weightMode: 'kg', restSec: 120, tempo: '2-0-1-0' },
                { reps: 8, rir: 2, weight: 82.5, weightMode: 'kg' },
                { reps: 5, rir: 1, weight: 70, weightMode: 'pct', pctOf1RM: 0.7 },
              ],
              warmupSets: [{ load: 40, reps: 10 }],
            },
            {
              id: 'pushup-1',
              type: 'accessory',
              exerciseName: 'Отжимания от пола',
              muscle: 'chest',
              role: 'accessory',
              isBodyweight: true,
              sets: [{ reps: 15, rir: 2, weight: 0, weightMode: 'kg' }],
            },
            {
              id: 'squat-1',
              type: 'compound',
              exerciseName: 'Присед со штангой на спине',
              muscle: 'quads',
              role: 'primary',
              sets: [
                { reps: 6, rir: 2, weight: 100, weightMode: 'kg' },
                { reps: 6, rir: 2 },
              ],
              warmupSets: [
                { load: 50, reps: 8 },
                { load: 0, reps: 10 },
              ],
            },
          ],
        },
      ],
    },
    {
      week: 2,
      phase: 'intensification',
      deload: false,
      sessions: [
        {
          id: 's-2',
          name: 'День 2',
          focus: 'Upper / Lower',
          blocks: [
            {
              id: 'bench-2',
              type: 'compound',
              exerciseName: 'Жим штанги лёжа',
              muscle: 'chest',
              role: 'primary',
              sets: [
                { reps: 6, rir: 2, weight: 90, weightMode: 'kg' },
                { reps: 6, rir: 1, weight: 95, weightMode: 'kg' },
                { reps: 5, rir: 1, weight: 70, weightMode: 'pct', pctOf1RM: 0.75 },
              ],
              warmupSets: [{ load: 45, reps: 8 }],
            },
            {
              id: 'pushup-2',
              type: 'accessory',
              exerciseName: 'Отжимания от пола',
              muscle: 'chest',
              role: 'accessory',
              isBodyweight: true,
              sets: [{ reps: 12, rir: 2, weight: 0, weightMode: 'kg' }],
            },
            {
              id: 'squat-2',
              type: 'compound',
              exerciseName: 'Присед со штангой на спине',
              muscle: 'quads',
              role: 'primary',
              sets: [
                { reps: 5, rir: 2, weight: 110, weightMode: 'kg' },
                { reps: 5, rir: 2 },
              ],
              warmupSets: [{ load: 0, reps: 10 }],
            },
          ],
        },
      ],
    },
  ];
}

function isoDate(dayOffset: number): string {
  const d = new Date(Date.UTC(2026, 0, 1 + dayOffset));
  return d.toISOString().slice(0, 10);
}

describe('manual-bb-weight-calibration.engine — collectUserProgramWeightEntries', () => {
  it('собирает уникальные упражнения, referenceWeight = максимум по всем неделям, сортировка muscle→primary→name', () => {
    const entries = collectUserProgramWeightEntries(makeWeeks());
    expect(entries.map((e) => e.name)).toEqual(['Жим штанги лёжа', 'Отжимания от пола', 'Присед со штангой на спине']);

    const bench = entries[0];
    expect(bench).toMatchObject({
      id: 'bench_bar',
      name: 'Жим штанги лёжа',
      muscle: 'chest',
      role: 'primary',
      referenceWeight: 95,
      actualWeight: null,
    });
    const pushup = entries[1];
    expect(pushup).toMatchObject({
      id: 'pushup',
      name: 'Отжимания от пола',
      muscle: 'chest',
      role: 'accessory',
      referenceWeight: 0,
      actualWeight: null,
    });
    const squat = entries[2];
    expect(squat).toMatchObject({
      id: 'squat_bar',
      name: 'Присед со штангой на спине',
      muscle: 'quads',
      role: 'primary',
      referenceWeight: 110,
      actualWeight: null,
    });
  });

  it('дедуп по trim имени, пустые имена пропускаются, не-массив → []', () => {
    const weeks: UserWeek[] = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 's',
            name: 'День',
            focus: '',
            blocks: [
              {
                id: 'a',
                type: 'compound',
                exerciseName: '  Жим штанги лёжа  ',
                muscle: 'chest',
                role: 'primary',
                sets: [{ reps: 5, weight: 60 }],
              },
              {
                id: 'b',
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: [{ reps: 5, weight: 75 }],
              },
              {
                id: 'c',
                type: 'accessory',
                exerciseName: '   ',
                muscle: 'chest',
                role: 'accessory',
                sets: [{ reps: 10, weight: 20 }],
              },
              {
                id: 'd',
                type: 'accessory',
                exerciseName: 'Неизвестное упражнение',
                muscle: '',
                role: 'accessory',
                sets: [{ reps: 10, weight: 15 }],
              },
            ],
          },
        ],
      },
    ];
    const entries = collectUserProgramWeightEntries(weeks);
    expect(entries).toHaveLength(2);
    const bench = entries.find((e) => e.name === 'Жим штанги лёжа')!;
    expect(bench.referenceWeight).toBe(75);
    expect(bench.id).toBe('bench_bar');
    const unknown = entries.find((e) => e.name === 'Неизвестное упражнение')!;
    expect(unknown.id).toBeUndefined();
    expect(unknown.muscle).toBe('—');
    expect(unknown.role).toBe('accessory');

    expect(collectUserProgramWeightEntries(null as unknown as UserWeek[])).toEqual([]);
  });
});

describe('manual-bb-weight-calibration.engine — recalibrateUserWeeksWeights', () => {
  const actualEntries = (): PlanWeightEntry[] =>
    collectUserProgramWeightEntries(makeWeeks()).map((e) => {
      if (e.name === 'Жим штанги лёжа') return { ...e, actualWeight: 100 };
      if (e.name === 'Присед со штангой на спине') return { ...e, actualWeight: 120 };
      return e;
    });

  it('масштабирует положительные kg-веса и разминку, не трогает pct/0/undefined/bodyweight, вход не мутируется', () => {
    const weeks = makeWeeks();
    const snapshot = JSON.parse(JSON.stringify(weeks));
    const res = recalibrateUserWeeksWeights(weeks, actualEntries());

    expect(JSON.parse(JSON.stringify(weeks))).toEqual(snapshot);
    expect(res.weeks).not.toBe(weeks);
    expect(res.applied).toBe(4);
    expect(res.skipped).toBe(2);
    expect(res.total).toBe(6);

    // ratio = 100 / 95 для жима.
    const bench1 = res.weeks[0].sessions[0].blocks[0];
    const bench2 = res.weeks[1].sessions[0].blocks[0];
    expect(bench1.sets[0].weight).toBe(84.2);
    expect(bench1.sets[1].weight).toBe(86.8);
    // pct-сет не масштабирован, pctOf1RM сохранён.
    expect(bench1.sets[2].weight).toBe(70);
    expect(bench1.sets[2].weightMode).toBe('pct');
    expect(bench1.sets[2].pctOf1RM).toBe(0.7);
    expect(bench1.warmupSets![0].load).toBe(42.1);
    expect(bench2.sets[0].weight).toBe(94.7);
    expect(bench2.sets[1].weight).toBe(100);
    expect(bench2.warmupSets![0].load).toBe(47.4);
    // Метаданные сетов сохранены.
    expect(bench1.sets[0].reps).toBe(8);
    expect(bench1.sets[0].rir).toBe(2);
    expect(bench1.sets[0].restSec).toBe(120);
    expect(bench1.sets[0].tempo).toBe('2-0-1-0');

    // ratio = 120 / 110 для приседа.
    const squat1 = res.weeks[0].sessions[0].blocks[2];
    const squat2 = res.weeks[1].sessions[0].blocks[2];
    expect(squat1.sets[0].weight).toBe(109.1);
    expect(squat1.sets[1].weight).toBeUndefined();
    expect('weight' in squat1.sets[1]).toBe(false);
    expect(squat1.warmupSets![0].load).toBe(54.5);
    expect(squat1.warmupSets![1].load).toBe(0);
    expect(squat2.sets[0].weight).toBe(120);
    expect(squat2.warmupSets![0].load).toBe(0);

    // bodyweight-упражнение не получает веса.
    const pushup1 = res.weeks[0].sessions[0].blocks[1];
    expect(pushup1.sets[0].weight).toBe(0);
    expect(pushup1.isBodyweight).toBe(true);
  });

  it('идемпотентность: повтор с теми же actual → ratio 1, веса не меняются', () => {
    const first = recalibrateUserWeeksWeights(makeWeeks(), actualEntries());
    const firstJson = JSON.stringify(first.weeks);

    const second = recalibrateUserWeeksWeights(first.weeks, actualEntries());
    expect(JSON.stringify(first.weeks)).toBe(firstJson);
    expect(JSON.stringify(second.weeks)).toBe(firstJson);
    expect(second.applied).toBe(4);
    expect(second.skipped).toBe(2);
    expect(second.total).toBe(6);
    expect(second.weeks[1].sessions[0].blocks[0].sets[1].weight).toBe(100);
    expect(second.weeks[1].sessions[0].blocks[2].sets[0].weight).toBe(120);
  });

  it('actual 0/null/отрицательный/NaN и упражнения без весов → skipped, applied 0, недели не меняются', () => {
    const weeks = makeWeeks();
    const snapshot = JSON.parse(JSON.stringify(weeks));
    const entries: Array<{ name: string; actualWeight: number | null }> = [
      { name: 'Отжимания от пола', actualWeight: 50 },
      { name: 'Жим штанги лёжа', actualWeight: 0 },
      { name: 'Присед со штангой на спине', actualWeight: -5 },
    ];
    const res = recalibrateUserWeeksWeights(weeks, entries);
    expect(res.applied).toBe(0);
    expect(res.skipped).toBe(6);
    expect(res.total).toBe(6);
    expect(JSON.stringify(res.weeks)).toBe(JSON.stringify(snapshot));

    const nan = recalibrateUserWeeksWeights(weeks, [{ name: 'Жим штанги лёжа', actualWeight: Number.NaN }]);
    expect(nan.applied).toBe(0);
    expect(JSON.stringify(nan.weeks)).toBe(JSON.stringify(snapshot));

    const empty = recalibrateUserWeeksWeights(weeks, []);
    expect(empty.applied).toBe(0);
    expect(empty.skipped).toBe(6);
    expect(empty.total).toBe(6);
    expect(JSON.stringify(empty.weeks)).toBe(JSON.stringify(snapshot));

    const nonArray = recalibrateUserWeeksWeights(null as unknown as UserWeek[], []);
    expect(nonArray).toEqual({ weeks: [], applied: 0, skipped: 0, total: 0 });
  });

  it('trim имени в actual матчит блок; неположительный reference max → skipped', () => {
    const res = recalibrateUserWeeksWeights(makeWeeks(), [{ name: '  Жим штанги лёжа  ', actualWeight: 100 }]);
    expect(res.applied).toBe(2);
    expect(res.weeks[1].sessions[0].blocks[0].sets[1].weight).toBe(100);
    // Остальные упражнения без target — skipped (2 pushup + 2 squat).
    expect(res.skipped).toBe(4);

    const zeroOnly = recalibrateUserWeeksWeights(makeWeeks(), [{ name: 'Отжимания от пола', actualWeight: 40 }]);
    expect(zeroOnly.applied).toBe(0);
    expect(zeroOnly.skipped).toBe(6);
  });

  it('pct и legacy pctOf1RM не попадают в reference max и не масштабируются; kg-сет получает actual', () => {
    const weights: UserWeek[] = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 's-pct',
            name: 'День 1',
            focus: 'Upper',
            blocks: [
              {
                id: 'bench-mixed',
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: [
                  { reps: 8, rir: 2, weight: 80, weightMode: 'kg' },
                  { reps: 5, rir: 1, weight: 100, weightMode: 'pct', pctOf1RM: 0.8 },
                  { reps: 5, rir: 1, weight: 120, pctOf1RM: 0.8 },
                ],
                warmupSets: [{ load: 40, reps: 10 }],
              },
            ],
          },
        ],
      },
    ];

    const entries = collectUserProgramWeightEntries(weights);
    expect(entries).toHaveLength(1);
    expect(entries[0].referenceWeight).toBe(80);

    const res = recalibrateUserWeeksWeights(weights, [{ name: 'Жим штанги лёжа', actualWeight: 110 }]);
    expect(res.applied).toBe(1);
    expect(res.skipped).toBe(0);
    expect(res.total).toBe(1);
    const sets = res.weeks[0].sessions[0].blocks[0].sets;
    // ratio = 110 / 80 → kg-сет 110 (не 88 от pct-веса 100).
    expect(sets[0].weight).toBe(110);
    expect(sets[1].weight).toBe(100);
    expect(sets[1].weightMode).toBe('pct');
    expect(sets[1].pctOf1RM).toBe(0.8);
    // Legacy-сет { weight: 120, pctOf1RM: 0.8 } без weightMode игнорируется.
    expect(sets[2].weight).toBe(120);
    expect(sets[2].pctOf1RM).toBe(0.8);
    expect(res.weeks[0].sessions[0].blocks[0].warmupSets![0].load).toBe(55);

    // Повтор с тем же actual: ratio 1, веса не меняются.
    const firstJson = JSON.stringify(res.weeks);
    const again = recalibrateUserWeeksWeights(res.weeks, [{ name: 'Жим штанги лёжа', actualWeight: 110 }]);
    expect(JSON.stringify(again.weeks)).toBe(firstJson);
    expect(again.weeks[0].sessions[0].blocks[0].sets[0].weight).toBe(110);
    expect(again.weeks[0].sessions[0].blocks[0].warmupSets![0].load).toBe(55);
  });

  it('pct-only и legacy-pct блоки: referenceWeight=0, applied=0, skipped=1, вес не изменён', () => {
    const make = (sets: Array<Record<string, unknown>>): UserWeek[] => [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 's-only-pct',
            name: 'День 1',
            focus: 'Upper',
            blocks: [
              {
                id: 'b-only-pct',
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets,
              },
            ],
          },
        ],
      } as unknown as UserWeek,
    ];

    const pctWeeks = make([{ reps: 5, rir: 1, weight: 100, weightMode: 'pct', pctOf1RM: 0.8 }]);
    expect(collectUserProgramWeightEntries(pctWeeks)[0].referenceWeight).toBe(0);
    const pctRes = recalibrateUserWeeksWeights(pctWeeks, [{ name: 'Жим штанги лёжа', actualWeight: 120 }]);
    expect(pctRes.applied).toBe(0);
    expect(pctRes.skipped).toBe(1);
    expect(pctRes.total).toBe(1);
    expect(pctRes.weeks[0].sessions[0].blocks[0].sets[0].weight).toBe(100);

    const legacyWeeks = make([{ reps: 5, rir: 1, weight: 100, pctOf1RM: 0.8 }]);
    expect(collectUserProgramWeightEntries(legacyWeeks)[0].referenceWeight).toBe(0);
    const legacyRes = recalibrateUserWeeksWeights(legacyWeeks, [{ name: 'Жим штанги лёжа', actualWeight: 120 }]);
    expect(legacyRes.applied).toBe(0);
    expect(legacyRes.skipped).toBe(1);
    expect(legacyRes.weeks[0].sessions[0].blocks[0].sets[0].weight).toBe(100);
  });

  it('блок только с warmup load (без kg-сетов) масштабирует разминку и учитывается в applied', () => {
    const weeks: UserWeek[] = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 's-1',
            name: 'День 1',
            focus: 'Upper',
            blocks: [
              {
                id: 'b-1',
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: [{ reps: 8, rir: 2, weight: 100, weightMode: 'kg' }],
              },
            ],
          },
        ],
      },
      {
        week: 2,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 's-2',
            name: 'День 2',
            focus: 'Upper',
            blocks: [
              {
                id: 'b-2',
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: [{ reps: 5, rir: 1, weight: 100, weightMode: 'pct', pctOf1RM: 0.8 }],
                warmupSets: [{ load: 50, reps: 8 }],
              },
            ],
          },
        ],
      },
    ];
    const res = recalibrateUserWeeksWeights(weeks, [{ name: 'Жим штанги лёжа', actualWeight: 120 }]);
    expect(res.applied).toBe(2);
    expect(res.skipped).toBe(0);
    expect(res.weeks[0].sessions[0].blocks[0].sets[0].weight).toBe(120);
    const w2 = res.weeks[1].sessions[0].blocks[0];
    expect(w2.warmupSets![0].load).toBe(60);
    expect(w2.sets[0].weight).toBe(100);
  });
});

describe('manual-bb-weight-calibration.engine — seedWeightsFromDiary / collectDiaryTopWeights', () => {
  it('формула BB-авто: estWork = w*(1+reps/30)*0.8, округление 0.5, только последние 30 сессий', () => {
    const sessions = [
      {
        date: '2026-01-01',
        exercises: [
          {
            exerciseName: '  жим штанги лёжа ',
            sets: [
              { weightKg: 80, reps: 8 },
              { weightKg: 85, reps: 5 },
            ],
          },
          {
            name: 'Присед со штангой на спине',
            sets: [{ weightKg: 100, reps: 8 }],
          },
        ],
      },
      {
        date: '2026-01-02',
        exercises: [
          {
            exerciseName: 'Жим штанги лёжа',
            sets: [
              { weightKg: 0, reps: 10 },
              { weightKg: 70, reps: 1 },
            ],
          },
        ],
      },
    ];
    const map = collectDiaryTopWeights(sessions);
    // 80×8 → 81; 85×5 → best 85; 70×1 → 70; максимум 85.
    expect(map['жим штанги лёжа']).toBe(85);
    // 100×8 → 100*(1+8/30)*0.8 = 101.33 → 101.5.
    expect(map['присед со штангой на спине']).toBe(101.5);
    expect(collectDiaryTopWeights([])).toEqual({});
    expect(collectDiaryTopWeights(null as unknown as [])).toEqual({});
  });

  it('берёт 30 самых свежих сессий (старые вне окна игнорируются) независимо от порядка', () => {
    const sessions = Array.from({ length: 31 }, (_, idx) => ({
      date: isoDate(idx),
      exercises: [
        {
          exerciseName: 'Жим штанги лёжа',
          sets: [{ weightKg: idx === 0 ? 300 : 80, reps: 1 }],
        },
      ],
    }));
    // loadSessions отдаёт новые первыми — эмулируем и обратный порядок.
    const desc = sessions.slice().reverse();
    expect(collectDiaryTopWeights(desc)['жим штанги лёжа']).toBe(80);
    expect(collectDiaryTopWeights(sessions)['жим штанги лёжа']).toBe(80);
  });

  it('seedWeightsFromDiary заполняет только пустые/нулевые, сохраняет введённые, вход не мутирует', () => {
    const entries = collectUserProgramWeightEntries(makeWeeks());
    const snapshot = JSON.parse(JSON.stringify(entries));
    const withExisting: PlanWeightEntry[] = entries.map((e) =>
      e.name === 'Жим штанги лёжа' ? { ...e, actualWeight: 77 } : e,
    );
    const sessions = [
      {
        date: '2026-01-01',
        exercises: [
          {
            exerciseName: 'Жим штанги лёжа',
            sets: [{ weightKg: 80, reps: 8 }],
          },
          {
            name: 'Присед со штангой на спине',
            sets: [{ weightKg: 100, reps: 8 }],
          },
        ],
      },
    ];
    const seeded = seedWeightsFromDiary(withExisting, sessions);
    expect(seeded).not.toBe(withExisting);
    // Введённый вес не перезаписан.
    expect(seeded.find((e) => e.name === 'Жим штанги лёжа')!.actualWeight).toBe(77);
    // Пустой присед заполнен оценкой из дневника.
    expect(seeded.find((e) => e.name === 'Присед со штангой на спине')!.actualWeight).toBe(101.5);
    // Нет данных в дневнике — остаётся null.
    expect(seeded.find((e) => e.name === 'Отжимания от пола')!.actualWeight).toBeNull();
    // Вход не мутирован.
    expect(JSON.parse(JSON.stringify(entries))).toEqual(snapshot);
    expect(withExisting.find((e) => e.name === 'Присед со штангой на спине')!.actualWeight).toBeNull();

    const noSessions = seedWeightsFromDiary(entries, []);
    expect(noSessions.every((e) => e.actualWeight === null)).toBe(true);
  });
});
