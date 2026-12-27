/**
 * Импорт ручной программы из CSV/XLSX: round-trip с экспортом (`buildProgramCsv`,
 * `buildProgramXlsx`), понятные ошибки на битых файлах и карточка импорта.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { buildProgramCsv, buildProgramXlsx } from '../../../../engines/manual-constructor/manual-export-pro.engine';
import { loadUserPrograms, trySaveUserProgram } from '../../../../engines/user-program/program-store';
import type {
  UserBlock,
  UserProgram,
  UserSession,
  UserWeek,
} from '../../../../engines/user-program/user-program.types';
import { parseProgramCsv, parseProgramXlsx } from '../manual-import';
import { ManualImportCard } from '../ManualImportCard';

const HEADER =
  'Неделя,Фаза,День,Упражнение,Группа,Сеты,Повт,RIR,кг,%1RM,Скорость м/с,Темп,Отдых с,Суперсет,Техника,Комментарий';

function makeProgram(): UserProgram {
  const weeks: UserWeek[] = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: 'ses_w1d1',
          name: 'День 1: Жим',
          focus: '',
          blocks: [
            {
              id: 'blk_press',
              type: 'compound',
              exerciseName: 'Жим штанги лёжа',
              muscle: 'chest',
              role: 'primary',
              comment: 'Тяжёлая база, "акцент"',
              sets: [
                { reps: 8, rir: 2, weight: 100 },
                { reps: 8, rir: 1, weight: 105, tempo: '3-1-1-0', restSec: 150, technique: 'rest_pause' },
              ],
            },
            {
              id: 'blk_fly',
              type: 'isolation',
              exerciseName: 'Разводка гантелей, "бабочка"',
              muscle: 'chest',
              role: 'accessory',
              comment: '=SUM(A1)',
              sets: [{ reps: 12, rir: 3, weight: 20, pctOf1RM: 0.5, velocityMs: 0.55 }],
            },
          ],
        },
        {
          id: 'ses_w1d2',
          name: 'День 2: Ноги',
          focus: '',
          blocks: [
            {
              id: 'blk_squat',
              type: 'compound',
              exerciseName: 'Приседания',
              muscle: 'quads',
              role: 'primary',
              sets: [
                { reps: 5, rir: 2, weight: 120, restSec: 180 },
                { reps: 5, rir: 2, weight: 120, restSec: 180 },
                { reps: 5, rir: 2, weight: 120, restSec: 180 },
              ],
            },
          ],
        },
      ],
    },
    {
      week: 2,
      phase: 'deload',
      deload: true,
      sessions: [
        {
          id: 'ses_w2d1',
          name: 'День 1: Жим',
          focus: '',
          blocks: [
            {
              id: 'blk_press2',
              type: 'compound',
              exerciseName: 'Жим штанги лёжа',
              muscle: 'chest',
              role: 'primary',
              sets: [
                { reps: 6, rir: 1, weight: 110 },
                { reps: 6, rir: 1, weight: 110 },
              ],
            },
          ],
        },
        {
          id: 'ses_w2d2',
          name: 'День 2: Ноги',
          focus: '',
          blocks: [
            {
              id: 'blk_squat2',
              type: 'compound',
              exerciseName: 'Приседания',
              muscle: 'quads',
              role: 'primary',
              sets: [{ reps: 8, rir: 4, weight: 80 }],
            },
          ],
        },
      ],
    },
  ];
  return {
    meta: {
      id: 'prog_test',
      title: 'Тестовая программа',
      author: 'Тест',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: 2,
      weeks: 2,
      direction: 'bb',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    bb: {
      direction: 'bb',
      microcycleTemplate: { daySlots: [] },
      weeks,
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
      constraints: { equipment: [] },
    },
  };
}

/** Программа со всеми расширенными полями редактора для round-trip CSV/XLSX. */
function makeFeatureRichProgram(): UserProgram {
  const program = makeProgram();
  program.meta = { ...program.meta, id: 'prog_roundtrip', title: 'Все фичи', weeks: 2, daysPerWeek: 2 };
  program.bb = {
    ...program.bb!,
    weeks: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        note: 'Неделя 1: объёмная, следим за техникой',
        sessions: [
          {
            id: 'ses_rt_1',
            name: 'День 1: Жим',
            dayOfWeek: 0,
            focus: 'Грудь / трицепс',
            note: 'Заметка к тренировке: разминка плеч',
            warmup: '10 мин дорожка + суставная',
            cooldown: '5 мин растяжка',
            estimatedMin: 65,
            blocks: [
              {
                id: 'blk_rt_1',
                type: 'compound',
                role: 'primary',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                note: 'Лопатки сведены, ноги в пол',
                technique: 'Лопатки сведены, локти под 45°',
                sets: [
                  {
                    reps: 8,
                    rir: 2,
                    weight: 100,
                    tempo: '3-1-1-0',
                    restSec: 150,
                    technique: 'rest_pause',
                    techniques: ['rest_pause', 'drop_set'],
                    weightMode: 'kg',
                    setKind: 'normal',
                  },
                  { reps: 1, rir: 3, weight: 0, holdSeconds: 45, setKind: 'amrap', weightMode: 'kg' },
                ],
              },
              {
                id: 'blk_rt_2',
                type: 'isolation',
                role: 'accessory',
                exerciseName: 'Разводка гантелей',
                muscle: 'chest',
                comment: 'Комментарий из BB-плана',
                sets: [{ reps: 12, rir: 3, weight: 20, weightMode: 'kg' }],
              },
              {
                id: 'blk_rt_3',
                type: 'compound',
                role: 'primary',
                exerciseName: 'Подтягивания',
                muscle: 'back',
                isBodyweight: true,
                note: 'Свой вес',
                sets: [{ reps: 10, rir: 2, weight: 0, setKind: 'emom', weightMode: 'kg' }],
              },
              {
                id: 'blk_rt_4',
                type: 'compound',
                role: 'primary',
                exerciseName: 'Приседания',
                muscle: 'quads',
                note: 'Глубина',
                sets: [
                  {
                    reps: 5,
                    rir: 2,
                    weight: 120,
                    pctOf1RM: 0.725,
                    weightMode: 'pct',
                    restSec: 180,
                    setKind: 'cluster',
                  },
                  { reps: 3, rir: 1, weight: 130, velocityMs: 0.55, weightMode: 'velocity', setKind: 'dropset' },
                  { reps: '8-10', rir: 2, weight: 80, weightMode: 'kg', setKind: 'myo', technique: 'myo_reps' },
                ],
              },
            ],
          },
          {
            id: 'ses_rt_2',
            name: 'День 2: Ноги',
            dayOfWeek: 3,
            focus: '',
            note: 'Ноги: контроль колена',
            estimatedMin: 50,
            blocks: [
              {
                id: 'blk_rt_5',
                type: 'compound',
                role: 'primary',
                exerciseName: 'Румынская тяга',
                muscle: 'hamstrings',
                sets: [{ reps: 8, rir: 2, weight: 90, weightMode: 'kg' }],
              },
            ],
          },
        ],
      },
      {
        week: 2,
        phase: 'deload',
        deload: true,
        deloadApplied: true,
        note: 'Разгрузка недели',
        sessions: [
          {
            id: 'ses_rt_3',
            name: 'День 1: Разгрузка',
            dayOfWeek: 0,
            focus: '',
            note: 'Лёгкая тренировка',
            warmup: 'дорожка 5 мин',
            cooldown: 'дыхание',
            estimatedMin: 35,
            blocks: [
              {
                id: 'blk_rt_6',
                type: 'accessory',
                role: 'accessory',
                exerciseName: 'Приседания',
                muscle: 'quads',
                sets: [{ reps: 6, rir: 4, weight: 80, weightMode: 'kg' }],
              },
            ],
          },
        ],
      },
    ],
  };
  return program;
}

