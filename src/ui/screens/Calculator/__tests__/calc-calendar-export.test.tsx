/**
 * calc-calendar-export.test.tsx — H11: UI-экспорт расписания и графика анализов
 * в .ics (скачивание файла + сообщения), плюс кнопка в K-карточках.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, fireEvent, screen, cleanup } from '@testing-library/react';
import { CalcCalendarCard } from '../CalcCalendarCard';
import { CalcPhaseLabCards } from '../CalcPhaseLabCards';
import { WeeklyPlanView } from '../../SupportScreen_parts/WeeklyPlanView';
import { DEFAULT_STATE, normalizeCalculatorState } from '../Calc.types';

const state = normalizeCalculatorState({ ...DEFAULT_STATE });

describe('H11: CalcCalendarCard', () => {
  const origCreate = URL.createObjectURL;
  const origRevoke = URL.revokeObjectURL;
  let downloads: string[] = [];

  beforeEach(() => {
    localStorage.clear();
    downloads = [];
    (URL as any).createObjectURL = vi.fn(() => 'blob:ics-test');
    (URL as any).revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    (URL as any).createObjectURL = origCreate;
    (URL as any).revokeObjectURL = origRevoke;
  });

  it('скачивает расписание приёма support-schedule.ics и сообщает число событий', async () => {
    const planResult = {
      schedule: [
        {
          timeBlock: 'morning',
          substances: [{ id: 'd3', name: 'Витамин D3', dose: '2000 МЕ', instructions: 'С завтраком' }],
        },
      ],
      substances: [{ id: 'd3' }],
    } as any;
    const { container } = render(<CalcCalendarCard state={state} courseWeek={12} planResult={planResult} />);
    const anchor = container.querySelector('[data-calendar-anchor]') as HTMLInputElement;
    expect(anchor.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    fireEvent.change(anchor, { target: { value: '2026-12-21' } });
    fireEvent.click(container.querySelector('[data-calendar-action="schedule"]')!);
    expect(downloads).toEqual(['support-schedule.ics']);
    expect(await screen.findByText(/Скачано: support-schedule\.ics \(1 событий\)/)).toBeTruthy();
    const blob = (URL.createObjectURL as any).mock.calls[0][0] as Blob;
    expect(blob.type).toContain('text/calendar');
  });

  it('скачивает график анализов support-lab-schedule.ics', async () => {
    const planResult = { schedule: [], substances: [] } as any;
    const { container } = render(<CalcCalendarCard state={state} courseWeek={12} planResult={planResult} />);
    fireEvent.change(container.querySelector('[data-calendar-anchor]')!, { target: { value: '2026-12-21' } });
    fireEvent.click(container.querySelector('[data-calendar-action="labs"]')!);
    expect(downloads).toEqual(['support-lab-schedule.ics']);
    expect(await screen.findByText(/Скачано: support-lab-schedule\.ics/)).toBeTruthy();
  });

  it('пустое расписание → честное сообщение, файл не скачивается', async () => {
    const planResult = { schedule: [], substances: [] } as any;
    const { container } = render(<CalcCalendarCard state={state} courseWeek={12} planResult={planResult} />);
    fireEvent.click(container.querySelector('[data-calendar-action="schedule"]')!);
    expect(downloads).toEqual([]);
    expect(await screen.findByText(/Расписание приёма ещё не рассчитано/)).toBeTruthy();
  });
});

describe('H11: кнопка .ics в K-карточках анализов', () => {
  const origCreate = URL.createObjectURL;
  const origRevoke = URL.revokeObjectURL;
  let downloads: string[] = [];

  beforeEach(() => {
    localStorage.clear();
    downloads = [];
    (URL as any).createObjectURL = vi.fn(() => 'blob:ics-test');
    (URL as any).revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    (URL as any).createObjectURL = origCreate;
    (URL as any).revokeObjectURL = origRevoke;
  });

  it('K-карточки: кнопка ≥44px скачивает support-lab-schedule.ics; заголовки клавиатурные', async () => {
    const { container } = render(
      <CalcPhaseLabCards phase={'course' as any} flags={null} peds={[]} subs={[]} sex="male" />,
    );
    const btn = container.querySelector('[data-lab-ics="1"]') as HTMLElement;
    expect(btn).toBeTruthy();
    expect(parseFloat(btn.style.minHeight)).toBeGreaterThanOrEqual(44);
    const header = container.querySelector('[data-phase-lab-toggle]') as HTMLElement;
    expect(header.getAttribute('role')).toBe('button');
    expect(header.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(btn);
    expect(downloads).toEqual(['support-lab-schedule.ics']);
    expect(await screen.findByText(/Скачано: support-lab-schedule\.ics/)).toBeTruthy();
  });

  it('WeeklyPlanView: кнопка расписания (.ics) скачивает файл и сообщает число событий', async () => {
    const plan = {
      schedule: [
        {
          timeBlock: 'morning',
          substances: [{ id: 'd3', name: 'Витамин D3', dose: '2000 МЕ', instructions: 'С завтраком' }],
        },
      ],
      substances: [],
      mechanisms: [],
      labFlagOverrides: [],
    } as any;
    const { container } = render(<WeeklyPlanView planResult={plan} courseWeek={4} />);
    const btn = container.querySelector('[data-weekly-ics="1"]') as HTMLElement;
    expect(btn).toBeTruthy();
    expect(parseFloat(btn.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(btn);
    expect(downloads).toEqual(['support-schedule.ics']);
    expect(await screen.findByText(/Скачано: support-schedule\.ics \(1 событий\)/)).toBeTruthy();
  });

  it('WeeklyPlanView: пустое расписание → честное сообщение, файл не скачивается', async () => {
    const { container } = render(
      <WeeklyPlanView
        planResult={{ schedule: [], substances: [], mechanisms: [], labFlagOverrides: [] } as any}
        courseWeek={1}
      />,
    );
    fireEvent.click(container.querySelector('[data-weekly-ics="1"]')!);
    expect(downloads).toEqual([]);
    expect(await screen.findByText(/Расписание пустое/)).toBeTruthy();
  });
});
