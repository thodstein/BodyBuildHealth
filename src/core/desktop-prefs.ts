/**
 * desktop-prefs.ts — пользовательские настройки внешности Windows-версии:
 * тема (dark/light/amoled, режим manual/system), масштаб интерфейса
 * (100/110/125/150), плотность (comfortable/compact), стекло (on/off/auto)
 * и движение (full/reduced). Применяются атрибутами на <html>
 * (`data-theme`, `data-theme-mode`, `data-density`, `data-glass`, `data-motion`),
 * которые читает `styles-desktop-workspace.css`. Тема использует общий ключ
 * `he_app_theme`; масштаб применяется к окну через `window.heDesktop.setUiZoom`.
 */

import { useSyncExternalStore } from 'react';

export type DesktopTheme = 'dark' | 'light' | 'amoled';
export type DesktopThemeMode = 'manual' | 'system';
export type DesktopUiScale = 100 | 110 | 125 | 150 | 200;
export type DesktopDensity = 'comfortable' | 'compact';
export type DesktopGlass = 'on' | 'off' | 'auto';
export type DesktopMotion = 'full' | 'reduced';

export interface DesktopPrefs {
  theme: DesktopTheme;
  themeMode: DesktopThemeMode;
  uiScale: DesktopUiScale;
  density: DesktopDensity;
  glass: DesktopGlass;
  motion: DesktopMotion;
  /** Вертикальная лента вкладок слева (opt-in, W5-23). */
  verticalTabs: boolean;
  /** «Тонкий арт» в AMOLED: тонкие линии фонового арта на чистом чёрном (opt-in, W5-14/L30). */
  amoledArt: boolean;
}

export const DESKTOP_PREFS_KEYS = {
  theme: 'he_app_theme',
  themeMode: 'he_desktop_theme_mode_v1',
  uiScale: 'he_desktop_ui_scale_v1',
  density: 'he_desktop_density_v1',
  glass: 'he_desktop_glass_v1',
  motion: 'he_desktop_motion_v1',
  verticalTabs: 'he_desktop_vertical_tabs_v1',
  amoledArt: 'he_desktop_amoled_art_v1',
} as const;

