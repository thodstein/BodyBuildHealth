/**
 * desktop-prefs.ts — пользовательские настройки внешности Windows-версии:
 * тема (dark/light/amoled), плотность (comfortable/compact), стекло
 * (on/off/auto) и движение (full/reduced). Применяются атрибутами на <html>
 * (`data-theme`, `data-density`, `data-glass`, `data-motion`), которые читает
 * `styles-desktop-workspace.css`. Тема использует общий ключ `he_app_theme`.
 */

import { useSyncExternalStore } from 'react';

export type DesktopTheme = 'dark' | 'light' | 'amoled';
export type DesktopDensity = 'comfortable' | 'compact';
export type DesktopGlass = 'on' | 'off' | 'auto';
export type DesktopMotion = 'full' | 'reduced';

export interface DesktopPrefs {
  theme: DesktopTheme;
  density: DesktopDensity;
  glass: DesktopGlass;
  motion: DesktopMotion;
}

export const DESKTOP_PREFS_KEYS = {
  theme: 'he_app_theme',
  density: 'he_desktop_density_v1',
  glass: 'he_desktop_glass_v1',
  motion: 'he_desktop_motion_v1',
} as const;

export const DEFAULT_DESKTOP_PREFS: DesktopPrefs = {
  theme: 'dark',
  density: 'comfortable',
  glass: 'on',
  motion: 'full',
};

type PrefsStorage = Pick<Storage, 'getItem' | 'setItem'>;

const listeners = new Set<() => void>();
let snapshot: DesktopPrefs = { ...DEFAULT_DESKTOP_PREFS };
let initialized = false;

function safeStorage(storage?: PrefsStorage | null): PrefsStorage | null {
  if (storage) return storage;
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function normalizeTheme(value: unknown): DesktopTheme {
  return value === 'light' || value === 'amoled' ? value : 'dark';
}

function normalizeDensity(value: unknown): DesktopDensity {
  return value === 'compact' ? 'compact' : 'comfortable';
}

function normalizeGlass(value: unknown): DesktopGlass {
  return value === 'off' || value === 'auto' ? value : 'on';
}

function normalizeMotion(value: unknown): DesktopMotion {
  return value === 'reduced' ? 'reduced' : 'full';
}

export function loadDesktopPrefs(storage?: PrefsStorage | null): DesktopPrefs {
  const store = safeStorage(storage);
  const read = (key: string): string => {
    try {
      return store?.getItem(key) ?? '';
    } catch {
      return '';
    }
  };
  return {
    theme: normalizeTheme(read(DESKTOP_PREFS_KEYS.theme)),
    density: normalizeDensity(read(DESKTOP_PREFS_KEYS.density)),
    glass: normalizeGlass(read(DESKTOP_PREFS_KEYS.glass)),
    motion: normalizeMotion(read(DESKTOP_PREFS_KEYS.motion)),
  };
}

export function saveDesktopPrefs(patch: Partial<DesktopPrefs>, storage?: PrefsStorage | null): DesktopPrefs {
  const store = safeStorage(storage);
  // Остальные настройки берём из актуального хранилища, а не из snapshot:
  // тему мог поменять ProPanelSection напрямую (общий ключ he_app_theme), и
  // сохранение плотности/стекла не должно «откатывать» её к старой.
  const base = store ? loadDesktopPrefs(store) : snapshot;
  const next: DesktopPrefs = {
    theme: normalizeTheme(patch.theme ?? base.theme),
    density: normalizeDensity(patch.density ?? base.density),
    glass: normalizeGlass(patch.glass ?? base.glass),
    motion: normalizeMotion(patch.motion ?? base.motion),
  };
  if (store) {
    try {
      store.setItem(DESKTOP_PREFS_KEYS.theme, next.theme);
      store.setItem(DESKTOP_PREFS_KEYS.density, next.density);
      store.setItem(DESKTOP_PREFS_KEYS.glass, next.glass);
      store.setItem(DESKTOP_PREFS_KEYS.motion, next.motion);
    } catch {
      /* приватный режим/квота: настройки живут до перезапуска */
    }
  }
  return next;
}

function mediaMatch(query: string): boolean {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(query).matches === true;
  } catch {
    return false;
  }
}

export function prefersReducedTransparency(): boolean {
  return mediaMatch('(prefers-reduced-transparency: reduce)');
}

export function prefersReducedMotion(): boolean {
  return mediaMatch('(prefers-reduced-motion: reduce)');
}

export function resolveGlass(
  prefs: DesktopPrefs,
  reducedTransparency: boolean = prefersReducedTransparency(),
): 'on' | 'off' {
  if (prefs.glass === 'off') return 'off';
  if (prefs.glass === 'auto') return reducedTransparency ? 'off' : 'on';
  return 'on';
}

