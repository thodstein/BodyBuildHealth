// @vitest-environment jsdom
/**
 * desktop-prefs.test.ts — настройки внешности Windows-версии: тема (dark/light/
 * amoled), плотность, стекло (on/off/auto), движение (full/reduced),
 * применение атрибутов на <html> и фолбэки по системным media-запросам.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyDesktopPrefs,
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
  saveDesktopPrefs,
  setDesktopPrefs,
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
  document.documentElement.removeAttribute('data-density');
  document.documentElement.removeAttribute('data-glass');
  document.documentElement.removeAttribute('data-motion');
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetDesktopPrefsForTests();
});

describe('desktop-prefs — загрузка и сохранение', () => {
  it('1. дефолты при пустом хранилище', () => {
    expect(loadDesktopPrefs(memoryStorage().storage)).toEqual({
      theme: 'dark',
      density: 'comfortable',
      glass: 'on',
      motion: 'full',
    });
    expect(DEFAULT_DESKTOP_PREFS).toEqual(loadDesktopPrefs(memoryStorage().storage));
  });

  it('2. читает тему из общего ключа he_app_theme и остальные настройки', () => {
    const { storage } = memoryStorage({
      he_app_theme: 'light',
      [DESKTOP_PREFS_KEYS.density]: 'compact',
      [DESKTOP_PREFS_KEYS.glass]: 'off',
      [DESKTOP_PREFS_KEYS.motion]: 'reduced',
    });
    expect(loadDesktopPrefs(storage)).toEqual({
      theme: 'light',
      density: 'compact',
      glass: 'off',
      motion: 'reduced',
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
    expect(saveDesktopPrefs({ theme: 'amoled' }, storage).theme).toBe('amoled');
    expect(storage.getItem(DESKTOP_PREFS_KEYS.theme)).toBe('amoled');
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

  it('7. applyDesktopPrefs выставляет data-theme/density/glass/motion на root', () => {
    const root = document.createElement('html');
    applyDesktopPrefs({ theme: 'light', density: 'compact', glass: 'auto', motion: 'full' }, root, {
      reducedMotion: false,
      reducedTransparency: true,
    });
    expect(root.getAttribute('data-theme')).toBe('light');
    expect(root.getAttribute('data-density')).toBe('compact');
    expect(root.getAttribute('data-glass')).toBe('off');
    expect(root.getAttribute('data-motion')).toBe('full');
    applyDesktopPrefs({ theme: 'amoled', density: 'comfortable', glass: 'on', motion: 'reduced' }, root, {
      reducedMotion: false,
      reducedTransparency: false,
    });
    expect(root.getAttribute('data-theme')).toBe('amoled');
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
