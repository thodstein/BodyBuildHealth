import { describe, expect, it } from 'vitest';
import {
  detectWorkoutCsvSource,
  mergeWorkoutsIntoDiary,
  parseWorkoutCsv,
  undoImportedWorkouts,
  type ImportedWorkout,
} from '../workout-import.engine';

const STRONG_CSV =
  '\uFEFFDate,Workout Name,Exercise Name,Set Order,Weight (kg),Reps,RPE\r\n' +
  '2026-01-05 18:30:00,День A,Жим лёжа,1,80,8,8\r\n' +
  '2026-01-05 18:30:00,День A,Жим лёжа,2,80,8,8.5\r\n' +
  '2026-01-05 18:30:00,День A,Жим лёжа,3,"82,5",7,\r\n' +
  '2026-01-05 18:30:00,День A,Присед,1,100,5,\r\n' +
  '2026-01-05 18:30:00,День A,Присед,2,100,5,\r\n';

const HEVY_CSV = [
  'title,start_time,end_time,duration,description,exercise_title,set_index,set_type,weight_kg,reps,rpe,notes',
  '"Push Day",2026-01-06T10:00:00,2026-01-06T11:00:00,60,,Bench Press,0,normal,70.5,10,8,',
  '"Push Day",2026-01-06T10:00:00,2026-01-06T11:00:00,60,,Bench Press,1,normal,70.5,9,,',
  '"Push Day",2026-01-06T10:00:00,2026-01-06T11:00:00,60,,"Triceps Pushdown",0,normal,25,12,9,',
].join('\n');

const FITNOTES_CSV = [
  'Date,Exercise,Category,Weight,Weight Unit,Reps,Notes',
  '2026-01-07,Squat,Legs,100,kg,5,',
  '2026-01-07,Squat,Legs,100,kg,5,',
  '2026-01-07,Bench Press,Chest,135,lbs,8,',
  '15.01.2026,Row,Back,60,kg,10,',
].join('\n');

describe('detectWorkoutCsvSource', () => {
  it('распознаёт Strong, Hevy, FitNotes, generic и unknown (case/trim/BOM)', () => {
    expect(
      detectWorkoutCsvSource(['Date', 'Workout Name', 'Exercise Name', 'Set Order', 'Weight (kg)', 'Reps', 'RPE']),
    ).toBe('strong');
    expect(detectWorkoutCsvSource(['  date ', ' exercise_name ', 'set_order', 'weight', 'reps'])).toBe('strong');

    expect(
      detectWorkoutCsvSource(['title', 'start_time', 'exercise_title', 'set_index', 'weight_kg', 'reps', 'rpe']),
    ).toBe('hevy');
    expect(detectWorkoutCsvSource(['exercise_title', 'set_index', 'reps'])).toBe('hevy');
    expect(detectWorkoutCsvSource(['\uFEFFExercise_Title', 'Weight_Kg', 'Reps'])).toBe('hevy');

    expect(detectWorkoutCsvSource(['Date', 'Exercise', 'Category', 'Weight', 'Weight Unit', 'Reps'])).toBe('fitnotes');
    expect(detectWorkoutCsvSource(['Date', 'Exercise', 'Weight', 'Reps', 'Weight Unit'])).toBe('fitnotes');

    expect(detectWorkoutCsvSource(['Date', 'Exercise', 'Weight', 'Reps'])).toBe('generic');
    expect(detectWorkoutCsvSource(['reps', 'weight_kg', 'exercise_name', 'date', 'rpe', 'rir'])).toBe('generic');
    expect(detectWorkoutCsvSource(['Date', 'Exercise Name', 'Reps'])).toBe('generic');

    expect(detectWorkoutCsvSource(['foo', 'bar'])).toBe('unknown');
    expect(detectWorkoutCsvSource([])).toBe('unknown');
  });
});

