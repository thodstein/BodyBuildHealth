import { describe, expect, it } from 'vitest';
import { buildCoachInbox, inboxSummary } from '../coach-inbox.engine';
import type { AthleteSnapshot } from '../coach-athlete-snapshot.engine';
import type { AdherenceResult, WeekAdherence } from '../coach-adherence.engine';
import {
  addCoachLabOrder,
  emptyCoachLabOrders,
  toggleCoachLabOrderDone,
  writeCoachLabOrders,
} from '../coach-lab-order.engine';

const athlete = (id: string, name: string, status: 'active' | 'paused' | 'archived' = 'active') => ({
  id,
  name,
  status,
});

const snapshot = (over: Partial<AthleteSnapshot> = {}): AthleteSnapshot => ({
  spaceId: 'asp_a1',
  lastTrainingDate: null,
  daysSinceTraining: null,
  sessions7: 0,
  sessions28: 0,
  sessionDates: [],
  tonnage7: 0,
  tonnage28: 0,
  lastWeight: null,
  weightTrendKg: null,
  lastCheckin: null,
  planKeys: [],
  hasPlan: false,
  hasAnyData: false,
  attention: [],
  needsAttention: false,
  ...over,
});

const week = (over: Partial<WeekAdherence> = {}): WeekAdherence => ({
  weekStart: '2026-10-26',
  weekEnd: '2026-11-01',
  planned: 3,
  done: 1,
  percent: 33,
  state: 'behind',
  finished: true,
  ...over,
});

const adherence = (over: Partial<AdherenceResult> = {}): AdherenceResult => ({
  ...week(),
  plan: { sessionsPerWeek: 3, focus: 'Сила', track: 'pl' },
  previous: week(),
  line: 'выполнение: 1 из 3 за неделю, 33%',
  attention: 'план недели не выполнен: 1 из 3',
  ...over,
});

describe('инбокс: поводы из данных', () => {
  it('пустые строки — пустой инбокс и честная подпись', () => {
    expect(buildCoachInbox([])).toEqual([]);
    expect(inboxSummary([])).toBe('Всё под контролем — поводов нет.');
  });

  it('прошлая неделя не выполнена → пункт с цифрами', () => {
    const items = buildCoachInbox([{ athlete: athlete('a1', 'Иван'), adherence: adherence() }]);
    expect(items).toHaveLength(1);
    expect(items[0].key).toBe('a1:week-plan-missed');
    expect(items[0].text).toContain('1 из 3');
  });

  it('неделя выполнена или идёт — пункта нет', () => {
    const done = buildCoachInbox([
      { athlete: athlete('a1', 'Иван'), adherence: adherence({ previous: week({ state: 'done', done: 3 }) }) },
    ]);
    expect(done).toEqual([]);
    const running = buildCoachInbox([
      {
        athlete: athlete('a1', 'Иван'),
        adherence: adherence({ previous: week({ state: 'in-progress', finished: false }) }),
      },
    ]);
    expect(running).toEqual([]);
  });

  it('архивный атлет не попадает в инбокс', () => {
    const items = buildCoachInbox([
      { athlete: athlete('a1', 'Иван', 'archived'), snapshot: snapshot(), adherence: adherence() },
    ]);
    expect(items).toEqual([]);
  });

  it('один повод на атлета не дублируется, даже если строки повторяются', () => {
    const items = buildCoachInbox([
      { athlete: athlete('a1', 'Иван'), snapshot: snapshot() },
      { athlete: athlete('a1', 'Иван'), snapshot: snapshot() },
    ]);
    expect(items.map((i) => i.key)).toEqual(['a1:no-plan', 'a1:no-training']);
  });

  it('нет программы и нет данных — два разных повода', () => {
    const items = buildCoachInbox([{ athlete: athlete('a1', 'Иван'), snapshot: snapshot() }]);
    expect(items.map((i) => i.kind)).toEqual(['no-plan', 'no-training']);
  });

  it('есть данные и программа — поводов нет', () => {
    const items = buildCoachInbox([
      {
        athlete: athlete('a1', 'Иван'),
        snapshot: snapshot({
          hasPlan: true,
          hasAnyData: true,
          planKeys: ['he_pl_macro'],
          sessionDates: ['2026-11-03'],
          lastTrainingDate: '2026-11-03',
          lastCheckin: '2026-11-03',
        }),
      },
    ]);
    expect(items).toEqual([]);
  });

  it('порядок: сначала провал недели, потом отсутствие плана', () => {
    const items = buildCoachInbox([
      { athlete: athlete('b2', 'Борис'), snapshot: snapshot() },
      {
        athlete: athlete('a1', 'Анна'),
        adherence: adherence(),
        snapshot: snapshot({ hasPlan: true, hasAnyData: true, lastCheckin: '2026-11-01' }),
      },
    ]);
    expect(items.map((i) => i.kind)).toEqual(['week-plan-missed', 'no-plan', 'no-training']);
  });

  it('данные есть, но чекина не было ни разу → пункт «ни разу не чекинился» (RU/EN)', () => {
    const base = snapshot({ hasPlan: true, hasAnyData: true, lastCheckin: null });
    const ru = buildCoachInbox([{ athlete: athlete('a1', 'Иван'), snapshot: base }]);
    expect(ru.map((i) => i.kind)).toEqual(['never-checked-in']);
    expect(ru[0].key).toBe('a1:never-checked-in');
    expect(ru[0].text).toBe('ни разу не чекинился');
    const en = buildCoachInbox([{ athlete: athlete('a1', 'Ivan'), snapshot: base }], { locale: 'en' });
    expect(en[0].text).toBe('never checked in');
  });

  it('порядок: no-plan → never-checked-in → no-training', () => {
    const items = buildCoachInbox([
      { athlete: athlete('a2', 'Борис'), snapshot: snapshot() },
      {
        athlete: athlete('a1', 'Анна'),
        snapshot: snapshot({ hasPlan: true, hasAnyData: true, lastCheckin: null }),
      },
    ]);
    expect(items.map((i) => i.kind)).toEqual(['no-plan', 'never-checked-in', 'no-training']);
  });

  it('есть чекин или нет данных — пункта «ни разу не чекинился» нет', () => {
    const checked = buildCoachInbox([
      {
        athlete: athlete('a1', 'Иван'),
        snapshot: snapshot({ hasPlan: true, hasAnyData: true, lastCheckin: '2026-11-10' }),
      },
    ]);
    expect(checked.some((i) => i.kind === 'never-checked-in')).toBe(false);
    const empty = buildCoachInbox([
      { athlete: athlete('a2', 'Пётр'), snapshot: snapshot({ hasAnyData: false, lastCheckin: null }) },
    ]);
    expect(empty.map((i) => i.kind)).toEqual(['no-plan', 'no-training']);
  });

  it('подпись: люди и поводы считаются отдельно', () => {
    const items = buildCoachInbox([
      { athlete: athlete('a1', 'Иван'), snapshot: snapshot() },
      { athlete: athlete('a2', 'Пётр'), snapshot: snapshot() },
    ]);
    expect(inboxSummary(items)).toBe('2 атлета, 4 повода');
  });
});

