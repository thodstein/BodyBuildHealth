import { describe, expect, it } from 'vitest';
import {
  WORKOUT_IMPORT_SOURCE_LABELS,
  detectWorkoutCsvSource,
  mergeWorkoutsIntoDiary,
  parseWorkoutCsv,
  parseWorkoutImport,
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

  it('контракт дат: ISO с временем/Z → дата по части до T (UTC-дата источника, без сдвига в локальный пояс)', () => {
    const csv = ['Date,Exercise,Weight,Reps', '2026-12-01T23:30:00Z,Жим,80,8', '15-01-2026,Присед,100,5'].join('\n');
    const result = parseWorkoutCsv(csv);
    expect(result.source).toBe('generic');
    expect(result.skippedRows).toBe(0);
    expect(result.workouts.map((w) => w.date)).toEqual(['2026-12-01', '2026-01-15']);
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

// ═══════════════════════════════════════════════════════════════════════════
// Liftosaur CSV
// ═══════════════════════════════════════════════════════════════════════════

const LIFTOSAUR_HEADERS = [
  'Workout DateTime',
  'Program',
  'Day Name',
  'Exercise',
  'Is Warmup Set?',
  'Required Reps',
  'Completed Reps',
  'Is AMRAP?',
  'Required RPE',
  'Completed RPE',
  'Log RPE?',
  'Required Weight Value',
  'Required Weight Unit',
  'Completed Weight Value',
  'Completed Weight Unit',
  'Ask Weight?',
  'Completed Reps Time',
  'Target Muscles',
  'Synergist Muscles',
  'Notes',
];

interface LiftosaurRowInput {
  dt: string;
  program?: string;
  day?: string;
  exercise: string;
  warmup?: string | number;
  requiredReps?: string | number;
  completedReps?: string | number;
  amrap?: string | number;
  requiredRpe?: string | number;
  completedRpe?: string | number;
  logRpe?: string | number;
  requiredWeight?: string | number;
  requiredUnit?: string;
  completedWeight?: string | number;
  completedUnit?: string;
  askWeight?: string | number;
  time?: string | number;
  target?: string;
  synergist?: string;
  notes?: string;
}

function liftosaurRow(r: LiftosaurRowInput): string {
  const cell = (value: string | number): string => {
    const s = String(value);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [
    r.dt,
    r.program ?? '',
    r.day ?? '',
    r.exercise,
    r.warmup ?? 0,
    r.requiredReps ?? '',
    r.completedReps ?? '',
    r.amrap ?? 0,
    r.requiredRpe ?? '',
    r.completedRpe ?? '',
    r.logRpe ?? 0,
    r.requiredWeight ?? '',
    r.requiredUnit ?? 'kg',
    r.completedWeight ?? '',
    r.completedUnit ?? 'kg',
    r.askWeight ?? 0,
    r.time ?? 25,
    r.target ?? '',
    r.synergist ?? '',
    r.notes ?? '',
  ]
    .map(cell)
    .join(',');
}

function liftosaurCsv(rows: LiftosaurRowInput[]): string {
  return [LIFTOSAUR_HEADERS.join(','), ...rows.map(liftosaurRow)].join('\n');
}

describe('Liftosaur CSV — определение и разбор', () => {
  it('detectWorkoutCsvSource распознаёт Liftosaur по Workout DateTime + Exercise + Completed Reps/Weight', () => {
    expect(detectWorkoutCsvSource(LIFTOSAUR_HEADERS)).toBe('liftosaur');
    expect(detectWorkoutCsvSource(['Workout DateTime', 'Exercise', 'Completed Reps'])).toBe('liftosaur');
    expect(detectWorkoutCsvSource(['Workout DateTime', 'Exercise', 'Completed Weight Value'])).toBe('liftosaur');
    expect(detectWorkoutCsvSource(['Date', 'Exercise', 'Weight', 'Reps'])).toBe('generic');
  });

  it('парсит историю: warmup пропущен, lb→кг, RPE Completed→Log RPE?, группировка по дате+Program+Day', () => {
    const csv = liftosaurCsv([
      {
        dt: '2026-12-01T18:25:00.000Z',
        program: 'Demo Program',
        day: 'Day A',
        exercise: 'Bench Press',
        warmup: 1,
        requiredReps: 10,
        completedReps: 10,
        requiredRpe: 6,
        completedRpe: 6,
        requiredWeight: 40,
        completedWeight: 40,
      },
      {
        dt: '2026-12-01T18:30:00.000Z',
        program: 'Demo Program',
        day: 'Day A',
        exercise: 'Bench Press',
        requiredReps: 5,
        completedReps: 5,
        requiredRpe: 8,
        completedRpe: 8.5,
        requiredWeight: 70,
        completedWeight: 70,
      },
      {
        dt: '2026-12-01T18:31:00.000Z',
        program: 'Demo Program',
        day: 'Day A',
        exercise: 'Bench Press',
        requiredReps: 5,
        completedReps: 5,
        requiredRpe: 8,
        logRpe: 9,
        requiredWeight: '72,5',
        completedWeight: '72,5',
      },
      {
        dt: '2026-12-01T18:40:00.000Z',
        program: 'Demo Program',
        day: 'Day A',
        exercise: 'Triceps Pushdown',
        completedReps: 12,
        requiredWeight: 25,
        completedWeight: 25,
      },
      {
        dt: '2026-12-01T19:00:00.000Z',
        program: 'Demo Program',
        day: 'Day B',
        exercise: 'Floor Press',
        completedReps: 5,
        requiredRpe: 8,
        completedWeight: 135,
        completedUnit: 'lb',
      },
      {
        dt: '2026-12-02T09:00:00.000Z',
        program: 'Calisthenics',
        day: 'Day C',
        exercise: 'Pull-ups',
        completedReps: 10,
        completedWeight: 'bw',
      },
    ]);

    const result = parseWorkoutCsv(csv);
    expect(result.source).toBe('liftosaur');
    expect(result.formatLabel).toBe('Liftosaur CSV');
    expect(result.skippedRows).toBe(0);
    expect(result.warmupSkipped).toBe(1);
    expect(result.warnings).toEqual(['Пересчитано из фунтов (lb) в кг: 1 подход(ов).']);
    expect(result.workouts).toEqual([
      {
        date: '2026-12-01',
        name: 'Demo Program — Day A',
        source: 'liftosaur',
        exercises: [
          {
            exerciseName: 'Bench Press',
            sets: [
              { weightKg: 70, reps: 5, rpe: 8.5 },
              { weightKg: 72.5, reps: 5, rpe: 9 },
            ],
          },
          {
            exerciseName: 'Triceps Pushdown',
            sets: [{ weightKg: 25, reps: 12 }],
          },
        ],
      },
      {
        date: '2026-12-01',
        name: 'Demo Program — Day B',
        source: 'liftosaur',
        exercises: [{ exerciseName: 'Floor Press', sets: [{ weightKg: 61.23, reps: 5 }] }],
      },
      {
        date: '2026-12-02',
        name: 'Calisthenics — Day C',
        source: 'liftosaur',
        exercises: [{ exerciseName: 'Pull-ups', sets: [{ weightKg: 0, reps: 10 }] }],
      },
    ]);
    expect('rpe' in result.workouts[1].exercises[0].sets[0]).toBe(false);
    expect('rir' in result.workouts[0].exercises[0].sets[0]).toBe(false);
  });

  it('одна дата + Day A в разных Program → отдельные тренировки; имя только Day Name/Program, если второго нет', () => {
    const csv = liftosaurCsv([
      {
        dt: '2026-12-03T10:00:00.000Z',
        program: 'Program A',
        day: 'Day 1',
        exercise: 'Squat',
        completedReps: 5,
        completedWeight: 100,
      },
      {
        dt: '2026-12-03T11:00:00.000Z',
        program: 'Program B',
        day: 'Day 1',
        exercise: 'Squat',
        completedReps: 5,
        completedWeight: 100,
      },
      {
        dt: '2026-12-04T09:00:00.000Z',
        day: 'Legs',
        exercise: 'Leg Press',
        completedReps: 10,
        completedWeight: 200,
      },
      {
        dt: '2026-12-05T09:00:00.000Z',
        program: 'P90X',
        exercise: 'Pull-up',
        completedReps: 8,
      },
    ]);
    const result = parseWorkoutCsv(csv);
    expect(result.workouts.map((w) => w.name)).toEqual(['Program A — Day 1', 'Program B — Day 1', 'Legs', 'P90X']);
    expect(result.workouts[2].exercises[0].sets).toEqual([{ weightKg: 200, reps: 10 }]);
    expect('name' in result.workouts[3]).toBe(true);
    expect(result.warmupSkipped).toBe(0);
  });

  it('warmup-сеты: 1/true/yes считаются пропущенными и не попадают в skippedRows', () => {
    const csv = liftosaurCsv([
      { dt: '2026-12-01T10:00:00Z', exercise: 'Squat', warmup: 1, completedReps: 10, completedWeight: 40 },
      { dt: '2026-12-01T10:01:00Z', exercise: 'Squat', warmup: 'TRUE', completedReps: 5, completedWeight: 60 },
      { dt: '2026-12-01T10:02:00Z', exercise: 'Squat', warmup: 'yes', completedReps: 3, completedWeight: 80 },
      { dt: '2026-12-01T10:03:00Z', exercise: 'Squat', warmup: '0', completedReps: 5, completedWeight: 100 },
    ]);
    const result = parseWorkoutCsv(csv);
    expect(result.warmupSkipped).toBe(3);
    expect(result.skippedRows).toBe(0);
    expect(result.workouts).toHaveLength(1);
    expect(result.workouts[0].exercises[0].sets).toEqual([{ weightKg: 100, reps: 5 }]);
  });

  it('битые строки Liftosaur пропускаются с предупреждениями и номером строки', () => {
    const csv = liftosaurCsv([
      { dt: 'not-a-date', exercise: 'Squat', completedReps: 5, completedWeight: 100 },
      { dt: '2026-12-01T10:00:00Z', exercise: '', completedReps: 5, completedWeight: 100 },
      { dt: '2026-12-01T10:01:00Z', exercise: 'Squat', completedReps: '', completedWeight: 100 },
      { dt: '2026-12-01T10:02:00Z', exercise: 'Squat', completedReps: 0, completedWeight: 100 },
      { dt: '2026-12-01T10:03:00Z', exercise: 'Squat', completedReps: 8.5, completedWeight: 100 },
      { dt: '2026-12-01T10:04:00Z', exercise: 'Squat', completedReps: 5, completedWeight: 'abc' },
      { dt: '2026-12-01T10:05:00Z', exercise: 'Squat', completedReps: 5, completedWeight: 100 },
    ]);
    const result = parseWorkoutCsv(csv);
    expect(result.source).toBe('liftosaur');
    expect(result.skippedRows).toBe(6);
    expect(result.workouts).toHaveLength(1);
    expect(result.workouts[0].exercises[0].sets).toEqual([{ weightKg: 100, reps: 5 }]);
    const warningLines = result.warnings.map((w) => /^Строка (\d+):/.exec(w)?.[1]);
    expect(warningLines).toEqual(['2', '3', '4', '5', '6', '7']);
  });

  it('Liftosaur: только заголовок и отсутствие Completed Reps не бросают исключений', () => {
    const headerOnly = parseWorkoutCsv(LIFTOSAUR_HEADERS.join(','));
    expect(headerOnly.source).toBe('liftosaur');
    expect(headerOnly.workouts).toEqual([]);
    expect(headerOnly.skippedRows).toBe(0);
    expect(headerOnly.warmupSkipped).toBe(0);
    expect(headerOnly.formatLabel).toBe('Liftosaur CSV');
    expect(headerOnly.warnings[0]).toContain('нет строк');

    const noCompletedReps = [
      'Workout DateTime,Exercise,Completed Weight Value',
      '2026-12-01T18:30:00.000Z,Bench Press,70',
    ].join('\n');
    const broken = parseWorkoutCsv(noCompletedReps);
    expect(broken.source).toBe('liftosaur');
    expect(broken.workouts).toEqual([]);
    expect(broken.skippedRows).toBe(1);
    expect(broken.warnings[0]).toContain('Completed Reps');
  });

  it('hint liftosaur и parseWorkoutCsv-обёртка понимают новый формат', () => {
    const csv = liftosaurCsv([
      { dt: '2026-12-01T18:30:00.000Z', exercise: 'Bench Press', completedReps: 5, completedWeight: 70 },
    ]);
    const hinted = parseWorkoutCsv(csv, ' liftosaur ');
    expect(hinted.source).toBe('liftosaur');
    const auto = parseWorkoutImport(csv);
    expect(auto.source).toBe('liftosaur');
    expect(auto.workouts).toHaveLength(1);
    expect(WORKOUT_IMPORT_SOURCE_LABELS.liftosaur).toBe('Liftosaur CSV');
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// wger JSON
// ═══════════════════════════════════════════════════════════════════════════

describe('wger JSON — сессии и логи', () => {
  it('combined {sessions, logs}: группировка по сессии/упражнению, rir/rpe, exercise-объект/число', () => {
    const json = JSON.stringify({
      sessions: [{ id: 1, date: '2026-12-01', notes: 'вечер' }],
      logs: [
        { id: 10, session: 1, exercise: { name: 'Bench Press' }, weight: 70, repetitions: 5, rir: 2 },
        {
          id: 11,
          session: 1,
          exercise: { translations: [{ name: 'Жим лёжа' }] },
          weight: 70,
          repetitions: 5,
          rpe: 8.5,
        },
        { id: 12, session: 1, exercise: 42, weight: null, repetitions: 10, rir: 0 },
        { id: 13, session: 1, exercise: 42, weight: 0, repetitions: 8 },
        { id: 14, session: 1, exercise: { name: 'Bench Press' }, weight: 60, repetitions: 8, rir: 3, rpe: 7 },
      ],
    });
    const result = parseWorkoutImport(json);
    expect(result.source).toBe('wger');
    expect(result.formatLabel).toBe('wger JSON');
    expect(result.skippedRows).toBe(0);
    expect(result.workouts).toEqual([
      {
        date: '2026-12-01',
        name: 'wger · сессия #1 — вечер',
        source: 'wger',
        exercises: [
          {
            exerciseName: 'Bench Press',
            sets: [
              { weightKg: 70, reps: 5, rir: 2 },
              { weightKg: 60, reps: 8, rir: 3, rpe: 7 },
            ],
          },
          {
            exerciseName: 'Жим лёжа',
            sets: [{ weightKg: 70, reps: 5, rpe: 8.5 }],
          },
          {
            exerciseName: 'Упражнение #42',
            sets: [
              { weightKg: 0, reps: 10, rir: 0 },
              { weightKg: 0, reps: 8 },
            ],
          },
        ],
      },
    ]);
    expect(result.warnings).toEqual(['Упражнение #42: название не передано — импортировано как «Упражнение #42».']);
    expect(WORKOUT_IMPORT_SOURCE_LABELS.wger).toBe('wger JSON');
  });

  it('combined {sessions[].logs, logs}: тот же лог в обоих источниках не дублируется, новый лог добавлен', () => {
    const json = JSON.stringify({
      sessions: [
        {
          id: 1,
          date: '2026-12-11',
          notes: 'тяжёлый',
          logs: [
            { id: 100, session: 1, exercise: 'Присед', weight: 120, repetitions: 5, rir: 2 },
            { id: 101, exercise: 'Присед', weight: 120, repetitions: 5, rir: 2 },
          ],
        },
      ],
      logs: [
        { id: 100, session: 1, exercise: 'Присед', weight: 120, repetitions: 5, rir: 2 },
        { id: 101, session: 1, exercise: 'Присед', weight: 120, repetitions: 5, rir: 2 },
        { id: 102, session: 1, exercise: 'Жим', weight: 80, repetitions: 8, rpe: 8 },
      ],
    });
    const result = parseWorkoutImport(json);
    expect(result.source).toBe('wger');
    expect(result.skippedRows).toBe(0);
    expect(result.warnings).toEqual([]);
    expect(result.workouts).toHaveLength(1);
    expect(result.workouts[0].exercises).toEqual([
      {
        exerciseName: 'Присед',
        sets: [
          { weightKg: 120, reps: 5, rir: 2 },
          { weightKg: 120, reps: 5, rir: 2 },
        ],
      },
      { exerciseName: 'Жим', sets: [{ weightKg: 80, reps: 8, rpe: 8 }] },
    ]);
  });

  it('дубли логов без id дедуплицируются по нормализованной сигнатуре session|exercise|reps|weight|rir|rpe', () => {
    const json = JSON.stringify({
      sessions: [{ id: 2, date: '2026-12-12', logs: [{ exercise: 'Тяга', weight: 150, repetitions: 3 }] }],
      logs: [
        { session: 2, exercise: 'тяга', weight: 150, repetitions: 3 },
        { session: 2, exercise: 'Тяга', weight: 150, repetitions: 3, rir: 1 },
      ],
    });
    const result = parseWorkoutImport(json);
    expect(result.source).toBe('wger');
    expect(result.skippedRows).toBe(0);
    expect(result.workouts).toHaveLength(1);
    expect(result.workouts[0].exercises).toEqual([
      {
        exerciseName: 'Тяга',
        sets: [
          { weightKg: 150, reps: 3 },
          { weightKg: 150, reps: 3, rir: 1 },
        ],
      },
    ]);
  });

  it('DRF {results} с вложенными workoutlog_set и datetime_start', () => {
    const json = JSON.stringify({
      count: 1,
      results: [
        {
          id: 7,
          datetime_start: '2026-12-02T10:15:00Z',
          notes: '',
          workoutlog_set: [
            { id: 21, exercise: { name: 'Тяга' }, repetitions: 5, weight: 100, rir: 3 },
            { id: 22, exercise: { name: 'Тяга' }, repetitions: 5, weight: 105, rir: 2, rpe: 9 },
          ],
        },
      ],
    });
    const result = parseWorkoutImport(json);
    expect(result.source).toBe('wger');
    expect(result.skippedRows).toBe(0);
    expect(result.warnings).toEqual([]);
    expect(result.workouts).toEqual([
      {
        date: '2026-12-02',
        name: 'wger · сессия #7',
        source: 'wger',
        exercises: [
          {
            exerciseName: 'Тяга',
            sets: [
              { weightKg: 100, reps: 5, rir: 3 },
              { weightKg: 105, reps: 5, rir: 2, rpe: 9 },
            ],
          },
        ],
      },
    ]);
  });

  it('DRF-обёртки {results} для sessions/logs, URL-ссылка на сессию и псевдонимы workoutsessions/workoutlogs', () => {
    const wrapped = JSON.stringify({
      sessions: { results: [{ id: 5, date: '2026-12-03' }] },
      logs: {
        results: [
          {
            id: 30,
            session: 'http://example.test/api/v2/workoutsession/5/',
            exercise: 'Присед',
            repetitions: 3,
            weight: 140,
          },
        ],
      },
    });
    const result = parseWorkoutImport(wrapped);
    expect(result.workouts).toEqual([
      {
        date: '2026-12-03',
        name: 'wger · сессия #5',
        source: 'wger',
        exercises: [{ exerciseName: 'Присед', sets: [{ weightKg: 140, reps: 3 }] }],
      },
    ]);

    const aliases = JSON.stringify({
      workoutsessions: [{ id: 8, date: '2026-12-04' }],
      workoutlogs: [
        {
          id: 31,
          session: 8,
          exercise: { exercise: { name: 'Жим' } },
          repetitions: 6,
          weight: 50,
        },
      ],
    });
    const aliased = parseWorkoutImport(aliases);
    expect(aliased.workouts).toEqual([
      {
        date: '2026-12-04',
        name: 'wger · сессия #8',
        source: 'wger',
        exercises: [{ exerciseName: 'Жим', sets: [{ weightKg: 50, reps: 6 }] }],
      },
    ]);
  });

  it('массив сессий с вложенными logs / workout_logs', () => {
    const json = JSON.stringify([
      {
        id: 2,
        date: '2026-12-05',
        logs: [{ id: 40, exercise: { name: 'Row' }, repetitions: 12, weight: 50, rir: 1 }],
      },
      {
        id: 3,
        date: '2026-12-06',
        workout_logs: [{ id: 41, exercise: 'Squat', repetitions: 5, weight: 120 }],
      },
    ]);
    const result = parseWorkoutImport(json);
    expect(result.source).toBe('wger');
    expect(result.skippedRows).toBe(0);
    expect(result.workouts).toEqual([
      {
        date: '2026-12-05',
        name: 'wger · сессия #2',
        source: 'wger',
        exercises: [{ exerciseName: 'Row', sets: [{ weightKg: 50, reps: 12, rir: 1 }] }],
      },
      {
        date: '2026-12-06',
        name: 'wger · сессия #3',
        source: 'wger',
        exercises: [{ exerciseName: 'Squat', sets: [{ weightKg: 120, reps: 5 }] }],
      },
    ]);
  });

  it('weight_unit/weightUnit lb конвертируется в кг (строка и объект)', () => {
    const json = JSON.stringify({
      sessions: [{ id: 1, date: '2026-12-07' }],
      logs: [
        { id: 50, session: 1, exercise: 'Bench', repetitions: 5, weight: 135, weight_unit: 'lb' },
        { id: 51, session: 1, exercise: 'Bench', repetitions: 5, weight: 100, weightUnit: { name: 'lbs' } },
        { id: 52, session: 1, exercise: 'Bench', repetitions: 5, weight: 50, weight_unit: 'kg' },
      ],
    });
    const result = parseWorkoutImport(json);
    expect(result.workouts[0].exercises[0].sets).toEqual([
      { weightKg: 61.23, reps: 5 },
      { weightKg: 45.36, reps: 5 },
      { weightKg: 50, reps: 5 },
    ]);
    expect(result.warnings).toEqual(['Пересчитано из фунтов (lb) в кг: 2 подход(ов).']);
  });

  it('сиротские логи, битые даты/повторы/вес/упражнение → skippedRows + предупреждения', () => {
    const json = JSON.stringify({
      sessions: [
        { id: 1, date: 'garbage-date' },
        { id: 2, date: '2026-12-08' },
        { id: 3, date: '2026-12-09' },
      ],
      logs: [
        { id: 60, session: 999, exercise: 'Жим', repetitions: 5, weight: 50 },
        { id: 61, exercise: 'Жим', repetitions: 5, weight: 50 },
        { id: 62, session: 1, exercise: 'Жим', repetitions: 5, weight: 50 },
        { id: 63, session: 2, exercise: 'Жим', repetitions: 0, weight: 50 },
        { id: 64, session: 2, exercise: 'Жим', repetitions: 5, weight: 'тяжёлый' },
        { id: 65, session: 2, exercise: '', repetitions: 5, weight: 50 },
        { id: 66, session: 3, exercise: 'Жим', repetitions: 5, weight: 50 },
      ],
    });
    const result = parseWorkoutImport(json);
    expect(result.skippedRows).toBe(6);
    expect(result.workouts).toEqual([
      {
        date: '2026-12-09',
        name: 'wger · сессия #3',
        source: 'wger',
        exercises: [{ exerciseName: 'Жим', sets: [{ weightKg: 50, reps: 5 }] }],
      },
    ]);
    expect(result.warnings).toHaveLength(6);
    expect(result.warnings[0]).toContain('Лог #60');
    expect(result.warnings[0]).toContain('не найдена');
    expect(result.warnings[1]).toContain('не указана сессия');
    expect(result.warnings[2]).toContain('невалидная дата');
    expect(result.warnings[3]).toContain('невалидные повторы');
    expect(result.warnings[4]).toContain('невалидный вес');
    expect(result.warnings[5]).toContain('пустое упражнение');
  });

  it('лог с вложенной сессией-объектом и лог с невалидной датой вложенной сессии', () => {
    const ok = parseWorkoutImport(
      JSON.stringify({
        logs: [
          {
            id: 70,
            session: { id: 9, date: '2026-12-10', notes: 'утро' },
            exercise: 'Жим',
            repetitions: 8,
            weight: 60,
            rir: 1,
          },
        ],
      }),
    );
    expect(ok.skippedRows).toBe(0);
    expect(ok.workouts).toEqual([
      {
        date: '2026-12-10',
        name: 'wger · сессия #9 — утро',
        source: 'wger',
        exercises: [{ exerciseName: 'Жим', sets: [{ weightKg: 60, reps: 8, rir: 1 }] }],
      },
    ]);

    const bad = parseWorkoutImport(
      JSON.stringify({
        logs: [{ id: 71, session: { id: 10, date: 'nope' }, exercise: 'Жим', repetitions: 8, weight: 60 }],
      }),
    );
    expect(bad.workouts).toEqual([]);
    expect(bad.skippedRows).toBe(1);
    expect(bad.warnings[0]).toContain('невалидная дата сессии');
  });

  it('DRF {results} из одних логов без сессий → сироты пропущены; сессии без логов пропускаются тихо', () => {
    const logsOnly = parseWorkoutImport(
      JSON.stringify({
        results: [{ id: 80, session: 1, exercise: 'Жим', repetitions: 8, weight: 50 }],
      }),
    );
    expect(logsOnly.workouts).toEqual([]);
    expect(logsOnly.skippedRows).toBe(1);
    expect(logsOnly.warnings[0]).toContain('сессия #1 не найдена');

    const emptySessions = parseWorkoutImport(JSON.stringify({ sessions: [{ id: 1, date: '2026-12-01' }] }));
    expect(emptySessions.workouts).toEqual([]);
    expect(emptySessions.skippedRows).toBe(0);
    expect(emptySessions.warnings).toEqual([]);
  });

  it('битый/неузнаваемый JSON и пустые массивы дают честные предупреждения', () => {
    const broken = parseWorkoutImport('{broken');
    expect(broken.source).toBe('wger');
    expect(broken.formatLabel).toBe('wger JSON');
    expect(broken.workouts).toEqual([]);
    expect(broken.skippedRows).toBe(0);
    expect(broken.warnings[0]).toContain('Не удалось разобрать JSON');

    const unknownShape = parseWorkoutImport('{"foo":1}');
    expect(unknownShape.source).toBe('wger');
    expect(unknownShape.warnings[0]).toContain('Не найден формат wger JSON');

    const emptyArrays = parseWorkoutImport('{"sessions":[],"logs":[]}');
    expect(emptyArrays.workouts).toEqual([]);
    expect(emptyArrays.warnings[0]).toContain('нет сессий и логов');

    const hinted = parseWorkoutImport('Date,Exercise,Weight,Reps\n2026-12-01,Жим,50,5', 'wger');
    expect(hinted.source).toBe('wger');
    expect(hinted.warnings[0]).toContain('Ожидался JSON wger');
  });

  it('авто-детект: JSON (объект/массив) → wger, CSV → CSV-источник; пустой текст → прежний результат', () => {
    const wger = parseWorkoutImport(JSON.stringify({ sessions: [{ id: 1, date: '2026-12-01' }], logs: [] }));
    expect(wger.source).toBe('wger');
    const lifted = parseWorkoutImport(
      liftosaurCsv([
        { dt: '2026-12-01T18:30:00.000Z', exercise: 'Bench Press', completedReps: 5, completedWeight: 70 },
      ]),
    );
    expect(lifted.source).toBe('liftosaur');
    const strong = parseWorkoutImport(
      ['Date,Workout Name,Exercise Name,Set Order,Weight (kg),Reps', '2026-12-01,A,Жим,1,80,8'].join('\n'),
    );
    expect(strong.source).toBe('strong');

    expect(parseWorkoutImport('')).toEqual({
      source: 'unknown',
      workouts: [],
      skippedRows: 0,
      warnings: ['CSV пуст — нет данных для импорта.'],
    });
    expect(parseWorkoutImport('  \n\t ')).toEqual({
      source: 'unknown',
      workouts: [],
      skippedRows: 0,
      warnings: ['CSV пуст — нет данных для импорта.'],
    });
  });

  it('round-trip merge → дедуп → undo для Liftosaur и wger', () => {
    const liftosaur = parseWorkoutImport(
      liftosaurCsv([
        {
          dt: '2026-12-01T18:30:00.000Z',
          program: 'Demo Program',
          day: 'Day A',
          exercise: 'Bench Press',
          completedReps: 5,
          completedWeight: 70,
        },
      ]),
    );
    expect(liftosaur.workouts).toHaveLength(1);
    const lFirst = mergeWorkoutsIntoDiary([], liftosaur.workouts);
    expect(lFirst.added).toHaveLength(1);
    expect(lFirst.duplicates).toBe(0);
    expect(lFirst.merged[0]).toMatchObject({
      date: '2026-12-01',
      focus: 'import',
      name: 'Demo Program — Day A',
    });
    const lSecond = mergeWorkoutsIntoDiary(lFirst.merged, liftosaur.workouts);
    expect(lSecond.added).toEqual([]);
    expect(lSecond.duplicates).toBe(1);
    const lUndo = undoImportedWorkouts(lFirst.merged, lFirst.added);
    expect(lUndo.removed).toBe(1);
    expect(lUndo.merged).toEqual([]);

    const wger = parseWorkoutImport(
      JSON.stringify({
        sessions: [{ id: 1, date: '2026-12-02', notes: 'вечер' }],
        logs: [{ id: 10, session: 1, exercise: { name: 'Присед' }, weight: 120, repetitions: 5, rir: 2 }],
      }),
    );
    expect(wger.workouts).toHaveLength(1);
    const wFirst = mergeWorkoutsIntoDiary([], wger.workouts);
    expect(wFirst.added).toHaveLength(1);
    expect(wFirst.merged[0]).toMatchObject({
      date: '2026-12-02',
      focus: 'import',
      name: 'wger · сессия #1 — вечер',
    });
    const wSecond = mergeWorkoutsIntoDiary(wFirst.merged, wger.workouts);
    expect(wSecond.duplicates).toBe(1);
    expect(wSecond.added).toEqual([]);
    const wUndo = undoImportedWorkouts(wFirst.merged, wFirst.added);
    expect(wUndo.removed).toBe(1);
    expect(wUndo.merged).toEqual([]);
  });
});
