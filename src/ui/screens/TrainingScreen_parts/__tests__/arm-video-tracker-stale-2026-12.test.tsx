/**
 * arm-video-tracker-stale-2026-12.test.tsx — wave 14 (P2-6):
 *  - потерянный `seeked` (таймаут) не рисует устаревший кадр и не пишет bogus-наблюдение;
 *  - размонтирование отменяет цикл разбора и снимает таймер `loadeddata`;
 *  - обработка кадров не продолжается после unmount.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import type { Mock } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ArmVideoTracker } from '../arm-video-tracker';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type CtxMock = {
  fillStyle: string;
  fillRect: ReturnType<typeof vi.fn>;
  drawImage: ReturnType<typeof vi.fn>;
  getImageData: Mock<[], { data: Uint8ClampedArray<ArrayBuffer> }>;
};

function mockCanvasContexts(): CtxMock[] {
  const contexts: CtxMock[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    const ctx: CtxMock = {
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(160 * 90 * 4) })),
    };
    contexts.push(ctx);
    return ctx as unknown as CanvasRenderingContext2D;
  });
  return contexts;
}

async function loadVideoAndCalibrate(currentTimeSets: number[]) {
  const { container, unmount } = render(<ArmVideoTracker />);
  const input = screen.getByLabelText(/Видео файл схватки/) as HTMLInputElement;
  const video = container.querySelector('video') as HTMLVideoElement;
  let currentTime = 0;
  Object.defineProperty(video, 'currentTime', {
    configurable: true,
    get: () => currentTime,
    set: (v: number) => {
      currentTime = v;
      currentTimeSets.push(v);
    },
  });
  Object.defineProperty(video, 'duration', { configurable: true, get: () => 1 });
  Object.defineProperty(video, 'videoWidth', { configurable: true, get: () => 160 });
  Object.defineProperty(video, 'videoHeight', { configurable: true, get: () => 160 });

  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:wave14');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

  fireEvent.change(input, { target: { files: [new File(['x'], 'run.mp4', { type: 'video/mp4' })] } });
  // loadeddata-таймаут 2500 → onPick ставит кадр-превью и ждёт seeked.
  await act(async () => {
    vi.advanceTimersByTime(2500);
  });
  await act(async () => {
    fireEvent(video, new Event('seeked'));
  });
  // Калибровка drag: canvas 160px, rect.width=0 → scale=160; 1 CSS-px → 160px > 2.
  // MouseEvent несёт clientX в jsdom (PointerEvent там может отсутствовать).
  const canvas = screen.getByLabelText('Кадр для калибровки');
  const pointer = (type: string, clientX: number) =>
    fireEvent(canvas, new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY: 10 }));
  pointer('pointerdown', 0);
  pointer('pointermove', 1);
  pointer('pointerup', 1);
  return { container, unmount, input, video, canvas };
}

describe('ArmVideoTracker: stale frames / cancel (P2-6)', () => {
  it('unmount снимает таймер loadeddata (не висит после размонтирования)', async () => {
    vi.useFakeTimers();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:timer');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const { unmount } = render(<ArmVideoTracker />);
    const input = screen.getByLabelText(/Видео файл схватки/);
    fireEvent.change(input, { target: { files: [new File(['x'], 'run.mp4', { type: 'video/mp4' })] } });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('потерянный seeked (таймаут): устаревшие кадры пропускаются, drawImage не зовётся', async () => {
    vi.useFakeTimers();
    const contexts = mockCanvasContexts();
    const currentTimeSets: number[] = [];
    const { video } = await loadVideoAndCalibrate(currentTimeSets);
    const analyzeBtn = screen.getByLabelText('Разобрать видео') as HTMLButtonElement;
    expect(analyzeBtn.disabled).toBe(false);

    fireEvent.click(analyzeBtn);
    const analyzeCtx = contexts[contexts.length - 1];
    expect(analyzeCtx).toBeTruthy();

    // 15 кадров (dur=1 → n=15), каждый ждёт seeked 1200 мс; событие не приходит.
    for (let i = 0; i < 15; i++) {
      await act(async () => {
        vi.advanceTimersByTime(1200);
      });
    }
    expect(analyzeCtx.drawImage).not.toHaveBeenCalled();
    expect(analyzeCtx.getImageData).not.toHaveBeenCalled();
    expect(document.querySelector('[data-arm="video-reason"]')?.textContent || '').toContain('мало кадров');
    // превью (0.1) + 15 попыток установки currentTime в цикле
    expect(currentTimeSets.length).toBe(1 + 15);
    expect(video.currentTime).toBe(1 - 0.05);
  });

  it('unmount отменяет цикл разбора между кадрами', async () => {
    vi.useFakeTimers();
    const contexts = mockCanvasContexts();
    const currentTimeSets: number[] = [];
    const { unmount } = await loadVideoAndCalibrate(currentTimeSets);
    const analyzeBtn = screen.getByLabelText('Разобрать видео') as HTMLButtonElement;

    fireEvent.click(analyzeBtn);
    // первый кадр уже выставил currentTime и ждёт seeked
    const setsBeforeUnmount = currentTimeSets.length;
    expect(setsBeforeUnmount).toBe(2); // превью 0.1 + первый кадр
    const analyzeCtx = contexts[contexts.length - 1];

    unmount();
    await act(async () => {
      await Promise.resolve();
    });
    // ожидание seeked отменено вместе с таймером (не висит 1200 мс после unmount)
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => {
      vi.advanceTimersByTime(1200 * 20);
    });
    // таймеры первого/следующих кадров не должны запускать новые seek/кадры
    expect(currentTimeSets.length).toBe(setsBeforeUnmount);
    expect(analyzeCtx.drawImage).not.toHaveBeenCalled();
  });
});
