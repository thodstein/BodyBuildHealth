/**
 * coach-planner-wave20.test.ts — волна 20: корректность планёра.
 *
 * Что проверяем:
 *  • быстрый ввод: ночное время, десятичные числа vs даты, мусорные годы,
 *    граница `//`, одиночный `!`, «через N недель/месяц», «каждые N недель»;
 *  • якоря monthly/yearly (31 янв → 28 фев → 31 мар; 29 фев → 28 фев → 29 фев);
 *  • просроченные повторяющиеся задачи не порождают вхождения в прошлом;
 *  • коллизия с чужой ручной задачей не блокирует серию, свой дубль — блокирует;
 *  • updateCoachTaskWithScope: выбранный повтор вхождения, теги всей серии;
 *  • removeCoachTaskWithScope: удаление вхождения с переподвешиванием детей;
 *  • writeCoachFiltersChecked: честный результат записи фильтров.
 */
import { describe, expect, it } from 'vitest';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import {
  COACH_PLANNER_MAX,
  addCoachFilter,
  addCoachTask,
  coachTaskRepeat,
  coachTaskSeriesIds,
  coachTaskTags,
  completeCoachTask,
  emptyCoachFilters,
  emptyCoachPlanner,
  moveCoachTask,
  nextRepeatDate,
  parseCoachPlanner,
  parseCoachQuickAdd,
  readCoachFilters,
  removeCoachTask,
  removeCoachTaskWithScope,
  serializeCoachPlanner,
  setCoachTaskPinned,
  skipCoachRepeat,
  toggleCoachSubtask,
  updateCoachTask,
  updateCoachTaskWithScope,
  writeCoachFilters,
  writeCoachFiltersChecked,
  type CoachPlannerStore,
  type CoachTask,
} from '../coach-planner.engine';

const NOW = '2026-11-04T10:00:00.000Z';
const TODAY = '2026-11-04';
const QDAY = '2026-11-22';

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

