/**
 * profile-deep-targets.test.tsx — F10: карта глубоких ссылок профиля.
 * Проверяет NAV_TARGETS для вкладок/дневников/настроек/отчётов и то, что
 * ProfileScreen_v2 по initialSubTab сразу открывает нужный раздел.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';

// Секция §4.4 «Телефон · APK» рендерится только в native: для deep-link
// в неё подменяем isNativeApp, не трогая Capacitor/native-bridge (jsdom).
const platformFlag = vi.hoisted(() => ({ native: false, desktop: false }));
vi.mock('../../core/app-platform', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../core/app-platform')>();
  return {
    ...actual,
    isNativeApp: () => platformFlag.native || actual.isNativeApp(),
    isDesktopApp: () => platformFlag.desktop || actual.isDesktopApp(),
  };
});

import { NAV_TARGETS, resolveNavTarget } from '../../App';
import { ProfileScreen_v2 } from '../screens/ProfileScreen_v2/ProfileScreen_v2';

/** Вкладки профиля ленивые: в jsdom чанк грузится несколько секунд. */
const LAZY_MS = 12000;

async function waitForSelector(container: HTMLElement, selector: string) {
  await waitFor(
    () => {
      expect(container.querySelector(selector), selector).not.toBeNull();
    },
    { timeout: LAZY_MS },
  );
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  platformFlag.native = false;
  platformFlag.desktop = false;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('NAV_TARGETS — deep-links профиля', () => {
  it('дневники injection/cardio/health ведут в конкретный subTab', () => {
    expect(NAV_TARGETS['profile-diary-injection']).toEqual({ tab: 'profile', subTab: 'injection' });
    expect(NAV_TARGETS['profile-diary-cardio']).toEqual({ tab: 'profile', subTab: 'cardio' });
    expect(NAV_TARGETS['profile-diary-health']).toEqual({ tab: 'profile', subTab: 'health' });
  });

  it('настройки, отчёты, вкладки и hero — согласованные цели', () => {
    expect(NAV_TARGETS['profile-settings']).toEqual({ tab: 'profile', subTab: 'settings' });
    expect(NAV_TARGETS['profile-settings-notifications']).toEqual({ tab: 'profile', subTab: 'notifications' });
    expect(NAV_TARGETS['profile-settings-system']).toEqual({ tab: 'profile', subTab: 'settings-system' });
    expect(NAV_TARGETS['profile-settings-export']).toEqual({ tab: 'profile', subTab: 'settings-export' });
    expect(NAV_TARGETS['profile-settings-reset']).toEqual({ tab: 'profile', subTab: 'settings-reset' });
    expect(NAV_TARGETS['profile-settings-apk']).toEqual({ tab: 'profile', subTab: 'settings-apk' });
    expect(NAV_TARGETS['profile-settings-sync']).toEqual({ tab: 'profile', subTab: 'settings-sync' });
    expect(NAV_TARGETS['profile-reports-archive']).toEqual({ tab: 'profile', subTab: 'archive' });
    expect(NAV_TARGETS['profile-reports-custom']).toEqual({ tab: 'profile', subTab: 'custom-report' });
    expect(NAV_TARGETS['profile-user']).toEqual({ tab: 'profile', subTab: 'user' });
    expect(NAV_TARGETS['profile-diaries']).toEqual({ tab: 'profile', subTab: 'diaries' });
    expect(NAV_TARGETS['profile-hero']).toEqual({ tab: 'profile' });
    expect(NAV_TARGETS['profile-hero'].subTab).toBeUndefined();
  });

  it('существующие цели профиля не сломаны', () => {
    expect(NAV_TARGETS['profile']).toMatchObject({ tab: 'profile' });
    expect(NAV_TARGETS['profile-diary-sleep']).toEqual({ tab: 'profile', subTab: 'sleep' });
    expect(NAV_TARGETS['profile-diary-bp']).toEqual({ tab: 'profile', subTab: 'bp' });
    expect(NAV_TARGETS['profile-diary-weight']).toEqual({ tab: 'profile', subTab: 'weight' });
    expect(NAV_TARGETS['profile-diary-measurements']).toEqual({ tab: 'profile', subTab: 'measurements' });
    expect(NAV_TARGETS['profile-reports']).toEqual({ tab: 'profile', subTab: 'reports' });
    expect(NAV_TARGETS['custom-report']).toEqual({ tab: 'profile', subTab: 'custom-report' });
    expect(NAV_TARGETS['notifications']).toEqual({ tab: 'profile', subTab: 'notifications' });
  });

  it('динамические цели поиска note:/task: ведут в notes/calendar с тем же subTab, NAV_TARGETS статична', () => {
    expect(resolveNavTarget('note:n1')).toEqual({ tab: 'notes', subTab: 'note:n1' });
    expect(resolveNavTarget('note:n%3A1%2Fa%20b')).toEqual({ tab: 'notes', subTab: 'note:n%3A1%2Fa%20b' });
    expect(resolveNavTarget('task:2026-12-10:t1')).toEqual({
      tab: 'calendar',
      subTab: 'task:2026-12-10:t1',
    });
    expect(resolveNavTarget('task:2026-12-10:t%3A1%2Fa%20b')).toEqual({
      tab: 'calendar',
      subTab: 'task:2026-12-10:t%3A1%2Fa%20b',
    });
    expect(NAV_TARGETS['note:n1']).toBeUndefined();
    expect(NAV_TARGETS['task:2026-12-10:t1']).toBeUndefined();
  });

  it('D-25: на desktop профиль-настройки APK ведут в «4.4 Windows · система», не в пустоту', () => {
    platformFlag.desktop = false;
    expect(resolveNavTarget('profile-settings-apk')).toEqual({ tab: 'profile', subTab: 'settings-apk' });
    platformFlag.desktop = true;
    expect(resolveNavTarget('profile-settings-apk')).toEqual({ tab: 'profile', subTab: 'settings-windows' });
    // Остальные цели настроек не затронуты.
    expect(resolveNavTarget('profile-settings-system')).toEqual({ tab: 'profile', subTab: 'settings-system' });
    expect(resolveNavTarget('profile-settings')).toEqual({ tab: 'profile', subTab: 'settings' });
    // Статическая карта остаётся прежней (её читают legacy-ссылки web/APK).
    expect(NAV_TARGETS['profile-settings-apk']).toEqual({ tab: 'profile', subTab: 'settings-apk' });
  });

  it('resolveNavTarget сохраняет статические цели и fallback неизвестной → главная', () => {
    expect(resolveNavTarget('notes')).toEqual({ tab: 'notes' });
    expect(resolveNavTarget('planner')).toEqual({ tab: 'calendar' });
    expect(resolveNavTarget('athlete-log')).toEqual({ tab: 'journal' });
    expect(resolveNavTarget('profile-diary-weight')).toEqual({ tab: 'profile', subTab: 'weight' });
    expect(resolveNavTarget('unknown-xyz')).toEqual({ tab: 'home' });
  });
});

describe('ProfileScreen_v2 — deep-link открывает целевой раздел', () => {
  it('injection → дневник инъекций', async () => {
    const { container } = render(<ProfileScreen_v2 initialSubTab="injection" />);
    await waitForSelector(container, '.injection-window');
    expect(container.querySelector('.profile-diaries')).not.toBeNull();
  });

  it('cardio → дневник кардио', async () => {
    const { container } = render(<ProfileScreen_v2 initialSubTab="cardio" />);
    await waitForSelector(container, '.cardio-window');
    expect(container.querySelector('.profile-diaries')).not.toBeNull();
  });

  it('health → дневник здоровья', async () => {
    const { container } = render(<ProfileScreen_v2 initialSubTab="health" />);
    await waitForSelector(container, '.health-window');
    expect(container.querySelector('.profile-diaries')).not.toBeNull();
  });

  it('settings → вкладка «Настройки»', async () => {
    const { container } = render(<ProfileScreen_v2 initialSubTab="settings" />);
    await waitForSelector(container, '.profile-settings');
    expect(container.querySelector('[aria-label="Раздел Настройки"]')?.getAttribute('aria-current')).toBe('page');
  });

  it('notifications → «Настройки», аккордеон уведомлений раскрыт', async () => {
    const { container } = render(<ProfileScreen_v2 initialSubTab="notifications" />);
    await waitForSelector(container, '#profile-settings-notifications');
    expect(container.querySelector('[aria-label="Раздел Настройки"]')?.getAttribute('aria-current')).toBe('page');
    expect(container.querySelector('#profile-settings-notifications')?.getAttribute('data-open')).toBe('true');
  });

  it.each([
    ['profile-settings-system', 'profile-settings-system', false],
    ['profile-settings-export', 'profile-settings-export', false],
    ['profile-settings-reset', 'profile-settings-reset', false],
    ['profile-settings-apk', 'profile-settings-apk', true],
    ['profile-settings-sync', 'profile-settings-sync', false],
  ] as const)('%s → «Настройки», секция #%s раскрыта', async (navKey, sectionId, needsNative) => {
    platformFlag.native = needsNative;
    const subTab = NAV_TARGETS[navKey].subTab;
    expect(subTab).toBeTruthy();
    const { container } = render(<ProfileScreen_v2 initialSubTab={subTab} />);
    await waitForSelector(container, `#${sectionId}`);
    expect(container.querySelector('[aria-label="Раздел Настройки"]')?.getAttribute('aria-current')).toBe('page');
    expect(container.querySelector(`#${sectionId}`)?.getAttribute('data-open')).toBe('true');
    // Остальные секции настроек не раскрыты по ошибке.
    expect(container.querySelectorAll('.profile-settings .pf-acc[data-open="true"]').length).toBe(1);
  });

  it('reports (profile-reports) → «Отчёты», по умолчанию активна вкладка «Комплексный отчёт»', async () => {
    const { container } = render(<ProfileScreen_v2 initialSubTab="reports" />);
    await waitForSelector(container, '.profile-reports-tab[data-active="true"]');
    const activeTab = container.querySelector('.profile-reports-tab[data-active="true"]')?.textContent || '';
    expect(activeTab).toContain('Комплексный отчёт');
    expect(activeTab).not.toContain('Отчёты по блокам');
  });

  it('archive → «Отчёты», активна вкладка «Архив отчётов»', async () => {
    const { container } = render(<ProfileScreen_v2 initialSubTab="archive" />);
    await waitForSelector(container, '.profile-reports-tab[data-active="true"]');
    expect(container.querySelector('.profile-reports-tab[data-active="true"]')?.textContent).toContain('Архив отчётов');
  });

  it('custom-report → активна вкладка «Комплексный отчёт»', async () => {
    const { container } = render(<ProfileScreen_v2 initialSubTab="custom-report" />);
    await waitForSelector(container, '.profile-reports-tab[data-active="true"]');
    expect(container.querySelector('.profile-reports-tab[data-active="true"]')?.textContent).toContain(
      'Комплексный отчёт',
    );
  });

  it('user → вкладка «Пользователь»', async () => {
    const { container } = render(<ProfileScreen_v2 initialSubTab="user" />);
    await waitForSelector(container, '.profile-user-sections');
    expect(container.querySelector('[aria-label="Раздел Пользователь"]')?.getAttribute('aria-current')).toBe('page');
  });

  it('без subTab / profile-hero → hero профиля', () => {
    const { container } = render(<ProfileScreen_v2 />);
    expect(container.querySelector('.profile-hero')).not.toBeNull();
  });
});
