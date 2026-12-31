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
import { cleanup, fireEvent, render, within } from '@testing-library/react';

vi.mock('../../core/data-link', () => ({
  useDataLink: vi.fn(),
}));

vi.mock('../../core/local-date', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../core/local-date')>();
  return { ...actual, localIsoDate: vi.fn(actual.localIsoDate) };
});

vi.mock('../../engines/risk-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../engines/risk-bridge')>();
  return { ...actual, readRiskBridge: vi.fn(actual.readRiskBridge) };
});

import { useDataLink, type LinkedData } from '../../core/data-link';
import { localIsoDate } from '../../core/local-date';
import { PHARMA_DB } from '../../core/pharma-database';
import { setLocale } from '../../data/interactions-labels';
import { readRiskBridge } from '../../engines/risk-bridge';
import { DesktopHubLabs } from '../desktop/screens/DesktopHubLabs';
import { DesktopHubRisks } from '../desktop/screens/DesktopHubRisks';
import { DesktopHubPharma } from '../desktop/screens/DesktopHubPharma';
import { DesktopHubSupport } from '../desktop/screens/DesktopHubSupport';

const mockedUseDataLink = vi.mocked(useDataLink);
const mockedLocalIsoDate = vi.mocked(localIsoDate);
const mockedReadRiskBridge = vi.mocked(readRiskBridge);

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

function summaryEl(container: HTMLElement, name: string): HTMLElement {
  const el = container.querySelector(`.d-hub-grid > aside.d-hub-card.d-hub-card--summary[data-hub-summary="${name}"]`);
  if (!el) throw new Error(`Summary «${name}» не найдена`);
  return el as HTMLElement;
}

function summaryMetric(summary: HTMLElement, label: string): string {
  const row = Array.from(summary.querySelectorAll('.d-hub-metric')).find(
    (el) => (el.querySelector('.d-hub-metric-label')?.textContent ?? '').trim() === label,
  );
  if (!row) throw new Error(`Метрика «${label}» не найдена`);
  return (row.querySelector('.d-hub-metric-value')?.textContent ?? '').trim();
}

function summaryMetricLabels(summary: HTMLElement): string[] {
  return Array.from(summary.querySelectorAll('.d-hub-metric-label')).map((el) => (el.textContent ?? '').trim());
}

function summaryText(summary: HTMLElement, selector: string): string {
  return (summary.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function summaryListRows(summary: HTMLElement): Array<{ title: string; meta: string }> {
  return Array.from(summary.querySelectorAll('.d-hub-list .d-hub-list-row')).map((row) => ({
    title: (row.querySelector('.d-hub-list-title')?.textContent ?? '').trim(),
    meta: (row.querySelector('.d-hub-list-meta')?.textContent ?? '').trim(),
  }));
}

function summaryFootButton(summary: HTMLElement): HTMLButtonElement {
  const btn = summary.querySelector('.d-hub-summary-foot button.d-btn.d-btn-ghost');
  if (!btn) throw new Error('Кнопка summary не найдена');
  return btn as HTMLButtonElement;
}

function meterInfo(summary: HTMLElement): { role: string | null; label: string; width: string } | null {
  const meter = summary.querySelector('.d-hub-meter');
  if (!meter) return null;
  const fill = meter.querySelector('.d-hub-meter-fill') as HTMLElement | null;
  return {
    role: meter.getAttribute('role'),
    label: meter.getAttribute('aria-label') ?? '',
    width: fill?.style.width ?? '',
  };
}

function gridItemKeys(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('.d-hub-grid > *')).map((el) => {
    if (el.tagName === 'ASIDE') return `summary:${el.getAttribute('data-hub-summary') ?? ''}`;
    return `card:${el.getAttribute('data-hub-card') ?? ''}`;
  });
}

class TestErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  componentDidCatch(): void {
    // Ошибку намеренно ловит граница — тест проверяет, что она долетела сюда.
  }

  render(): React.ReactNode {
    if (this.state.error) {
      return <div data-testid="error-boundary">Ошибка: {this.state.error.message}</div>;
    }
    return this.props.children;
  }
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

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-31T12:00:00'));
  localStorage.clear();
  mockedUseDataLink.mockReset();
  mockedUseDataLink.mockReturnValue(linkData());
  // restoreAllMocks() в afterEach сбрасывает и реализации vi.fn из vi.mock — возвращаем настоящие.
  const actualLocalDate = await vi.importActual<typeof import('../../core/local-date')>('../../core/local-date');
  mockedLocalIsoDate.mockImplementation(actualLocalDate.localIsoDate);
  const actualRiskBridge =
    await vi.importActual<typeof import('../../engines/risk-bridge')>('../../engines/risk-bridge');
  mockedReadRiskBridge.mockImplementation(actualRiskBridge.readRiskBridge);
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
  vi.useRealTimers();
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
    expect(summaryText(summaryEl(first.container, 'labs'), '.d-hub-summary-empty')).toBe(
      'Отклонений нет или данные не загружены',
    );
    cleanup();
    localStorage.setItem('he_lab_diary', '{"not":"array"}');
    const second = render(<DesktopHubLabs onOpen={vi.fn()} />);
    expect(chipTexts(second.container)).toEqual(['0 маркеров', '0 отклонений', 'нет заборов']);
    expect(summaryListRows(summaryEl(second.container, 'labs'))).toEqual([]);
  });
});

