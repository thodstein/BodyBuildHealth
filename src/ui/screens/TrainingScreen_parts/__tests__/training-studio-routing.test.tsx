import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

vi.mock('../../../../engines/pro/intel-signals.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/pro/intel-signals.engine')>();
  return {
    ...actual,
    collectIntelSignals: () => ({
      acwrRatio: 1.42,
      acwrZone: 'caution',
      readinessRecovery: 64,
      strengthTotalKg: 480,
      strengthDots: 312,
      jointPainMax: 6,
      jointPhase: 'acute',
      jointName: 'колено',
      qualityScore: 78,
      volumeSets: 12,
      volumeTonnageKg: 4200,
      tempoLabel: '3-1-1-0',
      periodMode: 'Дизайнер',
      metabolicKcal: 2450,
      metabolicWaterMl: 2100,
      bbWeakCount: null,
      armWeakCount: null,
      armliftActiveCount: null,
      wlWeakCount: null,
      smWeakCount: null,
      labSelectedCount: 1,
      mixSavedCount: 2,
    }),
    readHubBadgeMap: () => ({}),
  };
});

vi.mock('../UnifiedIntelligenceHub', () => ({
  UnifiedIntelligenceHub: () => <div data-testid="mock-intel">mock-intel</div>,
}));
vi.mock('../StrengthAnalysisHub', () => ({
  StrengthAnalysisHub: ({ initialMode }: { initialMode?: string }) => (
    <div data-testid="mock-strength" data-mode={initialMode || ''}>
      mock-strength
    </div>
  ),
}));
vi.mock('../VolumeHub', () => ({
  VolumeHub: ({ initialMode, division }: { initialMode?: string; division?: string }) => (
    <div data-testid="mock-volume" data-mode={initialMode || ''} data-division={division || ''}>
      mock-volume
    </div>
  ),
}));
vi.mock('../QualityHub', () => ({
  QualityHub: () => <div data-testid="mock-quality">mock-quality</div>,
}));
vi.mock('../PeriodizationHub', () => ({
  PeriodizationHub: ({ initialMode }: { initialMode?: string }) => (
    <div data-testid="mock-period" data-mode={initialMode || ''}>
      mock-period
    </div>
  ),
}));
vi.mock('../ExerciseLabMerged', () => ({
  default: () => <div data-testid="mock-exercise">mock-exercise</div>,
}));
vi.mock('../TempoTab', () => ({
  TempoTab: () => <div data-testid="mock-tempo">mock-tempo</div>,
}));
vi.mock('../JointMasterCard', () => ({
  JointMasterCard: () => <div data-testid="mock-joints">mock-joints</div>,
}));
vi.mock('../StudioRecoveryMetabolicSection', () => ({
  default: () => <div data-testid="mock-metabolic">mock-metabolic</div>,
}));
vi.mock('../StudioProteinKidneySection', () => ({
  default: () => <div data-testid="mock-kidney">mock-kidney</div>,
}));
vi.mock('../StudioPeriMealSection', () => ({
  default: () => <div data-testid="mock-peri">mock-peri</div>,
}));
vi.mock('../MixHub', () => ({
  MixHub: ({ initialMode }: { initialMode?: string }) => (
    <div data-testid="mock-mix" data-mode={initialMode || ''}>
      mock-mix
    </div>
  ),
}));
vi.mock('../DiagnosticStudioHub', () => ({
  DiagnosticStudioHub: ({ initialMode }: { initialMode?: string }) => (
    <div data-testid="mock-diag" data-mode={initialMode || ''}>
      mock-diag
    </div>
  ),
}));
vi.mock('../BiomechanicsLabHub', () => ({
  BiomechanicsLabHub: ({ initialSection }: { initialSection?: string }) => (
    <div data-testid="mock-biomech" data-section={initialSection || ''}>
      mock-biomech
    </div>
  ),
}));

