/**
 * training-native.test.tsx — Тренинг: native hero со статистикой, классика без изменений,
 * навигация зон цела на обеих платформах.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { TrainingScreen } from '../screens/TrainingScreen';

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

describe('TrainingScreen native hero', () => {
  it('1. native → тот же hero + полоска статистики + 5 зон', async () => {
    setCapacitorNative();
    await resetPlatform();
    const { container } = render(<TrainingScreen />);
    const img = container.querySelector('.training-hero img') as HTMLImageElement | null;
    expect(img?.getAttribute('src')).toContain('training-hero.jpg');
    expect(container.querySelector('.training-hero-stats')).not.toBeNull();
    expect(screen.getByText('на неделе')).not.toBeNull();
    expect(container.querySelectorAll('.training-hero-zone').length).toBe(5);
  });

  it('2. web/Telegram → hero без stats-блока (классика нетронута)', async () => {
    await resetPlatform();
    const { container } = render(<TrainingScreen />);
    expect(container.querySelector('.training-hero-stats')).toBeNull();
    expect(screen.getByText('Тренировки')).not.toBeNull();
    expect(container.querySelectorAll('.training-hero-zone').length).toBe(5);
  });

  it('3. навигация зон работает на native (Библиотека → вкладки)', async () => {
    setCapacitorNative();
    await resetPlatform();
    const { container } = render(<TrainingScreen />);
    const lib = container.querySelector('.training-hero-zone[data-zone="library"]') as HTMLElement;
    expect(lib).not.toBeNull();
    fireEvent.click(lib);
    expect(screen.getAllByText('Библиотека').length).toBeGreaterThan(0);
    // Иконки зон — SVG, не эмодзи.
    expect(lib.querySelector('svg')).not.toBeNull();
  });

  it('4. навигация зон работает в web (Планировщик → выбор конструктора)', async () => {
    await resetPlatform();
    const { container } = render(<TrainingScreen />);
    const planner = container.querySelector('.training-hero-zone[data-zone="planner"]') as HTMLElement;
    fireEvent.click(planner);
    expect(screen.getAllByText(/конструкторов/).length).toBeGreaterThan(0);
  });

  it('5. trainAlpha: hex — как было, акцент — rgba', async () => {
    const { trainAlpha, TRAIN_ACCENT_VAR } = await import('../screens/TrainingScreen_parts/nav');
    expect(TRAIN_ACCENT_VAR).toBe('var(--train-accent, #00e68a)');
    expect(trainAlpha('#a78bfa', '55')).toBe('#a78bfa55');
    expect(trainAlpha(TRAIN_ACCENT_VAR, '55')).toBe('rgba(var(--train-accent-rgb, 0,230,138), 0.333)');
  });

  it('6. волна 11: hero «Интеллект» ведёт в дашборд, а не в runtime', async () => {
    setCapacitorNative();
    await resetPlatform();
    const { container } = render(<TrainingScreen />);
    const intel = container.querySelector('.training-hero-zone[data-zone="calculators"]') as HTMLElement;
    expect(intel).not.toBeNull();
    fireEvent.click(intel);
    // Дашборд интеллекта рендерится (заголовок), runtime-зона не открыта.
    expect(screen.getAllByText(/Интеллект тренировки/).length).toBeGreaterThan(0);
    expect(container.querySelector('.train-inteldash')).not.toBeNull();
  });

  it('7. волна 1: ZONES.calculators = 7 студий (HS-1 «Здоровье»), ленты категорий нет', async () => {
    const { ZONES } = await import('../screens/TrainingScreen_parts/nav');
    const calc = ZONES.calculators;
    expect(calc.categories).toBeUndefined();
    expect(calc.tabs).toEqual([
      'diagnostic_studio',
      'biomechanics_lab',
      'load_studio',
      'exercise_studio',
      'joints_studio',
      'recovery_studio',
      'health_studio',
    ]);
  });

  it('8. волна 1: «Анализ силы» из дашборда открывает Студию нагрузки, «← Все студии» возвращает', async () => {
    setCapacitorNative();
    await resetPlatform();
    const { container } = render(<TrainingScreen />);
    const intel = container.querySelector('.training-hero-zone[data-zone="calculators"]') as HTMLElement;
    fireEvent.click(intel);
    expect(container.querySelector('.train-inteldash')).not.toBeNull();
    // Двойной навигации нет: категорий-карточек зоны не рендерим.
    expect(container.querySelector('.tp-tabs-cats')).toBeNull();
    // Уход в студию из реестра (строка «Студия нагрузки») и возврат на дашборд.
    expect(container.querySelector('[data-studio-row="load"]')).not.toBeNull();
    const loadRowBtn = container.querySelector('[data-studio-row="load"] button') as HTMLElement | null;
    expect(loadRowBtn).not.toBeNull();
    fireEvent.click(loadRowBtn as HTMLElement);
    const back = (await screen.findAllByText(/← Все студии/, {}, { timeout: 5000 }))[0] as HTMLElement;
    expect(back).not.toBeNull();
    expect(container.querySelector('.tstudio[data-studio="load"]')).not.toBeNull();
    fireEvent.click(back);
    await waitFor(() => expect(container.querySelector('.train-inteldash')).not.toBeNull(), { timeout: 5000 });
  });
});
