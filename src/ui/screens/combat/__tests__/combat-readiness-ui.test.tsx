/**
 * combat-readiness-ui.test.tsx — G3: карточка чек-ина готовности.
 *
 * Проверяем точки, без которых фича остаётся данными в никуда:
 *  • дата-гейт: вчерашний чек-ин не показывается как действующий;
 *  • save пишет ключ с СЕГОДНЯШНЕЙ датой;
 *  • live-preview показывает зону, множители и причины;
 *  • «Очистить» убирает чек-ин.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { CombatReadinessCard } from '../combat-readiness-card';
import { COMBAT_READINESS_KEY } from '../../../../engines/combat/combat-readiness.engine';
import { localIsoDate, localIsoDateOffset } from '../../../../core/local-date';

const change = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* приватный режим */
  }
});

afterEach(() => cleanup());

describe('CombatReadinessCard', () => {
  it('без чек-ина честно пишет, что вчерашний не действует, и показывает превью', () => {
    render(<CombatReadinessCard />);
    expect(screen.getByText('чек-ина на сегодня нет — вчерашний не действует')).toBeTruthy();
    expect(screen.getByText(/Готовность: зелёная/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Сохранить чек-ин/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Очистить' })).toBeTruthy();
  });

  it('живое превью: сон 6.5 + боль 6 → жёлтая зона, реальные множители и причина', () => {
    const { container } = render(<CombatReadinessCard />);
    change(/Сон, часов/, '6.5');
    change(/Боль 0–10/, '6');
    expect(screen.getByText(/Готовность: жёлтая/)).toBeTruthy();
    expect(screen.getByText(/объём ×0\.85/)).toBeTruthy();
    expect(screen.getByText(/RIR \+1/)).toBeTruthy();
    expect(screen.getByText(/Сон 6\.5/)).toBeTruthy();
    expect(container.querySelector('[data-cb="readiness-verdict"]')?.getAttribute('data-readiness-level')).toBe(
      'yellow',
    );
  });

  it('энергия ≤3 эскалирует превью до красной зоны с причиной', () => {
    render(<CombatReadinessCard />);
    change(/Энергия 0–10/, '3');
    expect(screen.getByText(/Готовность: красная/)).toBeTruthy();
    expect(screen.getByText(/Энергия 3\/10/)).toBeTruthy();
  });

  it('save пишет localStorage ключ с сегодняшней датой и значениями', () => {
    render(<CombatReadinessCard />);
    change(/Сон, часов/, '6.5');
    change(/Боль 0–10/, '2');
    change(/Энергия 0–10/, '7');
    change(/Стресс 0–10/, '4');
    fireEvent.click(screen.getByRole('button', { name: /Сохранить чек-ин/ }));

    const raw = localStorage.getItem(COMBAT_READINESS_KEY);
    expect(raw).toBeTruthy();
    const saved = JSON.parse(raw!);
    expect(saved).toMatchObject({
      date: localIsoDate(),
      sleepHours: 6.5,
      soreness010: 2,
      energy010: 7,
      stress010: 4,
    });
    expect(screen.getByText(/Сохранён на сегодня/)).toBeTruthy();
  });

  it('вчерашний сохранённый чек-ин не действует сегодня', () => {
    localStorage.setItem(
      COMBAT_READINESS_KEY,
      JSON.stringify({
        date: localIsoDateOffset(-1),
        sleepHours: 5,
        soreness010: 8,
        energy010: 2,
        stress010: 9,
      }),
    );
    render(<CombatReadinessCard />);
    expect(screen.getByText('чек-ина на сегодня нет — вчерашний не действует')).toBeTruthy();
    expect(screen.queryByText(/Сохранён на сегодня/)).toBeNull();
  });

  it('сегодняшний сохранённый чек-ин подтягивается в поля', () => {
    localStorage.setItem(
      COMBAT_READINESS_KEY,
      JSON.stringify({
        date: localIsoDate(),
        sleepHours: 7,
        soreness010: 3,
        energy010: 6,
        stress010: 2,
      }),
    );
    render(<CombatReadinessCard />);
    expect((screen.getByLabelText(/Сон, часов/) as HTMLInputElement).value).toBe('7');
    expect((screen.getByLabelText(/Боль 0–10/) as HTMLInputElement).value).toBe('3');
    expect(screen.getByText(/Сохранён на сегодня/)).toBeTruthy();
  });

  it('«Очистить» убирает чек-ин из localStorage', () => {
    render(<CombatReadinessCard />);
    fireEvent.click(screen.getByRole('button', { name: /Сохранить чек-ин/ }));
    expect(localStorage.getItem(COMBAT_READINESS_KEY)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Очистить' }));
    expect(localStorage.getItem(COMBAT_READINESS_KEY)).toBeNull();
    expect(screen.getByText('чек-ина на сегодня нет — вчерашний не действует')).toBeTruthy();
  });

  it('кнопки чек-ина не меньше 44 px (APK tap target)', () => {
    render(<CombatReadinessCard />);
    for (const name of [/Сохранить чек-ин/, 'Очистить']) {
      const btn = screen.getByRole('button', { name });
      expect(parseInt(btn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    }
  });
});