function expectFeatureRich(program: UserProgram): void {
  const weeks = program.bb!.weeks;
  expect(weeks.map((week) => week.week)).toEqual([1, 2]);
  const w1 = weeks[0];
  expect(w1.note).toBe('Неделя 1: объёмная, следим за техникой');
  expect(w1.deload).toBe(false);
  expect(w1.deloadApplied).toBeUndefined();

  const s1 = w1.sessions[0];
  expect(s1.name).toBe('День 1: Жим');
  expect(s1.dayOfWeek).toBe(0);
  expect(s1.focus).toBe('Грудь / трицепс');
  expect(s1.note).toBe('Заметка к тренировке: разминка плеч');
  expect(s1.warmup).toBe('10 мин дорожка + суставная');
  expect(s1.cooldown).toBe('5 мин растяжка');
  expect(s1.estimatedMin).toBe(65);

  const [press, fly, pullup, squat] = s1.blocks;
  expect(press.exerciseName).toBe('Жим штанги лёжа');
  expect(press.note).toBe('Лопатки сведены, ноги в пол');
  expect(press.comment).toBe('Лопатки сведены, ноги в пол');
  expect(press.technique).toBe('Лопатки сведены, локти под 45°');
  expect(press.sets).toHaveLength(2);
  expect(press.sets[0]).toMatchObject({
    reps: 8,
    rir: 2,
    weight: 100,
    tempo: '3-1-1-0',
    restSec: 150,
    technique: 'rest_pause',
    techniques: ['rest_pause', 'drop_set'],
    weightMode: 'kg',
    setKind: 'normal',
  });
  expect(press.sets[1]).toMatchObject({
    reps: 1,
    rir: 3,
    weight: 0,
    holdSeconds: 45,
    setKind: 'amrap',
    weightMode: 'kg',
  });
  expect(press.sets[1].technique).toBeUndefined();
  expect(press.sets[1].techniques).toBeUndefined();

  expect(fly.comment).toBe('Комментарий из BB-плана');
  expect(fly.note).toBe('Комментарий из BB-плана');
  expect(pullup.isBodyweight).toBe(true);
  expect(pullup.note).toBe('Свой вес');
  expect(pullup.sets[0]).toMatchObject({ setKind: 'emom', weight: 0, weightMode: 'kg' });
  expect(squat.sets[0]).toMatchObject({
    weight: 120,
    pctOf1RM: 0.725,
    weightMode: 'pct',
    restSec: 180,
    setKind: 'cluster',
  });
  expect(squat.sets[1]).toMatchObject({
    velocityMs: 0.55,
    weightMode: 'velocity',
    setKind: 'dropset',
    weight: 130,
  });
  expect(squat.sets[2]).toMatchObject({
    reps: '8-10',
    weightMode: 'kg',
    setKind: 'myo',
    technique: 'myo_reps',
  });

  const s2 = w1.sessions[1];
  expect(s2.dayOfWeek).toBe(3);
  expect(s2.note).toBe('Ноги: контроль колена');
  expect(s2.estimatedMin).toBe(50);
  expect(s2.warmup).toBeUndefined();

  const w2 = weeks[1];
  expect(w2.phase).toBe('deload');
  expect(w2.deload).toBe(true);
  expect(w2.deloadApplied).toBe(true);
  expect(w2.note).toBe('Разгрузка недели');
  const s3 = w2.sessions[0];
  expect(s3.dayOfWeek).toBe(0);
  expect(s3.note).toBe('Лёгкая тренировка');
  expect(s3.warmup).toBe('дорожка 5 мин');
  expect(s3.cooldown).toBe('дыхание');
  expect(s3.estimatedMin).toBe(35);
}

/** Неделя из трёх сессий, где «День 1» встречается дважды (не подряд). */
function makeDuplicateDayProgram(): UserProgram {
  const block = (id: string, exerciseName: string, muscle: string, sets: UserBlock['sets']): UserBlock => ({
    id,
    type: 'compound',
    role: 'primary',
    exerciseName,
    muscle,
    sets,
  });
  const sessions: UserSession[] = [
    {
      id: 'ses_dup_a',
      name: 'День 1',
      focus: '',
      blocks: [block('blk_dup_a', 'Жим штанги лёжа', 'chest', [{ reps: 8, rir: 2, weight: 100 }])],
    },
    {
      id: 'ses_dup_b',
      name: 'Ноги',
      focus: '',
      blocks: [block('blk_dup_b', 'Приседания', 'quads', [{ reps: 5, rir: 2, weight: 120 }])],
    },
    {
      id: 'ses_dup_c',
      name: 'День 1',
      focus: '',
      blocks: [block('blk_dup_c', 'Тяга штанги', 'back', [{ reps: 10, rir: 2, weight: 80 }])],
    },
  ];
  const program = makeProgram();
  program.meta = { ...program.meta, daysPerWeek: 3, weeks: 1 };
  program.bb = { ...program.bb!, weeks: [{ week: 1, phase: 'accumulation', deload: false, sessions }] };
  return program;
}

/** Одна неделя, две подряд идущие сессии с одинаковым (в т.ч. пустым) именем. */
function makeConsecutiveSameNameProgram(firstName: string, secondName: string): UserProgram {
  const block = (id: string, exerciseName: string, muscle: string, sets: UserBlock['sets']): UserBlock => ({
    id,
    type: 'compound',
    role: 'primary',
    exerciseName,
    muscle,
    sets,
  });
  const sessions: UserSession[] = [
    {
      id: 'ses_same_a',
      name: firstName,
      focus: '',
      blocks: [block('blk_same_a', 'Жим штанги лёжа', 'chest', [{ reps: 8, rir: 2, weight: 100 }])],
    },
    {
      id: 'ses_same_b',
      name: secondName,
      focus: '',
      blocks: [block('blk_same_b', 'Приседания', 'quads', [{ reps: 5, rir: 2, weight: 120 }])],
    },
  ];
  const program = makeProgram();
  program.meta = { ...program.meta, daysPerWeek: 2, weeks: 1 };
  program.bb = { ...program.bb!, weeks: [{ week: 1, phase: 'accumulation', deload: false, sessions }] };
  return program;
}

/** Компактный ПЛ-день: два одинаковых упражнения с равным числом сетов (3×5 и 3×3). */
function makeCompactPlProgram(): UserProgram {
  return {
    meta: {
      id: 'pl_compact',
      title: 'ПЛ компакт',
      author: '',
      goal: 'pl_strength',
      level: 'intermediate',
      daysPerWeek: 1,
      weeks: 1,
      direction: 'pl',
      createdAt: '',
      updatedAt: '',
      source: 'custom',
    },
    pl: {
      direction: 'pl',
      sourceCycleId: null,
      schedule: [{ sessionIdx: 0, dayOfWeek: 0 }],
      weakPoints: [],
      notes: '',
      workMax: {},
      customWeeks: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          days: [
            {
              name: 'Присед',
              exercises: [
                { name: 'Приседания', lift: 'squat', muscle: 'legs', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] },
                { name: 'Приседания', lift: 'squat', muscle: 'legs', sets: [{ pct: 0.85, reps: 3, sets: 3, rir: 1 }] },
              ],
            },
          ],
        },
      ],
    },
  };
}

/** Тот же ПЛ-день, но два режима — в одном упражнении (маркер «Блок» одинаковый). */
function makeCompactPlSingleEntryProgram(): UserProgram {
  const program = makeCompactPlProgram();
  program.pl = {
    ...program.pl!,
    customWeeks: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'Присед',
            exercises: [
              {
                name: 'Приседания',
                lift: 'squat',
                muscle: 'legs',
                sets: [
                  { pct: 0.75, reps: 5, sets: 3, rir: 2 },
                  { pct: 0.85, reps: 3, sets: 3, rir: 1 },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
  return program;
}

/** Две ПЛ-недели: проверка, что opts.week не сдвигает индексы сессии/блока. */
function makeTwoWeekPlProgram(): UserProgram {
  const program = makeCompactPlProgram();
  program.meta = { ...program.meta, weeks: 2 };
  program.pl = {
    ...program.pl!,
    customWeeks: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'День 1',
            exercises: [{ name: 'Приседания', lift: 'squat', muscle: 'legs', sets: [{ pct: 0.7, reps: 5, sets: 3 }] }],
          },
        ],
      },
      {
        week: 2,
        phase: 'intensification',
        deload: false,
        days: [
          {
            name: 'День 2',
            exercises: [
              { name: 'Приседания', lift: 'squat', muscle: 'legs', sets: [{ pct: 0.8, reps: 3, sets: 3 }] },
              { name: 'Жим лёжа', lift: 'bench', muscle: 'chest', sets: [{ pct: 0.75, reps: 5, sets: 3 }] },
            ],
          },
        ],
      },
    ],
  };
  return program;
}

/** Ожидаемые два блока «Приседания» 3×5 и 3×3 после компактного ПЛ-импорта. */
function expectCompactPl(program: UserProgram): void {
  const sessions = program.bb!.weeks[0].sessions;
  expect(sessions).toHaveLength(1);
  const blocks = sessions[0].blocks;
  expect(blocks.map((block) => block.exerciseName)).toEqual(['Приседания', 'Приседания']);
  expect(blocks.map((block) => block.sets.length)).toEqual([3, 3]);
  expect(blocks.map((block) => block.sets.map((set) => set.reps))).toEqual([
    [5, 5, 5],
    [3, 3, 3],
  ]);
  expect(blocks.map((block) => block.sets.map((set) => set.pctOf1RM))).toEqual([
    [0.75, 0.75, 0.75],
    [0.85, 0.85, 0.85],
  ]);
}

function expectImported(program: UserProgram): void {
  expect(program.meta.direction).toBe('bb');
  expect(program.meta.daysPerWeek).toBe(2);
  expect(program.meta.weeks).toBe(2);
  const weeks = program.bb!.weeks;
  expect(weeks.map((week) => week.week)).toEqual([1, 2]);
  expect(weeks.map((week) => week.phase)).toEqual(['accumulation', 'deload']);
  expect(weeks.map((week) => week.deload)).toEqual([false, true]);
  expect(weeks[0].sessions.map((session) => session.name)).toEqual(['День 1: Жим', 'День 2: Ноги']);

  const press = weeks[0].sessions[0].blocks[0];
  expect(press.exerciseName).toBe('Жим штанги лёжа');
  expect(press.muscle).toBe('chest');
  expect(press.comment).toBe('Тяжёлая база, "акцент"');
  expect(press.sets).toEqual([
    { reps: 8, rir: 2, weight: 100, weightMode: 'kg' },
    {
      reps: 8,
      rir: 1,
      weight: 105,
      weightMode: 'kg',
      tempo: '3-1-1-0',
      restSec: 150,
      technique: 'rest_pause',
    },
  ]);

  const fly = weeks[0].sessions[0].blocks[1];
  expect(fly.exerciseName).toBe('Разводка гантелей, "бабочка"');
  expect(fly.comment).toBe('=SUM(A1)');
  expect(fly.sets).toEqual([{ reps: 12, rir: 3, weight: 20, pctOf1RM: 0.5, velocityMs: 0.55, weightMode: 'kg' }]);

  expect(weeks[0].sessions[1].blocks[0].sets).toHaveLength(3);
  expect(weeks[1].sessions[0].blocks[0].sets).toHaveLength(2);
}

