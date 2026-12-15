/**
 * execution-player-day.test.ts — транспорт дня из микроцикла в SessionPlayer.
 *
 * Активатор/restSec/notes обязаны доехать до PlayerDay: иначе флаг теряется по
 * дороге и разминочная строка логируется как рабочий подход.
 */
import { describe, expect, it } from 'vitest';
import { playerDayFromMicro } from '../ExecutionZone';

describe('playerDayFromMicro', () => {
  it('переносит warmupActivator/restSec/notes и до 40 подходов', () => {
    const day = {
      label: 'День 1',
      exercises: [
        {
          name: 'Активация плеч',
          muscleGroup: 'shoulders',
          sets: 2,
          weight: 5,
          reps: 15,
          rir: 5,
          restSec: 45,
          warmupActivator: true,
          notes: 'лёгкие круги',
        },
        { name: 'Жим', muscleGroup: 'chest', sets: 25, weight: 80, reps: 8, rir: 2, restSec: 120 },
      ],
    };

    const out = playerDayFromMicro(day);
    const act = out.exercises[0] as any;
    const bench = out.exercises[1] as any;
    expect(act.warmupActivator).toBe(true);
    expect(act.restSec).toBe(45);
    expect(act.notes).toBe('лёгкие круги');
    expect(bench.warmupActivator).toBeUndefined();
    expect(bench.restSec).toBe(120);
    expect(bench.targetSets).toHaveLength(25);
  });

  it('не досочиняет разминку/заметку/технику, которых нет в микроцикле', () => {
    const out = playerDayFromMicro({
      day: 'День 1',
      exercises: [{ name: 'Жим', muscleGroup: 'chest', sets: 1, weight: 80, reps: 8, rir: 2 }],
    });

    expect(out.warmup).toBeUndefined();
    expect(out.note).toBeUndefined();
    expect(out.fightSim).toBeUndefined();
    expect(out.exercises[0].technique).toBeUndefined();
    expect(out.exercises[0].targetSets[0]).toEqual({ weight: 80, reps: 8, rir: 2 });
  });

  it('диапазон повторов строкой → нижняя граница, а restSeconds плана → restSec', () => {
    // Микроцикл пишет «8-12» и `restSeconds`: Number('8-12') || 0 открывал плеер
    // с нулём повторов, а отсутствие restSec молча давало дефолтные 90 с.
    const out = playerDayFromMicro({
      day: 'Пн',
      exercises: [
        { name: 'Жим', muscleGroup: 'chest', sets: 2, weight: 60, reps: '8-12', rir: 2, restSeconds: 150 },
        { name: 'Тяга', muscleGroup: 'back', sets: 1, weight: 0, reps: '6–10', rir: 3, restSeconds: 0 },
      ],
    });
    const bench = out.exercises[0] as any;
    const row = out.exercises[1] as any;
    expect(bench.targetSets[0].reps).toBe(8);
    expect(bench.restSec).toBe(150);
    expect(row.targetSets[0].reps).toBe(6);
    // Нулевой отдых в плане — «не задан», а не 20 с.
    expect(row.restSec).toBeUndefined();
  });

  it('переносит разминку и заметку дня, если микроцикл их знает (G5)', () => {
    const out = playerDayFromMicro({
      day: 'День 1',
      warmup: '3 мин пульс + мобилити',
      note: 'делод',
      exercises: [{ name: 'Жим', muscleGroup: 'chest', sets: 1, weight: 80, reps: 8, rir: 2 }],
    });

    expect(out.warmup).toBe('3 мин пульс + мобилити');
    expect(out.note).toBe('делод');
  });
});
