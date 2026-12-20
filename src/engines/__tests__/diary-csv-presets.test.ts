/**
 * diary-csv-presets.test.ts — CSV-пресеты дневника:
 * экспорт (расширенный / Strong-вид / Hevy-вид), автоопределение заголовков,
 * lbs→кг, RPE→RIR только при заданном RPE (без выдуманного RIR), дубли,
 * неизвестные упражнения сохраняются как имя.
 */
import { describe, it, expect } from 'vitest';
import type { WorkoutLog } from '../../core/types';
import {
  EXTENDED_WORKOUT_CSV_HEADERS,
  HEVY_STYLE_CSV_HEADERS,
  STRONG_STYLE_CSV_HEADERS,
  WORKOUT_CSV_UNITS_NOTE,
  WORKOUT_CSV_WEIGHT_UNIT,
  csvEscape,
  detectWorkoutCsvFormat,
  exportWorkoutsExtendedCsv,
  exportWorkoutsHevyStyleCsv,
  exportWorkoutsStrongStyleCsv,
  parseWorkoutCsvImport,
} from '../diary-csv-presets';

const mkWorkout = (): WorkoutLog => ({
  id: 'w1',
  date: '2026-12-01',
  duration: 60,
  split: 'Верх, "тяжёлый"',
  overallRPE: 8,
  recoveryBefore: 4,
  notes: 'заметка тренировки',
  exercises: [
    {
      id: 'e1',
      date: '2026-12-01',
      exerciseId: 'bench',
      exerciseName: 'Жим штанги лёжа',
      sets: [
        { weight: 60, reps: 10, rir: 3, rpe: 7, setType: 'warmup', isWarmup: true, notes: 'разминка' } as any,
        { weight: 80, reps: 8, rir: 2, rpe: 8, notes: 'рабочий' } as any,
        { weight: 80, reps: 8, rir: 0, rirMissing: true, notes: '' } as any,
      ],
      totalVolume: 1280,
      estimated1RM: 101.3,
      isCompound: true,
    },
  ],
});

describe('diary-csv-presets: экспорт', () => {
  it('расширенный CSV: колонки, экранирование, пустой RIR при rirMissing, isWarmup/isPR', () => {
    const csv = exportWorkoutsExtendedCsv([mkWorkout()]);
    const lines = csv.split('\n');
    expect(lines[0]).toBe(
      'date,workoutId,workoutName,durationMin,workoutNotes,exercise,setOrder,weightKg,reps,rpe,rir,setType,isWarmup,setNotes,isPR',
    );
    expect(lines).toHaveLength(4);
    expect(lines[1]).toContain('"Верх, ""тяжёлый"""');
    expect(lines[1]).toContain('warmup,1,разминка,0');
    expect(lines[2]).toContain(',work,0,рабочий,0');
    // rirMissing → пустая ячейка RIR, а не выдуманный 0
    expect(lines[3]).toContain(',,work,0,,0');
  });

  it('Strong/Hevy-вид: заголовки пресетов, вес в кг с явной единицей', () => {
    const strong = exportWorkoutsStrongStyleCsv([mkWorkout()]).split('\n');
    expect(strong[0]).toBe(
      'Date,Workout Name,Duration,Exercise Name,Set Order,Weight (kg),Reps,RPE,Notes,Workout Notes',
    );
    expect(strong[1]).toContain('2026-12-01');
    expect(strong[1]).toContain('60');
    expect(strong[2]).toContain('80');
    expect(strong).toHaveLength(4);

    const hevy = exportWorkoutsHevyStyleCsv([mkWorkout()]).split('\n');
    expect(hevy[0]).toBe(
      'title,start_time,end_time,duration,description,exercise_title,set_index,set_type,weight_kg,reps,rpe,notes',
    );
    expect(hevy[1]).toContain('warmup');
    expect(hevy[2]).toContain('normal');
    expect(hevy[2]).toContain('80');
    expect(hevy[2]).toContain('8');
  });

  it('единицы экспорта: каждый заголовок явно помечает кг, README-нота упоминает кг и объёмы', () => {
    expect(WORKOUT_CSV_WEIGHT_UNIT).toBe('kg');
    expect(WORKOUT_CSV_UNITS_NOTE).toMatch(/кг/);
    expect(WORKOUT_CSV_UNITS_NOTE).toMatch(/объём/);
    expect(EXTENDED_WORKOUT_CSV_HEADERS).toContain('weightKg');
    expect(HEVY_STYLE_CSV_HEADERS).toContain('weight_kg');
    expect(STRONG_STYLE_CSV_HEADERS).toContain('Weight (kg)');
    // Собственный Strong-экспорт читается обратно как кг (без ложного lb-пересчёта).
    const back = parseWorkoutCsvImport(exportWorkoutsStrongStyleCsv([mkWorkout()]));
    expect(back.errors).toEqual([]);
    expect(back.convertedFromLbRows).toBe(0);
    expect(back.workouts[0].exercises[0].sets[2].weight).toBe(80);
  });

  it('csvEscape гасит формульные инъекции и экранирует кавычки', () => {
    expect(csvEscape('=cmd|123')).toBe("'=cmd|123");
    expect(csvEscape('+1')).toBe("'+1");
    expect(csvEscape('Жим, "лёжа"')).toBe('"Жим, ""лёжа"""');
  });
});