/** Серия из трёх вхождений: t1 (4.11) → t2 (5.11) → t3 (6.11). */
function seedDailySeries(): { store: CoachPlannerStore; t2Id: string; t3Id: string } {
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

describe('быстрый ввод: ночное время', () => {
  it('«2 ночи» → 02:00, «11 ночи» → 23:00, «12 ночи» → 00:00', () => {
    expect(parseCoachQuickAdd('созвон в 2 ночи', QDAY)).toMatchObject({ time: '02:00', title: 'созвон' });
    expect(parseCoachQuickAdd('созвон в 11 ночи', QDAY)).toMatchObject({ time: '23:00', title: 'созвон' });
    expect(parseCoachQuickAdd('отбой в 12 ночи', QDAY)).toMatchObject({ time: '00:00', title: 'отбой' });
    expect(parseCoachQuickAdd('созвон в 5 ночи', QDAY)).toMatchObject({ time: '05:00', title: 'созвон' });
  });
});

describe('быстрый ввод: даты, годы и границы токенов', () => {
  it('десятичные числа не крадут дату; правдоподобные DD.MM остаются датой', () => {
    const weight = parseCoachQuickAdd('вес 10.25', QDAY);
    expect(weight.date).toBeNull();
    expect(weight.title).toBe('вес 10.25');

    for (const input of [
      'жим 12.05 кг',
      'пробежка 12.05 км',
      'скидка 12.05%',
      'пауза 12.05 с',
      'скорость 12.05 км/ч',
    ]) {
      const q = parseCoachQuickAdd(input, QDAY);
      expect(q.date).toBeNull();
      expect(q.title).toBe(input);
    }

    expect(parseCoachQuickAdd('отчёт 25.12', QDAY).date).toBe('2026-12-25');
    expect(parseCoachQuickAdd('отчёт 5.03', QDAY).date).toBe('2027-03-05');
    // Отдельное «12.05» без единицы измерения — правдоподобная дата (12 мая).
    expect(parseCoachQuickAdd('отчёт 12.05', QDAY).date).toBe('2027-05-12');
  });

  it('мусорные годы (026, 0026, вне 1900..2100) не превращаются в 1926', () => {
    for (const input of ['отчёт 25.12.026', 'отчёт 25.12.0026', 'отчёт 25.12.1899', 'отчёт 25.12.2101']) {
      const q = parseCoachQuickAdd(input, QDAY);
      expect(q.date).toBeNull();
      expect(q.title).toBe(input);
    }
    expect(parseCoachQuickAdd('отчёт 25.12.2026', QDAY).date).toBe('2026-12-25');
    expect(parseCoachQuickAdd('отчёт 25.12.26', QDAY).date).toBe('2026-12-25');

    expect(parseCoachQuickAdd('отчёт 25 декабря 0026', QDAY).date).toBeNull();
    expect(parseCoachQuickAdd('отчёт 25 декабря 026', QDAY).date).toBeNull();
    expect(parseCoachQuickAdd('отчёт 25 декабря 2026', QDAY).date).toBe('2026-12-25');

    // Двузначный год после месяца — как в числовой дате: 26 → 2026 (и «26» не остаётся в заголовке).
    const monthWordTwoDigit = parseCoachQuickAdd('отчёт 25 декабря 26', QDAY);
    expect(monthWordTwoDigit.date).toBe('2026-12-25');
    expect(monthWordTwoDigit.title).toBe('отчёт');

    // Пятизначный «год» — не дата: месяц-слово не парсим, текст остаётся целиком.
    const monthWordFiveDigit = parseCoachQuickAdd('отчёт 25 декабря 20266', QDAY);
    expect(monthWordFiveDigit.date).toBeNull();
    expect(monthWordFiveDigit.title).toBe('отчёт 25 декабря 20266');
  });

  it('год после месяца с пунктуацией: валидный год съедается, мусорный — не парсится', () => {
    for (const tail of ['.', ',', ';', ')']) {
      const valid = parseCoachQuickAdd(`отчёт 25 декабря 2026${tail}`, QDAY);
      expect(valid.date).toBe('2026-12-25');
      expect(valid.title).not.toContain('2026');

      const invalid = parseCoachQuickAdd(`отчёт 25 декабря 20266${tail}`, QDAY);
      expect(invalid.date).toBeNull();
      expect(invalid.title).toContain('25 декабря 20266');
    }
    // Точка не срезается финальной чисткой заголовка — текст остаётся целиком.
    const invalidDot = parseCoachQuickAdd('отчёт 25 декабря 20266.', QDAY);
    expect(invalidDot.date).toBeNull();
    expect(invalidDot.title).toBe('отчёт 25 декабря 20266.');

    const twoDigit = parseCoachQuickAdd('отчёт 25 декабря 26.', QDAY);
    expect(twoDigit.date).toBe('2026-12-25');
    expect(twoDigit.title).not.toContain('26');
  });

  it('`//` — заметка только с границы токена, не внутри URL и a//b', () => {
    const url = parseCoachQuickAdd('пост https://example.com/a', QDAY);
    expect(url.note).toBe('');
    expect(url.title).toBe('пост https://example.com/a');

    const urlNote = parseCoachQuickAdd('пост https://example.com/a // проверить', QDAY);
    expect(urlNote.note).toBe('проверить');
    expect(urlNote.title).toBe('пост https://example.com/a');

    const glued = parseCoachQuickAdd('a//b', QDAY);
    expect(glued.note).toBe('');
    expect(glued.title).toBe('a//b');

    const note = parseCoachQuickAdd('задача // врач', QDAY);
    expect(note.note).toBe('врач');
    expect(note.title).toBe('задача');

    const noSpace = parseCoachQuickAdd('задача//врач', QDAY);
    expect(noSpace.note).toBe('');
    expect(noSpace.title).toBe('задача//врач');
  });

  it('одиночный `!` — пунктуация; приоритет дают !слово и !! / !!!', () => {
    const lone = parseCoachQuickAdd('сделать !', QDAY);
    expect(lone.priority).toBeNull();
    expect(lone.title).toBe('сделать !');

    const lead = parseCoachQuickAdd('! срочно позвонить', QDAY);
    expect(lead.priority).toBeNull();
    expect(lead.title).toBe('! срочно позвонить');

    const attached = parseCoachQuickAdd('сделать!', QDAY);
    expect(attached.priority).toBeNull();
    expect(attached.title).toBe('сделать!');

    expect(parseCoachQuickAdd('сделать !!', QDAY)).toMatchObject({ priority: 'medium', title: 'сделать' });
    expect(parseCoachQuickAdd('сделать !!!', QDAY)).toMatchObject({ priority: 'high', title: 'сделать' });
    expect(parseCoachQuickAdd('сделать !низк', QDAY)).toMatchObject({ priority: 'low', title: 'сделать' });
    expect(parseCoachQuickAdd('сделать !средн', QDAY)).toMatchObject({ priority: 'medium', title: 'сделать' });
    expect(parseCoachQuickAdd('сделать !высок', QDAY)).toMatchObject({ priority: 'high', title: 'сделать' });
  });

  it('«через N недель», «через месяц» и «каждые N недель»', () => {
    const weeks = parseCoachQuickAdd('сдать через 2 недели', QDAY);
    expect(weeks.date).toBe('2026-12-06');
    expect(weeks.title).toBe('сдать');

    const month = parseCoachQuickAdd('сдать через месяц', QDAY);
    expect(month.date).toBe('2026-12-22');
    expect(month.title).toBe('сдать');

    // 31 января + месяц = 28 февраля, а не 3 марта.
    expect(parseCoachQuickAdd('сдать через месяц', '2026-01-31').date).toBe('2026-02-28');
    expect(parseCoachQuickAdd('сдать через 2 месяца', QDAY).date).toBe('2027-01-22');

    const custom = parseCoachQuickAdd('созвон каждые 3 недели', QDAY);
    expect(custom.repeat).toBe('custom');
    expect(custom.repeatInterval).toBe(21);
    expect(custom.title).toBe('созвон');

    const clamped = parseCoachQuickAdd('созвон каждые 60 недель', QDAY);
    expect(clamped.repeat).toBe('custom');
    expect(clamped.repeatInterval).toBe(365);

    // «каждые 2 недели» по-прежнему распознаются как готовый biweekly.
    expect(parseCoachQuickAdd('созвон каждые 2 недели', QDAY).repeat).toBe('biweekly');
  });
});

describe('якорь повтора: месяц и год', () => {
  it('nextRepeatDate с anchorDay не «сползает» после короткого месяца', () => {
    expect(nextRepeatDate('2026-01-31', 'monthly', { anchorDay: 31 })).toBe('2026-02-28');
    expect(nextRepeatDate('2026-02-28', 'monthly', { anchorDay: 31 })).toBe('2026-03-31');
    expect(nextRepeatDate('2026-03-31', 'monthly', { anchorDay: 31 })).toBe('2026-04-30');
    expect(nextRepeatDate('2026-04-30', 'monthly', { anchorDay: 31 })).toBe('2026-05-31');
    // Без якоря поведение прежнее.
    expect(nextRepeatDate('2026-02-28', 'monthly')).toBe('2026-03-28');
  });

  it('nextRepeatDate с anchorDay/anchorMonth возвращает 29 февраля в високосный год', () => {
    const cfg = { anchorDay: 29, anchorMonth: 2 };
    expect(nextRepeatDate('2024-02-29', 'yearly', cfg)).toBe('2025-02-28');
    expect(nextRepeatDate('2025-02-28', 'yearly', cfg)).toBe('2026-02-28');
    expect(nextRepeatDate('2026-02-28', 'yearly', cfg)).toBe('2027-02-28');
    expect(nextRepeatDate('2027-02-28', 'yearly', cfg)).toBe('2028-02-29');
  });

  it('серия monthly: 31 янв → 28 фев → 31 мар → 30 апр → 31 мая; якорь переживает сериализацию', () => {
    let s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Платёж', date: '2026-01-31', repeat: 'monthly' },
      { id: 'm1', now: NOW },
    ).store;
    expect(s.items[0].repeatAnchorDay).toBe(31);
    const dates: string[] = [];
    let id = 'm1';
    let today = '2026-01-31';
    for (let i = 0; i < 4; i += 1) {
      s = completeCoachTask(s, id, { now: NOW, today });
      const child = s.items.find((t) => t.spawnedFrom === id)!;
      dates.push(child.date);
      expect(child.repeatAnchorDay).toBe(31);
      id = child.id;
      today = child.date;
    }
    expect(dates).toEqual(['2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
    const parsed = parseCoachPlanner(serializeCoachPlanner(s));
    expect(parsed.items.find((t) => t.id === id)?.repeatAnchorDay).toBe(31);
  });

  it('серия yearly: 29 фев → 28 фев → … → 29 фев в следующий високосный', () => {
    let s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Годовщина', date: '2024-02-29', repeat: 'yearly' },
      { id: 'y1', now: NOW },
    ).store;
    expect(s.items[0]).toMatchObject({ repeatAnchorDay: 29, repeatAnchorMonth: 2 });
    const dates: string[] = [];
    let id = 'y1';
    let today = '2024-02-29';
    for (let i = 0; i < 4; i += 1) {
      s = completeCoachTask(s, id, { now: NOW, today });
      const child = s.items.find((t) => t.spawnedFrom === id)!;
      dates.push(child.date);
      expect(child).toMatchObject({ repeatAnchorDay: 29, repeatAnchorMonth: 2 });
      id = child.id;
      today = child.date;
    }
    expect(dates).toEqual(['2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
  });

  it('нормализация: якоря только для monthly/yearly, битые значения выводятся из даты', () => {
    const raw = JSON.stringify({
      version: 1,
      items: [
        { id: 'a', title: 'Месяц', date: '2026-01-31', repeat: 'monthly', repeatAnchorDay: 99, repeatAnchorMonth: 13 },
        { id: 'b', title: 'Год', date: '2024-02-29', repeat: 'yearly', repeatAnchorMonth: 7 },
        { id: 'c', title: 'День', date: '2026-01-31', repeat: 'daily', repeatAnchorDay: 31 },
      ],
    });
    const p = parseCoachPlanner(raw);
    expect(p.items.find((t) => t.id === 'a')).toMatchObject({ repeatAnchorDay: 31 });
    expect(p.items.find((t) => t.id === 'a')?.repeatAnchorMonth).toBeUndefined();
    expect(p.items.find((t) => t.id === 'b')).toMatchObject({ repeatAnchorDay: 29, repeatAnchorMonth: 7 });
    expect(p.items.find((t) => t.id === 'c')?.repeatAnchorDay).toBeUndefined();
    expect(p.items.find((t) => t.id === 'c')?.repeatAnchorMonth).toBeUndefined();
  });

  it('смена даты в updateCoachTask пересчитывает якорь; без смены даты — сохраняет', () => {
    let s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Платёж', date: '2026-01-31', repeat: 'monthly' },
      { id: 'm', now: NOW },
    ).store;
    s = updateCoachTask(s, 'm', { date: '2026-03-15' }, { now: NOW });
    expect(s.items[0].repeatAnchorDay).toBe(15);

    let same = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Платёж', date: '2026-01-31', repeat: 'monthly' },
      { id: 'm', now: NOW },
    ).store;
    same = updateCoachTask(same, 'm', { title: 'Платёж 2' }, { now: NOW });
    expect(same.items[0].repeatAnchorDay).toBe(31);
  });

  it('skipCoachRepeat сохраняет якорь', () => {
    let s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Платёж', date: '2026-01-31', repeat: 'monthly' },
      { id: 'm', now: NOW },
    ).store;
    s = skipCoachRepeat(s, 'm', { now: NOW, today: '2026-01-31' });
    expect(s.items[0]).toMatchObject({ date: '2026-02-28', repeatAnchorDay: 31 });
    s = skipCoachRepeat(s, 'm', { now: NOW, today: '2026-02-28' });
    expect(s.items[0]).toMatchObject({ date: '2026-03-31', repeatAnchorDay: 31 });
  });

  it('смена даты в occurrence с выбранным monthly берёт якорь от новой даты', () => {
    const { store, t2Id } = seedDailySeries();
    const next = updateCoachTaskWithScope(store, t2Id, { date: '2026-01-31', repeat: 'monthly' }, 'occurrence', {
      now: NOW,
    });
    const edited = next.items.find((t) => t.id === t2Id)!;
    expect(edited).toMatchObject({ date: '2026-01-31', repeat: 'monthly', repeatAnchorDay: 31 });
    expect(edited.spawnedFrom).toBeUndefined();
  });
});

