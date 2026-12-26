/**
 * combat-progress-hub-history-2026-12-26.test.tsx — история чек-инов
 * готовности в агрегаторе «Прогресс» и её тренд/сводка в UI.
 *
 * (a) buildCombatProgressHub(readinessHistory): чистка записей, точки/счётчик,
 *     среднее за 7 дней строго по окну [today-6 .. today], тренд up/down/flat/null,
 *     честные note для 0/1/≥2, hasAnyData при пустом остальном входе, детерминизм.
 * (b) <CbProgressHub todayIso>: 3 записи + чек-ин на сегодня → история, спарклайн
 *     readiness, среднее и тренд; 1 запись → без спарклайна и честный текст;
 *     0 записей → пустая подсказка; обновление по storage-событию.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';
import { buildCombatProgressHub } from '../../../../engines/combat/combat-progress-hub';
import { shiftIsoDate } from '../../../../core/local-date';
import { CbProgressHub } from '../cb-progress-hub';
import {
  COMBAT_READINESS_KEY,
  COMBAT_READINESS_HISTORY_KEY,
  type CombatReadinessCheckin,
  type CombatReadinessHistoryEntry,
} from '../../../../engines/combat/combat-readiness.engine';

const TODAY = '2026-01-10';

const entry = (
  date: string,
  score: number,
  level: CombatReadinessHistoryEntry['level'],
): CombatReadinessHistoryEntry => ({
  date,
  score,
  level,
});

const mkCheckin = (date: string, over: Partial<CombatReadinessCheckin> = {}): CombatReadinessCheckin => ({
  date,
  sleepHours: 8,
  soreness010: 0,
  energy010: 8,
  stress010: 0,
  ...over,
});

describe('(a) buildCombatProgressHub · readinessHistory', () => {
  it('точки/счётчик и среднее за 7 дней строго по окну [today-6 .. today]', () => {
    const hub = buildCombatProgressHub({
      today: TODAY,
      readinessHistory: [
        entry('2026-01-03', 50, 'red'), // today-7 — вне окна
        entry('2026-01-10', 80, 'green'), // today — в окне
        entry('2026-01-04', 60, 'yellow'), // today-6 — в окне (граница)
        entry('2026-01-07', 70, 'yellow'),
      ],
    });
    const h = hub.readiness.history;
    expect(h.points.map((p) => p.date)).toEqual(['2026-01-03', '2026-01-04', '2026-01-07', '2026-01-10']);
    expect(h.count).toBe(4);
    expect(h.average7d).toBe(70); // (60 + 70 + 80) / 3; 50 с today-7 не входит
    expect(h.trend).toBe('up');
    expect(h.note).toBe('Среднее за 7 дней и тренд — по вашим чек-инам; ориентир, не медицинская оценка.');
    expect(hub.hasAnyData).toBe(true);
  });

  it('среднее округляется до 1 знака; пустое окно и невалидный today → null', () => {
    const rounded = buildCombatProgressHub({
      today: TODAY,
      readinessHistory: [
        entry('2026-01-05', 61, 'yellow'),
        entry('2026-01-08', 71, 'yellow'),
        entry('2026-01-10', 80, 'green'),
      ],
    });
    expect(rounded.readiness.history.average7d).toBe(70.7);

    const emptyWindow = buildCombatProgressHub({
      today: '2026-02-01',
      readinessHistory: [entry('2026-01-20', 80, 'green')],
    });
    expect(emptyWindow.readiness.history.count).toBe(1);
    expect(emptyWindow.readiness.history.average7d).toBeNull();

    const noToday = buildCombatProgressHub({
      today: null,
      readinessHistory: [entry(TODAY, 80, 'green')],
    });
    expect(noToday.readiness.history.count).toBe(1);
    expect(noToday.readiness.history.average7d).toBeNull();
    expect(noToday.hasAnyData).toBe(true);

    const invalidToday = buildCombatProgressHub({
      today: '2026-02-31',
      readinessHistory: [entry(TODAY, 80, 'green')],
    });
    expect(invalidToday.today).toBeNull();
    expect(invalidToday.readiness.history.average7d).toBeNull();
  });

  it('≥2 записи, но все старше 7 дней → average7d null и note без обещания среднего', () => {
    const hub = buildCombatProgressHub({
      today: TODAY, // 2026-01-10, окно [2026-01-04 .. 2026-01-10]
      readinessHistory: [entry('2025-12-20', 60, 'yellow'), entry('2025-12-28', 85, 'green')],
    });
    const h = hub.readiness.history;
    expect(h.count).toBe(2);
    expect(h.average7d).toBeNull();
    expect(h.trend).toBe('up');
    expect(h.note).toBe('За последние 7 дней чек-инов нет — показан тренд по всей истории.');
    expect(h.note).not.toContain('Среднее за 7 дней');
  });

  it('≥2 записи без валидной даты «сегодня» → average7d null, тренд есть, note про отсутствие даты', () => {
    for (const today of [null, '2026-02-31'] as const) {
      const hub = buildCombatProgressHub({
        today,
        readinessHistory: [entry('2026-01-04', 60, 'yellow'), entry('2026-01-10', 85, 'green')],
      });
      const h = hub.readiness.history;
      expect(h.count).toBe(2);
      expect(h.average7d).toBeNull();
      expect(h.trend).toBe('up');
      expect(h.note).toBe(
        'Дата «сегодня» не передана — среднее за 7 дней не рассчитано; показан тренд по всей истории.',
      );
      expect(h.note).toContain('Дата «сегодня» не передана');
      expect(h.note).not.toContain('Среднее за 7 дней и тренд');
    }
  });

  it('хвост ≤ 60 и в пути агрегатора: 70 записей → 60, самые ранние отброшены', () => {
    const base = '2025-11-01';
    const readinessHistory = Array.from({ length: 70 }, (_, i) => entry(shiftIsoDate(base, i), 50 + (i % 50), 'green'));
    const hub = buildCombatProgressHub({ today: TODAY, readinessHistory });
    const h = hub.readiness.history;
    expect(h.count).toBe(60);
    expect(h.points).toHaveLength(60);
    expect(h.points[0].date).toBe(shiftIsoDate(base, 10));
    expect(h.points[59].date).toBe(shiftIsoDate(base, 69));
    expect(h.points.some((p) => p.date === shiftIsoDate(base, 0))).toBe(false);
    expect(h.points.some((p) => p.date === shiftIsoDate(base, 9))).toBe(false);
    expect(hub.hasAnyData).toBe(true);
  });

  it('тренд: up/down/flat по первому и последнему; с одним пунктом — null', () => {
    const two = (first: number, latest: number) =>
      buildCombatProgressHub({
        today: TODAY,
        readinessHistory: [entry('2026-01-05', first, 'yellow'), entry('2026-01-10', latest, 'yellow')],
      }).readiness.history;
    expect(two(60, 80).trend).toBe('up');
    expect(two(90, 60).trend).toBe('down');
    expect(two(75, 75).trend).toBe('flat');

    const one = buildCombatProgressHub({
      today: TODAY,
      readinessHistory: [entry('2026-01-09', 79, 'yellow')],
    }).readiness.history;
    expect(one.count).toBe(1);
    expect(one.points).toEqual([{ date: '2026-01-09', score: 79, level: 'yellow' }]);
    expect(one.trend).toBeNull();
    expect(one.average7d).toBe(79);
    expect(one.note).toBe('1 чек-ин в истории — тренд появится со второго.');
  });

  it('0 записей → пустая история и честная подсказка; hasAnyData=false без остальных данных', () => {
    for (const readinessHistory of [undefined, null, []]) {
      const hub = buildCombatProgressHub({ today: TODAY, readinessHistory });
      expect(hub.readiness.history).toEqual({
        points: [],
        count: 0,
        average7d: null,
        trend: null,
        note: 'История чек-инов пока пуста — она заполняется при сохранении чек-ина.',
      });
      expect(hub.hasAnyData).toBe(false);
    }
  });

  it('чистит битые записи: чужая зона/дата/NaN отброшены, дубли дат — последняя, балл 0..100', () => {
    const hub = buildCombatProgressHub({
      today: TODAY,
      readinessHistory: [
        null,
        { date: '2026-01-05', score: 80, level: 'blue' },
        { date: '2026-02-31', score: 80, level: 'green' },
        { date: '2026-01-05', score: 80, level: 'green' },
        { date: '2026-01-05', score: 90, level: 'green' },
        { date: '2026-01-06', score: 150, level: 'green' },
        { date: '2026-01-07', score: Number.NaN, level: 'green' },
        { date: '2026-01-08', score: -10, level: 'red' },
      ] as any,
    });
    const h = hub.readiness.history;
    expect(h.points).toEqual([
      { date: '2026-01-05', score: 90, level: 'green' },
      { date: '2026-01-06', score: 100, level: 'green' },
      { date: '2026-01-08', score: 0, level: 'red' },
    ]);
    expect(h.count).toBe(3);
    expect(h.average7d).toBe(63.3); // (90 + 100 + 0) / 3
    expect(h.trend).toBe('down'); // 0 против 90
  });

  it('детерминизм: одинаковый вход → одинаковый результат без Date.now/Math.random', () => {
    const input = {
      today: TODAY,
      readiness: mkCheckin(TODAY),
      readinessHistory: [
        entry('2026-01-04', 45, 'red'),
        entry('2026-01-07', 79, 'yellow'),
        entry('2026-01-10', 100, 'green'),
      ],
    };
    const realNow = Date.now;
    const realRandom = Math.random;
    Date.now = () => {
      throw new Error('Date.now не должен вызываться в агрегаторе');
    };
    Math.random = () => {
      throw new Error('Math.random не должен вызываться в агрегаторе');
    };
    try {
      const a = buildCombatProgressHub(input);
      const b = buildCombatProgressHub(input);
      expect(a).toEqual(b);
      expect(a.readiness.history.count).toBe(3);
      expect(a.readiness.history.trend).toBe('up');
    } finally {
      Date.now = realNow;
      Math.random = realRandom;
    }
  });
});

describe('(b) CbProgressHub · история готовности в UI', () => {
  beforeEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {
      /* приватный режим */
    }
  });

  afterEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {
      /* приватный режим */
    }
  });

  it('3 записи истории + чек-ин на сегодня → спарклайн readiness, среднее и тренд', () => {
    localStorage.setItem(
      COMBAT_READINESS_HISTORY_KEY,
      JSON.stringify([entry('2026-01-04', 45, 'red'), entry('2026-01-07', 79, 'yellow'), entry(TODAY, 100, 'green')]),
    );
    localStorage.setItem(COMBAT_READINESS_KEY, JSON.stringify(mkCheckin(TODAY)));

    const { container } = render(<CbProgressHub todayIso={TODAY} />);

    const verdict = container.querySelector('[data-cb="progress-readiness-verdict"]');
    expect(verdict).toBeTruthy();
    expect(verdict!.getAttribute('data-level')).toBe('green');
    expect(verdict!.textContent).toContain('Готовность 100/100');

    const block = container.querySelector('[data-cb="progress-readiness-history"]');
    expect(block).toBeTruthy();
    const sparkWrap = block!.querySelector('[data-cb="progress-readiness-spark"]');
    expect(sparkWrap).toBeTruthy();
    const spark = sparkWrap!.querySelector('[data-cb="progress-spark"]');
    expect(spark).toBeTruthy();
    expect(spark!.getAttribute('data-spark')).toBe('readiness');
    expect(spark!.tagName.toLowerCase()).toBe('svg');

    expect(block!.querySelector('[data-cb="progress-readiness-history-empty"]')).toBeNull();
    expect(block!.textContent).toContain('среднее за 7 дн.: 74.7'); // (45 + 79 + 100) / 3
    const trend = block!.querySelector('[data-cb="progress-readiness-trend"]');
    expect(trend).toBeTruthy();
    expect(trend!.getAttribute('data-trend')).toBe('up');
    expect(trend!.textContent).toContain('↑ растёт');
    expect(block!.textContent).toContain('ориентир, не медицинская оценка');
    expect(container.textContent || '').not.toMatch(/NaN|undefined|Infinity/);
  });

  it('1 запись → без спарклайна, честный текст «тренд появится со второго»', () => {
    localStorage.setItem(COMBAT_READINESS_HISTORY_KEY, JSON.stringify([entry('2026-01-08', 79, 'yellow')]));
    localStorage.setItem(COMBAT_READINESS_KEY, JSON.stringify(mkCheckin(TODAY)));

    const { container } = render(<CbProgressHub todayIso={TODAY} />);
    const block = container.querySelector('[data-cb="progress-readiness-history"]')!;
    expect(block).toBeTruthy();
    expect(container.querySelector('[data-cb="progress-readiness-spark"]')).toBeNull();
    expect(container.querySelector('svg[data-spark="readiness"]')).toBeNull();
    expect(container.querySelector('[data-cb="progress-readiness-trend"]')).toBeNull();
    expect(container.querySelector('[data-cb="progress-readiness-avg7d"]')).toBeNull();
    const empty = container.querySelector('[data-cb="progress-readiness-history-empty"]');
    expect(empty).toBeTruthy();
    expect(empty!.textContent).toContain('1 чек-ин в истории — тренд появится со второго.');
    expect(container.querySelector('[data-cb="progress-readiness-verdict"]')).toBeTruthy();
    expect(container.textContent || '').not.toMatch(/NaN|undefined|Infinity/);
  });

  it('0 записей → пустая подсказка без спарклайна и тренда', () => {
    const { container } = render(<CbProgressHub todayIso={TODAY} />);
    expect(container.querySelector('[data-cb="progress-readiness-empty"]')!.textContent).toContain(
      'Чек-ина на сегодня нет',
    );
    const block = container.querySelector('[data-cb="progress-readiness-history"]');
    expect(block).toBeTruthy();
    expect(block!.querySelector('[data-cb="progress-readiness-history-empty"]')!.textContent).toContain(
      'История чек-инов пока пуста — она заполняется при сохранении чек-ина.',
    );
    expect(container.querySelector('[data-cb="progress-readiness-spark"]')).toBeNull();
    expect(container.querySelector('[data-cb="progress-readiness-trend"]')).toBeNull();
    expect(container.textContent || '').not.toMatch(/NaN|undefined|Infinity/);
  });

  it('тренд вниз и плоский — честные подписи (down/flat)', () => {
    localStorage.setItem(
      COMBAT_READINESS_HISTORY_KEY,
      JSON.stringify([entry('2026-01-06', 100, 'green'), entry(TODAY, 45, 'red')]),
    );
    const r1 = render(<CbProgressHub todayIso={TODAY} />);
    const t1 = r1.container.querySelector('[data-cb="progress-readiness-trend"]')!;
    expect(t1.getAttribute('data-trend')).toBe('down');
    expect(t1.textContent).toContain('↓ снижается');
    expect(r1.container.textContent).toContain('среднее за 7 дн.: 72.5');
    r1.unmount();

    localStorage.setItem(
      COMBAT_READINESS_HISTORY_KEY,
      JSON.stringify([entry('2026-01-06', 79, 'yellow'), entry(TODAY, 79, 'yellow')]),
    );
    const r2 = render(<CbProgressHub todayIso={TODAY} />);
    const t2 = r2.container.querySelector('[data-cb="progress-readiness-trend"]')!;
    expect(t2.getAttribute('data-trend')).toBe('flat');
    expect(t2.textContent).toContain('→ без изменений');
    expect(r2.container.querySelector('svg[data-spark="readiness"]')).toBeTruthy();
    expect(r2.container.textContent || '').not.toMatch(/NaN|undefined|Infinity/);
  });

  it('storage-событие по ключу истории перечитывает экран', () => {
    const { container } = render(<CbProgressHub todayIso={TODAY} />);
    expect(container.querySelector('[data-cb="progress-readiness-history-empty"]')).toBeTruthy();
    act(() => {
      localStorage.setItem(
        COMBAT_READINESS_HISTORY_KEY,
        JSON.stringify([entry('2026-01-05', 70, 'yellow'), entry(TODAY, 85, 'green')]),
      );
      window.dispatchEvent(new StorageEvent('storage', { key: COMBAT_READINESS_HISTORY_KEY }));
    });
    expect(container.querySelector('[data-cb="progress-readiness-history-empty"]')).toBeNull();
    expect(container.querySelector('[data-cb="progress-readiness-spark"]')).toBeTruthy();
    expect(container.querySelector('[data-cb="progress-readiness-trend"]')!.textContent).toContain('↑ растёт');
  });
});
