/**
 * profile-hero-compact.test.tsx — главная профиля собрана в компактную
 * раскладку: 2×2 разделов и 3×2 быстрых переходов, без длинных описаний и
 * переполнения по вертикали на телефоне (контент прижат к низу, есть fallback
 * прокрутки только для очень маленьких экранов/ландшафта).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { ProfileHero } from '../screens/ProfileScreen_v2/ProfileHero';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});
afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('ProfileHero — компактная главная', () => {
  it('помечана compact-раскладка, разделы 2×2 и быстрые переходы 3×2', () => {
    const { container } = render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);
    const hero = container.querySelector('[data-hero-layout="compact"]');
    expect(hero).not.toBeNull();

    const nav = container.querySelector('.pf-hero-grid') as HTMLElement;
    expect(nav).not.toBeNull();
    expect(nav.style.display).toBe('grid');
    expect(nav.style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))');
    expect(nav.querySelectorAll('.profile-hero-card').length).toBe(4);

    const quick = container.querySelector('.pf-quick-grid') as HTMLElement;
    expect(quick).not.toBeNull();
    expect(quick.style.display).toBe('grid');
    expect(quick.style.gridTemplateColumns).toBe('repeat(3, minmax(0, 1fr))');
    expect(quick.querySelectorAll('.pf-quick-link').length).toBe(6);
  });

  it('все плитки — тач-цели ≥44px и без длинных описаний в теле карточки', () => {
    const { container } = render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);
    for (const el of Array.from(container.querySelectorAll<HTMLElement>('.pf-quick-link'))) {
      expect(parseInt(el.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    }
    // Короткие описания разделов не раздувают плитку до нескольких строк.
    for (const card of Array.from(container.querySelectorAll<HTMLElement>('.profile-hero-card'))) {
      expect(parseInt(card.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
      const desc = card.querySelectorAll('div')[2]?.textContent || '';
      expect(desc.length).toBeLessThanOrEqual(40);
    }
    // Контент прижат к низу через marginTop:auto (шапка не обрезается, если
    // на маленьком экране появляется прокрутка).
    const body = container.querySelector('.pf-hero-body') as HTMLElement;
    expect(body.style.justifyContent).toBe('flex-start');
    const stack = container.querySelector('.pf-hero-stack') as HTMLElement;
    expect(stack).not.toBeNull();
    expect(stack.style.marginTop).toBe('auto');
  });

  it('CTA «Дозаполнить» на native просит открыть первый незаполненный раздел', async () => {
    (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    const { resetAppPlatformCache } = await import('../../core/app-platform');
    const { _resetProfileModuleStateForTests } = await import('../../core/profile-manager');
    resetAppPlatformCache();
    try {
      localStorage.setItem(
        'he_profile_v2',
        JSON.stringify({
          name: '',
          id: '',
          role: 'user',
          settings: { personal: {}, training: {}, lifestyle: {}, health: {}, nutrition: {}, goals: {}, pharma: {} },
        }),
      );
      const opened: string[] = [];
      const onOpen = (e: Event) => opened.push(String((e as CustomEvent).detail));
      window.addEventListener('profile-accordion-open', onOpen);
      _resetProfileModuleStateForTests();
      const { container, unmount } = render(<ProfileHero onSelectTab={() => {}} />);
      const cta = container.querySelector('.profile-hero-cta') as HTMLElement | null;
      expect(cta).not.toBeNull();
      fireEvent.click(cta as HTMLElement);
      await waitFor(() => expect(opened).toContain('profile-section-1-1'), { timeout: 1500 });
      window.removeEventListener('profile-accordion-open', onOpen);
      unmount();
    } finally {
      delete (window as unknown as { Capacitor?: unknown }).Capacitor;
      await resetAppPlatformCache();
    }
  });
});
