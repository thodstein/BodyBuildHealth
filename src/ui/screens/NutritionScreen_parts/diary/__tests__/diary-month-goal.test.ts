import { formatDate, parseDateOnly } from '../../../../../core/utils/date-utils';
import { buildMonthCells, calcGoalStreak, type MonthCell } from '../diary-month';
import { suggestKcalAdjustment } from '../diary-weight-goal';

const TODAY = '2026-12-19';
const TARGET = 2000;

function daysAgoISO(n: number, base: string = TODAY): string {
  const d = parseDateOnly(base);
  d.setDate(d.getDate() - n);
  return formatDate(d);
}

function diaryFromKcalMap(map: Record<string, number>): Record<string, any> {
  const result: Record<string, any> = {};
  for (const [date, kcal] of Object.entries(map)) {
    result[date] = { meals: { main: [{ name: 'Еда', kcal }] } };
  }
  return result;
}

function diaryForLastDays(count: number, kcal: number, startAgo = 0): Record<string, any> {
  const map: Record<string, number> = {};
  for (let i = 0; i < count; i++) map[daysAgoISO(startAgo + i)] = kcal;
  return diaryFromKcalMap(map);
}

function cellAt(cells: MonthCell[], date: string): MonthCell {
  const cell = cells.find((c) => c.date === date);
  if (!cell) throw new Error(`Нет ячейки для ${date}`);
  return cell;
}

function weightsFromAgo(entries: Array<[number, number]>): Array<{ date: string; weight: number }> {
  return entries.map(([ago, weight]) => ({ date: daysAgoISO(ago), weight }));
}

const flatWeights = () =>
  weightsFromAgo([
    [13, 80],
    [9, 80],
    [5, 80],
    [1, 80],
  ]);

describe('buildMonthCells', () => {
  it('уровни 0–4 и границы 50 / 85 / 115%', () => {
    const diary = diaryFromKcalMap({
      '2026-12-01': 800, // 40% → 1
      '2026-12-02': 1200, // 60% → 2
      '2026-12-03': 2000, // 100% → 3
      '2026-12-04': 2600, // 130% → 4
      '2026-12-05': 1000, // 50% → 2 (граница: <50 — уровень 1)
      '2026-12-06': 1700, // 85% → 3
      '2026-12-07': 2300, // 115% → 3
      '2026-12-08': 2320, // 116% → 4
    });
    const cells = buildMonthCells(2026, 11, diary, TARGET);

    expect(cellAt(cells, '2026-12-09').level).toBe(0);
    expect(cellAt(cells, '2026-12-09').pct).toBeNull();
    expect(cellAt(cells, '2026-12-01')).toMatchObject({ kcal: 800, pct: 40, level: 1 });
    expect(cellAt(cells, '2026-12-02')).toMatchObject({ kcal: 1200, pct: 60, level: 2 });
    expect(cellAt(cells, '2026-12-03')).toMatchObject({ kcal: 2000, pct: 100, level: 3 });
    expect(cellAt(cells, '2026-12-04')).toMatchObject({ kcal: 2600, pct: 130, level: 4 });
    expect(cellAt(cells, '2026-12-05').level).toBe(2);
    expect(cellAt(cells, '2026-12-06').level).toBe(3);
    expect(cellAt(cells, '2026-12-07').level).toBe(3);
    expect(cellAt(cells, '2026-12-08').level).toBe(4);
  });

  it('сетка с понедельника, соседние месяцы помечены inMonth=false', () => {
    // Декабрь 2026 начинается во вторник: слева один ведущий день (Пн 30.11).
    const cells = buildMonthCells(2026, 11, {}, TARGET);
    expect(parseDateOnly(cells[0].date).getDay()).toBe(1); // понедельник
    expect(cells[0]).toMatchObject({ date: '2026-11-30', inMonth: false });
    expect(cells[1]).toMatchObject({ date: '2026-12-01', inMonth: true });
    expect(cells.length % 7).toBe(0);
    const last = cells[cells.length - 1];
    expect(last.inMonth).toBe(false);
    expect(last.date > '2026-12-31').toBe(true);

    // Февраль 2026 начинается в воскресенье: сетка стартует с Пн 26.01.
    const feb = buildMonthCells(2026, 1, {}, TARGET);
    expect(feb[0]).toMatchObject({ date: '2026-01-26', inMonth: false });
    expect(cellAt(feb, '2026-02-01').inMonth).toBe(true);
  });

  it('не-массивы в приёмах пропускаются, пустые дни — без данных', () => {
    const diary: Record<string, any> = {
      '2026-12-10': {
        meals: {
          breakfast: 'мусор',
          lunch: [
            { name: 'Суп', kcal: 500 },
            { name: 'Хлеб', kcal: '100' },
          ],
        },
      },
      '2026-12-11': { meals: { breakfast: [] } },
    };
    const cells = buildMonthCells(2026, 11, diary, TARGET);
    expect(cellAt(cells, '2026-12-10')).toMatchObject({ kcal: 600, pct: 30, level: 1 });
    expect(cellAt(cells, '2026-12-11')).toMatchObject({ kcal: 0, pct: null, level: 0 });
  });
});

