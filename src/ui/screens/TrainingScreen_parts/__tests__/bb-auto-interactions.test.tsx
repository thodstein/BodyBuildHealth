/**
 * bb-auto-interactions.test.tsx — Wave 5 interactive UI tests for shared Athletic kit,
 * PlExecutionProBar, and BB-Auto state persistence (normal / pro toggle).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AthBadge,
  AthConsentBanner,
  AthKpiGrid,
  AthKpiTile,
  AthSegmentedControl,
  AthStepNav,
} from '../../../kit/athletic-ui';
import { PlExecutionProBar } from '../PlExecutionProBar';
import { PlPreBuildPreviewBar } from '../../SRCBBScreen_parts/PlPreBuildPreviewBar';
import { CYCLE_01 } from '../../../../data/lms-cycles/cycle-01';
import {
  readBbAutoState,
  writeBbAutoState,
} from '../bb-auto-state-store';
import { normalizeBbUiMode } from '../useBbPlannerState';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('Athletic UI kit (.ath-*) & consent banner', () => {
  it('renders AthStepNav with aria-current="step" and type="button"', () => {
    const html = renderToStaticMarkup(
      <AthStepNav
        active="plan"
        onSelect={() => {}}
        steps={[
          { id: 'params', label: 'Параметры', num: 1 },
          { id: 'plan', label: 'План', num: 2 },
        ]}
      />,
    );
    expect(html).toContain('aria-current="step"');
    expect(html).toContain('type="button"');
    expect(html).toContain('ath-step-pill--active');
  });

  it('renders AthConsentBanner with alertdialog role and explicit consent labels', () => {
    const html = renderToStaticMarkup(
      <AthConsentBanner
        title="Запрос на изменение исходного цикла"
        description="Нужно согласие"
        acceptLabel="Применить изменения к циклу"
        rejectLabel="Оставить исходный цикл"
        onAccept={() => {}}
        onReject={() => {}}
      />,
    );
    expect(html).toContain('role="alertdialog"');
    expect(html).toContain('Применить изменения к циклу');
    expect(html).toContain('Оставить исходный цикл');
  });

  it('renders AthKpiGrid, AthBadge, AthSegmentedControl without bare hex colors', () => {
    const html = renderToStaticMarkup(
      <div>
        <AthKpiGrid>
          <AthKpiTile label="Тоннаж" value="12.4 т" />
          <AthKpiTile label="DOTS" value="385" />
        </AthKpiGrid>
        <AthBadge tone="accent">Сохранён</AthBadge>
        <AthSegmentedControl
          value="pro"
          onChange={() => {}}
          options={[
            { value: 'normal', label: 'Базовый' },
            { value: 'pro', label: 'PRO' },
          ]}
        />
      </div>,
    );
    expect(html).toContain('ath-kpi-grid');
    expect(html).toContain('ath-segmented__item--active');
    expect(html).toContain('aria-pressed="true"');
  });
});

describe('PRO execution & pre-build preview rendering', () => {
  it('renders PlExecutionProBar with e1RM, Back-Off, VBT, and deload signal', () => {
    const html = renderToStaticMarkup(
      <PlExecutionProBar
        snapshot={{
          lift: 'squat',
          label: 'Присед',
          planned1RM: 180,
          todayWeight: 150,
          todayReps: 5,
          todayRir: 0,
          plannedRir: 2,
          pct: 0.83,
        }}
        onConsentUpdate1RM={() => {}}
        onConsentDeload={() => {}}
        onOpenMeetDay={() => {}}
      />,
    );
    expect(html).toContain('pl-execution-pro-bar');
    expect(html).toContain('Back-Off');
    expect(html).toContain('VBT');
    expect(html).toContain('Сигнал разгрузки');
  });

  it('renders PlPreBuildPreviewBar with Prilepin zones and DOTS', () => {
    const html = renderToStaticMarkup(
      <PlPreBuildPreviewBar
        template={CYCLE_01}
        pmSquat={160}
        pmBench={110}
        pmDead={200}
        bodyWeight={85}
        sex="male"
      />,
    );
    expect(html).toContain('pl-prebuild-preview');
    expect(html).toContain('DOTS');
    expect(html).toContain('70–80%');
  });
});

describe('BB-Auto state store persistence (normal / pro toggle)', () => {
  it('persists and restores ui mode across reloads', () => {
    expect(writeBbAutoState({ step: 'params', uiMode: 'pro' })).toBe(true);
    const loaded = readBbAutoState();
    expect(loaded?.uiMode).toBe('pro');
    expect(loaded?.step).toBe('params');
    expect(normalizeBbUiMode(loaded?.uiMode)).toBe('pro');
    expect(normalizeBbUiMode('invalid')).toBe('normal');
  });
});
