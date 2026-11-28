/**
 * ta-real-pm-ui-2026-11.test.tsx — реальный UI-прогон на конкретных ПМ:
 * новичок + женский скрининг + entry total + заявки от прогноза пика.
 * Проверяет именно собранный план и карточки аудита, а не только рендер.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { loadStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-storage';

beforeEach(() => {
  localStorage.clear();
});

const WM = { backSquat: 150, frontSquat: 125, deadlift: 180, snatch: 85, cleanJerk: 105, overheadPress: 60 };

function setLevelBeginner() {
  fireEvent.click(screen.getByLabelText('Уровень'));
  fireEvent.click(screen.getByText('Новичок'));
}

function expandSection(container: HTMLElement, title: string) {
  const head = Array.from(container.querySelectorAll('.ss-sec-head')).find((h) => h.textContent?.includes(title));
  if (!head) throw new Error('section not found: ' + title);
  if (head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
}

function goToAthlete() {
  fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
}

function fillWorkMax(container: HTMLElement) {
  expandSection(container, 'Рабочие максимумы');
  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[placeholder="кг"]'));
  expect(inputs.length).toBe(6);
  const values = [WM.backSquat, WM.frontSquat, WM.deadlift, WM.snatch, WM.cleanJerk, WM.overheadPress];
  inputs.forEach((input, i) => fireEvent.change(input, { target: { value: String(values[i]) } }));
}

function setFemale() {
  fireEvent.click(screen.getByLabelText('Пол'));
  fireEvent.click(screen.getByText('Женский'));
}

function goToSplit() {
  fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
  fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
}

async function build(container: HTMLElement) {
  fireEvent.click(screen.getByText(/Собрать план/));
  await waitFor(() => expect(loadStrengthSportPlan()).toBeTruthy(), { timeout: 10000 });
  await waitFor(() => expect(container.textContent).toContain('Попытки ТА'), { timeout: 10000 });
  return loadStrengthSportPlan()!;
}

describe('ТА: реальный UI-прогон на ПМ', () => {
  it('новичок (частичная готовность), женщина, entry total 190, заявки от прогноза', async () => {
    const { container } = render(<StrengthSportConstructor />);
    setLevelBeginner();
    goToAthlete();
    setFemale();
    fillWorkMax(container);

    // entry total и заявки от прогноза
    fireEvent.change(screen.getByPlaceholderText('пусто = сумма ПМ'), { target: { value: '190' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Заявки от прогноза пика' }));

    // частичная готовность: power clean + power snatch, без jerk/balance → power_only
    expandSection(container, 'Готовность новичка');
    fireEvent.click(screen.getByRole('switch', { name: 'Power clean' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Power snatch' }));
    // женский скрининг: тазовое дно
    expandSection(container, 'Женский скрининг');
    fireEvent.click(screen.getByRole('switch', { name: 'Тазовое дно' }));

    goToSplit();
    const plan = await build(container);

    // реальные ПМ дошли до плана
    expect(plan.workMax).toMatchObject(WM);
    expect(plan.inputSnapshot?.entryTotalKg).toBe(190);
    expect(plan.inputSnapshot?.sex).toBe('female');
    expect(plan.inputSnapshot?.level).toBe('beginner');
    expect(plan.inputSnapshot?.cycleId).toBeUndefined();

    // readiness-гейт: полных рывка/толчка нет, power-варианты есть
    expect(plan.readiness?.stage).toBe('power_only');
    expect(plan.readiness?.missing.join(' ')).toContain('Силовой толчок');
    const ids = new Set(plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises.map((e) => e.id))));
    expect(ids.has('snatch')).toBe(false);
    expect(ids.has('clean_and_jerk')).toBe(false);
    expect([...ids].some((id) => id.includes('power') || id.includes('hang'))).toBe(true);

    // женский скрининг и аудит
    expect(plan.female?.flags).toContain('pelvic_floor');
    expect(plan.volumeAudit?.weeks.length).toBe(plan.weeks);
    expect(plan.ratioWarnings?.some((r) => r.id === 'cj_deadlift')).toBe(true);

    // заявки от прогноза: открыватель выше 92% текущего рывка (85 → 78), projected даёт больше
    expect(plan.attemptBasis).toBe('projected');
    expect(plan.wlMeetPlan?.snatch.opener).toBeGreaterThan(Math.round(WM.snatch * 0.92));

    // карточки аудита в UI
    const text = container.textContent || '';
    expect(text).toContain('Готовность новичка');
    expect(text).toContain('Женский скрининг');
    expect(text).toContain('Соотношения лифтов');
    expect(text).toContain('Объём и интенсивность');
    expect(text).toContain('Попытки ТА');
  }, 30000);

  it('полная готовность разблокирует классические рывок и толчок', async () => {
    const { container } = render(<StrengthSportConstructor />);
    setLevelBeginner();
    goToAthlete();
    fillWorkMax(container);
    expandSection(container, 'Готовность новичка');
    for (const name of ['Power clean', 'Power snatch', 'Power jerk', 'Snatch balance']) {
      fireEvent.click(screen.getByRole('switch', { name }));
    }
    goToSplit();
    const plan = await build(container);
    expect(plan.readiness?.stage).toBe('full');
    const ids = new Set(plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises.map((e) => e.id))));
    expect(ids.has('snatch')).toBe(true);
    expect(ids.has('clean_and_jerk')).toBe(true);
  }, 30000);
});
