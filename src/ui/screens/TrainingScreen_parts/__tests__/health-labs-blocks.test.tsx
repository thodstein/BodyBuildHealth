/**
 * health-labs-blocks.test.tsx — HS-1d: блоки L2 (диапазоны), L3 (тренд с разметкой),
 * L5 (план добора), L6 (очередь импорта) в разделе «Анализы» студии «Здоровье».
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import React from 'react';

let labsState: Array<Record<string, unknown>> = [];
let profileState: { settings: Record<string, unknown> } = { settings: {} };
let courseState: Array<Record<string, unknown>> = [];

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
  LabsScreen: () => <div data-testid="labs-stub" />,
}));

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
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('HS-1d — Анализы: L2 диапазоны, L3 тренд, L5 план, L6 очередь', () => {
  it('L2: три диапазона рядом, конфликт «на курсе» показан явно', () => {
    labsState = [
      lab('2026-11-01', 'ALT', 30, { refLow: 7, refHigh: 40, refSource: 'blank' }),
      lab('2026-12-01', 'ALT', 55, { refLow: 10, refHigh: 50, refSource: 'blank' }),
    ];
    const { container } = render(<StudioHealthLabsSection />);
    const row = container.querySelector('.health-range-row[data-conflict="1"]') as HTMLElement | null;
    expect(row).not.toBeNull();
    expect(row!.textContent).toContain('АЛТ');
    expect(row!.textContent).toContain('10–50');
    expect(row!.textContent).toContain('Лаборатория');
    expect(row!.textContent).toContain('Приложение');
    expect(row!.textContent).toContain('На курсе');
    expect(row!.textContent).toContain('Диапазоны расходятся');
    // конфликт «на курсе» (15–60) против приложения (7–40)
    const conflicts = row!.querySelector('.health-range-conflicts');
    expect(conflicts?.textContent).toContain('На курсе');
  });

  it('L3: тренд ALT строится, метки инъекций и курса попадают на график', () => {
    labsState = [lab('2026-11-01', 'ALT', 30), lab('2026-12-01', 'ALT', 55)];
    courseState = [
      {
        id: 'c1',
        substanceId: 'test_enan',
        startDate: '2026-11-10',
        doseValue: 250,
        doseUnit: 'mg',
        frequency: 2,
        startWeek: 1,
        endWeek: 12,
      },
    ];
    localStorage.setItem(
      'he_injection_diary',
      JSON.stringify([
        {
          id: 'i1',
          date: '2026-11-20',
          substance: 'test_enan',
          dose: '250',
          zone: 'glute_dorsal',
          side: 'left',
          volumeMl: 1,
          needleGauge: '23G',
          technique: 'z',
          painLevel: 1,
          pipLevel: 0,
          swelling: 0,
          redness: false,
          lump: false,
          bruise: false,
        },
      ]),
    );
    const { container } = render(<StudioHealthLabsSection />);
    const svg = container.querySelector('svg[data-annotated-chart="1"]') as SVGElement | null;
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute('aria-label')).toContain('ALT');
    const anns = container.querySelectorAll('.hta-ann');
    expect(anns.length).toBeGreaterThanOrEqual(2);
    const list = container.querySelector('.health-trend-anns');
    expect(list?.textContent).toContain('Инъекции');
    expect(list?.textContent).toContain('Старт курса');
  });

  it('L5: план добора показывает недостающие маркеры фазы и препарата', () => {
    labsState = [lab('2026-12-01', 'ALT', 30)];
    courseState = [
      {
        id: 'c1',
        substanceId: 'methand',
        startDate: '2026-12-01',
        doseValue: 10,
        doseUnit: 'mg',
        frequency: 1,
        startWeek: 1,
        endWeek: 6,
      },
    ];
    const { container } = render(<StudioHealthLabsSection />);
    const items = container.querySelectorAll('.health-gap-item');
    expect(items.length).toBeGreaterThan(0);
    expect(container.textContent).toContain('План добора анализов');
    expect(container.textContent).toContain('препарат');
    expect(container.textContent).toContain('ГГТ');
  });

  it('L6: строка попадает в очередь, отклоняется и очищается', () => {
    const { container } = render(<StudioHealthLabsSection />);
    expect(container.textContent).toContain('Очередь пуста');

    fireEvent.change(container.querySelector('input[aria-label="Код маркера"]')!, { target: { value: 'ast' } });
    fireEvent.change(container.querySelector('input[aria-label="Значение"]')!, { target: { value: '33' } });
    fireEvent.click(Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'В очередь')!);

    const item = container.querySelector('.health-queue-item') as HTMLElement | null;
    expect(item).not.toBeNull();
    expect(item!.textContent).toContain('AST');
    expect(item!.textContent).toContain('33');
    expect(item!.textContent).toContain('АСТ');

    fireEvent.click(Array.from(item!.querySelectorAll('button')).find((b) => b.textContent === 'Отклонить')!);
    expect(container.querySelector('.health-queue-item')).toBeNull();
    expect(container.textContent).toContain('Очередь пуста');
    expect(container.textContent).toContain('Обработано: 1');

    fireEvent.click(
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Очистить обработанные')!,
    );
    expect(container.textContent).not.toContain('Обработано: 1');
  });
});
