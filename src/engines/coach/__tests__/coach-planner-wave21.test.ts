/**
 * coach-planner-wave21.test.ts — волна 21: длительность задачи (тайм-блокинг).
 *
 * Что проверяем:
 *  • константы 5..720 (шаг 5) и нормализацию: только конечные целые 5..720;
 *  • durationMin хранится только при валидном времени (HH:MM);
 *  • addCoachTask / parseCoachPlanner / serializeCoachPlanner: сохранение и отбрасывание;
 *  • updateCoachTask: установка, снятие (null/0/невалидное), сохранение при смене времени,
 *    снятие при очистке времени, совместная установка времени и длительности;
 *  • повторы и копии: completeCoachTask (spawn), skipCoachRepeat, duplicateCoachTask,
 *    restoreCoachTask сохраняют длительность; правка длительности ребёнка — «тронутая» задача;
 *  • updateCoachTaskWithScope: series применяет durationMin ко всем вхождениям,
 *    occurrence — только к выбранному;
 *  • sortCoachTasks не зависит от длительности.
 */
import { describe, expect, it } from 'vitest';
import {
  COACH_TASK_DURATION_MAX,
  COACH_TASK_DURATION_MIN,
  COACH_TASK_DURATION_STEP,
  addCoachTask,
  coachTaskDuration,
  completeCoachTask,
  duplicateCoachTask,
  emptyCoachPlanner,
  normalizeCoachTaskDuration,
  parseCoachPlanner,
  removeCoachTask,
  restoreCoachTask,
  serializeCoachPlanner,
  skipCoachRepeat,
  sortCoachTasks,
  updateCoachTask,
  updateCoachTaskWithScope,
  type CoachPlannerStore,
  type CoachTask,
} from '../coach-planner.engine';

const NOW = '2026-11-04T10:00:00.000Z';
const LATER = '2026-11-04T11:00:00.000Z';
const TODAY = '2026-11-04';

const baseTask = (over: Partial<CoachTask> = {}): CoachTask => ({
  id: 'x',
  title: 'Задача',
  date: TODAY,
  time: null,
  athleteId: null,
  done: false,
  note: '',
  createdAt: NOW,
  updatedAt: NOW,
  ...over,
});

const BAD_DURATIONS: readonly number[] = [
  0,
  4,
  -5,
  721,
  1000,
  12.5,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
];

/** Серия из трёх вхождений с тайм-блоком: t1 (4.11) → t2 (5.11) → t3 (6.11). */
function seedTimedSeries(): { store: CoachPlannerStore; t2Id: string; t3Id: string } {
  let s = addCoachTask(
    emptyCoachPlanner(),
    { title: 'Кардио', date: TODAY, time: '18:00', durationMin: 45, repeat: 'daily' },
    { id: 't1', now: NOW },
  ).store;
  s = completeCoachTask(s, 't1', { now: NOW, today: TODAY });
  const t2 = s.items.find((t) => t.spawnedFrom === 't1');
  if (!t2) throw new Error('t2 not spawned');
  s = completeCoachTask(s, t2.id, { now: NOW, today: TODAY });
  const t3 = s.items.find((t) => t.spawnedFrom === t2.id);
  if (!t3) throw new Error('t3 not spawned');
  return { store: s, t2Id: t2.id, t3Id: t3.id };
}