describe('DesktopHubLabs: bento-сетка и summary', () => {
  it('раскладка: diary — широкая первая карточка, summary сразу после, 3 обычных и 2 --half', () => {
    const { container } = render(<DesktopHubLabs onOpen={vi.fn()} />);
    expect(container.querySelector('[data-desktop-hub="labs"]')?.getAttribute('aria-labelledby')).toBe(
      'd-hub-labs-title',
    );
    expect(gridItemKeys(container)).toEqual([
      'card:diary',
      'summary:labs',
      'card:overview',
      'card:trends',
      'card:catalog',
      'card:risks',
      'card:reports',
    ]);
    expect(cardEl(container, 'diary').className).toBe('d-hub-card d-hub-card--wide');
    expect(cardEl(container, 'overview').className).toBe('d-hub-card');
    expect(cardEl(container, 'trends').className).toBe('d-hub-card');
    expect(cardEl(container, 'catalog').className).toBe('d-hub-card');
    expect(cardEl(container, 'risks').className).toBe('d-hub-card d-hub-card--half');
    expect(cardEl(container, 'reports').className).toBe('d-hub-card d-hub-card--half');
    const summary = summaryEl(container, 'labs');
    expect(summary.tagName).toBe('ASIDE');
    expect(summary.getAttribute('data-hub-card')).toBeNull();
    expect(summary.getAttribute('aria-label')).toBe('Последние отклонения');
    expect(summaryText(summary, '.d-hub-summary-title')).toBe('Последние отклонения');
    expect(summaryText(summary, '.d-hub-summary-badge')).toBe('0 маркеров');
    expect(container.querySelectorAll('.d-page-meta .d-chip[data-chip]').length).toBe(3);
  });

  it('пустое состояние: empty-текст, нулевые метрики и отсутствие списка', () => {
    const { container } = render(<DesktopHubLabs onOpen={vi.fn()} />);
    const summary = summaryEl(container, 'labs');
    expect(summary.querySelector('.d-hub-list')).toBeNull();
    expect(summaryText(summary, '.d-hub-summary-empty')).toBe('Отклонений нет или данные не загружены');
    expect(summaryMetric(summary, 'Маркеров')).toBe('0');
    expect(summaryMetric(summary, 'Отклонений')).toBe('0');
    expect(summaryMetricLabels(summary)).toEqual(['Маркеров', 'Отклонений']);
  });

  it('показывает до 4 отклонений из labs по последнему значению кода и метрики', () => {
    mockedUseDataLink.mockReturnValue(
      linkData({
        labs: [
          { id: '1', code: 'ALT', date: '2026-10-01', value: 90, unit: 'Ед/л', name: 'АЛТ', isAbnormal: true },
          { id: '2', code: 'ALT', date: '2026-12-01', value: 30, unit: 'Ед/л', name: 'АЛТ', isAbnormal: false },
          { id: '3', code: 'CRP', date: '2026-12-01', value: 12, unit: 'мг/л', name: 'СРБ', isAbnormal: true },
          { id: '4', code: 'HGB', date: '2026-12-01', value: 110, unit: 'г/л', name: 'Гемоглобин', isAbnormal: true },
          { id: '5', code: 'WBC', date: '2026-12-01', value: 12, unit: '10^9/л', name: 'Лейкоциты', isAbnormal: true },
          {
            id: '6',
            code: 'PLT',
            date: '2026-12-01',
            value: 400,
            unit: '10^9/л',
            name: 'Тромбоциты',
            isAbnormal: true,
          },
          { id: '7', code: 'GLU', date: '2026-12-01', value: 7, unit: 'ммоль/л', name: 'Глюкоза', isAbnormal: true },
        ] as unknown as LinkedData['labs'],
      }),
    );
    const { container } = render(<DesktopHubLabs onOpen={vi.fn()} />);
    const summary = summaryEl(container, 'labs');
    expect(summaryText(summary, '.d-hub-summary-badge')).toBe('6 маркеров');
    expect(summaryMetric(summary, 'Маркеров')).toBe('6');
    expect(summaryMetric(summary, 'Отклонений')).toBe('5');
    expect(summaryListRows(summary)).toEqual([
      { title: 'СРБ', meta: '12 мг/л' },
      { title: 'Гемоглобин', meta: '110 г/л' },
      { title: 'Лейкоциты', meta: '12 10^9/л' },
      { title: 'Тромбоциты', meta: '400 10^9/л' },
    ]);
    expect(summary.querySelector('.d-hub-summary-empty')).toBeNull();
  });

  it('берёт отклонения последнего забора из he_lab_diary (inRange: false)', () => {
    localStorage.setItem(
      'he_lab_diary',
      JSON.stringify([
        {
          date: '2026-11-10',
          markers: [{ code: 'ALT', name: 'АЛТ', value: 90, unit: 'Ед/л', inRange: false }],
          totalMarkers: 1,
          abnormalCount: 1,
        },
        {
          date: '2026-12-15',
          markers: [
            { code: 'ALT', name: 'АЛТ', value: 30, unit: 'Ед/л', inRange: true },
            { code: 'CRP', name: 'СРБ', value: 12, unit: 'мг/л', inRange: false },
            { code: 'HGB', name: 'Гемоглобин', value: 110, unit: 'г/л', inRange: false },
          ],
          totalMarkers: 3,
          abnormalCount: 2,
        },
      ]),
    );
    const { container } = render(<DesktopHubLabs onOpen={vi.fn()} />);
    const summary = summaryEl(container, 'labs');
    expect(summaryText(summary, '.d-hub-summary-badge')).toBe('3 маркера');
    expect(summaryMetric(summary, 'Маркеров')).toBe('3');
    expect(summaryMetric(summary, 'Отклонений')).toBe('2');
    expect(summaryListRows(summary)).toEqual([
      { title: 'СРБ', meta: '12 мг/л' },
      { title: 'Гемоглобин', meta: '110 г/л' },
    ]);
  });

  it('кнопка summary «Дневник анализов» вызывает onOpen с точным маршрутом', () => {
    const onOpen = vi.fn();
    const { container } = render(<DesktopHubLabs onOpen={onOpen} />);
    const foot = summaryFootButton(summaryEl(container, 'labs'));
    expect((foot.textContent ?? '').trim()).toBe('Дневник анализов');
    expect(foot.className).toBe('d-btn d-btn-ghost');
    fireEvent.click(foot);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({ tab: 'labs', subTab: 'diary', title: 'Дневник анализов' });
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
    const summary = summaryEl(container, 'risks');
    expect(summaryText(summary, '.d-hub-summary-empty')).toBe('Расчёт ещё не выполнялся');
    expect(meterInfo(summary)).toBeNull();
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
    expect(summaryText(summaryEl(container, 'risks'), '.d-hub-summary-empty')).toBe('Расчёт ещё не выполнялся');
  });
});