function csvRow(cells: {
  week?: string;
  phase?: string;
  day?: string;
  exercise?: string;
  muscle?: string;
  sets?: string;
  reps?: string;
  rir?: string;
  weight?: string;
  pct?: string;
  velocity?: string;
  tempo?: string;
  rest?: string;
  superset?: string;
  technique?: string;
  comment?: string;
  session?: string;
  block?: string;
}): string {
  const values = [
    cells.week ?? '1',
    cells.phase ?? 'accumulation',
    cells.day ?? 'День 1',
    cells.exercise ?? 'Жим лёжа',
    cells.muscle ?? 'chest',
    cells.sets ?? '1',
    cells.reps ?? '8',
    cells.rir ?? '2',
    cells.weight ?? '',
    cells.pct ?? '',
    cells.velocity ?? '',
    cells.tempo ?? '',
    cells.rest ?? '',
    cells.superset ?? '',
    cells.technique ?? '',
    cells.comment ?? '',
  ];
  if (cells.session !== undefined || cells.block !== undefined) values.push(cells.session ?? '');
  if (cells.block !== undefined) values.push(cells.block);
  return values.map((value) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value)).join(',');
}

describe('parseProgramCsv — round-trip с buildProgramCsv', () => {
  beforeEach(() => localStorage.clear());

  it('восстанавливает недели, дни, упражнения и параметры подходов', () => {
    const csv = buildProgramCsv(makeProgram());
    const result = parseProgramCsv(csv, { title: 'Моя программа' });

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    expect(result.program.meta.title).toBe('Моя программа');
    expectImported(result.program);
  });

  it('экспорт пишет одну строку на подход (9 сетов + заголовок)', () => {
    const csv = buildProgramCsv(makeProgram());
    expect(csv.split('\n').filter((line) => line.trim())).toHaveLength(1 + 9);
  });

  it('собранная программа проходит isUserProgramShape и сохраняется', () => {
    const result = parseProgramCsv(buildProgramCsv(makeProgram()), { title: 'Сохранение' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const saved = trySaveUserProgram(result.program, 'Импорт CSV/XLSX');
    expect(saved.ok).toBe(true);
    expect(loadUserPrograms()).toHaveLength(1);
  });
});

describe('расширенный round-trip CSV/XLSX (холд, setKind, техники, заметки, делод, день недели)', () => {
  const EXTENDED_HEADER = [
    'Неделя',
    'Фаза',
    'День',
    'Упражнение',
    'Группа',
    'Сеты',
    'Повт',
    'RIR',
    'кг',
    '%1RM',
    'Скорость м/с',
    'Темп',
    'Отдых с',
    'Суперсет',
    'Техника',
    'Комментарий',
    'Сессия',
    'Блок',
  ];

  it('CSV: все расширенные поля совпадают после импорта и повторного экспорта', () => {
    const source = makeFeatureRichProgram();
    const csv = buildProgramCsv(source);
    const header = csv.split('\n')[0];
    expect(header.split(',')).toEqual([
      ...EXTENDED_HEADER,
      'День недели',
      'Заметка недели',
      'Заметка сессии',
      'Разминка сессии',
      'Заминка сессии',
      'Длительность мин',
      'Холд с',
      'Тип сета',
      'Режим веса',
      'Делод применён',
      'Свой вес',
      'Фокус дня',
      'Техника блока',
    ]);

    const parsed = parseProgramCsv(csv, { title: 'Фичи CSV' });
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    expectFeatureRich(parsed.program);

    // После импорта программа снова экспортируется тем же набором данных.
    const again = parseProgramCsv(buildProgramCsv(parsed.program));
    expect(again.ok, again.ok ? '' : again.error).toBe(true);
    if (again.ok) expectFeatureRich(again.program);
  });

  it('XLSX: все расширенные поля совпадают после импорта и повторного экспорта', () => {
    const source = makeFeatureRichProgram();
    const exported = buildProgramXlsx(source);
    const bytes = exported instanceof Uint8Array ? exported : new Uint8Array(exported as unknown as ArrayBuffer);
    const parsed = parseProgramXlsx(bytes, { title: 'Фичи XLSX' });
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    expectFeatureRich(parsed.program);

    const reExported = buildProgramXlsx(parsed.program);
    const reBytes =
      reExported instanceof Uint8Array ? reExported : new Uint8Array(reExported as unknown as ArrayBuffer);
    const again = parseProgramXlsx(reBytes);
    expect(again.ok, again.ok ? '' : again.error).toBe(true);
    if (again.ok) expectFeatureRich(again.program);
  });

  it('старый 18-колоночный экспорт не получает новых колонок без данных', () => {
    const csv = buildProgramCsv(makeProgram());
    expect(csv.split('\n')[0].split(',')).toHaveLength(18);
    expect(csv.split('\n')[0].endsWith(',Сессия,Блок')).toBe(true);
  });

  describe('warmupActivator — разминочный активатор блока', () => {
    function programWithActivator(withActivator: boolean): UserProgram {
      const program = makeProgram();
      program.meta.weeks = 1;
      const session = program.bb!.weeks[0].sessions[0];
      program.bb!.weeks = [
        {
          ...program.bb!.weeks[0],
          sessions: [
            {
              ...session,
              blocks: [
                {
                  id: 'blk_act',
                  type: 'accessory',
                  exerciseName: 'Разминка плеч',
                  muscle: 'shoulders',
                  role: 'accessory',
                  sets: [
                    { reps: 15, rir: 4, weight: 20 },
                    { reps: 15, rir: 4, weight: 20 },
                  ],
                  ...(withActivator ? { warmupActivator: true } : {}),
                },
              ],
            },
          ],
        },
      ];
      return program;
    }

    it('CSV: колонка только при наличии, «да» пишется на все подходы блока и читается обратно', () => {
      const csv = buildProgramCsv(programWithActivator(true));
      const lines = csv.trim().split('\n');
      expect(lines[0].split(',')).toHaveLength(19);
      expect(lines[0].endsWith(',Разминочный активатор')).toBe(true);
      expect(lines.slice(1)).toHaveLength(2);
      expect(lines.slice(1).every((line) => line.endsWith(',да'))).toBe(true);

      const parsed = parseProgramCsv(csv);
      expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
      if (!parsed.ok) return;
      const block = parsed.program.bb!.weeks[0].sessions[0].blocks[0];
      expect(block.warmupActivator).toBe(true);

      const plain = buildProgramCsv(programWithActivator(false));
      expect(plain.split('\n')[0].split(',')).toHaveLength(18);
      expect(plain).not.toContain('Разминочный активатор');
    });

    it('XLSX: активатор сохраняется round-trip, без активатора колонки нет', () => {
      const exported = buildProgramXlsx(programWithActivator(true));
      const bytes = exported instanceof Uint8Array ? exported : new Uint8Array(exported as unknown as ArrayBuffer);
      const parsed = parseProgramXlsx(bytes);
      expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
      if (!parsed.ok) return;
      expect(parsed.program.bb!.weeks[0].sessions[0].blocks[0].warmupActivator).toBe(true);

      const plain = buildProgramXlsx(programWithActivator(false));
      const plainBytes = plain instanceof Uint8Array ? plain : new Uint8Array(plain as unknown as ArrayBuffer);
      const wb = XLSX.read(plainBytes, { type: 'array' });
      const rows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets['Программа'], { header: 1 });
      expect(rows[0]).toHaveLength(18);
      expect(rows[0]).not.toContain('Разминочный активатор');
    });

    it('читает колонку по алиасу «Активатор» (да/true/1/yes)', () => {
      for (const value of ['да', 'true', '1', 'yes']) {
        const csv = [`${HEADER},Активатор`, `${csvRow({ exercise: 'Разминка плеч' })},${value}`].join('\n');
        const result = parseProgramCsv(csv);
        expect(result.ok, `${value}: ${result.ok ? '' : result.error}`).toBe(true);
        if (!result.ok) continue;
        expect(result.program.bb!.weeks[0].sessions[0].blocks[0].warmupActivator).toBe(true);
      }
    });
  });

  describe('фокус дня и техника блока (cue)', () => {
    function programWithFocusAndCue(): UserProgram {
      const program = makeProgram();
      program.meta = { ...program.meta, weeks: 1, daysPerWeek: 2 };
      program.bb = {
        ...program.bb!,
        weeks: [
          {
            week: 1,
            phase: 'accumulation',
            deload: false,
            sessions: [
              {
                id: 'ses_focus_1',
                name: 'День 1: Жим',
                focus: 'Грудь / трицепс',
                blocks: [
                  {
                    id: 'blk_focus_1',
                    type: 'compound',
                    role: 'primary',
                    exerciseName: 'Жим штанги лёжа',
                    muscle: 'chest',
                    technique: 'Лопатки сведены, локти под 45°',
                    sets: [
                      { reps: 8, rir: 2, weight: 100 },
                      { reps: 8, rir: 1, weight: 105 },
                    ],
                  },
                ],
              },
              {
                id: 'ses_focus_2',
                name: 'День 2: Ноги',
                focus: '',
                blocks: [
                  {
                    id: 'blk_focus_2',
                    type: 'compound',
                    role: 'primary',
                    exerciseName: 'Приседания',
                    muscle: 'quads',
                    sets: [{ reps: 5, rir: 2, weight: 120 }],
                  },
                ],
              },
            ],
          },
        ],
      };
      return program;
    }

    it('CSV: колонки «Фокус дня» и «Техника блока» в конце, значения переживают round-trip', () => {
      const csv = buildProgramCsv(programWithFocusAndCue());
      const lines = csv.trim().split('\n');
      const header = lines[0].split(',');
      expect(header.slice(-2)).toEqual(['Фокус дня', 'Техника блока']);
      expect(header).toHaveLength(20);
      const rows = lines.slice(1);
      expect(rows.filter((line) => line.includes('Жим штанги лёжа'))).toHaveLength(2);
      for (const row of rows.filter((line) => line.includes('Жим штанги лёжа'))) {
        expect(row).toContain('Грудь / трицепс');
        expect(row).toContain('Лопатки сведены, локти под 45°');
      }

      const parsed = parseProgramCsv(csv);
      expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
      if (!parsed.ok) return;
      const [s1, s2] = parsed.program.bb!.weeks[0].sessions;
      expect(s1.focus).toBe('Грудь / трицепс');
      expect(s1.blocks).toHaveLength(1);
      expect(s1.blocks[0].technique).toBe('Лопатки сведены, локти под 45°');
      expect(s1.blocks[0].sets).toHaveLength(2);
      expect(s2.focus).toBe('');
      expect(s2.blocks[0].technique).toBeUndefined();

      // Повторный экспорт не теряет поля.
      const again = parseProgramCsv(buildProgramCsv(parsed.program));
      expect(again.ok, again.ok ? '' : again.error).toBe(true);
      if (!again.ok) return;
      expect(again.program.bb!.weeks[0].sessions[0].focus).toBe('Грудь / трицепс');
      expect(again.program.bb!.weeks[0].sessions[0].blocks[0].technique).toBe('Лопатки сведены, локти под 45°');
    });

    it('XLSX: колонки и значения сохраняются round-trip', () => {
      const exported = buildProgramXlsx(programWithFocusAndCue());
      const bytes = exported instanceof Uint8Array ? exported : new Uint8Array(exported as unknown as ArrayBuffer);
      const parsed = parseProgramXlsx(bytes);
      expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
      if (!parsed.ok) return;
      const sessions = parsed.program.bb!.weeks[0].sessions;
      expect(sessions[0].focus).toBe('Грудь / трицепс');
      expect(sessions[0].blocks[0].technique).toBe('Лопатки сведены, локти под 45°');
      expect(sessions[1].focus).toBe('');
      expect(sessions[1].blocks[0].technique).toBeUndefined();

      const wb = XLSX.read(bytes, { type: 'array' });
      const rows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets['Программа'], { header: 1 });
      expect(rows[0].slice(-2)).toEqual(['Фокус дня', 'Техника блока']);
    });

    it('без фокуса и техники колонок нет (старый 18-колоночный контракт)', () => {
      const csv = buildProgramCsv(makeProgram());
      const header = csv.split('\n')[0].split(',');
      expect(header).toHaveLength(18);
      expect(header).not.toContain('Фокус дня');
      expect(header).not.toContain('Техника блока');

      const raw = buildProgramXlsx(makeProgram());
      const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as unknown as ArrayBuffer);
      const wb = XLSX.read(bytes, { type: 'array' });
      const rows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets['Программа'], { header: 1 });
      expect(rows[0]).toHaveLength(18);
      expect(rows[0]).not.toContain('Фокус дня');
      expect(rows[0]).not.toContain('Техника блока');
    });

    it('алиасы заголовков (focus/focus of day, cue/block technique) читаются', () => {
      const cases: Array<{ focusHeader: string; cueHeader: string }> = [
        { focusHeader: 'Focus', cueHeader: 'Cue' },
        { focusHeader: 'Focus of day', cueHeader: 'Block technique' },
        { focusHeader: 'Фокус дня', cueHeader: 'Technique block' },
        { focusHeader: 'фокус', cueHeader: 'Technique cue' },
      ];
      for (const { focusHeader, cueHeader } of cases) {
        const csv = [
          `${HEADER},${focusHeader},${cueHeader}`,
          `${csvRow({ exercise: 'Жим лёжа', sets: '2' })},Push,Лопатки вниз`,
          `${csvRow({ exercise: 'Жим лёжа', sets: '2' })},,`,
        ].join('\n');
        const result = parseProgramCsv(csv);
        expect(result.ok, `${focusHeader}/${cueHeader}: ${result.ok ? '' : result.error}`).toBe(true);
        if (!result.ok) continue;
        const session = result.program.bb!.weeks[0].sessions[0];
        expect(session.focus).toBe('Push');
        // Техника в первой строке блока попадает на весь блок, а не разрывает его.
        expect(session.blocks).toHaveLength(1);
        expect(session.blocks[0].sets).toHaveLength(2);
        expect(session.blocks[0].technique).toBe('Лопатки вниз');
      }
    });

    it('битые/пустые значения не ломают парс, а группировка блока сохраняется', () => {
      const csv = [
        `${HEADER},Фокус дня,Техника блока`,
        `${csvRow({ exercise: 'Жим лёжа', sets: '2', comment: 'комментарий' })},=SUM(A1),`,
        `${csvRow({ exercise: 'Жим лёжа', sets: '2' })},,`,
        `${csvRow({ exercise: 'Приседания' })},,"Тяни колени наружу, пауза 2с"`,
        `${csvRow({ exercise: 'Тяга штанги' })},"Верх, ""спина""",`,
      ].join('\n');
      const result = parseProgramCsv(csv);
      expect(result.ok, result.ok ? '' : result.error).toBe(true);
      if (!result.ok) return;
      const sessions = result.program.bb!.weeks[0].sessions;
      expect(sessions).toHaveLength(1);
      const blocks = sessions[0].blocks;
      expect(blocks.map((block) => block.exerciseName)).toEqual(['Жим лёжа', 'Приседания', 'Тяга штанги']);
      expect(blocks[0].sets).toHaveLength(2);
      // Формула-подобный фокус не ломает сессию.
      expect(sessions[0].focus).toContain('SUM(A1)');
      expect(blocks[1].technique).toBe('Тяни колени наружу, пауза 2с');
      expect(blocks[2].technique).toBeUndefined();
    });
  });

  it('новые опциональные колонки: битые значения — ошибка строки с номером и колонкой', () => {
    const header = `${HEADER},Холд с,Тип сета,Режим веса,Делод применён,Свой вес,Длительность мин`;
    const cases = [
      { cells: '0,,,,,', label: 'Холд с' },
      { cells: ',foobar,,,,', label: 'Тип сета' },
      { cells: ',,max,,,,', label: 'Режим веса' },
      { cells: ',,,может,,', label: 'Делод применён' },
      { cells: ',,,,ага,', label: 'Свой вес' },
      { cells: ',,,,,0', label: 'Длительность мин' },
    ];
    for (const { cells, label } of cases) {
      const result = parseProgramCsv([header, `${csvRow({})},${cells}`].join('\n'));
      expect(result.ok, label).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain('Строка 2');
        expect(result.error).toContain(`«${label}»`);
      }
    }
  });
});