describe('инбокс: просроченные назначения анализов', () => {
  const TODAY = '2026-11-15';

  function labStore(orders: Array<{ id: string; athleteId?: string; dueDate: string; done?: boolean; name?: string }>) {
    let store = emptyCoachLabOrders();
    for (const o of orders) {
      store = addCoachLabOrder(
        store,
        {
          athleteId: o.athleteId ?? 'a1',
          markers: [{ code: 'ALT', name: o.name ?? 'АЛТ' }],
          dueDate: o.dueDate,
        },
        { id: o.id, now: '2026-11-01T10:00:00.000Z' },
      ).store;
      if (o.done) store = toggleCoachLabOrderDone(store, o.id, { now: '2026-11-02T10:00:00.000Z' });
    }
    return store;
  }

  const quiet = () => snapshot({ hasPlan: true, hasAnyData: true, lastCheckin: '2026-11-14' });

  it('просроченный заказ анализов становится пунктом «требует внимания»', () => {
    const store = labStore([{ id: 'l1', dueDate: '2026-11-10' }]);
    const items = buildCoachInbox([{ athlete: athlete('a1', 'Иван'), snapshot: quiet() }], {
      today: TODAY,
      labOrders: store,
    });
    expect(items).toHaveLength(1);
    expect(items[0].key).toBe('a1:lab-order-overdue');
    expect(items[0].kind).toBe('lab-order-overdue');
    expect(items[0].text).toContain('просрочены');
    expect(items[0].text).toContain('10.11.2026');
    expect(items[0].text).toContain('АЛТ');
  });

  it('сданный, будущий, сегодняшний и без срока заказы в инбокс не попадают', () => {
    const store = labStore([
      { id: 'done', dueDate: '2026-11-10', done: true },
      { id: 'future', dueDate: '2026-11-20' },
      { id: 'today', dueDate: '2026-11-15' },
      { id: 'empty', dueDate: '' },
    ]);
    const items = buildCoachInbox([{ athlete: athlete('a1', 'Иван') }], { today: TODAY, labOrders: store });
    expect(items).toEqual([]);
  });

  it('несколько просроченных заказов — один пункт на атлета', () => {
    const store = labStore([
      { id: 'l1', dueDate: '2026-11-10', name: 'АЛТ' },
      { id: 'l2', dueDate: '2026-11-12', name: 'Ферритин' },
    ]);
    const items = buildCoachInbox([{ athlete: athlete('a1', 'Иван') }], { today: TODAY, labOrders: store });
    expect(items).toHaveLength(1);
    expect(items[0].text).toContain('и ещё 1');
  });

  it('по умолчанию читает назначения из localStorage (read-only)', () => {
    const store = labStore([{ id: 'l1', dueDate: '2026-11-10' }]);
    writeCoachLabOrders(localStorage, store);
    try {
      const items = buildCoachInbox([{ athlete: athlete('a1', 'Иван') }], { today: TODAY });
      expect(items.map((i) => i.kind)).toEqual(['lab-order-overdue']);
    } finally {
      localStorage.clear();
    }
  });

  it('архивный атлет с просроченным заказом в инбокс не попадает', () => {
    const store = labStore([{ id: 'l1', dueDate: '2026-11-10' }]);
    const items = buildCoachInbox([{ athlete: athlete('a1', 'Иван', 'archived') }], {
      today: TODAY,
      labOrders: store,
    });
    expect(items).toEqual([]);
  });
});
