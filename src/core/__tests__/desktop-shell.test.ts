/**
 * desktop-shell.test.ts — сворачиваемая боковая навигация Windows-версии.
 * Проверяем кнопку вне #app, класс на <html>, aria-атрибуты, localStorage,
 * подписи nav-кнопок (title), восстановление состояния и сигнал меню Ctrl+B.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../../data/interactions-labels';
import {
  DESKTOP_NAV_COLLAPSED_CLASS,
  DESKTOP_NAV_STORAGE_KEY,
  DESKTOP_NAV_TOGGLE_ID,
  initDesktopShell,
  isDesktopNavCollapsed,
} from '../desktop-shell';

let cleanup: (() => void) | null = null;

function clearDesktop(): void {
  cleanup?.();
  cleanup = null;
  delete (window as unknown as { heDesktop?: unknown }).heDesktop;
  document.body.innerHTML = '';
  document.documentElement.className = '';
  document.documentElement.removeAttribute('data-platform');
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  setLocale('ru');
}

function installDesktopBridge() {
  let navHandler: (() => void) | null = null;
  const offNav = vi.fn();
  const api = {
    isDesktop: true,
    platform: 'win32',
    arch: 'x64',
    version: '3.0.54',
    versions: { electron: '45.8.2', chrome: '142.0.0.0' },
    onToggleNav: vi.fn((cb: () => void) => {
      navHandler = cb;
      return offNav;
    }),
  };
  (window as unknown as { heDesktop?: unknown }).heDesktop = api;
  return { api, offNav, fireMenu: () => navHandler?.() };
}

async function mountNav(): Promise<void> {
  const app = document.getElementById('app') || document.body.appendChild(document.createElement('div'));
  app.id = 'app';
  const nav = document.createElement('nav');
  nav.className = 'tabs';
  nav.setAttribute('aria-label', 'Основная навигация');
  for (const label of ['Главная', 'Тренинг']) {
    const btn = document.createElement('button');
    btn.className = 'nav-btn';
    btn.setAttribute('aria-label', label);
    btn.innerHTML = `<span>${label}</span>`;
    nav.appendChild(btn);
  }
  app.appendChild(nav);
  await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(clearDesktop);
afterEach(clearDesktop);

describe('desktop-shell — сворачиваемая навигация Windows', () => {
  it('1. создаёт кнопку вне #app и сворачивает/разворачивает панель с сохранением', async () => {
    document.documentElement.classList.add('app-desktop');
    document.body.innerHTML = '<div id="app"></div>';
    installDesktopBridge();
    cleanup = initDesktopShell();
    const button = document.getElementById(DESKTOP_NAV_TOGGLE_ID) as HTMLButtonElement | null;
    expect(button).not.toBeNull();
    expect(button?.parentElement).toBe(document.body);
    expect(button?.getAttribute('aria-expanded')).toBe('true');
    expect(button?.getAttribute('aria-controls')).toBe('desktop-global-nav');
    expect(isDesktopNavCollapsed()).toBe(false);

    // nav.tabs появляется после bootstrap (React) — наблюдатель проставляет id/title.
    await mountNav();
    const nav = document.querySelector('nav.tabs') as HTMLElement;
    expect(nav.id).toBe('desktop-global-nav');
    const first = nav.querySelector('.nav-btn') as HTMLElement;
    expect(first.getAttribute('title')).toBe('Главная');

    button?.click();
    expect(isDesktopNavCollapsed()).toBe(true);
    expect(document.documentElement.classList.contains(DESKTOP_NAV_COLLAPSED_CLASS)).toBe(true);
    expect(button?.getAttribute('aria-expanded')).toBe('false');
    expect(button?.getAttribute('aria-label')).toContain('Развернуть');
    expect(localStorage.getItem(DESKTOP_NAV_STORAGE_KEY)).toBe('1');

    button?.click();
    expect(isDesktopNavCollapsed()).toBe(false);
    expect(button?.getAttribute('aria-expanded')).toBe('true');
    expect(localStorage.getItem(DESKTOP_NAV_STORAGE_KEY)).toBe('0');
  });

  it('2. восстанавливает сохранённое свёрнутое состояние при старте', () => {
    document.documentElement.classList.add('app-desktop');
    localStorage.setItem(DESKTOP_NAV_STORAGE_KEY, '1');
    cleanup = initDesktopShell();
    const button = document.getElementById(DESKTOP_NAV_TOGGLE_ID) as HTMLButtonElement;
    expect(isDesktopNavCollapsed()).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('3. сигнал нативного меню «Вид» (Ctrl+B) переключает панель', () => {
    document.documentElement.classList.add('app-desktop');
    const bridge = installDesktopBridge();
    cleanup = initDesktopShell();
    expect(bridge.api.onToggleNav).toHaveBeenCalledTimes(1);
    bridge.fireMenu();
    expect(isDesktopNavCollapsed()).toBe(true);
    bridge.fireMenu();
    expect(isDesktopNavCollapsed()).toBe(false);
    cleanup();
    cleanup = null;
    expect(bridge.offNav).toHaveBeenCalledTimes(1);
  });

  it('4. без моста (старый preload/браузер) кнопка всё равно работает', () => {
    document.documentElement.classList.add('app-desktop');
    cleanup = initDesktopShell();
    const button = document.getElementById(DESKTOP_NAV_TOGGLE_ID) as HTMLButtonElement;
    button.click();
    expect(isDesktopNavCollapsed()).toBe(true);
  });

  it('5. подписи кнопки локализованы (RU/EN) и обновляются по событию he-locale', () => {
    document.documentElement.classList.add('app-desktop');
    cleanup = initDesktopShell();
    const button = document.getElementById(DESKTOP_NAV_TOGGLE_ID) as HTMLButtonElement;
    expect(button.getAttribute('aria-label')).toBe('Свернуть боковую панель');
    expect(button.getAttribute('title')).toBe('Свернуть боковую панель (Ctrl+B)');

    setLocale('en');
    expect(button.getAttribute('aria-label')).toBe('Collapse sidebar');
    expect(button.getAttribute('title')).toBe('Collapse sidebar (Ctrl+B)');
    button.click();
    expect(button.getAttribute('aria-label')).toBe('Expand sidebar');
    expect(button.getAttribute('title')).toBe('Expand sidebar (Ctrl+B)');
    button.click();
    expect(button.getAttribute('aria-label')).toBe('Collapse sidebar');
    expect(button.getAttribute('title')).toBe('Collapse sidebar (Ctrl+B)');

    setLocale('ru');
    expect(button.getAttribute('aria-label')).toBe('Свернуть боковую панель');
    expect(button.getAttribute('title')).toBe('Свернуть боковую панель (Ctrl+B)');
  });
});
