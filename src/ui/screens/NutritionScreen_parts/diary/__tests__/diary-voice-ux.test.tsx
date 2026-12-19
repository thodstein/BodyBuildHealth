/**
 * diary-voice-ux.test.tsx — гонки голосового ввода дневника:
 *  - повторный тап во время асинхронного старта не поднимает второй микрофон;
 *  - закрытие OCR-панели, пока мост запускает движок, останавливает опоздавшую сессию;
 *  - «Распознать» во время диктовки останавливает микрофон и разбирает
 *    нормализованный текст в очередь.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NutritionDiary } from '../../NutritionDiary';

const speechMock = vi.hoisted(() => ({
  startDictation: vi.fn(),
  openMicrophoneSettings: vi.fn(async () => true),
}));
vi.mock('../../../../../engines/note-speech', () => ({
  startDictation: speechMock.startDictation,
  openMicrophoneSettings: speechMock.openMicrophoneSettings,
}));

const TARGETS = { kcal: 2000, protein: 150, fats: 60, carbs: 220 };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  speechMock.startDictation.mockReset();
  speechMock.openMicrophoneSettings.mockClear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

const openOcrPanel = () => {
  sessionStorage.setItem('he:nut-diary-tab', 'add');
  render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);
  fireEvent.click(screen.getByLabelText('Текст'));
};

describe('диктовка дневника: гонки старта и остановки', () => {
  it('повторный тап во время старта не запускает второй микрофон; закрытие OCR гасит опоздавший старт', async () => {
    let resolveStart: ((s: any) => void) | null = null;
    const stop = vi.fn();
    speechMock.startDictation.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStart = resolve;
        }),
    );
    openOcrPanel();
    fireEvent.click(screen.getByLabelText('Начать голосовой ввод текста'));
    await waitFor(() => {
      expect(screen.getByLabelText('Запуск голосового ввода')).toBeTruthy();
    });
    const starting = screen.getByLabelText('Запуск голосового ввода') as HTMLButtonElement;
    expect(starting.disabled).toBe(true);
    expect(starting.textContent).toContain('Запускаю');
    fireEvent.click(starting);
    expect(speechMock.startDictation).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByLabelText('Закрыть OCR'));
    await act(async () => {
      resolveStart?.({ source: 'native', stop });
      await Promise.resolve();
      await Promise.resolve();
    });
    // Сессия пришла после закрытия панели — её обязаны погасить, микрофон не остаётся.
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('«Распознать» во время диктовки останавливает микрофон и разбирает нормализованный текст в очередь', async () => {
    const stop = vi.fn();
    let captured: any = null;
    speechMock.startDictation.mockImplementation(async (opts: any) => {
      captured = opts;
      return { source: 'native', stop };
    });
    openOcrPanel();
    fireEvent.click(screen.getByLabelText('Начать голосовой ввод текста'));
    await waitFor(() => {
      expect(screen.getByLabelText('Остановить голосовой ввод')).toBeTruthy();
    });
    await act(async () => {
      captured.onText('курица двести грамм', true);
    });
    expect((screen.getByLabelText('Текст для распознавания') as HTMLTextAreaElement).value).toBe('курица 200 г');

    fireEvent.click(screen.getByLabelText('Распознать'));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Начать голосовой ввод текста')).toBeTruthy();
    await waitFor(() => {
      const item = document.querySelector('.nd-queueitem') as HTMLElement | null;
      expect(item).toBeTruthy();
      expect((item?.textContent || '').toLowerCase()).toContain('курица');
      expect(item?.textContent || '').toContain('200');
    });
  });
});
