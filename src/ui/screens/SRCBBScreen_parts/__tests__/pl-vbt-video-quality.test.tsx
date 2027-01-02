/**
 * pl-vbt-video-quality.test.tsx — V-04: скорость и качество трекинга из видео подхода
 * попадают в VBT-контур плеера (`adviseVBTNextSet`).
 *
 * Обещания:
 *  • низкое качество трекинга (< 0.7 доли кадров с треком грифа) → Velocity Loss игнорируется
 *    в решении (зоны скорости остаются), в карточке честная пометка, «СТОП» не показывается;
 *  • высокое качество → VL принимается, вес снижается по порогу;
 *  • ручная правка скорости снимает метку видео — значение снова считается ручным (VL ok).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('../../TrainingScreen_parts/VideoAnalysisStage', () => ({
  VideoAnalysisStage: ({
    onAnalyzed,
    onClose,
  }: {
    onAnalyzed?: (m: unknown, fileName?: string) => void;
    onClose?: () => void;
  }) => {
    const frames = (tracked: number) =>
      Array.from({ length: 10 }, (_, i) => ({ barNorm: i < tracked ? { x: 0.5, y: 0.5 } : null }));
    return (
      <div data-testid="video-stage">
        <button
          type="button"
          data-testid="stage-analyze-ok"
          onClick={() =>
            onAnalyzed?.(
              { meanConcentricMs: 0.5, barVelocity: 0.6, velocityLossPct: 24, frames: frames(10) },
              'set.mp4',
            )
          }
        >
          ok
        </button>
        <button
          type="button"
          data-testid="stage-analyze-low"
          onClick={() =>
            onAnalyzed?.({ meanConcentricMs: 0.5, barVelocity: 0.6, velocityLossPct: 24, frames: frames(2) }, 'set.mp4')
          }
        >
          low
        </button>
        <button type="button" data-testid="stage-close" onClick={() => onClose?.()}>
          close
        </button>
      </div>
    );
  },
}));

import { SessionPlayer, type PlayerDay } from '../SessionPlayer';
import { PLSetVideoButton } from '../PLSetVideoButton';
import { PL_SET_VIDEO_KEY, serializeSetVideoStore, setVideoKey } from '../../../../engines/lms/pl-set-video.engine';
import { localIsoDate } from '../../../../core/local-date';

const day = (weights: number[] = [100, 100, 100]): PlayerDay => ({
  label: 'День 1 · присед',
  exercises: [
    {
      name: 'Присед',
      group: 'legs',
      load: 'Тяжелая',
      restSec: 180,
      targetSets: weights.map((w) => ({ weight: w, reps: 5, rir: 2 })),
    } as never,
  ],
});

const openMain = () => {
  fireEvent.click(screen.getByText('Начать тренировку'));
  fireEvent.click(screen.getByText('🚀 К основной части'));
};

const seedSetVideos = (sets: number[]) => {
  const d = localIsoDate();
  const items = sets.map((n) => ({
    key: setVideoKey(d, 'Присед', n),
    uri: `file:///set-${n}.mp4`,
    date: d,
    exercise: 'Присед',
    setNumber: n,
    source: 'recorded' as const,
    createdAt: '2027-01-02T10:00:00.000Z',
  }));
  localStorage.setItem(PL_SET_VIDEO_KEY, serializeSetVideoStore({ version: 1, items }));
};

const setVelInput = (idx: number, value: string) => {
  const inputs = screen.getAllByLabelText('скорость м/с') as HTMLInputElement[];
  fireEvent.change(inputs[idx], { target: { value } });
  fireEvent.blur(inputs[idx]);
};

const analyzeSet = (setIdx: number, quality: 'ok' | 'low') => {
  const btns = document.querySelectorAll('[data-pl="set-video-analyze"]');
  fireEvent.click(btns[setIdx] as HTMLElement);
  fireEvent.click(screen.getByTestId(quality === 'ok' ? 'stage-analyze-ok' : 'stage-analyze-low'));
  fireEvent.click(screen.getByTestId('stage-close'));
};

describe('SessionPlayer — VBT: качество трекинга из видео подхода (V-04)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('низкое качество из видео → VL игнорируется: нет «СТОП», есть пометка и hold', () => {
    seedSetVideos([1]);
    render(<SessionPlayer days={[day()]} weekNumber={1} focus="PL" />);
    openMain();
    analyzeSet(0, 'low');

    const note = document.querySelector('[data-pl="set-video-note"]');
    expect(note?.textContent).toMatch(/Скорость из видео 0\.50 м\/с/);
    expect(note?.textContent).toMatch(/низкое качество трекинга — VL не учитывается/);
    const velInputs = screen.getAllByLabelText('скорость м/с') as HTMLInputElement[];
    expect(velInputs[0].value).toBe('0.5');

    setVelInput(1, '0.38');
    const advice = document.querySelector('[data-pl="vbt-advice"]');
    expect(advice?.textContent).toMatch(/Velocity Loss не используется/);
    expect(advice?.textContent).toMatch(/качество трекинга низкое/);
    expect(advice?.textContent).not.toMatch(/порог 20% пробит/);
    expect(document.querySelector('[data-pl="vbt-vl-note"]')?.textContent).toMatch(/низкое/);
    expect(document.querySelector('[data-pl="vbt-apply"]')).toBeNull();
    expect(document.body.textContent).not.toMatch(/СТОП — порог превышен/);
  });

  it('высокое качество из видео → VL принимается: порог пробит, 95 кг к следующему подходу', () => {
    seedSetVideos([1]);
    render(<SessionPlayer days={[day()]} weekNumber={1} focus="PL" />);
    openMain();
    analyzeSet(0, 'ok');
    setVelInput(1, '0.38');

    const advice = document.querySelector('[data-pl="vbt-advice"]');
    expect(advice?.textContent).toMatch(/порог 20% пробит/);
    expect(document.body.textContent).toMatch(/СТОП — порог превышен/);
    expect(document.querySelector('[data-pl="vbt-vl-note"]')).toBeNull();
    expect(document.querySelector('[data-pl="vbt-apply"]')?.textContent).toMatch(/95 кг/);
  });

  it('ручная правка скорости снимает метку видео — VL снова считается ручным (ok)', () => {
    seedSetVideos([1]);
    render(<SessionPlayer days={[day()]} weekNumber={1} focus="PL" />);
    openMain();
    analyzeSet(0, 'low');
    // Пользователь вручную исправил скорость первого подхода (0.5 → 0.45).
    setVelInput(0, '0.45');
    setVelInput(1, '0.38');

    const advice = document.querySelector('[data-pl="vbt-advice"]');
    expect(advice?.textContent).toMatch(/между подходами — это усталость/);
    expect(document.querySelector('[data-pl="vbt-vl-note"]')).toBeNull();
    expect(document.querySelector('[data-pl="vbt-apply"]')?.textContent).toMatch(/95 кг/);
  });

  it('PLSetVideoButton.onAnalyzedSet получает MCV и detectionRate из кадров (2/10 → low)', () => {
    seedSetVideos([1]);
    const spy = vi.fn();
    render(<PLSetVideoButton date={localIsoDate()} exercise="Присед" setNumber={1} onAnalyzedSet={spy} />);
    fireEvent.click(document.querySelector('[data-pl="set-video-analyze"]') as HTMLElement);
    fireEvent.click(screen.getByTestId('stage-analyze-low'));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toMatchObject({
      velocity: 0.5,
      vlQuality: 'low',
      detectionRate: 0.2,
      velocityLossPct: 24,
    });
  });
});