describe('taperApplied — опциональная колонка «Тапер применён»', () => {
  function programWithTaper(): UserProgram {
    const program = makeFeatureRichProgram();
    program.meta = { ...program.meta, id: 'prog_taper', title: 'Тапер round-trip' };
    program.bb!.weeks[0] = { ...program.bb!.weeks[0], taperApplied: true };
    program.bb!.weeks[1] = { ...program.bb!.weeks[1], taperApplied: false };
    return program;
  }

  it('CSV: колонка в конце, «да»/«нет», round-trip сохраняет true/false', () => {
    const csv = buildProgramCsv(programWithTaper());
    const lines = csv.trim().split('\n');
    const header = lines[0].split(',');
    expect(header[header.length - 1]).toBe('Тапер применён');
    const dataRows = lines.slice(1);
    expect(dataRows.some((line) => line.endsWith(',да'))).toBe(true);
    expect(dataRows.some((line) => line.endsWith(',нет'))).toBe(true);

    const parsed = parseProgramCsv(csv);
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.program.bb!.weeks[0].taperApplied).toBe(true);
    expect(parsed.program.bb!.weeks[1].taperApplied).toBe(false);
  });

  it('XLSX: колонка в конце, «да»/«нет», round-trip сохраняет true/false', () => {
    const exported = buildProgramXlsx(programWithTaper());
    const bytes = exported instanceof Uint8Array ? exported : new Uint8Array(exported as unknown as ArrayBuffer);
    const wb = XLSX.read(bytes, { type: 'array' });
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets['Программа'], { header: 1 });
    expect(rows[0][rows[0].length - 1]).toBe('Тапер применён');
    expect(rows.slice(1).some((row) => row[row.length - 1] === 'да')).toBe(true);
    expect(rows.slice(1).some((row) => row[row.length - 1] === 'нет')).toBe(true);

    const parsed = parseProgramXlsx(bytes);
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.program.bb!.weeks[0].taperApplied).toBe(true);
    expect(parsed.program.bb!.weeks[1].taperApplied).toBe(false);
  });

  it('без поля колонки нет, старый 18-колоночный файл читается, taperApplied не выставляется', () => {
    const csv = buildProgramCsv(makeProgram());
    const header = csv.split('\n')[0].split(',');
    expect(header).toHaveLength(18);
    expect(header).not.toContain('Тапер применён');

    const parsed = parseProgramCsv(csv);
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.program.bb!.weeks[0].taperApplied).toBeUndefined();
  });

  it('алиасы заголовка (тапер применён/применен, taperapplied, тапер) и пустая ячейка', () => {
    for (const headerName of ['Тапер применён', 'Тапер применен', 'taperApplied', 'Тапер']) {
      const csv = [`${HEADER},${headerName}`, `${csvRow({})},да`, `${csvRow({ exercise: 'Приседания' })},`].join('\n');
      const result = parseProgramCsv(csv);
      expect(result.ok, `${headerName}: ${result.ok ? '' : result.error}`).toBe(true);
      if (!result.ok) continue;
      expect(result.program.bb!.weeks[0].taperApplied).toBe(true);
    }

    const emptyOnly = parseProgramCsv([`${HEADER},Тапер применён`, `${csvRow({})},`].join('\n'));
    expect(emptyOnly.ok, emptyOnly.ok ? '' : emptyOnly.error).toBe(true);
    if (!emptyOnly.ok) return;
    expect('taperApplied' in emptyOnly.program.bb!.weeks[0]).toBe(false);
  });

  it('битое значение «Тапер применён» — ошибка строки с номером и колонкой', () => {
    const result = parseProgramCsv([`${HEADER},Тапер применён`, `${csvRow({})},может`].join('\n'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Строка 2');
      expect(result.error).toContain('«Тапер применён»');
    }
  });
});

