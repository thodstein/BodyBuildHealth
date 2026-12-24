/**
 * cardio-diary-quota.test.tsx — честность CardioDiary при quota-ошибке:
 * save/remove/undo не показывают успех, не меняют state и не теряют ввод.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { CardioDiary } from '../CardioDiary';
import { loadCardioLog, saveCardioLogEntry } from '../../../../../../engines/lms/cardio-diary.engine';
import { toastStore, type Toast } from '../../../../../../core/toast';
import type { DiaryGoals } from '../../../diary-helpers';

const LOG_KEY = 'he_cardio_sessions';
const noop = () => {};
const GOALS: DiaryGoals = { sleepHours: 0, weightKg: 0, systolicTarget: 0 };

let toasts: Toast[] = [];
let unsub: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  toasts = [];
  unsub = toastStore.subscribe((t) => toasts.push(t));
});

afterEach(() => {
  cleanup();
  unsub?.();
  unsub = null;
  vi.restoreAllMocks();
});

const failSetItem = (keyToFail: string) => {
  const orig = localStorage.setItem.bind(localStorage);
  return vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
    if (key === keyToFail) throw new DOMException('QuotaExceededError');
    orig(key, value);
  });
};

describe('CardioDiary — quota-честность', () => {
  it('save при quota: тост-ошибка вместо успеха, журнал и undo не меняются, ввод остаётся', async () => {
    render(<CardioDiary open onClose={noop} diaryKey="cardio" goals={GOALS} />);
    fireEvent.change(screen.getByLabelText('Минуты сессии'), { target: { value: '45' } });
    const spy = failSetItem(LOG_KEY);

    fireEvent.click(screen.getByRole('button', { name: /Записать сессию/ }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(toasts.some((t) => /Сессия записана/.test(t.message))).toBe(false);
    expect(loadCardioLog()).toHaveLength(0);
    expect((screen.getByLabelText('Минуты сессии') as HTMLInputElement).value).toBe('45');
    expect(screen.queryByRole('button', { name: /Отменить запись/ })).toBeNull();
    spy.mockRestore();
  });

  it('remove при quota: запись остаётся, undo не появляется', async () => {
    saveCardioLogEntry({ id: 'x2', date: '2026-08-17', type: 'zone2', durationMin: 30, completed: true });
    render(<CardioDiary open onClose={noop} diaryKey="cardio" goals={GOALS} />);
    const spy = failSetItem(LOG_KEY);

    fireEvent.click(screen.getByRole('button', { name: /Удалить 2026-08-17/ }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(loadCardioLog()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Отменить запись/ })).toBeNull();
    spy.mockRestore();
  });

  it('import при quota: превью остаётся, тост-ошибка вместо «Импортировано», журнал и undo не меняются', async () => {
    const { container } = render(<CardioDiary open onClose={noop} diaryKey="cardio" goals={GOALS} />);
    const csv =
      'date,duration,distance,hr,calories,type\n2024-08-20,30,5,145,300,Run\n2024-08-21,45,7.5,150,400,HIIT\n';
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    const file = new File([csv], 'workout.csv', { type: 'text/csv' });
    Object.defineProperty(file, 'text', { value: async () => csv });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
    const importBtn = await screen.findByRole('button', { name: /Импортировать:/ });
    const spy = failSetItem(LOG_KEY);

    fireEvent.click(importBtn);

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(toasts.some((t) => /Импортировано/.test(t.message))).toBe(false);
    expect(loadCardioLog()).toHaveLength(0);
    expect(screen.getByRole('button', { name: /Импортировать:/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Отменить запись/ })).toBeNull();
    spy.mockRestore();
  });

  it('undo при quota: журнал остаётся новым, кнопка отмены не пропадает', async () => {
    saveCardioLogEntry({ id: 'x7', date: '2026-08-17', type: 'zone2', durationMin: 30, completed: true });
    render(<CardioDiary open onClose={noop} diaryKey="cardio" goals={GOALS} />);
    fireEvent.click(screen.getByRole('button', { name: /Записать сессию/ }));
    expect(loadCardioLog()).toHaveLength(2);
    const spy = failSetItem(LOG_KEY);

    fireEvent.click(screen.getByRole('button', { name: /Отменить запись/ }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(loadCardioLog()).toHaveLength(2);
    expect(screen.getByRole('button', { name: /Отменить запись/ })).toBeTruthy();
    spy.mockRestore();
  });
});
