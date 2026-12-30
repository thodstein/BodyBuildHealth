/**
 * desktop-hubs-health.test.tsx — desktop-хабы «Анализы», «Риски», «Фарма», «БАДы»
 * (Windows-оболочка, «Precision Glass Workspace»).
 *
 * Проверяет: разметку шапки и карточек, честные чипы из фикстур, пустые
 * fallback-состояния, точные маршруты onOpen для кнопок шапки и карточек,
 * устойчивость к битому localStorage (ни один хаб не бросает исключение).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

vi.mock('../../core/data-link', () => ({
  useDataLink: vi.fn(),
}));

import { useDataLink, type LinkedData } from '../../core/data-link';
import { localIsoDate } from '../../core/local-date';
import { PHARMA_DB } from '../../core/pharma-database';
import { DesktopHubLabs } from '../desktop/screens/DesktopHubLabs';
import { DesktopHubRisks } from '../desktop/screens/DesktopHubRisks';
import { DesktopHubPharma } from '../desktop/screens/DesktopHubPharma';
import { DesktopHubSupport } from '../desktop/screens/DesktopHubSupport';

const mockedUseDataLink = vi.mocked(useDataLink);

const CATALOG_SIZE = Object.keys(PHARMA_DB).length;

function linkData(overrides: Partial<LinkedData> = {}): LinkedData {
  return {
    profile: { id: 'u1', name: 'Тест', role: 'user', settings: {} } as unknown as LinkedData['profile'],
    labs: [],
    course: [],
    readiness: null,
    risk: null,
    avgWeeklyKcal: 0,
    avgWeeklyProtein: 0,
    avgWeeklyFat: 0,
    avgWeeklyCarbs: 0,
    activeDrugs: {},
    supportCoverage: {},
    labAnalysis: null,
    pal: 1,
    trainingLoadRatio: 1,
    refetch: vi.fn(),
    ...overrides,
  };
}

function dayOffset(days: number): string {
  const now = new Date();
  return localIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
}

function chipTexts(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('.d-page-meta .d-chip')).map((el) =>
    (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
  );
}

function cardEl(container: HTMLElement, id: string): HTMLElement {
  const el = container.querySelector(`[data-hub-card="${id}"]`);
  if (!el) throw new Error(`Карточка ${id} не найдена`);
  return el as HTMLElement;
}

function cardTitle(container: HTMLElement, id: string): string {
  return (cardEl(container, id).querySelector('.d-hub-card-title')?.textContent ?? '').trim();
}

function cardMeta(container: HTMLElement, id: string): string {
  return (cardEl(container, id).querySelector('.d-hub-card-meta')?.textContent ?? '').trim();
}

function buttonByText(container: HTMLElement, text: string): HTMLButtonElement {
  const btn = Array.from(container.querySelectorAll('button')).find(
    (b) => (b.textContent ?? '').replace(/\s+/g, ' ').trim() === text,
  );
  if (!btn) throw new Error(`Кнопка «${text}» не найдена`);
  return btn as HTMLButtonElement;
}

function seedRiskBridge(overrides: Record<string, unknown> = {}): void {
  localStorage.setItem(
    'he_risk_bridge',
    JSON.stringify({
      riskBefore: 38,
      riskAfter: 21.4,
      supportScore: 45,
      systemBreakdown: { cardio: { raw: 30, net: 15 } },
      mechanismDetail: [],
      subs: ['testosterone'],
      timestamp: Date.now(),
      ...overrides,
    }),
  );
}

beforeEach(() => {
  localStorage.clear();
  mockedUseDataLink.mockReset();
  mockedUseDataLink.mockReturnValue(linkData());
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('DesktopHubLabs: шапка, карточки и маршруты', () => {
  it('рендерит оболочку хаба, eyebrow, заголовок и подзаголовок', () => {
    const { container } = render(<DesktopHubLabs onOpen={vi.fn()} />);
    expect(container.querySelector('[data-desktop-hub="labs"]')).not.toBeNull();
    expect(container.querySelector('.d-page-header .d-page-eyebrow')?.textContent).toBe('АНАЛИЗЫ');
    expect(container.querySelector('h1.d-page-title')?.textContent).toBe('Лаборатория');
    expect((container.querySelector('.d-page-sub')?.textContent ?? '').trim().length).toBeGreaterThan(0);
  });

  it('кнопки шапки вызывают onOpen с точным маршрутом', () => {
    const onOpen = vi.fn();
    const { container } = render(<DesktopHubLabs onOpen={onOpen} />);
    fireEvent.click(buttonByText(container, 'Добавить анализы'));
    expect(onOpen).toHaveBeenLastCalledWith({ tab: 'labs', subTab: 'diary', title: 'Дневник анализов' });
    fireEvent.click(buttonByText(container, 'Тренды'));
    expect(onOpen).toHaveBeenLastCalledWith({ tab: 'labs', subTab: 'trends' });
  });

  it.each([
    ['overview', 'Анализы · обзор'],
    ['diary', 'Дневник и архив'],
    ['trends', 'Тренды'],
    ['catalog', 'Каталог маркеров'],
    ['risks', 'Риски и индексы'],
    ['reports', 'Отчёты'],
  ])('карточка %s: заголовок «%s», иконка, стрелка и клик → onOpen', (id, title) => {
    const onOpen = vi.fn();
    const { container } = render(<DesktopHubLabs onOpen={onOpen} />);
    const el = cardEl(container, id);
    expect(el.tagName).toBe('BUTTON');
    expect(cardTitle(container, id)).toBe(title);
    expect(el.querySelector('.d-hub-card-icon svg')).not.toBeNull();
    expect((el.querySelector('.d-hub-card-text')?.textContent ?? '').trim().length).toBeGreaterThan(0);
    expect(el.querySelector('.d-hub-card-arrow')).not.toBeNull();
    expect(el.querySelector('.d-hub-card-meta')).not.toBeNull();
    fireEvent.click(el);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({ tab: 'labs', subTab: id });
  });
});

describe('DesktopHubLabs: данные', () => {
  it('считает уникальные маркеры, отклонения, последний забор и записи из he_lab_diary', () => {
    localStorage.setItem(
      'he_lab_diary',
      JSON.stringify([
        {
          date: '2026-11-10',
          markers: [
            { code: 'ALT', inRange: true },
            { code: 'AST', inRange: true },
          ],
          totalMarkers: 2,
          abnormalCount: 0,
        },
        {
          date: '2026-12-15',
          markers: [
            { code: 'ALT', inRange: true },
            { code: 'CRP', inRange: false },
            { code: 'HGB', inRange: true },
          ],
          totalMarkers: 3,
          abnormalCount: 1,
        },
      ]),
    );
    const { container } = render(<DesktopHubLabs onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['4 маркера', '1 отклонение', 'последний забор: 15.12.2026']);
    expect(cardMeta(container, 'overview')).toBe('маркеров: 4 · отклонений: 1');
    expect(cardMeta(container, 'diary')).toBe('2 записи');
  });

  it('из labs берёт последнее значение по коду: старый флаг не считается отклонением', () => {
    mockedUseDataLink.mockReturnValue(
      linkData({
        labs: [
          { id: '1', code: 'ALT', date: '2026-10-01', value: 90, unit: 'Ед/л', name: 'АЛТ', isAbnormal: true },
          { id: '2', code: 'ALT', date: '2026-12-01', value: 30, unit: 'Ед/л', name: 'АЛТ', isAbnormal: false },
          { id: '3', code: 'CRP', date: '2026-12-01', value: 2, unit: 'мг/л', name: 'СРБ', isAbnormal: false },
        ] as unknown as LinkedData['labs'],
      }),
    );
    const { container } = render(<DesktopHubLabs onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['2 маркера', '0 отклонений', 'последний забор: 01.12.2026']);
    expect(cardMeta(container, 'diary')).toBe('2 записи');
  });

  it('при пустом дневнике берёт отклонения из labs (последнее значение по коду)', () => {
    mockedUseDataLink.mockReturnValue(
      linkData({
        labs: [
          { id: '1', code: 'ALT', date: '2026-12-01', value: 80, unit: 'Ед/л', name: 'АЛТ', isAbnormal: true },
          { id: '2', code: 'CRP', date: '2026-12-01', value: 2, unit: 'мг/л', name: 'СРБ', isAbnormal: false },
        ] as unknown as LinkedData['labs'],
      }),
    );
    const { container } = render(<DesktopHubLabs onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['2 маркера', '1 отклонение', 'последний забор: 01.12.2026']);
  });

  it('пустой storage и пустые labs → честные нули и «нет заборов»', () => {
    const { container } = render(<DesktopHubLabs onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['0 маркеров', '0 отклонений', 'нет заборов']);
    expect(cardMeta(container, 'overview')).toBe('нет данных');
    expect(cardMeta(container, 'diary')).toBe('записей пока нет');
    expect(cardMeta(container, 'trends')).toBe('нет данных для графика');
  });

  it('битый he_lab_diary (строка и не-массив) не роняет хаб', () => {
    localStorage.setItem('he_lab_diary', '{bad');
    const first = render(<DesktopHubLabs onOpen={vi.fn()} />);
    expect(chipTexts(first.container)).toEqual(['0 маркеров', '0 отклонений', 'нет заборов']);
    cleanup();
    localStorage.setItem('he_lab_diary', '{"not":"array"}');
    const second = render(<DesktopHubLabs onOpen={vi.fn()} />);
    expect(chipTexts(second.container)).toEqual(['0 маркеров', '0 отклонений', 'нет заборов']);
  });
});

describe('DesktopHubRisks: шапка, карточки и маршруты', () => {
  it('рендерит оболочку хаба, eyebrow, заголовок и подзаголовок', () => {
    const { container } = render(<DesktopHubRisks onOpen={vi.fn()} />);
    expect(container.querySelector('[data-desktop-hub="risks"]')).not.toBeNull();
    expect(container.querySelector('.d-page-header .d-page-eyebrow')?.textContent).toBe('РИСКИ');
    expect(container.querySelector('h1.d-page-title')?.textContent).toBe('Оценка рисков');
    expect((container.querySelector('.d-page-sub')?.textContent ?? '').trim().length).toBeGreaterThan(0);
  });

  it('кнопки шапки вызывают onOpen с точным маршрутом', () => {
    const onOpen = vi.fn();
    const { container } = render(<DesktopHubRisks onOpen={onOpen} />);
    fireEvent.click(buttonByText(container, 'Рассчитать риски'));
    expect(onOpen).toHaveBeenLastCalledWith({ tab: 'risks', subTab: 'calculations', title: 'Расчёт рисков' });
    fireEvent.click(buttonByText(container, 'Отчёты'));
    expect(onOpen).toHaveBeenLastCalledWith({ tab: 'risks', subTab: 'reports' });
  });

  it.each([
    ['calculations', 'Механизм-ориентированная'],
    ['clinical', 'Клиника и комплаенс'],
    ['tz_spec', 'T3-модель'],
    ['info', 'Общая информация'],
    ['reports', 'Отчёты'],
  ])('карточка %s: заголовок «%s» и клик → onOpen', (id, title) => {
    const onOpen = vi.fn();
    const { container } = render(<DesktopHubRisks onOpen={onOpen} />);
    const el = cardEl(container, id);
    expect(cardTitle(container, id)).toBe(title);
    expect(el.querySelector('.d-hub-card-icon svg')).not.toBeNull();
    expect(el.querySelector('.d-hub-card-arrow')).not.toBeNull();
    fireEvent.click(el);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({ tab: 'risks', subTab: id });
  });
});

describe('DesktopHubRisks: данные', () => {
  it('показывает риск из моста, 6 систем, 28 механизмов и предупреждения', () => {
    seedRiskBridge();
    localStorage.setItem('he_drug_warnings', JSON.stringify({ count: 2, highCount: 1, warnings: [] }));
    const { container } = render(<DesktopHubRisks onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['риск: 21%', 'систем: 6', 'механизмов: 28', '2 предупреждения · высоких: 1']);
    expect(cardMeta(container, 'calculations')).toBe('до поддержки: 38% → после: 21%');
    expect(cardMeta(container, 'clinical')).toBe('2 предупреждения · высоких: 1');
  });

  it('без моста и предупреждений → «нет данных» без выдуманных процентов', () => {
    const { container } = render(<DesktopHubRisks onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['нет данных', 'систем: 6', 'механизмов: 28']);
    expect(cardMeta(container, 'calculations')).toBe('расчёт ещё не выполнен');
    expect(cardMeta(container, 'clinical')).toBe('нет предупреждений');
  });

  it('устаревший мост (> 24 ч) → «нет данных»', () => {
    seedRiskBridge({ timestamp: Date.now() - 25 * 60 * 60 * 1000 });
    const { container } = render(<DesktopHubRisks onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['нет данных', 'систем: 6', 'механизмов: 28']);
  });

  it('нулевой риск с непустым стеком показывается как 0%, а не «нет данных»', () => {
    seedRiskBridge({ riskBefore: 0, riskAfter: 0 });
    const { container } = render(<DesktopHubRisks onOpen={vi.fn()} />);
    expect(chipTexts(container)[0]).toBe('риск: 0%');
  });

  it('битые he_risk_bridge и he_drug_warnings не роняют хаб', () => {
    localStorage.setItem('he_risk_bridge', '{bad');
    localStorage.setItem('he_drug_warnings', '{bad');
    const { container } = render(<DesktopHubRisks onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['нет данных', 'систем: 6', 'механизмов: 28']);
  });
});

describe('DesktopHubPharma: шапка, карточки и маршруты', () => {
  it('рендерит оболочку хаба, eyebrow, заголовок и подзаголовок', () => {
    const { container } = render(<DesktopHubPharma onOpen={vi.fn()} />);
    expect(container.querySelector('[data-desktop-hub="pharma"]')).not.toBeNull();
    expect(container.querySelector('.d-page-header .d-page-eyebrow')?.textContent).toBe('ФАРМА');
    expect(container.querySelector('h1.d-page-title')?.textContent).toBe('Фармакология');
    expect((container.querySelector('.d-page-sub')?.textContent ?? '').trim().length).toBeGreaterThan(0);
  });

  it('кнопки шапки вызывают onOpen с точным маршрутом', () => {
    const onOpen = vi.fn();
    const { container } = render(<DesktopHubPharma onOpen={onOpen} />);
    fireEvent.click(buttonByText(container, 'Открыть курс'));
    expect(onOpen).toHaveBeenLastCalledWith({ tab: 'pharma', subTab: 'course', title: 'Курс' });
    fireEvent.click(buttonByText(container, 'Каталог'));
    expect(onOpen).toHaveBeenLastCalledWith({ tab: 'pharma', subTab: 'info' });
  });

  it.each([
    ['course', 'Курс'],
    ['reports', 'Фарма-отчёт'],
    ['calculators', 'Калькуляторы'],
    ['info', 'Каталог и знания'],
  ])('карточка %s: заголовок «%s» и клик → onOpen', (id, title) => {
    const onOpen = vi.fn();
    const { container } = render(<DesktopHubPharma onOpen={onOpen} />);
    const el = cardEl(container, id);
    expect(cardTitle(container, id)).toBe(title);
    expect(el.querySelector('.d-hub-card-icon svg')).not.toBeNull();
    expect(el.querySelector('.d-hub-card-arrow')).not.toBeNull();
    fireEvent.click(el);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({ tab: 'pharma', subTab: id });
  });
});

describe('DesktopHubPharma: данные', () => {
  it('показывает курс, риск и размер каталога из PHARMA_DB', () => {
    mockedUseDataLink.mockReturnValue(
      linkData({
        course: [
          {
            id: 'c1',
            substanceId: 'testosterone',
            doseValue: 250,
            doseUnit: 'mg',
            frequency: 2,
            startWeek: 1,
            endWeek: 12,
          },
          {
            id: 'c2',
            substanceId: 'trenbolone',
            doseValue: 200,
            doseUnit: 'mg',
            frequency: 2,
            startWeek: 1,
            endWeek: 8,
          },
          { id: 'c3', substanceId: '   ', doseValue: 1, doseUnit: 'mg', frequency: 1, startWeek: 1, endWeek: 1 },
        ] as unknown as LinkedData['course'],
        risk: {
          overallRaw: 50,
          overallNet: 42.6,
          coverageMap: {},
          systemBreakdown: {},
        } as unknown as LinkedData['risk'],
      }),
    );
    const { container } = render(<DesktopHubPharma onOpen={vi.fn()} />);
    expect(CATALOG_SIZE).toBeGreaterThan(0);
    expect(chipTexts(container)).toEqual(['в курсе: 2', 'риск: 43%', `каталог: ${CATALOG_SIZE}`]);
    expect(cardMeta(container, 'course')).toBe('в курсе: 2');
    expect(cardMeta(container, 'reports')).toBe('риск: 43%');
    expect(cardMeta(container, 'info')).toBe(`каталог: ${CATALOG_SIZE}`);
  });

  it('пустой курс и отсутствие риска → честные «в курсе: 0» и «риск: —»', () => {
    const { container } = render(<DesktopHubPharma onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['в курсе: 0', 'риск: —', `каталог: ${CATALOG_SIZE}`]);
    expect(cardMeta(container, 'course')).toBe('курс не заведён');
    expect(cardMeta(container, 'reports')).toBe('риск не рассчитан');
  });

  it('нечисловой overallNet и не-массив course → «риск: —» и «в курсе: 0»', () => {
    mockedUseDataLink.mockReturnValue(
      linkData({
        course: 'oops' as unknown as LinkedData['course'],
        risk: { overallNet: Number.NaN } as unknown as LinkedData['risk'],
      }),
    );
    const { container } = render(<DesktopHubPharma onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['в курсе: 0', 'риск: —', `каталог: ${CATALOG_SIZE}`]);
  });
});

describe('DesktopHubSupport: шапка, карточки и маршруты', () => {
  it('рендерит оболочку хаба, eyebrow, заголовок и подзаголовок', () => {
    const { container } = render(<DesktopHubSupport onOpen={vi.fn()} />);
    expect(container.querySelector('[data-desktop-hub="support"]')).not.toBeNull();
    expect(container.querySelector('.d-page-header .d-page-eyebrow')?.textContent).toBe('БАДЫ');
    expect(container.querySelector('h1.d-page-title')?.textContent).toBe('Поддержка');
    expect((container.querySelector('.d-page-sub')?.textContent ?? '').trim().length).toBeGreaterThan(0);
  });

  it('кнопки шапки вызывают onOpen с точным маршрутом', () => {
    const onOpen = vi.fn();
    const { container } = render(<DesktopHubSupport onOpen={onOpen} />);
    fireEvent.click(buttonByText(container, 'Дневник приёма'));
    expect(onOpen).toHaveBeenLastCalledWith({ tab: 'support', subTab: 'diary', title: 'Дневник БАДов' });
    fireEvent.click(buttonByText(container, 'Калькулятор'));
    expect(onOpen).toHaveBeenLastCalledWith({ tab: 'support', subTab: 'calculator' });
  });

  it.each([
    ['calculator', 'Калькулятор поддержки'],
    ['protocols', 'Протоколы поддержки'],
    ['info', 'Общая информация'],
    ['catalog', 'Каталог'],
    ['diary', 'Дневник и избранное'],
    ['symptoms', 'Дневник симптомов'],
    ['women', 'Женщины и ААС'],
  ])('карточка %s: заголовок «%s» и клик → onOpen', (id, title) => {
    const onOpen = vi.fn();
    const { container } = render(<DesktopHubSupport onOpen={onOpen} />);
    const el = cardEl(container, id);
    expect(cardTitle(container, id)).toBe(title);
    expect(el.querySelector('.d-hub-card-icon svg')).not.toBeNull();
    expect(el.querySelector('.d-hub-card-arrow')).not.toBeNull();
    fireEvent.click(el);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({ tab: 'support', subTab: id });
  });
});

describe('DesktopHubSupport: данные', () => {
  it('считает план, записи дневника и прогресс за сегодня (план ∪ записи дня)', () => {
    localStorage.setItem('he_support_plan_result', JSON.stringify(['creatine', 'd3', 'omega']));
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([
        {
          date: dayOffset(0),
          substances: {
            creatine: { taken: true },
            d3: { taken: false },
            extra: {
              taken: true,
              doses: [
                { slot: 'morning', taken: true },
                { slot: 'evening', taken: false },
              ],
            },
          },
        },
        { date: dayOffset(-1), substances: { creatine: { taken: true } } },
      ]),
    );
    const { container } = render(<DesktopHubSupport onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['в плане: 3', 'записей дневника: 2', 'сегодня: 2/5']);
    expect(cardMeta(container, 'calculator')).toBe('в плане: 3');
    expect(cardMeta(container, 'diary')).toBe('записей: 2');
  });

  it('читает he_general_plan как фолбэк, если he_support_plan_result пуст', () => {
    localStorage.setItem('he_support_plan_result', JSON.stringify([]));
    localStorage.setItem('he_general_plan', JSON.stringify(['mag', 'zinc']));
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([{ date: dayOffset(0), substances: { mag: { taken: true } } }]),
    );
    const { container } = render(<DesktopHubSupport onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['в плане: 2', 'записей дневника: 1', 'сегодня: 1/2']);
  });

  it('без записи за сегодня → «сегодня: нет данных», план всё равно виден', () => {
    localStorage.setItem('he_support_plan_result', JSON.stringify(['creatine']));
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([{ date: dayOffset(-1), substances: { creatine: { taken: true } } }]),
    );
    const { container } = render(<DesktopHubSupport onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['в плане: 1', 'записей дневника: 1', 'сегодня: нет данных']);
  });

  it('пустой storage → честные нули и «сегодня: нет данных»', () => {
    const { container } = render(<DesktopHubSupport onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['в плане: 0', 'записей дневника: 0', 'сегодня: нет данных']);
    expect(cardMeta(container, 'calculator')).toBe('план не собран');
    expect(cardMeta(container, 'diary')).toBe('записей пока нет');
  });

  it('битый he_support_diary: "{bad" не роняет хаб', () => {
    localStorage.setItem('he_support_plan_result', '{bad');
    localStorage.setItem('he_general_plan', 'not-json');
    localStorage.setItem('he_support_diary', '{bad');
    const { container } = render(<DesktopHubSupport onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['в плане: 0', 'записей дневника: 0', 'сегодня: нет данных']);
  });

  it('чужие формы JSON (объект вместо массива) дают честные нули', () => {
    localStorage.setItem('he_support_plan_result', '{"a":1}');
    localStorage.setItem('he_general_plan', '{"b":2}');
    localStorage.setItem('he_support_diary', '{"x":1}');
    const { container } = render(<DesktopHubSupport onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['в плане: 0', 'записей дневника: 0', 'сегодня: нет данных']);
  });
});

describe('Устойчивость: все четыре хаба при битом localStorage', () => {
  it('рендерятся без исключений при повреждённых ключах и мусоре из useDataLink', () => {
    localStorage.setItem('he_lab_diary', '{bad');
    localStorage.setItem('he_risk_bridge', '{bad');
    localStorage.setItem('he_drug_warnings', '{bad');
    localStorage.setItem('he_support_plan_result', '{bad');
    localStorage.setItem('he_general_plan', '{bad');
    localStorage.setItem('he_support_diary', '{bad');
    mockedUseDataLink.mockReturnValue(
      linkData({
        labs: null as unknown as LinkedData['labs'],
        course: 'oops' as unknown as LinkedData['course'],
        risk: 'oops' as unknown as LinkedData['risk'],
      }),
    );
    for (const Hub of [DesktopHubLabs, DesktopHubRisks, DesktopHubPharma, DesktopHubSupport]) {
      const onOpen = vi.fn();
      expect(() => render(<Hub onOpen={onOpen} />)).not.toThrow();
      cleanup();
    }
  });
});