describe('parseProgramCsv — несколько сессий с одинаковым «День»', () => {
  it('две сессии «День 1» в одной неделе не сливаются в один день', () => {
    const csv = [
      HEADER,
      csvRow({ day: 'День 1', exercise: 'Жим лёжа' }),
      csvRow({ day: 'Ноги', exercise: 'Приседания' }),
      csvRow({ day: 'День 1', exercise: 'Тяга штанги' }),
    ].join('\n');
    const result = parseProgramCsv(csv);

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const sessions = result.program.bb!.weeks[0].sessions;
    expect(sessions.map((session) => session.name)).toEqual(['День 1', 'Ноги', 'День 1']);
    expect(sessions.map((session) => session.blocks.map((block) => block.exerciseName))).toEqual([
      ['Жим лёжа'],
      ['Приседания'],
      ['Тяга штанги'],
    ]);
  });

  it('две сессии с пустым «День» остаются двумя сессиями', () => {
    const csv = [
      HEADER,
      csvRow({ day: '', exercise: 'Жим лёжа' }),
      csvRow({ day: 'Ноги', exercise: 'Приседания' }),
      csvRow({ day: '', exercise: 'Тяга штанги' }),
    ].join('\n');
    const result = parseProgramCsv(csv);

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const sessions = result.program.bb!.weeks[0].sessions;
    expect(sessions).toHaveLength(3);
    // Пустая ячейка — тоже имя: ран без названия не приклеивается к соседям
    // и получает имя «День N» по позиции.
    expect(sessions.map((session) => session.name)).toEqual(['День 1', 'Ноги', 'День 3']);
    expect(sessions[0].blocks[0].exerciseName).toBe('Жим лёжа');
    expect(sessions[2].blocks[0].exerciseName).toBe('Тяга штанги');
  });

  it('round-trip через buildProgramCsv сохраняет обе одноимённые сессии', () => {
    const csv = buildProgramCsv(makeDuplicateDayProgram());
    const result = parseProgramCsv(csv, { title: 'Дубли' });

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const sessions = result.program.bb!.weeks[0].sessions;
    expect(sessions.map((session) => session.name)).toEqual(['День 1', 'Ноги', 'День 1']);
    expect(sessions.map((session) => session.blocks.map((block) => block.exerciseName))).toEqual([
      ['Жим штанги лёжа'],
      ['Приседания'],
      ['Тяга штанги'],
    ]);
    expect(result.program.meta.daysPerWeek).toBe(3);
  });
});

describe('маркер «Сессия» — две подряд идущие сессии с одинаковым «День»', () => {
  it('CSV: две сессии «День 1» подряд остаются двумя', () => {
    const csv = buildProgramCsv(makeConsecutiveSameNameProgram('День 1', 'День 1'));
    expect(csv.split('\n')[0].endsWith(',Сессия,Блок')).toBe(true);
    // По строке на сессию; в конце — 1-based индекс сессии и пустой «Блок» (ББ).
    expect(
      csv
        .trim()
        .split('\n')
        .slice(1)
        .map((line) => line.split(',').slice(-2)[0]),
    ).toEqual(['1', '2']);

    const result = parseProgramCsv(csv);
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const sessions = result.program.bb!.weeks[0].sessions;
    expect(sessions.map((session) => session.name)).toEqual(['День 1', 'День 1']);
    expect(sessions.map((session) => session.blocks.map((block) => block.exerciseName))).toEqual([
      ['Жим штанги лёжа'],
      ['Приседания'],
    ]);
    expect(result.program.meta.daysPerWeek).toBe(2);
  });

  it('XLSX: две сессии «День 1» подряд остаются двумя', () => {
    const exported = buildProgramXlsx(makeConsecutiveSameNameProgram('День 1', 'День 1'));
    const bytes = exported instanceof Uint8Array ? exported : new Uint8Array(exported as unknown as ArrayBuffer);
    const result = parseProgramXlsx(bytes);

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const sessions = result.program.bb!.weeks[0].sessions;
    expect(sessions.map((session) => session.name)).toEqual(['День 1', 'День 1']);
    expect(sessions.map((session) => session.blocks.map((block) => block.exerciseName))).toEqual([
      ['Жим штанги лёжа'],
      ['Приседания'],
    ]);
  });

  it('старый CSV без «Сессия» читается по-прежнему: одинаковые «День» подряд — один ран', () => {
    const csv = [
      HEADER,
      csvRow({ day: 'День 1', exercise: 'Жим лёжа' }),
      csvRow({ day: 'День 1', exercise: 'Приседания' }),
    ].join('\n');
    const result = parseProgramCsv(csv);

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const sessions = result.program.bb!.weeks[0].sessions;
    expect(sessions).toHaveLength(1);
    expect(sessions[0].name).toBe('День 1');
    expect(sessions[0].blocks.map((block) => block.exerciseName)).toEqual(['Жим лёжа', 'Приседания']);
  });

  it('две подряд идущие сессии с пустым «День» остаются двумя', () => {
    const csv = buildProgramCsv(makeConsecutiveSameNameProgram('', ''));
    const result = parseProgramCsv(csv);

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const sessions = result.program.bb!.weeks[0].sessions;
    expect(sessions).toHaveLength(2);
    // Пустое имя получает подпись по позиции, но сессии не склеиваются.
    expect(sessions.map((session) => session.name)).toEqual(['День 1', 'День 2']);
    expect(sessions.map((session) => session.blocks.map((block) => block.exerciseName))).toEqual([
      ['Жим штанги лёжа'],
      ['Приседания'],
    ]);
  });

  it('8 сессий с маркерами — прежняя ошибка про лимит дней', () => {
    const header = `${HEADER},Сессия`;
    const rows = Array.from({ length: 8 }, (_, index) =>
      csvRow({ day: `День ${index + 1}`, exercise: `Упражнение ${index + 1}`, session: String(index + 1) }),
    );
    const result = parseProgramCsv([header, ...rows].join('\n'));

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('не больше 7');
  });

  it('пустая ячейка наследует маркер той же недели+дня: 4 сессии, не 8', () => {
    const header = `${HEADER},Сессия`;
    const rows: string[] = [];
    for (let day = 1; day <= 4; day++) {
      // Маркер заполнен только в первой строке каждой сессии.
      rows.push(csvRow({ day: `День ${day}`, exercise: `Упражнение ${day}`, session: String(day) }));
      rows.push(csvRow({ day: `День ${day}`, exercise: `Упражнение ${day} (2)`, session: '' }));
    }
    const result = parseProgramCsv([header, ...rows].join('\n'));

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const sessions = result.program.bb!.weeks[0].sessions;
    expect(sessions).toHaveLength(4);
    expect(sessions.map((session) => session.name)).toEqual(['День 1', 'День 2', 'День 3', 'День 4']);
    expect(sessions.map((session) => session.blocks.map((block) => block.exerciseName))).toEqual([
      ['Упражнение 1', 'Упражнение 1 (2)'],
      ['Упражнение 2', 'Упражнение 2 (2)'],
      ['Упражнение 3', 'Упражнение 3 (2)'],
      ['Упражнение 4', 'Упражнение 4 (2)'],
    ]);
  });

  it('текстовая «Сессия» («Утро», «Вечер») — не ошибка, строка читается легаси-раном', () => {
    const csv = [
      `${HEADER},Сессия`,
      csvRow({ day: 'День 1', exercise: 'Жим лёжа', session: 'Утро' }),
      csvRow({ day: 'День 1', exercise: 'Приседания', session: 'Вечер' }),
    ].join('\n');
    const result = parseProgramCsv(csv);

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const sessions = result.program.bb!.weeks[0].sessions;
    expect(sessions).toHaveLength(1);
    expect(sessions[0].blocks.map((block) => block.exerciseName)).toEqual(['Жим лёжа', 'Приседания']);
  });
});

