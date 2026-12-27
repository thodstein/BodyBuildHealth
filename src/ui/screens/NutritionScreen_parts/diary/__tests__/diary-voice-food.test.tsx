/**
 * diary-voice-food.test.tsx — топ-уровень «Еда голосом» в дневнике питания:
 *  • вход из «Дня» одним тапом: лист открывается и микрофон уже слушает;
 *  • входы в листе «Добавить»: кнопка в поиске и CTA «Сказать голосом»;
 *  • живая фраза → канонический продукт/граммы в очереди, приём пищи из
 *    фразы («в обед») переключает чипы, сохранение пишет источник `voice`;
 *  • непонятное блюдо — честный «Не нашёл» и ручной поиск, без выдуманных КБЖУ;
 *  • отказ микрофона: текст движка сохранён, в APK есть «Настройки микрофона»;
 *    нет движка — «Ввести текстом» открывает OCR-панель;
 *  • гонки: повторный тап во время запуска не поднимает второй микрофон,
 *    закрытие панели гасит опоздавшую сессию.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NutritionDiary } from '../../NutritionDiary';
import { readDiaryV2 } from '../../diary-storage-v2';
import { localIsoDate } from '../../../../../core/local-date';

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

const renderDay = () => render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);
const renderAdd = () => {
  sessionStorage.setItem('he:nut-diary-tab', 'add');
  return render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);
};

describe('Еда голосом: вход и живой разбор', () => {
  it('день → «Сказать, что съел голосом» открывает лист, сразу слушает, разбирает фразу и сохраняет источник voice', async () => {
    const stop = vi.fn();
    let captured: any = null;
    speechMock.startDictation.mockImplementation(async (opts: any) => {
      captured = opts;
      return { source: 'native', stop };
    });

    renderDay();
    // Карточка голоса видна в дне без захода в лист «Добавить»
    const cta = screen.getByLabelText('Сказать, что съел голосом');
    expect(cta.textContent).toContain('Еда голосом');
    fireEvent.click(cta);

    expect(document.querySelector('.nd-addsheet')).toBeTruthy();
    expect(document.querySelector('.nd-voice')).toBeTruthy();
    await waitFor(() => expect(speechMock.startDictation).toHaveBeenCalledTimes(1));
    expect(speechMock.startDictation.mock.calls[0][0].lang).toBe('ru-RU');
    await waitFor(() => expect(screen.getByLabelText('Остановить голосовой ввод еды')).toBeTruthy());

    // Промежуточная гипотеза — строка «Слышу: …», без позиций в очереди
    await act(async () => {
      captured.onText('курица двести', false);
    });
    expect(screen.getByText('Слышу: курица двести')).toBeTruthy();
    expect(document.querySelectorAll('.nd-queueitem').length).toBe(0);

    // Финал: числа/единицы/падеж → каноническая позиция в очереди
    await act(async () => {
      captured.onText('Курица двести грамм', true);
    });
    await waitFor(() => expect(document.querySelectorAll('.nd-queueitem').length).toBe(1));
    const queueText = document.querySelector('.nd-queueitem')?.textContent || '';
    expect(queueText).toContain('Куриная грудка');
    expect(queueText).toContain('200');
    expect(queueText).toContain('330 ккал');
    // История панели: сырая фраза и порция 330 ккал
    const entry = document.querySelector('[data-voice-entry="ok"]') as HTMLElement | null;
    expect(entry?.textContent).toContain('«Курица двести грамм»');
    expect(entry?.textContent).toContain('330 ккал');

    // Один тап «Добавить в дневник» из панели: микрофон гаснет, лист закрывается
    const saveBtn = screen.getByLabelText('Добавить распознанное в дневник');
    expect(saveBtn.textContent).toContain('1 поз.');
    fireEvent.click(saveBtn);
    expect(stop).toHaveBeenCalled();
    await waitFor(() => expect(document.querySelector('.nd-addsheet')).toBeNull());

    const diary = readDiaryV2() as any;
    const day = diary[localIsoDate()];
    const items = Object.values(day?.meals || {}).flat() as any[];
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      name: 'Куриная грудка (вареная)',
      qty: 200,
      kcal: 330,
      p: 62,
      f: 7.2,
      c: 0,
      source: 'voice',
    });
    expect(items[0].micros && Object.keys(items[0].micros).length).toBeGreaterThan(0);
  });

  it('лист «Добавить»: кнопка в поиске открывает панель; «в обед … и …» переключает приём и кладёт 2 позиции', async () => {
    const stop = vi.fn();
    let captured: any = null;
    speechMock.startDictation.mockImplementation(async (opts: any) => {
      captured = opts;
      return { source: 'web', stop };
    });

    renderAdd();
    // В листе есть и CTA «Сказать голосом», и микрофон в строке поиска
    expect(screen.getByLabelText('Сказать голосом')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Открыть голосовой ввод'));

    await waitFor(() => expect(screen.getByLabelText('Остановить голосовой ввод еды')).toBeTruthy());
    await act(async () => {
      captured.onText('добавь в обед курицу двести грамм и гречку сто грамм', true);
    });

    await waitFor(() => expect(document.querySelectorAll('.nd-queueitem').length).toBe(2));
    expect(screen.getByLabelText('Приём: Обед').getAttribute('aria-pressed')).toBe('true');
    const voice = document.querySelector('.nd-voice') as HTMLElement;
    expect(voice.textContent).toContain('→ Обед');
    expect(voice.textContent).toContain('Куриная грудка');
    expect(voice.textContent).toContain('Гречка');
    expect(voice.textContent).toContain('110 ккал');
    expect(voice.textContent).toContain('440 ккал');

    // Закрытие панели гасит микрофон, очередь остаётся
    fireEvent.click(screen.getByLabelText('Закрыть голосовой ввод'));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.nd-voice')).toBeNull();
    expect(document.querySelectorAll('.nd-queueitem').length).toBe(2);
  });

  it('непонятная фраза: «Не нашёл … в базе», без выдуманных КБЖУ; «Найти вручную» уводит в поиск', async () => {
    const stop = vi.fn();
    let captured: any = null;
    speechMock.startDictation.mockImplementation(async (opts: any) => {
      captured = opts;
      return { source: 'web', stop };
    });

    renderAdd();
    fireEvent.click(screen.getByLabelText('Сказать голосом'));
    await waitFor(() => expect(screen.getByLabelText('Остановить голосовой ввод еды')).toBeTruthy());
    await act(async () => {
      captured.onText('бутерброд с колбасой', true);
    });

    await waitFor(() => expect(screen.getByText(/Не нашёл «бутерброд с колбасой» в базе/)).toBeTruthy());
    expect(document.querySelectorAll('.nd-queueitem').length).toBe(0);
    expect(document.querySelector('[data-voice-entry="miss"]')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Найти в поиске: бутерброд с колбасой'));
    expect(stop).toHaveBeenCalled();
    await waitFor(() => expect(document.querySelector('.nd-voice')).toBeNull());
    expect((screen.getByLabelText('Поиск продуктов') as HTMLInputElement).value).toBe('бутерброд с колбасой');
  });

  it('открытие «Текст» закрывает голосовую панель (микрофон не остаётся жить)', async () => {
    const stop = vi.fn();
    speechMock.startDictation.mockImplementation(async () => ({ source: 'web', stop }));
    renderAdd();
    fireEvent.click(screen.getByLabelText('Сказать голосом'));
    await waitFor(() => expect(screen.getByLabelText('Остановить голосовой ввод еды')).toBeTruthy());

    fireEvent.click(screen.getByLabelText('Текст'));
    expect(document.querySelector('.nd-voice')).toBeNull();
    expect(document.querySelector('.nd-ocr')).toBeTruthy();
    expect(stop).toHaveBeenCalled();
  });
});

describe('Еда голосом: отказы микрофона и фолбэк', () => {
  it('APK: сообщение движка сохранено, «Настройки микрофона» открывают настройки', async () => {
    (window as any).Capacitor = { isNativePlatform: () => true };
    speechMock.startDictation.mockImplementationOnce(async (opts: any) => {
      opts.onErrorCode?.('permission-blocked');
      opts.onError(
        'Микрофон запрещён для приложения: Android больше не показывает окно разрешения. Нажмите «Настройки микрофона» ниже.',
      );
      return null;
    });
    renderAdd();
    fireEvent.click(screen.getByLabelText('Сказать голосом'));
    await waitFor(() => expect(screen.getByText(/Микрофон запрещён для приложения/)).toBeTruthy());
    const err = document.querySelector('.nd-voice-err') as HTMLElement;
    expect(err.textContent).toContain('Микрофон запрещён');
    expect(err.textContent).not.toContain('Голос недоступен на этом устройстве');

    const settingsBtn = screen.getByLabelText('Открыть настройки микрофона');
    expect(settingsBtn.textContent).toContain('Настройки микрофона');
    fireEvent.click(settingsBtn);
    expect(speechMock.openMicrophoneSettings).toHaveBeenCalledTimes(1);
  });

  it('web: сообщение сохранено, кнопки настроек нет; «Ввести текстом» открывает OCR-панель', async () => {
    speechMock.startDictation.mockImplementationOnce(async (opts: any) => {
      opts.onError('Микрофон запрещён. Разрешите доступ к микрофону для этого приложения и попробуйте снова.');
      return null;
    });
    renderAdd();
    fireEvent.click(screen.getByLabelText('Сказать голосом'));
    await waitFor(() => expect(screen.getByText(/Микрофон запрещён\. /)).toBeTruthy());
    expect(screen.queryByLabelText('Открыть настройки микрофона')).toBeNull();

    fireEvent.click(screen.getByLabelText('Ввести текстом вместо голоса'));
    await waitFor(() => expect(document.querySelector('.nd-voice')).toBeNull());
    expect(screen.getByLabelText('Текст для распознавания')).toBeTruthy();
  });

  it('нет движка (null): честное «Голос недоступен…» и переход на текст', async () => {
    speechMock.startDictation.mockResolvedValueOnce(null);
    renderAdd();
    fireEvent.click(screen.getByLabelText('Открыть голосовой ввод'));
    await waitFor(() => expect(screen.getByText(/Голос недоступен на этом устройстве/)).toBeTruthy());
    expect(screen.queryByLabelText('Открыть настройки микрофона')).toBeNull();
    fireEvent.click(screen.getByLabelText('Ввести текстом вместо голоса'));
    await waitFor(() => expect(screen.getByLabelText('Текст для распознавания')).toBeTruthy());
  });
});

describe('Еда голосом: гонки запуска и закрытия', () => {
  it('повторный тап во время запуска не поднимает второй микрофон; закрытие гасит опоздавшую сессию', async () => {
    let resolveStart: ((session: any) => void) | null = null;
    const stop = vi.fn();
    speechMock.startDictation.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStart = resolve;
        }),
    );
    renderAdd();
    fireEvent.click(screen.getByLabelText('Сказать голосом'));
    await waitFor(() => expect(screen.getByLabelText('Запуск голосового ввода еды')).toBeTruthy());
    const starting = screen.getByLabelText('Запуск голосового ввода еды') as HTMLButtonElement;
    expect(starting.disabled).toBe(true);
    expect(starting.textContent).toContain('⏳');
    fireEvent.click(starting);
    expect(speechMock.startDictation).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByLabelText('Закрыть голосовой ввод'));
    await act(async () => {
      resolveStart?.({ source: 'native', stop });
      await Promise.resolve();
      await Promise.resolve();
    });
    // Сессия пришла после закрытия панели — её обязаны погасить
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
