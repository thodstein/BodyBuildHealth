/**
 * arm-hub-wearable-2026-12.test.tsx — wave 10/13:
 *  - карточка «⌚ Носимые (HRV/сон)» в хабе ARM (arm-wearable.engine):
 *    свёрнута по умолчанию, health-данные только при явном согласии ARM;
 *  - без согласия — честное «нужно согласие», значения носимого не попадают в DOM;
 *  - свежие данные → строки метрик + фактор + note, влияют на готовность и next-actions;
 *  - устаревшая дата → stale-предупреждение, в готовность не включается;
 *  - пусто → честный wearable-empty; битый storage не роняет;
 *  - синхронизация носимого (he-wearable-updated), возврат вкладки (visibilitychange/focus)
 *    и полночь перечитывают карточку; размонтирование снимает слушатели.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { ArmDiagnosticsHub } from '../ArmDiagnosticsHub';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { WEARABLE_UPDATED_EVENT } from '../../../../core/health-telemetry-bridge';

vi.mock('../../../../core/local-date', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/local-date')>();
  return { ...actual, localIsoDate: vi.fn(actual.localIsoDate) };
});

const CONSENT_KEY = 'he_arm_consent_v1';
const WEARABLE_KEY = 'he_wearable_daily';
const realLocalIsoDate = vi.mocked(localIsoDate).getMockImplementation()!;

const card = (): HTMLElement | null => document.querySelector('[data-arm="wearable"]') as HTMLElement | null;
const lines = (): HTMLElement | null => document.querySelector('[data-arm="wearable-lines"]') as HTMLElement | null;
const note = (): HTMLElement | null => document.querySelector('[data-arm="wearable-note"]') as HTMLElement | null;
const empty = (): HTMLElement | null => document.querySelector('[data-arm="wearable-empty"]') as HTMLElement | null;
const stale = (): HTMLElement | null => document.querySelector('[data-arm="wearable-stale"]') as HTMLElement | null;
const consentNote = (): HTMLElement | null =>
  document.querySelector('[data-arm="wearable-consent"]') as HTMLElement | null;
const readinessWearable = (): HTMLElement | null =>
  document.querySelector('[data-arm="readiness-wearable"]') as HTMLElement | null;

beforeEach(() => {
  localStorage.clear();
  vi.mocked(localIsoDate).mockImplementation(realLocalIsoDate);
});

describe('ArmDiagnosticsHub: wave 10 — «⌚ Носимые (HRV/сон)»', () => {
  it('без согласия: карточка свёрнута, честное «нужно согласие», значения носимого не утекают', () => {
    const today = localIsoDate();
    localStorage.setItem(
      WEARABLE_KEY,
      JSON.stringify({
        morningHRV: 62,
        restingHR: 54,
        sleepHours: 7.5,
        date: today,
        source: 'apple_health',
      }),
    );
    render(<ArmDiagnosticsHub />);
    const c = card();
    expect(c).not.toBeNull();
    expect(c!.textContent).toContain('⌚ Носимые (HRV/сон)');
    const head = c!.querySelector('.ad-sec-head') as HTMLButtonElement;
    expect(head).not.toBeNull();
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(c!.querySelector('.ad-sec-sum')!.textContent).toBe('нужно согласие');
    expect(consentNote()).not.toBeNull();
    expect(consentNote()!.textContent).toContain('Нужно согласие');

    expect(lines()).toBeNull();
    expect(note()).toBeNull();
    expect(empty()).toBeNull();
    expect(readinessWearable()).toBeNull();
    expect(document.body.textContent).not.toContain('HRV 62');
    expect(document.body.textContent).not.toContain('пульс покоя 54');
    expect(document.body.textContent).not.toContain('7.5 ч');
    expect(document.body.textContent).not.toContain('apple_health');
    // данные и согласие не тронуты
    expect(localStorage.getItem(WEARABLE_KEY)).toContain('apple_health');
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
  });

  it('с согласием + свежие данные: строки метрик, фактор, note и пометка в готовности', () => {
    const today = localIsoDate();
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(
      WEARABLE_KEY,
      JSON.stringify({
        morningHRV: 62,
        restingHR: 54,
        sleepHours: 7.5,
        date: today,
        source: 'apple_health',
      }),
    );
    render(<ArmDiagnosticsHub />);
    const c = card();
    expect(c).not.toBeNull();
    expect(c!.querySelector('.ad-sec-sum')!.textContent).toBe('фактор 1.03');

    const l = lines();
    expect(l).not.toBeNull();
    expect(l!.getAttribute('data-freshness')).toBe('fresh');
    expect(l!.textContent).toContain('HRV 62 мс');
    expect(l!.textContent).toContain('пульс покоя 54');
    expect(l!.textContent).toContain('сон 7.5 ч');
    expect(l!.textContent).toContain(`дата ${today}`);
    expect(l!.textContent).toContain('источник apple_health');
    expect(l!.textContent).toContain('фактор восстановления 1.03');
    expect(stale()).toBeNull();

    const n = note();
    expect(n).not.toBeNull();
    expect(n!.textContent).toContain('эвристика BB-движка');
    expect(n!.textContent).toContain('данные локальны');

    const rw = readinessWearable();
    expect(rw).not.toBeNull();
    expect(rw!.textContent).toContain('сон 7.5 ч');
    expect(rw!.textContent).toContain('HRV 62 мс');
    expect(consentNote()).toBeNull();
  });

  it('устаревшая дата: stale-баннер и строка, но в готовность не включается', () => {
    const staleDate = shiftIsoDate(localIsoDate(), -2);
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(
      WEARABLE_KEY,
      JSON.stringify({ morningHRV: 62, sleepHours: 4, date: staleDate, source: 'garmin_import' }),
    );
    render(<ArmDiagnosticsHub />);
    const l = lines();
    expect(l).not.toBeNull();
    expect(l!.getAttribute('data-freshness')).toBe('stale');
    expect(l!.textContent).toContain(`дата ${staleDate}`);
    expect(l!.textContent).toContain('устарели');
    expect(stale()).not.toBeNull();
    expect(stale()!.textContent).toContain('устарели');
    expect(card()!.querySelector('.ad-sec-sum')!.textContent).toBe('устарели');

    // устаревший сон 4 ч не делает готовность красной и не помечается как учтённый
    expect(readinessWearable()).toBeNull();
    expect(document.querySelector('[data-action-id="readiness-red"]')).toBeNull();
    expect(document.querySelector('[data-action-id="readiness-yellow"]')).toBeNull();
    expect(document.querySelector('[data-action-id="data-missing"]')).not.toBeNull();
  });

  it('пусто при согласии: честный wearable-empty без строк', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    render(<ArmDiagnosticsHub />);
    const c = card();
    expect(c).not.toBeNull();
    expect(c!.querySelector('.ad-sec-sum')!.textContent).toBe('нет данных');
    expect(empty()).not.toBeNull();
    expect(empty()!.textContent).toContain(
      'Нет данных носимого — импорт из Health Connect/Apple Health/Garmin в профиле',
    );
    expect(lines()).toBeNull();
    expect(note()).toBeNull();
    expect(readinessWearable()).toBeNull();
  });

  it('свежий сон 4 ч меняет готовность (red), без носимого поведение прежнее', () => {
    const baseline = render(<ArmDiagnosticsHub />);
    expect(document.querySelector('[data-action-id="readiness-red"]')).toBeNull();
    expect(document.querySelector('[data-action-id="readiness-yellow"]')).toBeNull();
    baseline.unmount();

    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(WEARABLE_KEY, JSON.stringify({ sleepHours: 4, date: localIsoDate() }));
    render(<ArmDiagnosticsHub />);
    const red = document.querySelector('[data-action-id="readiness-red"]') as HTMLElement | null;
    expect(red).not.toBeNull();
    expect(red!.getAttribute('data-severity')).toBe('stop');
    expect(red!.textContent).toContain('Сон 4');
    expect(readinessWearable()).not.toBeNull();
    expect(readinessWearable()!.textContent).toContain('сон 4 ч');
  });

  it('битый storage и мусорные значения → empty без краша', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(WEARABLE_KEY, '{bad json');
    const first = render(<ArmDiagnosticsHub />);
    expect(card()).not.toBeNull();
    expect(empty()).not.toBeNull();
    expect(lines()).toBeNull();
    first.unmount();

    localStorage.setItem(WEARABLE_KEY, JSON.stringify({ morningHRV: -5, restingHR: 0, sleepHours: 'bad' }));
    render(<ArmDiagnosticsHub />);
    expect(empty()).not.toBeNull();
    expect(lines()).toBeNull();
    expect(readinessWearable()).toBeNull();
  });

  it('отзыв согласия скрывает значения носимого из DOM', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(
      WEARABLE_KEY,
      JSON.stringify({ morningHRV: 62, restingHR: 54, sleepHours: 7.5, date: localIsoDate(), source: 'apple_health' }),
    );
    render(<ArmDiagnosticsHub />);
    expect(lines()).not.toBeNull();
    expect(document.body.textContent).toContain('HRV 62 мс');

    fireEvent.click(document.querySelector('[data-arm="arm-consent-toggle"]')!);
    expect(localStorage.getItem(CONSENT_KEY)).toBe('0');
    expect(lines()).toBeNull();
    expect(consentNote()).not.toBeNull();
    expect(document.body.textContent).not.toContain('HRV 62 мс');
    expect(document.body.textContent).not.toContain('apple_health');
  });

  it('событие he-wearable-updated перечитывает карточку', async () => {
    localStorage.setItem(CONSENT_KEY, '1');
    render(<ArmDiagnosticsHub />);
    expect(empty()).not.toBeNull();

    localStorage.setItem(
      WEARABLE_KEY,
      JSON.stringify({ morningHRV: 70, restingHR: 50, sleepHours: 8, date: localIsoDate(), source: 'apple_health' }),
    );
    fireEvent(window, new Event(WEARABLE_UPDATED_EVENT));
    await waitFor(() => expect(lines()).not.toBeNull());
    expect(lines()!.textContent).toContain('HRV 70 мс');
    expect(lines()!.textContent).toContain('сон 8 ч');
  });

  it('visibilitychange → visible пересчитывает свежесть по новой дате; hidden не трогает', async () => {
    const today = realLocalIsoDate();
    const yesterday = shiftIsoDate(today, -1);
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(
      WEARABLE_KEY,
      JSON.stringify({ morningHRV: 62, sleepHours: 7.5, date: today, source: 'apple_health' }),
    );
    vi.mocked(localIsoDate).mockReturnValue(yesterday);
    render(<ArmDiagnosticsHub />);
    expect(lines()!.getAttribute('data-freshness')).toBe('stale');
    expect(readinessWearable()).toBeNull();

    vi.mocked(localIsoDate).mockReturnValue(today);
    const desc = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    let state: DocumentVisibilityState = 'hidden';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    try {
      fireEvent(document, new Event('visibilitychange'));
      expect(lines()!.getAttribute('data-freshness')).toBe('stale');

      state = 'visible';
      fireEvent(document, new Event('visibilitychange'));
      await waitFor(() => expect(lines()!.getAttribute('data-freshness')).toBe('fresh'));
      expect(lines()!.textContent).toContain('HRV 62 мс');
      expect(readinessWearable()).not.toBeNull();
    } finally {
      if (desc) Object.defineProperty(document, 'visibilityState', desc);
      else delete (document as unknown as { visibilityState?: DocumentVisibilityState }).visibilityState;
    }
  });

  it('размонтирование снимает слушатели he-wearable-updated, visibilitychange и focus', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const winRemove = vi.spyOn(window, 'removeEventListener');
    const docRemove = vi.spyOn(document, 'removeEventListener');
    try {
      const view = render(<ArmDiagnosticsHub />);
      view.unmount();
      const winEvents = winRemove.mock.calls.map((c) => c[0]);
      const docEvents = docRemove.mock.calls.map((c) => c[0]);
      expect(winEvents).toContain(WEARABLE_UPDATED_EVENT);
      expect(winEvents).toContain('focus');
      expect(docEvents).toContain('visibilitychange');
      expect(() => {
        window.dispatchEvent(new Event(WEARABLE_UPDATED_EVENT));
        window.dispatchEvent(new Event('focus'));
        document.dispatchEvent(new Event('visibilitychange'));
      }).not.toThrow();
    } finally {
      winRemove.mockRestore();
      docRemove.mockRestore();
    }
  });
});
