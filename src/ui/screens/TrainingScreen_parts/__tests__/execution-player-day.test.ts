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
});
