import { describe, it, expect, beforeEach } from 'vitest';
import { programToCompareSide, divisionForProgram, pickCompareSide } from '../program-compare-side';
import { deriveV2InputFromProgram, programForDivision } from '../quality-hub-helpers';
import { composeQualityScoreV2 } from '../../../../engines/quality-score-v2.engine';
import { getCycleById } from '../../../../data/lms-cycles/lms-cycle-index';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

const BB: any = {
  meta: { id: 'p-bb', title: 'Гипертрофия 4 нед', direction: 'bb', level: 'intermediate', daysPerWeek: 4 },
  bb: {
    constraints: { equipment: ['barbell', 'dumbbell'] },
    weeks: [
      {
        week: 1,
        sessions: [
          {
            blocks: [
              {
                muscle: 'chest',
                exerciseName: 'Жим лёжа',
                sets: [
                  { reps: 8, rir: 2 },
                  { reps: 8, rir: 1 },
                  { reps: 8, rir: 2 },
                ],
              },
              {
                muscle: 'back',
                exerciseName: 'Тяга',
                sets: [
                  { reps: 10, rir: 2 },
                  { reps: 10, rir: 2 },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
};

const PL: any = {
  meta: { id: 'p-pl', title: 'ПЛ цикл', direction: 'pl', level: 'intermediate', daysPerWeek: 3 },
  pl: {
    customWeeks: [
      {
        week: 1,
        phase: 'accumulation',
        days: [
          {
            exercises: [
              { name: 'Присед', muscle: 'quads', sets: [{ pct: 0.75, reps: 5, sets: 4, rir: 2 }] },
              { name: 'Жим', muscle: 'chest', sets: [{ pct: 0.75, reps: 5, sets: 4, rir: 2 }] },
            ],
          },
        ],
      },
    ],
  },
};

describe('program-compare-side: проекция UserProgram → CompareProgramSide (L-Q3)', () => {
  it('пустая программа → только прочерк', () => {
    expect(programToCompareSide(null)).toEqual({ title: '—' });
    expect(programToCompareSide(undefined)).toEqual({ title: '—' });
  });

  it('BB-программа: название, скор v2, дни, сеты, мышцы, частота, оборудование', () => {
    const side = programToCompareSide(BB, 'bb', 'intermediate');
    expect(side.title).toBe('Гипертрофия 4 нед');
    expect(typeof side.score).toBe('number');
    expect(side.score!).toBeGreaterThanOrEqual(0);
    expect(side.score!).toBeLessThanOrEqual(100);
    expect(side.days).toBe(4);
    expect(side.sets).toBeGreaterThan(0);
    // RU-подписи мышц и оборудования (engine-словари), без сырых ключей
    expect(side.muscles?.map((m) => m.name)).toEqual(expect.arrayContaining(['Грудь', 'Спина']));
    expect(side.muscles?.find((m) => m.name === 'Грудь')?.sets).toBe(3);
    expect(side.frequency).toBeGreaterThanOrEqual(1);
    expect(side.equipment).toEqual(['Штанга', 'Гантели']);
  });

  it('PL-программа: скор берётся из того же v2-движка, оборудование не выдумывается', () => {
    const side = programToCompareSide(PL, 'pl', 'intermediate');
    expect(side.title).toBe('ПЛ цикл');
    expect(typeof side.score).toBe('number');
    expect(side.days).toBe(3);
    expect(side.sets).toBeGreaterThan(0);
    expect(side.muscles?.map((m) => m.name)).toEqual(expect.arrayContaining(['Квадрицепсы', 'Грудь']));
    expect(side.equipment).toBeUndefined();
  });

  it('PL из шаблона цикла (sourceCycleId без customWeeks): синтез недель как в CalcQualityTab → тот же скор v2', () => {
    expect(getCycleById('cycle-01')).toBeTruthy();
    const cycleProgram: any = {
      meta: {
        id: 'p-pl-cycle',
        title: 'ПЛ из шаблона цикла',
        direction: 'pl',
        level: 'intermediate',
        daysPerWeek: 3,
      },
      pl: { direction: 'pl', sourceCycleId: 'cycle-01', schedule: [], weakPoints: [], notes: '', workMax: {} },
    };
    const prepared = programForDivision(cycleProgram, 'pl', (id: string) => getCycleById(id))!;
    expect(Array.isArray((prepared as any).pl?.customWeeks)).toBe(true);
    expect((prepared as any).pl.customWeeks.length).toBeGreaterThan(0);
    const input = deriveV2InputFromProgram(prepared as any, 'pl', 'intermediate');
    expect(input).not.toBeNull();
    const expected = Math.round(composeQualityScoreV2(input!).score);

    const side = programToCompareSide(cycleProgram, 'pl', 'intermediate');
    expect(side.score).toBe(expected);
    expect(typeof side.score).toBe('number');
    expect(side.sets).toBeGreaterThan(0);
    expect(side.muscles && side.muscles.length).toBeGreaterThan(0);
    // синтез не мутирует исходную программу
    expect(cycleProgram.pl.customWeeks).toBeUndefined();
  });

  it('программа без недель: остаются название и дни, без выдуманных чисел', () => {
    const side = programToCompareSide({ meta: { title: 'Пустая', daysPerWeek: 2 } } as any, 'bb', 'novice');
    expect(side.title).toBe('Пустая');
    expect(side.days).toBe(2);
    expect(side.score).toBeUndefined();
    expect(side.sets).toBeUndefined();
    expect(side.muscles).toBeUndefined();
  });

  it('divisionForProgram: pl → pl, остальное → bb', () => {
    expect(divisionForProgram(PL)).toBe('pl');
    expect(divisionForProgram(BB)).toBe('bb');
    expect(divisionForProgram(null)).toBe('bb');
  });
});

describe('program-compare-side: pickCompareSide (guard A/B)', () => {
  const programs = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];

  it('обычный выбор свободной программы ставит её только на выбранную сторону', () => {
    expect(pickCompareSide(programs, 'p1', 'p2', 'a', 'p3')).toEqual({ aId: 'p3', bId: 'p2' });
    expect(pickCompareSide(programs, 'p1', 'p2', 'b', 'p3')).toEqual({ aId: 'p1', bId: 'p3' });
  });

  it('выбор программы с другой стороны меняет стороны местами (A→B и B→A)', () => {
    expect(pickCompareSide(programs, 'p1', 'p2', 'a', 'p2')).toEqual({ aId: 'p2', bId: 'p1' });
    expect(pickCompareSide(programs, 'p1', 'p2', 'b', 'p1')).toEqual({ aId: 'p2', bId: 'p1' });
  });

  it('выбор текущего значения той же стороны — no-op', () => {
    expect(pickCompareSide(programs, 'p1', 'p2', 'a', 'p1')).toEqual({ aId: 'p1', bId: 'p2' });
    expect(pickCompareSide(programs, 'p1', 'p2', 'b', 'p2')).toEqual({ aId: 'p1', bId: 'p2' });
  });

  it('вырожденный случай: одна программа / пустая сторона', () => {
    const single = [{ id: 'p1' }];
    // та же программа на той же стороне — no-op
    expect(pickCompareSide(single, 'p1', '', 'a', 'p1')).toEqual({ aId: 'p1', bId: '' });
    // пустая сторона просто получает выбранную программу (обменивать нечего)
    expect(pickCompareSide(single, 'p1', '', 'b', 'p1')).toEqual({ aId: 'p1', bId: 'p1' });
    expect(pickCompareSide(single, '', '', 'a', 'p1')).toEqual({ aId: 'p1', bId: '' });
  });

  it('пустой или неизвестный id игнорируется; вход не мутируется', () => {
    expect(pickCompareSide(programs, 'p1', 'p2', 'a', '')).toEqual({ aId: 'p1', bId: 'p2' });
    expect(pickCompareSide(programs, 'p1', 'p2', 'b', 'ghost')).toEqual({ aId: 'p1', bId: 'p2' });
    expect(pickCompareSide([], 'p1', 'p2', 'a', 'p1')).toEqual({ aId: 'p1', bId: 'p2' });
  });
});
