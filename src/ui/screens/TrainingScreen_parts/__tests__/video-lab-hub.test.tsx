import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { BiomechanicsLabHub } from '../BiomechanicsLabHub';
import { VideoHubLinkCard } from '../VideoHubLinkCard';
import {
  VIDEO_HUB_CONTEXT_KEY,
  VIDEO_HUB_LATEST_KEY,
  openVideoLabHub,
  publishVideoHubResult,
  readLatestVideoHubResult,
} from '../../../../engines/cv/video-hub-bridge';
import { VIDEO_PRO_SESSIONS_KEY } from '../../../../engines/cv/video-session-store';

vi.mock('three', async () => {
  const actual = await vi.importActual<any>('three');
  return {
    ...actual,
    WebGLRenderer: class {
      constructor() {
        throw new Error('WebGL unavailable in jsdom');
      }
    },
  };
});

describe('Unified Video Studio (ex-VideoLabHub) & VideoHubBridge', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders all 8 sports and ONE unified VideoAnalysisStage inside BiomechanicsLabHub', () => {
    const { container } = render(<BiomechanicsLabHub initialSection="video" />);
    expect(screen.getByTestId('biomech-sport-bridge')).toBeTruthy();
    expect(screen.queryByTestId('biomech-video-mode-lab')).toBeNull();

    // Expand PRO 8-sport stage (ZNCC plate tracking + hub bridge)
    fireEvent.click(screen.getByTestId('biomech-pro-stage-toggle'));
    expect(container.querySelectorAll('[data-testid="video-lab-stage"]').length).toBe(1);

    const sports = ['pl', 'vbt', 'wl', 'bb', 'sm', 'arm', 'armlift', 'ortho'];
    for (const s of sports) {
      const btn = container.querySelector(`[data-video-lab-sport="${s}"]`) as HTMLButtonElement;
      expect(btn).not.toBeNull();
      fireEvent.click(btn);
      expect(btn.getAttribute('aria-pressed')).toBe('true');
      expect(container.querySelectorAll('[data-testid="video-lab-stage"]').length).toBe(1);
    }
  });

  it('consumes deep-link context, opens PRO stage automatically, and renders return button', () => {
    const dispatched: Array<CustomEvent> = [];
    const onOpen = (e: Event) => dispatched.push(e as CustomEvent);
    window.addEventListener('training-open-tab', onOpen);

    openVideoLabHub({
      sport: 'wl',
      lift: 'snatch',
      returnTab: 'wl_diagnostics_hub',
      returnLabel: 'ТА-диагностику',
    });
    expect(dispatched.some((e) => e.detail?.tab === 'video_lab_hub')).toBe(true);
    expect(localStorage.getItem(VIDEO_HUB_CONTEXT_KEY)).toBeTruthy();

    render(<BiomechanicsLabHub initialSection="video" />);
    expect(localStorage.getItem(VIDEO_HUB_CONTEXT_KEY)).toBeNull();
    expect(document.querySelector('[data-video-lab-sport="wl"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('video-lab-stage')).toBeTruthy();
    const backBtn = screen.getByTestId('video-lab-return');
    expect(backBtn.textContent).toContain('ТА-диагностику');

    fireEvent.click(backBtn);
    expect(dispatched.some((e) => e.detail?.tab === 'wl_diagnostics_hub')).toBe(true);
    window.removeEventListener('training-open-tab', onOpen);
  });

  it('supports manual speed/angle quick entry and session archive deletion', () => {
    localStorage.setItem(
      VIDEO_PRO_SESSIONS_KEY,
      JSON.stringify([
        {
          id: 'sess-1',
          ts: 1735400000000,
          lift: 'squat',
          score: 88,
          grade: 'PRO',
          vmax: 0.72,
          vMean: 0.58,
          xLoopCm: 2.5,
          romCm: 55,
          velocityLossPct: 12,
          repsCount: 3,
          kneeMinDeg: 85,
          elbowAvgDeg: null,
          topFaults: [],
          trail: [],
        },
      ]),
    );
    render(<BiomechanicsLabHub initialSection="video" />);
    expect(screen.getByTestId('biomech-session-archive').textContent).toContain('88/100');

    const delBtn = screen.getByLabelText('Удалить разбор');
    fireEvent.click(delBtn);
    expect(screen.getByTestId('biomech-session-archive').textContent).not.toContain('88/100');

    const velInput = screen.getByPlaceholderText('0.52');
    fireEvent.change(velInput, { target: { value: '0.64' } });
    fireEvent.click(screen.getByTestId('biomech-manual-apply'));
    expect(readLatestVideoHubResult('pl')?.barVelocity).toBe(0.64);
  });

  it('publishes result to video hub store, legacy he_cv_reports, and notifies VideoHubLinkCard', () => {
    const onSync = vi.fn();
    render(
      <VideoHubLinkCard
        sport="vbt"
        lift="squat"
        returnTab="strength_analysis"
        returnLabel="Анализ силы"
        onSyncResult={onSync}
      />,
    );

    act(() => {
      publishVideoHubResult({
        ts: 1735400000000,
        sport: 'vbt',
        lift: 'squat',
        measured: true,
        score: 91,
        grade: 'PRO',
        barVelocity: 0.78,
        meanConcentricMs: 0.64,
        barXLoopCm: 2.8,
        romCm: 58,
      });
    });

    expect(onSync).toHaveBeenCalledTimes(1);
    expect(readLatestVideoHubResult('vbt')?.barVelocity).toBe(0.78);
    expect(localStorage.getItem(VIDEO_HUB_LATEST_KEY)).toBeTruthy();
    const legacy = JSON.parse(localStorage.getItem('he_cv_reports') || '[]');
    expect(legacy[0]?.result?.measured).toBe(true);
    expect(legacy[0]?.result?.barVelocity).toBe(0.78);
    expect(screen.getByText(/vmax 0\.78 м\/с/)).toBeTruthy();
  });
});
