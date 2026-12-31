/**
 * desktop-home.test.tsx — домашний «Пульт» Windows-десктопа.
 * Проверяет приветствие, KPI (count-up), напоминания, недельный график со
 * спарклайном, последнюю тренировку, контроль рисков, быстрые действия,
 * пустой снимок, ошибку загрузки с retry, EN-локаль и обновление по
 * focus/интервалу 60 с.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react';

vi.mock('../../core/desktop-home-data', () => ({
  loadDesktopHomeData: vi.fn(),
}));

import { setLocale } from '../../data/interactions-labels';
import { loadDesktopHomeData, type DesktopHomeData } from '../../core/desktop-home-data';
import { DEFAULT_HOME_LAYOUT, HOME_LAYOUT_STORAGE_KEY } from '../../core/desktop-home-layout';
import { DesktopHome } from '../desktop/DesktopHome';

const mockedLoad = vi.mocked(loadDesktopHomeData);

const TODAY = '2026-11-23'; // понедельник, локальная дата

function makeRichData(overrides: Partial<DesktopHomeData> = {}): DesktopHomeData {
  return {
    date: TODAY,
    greetingKey: 'morning',
    name: 'Алексей',
    macros: { date: TODAY, kcal: 1840.4, protein: 132.6, fat: 58.2, carbs: 190.5, waterMl: 1200, entries: 3 },
    workout: {
      weekSessions: 3,
      weekVolumeKg: 12450,
      trainedToday: true,
      lastSession: { date: TODAY, focus: 'Грудь и трицепс', totalVolume: 5200.6, durationMin: 62 },
    },
    reminders: [
      { time: '07:30', title: 'Взвешивание', kind: 'weigh' },
      { time: '08:00', title: 'Завтрак', kind: 'meal' },
      { time: '', title: 'Инъекция', kind: 'injection' },
    ],
    alerts: { activeSymptoms: 2, adherence7d: 75, drugWarnings: 2, drugHigh: 1 },
    streakDays: 5,
    weekKcal: [2100, 0, 1800, 1950, 2200, 2000, 1840],
    weekProtein: [140, 0, 120, 130, 150, 138, 133],
    ...overrides,
  };
}

function makeEmptyData(overrides: Partial<DesktopHomeData> = {}): DesktopHomeData {
  return {
    date: TODAY,
    greetingKey: 'night',
    name: '',
    macros: { date: TODAY, kcal: 0, protein: 0, fat: 0, carbs: 0, waterMl: 0, entries: 0 },
    workout: { weekSessions: 0, weekVolumeKg: 0, trainedToday: false, lastSession: null },
    reminders: [],
    alerts: { activeSymptoms: 0, adherence7d: 0, drugWarnings: 0, drugHigh: 0 },
    streakDays: 0,
    weekKcal: [0, 0, 0, 0, 0, 0, 0],
    weekProtein: [0, 0, 0, 0, 0, 0, 0],
    ...overrides,
  };
}

/** Нормализует неразрывные пробелы (ru-RU разделитель тысяч) и переносы. */
function norm(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/[\u00A0\u202F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function setup(data: DesktopHomeData = makeRichData()) {
  mockedLoad.mockReturnValue(data);
  const onNavigate = vi.fn();
  const view = render(<DesktopHome onNavigate={onNavigate} />);
  return { onNavigate, ...view };
}

function kpiCard(container: HTMLElement, id: string): HTMLElement {
  const el = container.querySelector(`.d-kpi[data-kpi="${id}"]`);
  if (!el) throw new Error(`KPI ${id} не найден`);
  return el as HTMLElement;
}

function kpiValue(container: HTMLElement, id: string): string {
  return norm(kpiCard(container, id).querySelector('.d-kpi-value')?.textContent);
}

function kpiSub(container: HTMLElement, id: string): string {
  return norm(kpiCard(container, id).querySelector('.d-kpi-sub')?.textContent);
}

function controlValue(card: HTMLElement, label: string): string {
  const rows = Array.from(card.querySelectorAll('.d-control-row'));
  const row = rows.find((r) => r.querySelector('dt')?.textContent === label);
  if (!row) throw new Error(`Строка контроля «${label}» не найдена`);
  return norm(row.querySelector('dd')?.textContent);
}

beforeEach(() => {
  mockedLoad.mockReset();
  mockedLoad.mockReturnValue(makeRichData());
  localStorage.removeItem(HOME_LAYOUT_STORAGE_KEY);
  // Детерминированные синхронные проверки: reduced-motion отключает count-up
  // (useCountUp сразу возвращает целевое значение). Анимацию проверяет тест 30.
  document.documentElement.setAttribute('data-motion', 'reduced');
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  localStorage.removeItem(HOME_LAYOUT_STORAGE_KEY);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-motion');
  setLocale('ru');
});

describe('DesktopHome: шапка и приветствие', () => {
  it('1. показывает приветствие, имя, дату в eyebrow, подзаголовок и data-desktop="home"', () => {
    const { container } = setup();
    expect(container.querySelector('[data-desktop="home"]')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Доброе утро, Алексей');
    expect(container.querySelector('.d-home-eyebrow')?.textContent).toBe('ПУЛЬТ · Пн, 23 ноября');
    expect(container.querySelector('.d-home-sub')?.textContent).toBe(
      'Короткая сводка дня: питание, тренировки, напоминания и контроль.',
    );
  });

  it.each([
    ['morning', 'Доброе утро'],
    ['day', 'Добрый день'],
    ['evening', 'Добрый вечер'],
    ['night', 'Доброй ночи'],
  ] as const)('2. greetingKey=%s → «%s» и запасное имя «атлет»', (greetingKey, greeting) => {
    setup(makeRichData({ greetingKey, name: '' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`${greeting}, атлет`);
  });

  it('3. кнопки шапки вызывают onNavigate("add-meal" | "training" | "labs")', () => {
    const { container, onNavigate } = setup();
    const actions = container.querySelector('.d-home-head-actions') as HTMLElement;
    const buttons = within(actions).getAllByRole('button');
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['+ Записать приём пищи', 'Тренировка', 'Анализы']);
    for (const button of buttons) expect(button.getAttribute('type')).toBe('button');

    fireEvent.click(buttons[0]);
    fireEvent.click(buttons[1]);
    fireEvent.click(buttons[2]);
    expect(onNavigate.mock.calls).toEqual([['add-meal'], ['training'], ['labs']]);
  });

  it('19. строка статуса: role="group" + aria-label, 4 чипа с реальными числами, в пустом снимке — честные нули', () => {
    const { container } = setup();
    const status = container.querySelector('.d-home-status') as HTMLElement;
    expect(status).not.toBeNull();
    expect(status.getAttribute('role')).toBe('group');
    expect(status.getAttribute('aria-label')).toBe('Сводка дня');
    expect(screen.getByRole('group', { name: 'Сводка дня' })).toBe(status);
    const chips = Array.from(status.querySelectorAll('.d-chip')).map((el) => norm(el.textContent));
    expect(chips).toEqual([
      'Серия: 5 дней',
      'Приверженность: 75%',
      'Тренировок на неделе: 3',
      'Объём недели: 12 450 кг',
    ]);
    expect(container.querySelector('.d-home-head-text > .d-home-status')).toBe(status);
    cleanup();

    const empty = setup(makeEmptyData()).container;
    const emptyChips = Array.from(empty.querySelectorAll('.d-home-status .d-chip')).map((el) => norm(el.textContent));
    expect(emptyChips).toEqual([
      'Серия: 0 дней',
      'Приверженность: 0%',
      'Тренировок на неделе: 0',
      'Объём недели: 0 кг',
    ]);
  });
});

describe('DesktopHome: ключевые показатели', () => {
  it('4. рисует 6 KPI с числами, единицами и подписями', () => {
    const { container } = setup();
    expect(screen.getByRole('region', { name: 'Ключевые показатели' })).not.toBeNull();
    expect(container.querySelectorAll('.d-kpi')).toHaveLength(6);
    expect(Array.from(container.querySelectorAll('.d-kpi')).map((el) => el.getAttribute('data-kpi'))).toEqual([
      'kcal',
      'protein',
      'water',
      'workouts',
      'adherence',
      'symptoms',
    ]);

    expect(kpiCard(container, 'kcal').querySelector('.d-kpi-label')?.textContent).toBe('Калории');
    expect(kpiValue(container, 'kcal')).toBe('1840 ккал');
    expect(kpiSub(container, 'kcal')).toBe('3 записи');
    expect(kpiCard(container, 'kcal').querySelector('.d-num')?.textContent).toBe('1840');

    expect(kpiCard(container, 'protein').querySelector('.d-kpi-label')?.textContent).toBe('Белок');
    expect(kpiValue(container, 'protein')).toBe('133 г');
    expect(kpiSub(container, 'protein')).toBe('Жиры 58 г · Углеводы 191 г');

    expect(kpiValue(container, 'water')).toBe('1,2 л');
    expect(kpiSub(container, 'water')).toBe('за сегодня');

    expect(kpiCard(container, 'workouts').querySelector('.d-kpi-label')?.textContent).toBe('Тренировки');
    expect(kpiValue(container, 'workouts')).toBe('3 тренировки');
    expect(kpiSub(container, 'workouts')).toBe('Объём: 12 450 кг · сегодня тренировка');

    expect(kpiValue(container, 'adherence')).toBe('75%');
    expect(kpiSub(container, 'adherence')).toBe('за 7 дней');

    expect(kpiCard(container, 'symptoms').querySelector('.d-kpi-label')?.textContent).toBe('Симптомы');
    expect(kpiValue(container, 'symptoms')).toBe('2 симптома');
    expect(kpiSub(container, 'symptoms')).toBe('сейчас');
  });

  it('5. воду <1000 мл показывает в миллилитрах, ≥1000 мл — в литрах', () => {
    const first = setup(makeRichData({ macros: { ...makeRichData().macros, waterMl: 850 } }));
    expect(kpiValue(first.container, 'water')).toBe('850 мл');
    cleanup();

    const second = setup(makeRichData({ macros: { ...makeRichData().macros, waterMl: 1000 } }));
    expect(kpiValue(second.container, 'water')).toBe('1 л');
  });

  it('6. согласует падежи числительных в KPI, контроле и последней тренировке', () => {
    const data = makeRichData({
      workout: {
        weekSessions: 1,
        weekVolumeKg: 0,
        trainedToday: false,
        lastSession: { date: '2026-11-22', focus: '', totalVolume: 0, durationMin: 60 },
      },
      alerts: { activeSymptoms: 1, adherence7d: 100, drugWarnings: 5, drugHigh: 0 },
      streakDays: 21,
    });
    const { container } = setup(data);

    expect(kpiValue(container, 'workouts')).toBe('1 тренировка');
    expect(kpiSub(container, 'workouts')).toBe('Объём: 0 кг');
    expect(kpiValue(container, 'symptoms')).toBe('1 симптом');
    expect(kpiValue(container, 'adherence')).toBe('100%');

    const control = container.querySelector('.d-home-control') as HTMLElement;
    expect(controlValue(control, 'Активные симптомы')).toBe('1 симптом');
    expect(controlValue(control, 'Приверженность за 7 дней')).toBe('100%');
    expect(controlValue(control, 'Серия дней с питанием')).toBe('21 день');
    expect(controlValue(control, 'Предупреждения взаимодействий')).toBe('5 предупреждений');

    const last = container.querySelector('.d-home-last') as HTMLElement;
    expect(last.querySelector('.d-last-focus')?.textContent).toBe('Тренировка');
    expect(norm(last.querySelector('.d-last-volume')?.textContent)).toBe('0 кг · 60 минут');
  });

  it('20. KPI: data-tone у всех 6, иконка в .d-kpi-top перед подписью, data-tone симптомов зависит от их наличия', () => {
    const { container } = setup();
    const expectedTones: Record<string, string> = {
      kcal: 'accent',
      protein: 'info',
      water: 'info',
      workouts: 'accent',
      adherence: 'ok',
      symptoms: 'warn',
    };
    for (const [id, tone] of Object.entries(expectedTones)) {
      const card = kpiCard(container, id);
      expect(card.getAttribute('data-tone')).toBe(tone);
      const top = card.querySelector('.d-kpi-top') as HTMLElement;
      expect(top).not.toBeNull();
      expect(top.firstElementChild?.className).toBe('d-kpi-label');
      expect(top.firstElementChild?.textContent).toBe(card.querySelector('.d-kpi-label')?.textContent);
      const icon = top.querySelector(':scope > .d-kpi-icon');
      expect(icon?.getAttribute('aria-hidden')).toBe('true');
      expect(icon?.querySelector('svg')).not.toBeNull();
    }
    cleanup();

    const noSymptoms = setup(
      makeRichData({ alerts: { activeSymptoms: 0, adherence7d: 75, drugWarnings: 2, drugHigh: 1 } }),
    ).container;
    expect(kpiCard(noSymptoms, 'symptoms').getAttribute('data-tone')).toBe('ok');
    cleanup();

    const empty = setup(makeEmptyData()).container;
    expect(kpiCard(empty, 'symptoms').getAttribute('data-tone')).toBe('ok');
    expect(kpiCard(empty, 'adherence').getAttribute('data-tone')).toBe('ok');
  });

  it('21. KPI: шкалы у 4 карточек с честной долей от данных; у воды и симптомов шкалы нет', () => {
    const { container } = setup();
    const expectedPct: Record<string, string> = {
      kcal: '84%',
      protein: '88%',
      workouts: '43%',
      adherence: '75%',
    };
    for (const [id, width] of Object.entries(expectedPct)) {
      const card = kpiCard(container, id);
      const meter = card.querySelector('.d-kpi-meter') as HTMLElement | null;
      expect(meter).not.toBeNull();
      expect(meter?.getAttribute('aria-hidden')).toBe('true');
      const fill = meter?.querySelector('.d-kpi-meter-fill') as HTMLElement | null;
      expect(fill?.style.width).toBe(width);
    }
    for (const id of ['water', 'symptoms']) {
      expect(kpiCard(container, id).querySelector('.d-kpi-meter')).toBeNull();
    }
    cleanup();

    const empty = setup(makeEmptyData()).container;
    for (const id of ['kcal', 'protein', 'workouts', 'adherence']) {
      const fill = kpiCard(empty, id).querySelector('.d-kpi-meter-fill') as HTMLElement | null;
      expect(fill?.style.width).toBe('0%');
    }
  });

  it('22. KPI: доли ограничены 100%, при нулевом делителе — 0%', () => {
    const overflow = setup(
      makeRichData({
        macros: { date: TODAY, kcal: 5000, protein: 500, fat: 100, carbs: 300, waterMl: 0, entries: 5 },
        workout: { weekSessions: 10, weekVolumeKg: 0, trainedToday: false, lastSession: null },
        alerts: { activeSymptoms: 0, adherence7d: 140, drugWarnings: 0, drugHigh: 0 },
      }),
    ).container;
    for (const id of ['kcal', 'protein', 'workouts', 'adherence']) {
      const fill = kpiCard(overflow, id).querySelector('.d-kpi-meter-fill') as HTMLElement | null;
      expect(fill?.style.width).toBe('100%');
    }
    cleanup();

    const noWeek = setup(
      makeRichData({
        macros: { date: TODAY, kcal: 900, protein: 80, fat: 20, carbs: 80, waterMl: 0, entries: 1 },
        weekKcal: [0, 0, 0, 0, 0, 0, 0],
        weekProtein: [0, 0, 0, 0, 0, 0, 0],
      }),
    ).container;
    expect((kpiCard(noWeek, 'kcal').querySelector('.d-kpi-meter-fill') as HTMLElement | null)?.style.width).toBe('0%');
    expect((kpiCard(noWeek, 'protein').querySelector('.d-kpi-meter-fill') as HTMLElement | null)?.style.width).toBe(
      '0%',
    );
  });
});

describe('DesktopHome: напоминания', () => {
  it('7. строки напоминаний идут в переданном порядке, без времени — «—», «Настроить» → notifications', () => {
    const { container, onNavigate } = setup();
    const card = container.querySelector('.d-home-reminders') as HTMLElement;
    expect(within(card).getByRole('heading', { level: 2 }).textContent).toBe('Напоминания на сегодня');

    const rows = Array.from(card.querySelectorAll('.d-reminder-row'));
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.querySelector('.d-reminder-time')?.textContent)).toEqual(['07:30', '08:00', '—']);
    expect(rows.map((r) => r.querySelector('.d-reminder-title')?.textContent)).toEqual([
      'Взвешивание',
      'Завтрак',
      'Инъекция',
    ]);

    const times = Array.from(card.querySelectorAll('.d-reminder-time'));
    expect(times[0].getAttribute('datetime')).toBe('07:30');
    expect(times[2].hasAttribute('datetime')).toBe(false);

    fireEvent.click(within(card).getByRole('button', { name: 'Настроить' }));
    expect(onNavigate).toHaveBeenCalledWith('notifications');
  });

  it('8. пустой список напоминаний показывает empty-state', () => {
    const { container } = setup(makeEmptyData());
    const card = container.querySelector('.d-home-reminders') as HTMLElement;
    expect(card.querySelector('.d-empty')?.textContent).toBe('Напоминаний на сегодня нет');
    expect(card.querySelectorAll('.d-reminder-row')).toHaveLength(0);
    expect(within(card).queryByRole('list')).toBeNull();
  });
});

describe('DesktopHome: питание за 7 дней', () => {
  it('9. график: 7 столбцов, высоты от максимума, подписи дней, aria-label и белок за сегодня', () => {
    const { container } = setup();
    const card = container.querySelector('.d-home-week') as HTMLElement;
    expect(within(card).getByRole('heading', { level: 2 }).textContent).toBe('Питание за 7 дней');

    const chart = within(card).getByRole('img', { name: 'Калории за 7 дней, максимум 2200 ккал' });
    expect(chart.className).toBe('d-week-bars');
    expect(within(card).getAllByRole('img')).toHaveLength(2);

    const sparkline = card.querySelector('svg.d-sparkline') as SVGSVGElement | null;
    expect(sparkline).not.toBeNull();
    expect(sparkline?.getAttribute('aria-label')).toBe('Динамика калорий за 7 дней');
    expect(sparkline?.querySelector('.d-sparkline-path')?.getAttribute('d')).toContain('M');

    const cols = Array.from(chart.querySelectorAll('.d-week-bar-col'));
    expect(cols).toHaveLength(7);
    const bars = Array.from(chart.querySelectorAll('.d-week-bar')) as HTMLElement[];
    expect(bars).toHaveLength(7);
    expect(bars.map((bar) => bar.style.height)).toEqual(['95%', '0%', '82%', '89%', '100%', '91%', '84%']);
    expect(bars[0].getAttribute('title')).toBe('Вт, 17 нояб.: 2100 ккал');
    expect(bars[4].getAttribute('title')).toBe('Сб, 21 нояб.: 2200 ккал');
    expect(Array.from(chart.querySelectorAll('.d-week-day')).map((el) => el.textContent)).toEqual([
      'Вт',
      'Ср',
      'Чт',
      'Пт',
      'Сб',
      'Вс',
      'Пн',
    ]);

    expect(norm(card.querySelector('.d-week-protein')?.textContent)).toBe('Белок за сегодня: 133 г');
    expect(within(card).queryByText('За 7 дней нет записей питания')).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Записать приём пищи' })).toBeNull();
  });

  it('10. пустая неделя: empty-state и кнопка «Записать приём пищи» → add-meal', () => {
    const { container, onNavigate } = setup(makeEmptyData());
    const card = container.querySelector('.d-home-week') as HTMLElement;
    expect(within(card).queryByRole('img')).toBeNull();
    expect(card.querySelector('svg.d-sparkline')).toBeNull();
    expect(card.querySelectorAll('.d-week-bar')).toHaveLength(0);
    expect(card.querySelector('.d-empty')?.textContent).toBe('За 7 дней нет записей питания');
    expect(norm(card.querySelector('.d-week-protein')?.textContent)).toBe('Белок за сегодня: 0 г');

    fireEvent.click(within(card).getByRole('button', { name: 'Записать приём пищи' }));
    expect(onNavigate).toHaveBeenCalledWith('add-meal');
  });

  it('27. недельный график: нулевые/отрицательные дни — 0%, малые положительные получают минимум 4%', () => {
    const { container } = setup(makeRichData({ weekKcal: [10000, -500, 10, 0, 0, 0, 50] }));
    const card = container.querySelector('.d-home-week') as HTMLElement;
    const bars = Array.from(card.querySelectorAll('.d-week-bar')) as HTMLElement[];
    expect(bars).toHaveLength(7);
    expect(bars.map((bar) => bar.style.height)).toEqual(['100%', '0%', '4%', '0%', '0%', '0%', '4%']);
    expect(card.querySelector('.d-week-bars')?.getAttribute('aria-label')).toBe(
      'Калории за 7 дней, максимум 10000 ккал',
    );
  });

  it('23. при данных над барабанами .d-week-stats с 3 реальными показателями; при пустой неделе его нет', () => {
    const { container } = setup();
    const card = container.querySelector('.d-home-week') as HTMLElement;
    const stats = card.querySelector('.d-week-stats') as HTMLElement | null;
    expect(stats).not.toBeNull();
    const items = Array.from(card.querySelectorAll('.d-week-stats .d-week-stat')).map((el) => norm(el.textContent));
    expect(items).toEqual(['Среднее за 7 дней: 1 699 ккал', 'Пик: 2 200 ккал', 'Белок сегодня: 133 г']);
    const chart = card.querySelector('.d-week-bars') as HTMLElement;
    expect((stats as HTMLElement).compareDocumentPosition(chart) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();

    const empty = setup(makeEmptyData()).container;
    const emptyCard = empty.querySelector('.d-home-week') as HTMLElement;
    expect(emptyCard.querySelector('.d-week-stats')).toBeNull();
    expect(emptyCard.querySelectorAll('.d-week-stat')).toHaveLength(0);
  });
});

describe('DesktopHome: последняя тренировка', () => {
  it('28. невалидная, пустая или отсутствующая дата последней тренировки показывает «—», а не сырой мусор', () => {
    for (const badDate of ['2026-13-45', 'not-a-date', '', '   ']) {
      const view = setup(
        makeRichData({
          workout: {
            weekSessions: 3,
            weekVolumeKg: 12450,
            trainedToday: true,
            lastSession: { date: badDate, focus: 'Грудь', totalVolume: 5200, durationMin: 60 },
          },
        }),
      );
      const dateEl = view.container.querySelector('.d-last-date') as HTMLElement | null;
      expect(dateEl).not.toBeNull();
      expect(dateEl?.textContent).toBe('—');
      if (badDate.trim()) expect(dateEl?.textContent).not.toContain(badDate.trim());
      cleanup();
    }
  });

  it('11. показывает фокус, дату, объём и длительность; «Дневник тренировок» → workout-log', () => {
    const { container, onNavigate } = setup();
    const card = container.querySelector('.d-home-last') as HTMLElement;
    expect(within(card).getByRole('heading', { level: 2 }).textContent).toBe('Последняя тренировка');
    expect(card.querySelector('.d-last-focus')?.textContent).toBe('Грудь и трицепс');
    expect(card.querySelector('.d-last-date')?.textContent).toBe('23 нояб.');
    expect(card.querySelector('.d-last-date')?.getAttribute('datetime')).toBe(TODAY);
    expect(norm(card.querySelector('.d-last-volume')?.textContent)).toBe('5 201 кг · 62 минуты');
    expect(within(card).queryByText('Тренировок пока нет')).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Открыть тренировки' })).toBeNull();

    fireEvent.click(within(card).getByRole('button', { name: 'Дневник тренировок' }));
    expect(onNavigate).toHaveBeenCalledWith('workout-log');
  });

  it('12. без тренировок: empty-state, «Открыть тренировки» → training, «Дневник тренировок» → workout-log', () => {
    const { container, onNavigate } = setup(makeEmptyData());
    const card = container.querySelector('.d-home-last') as HTMLElement;
    expect(card.querySelector('.d-empty')?.textContent).toBe('Тренировок пока нет');
    expect(card.querySelector('.d-last-session')).toBeNull();

    fireEvent.click(within(card).getByRole('button', { name: 'Открыть тренировки' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Дневник тренировок' }));
    expect(onNavigate.mock.calls).toEqual([['training'], ['workout-log']]);
  });
});

describe('DesktopHome: контроль', () => {
  it('13. показывает строки контроля, alert высокого риска и «Открыть риски» → risks при drugHigh > 0', () => {
    const { container, onNavigate } = setup();
    const card = container.querySelector('.d-home-control') as HTMLElement;
    expect(within(card).getByRole('heading', { level: 2 }).textContent).toBe('Контроль');
    expect(controlValue(card, 'Активные симптомы')).toBe('2 симптома');
    expect(controlValue(card, 'Приверженность за 7 дней')).toBe('75%');
    expect(controlValue(card, 'Серия дней с питанием')).toBe('5 дней');
    expect(controlValue(card, 'Предупреждения взаимодействий')).toBe('2 предупреждения');

    const alert = within(card).getByRole('alert');
    expect(alert.textContent).toBe('Высокий риск: 1');
    expect(alert.className).toBe('d-warn');
    fireEvent.click(within(card).getByRole('button', { name: 'Открыть риски' }));
    expect(onNavigate).toHaveBeenCalledWith('risks');
  });

  it('14. при drugHigh = 0 нет alert и кнопки «Открыть риски», но предупреждения показаны', () => {
    const { container } = setup(
      makeRichData({ alerts: { activeSymptoms: 2, adherence7d: 75, drugWarnings: 2, drugHigh: 0 } }),
    );
    const card = container.querySelector('.d-home-control') as HTMLElement;
    expect(within(card).queryByRole('alert')).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Открыть риски' })).toBeNull();
    expect(controlValue(card, 'Предупреждения взаимодействий')).toBe('2 предупреждения');
  });

  it('25. шкала приверженности под списком: ширина по adherence, 0..100', () => {
    const { container } = setup();
    const card = container.querySelector('.d-home-control') as HTMLElement;
    const meter = card.querySelector('.d-control-meter') as HTMLElement | null;
    expect(meter).not.toBeNull();
    expect(meter?.getAttribute('aria-hidden')).toBe('true');
    const fill = meter?.querySelector('.d-control-meter-fill') as HTMLElement | null;
    expect(fill?.style.width).toBe('75%');
    const dl = card.querySelector('.d-control-list') as HTMLElement;
    expect(dl.compareDocumentPosition(meter as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();

    const empty = setup(makeEmptyData()).container;
    expect((empty.querySelector('.d-home-control .d-control-meter-fill') as HTMLElement | null)?.style.width).toBe(
      '0%',
    );
    cleanup();

    const overflow = setup(
      makeRichData({ alerts: { activeSymptoms: 0, adherence7d: 140, drugWarnings: 0, drugHigh: 0 } }),
    ).container;
    expect((overflow.querySelector('.d-home-control .d-control-meter-fill') as HTMLElement | null)?.style.width).toBe(
      '100%',
    );
  });
});

describe('DesktopHome: быстрые действия', () => {
  const QUICK_EXPECTED: ReadonlyArray<[target: string, label: string]> = [
    ['add-meal', 'Приём пищи'],
    ['profile-diary-weight', 'Вес'],
    ['profile-diary-bp', 'Давление'],
    ['profile-diary-sleep', 'Сон'],
    ['training', 'Тренировка'],
    ['labs', 'Анализы'],
    ['notes', 'Заметка'],
    ['coach', 'AI-коуч'],
  ];

  it('15. каждая из 8 кнопок ведёт на свою цель', () => {
    const { container, onNavigate } = setup();
    const section = container.querySelector('.d-home-quick') as HTMLElement;
    expect(within(section).getByRole('heading', { level: 2 }).textContent).toBe('Быстрые действия');
    expect(section.querySelectorAll('button.d-quick-btn')).toHaveLength(QUICK_EXPECTED.length);

    for (const [target, label] of QUICK_EXPECTED) {
      const btn = section.querySelector(`button.d-quick-btn[data-quick="${target}"]`) as HTMLButtonElement | null;
      expect(btn).not.toBeNull();
      expect(btn?.getAttribute('type')).toBe('button');
      expect(btn?.querySelector('.d-quick-label')?.textContent).toBe(label);
      expect((btn?.querySelector('.d-quick-hint')?.textContent ?? '').length).toBeGreaterThan(0);
      fireEvent.click(btn as HTMLButtonElement);
      expect(onNavigate).toHaveBeenLastCalledWith(target);
    }
    expect(onNavigate).toHaveBeenCalledTimes(QUICK_EXPECTED.length);
  });

  it('24. у всех 8 кнопок есть .d-quick-icon с SVG и обёртка .d-quick-text вокруг label/hint', () => {
    const { container } = setup();
    const section = container.querySelector('.d-home-quick') as HTMLElement;
    const buttons = Array.from(section.querySelectorAll('button.d-quick-btn'));
    expect(buttons).toHaveLength(QUICK_EXPECTED.length);
    for (const [target] of QUICK_EXPECTED) {
      const btn = section.querySelector(`button.d-quick-btn[data-quick="${target}"]`) as HTMLElement | null;
      const icon = btn?.querySelector('.d-quick-icon');
      expect(icon?.getAttribute('aria-hidden')).toBe('true');
      expect(icon?.querySelector('svg')).not.toBeNull();
      expect(btn?.firstElementChild).toBe(icon);
      const text = btn?.querySelector('.d-quick-text');
      expect(text?.contains(btn?.querySelector('.d-quick-label') ?? null)).toBe(true);
      expect(text?.contains(btn?.querySelector('.d-quick-hint') ?? null)).toBe(true);
    }
  });
});

describe('DesktopHome: пустой снимок и устойчивость', () => {
  it('16. пустой снимок: честные нули, все empty-state, без исключений', () => {
    const { container, onNavigate } = setup(makeEmptyData());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Доброй ночи, атлет');

    expect(kpiValue(container, 'kcal')).toBe('0 ккал');
    expect(kpiSub(container, 'kcal')).toBe('0 записей');
    expect(kpiValue(container, 'protein')).toBe('0 г');
    expect(kpiSub(container, 'protein')).toBe('Жиры 0 г · Углеводы 0 г');
    expect(kpiValue(container, 'water')).toBe('0 мл');
    expect(kpiValue(container, 'workouts')).toBe('0 тренировок');
    expect(kpiSub(container, 'workouts')).toBe('Объём: 0 кг');
    expect(kpiValue(container, 'adherence')).toBe('0%');
    expect(kpiValue(container, 'symptoms')).toBe('0 симптомов');

    expect(container.querySelector('.d-home-reminders .d-empty')?.textContent).toBe('Напоминаний на сегодня нет');
    expect(container.querySelector('.d-home-week .d-empty')?.textContent).toBe('За 7 дней нет записей питания');
    expect(container.querySelector('.d-home-last .d-empty')?.textContent).toBe('Тренировок пока нет');
    expect(container.querySelector('.d-home-week .d-week-protein')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Белок за сегодня: 0 г',
    );

    const control = container.querySelector('.d-home-control') as HTMLElement;
    expect(within(control).queryByRole('alert')).toBeNull();
    expect(controlValue(control, 'Активные симптомы')).toBe('0 симптомов');
    expect(controlValue(control, 'Приверженность за 7 дней')).toBe('0%');
    expect(controlValue(control, 'Серия дней с питанием')).toBe('0 дней');
    expect(controlValue(control, 'Предупреждения взаимодействий')).toBe('0 предупреждений');

    const week = container.querySelector('.d-home-week') as HTMLElement;
    fireEvent.click(within(week).getByRole('button', { name: 'Записать приём пищи' }));
    expect(onNavigate).toHaveBeenCalledWith('add-meal');
    expect(container.querySelectorAll('.d-quick-btn')).toHaveLength(8);
  });

  it('17. ошибка загрузчика → DesktopErrorState с retry (не молчаливые нули); повтор после восстановления показывает данные', () => {
    mockedLoad.mockImplementationOnce(() => {
      throw new Error('storage broken');
    });
    const onNavigate = vi.fn();
    const { container } = render(<DesktopHome onNavigate={onNavigate} />);
    expect(container.querySelector('[data-desktop="home"]')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('атлет');

    const alert = screen.getByRole('alert');
    expect(alert.classList.contains('d-error-state')).toBe(true);
    expect(norm(alert.querySelector('.d-error-title')?.textContent)).toBe('Не удалось загрузить «Пульт»');
    expect(norm(alert.querySelector('.d-error-text')?.textContent)).toBe(
      'Сводка дня не прочитана из хранилища. Повторите попытку.',
    );
    expect(alert.querySelector('.d-error-retry')?.textContent).toBe('Повторить');
    // Вместо нулей и пустых состояний — только ошибка; статус-чипы со скрытыми нулями не рисуются.
    expect(container.querySelector('.d-home-kpis')).toBeNull();
    expect(container.querySelector('.d-home-grid')).toBeNull();
    expect(container.querySelectorAll('.d-kpi')).toHaveLength(0);
    expect(container.querySelector('.d-home-status')).toBeNull();
    expect(screen.queryByText('Напоминаний на сегодня нет')).toBeNull();

    // Повтор снова падает → ошибка остаётся, исключение не всплывает.
    mockedLoad.mockImplementationOnce(() => {
      throw new Error('still broken');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(screen.getByRole('alert').classList.contains('d-error-state')).toBe(true);
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();

    // Повтор после восстановления → данные «Пульта» и никакого alert.
    mockedLoad.mockReturnValueOnce(makeRichData());
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(container.querySelector('.d-error-state')).toBeNull();
    expect(container.querySelectorAll('.d-kpi')).toHaveLength(6);
    expect(kpiValue(container, 'kcal')).toBe('1840 ккал');
    expect(container.querySelector('.d-home-status')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Доброе утро, Алексей');
    // Единственный оставшийся alert — штатный риск-алерт контроля (drugHigh = 1).
    expect(screen.getByRole('alert').className).toBe('d-warn');
  });

  it('26. иконки в .d-card-head у всех 5 карточек и в пустых состояниях; тексты пустых состояний дословно сохранены', () => {
    const { container } = setup(makeEmptyData());
    const cards = ['.d-home-reminders', '.d-home-week', '.d-home-last', '.d-home-control', '.d-home-quick'] as const;
    for (const selector of cards) {
      const card = container.querySelector(selector) as HTMLElement;
      // Карточки «Пульта» собраны китовым DesktopCard (tier standard).
      expect(card.classList.contains('d-card')).toBe(true);
      expect(card.classList.contains('d-card--standard')).toBe(true);
      const head = card.querySelector('.d-card-head') as HTMLElement;
      const icon = head.querySelector(':scope > .d-card-icon');
      expect(icon?.getAttribute('aria-hidden')).toBe('true');
      expect(icon?.querySelector('svg')).not.toBeNull();
      expect(head.querySelector('h2')).not.toBeNull();
      expect(
        (icon as HTMLElement).compareDocumentPosition(head.querySelector('h2') as HTMLElement) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }

    const emptyCases: ReadonlyArray<[selector: string, text: string]> = [
      ['.d-home-reminders', 'Напоминаний на сегодня нет'],
      ['.d-home-week', 'За 7 дней нет записей питания'],
      ['.d-home-last', 'Тренировок пока нет'],
    ];
    for (const [selector, text] of emptyCases) {
      const empty = container.querySelector(`${selector} .d-empty`) as HTMLElement;
      const icon = empty.querySelector('.d-empty-icon');
      expect(icon?.getAttribute('aria-hidden')).toBe('true');
      expect(icon?.querySelector('svg')).not.toBeNull();
      expect(empty.querySelector('.d-empty-text')?.textContent).toBe(text);
    }
  });
});

describe('DesktopHome: обновление данных', () => {
  it('18. перезагрузка по focus окна и раз в 60 с, снятие слушателей при unmount', () => {
    const intervalSpy = vi.spyOn(window, 'setInterval');
    const clearSpy = vi.spyOn(window, 'clearInterval');
    const onNavigate = vi.fn();
    mockedLoad.mockReturnValueOnce(makeRichData()).mockReturnValue(makeRichData({ greetingKey: 'day', name: 'Мария' }));

    const { unmount } = render(<DesktopHome onNavigate={onNavigate} />);
    expect(mockedLoad).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Доброе утро, Алексей');
    expect(intervalSpy).toHaveBeenCalledWith(expect.any(Function), 60_000);

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(mockedLoad).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Добрый день, Мария');

    const tick = intervalSpy.mock.calls[0]?.[0] as () => void;
    act(() => {
      tick();
    });
    expect(mockedLoad).toHaveBeenCalledTimes(3);

    const timerId = intervalSpy.mock.results[0]?.value as number;
    unmount();
    expect(clearSpy).toHaveBeenCalledWith(timerId);

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(mockedLoad).toHaveBeenCalledTimes(3);
  });
});

describe('DesktopHome: count-up и EN-локаль', () => {
  const CYRILLIC = /[А-Яа-яЁё]/;

  function expectNoCyrillic(root: HTMLElement) {
    expect(root.textContent ?? '').not.toMatch(CYRILLIC);
    for (const el of Array.from(root.querySelectorAll('[aria-label], [title]'))) {
      expect(el.getAttribute('aria-label') ?? '', `aria-label у ${el.tagName}`).not.toMatch(CYRILLIC);
      expect(el.getAttribute('title') ?? '', `title у ${el.tagName}`).not.toMatch(CYRILLIC);
    }
  }

  function makeEnData(overrides: Partial<DesktopHomeData> = {}): DesktopHomeData {
    return makeRichData({
      name: 'Alex',
      workout: {
        weekSessions: 3,
        weekVolumeKg: 12450,
        trainedToday: true,
        lastSession: { date: TODAY, focus: 'Chest & triceps', totalVolume: 5200.6, durationMin: 62 },
      },
      reminders: [
        { time: '07:30', title: 'Weigh-in', kind: 'weigh' },
        { time: '08:00', title: 'Breakfast', kind: 'meal' },
        { time: '', title: 'Injection', kind: 'injection' },
      ],
      ...overrides,
    });
  }

  it('30. KPI: count-up анимирует значения 0 → цель по rAF, без reduced-motion', () => {
    document.documentElement.removeAttribute('data-motion');
    const callbacks = new Map<number, FrameRequestCallback>();
    let nextId = 1;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      const id = nextId++;
      callbacks.set(id, cb);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      callbacks.delete(id);
    });

    const { container } = setup();
    expect(kpiValue(container, 'kcal')).toBe('0 ккал');
    expect(kpiValue(container, 'protein')).toBe('0 г');
    expect(kpiValue(container, 'water')).toBe('0 л');
    expect(kpiValue(container, 'adherence')).toBe('0%');

    const flush = (ts: number) => {
      const entries = Array.from(callbacks.values());
      callbacks.clear();
      act(() => {
        for (const cb of entries) cb(ts);
      });
    };

    flush(0);
    flush(300);
    // easeOutCubic(0.5) = 0.875: 1840.4 × 0.875 = 1610.35 → 1610; 75 × 0.875 = 65.625 → 66.
    expect(kpiValue(container, 'kcal')).toBe('1610 ккал');
    expect(kpiValue(container, 'adherence')).toBe('66%');

    flush(600);
    expect(kpiValue(container, 'kcal')).toBe('1840 ккал');
    expect(kpiValue(container, 'protein')).toBe('133 г');
    expect(kpiValue(container, 'water')).toBe('1,2 л');
    expect(kpiValue(container, 'workouts')).toBe('3 тренировки');
    expect(kpiValue(container, 'adherence')).toBe('75%');
    expect(kpiValue(container, 'symptoms')).toBe('2 симптома');
    expect(callbacks.size).toBe(0);
  });

  it('31. EN: все тексты, aria-label и title без кириллицы; даты и числа en-US; подписи переведены', () => {
    setLocale('en');
    const { container } = setup(makeEnData());
    expectNoCyrillic(container);

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Good morning, Alex');
    expect(container.querySelector('.d-home-eyebrow')?.textContent).toBe('DASHBOARD · Mon, November 23');
    expect(container.querySelector('.d-home-sub')?.textContent).toBe(
      'A quick daily summary: nutrition, workouts, reminders, and control.',
    );
    const status = screen.getByRole('group', { name: 'Daily summary' });
    const chips = Array.from(status.querySelectorAll('.d-chip')).map((el) => norm(el.textContent));
    expect(chips).toEqual(['Streak: 5 days', 'Adherence: 75%', 'Workouts this week: 3', 'Weekly volume: 12,450 kg']);
    const actions = container.querySelector('.d-home-head-actions') as HTMLElement;
    expect(
      within(actions)
        .getAllByRole('button')
        .map((b) => b.textContent?.trim()),
    ).toEqual(['+ Log a meal', 'Workout', 'Labs']);

    expect(screen.getByRole('region', { name: 'Key metrics' })).not.toBeNull();
    expect(kpiCard(container, 'kcal').querySelector('.d-kpi-label')?.textContent).toBe('Calories');
    expect(kpiValue(container, 'kcal')).toBe('1840 kcal');
    expect(kpiSub(container, 'kcal')).toBe('3 entries');
    expect(kpiCard(container, 'protein').querySelector('.d-kpi-label')?.textContent).toBe('Protein');
    expect(kpiValue(container, 'protein')).toBe('133 g');
    expect(kpiSub(container, 'protein')).toBe('Fat 58 g · Carbs 191 g');
    expect(kpiValue(container, 'water')).toBe('1.2 L');
    expect(kpiSub(container, 'water')).toBe('today');
    expect(kpiCard(container, 'workouts').querySelector('.d-kpi-label')?.textContent).toBe('Workouts');
    expect(kpiValue(container, 'workouts')).toBe('3 workouts');
    expect(kpiSub(container, 'workouts')).toBe('Volume: 12,450 kg · trained today');
    expect(kpiCard(container, 'adherence').querySelector('.d-kpi-label')?.textContent).toBe('Adherence');
    expect(kpiValue(container, 'adherence')).toBe('75%');
    expect(kpiSub(container, 'adherence')).toBe('over 7 days');
    expect(kpiCard(container, 'symptoms').querySelector('.d-kpi-label')?.textContent).toBe('Symptoms');
    expect(kpiValue(container, 'symptoms')).toBe('2 symptoms');
    expect(kpiSub(container, 'symptoms')).toBe('now');

    const reminders = container.querySelector('.d-home-reminders') as HTMLElement;
    expect(within(reminders).getByRole('heading', { level: 2 }).textContent).toBe('Today’s reminders');
    expect(within(reminders).getByRole('button').textContent).toBe('Configure');

    const week = container.querySelector('.d-home-week') as HTMLElement;
    expect(within(week).getByRole('heading', { level: 2 }).textContent).toBe('Nutrition · 7 days');
    const chart = within(week).getByRole('img', { name: 'Calories over 7 days, max 2200 kcal' });
    const bars = Array.from(chart.querySelectorAll('.d-week-bar')) as HTMLElement[];
    expect(bars[0].getAttribute('title')).toBe('Tue, Nov 17: 2100 kcal');
    expect(bars[4].getAttribute('title')).toBe('Sat, Nov 21: 2200 kcal');
    expect(Array.from(chart.querySelectorAll('.d-week-day')).map((el) => el.textContent)).toEqual([
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
      'Mon',
    ]);
    expect(week.querySelector('svg.d-sparkline')?.getAttribute('aria-label')).toBe('7-day calorie trend');
    expect(Array.from(week.querySelectorAll('.d-week-stats .d-week-stat')).map((el) => norm(el.textContent))).toEqual([
      '7-day average: 1,699 kcal',
      'Peak: 2,200 kcal',
      'Protein today: 133 g',
    ]);
    expect(norm(week.querySelector('.d-week-protein')?.textContent)).toBe('Protein today: 133 g');

    const last = container.querySelector('.d-home-last') as HTMLElement;
    expect(within(last).getByRole('heading', { level: 2 }).textContent).toBe('Last workout');
    expect(last.querySelector('.d-last-focus')?.textContent).toBe('Chest & triceps');
    expect(last.querySelector('.d-last-date')?.textContent).toBe('Nov 23');
    expect(norm(last.querySelector('.d-last-volume')?.textContent)).toBe('5,201 kg · 62 minutes');
    expect(within(last).getByRole('button', { name: 'Workout diary' })).not.toBeNull();

    const control = container.querySelector('.d-home-control') as HTMLElement;
    expect(within(control).getByRole('heading', { level: 2 }).textContent).toBe('Control');
    expect(controlValue(control, 'Active symptoms')).toBe('2 symptoms');
    expect(controlValue(control, '7-day adherence')).toBe('75%');
    expect(controlValue(control, 'Nutrition streak')).toBe('5 days');
    expect(controlValue(control, 'Interaction warnings')).toBe('2 warnings');
    expect(within(control).getByRole('alert').textContent).toBe('High risk: 1');
    expect(within(control).getByRole('button', { name: 'Open risks' })).not.toBeNull();

    const quick = container.querySelector('.d-home-quick') as HTMLElement;
    expect(within(quick).getByRole('heading', { level: 2 }).textContent).toBe('Quick actions');
    const quickButtons = Array.from(quick.querySelectorAll('button.d-quick-btn'));
    expect(quickButtons.map((btn) => btn.querySelector('.d-quick-label')?.textContent)).toEqual([
      'Add meal',
      'Weight',
      'Blood pressure',
      'Sleep',
      'Workout',
      'Labs',
      'Note',
      'AI Coach',
    ]);
    for (const btn of quickButtons) {
      expect((btn.querySelector('.d-quick-hint')?.textContent ?? '').length).toBeGreaterThan(0);
    }
  });

  it('32. EN: пустой снимок — пустые состояния и запасное имя без кириллицы', () => {
    setLocale('en');
    const { container } = setup(makeEmptyData());
    expectNoCyrillic(container);

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Good night, athlete');
    expect(container.querySelector('.d-home-reminders .d-empty')?.textContent).toBe('No reminders for today');
    expect(container.querySelector('.d-home-week .d-empty')?.textContent).toBe(
      'No nutrition entries in the last 7 days',
    );
    expect(container.querySelector('.d-home-last .d-empty')?.textContent).toBe('No workouts yet');
    expect(kpiValue(container, 'kcal')).toBe('0 kcal');
    expect(kpiValue(container, 'water')).toBe('0 mL');
    expect(kpiValue(container, 'workouts')).toBe('0 workouts');
    expect(kpiValue(container, 'symptoms')).toBe('0 symptoms');
    expect(container.querySelectorAll('.d-quick-btn')).toHaveLength(8);
  });

  it('33. EN: ошибка загрузчика — DesktopErrorState и retry без кириллицы', () => {
    setLocale('en');
    mockedLoad.mockImplementationOnce(() => {
      throw new Error('storage broken');
    });
    const { container } = render(<DesktopHome onNavigate={vi.fn()} />);
    expectNoCyrillic(container);

    const alert = screen.getByRole('alert');
    expect(alert.classList.contains('d-error-state')).toBe(true);
    expect(norm(alert.querySelector('.d-error-title')?.textContent)).toBe('Could not load the dashboard');
    expect(norm(alert.querySelector('.d-error-text')?.textContent)).toBe(
      'Today’s summary could not be read from storage. Please try again.',
    );
    expect(alert.querySelector('.d-error-retry')?.textContent).toBe('Retry');

    mockedLoad.mockReturnValueOnce(makeEnData());
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(container.querySelector('.d-error-state')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Good morning, Alex');
    expectNoCyrillic(container);
  });
});

describe('DesktopHome: Today Dial в hero (Пульт 3.0)', () => {
  it('34. рисует Today Dial справа от текста шапки: 4 сегмента, честные нули без целей, числа из данных', () => {
    const { container } = setup();
    const head = container.querySelector('.d-home-head') as HTMLElement;
    const text = head.querySelector('.d-home-head-text') as HTMLElement;
    const hero = head.querySelector('.d-home-hero') as HTMLElement;
    const actions = head.querySelector('.d-home-head-actions') as HTMLElement;
    expect(hero).not.toBeNull();
    expect(text.compareDocumentPosition(hero) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(hero.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const dial = hero.querySelector('.d-home-dial') as HTMLElement;
    expect(dial).not.toBeNull();
    const svg = within(dial).getByRole('img');
    expect(svg.classList.contains('d-home-dial-ring')).toBe(true);
    expect(svg.getAttribute('aria-label')).toBe(
      'Итоги дня: 1840 ккал · белок 133 г · вода 1200 мл · тренировки 3 · приверженность 75%',
    );
    expect(dial.querySelector('.d-dial-value')?.textContent).toBe('1840');
    expect(dial.querySelector('.d-dial-caption')?.textContent).toBe('ккал');
    expect(dial.querySelector('.d-dial-sub')?.textContent).toBe('75%');
    const segs = Array.from(dial.querySelectorAll('.d-dial-seg'));
    expect(segs).toHaveLength(4);
    expect(segs.map((el) => el.getAttribute('data-seg'))).toEqual(['kcal', 'protein', 'water', 'workouts']);
    // Целей в снимке нет — все сегменты пустые (0), ничего не выдумано.
    expect(segs.map((el) => el.getAttribute('stroke-dasharray'))).toEqual(['0 100', '0 100', '0 100', '0 100']);
    expect(container.querySelectorAll('.d-kpi')).toHaveLength(6);
  });

  it('35. при целях в данных сегменты заполняются долей от цели; пустой снимок — честные нули', () => {
    const withGoals = {
      ...makeRichData(),
      goals: { kcal: 2300, protein: 160, water: 2000, workouts: 6 },
    } as DesktopHomeData;
    const { container } = setup(withGoals);
    const dial = container.querySelector('.d-home-hero .d-home-dial') as HTMLElement;
    const expected: Record<string, string> = {
      kcal: `${Math.round((1840.4 / 2300) * 22 * 100) / 100} 100`,
      protein: `${Math.round((132.6 / 160) * 22 * 100) / 100} 100`,
      water: `${Math.round((1200 / 2000) * 22 * 100) / 100} 100`,
      workouts: `${Math.round((3 / 6) * 22 * 100) / 100} 100`,
    };
    for (const [key, dash] of Object.entries(expected)) {
      const el = dial.querySelector(`.d-dial-seg[data-seg="${key}"]`) as HTMLElement;
      expect(el.getAttribute('stroke-dasharray')).toBe(dash);
      expect(Number(el.getAttribute('stroke-dashoffset'))).toBeLessThan(100);
    }
    expect(dial.querySelector('.d-dial-value')?.textContent).toBe('1840');
    cleanup();

    const empty = setup(makeEmptyData()).container;
    const emptyDial = empty.querySelector('.d-home-hero .d-home-dial') as HTMLElement;
    expect(within(emptyDial).getByRole('img').getAttribute('aria-label')).toBe(
      'Итоги дня: 0 ккал · белок 0 г · вода 0 мл · тренировки 0 · приверженность 0%',
    );
    expect(emptyDial.querySelector('.d-dial-value')?.textContent).toBe('0');
    expect(
      Array.from(emptyDial.querySelectorAll('.d-dial-seg')).map((el) => el.getAttribute('stroke-dasharray')),
    ).toEqual(['0 100', '0 100', '0 100', '0 100']);
  });
});

describe('DesktopHome: карточки «Итоги недели» и «Инсайты»', () => {
  it('36. «Итоги недели»: 4 факта из реальных данных, иконка и заголовок', () => {
    const { container } = setup();
    const card = container.querySelector('.d-home-weeklyReview') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.classList.contains('d-card')).toBe(true);
    expect(card.classList.contains('d-card--summary')).toBe(true);
    const head = card.querySelector('.d-card-head') as HTMLElement;
    const icon = head.querySelector(':scope > .d-card-icon');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(icon?.querySelector('svg')).not.toBeNull();
    expect(within(card).getByRole('heading', { level: 2 }).textContent).toBe('Итоги недели');
    const rows = Array.from(card.querySelectorAll('.d-weekly-row'));
    expect(rows).toHaveLength(4);
    expect(rows.map((row) => row.querySelector('.d-weekly-label')?.textContent)).toEqual([
      'Тренировок за неделю',
      'Объём за неделю',
      'Среднее ккал в день',
      'Приверженность за 7 дней',
    ]);
    expect(rows.map((row) => norm(row.querySelector('.d-weekly-value')?.textContent))).toEqual([
      '3',
      '12 450 кг',
      '1 699 ккал',
      '75%',
    ]);
    expect(card.querySelector('.d-empty')).toBeNull();
  });

  it('37. «Итоги недели» в пустом снимке: empty-state «Пока нет данных за неделю»', () => {
    const { container } = setup(makeEmptyData());
    const card = container.querySelector('.d-home-weeklyReview') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.querySelectorAll('.d-weekly-row')).toHaveLength(0);
    expect(card.querySelector('.d-weekly-list')).toBeNull();
    expect(card.querySelector('.d-empty .d-empty-text')?.textContent).toBe('Пока нет данных за неделю');
    expect(card.querySelector('.d-empty .d-empty-icon svg')).not.toBeNull();
  });

  it('38. «Инсайты»: 2–4 нейтральных факта только из чисел снимка; пустой снимок скрывает карточку', () => {
    const { container } = setup();
    const card = container.querySelector('.d-home-insights') as HTMLElement;
    expect(card).not.toBeNull();
    expect(within(card).getByRole('heading', { level: 2 }).textContent).toBe('Инсайты');
    expect(card.querySelector('.d-card-head > .d-card-icon svg')).not.toBeNull();
    expect(card.querySelector('.d-insight-list')).not.toBeNull();
    expect(Array.from(card.querySelectorAll('.d-insight')).map((el) => norm(el.textContent))).toEqual([
      'Тренировок на неделе: 3',
      'Калории сегодня: 1 840 ккал',
      'Белок сегодня: 133 г',
      'Приверженность за 7 дней: 75%',
    ]);
    cleanup();

    const empty = setup(makeEmptyData()).container;
    expect(empty.querySelector('.d-home-insights')).toBeNull();
  });

  it('39. «Инсайты»: честный ноль белка при наличии еды и факт симптомов без других данных', () => {
    const noProtein = setup(
      makeRichData({
        macros: { date: TODAY, kcal: 500, protein: 0, fat: 20, carbs: 60, waterMl: 0, entries: 1 },
        workout: { weekSessions: 0, weekVolumeKg: 0, trainedToday: false, lastSession: null },
        alerts: { activeSymptoms: 0, adherence7d: 0, drugWarnings: 0, drugHigh: 0 },
        reminders: [],
        streakDays: 0,
        weekKcal: [0, 0, 0, 0, 0, 0, 500],
        weekProtein: [0, 0, 0, 0, 0, 0, 0],
      }),
    );
    const facts = Array.from(noProtein.container.querySelectorAll('.d-home-insights .d-insight')).map((el) =>
      norm(el.textContent),
    );
    expect(facts).toEqual(['Калории сегодня: 500 ккал', 'Белок сегодня: 0 г']);
    cleanup();

    const symptomsOnly = setup(
      makeRichData({
        macros: { date: TODAY, kcal: 0, protein: 0, fat: 0, carbs: 0, waterMl: 0, entries: 0 },
        workout: { weekSessions: 0, weekVolumeKg: 0, trainedToday: false, lastSession: null },
        alerts: { activeSymptoms: 2, adherence7d: 0, drugWarnings: 0, drugHigh: 0 },
        reminders: [],
        streakDays: 0,
        weekKcal: [0, 0, 0, 0, 0, 0, 0],
        weekProtein: [0, 0, 0, 0, 0, 0, 0],
      }),
    );
    const symptomFacts = Array.from(symptomsOnly.container.querySelectorAll('.d-home-insights .d-insight')).map((el) =>
      norm(el.textContent),
    );
    expect(symptomFacts).toEqual(['Симптомов сейчас: 2']);
  });
});

describe('DesktopHome: редактируемая раскладка «Пульта»', () => {
  const orderOf = (container: HTMLElement, selector: string): string =>
    (container.querySelector(selector) as HTMLElement).style.order;
  const gridCards = (container: HTMLElement): HTMLElement[] =>
    Array.from(container.querySelectorAll('.d-home-grid > .d-card')) as HTMLElement[];
  const savedLayout = (): { version: number; order: string[]; hidden: string[] } =>
    JSON.parse(localStorage.getItem(HOME_LAYOUT_STORAGE_KEY) as string);

  it('40. кнопка «Настроить»/«Готово» (aria-pressed) включает .d-widget-tools на всех видимых карточках', () => {
    const { container } = setup();
    const toggle = container.querySelector('.d-home-edit-toggle') as HTMLButtonElement;
    expect(toggle).not.toBeNull();
    expect(toggle.getAttribute('type')).toBe('button');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(toggle.textContent).toBe('Настроить');
    expect(container.querySelectorAll('.d-widget-tools')).toHaveLength(0);
    expect(container.querySelector('.d-home-hidden-row')).toBeNull();
    expect(gridCards(container)).toHaveLength(7);

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(toggle.textContent).toBe('Готово');
    expect(container.querySelectorAll('.d-widget-tools')).toHaveLength(7);
    for (const card of gridCards(container)) {
      const tools = card.querySelector('.d-widget-tools') as HTMLElement;
      expect(tools.getAttribute('role')).toBe('group');
      const buttons = Array.from(tools.querySelectorAll('button.d-widget-tool')) as HTMLButtonElement[];
      expect(buttons).toHaveLength(3);
      expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
        'Переместить вперёд',
        'Переместить назад',
        'Скрыть',
      ]);
      for (const button of buttons) expect(button.getAttribute('type')).toBe('button');
    }
    const remindersButtons = Array.from(
      container.querySelectorAll('.d-home-reminders .d-widget-tools button'),
    ) as HTMLButtonElement[];
    expect(remindersButtons[0].disabled).toBe(true);
    expect(remindersButtons[1].disabled).toBe(false);
    expect(remindersButtons[2].disabled).toBe(false);
    const insightsButtons = Array.from(
      container.querySelectorAll('.d-home-insights .d-widget-tools button'),
    ) as HTMLButtonElement[];
    expect(insightsButtons[1].disabled).toBe(true);
    expect(container.querySelector('.d-home-hidden-row')).not.toBeNull();
  });

  it('41. скрытие убирает виджет из сетки и показывает в hidden-row; показ возвращает; storage обновляется', () => {
    const { container } = setup();
    fireEvent.click(container.querySelector('.d-home-edit-toggle') as HTMLButtonElement);
    const quick = container.querySelector('.d-home-quick') as HTMLElement;
    fireEvent.click(quick.querySelector('button[aria-label="Скрыть"]') as HTMLButtonElement);

    expect(container.querySelector('.d-home-quick')).toBeNull();
    expect(gridCards(container)).toHaveLength(6);
    const hiddenRow = container.querySelector('.d-home-hidden-row') as HTMLElement;
    const chip = hiddenRow.querySelector('.d-home-hidden-chip') as HTMLButtonElement;
    expect(chip).not.toBeNull();
    expect(chip.textContent).toBe('Показать: Быстрые действия');
    expect(chip.getAttribute('type')).toBe('button');
    expect(savedLayout()).toEqual({
      version: 1,
      order: [...DEFAULT_HOME_LAYOUT.order],
      hidden: ['quick'],
    });

    fireEvent.click(chip);
    expect(container.querySelector('.d-home-quick')).not.toBeNull();
    expect(container.querySelectorAll('.d-home-hidden-chip')).toHaveLength(0);
    expect(savedLayout().hidden).toEqual([]);
    expect(savedLayout().order).toEqual(DEFAULT_HOME_LAYOUT.order);
  });

  it('42. «Переместить вперёд/назад» меняет style.order карточек и порядок в storage', () => {
    const { container } = setup();
    fireEvent.click(container.querySelector('.d-home-edit-toggle') as HTMLButtonElement);
    expect([
      orderOf(container, '.d-home-reminders'),
      orderOf(container, '.d-home-week'),
      orderOf(container, '.d-home-quick'),
      orderOf(container, '.d-home-last'),
      orderOf(container, '.d-home-control'),
      orderOf(container, '.d-home-weeklyReview'),
      orderOf(container, '.d-home-insights'),
    ]).toEqual(['0', '1', '2', '3', '4', '5', '6']);

    fireEvent.click(
      container.querySelector('.d-home-quick button[aria-label="Переместить вперёд"]') as HTMLButtonElement,
    );
    expect(orderOf(container, '.d-home-quick')).toBe('1');
    expect(orderOf(container, '.d-home-week')).toBe('2');
    expect(orderOf(container, '.d-home-reminders')).toBe('0');
    expect(savedLayout()).toEqual({
      version: 1,
      order: ['reminders', 'quick', 'week', 'last', 'control', 'weeklyReview', 'insights'],
      hidden: [],
    });
    fireEvent.click(
      container.querySelector('.d-home-quick button[aria-label="Переместить назад"]') as HTMLButtonElement,
    );
    expect(orderOf(container, '.d-home-quick')).toBe('2');
    expect(orderOf(container, '.d-home-week')).toBe('1');
    expect(savedLayout().order).toEqual(DEFAULT_HOME_LAYOUT.order);
  });

  it('43. нельзя скрыть последний видимый виджет; «Сбросить раскладку» возвращает дефолт', () => {
    const { container } = setup();
    fireEvent.click(container.querySelector('.d-home-edit-toggle') as HTMLButtonElement);
    let guard = 0;
    while (gridCards(container).length > 1 && guard < 10) {
      const first = gridCards(container).find((card) => card.style.order === '0') as HTMLElement;
      const hideButton = first.querySelector('button[aria-label="Скрыть"]') as HTMLButtonElement;
      if (hideButton.disabled) break;
      fireEvent.click(hideButton);
      guard++;
    }
    expect(guard).toBe(6);
    expect(gridCards(container)).toHaveLength(1);
    const remaining = gridCards(container)[0];
    expect(remaining.classList.contains('d-home-insights')).toBe(true);
    const remainingHide = remaining.querySelector('button[aria-label="Скрыть"]') as HTMLButtonElement;
    expect(remainingHide.disabled).toBe(true);
    fireEvent.click(remainingHide);
    expect(gridCards(container)).toHaveLength(1);
    expect(container.querySelectorAll('.d-home-hidden-chip')).toHaveLength(6);
    expect(savedLayout().hidden).toHaveLength(6);

    const reset = Array.from(container.querySelectorAll('.d-home-hidden-row button')).find(
      (button) => button.textContent === 'Сбросить раскладку',
    ) as HTMLButtonElement;
    expect(reset).not.toBeNull();
    fireEvent.click(reset);
    expect(gridCards(container)).toHaveLength(7);
    expect(container.querySelectorAll('.d-home-hidden-chip')).toHaveLength(0);
    expect(orderOf(container, '.d-home-reminders')).toBe('0');
    expect(orderOf(container, '.d-home-week')).toBe('1');
    expect(orderOf(container, '.d-home-quick')).toBe('2');
    expect(orderOf(container, '.d-home-insights')).toBe('6');
    expect(savedLayout()).toEqual({
      version: 1,
      order: [...DEFAULT_HOME_LAYOUT.order],
      hidden: [],
    });
  });

  it('44. сохранённая раскладка применяется при монтировании и переживает перемонтирование; битый JSON → дефолт', () => {
    localStorage.setItem(
      HOME_LAYOUT_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        order: ['quick', 'reminders', 'week', 'last', 'control', 'weeklyReview', 'insights'],
        hidden: ['control'],
      }),
    );
    const first = setup();
    expect(first.container.querySelector('.d-home-control')).toBeNull();
    expect(orderOf(first.container, '.d-home-quick')).toBe('0');
    expect(orderOf(first.container, '.d-home-reminders')).toBe('1');
    expect(orderOf(first.container, '.d-home-week')).toBe('2');
    expect(orderOf(first.container, '.d-home-last')).toBe('3');
    expect(orderOf(first.container, '.d-home-weeklyReview')).toBe('4');
    expect(orderOf(first.container, '.d-home-insights')).toBe('5');
    expect(gridCards(first.container)).toHaveLength(6);
    const hiddenRow = first.container.querySelector('.d-home-hidden-row') as HTMLElement;
    expect(hiddenRow.querySelector('.d-home-hidden-chip')?.textContent).toBe('Показать: Контроль');
    first.unmount();

    const second = setup();
    expect(second.container.querySelector('.d-home-control')).toBeNull();
    expect(orderOf(second.container, '.d-home-quick')).toBe('0');
    second.unmount();

    localStorage.setItem(HOME_LAYOUT_STORAGE_KEY, '{broken json');
    const broken = setup();
    expect(orderOf(broken.container, '.d-home-reminders')).toBe('0');
    expect(orderOf(broken.container, '.d-home-insights')).toBe('6');
    expect(gridCards(broken.container)).toHaveLength(7);
  });
});

describe('DesktopHome: Пульт 3.0 — EN-локаль новых элементов', () => {
  const CYRILLIC = /[А-Яа-яЁё]/;

  function expectNoCyrillic(root: HTMLElement) {
    expect(root.textContent ?? '').not.toMatch(CYRILLIC);
    for (const el of Array.from(root.querySelectorAll('[aria-label], [title]'))) {
      expect(el.getAttribute('aria-label') ?? '', `aria-label у ${el.tagName}`).not.toMatch(CYRILLIC);
      expect(el.getAttribute('title') ?? '', `title у ${el.tagName}`).not.toMatch(CYRILLIC);
    }
  }

  it('45. EN: диал, Weekly review, Insights и режим правки без кириллицы', () => {
    setLocale('en');
    const data = makeRichData({
      name: 'Alex',
      workout: {
        weekSessions: 3,
        weekVolumeKg: 12450,
        trainedToday: true,
        lastSession: { date: TODAY, focus: 'Chest & triceps', totalVolume: 5200.6, durationMin: 62 },
      },
      reminders: [{ time: '07:30', title: 'Weigh-in', kind: 'weigh' }],
    });
    const { container } = setup(data);
    expectNoCyrillic(container);

    const dial = container.querySelector('.d-home-hero .d-home-dial') as HTMLElement;
    expect(dial.querySelector('.d-dial-caption')?.textContent).toBe('kcal');
    expect(dial.querySelector('.d-dial-value')?.textContent).toBe('1840');
    expect(within(dial).getByRole('img').getAttribute('aria-label')).toBe(
      'Today: 1840 kcal · protein 133 g · water 1200 mL · workouts 3 · adherence 75%',
    );

    const weekly = container.querySelector('.d-home-weeklyReview') as HTMLElement;
    expect(within(weekly).getByRole('heading', { level: 2 }).textContent).toBe('Weekly review');
    expect(
      Array.from(weekly.querySelectorAll('.d-weekly-row')).map((row) => [
        row.querySelector('.d-weekly-label')?.textContent,
        norm(row.querySelector('.d-weekly-value')?.textContent),
      ]),
    ).toEqual([
      ['Workouts this week', '3'],
      ['Weekly volume', '12,450 kg'],
      ['Average kcal per day', '1,699 kcal'],
      ['7-day adherence', '75%'],
    ]);

    const insights = container.querySelector('.d-home-insights') as HTMLElement;
    expect(within(insights).getByRole('heading', { level: 2 }).textContent).toBe('Insights');
    expect(Array.from(insights.querySelectorAll('.d-insight')).map((el) => norm(el.textContent))).toEqual([
      'Workouts this week: 3',
      'Calories today: 1,840 kcal',
      'Protein today: 133 g',
      '7-day adherence: 75%',
    ]);

    const toggle = container.querySelector('.d-home-edit-toggle') as HTMLButtonElement;
    expect(toggle.textContent).toBe('Customize');
    fireEvent.click(toggle);
    expect(toggle.textContent).toBe('Done');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expectNoCyrillic(container);

    fireEvent.click(container.querySelector('.d-home-quick button[aria-label="Hide"]') as HTMLButtonElement);
    const chip = container.querySelector('.d-home-hidden-chip') as HTMLButtonElement;
    expect(chip.textContent).toBe('Show: Quick actions');
    expectNoCyrillic(container);
    const reset = Array.from(container.querySelectorAll('.d-home-hidden-row button')).find(
      (button) => button.textContent === 'Reset layout',
    ) as HTMLButtonElement;
    fireEvent.click(reset);
    expect(container.querySelector('.d-home-quick')).not.toBeNull();
    expectNoCyrillic(container);
  });

  it('46. EN: пустой снимок — диал с нулями и «No weekly data yet», без кириллицы', () => {
    setLocale('en');
    const { container } = setup(makeEmptyData());
    expectNoCyrillic(container);
    expect(container.querySelector('.d-home-weeklyReview .d-empty-text')?.textContent).toBe('No weekly data yet');
    expect(container.querySelector('.d-home-insights')).toBeNull();
    const dial = container.querySelector('.d-home-hero .d-home-dial') as HTMLElement;
    expect(within(dial).getByRole('img').getAttribute('aria-label')).toBe(
      'Today: 0 kcal · protein 0 g · water 0 mL · workouts 0 · adherence 0%',
    );
    expect(dial.querySelector('.d-dial-caption')?.textContent).toBe('kcal');
  });
});
