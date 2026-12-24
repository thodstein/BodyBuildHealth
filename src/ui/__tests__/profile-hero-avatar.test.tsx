/**
 * profile-hero-avatar.test.tsx — фото профиля в hero (W4-B/F8).
 *
 * Проверяет: инициалы по умолчанию, сохранённое фото как img cover, лист
 * «Фото профиля» (закрытие по Закрыть/Escape/фону/Android Back, без нативных
 * контролов), загрузку валидного маленького фото, честные отказы (размер,
 * формат, тяжёлый исходник без canvas) с сохранением старого аватара,
 * удаление и игнор битых данных хранилища.
 */
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { ProfileHero } from '../screens/ProfileScreen_v2/ProfileHero';
import { ProfileAvatarButton } from '../screens/ProfileScreen_v2/ProfileAvatarButton';
import {
  AVATAR_MAX_DATA_URL_LENGTH,
  AVATAR_MAX_DIM,
  AVATAR_MAX_SOURCE_BYTES,
  AVATAR_STORAGE_KEY,
  PROFILE_AVATAR_EVENT,
  compressAvatarDataUrl,
  isValidAvatarDataUrl,
  prepareAvatarFile,
  readProfileAvatar,
  removeProfileAvatar,
  writeProfileAvatar,
} from '../screens/ProfileScreen_v2/profile-avatar';
import { _resetProfileModuleStateForTests } from '../../core/profile-manager';
import { runBackInterceptors } from '../../core/native-bridge';
import { toastStore, type Toast } from '../../core/toast';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const TINY_WEBP = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAEAcQERGIiP4HAA==';

const ORIGINAL_GET_CONTEXT = HTMLCanvasElement.prototype.getContext;
const ORIGINAL_TO_DATA_URL = HTMLCanvasElement.prototype.toDataURL;
const getContextMock = vi.fn(() => null as CanvasRenderingContext2D | null);

let toastUnsubs: Array<() => void> = [];
const trackToasts = (): Toast[] => {
  const toasts: Toast[] = [];
  toastUnsubs.push(toastStore.subscribe((t) => toasts.push(t)));
  return toasts;
};

const makeAvatarFile = (bytes = 12, name = 'avatar.png', type = 'image/png') =>
  new File([new Uint8Array(bytes).fill(7)], name, { type });

const renderHero = () => render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);

const openSheet = (container: HTMLElement): HTMLElement => {
  fireEvent.click(container.querySelector('[data-hero-avatar="btn"]') as HTMLElement);
  return document.body.querySelector('[data-hero-avatar="sheet"]') as HTMLElement;
};

beforeEach(() => {
  _resetProfileModuleStateForTests();
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  // jsdom без canvas-пакета: getContext не реализован — проверяем честный фолбэк.
  HTMLCanvasElement.prototype.getContext = getContextMock as unknown as typeof HTMLCanvasElement.prototype.getContext;
  getContextMock.mockReturnValue(null);
});

afterEach(() => {
  cleanup();
  for (const unsub of toastUnsubs) {
    try {
      unsub();
    } catch {
      /* ignore */
    }
  }
  toastUnsubs = [];
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  HTMLCanvasElement.prototype.getContext = ORIGINAL_GET_CONTEXT;
  HTMLCanvasElement.prototype.toDataURL = ORIGINAL_TO_DATA_URL;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  _resetProfileModuleStateForTests();
});

afterAll(() => {
  HTMLCanvasElement.prototype.getContext = ORIGINAL_GET_CONTEXT;
  HTMLCanvasElement.prototype.toDataURL = ORIGINAL_TO_DATA_URL;
});

