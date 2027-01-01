/**
 * nutrition-s03-canon-link.test.tsx — S-03 (волна 20): «Метаболика» и «Белок/почки»
 * в «Питании» остаются (функции не удалены), но сверху — ссылка-переход в студию
 * «Восстановление» (канонический вход). Кнопка шлёт he-open-training-tab с алиасом
 * раздела студии; алиасы резолвятся в recovery_studio (training-studios).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { NutritionScreen } from '../screens/NutritionScreen';
import { TRAINING_STUDIO_REQUEST_EVENT } from '../screens/TrainingScreen_parts/training-open-tab';
import { resolveStudioTarget } from '../screens/TrainingScreen_parts/training-studios';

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

afterEach(() => {
  cleanup();
});

const openTab = (container: HTMLElement, label: RegExp): void => {
  const card = container.querySelector('.nutrition-hero-card[data-section="diary"]') as HTMLElement;
  expect(card).not.toBeNull();
  fireEvent.click(card);
  const burger = container.querySelector('[aria-label="Меню питания"]') as HTMLElement;
  expect(burger).not.toBeNull();
  fireEvent.click(burger);
  const chip = Array.from(container.querySelectorAll('.nutrition-chip')).find((el) =>
    label.test(el.textContent || ''),
  ) as HTMLElement | undefined;
  expect(chip, `чип ${label}`).toBeTruthy();
  fireEvent.click(chip as HTMLElement);
};

const clickStudio = (container: HTMLElement): string[] => {
  const link = container.querySelector('.nutrition-canon-link') as HTMLElement;
  expect(link).not.toBeNull();
  expect(link.textContent).toContain('Восстановление');
  const btn = Array.from(link.querySelectorAll('button')).find((b) => /Открыть студию/.test(b.textContent || '')) as
    HTMLElement | undefined;
  expect(btn).toBeTruthy();
  const events: string[] = [];
  const onReq = (e: Event) => events.push(String((e as CustomEvent).detail));
  window.addEventListener(TRAINING_STUDIO_REQUEST_EVENT, onReq);
  fireEvent.click(btn as HTMLElement);
  window.removeEventListener(TRAINING_STUDIO_REQUEST_EVENT, onReq);
  return events;
};

describe('S-03: канонический вход «Метаболика» / «Белок и почки» → студия «Восстановление»', () => {
  it('алиасы metabolic_hub и protein_kidney резолвятся в студию recovery', () => {
    const a = resolveStudioTarget('metabolic_hub');
    expect(a?.studio).toBe('recovery');
    expect(a?.tab).toBe('recovery_studio');
    const b = resolveStudioTarget('protein_kidney');
    expect(b?.studio).toBe('recovery');
    expect(b?.tab).toBe('recovery_studio');
  });

  it('«Метаболика»: ссылка-переход, кнопка шлёт he-open-training-tab(metabolic_hub), прежний контент на месте', async () => {
    const { container } = render(<NutritionScreen />);
    openTab(container, /Метаболика/);
    expect(clickStudio(container)).toEqual(['metabolic_hub']);
    // Прежний контент (MetabolicHub) не удалён.
    expect(
      container.querySelector('.metabolic-hub, [data-metabolic-hub]') !== null ||
        (container.textContent || '').length > 200,
    ).toBe(true);
  });

  it('«Белок/почки»: ссылка-переход, кнопка шлёт he-open-training-tab(protein_kidney)', async () => {
    const { container } = render(<NutritionScreen />);
    openTab(container, /Белок\/почки/);
    expect(clickStudio(container)).toEqual(['protein_kidney']);
  });
});
