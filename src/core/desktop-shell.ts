/**
 * desktop-shell.ts — Windows-only (Electron) оболочка: сворачиваемая
 * глобальная навигация слева.
 *
 * Динамически импортируется из main.tsx только при platform === 'desktop'
 * (APK/iOS/web этот чанк не загружают). Создаёт кнопку .desktop-nav-toggle
 * вне React-дерева (#app), переключает класс
 * html.app-desktop.app-desktop-nav-collapsed и запоминает выбор в
 * localStorage; горячая клавиша Ctrl+B приходит из нативного меню «Вид»
 * через preload (window.heDesktop.onToggleNav → IPC he:toggle-nav).
 */

import { desktopOnToggleNav, desktopSetTitleBarTheme } from './desktop-bridge';
import { getLocale, pick } from '../data/interactions-labels';

export const DESKTOP_NAV_STORAGE_KEY = 'he_desktop_nav_collapsed_v1';
export const DESKTOP_NAV_COLLAPSED_CLASS = 'app-desktop-nav-collapsed';
export const DESKTOP_NAV_ID = 'desktop-global-nav';
export const DESKTOP_NAV_TOGGLE_ID = 'desktop-nav-toggle';

const TOGGLE_SVG =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
  '<path d="M12.5 6 6.5 12l6 6"/><path d="M18.5 6 12.5 12l6 6"/></svg>';

function rootElement(): HTMLElement | null {
  try {
    return typeof document === 'undefined' ? null : document.documentElement;
  } catch {
    return null;
  }
}

/** Текущее состояние панели (класс на <html>). */
export function isDesktopNavCollapsed(): boolean {
  return Boolean(rootElement()?.classList.contains(DESKTOP_NAV_COLLAPSED_CLASS));
}

/**
 * Тема приложения для кнопок окна (Window Controls Overlay): 'light' только
 * при data-theme="light", иначе тёмная палитра.
 */
export function desktopThemeForTitleBar(): 'dark' | 'light' {
  try {
    return rootElement()?.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function readStoredCollapsed(): boolean {
  try {
    return window.localStorage.getItem(DESKTOP_NAV_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function storeCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(DESKTOP_NAV_STORAGE_KEY, collapsed ? '1' : '0');
  } catch {
    /* localStorage недоступен/переполнен — состояние живёт до перезапуска */
  }
}

function syncToggleButton(button: HTMLButtonElement | null, collapsed: boolean): void {
  if (!button) return;
  const locale = getLocale();
  const label = collapsed
    ? pick(locale, 'Развернуть боковую панель', 'Expand sidebar')
    : pick(locale, 'Свернуть боковую панель', 'Collapse sidebar');
  button.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  button.setAttribute('aria-label', label);
  button.setAttribute('title', `${label} (Ctrl+B)`);
}

/** Установить состояние панели; persist=true сохраняет выбор в localStorage. */
export function setDesktopNavCollapsed(collapsed: boolean, persist = true): boolean {
  const root = rootElement();
  if (!root) return collapsed;
  root.classList.toggle(DESKTOP_NAV_COLLAPSED_CLASS, collapsed);
  const button = document.getElementById(DESKTOP_NAV_TOGGLE_ID) as HTMLButtonElement | null;
  syncToggleButton(button, collapsed);
  if (persist) storeCollapsed(collapsed);
  return collapsed;
}

/** Переключить панель (с сохранением выбора). */
export function toggleDesktopNav(persist = true): boolean {
  return setDesktopNavCollapsed(!isDesktopNavCollapsed(), persist);
}

/**
 * Инициализация оболочки: раннее применение сохранённого состояния до
 * первого рендера, кнопка-переключатель и подписка на нативное меню.
 * Возвращает функцию очистки (используется в тестах).
 */
export function initDesktopShell(): () => void {
  if (typeof document === 'undefined' || !document.documentElement) return () => {};
  const root = document.documentElement;
  let button = document.getElementById(DESKTOP_NAV_TOGGLE_ID) as HTMLButtonElement | null;
  if (!button) {
    button = document.createElement('button');
    button.type = 'button';
    button.id = DESKTOP_NAV_TOGGLE_ID;
    button.className = 'desktop-nav-toggle';
    button.setAttribute('aria-controls', DESKTOP_NAV_ID);
    button.setAttribute('aria-keyshortcuts', 'Control+B');
    button.innerHTML = TOGGLE_SVG;
    (document.body || root).appendChild(button);
  }

  const initial = readStoredCollapsed();
  root.classList.toggle(DESKTOP_NAV_COLLAPSED_CLASS, initial);
  syncToggleButton(button, initial);

  const onClick = () => {
    toggleDesktopNav();
  };
  button.addEventListener('click', onClick);

  // Подписи кнопки зависят от локали (setLocale шлёт событие he-locale).
  const onLocaleChange = () => {
    syncToggleButton(button, isDesktopNavCollapsed());
  };
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('he-locale', onLocaleChange);
  }

  const offMenu = desktopOnToggleNav(() => {
    toggleDesktopNav();
  });

  // Кнопки окна (свернуть/развернуть/закрыть) рисует Windows поверх нашей
  // строки заголовка — синхронизируем их цвета с темой приложения.
  const applyTitleBarTheme = () => {
    void desktopSetTitleBarTheme(desktopThemeForTitleBar());
  };
  applyTitleBarTheme();
  let themeObserver: MutationObserver | null = null;
  if (typeof MutationObserver !== 'undefined') {
    themeObserver = new MutationObserver(applyTitleBarTheme);
    themeObserver.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  }

  // React монтирует nav.tabs уже после bootstrap: один раз проставляем id и
  // title (подсказки в свёрнутом иконочном рельсе), затем отключаем наблюдатель.
  let observer: MutationObserver | null = null;
  const decorateNav = (): boolean => {
    const nav = document.querySelector('nav.tabs');
    if (!nav) return false;
    if (nav.id !== DESKTOP_NAV_ID) nav.id = DESKTOP_NAV_ID;
    nav.querySelectorAll<HTMLElement>('.nav-btn').forEach((item) => {
      const label = item.getAttribute('aria-label');
      // Свой title (с подсказкой шортката) не затираем — только если пустой.
      if (label && !item.getAttribute('title')) item.setAttribute('title', label);
    });
    return true;
  };
  if (!decorateNav() && typeof MutationObserver !== 'undefined') {
    const host = document.getElementById('app') || document.body;
    observer = new MutationObserver(() => {
      if (decorateNav()) {
        observer?.disconnect();
        observer = null;
      }
    });
    observer.observe(host, { childList: true, subtree: true });
  }

  return () => {
    button?.removeEventListener('click', onClick);
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('he-locale', onLocaleChange);
    }
    button?.remove();
    observer?.disconnect();
    observer = null;
    themeObserver?.disconnect();
    themeObserver = null;
    offMenu();
  };
}