describe('calcGoalStreak', () => {
  it('серия, идущая от сегодняшнего дня', () => {
    const diary = diaryFromKcalMap({
      [daysAgoISO(0)]: TARGET,
      [daysAgoISO(1)]: TARGET,
      [daysAgoISO(2)]: TARGET,
      // daysAgoISO(3) пропущен — серия обрывается там
    });
    expect(calcGoalStreak(diary, TARGET, TODAY)).toBe(3);
  });

  it('сегодня пустой — серия считается со вчера', () => {
    const diary = diaryFromKcalMap({
      // сегодня (daysAgoISO(0)) без записей
      [daysAgoISO(1)]: TARGET,
      [daysAgoISO(2)]: TARGET,
    });
    expect(calcGoalStreak(diary, TARGET, TODAY)).toBe(2);
  });

  it('сегодня с данными вне цели не откатывается ко вчера', () => {
    const diary = diaryFromKcalMap({
      [daysAgoISO(0)]: 2600, // 130% — данные есть, но не в цели
      [daysAgoISO(1)]: TARGET,
      [daysAgoISO(2)]: TARGET,
    });
    expect(calcGoalStreak(diary, TARGET, TODAY)).toBe(0);
  });

  it('день выше 115% рвёт серию', () => {
    const diary = diaryFromKcalMap({
      [daysAgoISO(0)]: TARGET,
      [daysAgoISO(1)]: TARGET,
      [daysAgoISO(2)]: 2600, // 130%
      [daysAgoISO(3)]: TARGET,
    });
    expect(calcGoalStreak(diary, TARGET, TODAY)).toBe(2);
  });

  it('пропущенный день рвёт серию', () => {
    const diary = diaryFromKcalMap({
      [daysAgoISO(0)]: TARGET,
      [daysAgoISO(1)]: TARGET,
      // daysAgoISO(2) пропущен
      [daysAgoISO(3)]: TARGET,
    });
    expect(calcGoalStreak(diary, TARGET, TODAY)).toBe(2);
    expect(calcGoalStreak(diary, 0, TODAY)).toBe(0);
  });
});

describe('suggestKcalAdjustment', () => {
  it('масса при плоском весе: +150 ккал', () => {
    const s = suggestKcalAdjustment({
      diaryData: diaryForLastDays(14, TARGET),
      weightEntries: flatWeights(),
      targetKcal: TARGET,
      goal: 'bulk',
      todayISO: TODAY,
    });
    expect(s).not.toBeNull();
    expect(s?.direction).toBe('up');
    expect(s?.deltaKcal).toBe(150);
    expect(s?.avgAdherencePct).toBe(100);
    expect(s?.weightDeltaKg).toBe(0);
    expect(s?.daysUsed).toBe(14);
    expect(s?.text).toContain('0.0 кг за 2 недели');
    expect(s?.text).toContain('+150 ккал/день');
    expect(s?.text).toContain('100%');
  });

  it('снижение при плоском весе: −150 ккал', () => {
    // Первые три записи — в среднем 80,0, последние три — 79,9: сдвиг −0,1 кг.
    const weights = weightsFromAgo([
      [13, 80.1],
      [11, 80],
      [9, 79.9],
      [5, 80],
      [3, 79.9],
      [1, 79.8],
    ]);
    const s = suggestKcalAdjustment({
      diaryData: diaryForLastDays(14, TARGET),
      weightEntries: weights,
      targetKcal: TARGET,
      goal: 'cut',
      todayISO: TODAY,
    });
    expect(s?.direction).toBe('down');
    expect(s?.deltaKcal).toBe(-150);
    expect(s?.weightDeltaKg).toBeCloseTo(-0.1);
    expect(s?.text).toContain('-0.1 кг за 2 недели');
    expect(s?.text).toContain('углубить дефицит на 150 ккал/день');
  });

  it('соблюдение ниже 90% → null', () => {
    const s = suggestKcalAdjustment({
      diaryData: diaryForLastDays(14, 1600), // 80% от цели
      weightEntries: flatWeights(),
      targetKcal: TARGET,
      goal: 'набор массы',
      todayISO: TODAY,
    });
    expect(s).toBeNull();
  });

  it('вес движется на 1 кг → null (корректировка не нужна)', () => {
    const weights = weightsFromAgo([
      [13, 80],
      [10, 80],
      [7, 80],
      [4, 81],
      [2, 81],
      [0, 81],
    ]);
    const s = suggestKcalAdjustment({
      diaryData: diaryForLastDays(14, TARGET),
      weightEntries: weights,
      targetKcal: TARGET,
      goal: 'mass gain',
      todayISO: TODAY,
    });
    expect(s).toBeNull();
  });

  it('maintenance → null', () => {
    const s = suggestKcalAdjustment({
      diaryData: diaryForLastDays(14, TARGET),
      weightEntries: flatWeights(),
      targetKcal: TARGET,
      goal: 'maintenance',
      todayISO: TODAY,
    });
    expect(s).toBeNull();
  });

  it('дней с данными меньше 10 → null', () => {
    const s = suggestKcalAdjustment({
      diaryData: diaryForLastDays(9, TARGET),
      weightEntries: flatWeights(),
      targetKcal: TARGET,
      goal: 'bulk',
      todayISO: TODAY,
    });
    expect(s).toBeNull();
  });

  it('записей веса меньше 4 → null', () => {
    const s = suggestKcalAdjustment({
      diaryData: diaryForLastDays(14, TARGET),
      weightEntries: weightsFromAgo([
        [13, 80],
        [7, 80],
        [0, 80],
      ]),
      targetKcal: TARGET,
      goal: 'bulk',
      todayISO: TODAY,
    });
    expect(s).toBeNull();
  });
});