describe('просроченные повторяющиеся задачи', () => {
  it('daily: первое вхождение строго после сегодня (в т.ч. сегодня-1 → завтра)', () => {
    const s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: '2026-11-01', repeat: 'daily' },
      { id: 't', now: NOW },
    ).store;
    const done = completeCoachTask(s, 't', { now: NOW, today: '2026-11-10' });
    expect(done.items.find((t) => t.spawnedFrom === 't')?.date).toBe('2026-11-11');

    const yesterday = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: '2026-11-09', repeat: 'daily' },
      { id: 'y', now: NOW },
    ).store;
    // 10 ноября — сегодня (не строго после), значит следующее — 11 ноября.
    expect(
      completeCoachTask(yesterday, 'y', { now: NOW, today: '2026-11-10' }).items.find((t) => t.spawnedFrom === 'y')
        ?.date,
    ).toBe('2026-11-11');
  });

  it('weekly сохраняет фазу: вс 1 ноя, сегодня 10 ноя → вс 15 ноя, а не 17 ноя', () => {
    const s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Длинная', date: '2026-11-01', repeat: 'weekly' },
      { id: 'w', now: NOW },
    ).store;
    const done = completeCoachTask(s, 'w', { now: NOW, today: '2026-11-10' });
    expect(done.items.find((t) => t.spawnedFrom === 'w')?.date).toBe('2026-11-15');
  });

  it('monthly с якорем 31 не перепрыгивает ещё будущее 31 марта', () => {
    const s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Платёж', date: '2026-01-31', repeat: 'monthly' },
      { id: 'm', now: NOW },
    ).store;
    const done = completeCoachTask(s, 'm', { now: NOW, today: '2026-03-05' });
    const child = done.items.find((t) => t.spawnedFrom === 'm')!;
    expect(child.date).toBe('2026-03-31');
    expect(child.repeatAnchorDay).toBe(31);
  });

  it('yearly 29 фев не пропускает 28 фев 2025 при закрытии 10 янв 2025', () => {
    const s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Годовщина', date: '2024-02-29', repeat: 'yearly' },
      { id: 'y', now: NOW },
    ).store;
    const done = completeCoachTask(s, 'y', { now: NOW, today: '2025-01-10' });
    const child = done.items.find((t) => t.spawnedFrom === 'y')!;
    expect(child).toMatchObject({ date: '2025-02-28', repeatAnchorDay: 29, repeatAnchorMonth: 2 });
  });

  it('сегодня и будущее считаются как раньше', () => {
    const todayTask = addCoachTask(
      emptyCoachPlanner(),
      { title: 'A', date: '2026-11-10', repeat: 'daily' },
      { id: 'a', now: NOW },
    ).store;
    expect(
      completeCoachTask(todayTask, 'a', { now: NOW, today: '2026-11-10' }).items.find((t) => t.spawnedFrom === 'a')
        ?.date,
    ).toBe('2026-11-11');

    const futureTask = addCoachTask(
      emptyCoachPlanner(),
      { title: 'B', date: '2026-11-20', repeat: 'daily' },
      { id: 'b', now: NOW },
    ).store;
    expect(
      completeCoachTask(futureTask, 'b', { now: NOW, today: '2026-11-10' }).items.find((t) => t.spawnedFrom === 'b')
        ?.date,
    ).toBe('2026-11-21');
  });

  it('skipCoachRepeat: просроченные догоняют до первого > today, будущие — ровно times шагов', () => {
    const s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: '2026-11-01', repeat: 'daily' },
      { id: 't', now: NOW },
    ).store;
    expect(skipCoachRepeat(s, 't', { now: NOW, today: '2026-11-10' }).items[0].date).toBe('2026-11-11');
    // Догон уже занял 10 шагов (>= times=2), но в прошлое не уходим.
    expect(skipCoachRepeat(s, 't', { now: NOW, today: '2026-11-10', times: 2 }).items[0].date).toBe('2026-11-11');

    const weekly = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Длинная', date: '2026-11-01', repeat: 'weekly' },
      { id: 'w', now: NOW },
    ).store;
    expect(skipCoachRepeat(weekly, 'w', { now: NOW, today: '2026-11-10' }).items[0].date).toBe('2026-11-15');
    expect(skipCoachRepeat(weekly, 'w', { now: NOW, today: '2026-11-10', times: 3 }).items[0].date).toBe('2026-11-22');

    const monthly = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Платёж', date: '2026-01-31', repeat: 'monthly' },
      { id: 'm', now: NOW },
    ).store;
    expect(skipCoachRepeat(monthly, 'm', { now: NOW, today: '2026-03-05' }).items[0].date).toBe('2026-03-31');

    const yearly = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Годовщина', date: '2024-02-29', repeat: 'yearly' },
      { id: 'y', now: NOW },
    ).store;
    expect(skipCoachRepeat(yearly, 'y', { now: NOW, today: '2025-01-10' }).items[0]).toMatchObject({
      date: '2025-02-28',
      repeatAnchorDay: 29,
      repeatAnchorMonth: 2,
    });

    const yesterday = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: '2026-11-09', repeat: 'daily' },
      { id: 'd', now: NOW },
    ).store;
    expect(skipCoachRepeat(yesterday, 'd', { now: NOW, today: '2026-11-10' }).items[0].date).toBe('2026-11-11');

    const future = addCoachTask(
      emptyCoachPlanner(),
      { title: 'B', date: '2026-11-20', repeat: 'weekly' },
      { id: 'b', now: NOW },
    ).store;
    expect(skipCoachRepeat(future, 'b', { now: NOW, today: '2026-11-10' }).items[0].date).toBe('2026-11-27');
    expect(skipCoachRepeat(future, 'b', { now: NOW, today: '2026-11-10', times: 2 }).items[0].date).toBe('2026-12-04');
  });

  it('по умолчанию today = localIsoDate(): давняя задача догоняется до завтра, а не в прошлое', () => {
    const today = localIsoDate();
    const s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Давно', date: shiftIsoDate(today, -400), repeat: 'daily' },
      { id: 'old', now: NOW },
    ).store;
    const done = completeCoachTask(s, 'old', { now: NOW });
    expect(done.items.find((t) => t.spawnedFrom === 'old')?.date).toBe(shiftIsoDate(today, 1));
    expect(skipCoachRepeat(s, 'old', { now: NOW }).items[0].date).toBe(shiftIsoDate(today, 1));
  });

  it('фиксированный шаг догоняется арифметикой: 2000 → 2099 не упирается в лимит шагов', () => {
    const s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Очень давно', date: '2000-01-01', repeat: 'daily' },
      { id: 'old', now: NOW },
    ).store;
    const done = completeCoachTask(s, 'old', { now: NOW, today: '2099-12-31' });
    expect(done.items.find((t) => t.spawnedFrom === 'old')?.date).toBe('2100-01-01');
    expect(skipCoachRepeat(s, 'old', { now: NOW, today: '2099-12-31' }).items[0].date).toBe('2100-01-01');
  });
});