describe('DesktopHubRisks: bento-сетка и summary', () => {
  it('раскладка: calculations — широкая первая, summary сразу после, 3 обычных и reports --full', () => {
    const { container } = render(<DesktopHubRisks onOpen={vi.fn()} />);
    expect(container.querySelector('[data-desktop-hub="risks"]')?.getAttribute('aria-labelledby')).toBe(
      'd-hub-risks-title',
    );
    expect(gridItemKeys(container)).toEqual([
      'card:calculations',
      'summary:risks',
      'card:clinical',
      'card:tz_spec',
      'card:info',
      'card:reports',
    ]);
    expect(cardEl(container, 'calculations').className).toBe('d-hub-card d-hub-card--wide');
    expect(cardEl(container, 'clinical').className).toBe('d-hub-card');
    expect(cardEl(container, 'tz_spec').className).toBe('d-hub-card');
    expect(cardEl(container, 'info').className).toBe('d-hub-card');
    expect(cardEl(container, 'reports').className).toBe('d-hub-card d-hub-card--full');
    const summary = summaryEl(container, 'risks');
    expect(summary.tagName).toBe('ASIDE');
    expect(summary.getAttribute('data-hub-card')).toBeNull();
    expect(summary.getAttribute('aria-label')).toBe('Сводка риска');
    expect(summaryText(summary, '.d-hub-summary-title')).toBe('Сводка риска');
    expect(summaryText(summary, '.d-hub-summary-badge')).toBe('нет данных');
    expect(container.querySelectorAll('.d-page-meta .d-chip[data-chip]').length).toBe(3);
  });

  it('без моста: empty-состояние, 6 систем, 28 механизмов, без meter и предупреждений', () => {
    const { container } = render(<DesktopHubRisks onOpen={vi.fn()} />);
    const summary = summaryEl(container, 'risks');
    expect(summaryText(summary, '.d-hub-summary-empty')).toBe('Расчёт ещё не выполнялся');
    expect(summaryMetric(summary, 'Систем')).toBe('6');
    expect(summaryMetric(summary, 'Механизмов')).toBe('28');
    expect(summaryMetricLabels(summary)).toEqual(['Систем', 'Механизмов']);
    expect(meterInfo(summary)).toBeNull();
  });

  it('с мостом и предупреждениями: риск 21%, meter role=img/width и метрика предупреждений', () => {
    seedRiskBridge();
    localStorage.setItem('he_drug_warnings', JSON.stringify({ count: 2, highCount: 1, warnings: [] }));
    const { container } = render(<DesktopHubRisks onOpen={vi.fn()} />);
    const summary = summaryEl(container, 'risks');
    expect(summaryText(summary, '.d-hub-summary-badge')).toBe('риск: 21%');
    expect(summaryMetric(summary, 'Риск сейчас')).toBe('21%');
    expect(summaryMetric(summary, 'Систем')).toBe('6');
    expect(summaryMetric(summary, 'Механизмов')).toBe('28');
    expect(summaryMetric(summary, 'Предупреждений')).toBe('2');
    expect(summaryMetricLabels(summary)).toEqual(['Риск сейчас', 'Систем', 'Механизмов', 'Предупреждений']);
    expect(meterInfo(summary)).toEqual({ role: 'img', label: 'Риск сейчас: 21%', width: '21%' });
    expect(summary.querySelector('.d-hub-summary-empty')).toBeNull();
    expect(container.querySelectorAll('.d-page-meta .d-chip[data-chip="warnings"]').length).toBe(1);
  });

  it('meter ограничен 0..100% при риске вне диапазона', () => {
    seedRiskBridge({ riskBefore: 50, riskAfter: 143.2 });
    const { container } = render(<DesktopHubRisks onOpen={vi.fn()} />);
    const summary = summaryEl(container, 'risks');
    expect(summaryMetric(summary, 'Риск сейчас')).toBe('100%');
    expect(meterInfo(summary)).toEqual({ role: 'img', label: 'Риск сейчас: 100%', width: '100%' });
  });

  it('нулевой риск — это 0% с meter, а не отсутствие данных', () => {
    seedRiskBridge({ riskBefore: 0, riskAfter: 0 });
    const { container } = render(<DesktopHubRisks onOpen={vi.fn()} />);
    const summary = summaryEl(container, 'risks');
    expect(summaryMetric(summary, 'Риск сейчас')).toBe('0%');
    expect(meterInfo(summary)).toEqual({ role: 'img', label: 'Риск сейчас: 0%', width: '0%' });
    expect(summary.querySelector('.d-hub-summary-empty')).toBeNull();
  });

  it('кнопка summary «Рассчитать риски» вызывает onOpen с точным маршрутом', () => {
    const onOpen = vi.fn();
    const { container } = render(<DesktopHubRisks onOpen={onOpen} />);
    const foot = summaryFootButton(summaryEl(container, 'risks'));
    expect((foot.textContent ?? '').trim()).toBe('Рассчитать риски');
    expect(foot.className).toBe('d-btn d-btn-ghost');
    fireEvent.click(foot);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({ tab: 'risks', subTab: 'calculations', title: 'Расчёт рисков' });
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
    const summary = summaryEl(container, 'pharma');
    expect(summaryText(summary, '.d-hub-summary-badge')).toBe('в курсе: 2');
    expect(summaryMetric(summary, 'В курсе')).toBe('2');
    expect(summaryMetric(summary, 'Каталог')).toBe(String(CATALOG_SIZE));
    expect(summaryMetric(summary, 'Риск')).toBe('43%');
    expect(summaryMetricLabels(summary)).toEqual(['В курсе', 'Каталог', 'Риск']);
    expect(summary.querySelector('.d-hub-summary-empty')).toBeNull();
  });

  it('пустой курс и отсутствие риска → честные «в курсе: 0» и «риск: —»', () => {
    const { container } = render(<DesktopHubPharma onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['в курсе: 0', 'риск: —', `каталог: ${CATALOG_SIZE}`]);
    expect(cardMeta(container, 'course')).toBe('курс не заведён');
    expect(cardMeta(container, 'reports')).toBe('риск не рассчитан');
    const summary = summaryEl(container, 'pharma');
    expect(summaryText(summary, '.d-hub-summary-badge')).toBe('курс не заведён');
    expect(summaryText(summary, '.d-hub-summary-empty')).toBe('Курс не задан');
    expect(summaryMetric(summary, 'В курсе')).toBe('0');
    expect(summaryMetric(summary, 'Каталог')).toBe(String(CATALOG_SIZE));
    expect(summaryMetric(summary, 'Риск')).toBe('—');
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
    expect(summaryMetric(summaryEl(container, 'pharma'), 'Риск')).toBe('—');
    expect(summaryText(summaryEl(container, 'pharma'), '.d-hub-summary-empty')).toBe('Курс не задан');
  });
});

