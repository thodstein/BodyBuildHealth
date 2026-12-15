/**
 * profile-articles-native.test.tsx — Профиль и Статьи: hero цел на обеих
 * платформах, native-классы на месте, навигация работает.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { ProfileHero } from '../screens/ProfileScreen_v2/ProfileHero';
import { ArticlesScreen } from '../screens/ArticlesScreen';

async function resetPlatform() {
  const { resetAppPlatformCache } = await import('../../core/app-platform');
  resetAppPlatformCache();
}

function setCapacitorNative() {
  (window as unknown as { Capacitor?: unknown }).Capacitor = {
    isNativePlatform: () => true,
  };
}

beforeEach(async () => {
  vi.unstubAllEnvs();
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  try {
    window.location.hash = '';
  } catch {
    /* ignore */
  }
  await resetPlatform();
});

afterEach(async () => {
  cleanup();
  vi.unstubAllEnvs();
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  await resetPlatform();
});

describe('ProfileHero', () => {
  // 4 карточки разделов: Пользователь / Дневники / Отчёты / Настройки.
  // Режим тренера, Календарь, Заметки и Журнал — самостоятельные экраны;
  // в hero они доступны блоком «Быстрые переходы» (pf-quick-link).
  const HERO_CARDS = 4;

  it('1. native → hero + имя + прогресс + 4 раздела + быстрые переходы', async () => {
    setCapacitorNative();
    await resetPlatform();
    const { container } = render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);
    const img = container.querySelector('.profile-hero img') as HTMLImageElement | null;
    expect(img?.getAttribute('src')).toContain('profile-hero.png');
    expect(container.querySelector('.profile-hero-name')).not.toBeNull();
    // Прогрессбар: role может жить на том же узле, что и класс (слияние
    // в pf-hero-стекло), либо вложенно — принимаем обе структуры.
    expect(
      container.querySelector(
        '.profile-hero-progress[role="progressbar"], .profile-hero-progress [role="progressbar"]',
      ),
    ).not.toBeNull();
    expect(container.querySelectorAll('.profile-hero-card').length).toBe(HERO_CARDS);
    expect(container.querySelector('.profile-hero-card[data-id="coach"]')).toBeNull();
    // Инструменты — быстрые переходы, а не вкладки профиля.
    expect(container.querySelector('.pf-quick-link[data-quick="coach"]')).not.toBeNull();
    expect(container.querySelector('.pf-quick-link[data-quick="calendar"]')).not.toBeNull();
    expect(container.querySelector('.pf-quick-link[data-quick="notes"]')).not.toBeNull();
    expect(container.querySelector('.pf-quick-link[data-quick="journal"]')).not.toBeNull();
    expect(container.querySelector('.pf-quick-link[data-quick="add-meal"]')).not.toBeNull();
    expect(container.querySelector('.pf-quick-link[data-quick="notifications"]')).not.toBeNull();
    expect(container.querySelector('.pf-quick-link[data-quick="coach"]')?.textContent).toContain('Режим тренера');
  });

  it('2. web → та же классика (hero, 4 раздела)', async () => {
    await resetPlatform();
    const { container } = render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);
    expect(container.querySelector('.profile-hero')).not.toBeNull();
    expect(container.querySelectorAll('.profile-hero-card').length).toBe(HERO_CARDS);
    // Одинаковый набор карточек на обеих платформах — без «web-урезанной» версии.
    const ids = Array.from(container.querySelectorAll('.profile-hero-card')).map((el) => el.getAttribute('data-id'));
    expect(ids).toEqual(['user', 'diaries', 'reports', 'settings']);
  });

  it('3. клик по разделу открывает вкладку', async () => {
    await resetPlatform();
    const calls: string[] = [];
    const { container } = render(<ProfileHero onSelectTab={(id) => calls.push(id)} />);
    const diaries = container.querySelector('.profile-hero-card[data-id="diaries"]') as HTMLElement;
    fireEvent.click(diaries);
    expect(calls).toEqual(['diaries']);
  });

  it('4. быстрые переходы ведут в конкретные экраны/действия', async () => {
    await resetPlatform();
    const calls: string[] = [];
    const { container } = render(<ProfileHero onSelectTab={() => {}} onNavigate={(screen) => calls.push(screen)} />);
    for (const id of ['calendar', 'notes', 'journal', 'coach', 'add-meal', 'notifications']) {
      fireEvent.click(container.querySelector(`.pf-quick-link[data-quick="${id}"]`) as HTMLElement);
    }
    expect(calls).toEqual(['planner', 'notes', 'athlete-log', 'coach', 'add-meal', 'notifications']);
  });
});

describe('ArticlesScreen', () => {
  it('5. native → hero + категории', async () => {
    setCapacitorNative();
    await resetPlatform();
    const { container } = render(<ArticlesScreen />);
    const img = container.querySelector('.articles-hero img') as HTMLImageElement | null;
    expect(img?.getAttribute('src')).toContain('articles-hero.png');
    expect(container.querySelectorAll('.articles-hero-card').length).toBeGreaterThan(0);
  });

  it('6. навигация hero → список → назад работает', async () => {
    await resetPlatform();
    const { container } = render(<ArticlesScreen />);
    const first = container.querySelector('.articles-hero-card') as HTMLElement;
    expect(first).not.toBeNull();
    fireEvent.click(first);
    expect(container.querySelector('.articles-toolbar')).not.toBeNull();
    const back = container.querySelector('.articles-toolbar button') as HTMLElement;
    fireEvent.click(back);
    expect(container.querySelector('.articles-hero')).not.toBeNull();
  });
});