describe('parseWorkoutCsv — Strong', () => {
  it('BOM/CRLF/кавычки/десятичная запятая, сортировка по Set Order, группировка упражнений', () => {
    const snapshot = STRONG_CSV;
    const result = parseWorkoutCsv(STRONG_CSV);
    expect(STRONG_CSV).toBe(snapshot);
    expect(result.source).toBe('strong');
    expect(result.skippedRows).toBe(0);
    expect(result.warnings).toEqual([]);
    expect(result.workouts).toEqual([
      {
        date: '2026-01-05',
        name: 'День A',
        source: 'strong',
        exercises: [
          {
            exerciseName: 'Жим лёжа',
            sets: [
              { weightKg: 80, reps: 8, rpe: 8 },
              { weightKg: 80, reps: 8, rpe: 8.5 },
              { weightKg: 82.5, reps: 7 },
            ],
          },
          {
            exerciseName: 'Присед',
            sets: [
              { weightKg: 100, reps: 5 },
              { weightKg: 100, reps: 5 },
            ],
          },
        ],
      },
    ]);
    expect('rir' in result.workouts[0].exercises[0].sets[0]).toBe(false);
  });

  it('lbs в значении и в заголовке конвертируются в кг; голый Weight — кг по умолчанию', () => {
    const valueUnits = [
      'Date,Workout Name,Exercise Name,Set Order,Weight,Reps,RPE',
      '2026-01-05,День A,Становая,3,100,5,',
      '2026-01-05,День A,Становая,1,225 lb,3,',
      '2026-01-05,День A,Становая,2,"100,0 kg",5,',
    ].join('\r\n');
    const parsed = parseWorkoutCsv(valueUnits);
    expect(parsed.source).toBe('strong');
    expect(parsed.skippedRows).toBe(0);
    expect(parsed.workouts[0].exercises[0].sets).toEqual([
      { weightKg: 102.06, reps: 3 },
      { weightKg: 100, reps: 5 },
      { weightKg: 100, reps: 5 },
    ]);
    expect(parsed.warnings.some((w) => w.includes('фунтов'))).toBe(true);

    const headerLb = [
      'Date,Workout Name,Exercise Name,Set Order,Weight (lbs),Reps',
      '2026-01-08,День B,Жим,1,135,8',
    ].join('\n');
    const lbParsed = parseWorkoutCsv(headerLb);
    expect(lbParsed.workouts[0].exercises[0].sets).toEqual([{ weightKg: 61.23, reps: 8 }]);
  });

  it('одна дата + разные Workout Name → отдельные тренировки в порядке появления', () => {
    const csv = [
      'Date,Workout Name,Exercise Name,Set Order,Weight (kg),Reps',
      '2026-05-01,Утро,Присед,2,100,5',
      '2026-05-01,Вечер,Жим,1,80,8',
      '2026-05-01,Утро,Присед,1,100,5',
    ].join('\n');
    const parsed = parseWorkoutCsv(csv);
    expect(parsed.workouts.map((w) => w.name)).toEqual(['Утро', 'Вечер']);
    expect(parsed.workouts[0].exercises).toEqual([
      {
        exerciseName: 'Присед',
        sets: [
          { weightKg: 100, reps: 5 },
          { weightKg: 100, reps: 5 },
        ],
      },
    ]);
    expect(parsed.workouts[1].exercises).toHaveLength(1);
    expect(parsed.workouts[1].exercises[0].exerciseName).toBe('Жим');
  });
});

describe('parseWorkoutCsv — Hevy', () => {
  it('заголовки hevy, start_time, set_index, title как имя тренировки', () => {
    const result = parseWorkoutCsv(HEVY_CSV);
    expect(result.source).toBe('hevy');
    expect(result.skippedRows).toBe(0);
    expect(result.warnings).toEqual([]);
    expect(result.workouts).toEqual([
      {
        date: '2026-01-06',
        name: 'Push Day',
        source: 'hevy',
        exercises: [
          {
            exerciseName: 'Bench Press',
            sets: [
              { weightKg: 70.5, reps: 10, rpe: 8 },
              { weightKg: 70.5, reps: 9 },
            ],
          },
          {
            exerciseName: 'Triceps Pushdown',
            sets: [{ weightKg: 25, reps: 12, rpe: 9 }],
          },
        ],
      },
    ]);
  });
});