describe('DesktopHubPharma: bento-сетка и summary', () => {
  it('раскладка: course — широкая первая, summary сразу после и 3 обычных карточки', () => {
    const { container } = render(<DesktopHubPharma onOpen={vi.fn()} />);
    expect(container.querySelector('[data-desktop-hub="pharma"]')?.getAttribute('aria-labelledby')).toBe(
      'd-hub-pharma-title',
    );
    expect(gridItemKeys(container)).toEqual([
      'card:course',
      'summary:pharma',
      'card:reports',
      'card:calculators',
      'card:info',
    ]);
    expect(cardEl(container, 'course').className).toBe('d-hub-card d-hub-card--wide');
    expect(cardEl(container, 'reports').className).toBe('d-hub-card');
    expect(cardEl(container, 'calculators').className).toBe('d-hub-card');
    expect(cardEl(container, 'info').className).toBe('d-hub-card');
    const summary = summaryEl(container, 'pharma');
    expect(summary.tagName).toBe('ASIDE');
    expect(summary.getAttribute('data-hub-card')).toBeNull();
    expect(summary.getAttribute('aria-label')).toBe('Активный курс');
    expect(summaryText(summary, '.d-hub-summary-title')).toBe('Активный курс');
    expect(summaryText(summary, '.d-hub-summary-badge')).toBe('курс не заведён');
    expect(container.querySelectorAll('.d-page-meta .d-chip[data-chip]').length).toBe(3);
  });

  it('кнопка summary «Открыть курс» вызывает onOpen с точным маршрутом', () => {
    const onOpen = vi.fn();
    const { container } = render(<DesktopHubPharma onOpen={onOpen} />);
    const foot = summaryFootButton(summaryEl(container, 'pharma'));
    expect((foot.textContent ?? '').trim()).toBe('Открыть курс');
    expect(foot.className).toBe('d-btn d-btn-ghost');
    fireEvent.click(foot);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({ tab: 'pharma', subTab: 'course', title: 'Курс' });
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
    const summary = summaryEl(container, 'support');
    expect(summaryText(summary, '.d-hub-summary-badge')).toBe('сегодня: 2/5');
    expect(summaryMetric(summary, 'В плане')).toBe('3');
    expect(summaryMetric(summary, 'Записей дневника')).toBe('2');
    expect(summaryMetric(summary, 'Сегодня')).toBe('2/5');
    expect(summaryMetricLabels(summary)).toEqual(['В плане', 'Записей дневника', 'Сегодня']);
    expect(meterInfo(summary)).toEqual({ role: 'img', label: 'Принято сегодня: 2 из 5', width: '40%' });
    expect(summary.querySelector('.d-hub-summary-empty')).toBeNull();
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
    const summary = summaryEl(container, 'support');
    expect(summaryMetric(summary, 'В плане')).toBe('2');
    expect(summaryMetric(summary, 'Сегодня')).toBe('1/2');
    expect(meterInfo(summary)?.width).toBe('50%');
  });

  it('без записи за сегодня → «сегодня: нет данных», план всё равно виден', () => {
    localStorage.setItem('he_support_plan_result', JSON.stringify(['creatine']));
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([{ date: dayOffset(-1), substances: { creatine: { taken: true } } }]),
    );
    const { container } = render(<DesktopHubSupport onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['в плане: 1', 'записей дневника: 1', 'сегодня: нет данных']);
    const summary = summaryEl(container, 'support');
    expect(summaryMetric(summary, 'Сегодня')).toBe('нет данных');
    expect(meterInfo(summary)).toBeNull();
    expect(summary.querySelector('.d-hub-summary-empty')).toBeNull();
  });

  it('пустой storage → честные нули и «сегодня: нет данных»', () => {
    const { container } = render(<DesktopHubSupport onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['в плане: 0', 'записей дневника: 0', 'сегодня: нет данных']);
    expect(cardMeta(container, 'calculator')).toBe('план не собран');
    expect(cardMeta(container, 'diary')).toBe('записей пока нет');
    const summary = summaryEl(container, 'support');
    expect(summaryText(summary, '.d-hub-summary-badge')).toBe('сегодня: нет данных');
    expect(summaryText(summary, '.d-hub-summary-empty')).toBe('План приёма не задан');
    expect(summaryMetric(summary, 'В плане')).toBe('0');
    expect(summaryMetric(summary, 'Записей дневника')).toBe('0');
    expect(summaryMetric(summary, 'Сегодня')).toBe('нет данных');
    expect(meterInfo(summary)).toBeNull();
  });

  it('битый he_support_diary: "{bad" не роняет хаб', () => {
    localStorage.setItem('he_support_plan_result', '{bad');
    localStorage.setItem('he_general_plan', 'not-json');
    localStorage.setItem('he_support_diary', '{bad');
    const { container } = render(<DesktopHubSupport onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['в плане: 0', 'записей дневника: 0', 'сегодня: нет данных']);
    expect(summaryText(summaryEl(container, 'support'), '.d-hub-summary-empty')).toBe('План приёма не задан');
  });

  it('чужие формы JSON (объект вместо массива) дают честные нули', () => {
    localStorage.setItem('he_support_plan_result', '{"a":1}');
    localStorage.setItem('he_general_plan', '{"b":2}');
    localStorage.setItem('he_support_diary', '{"x":1}');
    const { container } = render(<DesktopHubSupport onOpen={vi.fn()} />);
    expect(chipTexts(container)).toEqual(['в плане: 0', 'записей дневника: 0', 'сегодня: нет данных']);
  });
});

