/**
 * dashboard-first-run.test.tsx — лендинг Главной APK: hero + сводка дня +
 * CTA + карусель разделов + 3 кнопки (Профиль/Магазин/Статьи),
 * без приветствий.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, screen } from '@testing-library/react';
import { DashboardNative } from '../screens/DashboardScreen.native';
import { resetAppPlatformCache } from '../../core/app-platform';
import { setLocale } from '../../data/interactions-labels';

function setCapacitorNative() {
  (window as unknown as { Capacitor?: unknown }).Capacitor = {
    isNativePlatform: () => true,
  };
}

beforeEach(async () => {
  try {
    localStorage.clear();
  } catch {}
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  resetAppPlatformCache();
  try {
    setLocale('ru');
  } catch {}
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {}
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  resetAppPlatformCache();
  try {
    setLocale('ru');
    vi.useRealTimers();
  } catch {}
});

describe('DashboardNative landing', () => {
  it('hero + сводка + CTA + карусель + 3 кнопки, без приветствий', () => {
    setCapacitorNative();
    resetAppPlatformCache();
    const { container } = render(<DashboardNative />);
    const img = container.querySelector('.native-home-bg img');
    expect(img?.getAttribute('src')).toContain('hero-main.png');
    expect(screen.getByText('Профиль')).not.toBeNull();
    expect(screen.getByText('Магазин')).not.toBeNull();
    expect(screen.getByText('Статьи')).not.toBeNull();
    expect(screen.queryByText(/Доброе утро|Добрый день|Добрый вечер|Доброй ночи/)).toBeNull();
    // Карусель разделов (волна A): 8 рабочих разделов с SVG.
    expect(container.querySelectorAll('.native-home-rail-item').length).toBe(8);
    expect(container.querySelectorAll('.native-home-today .native-home-stat').length).toBe(3);
    expect(container.querySelector('.native-home-cta')).not.toBeNull();
    expect(screen.queryByText('Разделы')).toBeNull();
  });

  it('клик по кнопке ведёт в раздел', () => {
    setCapacitorNative();
    resetAppPlatformCache();
    const calls: string[] = [];
    render(<DashboardNative onNavigate={(s) => calls.push(s)} />);
    fireEvent.click(screen.getByText('Магазин'));
    expect(calls).toEqual(['marketplace']);
  });

  it('плитки трио каскадом: animationDelay по индексу', () => {
    setCapacitorNative();
    resetAppPlatformCache();
    const { container } = render(<DashboardNative />);
    const tiles = container.querySelectorAll('.native-home-trio .native-home-tile');
    expect(tiles.length).toBe(3);
    expect((tiles[0] as HTMLElement).style.animationDelay).toBe('0ms');
    expect((tiles[2] as HTMLElement).style.animationDelay).toBe('120ms');
  });

  it('EN-локаль: кнопки по-английски', () => {
    setLocale('en');
    try {
      setCapacitorNative();
      resetAppPlatformCache();
      render(<DashboardNative />);
      expect(screen.getByText('Profile')).not.toBeNull();
      expect(screen.getByText('Store')).not.toBeNull();
      expect(screen.getByText('Articles')).not.toBeNull();
    } finally {
      setLocale('ru');
    }
  });

  it('волна 28: своих надписей вверху нет — видна картинка целиком', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const css = fs.readFileSync(path.join(process.cwd(), 'src', 'styles-native.css'), 'utf-8');
    setCapacitorNative();
    resetAppPlatformCache();
    const { container } = render(<DashboardNative />);
    // Никакого своего текста поверх верха hero.
    expect(container.querySelector('.native-home-top')).toBeNull();
    // Картинка — contain от верха: запечённые HUD-надписи не режутся.
    expect(css).toContain('object-fit: contain');
    expect(css).toContain('object-position: center top');
    // Фон ниже статус-бара И системных кнопок (⚠️/EN): --app-safe-top = max(env, tg, 32px),
    // hero стартует на 52px ниже — запечённый заголовок не уходит под кнопки.
    const bgRule = css.slice(css.indexOf('.native-home-bg {'), css.indexOf('.native-home-bg {') + 600);
    expect(bgRule).toContain('top: calc(var(--app-safe-top, 32px) + 52px)');
  });
});
