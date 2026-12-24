/**
 * widget-sync-serial.test.ts — контракт A1/A2/A4 «сериал синков с дожимом»:
 *
 *  - синки не гоняются параллельно: второй вызов на полёте ждёт то же обещание
 *    и видит агрегат прохода, а причина перезапускает проход после него;
 *  - подход с виджета: сессия получает дату из метки времени очереди (A1);
 *  - дрень подходов/тренировок из очереди обновляет виджеты сразу (A2);
 *  - pushTrainingWidget возвращает обещание и не гоняет параллельные вызовы (A4).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  addDaysIso,
  applyWidgetQueue,
  collectWorkout,
  pickDayJournalForSet,
  pushTrainingWidget,
  syncAllWidgets,
} from '../../ui/native/widget-sync';
import { drainWidgetQueue, queueWaterMl, readFallbackSnapshot, type QueuedItem } from '../widget-bridge';
import { localIsoDate } from '../local-date';
import { writePlanDaySelection } from '../plan-day-selection';
import { writeSessionClock } from '../session-clock-store';
import {
  addExerciseToSession,
  finishSessionWithSave,
  loadActiveSession,
  loadSessions,
  logSet,
  saveActiveSession,
  saveSessions,
  startSession,
} from '../../engines/workout-logger.engine';

const PLAN = {
  days: [
    {
      label: 'Верх A',
      exercises: [
        {
          name: 'Жим лёжа',
          muscleGroup: 'chest',
          restSec: 120,
          targetSets: [
            { weight: 80, reps: 8, rir: 2 },
            { weight: 80, reps: 8, rir: 1 },
          ],
        },
        {
          name: 'Тяга блока',
          muscleGroup: 'back',
          targetSets: [{ weight: 60, reps: 12, rir: 3 }],
        },
      ],
    },
    {
      label: 'Низ A',
      exercises: [{ name: 'Присед', muscleGroup: 'legs', targetSets: [{ weight: 100, reps: 5, rir: 2 }] }],
    },
  ],
  focus: 'upper_lower',
  week: 3,
  track: 'bb',
};

const FB_QUEUE_KEY = 'he_widget_fallback_queue';

const seedPlan = () => localStorage.setItem('he_pl_runtime', JSON.stringify(PLAN));

const seedQueue = (items: Array<Record<string, unknown>>) => localStorage.setItem(FB_QUEUE_KEY, JSON.stringify(items));

const todayRow = () => {
  const log = JSON.parse(localStorage.getItem('he_water_log') || '[]');
  return log.find((e: { date: string }) => e.date === localIsoDate());
};

beforeEach(() => {
  localStorage.clear();
  seedPlan();
});

afterEach(() => {
  localStorage.clear();
});

describe('A1 сериал синков: параллельный вызов не гоняет дрень', () => {
  it('второй вызов на полёте получает тот же результат дрена, а очередь дожимается', async () => {
    await queueWaterMl(250);
    const p1 = syncAllWidgets();
    const p2 = syncAllWidgets();
    const [r1, r2] = await Promise.all([p1, p2]);

    // Оба вызова ждали один проход: второй видит снятую воду, а не нули.
    expect(r1.drainedWaterMl).toBe(250);
    expect(r2.drainedWaterMl).toBe(250);

    // «500» прилетает после прохода: следующий синк дожимает очередь.
    await queueWaterMl(500);
    const r3 = await syncAllWidgets();
    expect(r3.drainedWaterMl).toBe(500);
    expect(todayRow()?.amountMl).toBe(750);
    expect(await drainWidgetQueue()).toHaveLength(0);
  });

  it('второй вызов на полёте не теряет set_add, поставленный во время дрена', async () => {
    seedQueue([{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 82.5, reps: 7, ts: Date.now() }]);
    const p1 = syncAllWidgets();
    const p2 = syncAllWidgets();
    // Новый подход с виджета приходит, пока первый проход в полёте.
    seedQueue([{ type: 'set_add', exerciseName: 'Тяга блока', weight: 60, reps: 12, ts: Date.now() }]);
    const [r1, r2] = await Promise.all([p1, p2]);

    // Подход, пришедший во время дрена, снят тем же общим проходом:
    // оба вызывающих видят оба подхода, а не только первый (или нули).
    expect(r1.setsAdded).toBe(2);
    expect(r2.setsAdded).toBe(2);
    // Обе записи легли в живую сессию, очередь пуста.
    expect(collectWorkout().live).toBe(true);
    expect(collectWorkout().setsDone).toBe(2);
    expect(await drainWidgetQueue()).toHaveLength(0);
  });
});

describe('A1 дата сессии из метки очереди', () => {
  it('подход со старой меткой: запись в журнал своей датой, живой сессии не создаём', () => {
    // Очередь пережила полночь (или сутки): подход принадлежит дню своей метки, а не дню
    // дрена. Живую сессию за прошлый день не открываем — иначе утренний старт продолжил бы
    // вчерашнюю тренировку и записал сегодняшнюю работу вчерашним числом.
    const target = addDaysIso(localIsoDate(), -1);
    const res = applyWidgetQueue([
      { type: 'set_add', exerciseName: 'Жим лёжа', weight: 80, reps: 8, ts: Date.parse(`${target}T08:15:00`) },
    ]);
    expect(res.setsAdded).toBe(1);
    expect(res.workoutsStarted).toBe(0);
    expect(loadActiveSession()).toBeNull();
    const saved = loadSessions();
    expect(saved).toHaveLength(1);
    expect(saved[0].date).toBe(target);
    expect(saved[0].exercises.find((e) => e.exerciseName === 'Жим лёжа')?.sets).toHaveLength(1);
  });

  it('живая сессия: вчерашний подход её не сдвигает и не дополняет', () => {
    applyWidgetQueue([{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 80, reps: 8, ts: Date.now() }]);
    const started = loadActiveSession();
    expect(started?.date).toBe(localIsoDate());

    const target = addDaysIso(localIsoDate(), -1);
    const res = applyWidgetQueue([
      { type: 'set_add', exerciseName: 'Жим лёжа', weight: 70, reps: 10, ts: Date.parse(`${target}T23:58:00`) },
    ]);
    expect(res.setsAdded).toBe(1);

    const active = loadActiveSession();
    expect(active?.sessionId).toBe(started?.sessionId);
    expect(active?.date).toBe(localIsoDate());
    // Сегодняшний объём не раздут вчерашним подходом…
    expect(active?.exercises.find((e) => e.exerciseName === 'Жим лёжа')?.sets).toHaveLength(1);
    // …он лёг отдельной записью своей даты.
    const saved = loadSessions();
    expect(saved).toHaveLength(1);
    expect(saved[0].date).toBe(target);
  });
});

describe('A2 push после дрена: хранилище обновлено — виджеты живые', () => {
  it('set_add из очереди: syncAllWidgets сразу обновляет live-снапшот тренировки', async () => {
    seedQueue([{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 82.5, reps: 7, ts: Date.now() }]);
    const res = await syncAllWidgets();
    expect(res.setsAdded).toBe(1);
    const snap = collectWorkout();
    expect(snap.live).toBe(true);
    expect(snap.setsDone).toBe(1);
  });

  it('workout_start из очереди: уже идущая сессия подхватывается — виджет «Проведение» живой', async () => {
    seedQueue([{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 80, reps: 8, ts: Date.now() }]);
    await syncAllWidgets();
    expect(loadActiveSession()).not.toBeNull();
    expect(collectWorkout().live).toBe(true);

    seedQueue([{ type: 'workout_start', ts: Date.now() }]);
    const res = await syncAllWidgets();
    // Сессия уже идёт — запуск не повторяется.
    expect(res.workoutsStarted).toBe(0);
    expect(loadActiveSession()).not.toBeNull();
    expect(collectWorkout().live).toBe(true);
  });

  it('workout_finish без плеера: сессия в журнале, активная закрыта', async () => {
    seedQueue([{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 80, reps: 8, ts: Date.now() }]);
    await syncAllWidgets();
    expect(loadActiveSession()).not.toBeNull();
    seedQueue([{ type: 'workout_finish', ts: Date.now() }]);
    const res = await syncAllWidgets();
    expect(res.workoutsFinished).toBe(1);
    expect(loadActiveSession()).toBeNull();
    expect(loadSessions()).toHaveLength(1);
  });

  it('workout_finish берёт длительность из часов сессии, а не wall-clock с паузой', async () => {
    seedQueue([{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 80, reps: 8, ts: Date.now() }]);
    await syncAllWidgets();
    const active = loadActiveSession()!;
    // 30 минут реальной работы, дальше тренировка стояла на паузе два часа.
    writeSessionClock({
      sessionId: active.sessionId,
      baseSec: 30 * 60,
      runningSince: null,
      paused: true,
      date: active.date,
    });

    seedQueue([{ type: 'workout_finish', ts: Date.now() }]);
    const res = await syncAllWidgets();
    expect(res.workoutsFinished).toBe(1);
    const sessions = loadSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].durationMin).toBe(30);
  });

  it('workout_finish с часами на нуле пишет 0, а не wall-clock через полночь', async () => {
    seedQueue([{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 80, reps: 8, ts: Date.now() }]);
    await syncAllWidgets();
    const active = loadActiveSession()!;
    // «Старт в 00:01»: без override движок посчитал бы стенную разницу и клампнул 360.
    localStorage.setItem('he_workout_active_v1', JSON.stringify({ ...active, startTime: '00:01' }));
    writeSessionClock({
      sessionId: active.sessionId,
      baseSec: 0,
      runningSince: null,
      paused: true,
      date: active.date,
    });

    seedQueue([{ type: 'workout_finish', ts: Date.now() }]);
    const res = await syncAllWidgets();
    expect(res.workoutsFinished).toBe(1);
    expect(loadSessions()[0].durationMin).toBe(0);
  });
});

describe('A4 pushTrainingWidget: коалесцирует, возвращает обещание', () => {
  it('параллельный вызов в полёте разрешается сразу (коалесцирование)', async () => {
    const a = pushTrainingWidget();
    const b = pushTrainingWidget();
    const [ra, rb] = await Promise.all([a, b]);
    // Фолбэк без native-плагина — false. Второй вызов получает результат того же
    // прохода, а не выдуманное «true» (иначе вызывающий считает отправку успешной).
    expect(ra).toBe(false);
    expect(rb).toBe(false);
  });

  it('снапшот тренировки в фолбэке получает текущий снапшот: живая сессия есть', async () => {
    await pushTrainingWidget();
    const snap = readFallbackSnapshot('training') as { live: boolean; actionLabel: string };
    expect(snap.live).toBe(false);
    expect(snap.actionLabel).toBe('▶ Начать');
  });
});

/**
 * Нативная часть держит ДВЕ очереди: `drainQueue` — питание, `drainWorkoutQueue` —
 * подходы/старт/финиш. Синк обязан забрать обе и применить каждый элемент ровно
 * один раз: питание первым, подходы после.
 */
