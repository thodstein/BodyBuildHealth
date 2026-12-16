/**
 * arm-hub-consent-2026-12.test.tsx — consent-гейт экспорта/печати/моста
 * в основном хабе диагностики армрестлинга (паритет с ArmliftingDiagnosticsHub):
 *  - без явного согласия health-payload не уходит в apk-share/planner-bridge;
 *  - с согласием '1' экспорт HTML/CSV/печать/ICS и «Применить» работают.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { ArmDiagnosticsHub } from '../ArmDiagnosticsHub';
import { applyToPlanner } from '../planner-bridge';

const saveTextFileApkMock = vi.hoisted(() => vi.fn(async () => 'saved' as const));
const saveCsvApkMock = vi.hoisted(() => vi.fn(async () => 'saved' as const));
const printHtmlApkMock = vi.hoisted(() => vi.fn(async () => 'saved' as const));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    saveTextFileApk: saveTextFileApkMock,
    saveCsvApk: saveCsvApkMock,
    printHtmlApk: printHtmlApkMock,
  };
});

vi.mock('../planner-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../planner-bridge')>();
  return { ...actual, applyToPlanner: vi.fn() };
});

const CONSENT_KEY = 'he_arm_consent_v1';

const planSeed = JSON.stringify({
  plan: {
    weeks: [
      {
        week: 1,
        sessions: [
          {
            day: 1,
            sessionTag: 'GripHeavy',
            character: 'тяж',
            exercises: [{ name: 'RT', sets: 3, repsRange: [3, 3] }],
          },
        ],
      },
    ],
  },
});

beforeEach(() => {
  localStorage.clear();
  saveTextFileApkMock.mockReset();
  saveCsvApkMock.mockReset();
  printHtmlApkMock.mockReset();
  vi.mocked(applyToPlanner).mockReset();
});

describe('ArmDiagnosticsHub: consent 2026-12 (экспорт/мост)', () => {
  it('без согласия экспорт/печать/ICS и мост заблокированы честным сообщением', () => {
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Кисть\/Ротация/ }));
    fireEvent.click(screen.getAllByText(/Pron откр/).find((el) => el.tagName === 'BUTTON')!);

    const clickBlocked = (selector: string, label: string) => {
      const el = document.querySelector(selector);
      expect(el, `${label}: контрол`).toBeTruthy();
      fireEvent.click(el!);
      expect(document.body.textContent).toContain('Нет согласия');
    };
    clickBlocked('[data-arm="export-html"]', 'HTML');
    clickBlocked('[data-arm="export-csv"]', 'CSV');
    clickBlocked('[data-arm="export-print"]', 'Печать');
    clickBlocked('[data-arm="export-ics"]', 'ICS');
    clickBlocked('[data-arm="hub-apply-top"]', 'Мост');

    expect(saveTextFileApkMock).not.toHaveBeenCalled();
    expect(saveCsvApkMock).not.toHaveBeenCalled();
    expect(printHtmlApkMock).not.toHaveBeenCalled();
    expect(applyToPlanner).not.toHaveBeenCalled();
    expect(localStorage.getItem('he_planner_apply')).toBeNull();
    expect(localStorage.getItem('he_training_planning_track')).toBeNull();
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
  });

  it('с согласием «1» экспорт/печать/ICS и мост работают', async () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem('he_arm_plan_saved', planSeed);
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Кисть\/Ротация/ }));
    fireEvent.click(screen.getAllByText(/Pron откр/).find((el) => el.tagName === 'BUTTON')!);

    fireEvent.click(document.querySelector('[data-arm="export-html"]')!);
    fireEvent.click(document.querySelector('[data-arm="export-csv"]')!);
    fireEvent.click(document.querySelector('[data-arm="export-print"]')!);
    fireEvent.click(document.querySelector('[data-arm="export-ics"]')!);
    await waitFor(() => expect(saveTextFileApkMock).toHaveBeenCalledTimes(2));
    expect(saveCsvApkMock).toHaveBeenCalledTimes(1);
    expect(printHtmlApkMock).toHaveBeenCalledTimes(1);

    fireEvent.click(document.querySelector('[data-arm="hub-apply-top"]')!);
    expect(applyToPlanner).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('he_training_planning_track')).toBe('arm');
  });
});
