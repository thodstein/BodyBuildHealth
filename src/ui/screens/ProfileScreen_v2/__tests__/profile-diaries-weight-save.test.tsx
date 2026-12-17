/**
 * profile-diaries-weight-save.test.tsx — честное сохранение веса из вкладки «Дневники»:
 * состояние/undo/уведомление меняются только после успешной записи;
 * сбой сохранения и импорта не оставляет «оптимистичных» записей и не рапортует успех.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { ProfileDiariesTab } from '../ProfileDiariesTab';
import { memoryStore } from '../../../../engines/weight-photo-store';
import { toastStore, type Toast } from '../../../../core/toast';

let toasts: Toast[] = [];
let unsubToasts: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  memoryStore.clear();
  vi.restoreAllMocks();
  window.confirm = vi.fn(() => true);
  toasts = [];
  unsubToasts = toastStore.subscribe((t) => toasts.push(t));
});

afterEach(() => {
  cleanup();
  unsubToasts?.();
  unsubToasts = null;
  vi.restoreAllMocks();
});

const openQuickWeight = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Быстро добавить' }));
  const menu = screen.getByRole('group', { name: 'Быстрое добавление записи' });
  fireEvent.click(within(menu).getByRole('button', { name: 'Вес' }));
};

describe('ProfileDiariesTab — честное сохранение веса', () => {
  it('успех: запись сохраняется, появляется undo, отмена возвращает прежний лог', async () => {
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2020-01-01', weight: 80 }]));
    render(<ProfileDiariesTab />);
    openQuickWeight();
    expect(screen.getByRole('dialog', { name: 'Быстрый ввод веса' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => {
      const log = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
      expect(log).toHaveLength(2);
    });
    const status = await screen.findByRole('status');
    expect(status.textContent).toContain('Запись веса добавлена');
    fireEvent.click(within(status).getByRole('button', { name: /Отменить/ }));
    await waitFor(() => {
      const log = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
      expect(log).toHaveLength(1);
      expect(log[0].weight).toBe(80);
    });
  });

  it('сбой сохранения: прежнее состояние, нет undo, тост-предупреждение', async () => {
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2020-01-01', weight: 80 }]));
    const origSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_weight_log') throw new Error('QuotaExceededError');
      origSetItem(key, value);
    });
    render(<ProfileDiariesTab />);
    openQuickWeight();
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => expect(toasts.length).toBeGreaterThan(0));
    expect(toasts.map((t) => t.message).join(' ')).toMatch(/Не удалось сохранить вес/);
    expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')).toHaveLength(1);
    // Модалка остаётся открытой при сбое — ввод не теряется.
    expect(screen.getByRole('dialog', { name: 'Быстрый ввод веса' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
  });

  it('импорт: сбой сохранения веса не рапортует успех и не меняет лог', async () => {
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2020-01-01', weight: 80 }]));
    const origSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_weight_log') throw new Error('QuotaExceededError');
      origSetItem(key, value);
    });
    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    const input = document.querySelector('input[aria-label="Импорт файла"]') as HTMLInputElement;
    const payload = { diaries: { he_weight_log: [{ date: '2026-09-01', weight: 77 }] } };
    const file = new File([JSON.stringify(payload)], 'diaries.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);

    fireEvent.click(await screen.findByRole('button', { name: 'Импортировать' }));
    await waitFor(() => expect(toasts.length).toBeGreaterThan(0));
    const messages = toasts.map((t) => t.message);
    expect(messages.some((m) => /Не удалось сохранить вес/.test(m))).toBe(true);
    expect(messages.some((m) => /Дневники импортированы/.test(m))).toBe(false);
    expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')).toEqual([{ date: '2020-01-01', weight: 80 }]);
  });
});
