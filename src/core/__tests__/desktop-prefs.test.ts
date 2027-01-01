// @vitest-environment jsdom
/**
 * desktop-prefs.test.ts — настройки внешности Windows-версии: тема (dark/light/
 * amoled), плотность, стекло (on/off/auto), движение (full/reduced),
 * применение атрибутов на <html> и фолбэки по системным media-запросам.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyDesktopPrefs,
  applyDesktopUiScale,
  DEFAULT_DESKTOP_PREFS,
  DESKTOP_PREFS_KEYS,
  getDesktopPrefs,
  initDesktopPrefs,
  loadDesktopPrefs,
  prefersReducedMotion,
  prefersReducedTransparency,
  reloadDesktopPrefsFromStorage,
  resetDesktopPrefsForTests,
  resolveGlass,
  resolveMotion,
  resolveSystemTheme,
  saveDesktopPrefs,
  setDesktopPrefs,
  setDesktopThemeMode,
  setDesktopUiScale,
  subscribeDesktopPrefs,
  type DesktopPrefs,
} from '../desktop-prefs';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    storage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
    },
  };
}

function mockMatchMedia(matcher: (query: string) => boolean) {
  const listeners = new Set<() => void>();
  const mql = (query: string) => ({
    matches: matcher(query),
    media: query,
    addEventListener: (_type: string, cb: () => void) => {
      listeners.add(cb);
    },
    removeEventListener: (_type: string, cb: () => void) => {
      listeners.delete(cb);
    },
  });
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => mql(query)),
  );
  return { fire: () => listeners.forEach((cb) => cb()) };
}

beforeEach(() => {
  resetDesktopPrefsForTests();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-theme-mode');
  document.documentElement.removeAttribute('data-density');
  document.documentElement.removeAttribute('data-glass');
  document.documentElement.removeAttribute('data-motion');
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as unknown as { heDesktop?: unknown }).heDesktop;
  resetDesktopPrefsForTests();
});

describe('desktop-prefs — загрузка и сохранение', () => {
  it('1. дефолты при пустом хранилище', () => {
    expect(loadDesktopPrefs(memoryStorage().storage)).toEqual({
      theme: 'dark',
      themeMode: 'manual',
      uiScale: 100,
      density: 'comfortable',
      glass: 'on',
      motion: 'full',
      verticalTabs: false,
      amoledArt: false,
    });
    expect(DEFAULT_DESKTOP_PREFS).toEqual(loadDesktopPrefs(memoryStorage().storage));
  });

  it('2. читает тему из общего ключа he_app_theme и остальные настройки', () => {
    const { storage } = memoryStorage({
      he_app_theme: 'light',
      [DESKTOP_PREFS_KEYS.density]: 'compact',
      [DESKTOP_PREFS_KEYS.glass]: 'off',
      [DESKTOP_PREFS_KEYS.motion]: 'reduced',
      [DESKTOP_PREFS_KEYS.uiScale]: '125',
    });
    expect(loadDesktopPrefs(storage)).toEqual({
      theme: 'light',
      themeMode: 'manual',
      uiScale: 125,
      density: 'compact',
      glass: 'off',
      motion: 'reduced',
      verticalTabs: false,
      amoledArt: false,
    });
  });

  it('3. невалидные значения и падающее хранилище → безопасные дефолты', () => {
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadDesktopPrefs(throwing)).toEqual(DEFAULT_DESKTOP_PREFS);
    expect(
      loadDesktopPrefs(
        memoryStorage({
          he_app_theme: 'neon',
          [DESKTOP_PREFS_KEYS.density]: 'huge',
          [DESKTOP_PREFS_KEYS.glass]: 'maybe',
          [DESKTOP_PREFS_KEYS.motion]: 'slow',
        }).storage,
      ),
    ).toEqual(DEFAULT_DESKTOP_PREFS);
    expect(loadDesktopPrefs(null)).toEqual(DEFAULT_DESKTOP_PREFS);
  });

  it('4. amoled-тема поддерживается и сохраняется', () => {
    const { storage } = memoryStorage();
    const saved = saveDesktopPrefs({ theme: 'amoled' }, storage);
    expect(saved.theme).toBe('amoled');
    // Обратная совместимость: явная тема без themeMode — ручной режим.
    expect(saved.themeMode).toBe('manual');
    expect(storage.getItem(DESKTOP_PREFS_KEYS.theme)).toBe('amoled');
    expect(storage.getItem(DESKTOP_PREFS_KEYS.themeMode)).toBe('manual');
    expect(loadDesktopPrefs(storage).theme).toBe('amoled');
  });
});

describe('desktop-prefs — резолв и применение атрибутов', () => {
  it('5. resolveGlass: on/off/auto + reduced transparency', () => {
    const base: DesktopPrefs = { ...DEFAULT_DESKTOP_PREFS };
    expect(resolveGlass({ ...base, glass: 'on' }, true)).toBe('on');
    expect(resolveGlass({ ...base, glass: 'off' }, false)).toBe('off');
    expect(resolveGlass({ ...base, glass: 'auto' }, true)).toBe('off');
    expect(resolveGlass({ ...base, glass: 'auto' }, false)).toBe('on');
  });

  it('6. resolveMotion: full/reduced + системный reduced motion', () => {
    const base: DesktopPrefs = { ...DEFAULT_DESKTOP_PREFS };
    expect(resolveMotion({ ...base, motion: 'reduced' }, false)).toBe('reduced');
    expect(resolveMotion({ ...base, motion: 'full' }, true)).toBe('reduced');
    expect(resolveMotion({ ...base, motion: 'full' }, false)).toBe('full');
  });

  it('7. applyDesktopPrefs выставляет data-theme/data-theme-mode/density/glass/motion на root', () => {
    const root = document.createElement('html');
    applyDesktopPrefs(
      { theme: 'light', themeMode: 'manual', uiScale: 100, density: 'compact', glass: 'auto', motion: 'full' },
      root,
      { reducedMotion: false, reducedTransparency: true },
    );
    expect(root.getAttribute('data-theme')).toBe('light');
    expect(root.getAttribute('data-theme-mode')).toBe('manual');
    expect(root.getAttribute('data-density')).toBe('compact');
    expect(root.getAttribute('data-glass')).toBe('off');
    expect(root.getAttribute('data-motion')).toBe('full');
    applyDesktopPrefs(
      { theme: 'amoled', themeMode: 'system', uiScale: 125, density: 'comfortable', glass: 'on', motion: 'reduced' },
      root,
      { reducedMotion: false, reducedTransparency: false },
    );
    expect(root.getAttribute('data-theme')).toBe('amoled');
    expect(root.getAttribute('data-theme-mode')).toBe('system');
    expect(root.getAttribute('data-motion')).toBe('reduced');
  });

  it('8. prefersReducedMotion/prefersReducedTransparency читают matchMedia', () => {
    mockMatchMedia((q) => q.includes('reduced-motion'));
    expect(prefersReducedMotion()).toBe(true);
    expect(prefersReducedTransparency()).toBe(false);
    vi.unstubAllGlobals();
    mockMatchMedia((q) => q.includes('reduced-transparency'));
    expect(prefersReducedTransparency()).toBe(true);
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe('desktop-prefs — подписка, setDesktopPrefs, init', () => {
  it('9. setDesktopPrefs сохраняет, применяет на html и уведомляет подписчиков', () => {
    const cb = vi.fn();
    const off = subscribeDesktopPrefs(cb);
    const next = setDesktopPrefs({ density: 'compact' });
    expect(next.density).toBe('compact');
    expect(cb).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.density)).toBe('compact');
    expect(document.documentElement.getAttribute('data-density')).toBe('compact');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    setDesktopPrefs({ theme: 'light', glass: 'off', motion: 'reduced' });
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.getAttribute('data-glass')).toBe('off');
    expect(document.documentElement.getAttribute('data-motion')).toBe('reduced');
    off();
    setDesktopPrefs({ theme: 'dark' });
    expect(cb).toHaveBeenCalledTimes(2);
  });

  it('10. initDesktopPrefs применяет сохранённые настройки и подписывается на media-изменения', () => {
    mockMatchMedia(() => false);
    localStorage.setItem('he_app_theme', 'light');
    localStorage.setItem(DESKTOP_PREFS_KEYS.glass, 'auto');
    localStorage.setItem(DESKTOP_PREFS_KEYS.density, 'compact');
    const cleanup = initDesktopPrefs();
    expect(getDesktopPrefs()).toMatchObject({ theme: 'light', glass: 'auto', density: 'compact' });
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.getAttribute('data-glass')).toBe('on');
    expect(document.documentElement.getAttribute('data-density')).toBe('compact');
    cleanup();
  });

  it('11. reloadDesktopPrefsFromStorage подхватывает внешние изменения (например, из ProPanelSection)', () => {
    localStorage.setItem('he_app_theme', 'light');
    expect(reloadDesktopPrefsFromStorage().theme).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    localStorage.setItem('he_app_theme', 'dark');
    expect(reloadDesktopPrefsFromStorage().theme).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('12. внешняя смена темы (ProPanel) подхватывается и не откатывается при сохранении плотности', async () => {
    const cb = vi.fn();
    const off = subscribeDesktopPrefs(cb);
    const cleanup = initDesktopPrefs();
    try {
      document.documentElement.setAttribute('data-theme', 'light');
      await Promise.resolve();
      await Promise.resolve();
      expect(getDesktopPrefs().theme).toBe('light');
      setDesktopPrefs({ density: 'compact' });
      expect(getDesktopPrefs().theme).toBe('light');
      expect(localStorage.getItem('he_app_theme')).toBe('light');
      expect(localStorage.getItem(DESKTOP_PREFS_KEYS.density)).toBe('compact');
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
      expect(cb).toHaveBeenCalled();
    } finally {
      off();
      cleanup();
    }
  });
});

describe('desktop-prefs — системная тема и масштаб интерфейса', () => {
  it('13. системная тема: resolveSystemTheme и loadDesktopPrefs читают prefers-color-scheme', () => {
    mockMatchMedia((q) => q.includes('prefers-color-scheme: dark'));
    expect(resolveSystemTheme()).toBe('dark');
    const darkStore = memoryStorage({
      he_app_theme: 'light',
      [DESKTOP_PREFS_KEYS.themeMode]: 'system',
    }).storage;
    expect(loadDesktopPrefs(darkStore)).toMatchObject({ theme: 'dark', themeMode: 'system' });

    vi.unstubAllGlobals();
    mockMatchMedia((q) => !q.includes('prefers-color-scheme: dark'));
    expect(resolveSystemTheme()).toBe('light');
    const lightStore = memoryStorage({
      he_app_theme: 'amoled',
      [DESKTOP_PREFS_KEYS.themeMode]: 'system',
    }).storage;
    expect(loadDesktopPrefs(lightStore)).toMatchObject({ theme: 'light', themeMode: 'system' });

    vi.stubGlobal('matchMedia', undefined);
    expect(resolveSystemTheme()).toBe('dark');
  });

  it('14. init: смена prefers-color-scheme пересчитывает системную тему и пишет he_app_theme', () => {
    let dark = false;
    const media = mockMatchMedia((q) => (q.includes('prefers-color-scheme: dark') ? dark : false));
    localStorage.setItem(DESKTOP_PREFS_KEYS.themeMode, 'system');
    const cb = vi.fn();
    const off = subscribeDesktopPrefs(cb);
    const cleanup = initDesktopPrefs();
    try {
      expect(getDesktopPrefs()).toMatchObject({ theme: 'light', themeMode: 'system' });
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
      expect(document.documentElement.getAttribute('data-theme-mode')).toBe('system');
      expect(cb).toHaveBeenCalledTimes(0);

      dark = true;
      media.fire();
      expect(getDesktopPrefs().theme).toBe('dark');
      expect(localStorage.getItem('he_app_theme')).toBe('dark');
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
      expect(document.documentElement.getAttribute('data-theme-mode')).toBe('system');
      expect(cb).toHaveBeenCalledTimes(1);
    } finally {
      off();
      cleanup();
    }
  });

  it('15. ручной выбор темы переключает системный режим на manual; патч сохраняет поля', () => {
    mockMatchMedia((q) => q.includes('prefers-color-scheme: dark'));
    const { storage } = memoryStorage();
    expect(saveDesktopPrefs({ themeMode: 'system' }, storage)).toMatchObject({ theme: 'dark', themeMode: 'system' });
    expect(storage.getItem(DESKTOP_PREFS_KEYS.theme)).toBe('dark');
    expect(storage.getItem(DESKTOP_PREFS_KEYS.themeMode)).toBe('system');
    expect(saveDesktopPrefs({ density: 'compact' }, storage)).toMatchObject({
      theme: 'dark',
      themeMode: 'system',
      density: 'compact',
      uiScale: 100,
    });
    expect(saveDesktopPrefs({ theme: 'light' }, storage)).toMatchObject({ theme: 'light', themeMode: 'manual' });
    expect(storage.getItem(DESKTOP_PREFS_KEYS.themeMode)).toBe('manual');
    expect(storage.getItem(DESKTOP_PREFS_KEYS.theme)).toBe('light');
  });

  it('16. setDesktopThemeMode: system резолвит тему, ручной override в setDesktopPrefs переводит в manual', () => {
    mockMatchMedia((q) => q.includes('prefers-color-scheme: dark'));
    setDesktopThemeMode('system');
    expect(getDesktopPrefs()).toMatchObject({ theme: 'dark', themeMode: 'system' });
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.themeMode)).toBe('system');
    expect(localStorage.getItem('he_app_theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme-mode')).toBe('system');

    setDesktopPrefs({ theme: 'amoled' });
    expect(getDesktopPrefs()).toMatchObject({ theme: 'amoled', themeMode: 'manual' });
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.themeMode)).toBe('manual');
    expect(localStorage.getItem('he_app_theme')).toBe('amoled');
    expect(document.documentElement.getAttribute('data-theme')).toBe('amoled');
    expect(document.documentElement.getAttribute('data-theme-mode')).toBe('manual');
  });

  it('17. uiScale: допустимые 100/110/125/150/200, мусор → 100; патч сохраняет остальные поля', () => {
    const { storage } = memoryStorage();
    expect(saveDesktopPrefs({ uiScale: 125 }, storage)).toMatchObject({ uiScale: 125, themeMode: 'manual' });
    expect(storage.getItem(DESKTOP_PREFS_KEYS.uiScale)).toBe('125');
    expect(saveDesktopPrefs({ density: 'compact' }, storage)).toMatchObject({ uiScale: 125, density: 'compact' });
    expect(saveDesktopPrefs({ uiScale: 137 as unknown as 100 }, storage).uiScale).toBe(100);
    expect(storage.getItem(DESKTOP_PREFS_KEYS.uiScale)).toBe('100');
    for (const [raw, expected] of [
      ['', 100],
      ['99', 100],
      ['133', 100],
      ['abc', 100],
      ['110', 110],
      ['125', 125],
      ['150', 150],
      ['200', 200],
    ] as const) {
      expect(loadDesktopPrefs(memoryStorage({ [DESKTOP_PREFS_KEYS.uiScale]: raw }).storage).uiScale, raw).toBe(
        expected,
      );
    }
  });

  it('18. applyDesktopUiScale вызывает window.heDesktop.setUiZoom и безопасен без моста', () => {
    const setUiZoom = vi.fn(async (percent: number) => ({ ok: true, percent }));
    (window as unknown as { heDesktop?: unknown }).heDesktop = { isDesktop: true, setUiZoom };
    applyDesktopUiScale(125);
    expect(setUiZoom).toHaveBeenCalledWith(125);

    (window as unknown as { heDesktop?: unknown }).heDesktop = {
      isDesktop: true,
      setUiZoom: vi.fn(() => {
        throw new Error('ipc down');
      }),
    };
    expect(() => applyDesktopUiScale(110)).not.toThrow();

    delete (window as unknown as { heDesktop?: unknown }).heDesktop;
    expect(() => applyDesktopUiScale(150)).not.toThrow();
  });

  it('19. setDesktopUiScale сохраняет масштаб и применяет zoom; init применяет сохранённый', () => {
    const setUiZoom = vi.fn(async (percent: number) => ({ ok: true, percent }));
    (window as unknown as { heDesktop?: unknown }).heDesktop = { isDesktop: true, setUiZoom };
    const next = setDesktopUiScale(125);
    expect(next.uiScale).toBe(125);
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.uiScale)).toBe('125');
    expect(setUiZoom).toHaveBeenCalledWith(125);

    setDesktopUiScale(137 as unknown as 100);
    expect(getDesktopPrefs().uiScale).toBe(100);
    expect(setUiZoom).toHaveBeenLastCalledWith(100);

    setUiZoom.mockClear();
    localStorage.setItem(DESKTOP_PREFS_KEYS.uiScale, '150');
    mockMatchMedia(() => false);
    const cleanup = initDesktopPrefs();
    try {
      expect(getDesktopPrefs().uiScale).toBe(150);
      expect(setUiZoom).toHaveBeenCalledWith(150);
    } finally {
      cleanup();
    }
  });

  it('20. verticalTabs: сохранение/чтение (1/0) и атрибут data-tabs-layout на html', () => {
    localStorage.removeItem(DESKTOP_PREFS_KEYS.verticalTabs);
    expect(loadDesktopPrefs(localStorage).verticalTabs).toBe(false);
    const next = setDesktopPrefs({ verticalTabs: true });
    expect(next.verticalTabs).toBe(true);
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.verticalTabs)).toBe('1');
    expect(document.documentElement.getAttribute('data-tabs-layout')).toBe('vertical');
    expect(loadDesktopPrefs(localStorage).verticalTabs).toBe(true);
    setDesktopPrefs({ verticalTabs: false });
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.verticalTabs)).toBe('0');
    expect(document.documentElement.getAttribute('data-tabs-layout')).toBe('horizontal');
    // сохранение других настроек не сбрасывает verticalTabs
    setDesktopPrefs({ verticalTabs: true });
    setDesktopPrefs({ density: 'compact' });
    expect(getDesktopPrefs().verticalTabs).toBe(true);
    // невалидное значение в хранилище → false
    localStorage.setItem(DESKTOP_PREFS_KEYS.verticalTabs, 'yes');
    expect(loadDesktopPrefs(localStorage).verticalTabs).toBe(false);
    setDesktopPrefs({ verticalTabs: false });
  });

  it('21. amoledArt: opt-in «тонкий арт» в AMOLED (1/0) и атрибут data-amoled-art на html', () => {
    localStorage.removeItem(DESKTOP_PREFS_KEYS.amoledArt);
    expect(loadDesktopPrefs(localStorage).amoledArt).toBe(false);
    expect(DEFAULT_DESKTOP_PREFS.amoledArt).toBe(false);
    const next = setDesktopPrefs({ amoledArt: true });
    expect(next.amoledArt).toBe(true);
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.amoledArt)).toBe('1');
    expect(document.documentElement.getAttribute('data-amoled-art')).toBe('on');
    expect(loadDesktopPrefs(localStorage).amoledArt).toBe(true);
    setDesktopPrefs({ amoledArt: false });
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.amoledArt)).toBe('0');
    expect(document.documentElement.getAttribute('data-amoled-art')).toBe('off');
    // другие настройки не сбрасывают amoledArt
    setDesktopPrefs({ amoledArt: true });
    setDesktopPrefs({ density: 'compact' });
    expect(getDesktopPrefs().amoledArt).toBe(true);
    // невалидное значение в хранилище → false
    localStorage.setItem(DESKTOP_PREFS_KEYS.amoledArt, 'yes');
    expect(loadDesktopPrefs(localStorage).amoledArt).toBe(false);
    setDesktopPrefs({ amoledArt: false });
  });
});