describe('parseProgramXlsx — round-trip с buildProgramXlsx', () => {
  beforeEach(() => localStorage.clear());

  it('читает лист «Программа» и игнорирует лист «Сводка»', () => {
    // buildProgramXlsx типизирован как Uint8Array, но SheetJS type:'array' может
    // вернуть ArrayBuffer — нормализуем, как это делает карточка через file.arrayBuffer().
    const exported = buildProgramXlsx(makeProgram());
    const bytes = exported instanceof Uint8Array ? exported : new Uint8Array(exported as unknown as ArrayBuffer);
    const result = parseProgramXlsx(bytes.slice().buffer as ArrayBuffer, { title: 'Из XLSX' });

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    expect(result.program.meta.title).toBe('Из XLSX');
    expectImported(result.program);
  });

  it('принимает готовый Uint8Array', () => {
    const exported = buildProgramXlsx(makeProgram());
    const bytes = exported instanceof Uint8Array ? exported : new Uint8Array(exported as unknown as ArrayBuffer);
    const result = parseProgramXlsx(bytes);
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    expect(result.program.bb!.weeks).toHaveLength(2);
  });

  it('битый XLSX — понятная ошибка, без исключения', () => {
    const result = parseProgramXlsx(new Uint8Array([1, 2, 3, 4]).buffer);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('XLSX');
  });
});

describe('parseProgramCsv — компактная ПЛ-форма и битые файлы', () => {
  it('ПЛ-экспорт (одна строка = N сетов) разворачивается в N подходов', () => {
    const pl: UserProgram = {
      meta: {
        id: 'pl_test',
        title: 'ПЛ',
        author: '',
        goal: 'pl_strength',
        level: 'intermediate',
        daysPerWeek: 1,
        weeks: 1,
        direction: 'pl',
        createdAt: '',
        updatedAt: '',
        source: 'custom',
      },
      pl: {
        direction: 'pl',
        sourceCycleId: null,
        schedule: [{ sessionIdx: 0, dayOfWeek: 0 }],
        weakPoints: [],
        notes: '',
        workMax: {},
        customWeeks: [
          {
            week: 1,
            phase: 'accumulation',
            deload: false,
            days: [
              {
                name: 'Присед',
                exercises: [
                  {
                    name: 'Приседания',
                    lift: 'squat',
                    muscle: 'legs',
                    sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }],
                  },
                ],
              },
            ],
          },
        ],
      },
    };

    const result = parseProgramCsv(buildProgramCsv(pl));
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const block = result.program.bb!.weeks[0].sessions[0].blocks[0];
    expect(block.exerciseName).toBe('Приседания');
    expect(block.sets).toHaveLength(3);
    expect(block.sets.map((set) => ({ reps: set.reps, pct: set.pctOf1RM, rir: set.rir }))).toEqual([
      { reps: 5, pct: 0.75, rir: 2 },
      { reps: 5, pct: 0.75, rir: 2 },
      { reps: 5, pct: 0.75, rir: 2 },
    ]);
  });

  it('пустой файл — ошибка', () => {
    const result = parseProgramCsv('');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('пуст');
  });

  it('чужой CSV (история тренировок) — ошибка с перечнем колонок', () => {
    const result = parseProgramCsv('date,exercise,set,weight,reps,rpe,rir\n2026-06-01,Жим,1,80,5,7,2');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Неделя');
      expect(result.error).toContain('Повт');
      expect(result.error).toContain('не похоже');
    }
  });

  it('нечисловой вес — ошибка с номером строки и колонкой', () => {
    const result = parseProgramCsv([HEADER, csvRow({ weight: 'abc' })].join('\n'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Строка 2');
      expect(result.error).toContain('кг');
    }
  });

  it('«Сеты» не совпадают с числом строк подходов — ошибка', () => {
    const result = parseProgramCsv(
      [HEADER, csvRow({ sets: '3', exercise: 'Жим лёжа' }), csvRow({ sets: '3', exercise: 'Жим лёжа' })].join('\n'),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('указано 3 сетов');
      expect(result.error).toContain('строк 2');
    }
  });

  it('8 тренировочных дней в неделе — ошибка про лимит', () => {
    const rows = Array.from({ length: 8 }, (_, index) => csvRow({ day: `День ${index + 1}` }));
    const result = parseProgramCsv([HEADER, ...rows].join('\n'));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('не больше 7');
  });

  it('незакрытая кавычка не бросает исключение', () => {
    const result = parseProgramCsv(`${HEADER}\n1,accumulation,День 1,"Жим лёжа,chest,1,8,2,,,,,,,`);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('кавычка');
  });

  it('пустой RIR/вес остаются пустыми, а не превращаются в 2/0', () => {
    const result = parseProgramCsv([HEADER, csvRow({ rir: '', weight: '' })].join('\n'));
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const set = result.program.bb!.weeks[0].sessions[0].blocks[0].sets[0];
    expect(Object.prototype.hasOwnProperty.call(set, 'rir')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(set, 'weight')).toBe(false);
  });
});

describe('маркер «Блок» — компактные ПЛ-строки', () => {
  it('CSV: «присед 3×5 + присед 3×3» — два блока, 6 подходов', () => {
    const csv = buildProgramCsv(makeCompactPlProgram());
    expect(csv.split('\n')[0].endsWith(',Сессия,Блок')).toBe(true);
    const rows = csv.trim().split('\n').slice(1);
    expect(rows.map((line) => line.split(',').slice(-2))).toEqual([
      ['1', '1'],
      ['1', '2'],
    ]);

    const result = parseProgramCsv(csv);
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    expectCompactPl(result.program);
  });

  it('XLSX: два режима в одном упражнении (одинаковый «Блок») — два блока, 6 подходов', () => {
    const program = makeCompactPlSingleEntryProgram();
    // Оба режима относятся к упражнению №1 — маркер одинаковый, но строки не склеиваются.
    expect(
      buildProgramCsv(program)
        .trim()
        .split('\n')
        .slice(1)
        .map((line) => line.split(',').slice(-2)),
    ).toEqual([
      ['1', '1'],
      ['1', '1'],
    ]);

    const exported = buildProgramXlsx(program);
    const bytes = exported instanceof Uint8Array ? exported : new Uint8Array(exported as unknown as ArrayBuffer);
    const result = parseProgramXlsx(bytes);

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    expectCompactPl(result.program);
  });

  it('ББ-экспорт пишет пустой «Блок» — импорт идёт по строке на подход', () => {
    const csv = buildProgramCsv(makeProgram());
    expect(csv.split('\n')[0].endsWith(',Сессия,Блок')).toBe(true);
    expect(
      csv
        .trim()
        .split('\n')
        .slice(1)
        .every((line) => line.endsWith(',')),
    ).toBe(true);

    const result = parseProgramCsv(csv);
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    expectImported(result.program);
  });

  it('смешанные маркеры: компактная строка и ББ-подходы не склеиваются', () => {
    const header = `${HEADER},Сессия,Блок`;
    const csv = [
      header,
      csvRow({ exercise: 'Приседания', reps: '5', sets: '3', session: '1', block: '1' }),
      csvRow({ exercise: 'Жим лёжа', reps: '8', sets: '2', session: '1', block: '' }),
      csvRow({ exercise: 'Жим лёжа', reps: '8', sets: '2', session: '1', block: '' }),
      csvRow({ exercise: 'Приседания', reps: '3', sets: '3', session: '1', block: '2' }),
    ].join('\n');
    const result = parseProgramCsv(csv);

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const blocks = result.program.bb!.weeks[0].sessions[0].blocks;
    expect(blocks.map((block) => block.exerciseName)).toEqual(['Приседания', 'Жим лёжа', 'Приседания']);
    expect(blocks.map((block) => block.sets.length)).toEqual([3, 2, 3]);
    expect(blocks.map((block) => block.sets.map((set) => set.reps))).toEqual([
      [5, 5, 5],
      [8, 8],
      [3, 3, 3],
    ]);
  });

  it('старый ПЛ-файл без «Блок» и «Сессия» разворачивается по-прежнему', () => {
    const result = parseProgramCsv(
      [HEADER, csvRow({ exercise: 'Приседания', sets: '3', reps: '5', pct: '75' })].join('\n'),
    );

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const block = result.program.bb!.weeks[0].sessions[0].blocks[0];
    expect(block.sets).toHaveLength(3);
    expect(block.sets.map((set) => set.reps)).toEqual([5, 5, 5]);
  });

  it('opts.week: индексы сессии/блока считаются внутри недели и не сдвигаются', () => {
    // Полный экспорт: маркеры «Сессия»/«Блок» начинаются с 1 на каждой неделе.
    const full = buildProgramCsv(makeTwoWeekPlProgram());
    expect(full.split('\n')[0].endsWith(',Сессия,Блок')).toBe(true);
    expect(
      full
        .trim()
        .split('\n')
        .slice(1)
        .map((line) => line.split(',').slice(-2)),
    ).toEqual([
      ['1', '1'],
      ['1', '1'],
      ['1', '2'],
    ]);

    const csv = buildProgramCsv(makeTwoWeekPlProgram(), { week: 1 });
    const rows = csv.trim().split('\n').slice(1);
    expect(rows).toHaveLength(1);
    expect(rows.map((line) => line.split(',').slice(-2))).toEqual([['1', '1']]);

    const result = parseProgramCsv(csv);
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const weeks = result.program.bb!.weeks;
    expect(weeks.map((week) => week.week)).toEqual([1]);
    expect(weeks[0].sessions[0].blocks.map((block) => block.exerciseName)).toEqual(['Приседания']);
    expect(result.program.meta.weeks).toBe(1);
    expect(result.program.meta.daysPerWeek).toBe(1);
  });

  it('экспорт только недели 2 (opts.week) перенумеровывается в 1 и импортируется', () => {
    const csv = buildProgramCsv(makeTwoWeekPlProgram(), { week: 2 });
    const result = parseProgramCsv(csv);

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const weeks = result.program.bb!.weeks;
    expect(weeks.map((week) => week.week)).toEqual([1]);
    expect(weeks[0].sessions[0].blocks.map((block) => block.exerciseName)).toEqual(['Приседания', 'Жим лёжа']);
    expect(weeks[0].sessions[0].blocks.map((block) => block.sets.length)).toEqual([3, 3]);
    expect(result.program.meta.weeks).toBe(1);
  });
});

