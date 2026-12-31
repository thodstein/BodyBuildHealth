/**
 * desktop-hub-training.test.tsx — landing-хаб «Тренинг» Windows-десктопа.
 *
 * Проверяет шапку и стат-чипы из замоканного движка тренировок, честные нули
 * при пустых и падающих данных, широкую карточку старта с последней
 * тренировкой, summary-панель «Последняя тренировка» (метрики, пустое
 * состояние, foot-кнопка), точные маршруты onOpen для всех карточек и кнопок
 * шапки, склонения ruCount и type="button" у каждой кнопки.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import type { WorkoutSession, WorkoutStats } from '../../engines/workout-logger.engine';

vi.mock('../../engines/workout-logger.engine', () => ({
  getSessionsInWeek: vi.fn(),
  getWorkoutStats: vi.fn(),
  getLastSession: vi.fn(),
}));

import { getLastSession, getSessionsInWeek, getWorkoutStats } from '../../engines/workout-logger.engine';
import { DesktopHubTraining } from '../desktop/screens/DesktopHubTraining';

const mockedSessionsInWeek = vi.mocked(getSessionsInWeek);
const mockedStats = vi.mocked(getWorkoutStats);
const mockedLastSession = vi.mocked(getLastSession);

const TODAY = '2026-11-23';
const SUB = 'План, живая тренировка, дневник и аналитика — от построения цикла до разбора объёма и техники.';

const CARD_IDS = ['start', 'planner', 'runtime', 'diary', 'analytics', 'intelligence', 'library'];
const CARD_TITLES = [
  'Начать тренировку',
  'Планировщик',
  'Тренировка',
  'Дневник',
  'Аналитика',
  'Интеллект тренировки',
  'Библиотека',
];
const CARD_TEXTS = [
  'Живая сессия: подходы, таймеры и текущий прогресс',
  'ПЛ/ББ-авто, ручной, кардио, единоборства, арм — построение плана',
  'Проведение тренировки, таймеры, учёт подходов',
  'Дневник тренировок: сегодня, история, прогресс',
  'Объём, интенсивность, PR и тренды',
  'Студии: диагностика, биомеханика, нагрузка, суставы, восстановление',
  'Каталог циклов, программы, методики, упражнения',
];
const CARD_ROUTES = [
  { tab: 'training', subTab: 'runtime', title: 'Тренировка' },
  { tab: 'training', subTab: 'planner', title: 'Планировщик' },
  { tab: 'training', subTab: 'runtime', title: 'Тренировка' },
  { tab: 'training', subTab: 'diary', title: 'Дневник тренировок' },
  { tab: 'training', subTab: 'analytics', title: 'Аналитика' },
  { tab: 'training', subTab: 'intelligence', title: 'Интеллект тренировки' },
  { tab: 'training', subTab: 'library', title: 'Библиотека' },
];

function makeSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    sessionId: 'sess-1',
    date: TODAY,
    startTime: '10:00',
    endTime: '11:02',
    durationMin: 62,
    focus: 'Грудь и трицепс',
    exercises: [],
    totalVolume: 5200,
    totalSets: 12,
    totalReps: 120,
    avgIntensity: 8,
    prCount: 1,
    notes: '',
    mesocycleWeek: 1,
    ...overrides,
  };
}

function makeStats(overrides: Partial<WorkoutStats> = {}): WorkoutStats {
  return {
    totalSessions: 42,
    totalVolume: 124500,
    totalSets: 320,
    totalReps: 3200,
    bestLifts: {},
    prCount: 7,
    streak: 5,
    weeklyVolume: [],
    exerciseFrequency: {},
    ...overrides,
  };
}

function norm(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/[\u00A0\u202F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function chip(container: HTMLElement, id: string): string {
  const el = container.querySelector(`.d-page-meta .d-chip[data-chip="${id}"]`);
  if (!el) throw new Error(`Чип ${id} не найден`);
  return norm(el.textContent);
}

function lastSessionMeta(container: HTMLElement): string {
  const el = container.querySelector('[data-hub-card="start"] .d-hub-card-meta');
  if (!el) throw new Error('Мета последней тренировки не найдена');
  return norm(el.textContent);
}

function summaryPanel(container: HTMLElement): HTMLElement {
  const el = container.querySelector<HTMLElement>('.d-hub-grid > aside.d-hub-card--summary');
  if (!el) throw new Error('Summary-панель не найдена');
  return el;
}

function summaryMetric(panel: HTMLElement, label: string): string {
  const rows = Array.from(panel.querySelectorAll('.d-hub-metric'));
  const row = rows.find((r) => norm(r.querySelector('.d-hub-metric-label')?.textContent) === label);
  if (!row) throw new Error(`Метрика ${label} не найдена`);
  return norm(row.querySelector('.d-hub-metric-value')?.textContent);
}

function setupRich() {
  mockedSessionsInWeek.mockReturnValue([
    makeSession({ sessionId: 's1' }),
    makeSession({ sessionId: 's2' }),
    makeSession({ sessionId: 's3' }),
  ]);
  mockedStats.mockReturnValue(makeStats());
  mockedLastSession.mockReturnValue(
    makeSession({ sessionId: 'last', focus: 'Грудь и трицепс', totalVolume: 5200, durationMin: 62 }),
  );
  const onOpen = vi.fn();
  const view = render(<DesktopHubTraining onOpen={onOpen} />);
  return { onOpen, ...view };
}

function setupEmpty() {
  mockedSessionsInWeek.mockReturnValue([]);
  mockedStats.mockReturnValue(makeStats({ totalSessions: 0, totalVolume: 0, streak: 0 }));
  mockedLastSession.mockReturnValue(null);
  const onOpen = vi.fn();
  const view = render(<DesktopHubTraining onOpen={onOpen} />);
  return { onOpen, ...view };
}

beforeEach(() => {
  setLocale('ru');
  vi.useFakeTimers({ toFake: ['Date'] });
  // Локальное 00:30: UTC-дата отличается, поэтому проверяется именно локальный канон даты.
  vi.setSystemTime(new Date(2026, 10, 23, 0, 30, 0));
  mockedSessionsInWeek.mockReset();
  mockedStats.mockReset();
  mockedLastSession.mockReset();
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('DesktopHubTraining: шапка и стат-чипы', () => {
  it('1. показывает eyebrow, заголовок, подзаголовок, 4 чипа из фикстуры и data-desktop-hub="training"', () => {
    const { container } = setupRich();
    const root = container.querySelector('.d-hub[data-desktop-hub="training"]');
    expect(root).not.toBeNull();
    expect(container.querySelector('.d-page-eyebrow')?.textContent).toBe('ТРЕНИНГ');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Тренировки');
    expect(norm(container.querySelector('.d-page-sub')?.textContent)).toBe(SUB);

    const chips = Array.from(container.querySelectorAll('.d-page-meta .d-chip'));
    expect(chips.length).toBe(4);
    expect(chip(container, 'week')).toBe('3 тренировки на неделе');
    expect(chip(container, 'streak')).toBe('Серия: 5 дней');
    expect(chip(container, 'total')).toBe('Всего: 42 тренировки');
    expect(chip(container, 'volume')).toBe('Объём: 124 500 кг');

    expect(mockedSessionsInWeek).toHaveBeenCalledTimes(1);
    expect(mockedSessionsInWeek).toHaveBeenCalledWith(TODAY);
    expect(mockedStats).toHaveBeenCalledTimes(1);
    expect(mockedLastSession).toHaveBeenCalledTimes(1);
  });

  it.each([
    {
      week: 1,
      streak: 1,
      total: 1,
      weekText: '1 тренировка на неделе',
      streakText: 'Серия: 1 день',
      totalText: 'Всего: 1 тренировка',
    },
    {
      week: 2,
      streak: 2,
      total: 2,
      weekText: '2 тренировки на неделе',
      streakText: 'Серия: 2 дня',
      totalText: 'Всего: 2 тренировки',
    },
    {
      week: 5,
      streak: 5,
      total: 5,
      weekText: '5 тренировок на неделе',
      streakText: 'Серия: 5 дней',
      totalText: 'Всего: 5 тренировок',
    },
    {
      week: 11,
      streak: 11,
      total: 11,
      weekText: '11 тренировок на неделе',
      streakText: 'Серия: 11 дней',
      totalText: 'Всего: 11 тренировок',
    },
    {
      week: 21,
      streak: 21,
      total: 21,
      weekText: '21 тренировка на неделе',
      streakText: 'Серия: 21 день',
      totalText: 'Всего: 21 тренировка',
    },
    {
      week: 0,
      streak: 0,
      total: 0,
      weekText: '0 тренировок на неделе',
      streakText: 'Серия: 0 дней',
      totalText: 'Всего: 0 тренировок',
    },
  ])(
    '2. склонения ruCount: week=$week, streak=$streak, total=$total',
    ({ week, streak, total, weekText, streakText, totalText }) => {
      mockedSessionsInWeek.mockReturnValue(Array.from({ length: week }, (_, i) => makeSession({ sessionId: `s${i}` })));
      mockedStats.mockReturnValue(makeStats({ streak, totalSessions: total, totalVolume: 0 }));
      mockedLastSession.mockReturnValue(null);
      const { container } = render(<DesktopHubTraining onOpen={vi.fn()} />);
      expect(chip(container, 'week')).toBe(weekText);
      expect(chip(container, 'streak')).toBe(streakText);
      expect(chip(container, 'total')).toBe(totalText);
      expect(chip(container, 'volume')).toBe('Объём: 0 кг');
    },
  );

  it('3. кнопки шапки: primary «Начать тренировку» → runtime, secondary «Дневник» → diary', () => {
    const { container, onOpen } = setupRich();
    const actions = container.querySelector('.d-page-actions') as HTMLElement;
    expect(actions).not.toBeNull();
    const buttons = within(actions).getAllByRole('button');
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['Начать тренировку', 'Дневник']);
    expect(buttons[0].className).toContain('d-btn');
    expect(buttons[0].className).toContain('d-btn-primary');
    expect(buttons[1].className).toContain('d-btn');
    expect(buttons[1].className).not.toContain('d-btn-primary');
    for (const button of buttons) expect(button.getAttribute('type')).toBe('button');

    fireEvent.click(buttons[0]);
    expect(onOpen).toHaveBeenNthCalledWith(1, { tab: 'training', subTab: 'runtime', title: 'Тренировка' });
    fireEvent.click(buttons[1]);
    expect(onOpen).toHaveBeenNthCalledWith(2, { tab: 'training', subTab: 'diary', title: 'Дневник тренировок' });
    expect(onOpen).toHaveBeenCalledTimes(2);
  });
});

describe('DesktopHubTraining: честные нули и устойчивость', () => {
  it('4. пустые данные → нули и «нет данных» без выдуманных значений', () => {
    const { container } = setupEmpty();
    expect(chip(container, 'week')).toBe('0 тренировок на неделе');
    expect(chip(container, 'streak')).toBe('Серия: 0 дней');
    expect(chip(container, 'total')).toBe('Всего: 0 тренировок');
    expect(chip(container, 'volume')).toBe('Объём: 0 кг');
    expect(lastSessionMeta(container)).toBe('Последняя тренировка: нет данных');

    const panel = summaryPanel(container);
    expect(norm(panel.querySelector('.d-hub-summary-badge')?.textContent)).toBe('—');
    expect(panel.querySelector('.d-empty2.d-hub-summary-empty')).not.toBeNull();
    expect(norm(panel.querySelector('.d-hub-summary-empty')?.textContent)).toBe(
      'Тренировок пока нет — начните первую сессию',
    );
    expect(panel.querySelectorAll('.d-hub-metric').length).toBe(0);
  });

  it('5. исключения движка → DesktopErrorState с retry; после восстановления retry рендерит хаб', () => {
    mockedSessionsInWeek.mockImplementation(() => {
      throw new Error('storage down');
    });
    mockedStats.mockImplementation(() => {
      throw new Error('storage down');
    });
    mockedLastSession.mockImplementation(() => {
      throw new Error('storage down');
    });
    const onOpen = vi.fn();
    let view: ReturnType<typeof render> | null = null;
    expect(() => {
      view = render(<DesktopHubTraining onOpen={onOpen} />);
    }).not.toThrow();
    const container = view!.container;
    const alert = screen.getByRole('alert');
    expect(alert.classList.contains('d-error-state')).toBe(true);
    expect(alert.textContent).toContain('Не удалось загрузить тренировки');
    expect(container.querySelector('.d-hub-grid')).toBeNull();
    expect(container.querySelector('.d-page-header')).not.toBeNull();
    expect(chip(container, 'week')).toBe('0 тренировок на неделе');
    expect(mockedSessionsInWeek).toHaveBeenCalledTimes(1);

    mockedSessionsInWeek.mockReturnValue([
      makeSession({ sessionId: 's1' }),
      makeSession({ sessionId: 's2' }),
      makeSession({ sessionId: 's3' }),
    ]);
    mockedStats.mockReturnValue(makeStats());
    mockedLastSession.mockReturnValue(
      makeSession({ sessionId: 'last', focus: 'Грудь и трицепс', totalVolume: 5200, durationMin: 62 }),
    );
    fireEvent.click(within(alert).getByRole('button', { name: 'Повторить' }));

    expect(screen.queryByRole('alert')).toBeNull();
    expect(chip(container, 'week')).toBe('3 тренировки на неделе');
    expect(chip(container, 'streak')).toBe('Серия: 5 дней');
    expect(chip(container, 'total')).toBe('Всего: 42 тренировки');
    expect(chip(container, 'volume')).toBe('Объём: 124 500 кг');
    expect(lastSessionMeta(container)).toBe('Последняя: Грудь и трицепс · 23 нояб. · 5 200 кг · 62 минуты');
    expect(container.querySelectorAll('.d-hub-grid > button.d-hub-card').length).toBe(7);
    expect(container.querySelectorAll('.d-hub-grid > .d-hub-card--summary').length).toBe(1);
    expect(mockedSessionsInWeek).toHaveBeenCalledTimes(2);
    expect(mockedStats).toHaveBeenCalledTimes(1);
    expect(mockedLastSession).toHaveBeenCalledTimes(1);

    fireEvent.click(container.querySelector('[data-hub-card="start"]') as HTMLElement);
    expect(onOpen).toHaveBeenCalledWith({ tab: 'training', subTab: 'runtime', title: 'Тренировка' });
  });

  it('5b. ошибка только в статистике → error state, а не молчаливые нули', () => {
    mockedSessionsInWeek.mockReturnValue([makeSession()]);
    mockedStats.mockImplementation(() => {
      throw new Error('stats down');
    });
    mockedLastSession.mockReturnValue(null);
    const { container } = render(<DesktopHubTraining onOpen={vi.fn()} />);
    const alert = screen.getByRole('alert');
    expect(alert.classList.contains('d-error-state')).toBe(true);
    expect(alert.textContent).toContain('Не удалось загрузить тренировки');
    expect(container.querySelector('.d-hub-grid')).toBeNull();
    expect(container.querySelector('.d-hub-summary')).toBeNull();
  });

  it('6. широкая карточка старта показывает последнюю тренировку (фокус, дата, объём, минуты)', () => {
    const { container } = setupRich();
    expect(lastSessionMeta(container)).toBe('Последняя: Грудь и трицепс · 23 нояб. · 5 200 кг · 62 минуты');
    expect(container.querySelector('[data-hub-card="start"]')?.className).toContain('d-hub-card--wide');
  });

  it('7. последняя тренировка без фокуса/даты → «Тренировка» без пустых сегментов', () => {
    mockedSessionsInWeek.mockReturnValue([]);
    mockedStats.mockReturnValue(makeStats());
    mockedLastSession.mockReturnValue(makeSession({ focus: '   ', date: 'bad-date', totalVolume: 0, durationMin: 0 }));
    const { container } = render(<DesktopHubTraining onOpen={vi.fn()} />);
    expect(lastSessionMeta(container)).toBe('Последняя: Тренировка · 0 кг · 0 минут');
  });
});

describe('DesktopHubTraining: карточки и маршруты', () => {
  it('8. все карточки: id, структура, иконки, стрелка и type="button"', () => {
    const { container } = setupRich();
    const cards = Array.from(container.querySelectorAll<HTMLButtonElement>('.d-hub-grid > button.d-hub-card'));
    expect(cards.map((c) => c.getAttribute('data-hub-card'))).toEqual(CARD_IDS);
    cards.forEach((card, index) => {
      expect(card.getAttribute('type')).toBe('button');
      expect(card.querySelector('.d-hub-card-icon svg')).not.toBeNull();
      expect(card.querySelector('.d-hub-card-body')).not.toBeNull();
      expect(card.querySelector('.d-hub-card-title')?.textContent).toBe(CARD_TITLES[index]);
      expect(card.querySelector('.d-hub-card-text')?.textContent).toBe(CARD_TEXTS[index]);
      expect((card.querySelector('.d-hub-card-meta')?.textContent ?? '').trim().length).toBeGreaterThan(0);
      const arrow = card.querySelector('svg.d-hub-card-arrow');
      expect(arrow).not.toBeNull();
      expect(arrow?.getAttribute('aria-hidden')).toBe('true');
    });

    expect(cards[0].className).toContain('d-hub-card');
    expect(cards[0].className).toContain('d-hub-card--wide');
    for (const card of cards.slice(1)) {
      expect(card.className).toBe('d-hub-card');
    }
  });

  it('9. клик по каждой карточке вызывает onOpen с точными {tab, subTab, title} в порядке DOM', () => {
    const { container, onOpen } = setupRich();
    const cards = Array.from(container.querySelectorAll<HTMLButtonElement>('.d-hub-grid > button.d-hub-card'));
    expect(cards.length).toBe(CARD_IDS.length);
    for (const card of cards) fireEvent.click(card);
    expect(onOpen.mock.calls.map((call) => call[0])).toEqual(CARD_ROUTES);
    expect(onOpen).toHaveBeenCalledTimes(CARD_IDS.length);
  });

  it('10. все кнопки экрана имеют type="button" (2 в шапке + 7 карточек + 1 в summary)', () => {
    const { container } = setupRich();
    const buttons = Array.from(container.querySelectorAll('button'));
    expect(buttons.length).toBe(10);
    for (const button of buttons) expect(button.getAttribute('type')).toBe('button');
    expect(container.querySelectorAll('button:not([type="button"])').length).toBe(0);
  });
});

describe('DesktopHubTraining: summary «Последняя тренировка»', () => {
  it('11. aside сразу после широкой start: заголовок, бейдж-дата и 4 метрики', () => {
    const { container } = setupRich();
    const start = container.querySelector('[data-hub-card="start"]') as HTMLElement;
    const panel = summaryPanel(container);
    expect(panel.tagName).toBe('ASIDE');
    expect(panel.getAttribute('data-hub-summary')).toBe('training-last');
    expect(panel.getAttribute('aria-label')).toBe('Последняя тренировка');
    expect(panel.hasAttribute('data-hub-card')).toBe(false);
    expect(panel.className).toBe('d-hub-card d-hub-card--summary');
    expect(start.nextElementSibling).toBe(panel);

    expect(norm(panel.querySelector('.d-hub-summary-title')?.textContent)).toBe('Последняя тренировка');
    expect(norm(panel.querySelector('.d-hub-summary-badge')?.textContent)).toBe('23 нояб.');
    expect(panel.querySelector('.d-hub-summary-empty')).toBeNull();
    expect(Array.from(panel.querySelectorAll('.d-hub-metric-label')).map((el) => norm(el.textContent))).toEqual([
      'Фокус',
      'Дата',
      'Объём',
      'Длительность',
    ]);
    expect(summaryMetric(panel, 'Фокус')).toBe('Грудь и трицепс');
    expect(summaryMetric(panel, 'Дата')).toBe('23 нояб.');
    expect(summaryMetric(panel, 'Объём')).toBe('5 200 кг');
    expect(summaryMetric(panel, 'Длительность')).toBe('62 мин');
  });

  it('12. foot-кнопка «Дневник тренировок» — ghost, type="button", ведёт в diary', () => {
    const { container, onOpen } = setupRich();
    const panel = summaryPanel(container);
    const foot = panel.querySelector('.d-hub-summary-foot button') as HTMLButtonElement;
    expect(foot).not.toBeNull();
    expect(foot.getAttribute('type')).toBe('button');
    expect(foot.className).toBe('d-btn d-btn-ghost');
    expect(norm(foot.textContent)).toBe('Дневник тренировок');
    fireEvent.click(foot);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({ tab: 'training', subTab: 'diary', title: 'Дневник тренировок' });
  });

  it('13. без последней тренировки: badge «—», empty-текст, без метрик; foot работает', () => {
    const { container, onOpen } = setupEmpty();
    const panel = summaryPanel(container);
    expect(norm(panel.querySelector('.d-hub-summary-badge')?.textContent)).toBe('—');
    expect(panel.querySelector('.d-empty2.d-hub-summary-empty')).not.toBeNull();
    expect(norm(panel.querySelector('.d-hub-summary-empty')?.textContent)).toBe(
      'Тренировок пока нет — начните первую сессию',
    );
    expect(panel.querySelectorAll('.d-hub-metric').length).toBe(0);
    expect(panel.querySelector('.d-hub-list')).toBeNull();

    const foot = panel.querySelector('.d-hub-summary-foot button') as HTMLButtonElement;
    fireEvent.click(foot);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({ tab: 'training', subTab: 'diary', title: 'Дневник тренировок' });
  });

  it('14. битые поля сессии (пустой фокус, невалидная дата, NaN/минус) → честные значения без падения', () => {
    mockedSessionsInWeek.mockReturnValue([]);
    mockedStats.mockReturnValue(makeStats({ totalSessions: 0, totalVolume: 0, streak: 0 }));
    mockedLastSession.mockReturnValue(
      makeSession({
        focus: '   ',
        date: '2026-13-99',
        totalVolume: Number.NaN,
        durationMin: -30,
      }),
    );
    let view: ReturnType<typeof render> | null = null;
    expect(() => {
      view = render(<DesktopHubTraining onOpen={vi.fn()} />);
    }).not.toThrow();
    const container = view!.container;
    const panel = summaryPanel(container);
    expect(norm(panel.querySelector('.d-hub-summary-badge')?.textContent)).toBe('—');
    expect(panel.querySelector('.d-hub-summary-empty')).toBeNull();
    expect(summaryMetric(panel, 'Фокус')).toBe('Тренировка');
    expect(summaryMetric(panel, 'Дата')).toBe('—');
    expect(summaryMetric(panel, 'Объём')).toBe('0 кг');
    expect(summaryMetric(panel, 'Длительность')).toBe('0 мин');
  });
});

describe('DesktopHubTraining: EN-локаль', () => {
  const CYRILLIC = /[А-Яа-яЁё]/;

  it('15. все статические строки, чипы, summary и карточки — по-английски, без кириллицы', () => {
    setLocale('en');
    mockedSessionsInWeek.mockReturnValue([
      makeSession({ sessionId: 's1' }),
      makeSession({ sessionId: 's2' }),
      makeSession({ sessionId: 's3' }),
    ]);
    mockedStats.mockReturnValue(makeStats());
    mockedLastSession.mockReturnValue(
      makeSession({ sessionId: 'last', focus: 'Chest & triceps', totalVolume: 5200, durationMin: 62 }),
    );
    const onOpen = vi.fn();
    const { container } = render(<DesktopHubTraining onOpen={onOpen} />);

    expect(container.querySelector('.d-page-eyebrow')?.textContent).toBe('TRAINING');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Training');
    expect(container.querySelector('.d-hub')?.getAttribute('aria-label')).toBe('Training');
    expect(chip(container, 'week')).toBe('3 trainings this week');
    expect(chip(container, 'streak')).toBe('Streak: 5 days');
    expect(chip(container, 'total')).toBe('Total: 42 trainings');
    expect(chip(container, 'volume')).toBe('Volume: 124,500 kg');
    expect(lastSessionMeta(container)).toBe('Last: Chest & triceps · Nov 23 · 5,200 kg · 62 minutes');

    const panel = summaryPanel(container);
    expect(panel.getAttribute('aria-label')).toBe('Last workout');
    expect(norm(panel.querySelector('.d-hub-summary-title')?.textContent)).toBe('Last workout');
    expect(norm(panel.querySelector('.d-hub-summary-badge')?.textContent)).toBe('Nov 23');
    expect(Array.from(panel.querySelectorAll('.d-hub-metric-label')).map((el) => norm(el.textContent))).toEqual([
      'Focus',
      'Date',
      'Volume',
      'Duration',
    ]);
    expect(summaryMetric(panel, 'Focus')).toBe('Chest & triceps');
    expect(summaryMetric(panel, 'Date')).toBe('Nov 23');
    expect(summaryMetric(panel, 'Volume')).toBe('5,200 kg');
    expect(summaryMetric(panel, 'Duration')).toBe('62 min');
    expect(norm(panel.querySelector('.d-hub-summary-foot button')?.textContent)).toBe('Workout diary');

    const cards = Array.from(container.querySelectorAll<HTMLButtonElement>('.d-hub-grid > button.d-hub-card'));
    expect(cards.map((c) => norm(c.querySelector('.d-hub-card-title')?.textContent))).toEqual([
      'Start workout',
      'Planner',
      'Workout',
      'Diary',
      'Analytics',
      'Training intelligence',
      'Library',
    ]);
    const actions = within(container.querySelector('.d-page-actions') as HTMLElement).getAllByRole('button');
    expect(actions.map((b) => norm(b.textContent))).toEqual(['Start workout', 'Diary']);
    expect(CYRILLIC.test(container.textContent ?? '')).toBe(false);

    fireEvent.click(cards[1]);
    expect(onOpen).toHaveBeenCalledWith({ tab: 'training', subTab: 'planner', title: 'Planner' });
  });

  it('16. EN-локаль: пустые данные и empty-state без кириллицы', () => {
    setLocale('en');
    mockedSessionsInWeek.mockReturnValue([]);
    mockedStats.mockReturnValue(makeStats({ totalSessions: 0, totalVolume: 0, streak: 0 }));
    mockedLastSession.mockReturnValue(null);
    const { container } = render(<DesktopHubTraining onOpen={vi.fn()} />);

    expect(chip(container, 'week')).toBe('0 trainings this week');
    expect(chip(container, 'streak')).toBe('Streak: 0 days');
    expect(chip(container, 'total')).toBe('Total: 0 trainings');
    expect(chip(container, 'volume')).toBe('Volume: 0 kg');
    expect(lastSessionMeta(container)).toBe('Last workout: no data');
    const panel = summaryPanel(container);
    expect(norm(panel.querySelector('.d-hub-summary-empty')?.textContent)).toBe(
      'No workouts yet — start your first session',
    );
    expect(CYRILLIC.test(container.textContent ?? '')).toBe(false);
  });

  it('17. EN-локаль: ошибка загрузки — английские тексты и retry', () => {
    setLocale('en');
    mockedSessionsInWeek.mockImplementation(() => {
      throw new Error('storage down');
    });
    mockedStats.mockReturnValue(makeStats());
    mockedLastSession.mockReturnValue(null);
    const { container } = render(<DesktopHubTraining onOpen={vi.fn()} />);

    const alert = screen.getByRole('alert');
    expect(alert.classList.contains('d-error-state')).toBe(true);
    expect(alert.textContent).toContain("Couldn't load training");
    expect(within(alert).getByRole('button', { name: 'Retry' })).toBeDefined();
    expect(container.querySelector('.d-hub-grid')).toBeNull();
    expect(CYRILLIC.test(container.textContent ?? '')).toBe(false);
  });
});
