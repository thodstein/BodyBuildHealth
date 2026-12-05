/**
 * injury-select-card.test.tsx — UI-тесты выбора режима травм в BB-авто.
 *
 * Жалоба: «щадящий режим не выбирается — мышца нажимается один раз и
 * исключается». Фикс: чипы «⛔ Исключить» / «⚡ Щадящая» в шапке модалки
 * стали кликабельными — задают режим для НОВЫХ травм. Позже добавлена
 * градация тяжести (лёгкая/средняя): умеренная — 65% веса, 60% объёма, ≤15 повторов.
 */
import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { InjurySelectCard, gradedDefaults, type InjurySelectEntry } from '../InjurySelectCard';

function Harness({ initial }: { initial?: InjurySelectEntry[] }) {
  const [injuries, setInjuries] = React.useState<InjurySelectEntry[]>(initial || []);
  return (
    <div>
      <InjurySelectCard injuries={injuries} onChange={setInjuries} />
      <div data-testid="state">{JSON.stringify(injuries)}</div>
    </div>
  );
}

/** Заголовок карточки в шапке (в модалке другой заголовок). */
const openCard = () => fireEvent.click(screen.getByText(/🤕 Травмы \/ ограничения/));

describe('InjurySelectCard — режимы травм', () => {
  it('gradedDefaults: exclude=false + умеренная градация 0.65/0.6/15', () => {
    expect(gradedDefaults()).toEqual({
      exclude: false,
      weightPct: 0.65,
      volumePct: 0.6,
      repsCap: 15,
      severity: 'moderate',
    });
    expect(gradedDefaults('mild')).toEqual({
      exclude: false,
      weightPct: 0.85,
      volumePct: 0.8,
      repsCap: 20,
      severity: 'mild',
    });
  });

  it('по умолчанию новые травмы добавляются в режиме исключения (exclude=true)', () => {
    render(<Harness />);
    openCard();
    fireEvent.click(screen.getByText('Колено'));
    const state = JSON.parse(screen.getByTestId('state').textContent || '[]');
    expect(state).toHaveLength(1);
    expect(state[0].muscle).toBe('legs');
    expect(state[0].exclude).toBe(true);
    expect(state[0].severity).toBe('severe');
  });

  it('клик по «⚡ Щадящая» → новая травма добавляется с exclude=false и градацией', () => {
    render(<Harness />);
    openCard();
    fireEvent.click(screen.getByText(/⚡ Щадящая/));
    fireEvent.click(screen.getByText('Колено'));
    const state = JSON.parse(screen.getByTestId('state').textContent || '[]');
    expect(state).toHaveLength(1);
    expect(state[0].muscle).toBe('legs');
    expect(state[0].exclude).toBe(false);
    expect(state[0].weightPct).toBe(0.65);
    expect(state[0].volumePct).toBe(0.6);
    expect(state[0].repsCap).toBe(15);
    expect(state[0].severity).toBe('moderate');
  });

  it('режим можно переключить обратно на «⛔ Исключить»', () => {
    render(<Harness />);
    openCard();
    fireEvent.click(screen.getByText(/⚡ Щадящая/));
    fireEvent.click(screen.getByText(/⛔ Исключить/));
    fireEvent.click(screen.getByText('Колено'));
    const state = JSON.parse(screen.getByTestId('state').textContent || '[]');
    expect(state[0].exclude).toBe(true);
    expect(state[0].severity).toBe('severe');
  });

  it('кнопка «Сред» в списке переключает существующую травму исключение → умеренная', () => {
    render(<Harness initial={[{ muscle: 'shoulders', from: '2026-08-17', exclude: true }]} />);
    openCard();
    fireEvent.click(screen.getByText('Сред'));
    const state = JSON.parse(screen.getByTestId('state').textContent || '[]');
    expect(state[0].exclude).toBe(false);
    expect(state[0].weightPct).toBe(0.65);
    expect(state[0].volumePct).toBe(0.6);
    expect(state[0].repsCap).toBe(15);
    expect(state[0].severity).toBe('moderate');
  });

  it('кнопка «Тяж» в списке переключает щадящую → исключение (градация сбрасывается)', () => {
    render(
      <Harness
        initial={[
          { muscle: 'shoulders', from: '2026-08-17', exclude: false, weightPct: 0.5, volumePct: 0.5, repsCap: 12 },
        ]}
      />,
    );
    openCard();
    fireEvent.click(screen.getByText('Тяж'));
    const state = JSON.parse(screen.getByTestId('state').textContent || '[]');
    expect(state[0].exclude).toBe(true);
    expect(state[0].weightPct).toBeUndefined();
    expect(state[0].volumePct).toBeUndefined();
    expect(state[0].repsCap).toBeUndefined();
    expect(state[0].severity).toBe('severe');
  });
});
