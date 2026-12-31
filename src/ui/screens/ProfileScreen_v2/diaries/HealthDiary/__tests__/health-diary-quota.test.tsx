/**
 * health-diary-quota.test.tsx — честность HealthDiary при quota-ошибке:
 * сохранение/редактирование/удаление/очистка/undo не меняют state и не показывают успех.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
vi.mock('../PainZone3D', () => ({
  PainZone3D: ({ zones }: { zones: Record<string, number> }) => <div data-testid="pz3d">{JSON.stringify(zones)}</div>,
}));

import { HealthDiary } from '../HealthDiary';
import { defaultGoals, todayIso } from '../../../diary-helpers';
import { resetUnifiedHealthDiary } from '../../../../../../engines/health-diary.engine';
import { toastStore, type Toast } from '../../../../../../core/toast';

const KEY = 'he_health_diary';
const noop = () => {};

const entry = (date: string) => ({
  id: `id_${date}`,
  date,
  pain: { zones: { shoulders: 5 }, totalScore: 5 },
  symptoms: [],
  neuro: null,
  acne: null,
  hemato: null,
  createdAt: '',
  updatedAt: '',
});

let toasts: Toast[] = [];
let unsub: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetUnifiedHealthDiary();
  vi.restoreAllMocks();
  window.confirm = vi.fn(() => true);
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

const renderDiary = () =>
  render(<HealthDiary open onClose={noop} diaryKey="health" goals={defaultGoals()} onDataChange={noop} />);

describe('HealthDiary — quota-честность', () => {
  it('saveNew при quota: модалка и ввод остаются, тост-ошибка, state/undo не меняются', async () => {
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: '+ Добавить' }));
    fireEvent.click(screen.getByRole('tab', { name: /Нейро/ }));
    fireEvent.click(screen.getByRole('button', { name: /Тревожность/ }));
    const spy = failSetItem(KEY);

    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(toasts.map((t) => t.message).join(' ')).toMatch(/Не удалось сохранить запись здоровья/);
    expect(screen.getByRole('dialog', { name: 'Запись здоровья' })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    spy.mockRestore();
  });

  it('saveEdit при quota: редактор остаётся открытым, storage не меняется', async () => {
    const today = todayIso();
    localStorage.setItem(KEY, JSON.stringify([entry(today)]));
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: 'Редактировать запись' }));
    fireEvent.change(screen.getByPlaceholderText('Триггеры, лечение, наблюдения'), { target: { value: 'новое' } });
    const before = localStorage.getItem(KEY);
    const spy = failSetItem(KEY);

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(screen.getByText(/Изменить запись здоровья/)).toBeTruthy();
    expect(localStorage.getItem(KEY)).toBe(before);
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    spy.mockRestore();
  });

  it('delete при quota: запись остаётся, тост-ошибка, undo не появляется', async () => {
    const today = todayIso();
    localStorage.setItem(KEY, JSON.stringify([entry(today)]));
    renderDiary();
    const spy = failSetItem(KEY);

    fireEvent.click(screen.getByRole('button', { name: /Удалить запись/ }));
    const dialog = await screen.findByRole('dialog', { name: /Удалить запись/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    spy.mockRestore();
  });

  it('clear и undo при quota: state/storage не меняются, тост-ошибка', async () => {
    const today = todayIso();
    localStorage.setItem(KEY, JSON.stringify([entry(today)]));
    renderDiary();
    const clearFail = failSetItem(KEY);
    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog = await screen.findByRole('dialog', { name: /Очистить единый дневник здоровья/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Очистить' }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    clearFail.mockRestore();

    // Успешная очистка, затем quota-сбой undo.
    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog2 = await screen.findByRole('dialog', { name: /Очистить единый дневник здоровья/ });
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Очистить' }));
    const undoBtn = await screen.findByRole('button', { name: /Отменить/ });
    expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(0);

    const undoFail = failSetItem(KEY);
    fireEvent.click(undoBtn);
    await waitFor(() => expect(toasts.filter((t) => t.type === 'error').length).toBeGreaterThanOrEqual(2));
    expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(0);
    // Undo остаётся доступным для повторной попытки.
    expect(screen.getByRole('button', { name: /Отменить/ })).toBeTruthy();
    undoFail.mockRestore();
  });
});