describe('diary-csv-presets: импорт и RPE→RIR', () => {
  it('наш расширенный CSV: roundtrip без потери веса/повторов/RIR', () => {
    const csv = exportWorkoutsExtendedCsv([mkWorkout()]);
    const res = parseWorkoutCsvImport(csv);
    expect(res.format).toBe('extended');
    expect(res.errors).toEqual([]);
    expect(res.imported.workouts).toBe(1);
    expect(res.imported.sets).toBe(3);
    const w = res.workouts[0];
    expect(w.date).toBe('2026-12-01');
    expect(w.duration).toBe(60);
    expect(w.exercises[0].exerciseName).toBe('Жим штанги лёжа');
    expect(w.exercises[0].sets[0].weight).toBe(60);
    expect(w.exercises[0].sets[0].reps).toBe(10);
    expect((w.exercises[0].sets[0] as any).setType).toBe('warmup');
    expect(w.exercises[0].sets[1].rir).toBe(2);
    // Третий подход (rirMissing) — RIR не выдуман
    expect((w.exercises[0].sets[2] as any).rirMissing).toBe(true);
    // RIR был задан явно — RPE→RIR не применяется
    expect(res.rirFromRpe).toBe(0);
  });

  it('Strong-подобный CSV с lbs: пересчёт в кг, RPE→RIR, группировка по дате+названию, неизвестное упражнение как имя', () => {
    const csv = `Date,Workout Name,Duration,Exercise Name,Set Order,Weight (lbs),Reps,RPE,Notes,Workout Notes
2026-12-01,Push День,1h 5m,Bench Press,1,135,10,7,разминка,
2026-12-01,Push День,1h 5m,Bench Press,2,225,5,8,,основная
2026-12-01,Push День,1h 5m,Неизвестное упражнение XYZ,1,100,12,9,,
2026-12-03,Pull День,40,Deadlift,1,315,3,9,,
`;
    const res = parseWorkoutCsvImport(csv);
    expect(res.format).toBe('strong');
    expect(res.errors).toEqual([]);
    expect(res.imported.workouts).toBe(2);
    expect(res.imported.sets).toBe(4);
    expect(res.convertedFromLbRows).toBe(4);
    expect(res.weightUnit).toBe('lb');

    const push = res.workouts.find((w) => w.date === '2026-12-01')!;
    expect(push.split).toBe('Push День');
    expect(push.duration).toBe(65);
    expect(push.notes).toBe('основная');
    expect(push.exercises).toHaveLength(2);
    const bench = push.exercises.find((e) => e.exerciseName === 'Bench Press')!;
    // 225 lb = 102.06 кг; 135 lb = 61.23 кг
    expect(bench.sets[0].weight).toBeCloseTo(61.23, 2);
    expect(bench.sets[1].weight).toBeCloseTo(102.06, 2);
    expect(bench.sets[0].rir).toBe(3); // 10 − 7
    expect(bench.sets[1].rir).toBe(2); // 10 − 8
    expect(bench.sets[1].reps).toBe(5);
    expect(res.rirFromRpe).toBe(4);

    const unknown = push.exercises.find((e) => e.exerciseName === 'Неизвестное упражнение XYZ')!;
    expect(unknown).toBeTruthy();
    expect(unknown.exerciseId).toBe('Неизвестное упражнение XYZ');
    expect(res.unknownExercises).toContain('Неизвестное упражнение XYZ');

    const pull = res.workouts.find((w) => w.date === '2026-12-03')!;
    expect(pull.split).toBe('Pull День');
    expect(pull.exercises[0].sets[0].weight).toBeCloseTo(142.88, 2); // 315 lb
  });

  it('lbs из колонки weight_unit (без указания в заголовке Weight)', () => {
    const csv = `Date,Workout Name,Exercise Name,Set Order,Weight,Reps,weight_unit
2026-12-02,Ноги,Присед,1,225,5,lb
2026-12-02,Ноги,Присед,2,100,5,kg`;
    const res = parseWorkoutCsvImport(csv);
    expect(res.errors).toEqual([]);
    expect(res.convertedFromLbRows).toBe(1);
    const sets = res.workouts[0].exercises[0].sets;
    expect(sets[0].weight).toBeCloseTo(102.06, 2);
    expect(sets[1].weight).toBe(100);
  });

  it('Hevy-подобный CSV: start_time, set_type, заметки, RPE→RIR', () => {
    const csv = `title,start_time,end_time,duration,exercise_title,set_index,set_type,weight_kg,reps,rpe,notes
Push,2026-12-05T10:00:00Z,,45,Bench Press,0,warmup,60,10,7,разминка
Push,2026-12-05T10:00:00Z,,45,Bench Press,1,normal,80,5,8,рабочий
Push,2026-12-05T10:00:00Z,,45,Bench Press,2,dropset,60,8,9,дроп`;
    const res = parseWorkoutCsvImport(csv);
    expect(res.format).toBe('hevy');
    expect(res.errors).toEqual([]);
    expect(res.imported.workouts).toBe(1);
    expect(res.imported.sets).toBe(3);
    const w = res.workouts[0];
    expect(w.date).toBe('2026-12-05');
    expect(w.split).toBe('Push');
    expect(w.duration).toBe(45);
    const sets = w.exercises[0].sets;
    expect((sets[0] as any).setType).toBe('warmup');
    expect((sets[1] as any).setType).toBeUndefined();
    expect((sets[2] as any).setType).toBe('drop');
    expect((sets[1] as any).notes).toBe('рабочий');
    expect(sets.map((s) => s.rir)).toEqual([3, 2, 1]);
  });

  it('без RPE и RIR: RIR не выдумывается (rirMissing), предупреждение есть', () => {
    const csv = `Date,Workout Name,Exercise Name,Set Order,Weight,Reps
2026-12-06,День,Присед,1,100,5
2026-12-06,День,Присед,2,100,5`;
    const res = parseWorkoutCsvImport(csv);
    expect(res.errors).toEqual([]);
    expect(res.rirFromRpe).toBe(0);
    expect(res.rirMissing).toBe(2);
    const sets = res.workouts[0].exercises[0].sets;
    for (const s of sets) {
      expect(s.rir).toBe(0);
      expect((s as any).rirMissing).toBe(true);
      expect(s.rpe).toBeUndefined();
    }
    expect(res.warnings.join(' ')).toMatch(/rirMissing/);
  });

  it('заданный RIR приоритетнее RPE; RIR = 10 − RPE не применяется к явному RIR', () => {
    const csv = `Date,Workout Name,Exercise Name,Set Order,Weight,Reps,RPE,RIR
2026-12-07,День,Жим,1,80,5,9,1
2026-12-07,День,Жим,2,80,5,9,4`;
    const res = parseWorkoutCsvImport(csv);
    const sets = res.workouts[0].exercises[0].sets;
    expect(sets[0].rir).toBe(1);
    expect(sets[1].rir).toBe(4);
    expect(res.rirFromRpe).toBe(0);
  });

  it('наши старые CSV (date,exercise,set,weight,reps,rpe,rir,notes) и дубли строк/тренировок', () => {
    const csv = `date,exercise,set,weight,reps,rpe,rir,notes
2026-12-08,Жим,1,80,5,8,2,
2026-12-08,Жим,1,80,5,8,2,
2026-12-08,Присед,1,100,5,8,,`;
    const first = parseWorkoutCsvImport(csv);
    expect(first.format).toBe('legacy');
    expect(first.duplicateRows).toBe(1);
    expect(first.imported.sets).toBe(2);
    expect(first.rirFromRpe).toBe(1); // у приседа RPE 8 → RIR 2
    expect((first.workouts[0].exercises.find((e) => e.exerciseName === 'Присед')!.sets[0] as any).rir).toBe(2);

    // Повторный импорт с existingWorkouts: тренировка уже есть → дубль.
    const second = parseWorkoutCsvImport(csv, { existingWorkouts: first.workouts });
    expect(second.workouts).toHaveLength(0);
    expect(second.duplicateWorkouts).toBe(1);
    expect(second.duplicates).toBe(2); // 1 дубль строки + 1 дубль тренировки
  });

  it('невалидные строки пропускаются со счётчиком skipped и ошибками, а не молча', () => {
    const csv = `Date,Workout Name,Exercise Name,Set Order,Weight,Reps,RPE
2026-13-99,День,Жим,1,80,5,8
2026-12-09,День,Жим,1,80,0,8
2026-12-09,День,Жим,2,80,5,8`;
    const res = parseWorkoutCsvImport(csv);
    expect(res.skipped).toBe(2);
    expect(res.errors.length).toBe(2);
    expect(res.imported.sets).toBe(1);
  });

  it('detectWorkoutCsvFormat: быстрые ярлыки форматов', () => {
    expect(detectWorkoutCsvFormat('title,start_time,exercise_title,set_index,weight_kg,reps').format).toBe('hevy');
    expect(detectWorkoutCsvFormat('Date,Workout Name,Exercise Name,Set Order,Weight,Reps').format).toBe('strong');
    expect(detectWorkoutCsvFormat('date,exercise,set,weight,reps,rpe,rir').format).toBe('legacy');
    expect(
      detectWorkoutCsvFormat('date,workoutId,workoutName,durationMin,exercise,setOrder,weightKg,reps').format,
    ).toBe('extended');
    expect(detectWorkoutCsvFormat('').format).toBe('unknown');
  });
});