describe('снятие галочки: чистка вхождения на следующий день', () => {
  it('снятие галочки на следующий день убирает нетронутого ребёнка; повторная отметка не плодит форк', () => {
    let s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: '2026-12-19', repeat: 'daily' },
      { id: 'p', now: NOW },
    ).store;
    s = completeCoachTask(s, 'p', { now: NOW, today: '2026-12-19' });
    const child = s.items.find((t) => t.spawnedFrom === 'p')!;
    expect(child).toMatchObject({ date: '2026-12-20', spawnedFor: '2026-12-20' });

    // На следующий день снимаем галочку с родителя — хвост 20 декабря не остаётся сиротой.
    s = completeCoachTask(s, 'p', { now: NOW, today: '2026-12-20' });
    expect(s.items.map((t) => t.id)).toEqual(['p']);
    expect(s.items[0]).toMatchObject({ done: false });

    // Повторная отметка на 20 декабря: одно вхождение 21 декабря, без форка.
    s = completeCoachTask(s, 'p', { now: NOW, today: '2026-12-20' });
    expect(s.items).toHaveLength(2);
    const children = s.items.filter((t) => t.spawnedFrom === 'p');
    expect(children).toHaveLength(1);
    expect(children[0].date).toBe('2026-12-21');
  });

  it('просроченный родитель: снятие галочки убирает догоняющее вхождение, повторная отметка не плодит дубль', () => {
    let s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: '2026-12-01', repeat: 'daily' },
      { id: 'p', now: NOW },
    ).store;
    s = completeCoachTask(s, 'p', { now: NOW, today: '2026-12-19' });
    const child = s.items.find((t) => t.spawnedFrom === 'p')!;
    expect(child).toMatchObject({ date: '2026-12-20', spawnedFor: '2026-12-20' });

    // На следующий день снимаем галочку: догоняющий хвост 20 декабря уходит.
    s = completeCoachTask(s, 'p', { now: NOW, today: '2026-12-20' });
    expect(s.items.map((t) => t.id)).toEqual(['p']);
    expect(s.items[0]).toMatchObject({ done: false });

    // Повторная отметка позже: ровно одно вхождение, без форка.
    s = completeCoachTask(s, 'p', { now: NOW, today: '2026-12-21' });
    expect(s.items).toHaveLength(2);
    const children = s.items.filter((t) => t.spawnedFrom === 'p');
    expect(children).toHaveLength(1);
    expect(children[0]).toMatchObject({ date: '2026-12-22', spawnedFor: '2026-12-22' });
  });

  it('spawnedFor переживает сериализацию и сбрасывается при переносе/пропуске/отвязке', () => {
    let s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: '2026-12-19', repeat: 'daily' },
      { id: 'p', now: NOW },
    ).store;
    s = completeCoachTask(s, 'p', { now: NOW, today: '2026-12-19' });
    const child = s.items.find((t) => t.spawnedFrom === 'p')!;
    expect(child.spawnedFor).toBe('2026-12-20');

    const parsed = parseCoachPlanner(serializeCoachPlanner(s));
    expect(parsed.items.find((t) => t.id === child.id)?.spawnedFor).toBe('2026-12-20');

    // Правка без смены даты цель порождения не трогает.
    const renamed = updateCoachTask(s, child.id, { title: 'Кардио (лёгкое)' }, { now: NOW });
    expect(renamed.items.find((t) => t.id === child.id)?.spawnedFor).toBe('2026-12-20');

    const moved = updateCoachTask(s, child.id, { date: '2026-12-22' }, { now: NOW });
    expect(moved.items.find((t) => t.id === child.id)?.spawnedFor).toBeUndefined();
    const moved2 = moveCoachTask(s, child.id, '2026-12-22', { now: NOW });
    expect(moved2.items.find((t) => t.id === child.id)?.spawnedFor).toBeUndefined();
    const skipped = skipCoachRepeat(s, child.id, { now: NOW, today: '2026-12-20' });
    expect(skipped.items.find((t) => t.id === child.id)).toMatchObject({ date: '2026-12-21' });
    expect(skipped.items.find((t) => t.id === child.id)?.spawnedFor).toBeUndefined();

    const detached = updateCoachTask(s, child.id, { repeat: 'none' }, { now: NOW });
    expect(detached.items.find((t) => t.id === child.id)?.spawnedFrom).toBeUndefined();
    expect(detached.items.find((t) => t.id === child.id)?.spawnedFor).toBeUndefined();
  });

  it('правка ребёнка (пин/время/заметка) защищает его от чистки при снятии галочки', () => {
    const mutations: Array<[string, (store: CoachPlannerStore, childId: string) => CoachPlannerStore]> = [
      ['pin', (store, childId) => setCoachTaskPinned(store, childId, true)],
      ['time', (store, childId) => updateCoachTask(store, childId, { time: '09:00' }, { now: NOW })],
      ['note', (store, childId) => updateCoachTask(store, childId, { note: 'изменено' }, { now: NOW })],
    ];
    for (const [name, mutate] of mutations) {
      let s = addCoachTask(
        emptyCoachPlanner(),
        { title: 'Кардио', date: '2026-12-19', repeat: 'daily' },
        { id: 'p', now: NOW },
      ).store;
      s = completeCoachTask(s, 'p', { now: NOW, today: '2026-12-19' });
      const child = s.items.find((t) => t.spawnedFrom === 'p')!;
      s = mutate(s, child.id);
      s = completeCoachTask(s, 'p', { now: NOW, today: '2026-12-20' });
      expect(s.items, name).toHaveLength(2);
      expect(
        s.items.find((t) => t.spawnedFrom === 'p'),
        name,
      ).toBeDefined();
    }
  });

  it('изменённого внука чистка не стирает, даже если его родитель удаляется', () => {
    let s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: '2026-12-19', repeat: 'daily' },
      { id: 'p', now: NOW },
    ).store;
    s = completeCoachTask(s, 'p', { now: NOW, today: '2026-12-19' });
    const c = s.items.find((t) => t.spawnedFrom === 'p')!;
    s = completeCoachTask(s, c.id, { now: NOW, today: '2026-12-20' });
    const g = s.items.find((t) => t.spawnedFrom === c.id)!;
    expect(g).toMatchObject({ date: '2026-12-21', spawnedFor: '2026-12-21' });

    // Правим внука и снимаем галочку с ребёнка: изменённый внук остаётся.
    s = updateCoachTask(s, g.id, { note: 'важное' }, { now: NOW });
    s = completeCoachTask(s, c.id, { now: NOW, today: '2026-12-20' });
    expect(s.items.find((t) => t.id === g.id)?.note).toBe('важное');
    expect(s.items.find((t) => t.id === c.id)?.done).toBe(false);

    // Теперь снимаем галочку с родителя: нетронутый c удаляется, а изменённый g — нет.
    s = completeCoachTask(s, 'p', { now: NOW, today: '2026-12-20' });
    expect(s.items.find((t) => t.id === c.id)).toBeUndefined();
    expect(s.items.find((t) => t.id === g.id)).toMatchObject({ note: 'важное' });
  });

  it('сдвинутого ребёнка и ребёнка с изменённым чеклистом чистка не стирает', () => {
    // Сдвинутый ребёнок: дата отличается от ожидаемого следующего вхождения.
    let moved = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: '2026-12-19', repeat: 'daily' },
      { id: 'm', now: NOW },
    ).store;
    moved = completeCoachTask(moved, 'm', { now: NOW, today: '2026-12-19' });
    const movedChild = moved.items.find((t) => t.spawnedFrom === 'm')!;
    moved = moveCoachTask(moved, movedChild.id, '2026-12-22', { now: NOW });
    moved = completeCoachTask(moved, 'm', { now: NOW, today: '2026-12-20' });
    expect(moved.items).toHaveLength(2);
    expect(moved.items.find((t) => t.id === movedChild.id)?.date).toBe('2026-12-22');

    // Тронутый чеклист ребёнка — тоже правка человека.
    let sub = addCoachTask(
      emptyCoachPlanner(),
      {
        title: 'Кардио',
        date: '2026-12-19',
        repeat: 'daily',
        subtasks: [{ id: 's1', title: 'Разминка', done: true }],
      },
      { id: 'q', now: NOW },
    ).store;
    sub = completeCoachTask(sub, 'q', { now: NOW, today: '2026-12-19' });
    const subChild = sub.items.find((t) => t.spawnedFrom === 'q')!;
    sub = toggleCoachSubtask(sub, subChild.id, 's1');
    sub = completeCoachTask(sub, 'q', { now: NOW, today: '2026-12-20' });
    expect(sub.items).toHaveLength(2);
    expect(sub.items.find((t) => t.id === subChild.id)).toBeDefined();
  });

  it('legacy-вхождение без spawnedFor: нетронутое чистится по шагу от родителя, сдвинутое — остаётся', () => {
    const legacy: CoachPlannerStore = {
      version: 1,
      items: [
        baseTask({ id: 'p', date: '2026-12-19', repeat: 'daily', done: true }),
        baseTask({ id: 'c', date: '2026-12-20', repeat: 'daily', spawnedFrom: 'p' }),
      ],
    };
    const unchecked = completeCoachTask(legacy, 'p', { now: NOW, today: '2026-12-20' });
    expect(unchecked.items.map((t) => t.id)).toEqual(['p']);
    expect(unchecked.items[0].done).toBe(false);

    const moved: CoachPlannerStore = {
      version: 1,
      items: [
        baseTask({ id: 'p', date: '2026-12-19', repeat: 'daily', done: true }),
        baseTask({ id: 'c', date: '2026-12-22', repeat: 'daily', spawnedFrom: 'p' }),
      ],
    };
    const kept = completeCoachTask(moved, 'p', { now: NOW, today: '2026-12-20' });
    expect(kept.items.map((t) => t.id)).toEqual(['p', 'c']);
  });
});

