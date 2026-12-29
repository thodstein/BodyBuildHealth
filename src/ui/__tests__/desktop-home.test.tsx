/**
 * desktop-home.test.tsx — домашний «Пульт» Windows-десктопа.
 * Проверяет приветствие, KPI, напоминания, недельный график, последнюю
 * тренировку, контроль рисков, быстрые действия, пустой снимок и обновление
 * по focus/интервалу 60 с.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react';

vi.mock('../../core/desktop-home-data', () => ({
  loadDesktopHomeData: vi.fn(),
}));

import { loadDesktopHomeData, type DesktopHomeData } from '../../core/desktop-home-data';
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
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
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

    const chart = within(card).getByRole('img');
    expect(chart.className).toBe('d-week-bars');
    expect(chart.getAttribute('aria-label')).toBe('Калории за 7 дней, максимум 2200 ккал');

    const cols = Array.from(chart.querySelectorAll('.d-week-bar-col'));
    expect(cols).toHaveLength(7);
    const bars = Array.from(chart.querySelectorAll('.d-week-bar')) as HTMLElement[];
    expect(bars).toHaveLength(7);
    expect(bars.map((bar) => bar.style.height)).toEqual(['95%', '4%', '82%', '89%', '100%', '91%', '84%']);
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
    expect(card.querySelectorAll('.d-week-bar')).toHaveLength(0);
    expect(card.querySelector('.d-empty')?.textContent).toBe('За 7 дней нет записей питания');
    expect(norm(card.querySelector('.d-week-protein')?.textContent)).toBe('Белок за сегодня: 0 г');

    fireEvent.click(within(card).getByRole('button', { name: 'Записать приём пищи' }));
    expect(onNavigate).toHaveBeenCalledWith('add-meal');
  });
});

describe('DesktopHome: последняя тренировка', () => {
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

  it('17. ошибка загрузчика не роняет компонент: безопасный пустой снимок', () => {
    mockedLoad.mockImplementation(() => {
      throw new Error('storage broken');
    });
    const onNavigate = vi.fn();
    const { container } = render(<DesktopHome onNavigate={onNavigate} />);
    expect(container.querySelector('[data-desktop="home"]')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('атлет');
    expect(screen.getByText('Напоминаний на сегодня нет')).not.toBeNull();
    expect(screen.getByText('За 7 дней нет записей питания')).not.toBeNull();
    expect(screen.getByText('Тренировок пока нет')).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(kpiValue(container, 'kcal')).toBe('0 ккал');
    expect(kpiValue(container, 'water')).toBe('0 мл');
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
