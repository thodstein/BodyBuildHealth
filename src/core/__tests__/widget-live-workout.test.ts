import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { collectWorkout, applyWidgetQueue, setWorkoutPlayerActive } from '../../ui/native/widget-sync';
import {
  addExerciseToSession,
  localIsoDate,
  logSet,
  saveActiveSession,
  startSession,
  loadActiveSession,
} from '../../engines/workout-logger.engine';
import { readRestClock, readSessionClock, writeRestClock, writeSessionClock } from '../session-clock-store';

const TODAY = localIsoDate();

function seedPlan() {
  localStorage.setItem(
    'he_pl_runtime',
    JSON.stringify({
      focus: 'upper_lower',
      week: 1,
      track: 'bb',
      days: [
        {
          label: 'Верх A',
          exercises: [
            {
              name: 'Жим лёжа',
              muscleGroup: 'Грудь',
              restSec: 90,
              targetSets: [
                { weight: 80, reps: 8, rir: 2 },
                { weight: 82.5, reps: 8, rir: 2 },
              ],
            },
            {
              name: 'Тяга блока',
              muscleGroup: 'Спина',
              restSec: 60,
              targetSets: [{ weight: 50, reps: 10, rir: 2 }],
            },
          ],
        },
      ],
    }),
  );
}

function seedLiveSession() {
  let s = startSession('Верх A', 1);
  s = { ...s, sessionId: 'sess_live_widget_test', date: TODAY, startTime: '10:00' };
  s = addExerciseToSession(s, { id: 'Жим лёжа', name: 'Жим лёжа', pattern: 'chest', muscleGroup: 'Грудь' });
  s = addExerciseToSession(s, { id: 'Тяга блока', name: 'Тяга блока', pattern: 'back', muscleGroup: 'Спина' });
  const res = logSet(s, 0, {
    setNumber: 1,
    weightKg: 80,
    reps: 8,
    rpe: 8,
    rir: 2,
    isPR: false,
    notes: '',
  } as any);
  expect(res.success).toBe(true);
  saveActiveSession(res.session, 3);
  writeSessionClock({
    sessionId: s.sessionId,
    baseSec: 60,
    runningSince: Date.now(),
    paused: false,
    date: TODAY,
  });
  writeRestClock({
    sessionId: s.sessionId,
    endAt: Date.now() + 60_000,
    totalSec: 90,
    pausedSec: 0,
    timerExIdx: 0,
    restAddSec: 0,
    running: true,
    date: TODAY,
    sourceKind: 'plan',
    sourceLabel: 'План · 90 с',
  });
  return s.sessionId;
}

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  setWorkoutPlayerActive(false);
  seedPlan();
});

afterEach(() => {
  setWorkoutPlayerActive(false);
  localStorage.clear();
});

describe('collectWorkout — live-снапшот для уведомления/виджета v2', () => {
  it('отдаёт rest, current, lastSet, прогресс и следующий подход', () => {
    const id = seedLiveSession();
    const snap = collectWorkout();
    expect(snap.live).toBe(true);
    expect(snap.rest).toMatchObject({ active: true, running: true, totalSec: 90, sourceLabel: 'План · 90 с' });
    expect(snap.current).toMatchObject({
      exerciseName: 'Жим лёжа',
      setNumber: 2,
      targetWeight: 82.5,
      targetReps: 8,
      targetRir: 2,
      prevWeight: 80,
      prevReps: 8,
      prevRir: 2,
    });
    expect(snap.lastSet).toMatchObject({ exerciseName: 'Жим лёжа', setNumber: 1, weight: 80, reps: 8 });
    expect(snap.canUndo).toBe(true);
    expect(snap.exercises[0].lastSet).toMatchObject({ weight: 80, reps: 8 });
    expect(snap.exercises[0].nextSet).toMatchObject({ weight: 82.5, reps: 8, setNumber: 2, total: 2 });
    expect(snap.exercises[0].isNext).toBe(true);
    expect(snap.elapsedSec).toBeGreaterThanOrEqual(60);
    // id используется только для проверки записи часов ниже
    expect(readSessionClock(id)?.paused).toBe(false);
  });

  it('после закрытия плана nextSet становится повтором последнего факта (extra=true)', () => {
    seedLiveSession();
    const cur = loadActiveSession()!;
    const res = logSet(cur, 0, {
      setNumber: 2,
      weightKg: 82.5,
      reps: 8,
      rpe: 8,
      rir: 2,
      isPR: false,
      notes: '',
    } as any);
    saveActiveSession(res.session, 3);
    const snap = collectWorkout();
    expect(snap.exercises[0].nextSet).toMatchObject({ weight: 82.5, reps: 8, setNumber: 3, extra: true });
  });
});

