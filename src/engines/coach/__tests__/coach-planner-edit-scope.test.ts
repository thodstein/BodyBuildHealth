/**
 * coach-planner-edit-scope.test.ts — правка повторяющейся задачи с областью:
 * «только это вхождение» (повтор снимается, spawnedFrom отцепляется, соседи
 * не меняются) и «вся серия» (связанные вхождения по spawnedFrom обновляются,
 * а дата/галочка/порядок остаются у каждого свои).
 */
import { describe, expect, it } from 'vitest';
import {
  addCoachTask,
  coachTaskRepeat,
  coachTaskSeriesIds,
  coachTaskTags,
  completeCoachTask,
  emptyCoachPlanner,
  parseCoachPlanner,
  updateCoachTaskWithScope,
  type CoachPlannerStore,
} from '../coach-planner.engine';

const NOW = '2026-11-04T10:00:00.000Z';
const LATER = '2026-11-04T11:00:00.000Z';
const TODAY = '2026-11-04';

/** Серия из трёх вхождений: t1 (4.11) → t2 (5.11) → t3 (6.11). */
function seedSeries(): { store: CoachPlannerStore; t2Id: string; t3Id: string } {
  let s = addCoachTask(
    emptyCoachPlanner(),
    { title: 'Кардио', date: TODAY, repeat: 'daily', note: 'старая заметка' },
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

describe('coachTaskSeriesIds', () => {
  it('находит все связанные вхождения серии из любого узла и не цепляет чужие', () => {
    const { store, t2Id, t3Id } = seedSeries();
    const withExtra = addCoachTask(store, { title: 'Отдельная', date: TODAY }, { id: 'x', now: NOW }).store;
    expect(coachTaskSeriesIds(withExtra, 't1').sort()).toEqual(['t1', t2Id, t3Id].sort());
    expect(coachTaskSeriesIds(withExtra, t2Id).sort()).toEqual(['t1', t2Id, t3Id].sort());
    expect(coachTaskSeriesIds(withExtra, t3Id).sort()).toEqual(['t1', t2Id, t3Id].sort());
    expect(coachTaskSeriesIds(withExtra, 'x')).toEqual(['x']);
    expect(coachTaskSeriesIds(withExtra, 'нет-такой')).toEqual([]);
  });

  it('отцепленное вхождение (repeat none) больше не часть серии', () => {
    const { store, t2Id } = seedSeries();
    const next = updateCoachTaskWithScope(store, t2Id, { title: 'Лёгкое кардио' }, 'occurrence', { now: LATER });
    expect(coachTaskSeriesIds(next, 't1')).toEqual(['t1']);
  });

  it('нормализация: repeat:none не сохраняет spawnedFrom (detach-инвариант)', () => {
    const raw = JSON.stringify({
      version: 1,
      items: [{ id: 'x', title: 'Отцепленная', date: TODAY, repeat: 'none', spawnedFrom: 't1' }],
    });
    const parsed = parseCoachPlanner(raw);
    const task = parsed.items.find((t) => t.id === 'x')!;
    expect(task.repeat).toBe('none');
    expect(task.spawnedFrom).toBeUndefined();
    expect(coachTaskSeriesIds(parsed, 'x')).toEqual(['x']);
  });

  it('правка серии из t3 не включает и не перезаписывает отцепленный t2', () => {
    const { store, t2Id, t3Id } = seedSeries();
    const afterDetach = updateCoachTaskWithScope(store, t2Id, { title: 'Лёгкое кардио' }, 'occurrence', { now: LATER });
    expect(coachTaskSeriesIds(afterDetach, t3Id)).toEqual([t3Id]);
    const series = updateCoachTaskWithScope(afterDetach, t3Id, { title: 'Серия', note: 'общее' }, 'series', {
      now: LATER,
    });
    expect(series.items.find((t) => t.id === t2Id)).toEqual(afterDetach.items.find((t) => t.id === t2Id));
    expect(series.items.find((t) => t.id === t3Id)).toMatchObject({ title: 'Серия', note: 'общее' });
  });
});

describe('правка «только это вхождение»', () => {
  it('меняет только выбранную задачу, снимает повтор и отцепляет spawnedFrom', () => {
    const { store, t2Id, t3Id } = seedSeries();
    const before = new Map(store.items.map((t) => [t.id, t]));

    const next = updateCoachTaskWithScope(
      store,
      t2Id,
      { title: 'Лёгкое кардио', note: 'новая заметка', date: '2026-11-07', repeat: 'daily', priority: 'high' },
      'occurrence',
      { now: LATER },
    );
    const edited = next.items.find((t) => t.id === t2Id)!;
    expect(edited).toMatchObject({ title: 'Лёгкое кардио', note: 'новая заметка', date: '2026-11-07' });
    expect(edited.priority).toBe('high');
    expect(coachTaskRepeat(edited)).toBe('none');
    expect(edited.spawnedFrom).toBeUndefined();
    expect(edited.repeatDays).toBeUndefined();
    expect(edited.repeatInterval).toBeUndefined();
    // Соседи по серии не тронуты (включая дату/название/повтор).
    expect(next.items.find((t) => t.id === 't1')).toEqual(before.get('t1'));
    expect(next.items.find((t) => t.id === t3Id)).toEqual(before.get(t3Id));
  });

  it('несерийная задача (repeat none) при occurrence-области просто правится', () => {
    const s = addCoachTask(emptyCoachPlanner(), { title: 'Разово', date: TODAY }, { id: 'p', now: NOW }).store;
    const next = updateCoachTaskWithScope(s, 'p', { title: 'Разово (важное)', priority: 'high' }, 'occurrence', {
      now: LATER,
    });
    expect(next.items[0]).toMatchObject({ title: 'Разово (важное)', priority: 'high', repeat: 'none' });
  });
});

describe('правка «вся серия»', () => {
  it('обновляет родителя и все связанные вхождения, сохраняя их даты', () => {
    const { store, t2Id, t3Id } = seedSeries();

    const next = updateCoachTaskWithScope(
      store,
      t2Id,
      {
        title: 'Зарядка',
        note: 'общая заметка',
        date: '2026-11-08',
        priority: 'high',
        tags: ['утро', 'дом'],
        repeat: 'daily',
      },
      'series',
      { now: LATER },
    );
    const t1 = next.items.find((t) => t.id === 't1')!;
    const t2 = next.items.find((t) => t.id === t2Id)!;
    const t3 = next.items.find((t) => t.id === t3Id)!;
    for (const t of [t1, t2, t3]) {
      expect(t.title).toBe('Зарядка');
      expect(t.note).toBe('общая заметка');
      expect(t.priority).toBe('high');
      expect(coachTaskRepeat(t)).toBe('daily');
      expect(t.updatedAt).toBe(LATER);
    }
    // Теги теперь общее свойство серии: патч применился ко всем вхождениям.
    expect(coachTaskTags(t2)).toEqual(['утро', 'дом']);
    expect(coachTaskTags(t1)).toEqual(['утро', 'дом']);
    expect(coachTaskTags(t3)).toEqual(['утро', 'дом']);
    // Дата — свойство конкретного вхождения: сдвинулось только выбранное.
    expect(t1.date).toBe(TODAY);
    expect(t2.date).toBe('2026-11-08');
    expect(t3.date).toBe('2026-11-06');
    // Цепочка серии сохранена, галочки не переехали.
    expect(t2.spawnedFrom).toBe('t1');
    expect(t3.spawnedFrom).toBe(t2Id);
    expect(t1.done).toBe(true);
    expect(t2.done).toBe(true);
    expect(t3.done).toBe(false);
  });

  it('смена правила повтора применяется ко всей серии', () => {
    const { store, t2Id, t3Id } = seedSeries();
    const next = updateCoachTaskWithScope(store, 't1', { repeat: 'weekdays', repeatDays: [0, 2] }, 'series', {
      now: LATER,
    });
    for (const id of ['t1', t2Id, t3Id]) {
      const t = next.items.find((x) => x.id === id)!;
      expect(coachTaskRepeat(t)).toBe('weekdays');
      expect(t.repeatDays).toEqual([0, 2]);
      expect(t.repeatInterval).toBeUndefined();
    }
  });

  it('отключение повтора во всей серии отцепляет все вхождения', () => {
    const { store, t2Id, t3Id } = seedSeries();
    const next = updateCoachTaskWithScope(store, 't1', { repeat: 'none' }, 'series', { now: LATER });
    for (const id of ['t1', t2Id, t3Id]) {
      const t = next.items.find((x) => x.id === id)!;
      expect(coachTaskRepeat(t)).toBe('none');
      expect(t.spawnedFrom).toBeUndefined();
    }
  });

  it('одиночная повторяющаяся задача без вхождений правится как обычно', () => {
    const s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: TODAY, repeat: 'daily' },
      { id: 't', now: NOW },
    ).store;
    const next = updateCoachTaskWithScope(s, 't', { title: 'Кардио 2' }, 'series', { now: LATER });
    expect(next.items[0]).toMatchObject({ title: 'Кардио 2', repeat: 'daily' });
  });

  it('невалидный патч и неизвестный id — no-op для всей серии', () => {
    const { store } = seedSeries();
    expect(updateCoachTaskWithScope(store, 't1', { title: '   ' }, 'series', { now: LATER })).toBe(store);
    expect(updateCoachTaskWithScope(store, 't1', { date: '2026-13-40' }, 'series', { now: LATER })).toBe(store);
    expect(updateCoachTaskWithScope(store, 'нет', { title: 'X' }, 'series', { now: LATER })).toBe(store);
    expect(updateCoachTaskWithScope(store, 'нет', { title: 'X' }, 'occurrence', { now: LATER })).toBe(store);
  });
});
