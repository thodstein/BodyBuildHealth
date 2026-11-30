import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { loadStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-storage';

beforeEach(() => localStorage.clear());

function expandSection(container: HTMLElement, title: string) {
  const head = Array.from(container.querySelectorAll('.ss-sec-head')).find((h) => h.textContent?.includes(title));
  if (!head) throw new Error('section not found: ' + title);
  if (head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
}

function fillWorkMax(container: HTMLElement) {
  expandSection(container, 'Рабочие максимумы');
  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[placeholder="кг"]'));
  const values = ['150', '125', '180', '85', '105', '60'];
  inputs.forEach((input, i) => fireEvent.change(input, { target: { value: values[i] } }));
}

function setCompetitionDate(container: HTMLElement) {
  const dates = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="date"]'));
  fireEvent.change(dates[dates.length - 1], { target: { value: '2026-12-20' } });
}

async function build(container: HTMLElement) {
  fireEvent.click(screen.getByText(/Собрать план/));
  await waitFor(() => expect(loadStrengthSportPlan()).toBeTruthy(), { timeout: 10000 });
  await waitFor(() => expect(container.textContent).toContain('Попытки ТА'), { timeout: 10000 });
  return loadStrengthSportPlan()!;
}

async function toSplit(container: HTMLElement) {
  fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
  fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
}

describe('Заявки: auto projected при дате старта', () => {
  it('дата старта включает projected по умолчанию', async () => {
    const { container } = render(<StrengthSportConstructor />);
    fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
    fillWorkMax(container);
    setCompetitionDate(container);
    await toSplit(container);
    const auto = await build(container);
    expect(auto.attemptBasis).toBe('projected');
  }, 30000);

  it('явное выключение тумблера даёт current', async () => {
    const { container } = render(<StrengthSportConstructor />);
    fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
    fillWorkMax(container);
    setCompetitionDate(container);
    fireEvent.click(screen.getByRole('switch', { name: 'Заявки от прогноза пика' }));
    await toSplit(container);
    const current = await build(container);
    expect(current.attemptBasis).toBe('current');
  }, 30000);
});
