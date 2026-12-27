import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { VideoLabHub } from '../VideoLabHub';
import { VideoHubLinkCard } from '../VideoHubLinkCard';
import {
  VIDEO_HUB_CONTEXT_KEY,
  VIDEO_HUB_LATEST_KEY,
  openVideoLabHub,
  publishVideoHubResult,
  readLatestVideoHubResult,
} from '../../../../engines/cv/video-hub-bridge';

describe('VideoLabHub & VideoHubBridge', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders ONE unified VideoAnalysisStage and switches across all 8 sports', () => {
    const { container } = render(<VideoLabHub />);
    expect(screen.getByTestId('video-lab-hub')).toBeTruthy();
    expect(container.querySelectorAll('[data-testid="video-lab-stage"]').length).toBe(1);

    const sports = ['pl', 'vbt', 'wl', 'bb', 'sm', 'arm', 'armlift', 'ortho'];
    for (const s of sports) {
      const btn = container.querySelector(`[data-video-lab-sport="${s}"]`) as HTMLButtonElement;
      expect(btn).not.toBeNull();
      fireEvent.click(btn);
      expect(btn.getAttribute('aria-pressed')).toBe('true');
      // Still strictly ONE unified video instrument
      expect(container.querySelectorAll('[data-testid="video-lab-stage"]').length).toBe(1);
    }
  });

  it('consumes deep-link context and renders return button', () => {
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

    render(<VideoLabHub />);
    expect(localStorage.getItem(VIDEO_HUB_CONTEXT_KEY)).toBeNull();
    expect(document.querySelector('[data-video-lab-sport="wl"]')?.getAttribute('aria-pressed')).toBe('true');
    const backBtn = screen.getByTestId('video-lab-return');
    expect(backBtn.textContent).toContain('ТА-диагностику');

    fireEvent.click(backBtn);
    expect(dispatched.some((e) => e.detail?.tab === 'wl_diagnostics_hub')).toBe(true);
    window.removeEventListener('training-open-tab', onOpen);
  });

  it('embedded-режим: скрывает дублирующую шапку, сохраняет video-lab-hub и единый stage', () => {
    const { container, unmount } = render(<VideoLabHub embedded />);
    const root = screen.getByTestId('video-lab-hub');
    expect(root.getAttribute('data-embedded')).toBe('true');
    expect(container.querySelectorAll('[data-testid="video-lab-stage"]').length).toBe(1);
    expect(screen.getByTestId('video-lab-sports')).toBeTruthy();
    expect(screen.queryByText(/Единый видео-инструмент для всех хабов/)).toBeNull();
    unmount();

    // Внешнее поведение по умолчанию (без embedded) не меняется — шапка на месте.
    render(<VideoLabHub />);
    expect(screen.getByTestId('video-lab-hub').getAttribute('data-embedded')).toBeNull();
    expect(screen.getByText(/Единый видео-инструмент для всех хабов/)).toBeTruthy();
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
        ts: Date.now(),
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