describe('порождение вхождения: коллизии и идемпотентность', () => {
  it('чужая ручная задача с тем же названием/датой/списком не блокирует серию', () => {
    let s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: '2026-11-04', repeat: 'daily', list: 'health' },
      { id: 't', now: NOW },
    ).store;
    s = addCoachTask(s, { title: 'Кардио', date: '2026-11-05', list: 'health' }, { id: 'manual', now: NOW }).store;
    const done = completeCoachTask(s, 't', { now: NOW, today: '2026-11-04' });
    expect(done.items).toHaveLength(3);
    const spawned = done.items.find((t) => t.spawnedFrom === 't')!;
    expect(spawned).toMatchObject({ date: '2026-11-05', title: 'Кардио', list: 'health' });
    expect(spawned.id).not.toBe('manual');
  });

  it('своё вхождение (и потомок в той же цепочке) на целевую дату блокирует дубль', () => {
    const chain: CoachPlannerStore = {
      version: 1,
      items: [
        baseTask({ id: 't', title: 'Серия', date: '2026-11-04', repeat: 'daily' }),
        // Прямой ребёнок сдвинут, а на целевую дату приходится его потомок.
        baseTask({ id: 'c', title: 'Серия', date: '2026-11-06', repeat: 'daily', done: true, spawnedFrom: 't' }),
        baseTask({ id: 'g', title: 'Серия', date: '2026-11-05', repeat: 'daily', spawnedFrom: 'c' }),
      ],
    };
    const done = completeCoachTask(chain, 't', { now: NOW, today: '2026-11-04' });
    expect(done.items).toHaveLength(3);
    expect(done.items.some((t) => t.date === '2026-11-05' && t.spawnedFrom === 't')).toBe(false);
  });

  it('новое вхождение получает уникальный id даже при совпадении с шаблоном', () => {
    const store: CoachPlannerStore = {
      version: 1,
      items: [
        baseTask({ id: 't', title: 'Кардио', date: '2026-11-04', repeat: 'daily' }),
        baseTask({ id: 't_20261104100000_3_r', title: 'Занято', date: '2026-11-20' }),
      ],
    };
    const done = completeCoachTask(store, 't', { now: NOW, today: '2026-11-04' });
    const spawned = done.items.find((t) => t.spawnedFrom === 't')!;
    expect(spawned.id).not.toBe('t_20261104100000_3_r');
    expect(new Set(done.items.map((t) => t.id)).size).toBe(done.items.length);
  });

  it(`лимит ${COACH_PLANNER_MAX} не даёт выйти за границу, но задача закрывается`, () => {
    const items: CoachTask[] = [baseTask({ id: 't', title: 'Кардио', date: '2026-11-04', repeat: 'daily' })];
    for (let i = 1; i < COACH_PLANNER_MAX; i += 1) items.push(baseTask({ id: `p${i}`, date: '2026-11-20' }));
    const done = completeCoachTask({ version: 1, items }, 't', { now: NOW, today: '2026-11-04' });
    expect(done.items).toHaveLength(COACH_PLANNER_MAX);
    expect(done.items.find((t) => t.id === 't')?.done).toBe(true);
    expect(done.items.some((t) => t.spawnedFrom === 't')).toBe(false);
  });
});

