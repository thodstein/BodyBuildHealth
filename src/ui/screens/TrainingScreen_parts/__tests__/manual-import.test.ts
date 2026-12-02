/**
 * Импорт ручной программы из CSV/XLSX: round-trip с экспортом (`buildProgramCsv`,
 * `buildProgramXlsx`), понятные ошибки на битых файлах и карточка импорта.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { readFileSync } from 'node:fs';
import { render } from '@testing-library/react';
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
});

afterEach(() => {
  vi.restoreAllMocks();
});