describe('длительность тайм-блока: константы и нормализация', () => {
  it('границы 5..720 минут и шаг 5', () => {
    expect(COACH_TASK_DURATION_MIN).toBe(5);
    expect(COACH_TASK_DURATION_MAX).toBe(720);
    expect(COACH_TASK_DURATION_STEP).toBe(5);
  });

  it('normalizeCoachTaskDuration: только конечные целые 5..720', () => {
    for (const ok of [5, 30, 45, 90, 720]) expect(normalizeCoachTaskDuration(ok)).toBe(ok);
    for (const bad of [...BAD_DURATIONS, '30', '45.0', null, undefined, true, {}, [], [30]] as unknown[]) {
      expect(normalizeCoachTaskDuration(bad), String(bad)).toBeUndefined();
    }
  });

  it('coachTaskDuration: без валидного времени длительность не применяется', () => {
    expect(coachTaskDuration(baseTask({ time: '18:00', durationMin: 45 }))).toBe(45);
    expect(coachTaskDuration(baseTask({ time: null, durationMin: 45 }))).toBeUndefined();
    expect(coachTaskDuration(baseTask({ time: '25:00', durationMin: 45 }))).toBeUndefined();
    expect(coachTaskDuration(baseTask({ time: '9:00', durationMin: 45 }))).toBeUndefined();
    expect(coachTaskDuration(baseTask({ time: '18:00', durationMin: 721 }))).toBeUndefined();
  });
});

describe('addCoachTask: durationMin', () => {
  it('валидная длительность со временем сохраняется (включая границы)', () => {
    const task = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Созвон', date: TODAY, time: '18:00', durationMin: 45 },
      { id: 't', now: NOW },
    ).task!;
    expect(task).toMatchObject({ time: '18:00', durationMin: 45 });

    for (const edge of [5, 720]) {
      const r = addCoachTask(
        emptyCoachPlanner(),
        { title: 'Граница', date: TODAY, time: '09:00', durationMin: edge },
        { id: `e${edge}`, now: NOW },
      );
      expect(r.task?.durationMin, String(edge)).toBe(edge);
    }
  });

  it('без времени или с невалидным временем durationMin не хранится', () => {
    const noTime = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Без времени', date: TODAY, durationMin: 45 },
      { id: 'a', now: NOW },
    ).task!;
    expect(noTime.time).toBeNull();
    expect(noTime.durationMin).toBeUndefined();
    expect('durationMin' in noTime).toBe(false);

    const badTime = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Битое время', date: TODAY, time: '24:00', durationMin: 45 },
      { id: 'b', now: NOW },
    ).task!;
    expect(badTime.time).toBeNull();
    expect('durationMin' in badTime).toBe(false);
  });

  it('невалидная длительность отбрасывается, задача создаётся', () => {
    for (const bad of BAD_DURATIONS) {
      const r = addCoachTask(
        emptyCoachPlanner(),
        { title: 'X', date: TODAY, time: '09:00', durationMin: bad },
        { id: 'x', now: NOW },
      );
      expect(r.error, String(bad)).toBeNull();
      expect(r.task?.time, String(bad)).toBe('09:00');
      expect(r.task && 'durationMin' in r.task, String(bad)).toBe(false);
    }
  });

  it('старые задачи без поля не меняются: durationMin отсутствует и не сериализуется', () => {
    const task = addCoachTask(
      emptyCoachPlanner(),
      { title: 'X', date: TODAY, time: '09:00' },
      { id: 'x', now: NOW },
    ).task!;
    expect('durationMin' in task).toBe(false);
    expect(JSON.stringify(task)).not.toContain('durationMin');
  });
});