describe('updateCoachTaskWithScope: выбранный повтор и теги серии', () => {
  it('occurrence с другим не-none повтором отцепляет вхождение и заводит свою серию', () => {
    const { store, t2Id, t3Id } = seedDailySeries();
    const next = updateCoachTaskWithScope(store, t2Id, { repeat: 'weekly', title: 'Своя серия' }, 'occurrence', {
      now: NOW,
    });
    const edited = next.items.find((t) => t.id === t2Id)!;
    expect(edited).toMatchObject({ repeat: 'weekly', title: 'Своя серия' });
    expect(coachTaskRepeat(edited)).toBe('weekly');
    expect(edited.spawnedFrom).toBeUndefined();
    // Старая серия потеряла вхождение, потомки остались с ним.
    expect(coachTaskSeriesIds(next, 't1')).toEqual(['t1']);
    expect(coachTaskSeriesIds(next, t2Id).sort()).toEqual([t2Id, t3Id].sort());
    expect(next.items.find((t) => t.id === 't1')).toEqual(store.items.find((t) => t.id === 't1'));
  });

  it('occurrence с тем же повтором по-прежнему снимает повтор и отцепляет', () => {
    const { store, t2Id } = seedDailySeries();
    const next = updateCoachTaskWithScope(store, t2Id, { repeat: 'daily', title: 'X' }, 'occurrence', {
      now: NOW,
    });
    const edited = next.items.find((t) => t.id === t2Id)!;
    expect(coachTaskRepeat(edited)).toBe('none');
    expect(edited.spawnedFrom).toBeUndefined();
    expect(edited.title).toBe('X');
  });

  it('series распространяет теги, сохраняя даты, галочки и порядок вхождений', () => {
    const { store, t2Id, t3Id } = seedDailySeries();
    // Разные ручные порядки у вхождений: правка серии не должна их перетирать.
    let seeded = updateCoachTask(store, 't1', { order: 2 }, { now: NOW });
    seeded = updateCoachTask(seeded, t2Id, { order: 0 }, { now: NOW });
    seeded = updateCoachTask(seeded, t3Id, { order: 1 }, { now: NOW });
    const next = updateCoachTaskWithScope(seeded, t2Id, { tags: ['дом', '#утро'], priority: 'high' }, 'series', {
      now: NOW,
    });
    for (const id of ['t1', t2Id, t3Id]) {
      const t = next.items.find((x) => x.id === id)!;
      expect(coachTaskTags(t)).toEqual(['дом', 'утро']);
      expect(t.priority).toBe('high');
    }
    expect(next.items.find((t) => t.id === 't1')!).toMatchObject({ date: TODAY, done: true, order: 2 });
    expect(next.items.find((t) => t.id === t2Id)!).toMatchObject({ date: '2026-11-05', done: true, order: 0 });
    expect(next.items.find((t) => t.id === t3Id)!).toMatchObject({ date: '2026-11-06', done: false, order: 1 });

    const cleared = updateCoachTaskWithScope(next, t2Id, { tags: [] }, 'series', { now: NOW });
    for (const id of ['t1', t2Id, t3Id]) {
      expect(coachTaskTags(cleared.items.find((x) => x.id === id)!)).toEqual([]);
    }
  });
});