describe('applyWidgetQueue — действия live-уведомления', () => {
  it('rest_add ±15 меняет rest-clock и конец отдыха', () => {
    const id = seedLiveSession();
    const before = readRestClock(id)!;
    applyWidgetQueue([{ type: 'rest_add', deltaSec: 15, ts: Date.now() }]);
    const plus = readRestClock(id)!;
    expect(plus.totalSec).toBe(105);
    expect(plus.endAt).toBeGreaterThan(before.endAt);
    applyWidgetQueue([{ type: 'rest_add', deltaSec: -15, ts: Date.now() }]);
    const minus = readRestClock(id)!;
    expect(minus.totalSec).toBe(90);
  });

  it('rest_skip снимает отдых, workout_pause ставит/снимает паузу', () => {
    const id = seedLiveSession();
    applyWidgetQueue([{ type: 'workout_pause', paused: true, ts: Date.now() }]);
    expect(readSessionClock(id)?.paused).toBe(true);
    expect(readSessionClock(id)?.runningSince).toBeNull();
    applyWidgetQueue([{ type: 'workout_pause', paused: false, ts: Date.now() }]);
    expect(readSessionClock(id)?.paused).toBe(false);
    expect(readSessionClock(id)?.runningSince).not.toBeNull();
    applyWidgetQueue([{ type: 'rest_skip', ts: Date.now() }]);
    expect(readRestClock(id)).toBeNull();
  });

  it('set_undo удаляет ровно последний подход из живой сессии', () => {
    seedLiveSession();
    expect(loadActiveSession()?.exercises[0].sets).toHaveLength(1);
    applyWidgetQueue([{ type: 'set_undo', exerciseName: 'Жим лёжа', setNumber: 1, ts: Date.now() }]);
    const after = loadActiveSession();
    expect(after?.exercises[0].sets || []).toHaveLength(0);
    expect(after?.totalSets || 0).toBe(0);
  });
});

