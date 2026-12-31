/**
 * desktop-hub-nutrition.test.tsx — landing-хаб «Питание» Windows-десктопа.
 *
 * Проверяет шапку и стат-чипы по реальному дневнику v2 / воде / цели плана,
 * честные нули при пустом и битом хранилище, склонения записей, summary-панель
 * «Сегодня» (метрики, метр калорий, foot-кнопка), раскладку wide/half,
 * точные маршруты onOpen для всех карточек и кнопок шапки, флаг sessionStorage
 * `he:nut-open=add` (и его отказ не ломает переход), type="button".
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';

const hoisted = vi.hoisted(() => ({
  readDiaryV2: null as null | typeof import('../screens/NutritionScreen_parts/diary-storage-v2').readDiaryV2,
}));

vi.mock('../screens/NutritionScreen_parts/diary-storage-v2', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../screens/NutritionScreen_parts/diary-storage-v2')>();
  hoisted.readDiaryV2 = actual.readDiaryV2;
  return { ...actual, readDiaryV2: vi.fn(actual.readDiaryV2) };
});

import { readDiaryV2, writeDiaryV2 } from '../screens/NutritionScreen_parts/diary-storage-v2';
import { DesktopHubNutrition } from '../desktop/screens/DesktopHubNutrition';

const mockedReadDiary = vi.mocked(readDiaryV2);

const TODAY = '2026-11-23';
const TARGETS_KEY = 'he_plan_kbju_targets';
const WATER_KEY = 'he_water_log';
const SUB = 'Дневник калорий и БЖУ, план рациона, рецепты и разбор питания — цель и факт в одном месте.';

const CARD_IDS = ['diary', 'mealplan', 'catalog', 'reference', 'charts', 'reports'];
const CARD_TITLES = ['Дневник и аналитика', 'Мой рацион', 'Кухня и каталог', 'Знания и анализ', 'Графики', 'Отчёты'];
const CARD_ROUTES = [
  { tab: 'nutrition', subTab: 'diary', title: 'Дневник питания' },
  { tab: 'nutrition', subTab: 'mealplan', title: 'Мой рацион' },
  { tab: 'nutrition', subTab: 'catalog', title: 'Кухня и каталог' },
  { tab: 'nutrition', subTab: 'reference', title: 'Знания и анализ' },
  { tab: 'nutrition', subTab: 'charts', title: 'Графики' },
  { tab: 'nutrition', subTab: 'reports', title: 'Отчёты' },
];
const CARD_CLASSES = [
  'd-hub-card d-hub-card--wide',
  'd-hub-card',
  'd-hub-card',
  'd-hub-card',
  'd-hub-card d-hub-card--half',
  'd-hub-card d-hub-card--half',
];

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

/** Дневник за сегодня: 946 ккал, Б 56 · Ж 19 · У 129, 3 записи (+ вчерашний день, который не считаем). */
function seedDiary() {
  writeDiaryV2({
    [TODAY]: {
      meals: {
        Завтрак: [
          { name: 'Овсянка', kcal: 320, p: 12, f: 6, c: 54, qty: 200 },
          { name: 'Банан', kcal: 105, p: 1.3, f: 0.4, c: 27, qty: 120 },
        ],
        Обед: [{ name: 'Курица с рисом', kcal: 520.6, p: 42.4, f: 12.2, c: 48.3, qty: 350 }],
        Перекус: [],
      },
    },
    '2026-11-22': {
      meals: {
        Завтрак: [{ name: 'Вчерашняя каша', kcal: 999, p: 99, f: 99, c: 99, qty: 300 }],
      },
    },
  });
}

function seedTargets(targets: unknown) {
  localStorage.setItem(TARGETS_KEY, JSON.stringify(targets));
}

function seedWater(rows: unknown) {
  localStorage.setItem(WATER_KEY, JSON.stringify(rows));
}