export function resolveMotion(
  prefs: DesktopPrefs,
  reducedSystem: boolean = prefersReducedMotion(),
): 'full' | 'reduced' {
  if (prefs.motion === 'reduced') return 'reduced';
  return reducedSystem ? 'reduced' : 'full';
}

export function applyDesktopPrefs(
  prefs: DesktopPrefs = snapshot,
  root?: HTMLElement | null,
  env?: { reducedMotion?: boolean; reducedTransparency?: boolean },
): void {
  try {
    const el = root || (typeof document !== 'undefined' ? document.documentElement : null);
    if (!el) return;
    el.setAttribute('data-theme', prefs.theme);
    el.setAttribute('data-density', prefs.density);
    el.setAttribute('data-glass', resolveGlass(prefs, env?.reducedTransparency ?? prefersReducedTransparency()));
    el.setAttribute('data-motion', resolveMotion(prefs, env?.reducedMotion ?? prefersReducedMotion()));
  } catch {
    /* применение настроек — необязательный слой */
  }
}

export function getDesktopPrefs(): DesktopPrefs {
  if (!initialized) {
    snapshot = loadDesktopPrefs();
    initialized = true;
  }
  return snapshot;
}

export function subscribeDesktopPrefs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emit(): void {
  for (const listener of Array.from(listeners)) {
    try {
      listener();
    } catch {
      /* ignore */
    }
  }
}

export function setDesktopPrefs(patch: Partial<DesktopPrefs>): DesktopPrefs {
  const base = getDesktopPrefs();
  snapshot = saveDesktopPrefs({ ...base, ...patch });
  applyDesktopPrefs(snapshot);
  emit();
  return snapshot;
}

export function useDesktopPrefs(): DesktopPrefs {
  return useSyncExternalStore(subscribeDesktopPrefs, getDesktopPrefs, getDesktopPrefs);
}

export function reloadDesktopPrefsFromStorage(): DesktopPrefs {
  snapshot = loadDesktopPrefs();
  initialized = true;
  applyDesktopPrefs(snapshot);
  emit();
  return snapshot;
}

/**
 * Инициализация настроек при старте desktop-версии: загружает prefs,
 * применяет атрибуты и следит за системными prefers-reduced-motion /
 * prefers-reduced-transparency.
 */
export function initDesktopPrefs(): () => void {
  snapshot = loadDesktopPrefs();
  initialized = true;
  applyDesktopPrefs(snapshot);
  const cleanups: Array<() => void> = [];
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const queries = ['(prefers-reduced-motion: reduce)', '(prefers-reduced-transparency: reduce)'];
      for (const query of queries) {
        const list = window.matchMedia(query);
        if (!list) continue;
        const onChange = () => applyDesktopPrefs(snapshot);
        if (typeof list.addEventListener === 'function') {
          list.addEventListener('change', onChange);
          cleanups.push(() => list.removeEventListener('change', onChange));
        } else if (typeof (list as MediaQueryList).addListener === 'function') {
          const legacy = list as MediaQueryList;
          legacy.addListener(onChange);
          cleanups.push(() => legacy.removeListener(onChange));
        }
      }
    }
  } catch {
    /* matchMedia недоступен — статичные настройки */
  }
  // Тема — общий ключ he_app_theme: её меняют и другие экраны (ProPanelSection,
  // командная палитра) напрямую. Следим за атрибутом data-theme и storage,
  // чтобы snapshot/панель настроек не показывали устаревшую тему.
  try {
    if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
      const observer = new MutationObserver(() => {
        const attr = document.documentElement.getAttribute('data-theme');
        const theme = normalizeTheme(attr);
        if (attr && theme !== snapshot.theme) {
          snapshot = { ...snapshot, theme };
          emit();
        }
      });
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      cleanups.push(() => observer.disconnect());
    }
  } catch {
    /* MutationObserver недоступен */
  }
  try {
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const onStorage = (event: StorageEvent) => {
        if (event.key === DESKTOP_PREFS_KEYS.theme) {
          snapshot = loadDesktopPrefs();
          applyDesktopPrefs(snapshot);
          emit();
        }
      };
      window.addEventListener('storage', onStorage);
      cleanups.push(() => window.removeEventListener('storage', onStorage));
    }
  } catch {
    /* storage-события недоступны */
  }
  return () => {
    for (const cleanup of cleanups) cleanup();
  };
}

export function resetDesktopPrefsForTests(): void {
  snapshot = { ...DEFAULT_DESKTOP_PREFS };
  initialized = false;
  listeners.clear();
}
