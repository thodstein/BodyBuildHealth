/**
 * bp-diary-quota.test.tsx — честность BPDiary при quota-ошибке localStorage:
 * save/delete/clear/undo не меняют state, не показывают успех и не теряют ввод.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { BPDiary } from '../BPDiary';
import { todayIso } from '../../../diary-helpers';
import { toastStore, type Toast } from '../../../../../../core/toast';

const GOALS = { sleepHours: 8, weightKg: 80, systolicTarget: 120 };
const noop = () => {};
const KEY = 'he_bp_diary';

let toasts: Toast[] = [];
let unsub: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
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

const seed = () => {
  localStorage.setItem(
    KEY,
    JSON.stringify([{ id: 'bp_1', date: todayIso(), timestamp: Date.now(), systolic: 120, diastolic: 80, hr: 70 }]),
  );
};

const renderDiary = () => render(<BPDiary open onClose={noop} diaryKey="bp" goals={GOALS} onDataChange={noop} />);

describe('BPDiary — quota-честность', () => {
  it('save при quota: форма и ввод остаются, тост-ошибка, state/undo не меняются', async () => {
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: '+ Добавить' }));
    const dialog = screen.getByRole('dialog', { name: 'Добавить запись АД' });
    const systolic = within(dialog).getByLabelText('Систола');
    fireEvent.change(systolic, { target: { value: '135' } });
    const spy = failSetItem(KEY);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Добавить' }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(toasts.map((t) => t.message).join(' ')).toMatch(/Не удалось сохранить запись АД/);
    expect(screen.getByRole('dialog', { name: 'Добавить запись АД' })).toBeTruthy();
    expect((within(dialog).getByLabelText('Систола') as HTMLInputElement).value).toBe('135');
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    spy.mockRestore();
  });

  it('delete при quota: запись остаётся, тост-ошибка, undo не появляется', async () => {
    seed();
    renderDiary();
    await waitFor(() => expect(screen.getAllByText(/120\/80/).length).toBeGreaterThan(0));
    const spy = failSetItem(KEY);

    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    const dialog = await screen.findByRole('dialog', { name: /Удалить запись/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(1);
    expect(screen.getAllByText(/120\/80/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    spy.mockRestore();
  });

  it('clear при quota: дневник и скрытия алертов не трогаются, undo нет', async () => {
    seed();
    localStorage.setItem('he_bp_alerts_dismissed', JSON.stringify(['missed-2026-01-01']));
    renderDiary();
    await waitFor(() => expect(screen.getAllByText(/120\/80/).length).toBeGreaterThan(0));
    const spy = failSetItem(KEY);

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog = await screen.findByRole('dialog', { name: /Очистить дневник давления/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Очистить' }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(1);
    expect(localStorage.getItem('he_bp_alerts_dismissed')).toBe(JSON.stringify(['missed-2026-01-01']));
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    spy.mockRestore();
  });

  it('undo при quota: состояние остаётся очищенным, тост-ошибка, undo не воскресает', async () => {
    seed();
    renderDiary();
    await waitFor(() => expect(screen.getAllByText(/120\/80/).length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog = await screen.findByRole('dialog', { name: /Очистить дневник давления/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Очистить' }));
    const undoBtn = await screen.findByRole('button', { name: /Отменить/ });
    expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(0);

    const spy = failSetItem(KEY);
    fireEvent.click(undoBtn);

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(0);
    expect(screen.queryByText(/120\/80/)).toBeNull();
    // Undo не сбрасывается при ошибке записи — можно повторить попытку.
    expect(screen.getByRole('button', { name: /Отменить/ })).toBeTruthy();
    spy.mockRestore();
  });
});