describe('parseWorkoutCsv — FitNotes и generic', () => {
  it('FitNotes: Weight Unit по строке (kg/lbs), DD.MM.YYYY, группировка по дате', () => {
    const result = parseWorkoutCsv(FITNOTES_CSV);
    expect(result.source).toBe('fitnotes');
    expect(result.skippedRows).toBe(0);
    expect(result.workouts).toHaveLength(2);
    expect(result.workouts[0]).toEqual({
      date: '2026-01-07',
      source: 'fitnotes',
      exercises: [
        {
          exerciseName: 'Squat',
          sets: [
            { weightKg: 100, reps: 5 },
            { weightKg: 100, reps: 5 },
          ],
        },
        {
          exerciseName: 'Bench Press',
          sets: [{ weightKg: 61.23, reps: 8 }],
        },
      ],
    });
    expect(result.workouts[1]).toEqual({
      date: '2026-01-15',
      source: 'fitnotes',
      exercises: [{ exerciseName: 'Row', sets: [{ weightKg: 60, reps: 10 }] }],
    });
    expect(result.warnings.some((w) => w.includes('фунтов'))).toBe(true);
  });

  it('generic: кавычки с запятой и переносом строки, RIR/RPE, пустой RPE игнорируется', () => {
    const csv = [
      'Date,Exercise,Weight,Reps,RIR,RPE,Notes',
      '2026-02-01,"Присед, со штангой",100,5,2,8,"Заметка с',
      'переносом строки"',
      '2026-02-01,Жим,70,8,,',
    ].join('\n');
    const result = parseWorkoutCsv(csv);
    expect(result.source).toBe('generic');
    expect(result.skippedRows).toBe(0);
    expect(result.warnings).toEqual([]);
    expect(result.workouts).toEqual([
      {
        date: '2026-02-01',
        source: 'generic',
        exercises: [
          {
            exerciseName: 'Присед, со штангой',
            sets: [{ weightKg: 100, reps: 5, rir: 2, rpe: 8 }],
          },
          {
            exerciseName: 'Жим',
            sets: [{ weightKg: 70, reps: 8 }],
          },
        ],
      },
    ]);
  });

  it('generic: алиасы колонок в любом порядке и произвольном регистре', () => {
    const csv = ['reps,weight_kg,exercise_name,date,rpe', '8,60,Тяга,2026-02-02,7.5'].join('\n');
    const result = parseWorkoutCsv(csv);
    expect(result.source).toBe('generic');
    expect(result.workouts).toEqual([
      {
        date: '2026-02-02',
        source: 'generic',
        exercises: [{ exerciseName: 'Тяга', sets: [{ weightKg: 60, reps: 8, rpe: 7.5 }] }],
      },
    ]);
  });
});