describe('ProfileHero — фото профиля (F8)', () => {
  it('по умолчанию — инициалы в 44px кнопке, без img', () => {
    const { container } = renderHero();
    const btn = container.querySelector('[data-hero-avatar="btn"]') as HTMLElement;
    expect(btn).not.toBeNull();
    expect(btn.getAttribute('aria-label')).toBe('Аватар профиля');
    expect(btn.style.width).toBe('44px');
    expect(btn.style.height).toBe('44px');
    expect(btn.style.minHeight).toBe('44px');
    expect(btn.style.minWidth).toBe('44px');
    expect(btn.textContent).toBe('П');
    expect(container.querySelector('[data-hero-avatar="img"]')).toBeNull();
  });

  it('сохранённое фото рендерится как img cover; storage/событие синхронизируют hero', () => {
    localStorage.setItem(AVATAR_STORAGE_KEY, JSON.stringify({ dataUrl: TINY_PNG, updatedAt: 1700000000000 }));
    const { container } = renderHero();
    const img = container.querySelector('[data-hero-avatar="img"]') as HTMLImageElement | null;
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe(TINY_PNG);
    expect(img?.style.objectFit).toBe('cover');
    expect(container.querySelector('[data-hero-avatar="btn"]')?.textContent).toBe('');

    // Другая вкладка удалила фото → storage-событие возвращает инициалы.
    localStorage.removeItem(AVATAR_STORAGE_KEY);
    act(() => {
      window.dispatchEvent(new Event('storage'));
    });
    expect(container.querySelector('[data-hero-avatar="img"]')).toBeNull();
    expect(container.querySelector('[data-hero-avatar="btn"]')?.textContent).toBe('П');

    // Своё событие he-profile-avatar подхватывает новое фото.
    writeProfileAvatar(TINY_WEBP);
    act(() => {
      window.dispatchEvent(new CustomEvent(PROFILE_AVATAR_EVENT));
    });
    expect(container.querySelector('[data-hero-avatar="img"]')?.getAttribute('src')).toBe(TINY_WEBP);
  });

  it('лист: загрузка/закрытие/подсказка, без нативных select/checkbox; Закрыть и фон закрывают', () => {
    const { container } = renderHero();
    const sheet = openSheet(container);
    expect(sheet).not.toBeNull();
    expect(sheet.getAttribute('role')).toBe('dialog');
    expect(sheet.getAttribute('aria-modal')).toBe('true');
    expect(document.body.querySelector('[data-hero-avatar="upload"]')?.textContent).toContain('Загрузить фото');
    expect(document.body.querySelector('[data-hero-avatar="close"]')?.textContent).toContain('Закрыть');
    expect(document.body.querySelector('[data-hero-avatar="remove"]')).toBeNull();
    const input = document.body.querySelector('[data-hero-avatar="input"]') as HTMLInputElement;
    expect(input.getAttribute('type')).toBe('file');
    expect(input.getAttribute('accept')).toBe('image/*');
    expect(sheet.textContent).toContain('до 2 МБ');
    expect(sheet.textContent).toContain(`${AVATAR_MAX_DIM}×${AVATAR_MAX_DIM}`);
    expect(sheet.querySelector('select, input[type="checkbox"]')).toBeNull();
    for (const hook of ['upload', 'close']) {
      const btn = document.body.querySelector(`[data-hero-avatar="${hook}"]`) as HTMLElement;
      expect(parseInt(btn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    }

    fireEvent.click(document.body.querySelector('[data-hero-avatar="close"]') as HTMLElement);
    expect(document.body.querySelector('[data-hero-avatar="sheet"]')).toBeNull();

    // Клик внутри листа не закрывает, клик по фону — закрывает.
    openSheet(container);
    fireEvent.click(document.body.querySelector('[data-hero-avatar="sheet"]') as HTMLElement);
    expect(document.body.querySelector('[data-hero-avatar="sheet"]')).not.toBeNull();
    fireEvent.click(document.body.querySelector('[data-hero-avatar="overlay"]') as HTMLElement);
    expect(document.body.querySelector('[data-hero-avatar="sheet"]')).toBeNull();
  });

  it('Escape и Android Back закрывают лист', () => {
    const { container } = renderHero();
    openSheet(container);
    expect(document.body.querySelector('[data-hero-avatar="sheet"]')).not.toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.body.querySelector('[data-hero-avatar="sheet"]')).toBeNull();

    openSheet(container);
    let handled = false;
    act(() => {
      handled = runBackInterceptors();
    });
    expect(handled).toBe(true);
    expect(document.body.querySelector('[data-hero-avatar="sheet"]')).toBeNull();
    // После закрытия перехватчик снят.
    expect(runBackInterceptors()).toBe(false);
  });

  it('загрузка валидного маленького фото сохраняет dataUrl и обновляет img', async () => {
    const toasts = trackToasts();
    let eventCount = 0;
    const onAvatar = () => {
      eventCount += 1;
    };
    window.addEventListener(PROFILE_AVATAR_EVENT, onAvatar);
    try {
      const { container } = renderHero();
      openSheet(container);
      const input = document.body.querySelector('[data-hero-avatar="input"]') as HTMLInputElement;
      fireEvent.change(input, { target: { files: [makeAvatarFile(24, 'avatar.png', 'image/png')] } });

      await waitFor(() => expect(container.querySelector('[data-hero-avatar="img"]')).not.toBeNull(), {
        timeout: 3000,
      });
      const stored = JSON.parse(localStorage.getItem(AVATAR_STORAGE_KEY) as string) as {
        dataUrl: string;
        updatedAt: number;
      };
      expect(stored.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
      expect(isValidAvatarDataUrl(stored.dataUrl)).toBe(true);
      expect(typeof stored.updatedAt).toBe('number');
      expect(stored.updatedAt).toBeGreaterThan(0);
      const img = container.querySelector('[data-hero-avatar="img"]') as HTMLImageElement;
      expect(img.getAttribute('src')).toBe(stored.dataUrl);
      expect(container.querySelector('[data-hero-avatar="btn"]')?.textContent).toBe('');
      expect(document.body.querySelector('[data-hero-avatar="sheet"]')).toBeNull();
      expect(eventCount).toBeGreaterThanOrEqual(1);
      expect(toasts.some((t) => t.type === 'success' && t.message.includes('Фото профиля обновлено'))).toBe(true);
    } finally {
      window.removeEventListener(PROFILE_AVATAR_EVENT, onAvatar);
    }
  });

  it('слишком большой файл (>2 МБ) отклоняется с ошибкой, старый аватар остаётся', async () => {
    localStorage.setItem(AVATAR_STORAGE_KEY, JSON.stringify({ dataUrl: TINY_PNG, updatedAt: 1 }));
    const toasts = trackToasts();
    const { container } = renderHero();
    openSheet(container);
    const input = document.body.querySelector('[data-hero-avatar="input"]') as HTMLInputElement;
    const big = new File([new Uint8Array(AVATAR_MAX_SOURCE_BYTES + 1)], 'huge.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [big] } });

    await waitFor(() => expect(toasts.length).toBeGreaterThan(0), { timeout: 3000 });
    expect(toasts[toasts.length - 1].type).toBe('error');
    expect(toasts[toasts.length - 1].message).toContain('слишком большое');
    expect(document.body.querySelector('[data-hero-avatar="error"]')?.textContent).toContain('слишком большое');
    expect((container.querySelector('[data-hero-avatar="img"]') as HTMLImageElement).getAttribute('src')).toBe(
      TINY_PNG,
    );
    expect(readProfileAvatar()?.dataUrl).toBe(TINY_PNG);
    expect(document.body.querySelector('[data-hero-avatar="sheet"]')).not.toBeNull();
  });

  it('неподдерживаемый формат отклоняется, фото не меняется', async () => {
    const toasts = trackToasts();
    const { container } = renderHero();
    openSheet(container);
    const input = document.body.querySelector('[data-hero-avatar="input"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([1, 2, 3])], 'doc.pdf', { type: 'application/pdf' })] },
    });

    await waitFor(() => expect(toasts.length).toBeGreaterThan(0), { timeout: 3000 });
    expect(toasts[0].type).toBe('error');
    expect(toasts[0].message).toContain('Формат не поддерживается');
    expect(container.querySelector('[data-hero-avatar="img"]')).toBeNull();
    expect(localStorage.getItem(AVATAR_STORAGE_KEY)).toBeNull();
    expect(container.querySelector('[data-hero-avatar="btn"]')?.textContent).toBe('П');
  });

  it('без canvas тяжёлый исходник (>220 КБ dataUrl) отклоняется, а не режется молча', async () => {
    const toasts = trackToasts();
    const { container } = renderHero();
    openSheet(container);
    const input = document.body.querySelector('[data-hero-avatar="input"]') as HTMLInputElement;
    // 240 КБ байт → base64 ~320 КБ символов > лимита 300 000.
    const file = new File([new Uint8Array(240_000).fill(1)], 'big-but-ok.png', { type: 'image/png' });
    expect(file.size).toBeLessThan(AVATAR_MAX_SOURCE_BYTES);
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(toasts.length).toBeGreaterThan(0), { timeout: 3000 });
    expect(toasts[0].type).toBe('error');
    expect(toasts[0].message).toContain('слишком большое');
    expect(localStorage.getItem(AVATAR_STORAGE_KEY)).toBeNull();
    expect(container.querySelector('[data-hero-avatar="img"]')).toBeNull();
  });

  it('удаление фото очищает хранилище и возвращает инициалы', () => {
    localStorage.setItem(AVATAR_STORAGE_KEY, JSON.stringify({ dataUrl: TINY_PNG, updatedAt: 1 }));
    const toasts = trackToasts();
    let eventCount = 0;
    const onAvatar = () => {
      eventCount += 1;
    };
    window.addEventListener(PROFILE_AVATAR_EVENT, onAvatar);
    try {
      const { container } = renderHero();
      openSheet(container);
      const removeBtn = document.body.querySelector('[data-hero-avatar="remove"]') as HTMLElement;
      expect(removeBtn).not.toBeNull();
      expect(removeBtn.textContent).toContain('Удалить фото');
      expect(parseInt(removeBtn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
      fireEvent.click(removeBtn);

      expect(container.querySelector('[data-hero-avatar="img"]')).toBeNull();
      expect(container.querySelector('[data-hero-avatar="btn"]')?.textContent).toBe('П');
      expect(localStorage.getItem(AVATAR_STORAGE_KEY)).toBeNull();
      expect(readProfileAvatar()).toBeNull();
      expect(document.body.querySelector('[data-hero-avatar="sheet"]')).toBeNull();
      expect(eventCount).toBeGreaterThanOrEqual(1);
      expect(toasts.some((t) => t.type === 'success' && t.message.includes('удалено'))).toBe(true);
    } finally {
      window.removeEventListener(PROFILE_AVATAR_EVENT, onAvatar);
    }
  });

  it('битое валидное фото: img падает в инициалы, но «Удалить фото» доступно и очищает хранилище', () => {
    localStorage.setItem(AVATAR_STORAGE_KEY, JSON.stringify({ dataUrl: TINY_PNG, updatedAt: 1 }));
    const toasts = trackToasts();
    const { container } = renderHero();
    const img = container.querySelector('[data-hero-avatar="img"]') as HTMLImageElement;
    expect(img).not.toBeNull();
    fireEvent.error(img);

    expect(container.querySelector('[data-hero-avatar="img"]')).toBeNull();
    expect(container.querySelector('[data-hero-avatar="btn"]')?.textContent).toBe('П');

    openSheet(container);
    const removeBtn = document.body.querySelector('[data-hero-avatar="remove"]') as HTMLElement | null;
    expect(removeBtn).not.toBeNull();
    expect(removeBtn?.textContent).toContain('Удалить фото');
    expect(document.body.querySelector('[data-hero-avatar="sheet"] img')).toBeNull();
    fireEvent.click(removeBtn as HTMLElement);

    expect(localStorage.getItem(AVATAR_STORAGE_KEY)).toBeNull();
    expect(readProfileAvatar()).toBeNull();
    expect(document.body.querySelector('[data-hero-avatar="sheet"]')).toBeNull();
    expect(container.querySelector('[data-hero-avatar="btn"]')?.textContent).toBe('П');
    expect(toasts.some((t) => t.type === 'success' && t.message.includes('удалено'))).toBe(true);
  });

  it('лист: фокус на первом действии, Tab/Shift+Tab заперты, закрытие возвращает фокус на триггер', () => {
    const { container } = renderHero();
    const trigger = container.querySelector('[data-hero-avatar="btn"]') as HTMLElement;
    openSheet(container);
    const upload = document.body.querySelector('[data-hero-avatar="upload"]') as HTMLElement;
    const close = document.body.querySelector('[data-hero-avatar="close"]') as HTMLElement;
    expect(document.activeElement).toBe(upload);

    // С последнего элемента Tab уходит на первый, с первого Shift+Tab — на последний.
    close.focus();
    fireEvent.keyDown(close, { key: 'Tab' });
    expect(document.activeElement).toBe(upload);
    fireEvent.keyDown(upload, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(close);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.body.querySelector('[data-hero-avatar="sheet"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    openSheet(container);
    fireEvent.click(document.body.querySelector('[data-hero-avatar="close"]') as HTMLElement);
    expect(document.body.querySelector('[data-hero-avatar="sheet"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('busy блокирует Escape/фон/Back/Закрыть/повторный выбор, завершение закрывает лист один раз и возвращает фокус', async () => {
    const toasts = trackToasts();
    let resolveProcess!: (value: string) => void;
    const processFile = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveProcess = resolve;
        }),
    );
    const { container } = render(<ProfileAvatarButton initials="П" processFile={processFile} />);
    const trigger = container.querySelector('[data-hero-avatar="btn"]') as HTMLElement;
    fireEvent.click(trigger);

    const input = document.body.querySelector('[data-hero-avatar="input"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [makeAvatarFile(24, 'slow.png', 'image/png')] } });
    expect(processFile).toHaveBeenCalledTimes(1);
    const upload = document.body.querySelector('[data-hero-avatar="upload"]') as HTMLButtonElement;
    const close = document.body.querySelector('[data-hero-avatar="close"]') as HTMLButtonElement;
    expect(upload.disabled).toBe(true);
    expect(close.disabled).toBe(true);
    expect(upload.textContent).toContain('Обработка фото');

    // Повторный выбор файла во время обработки игнорируется.
    fireEvent.change(input, { target: { files: [makeAvatarFile(24, 'second.png', 'image/png')] } });
    expect(processFile).toHaveBeenCalledTimes(1);

    // Ни один способ закрытия не срабатывает, пока busy.
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.body.querySelector('[data-hero-avatar="sheet"]')).not.toBeNull();
    fireEvent.click(document.body.querySelector('[data-hero-avatar="overlay"]') as HTMLElement);
    expect(document.body.querySelector('[data-hero-avatar="sheet"]')).not.toBeNull();
    let handled = false;
    act(() => {
      handled = runBackInterceptors();
    });
    expect(handled).toBe(true);
    expect(document.body.querySelector('[data-hero-avatar="sheet"]')).not.toBeNull();
    fireEvent.click(close);
    expect(document.body.querySelector('[data-hero-avatar="sheet"]')).not.toBeNull();

    await act(async () => {
      resolveProcess(TINY_WEBP);
    });
    await waitFor(() => expect(document.body.querySelector('[data-hero-avatar="sheet"]')).toBeNull(), {
      timeout: 3000,
    });
    expect(container.querySelector('[data-hero-avatar="img"]')?.getAttribute('src')).toBe(TINY_WEBP);
    expect(document.activeElement).toBe(trigger);
    expect(processFile).toHaveBeenCalledTimes(1);
    expect(toasts.filter((t) => t.type === 'success' && t.message.includes('обновлено'))).toHaveLength(1);
    // Завершение async не открывает лист повторно.
    await act(async () => {
      await Promise.resolve();
    });
    expect(document.body.querySelector('[data-hero-avatar="sheet"]')).toBeNull();
    expect(runBackInterceptors()).toBe(false);
  });

  it('битые/чужие/слишком длинные данные в хранилище игнорируются', () => {
    const cases = [
      '{not json',
      'null',
      JSON.stringify([1, 2, 3]),
      JSON.stringify('data:image/png;base64,AAAA'),
      JSON.stringify({ dataUrl: 'javascript:alert(1)', updatedAt: 1 }),
      JSON.stringify({ dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=', updatedAt: 1 }),
      JSON.stringify({ dataUrl: 'data:image/png;base64,', updatedAt: 1 }),
      JSON.stringify({ dataUrl: 'data:image/png;base64,***', updatedAt: 1 }),
      JSON.stringify({ dataUrl: `data:image/png;base64,${'A'.repeat(AVATAR_MAX_DATA_URL_LENGTH)}`, updatedAt: 1 }),
    ];
    for (const raw of cases) {
      localStorage.setItem(AVATAR_STORAGE_KEY, raw);
      expect(readProfileAvatar()).toBeNull();
      const { container } = renderHero();
      expect(container.querySelector('[data-hero-avatar="img"]')).toBeNull();
      expect(container.querySelector('[data-hero-avatar="btn"]')?.textContent).toBe('П');
      cleanup();
    }
  });
});

describe('profile-avatar — хранилище и подготовка файла', () => {
  it('isValidAvatarDataUrl: png/jpeg/webp, лимит длины и только base64 data-url', () => {
    expect(isValidAvatarDataUrl(TINY_PNG)).toBe(true);
    expect(isValidAvatarDataUrl(TINY_WEBP)).toBe(true);
    expect(isValidAvatarDataUrl('data:image/jpeg;base64,/9j/4AAQ')).toBe(true);
    expect(isValidAvatarDataUrl('http://example.com/a.png')).toBe(false);
    expect(isValidAvatarDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isValidAvatarDataUrl('data:image/png;base64,')).toBe(false);
    expect(isValidAvatarDataUrl('data:image/png;base64,***')).toBe(false);
    expect(isValidAvatarDataUrl(null)).toBe(false);
    expect(isValidAvatarDataUrl(123)).toBe(false);
    const prefix = 'data:image/png;base64,';
    const atLimit = prefix + 'A'.repeat(AVATAR_MAX_DATA_URL_LENGTH - prefix.length);
    expect(atLimit.length).toBe(AVATAR_MAX_DATA_URL_LENGTH);
    expect(isValidAvatarDataUrl(atLimit)).toBe(true);
    expect(isValidAvatarDataUrl(atLimit + 'A')).toBe(false);
  });

  it('readProfileAvatar игнорирует битые записи и нормализует updatedAt', () => {
    expect(readProfileAvatar()).toBeNull();
    localStorage.setItem(AVATAR_STORAGE_KEY, '{bad');
    expect(readProfileAvatar()).toBeNull();
    localStorage.setItem(AVATAR_STORAGE_KEY, JSON.stringify({ dataUrl: 'data:image/svg+xml;base64,AAAA' }));
    expect(readProfileAvatar()).toBeNull();
    localStorage.setItem(AVATAR_STORAGE_KEY, JSON.stringify({ dataUrl: TINY_PNG }));
    expect(readProfileAvatar()).toEqual({ dataUrl: TINY_PNG, updatedAt: 0 });
    localStorage.setItem(AVATAR_STORAGE_KEY, JSON.stringify({ dataUrl: TINY_PNG, updatedAt: 42 }));
    expect(readProfileAvatar()).toEqual({ dataUrl: TINY_PNG, updatedAt: 42 });
  });

  it('writeProfileAvatar: roundtrip, отказ квоты и молчаливая потеря сохраняют старый аватар', () => {
    const rec = writeProfileAvatar(TINY_PNG);
    expect(rec.dataUrl).toBe(TINY_PNG);
    expect(rec.updatedAt).toBeGreaterThan(0);
    expect(readProfileAvatar()).toEqual(rec);

    // Квота: setItem бросает — старый аватар остаётся, ошибка честная.
    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => writeProfileAvatar(TINY_WEBP)).toThrow(/Не удалось сохранить фото/);
    setSpy.mockRestore();
    expect(readProfileAvatar()?.dataUrl).toBe(TINY_PNG);

    // Молчаливая потеря (setItem не сохраняет): read-back не совпал → ошибка, старый аватар цел.
    const prevRaw = localStorage.getItem(AVATAR_STORAGE_KEY);
    const noopSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {});
    expect(() => writeProfileAvatar(TINY_WEBP)).toThrow(/Не удалось сохранить фото/);
    noopSpy.mockRestore();
    expect(localStorage.getItem(AVATAR_STORAGE_KEY)).toBe(prevRaw);

    expect(() => writeProfileAvatar('data:text/html;base64,AAAA')).toThrow(/Фото не подходит/);
  });

  it('removeProfileAvatar: удаляет ключ, при сбое честно сообщает', () => {
    writeProfileAvatar(TINY_PNG);
    removeProfileAvatar();
    expect(localStorage.getItem(AVATAR_STORAGE_KEY)).toBeNull();

    writeProfileAvatar(TINY_PNG);
    const spy = vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {});
    expect(() => removeProfileAvatar()).toThrow(/Не удалось удалить фото/);
    spy.mockRestore();
    expect(readProfileAvatar()?.dataUrl).toBe(TINY_PNG);
  });

  it('prepareAvatarFile: сжатое фото приоритетнее исходника, без canvas — маленький исходник как есть', async () => {
    const file = makeAvatarFile(10);
    const readFile = async () => TINY_PNG;

    const compressed = await prepareAvatarFile(file, { readFile, compress: async () => TINY_WEBP });
    expect(compressed).toBe(TINY_WEBP);

    const source = await prepareAvatarFile(file, { readFile, compress: async () => null });
    expect(source).toBe(TINY_PNG);

    // image/jpg нормализуется в image/jpeg, чтобы пройти проверку хранилища.
    const jpg = await prepareAvatarFile(file, {
      readFile: async () => 'data:image/jpg;base64,AAAA',
      compress: async () => null,
    });
    expect(jpg).toBe('data:image/jpeg;base64,AAAA');
  });

  it('prepareAvatarFile: честные ошибки формата/размера/декодирования/лимита', async () => {
    const compress = vi.fn(async () => TINY_WEBP);

    await expect(
      prepareAvatarFile(new File([new Uint8Array([1])], 'a.gif', { type: 'image/gif' }), { compress }),
    ).rejects.toThrow(/Формат не поддерживается/);
    expect(compress).not.toHaveBeenCalled();

    await expect(
      prepareAvatarFile(new File([new Uint8Array(AVATAR_MAX_SOURCE_BYTES + 1)], 'big.png', { type: 'image/png' }), {
        compress,
      }),
    ).rejects.toThrow(/слишком большое: максимум 2 МБ/);
    expect(compress).not.toHaveBeenCalled();

    await expect(prepareAvatarFile(new File([], 'empty.png', { type: 'image/png' }), { compress })).rejects.toThrow(
      /пустой/,
    );

    const file = makeAvatarFile(10);
    await expect(
      prepareAvatarFile(file, {
        readFile: async () => TINY_PNG,
        compress: async () => {
          throw new Error('Не удалось прочитать изображение — выберите PNG, JPEG или WebP');
        },
      }),
    ).rejects.toThrow(/Не удалось прочитать изображение/);

    // Без canvas слишком длинный исходник не проходит.
    await expect(
      prepareAvatarFile(file, {
        readFile: async () => `data:image/png;base64,${'A'.repeat(AVATAR_MAX_DATA_URL_LENGTH)}`,
        compress: async () => null,
      }),
    ).rejects.toThrow(/слишком большое/);
  });

  it('compressAvatarDataUrl без canvas возвращает null (сжатие недоступно)', async () => {
    await expect(compressAvatarDataUrl(TINY_PNG)).resolves.toBeNull();
  });

  it('compressAvatarDataUrl: квадрат 256×256 по центру, WebP с фолбэком на JPEG', async () => {
    const drawCalls: unknown[][] = [];
    const ctx = {
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage: vi.fn((...args: unknown[]) => {
        drawCalls.push(args);
      }),
    };
    getContextMock.mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    const toDataUrlMock = vi.fn((type?: string): string =>
      type === 'image/webp' ? 'data:image/webp;base64,AAAA' : 'data:,',
    );
    HTMLCanvasElement.prototype.toDataURL = toDataUrlMock as unknown as typeof HTMLCanvasElement.prototype.toDataURL;

    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 1024;
      naturalHeight = 512;
      width = 1024;
      height = 512;
      set src(_value: string) {
        this.onload?.();
      }
    }
    vi.stubGlobal('Image', FakeImage);

    const out = await compressAvatarDataUrl(TINY_PNG);
    expect(out).toBe('data:image/webp;base64,AAAA');
    expect(toDataUrlMock).toHaveBeenCalledWith('image/webp', 0.85);
    expect(drawCalls).toHaveLength(1);
    const call = drawCalls[0];
    expect(call[0]).toBeInstanceOf(FakeImage);
    expect(call.slice(1)).toEqual([256, 0, 512, 512, 0, 0, 256, 256]);

    // WebP не поддержан → JPEG.
    toDataUrlMock.mockImplementation((type?: string) =>
      type === 'image/jpeg' ? 'data:image/jpeg;base64,AAAA' : 'data:,',
    );
    await expect(compressAvatarDataUrl(TINY_PNG)).resolves.toBe('data:image/jpeg;base64,AAAA');
  });

  it('compressAvatarDataUrl: webp вернул PNG → один запрос JPEG; при отказе JPEG PNG остаётся фолбэком', async () => {
    const ctx = {
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage: vi.fn(),
    };
    getContextMock.mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 512;
      naturalHeight = 512;
      width = 512;
      height = 512;
      set src(_value: string) {
        this.onload?.();
      }
    }
    vi.stubGlobal('Image', FakeImage);

    // Браузер не умеет кодировать WebP и вернул PNG — просим JPEG один раз.
    const toDataUrlMock = vi.fn((type?: string) =>
      type === 'image/jpeg' ? 'data:image/jpeg;base64,AAAA' : 'data:image/png;base64,BBBB',
    );
    HTMLCanvasElement.prototype.toDataURL = toDataUrlMock as unknown as typeof HTMLCanvasElement.prototype.toDataURL;
    await expect(compressAvatarDataUrl(TINY_PNG)).resolves.toBe('data:image/jpeg;base64,AAAA');
    expect(toDataUrlMock.mock.calls.map((call) => call[0])).toEqual(['image/webp', 'image/jpeg']);

    // JPEG тоже не получился — валидный PNG остаётся аварийным фолбэком, без повторов.
    const pngOnlyMock = vi.fn((type?: string) => (type === 'image/webp' ? 'data:image/png;base64,BBBB' : 'data:,'));
    HTMLCanvasElement.prototype.toDataURL = pngOnlyMock as unknown as typeof HTMLCanvasElement.prototype.toDataURL;
    await expect(compressAvatarDataUrl(TINY_PNG)).resolves.toBe('data:image/png;base64,BBBB');
    expect(pngOnlyMock.mock.calls.map((call) => call[0])).toEqual(['image/webp', 'image/jpeg']);
  });
});
