/**
 * diary-voice-permission.test.tsx — отказ микрофона в голосовом вводе дневника:
 * специфичное сообщение движка не перетирается общим «Голос недоступен»,
 * в APK показывается кнопка «Настройки микрофона», в web её нет.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
  delete (window as any).Capacitor;
  localStorage.clear();
  sessionStorage.clear();
});

const openOcrPanel = () => {
  sessionStorage.setItem('he:nut-diary-tab', 'add');
  render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);
  fireEvent.click(screen.getByLabelText('Текст'));
};

describe('голосовой ввод дневника: отказ в разрешении микрофона', () => {
  it('APK: сообщение движка сохранено, кнопка «Настройки микрофона» открывает настройки', async () => {
    (window as any).Capacitor = { isNativePlatform: () => true };
    speechMock.startDictation.mockImplementationOnce(async (opts: any) => {
      opts.onErrorCode?.('permission-blocked');
      opts.onError(
        'Микрофон запрещён для приложения: Android больше не показывает окно разрешения. Нажмите «Настройки микрофона» ниже.',
      );
      return null;
    });
    openOcrPanel();
    fireEvent.click(screen.getByLabelText('Начать голосовой ввод текста'));
    await waitFor(() => {
      expect(screen.getByText(/Микрофон запрещён для приложения/)).toBeTruthy();
    });
    const err = document.querySelector('.nd-ocr-voiceerr') as HTMLElement;
    expect(err.textContent).toContain('Микрофон запрещён');
    expect(err.textContent).not.toContain('Голос недоступен на этом устройстве');

    const settingsBtn = screen.getByLabelText('Открыть настройки микрофона');
    expect(settingsBtn.textContent).toContain('Настройки микрофона');
    fireEvent.click(settingsBtn);
    expect(speechMock.openMicrophoneSettings).toHaveBeenCalledTimes(1);
  });

  it('web/браузер: специфичное сообщение сохранено, кнопки настроек нет', async () => {
    speechMock.startDictation.mockImplementationOnce(async (opts: any) => {
      opts.onErrorCode?.('no-permission');
      opts.onError('Микрофон запрещён. Разрешите доступ к микрофону для этого приложения и попробуйте снова.');
      return null;
    });
    openOcrPanel();
    fireEvent.click(screen.getByLabelText('Начать голосовой ввод текста'));
    await waitFor(() => {
      expect(screen.getByText(/Микрофон запрещён/)).toBeTruthy();
    });
    const err = document.querySelector('.nd-ocr-voiceerr') as HTMLElement;
    expect(err.textContent).not.toContain('Голос недоступен на этом устройстве');
    expect(screen.queryByLabelText('Открыть настройки микрофона')).toBeNull();
  });

  it('нет движка (null без onError): честное общее сообщение, без кнопки настроек', async () => {
    (window as any).Capacitor = { isNativePlatform: () => true };
    speechMock.startDictation.mockResolvedValueOnce(null);
    openOcrPanel();
    fireEvent.click(screen.getByLabelText('Начать голосовой ввод текста'));
    await waitFor(() => {
      expect(screen.getByText(/Голос недоступен на этом устройстве/)).toBeTruthy();
    });
    expect(screen.queryByLabelText('Открыть настройки микрофона')).toBeNull();
  });
});
