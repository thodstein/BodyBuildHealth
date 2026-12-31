/**
 * dashboard-native.test.tsx — Главная: ветвление PRO-home (APK) / классика (Telegram/web).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { DashboardScreen } from '../screens/DashboardScreen';

function setCapacitorNative() {
  (window as unknown as { Capacitor?: unknown }).Capacitor = {
    isNativePlatform: () => true,
  };
}

async function resetPlatform() {
  const { resetAppPlatformCache } = await import('../../core/app-platform');
  resetAppPlatformCache();
}

beforeEach(async () => {
  vi.unstubAllEnvs();
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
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

describe('DashboardScreen platform branching', () => {
  it('1. native → PRO-home: hero + сводка дня + CTA + карусель + трио', async () => {
    setCapacitorNative();
    await resetPlatform();
    render(<DashboardScreen />);
    // Тот же hero на весь экран
    const img = document.querySelector('.native-home-bg img') as HTMLImageElement | null;
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toContain('hero-main.png');
    // Только 3 кнопки трио — без приветствий и статистики
    expect(screen.getByText('Профиль')).not.toBeNull();
    expect(screen.getByText('Магазин')).not.toBeNull();
    expect(screen.getByText('Статьи')).not.toBeNull();
    expect(screen.queryByText(/Доброе утро|Добрый день|Добрый вечер|Доброй ночи/)).toBeNull();
    expect(screen.queryByText('тренировок на неделе')).toBeNull();
    // Сводка дня: 3 живые метрики с навигацией
    expect(document.querySelectorAll('.native-home-stat').length).toBe(3);
    // Умная CTA ведёт первым незакрытым (пусто → тренировка)
    expect(document.querySelector('.native-home-cta')).not.toBeNull();
    // Карусель разделов: 8 рабочих разделов (включая Календарь и Заметки)
    expect(document.querySelectorAll('.native-home-rail-item').length).toBe(8);
    // Герой чистый: настроек телефона тут нет — они в Профиле → Настройки
    expect(document.querySelector('.native-feature-card')).toBeNull();
    expect(screen.queryByText('Виджеты на рабочий стол')).toBeNull();
    expect(screen.queryByText('Возможности APK')).toBeNull();
  });

  it('2. native → клик по кнопке ведёт в раздел', async () => {
    setCapacitorNative();
    await resetPlatform();
    const calls: string[] = [];
    render(<DashboardScreen onNavigate={(s) => calls.push(s)} />);
    fireEvent.click(screen.getByText('Профиль'));
    expect(calls).toEqual(['profile']);
  });

  it('2b. native → иконки трио — штриховые SVG (не эмодзи)', async () => {
    setCapacitorNative();
    await resetPlatform();
    render(<DashboardScreen />);
    const icons = document.querySelectorAll('.native-home-tile-icon svg');
    expect(icons.length).toBe(3);
    expect(document.querySelector('.native-home-tile-icon')?.textContent).not.toMatch(/👤|🛍|📚/);
  });

  it('2c. native → CTA ведёт первым незакрытым; nextHomeAction — чистая логика', async () => {
    const { nextHomeAction } = await import('../screens/DashboardScreen.native');
    expect(nextHomeAction({ trained: false, sessionsToday: 0, kcalToday: 0, queue: 0 }).id).toBe('training');
    expect(nextHomeAction({ trained: true, sessionsToday: 1, kcalToday: 500, queue: 3 }).id).toBeNull();
    expect(nextHomeAction({ trained: true, sessionsToday: 1, kcalToday: 0, queue: 0 }).id).toBe('nutrition');
    setCapacitorNative();
    await resetPlatform();
    const calls: string[] = [];
    render(<DashboardScreen onNavigate={(s) => calls.push(s)} />);
    const cta = document.querySelector('.native-home-cta') as HTMLElement | null;
    expect(cta).not.toBeNull();
    cta!.click();
    expect(calls).toEqual(['training']);
  });

  it('2d. native → критические взаимодействия показывают алерт с переходом в риски', async () => {
    setCapacitorNative();
    await resetPlatform();
    try {
      localStorage.setItem(
        'he_drug_warnings',
        JSON.stringify({ date: '2026-09-06', count: 3, highCount: 2, warnings: ['A+B'] }),
      );
    } catch {}
    const calls: string[] = [];
    render(<DashboardScreen onNavigate={(s) => calls.push(s)} />);
    const alert = document.querySelector('.native-home-alert--danger') as HTMLElement | null;
    expect(alert).not.toBeNull();
    expect(alert?.querySelectorAll('svg').length).toBe(2);
    alert!.click();
    expect(calls).toEqual(['risks']);
  });

  it('2e. native → без предупреждений алертов нет', async () => {
    setCapacitorNative();
    await resetPlatform();
    render(<DashboardScreen />);
    expect(document.querySelector('.native-home-alert')).toBeNull();
  });

  it('2f. native → алерт симптомов не выдумывает приверженность без отметок приёма', async () => {
    setCapacitorNative();
    await resetPlatform();
    const { localIsoDate } = await import('../../core/local-date');
    const today = localIsoDate();
    try {
      localStorage.setItem(
        'he_symptom_diary',
        JSON.stringify([
          {
            date: today,
            entries: [{ date: today, symptomId: 'ache1', severity: 6, trend: 'stable' }],
            overallScore: 6,
            symptomCount: 1,
          },
        ]),
      );
      localStorage.setItem(
        'he_symptom_assignments',
        JSON.stringify([{ id: 'as1', symptomId: 'ache1', status: 'active', drug: 'X' }]),
      );
    } catch {
      /* ignore */
    }
    render(<DashboardScreen />);
    const alert = document.querySelector('.native-home-alert') as HTMLElement | null;
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain('Симптомы · 1');
    expect(alert?.textContent).not.toContain('приверженность');

    // Появилась фактическая отметка приёма → процент показывается.
    try {
      localStorage.setItem(
        'he_symptom_intake_log',
        JSON.stringify([{ id: 'l1', assignmentId: 'as1', date: today, taken: true }]),
      );
    } catch {
      /* ignore */
    }
    cleanup();
    render(<DashboardScreen />);
    const alert2 = document.querySelector('.native-home-alert') as HTMLElement | null;
    expect(alert2?.textContent).toContain('приверженность 100%');
  });

  it('3. web/Telegram → лента «Сегодня» v2 (обложка, 4 секции, быстрые плитки, разделы) без native-лендинга', async () => {
    await resetPlatform();
    const { container } = render(<DashboardScreen />);
    expect(document.querySelector('.native-home')).toBeNull();
    expect(container.querySelector('.lx-home')).not.toBeNull();
    expect(container.querySelector('[data-lx-header]')).not.toBeNull();
    expect(container.querySelectorAll('[data-home-section]').length).toBe(4);
    expect(container.querySelectorAll('[data-home-quick]').length).toBe(6);
    expect(screen.getByText('Профиль')).not.toBeNull();
    expect(screen.getByText('Магазин')).not.toBeNull();
    expect(screen.getByText('Статьи')).not.toBeNull();
  });
});