import { TrainingScreen } from '../../TrainingScreen';
import { ZONES, zoneForTab } from '../nav';
import { allStudioLegacyTabs, isNewStudioTab } from '../training-studios';

function openTab(detail: string | { tab: string; division?: string }) {
  fireEvent(window, new CustomEvent('training-open-tab', { detail }));
}

function activePanel(): HTMLElement | null {
  const panels = Array.from(document.querySelectorAll('.tstudio-stage-panel')) as HTMLElement[];
  return panels.find((p) => !p.hidden && p.id.includes('panel')) || null;
}

async function expectSection(studio: string, section: string) {
  await waitFor(
    () => {
      const panel = document.getElementById(`tstudio-panel-${studio}-${section}`);
      expect(panel).not.toBeNull();
      expect(panel!.hidden).toBe(false);
    },
    { timeout: 5000 },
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
  vi.clearAllMocks();
});

describe('nav / зона студий', () => {
  it('zonaForTab: все алиасы студий и новые табы → calculators (включая calc_vbt, load_safety, rir_forecast_hub)', () => {
    for (const t of allStudioLegacyTabs()) {
      expect(zoneForTab(t as any), t).toBe('calculators');
    }
    for (const t of ['calc_vbt', 'load_safety', 'pri_reppat', 'tools_hub', 'rir_forecast_hub']) {
      expect(zoneForTab(t as any), t).toBe('calculators');
    }
    expect(ZONES.calculators.tabs).toHaveLength(7);
    expect(
      ZONES.calculators.tabs.every((t) => isNewStudioTab(t) || ['diagnostic_studio', 'biomechanics_lab'].includes(t)),
    ).toBe(true);
    expect(ZONES.calculators.categories).toBeUndefined();
  });
});

