/**
 * cardio-diary-toast-scroll.test.tsx — кардио-дневник:
 * - тосты идут через toastStore;
 * - «Сегодня» скроллит контейнер .cardio-window, а не window.scrollTo.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { CardioDiary } from '../CardioDiary';
import { toastStore } from '../../../../../../core/toast';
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
