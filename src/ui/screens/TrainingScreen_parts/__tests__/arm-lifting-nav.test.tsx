import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within, waitFor, act } from '@testing-library/react';
import { TrainingScreen } from '../../TrainingScreen';
import { ZONES, zoneForTab } from '../nav';
import { TAB_LABELS } from '../shared';
import { allStudioLegacyTabs } from '../training-studios';

afterEach(() => {
  cleanup();
});

describe('diagnostic studio nav: единый вход вместо шести пилюль', () => {
  it('регистрация: Студия в calculators, легаси-вкладки остаются алиасами', () => {
    expect(ZONES.calculators.tabs).toContain('diagnostic_studio');
    expect(ZONES.calculators.tabs).toContain('health_studio');
    expect(ZONES.calculators.tabs).toHaveLength(7);
    expect(ZONES.calculators.categories).toBeUndefined();
    const all = allStudioLegacyTabs();
    expect(all).toContain('diagnostic_studio');
    expect(all).toContain('arm_lifting_diagnostics');
    expect(all).toContain('bb_diagnostics_hub');
    expect(all).toContain('health_hub');
    expect(zoneForTab('diagnostic_studio')).toBe('calculators');
    expect(zoneForTab('arm_lifting_diagnostics')).toBe('calculators');
    expect(zoneForTab('wl_diagnostics_hub')).toBe('calculators');
    expect(TAB_LABELS['diagnostic_studio']).toContain('Студия диагностики');
    expect(TAB_LABELS['arm_lifting_diagnostics']).toContain('Армлифтинг');
  });

  it('студия открывается из поднава и показывает маршрут', async () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    render(<TrainingScreen />);
    fireEvent.click(document.querySelector('.training-hero-zone[data-zone="calculators"]')!);
    // Дашборд — реестр студий; frozen-строка «Студия диагностики» ведёт в студию.
    const diagRow = document.querySelector('[data-studio-row="diagnostic"]') as HTMLElement | null;
    expect(diagRow).not.toBeNull();
    expect(diagRow!.textContent).toContain('Студия диагностики');
    const openBtn = diagRow!.querySelector('button') as HTMLElement;
    fireEvent.click(openBtn);
    await waitFor(
      () => {
        expect(document.body.textContent).toContain('Маршрут: от факта к действию');
        expect(document.querySelector('[data-testid="diagnostic-studio"]')).toBeTruthy();
      },
      { timeout: 15000 },
    );
  });

  it('старый deep-link arm_lifting_diagnostics открывает студию на направлении «Армлифтинг»', async () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    render(<TrainingScreen />);
    act(() => {
      window.dispatchEvent(new CustomEvent('training-open-tab', { detail: 'arm_lifting_diagnostics' }));
    });
    await waitFor(
      () => {
        const root = document.querySelector('[data-testid="diagnostic-studio"]');
        expect(root).toBeTruthy();
        expect(root?.getAttribute('data-diag-mode')).toBe('armlift');
      },
      { timeout: 15000 },
    );
  });

  it('повторный deep-link и новые id (strongman_diagnostics, diagnostic_studio) синхронизируют уже открытую студию', async () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    render(<TrainingScreen />);
    const fire = (detail: string) =>
      act(() => {
        window.dispatchEvent(new CustomEvent('training-open-tab', { detail }));
      });
    const mode = () => document.querySelector('[data-testid="diagnostic-studio"]')?.getAttribute('data-diag-mode');

    fire('bb_diagnostics');
    await waitFor(() => expect(mode()).toBe('bb'), { timeout: 15000 });
    // Уходим внутри студии на «Маршрут» и повторяем тот же deep-link — он обязан сработать снова.
    fireEvent.click(document.querySelector('[data-diag-tab="overview"]') as Element);
    await waitFor(() => expect(mode()).toBe('overview'));
    fire('bb_diagnostics');
    await waitFor(() => expect(mode()).toBe('bb'));

    fire('strongman_diagnostics');
    await waitFor(() => expect(mode()).toBe('strongman'));

    fire('diagnostic_studio');
    await waitFor(() => expect(mode()).toBe('overview'));
  });

  it('__navigateToTrainingTab и storage-событие ведут легаси-диагностику через нормализацию в студию', async () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    render(<TrainingScreen />);
    const mode = () => document.querySelector('[data-testid="diagnostic-studio"]')?.getAttribute('data-diag-mode');

    act(() => {
      (window as any).__navigateToTrainingTab('bb_diagnostics_hub');
    });
    await waitFor(() => expect(mode()).toBe('bb'), { timeout: 15000 });

    act(() => {
      localStorage.setItem('he_training_tab', 'wl_diagnostics');
      window.dispatchEvent(new StorageEvent('storage', { key: 'he_training_tab', newValue: 'wl_diagnostics' }));
    });
    await waitFor(() => expect(mode()).toBe('wl'));
  });
});