function setupRich() {
  seedDiary();
  seedTargets({ kcal: 2400, protein: 180, fats: 80, carbs: 260 });
  seedWater([
    { date: TODAY, amountMl: 500 },
    { date: TODAY, amountMl: 250 },
    { date: '2026-11-22', amountMl: 1500 },
  ]);
  const onOpen = vi.fn();
  const view = render(<DesktopHubNutrition onOpen={onOpen} />);
  return { onOpen, ...view };
}

beforeEach(() => {
  setLocale('ru');
  vi.useFakeTimers({ toFake: ['Date'] });
  // Локальное 00:30: UTC-дата отличается, поэтому проверяется именно локальный канон даты.
  vi.setSystemTime(new Date(2026, 10, 23, 0, 30, 0));
  localStorage.clear();
  sessionStorage.clear();
  mockedReadDiary.mockReset();
  if (hoisted.readDiaryV2) mockedReadDiary.mockImplementation(hoisted.readDiaryV2);
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('DesktopHubNutrition: шапка и стат-чипы', () => {
  it('1. eyebrow, заголовок, подзаголовок, 4 чипа из дневника/воды/цели и data-desktop-hub="nutrition"', () => {
    const { container } = setupRich();
    expect(container.querySelector('.d-hub[data-desktop-hub="nutrition"]')).not.toBeNull();
    expect(container.querySelector('.d-page-eyebrow')?.textContent).toBe('ПИТАНИЕ');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Питание');
    expect(norm(container.querySelector('.d-page-sub')?.textContent)).toBe(SUB);

    expect(container.querySelectorAll('.d-page-meta .d-chip').length).toBe(4);
    expect(chip(container, 'kcal')).toBe('Сегодня: 946 / 2400 ккал');
    expect(chip(container, 'macros')).toBe('Б 56 г · Ж 19 г · У 129 г');
    expect(chip(container, 'water')).toBe('Вода 750 мл');
    expect(chip(container, 'entries')).toBe('3 записи');
  });

  it('2. без цели плана показывает «Сегодня: N ккал» без «/»', () => {
    seedDiary();
    const { container } = render(<DesktopHubNutrition onOpen={vi.fn()} />);
    expect(chip(container, 'kcal')).toBe('Сегодня: 946 ккал');
    expect(chip(container, 'macros')).toBe('Б 56 г · Ж 19 г · У 129 г');
    expect(chip(container, 'water')).toBe('Вода 0 мл');
  });

  it('3. частичная цель {kcal} без макросов читается из сырого he_plan_kbju_targets', () => {
    seedDiary();
    seedTargets({ kcal: 2200 });
    const { container } = render(<DesktopHubNutrition onOpen={vi.fn()} />);
    expect(chip(container, 'kcal')).toBe('Сегодня: 946 / 2200 ккал');
  });

  it.each([
    { n: 0, text: '0 записей' },
    { n: 1, text: '1 запись' },
    { n: 2, text: '2 записи' },
    { n: 5, text: '5 записей' },
    { n: 11, text: '11 записей' },
    { n: 21, text: '21 запись' },
  ])('4. склонение числа записей: $n → «$text»', ({ n, text }) => {
    const items = Array.from({ length: n }, (_, i) => ({
      name: `Яблоко ${i + 1}`,
      kcal: 50,
      p: 0.5,
      f: 0.2,
      c: 13,
      qty: 100,
    }));
    writeDiaryV2({ [TODAY]: { meals: { Перекус: items } } });
    const { container } = render(<DesktopHubNutrition onOpen={vi.fn()} />);
    expect(chip(container, 'entries')).toBe(text);
  });
});

describe('DesktopHubNutrition: честные нули и устойчивость', () => {
  it('5. пустое хранилище → нули; записи за другие даты не учитываются', () => {
    writeDiaryV2({
      '2026-11-22': { meals: { Завтрак: [{ name: 'Вчерашняя каша', kcal: 999, p: 99, f: 99, c: 99, qty: 300 }] } },
    });
    const { container } = render(<DesktopHubNutrition onOpen={vi.fn()} />);
    expect(chip(container, 'kcal')).toBe('Сегодня: 0 ккал');
    expect(chip(container, 'macros')).toBe('Б 0 г · Ж 0 г · У 0 г');
    expect(chip(container, 'water')).toBe('Вода 0 мл');
    expect(chip(container, 'entries')).toBe('0 записей');
    expect(container.querySelectorAll('.d-hub-grid > button.d-hub-card').length).toBe(6);
    expect(container.querySelectorAll('.d-hub-grid > .d-hub-card--summary').length).toBe(1);
    expect(container.querySelectorAll('.d-hub-card').length).toBe(7);

    const panel = summaryPanel(container);
    expect(summaryMetric(panel, 'Калории')).toBe('0 ккал');
    expect(summaryMetric(panel, 'Белок')).toBe('0 г');
    expect(summaryMetric(panel, 'Жиры')).toBe('0 г');
    expect(summaryMetric(panel, 'Углеводы')).toBe('0 г');
    expect(summaryMetric(panel, 'Вода')).toBe('0 мл');
    expect(panel.querySelector('.d-hub-meter')).toBeNull();
  });

  it('6. полностью пустое хранилище → нули без исключений', () => {
    let view: ReturnType<typeof render> | null = null;
    expect(() => {
      view = render(<DesktopHubNutrition onOpen={vi.fn()} />);
    }).not.toThrow();
    const container = view!.container;
    expect(chip(container, 'kcal')).toBe('Сегодня: 0 ккал');
    expect(chip(container, 'macros')).toBe('Б 0 г · Ж 0 г · У 0 г');
    expect(chip(container, 'water')).toBe('Вода 0 мл');
    expect(chip(container, 'entries')).toBe('0 записей');
    expect(summaryMetric(summaryPanel(container), 'Калории')).toBe('0 ккал');
    expect(summaryPanel(container).querySelector('.d-hub-meter')).toBeNull();
  });

  it('7. падение readDiaryV2 → DesktopErrorState; retry после восстановления рендерит хаб с честными нулями', () => {
    mockedReadDiary.mockImplementation(() => {
      throw new Error('storage down');
    });
    localStorage.setItem(WATER_KEY, '{broken');
    localStorage.setItem(TARGETS_KEY, '{broken');
    let view: ReturnType<typeof render> | null = null;
    expect(() => {
      view = render(<DesktopHubNutrition onOpen={vi.fn()} />);
    }).not.toThrow();
    const container = view!.container;
    const alert = screen.getByRole('alert');
    expect(alert.classList.contains('d-error-state')).toBe(true);
    expect(alert.textContent).toContain('Не удалось загрузить питание');
    expect(container.querySelector('.d-hub-grid')).toBeNull();
    expect(container.querySelector('.d-page-header')).not.toBeNull();
    expect(container.querySelectorAll('.d-hub-card').length).toBe(0);
    expect(mockedReadDiary).toHaveBeenCalledTimes(1);

    mockedReadDiary.mockImplementation(hoisted.readDiaryV2!);
    fireEvent.click(within(alert).getByRole('button', { name: 'Повторить' }));

    expect(screen.queryByRole('alert')).toBeNull();
    expect(mockedReadDiary).toHaveBeenCalledTimes(2);
    expect(chip(container, 'kcal')).toBe('Сегодня: 0 ккал');
    expect(chip(container, 'macros')).toBe('Б 0 г · Ж 0 г · У 0 г');
    expect(chip(container, 'water')).toBe('Вода 0 мл');
    expect(chip(container, 'entries')).toBe('0 записей');
    expect(container.querySelectorAll('.d-hub-grid > button.d-hub-card').length).toBe(6);
    expect(container.querySelectorAll('.d-hub-grid > .d-hub-card--summary').length).toBe(1);
    expect(container.querySelectorAll('.d-hub-card').length).toBe(7);

    const panel = summaryPanel(container);
    expect(norm(panel.querySelector('.d-hub-summary-badge')?.textContent)).toBe('23 нояб.');
    expect(summaryMetric(panel, 'Калории')).toBe('0 ккал');
    expect(summaryMetric(panel, 'Белок')).toBe('0 г');
    expect(summaryMetric(panel, 'Жиры')).toBe('0 г');
    expect(summaryMetric(panel, 'Углеводы')).toBe('0 г');
    expect(summaryMetric(panel, 'Вода')).toBe('0 мл');
    expect(panel.querySelector('.d-hub-meter')).toBeNull();
  });

  it('7c. отказ localStorage.getItem (реальный сбой хранилища) → error state; retry после восстановления', () => {
    const originalGetItem = localStorage.getItem;
    const getSpy = vi.spyOn(localStorage, 'getItem').mockImplementation((key: string) => {
      if (key === WATER_KEY) throw new Error('SecurityError');
      return originalGetItem(key);
    });
    const { container } = render(<DesktopHubNutrition onOpen={vi.fn()} />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Не удалось загрузить питание');
    expect(container.querySelector('.d-hub-grid')).toBeNull();
    getSpy.mockRestore();

    fireEvent.click(within(alert).getByRole('button', { name: 'Повторить' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(chip(container, 'kcal')).toBe('Сегодня: 0 ккал');
    expect(container.querySelectorAll('.d-hub-grid > button.d-hub-card').length).toBe(6);
  });

  it('7b. мусорные значения дневника/воды/цели → честные нули, без метра и исключений', () => {
    mockedReadDiary.mockReturnValue({
      [TODAY]: {
        meals: {
          Завтрак: [{ name: 'Битое', kcal: Number.NaN, p: -5, f: 'oops', c: null, qty: 100 }, null],
        },
      },
    } as never);
    localStorage.setItem(
      WATER_KEY,
      JSON.stringify([{ date: TODAY, amountMl: 'много' }, null, { date: TODAY, amountMl: -300 }]),
    );
    seedTargets({ kcal: -100, protein: 100, fats: 50, carbs: 200 });
    let view: ReturnType<typeof render> | null = null;
    expect(() => {
      view = render(<DesktopHubNutrition onOpen={vi.fn()} />);
    }).not.toThrow();
    const container = view!.container;
    expect(chip(container, 'kcal')).toBe('Сегодня: 0 ккал');
    expect(chip(container, 'macros')).toBe('Б 0 г · Ж 0 г · У 0 г');
    expect(chip(container, 'water')).toBe('Вода 0 мл');
    expect(chip(container, 'entries')).toBe('1 запись');

    const panel = summaryPanel(container);
    expect(norm(panel.querySelector('.d-hub-summary-badge')?.textContent)).toBe('23 нояб.');
    expect(summaryMetric(panel, 'Калории')).toBe('0 ккал');
    expect(summaryMetric(panel, 'Белок')).toBe('0 г');
    expect(summaryMetric(panel, 'Жиры')).toBe('0 г');
    expect(summaryMetric(panel, 'Углеводы')).toBe('0 г');
    expect(summaryMetric(panel, 'Вода')).toBe('0 мл');
    expect(panel.querySelector('.d-hub-meter')).toBeNull();
  });

  it('8. вода: массив с несколькими записями за сегодня суммируется, старый одиночный объект тоже читается', () => {
    seedWater([
      { date: TODAY, amountMl: 300 },
      { date: TODAY, amountMl: 450 },
      { date: '2026-11-22', amountMl: 2000 },
      { date: TODAY, amountMl: -500 },
      { date: TODAY, amountMl: 'bad' },
    ]);
    const first = render(<DesktopHubNutrition onOpen={vi.fn()} />);
    expect(chip(first.container, 'water')).toBe('Вода 750 мл');
    expect(summaryMetric(summaryPanel(first.container), 'Вода')).toBe('750 мл');
    cleanup();

    seedWater({ date: TODAY, amountMl: 900 });
    const second = render(<DesktopHubNutrition onOpen={vi.fn()} />);
    expect(chip(second.container, 'water')).toBe('Вода 900 мл');
    expect(summaryMetric(summaryPanel(second.container), 'Вода')).toBe('900 мл');
  });
});

describe('DesktopHubNutrition: карточки, маршруты и действия шапки', () => {
  it('9. все карточки: id, структура, иконки, стрелка и type="button"', () => {
    const { container } = setupRich();
    const cards = Array.from(container.querySelectorAll<HTMLButtonElement>('.d-hub-grid > button.d-hub-card'));
    expect(cards.map((c) => c.getAttribute('data-hub-card'))).toEqual(CARD_IDS);
    cards.forEach((card, index) => {
      expect(card.getAttribute('type')).toBe('button');
      expect(card.className).toBe(CARD_CLASSES[index]);
      expect(card.querySelector('.d-hub-card-icon svg')).not.toBeNull();
      expect(card.querySelector('.d-hub-card-body')).not.toBeNull();
      expect(card.querySelector('.d-hub-card-title')?.textContent).toBe(CARD_TITLES[index]);
      expect((card.querySelector('.d-hub-card-text')?.textContent ?? '').trim().length).toBeGreaterThan(0);
      expect((card.querySelector('.d-hub-card-meta')?.textContent ?? '').trim().length).toBeGreaterThan(0);
      const arrow = card.querySelector('svg.d-hub-card-arrow');
      expect(arrow).not.toBeNull();
      expect(arrow?.getAttribute('aria-hidden')).toBe('true');
    });
  });

  it('10. клик по каждой карточке вызывает onOpen с точными {tab, subTab, title} в порядке DOM', () => {
    const { container, onOpen } = setupRich();
    const cards = Array.from(container.querySelectorAll<HTMLButtonElement>('.d-hub-grid > button.d-hub-card'));
    expect(cards.length).toBe(CARD_IDS.length);
    for (const card of cards) fireEvent.click(card);
    expect(onOpen.mock.calls.map((call) => call[0])).toEqual(CARD_ROUTES);
    expect(onOpen).toHaveBeenCalledTimes(CARD_IDS.length);
  });

  it('11. primary «Записать приём пищи»: ставит he:nut-open=add до onOpen → diary; secondary «Рецепты» → recipes без флага', () => {
    const { container, onOpen } = setupRich();
    const actions = container.querySelector('.d-page-actions') as HTMLElement;
    const buttons = within(actions).getAllByRole('button');
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['Записать приём пищи', 'Рецепты']);
    expect(buttons[0].className).toContain('d-btn');
    expect(buttons[0].className).toContain('d-btn-primary');
    expect(buttons[1].className).toContain('d-btn');
    expect(buttons[1].className).not.toContain('d-btn-primary');
    for (const button of buttons) expect(button.getAttribute('type')).toBe('button');

    let flagDuringOpen: string | null = 'не вызывался';
    onOpen.mockImplementationOnce(() => {
      flagDuringOpen = sessionStorage.getItem('he:nut-open');
    });
    fireEvent.click(buttons[0]);
    expect(flagDuringOpen).toBe('add');
    expect(sessionStorage.getItem('he:nut-open')).toBe('add');
    expect(onOpen).toHaveBeenNthCalledWith(1, {
      tab: 'nutrition',
      subTab: 'diary',
      title: 'Дневник питания',
    });

    sessionStorage.clear();
    fireEvent.click(buttons[1]);
    expect(onOpen).toHaveBeenNthCalledWith(2, { tab: 'nutrition', subTab: 'recipes', title: 'Рецепты' });
    expect(sessionStorage.getItem('he:nut-open')).toBeNull();
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('12. отказ sessionStorage.setItem не мешает переходу «Записать приём пищи»', () => {
    const { container, onOpen } = setupRich();
    const originalSetItem = Storage.prototype.setItem;
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === 'he:nut-open') throw new Error('QuotaExceededError');
      originalSetItem.call(this, key, value);
    });

    const primary = within(container.querySelector('.d-page-actions') as HTMLElement).getAllByRole('button')[0];
    expect(() => fireEvent.click(primary)).not.toThrow();
    expect(setSpy).toHaveBeenCalledWith('he:nut-open', 'add');
    expect(sessionStorage.getItem('he:nut-open')).toBeNull();
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({ tab: 'nutrition', subTab: 'diary', title: 'Дневник питания' });
    setSpy.mockRestore();
  });

  it('13. все кнопки экрана имеют type="button" (2 в шапке + 6 карточек + 1 в summary)', () => {
    const { container } = setupRich();
    const buttons = Array.from(container.querySelectorAll('button'));
    expect(buttons.length).toBe(9);
    for (const button of buttons) expect(button.getAttribute('type')).toBe('button');
    expect(container.querySelectorAll('button:not([type="button"])').length).toBe(0);
  });
});

describe('DesktopHubNutrition: summary «Сегодня» и bento-раскладка', () => {
  it('14. порядок детей сетки: diary wide → summary → 3 обычных → 2 half (ровные ряды 12 колонок)', () => {
    const { container } = setupRich();
    const children = Array.from(container.querySelectorAll('.d-hub-grid > *'));
    expect(children.map((el) => el.getAttribute('data-hub-card') ?? el.getAttribute('data-hub-summary'))).toEqual([
      'diary',
      'nutrition-today',
      'mealplan',
      'catalog',
      'reference',
      'charts',
      'reports',
    ]);
    expect(container.querySelectorAll('.d-hub-grid > button.d-hub-card--wide').length).toBe(1);
    expect(container.querySelectorAll('.d-hub-grid > button.d-hub-card--half').length).toBe(2);
    expect(container.querySelectorAll('.d-hub-grid > .d-hub-card--summary').length).toBe(1);
    expect(container.querySelectorAll('.d-hub-grid > button.d-hub-card').length).toBe(6);
  });

  it('15. aside сразу после широкой diary: заголовок, бейдж-дата, 5 метрик и метр калорий', () => {
    const { container } = setupRich();
    const diary = container.querySelector('[data-hub-card="diary"]') as HTMLElement;
    const panel = summaryPanel(container);
    expect(panel.tagName).toBe('ASIDE');
    expect(panel.getAttribute('data-hub-summary')).toBe('nutrition-today');
    expect(panel.getAttribute('aria-label')).toBe('Сегодня');
    expect(panel.hasAttribute('data-hub-card')).toBe(false);
    expect(panel.className).toBe('d-hub-card d-hub-card--summary');
    expect(diary.className).toBe('d-hub-card d-hub-card--wide');
    expect(diary.nextElementSibling).toBe(panel);

    expect(norm(panel.querySelector('.d-hub-summary-title')?.textContent)).toBe('Сегодня');
    expect(norm(panel.querySelector('.d-hub-summary-badge')?.textContent)).toBe('23 нояб.');
    expect(Array.from(panel.querySelectorAll('.d-hub-metric-label')).map((el) => norm(el.textContent))).toEqual([
      'Калории',
      'Белок',
      'Жиры',
      'Углеводы',
      'Вода',
    ]);
    expect(summaryMetric(panel, 'Калории')).toBe('946 / 2400');
    expect(summaryMetric(panel, 'Белок')).toBe('56 г');
    expect(summaryMetric(panel, 'Жиры')).toBe('19 г');
    expect(summaryMetric(panel, 'Углеводы')).toBe('129 г');
    expect(summaryMetric(panel, 'Вода')).toBe('750 мл');

    const body = panel.querySelector('.d-hub-summary-body') as HTMLElement;
    expect(
      Array.from(body.children).every(
        (el) => el.classList.contains('d-hub-metric') || el.classList.contains('d-hub-meter'),
      ),
    ).toBe(true);

    const meter = panel.querySelector('.d-hub-meter') as HTMLElement;
    expect(meter).not.toBeNull();
    expect(meter.getAttribute('role')).toBe('img');
    expect(meter.getAttribute('aria-label')).toBe('Калории: 946 из 2400');
    const fill = meter.querySelector('.d-hub-meter-fill') as HTMLElement;
    expect(fill).not.toBeNull();
    expect(fill.style.width).toBe('39%');
  });

  it('16. без цели плана: «Калории» = «N ккал», метр не рендерится', () => {
    seedDiary();
    const { container } = render(<DesktopHubNutrition onOpen={vi.fn()} />);
    const panel = summaryPanel(container);
    expect(summaryMetric(panel, 'Калории')).toBe('946 ккал');
    expect(summaryMetric(panel, 'Белок')).toBe('56 г');
    expect(summaryMetric(panel, 'Жиры')).toBe('19 г');
    expect(summaryMetric(panel, 'Углеводы')).toBe('129 г');
    expect(panel.querySelector('.d-hub-meter')).toBeNull();
  });

  it('17. перебор цели: метр ограничен 100%, aria-label показывает факт и цель', () => {
    writeDiaryV2({
      [TODAY]: { meals: { Обед: [{ name: 'Калорийный обед', kcal: 3000, p: 100, f: 80, c: 300, qty: 500 }] } },
    });
    seedTargets({ kcal: 2000, protein: 150, fats: 70, carbs: 250 });
    const { container } = render(<DesktopHubNutrition onOpen={vi.fn()} />);
    const panel = summaryPanel(container);
    expect(summaryMetric(panel, 'Калории')).toBe('3000 / 2000');
    const meter = panel.querySelector('.d-hub-meter') as HTMLElement;
    expect(meter).not.toBeNull();
    expect(meter.getAttribute('aria-label')).toBe('Калории: 3000 из 2000');
    expect((meter.querySelector('.d-hub-meter-fill') as HTMLElement).style.width).toBe('100%');
  });

  it('18. foot-кнопка «Дневник питания» — ghost, type="button", ведёт в diary без флага he:nut-open', () => {
    const { container, onOpen } = setupRich();
    const panel = summaryPanel(container);
    const foot = panel.querySelector('.d-hub-summary-foot button') as HTMLButtonElement;
    expect(foot).not.toBeNull();
    expect(foot.getAttribute('type')).toBe('button');
    expect(foot.className).toBe('d-btn d-btn-ghost');
    expect(norm(foot.textContent)).toBe('Дневник питания');
    fireEvent.click(foot);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({ tab: 'nutrition', subTab: 'diary', title: 'Дневник питания' });
    expect(sessionStorage.getItem('he:nut-open')).toBeNull();
  });
});

describe('DesktopHubNutrition: EN-локаль', () => {
  const CYRILLIC = /[А-Яа-яЁё]/;

  it('19. все статические строки, чипы, summary, метр и карточки — по-английски, без кириллицы', () => {
    setLocale('en');
    writeDiaryV2({
      [TODAY]: {
        meals: {
          Breakfast: [
            { name: 'Oats', kcal: 320, p: 12, f: 6, c: 54, qty: 200 },
            { name: 'Banana', kcal: 105, p: 1.3, f: 0.4, c: 27, qty: 120 },
          ],
          Lunch: [{ name: 'Chicken & rice', kcal: 520.6, p: 42.4, f: 12.2, c: 48.3, qty: 350 }],
          Snack: [],
        },
      },
    });
    seedTargets({ kcal: 2400, protein: 180, fats: 80, carbs: 260 });
    seedWater([
      { date: TODAY, amountMl: 500 },
      { date: TODAY, amountMl: 250 },
    ]);
    const onOpen = vi.fn();
    const { container } = render(<DesktopHubNutrition onOpen={onOpen} />);

    expect(container.querySelector('.d-page-eyebrow')?.textContent).toBe('NUTRITION');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nutrition');
    expect(container.querySelector('.d-hub')?.getAttribute('aria-label')).toBe('Nutrition');
    expect(chip(container, 'kcal')).toBe('Today: 946 / 2400 kcal');
    expect(chip(container, 'macros')).toBe('P 56 g · F 19 g · C 129 g');
    expect(chip(container, 'water')).toBe('Water 750 ml');
    expect(chip(container, 'entries')).toBe('3 entries');

    const panel = summaryPanel(container);
    expect(panel.getAttribute('aria-label')).toBe('Today');
    expect(norm(panel.querySelector('.d-hub-summary-title')?.textContent)).toBe('Today');
    expect(norm(panel.querySelector('.d-hub-summary-badge')?.textContent)).toBe('Nov 23');
    expect(Array.from(panel.querySelectorAll('.d-hub-metric-label')).map((el) => norm(el.textContent))).toEqual([
      'Calories',
      'Protein',
      'Fat',
      'Carbs',
      'Water',
    ]);
    expect(summaryMetric(panel, 'Calories')).toBe('946 / 2400');
    expect(summaryMetric(panel, 'Protein')).toBe('56 g');
    expect(summaryMetric(panel, 'Fat')).toBe('19 g');
    expect(summaryMetric(panel, 'Carbs')).toBe('129 g');
    expect(summaryMetric(panel, 'Water')).toBe('750 ml');
    const meter = panel.querySelector('.d-hub-meter') as HTMLElement;
    expect(meter.getAttribute('aria-label')).toBe('Calories: 946 of 2400');
    expect((meter.querySelector('.d-hub-meter-fill') as HTMLElement).style.width).toBe('39%');
    expect(norm(panel.querySelector('.d-hub-summary-foot button')?.textContent)).toBe('Nutrition diary');

    const cards = Array.from(container.querySelectorAll<HTMLButtonElement>('.d-hub-grid > button.d-hub-card'));
    expect(cards.map((c) => norm(c.querySelector('.d-hub-card-title')?.textContent))).toEqual([
      'Diary & analytics',
      'My meal plan',
      'Kitchen & catalog',
      'Knowledge & analysis',
      'Charts',
      'Reports',
    ]);
    const actions = within(container.querySelector('.d-page-actions') as HTMLElement).getAllByRole('button');
    expect(actions.map((b) => norm(b.textContent))).toEqual(['Log a meal', 'Recipes']);
    expect(CYRILLIC.test(container.textContent ?? '')).toBe(false);

    fireEvent.click(cards[1]);
    expect(onOpen).toHaveBeenCalledWith({ tab: 'nutrition', subTab: 'mealplan', title: 'My meal plan' });
  });

  it('20. EN-локаль: пустое хранилище — нули и английские подписи без кириллицы', () => {
    setLocale('en');
    const { container } = render(<DesktopHubNutrition onOpen={vi.fn()} />);

    expect(chip(container, 'kcal')).toBe('Today: 0 kcal');
    expect(chip(container, 'macros')).toBe('P 0 g · F 0 g · C 0 g');
    expect(chip(container, 'water')).toBe('Water 0 ml');
    expect(chip(container, 'entries')).toBe('0 entries');
    const panel = summaryPanel(container);
    expect(norm(panel.querySelector('.d-hub-summary-badge')?.textContent)).toBe('Nov 23');
    expect(summaryMetric(panel, 'Calories')).toBe('0 kcal');
    expect(summaryMetric(panel, 'Protein')).toBe('0 g');
    expect(summaryMetric(panel, 'Water')).toBe('0 ml');
    expect(panel.querySelector('.d-hub-meter')).toBeNull();
    expect(CYRILLIC.test(container.textContent ?? '')).toBe(false);
  });

  it('21. EN-локаль: ошибка загрузки — английские тексты и retry', () => {
    setLocale('en');
    mockedReadDiary.mockImplementation(() => {
      throw new Error('storage down');
    });
    const { container } = render(<DesktopHubNutrition onOpen={vi.fn()} />);

    const alert = screen.getByRole('alert');
    expect(alert.classList.contains('d-error-state')).toBe(true);
    expect(alert.textContent).toContain("Couldn't load nutrition");
    expect(within(alert).getByRole('button', { name: 'Retry' })).toBeDefined();
    expect(container.querySelector('.d-hub-grid')).toBeNull();
    expect(CYRILLIC.test(container.textContent ?? '')).toBe(false);

    mockedReadDiary.mockImplementation(hoisted.readDiaryV2!);
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(chip(container, 'kcal')).toBe('Today: 0 kcal');
    expect(CYRILLIC.test(container.textContent ?? '')).toBe(false);
  });
});