async function nativeModules(pluginImpl: Record<string, unknown>) {
  vi.resetModules();
  vi.doMock('@capacitor/core', () => ({
    Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
    registerPlugin: () => pluginImpl,
  }));
  const bridge = await import('../widget-bridge');
  const sync = await import('../../ui/native/widget-sync');
  return { bridge, sync };
}

describe('нативные очереди: syncAllWidgets забирает питание и подходы', () => {
  afterEach(() => {
    vi.doUnmock('@capacitor/core');
    vi.resetModules();
  });

  it('вода и подход из разных очередей применяются в одном проходе и не задваиваются', async () => {
    let nutrition: Record<string, unknown>[] = [{ type: 'water', ml: 250, ts: 1 }];
    let workout: Record<string, unknown>[] = [
      { type: 'set_add', exerciseName: 'Жим лёжа', weight: 80, reps: 8, rir: 2, ts: Date.now() },
    ];
    const { sync } = await nativeModules({
      drainQueue: async () => {
        const items = JSON.stringify(nutrition);
        const count = nutrition.length;
        nutrition = [];
        return { items, count };
      },
      drainWorkoutQueue: async () => {
        const items = JSON.stringify(workout);
        const count = workout.length;
        workout = [];
        return { items, count };
      },
    });

    const first = await sync.syncAllWidgets();
    expect(first.drainedWaterMl).toBe(250);
    expect(first.setsAdded).toBe(1);

    const water = JSON.parse(localStorage.getItem('he_water_log') || '[]') as { date: string; amountMl: number }[];
    expect(water.find((row) => row.date === localIsoDate())?.amountMl).toBe(250);
    const active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null') as {
      exercises: { exerciseName: string; sets: unknown[] }[];
    } | null;
    expect(active?.exercises.find((e) => e.exerciseName === 'Жим лёжа')?.sets).toHaveLength(1);

    // Второй проход: нативные очереди уже пусты — ничего не применяется повторно.
    const second = await sync.syncAllWidgets();
    expect(second.drainedWaterMl).toBe(0);
    expect(second.setsAdded).toBe(0);
    const after = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null') as {
      exercises: { exerciseName: string; sets: unknown[] }[];
    } | null;
    expect(after?.exercises.find((e) => e.exerciseName === 'Жим лёжа')?.sets).toHaveLength(1);
  });

  it('упавший drainWorkoutQueue не съедает питание того же прохода', async () => {
    let nutrition: Record<string, unknown>[] = [{ type: 'water', ml: 500, ts: 1 }];
    const { sync } = await nativeModules({
      drainQueue: async () => {
        const items = JSON.stringify(nutrition);
        nutrition = [];
        return { items, count: 1 };
      },
      drainWorkoutQueue: async () => {
        throw new Error('workout queue unavailable');
      },
    });

    const res = await sync.syncAllWidgets();
    expect(res.drainedWaterMl).toBe(500);
    expect(res.setsAdded).toBe(0);
    const water = JSON.parse(localStorage.getItem('he_water_log') || '[]') as { date: string; amountMl: number }[];
    expect(water.find((row) => row.date === localIsoDate())?.amountMl).toBe(500);
  });
});

