import { describe, it, expect, beforeEach } from 'vitest';
import {
  getISOWeekNumber,
  importSessionsFromCSV,
  logSet,
  startSession,
  finishSession,
  addExerciseToSession,
  getWorkoutStats,
  loadSessions,
  saveSessions,
  localIsoDate,
} from '../workout-logger.engine';
import { sessionToWorkoutLog } from '../strength-diary.engine';

// минимальный mock localStorage (движок использует localStorage для he_workout_log_v2)
const store: Record<string, string> = {};
beforeEach(() => {
  Object.keys(store).forEach((k) => delete store[k]);
  (global as any).localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = String(v);
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  };
});

describe('importSessionsFromCSV', () => {
  it('импортирует 2 даты → 2 сессии, считает сеты', () => {
    const csv =
      'date,exercise,set,weight,reps,rpe,rir\n2026-06-01,Жим лёжа,1,80,5,7,2\n2026-06-01,Жим лёжа,2,80,5,7,2\n2026-06-03,Присед,1,100,5,8,2';
    const r = importSessionsFromCSV(csv);
    expect(r.importedSessions).toBe(2);
    expect(r.importedSets).toBe(3);
  });

  it('пропускает строки с плохой датой и пишет ошибку', () => {
    const csv = 'date,exercise,set,weight,reps\nbad-date,Жим,1,80,5\n2026-06-05,Жим,1,80,5';
    const r = importSessionsFromCSV(csv);
    expect(r.importedSessions).toBe(1);
    expect(r.errors.some((e) => e.includes('дата'))).toBe(true);
  });

  it('пустой ввод → ошибка', () => {
    const r = importSessionsFromCSV('');
    expect(r.importedSessions).toBe(0);
    expect(r.errors.length).toBeGreaterThan(0);
  });

  it('дедуп: повторный импорт тех же дат не дублирует', () => {
    const csv = 'date,exercise,set,weight,reps\n2026-06-07,Жим,1,80,5';
    const r1 = importSessionsFromCSV(csv);
    const r2 = importSessionsFromCSV(csv);
    expect(r1.importedSessions).toBe(1);
    expect(r2.importedSessions).toBe(0);
  });
});