describe('removeCoachTaskWithScope', () => {
  it('occurrence удаляет вхождение и переподвешивает прямых детей к родителю', () => {
    const { store, t2Id, t3Id } = seedDailySeries();
    const withExtra = addCoachTask(store, { title: 'Отдельная', date: TODAY }, { id: 'x', now: NOW }).store;
    const next = removeCoachTaskWithScope(withExtra, t2Id, 'occurrence');
    expect(next.items.map((t) => t.id).sort()).toEqual(['t1', t3Id, 'x'].sort());
    const t3 = next.items.find((t) => t.id === t3Id)!;
    expect(t3.spawnedFrom).toBe('t1');
    expect(t3.date).toBe('2026-11-06');
    // Серия t1 → t3 не распалась.
    expect(coachTaskSeriesIds(next, 't1').sort()).toEqual(['t1', t3Id].sort());
  });

  it('occurrence корня убирает spawnedFrom у детей, серия продолжается с них', () => {
    const { store, t2Id, t3Id } = seedDailySeries();
    const withExtra = addCoachTask(store, { title: 'Отдельная', date: TODAY }, { id: 'x', now: NOW }).store;
    const next = removeCoachTaskWithScope(withExtra, 't1', 'occurrence');
    expect(next.items.map((t) => t.id).sort()).toEqual([t2Id, t3Id, 'x'].sort());
    expect(next.items.find((t) => t.id === t2Id)?.spawnedFrom).toBeUndefined();
    expect(coachTaskSeriesIds(next, t2Id).sort()).toEqual([t2Id, t3Id].sort());
  });

  it('occurrence листа удаляет только его', () => {
    const { store, t2Id, t3Id } = seedDailySeries();
    const next = removeCoachTaskWithScope(store, t3Id, 'occurrence');
    expect(next.items.map((t) => t.id).sort()).toEqual(['t1', t2Id].sort());
    expect(next.items.find((t) => t.id === t2Id)?.spawnedFrom).toBe('t1');
  });

  it('series удаляет все вхождения серии, не трогая чужие задачи', () => {
    const { store, t2Id, t3Id } = seedDailySeries();
    const withExtra = addCoachTask(store, { title: 'Отдельная', date: TODAY }, { id: 'x', now: NOW }).store;
    const next = removeCoachTaskWithScope(withExtra, t2Id, 'series');
    expect(next.items.map((t) => t.id)).toEqual(['x']);
    expect(next.items.some((t) => [t2Id, t3Id].includes(t.id))).toBe(false);
  });

  it('неизвестный id — тот же store; removeCoachTask не переподвешивает', () => {
    const { store, t2Id, t3Id } = seedDailySeries();
    expect(removeCoachTaskWithScope(store, 'нет', 'occurrence')).toBe(store);
    expect(removeCoachTaskWithScope(store, 'нет', 'series')).toBe(store);
    const removed = removeCoachTask(store, t2Id);
    expect(removed.items.find((t) => t.id === t3Id)?.spawnedFrom).toBe(t2Id);
  });
});

