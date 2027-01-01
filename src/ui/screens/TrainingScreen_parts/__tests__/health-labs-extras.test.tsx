/**
 * health-labs-extras.test.tsx — волна 23 / HS-2: блоки L4 «Сравнение до/после»,
 * L8 «Спроси почему» (кнопки находок + лист HealthExplainSheet) и L9 «Отчёт по
 * анализам» (печать/PDF, CSV, текст) в разделе «Анализы» студии «Здоровье».
 * Существующие блоки и встроенный LabsScreen остаются на месте.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

let labsState: Array<Record<string, unknown>> = [];
let profileState: { settings: Record<string, unknown> } = { settings: {} };
let courseState: Array<Record<string, unknown>> = [];

const shareMocks = vi.hoisted(() => ({
  printHtmlApk: vi.fn(),
  saveCsvApk: vi.fn(),
  shareOrCopy: vi.fn(),
}));

vi.mock('../../../../core/data-link', async () => {
  const actual = await vi.importActual<typeof import('../../../../core/data-link')>('../../../../core/data-link');
  return {
    ...actual,
    notifyDataChange: vi.fn(),
    useDataLink: () => ({
      labs: labsState,
      profile: profileState,
      course: courseState,
      labAnalysis: null,
    }),
  };
});

vi.mock('../../LabsScreen', () => ({
  LabsScreen: (props: { initialSubTab?: string }) => (
    <div data-testid="labs-stub" data-subtab={props.initialSubTab || ''} />
  ),
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return { ...actual, printHtmlApk: shareMocks.printHtmlApk, saveCsvApk: shareMocks.saveCsvApk };
});

vi.mock('../../NutritionScreen_parts/IndividualPlan/planner-day-print', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../NutritionScreen_parts/IndividualPlan/planner-day-print')>();
  return { ...actual, shareOrCopyText: shareMocks.shareOrCopy };
});

import { StudioHealthLabsSection } from '../StudioHealthLabsSection';

function lab(date: string, code: string, value: number, extra: Record<string, unknown> = {}) {
  return { id: `${code}-${date}`, code, name: code, value, unit: 'U/L', date, phase: 'baseline', ...extra };
}

beforeEach(() => {
  localStorage.clear();
  labsState = [];
  profileState = {
    settings: { personal: { sex: 'male', age: 30, weight: 80, height: 180 }, pharma: { phase: 'baseline' } },
  };
  courseState = [];
  shareMocks.printHtmlApk.mockReset();
  shareMocks.saveCsvApk.mockReset();
  shareMocks.shareOrCopy.mockReset();
  shareMocks.printHtmlApk.mockResolvedValue('saved');
  shareMocks.saveCsvApk.mockResolvedValue('saved');
  shareMocks.shareOrCopy.mockResolvedValue(true);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('HS-2 L4 — «Сравнение до/после»', () => {
  it('по умолчанию период B — 30 дней до последнего бланка, A — раньше; показывает Δ и «хуже»', () => {
    labsState = [
      lab('2026-10-01', 'ALT', 30, { refLow: 7, refHigh: 40 }),
      lab('2026-12-15', 'ALT', 60, { refLow: 7, refHigh: 40 }),
    ];
    const { container } = render(<StudioHealthLabsSection />);
    const block = container.querySelector('.health-labs-compare') as HTMLElement;
    expect(block).toBeTruthy();
    const inputs = Array.from(container.querySelectorAll('input.health-labs-compare-date')) as HTMLInputElement[];
    expect(inputs).toHaveLength(2);
    expect(inputs[1].value).toBe('2026-12-15');
    expect(inputs[0].value).toBe('2026-11-16');

    expect(block.textContent).toContain('АЛТ');
    expect(block.textContent).toContain('Было (A)');
    expect(block.textContent).toContain('Стало (B)');
    expect(block.textContent).toContain('хуже');
    expect(block.textContent).toContain('+30');
    expect(block.textContent).toContain('+100%');
    expect(block.textContent).toContain('ухудшилось');
    expect(block.textContent).toContain('улучшилось');
    expect(container.querySelector('table[aria-label="Сравнение анализов до и после по маркерам"]')).toBeTruthy();
  });

  it('смена периода B пересчитывает сравнение: только новый маркер и пустое окно', () => {
    labsState = [
      lab('2026-10-01', 'ALT', 30, { refLow: 7, refHigh: 40 }),
      lab('2026-12-15', 'ALT', 60, { refLow: 7, refHigh: 40 }),
    ];
    const { container } = render(<StudioHealthLabsSection />);
    const inputs = Array.from(container.querySelectorAll('input.health-labs-compare-date')) as HTMLInputElement[];

    fireEvent.change(inputs[0], { target: { value: '2026-10-01' } });
    fireEvent.change(inputs[1], { target: { value: '2026-10-31' } });
    let block = container.querySelector('.health-labs-compare') as HTMLElement;
    expect(block.textContent).toContain('новые в периоде Б');
    expect(block.textContent).toContain('данных');
    expect(block.querySelector('.health-labs-compare-flag[data-flag="normal"]')).toBeTruthy();
    expect(block.querySelector('table')).toBeTruthy();

    fireEvent.change(inputs[0], { target: { value: '2025-01-01' } });
    fireEvent.change(inputs[1], { target: { value: '2025-01-31' } });
    block = container.querySelector('.health-labs-compare') as HTMLElement;
    expect(block.textContent).toContain('Сравнивать пока нечего');
    expect(block.querySelector('table')).toBeNull();
  });

  it('без анализов — EmptyState, а не выдуманные строки', () => {
    const { container } = render(<StudioHealthLabsSection />);
    expect(container.querySelector('.health-labs-compare')?.textContent).toContain('Сравнивать пока нечего');
    expect(container.querySelector('.health-labs-compare table')).toBeNull();
  });
});

describe('HS-2 L8 — «Спроси почему» и лист объяснения', () => {
  it('находка вне нормы открывает лист с причинами, связанными маркерами, шагами и дисклеймером', () => {
    labsState = [lab('2026-12-01', 'ALT', 60, { refLow: 7, refHigh: 40 })];
    const { container } = render(<StudioHealthLabsSection />);
    const btn = container.querySelector('.health-explain-finding') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.getAttribute('data-finding-id')).toBe('marker:ALT');
    expect(btn.textContent).toContain('АЛТ');
    expect(btn.textContent).toContain('Почему АЛТ выше нормы?');

    fireEvent.click(btn);
    const dialog = container.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(dialog.getAttribute('aria-label')).toBe('Почему АЛТ выше нормы?');
    expect(dialog.textContent).toContain('Возможные причины');
    expect(dialog.textContent).toContain('Оральные ААС');
    expect(dialog.textContent).toContain('BloodStackMacro: ALT');
    expect(dialog.textContent).toContain('Связанные маркеры');
    expect(dialog.textContent).toContain('АСТ');
    expect(dialog.textContent).toContain('Что дальше');
    expect(dialog.textContent).toContain('4 недели');
    expect(dialog.textContent).toContain('Источники правил');
    expect(dialog.textContent).toContain('Это справочная информация по вашим данным, не диагноз и не назначение.');

    // закрытие кнопкой «Понятно»
    fireEvent.click(Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === 'Понятно')!);
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    // повторное открытие и закрытие Escape
    fireEvent.click(container.querySelector('.health-explain-finding')!);
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('если находок нет — EmptyState без кнопок', () => {
    labsState = [lab('2026-12-01', 'ALT', 25, { refLow: 7, refHigh: 40 })];
    const { container } = render(<StudioHealthLabsSection />);
    const block = container.querySelector('.health-explain') as HTMLElement;
    expect(block.textContent).toContain('Находок для объяснения нет');
    expect(block.querySelector('.health-explain-finding')).toBeNull();
    expect(block.querySelector('[role="dialog"]')).toBeNull();
  });
});

describe('HS-2 L9 — «Отчёт по анализам»: печать/PDF, CSV, текст', () => {
  it('кнопки вызывают печать/CSV/копирование и показывают статус role="status"', async () => {
    labsState = [
      lab('2026-12-01', 'ALT', 55, { refLow: 7, refHigh: 40 }),
      lab('2026-12-01', 'HGB', 120, { unit: 'g/L' }),
    ];
    const { container } = render(<StudioHealthLabsSection />);
    const block = container.querySelector('.health-labs-report') as HTMLElement;
    expect(block).toBeTruthy();
    expect(block.textContent).toContain('Печень');
    expect(block.textContent).toContain('Общий анализ крови');
    expect(block.textContent).toContain('маркеров');
    expect(block.textContent).toContain('вне нормы');

    const findBtn = (label: string) =>
      Array.from(block.querySelectorAll('button')).find((b) => b.textContent === label) as HTMLButtonElement;
    const printBtn = findBtn('Печать / PDF');
    const csvBtn = findBtn('CSV');
    const copyBtn = findBtn('Скопировать текст');
    expect(printBtn).toBeTruthy();
    expect(csvBtn).toBeTruthy();
    expect(copyBtn).toBeTruthy();

    fireEvent.click(printBtn);
    await waitFor(() => expect(shareMocks.printHtmlApk).toHaveBeenCalledTimes(1));
    const [html, fileName, fallback] = shareMocks.printHtmlApk.mock.calls[0];
    expect(fileName).toBe('labs-report.html');
    expect(String(html)).toContain('<!DOCTYPE html>');
    expect(String(html)).toContain('Отчёт по анализам');
    expect(String(html)).toContain('7–40');
    expect(String(html)).toContain('не является диагнозом');
    expect(String(fallback)).toContain('ОТЧЁТ ПО АНАЛИЗАМ');
    let status = container.querySelector('.health-labs-report-status[role="status"]') as HTMLElement;
    expect(status).toBeTruthy();
    expect(status.textContent).toContain('Печать / PDF');
    expect(status.textContent).toContain('Сохранено');
    expect(status.getAttribute('data-ok')).toBe('1');

    fireEvent.click(csvBtn);
    await waitFor(() => expect(shareMocks.saveCsvApk).toHaveBeenCalledTimes(1));
    const [csvName, csvText] = shareMocks.saveCsvApk.mock.calls[0];
    expect(csvName).toBe('labs-report.csv');
    expect(String(csvText)).toContain('Панель,Код,Маркер');
    expect(String(csvText)).toContain('АЛТ');
    expect(String(csvText)).toContain('выше нормы');
    await waitFor(() => expect(container.querySelector('.health-labs-report-status')?.textContent).toContain('CSV'));

    fireEvent.click(copyBtn);
    await waitFor(() => expect(shareMocks.shareOrCopy).toHaveBeenCalledTimes(1));
    expect(shareMocks.shareOrCopy.mock.calls[0][0]).toBe('Отчёт по анализам');
    expect(String(shareMocks.shareOrCopy.mock.calls[0][1])).toContain('ОТЧЁТ ПО АНАЛИЗАМ');
    await waitFor(() =>
      expect(container.querySelector('.health-labs-report-status')?.textContent).toContain('скопирован'),
    );

    // сбой печати честно показывается в статусе
    shareMocks.printHtmlApk.mockResolvedValueOnce('failed');
    fireEvent.click(printBtn);
    await waitFor(() =>
      expect(container.querySelector('.health-labs-report-status')?.getAttribute('data-ok')).toBe('0'),
    );
    status = container.querySelector('.health-labs-report-status') as HTMLElement;
    expect(status.textContent).toContain('Не удалось');
  });

  it('без анализов — EmptyState без кнопок экспорта', () => {
    const { container } = render(<StudioHealthLabsSection />);
    const block = container.querySelector('.health-labs-report') as HTMLElement;
    expect(block.textContent).toContain('Анализов для отчёта нет');
    expect(block.querySelector('button')).toBeNull();
  });
});

describe('HS-2 — существующие блоки и встроенный LabsScreen сохранены', () => {
  it('L1/L2/L3/L5/L6 и LabsScreen(initialSubTab="current") на месте вместе с новыми блоками', async () => {
    labsState = [lab('2026-12-01', 'ALT', 30, { refLow: 7, refHigh: 40 })];
    const { container } = render(<StudioHealthLabsSection />);
    await waitFor(() => expect(container.querySelector('[data-testid="labs-stub"]')).toBeTruthy());
    expect(container.querySelector('[data-testid="labs-stub"]')!.getAttribute('data-subtab')).toBe('current');
    const text = container.textContent || '';
    for (const piece of [
      'Панели анализов',
      'Скоры и индексы',
      'Диапазоны без вранья',
      'Тренд с разметкой событий',
      'План добора анализов',
      'Очередь импорта',
      'Сравнение до/после',
      'Спроси почему',
      'Отчёт по анализам',
    ]) {
      expect(text).toContain(piece);
    }
    expect(container.querySelector('.health-labs-embed [data-testid="labs-stub"]')).toBeTruthy();
  });
});