describe('DesktopHubSupport: bento-сетка и summary', () => {
  it('раскладка: diary — широкая первая, summary сразу после и 6 обычных карточек (2×3)', () => {
    const { container } = render(<DesktopHubSupport onOpen={vi.fn()} />);
    expect(container.querySelector('[data-desktop-hub="support"]')?.getAttribute('aria-labelledby')).toBe(
      'd-hub-support-title',
    );
    expect(gridItemKeys(container)).toEqual([
      'card:diary',
      'summary:support',
      'card:calculator',
      'card:protocols',
      'card:info',
      'card:catalog',
      'card:symptoms',
      'card:women',
    ]);
    expect(cardEl(container, 'diary').className).toBe('d-hub-card d-hub-card--wide');
    for (const id of ['calculator', 'protocols', 'info', 'catalog', 'symptoms', 'women']) {
      expect(cardEl(container, id).className).toBe('d-hub-card');
    }
    const summary = summaryEl(container, 'support');
    expect(summary.tagName).toBe('ASIDE');
    expect(summary.getAttribute('data-hub-card')).toBeNull();
    expect(summary.getAttribute('aria-label')).toBe('Стек на сегодня');
    expect(summaryText(summary, '.d-hub-summary-title')).toBe('Стек на сегодня');
    expect(summaryText(summary, '.d-hub-summary-badge')).toBe('сегодня: нет данных');
    expect(container.querySelectorAll('.d-page-meta .d-chip[data-chip]').length).toBe(3);
  });

  it('прогресс за сегодня без плана: empty про план, но meter по дневнику', () => {
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([{ date: dayOffset(0), substances: { creatine: { taken: true } } }]),
    );
    const { container } = render(<DesktopHubSupport onOpen={vi.fn()} />);
    const summary = summaryEl(container, 'support');
    expect(summaryText(summary, '.d-hub-summary-empty')).toBe('План приёма не задан');
    expect(summaryMetric(summary, 'В плане')).toBe('0');
    expect(summaryMetric(summary, 'Записей дневника')).toBe('1');
    expect(summaryMetric(summary, 'Сегодня')).toBe('1/1');
    expect(meterInfo(summary)).toEqual({ role: 'img', label: 'Принято сегодня: 1 из 1', width: '100%' });
  });

  it('кнопка summary «Дневник БАДов» вызывает onOpen с точным маршрутом', () => {
    const onOpen = vi.fn();
    const { container } = render(<DesktopHubSupport onOpen={onOpen} />);
    const foot = summaryFootButton(summaryEl(container, 'support'));
    expect((foot.textContent ?? '').trim()).toBe('Дневник БАДов');
    expect(foot.className).toBe('d-btn d-btn-ghost');
    fireEvent.click(foot);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({ tab: 'support', subTab: 'diary', title: 'Дневник БАДов' });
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

describe('Порядок хуков: useDataLink вызывается безусловно (не внутри try/catch)', () => {
  it('DesktopHubLabs: исключение useDataLink доходит до ErrorBoundary, а следующий рендер с данными успешен', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      mockedUseDataLink.mockImplementation(() => {
        throw new Error('data-link: labs boom');
      });
      const failed = render(
        <TestErrorBoundary>
          <DesktopHubLabs onOpen={vi.fn()} />
        </TestErrorBoundary>,
      );
      expect(failed.container.querySelector('[data-testid="error-boundary"]')?.textContent).toBe(
        'Ошибка: data-link: labs boom',
      );
      expect(failed.container.querySelector('[data-desktop-hub="labs"]')).toBeNull();
      failed.unmount();

      mockedUseDataLink.mockReturnValue(linkData());
      const onOpen = vi.fn();
      const recovered = render(
        <TestErrorBoundary>
          <DesktopHubLabs onOpen={onOpen} />
        </TestErrorBoundary>,
      );
      expect(recovered.container.querySelector('[data-testid="error-boundary"]')).toBeNull();
      expect(recovered.container.querySelector('[data-desktop-hub="labs"]')).not.toBeNull();
      expect(chipTexts(recovered.container)).toEqual(['0 маркеров', '0 отклонений', 'нет заборов']);
      fireEvent.click(buttonByText(recovered.container, 'Дневник анализов'));
      expect(onOpen).toHaveBeenCalledWith({ tab: 'labs', subTab: 'diary', title: 'Дневник анализов' });
    } finally {
      consoleError.mockRestore();
    }
  });

  it('DesktopHubPharma: исключение useDataLink доходит до ErrorBoundary, а следующий рендер с данными успешен', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      mockedUseDataLink.mockImplementation(() => {
        throw new Error('data-link: pharma boom');
      });
      const failed = render(
        <TestErrorBoundary>
          <DesktopHubPharma onOpen={vi.fn()} />
        </TestErrorBoundary>,
      );
      expect(failed.container.querySelector('[data-testid="error-boundary"]')?.textContent).toBe(
        'Ошибка: data-link: pharma boom',
      );
      expect(failed.container.querySelector('[data-desktop-hub="pharma"]')).toBeNull();
      failed.unmount();

      mockedUseDataLink.mockReturnValue(linkData());
      const onOpen = vi.fn();
      const recovered = render(
        <TestErrorBoundary>
          <DesktopHubPharma onOpen={onOpen} />
        </TestErrorBoundary>,
      );
      expect(recovered.container.querySelector('[data-testid="error-boundary"]')).toBeNull();
      expect(recovered.container.querySelector('[data-desktop-hub="pharma"]')).not.toBeNull();
      expect(chipTexts(recovered.container)).toEqual(['в курсе: 0', 'риск: —', `каталог: ${CATALOG_SIZE}`]);
      fireEvent.click(buttonByText(recovered.container, 'Каталог'));
      expect(onOpen).toHaveBeenCalledWith({ tab: 'pharma', subTab: 'info' });
    } finally {
      consoleError.mockRestore();
    }
  });
});

