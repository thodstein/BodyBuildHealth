/**
 * arm-pose-ui.test.tsx — карточка «видео → углы» в арм-хабе (АПК-путь).
 *
 * Модель позы подменена (vi.mock на cv/pose-engine → null): в jsdom MediaPipe не
 * грузим — проверяем проводку «файл → анализ → честный отказ», а не градусы.
 * Реальную сводку проверяет pose-angles.test.ts (чистая функция).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { ArmDiagnosticsHub } from '../ArmDiagnosticsHub';
import { ArmPoseVideoCard } from '../arm-hub-tabs1';
import { summarizeArmPoseFrames, type PosePoint } from '../../../../engines/cv/pose-angles.engine';

vi.mock('../../../../engines/cv/pose-engine', () => ({
  getPoseLandmarker: vi.fn(async () => null),
}));

beforeEach(() => {
  localStorage.clear();
});

/** 33 ландмарка: руки выпрямлены вниз (углы 180°). */
function lm(over: Record<number, PosePoint> = {}): PosePoint[] {
  const base: PosePoint[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
  const set = (i: number, x: number, y: number) => {
    base[i] = { x, y, visibility: 0.9 };
  };
  for (const [s, e, w, f, h] of [
    [11, 13, 15, 19, 23],
    [12, 14, 16, 20, 24],
  ] as const) {
    set(h, 0.5, 0);
    set(s, 0.5, 0.5);
    set(e, 0.5, 0.7);
    set(w, 0.5, 0.9);
    set(f, 0.5, 1);
  }
  for (const [k, v] of Object.entries(over)) base[Number(k)] = v;
  return base;
}

/** Левая рука согнута: локоть и кисть по 90°. */
const bentLeft = (): PosePoint[] =>
  lm({
    15: { x: 0.8, y: 0.7, visibility: 0.9 },
    19: { x: 0.8, y: 0.9, visibility: 0.9 },
  });

const openWristTab = () => {
  render(<ArmDiagnosticsHub />);
  fireEvent.click(screen.getAllByText(/Кисть\/Ротация/).find((el) => el.tagName === 'BUTTON')!);
};

describe('карточка «видео → углы» в арм-хабе', () => {
  it('рендерится в табе Кисть/Ротация: файловый input (video/*) и кнопка анализа', () => {
    openWristTab();
    const card = document.querySelector('[data-arm="pose-video"]') as HTMLElement;
    expect(card).not.toBeNull();
    const input = card.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.getAttribute('accept')).toContain('video');
    const btn = card.querySelector('[data-arm="pose-analyze"]') as HTMLButtonElement;
    expect(btn).not.toBeNull();
    expect(btn.textContent).toContain('Анализировать углы');
    // без файла кнопка честно выключена — анализ нечего запускать
    expect(btn.disabled).toBe(true);
    // АПК: никаких нативных <select>/checkbox в карточке
    expect(card.querySelector('select')).toBeNull();
    expect(card.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('выбор файла → анализ без модели: «не удалось распознать», без падения и без цифр', async () => {
    openWristTab();
    const card = document.querySelector('[data-arm="pose-video"]') as HTMLElement;
    const input = card.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'arm-press.mp4', { type: 'video/mp4' })] },
    });
    const video = card.querySelector('[data-arm="pose-el"]') as HTMLVideoElement;
    expect(video).not.toBeNull();
    expect(video.getAttribute('src')).toMatch(/^blob:/);
    const btn = card.querySelector('[data-arm="pose-analyze"]') as HTMLButtonElement;
    expect(btn.disabled).toBe(false);

    fireEvent.click(btn);
    await waitFor(() =>
      expect(card.querySelector('[data-arm="pose-status"]')?.textContent || '').toContain('не удалось распознать'),
    );
    // никакого результата «на глазок»: модели нет — градусов нет
    expect(card.querySelector('[data-arm="pose-result"]')).toBeNull();
  });

  it('итог разбора: диапазоны плеча/локтя/кисти и «кадров: n» без файла — из сводки', () => {
    const summary = summarizeArmPoseFrames([lm(), bentLeft()]);
    const { container } = render(<ArmPoseVideoCard summary={summary} onSummary={() => {}} />);
    const res = container.querySelector('[data-arm="pose-result"]') as HTMLElement;
    expect(res).not.toBeNull();
    const text = res.textContent || '';
    expect(text).toContain('Локоть L');
    expect(text).toContain('90–180°');
    expect(text).toContain('Локоть R');
    expect(text).toContain('Плечо L');
    expect(text).toContain('Плечо R');
    expect(text).toContain('Кисть L');
    expect(text).toContain('Кисть R');
    expect(text).toContain('кадров: 2 из 2');
    // видеофайл не сохранён — карточка честно об этом говорит
    expect(text).toContain('Видео не сохранено');
  });

  it('objectURL освобождается при размонтировании', () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    const { container, unmount } = render(<ArmPoseVideoCard summary={null} onSummary={() => {}} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'arm-pull.mp4', { type: 'video/mp4' })] },
    });
    unmount();
    expect(revoke).toHaveBeenCalled();
    revoke.mockRestore();
  });
});