describe('logSet validation', () => {
  it('ignores non-positive weight/reps', () => {
    const session = startSession('fullbody', 1);
    const withEx = addExerciseToSession(session, {
      id: 'squat',
      name: 'Squat',
      pattern: 'squat',
      muscleGroup: 'quads',
    });
    const result = logSet(withEx, 0, { setNumber: 1, weightKg: 0, reps: 0, rpe: 7, rir: 2, notes: '' });
    const modified = result.session;
    expect(result.success).toBe(false);
    expect(result.reason).toContain('Вес');
    expect(modified.exercises[0].sets.length).toBe(0);
    expect(modified.totalVolume).toBe(0);
  });

  it('ignores negative weight/reps', () => {
    const session = startSession('fullbody', 1);
    const withEx = addExerciseToSession(session, {
      id: 'squat',
      name: 'Squat',
      pattern: 'squat',
      muscleGroup: 'quads',
    });
    const modified = logSet(withEx, 0, { setNumber: 1, weightKg: -10, reps: -5, rpe: 7, rir: 2, notes: '' }).session;
    expect(modified.exercises[0].sets.length).toBe(0);
  });

  it('clamps RPE to 0-10 and RIR to 0-10', () => {
    const session = startSession('fullbody', 1);
    const withEx = addExerciseToSession(session, {
      id: 'squat',
      name: 'Squat',
      pattern: 'squat',
      muscleGroup: 'quads',
    });
    const modified = logSet(withEx, 0, { setNumber: 1, weightKg: 100, reps: 5, rpe: 15, rir: 30, notes: '' }).session;
    expect(modified.exercises[0].sets[0].rpe).toBe(10);
    // RPE = 10 − RIR: шкала RIR тоже 0…10, иначе пара «RIR 20 / RPE 10» противоречит себе.
    expect(modified.exercises[0].sets[0].rir).toBe(10);
  });

  it('returns original session for out-of-range exerciseIndex', () => {
    const session = startSession('fullbody', 1);
    const withEx = addExerciseToSession(session, {
      id: 'squat',
      name: 'Squat',
      pattern: 'squat',
      muscleGroup: 'quads',
    });
    const modified = logSet(withEx, 99, { setNumber: 1, weightKg: 100, reps: 5, rpe: 7, rir: 2, notes: '' }).session;
    expect(modified.exercises[0].sets.length).toBe(0);
  });

  it('rounds reps and preserves integer values', () => {
    const session = startSession('fullbody', 1);
    const withEx = addExerciseToSession(session, {
      id: 'squat',
      name: 'Squat',
      pattern: 'squat',
      muscleGroup: 'quads',
    });
    const modified = logSet(withEx, 0, { setNumber: 1, weightKg: 100, reps: 5.7, rpe: 7, rir: 2, notes: '' }).session;
    expect(modified.exercises[0].sets[0].reps).toBe(6);
  });

  it('preserves planned values and tempo metadata', () => {
    const session = startSession('fullbody', 1);
    const withEx = addExerciseToSession(session, {
      id: 'squat',
      name: 'Squat',
      pattern: 'squat',
      muscleGroup: 'quads',
    });
    const modified = logSet(withEx, 0, {
      setNumber: 1,
      weightKg: 100,
      reps: 5,
      rpe: 8,
      rir: 1,
      notes: '',
      plannedWeight: 95,
      plannedReps: 6,
      plannedRir: 2,
      plannedTempo: '3-1-1-0',
      actualTempo: '2-0-2-0',
    }).session;
    expect(modified.exercises[0].sets[0]).toMatchObject({
      rir: 1,
      plannedWeight: 95,
      plannedReps: 6,
      plannedRir: 2,
      plannedTempo: '3-1-1-0',
      actualTempo: '2-0-2-0',
    });
  });

  it('carries planned and tempo metadata into the unified diary', () => {
    const session = startSession('fullbody', 1);
    const withEx = addExerciseToSession(session, {
      id: 'squat',
      name: 'Squat',
      pattern: 'squat',
      muscleGroup: 'quads',
    });
    const modified = logSet(withEx, 0, {
      setNumber: 1,
      weightKg: 100,
      reps: 5,
      rpe: 8,
      rir: 1,
      notes: '',
      plannedWeight: 95,
      plannedReps: 6,
      plannedRir: 2,
      plannedTempo: '3-1-1-0',
      actualTempo: '2-0-2-0',
    }).session;
    const converted = sessionToWorkoutLog(modified);
    expect(converted.exercises[0].sets[0]).toMatchObject({
      rir: 1,
      plannedWeight: 95,
      plannedReps: 6,
      plannedRir: 2,
      plannedTempo: '3-1-1-0',
      actualTempo: '2-0-2-0',
    });
  });

  it('uses ISO week boundaries around New Year', () => {
    expect(getISOWeekNumber('2021-01-01')).toBe(53);
    expect(getISOWeekNumber('2021-01-04')).toBe(1);
  });
});

describe('finishSession', () => {
  it('returns session with date and notes', () => {
    const session = startSession('fullbody', 1);
    const finished = finishSession(session, 'Test notes');
    expect(finished.date).toBe(localIsoDate());
    expect(finished.notes).toBe('Test notes');
    expect(finished.durationMin).toBeGreaterThanOrEqual(0);
  });

  it('localIsoDate не перескакивает через полночь', () => {
    expect(localIsoDate(new Date(2026, 0, 1, 0, 5))).toBe('2026-01-01');
    expect(localIsoDate(new Date(2026, 0, 1, 23, 55))).toBe('2026-01-01');
  });
});

describe('getWorkoutStats', () => {
  it('returns zero stats for empty history', () => {
    const stats = getWorkoutStats();
    expect(stats.totalSessions).toBe(0);
    expect(stats.totalVolume).toBe(0);
    expect(stats.streak).toBe(0);
  });

  it('computes stats from localStorage sessions', () => {
    const s1 = startSession('fullbody', 1);
    const s2 = finishSession(
      addExerciseToSession(s1, { id: 'squat', name: 'Squat', pattern: 'squat', muscleGroup: 'quads' }),
    );
    s2.exercises[0].sets = [{ setNumber: 1, weightKg: 100, reps: 5, rpe: 8, rir: 2, isPR: true, notes: '' }];
    s2.totalVolume = 500;
    saveSessions([s2]);
    const stats = getWorkoutStats();
    expect(stats.totalSessions).toBeGreaterThanOrEqual(1);
    expect(stats.totalVolume).toBeGreaterThanOrEqual(500);
  });
});

describe('loadSessions / saveSessions quota', () => {
  it('loadSessions returns empty array for corrupted storage', () => {
    (global as any).localStorage.getItem = () => 'not-json';
    const sessions = loadSessions();
    expect(sessions).toEqual([]);
  });

  it('loadSessions returns empty array for non-array storage', () => {
    (global as any).localStorage.getItem = () => '{}';
    const sessions = loadSessions();
    expect(sessions).toEqual([]);
  });
});