describe('краевые случаи импорта: имена, %1RM, недели, повторы, неконечные числа', () => {
  it('пустое «Упражнение» — ошибка с номером строки, а не тихий пропуск', () => {
    const result = parseProgramCsv([HEADER, csvRow({ exercise: '' })].join('\n'));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Строка 2');
      expect(result.error).toContain('«Упражнение»');
      expect(result.error).toContain('пустое');
    }
  });

  it('частично пустая ПЛ-программа: имя упражнения пустое — ошибка, подходы не теряются молча', () => {
    const program = makeCompactPlProgram();
    program.pl!.customWeeks![0].days[0].exercises[0].name = '';

    const result = parseProgramCsv(buildProgramCsv(program));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Строка 2');
      expect(result.error).toContain('«Упражнение»');
      expect(result.error).toContain('пустое');
    }
  });

  it('%1RM: доля вместо процентов — подсказка «укажите проценты (75), а не долю (0.75)»', () => {
    for (const pct of ['0.75', '0,75', '0.05']) {
      const result = parseProgramCsv([HEADER, csvRow({ pct })].join('\n'));
      expect(result.ok, `pct=${pct}`).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain('Строка 2');
        expect(result.error).toContain('а не долю');
      }
    }
  });

  it('%1RM: 0 — «не задано» (старые экспорты писали 0), 160 — ошибка диапазона 1–150', () => {
    const zero = parseProgramCsv([HEADER, csvRow({ pct: '0' })].join('\n'));
    expect(zero.ok, zero.ok ? '' : zero.error).toBe(true);
    if (zero.ok) {
      const set = zero.program.bb!.weeks[0].sessions[0].blocks[0].sets[0];
      expect(set.pctOf1RM).toBeUndefined();
      expect(set.weightMode).not.toBe('pct');
    }
    const over = parseProgramCsv([HEADER, csvRow({ pct: '160' })].join('\n'));
    expect(over.ok, 'pct=160').toBe(false);
    if (!over.ok) {
      expect(over.error).toContain('Строка 2');
      expect(over.error).toContain('1–150');
    }
  });

  it('%1RM: 5 % (скорость/реабилитация) проходит и переживает round-trip', () => {
    const result = parseProgramCsv([HEADER, csvRow({ pct: '5' })].join('\n'));
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const set = result.program.bb!.weeks[0].sessions[0].blocks[0].sets[0];
    expect(set.pctOf1RM).toBe(0.05);
    expect(set.weightMode).toBe('pct');

    // Экспорт пишет «5», импорт снова даёт 0.05 — файл не ломается на низких %.
    const csv = buildProgramCsv(result.program);
    const again = parseProgramCsv(csv);
    expect(again.ok, again.ok ? '' : again.error).toBe(true);
    if (again.ok) {
      expect(again.program.bb!.weeks[0].sessions[0].blocks[0].sets[0].pctOf1RM).toBe(0.05);
    }
  });

  it('%1RM: дробные проценты (72.5) сохраняются как 0.725, граница 10 — как 0.1', () => {
    const fractional = parseProgramCsv([HEADER, csvRow({ pct: '72.5' })].join('\n'));
    expect(fractional.ok, fractional.ok ? '' : fractional.error).toBe(true);
    if (fractional.ok) {
      const set = fractional.program.bb!.weeks[0].sessions[0].blocks[0].sets[0];
      expect(set.pctOf1RM).toBe(0.725);
      expect(set.weightMode).toBe('pct');
    }

    const boundary = parseProgramCsv([HEADER, csvRow({ pct: '10' })].join('\n'));
    expect(boundary.ok, boundary.ok ? '' : boundary.error).toBe(true);
    if (boundary.ok) {
      expect(boundary.program.bb!.weeks[0].sessions[0].blocks[0].sets[0].pctOf1RM).toBe(0.1);
    }
  });

  it('недели 1 и 5 — ошибка «недели должны идти подряд 1..N»', () => {
    const csv = [
      HEADER,
      csvRow({ week: '1', exercise: 'Жим лёжа' }),
      csvRow({ week: '5', exercise: 'Приседания' }),
    ].join('\n');
    const result = parseProgramCsv(csv);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('подряд 1..2');
      expect(result.error).toContain('в файле 1, 5');
    }
  });

  it('только неделя 2 (без первой) — ошибка: runtime индексирует по week-1', () => {
    const result = parseProgramCsv([HEADER, csvRow({ week: '2' })].join('\n'));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('подряд 1..1');
      expect(result.error).toContain('в файле 2');
    }
  });

  it('meta: weeks — длина цикла, daysPerWeek — максимум дней при разной ширине недель', () => {
    const csv = [
      HEADER,
      csvRow({ week: '1', day: 'День 1', exercise: 'Жим лёжа' }),
      csvRow({ week: '2', day: 'День 1', exercise: 'Приседания' }),
      csvRow({ week: '2', day: 'День 2', exercise: 'Тяга штанги' }),
    ].join('\n');
    const result = parseProgramCsv(csv);

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    expect(result.program.meta.weeks).toBe(2);
    expect(result.program.meta.daysPerWeek).toBe(2);
    expect(result.program.bb!.weeks.map((week) => week.sessions.length)).toEqual([1, 2]);
  });

  it('повторы: диапазоны «8-10»/«8–10» — строкой, одиночное число — числом, AMRAP — как раньше', () => {
    const csv = [
      HEADER,
      csvRow({ exercise: 'Жим лёжа', reps: '8-10' }),
      csvRow({ exercise: 'Тяга штанги', reps: '8–10' }),
      csvRow({ exercise: 'Приседания', reps: '5' }),
      csvRow({ exercise: 'Подтягивания', reps: 'AMRAP' }),
    ].join('\n');
    const result = parseProgramCsv(csv);

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const blocks = result.program.bb!.weeks[0].sessions[0].blocks;
    expect(blocks.map((block) => block.sets.map((set) => set.reps))).toEqual([['8-10'], ['8-10'], [5], ['AMRAP']]);
  });

  it('нечисловой диапазон повторов («восемь-десять») — ошибка строки', () => {
    const result = parseProgramCsv([HEADER, csvRow({ reps: 'восемь-десять' })].join('\n'));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Строка 2');
      expect(result.error).toContain('«Повт»');
    }
  });

  it('схемы повторов редактора (5/3/1+, AMRAP-2, 12+AMRAP, 8-10+, 15 + 5×3) — строкой и round-trip', () => {
    const schemes = ['5/3/1+', 'AMRAP-2', '12+AMRAP', '8-10+', '15 + 5×3'];
    const csv = [HEADER, ...schemes.map((reps, index) => csvRow({ exercise: `Упражнение ${index + 1}`, reps }))].join(
      '\n',
    );

    const result = parseProgramCsv(csv);
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const blocks = result.program.bb!.weeks[0].sessions[0].blocks;
    expect(blocks.map((block) => block.sets[0].reps)).toEqual(schemes);

    const roundtrip = parseProgramCsv(buildProgramCsv(result.program));
    expect(roundtrip.ok, roundtrip.ok ? '' : roundtrip.error).toBe(true);
    if (!roundtrip.ok) return;
    expect(roundtrip.program.bb!.weeks[0].sessions[0].blocks.map((block) => block.sets[0].reps)).toEqual(schemes);
  });

  it('RIR >5 — ошибка строки (0–5, как в рантайме/редакторе)', () => {
    const bad = parseProgramCsv([HEADER, csvRow({ rir: '6' })].join('\n'));
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error).toContain('Строка 2');
      expect(bad.error).toContain('RIR');
      expect(bad.error).toContain('0–5');
    }
    const ok = parseProgramCsv([HEADER, csvRow({ rir: '5' })].join('\n'));
    expect(ok.ok, ok.ok ? '' : ok.error).toBe(true);
    if (ok.ok) expect(ok.program.bb!.weeks[0].sessions[0].blocks[0].sets[0].rir).toBe(5);
  });

  it('мульти-техники через / разбираются в technique + techniques[] и переживают экспорт', () => {
    const result = parseProgramCsv([HEADER, csvRow({ technique: 'rest_pause/drop_set' })].join('\n'));
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const set = result.program.bb!.weeks[0].sessions[0].blocks[0].sets[0];
    expect(set.technique).toBe('rest_pause');
    expect(set.techniques).toEqual(['rest_pause', 'drop_set']);
    expect(buildProgramCsv(result.program)).toContain('rest_pause/drop_set');
  });

  it('делод-неделя помечается deloadApplied, колонка «День недели» переносит dayOfWeek', () => {
    const csv = [
      `${HEADER},День недели`,
      `${csvRow({ phase: 'deload', day: 'День 1', exercise: 'Приседания' })},2`,
    ].join('\n');

    const result = parseProgramCsv(csv);
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const week = result.program.bb!.weeks[0];
    expect(week.phase).toBe('deload');
    expect(week.deload).toBe(true);
    expect(week.deloadApplied).toBe(true);
    expect(week.sessions[0].dayOfWeek).toBe(2);
  });

  it('комментарий к упражнению пишется и в note (редактор), и в comment (совместимость)', () => {
    const result = parseProgramCsv(
      [
        HEADER,
        csvRow({ comment: 'Лопатки сведены, ноги в пол' }),
        csvRow({ exercise: 'Приседания', comment: '' }),
      ].join('\n'),
    );

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const [press, squat] = result.program.bb!.weeks[0].sessions[0].blocks;

    expect(press.comment).toBe('Лопатки сведены, ноги в пол');
    expect(press.note).toBe('Лопатки сведены, ноги в пол');
    expect(squat.comment).toBeUndefined();
    expect(squat.note).toBeUndefined();
  });

  it('«Infinity»/«1e309» в числовых ячейках — ошибка строки, не неконечное значение', () => {
    const cases: Array<{ label: string; row: string }> = [
      { label: 'кг', row: csvRow({ weight: 'Infinity' }) },
      { label: 'кг', row: csvRow({ weight: '1e309' }) },
      { label: '%1RM', row: csvRow({ pct: 'Infinity' }) },
      { label: 'Сеты', row: csvRow({ sets: '1e309' }) },
      { label: 'Повт', row: csvRow({ reps: '1e309' }) },
    ];
    for (const { label, row } of cases) {
      const result = parseProgramCsv([HEADER, row].join('\n'));
      expect(result.ok, `${label}: ${row}`).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain('Строка 2');
        expect(result.error).toContain(`«${label}»`);
      }
    }
  });

  it('XLSX: неконечное число в «кг» — ошибка строки, а не потерянная ячейка', () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Неделя', 'День', 'Упражнение', 'Сеты', 'Повт', 'кг'],
      [1, 'День 1', 'Жим лёжа', 1, 8, Infinity],
    ]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Программа');
    const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const result = parseProgramXlsx(bytes);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Строка 2');
      expect(result.error).toContain('«кг»');
    }
  });

  it('CSV/XLSX: фаза сессии (phaseOverride) и характер (character) переносятся round-trip', () => {
    const program = makeProgram();
    const session = program.bb!.weeks[0].sessions[0];
    session.phaseOverride = 'intensification';
    session.character = 'тяж';
    for (const variant of ['csv', 'xlsx'] as const) {
      let result;
      if (variant === 'csv') {
        result = parseProgramCsv(buildProgramCsv(program));
      } else {
        const raw = buildProgramXlsx(program);
        const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as unknown as ArrayBuffer);
        result = parseProgramXlsx(bytes);
      }
      expect(result.ok, `${variant}: ${result.ok ? '' : result.error}`).toBe(true);
      if (!result.ok) continue;
      const imported = result.program.bb!.weeks[0].sessions[0];
      expect(imported.phaseOverride).toBe('intensification');
      expect(imported.character).toBe('тяж');
    }
    // Без полей — колонок нет (старые 18-колоночные файлы совместимы).
    const header = buildProgramCsv(makeProgram()).split('\n')[0];
    expect(header).not.toContain('Фаза сессии');
    expect(header).not.toContain('Характер сессии');
  });

  it('XLSX: невалидные «Фаза сессии»/«Характер сессии» — ошибка строки', () => {
    for (const [col, bad] of [
      ['Фаза сессии', 'bogus'],
      ['Характер сессии', 'тяжёлый'],
    ] as const) {
      const sheet = XLSX.utils.aoa_to_sheet([
        ['Неделя', 'День', 'Упражнение', 'Сеты', 'Повт', col],
        [1, 'День 1', 'Жим лёжа', 1, 8, bad],
      ]);
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, 'Программа');
      const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
      const result = parseProgramXlsx(bytes);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain('Строка 2');
        expect(result.error).toContain(`«${col}»`);
      }
    }
  });

  it('XLSX: логические TRUE/FALSE в tri-state колонках читаются как да/нет (не теряются)', () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Неделя', 'День', 'Упражнение', 'Сеты', 'Повт', 'Делод применён', 'Тапер применён'],
      [1, 'День 1', 'Жим лёжа', 1, 8, false, true],
    ]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Программа');
    const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const result = parseProgramXlsx(bytes);

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const week = result.program.bb!.weeks[0];
    expect(week.deloadApplied).toBe(false);
    expect(week.taperApplied).toBe(true);
  });

  it('«accumulation (deload)» — фаза accumulation с флагом deload', () => {
    const result = parseProgramCsv([HEADER, csvRow({ phase: 'accumulation (deload)' })].join('\n'));

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const week = result.program.bb!.weeks[0];
    expect(week.phase).toBe('accumulation');
    expect(week.deload).toBe(true);
  });

  it('BB phase «deload» с deload:false импортируется как deload:true (ожидаемо)', () => {
    const program = makeProgram();
    program.bb!.weeks[1].phase = 'deload';
    program.bb!.weeks[1].deload = false;

    // Экспорт пишет «deload» без суффикса: фаза уже deload.
    const csv = buildProgramCsv(program);
    const result = parseProgramCsv(csv);

    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const week = result.program.bb!.weeks[1];
    expect(week.phase).toBe('deload');
    expect(week.deload).toBe(true);
  });
});