/**
 * Очередь «Проведения» после ACK-протокола: нативный drain только читает, JS
 * применяет и подтверждает id. Тесты фиксируют два свойства, без которых
 * read-only drain опасен: ack строго после применения и дедуп по id при сбое ack.
 */
describe('workout-очередь: read-only drain + ack и дедуп по id', () => {
  afterEach(() => {
    vi.doUnmock('@capacitor/core');
    vi.resetModules();
  });

  const setItem = (id: string): QueuedItem => ({
    type: 'set_add',
    id,
    exerciseName: 'Жим лёжа',
    weight: 80,
    reps: 8,
    rir: 2,
    // Свежая метка: подход идёт в живую сессию, а не в архив прошлого дня.
    ts: Date.now(),
  });

  const activeSetCount = (): number => {
    const active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null') as {
      exercises?: { sets?: unknown[] }[];
    } | null;
    return (active?.exercises ?? []).reduce((n, ex) => n + (ex.sets?.length ?? 0), 0);
  };

  const activeSets = (): { queueId?: string }[] => {
    const active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null') as {
      exercises?: { sets?: { queueId?: string }[] }[];
    } | null;
    return (active?.exercises ?? []).flatMap((ex) => ex.sets ?? []);
  };

  it('ack вызывается после применения и снимает подтверждённые id', async () => {
    let workout: QueuedItem[] = [setItem('w1')];
    const appliedAtAck: number[] = [];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async ({ ids }: { ids: string[] }) => {
        // К моменту ack подход уже в живой сессии: apply -> record -> ack.
        appliedAtAck.push(activeSetCount());
        const acked = new Set(ids);
        workout = workout.filter((it) => !acked.has(String(it.id)));
        return { ok: true, queue: workout.length };
      },
    });

    const res = await sync.syncAllWidgets();
    expect(res.setsAdded).toBe(1);
    expect(appliedAtAck).toEqual([1]);
    // Очередь снята ack'ом, а не drain'ом.
    expect(workout).toHaveLength(0);
    expect((await sync.syncAllWidgets()).setsAdded).toBe(0);
  });

  it('сбой ack: тот же id приходит снова, но подход не задваивается', async () => {
    const workout = [setItem('w1')];
    const acked: string[][] = [];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      // ack «не дошёл»: очередь остаётся на месте, как после kill процесса.
      ackWorkoutQueue: async ({ ids }: { ids: string[] }) => {
        acked.push(ids);
        return { ok: false, queue: workout.length };
      },
    });

    const first = await sync.syncAllWidgets();
    expect(first.setsAdded).toBe(1);
    const second = await sync.syncAllWidgets();
    // Тот же элемент пришёл повторно, но he_widget_applied_ids отбросил его до apply.
    expect(second.setsAdded).toBe(0);
    expect(activeSetCount()).toBe(1);
    // Ack повторяется: очередь не должна зависнуть в нативной стороне.
    expect(acked).toEqual([['w1'], ['w1']]);
  });

  it('id, записанный в he_widget_applied_ids, фильтруется до применения', async () => {
    localStorage.setItem('he_widget_applied_ids', JSON.stringify(['w1']));
    const workout = [setItem('w1')];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });

    const res = await sync.syncAllWidgets();
    expect(res.setsAdded).toBe(0);
    expect(loadActiveSession()).toBeNull();
  });

  it('kill между записью подхода и applied_ids: тот же set_add больше не пишется (queueId)', async () => {
    const workout = [setItem('w1')];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      // ack «не дошёл»: очередь остаётся на месте, как после kill процесса.
      ackWorkoutQueue: async () => ({ ok: false, queue: workout.length }),
    });

    const first = await sync.syncAllWidgets();
    expect(first.setsAdded).toBe(1);
    expect(activeSets()[0]?.queueId).toBe('w1');

    // Процесс убили до записи he_widget_applied_ids: дедуп по id не сработает,
    // поэтому подход узнаётся по queueId в живой сессии.
    localStorage.removeItem('he_widget_applied_ids');

    const second = await sync.syncAllWidgets();
    expect(second.setsAdded).toBe(0);
    expect(activeSetCount()).toBe(1);
    expect(activeSets()).toHaveLength(1);
  });

  it('буфер повтора сохраняет queueId: повтор из буфера и повторная доставка не дают дубля', () => {
    const item = setItem('w7');
    const realSetItem = localStorage.setItem.bind(localStorage);
    const quota = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_workout_active_v1') throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    const first = (() => {
      try {
        return applyWidgetQueue([item]);
      } finally {
        quota.mockRestore();
      }
    })();
    // Хранилище не приняло подход: он ждёт в буфере вместе с id элемента.
    expect(first.setsAdded).toBe(0);
    expect(JSON.parse(localStorage.getItem('he_widget_set_retry_v1') || '[]')[0].id).toBe('w7');

    // Буфер повторяет тот же элемент: подход получает queueId из id.
    expect(applyWidgetQueue([]).setsAdded).toBe(1);
    expect(activeSets()[0]?.queueId).toBe('w7');

    // Kill до applied_ids: элемент пришёл из нативной очереди ещё раз — дубля нет.
    localStorage.removeItem('he_widget_applied_ids');
    expect(applyWidgetQueue([item]).setsAdded).toBe(0);
    expect(activeSetCount()).toBe(1);
  });

  it('питание из своей очереди дренится, его id уходит в ack и native его игнорирует', async () => {
    let nutrition: Record<string, unknown>[] = [
      { type: 'water', ml: 250, ts: 1 },
      { type: 'task_add', id: 'n1', title: 'С виджета', date: localIsoDate(), ts: 1 },
    ];
    const acked: string[][] = [];
    const { sync } = await nativeModules({
      drainQueue: async () => {
        const items = JSON.stringify(nutrition);
        const count = nutrition.length;
        nutrition = [];
        return { items, count };
      },
      drainWorkoutQueue: async () => ({ items: '[]', count: 0 }),
      ackWorkoutQueue: async ({ ids }: { ids: string[] }) => {
        acked.push(ids);
        // Workout-очередь пуста: id питания ack не трогает, ошибки нет.
        return { ok: true, queue: 0 };
      },
    });

    const res = await sync.syncAllWidgets();
    expect(res.drainedWaterMl).toBe(250);
    expect(res.tasksAdded).toBe(1);
    expect(acked).toEqual([['n1']]);
  });

  it('applied-id задачи не фильтрует её toggle: id питания — не id элемента очереди', async () => {
    const { addCoachTask, emptyCoachPlanner, readCoachPlanner, writeCoachPlanner } =
      await import('../../engines/coach/coach-planner.engine');
    const added = addCoachTask(emptyCoachPlanner(), { title: 'С виджета', date: localIsoDate() }, { id: 'n1' });
    writeCoachPlanner(localStorage, added.store);
    // task_add уже был применён и записан в applied-ids. Повторный toggle той же
    // задачи приходит с тем же id, но это ДРУГОЙ элемент очереди питания.
    localStorage.setItem('he_widget_applied_ids', JSON.stringify(['n1']));

    const { sync } = await nativeModules({
      drainQueue: async () => ({
        items: JSON.stringify([{ type: 'task', id: 'n1', done: true, ts: 1 }]),
        count: 1,
      }),
      drainWorkoutQueue: async () => ({ items: '[]', count: 0 }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });

    const res = await sync.syncAllWidgets();
    expect(res.tasksToggled).toBe(1);
    expect(readCoachPlanner(localStorage).items.find((t) => t.id === 'n1')?.done).toBe(true);
  });

  it('несохранённый подход всё равно подтверждается: он живёт в retry-буфере', async () => {
    let workout: QueuedItem[] = [setItem('w1')];
    const acked: string[][] = [];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async ({ ids }: { ids: string[] }) => {
        acked.push(ids);
        const set = new Set(ids);
        workout = workout.filter((it) => !set.has(String(it.id)));
        return { ok: true, queue: workout.length };
      },
    });

    const realSetItem = localStorage.setItem.bind(localStorage);
    const quota = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_workout_active_v1') throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    const first = await sync.syncAllWidgets().finally(() => quota.mockRestore());
    // Хранилище не приняло подход — счётчик честно молчит, но элемент уже
    // скопирован в he_widget_set_retry_v1, поэтому его можно подтвердить и снять
    // из нативной очереди: повтор будет из буфера, а не из drain.
    expect(first.setsAdded).toBe(0);
    expect(first.setsPending).toBe(1);
    expect(acked).toEqual([['w1']]);
    expect(workout).toHaveLength(0);
    expect(JSON.parse(localStorage.getItem('he_widget_set_retry_v1') || '[]')).toHaveLength(1);

    const retry = await sync.syncAllWidgets();
    expect(retry.setsAdded).toBe(1);
    expect(retry.setsPending).toBe(0);
    expect(activeSetCount()).toBe(1);
  });

  it('элемент старой сборки без id применяется, но не пишется в applied-ids как «undefined»', async () => {
    const legacy = { ...setItem(''), id: undefined };
    const workout = [legacy];
    const acked: string[][] = [];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      // Старая APK отдаёт элементы без id: ack их не снимет, но и дедуп не должен
      // съесть следующий подход из-за записанного «undefined».
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async ({ ids }: { ids: string[] }) => {
        acked.push(ids);
        return { ok: true, queue: workout.length };
      },
    });

    const res = await sync.syncAllWidgets();
    expect(res.setsAdded).toBe(1);
    expect(JSON.parse(localStorage.getItem('he_widget_applied_ids') || '[]')).toEqual([]);
    // Подтверждать нечего: id нет, ack не зовётся (native такой элемент не снимет).
    expect(acked).toEqual([]);
    expect(activeSetCount()).toBe(1);
  });

  it('applied-ids ограничен 200: новые id вытесняют самые старые', async () => {
    const seeded = Array.from({ length: 200 }, (_, i) => `old${i}`);
    localStorage.setItem('he_widget_applied_ids', JSON.stringify(seeded));
    const workout = [setItem('fresh1')];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });

    await sync.syncAllWidgets();
    const applied = JSON.parse(localStorage.getItem('he_widget_applied_ids') || '[]') as string[];
    expect(applied).toHaveLength(200);
    expect(applied[applied.length - 1]).toBe('fresh1');
    expect(applied).not.toContain('old0');
  });

  it('retro-подход с уже записанным queueId не задваивает запись дня', async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yIso = localIsoDate(yesterday);
    let retro = startSession('Вчера', 1);
    retro = addExerciseToSession(retro, { id: 'bench', name: 'Жим лёжа', pattern: 'chest', muscleGroup: 'chest' });
    retro = logSet(retro, 0, {
      setNumber: 1,
      weightKg: 80,
      reps: 8,
      rpe: 8,
      rir: 2,
      notes: '',
      queueId: 'retro-1',
    }).session;
    retro.date = yIso;
    saveSessions([retro]);

    const workout = [
      {
        type: 'set_add',
        id: 'retro-1',
        exerciseName: 'Жим лёжа',
        weight: 80,
        reps: 8,
        ts: yesterday.getTime(),
      },
    ];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });

    const res = await sync.syncAllWidgets();
    expect(res.setsAdded).toBe(0);
    expect(loadSessions()).toHaveLength(1);
    expect(loadSessions()[0].exercises[0].sets).toHaveLength(1);
  });

  it('старт/финиш из очереди сохраняют реальное время, а не 0 минут', async () => {
    // Замораживаем только Date на локальном полудне: между 00:00 и 02:00
    // startTs = Date.now() - 2ч попадает во вчерашний день, и startWidgetSession
    // намеренно откатывается на «сейчас» для устаревшей метки.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
    try {
      const startTs = Date.now() - 2 * 60 * 60_000;
      let workout: Record<string, unknown>[] = [{ type: 'workout_start', ts: startTs }];
      const { sync } = await nativeModules({
        drainQueue: async () => ({ items: '[]', count: 0 }),
        drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
        ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
      });

      await sync.syncAllWidgets();
      const started = loadActiveSession();
      expect(started).not.toBeNull();
      // startTime — от тапа, а не от момента синка.
      expect(started?.startTime).toBe(
        `${String(new Date(startTs).getHours()).padStart(2, '0')}:${String(new Date(startTs).getMinutes()).padStart(2, '0')}`,
      );

      workout = [
        {
          type: 'set_add',
          id: 's1',
          exerciseName: 'Жим лёжа',
          weight: 80,
          reps: 8,
          ts: startTs + 10 * 60_000,
        },
      ];
      await sync.syncAllWidgets();

      workout = [{ type: 'workout_finish', ts: Date.now() }];
      await sync.syncAllWidgets();

      const sessions = loadSessions();
      expect(sessions).toHaveLength(1);
      // Старт был два часа назад — финиш не должен записать 0 минут.
      expect(sessions[0].durationMin).toBeGreaterThanOrEqual(115);
      expect(sessions[0].durationMin).toBeLessThanOrEqual(125);
    } finally {
      vi.useRealTimers();
    }
  });

  it('поздний set после финиша дописывается в запись дня, а не создаёт черновик', async () => {
    let finished = startSession('Сегодня', 1);
    finished = addExerciseToSession(finished, {
      id: 'bench',
      name: 'Жим лёжа',
      pattern: 'chest',
      muscleGroup: 'chest',
    });
    finished = logSet(finished, 0, { setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, notes: '' }).session;
    const saved = finishSessionWithSave(finished, 'дневник', 60);
    expect(saved.saved).toBe(true);
    expect(loadSessions()).toHaveLength(1);

    const workout = [
      { type: 'set_add', id: 'late-1', exerciseName: 'Жим лёжа', weight: 82.5, reps: 6, ts: Date.now() },
    ];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });

    const res = await sync.syncAllWidgets();
    expect(res.setsAdded).toBe(1);
    expect(res.workoutsStarted).toBe(0);
    // Одна запись дня с двумя подходами; нового «Продолжить» нет.
    expect(loadSessions()).toHaveLength(1);
    expect(loadSessions()[0].exercises[0].sets).toHaveLength(2);
    expect(loadActiveSession()).toBeNull();
  });

  // Две тренировки одной даты: в списке первой лежит утренняя (08:00–09:00),
  // второй — вечерняя (18:00–19:00). Обе содержат «Жим лёжа».
  const seedTwoWorkoutsToday = () => {
    const today = localIsoDate();
    const makeSaved = (id: string, startTime: string, weight: number) => {
      let s = startSession('Сегодня', 1);
      s = addExerciseToSession(s, { id: 'bench', name: 'Жим лёжа', pattern: 'chest', muscleGroup: 'chest' });
      s = logSet(s, 0, { setNumber: 1, weightKg: weight, reps: 8, rpe: 8, rir: 2, notes: '' }).session;
      // sessionId фиксируем: startSession берёт Date.now(), и два вызова в одну
      // миллисекунду дали бы одну запись вместо двух тренировок дня.
      const res = finishSessionWithSave({ ...s, sessionId: id, date: today, startTime }, 'дневник', 60);
      expect(res.saved).toBe(true);
    };
    makeSaved('sess_morning', '08:00', 70);
    makeSaved('sess_evening', '18:00', 90);
    expect(loadSessions()).toHaveLength(2);
    expect(loadSessions().map((s) => s.startTime)).toEqual(['08:00', '18:00']);
    return today;
  };

  it('две тренировки дня: поздний set идёт в ближайшую по времени, а не в первую', async () => {
    const today = seedTwoWorkoutsToday();
    const lateTs = new Date(`${today}T18:30:00`).getTime();
    const workout = [{ type: 'set_add', id: 'late-2', exerciseName: 'Жим лёжа', weight: 95, reps: 5, ts: lateTs }];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });

    const res = await sync.syncAllWidgets();
    expect(res.setsAdded).toBe(1);
    const [morning, evening] = loadSessions();
    // Утренняя не тронута, вечерняя получила подход — рядом третьей записи нет.
    expect(morning.sessionId).not.toBe(evening.sessionId);
    expect(morning.exercises[0].sets).toHaveLength(1);
    expect(evening.exercises[0].sets).toHaveLength(2);
    expect(evening.exercises[0].sets[1].weightKg).toBe(95);
    // Часы записи не переписаны «сейчас»: подход дописан в тот же интервал.
    expect(evening.startTime).toBe('18:00');
    expect(evening.endTime).toBe('19:00');
    expect(evening.durationMin).toBe(60);
    expect(loadSessions()).toHaveLength(2);
    expect(loadActiveSession()).toBeNull();
  });

  it('две тренировки дня: set между ними уходит в утреннюю и не задваивается', async () => {
    const today = seedTwoWorkoutsToday();
    const ts = new Date(`${today}T09:30:00`).getTime();
    const workout = [{ type: 'set_add', id: 'late-1', exerciseName: 'Жим лёжа', weight: 72.5, reps: 8, ts }];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });

    const res = await sync.syncAllWidgets();
    expect(res.setsAdded).toBe(1);
    let [morning, evening] = loadSessions();
    expect(morning.exercises[0].sets).toHaveLength(2);
    expect(morning.exercises[0].sets[1].weightKg).toBe(72.5);
    expect(morning.endTime).toBe('09:00');
    expect(evening.exercises[0].sets).toHaveLength(1);

    // Повторная доставка того же элемента (kill до ACK) второй подход не пишет.
    const replay = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });
    const res2 = await replay.sync.syncAllWidgets();
    expect(res2.setsAdded).toBe(0);
    [morning, evening] = loadSessions();
    expect(loadSessions()).toHaveLength(2);
    expect(morning.exercises[0].sets).toHaveLength(2);
    expect(evening.exercises[0].sets).toHaveLength(1);
    expect(loadActiveSession()).toBeNull();
  });

  it('поздний set нового упражнения присоединяется к тренировке дня', async () => {
    // Якорь записи — около «сейчас» (старт = текущее время, длительность 60 мин):
    // подход «забытого» упражнения не должен рождать отдельную тренировку из одного
    // сета. Тест не зависит от времени суток и перехода через полночь.
    const today = localIsoDate();
    // День плана 0 («Верх A» с «Тягой блока») выбран явно: без startDate движок
    // выбирает день по дню недели, и тест зависел бы от календаря.
    writePlanDaySelection(today, 0);
    const now = Date.now();
    const startTime = new Date(now).toTimeString().slice(0, 5);
    let s = startSession('Сегодня', 1);
    s = addExerciseToSession(s, { id: 'bench', name: 'Жим лёжа', pattern: 'chest', muscleGroup: 'chest' });
    s = logSet(s, 0, { setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, notes: '' }).session;
    expect(finishSessionWithSave({ ...s, sessionId: 'sess_day', date: today, startTime }, 'дневник', 60).saved).toBe(
      true,
    );

    const workout = [{ type: 'set_add', id: 'late-new', exerciseName: 'Тяга блока', weight: 60, reps: 10, ts: now }];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });

    const res = await sync.syncAllWidgets();
    expect(res.setsAdded).toBe(1);
    expect(res.workoutsStarted).toBe(0);
    const [day] = loadSessions();
    expect(loadSessions()).toHaveLength(1);
    expect(day.exercises.map((ex) => ex.exerciseName)).toEqual(['Жим лёжа', 'Тяга блока']);
    expect(day.exercises[1].sets).toHaveLength(1);
    // Группа из плана не теряется, интервал записи не переписывается «сейчас».
    expect(day.exercises[1].muscleGroup).toBe('back');
    expect(day.durationMin).toBe(60);
    expect(loadActiveSession()).toBeNull();
  });

  describe('pickDayJournalForSet: окно после финиша', () => {
    const DAY = '2026-05-01';
    const at = (hhmm: string) => new Date(`${DAY}T${hhmm}:00`).getTime();
    const makeSaved = (id: string, startTime: string, endTime: string, names: string[]) => {
      let s = startSession('Сегодня', 1);
      for (const name of names) s = addExerciseToSession(s, { id: name, name, pattern: '', muscleGroup: '' });
      return { ...s, sessionId: id, date: DAY, startTime, endTime };
    };

    it('упражнения нет в записи, но подход сразу после финиша — берём запись дня', () => {
      const morning = makeSaved('morning', '10:00', '11:00', ['Жим лёжа']);
      expect(pickDayJournalForSet([morning], DAY, 'Тяга блока', at('11:40'))?.sessionId).toBe('morning');
    });

    it('подход через 3 часа после финиша — уже другая тренировка', () => {
      const morning = makeSaved('morning', '10:00', '11:00', ['Жим лёжа']);
      expect(pickDayJournalForSet([morning], DAY, 'Тяга блока', at('14:05'))).toBeNull();
    });

    it('две тренировки дня: берём ближайшую по времени', () => {
      const morning = makeSaved('morning', '10:00', '11:00', ['Жим лёжа']);
      const evening = makeSaved('evening', '14:00', '15:00', ['Жим лёжа']);
      expect(pickDayJournalForSet([morning, evening], DAY, 'Жим лёжа', at('15:20'))?.sessionId).toBe('evening');
      expect(pickDayJournalForSet([morning, evening], DAY, 'Жим лёжа', at('11:10'))?.sessionId).toBe('morning');
    });

    it('вне окна без совпадения упражнения — новой записи нет', () => {
      const morning = makeSaved('morning', '10:00', '11:00', ['Жим лёжа']);
      expect(pickDayJournalForSet([morning], DAY, 'Присед', at('20:00'))).toBeNull();
    });

    it('подход раньше старта записи к ней не прилипает', () => {
      const morning = makeSaved('morning', '10:00', '11:00', ['Жим лёжа']);
      expect(pickDayJournalForSet([morning], DAY, 'Тяга блока', at('09:30'))).toBeNull();
    });

    it('импорт без интервала (00:00–00:00, 0 мин) времени не задаёт', () => {
      const imported = { ...makeSaved('imported', '00:00', '00:00', ['Жим лёжа']), durationMin: 0 };
      expect(pickDayJournalForSet([imported], DAY, 'Присед', at('01:00'))).toBeNull();
      // Своё упражнение по-прежнему находится.
      expect(pickDayJournalForSet([imported], DAY, 'Жим лёжа', at('01:00'))?.sessionId).toBe('imported');
    });

    it('время важнее упражнения: ближайшая запись без него выигрывает', () => {
      const morning = makeSaved('morning', '10:00', '11:00', ['Присед']);
      const evening = makeSaved('evening', '14:00', '15:00', ['Жим лёжа']);
      expect(pickDayJournalForSet([morning, evening], DAY, 'Жим лёжа', at('11:30'))?.sessionId).toBe('morning');
      expect(pickDayJournalForSet([morning, evening], DAY, 'Жим лёжа', at('14:30'))?.sessionId).toBe('evening');
    });

    it('граница окна: +2:00 входит, +2:00:01 — уже нет', () => {
      const morning = makeSaved('morning', '10:00', '11:00', ['Жим лёжа']);
      expect(pickDayJournalForSet([morning], DAY, 'Тяга блока', at('13:00'))?.sessionId).toBe('morning');
      expect(pickDayJournalForSet([morning], DAY, 'Тяга блока', at('13:00') + 1000)).toBeNull();
    });

    it('дописанный подход не сдвигает окно: якорь — конец тренировки', () => {
      // Подход, дописанный в 20:30, оставляет endTime 19:00; подход в 23:30 — уже новая
      // тренировка, а не продолжение той же записи по цепочке.
      const evening = makeSaved('evening', '18:00', '19:00', ['Жим лёжа']);
      evening.exercises[0].sets = [
        {
          setNumber: 1,
          weightKg: 80,
          reps: 8,
          rpe: 8,
          rir: 2,
          isPR: false,
          notes: '',
          sourceTs: at('20:30'),
        },
      ];
      expect(pickDayJournalForSet([evening], DAY, 'Жим лёжа', at('20:00'))?.sessionId).toBe('evening');
      expect(pickDayJournalForSet([evening], DAY, 'Жим лёжа', at('23:30'))).toBeNull();
    });

    it('время записи неизвестно — прежнее правило по упражнению', () => {
      const odd = makeSaved('odd', '', '', ['Жим лёжа']);
      expect(pickDayJournalForSet([odd], DAY, 'Жим лёжа', at('11:10'))?.sessionId).toBe('odd');
      expect(pickDayJournalForSet([odd], DAY, 'Тяга блока', at('11:10'))).toBeNull();
    });

    it('нет endTime — якорь по старту записи', () => {
      const odd = makeSaved('odd', '10:00', '', ['Жим лёжа']);
      // 11:30 — в окне после старта, 12:30 — уже нет.
      expect(pickDayJournalForSet([odd], DAY, 'Тяга блока', at('11:30'))?.sessionId).toBe('odd');
      expect(pickDayJournalForSet([odd], DAY, 'Тяга блока', at('12:30'))).toBeNull();
    });
  });

  it('workout_start с чужой живой сессией: архивирует её и начинает сегодняшнюю', async () => {
    const yesterday = addDaysIso(localIsoDate(), -1);
    let prev = startSession('Вчера', 1);
    prev = addExerciseToSession(prev, { id: 'bench', name: 'Жим лёжа', pattern: 'chest', muscleGroup: 'chest' });
    prev = logSet(prev, 0, { setNumber: 1, weightKg: 75, reps: 10, rpe: 8, rir: 2, notes: '' }).session;
    prev = { ...prev, sessionId: 'sess_prev', date: yesterday, startTime: '18:00' };
    expect(saveActiveSession(prev, 1, { allowEmpty: true })).toBe(true);
    // Сессия не трогалась больше суток — виджет показывает «Начать», а не «● Идёт».
    const raw = JSON.parse(localStorage.getItem('he_workout_active_v1') || '{}');
    localStorage.setItem('he_workout_active_v1', JSON.stringify({ ...raw, savedAt: Date.now() - 26 * 60 * 60_000 }));
    expect(loadSessions()).toHaveLength(0);

    const workout = [{ type: 'workout_start', id: 'start-1', ts: Date.now() }];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });

    const res = await sync.syncAllWidgets();
    expect(res.workoutsStarted).toBe(1);
    expect(res.workoutsFinished).toBe(1);
    // Вчерашняя с подходом — в дневнике, живая копия — сегодняшняя, не она же.
    expect(loadSessions()).toHaveLength(1);
    expect(loadSessions()[0].sessionId).toBe('sess_prev');
    expect(loadSessions()[0].exercises[0].sets).toHaveLength(1);
    const live = loadActiveSession();
    expect(live).not.toBeNull();
    expect(live?.sessionId).not.toBe('sess_prev');
    expect(live?.date).toBe(localIsoDate());
  });

  it('workout_start: если архив не записался (квота), чужая сессия не теряется', async () => {
    const yesterday = addDaysIso(localIsoDate(), -1);
    let prev = startSession('Вчера', 1);
    prev = addExerciseToSession(prev, { id: 'bench', name: 'Жим лёжа', pattern: 'chest', muscleGroup: 'chest' });
    prev = logSet(prev, 0, { setNumber: 1, weightKg: 75, reps: 10, rpe: 8, rir: 2, notes: '' }).session;
    prev = { ...prev, sessionId: 'sess_prev2', date: yesterday, startTime: '18:00' };
    saveActiveSession(prev, 1, { allowEmpty: true });
    const raw = JSON.parse(localStorage.getItem('he_workout_active_v1') || '{}');
    localStorage.setItem('he_workout_active_v1', JSON.stringify({ ...raw, savedAt: Date.now() - 26 * 60 * 60_000 }));

    const workout = [{ type: 'workout_start', id: 'start-2', ts: Date.now() }];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });
    const realSetItem = localStorage.setItem.bind(localStorage);
    const quota = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_workout_log_v2') throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    const notices: string[] = [];
    const onNotice = (ev: Event) => notices.push(String((ev as CustomEvent).detail?.text || ''));
    window.addEventListener('he-widget-notice', onNotice);
    const res = await sync.syncAllWidgets().finally(() => {
      quota.mockRestore();
      window.removeEventListener('he-widget-notice', onNotice);
    });

    expect(res.workoutsStarted).toBe(0);
    expect(res.workoutsFinished).toBe(0);
    expect(loadSessions()).toHaveLength(0);
    expect(loadActiveSession()?.sessionId).toBe('sess_prev2');
    // Пользователь видит причину, а не молчащий тап.
    expect(notices.join(' ')).toContain('не удалось сохранить');
  });

  it('workout_start: архив удался, а новая сессия не записалась — данные не теряются', async () => {
    const yesterday = addDaysIso(localIsoDate(), -1);
    let prev = startSession('Вчера', 1);
    prev = addExerciseToSession(prev, { id: 'bench', name: 'Жим лёжа', pattern: 'chest', muscleGroup: 'chest' });
    prev = logSet(prev, 0, { setNumber: 1, weightKg: 75, reps: 10, rpe: 8, rir: 2, notes: '' }).session;
    prev = { ...prev, sessionId: 'sess_prev3', date: yesterday, startTime: '18:00' };
    saveActiveSession(prev, 1, { allowEmpty: true });
    const raw = JSON.parse(localStorage.getItem('he_workout_active_v1') || '{}');
    localStorage.setItem('he_workout_active_v1', JSON.stringify({ ...raw, savedAt: Date.now() - 26 * 60 * 60_000 }));

    const workout = [{ type: 'workout_start', id: 'start-3', ts: Date.now() }];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });
    const realSetItem = localStorage.setItem.bind(localStorage);
    // Журнал пишется, живой ключ — нет (квота ровно на него).
    const quota = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_workout_active_v1') throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    const notices: string[] = [];
    const onNotice = (ev: Event) => notices.push(String((ev as CustomEvent).detail?.text || ''));
    window.addEventListener('he-widget-notice', onNotice);
    const res = await sync.syncAllWidgets().finally(() => {
      quota.mockRestore();
      window.removeEventListener('he-widget-notice', onNotice);
    });

    // Вчерашняя запись сохранена в дневнике, новой живой сессии нет (старт не соврал).
    expect(res.workoutsFinished).toBe(1);
    expect(res.workoutsStarted).toBe(0);
    expect(loadSessions().map((s) => s.sessionId)).toContain('sess_prev3');
    expect(loadActiveSession()).toBeNull();
    // Тап не исчезает молча: причина видна в приложении.
    expect(notices.join(' ')).toContain('новую начать не удалось');
  });

  it('workout_start: sessionId новой сессии не совпадает с уже записанной', async () => {
    const yesterday = addDaysIso(localIsoDate(), -1);
    const now = Date.now();
    // В журнале уже есть запись с id, который `startSession` сгенерирует в этот же тик.
    let clash = startSession('Вчера', 1);
    clash = addExerciseToSession(clash, { id: 'row', name: 'Тяга штанги', pattern: 'pull', muscleGroup: 'back' });
    clash = logSet(clash, 0, { setNumber: 1, weightKg: 60, reps: 10, rpe: 8, rir: 2, notes: '' }).session;
    const clashId = `sess_${now}`;
    saveSessions([{ ...clash, sessionId: clashId, date: yesterday, startTime: '18:00' }]);

    let prev = startSession('Вчера', 1);
    prev = addExerciseToSession(prev, { id: 'bench', name: 'Жим лёжа', pattern: 'chest', muscleGroup: 'chest' });
    prev = logSet(prev, 0, { setNumber: 1, weightKg: 75, reps: 10, rpe: 8, rir: 2, notes: '' }).session;
    prev = { ...prev, sessionId: 'sess_prev4', date: yesterday, startTime: '18:00' };
    saveActiveSession(prev, 1, { allowEmpty: true });
    const raw = JSON.parse(localStorage.getItem('he_workout_active_v1') || '{}');
    localStorage.setItem('he_workout_active_v1', JSON.stringify({ ...raw, savedAt: Date.now() - 26 * 60 * 60_000 }));

    const workout = [{ type: 'workout_start', id: 'start-4', ts: now }];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    const res = await sync.syncAllWidgets().finally(() => clock.mockRestore());

    expect(res.workoutsStarted).toBe(1);
    const live = loadActiveSession();
    expect(live).not.toBeNull();
    expect(live?.sessionId).not.toBe(clashId);
    expect(live?.sessionId.startsWith(`sess_${now}_`)).toBe(true);
    // Обе записи дня на месте: старая в дневнике, новая — живая.
    expect(loadSessions().map((s) => s.sessionId)).toContain(clashId);
  });

  it('дописывание в запись с durationMin 0 сохраняет её интервал', async () => {
    const today = localIsoDate();
    let legacy = startSession('Сегодня', 1);
    legacy = addExerciseToSession(legacy, { id: 'bench', name: 'Жим лёжа', pattern: 'chest', muscleGroup: 'chest' });
    legacy = logSet(legacy, 0, { setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, notes: '' }).session;
    // Импорт/старый формат: интервал есть, длительность не записана.
    const record = {
      ...legacy,
      sessionId: 'sess_legacy',
      date: today,
      startTime: '10:00',
      endTime: '11:00',
      durationMin: 0,
    };
    saveSessions([record]);

    const workout = [
      {
        type: 'set_add',
        id: 'late-legacy',
        exerciseName: 'Жим лёжа',
        weight: 82.5,
        reps: 8,
        ts: new Date(`${today}T10:30:00`).getTime(),
      },
    ];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });

    const res = await sync.syncAllWidgets();
    expect(res.setsAdded).toBe(1);
    const [saved] = loadSessions();
    expect(saved.exercises[0].sets).toHaveLength(2);
    expect(saved.durationMin).toBe(60);
    expect(saved.endTime).toBe('11:00');
  });

  it('workout_start из очереди прошлого дня стартует сегодня, а не вчера', async () => {
    const yesterday = addDaysIso(localIsoDate(), -1);
    const ts = new Date(`${yesterday}T18:00:00`).getTime();
    const workout = [{ type: 'workout_start', id: 'start-stale', ts }];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });

    const res = await sync.syncAllWidgets();
    expect(res.workoutsStarted).toBe(1);
    const live = loadActiveSession();
    expect(live).not.toBeNull();
    // Метка вчерашняя — дата старта «сегодня», иначе тренировка уехала бы в прошлый день.
    expect(live?.date).toBe(localIsoDate());
  });

  it('retro без id: та же метка ts не задваивает подход (старая сборка)', async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yIso = localIsoDate(yesterday);
    const ts = yesterday.getTime() + 60_000;
    let retro = startSession('Вчера', 1);
    retro = addExerciseToSession(retro, { id: 'bench', name: 'Жим лёжа', pattern: 'chest', muscleGroup: 'chest' });
    retro = logSet(retro, 0, { setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, sourceTs: ts, notes: '' }).session;
    retro.date = yIso;
    saveSessions([retro]);
    expect(loadSessions()[0].exercises[0].sets[0].sourceTs).toBe(ts);

    const workout = [{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 80, reps: 8, ts }];
    const { sync } = await nativeModules({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async () => ({ items: JSON.stringify(workout), count: workout.length }),
      ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
    });

    const res = await sync.syncAllWidgets();
    expect(res.setsAdded).toBe(0);
    expect(loadSessions()[0].exercises[0].sets).toHaveLength(1);
  });
});
