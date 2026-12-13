/**
 * sm-event-mock-ui-2026-12.test.tsx — карточка mock-старта стронга.
 * Показывает события фактической mock-недели (max/carry/ladder/medley),
 * подписи «симуляция ивентов · не IWF 3+3» и скрыта без plan.strongmanMock.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { TaStrongmanMockCard } from '../TaStrongmanMockCard';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';
import type { StrengthSportStrongmanMock } from '../../../../engines/strength-sport/strength-sport-sm-mock.engine';

const MOCK: StrengthSportStrongmanMock = {
  strategy: 'balanced',
  week: 7,
  totalLoadKg: 470,
  note: 'Mock-неделя 7: веса/повторы — фактические сеты недели (симуляция ивентов, не IWF 3+3)',
  warnings: [],
  events: [
    {
      id: 'log_press',
      label: 'Лог-пресс',
      kind: 'max',
      pm: 100,
      attempts: [90, 95, 100],
      weight: 100,
      pct: 100,
      note: 'Попытки из сетов недели: 90 / 95 / 100 кг',
    },
    {
      id: 'farmers_walk_heavy',
      label: 'Фермер',
      kind: 'carry',
      weight: 125,
      reps: 1,
      pct: 90,
      distanceM: 20,
      timeCapS: 60,
      note: 'Вес / дистанция / кап — из недели',
    },
    {
      id: 'atlas_stone_load',
      label: 'Атлас-камень',
      kind: 'ladder',
      weight: 127.5,
      ladder: [105, 117.5, 127.5],
      note: 'Ступени = веса сетов недели',
    },
    {
      id: 'medley_day_3',
      label: 'Медли (день 3)',
      kind: 'medley',
      medley: {
        events: [
          { id: 'farmers_walk_heavy', weight: 125, distanceM: 20, timeCapS: 60 },
          { id: 'sandbag_load', weight: 127.5, distanceM: 0, timeCapS: 60 },
        ],
        totalTimeS: 0,
        timeCapS: 0,
      },
      note: 'Последовательность ивентов одной сессии',
    },
  ],
};

function planFixture(mock: StrengthSportStrongmanMock | null | undefined = MOCK): StrengthSportPlan {
  return {
    id: 'sm-mock-plan',
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: 8,
    patternId: 'cycle:ss-sm-peak-8',
    weeksData: [],
    workMax: { logPress: 100 },
    rationale: [],
    strongmanMock: mock,
  } as StrengthSportPlan;
}

describe('TaStrongmanMockCard', () => {
  it('рендерит mock-старт стронга с событиями и попытками (без IWF 3+3)', () => {
    const { container } = render(<TaStrongmanMockCard plan={planFixture()} />);
    expect(container.querySelector('[data-ss="sm-event-mock"]')).toBeTruthy();
    expect(screen.getByText('Mock-старт (стронг)')).toBeTruthy();
    expect(screen.getByText(/симуляция ивентов · не IWF 3\+3/)).toBeTruthy();
    expect(screen.getByText('Лог-пресс')).toBeTruthy();
    expect(screen.getByText('Фермер')).toBeTruthy();
    expect(screen.getByText('Атлас-камень')).toBeTruthy();
    expect(screen.getByText('Медли (день 3)')).toBeTruthy();

    const text = container.textContent || '';
    expect(text).toMatch(/90 кг \/ 95 кг \/ 100 кг/);
    expect(text).toMatch(/125 кг/);
    expect(text).toMatch(/105 кг → 117\.5 кг → 127\.5 кг/);
    expect(text).toMatch(/симуляция соревновательного дня, не официальный старт/);
    expect(text).not.toMatch(/IWF 3\+3[^·]*заявк/i);
    expect(text).toMatch(/470 кг/);
  });

  it('проекция по ПМ (week нет) помечена честно', () => {
    const { week, ...projection } = MOCK;
    void week;
    const { container } = render(<TaStrongmanMockCard plan={planFixture(projection as any)} />);
    const text = container.textContent || '';
    expect(text).toMatch(/проекция по ПМ/);
    expect(text).not.toMatch(/веса — из mock-недели/);
  });

  it('без plan.strongmanMock карточка не рендерится', () => {
    const { container: c1 } = render(<TaStrongmanMockCard plan={null} />);
    expect(c1.innerHTML).toBe('');
    const { container: c2 } = render(<TaStrongmanMockCard plan={planFixture(null)} />);
    expect(c2.innerHTML).toBe('');
    const noField = planFixture();
    delete (noField as any).strongmanMock;
    const { container: c3 } = render(<TaStrongmanMockCard plan={noField} />);
    expect(c3.innerHTML).toBe('');
  });
});