describe('сохранение импорта', () => {
  beforeEach(() => localStorage.clear());

  it('переполнение хранилища даёт reason=storage, а не ложный успех', () => {
    const result = parseProgramCsv(buildProgramCsv(makeProgram()));
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const saved = trySaveUserProgram(result.program, 'Импорт CSV/XLSX');
    spy.mockRestore();

    expect(saved.ok).toBe(false);
    expect(saved.reason).toBe('storage');
  });

  it('битая структура не сохраняется (reason=invalid) — «успех» не показывается', () => {
    const invalid = {
      meta: { id: 'broken', title: 'broken', direction: 'bb', daysPerWeek: 4, weeks: 4 },
    } as unknown as UserProgram;
    const saved = trySaveUserProgram(invalid, 'Импорт CSV/XLSX');

    expect(saved.ok).toBe(false);
    expect(saved.reason).toBe('invalid');
  });
});

describe('ManualImportCard — APK-safe разметка', () => {
  const src = readFileSync('src/ui/screens/TrainingScreen_parts/ManualImportCard.tsx', 'utf8');
  const code = src
    .split(/\r?\n/)
    .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
    .join('\n');

  it('рендерит заголовок, кнопку и скрытый file-input', () => {
    const { getByText, getByLabelText, container } = render(
      createElement(ManualImportCard, { onImported: () => undefined }),
    );

    expect(getByText(/Импорт CSV \/ XLSX/)).toBeTruthy();
    const button = getByLabelText('Выбрать файл программы CSV или XLSX') as HTMLButtonElement;
    expect(button.tagName).toBe('BUTTON');
    expect(button.style.minHeight).toBe('44px');

    const input = container.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input!.accept).toContain('.csv');
    expect(input!.accept).toContain('.xlsx');
    expect(input!.style.display).toBe('none');
  });

  it('без нативных select/checkbox и без мелких тап-зон', () => {
    expect(code).not.toMatch(/<select[\s>]/);
    expect(code).not.toMatch(/type=["']checkbox["']/);
    expect(code).toContain('minHeight: 44');
  });

  it('успешный импорт не считает перенесённые холд/setKind/мульти-техники потерей', async () => {
    localStorage.clear();
    const { container } = render(createElement(ManualImportCard, { onImported: () => undefined }));
    const input = container.querySelector('input[data-manual-import-input]') as HTMLInputElement;
    const csv = [HEADER, csvRow({ comment: 'заметка' })].join('\n');
    const file = { name: 'plan.csv', size: csv.length, type: 'text/csv', text: async () => csv };
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);

    // Сначала предпросмотр — запись только после подтверждения.
    const preview = await waitFor(() => {
      const el = container.querySelector('[data-manual-import-preview="open"]') as HTMLElement | null;
      expect(el).not.toBeNull();
      return el!;
    });
    fireEvent.click(preview.querySelector('[data-manual-import-confirm]') as HTMLElement);

    await waitFor(() => expect(container.querySelector('[data-import-status="ok"]')).not.toBeNull());
    const lossesText = container.querySelector('[data-import-losses]')?.textContent ?? '';
    expect(lossesText).not.toContain('Холд');
    expect(lossesText).not.toContain('мульти-техники');
    expect(lossesText).not.toContain('Расписание по дням недели');
    const setLoss = container.querySelector('[data-import-loss="set-extras"]');
    expect(setLoss?.textContent).toContain('Заметка подхода');
    expect(setLoss?.textContent).toContain('нет данных');
    const blockExtras = container.querySelector('[data-import-loss="block-extras"]')?.textContent ?? '';
    expect(blockExtras).toContain('нет данных');
    expect(blockExtras).not.toContain('разминочные подходы');
    // Техника блока (cue) переносится колонкой «Техника блока», больше не потеря.
    expect(blockExtras).not.toContain('cue');
    expect(blockExtras).not.toContain('техника блока');
    const scheduleNotes = container.querySelector('[data-import-loss="schedule-notes"]')?.textContent ?? '';
    expect(scheduleNotes).toContain('микроцикл');
    // Флаги сессии phaseOverride/character переносятся колонками «Фаза сессии»/«Характер сессии».
    expect(scheduleNotes).not.toContain('phaseOverride');
    expect(scheduleNotes).not.toContain('character');
    // taperApplied переносится колонкой «Тапер применён», больше не потеря.
    expect(scheduleNotes).not.toContain('taperApplied');
    // Фокус дня переносится колонкой «Фокус дня», больше не потеря.
    expect(scheduleNotes).not.toContain('Фокус дня');
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