describe('parseWorkoutCsv — валидация и предупреждения', () => {
  it('невалидные строки пропускаются со счётчиком и предупреждениями с номером строки', () => {
    const csv = [
      'Date,Exercise,Weight,Reps',
      '2026-03-01,Присед,100,5',
      'not-a-date,Присед,100,5',
      '2026-03-02,,100,5',
      '2026-03-03,Жим,abc,8',
      '2026-03-03,Жим,-10,8',
      '2026-03-03,Жим,100,0',
      '2026-03-03,Жим,100,8.5',
      '2026-03-04,Жим,80,10',
    ].join('\n');
    const result = parseWorkoutCsv(csv);
    expect(result.source).toBe('generic');
    expect(result.skippedRows).toBe(6);
    expect(result.workouts.map((w) => w.date)).toEqual(['2026-03-01', '2026-03-04']);
    expect(result.workouts[1].exercises[0].sets).toEqual([{ weightKg: 80, reps: 10 }]);
    expect(result.warnings).toHaveLength(6);
    const warningLines = result.warnings.map((w) => /^Строка (\d+):/.exec(w)?.[1]);
    expect(warningLines).toEqual(['3', '4', '5', '6', '7', '8']);
  });

  it('предупреждения ограничены 20 при большом числе пропусков', () => {
    const rows = Array.from({ length: 25 }, (_, i) => `bad-${i},Жим,50,5`);
    const csv = ['Date,Exercise,Weight,Reps', ...rows].join('\n');
    const result = parseWorkoutCsv(csv);
    expect(result.skippedRows).toBe(25);
    expect(result.workouts).toEqual([]);
    expect(result.warnings).toHaveLength(20);
    expect(result.warnings[0]).toMatch(/^Строка 2:/);
    expect(result.warnings[19]).toMatch(/^Строка 21:/);
  });

  it('собственный вес (0 или пустой вес) допускается; даты MM/DD/YYYY и DD.MM.YYYY нормализуются', () => {
    const csv = [
      'Date,Exercise,Weight,Reps',
      '2026-03-05,Подтягивания,0,10',
      '2026-03-05,Подтягивания,,10',
      '01/15/2026,Жим,50,5',
      '25/12/2025,Тяга,60,8',
      '2026-02-31,Присед,100,5',
    ].join('\n');
    const result = parseWorkoutCsv(csv);
    expect(result.skippedRows).toBe(1);
    expect(result.workouts.map((w) => w.date)).toEqual(['2026-03-05', '2026-01-15', '2025-12-25']);
    expect(result.workouts[0].exercises[0].sets).toEqual([
      { weightKg: 0, reps: 10 },
      { weightKg: 0, reps: 10 },
    ]);
  });

  it('нечисловые RPE/RIR игнорируются, RIR 0..10 и RPE 1..10 принимаются', () => {
    const csv = [
      'Date,Exercise,Weight,Reps,RIR,RPE',
      '2026-03-06,Жим,80,8,тяжело,2',
      '2026-03-07,Жим,80,8,2,12',
      '2026-03-08,Жим,80,8,2.5,"7,5"',
      '2026-03-09,Жим,80,8,,тяжело',
    ].join('\n');
    const result = parseWorkoutCsv(csv);
    expect(result.skippedRows).toBe(0);
    const sets = result.workouts.map((w) => w.exercises[0].sets[0]);
    expect(sets[0]).toEqual({ weightKg: 80, reps: 8, rpe: 2 });
    expect(sets[1]).toEqual({ weightKg: 80, reps: 8, rir: 2 });
    expect(sets[2]).toEqual({ weightKg: 80, reps: 8, rir: 2.5, rpe: 7.5 });
    expect(sets[3]).toEqual({ weightKg: 80, reps: 8 });
  });

  it('пустой CSV, только заголовки и отсутствие обязательных колонок не бросают исключений', () => {
    const empty = parseWorkoutCsv('');
    expect(empty).toEqual({
      source: 'unknown',
      workouts: [],
      skippedRows: 0,
      warnings: ['CSV пуст — нет данных для импорта.'],
    });
    expect(parseWorkoutCsv('   \n\t  ').workouts).toEqual([]);

    const headerOnly = parseWorkoutCsv('Date,Exercise,Weight,Reps\n');
    expect(headerOnly.source).toBe('generic');
    expect(headerOnly.workouts).toEqual([]);
    expect(headerOnly.skippedRows).toBe(0);
    expect(headerOnly.warnings[0]).toContain('нет строк');

    const bad = parseWorkoutCsv('foo,bar\n1,2\n3,4');
    expect(bad.source).toBe('unknown');
    expect(bad.workouts).toEqual([]);
    expect(bad.skippedRows).toBe(2);
    expect(bad.warnings[0]).toContain('обязательные колонки');
  });

  it('hint переопределяет источник; auto/неизвестный hint — автоопределение', () => {
    const csv = ['date,exercise,weight,reps', '2026-04-01,Жим,50,5'].join('\n');
    expect(parseWorkoutCsv(csv).source).toBe('generic');
    expect(parseWorkoutCsv(csv, 'generic').source).toBe('generic');
    const hinted = parseWorkoutCsv(csv, ' fitnotes ');
    expect(hinted.source).toBe('fitnotes');
    expect(hinted.workouts[0].source).toBe('fitnotes');
    expect(parseWorkoutCsv(csv, 'auto').source).toBe('generic');
    expect(parseWorkoutCsv(csv, 'нечто').source).toBe('generic');
  });

  it('колонка веса отсутствует → вес 0 и предупреждение; вес считается в кг', () => {
    const csv = ['Date,Exercise,Reps', '2026-04-02,Отжимания,12'].join('\n');
    const result = parseWorkoutCsv(csv);
    expect(result.source).toBe('generic');
    expect(result.skippedRows).toBe(0);
    expect(result.workouts[0].exercises[0].sets).toEqual([{ weightKg: 0, reps: 12 }]);
    expect(result.warnings).toEqual(['Колонка веса не найдена — вес считается 0 (собственный вес).']);
  });
});

