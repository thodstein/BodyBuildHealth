/**
 * arm-hub-tabs2-checklist-2026-12.test.tsx — wave 14 (P2-10): tri-state
 * humerus-чеклист в хабе: unknown ≠ pass, без согласия клики живут в памяти,
 * с согласием пишутся passed/failed, «Все 5 пройдены» только после всех 5 pass.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { ArmDiagnosticsHub } from '../ArmDiagnosticsHub';

const CHECKS_KEY = 'he_arm_humerus_checks';
const CONSENT_KEY = 'he_arm_consent_v1';

function openPressure() {
  render(<ArmDiagnosticsHub />);
  fireEvent.click(screen.getByRole('button', { name: /Давление/ }));
}

const chips = () => Array.from(document.querySelectorAll('[data-arm="humerus-checks"] button')) as HTMLButtonElement[];
const chipByLabel = (re: RegExp) => chips().find((b) => re.test(b.textContent || ''))!;
const summary = () => document.querySelector('[data-arm="humerus-summary"]')?.textContent || '';

beforeEach(() => {
  localStorage.clear();
});

describe('Arm hub: humerus checklist (P2-10)', () => {
  it('изначально все 5 — unknown (?), нет зелёных ✓ и нет «Все 5 пройдены»', () => {
    openPressure();
    expect(chips()).toHaveLength(5);
    expect(document.querySelectorAll('[data-arm="humerus-checks"] [data-check-state="unknown"]').length).toBe(5);
    expect(document.querySelectorAll('[data-arm="humerus-checks"] [data-check-state="pass"]').length).toBe(0);
    expect(document.querySelectorAll('[data-arm="humerus-checks"] [data-check-state="fail"]').length).toBe(0);
    expect(document.body.textContent).toContain('? Ось цела');
    expect(document.body.textContent).not.toContain('Все 5 пройдены');
    expect(summary()).toContain('Проверено 0 из 5');
    expect(summary()).toContain('не оценено');
  });

  it('без согласия клики работают в памяти (unknown→pass→fail), но не пишут ключ', () => {
    openPressure();
    const axis = () => chipByLabel(/Ось цела/);
    fireEvent.click(axis());
    expect(axis().getAttribute('data-check-state')).toBe('pass');
    expect(axis().textContent).toContain('Ось цела');
    expect(axis().querySelector('[data-lx-icon="check"]')).toBeTruthy();
    expect(localStorage.getItem(CHECKS_KEY)).toBeNull();
    expect(summary()).toContain('Проверено 1 из 5');
    expect(document.body.textContent).not.toContain('broken arm position');

    fireEvent.click(axis());
    expect(axis().getAttribute('data-check-state')).toBe('fail');
    expect(axis().textContent).toContain('Ось цела');
    expect(axis().querySelector('[data-lx-icon="x"]')).toBeTruthy();
    expect(document.body.textContent).toContain('broken arm position');
    expect(localStorage.getItem(CHECKS_KEY)).toBeNull();

    // fail → unknown (третий клик), ключ так и не пишется
    fireEvent.click(axis());
    expect(axis().getAttribute('data-check-state')).toBe('unknown');
    expect(localStorage.getItem(CHECKS_KEY)).toBeNull();
  });

  it('с согласием пишет passed/failed; все 5 pass → «Все 5 пройдены»', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    openPressure();
    for (const chip of chips()) fireEvent.click(chip);
    expect(document.querySelectorAll('[data-arm="humerus-checks"] [data-check-state="pass"]').length).toBe(5);
    const stored = JSON.parse(localStorage.getItem(CHECKS_KEY) || '{}');
    expect(stored.passed).toEqual(['axis', 'wrist', 'shoulder', 'elbow', 'warmup']);
    expect(stored.failed).toEqual([]);
    expect(typeof stored.touchedAt).toBe('string');
    expect(summary()).toContain('Все 5 пройдены');
    expect(document.body.textContent).not.toContain('broken arm position');

    // pass → fail: провал пишется и даёт стоп
    fireEvent.click(chipByLabel(/Ось цела/));
    const storedAfter = JSON.parse(localStorage.getItem(CHECKS_KEY) || '{}');
    expect(storedAfter.failed).toEqual(['axis']);
    expect(storedAfter.passed).toEqual(['wrist', 'shoulder', 'elbow', 'warmup']);
    expect(document.body.textContent).toContain('broken arm position');
  });

  it('с согласием провал оси в чек-листе сразу обновляет mv-danger-панель', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    openPressure();
    expect(document.querySelector('[data-arm="mv-danger-out"]')).toBeNull();
    fireEvent.click(chipByLabel(/Ось цела/)); // pass
    expect(document.querySelector('[data-arm="mv-danger-out"]')).toBeNull();
    fireEvent.click(chipByLabel(/Ось цела/)); // fail
    const danger = document.querySelector('[data-arm="mv-danger-out"]');
    expect(danger, 'mv-danger-out должен пересчитаться после смены чек-листа').toBeTruthy();
    expect(danger!.textContent).toContain('ось разбита');
  });

  it('без согласия провал оси в памяти тоже обновляет mv-danger-панель', () => {
    openPressure();
    expect(document.querySelector('[data-arm="mv-danger-out"]')).toBeNull();
    fireEvent.click(chipByLabel(/Ось цела/)); // pass (в памяти)
    expect(document.querySelector('[data-arm="mv-danger-out"]')).toBeNull();
    fireEvent.click(chipByLabel(/Ось цела/)); // fail (в памяти)
    const danger = document.querySelector('[data-arm="mv-danger-out"]');
    expect(danger, 'in-memory fail должен обновить mv-danger').toBeTruthy();
    expect(danger!.textContent).toContain('ось разбита');
    expect(localStorage.getItem(CHECKS_KEY)).toBeNull();
  });

  it('с согласием сохранённые passed/failed читаются при ремаунте таба', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(
      CHECKS_KEY,
      JSON.stringify({ passed: ['wrist', 'elbow'], failed: ['shoulder'], touchedAt: '2026-12-01T00:00:00.000Z' }),
    );
    openPressure();
    expect(chipByLabel(/Запястье впереди/).getAttribute('data-check-state')).toBe('pass');
    expect(chipByLabel(/Плечо не внутрь/).getAttribute('data-check-state')).toBe('fail');
    expect(chipByLabel(/Ось цела/).getAttribute('data-check-state')).toBe('unknown');
    expect(summary()).toContain('Проверено 3 из 5');
    expect(document.body.textContent).toContain('broken arm position');
  });
});