describe('parseCoachPlanner / serializeCoachPlanner: durationMin', () => {
  it('round-trip сохраняет валидную длительность, задача без неё остаётся без поля', () => {
    let s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Созвон', date: TODAY, time: '18:00', durationMin: 45 },
      { id: 't1', now: NOW },
    ).store;
    s = addCoachTask(s, { title: 'Без времени', date: TODAY }, { id: 't2', now: NOW }).store;

    const parsed = parseCoachPlanner(serializeCoachPlanner(s));
    expect(parsed.items.find((t) => t.id === 't1')).toMatchObject({ time: '18:00', durationMin: 45 });
    expect(parsed.items.find((t) => t.id === 't2')?.durationMin).toBeUndefined();
    expect('durationMin' in parsed.items.find((t) => t.id === 't2')!).toBe(false);
  });

  it('сырой JSON: битые значения и длительность без валидного времени отбрасываются', () => {
    const raw = JSON.stringify({
      version: 1,
      items: [
        { id: 'ok', title: 'Ок', date: TODAY, time: '09:00', durationMin: 60 },
        { id: 'min', title: 'Мин', date: TODAY, time: '09:00', durationMin: 5 },
        { id: 'max', title: 'Макс', date: TODAY, time: '09:00', durationMin: 720 },
        { id: 'low', title: 'Мало', date: TODAY, time: '09:00', durationMin: 4 },
        { id: 'high', title: 'Много', date: TODAY, time: '09:00', durationMin: 721 },
        { id: 'frac', title: 'Дробь', date: TODAY, time: '09:00', durationMin: 30.5 },
        { id: 'str', title: 'Строка', date: TODAY, time: '09:00', durationMin: '60' },
        { id: 'null', title: 'Ноль', date: TODAY, time: '09:00', durationMin: null },
        { id: 'noTime', title: 'Без времени', date: TODAY, durationMin: 30 },
        { id: 'badTime', title: 'Битое время', date: TODAY, time: '9:00', durationMin: 30 },
      ],
    });
    const parsed = parseCoachPlanner(raw);
    const byId = (id: string): CoachTask => parsed.items.find((t) => t.id === id)!;

    expect(byId('ok').durationMin).toBe(60);
    expect(byId('min').durationMin).toBe(5);
    expect(byId('max').durationMin).toBe(720);

    for (const id of ['low', 'high', 'frac', 'str', 'null', 'noTime', 'badTime']) {
      expect(byId(id).durationMin, id).toBeUndefined();
      expect('durationMin' in byId(id), id).toBe(false);
    }
    expect(byId('badTime').time).toBeNull();
  });
});

describe('updateCoachTask: durationMin', () => {
  const seed = (): CoachPlannerStore =>
    addCoachTask(
      emptyCoachPlanner(),
      { title: 'Созвон', date: TODAY, time: '18:00', durationMin: 45 },
      { id: 't', now: NOW },
    ).store;

  it('устанавливает новую длительность, время не трогает', () => {
    const next = updateCoachTask(seed(), 't', { durationMin: 30 }, { now: LATER });
    expect(next.items[0]).toMatchObject({ time: '18:00', durationMin: 30, updatedAt: LATER });
  });

  it('null снимает поле, время задачи остаётся', () => {
    const next = updateCoachTask(seed(), 't', { durationMin: null }, { now: LATER });
    expect(next.items[0].durationMin).toBeUndefined();
    expect('durationMin' in next.items[0]).toBe(false);
    expect(next.items[0].time).toBe('18:00');
  });

  it('0 и невалидные значения снимают поле (задача остаётся валидной)', () => {
    for (const bad of BAD_DURATIONS) {
      const next = updateCoachTask(seed(), 't', { durationMin: bad }, { now: LATER });
      expect(next.items, String(bad)).toHaveLength(1);
      expect(next.items[0].durationMin, String(bad)).toBeUndefined();
      expect('durationMin' in next.items[0], String(bad)).toBe(false);
      expect(next.items[0].time, String(bad)).toBe('18:00');
    }
  });

  it('граничные значения 5 и 720 принимаются', () => {
    for (const edge of [5, 720]) {
      const next = updateCoachTask(seed(), 't', { durationMin: edge }, { now: LATER });
      expect(next.items[0].durationMin, String(edge)).toBe(edge);
    }
  });

  it('смена времени на другое валидное сохраняет длительность', () => {
    const moved = updateCoachTask(seed(), 't', { time: '07:30' }, { now: LATER });
    expect(moved.items[0]).toMatchObject({ time: '07:30', durationMin: 45 });

    const both = updateCoachTask(moved, 't', { time: '23:59', durationMin: 15 }, { now: LATER });
    expect(both.items[0]).toMatchObject({ time: '23:59', durationMin: 15 });
  });

  it('очистка/невалидное время без durationMin в патче снимает длительность', () => {
    for (const patch of [{ time: null }, { time: '' }, { time: '25:00' }]) {
      const next = updateCoachTask(seed(), 't', patch, { now: LATER });
      expect(next.items[0].time, JSON.stringify(patch)).toBeNull();
      expect(next.items[0].durationMin, JSON.stringify(patch)).toBeUndefined();
      expect('durationMin' in next.items[0], JSON.stringify(patch)).toBe(false);
    }
  });

  it('явный durationMin без валидного времени не сохраняется', () => {
    const next = updateCoachTask(seed(), 't', { time: null, durationMin: 60 }, { now: LATER });
    expect(next.items[0].time).toBeNull();
    expect(next.items[0].durationMin).toBeUndefined();
    expect('durationMin' in next.items[0]).toBe(false);
  });

  it('установка времени и длительности одной правкой применяет оба поля', () => {
    const noTime = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Без времени', date: TODAY },
      { id: 'n', now: NOW },
    ).store;
    const next = updateCoachTask(noTime, 'n', { time: '10:00', durationMin: 90 }, { now: LATER });
    expect(next.items[0]).toMatchObject({ time: '10:00', durationMin: 90 });
  });

  it('правка других полей и перенос даты не трогают длительность', () => {
    const renamed = updateCoachTask(seed(), 't', { title: 'Созвон с тренером', note: 'зум' }, { now: LATER });
    expect(renamed.items[0]).toMatchObject({
      title: 'Созвон с тренером',
      note: 'зум',
      time: '18:00',
      durationMin: 45,
    });

    const moved = updateCoachTask(seed(), 't', { date: '2026-11-05' }, { now: LATER });
    expect(moved.items[0]).toMatchObject({ date: '2026-11-05', time: '18:00', durationMin: 45 });
  });
});

