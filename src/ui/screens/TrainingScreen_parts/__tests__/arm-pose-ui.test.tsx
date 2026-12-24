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
  it('рендерится в табе Кисть/Ротация: ссылка на единый Видео-хаб PRO без локального дубля видео', () => {
    openWristTab();
    const card = document.querySelector('[data-video-hub-link="arm"]') as HTMLElement;
    expect(card).not.toBeNull();
    const openBtn = card.querySelector('[data-video-hub-open="arm"]') as HTMLButtonElement;
    expect(openBtn).not.toBeNull();
    expect(card.querySelector('input[type="file"]')).toBeNull();
  });

  it('кнопка открывает единый video_lab_hub с контекстом arm', () => {
    const dispatched: CustomEvent[] = [];
    const onOpen = (e: Event) => dispatched.push(e as CustomEvent);
    window.addEventListener('training-open-tab', onOpen);
    openWristTab();
    const openBtn = document.querySelector('[data-video-hub-open="arm"]') as HTMLButtonElement;
    fireEvent.click(openBtn);
    expect(dispatched.some((e) => e.detail?.tab === 'video_lab_hub')).toBe(true);
    window.removeEventListener('training-open-tab', onOpen);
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
