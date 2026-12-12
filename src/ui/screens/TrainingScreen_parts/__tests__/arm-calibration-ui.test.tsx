/**
 * arm-calibration-ui.test.tsx — замкнутый контур калибровки в арм-конструкторе:
 * кнопка «Взять из тестовой недели», ручной замер и уровень из бенчмарков.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ArmAutoConstructor } from '../ArmAutoConstructor';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';

beforeEach(() => {
  localStorage.clear();
});

function openWorkMax() {
  fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
  const head = screen
    .getAllByRole('button', { name: /Рабочие максимумы/ })
    .find((b) => b.getAttribute('aria-expanded') != null);
  expect(head, 'секция «Рабочие максимумы»').toBeTruthy();
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
}

const testCalBtn = () => document.querySelector("[data-arm='calibration-from-test']") as HTMLButtonElement | null;

describe('Arm calibration UI', () => {
  it('кнопка «Взять из тестовой недели» есть и выключена без заполненных замеров', () => {
    render(<ArmAutoConstructor />);
    openWorkMax();
    const btn = testCalBtn();
    expect(btn).not.toBeNull();
    expect(btn!.textContent).toContain('Взять из тестовой недели');
    expect(btn!.disabled).toBe(true);
  });

  it('ручная калибровка высокого замера двигает уровень (elite → enhanced)', () => {
    render(<ArmAutoConstructor />);
    openWorkMax();
    fireEvent.change(screen.getByLabelText('Вес калибровки'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Повторы калибровки'), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText('RIR калибровки'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: /Рассчитать workMax/ }));
    expect((screen.getByLabelText(/Кисть \(кг\)/) as HTMLInputElement).value).toBe('120');
    fireEvent.click(screen.getByRole('button', { name: '1 Параметры' }));
    expect(screen.getByRole('button', { name: 'На курсе' }).getAttribute('data-active')).toBe('true');
  });

  it('заполненные замеры тестовой недели в плане заполняют workMax и уровень', () => {
    const plan: any = finalizeArmPlan(
      buildArmPlan({
        discipline: 'armwrestling',
        patternId: 'arm_4_upper_lower',
        level: 'intermediate',
        goal: 'strength',
        technique: 'toproll',
        weeks: 8,
        calibrationPending: true,
      } as any),
      { level: 'intermediate' },
    );
    const testEx = plan.weeks
      .flatMap((w: any) => w.sessions.flatMap((s: any) => s.exercises))
      .filter((e: any) => e.provenanceSource === 'arm-test-week');
    expect(testEx.length).toBeGreaterThan(0);
    for (const e of testEx) {
      if (e.muscle === 'wrist_flexors') e.workSets.forEach((ws: any) => (ws.weight = 40));
      if (e.muscle === 'pronators')
        e.workSets.forEach((ws: any) => {
          ws.weight = 20;
          ws.holdSeconds = 12;
        });
      if (e.exerciseId === 'rolling_thunder') e.workSets.forEach((ws: any) => (ws.weight = 80));
    }
    localStorage.setItem('he_arm_last_plan', JSON.stringify(plan));

    render(<ArmAutoConstructor />);
    openWorkMax();
    const btn = testCalBtn();
    expect(btn?.disabled).toBe(false);
    fireEvent.click(btn!);
    expect((screen.getByLabelText(/Кисть \(кг\)/) as HTMLInputElement).value).toBe('46.5');
    expect((screen.getByLabelText(/Пронация \(кг\)/) as HTMLInputElement).value).toBe('20.5');
    expect((screen.getByLabelText(/Support RT\/Axle \(кг\)/) as HTMLInputElement).value).toBe('80');
    // Кисть 46.5 кг ≈ 102 lb (competitive) + RT 80 (advanced) → уровень advanced.
    fireEvent.click(screen.getByRole('button', { name: '1 Параметры' }));
    expect(screen.getByRole('button', { name: 'Продвинутый' }).getAttribute('data-active')).toBe('true');
  });
});