describe('Ошибки чтения и retry (DesktopErrorState)', () => {
  it('DesktopHubLabs: сбой чтения data-link → role=alert, retry перечитывает снимок', () => {
    const broken = linkData();
    Object.defineProperty(broken, 'labs', {
      configurable: true,
      get() {
        throw new Error('labs read failed');
      },
    });
    mockedUseDataLink.mockReturnValue(broken);
    const { container } = render(<DesktopHubLabs onOpen={vi.fn()} />);
    const alert = container.querySelector('.d-error-state[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent ?? '').toContain('Не удалось загрузить анализы');
    expect(container.querySelector('.d-hub-grid')).toBeNull();
    expect(container.querySelector('[data-desktop-hub="labs"]')).not.toBeNull();
    expect(container.querySelector('#d-hub-labs-title')?.textContent).toBe('Лаборатория');

    mockedUseDataLink.mockReturnValue(linkData());
    fireEvent.click(within(alert as HTMLElement).getByRole('button', { name: 'Повторить' }));
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector('.d-hub-grid')).not.toBeNull();
    expect(chipTexts(container)).toEqual(['0 маркеров', '0 отклонений', 'нет заборов']);
    expect(summaryEl(container, 'labs')).not.toBeNull();
  });

  it('DesktopHubRisks: сбой чтения риск-моста → role=alert, retry перечитывает мост', () => {
    mockedReadRiskBridge.mockImplementationOnce(() => {
      throw new Error('risk bridge read failed');
    });
    const { container } = render(<DesktopHubRisks onOpen={vi.fn()} />);
    const alert = container.querySelector('.d-error-state[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent ?? '').toContain('Не удалось загрузить риски');
    expect(container.querySelector('.d-hub-grid')).toBeNull();

    seedRiskBridge({ riskBefore: 30, riskAfter: 12 });
    fireEvent.click(within(alert as HTMLElement).getByRole('button', { name: 'Повторить' }));
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector('.d-hub-grid')).not.toBeNull();
    expect(chipTexts(container)[0]).toBe('риск: 12%');
    expect(summaryEl(container, 'risks')).not.toBeNull();
  });

  it('DesktopHubPharma: сбой чтения data-link → role=alert, retry перечитывает снимок', () => {
    const broken = linkData();
    Object.defineProperty(broken, 'course', {
      configurable: true,
      get() {
        throw new Error('course read failed');
      },
    });
    mockedUseDataLink.mockReturnValue(broken);
    const { container } = render(<DesktopHubPharma onOpen={vi.fn()} />);
    const alert = container.querySelector('.d-error-state[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent ?? '').toContain('Не удалось загрузить фарму');
    expect(container.querySelector('.d-hub-grid')).toBeNull();

    mockedUseDataLink.mockReturnValue(linkData());
    fireEvent.click(within(alert as HTMLElement).getByRole('button', { name: 'Повторить' }));
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector('.d-hub-grid')).not.toBeNull();
    expect(chipTexts(container)).toEqual(['в курсе: 0', 'риск: —', `каталог: ${CATALOG_SIZE}`]);
    expect(summaryEl(container, 'pharma')).not.toBeNull();
  });

  it('DesktopHubSupport: сбой чтения локального плана → role=alert, retry перечитывает данные', () => {
    mockedLocalIsoDate.mockImplementationOnce(() => {
      throw new Error('local date read failed');
    });
    const { container } = render(<DesktopHubSupport onOpen={vi.fn()} />);
    const alert = container.querySelector('.d-error-state[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent ?? '').toContain('Не удалось загрузить БАДы');
    expect(container.querySelector('.d-hub-grid')).toBeNull();

    localStorage.setItem('he_support_plan_result', JSON.stringify(['creatine']));
    fireEvent.click(within(alert as HTMLElement).getByRole('button', { name: 'Повторить' }));
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector('.d-hub-grid')).not.toBeNull();
    expect(chipTexts(container)).toEqual(['в плане: 1', 'записей дневника: 0', 'сегодня: нет данных']);
    expect(summaryEl(container, 'support')).not.toBeNull();
  });
});

