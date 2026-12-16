import { describe, expect, it } from 'vitest';
import {
  plannedEntriesToBridgeSessions,
  runtimeDaysToBridgeSessions,
  summarizeTargetSets,
} from '../TrainingCalendarTab';

describe('TrainingCalendarTab — legacy sets и диапазоны повторов', () => {
  it('summarizeTargetSets понимает числовой sets и диапазон «8-12» (нижняя граница)', () => {
    const totals = summarizeTargetSets([
      { name: 'Жим', sets: 4, reps: '8-12', weight: 60 },
      { name: 'Планка', sets: 3, reps: '60 сек' },
    ]);
    expect(totals).toEqual({ totalSets: 7, totalVolume: 4 * 8 * 60 });
  });

  it('summarizeTargetSets читает targetSets и legacy-массив sets, диапазон в каждом подходе', () => {
    const totals = summarizeTargetSets([
      {
        name: 'Присед',
        targetSets: [
          { weight: 100, reps: '6-8' },
          { weight: 110, reps: 5 },
        ],
      },
      {
        name: 'Тяга',
        sets: [
          { weight: 80, reps: '10-12' },
          { weight: 80, reps: 10 },
        ],
      },
    ]);
    expect(totals.totalSets).toBe(4);
    expect(totals.totalVolume).toBe(100 * 6 + 110 * 5 + 80 * 10 + 80 * 10);
  });

  it('runtimeDaysToBridgeSessions: диапазон повторов даёт нижнюю границу и честный plannedReps', () => {
    const sessions = runtimeDaysToBridgeSessions({
      track: 'bb',
      week: 1,
      days: [
        {
          date: '2026-11-02',
          label: 'Д1',
          exercises: [
            { name: 'Жим', targetSets: [{ weight: 60, reps: '8-12', rir: 2 }] },
            { name: 'Планка', targetSets: [{ weight: 0, reps: 'до отказа', rir: 1 }] },
          ],
        },
      ],
    });
    expect(sessions).toHaveLength(1);
    const bench = sessions![0].exercises[0];
    expect(bench.sets[0].reps).toBe(8);
    expect(bench.sets[0].plannedReps).toBe(8);
    expect(bench.totalVolume).toBe(60 * 8);
    const plank = sessions![0].exercises[1];
    expect(plank.sets[0].reps).toBe(0);
    expect(plank.sets[0].plannedReps).toBeUndefined();
  });

  it('runtimeDaysToBridgeSessions разворачивает legacy-день с числовым sets', () => {
    const sessions = runtimeDaysToBridgeSessions({
      track: 'arm',
      week: 1,
      days: [
        {
          date: '2026-11-03',
          label: 'Д2',
          exercises: [{ name: 'Жим', sets: 4, reps: '8-12', weight: 60, rir: 2 }],
        },
      ],
    });
    expect(sessions).toHaveLength(1);
    expect(sessions![0].totalSets).toBe(4);
    expect(sessions![0].totalVolume).toBe(4 * 8 * 60);
    expect(sessions![0].exercises[0].sets[0]).toMatchObject({
      weightKg: 60,
      reps: 8,
      plannedWeight: 60,
      plannedReps: 8,
      rir: 2,
    });
  });

  it('runtimeDaysToBridgeSessions: пустой targetSets: [] не прячет непустой legacy-массив sets', () => {
    // Канон `planExerciseRows`: берём первый НЕПУСТОЙ источник подходов.
    const sessions = runtimeDaysToBridgeSessions({
      track: 'bb',
      week: 1,
      days: [
        {
          date: '2026-11-04',
          label: 'Д3',
          exercises: [
            {
              name: 'Тяга',
              targetSets: [],
              sets: [
                { weight: 80, reps: '10-12', rir: 2 },
                { weight: 80, reps: 10, rir: 2 },
              ],
            },
          ],
        },
      ],
    });
    expect(sessions).toHaveLength(1);
    expect(sessions![0].totalSets).toBe(2);
    expect(sessions![0].exercises[0].sets[0]).toMatchObject({ weightKg: 80, reps: 10, plannedReps: 10 });
    expect(sessions![0].totalVolume).toBe(80 * 10 + 80 * 10);
  });

  it('plannedEntriesToBridgeSessions не теряет legacy-день с числовым sets', () => {
    const sessions = plannedEntriesToBridgeSessions([
      {
        date: '2026-11-02',
        focus: 'Жим',
        exercises: [{ name: 'Жим', sets: 4, reps: '8-12', weight: 60 }],
      },
    ]);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].totalSets).toBe(4);
    expect(sessions[0].totalVolume).toBe(4 * 8 * 60);
  });
});