describe('collectWorkout — отдых в режиме «Секундомер»', () => {
  function seedStopwatchRest(input: {
    running: boolean;
    pausedSec: number;
    countUpStartedAt?: number;
    timerExIdx?: number;
  }) {
    seedLiveSession();
    const sessionId = loadActiveSession()!.sessionId;
    writeRestClock({
      sessionId,
      endAt: 0,
      totalSec: 0,
      pausedSec: input.pausedSec,
      timerExIdx: input.timerExIdx ?? 0,
      restAddSec: 0,
      running: input.running,
      date: TODAY,
      timerMode: 'stopwatch',
      countUpStartedAt: input.countUpStartedAt,
    });
    return sessionId;
  }

  it('running stopwatch: countUp, endAtMs=0, startedAt и elapsedSec от старта', () => {
    const countUpStartedAt = Date.now() - 42_000;
    seedStopwatchRest({ running: true, pausedSec: 0, countUpStartedAt });
    const snap = collectWorkout();
    expect(snap.rest).toMatchObject({
      active: true,
      running: true,
      countUp: true,
      endAtMs: 0,
      countUpStartedAtMs: countUpStartedAt,
      sourceLabel: 'Секундомер',
    });
    expect(snap.rest?.elapsedSec).toBeGreaterThanOrEqual(40);
  });

  it('paused stopwatch: active, не running, startedAtMs=0, pausedSec=elapsedSec=42', () => {
    seedStopwatchRest({ running: false, pausedSec: 42, countUpStartedAt: Date.now() - 50_000 });
    const snap = collectWorkout();
    expect(snap.rest).toMatchObject({
      active: true,
      running: false,
      countUp: true,
      countUpStartedAtMs: 0,
      pausedSec: 42,
      elapsedSec: 42,
    });
  });

  it('пауза секундомера в первую секунду (0 с): rest активен, pausedSec=elapsedSec=0', () => {
    seedStopwatchRest({ running: false, pausedSec: 0, countUpStartedAt: Date.now() - 500 });
    const snap = collectWorkout();
    expect(snap.rest).toMatchObject({
      active: true,
      running: false,
      countUp: true,
      countUpStartedAtMs: 0,
      pausedSec: 0,
      elapsedSec: 0,
    });
  });

  it('stopped stopwatch: rest отсутствует, а не active:false', () => {
    seedStopwatchRest({ running: false, pausedSec: 0, timerExIdx: -1 });
    const snap = collectWorkout();
    expect(snap.rest == null).toBe(true);
  });

  it('rest_add ±15 не трогает секундомер (ни running, ни paused)', () => {
    const started = Date.now() - 20_000;
    const runningId = seedStopwatchRest({ running: true, pausedSec: 0, countUpStartedAt: started });
    applyWidgetQueue([{ type: 'rest_add', deltaSec: 15, ts: Date.now() }]);
    const running = readRestClock(runningId)!;
    expect(running).toMatchObject({
      timerMode: 'stopwatch',
      running: true,
      totalSec: 0,
      endAt: 0,
      countUpStartedAt: started,
    });
    const pausedId = seedStopwatchRest({ running: false, pausedSec: 42, countUpStartedAt: started });
    applyWidgetQueue([{ type: 'rest_add', deltaSec: -15, ts: Date.now() }]);
    const paused = readRestClock(pausedId)!;
    expect(paused).toMatchObject({
      timerMode: 'stopwatch',
      running: false,
      totalSec: 0,
      pausedSec: 42,
    });
    expect(JSON.parse(localStorage.getItem('he_workout_rest_timer_v1') || 'null')).toBeNull();
  });

  it('workout_pause вне плеера: секундомер встаёт на паузу, возобновляется и зеркалит основной ключ', () => {
    const started = Date.now() - 30_000;
    const id = seedStopwatchRest({ running: true, pausedSec: 0, countUpStartedAt: started });
    const mirror = () => JSON.parse(localStorage.getItem('he_workout_rest_timer_v1') || 'null');
    // Как после живой сессии: оба ключа указывают на идущий секундомер.
    localStorage.setItem(
      'he_workout_rest_timer_v1',
      JSON.stringify({
        sessionId: id,
        remainingSec: 0,
        running: true,
        timerExIdx: 0,
        timerSetIdx: 1,
        totalSec: 0,
        restAddSec: 0,
        timerMode: 'stopwatch',
        countUpStartedAt: started,
        savedAt: Date.now(),
      }),
    );
    applyWidgetQueue([{ type: 'workout_pause', paused: true, ts: Date.now() }]);
    expect(readSessionClock(id)?.paused).toBe(true);
    const paused = readRestClock(id)!;
    expect(paused.timerMode).toBe('stopwatch');
    expect(paused.running).toBe(false);
    expect(paused.endAt).toBe(0);
    expect(paused.totalSec).toBe(0);
    expect(paused.pausedSec).toBeGreaterThanOrEqual(29);
    expect(paused.pausedSec).toBeLessThanOrEqual(31);
    expect(paused.countUpStartedAt).toBe(started);
    // Основной ключ (его SessionPlayer читает первым) тоже на паузе, а не «running».
    const pausedMirror = mirror();
    expect(pausedMirror).toMatchObject({
      sessionId: id,
      running: false,
      timerMode: 'stopwatch',
      timerExIdx: 0,
      timerSetIdx: 1,
      totalSec: 0,
    });
    expect(pausedMirror.timerSetIdx).toBe(1);
    expect(pausedMirror.remainingSec).toBeGreaterThanOrEqual(29);
    expect(pausedMirror.remainingSec).toBeLessThanOrEqual(31);

    applyWidgetQueue([{ type: 'workout_pause', paused: false, ts: Date.now() }]);
    const resumed = readRestClock(id)!;
    expect(resumed.timerMode).toBe('stopwatch');
    expect(resumed.running).toBe(true);
    expect(resumed.endAt).toBe(0);
    expect(resumed.totalSec).toBe(0);
    expect(resumed.pausedSec).toBe(0);
    expect(resumed.countUpStartedAt).toBeGreaterThanOrEqual(Date.now() - 31_000);
    expect(resumed.countUpStartedAt).toBeLessThanOrEqual(Date.now() - 29_000);
    const resumedMirror = mirror();
    expect(resumedMirror).toMatchObject({
      sessionId: id,
      running: true,
      timerMode: 'stopwatch',
      timerExIdx: 0,
      timerSetIdx: 1,
      remainingSec: 0,
      totalSec: 0,
    });
    expect(resumedMirror.timerSetIdx).toBe(1);
    expect(resumedMirror.countUpStartedAt).toBe(resumed.countUpStartedAt);
  });

  it('mirror legacy не наследует timerSetIdx чужой, битой или вне диапазона записи', () => {
    const started = Date.now() - 10_000;
    const mirror = () => JSON.parse(localStorage.getItem('he_workout_rest_timer_v1') || 'null');
    seedStopwatchRest({ running: true, pausedSec: 0, countUpStartedAt: started });
    localStorage.setItem(
      'he_workout_rest_timer_v1',
      JSON.stringify({ sessionId: 'sess_other', timerSetIdx: 5, remainingSec: 0, running: true }),
    );
    applyWidgetQueue([{ type: 'workout_pause', paused: true, ts: Date.now() }]);
    expect(mirror().timerSetIdx).toBe(-1);

    seedStopwatchRest({ running: true, pausedSec: 0, countUpStartedAt: started });
    localStorage.setItem('he_workout_rest_timer_v1', '{broken');
    applyWidgetQueue([{ type: 'workout_pause', paused: true, ts: Date.now() }]);
    expect(mirror().timerSetIdx).toBe(-1);

    const id = seedStopwatchRest({ running: true, pausedSec: 0, countUpStartedAt: started });
    localStorage.setItem(
      'he_workout_rest_timer_v1',
      JSON.stringify({ sessionId: id, timerSetIdx: 1e9, remainingSec: 0, running: true }),
    );
    applyWidgetQueue([{ type: 'workout_pause', paused: true, ts: Date.now() }]);
    expect(mirror().timerSetIdx).toBe(-1);
  });

  it('пауза секундомера в первую секунду (0 с) возобновляется, а не теряется', () => {
    const id = seedStopwatchRest({ running: false, pausedSec: 0, countUpStartedAt: Date.now() });
    applyWidgetQueue([{ type: 'workout_pause', paused: false, ts: Date.now() }]);
    const resumed = readRestClock(id)!;
    expect(resumed.timerMode).toBe('stopwatch');
    expect(resumed.running).toBe(true);
    expect(resumed.pausedSec).toBe(0);
    expect(resumed.countUpStartedAt).toBeGreaterThanOrEqual(Date.now() - 2000);
  });

  it('roundtrip writeRestClock/readRestClock сохраняет countUpStartedAt', () => {
    const countUpStartedAt = Date.now() - 12_345;
    expect(
      writeRestClock({
        sessionId: 'sess_roundtrip_stopwatch',
        endAt: 0,
        totalSec: 0,
        pausedSec: 0,
        running: true,
        timerMode: 'stopwatch',
        countUpStartedAt,
      }),
    ).toBe(true);
    expect(readRestClock('sess_roundtrip_stopwatch')?.countUpStartedAt).toBe(countUpStartedAt);
  });
});
