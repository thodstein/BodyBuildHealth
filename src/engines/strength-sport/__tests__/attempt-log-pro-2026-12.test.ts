/**
 * attempt-log-pro-2026-12.test.ts — дневник попыток ТА: simulated-записи,
 * 80% интервал, удаление/правка, экспорт/импорт и юношеская оговорка
 * групповой таблицы (Table 6 — взрослые).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ATTEMPT_PRIOR_STRENGTH,
  attemptLiftProbability,
  attemptLogStats,
  exportAttemptLog,
  importAttemptLog,
  loadAttemptLog,
  pushAttemptEntry,
  removeAttemptEntry,
  saveAttemptLog,
  updateAttemptEntry,
  type AttemptLogEntry,
} from '../strength-sport-attempt-log.engine';
import {
  WL_ATTEMPT_SUCCESS_BY_CLASS,
  wlAttemptBandsFor,
  wlAttemptSuccessNote,
} from '../strength-sport-attempts.engine';

beforeEach(() => {
  localStorage.clear();
});

describe('дневник попыток: simulated', () => {
  it('storage round-trip: simulated-старт сохраняется, но по умолчанию не в статистике', () => {
    const base = pushAttemptEntry([], { date: '2026-01-10', snatchMade: 3, cleanJerkMade: 2 });
    const list = pushAttemptEntry(base, { date: '2026-01-11', snatchMade: 0, cleanJerkMade: 0, simulated: true });
    expect(list).toHaveLength(2);
    expect(list[1]).toEqual({ date: '2026-01-11', snatchMade: 0, cleanJerkMade: 0, simulated: true });
    expect(loadAttemptLog()).toEqual(list);

    const real = attemptLogStats(list);
    expect(real.meets).toBe(1);
    expect(real.attempts).toBe(6);
    expect(real.made).toBe(5);
    expect(real.rate).toBeCloseTo(5 / 6, 5);

    const all = attemptLogStats(list, { includeSimulated: true });
    expect(all.meets).toBe(2);
    expect(all.attempts).toBe(12);
    expect(all.made).toBe(5);
  });
});

describe('дневник попыток: правка и удаление', () => {
  it('remove/update: клэмп 0..3, список сохраняется в localStorage', () => {
    const list: AttemptLogEntry[] = [
      { date: '2026-02-01', snatchMade: 1, cleanJerkMade: 1 },
      { date: '2026-02-02', snatchMade: 2, cleanJerkMade: 2 },
      { date: '2026-02-03', snatchMade: 3, cleanJerkMade: 3 },
    ];
    saveAttemptLog(list);

    const removed = removeAttemptEntry(list, 1);
    expect(removed.map((e) => e.date)).toEqual(['2026-02-01', '2026-02-03']);
    expect(loadAttemptLog()).toEqual(removed);

    const updated = updateAttemptEntry(removed, 1, { snatchMade: 9, cleanJerkMade: -4 });
    expect(updated[1]).toEqual({ date: '2026-02-03', snatchMade: 3, cleanJerkMade: 0 });
    expect(loadAttemptLog()).toEqual(updated);

    // индекс вне диапазона ничего не ломает
    expect(removeAttemptEntry(updated, 99)).toEqual(updated);
    expect(updateAttemptEntry(updated, 99, { snatchMade: 0 })).toEqual(updated);
  });
});

describe('дневник попыток: экспорт/импорт', () => {
  it('валидный JSON импортируется и сохраняется, битый — null', () => {
    const list: AttemptLogEntry[] = [
      { date: '2026-03-01', snatchMade: 3, cleanJerkMade: 3 },
      { date: '2026-03-02', snatchMade: 1, cleanJerkMade: 2, simulated: true },
    ];
    const raw = exportAttemptLog(list);
    expect(JSON.parse(raw)).toEqual({ version: 1, entries: list });

    localStorage.clear();
    expect(importAttemptLog(raw)).toEqual(list);
    expect(loadAttemptLog()).toEqual(list);

    expect(importAttemptLog('{не json')).toBeNull();
    expect(importAttemptLog(JSON.stringify({ version: 2, entries: list }))).toBeNull();
    expect(
      importAttemptLog(
        JSON.stringify({ version: 1, entries: [{ date: '03.01.2026', snatchMade: 1, cleanJerkMade: 1 }] }),
      ),
    ).toBeNull();
    // неудачный импорт не перезаписывает сохранённый дневник
    expect(loadAttemptLog()).toEqual(list);
  });

  it('updateAttemptEntry: wins нормализуются (bool/0/1, длина 3), made пересчитывается, byAttempt точен', () => {
    const list = pushAttemptEntry([], {
      date: '2026-04-01',
      snatchMade: 1,
      cleanJerkMade: 1,
      snatchWins: [1, 0, 0],
      cleanJerkWins: [1, 0, 0],
    });
    const upd = updateAttemptEntry(list, 0, { snatchWins: [true, 1, 0] });
    expect(upd[0].snatchWins).toEqual([1, 1, 0]);
    expect(upd[0].snatchMade).toBe(2);
    // wins не переданы → старые wins сохраняются; чужая попытка не тронута.
    expect(upd[0].cleanJerkWins).toEqual([1, 0, 0]);
    expect(upd[0].cleanJerkMade).toBe(1);

    // made из patch не рассинхронизирует wins: made = число истинных.
    const upd2 = updateAttemptEntry(upd, 0, { snatchWins: [1, 0], snatchMade: 3 });
    expect(upd2[0].snatchWins).toEqual([1, 0, 0]);
    expect(upd2[0].snatchMade).toBe(1);

    const upd3 = updateAttemptEntry(upd2, 0, { cleanJerkWins: [0, 1, 1] });
    expect(upd3[0].cleanJerkWins).toEqual([0, 1, 1]);
    expect(upd3[0].cleanJerkMade).toBe(2);
    expect(loadAttemptLog()).toEqual(upd3);

    const st = attemptLogStats(upd3);
    expect(st.byAttempt.snatch).toEqual([
      { attempt: 1, attempts: 1, made: 1 },
      { attempt: 2, attempts: 1, made: 0 },
      { attempt: 3, attempts: 1, made: 0 },
    ]);
    expect(st.byAttempt.cleanJerk).toEqual([
      { attempt: 1, attempts: 1, made: 0 },
      { attempt: 2, attempts: 1, made: 1 },
      { attempt: 3, attempts: 1, made: 1 },
    ]);
  });

  it('export→import сохраняет wins и byAttempt; import нормализует bool wins и made', () => {
    const list = pushAttemptEntry([], {
      date: '2026-04-02',
      snatchMade: 2,
      cleanJerkMade: 1,
      snatchWins: [1, 1, 0],
      cleanJerkWins: [0, 1, 0],
    });
    const raw = exportAttemptLog(list);
    localStorage.clear();
    const back = importAttemptLog(raw);
    expect(back).toEqual(list);
    expect(attemptLogStats(back!).byAttempt.snatch[1]).toEqual({ attempt: 2, attempts: 1, made: 1 });

    const imported = importAttemptLog(
      JSON.stringify({
        version: 1,
        entries: [
          {
            date: '2026-04-03',
            snatchMade: 0,
            cleanJerkMade: 0,
            snatchWins: [true, false, 1],
            cleanJerkWins: [0, 1, 1],
          },
        ],
      }),
    )!;
    expect(imported[0].snatchWins).toEqual([1, 0, 1]);
    expect(imported[0].snatchMade).toBe(2);
    expect(imported[0].cleanJerkWins).toEqual([0, 1, 1]);
    expect(imported[0].cleanJerkMade).toBe(2);
  });
});

describe('80% интервал вероятности лифта', () => {
  it('ширина сжимается с ростом числа попыток, интервал накрывает оценку', () => {
    const rows = WL_ATTEMPT_SUCCESS_BY_CLASS.male.MW.map((r) => r.snatch);
    const few = attemptLiftProbability(rows, 1, 3);
    const many = attemptLiftProbability(rows, 8, 24);
    const width = (x: typeof few) => x.ci80[1] - x.ci80[0];
    expect(width(many)).toBeLessThan(width(few));
    for (const x of [few, many]) {
      expect(x.ci80[0]).toBeGreaterThanOrEqual(0);
      expect(x.ci80[1]).toBeLessThanOrEqual(1);
      expect(x.ci80[0]).toBeLessThanOrEqual(x.p);
      expect(x.ci80[1]).toBeGreaterThanOrEqual(x.p);
    }

    // Точечная оценка — среднее Beta-постериора; интервал — точные квантили,
    // поэтому для больших a,b он близок к нормальному приближению (±1.2816·se),
    // но не обязан совпадать до третьего знака.
    const prior = rows.reduce((a, b) => a + b, 0) / rows.length / 100;
    const k = ATTEMPT_PRIOR_STRENGTH;
    const a = 8 + prior * k;
    const b = 24 - 8 + (1 - prior) * k;
    const mean = a / (a + b);
    const se = Math.sqrt((a * b) / ((a + b) ** 2 * (a + b + 1)));
    expect(many.p).toBeCloseTo(mean, 3);
    expect(many.ci80[0]).toBeGreaterThan(0);
    expect(many.ci80[1]).toBeLessThan(1);
    expect(many.ci80[0]).toBeLessThan(mean);
    expect(many.ci80[1]).toBeGreaterThan(mean);
    const exactWidth = many.ci80[1] - many.ci80[0];
    const normalWidth = 2 * 1.2816 * se;
    expect(Math.abs(exactWidth - normalWidth)).toBeLessThan(0.03);
  });
});

describe('юношеские категории и группы Table 6', () => {
  it('age 15 → youth: true и оговорка «юношеская», age 30 → без оговорки', () => {
    const y15 = wlAttemptBandsFor({ sex: 'male', bodyweight: 60, age: 15 });
    expect(y15.youth).toBe(true);
    expect(y15.klass).toBe('LW');
    const y30 = wlAttemptBandsFor({ sex: 'male', bodyweight: 60, age: 30 });
    expect(y30.youth).toBe(false);

    const note15 = wlAttemptSuccessNote({ sex: 'male', bodyweight: 60, age: 15 });
    expect(note15).toContain('юношеская');
    expect(note15).toContain('Table 6');
    const note30 = wlAttemptSuccessNote({ sex: 'male', bodyweight: 60, age: 30 });
    expect(note30).not.toContain('юношеская');
    // без пола таблица тоже взрослая — предупреждаем
    expect(wlAttemptSuccessNote({ age: 15 })).toContain('юношеская');
  });
});