export const DEFAULT_DESKTOP_PREFS: DesktopPrefs = {
  theme: 'dark',
  themeMode: 'manual',
  uiScale: 100,
  density: 'comfortable',
  glass: 'on',
  motion: 'full',
  verticalTabs: false,
  amoledArt: false,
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

function normalizeThemeMode(value: unknown): DesktopThemeMode {
  return value === 'system' ? 'system' : 'manual';
}

function normalizeUiScale(value: unknown): DesktopUiScale {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  return n === 110 || n === 125 || n === 150 || n === 200 ? n : 100;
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

function normalizeVerticalTabs(value: unknown): boolean {
  return value === '1' || value === 'true' || value === true;
}

function normalizeAmoledArt(value: unknown): boolean {
  return value === '1' || value === 'true' || value === true;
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
  const themeMode = normalizeThemeMode(read(DESKTOP_PREFS_KEYS.themeMode));
  const theme: DesktopTheme =
    themeMode === 'system' ? resolveSystemTheme() : normalizeTheme(read(DESKTOP_PREFS_KEYS.theme));
  return {
    theme,
    themeMode,
    uiScale: normalizeUiScale(read(DESKTOP_PREFS_KEYS.uiScale)),
    density: normalizeDensity(read(DESKTOP_PREFS_KEYS.density)),
    glass: normalizeGlass(read(DESKTOP_PREFS_KEYS.glass)),
    motion: normalizeMotion(read(DESKTOP_PREFS_KEYS.motion)),
    verticalTabs: normalizeVerticalTabs(read(DESKTOP_PREFS_KEYS.verticalTabs)),
    amoledArt: normalizeAmoledArt(read(DESKTOP_PREFS_KEYS.amoledArt)),
  };
}

export function saveDesktopPrefs(patch: Partial<DesktopPrefs>, storage?: PrefsStorage | null): DesktopPrefs {
  const store = safeStorage(storage);
  // Остальные настройки берём из актуального хранилища, а не из snapshot:
  // тему мог поменять ProPanelSection напрямую (общий ключ he_app_theme), и
  // сохранение плотности/стекла не должно «откатывать» её к старой.
  const base = store ? loadDesktopPrefs(store) : snapshot;
  let themeMode: DesktopThemeMode =
    patch.themeMode === undefined ? base.themeMode : normalizeThemeMode(patch.themeMode);
  let theme: DesktopTheme;
  if (patch.themeMode === 'system') {
    // Системный режим сам определяет тему по схеме ОС.
    themeMode = 'system';
    theme = resolveSystemTheme();
  } else if (patch.theme !== undefined) {
    // Явный выбор темы — ручной режим (обратная совместимость saveDesktopPrefs({theme})).
    themeMode = 'manual';
    theme = normalizeTheme(patch.theme);
  } else if (themeMode === 'system') {
    theme = resolveSystemTheme();
  } else {
    theme = normalizeTheme(patch.theme ?? base.theme);
  }
  const next: DesktopPrefs = {
    theme,
    themeMode,
    uiScale: normalizeUiScale(patch.uiScale ?? base.uiScale),
    density: normalizeDensity(patch.density ?? base.density),
    glass: normalizeGlass(patch.glass ?? base.glass),
    motion: normalizeMotion(patch.motion ?? base.motion),
    verticalTabs:
      patch.verticalTabs === undefined ? normalizeVerticalTabs(base.verticalTabs) : patch.verticalTabs === true,
    amoledArt: patch.amoledArt === undefined ? normalizeAmoledArt(base.amoledArt) : patch.amoledArt === true,
  };
  if (store) {
    try {
      // he_app_theme — общий ключ с ProPanelSection: храним уже разрешённую тему.
      store.setItem(DESKTOP_PREFS_KEYS.theme, next.theme);
      store.setItem(DESKTOP_PREFS_KEYS.themeMode, next.themeMode);
      store.setItem(DESKTOP_PREFS_KEYS.uiScale, String(next.uiScale));
      store.setItem(DESKTOP_PREFS_KEYS.density, next.density);
      store.setItem(DESKTOP_PREFS_KEYS.glass, next.glass);
      store.setItem(DESKTOP_PREFS_KEYS.motion, next.motion);
      store.setItem(DESKTOP_PREFS_KEYS.verticalTabs, next.verticalTabs ? '1' : '0');
      store.setItem(DESKTOP_PREFS_KEYS.amoledArt, next.amoledArt ? '1' : '0');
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

/** Схема ОС: без matchMedia (jsdom/SSR) считаем тёмной — дефолт приложения. */
export function resolveSystemTheme(): 'dark' | 'light' {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches === true ? 'dark' : 'light';
  } catch {
    return 'dark';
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
    el.setAttribute('data-theme-mode', normalizeThemeMode(prefs.themeMode));
    el.setAttribute('data-density', prefs.density);
    el.setAttribute('data-glass', resolveGlass(prefs, env?.reducedTransparency ?? prefersReducedTransparency()));
    el.setAttribute('data-motion', resolveMotion(prefs, env?.reducedMotion ?? prefersReducedMotion()));
    el.setAttribute('data-tabs-layout', normalizeVerticalTabs(prefs.verticalTabs) ? 'vertical' : 'horizontal');
    el.setAttribute('data-amoled-art', normalizeAmoledArt(prefs.amoledArt) ? 'on' : 'off');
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
  const merged: Partial<DesktopPrefs> = { ...base, ...patch };
  // Явный выбор конкретной темы — ручной режим: не тащим themeMode:'system'
  // из базового снимка, иначе saveDesktopPrefs оставит системную тему.
  if (patch.theme !== undefined && patch.themeMode === undefined) delete merged.themeMode;
  snapshot = saveDesktopPrefs(merged);
  applyDesktopPrefs(snapshot);
  emit();
  return snapshot;
}

/** Явный выбор режима темы: 'system' пересчитывает тему по схеме ОС. */
export function setDesktopThemeMode(mode: DesktopThemeMode): DesktopPrefs {
  return setDesktopPrefs({ themeMode: mode === 'system' ? 'system' : 'manual' });
}

/** Масштаб интерфейса: сохраняется в prefs и применяется к окну Electron. */
export function setDesktopUiScale(scale: DesktopUiScale): DesktopPrefs {
  const next = setDesktopPrefs({ uiScale: normalizeUiScale(scale) });
  applyDesktopUiScale(next.uiScale);
  return next;
}

/** Применить масштаб к окну Electron; на web/APK и без моста — безопасный no-op. */
export function applyDesktopUiScale(scale: DesktopUiScale): void {
  try {
    if (typeof window === 'undefined') return;
    const api = window.heDesktop;
    if (!api || typeof api.setUiZoom !== 'function') return;
    const result = api.setUiZoom(normalizeUiScale(scale)) as unknown;
    if (result && typeof (result as Promise<unknown>).catch === 'function') {
      (result as Promise<unknown>).catch(() => {});
    }
  } catch {
    /* мост недоступен — масштаб применится при следующем запуске */
  }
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
  applyDesktopUiScale(snapshot.uiScale);
  const cleanups: Array<() => void> = [];
  const bindMedia = (query: string, handler: () => void): void => {
    const list = window.matchMedia(query);
    if (!list) return;
    if (typeof list.addEventListener === 'function') {
      list.addEventListener('change', handler);
      cleanups.push(() => list.removeEventListener('change', handler));
    } else if (typeof (list as MediaQueryList).addListener === 'function') {
      const legacy = list as MediaQueryList;
      legacy.addListener(handler);
      cleanups.push(() => legacy.removeListener(handler));
    }
  };
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const queries = ['(prefers-reduced-motion: reduce)', '(prefers-reduced-transparency: reduce)'];
      for (const query of queries) {
        bindMedia(query, () => applyDesktopPrefs(snapshot));
      }
      // Тема «Системная»: при смене схемы ОС пересчитываем тему и обновляем
      // общий ключ he_app_theme, чтобы ProPanelSection видел ту же тему.
      bindMedia('(prefers-color-scheme: dark)', () => {
        if (snapshot.themeMode !== 'system') return;
        const theme = resolveSystemTheme();
        if (theme === snapshot.theme) return;
        snapshot = { ...snapshot, theme };
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(DESKTOP_PREFS_KEYS.theme, theme);
          }
        } catch {
          /* приватный режим/квота */
        }
        applyDesktopPrefs(snapshot);
        emit();
      });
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
          // Внешняя смена темы (ProPanelSection) — это ручной выбор пользователя,
          // иначе системный режим перезатрёт её при следующем событии ОС.
          snapshot = { ...snapshot, theme, themeMode: 'manual' };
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
