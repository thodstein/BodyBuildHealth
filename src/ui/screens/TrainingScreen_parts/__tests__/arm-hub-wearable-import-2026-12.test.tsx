/**
 * arm-hub-wearable-import-2026-12.test.tsx — wave 11:
 *  - импорт CSV/JSON носимого в карточке «⌚ Носимые (HRV/сон)» хаба ARM:
 *    textarea + кнопка только при явном согласии ARM (arm-wearable + health-telemetry-bridge);
 *  - без согласия — импорт не рендерится, значения носимого не попадают в DOM;
 *  - пустой ввод / невалидный текст / сбой записи → честные сообщения, без записи в storage;
 *  - валидный CSV → he_wearable_daily + история, карточка и готовность перечитываются;
 *  - отзыв согласия скрывает импорт и значения носимого.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { ArmDiagnosticsHub } from '../ArmDiagnosticsHub';
import { localIsoDate } from '../../../../core/local-date';

const CONSENT_KEY = 'he_arm_consent_v1';
const WEARABLE_KEY = 'he_wearable_daily';
const WEARABLE_HISTORY_KEY = 'he_wearable_history_v1';

const importText = (): HTMLTextAreaElement | null =>
  document.querySelector('[data-arm="wearable-import-text"]') as HTMLTextAreaElement | null;
const importBtn = (): HTMLButtonElement | null =>
  document.querySelector('[data-arm="wearable-import-btn"]') as HTMLButtonElement | null;
const importResult = (): HTMLElement | null =>
  document.querySelector('[data-arm="wearable-import-result"]') as HTMLElement | null;
const lines = (): HTMLElement | null => document.querySelector('[data-arm="wearable-lines"]') as HTMLElement | null;
const empty = (): HTMLElement | null => document.querySelector('[data-arm="wearable-empty"]') as HTMLElement | null;
const readinessWearable = (): HTMLElement | null =>
  document.querySelector('[data-arm="readiness-wearable"]') as HTMLElement | null;

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('ArmDiagnosticsHub: wave 11 — импорт носимого (CSV/JSON)', () => {
  it('без согласия: импорт не рендерится, значения носимого не утекают', () => {
    const today = localIsoDate();
    localStorage.setItem(
      WEARABLE_KEY,
      JSON.stringify({ morningHRV: 62, restingHR: 54, sleepHours: 7.5, date: today, source: 'apple_health' }),
    );
    render(<ArmDiagnosticsHub />);

    expect(importText()).toBeNull();
    expect(importBtn()).toBeNull();
    expect(document.querySelector('[data-arm="wearable-import"]')).toBeNull();
    expect(lines()).toBeNull();
    expect(readinessWearable()).toBeNull();
    expect(document.body.textContent).not.toContain('HRV 62');
    expect(document.body.textContent).not.toContain('пульс покоя 54');
    expect(document.body.textContent).not.toContain('7.5 ч');
    expect(document.body.textContent).not.toContain('apple_health');
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
    expect(localStorage.getItem(WEARABLE_KEY)).toContain('apple_health');
  });

  it('с согласием: пустой ввод → честная подсказка, storage не тронут', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    render(<ArmDiagnosticsHub />);

    const ta = importText();
    const btn = importBtn();
    expect(ta).not.toBeNull();
    expect(ta!.getAttribute('aria-label')).toBe('Импорт данных носимого (CSV или JSON)');
    expect(btn).not.toBeNull();
    expect(btn!.textContent).toContain('⌚ Импортировать носимые');

    fireEvent.click(btn!);
    expect(importResult()).not.toBeNull();
    expect(importResult()!.textContent).toContain('Вставьте CSV или JSON носимого (date,hrv,rhr,sleep,steps)');
    expect(localStorage.getItem(WEARABLE_KEY)).toBeNull();
    expect(localStorage.getItem(WEARABLE_HISTORY_KEY)).toBeNull();

    // пробелы/переносы строк — тоже пустой ввод
    fireEvent.change(ta!, { target: { value: '   \n  ' } });
    fireEvent.click(btn!);
    expect(importResult()!.textContent).toContain('Вставьте CSV или JSON носимого');
    expect(localStorage.getItem(WEARABLE_KEY)).toBeNull();
  });

  it('с согласием + валидный CSV: сохраняет he_wearable_daily, строки карточки и готовность обновляются', async () => {
    const today = localIsoDate();
    const csv = ['date,hrv,rhr,sleep,steps', `${today},62,54,7.5,8000`].join('\n');
    localStorage.setItem(CONSENT_KEY, '1');
    render(<ArmDiagnosticsHub />);
    expect(empty()).not.toBeNull();

    fireEvent.change(importText()!, { target: { value: csv } });
    fireEvent.click(importBtn()!);

    await waitFor(() => expect(lines()).not.toBeNull());
    const saved = JSON.parse(localStorage.getItem(WEARABLE_KEY)!);
    expect(saved.date).toBe(today);
    expect(saved.morningHRV).toBe(62);
    expect(saved.restingHR).toBe(54);
    expect(saved.sleepHours).toBe(7.5);
    expect(saved.source).toBe('garmin_import');

    const history = JSON.parse(localStorage.getItem(WEARABLE_HISTORY_KEY)!);
    expect(Array.isArray(history)).toBe(true);
    expect(history).toHaveLength(1);
    expect(history[0].date).toBe(today);
    expect(history[0].morningHRV).toBe(62);

    expect(importResult()).not.toBeNull();
    expect(importResult()!.textContent).toContain('Импортировано: дней 1');
    expect(importResult()!.textContent).toContain(`дата ${today}`);
    expect(importResult()!.textContent).toContain('источник garmin_import');
    expect(importText()!.value).toBe('');

    const l = lines()!;
    expect(l.getAttribute('data-freshness')).toBe('fresh');
    expect(l.textContent).toContain('HRV 62 мс');
    expect(l.textContent).toContain('пульс покоя 54');
    expect(l.textContent).toContain('сон 7.5 ч');
    expect(l.textContent).toContain(`дата ${today}`);
    expect(l.textContent).toContain('источник garmin_import');
    expect(readinessWearable()).not.toBeNull();
    expect(readinessWearable()!.textContent).toContain('сон 7.5 ч');
    expect(readinessWearable()!.textContent).toContain('HRV 62 мс');
    expect(empty()).toBeNull();
  });

  it('многодневный CSV: в историю пишутся ВСЕ дни (baseline), дневной снимок — последний, статус «дней 3»', async () => {
    const today = localIsoDate();
    const d1 = (() => {
      const d = new Date(`${today}T00:00:00`);
      d.setDate(d.getDate() - 2);
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${d.getFullYear()}-${m}-${day}`;
    })();
    const d2 = (() => {
      const d = new Date(`${today}T00:00:00`);
      d.setDate(d.getDate() - 1);
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${d.getFullYear()}-${m}-${day}`;
    })();
    const csv = [
      'date,hrv,rhr,sleep,steps',
      `${d1},55,56,6.5,7000`,
      `${d2},58,55,7.0,7500`,
      `${today},62,54,7.5,8000`,
    ].join('\n');
    localStorage.setItem(CONSENT_KEY, '1');
    render(<ArmDiagnosticsHub />);

    fireEvent.change(importText()!, { target: { value: csv } });
    fireEvent.click(importBtn()!);

    await waitFor(() => expect(lines()).not.toBeNull());
    const history = JSON.parse(localStorage.getItem(WEARABLE_HISTORY_KEY)!) as any[];
    expect(history.map((h) => h.date)).toEqual([d1, d2, today]);
    expect(history.map((h) => h.morningHRV)).toEqual([55, 58, 62]);
    const saved = JSON.parse(localStorage.getItem(WEARABLE_KEY)!);
    expect(saved.date).toBe(today);
    expect(saved.morningHRV).toBe(62);
    expect(importResult()).not.toBeNull();
    expect(importResult()!.textContent).toContain('Импортировано: дней 3');
    expect(importResult()!.textContent).toContain(`дата ${today}`);
  });

  it('невалидный текст → честная ошибка, he_wearable_daily не меняется', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const old = JSON.stringify({ morningHRV: 55, date: '2026-12-01', source: 'manual' });
    localStorage.setItem(WEARABLE_KEY, old);
    render(<ArmDiagnosticsHub />);

    fireEvent.change(importText()!, { target: { value: 'не csv' } });
    fireEvent.click(importBtn()!);

    expect(importResult()).not.toBeNull();
    expect(importResult()!.textContent).toMatch(/Не удалось распознать/);
    expect(localStorage.getItem(WEARABLE_KEY)).toBe(old);
    expect(localStorage.getItem(WEARABLE_HISTORY_KEY)).toBeNull();
    expect(lines()?.textContent).toContain('HRV 55 мс');
    expect(importText()!.value).toBe('не csv');
  });

  it('сбой записи в localStorage → честная ошибка сохранения, без краша', () => {
    const today = localIsoDate();
    const csv = ['date,hrv,rhr,sleep,steps', `${today},62,54,7.5,8000`].join('\n');
    localStorage.setItem(CONSENT_KEY, '1');
    render(<ArmDiagnosticsHub />);
    fireEvent.change(importText()!, { target: { value: csv } });

    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string) => {
      if (key === WEARABLE_KEY || key === WEARABLE_HISTORY_KEY) {
        throw new DOMException('quota', 'QuotaExceededError');
      }
    });
    try {
      fireEvent.click(importBtn()!);
      expect(importResult()).not.toBeNull();
      expect(importResult()!.textContent).toContain(
        'Не удалось сохранить данные носимого (хранилище недоступно/переполнено)',
      );
      expect(localStorage.getItem(WEARABLE_KEY)).toBeNull();
      expect(localStorage.getItem(WEARABLE_HISTORY_KEY)).toBeNull();
      expect(lines()).toBeNull();
      expect(empty()).not.toBeNull();
      expect(importText()!.value).toBe(csv);
    } finally {
      spy.mockRestore();
    }
  });

  it('частичный сбой (история записалась, дневной ключ — нет) → честная ошибка «часть дней могла остаться в истории»', () => {
    const today = localIsoDate();
    const csv = ['date,hrv,rhr,sleep,steps', `${today},62,54,7.5,8000`].join('\n');
    localStorage.setItem(CONSENT_KEY, '1');
    render(<ArmDiagnosticsHub />);
    fireEvent.change(importText()!, { target: { value: csv } });

    // Падает только запись дневного ключа; история (пишется раньше в bridge) — проходит.
    const realSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === WEARABLE_KEY) throw new DOMException('quota', 'QuotaExceededError');
      return realSetItem(key, value);
    });
    try {
      fireEvent.click(importBtn()!);
      expect(importResult()).not.toBeNull();
      expect(importResult()!.textContent).toContain(
        'Не удалось сохранить данные носимого (хранилище недоступно/переполнено)',
      );
      expect(importResult()!.textContent).toContain('часть дней могла остаться в истории');
      expect(localStorage.getItem(WEARABLE_KEY)).toBeNull();
      const hist = JSON.parse(localStorage.getItem(WEARABLE_HISTORY_KEY) || '[]') as any[];
      expect(hist.some((h) => h.date === today)).toBe(true);
      expect(importText()!.value).toBe(csv);
    } finally {
      spy.mockRestore();
    }
  });

  it('отзыв согласия скрывает импорт и значения носимого из DOM', () => {
    const today = localIsoDate();
    const csv = ['date,hrv,rhr,sleep,steps', `${today},62,54,7.5,8000`].join('\n');
    localStorage.setItem(CONSENT_KEY, '1');
    render(<ArmDiagnosticsHub />);
    fireEvent.change(importText()!, { target: { value: csv } });
    fireEvent.click(importBtn()!);
    expect(lines()).not.toBeNull();
    expect(importText()).not.toBeNull();
    expect(document.body.textContent).toContain('HRV 62 мс');

    fireEvent.click(document.querySelector('[data-arm="arm-consent-toggle"]')!);
    expect(localStorage.getItem(CONSENT_KEY)).toBe('0');
    expect(importText()).toBeNull();
    expect(importBtn()).toBeNull();
    expect(document.querySelector('[data-arm="wearable-import"]')).toBeNull();
    expect(importResult()).toBeNull();
    expect(lines()).toBeNull();
    expect(readinessWearable()).toBeNull();
    expect(document.body.textContent).not.toContain('HRV 62 мс');
    expect(document.body.textContent).not.toContain('сон 7.5 ч');
  });
});