describe('EN/RU: локализация хабов здоровья', () => {
  const noCyrillic = (text: string | null | undefined) => {
    expect(text ?? '').not.toMatch(/[А-Яа-яЁё]/);
  };

  afterEach(() => {
    // Сначала размонтируем деревья: setLocale уведомляет подписчиков useLocale.
    cleanup();
    setLocale('ru');
  });

  it('Анализы: EN-подписи, чипы, дата en-US и отсутствие русских меток', () => {
    setLocale('en');
    mockedUseDataLink.mockReturnValue(
      linkData({
        labs: [
          { id: '1', code: 'ALT', date: '2026-12-01', value: 80, unit: 'U/L', name: 'ALT', isAbnormal: true },
        ] as unknown as LinkedData['labs'],
      }),
    );
    const { container } = render(<DesktopHubLabs onOpen={vi.fn()} />);
    expect(container.querySelector('h1.d-page-title')?.textContent).toBe('Laboratory');
    expect(container.querySelector('.d-page-eyebrow')?.textContent).toBe('LABS');
    expect(chipTexts(container)).toEqual(['1 marker', '1 deviation', 'last draw: 12/01/2026']);
    expect(cardMeta(container, 'overview')).toBe('markers: 1 · deviations: 1');
    const summary = summaryEl(container, 'labs');
    expect(summaryText(summary, '.d-hub-summary-title')).toBe('Latest deviations');
    expect(summaryText(summary, '.d-hub-summary-badge')).toBe('1 marker');
    expect(summaryMetric(summary, 'Markers')).toBe('1');
    expect(summaryMetric(summary, 'Deviations')).toBe('1');
    expect(buttonByText(container, 'Add lab results')).toBeTruthy();
    noCyrillic(container.textContent);
    for (const el of Array.from(container.querySelectorAll('[aria-label]'))) {
      noCyrillic(el.getAttribute('aria-label'));
    }
  });

  it('Риски: EN-подписи, meter aria-label и отсутствие русских меток', () => {
    setLocale('en');
    seedRiskBridge();
    localStorage.setItem('he_drug_warnings', JSON.stringify({ count: 2, highCount: 1, warnings: [] }));
    const { container } = render(<DesktopHubRisks onOpen={vi.fn()} />);
    expect(container.querySelector('h1.d-page-title')?.textContent).toBe('Risk assessment');
    expect(container.querySelector('.d-page-eyebrow')?.textContent).toBe('RISKS');
    expect(chipTexts(container)).toEqual(['risk: 21%', 'systems: 6', 'mechanisms: 28', '2 warnings · high: 1']);
    expect(cardMeta(container, 'calculations')).toBe('before support: 38% → after: 21%');
    expect(cardMeta(container, 'clinical')).toBe('2 warnings · high: 1');
    const summary = summaryEl(container, 'risks');
    expect(summaryText(summary, '.d-hub-summary-title')).toBe('Risk summary');
    expect(summaryMetric(summary, 'Risk now')).toBe('21%');
    expect(summaryMetric(summary, 'Warnings')).toBe('2');
    expect(meterInfo(summary)).toEqual({ role: 'img', label: 'Risk now: 21%', width: '21%' });
    noCyrillic(container.textContent);
    for (const el of Array.from(container.querySelectorAll('[aria-label]'))) {
      noCyrillic(el.getAttribute('aria-label'));
    }
  });

  it('Фарма: EN-подписи, пустой курс и отсутствие русских меток', () => {
    setLocale('en');
    const { container } = render(<DesktopHubPharma onOpen={vi.fn()} />);
    expect(container.querySelector('h1.d-page-title')?.textContent).toBe('Pharmacology');
    expect(container.querySelector('.d-page-eyebrow')?.textContent).toBe('PHARMA');
    expect(chipTexts(container)).toEqual(['in course: 0', 'risk: —', `catalog: ${CATALOG_SIZE}`]);
    expect(cardMeta(container, 'course')).toBe('no course set');
    expect(cardMeta(container, 'reports')).toBe('risk not calculated');
    const summary = summaryEl(container, 'pharma');
    expect(summary.getAttribute('aria-label')).toBe('Active course');
    expect(summaryText(summary, '.d-hub-summary-title')).toBe('Active course');
    expect(summaryText(summary, '.d-hub-summary-empty')).toBe('No course set');
    expect(summaryMetricLabels(summary)).toEqual(['In course', 'Catalog', 'Risk']);
    expect(buttonByText(container, 'Open course')).toBeTruthy();
    noCyrillic(container.textContent);
    for (const el of Array.from(container.querySelectorAll('[aria-label]'))) {
      noCyrillic(el.getAttribute('aria-label'));
    }
  });

  it('БАДы: EN-подписи, прогресс дня и отсутствие русских меток', () => {
    setLocale('en');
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
    expect(container.querySelector('h1.d-page-title')?.textContent).toBe('Support');
    expect(container.querySelector('.d-page-eyebrow')?.textContent).toBe('SUPPLEMENTS');
    expect(chipTexts(container)).toEqual(['in plan: 3', 'diary entries: 2', 'today: 2/5']);
    expect(cardMeta(container, 'calculator')).toBe('in plan: 3');
    expect(cardMeta(container, 'diary')).toBe('entries: 2');
    const summary = summaryEl(container, 'support');
    expect(summary.getAttribute('aria-label')).toBe("Today's stack");
    expect(summaryText(summary, '.d-hub-summary-title')).toBe("Today's stack");
    expect(summaryText(summary, '.d-hub-summary-badge')).toBe('today: 2/5');
    expect(summaryMetricLabels(summary)).toEqual(['In plan', 'Diary entries', 'Today']);
    expect(meterInfo(summary)).toEqual({ role: 'img', label: 'Taken today: 2 of 5', width: '40%' });
    expect(buttonByText(container, 'Intake diary')).toBeTruthy();
    noCyrillic(container.textContent);
    for (const el of Array.from(container.querySelectorAll('[aria-label]'))) {
      noCyrillic(el.getAttribute('aria-label'));
    }
  });

  it('пустые summary всех четырёх хабов на английском без кириллицы', () => {
    setLocale('en');
    const cases = [
      { Hub: DesktopHubLabs, empty: 'No deviations or data not loaded' },
      { Hub: DesktopHubRisks, empty: 'Calculation has not been run yet' },
      { Hub: DesktopHubPharma, empty: 'No course set' },
      { Hub: DesktopHubSupport, empty: 'Intake plan not set' },
    ];
    for (const { Hub, empty } of cases) {
      const { container } = render(<Hub onOpen={vi.fn()} />);
      const summary = container.querySelector('.d-hub-card--summary') as HTMLElement;
      expect(summary).not.toBeNull();
      expect(summaryText(summary, '.d-hub-summary-empty')).toBe(empty);
      noCyrillic(container.textContent);
      for (const el of Array.from(container.querySelectorAll('[aria-label]'))) {
        noCyrillic(el.getAttribute('aria-label'));
      }
      cleanup();
    }
  });
});