describe('повторы и копии сохраняют durationMin', () => {
  it('completeCoachTask: новое вхождение копирует длительность родителя', () => {
    const s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: TODAY, time: '18:00', durationMin: 45, repeat: 'daily' },
      { id: 'p', now: NOW },
    ).store;
    const done = completeCoachTask(s, 'p', { now: NOW, today: TODAY });
    const child = done.items.find((t) => t.spawnedFrom === 'p')!;
    expect(child).toMatchObject({ date: '2026-11-05', time: '18:00', durationMin: 45 });
    expect(done.items.find((t) => t.id === 'p')).toMatchObject({ time: '18:00', durationMin: 45 });
  });

  it('skipCoachRepeat сохраняет длительность', () => {
    const s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: TODAY, time: '18:00', durationMin: 45, repeat: 'daily' },
      { id: 'p', now: NOW },
    ).store;
    const skipped = skipCoachRepeat(s, 'p', { now: NOW, today: TODAY });
    expect(skipped.items[0]).toMatchObject({ date: '2026-11-05', time: '18:00', durationMin: 45 });
  });

  it('duplicateCoachTask копирует длительность', () => {
    const s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: TODAY, time: '18:00', durationMin: 45 },
      { id: 'p', now: NOW },
    ).store;
    const next = duplicateCoachTask(s, 'p', { id: 'copy', now: NOW });
    expect(next.items.find((t) => t.id === 'copy')).toMatchObject({
      time: '18:00',
      durationMin: 45,
      done: false,
    });
  });

  it('restoreCoachTask возвращает длительность', () => {
    const s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: TODAY, time: '18:00', durationMin: 45 },
      { id: 'p', now: NOW },
    ).store;
    const task = s.items[0];
    const removed = removeCoachTask(s, task.id);
    const back = restoreCoachTask(removed, task);
    expect(back.items.find((t) => t.id === task.id)).toMatchObject({ time: '18:00', durationMin: 45 });
  });

  it('restoreCoachTask: сырой объект с durationMin без времени теряет длительность', () => {
    const raw = { ...baseTask({ id: 'raw', title: 'Сырая', date: TODAY, time: null }), durationMin: 45 } as CoachTask;
    const next = restoreCoachTask(emptyCoachPlanner(), raw);
    expect(next.items).toHaveLength(1);
    expect(next.items[0].time).toBeNull();
    expect(next.items[0].durationMin).toBeUndefined();
    expect('durationMin' in next.items[0]).toBe(false);
  });

  it('restoreCoachTask: невалидная длительность (999, дробная, строка) отбрасывается', () => {
    for (const bad of [999, 721, 0, 4, 12.5, '60', Number.NaN] as unknown[]) {
      const raw = {
        ...baseTask({ id: 'raw', title: 'Сырая', date: TODAY, time: '18:00' }),
        durationMin: bad,
      } as CoachTask;
      const next = restoreCoachTask(emptyCoachPlanner(), raw);
      expect(next.items, String(bad)).toHaveLength(1);
      expect(next.items[0].time, String(bad)).toBe('18:00');
      expect(next.items[0].durationMin, String(bad)).toBeUndefined();
      expect('durationMin' in next.items[0], String(bad)).toBe(false);
    }
  });

  it('restoreCoachTask: валидные время и длительность сохраняются, невалидное время нормализуется в null', () => {
    const raw = baseTask({ id: 'raw', title: 'Сырая', date: TODAY, time: '18:00', durationMin: 45 });
    const next = restoreCoachTask(emptyCoachPlanner(), raw);
    expect(next.items[0]).toMatchObject({ time: '18:00', durationMin: 45 });

    const badTime = {
      ...baseTask({ id: 'raw2', title: 'Сырая', date: TODAY, time: '25:00' }),
      durationMin: 45,
    } as CoachTask;
    const normalized = restoreCoachTask(emptyCoachPlanner(), badTime);
    expect(normalized.items[0].time).toBeNull();
    expect(normalized.items[0].durationMin).toBeUndefined();
    expect('durationMin' in normalized.items[0]).toBe(false);
  });

  it('чистка нетронутого вхождения: та же длительность считается нетронутой', () => {
    let s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: '2026-12-19', time: '18:00', durationMin: 45, repeat: 'daily' },
      { id: 'p', now: NOW },
    ).store;
    s = completeCoachTask(s, 'p', { now: NOW, today: '2026-12-19' });
    const child = s.items.find((t) => t.spawnedFrom === 'p')!;
    expect(child).toMatchObject({ date: '2026-12-20', durationMin: 45 });

    // Снятие галочки на следующий день убирает нетронутого ребёнка.
    s = completeCoachTask(s, 'p', { now: NOW, today: '2026-12-20' });
    expect(s.items.map((t) => t.id)).toEqual(['p']);
  });

  it('изменённая длительность ребёнка защищает его от чистки', () => {
    let s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: '2026-12-19', time: '18:00', durationMin: 45, repeat: 'daily' },
      { id: 'p', now: NOW },
    ).store;
    s = completeCoachTask(s, 'p', { now: NOW, today: '2026-12-19' });
    const child = s.items.find((t) => t.spawnedFrom === 'p')!;
    s = updateCoachTask(s, child.id, { durationMin: 60 }, { now: NOW });
    s = completeCoachTask(s, 'p', { now: NOW, today: '2026-12-20' });
    expect(s.items).toHaveLength(2);
    expect(s.items.find((t) => t.id === child.id)).toMatchObject({ date: '2026-12-20', durationMin: 60 });
    expect(s.items.find((t) => t.id === 'p')?.done).toBe(false);
  });
});