describe('TrainingScreen — deep-link в новые студии через training-open-tab', () => {
  it('все алиасы открывают нужную студию/раздел/режим', async () => {
    localStorage.removeItem('he_studio_nav_v1');
    const { container } = render(<TrainingScreen />);
    const seq: Array<[string, string, string, string?]> = [
      ['intelligence_hub', 'load', 'intelligence'],
      ['calc_vbt', 'load', 'strength', 'vbt'],
      ['calc_1rm', 'load', 'strength', '1rm'],
      ['rel_strength', 'load', 'strength', 'relstrength'],
      ['pl_norms', 'load', 'strength', 'norms'],
      ['strength', 'load', 'strength', 'analytics'],
      ['tonnage', 'load', 'volume', 'tonnage'],
      ['calc_plates', 'load', 'volume', 'plates'],
      ['calc_mrv', 'load', 'volume', 'volume'],
      ['quality_hub', 'load', 'quality'],
      ['taper_planner', 'load', 'periodization', 'taper'],
      ['split_gen', 'load', 'periodization', 'splits'],
      ['peaking', 'load', 'periodization', 'taper'],
      ['calc_taper', 'load', 'periodization', 'taper'],
      ['exercise_lab', 'exercise', 'exercise'],
      ['tempo', 'exercise', 'tempo'],
      ['joints_ortho', 'joints', 'joints'],
      ['joint_health', 'joints', 'joints'],
      ['metabolic_hub', 'recovery', 'metabolic'],
      ['protein_kidney', 'recovery', 'protein_kidney'],
      ['proteinkidney', 'recovery', 'protein_kidney'],
      ['peri', 'recovery', 'peri'],
      ['preworkout', 'recovery', 'peri'],
      ['postworkout', 'recovery', 'peri'],
      ['mix_hub', 'recovery', 'mix', 'training'],
      ['mix_presets', 'recovery', 'mix', 'health'],
    ];
    for (const [alias, studio, section, mode] of seq) {
      openTab(alias);
      await expectSection(studio, section);
      expect(container.querySelector(`.tstudio[data-studio="${studio}"]`)).not.toBeNull();
      if (mode) {
        const testIds: Record<string, string> = {
          strength: 'mock-strength',
          volume: 'mock-volume',
          periodization: 'mock-period',
          mix: 'mock-mix',
        };
        const id = testIds[section];
        if (id) {
          const el = await screen.findByTestId(id);
          expect(el.getAttribute('data-mode'), alias).toBe(mode);
        }
      }
    }
  });

  it('volume_hub с division из события передаёт division в Объём', async () => {
    render(<TrainingScreen />);
    openTab({ tab: 'volume_hub', division: 'bb' });
    await expectSection('load', 'volume');
    const vol = await screen.findByTestId('mock-volume');
    expect(vol.getAttribute('data-division')).toBe('bb');
    expect(vol.getAttribute('data-mode')).toBe('volume');
  });

  it('frozen-пути не изменились: diagnostic_studio → Диагностика, biomechanics_lab → Биомеханика', async () => {
    const { container } = render(<TrainingScreen />);
    openTab('diagnostic_studio');
    const diag = await screen.findByTestId('mock-diag');
    expect(diag.getAttribute('data-mode')).toBe('overview');
    expect(container.querySelector('.tstudio')).toBeNull();
    openTab('video_lab');
    const bio = await screen.findByTestId('mock-biomech');
    expect(bio.getAttribute('data-section')).toBe('video');
  });

  it('на входе в зону нет двойной навигации (.tp-tabs-cats отсутствует)', async () => {
    const { container } = render(<TrainingScreen />);
    openTab('load_studio');
    await waitFor(() => expect(container.querySelector('.tstudio')).not.toBeNull());
    expect(container.querySelector('.tp-tabs-cats')).toBeNull();
    expect(container.querySelector('.ds-root, .ds-shell')).toBeNull();
  });

  it('режим маршрута не «протекает» в чужой раздел студии при переключении вкладок', async () => {
    localStorage.removeItem('he_studio_nav_v1');
    render(<TrainingScreen />);
    // volume_hub → раздел «Объём» с режимом 'volume'.
    openTab('volume_hub');
    await expectSection('load', 'volume');
    expect((await screen.findByTestId('mock-volume')).getAttribute('data-mode')).toBe('volume');

    // Переход в «Силу» той же студии: у StrengthAnalysisHub свой словарь режимов —
    // чужой 'volume' не должен туда попадать (иначе MODE_DEFS.find(...)! падал).
    fireEvent.click(document.querySelector('#tstudio-tab-load-strength') as HTMLElement);
    await expectSection('load', 'strength');
    expect((await screen.findByTestId('mock-strength')).getAttribute('data-mode')).toBe('1rm');

    // «Периодизация» — тоже дефолтный 'designer', а не 'volume'.
    fireEvent.click(document.querySelector('#tstudio-tab-load-periodization') as HTMLElement);
    await expectSection('load', 'periodization');
    expect((await screen.findByTestId('mock-period')).getAttribute('data-mode')).toBe('designer');
  });

  it('выход из зоны и повторный вход показывают реестр студий, а не старую студию', async () => {
    localStorage.removeItem('he_studio_nav_v1');
    const { container } = render(<TrainingScreen />);
    openTab('intelligence_hub');
    await expectSection('load', 'intelligence');

    // «← На главную» в шапке зоны → hero; затем снова зона «Интеллект тренировки».
    fireEvent.click(container.querySelector('.tp-tabs-back') as HTMLElement);
    await waitFor(() => expect(container.querySelector('.training-hero-zone[data-zone="calculators"]')).not.toBeNull());
    fireEvent.click(container.querySelector('.training-hero-zone[data-zone="calculators"]') as HTMLElement);
    await waitFor(
      () => {
        expect(container.querySelector('[data-studio-row="load"]')).not.toBeNull();
      },
      { timeout: 5000 },
    );
    expect(container.querySelector('.tstudio-stage-panel')).toBeNull();
  });
});