describe('mergeWorkoutsIntoDiary / undoImportedWorkouts', () => {
  const existing = [
    {
      date: '2026-01-05',
      focus: 'legs',
      exercises: [{ exerciseName: 'Присед', sets: [{ weight: 100, reps: 5 }] }],
    },
    { custom: 'unknown-entry' },
  ];

  const imported: ImportedWorkout[] = [
    {
      date: '2026-01-06',
      name: 'Push Day',
      source: 'hevy',
      exercises: [
        {
          exerciseName: 'Bench Press',
          sets: [
            { weightKg: 70.5, reps: 10, rpe: 8 },
            { weightKg: 70.5, reps: 9 },
          ],
        },
        { exerciseName: 'Triceps Pushdown', sets: [{ weightKg: 25, reps: 12, rir: 2 }] },
      ],
    },
    {
      date: '2026-01-05',
      source: 'generic',
      exercises: [{ exerciseName: 'присед', sets: [{ weightKg: 100, reps: 5 }] }],
    },
  ];

  it('добавляет только новые тренировки в формате дневника, дубли считает', () => {
    const existingSnapshot = JSON.stringify(existing);
    const importedSnapshot = JSON.stringify(imported);
    const result = mergeWorkoutsIntoDiary(existing, imported);

    expect(result.duplicates).toBe(1); // вторая совпала с существующей записью дневника
    expect(result.added).toEqual([imported[0]]);
    expect(result.added[0]).not.toBe(imported[0]);
    expect(result.merged).toHaveLength(3);
    expect(result.merged[0]).toBe(existing[0]);
    expect(result.merged[1]).toBe(existing[1]);
    expect(result.merged[2]).toEqual({
      date: '2026-01-06',
      focus: 'import',
      name: 'Push Day',
      exercises: [
        {
          exerciseName: 'Bench Press',
          sets: [
            { weight: 70.5, reps: 10, rpe: 8 },
            { weight: 70.5, reps: 9 },
          ],
        },
        {
          exerciseName: 'Triceps Pushdown',
          sets: [{ weight: 25, reps: 12, rir: 2 }],
        },
      ],
    });
    const loggedSets = (result.merged[2] as { exercises: { sets: Record<string, unknown>[] }[] }).exercises[0].sets;
    expect('rpe' in loggedSets[0]).toBe(true);
    expect('rpe' in loggedSets[1]).toBe(false);
    expect('rir' in loggedSets[1]).toBe(false);

    expect(JSON.stringify(existing)).toBe(existingSnapshot);
    expect(JSON.stringify(imported)).toBe(importedSnapshot);
  });

  it('повторный импорт того же набора → все дубли, без изменений; дубли внутри imported', () => {
    const first = mergeWorkoutsIntoDiary(existing, imported);
    const second = mergeWorkoutsIntoDiary(first.merged, imported);
    expect(second.added).toEqual([]);
    expect(second.duplicates).toBe(2);
    expect(second.merged).toEqual(first.merged);
    expect(second.merged).toHaveLength(first.merged.length);

    const inside = mergeWorkoutsIntoDiary([], [imported[0], imported[0]]);
    expect(inside.added).toHaveLength(1);
    expect(inside.duplicates).toBe(1);
    expect(inside.merged).toHaveLength(1);
  });

  it('дедупликация не зависит от порядка подходов и от точности веса (round 2 знака)', () => {
    const logs = [
      {
        date: '2026-01-09',
        exercises: [
          {
            exerciseName: 'Row',
            sets: [
              { weight: 80, reps: 8 },
              { weight: 100, reps: 5 },
            ],
          },
        ],
      },
      { date: '2026-01-10', exercises: [{ exerciseName: 'Pull', sets: [{ weight: 61.23, reps: 10 }] }] },
    ];
    const incoming: ImportedWorkout[] = [
      {
        date: '2026-01-09',
        source: 'strong',
        exercises: [
          {
            exerciseName: 'ROW',
            sets: [
              { weightKg: 100, reps: 5 },
              { weightKg: 80, reps: 8 },
            ],
          },
        ],
      },
      {
        date: '2026-01-10',
        source: 'strong',
        exercises: [{ exerciseName: 'Pull', sets: [{ weightKg: 61.234, reps: 10 }] }],
      },
    ];
    const result = mergeWorkoutsIntoDiary(logs, incoming);
    expect(result.added).toEqual([]);
    expect(result.duplicates).toBe(2);
    expect(result.merged).toHaveLength(2);
  });

  it('undo удаляет только добавленные записи, сохраняя существующие и чужие', () => {
    const first = mergeWorkoutsIntoDiary(existing, imported);
    const undone = undoImportedWorkouts(first.merged, first.added);
    expect(undone.removed).toBe(1);
    expect(undone.merged).toEqual(existing);
    expect(undone.merged).not.toBe(first.merged);
    expect(undone.merged[0]).toBe(existing[0]);
    expect(undone.merged[1]).toBe(existing[1]);

    const later = { date: '2026-02-01', exercises: [{ exerciseName: 'Жим', sets: [{ weight: 60, reps: 10 }] }] };
    const withLater = [...first.merged, later];
    const undoneLater = undoImportedWorkouts(withLater, first.added);
    expect(undoneLater.removed).toBe(1);
    expect(undoneLater.merged).toEqual([...existing, later]);

    const noAdded = undoImportedWorkouts(withLater, []);
    expect(noAdded.removed).toBe(0);
    expect(noAdded.merged).toEqual(withLater);
    expect(noAdded.merged).not.toBe(withLater);

    const noisy = [null, 'строка', 42, ...first.merged];
    const noisyUndo = undoImportedWorkouts(noisy, first.added);
    expect(noisyUndo.removed).toBe(1);
    expect(noisyUndo.merged).toEqual([null, 'строка', 42, ...existing]);
  });

  it('связка parse → merge → undo на фикстуре Strong', () => {
    const parsed = parseWorkoutCsv(STRONG_CSV);
    expect(parsed.workouts).toHaveLength(1);
    const merged = mergeWorkoutsIntoDiary([], parsed.workouts);
    expect(merged.duplicates).toBe(0);
    expect(merged.added).toEqual(parsed.workouts);
    expect(merged.merged).toHaveLength(1);
    expect(merged.merged[0]).toMatchObject({ date: '2026-01-05', focus: 'import', name: 'День A' });

    const undone = undoImportedWorkouts(merged.merged, merged.added);
    expect(undone.removed).toBe(1);
    expect(undone.merged).toEqual([]);
  });
});
