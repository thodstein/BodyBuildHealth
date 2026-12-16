import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { StrengthTrendsCard } from '../StrengthTrendsCard';
import type { StrengthSportPlan, StrengthSportWeek } from '../../../../engines/strength-sport/strength-sport.types';

function makePlan(): StrengthSportPlan {
  const mk = (week: number, tonnage: number, extra: Partial<StrengthSportWeek> = {}): StrengthSportWeek =>
    ({
      week,
      phase: 'accumulation',
      sessions: [],
      totalTonnage: tonnage,
      totalSets: 20,
      ...extra,
    }) as unknown as StrengthSportWeek;
  return {
    id: 'trends-plan',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    patternId: 'test',
    weeksData: [mk(1, 10000), mk(2, 11000), mk(3, 17000), mk(4, 9000, { taper: true })],
    workMax: { snatch: 100, cleanJerk: 125 },
    rationale: [],
  } as unknown as StrengthSportPlan;
}

describe('P1-12 UI: карточка трендов восстановления (advisory)', () => {
  it('открывается, показывает сон/чек-ин/HRV/sRPE и волатильность тейпера', () => {
    const store: Record<string, string> = {
      he_sleep_diary: JSON.stringify([
        { date: '2026-12-01', hours: 7 },
        { date: '2026-12-02', hours: 7.5 },
      ]),
      he_ss_checkin_v1: JSON.stringify([
        { date: '2026-12-01', eventFatigue: 3, grip: 3, back: 3, sleep: 3, appetite: 3 },
      ]),
      he_hrv_log: JSON.stringify([55, 57, 54, 56, 58, 53, 55, 56]),
      he_srpe_sessions: JSON.stringify(
        Array.from({ length: 10 }, (_, i) => ({ date: `2026-12-0${(i % 9) + 1}`, load: 300 })),
      ),
    };
    const orig = (globalThis as any).localStorage;
    const mock = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => delete store[k],
    };
    Object.defineProperty(globalThis, 'localStorage', { value: mock, configurable: true });
    try {
      const { container } = render(<StrengthTrendsCard plan={makePlan()} />);
      const header = screen.getByRole('button', { name: /Тренды восстановления/ });
      fireEvent.click(header);
      expect(container.querySelector('[data-trends-sleep]')?.textContent).toBe('7.3 ч');
      expect(container.querySelector('[data-trends-checkin]')?.textContent).toBe('3');
      expect(container.querySelector('[data-trends-hrv]')?.textContent).toMatch(/мс/);
      expect(container.querySelector('[data-trends-volatility]')?.textContent).toContain('Волатильность');
      expect(container.querySelector('[data-trends-volatility]')?.textContent).toContain('не меняется автоматически');
      expect(screen.getByText(/не автоправка/)).toBeInTheDocument();
      expect(container.querySelector('select')).toBeNull();
    } finally {
      if (orig === undefined) delete (globalThis as any).localStorage;
      else Object.defineProperty(globalThis, 'localStorage', { value: orig, configurable: true });
    }
  });

  it('без данных — «нет данных», без волатильности при ровных неделях', () => {
    const { container } = render(<StrengthTrendsCard plan={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Тренды восстановления/ }));
    expect(container.querySelector('[data-trends-sleep]')?.textContent).toBe('нет данных');
    expect(container.querySelector('[data-trends-volatility]')).toBeNull();
  });
});