describe('updateCoachTaskWithScope: durationMin как общее поле серии', () => {
  it('series применяет установку и снятие длительности ко всем вхождениям, даты/галочки/порядок — свои', () => {
    const { store, t2Id, t3Id } = seedTimedSeries();
    let seeded = updateCoachTask(store, 't1', { order: 2 }, { now: NOW });
    seeded = updateCoachTask(seeded, t2Id, { order: 0 }, { now: NOW });
    seeded = updateCoachTask(seeded, t3Id, { order: 1 }, { now: NOW });

    const next = updateCoachTaskWithScope(seeded, t2Id, { durationMin: 30 }, 'series', { now: LATER });
    for (const id of ['t1', t2Id, t3Id]) {
      expect(
        next.items.find((x) => x.id === id),
        id,
      ).toMatchObject({ time: '18:00', durationMin: 30 });
    }
    expect(next.items.find((t) => t.id === 't1')).toMatchObject({ date: TODAY, done: true, order: 2 });
    expect(next.items.find((t) => t.id === t2Id)).toMatchObject({ date: '2026-11-05', done: true, order: 0 });
    expect(next.items.find((t) => t.id === t3Id)).toMatchObject({ date: '2026-11-06', done: false, order: 1 });

    const cleared = updateCoachTaskWithScope(next, t2Id, { durationMin: null }, 'series', { now: LATER });
    for (const id of ['t1', t2Id, t3Id]) {
      const t = cleared.items.find((x) => x.id === id)!;
      expect(t.time, id).toBe('18:00');
      expect(t.durationMin, id).toBeUndefined();
      expect('durationMin' in t, id).toBe(false);
    }
  });

  it('series меняет время и длительность вместе; снятие времени снимает длительность у всех', () => {
    const { store, t2Id, t3Id } = seedTimedSeries();
    const moved = updateCoachTaskWithScope(store, t3Id, { time: '07:00', durationMin: 60 }, 'series', {
      now: LATER,
    });
    for (const id of ['t1', t2Id, t3Id]) {
      expect(
        moved.items.find((x) => x.id === id),
        id,
      ).toMatchObject({ time: '07:00', durationMin: 60 });
    }

    const untimed = updateCoachTaskWithScope(moved, 't1', { time: null }, 'series', { now: LATER });
    for (const id of ['t1', t2Id, t3Id]) {
      const t = untimed.items.find((x) => x.id === id)!;
      expect(t.time, id).toBeNull();
      expect(t.durationMin, id).toBeUndefined();
    }
  });

  it('occurrence меняет длительность только у выбранного вхождения', () => {
    const { store, t2Id, t3Id } = seedTimedSeries();
    const next = updateCoachTaskWithScope(store, t2Id, { durationMin: 90 }, 'occurrence', { now: LATER });
    expect(next.items.find((t) => t.id === t2Id)).toMatchObject({ time: '18:00', durationMin: 90 });
    expect(next.items.find((t) => t.id === 't1')).toMatchObject({ time: '18:00', durationMin: 45 });
    expect(next.items.find((t) => t.id === t3Id)).toMatchObject({ time: '18:00', durationMin: 45 });
    expect(next.items.find((t) => t.id === t2Id)?.spawnedFrom).toBeUndefined();
  });

  it('occurrence со снятием времени снимает длительность только у выбранного', () => {
    const { store, t2Id, t3Id } = seedTimedSeries();
    const next = updateCoachTaskWithScope(store, t2Id, { time: null }, 'occurrence', { now: LATER });
    const edited = next.items.find((t) => t.id === t2Id)!;
    expect(edited.time).toBeNull();
    expect(edited.durationMin).toBeUndefined();
    expect(next.items.find((t) => t.id === 't1')).toMatchObject({ time: '18:00', durationMin: 45 });
    expect(next.items.find((t) => t.id === t3Id)).toMatchObject({ time: '18:00', durationMin: 45 });
  });
});

describe('sortCoachTasks: длительность не меняет порядок', () => {
  it('сортировка по времени/приоритету/заголовку игнорирует durationMin', () => {
    const items: CoachTask[] = [
      baseTask({ id: 'late', title: 'Поздно', date: TODAY, time: '10:00', durationMin: 120 }),
      baseTask({ id: 'early-low', title: 'Рано', date: TODAY, time: '09:00', durationMin: 5 }),
      baseTask({
        id: 'early-high',
        title: 'Рано важно',
        date: TODAY,
        time: '09:00',
        durationMin: 60,
        priority: 'high',
      }),
      baseTask({ id: 'allday', title: 'Весь день', date: TODAY, durationMin: 90 }),
    ];
    expect(sortCoachTasks(items).map((t) => t.id)).toEqual(['early-high', 'early-low', 'late', 'allday']);
  });
});
