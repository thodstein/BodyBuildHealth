/**
 * cardio-diary-toast-scroll.test.tsx — кардио-дневник:
 * - тосты идут через toastStore;
 * - «Сегодня» скроллит контейнер .cardio-window, а не window.scrollTo.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { CardioDiary } from '../CardioDiary';
import { saveCardioLogEntry } from '../../../../../../engines/lms/cardio-diary.engine';
import { toastStore, type Toast } from '../../../../../../core/toast';
import type { DiaryGoals } from '../../../diary-helpers';

const GOALS: DiaryGoals = { sleepHours: 0, weightKg: 0, systolicTarget: 0 };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('CardioDiary — toastStore и скролл', () => {
  it('запись сессии публикует тост в toastStore', async () => {
    const toasts: string[] = [];
    const unsub = toastStore.subscribe((t) => toasts.push(t.message));
    render(<CardioDiary open onClose={() => {}} diaryKey="cardio" goals={GOALS} />);
    fireEvent.click(screen.getByRole('button', { name: /Записать сессию/ }));
    await waitFor(() => expect(toasts.some((m) => m.includes('Сессия записана'))).toBe(true));
    unsub();
  });

  it('типы тостов после удаления эмодзи-префиксов: запись/очистка — success, отмена — info, пустая очистка — error', async () => {
    const seen: Toast[] = [];
    const unsub = toastStore.subscribe((t) => seen.push(t));
    try {
      saveCardioLogEntry({ id: 't1', date: '2026-08-17', type: 'zone2', durationMin: 30, completed: true });
      render(<CardioDiary open onClose={() => {}} diaryKey="cardio" goals={GOALS} />);

      fireEvent.click(screen.getByRole('button', { name: /Записать сессию/ }));
      await waitFor(() =>
        expect(seen.some((t) => t.message.includes('Сессия записана') && t.type === 'success')).toBe(true),
      );

      // Сначала отмена записи (undo становится info, как в соседних дневниках).
      fireEvent.click(screen.getByRole('button', { name: /Отменить запись/ }));
      await waitFor(() =>
        expect(seen.some((t) => t.message.includes('Изменение отменено') && t.type === 'info')).toBe(true),
      );

      // Очистка дневника — success; повторная очистка пустого — error.
      fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
      fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Очистить' }));
      await waitFor(() =>
        expect(seen.some((t) => t.message.includes('Дневник очищен') && t.type === 'success')).toBe(true),
      );

      fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
      fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
      await waitFor(() =>
        expect(seen.some((t) => t.message.includes('Дневник уже пуст') && t.type === 'error')).toBe(true),
      );
    } finally {
      unsub();
    }
  });

  it('«Сегодня» скроллит .cardio-window, а не window.scrollTo', () => {
    const windowScroll = vi.fn();
    (window as unknown as { scrollTo: typeof windowScroll }).scrollTo = windowScroll;
    const { container } = render(<CardioDiary open onClose={() => {}} diaryKey="cardio" goals={GOALS} />);
    const root = container.querySelector('.cardio-window') as HTMLElement;
    expect(root).not.toBeNull();
    const rootScroll = vi.fn();
    (root as unknown as { scrollTo: typeof rootScroll }).scrollTo = rootScroll;
    fireEvent.click(screen.getByRole('button', { name: /Сегодня/ }));
    expect(rootScroll).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(windowScroll).not.toHaveBeenCalled();
  });
});