describe('writeCoachFiltersChecked', () => {
  const filters = addCoachFilter(emptyCoachFilters(), { name: 'Анализы', tags: ['анализы'] }, { id: 'f1' }).store;

  it('рабочее хранилище — true и обратное чтение', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };
    expect(writeCoachFiltersChecked(storage, filters)).toBe(true);
    expect(readCoachFilters(storage).items[0]).toMatchObject({ id: 'f1', name: 'Анализы' });
  });

  it('квота/исключение — false, без падения', () => {
    const quota = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(writeCoachFiltersChecked(quota, filters)).toBe(false);
    // Старая обёртка по-прежнему возвращает store и не бросает.
    expect(writeCoachFilters(quota, filters)).toBe(filters);
  });

  it('молча потерянная запись ловится обратным чтением', () => {
    const silent = {
      getItem: () => null,
      setItem: () => {
        /* ничего не сохранил */
      },
    };
    expect(writeCoachFiltersChecked(silent, filters)).toBe(false);
  });

  it('без getItem проверяется только отсутствие исключения; null — false', () => {
    const map = new Map<string, string>();
    const setOnly = {
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };
    expect(writeCoachFiltersChecked(setOnly, filters)).toBe(true);
    expect(writeCoachFiltersChecked(null, filters)).toBe(false);
  });
});
