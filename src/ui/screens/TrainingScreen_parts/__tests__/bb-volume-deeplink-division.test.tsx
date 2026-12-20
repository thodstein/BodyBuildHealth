/**
 * bb-volume-deeplink-division.test.tsx — контекст дивизиона для Объём-хаба из BB-хаба.
 *
 *  - строка `'volume_hub'` открывает глобальный хаб без калибровки (популяционные ориентиры);
 *  - объект `{ tab: 'volume_hub', division: 'bb' }` (клик «📐 Объём-хаб» в 6-м табе
 *    `BbVolumeTab`) открывает хаб с `division="bb"` — применяется личная MEV-калибровка;
 *  - division валидируется ('bb' | 'pl' | 'general'), к другим вкладкам не прилипает;
 *  - уход с вкладки/повторный обычный вход/initialSubTab='volume_hub' сбрасывают контекст.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TrainingScreen } from '../../TrainingScreen';
import { BbVolumeTab } from '../bb-hub-volume-tab';
import { dispatchTrainingOpenTab, parseTrainingOpenTabDetail } from '../training-open-tab';
import {
  clearMEVCalibration,
  saveMEVCalibration,
  type MEVCalibration,
} from '../../../../engines/bb/bb-mev-calibration.engine';
import type { VolumeRecoveryPanel } from '../../../../engines/bb/bb-volume-recovery.engine';
import type { CorrectionEffectView } from '../../../../engines/bb/bb-diag-effect.engine';

const MEV_KEY = 'he_bb_mev_calibration';

const CAL: MEVCalibration = {
  id: 'mev-volume-deeplink',
  level: 'intermediate',
  startedAt: '2026-01-01T00:00:00.000Z',
  startSetsByMuscle: { chest: 6, back: 8 },
  weeks: [],
  resolvedAt: '2026-01-08T00:00:00.000Z',
  userMevByMuscle: { chest: 4 },
  userMrvByMuscle: { chest: 16 },
};

const chestCardText = (container: HTMLElement): string =>
  container.querySelector('[data-v="per-muscle-card"]')?.textContent ?? '';

const fireOpenTab = (detail: unknown) => {
  act(() => {
    window.dispatchEvent(new CustomEvent('training-open-tab', { detail }));
  });
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.removeItem(MEV_KEY);
});

afterEach(() => {
  cleanup();
  clearMEVCalibration();
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('parseTrainingOpenTabDetail — формат detail training-open-tab', () => {
  it('строка остаётся строкой без контекста', () => {
    expect(parseTrainingOpenTabDetail('volume_hub')).toEqual({ tab: 'volume_hub', division: undefined });
    expect(parseTrainingOpenTabDetail('runtime')).toEqual({ tab: 'runtime', division: undefined });
    expect(parseTrainingOpenTabDetail('bb_diagnostics_hub')).toEqual({
      tab: 'bb_diagnostics_hub',
      division: undefined,
    });
  });

  it('объект: division валидируется и учитывается только для volume_hub', () => {
    expect(parseTrainingOpenTabDetail({ tab: 'volume_hub', division: 'bb' })).toEqual({
      tab: 'volume_hub',
      division: 'bb',
    });
    expect(parseTrainingOpenTabDetail({ tab: 'volume_hub', division: 'pl' })).toEqual({
      tab: 'volume_hub',
      division: 'pl',
    });
    expect(parseTrainingOpenTabDetail({ tab: 'volume_hub', division: 'general' })).toEqual({
      tab: 'volume_hub',
      division: 'general',
    });
    expect(parseTrainingOpenTabDetail({ tab: 'volume_hub', division: 'xx' })).toEqual({
      tab: 'volume_hub',
      division: undefined,
    });
    expect(parseTrainingOpenTabDetail({ tab: 'volume_hub', division: 7 })).toEqual({
      tab: 'volume_hub',
      division: undefined,
    });
    expect(parseTrainingOpenTabDetail({ tab: 'volume_hub' })).toEqual({
      tab: 'volume_hub',
      division: undefined,
    });
    // Другие вкладки не получают контекст (и не ломаются).
    expect(parseTrainingOpenTabDetail({ tab: 'diary', division: 'bb' })).toEqual({
      tab: 'diary',
      division: undefined,
    });
    expect(parseTrainingOpenTabDetail({ tab: 'runtime' })).toEqual({ tab: 'runtime', division: undefined });
  });

  it('мусор игнорируется', () => {
    expect(parseTrainingOpenTabDetail(undefined)).toEqual({ tab: null, division: undefined });
    expect(parseTrainingOpenTabDetail(null)).toEqual({ tab: null, division: undefined });
    expect(parseTrainingOpenTabDetail('')).toEqual({ tab: null, division: undefined });
    expect(parseTrainingOpenTabDetail({})).toEqual({ tab: null, division: undefined });
    expect(parseTrainingOpenTabDetail({ tab: 42 })).toEqual({ tab: null, division: undefined });
    expect(parseTrainingOpenTabDetail(42)).toEqual({ tab: null, division: undefined });
  });

  it('dispatchTrainingOpenTab шлёт training-open-tab с тем же detail', () => {
    const spy = vi.fn();
    window.addEventListener('training-open-tab', spy as EventListener);
    try {
      dispatchTrainingOpenTab({ tab: 'volume_hub', division: 'bb' });
      expect(spy).toHaveBeenCalledTimes(1);
      expect((spy.mock.calls[0][0] as CustomEvent).detail).toEqual({ tab: 'volume_hub', division: 'bb' });
    } finally {
      window.removeEventListener('training-open-tab', spy as EventListener);
    }
  });
});

describe('BbVolumeTab — deep-link «📐 Объём-хаб» с контекстом BB', () => {
  it('volume_hub шлёт объект {tab, division: bb}; остальные цели идут строкой через onGoScreen', () => {
    const onGoScreen = vi.fn();
    const events: unknown[] = [];
    const listener = (e: Event) => events.push((e as CustomEvent).detail);
    window.addEventListener('training-open-tab', listener);
    try {
      const { container } = render(
        <BbVolumeTab
          panel={{ chips: [], limiter: null, advice: [], hasVolume: false, rows: [] } as unknown as VolumeRecoveryPanel}
          effect={{ status: 'no_injection', text: '', rows: [] } as unknown as CorrectionEffectView}
          level="intermediate"
          zoneLabel={(z) => z}
          onGoScreen={onGoScreen}
        />,
      );
      fireEvent.click(container.querySelector('[data-bb="vr-link"][data-target="volume_hub"]') as Element);
      expect(events).toEqual([{ tab: 'volume_hub', division: 'bb' }]);
      expect(onGoScreen).not.toHaveBeenCalled();

      fireEvent.click(container.querySelector('[data-bb="vr-link"][data-target="joints_ortho"]') as Element);
      expect(onGoScreen).toHaveBeenCalledWith('joints_ortho');
      expect(events).toHaveLength(1);
    } finally {
      window.removeEventListener('training-open-tab', listener);
    }
  });
});

describe('TrainingScreen — division Объём-хаба по deep-link', () => {
  it('строка → популяционный хаб; объект с division bb → личная калибровка; повторный вход/уход сбрасывают', async () => {
    saveMEVCalibration(CAL);
    const { container } = render(<TrainingScreen />);

    fireOpenTab('volume_hub');
    await waitFor(() => expect(container.querySelector('[data-v="per-muscle-card"]')).toBeTruthy(), {
      timeout: 15000,
    });
    expect(chestCardText(container)).toContain('MRV 20');
    expect(chestCardText(container)).not.toContain('MRV 16');

    fireOpenTab({ tab: 'volume_hub', division: 'bb' });
    await waitFor(() => expect(chestCardText(container)).toContain('MRV 16'));
    expect(chestCardText(container)).toContain('MRV 16');

    // Повторный обычный вход строкой без контекста — снова популяционные ориентиры.
    fireOpenTab('volume_hub');
    await waitFor(() => expect(chestCardText(container)).toContain('MRV 20'));
    expect(chestCardText(container)).not.toContain('MRV 16');

    // Уход с вкладки прямым setTab («← К дашборду») и обычный возврат — контекст не «залипает».
    fireOpenTab({ tab: 'volume_hub', division: 'bb' });
    await waitFor(() => expect(chestCardText(container)).toContain('MRV 16'));
    fireEvent.click(screen.getByText('← К дашборду'));
    await waitFor(() => expect(container.querySelector('[data-v="per-muscle-card"]')).toBeNull());
    fireOpenTab('volume_hub');
    await waitFor(() => expect(container.querySelector('[data-v="per-muscle-card"]')).toBeTruthy());
    expect(chestCardText(container)).toContain('MRV 20');
    expect(chestCardText(container)).not.toContain('MRV 16');

    // Невалидный division не включает калибровку и сбрасывает контекст.
    fireOpenTab({ tab: 'volume_hub', division: 'bb' });
    await waitFor(() => expect(chestCardText(container)).toContain('MRV 16'));
    fireOpenTab({ tab: 'volume_hub', division: 'bogus' });
    await waitFor(() => expect(chestCardText(container)).toContain('MRV 20'));
    expect(chestCardText(container)).not.toContain('MRV 16');
  });

  it("initialSubTab='volume_hub' открывает популяционный хаб без калибровки", async () => {
    saveMEVCalibration(CAL);
    const { container } = render(<TrainingScreen initialSubTab="volume_hub" />);
    await waitFor(() => expect(container.querySelector('[data-v="per-muscle-card"]')).toBeTruthy(), {
      timeout: 15000,
    });
    expect(chestCardText(container)).toContain('MRV 20');
    expect(chestCardText(container)).not.toContain('MRV 16');
  });
});
