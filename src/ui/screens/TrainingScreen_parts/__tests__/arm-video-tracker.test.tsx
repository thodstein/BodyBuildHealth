/**
 * arm-video-tracker.test.tsx — UI-смок живого видео-разбора (хаб арма).
 * Canvas/video в jsdom не играют — проверяем контракт поверхности:
 * поле файла, калибровка (drag), кнопка разбора, честные статусы.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ArmVideoTracker } from '../arm-video-tracker';

afterEach(() => {
  try {
    cleanup();
  } catch {
    /* noop */
  }
});

describe('ArmVideoTracker (UI)', () => {
  it('рендерит поле выбора видео, калибровку и кнопку разбора', () => {
    render(<ArmVideoTracker />);
    expect(screen.getByLabelText(/Видео файл схватки/)).toBeTruthy();
    expect(screen.getByLabelText('Разобрать видео')).toBeTruthy();
    expect(screen.getByLabelText('Известный размер в кадре см')).toBeTruthy();
    expect(screen.getByLabelText('Кадр для калибровки')).toBeTruthy();
  });

  it('без видео кнопка «Разобрать» заблокирована (нельзя analyze без файла)', () => {
    render(<ArmVideoTracker />);
    const btn = screen.getByLabelText('Разобрать видео') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
  });

  it('canvas калибровки подписан и доступен (aria)', () => {
    render(<ArmVideoTracker />);
    const cv = screen.getByLabelText('Кадр для калибровки') as HTMLCanvasElement;
    expect(cv.tagName).toBe('CANVAS');
    expect(cv.getAttribute('aria-label')).toBe('Кадр для калибровки');
  });

  it('canon: без CDN/поз-моделей в КОДЕ (комментарии не считаются)', () => {
    const fs = require('node:fs');
    const raw = fs.readFileSync(
      require('node:path').resolve(process.cwd(), 'src/ui/screens/TrainingScreen_parts/arm-video-tracker.tsx'),
      'utf8',
    );
    const src = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
    expect(src).not.toMatch(/cdn\.jsdelivr|mediapipe|BlazePose|tensorflow|https?:\/\//i);
    expect(src).toContain('buildTrackFromFrames');
    expect(src).toContain('calibratePixelsPerCm');
    expect(src).toContain('revokeObjectURL');
  });

  it('во время обработки файла (busy) input выбора видео заблокирован', async () => {
    vi.useFakeTimers();
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:busy');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      const { unmount } = render(<ArmVideoTracker />);
      const input = screen.getByLabelText(/Видео файл схватки/) as HTMLInputElement;
      expect(input.disabled).toBe(false);
      fireEvent.change(input, { target: { files: [new File(['x'], 'run.mp4', { type: 'video/mp4' })] } });
      expect(input.disabled).toBe(true);
      unmount();
      await act(async () => {
        vi.runOnlyPendingTimers();
      });
    } finally {
      vi.useRealTimers();
      createSpy.mockRestore();
      revokeSpy.mockRestore();
    }
  });

  it('object URL освобождается при смене файла и размонтировании (без утечки)', async () => {
    vi.useFakeTimers();
    const created: string[] = [];
    let n = 0;
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      const u = `blob:test-${++n}`;
      created.push(u);
      return u;
    });
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      const file = () => new File(['x'], 'run.mp4', { type: 'video/mp4' });
      const { unmount } = render(<ArmVideoTracker />);
      const input = screen.getByLabelText(/Видео файл схватки/);

      fireEvent.change(input, { target: { files: [file()] } });
      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(revokeSpy).not.toHaveBeenCalled();

      fireEvent.change(input, { target: { files: [file()] } });
      expect(createSpy).toHaveBeenCalledTimes(2);
      expect(revokeSpy).toHaveBeenCalledWith(created[0]);

      unmount();
      expect(revokeSpy).toHaveBeenCalledWith(created[1]);
      await act(async () => {
        vi.runOnlyPendingTimers();
      });
    } finally {
      vi.useRealTimers();
      createSpy.mockRestore();
      revokeSpy.mockRestore();
    }
  });

  it('stale pick: продолжение старого выбора не перезатирает статус нового (success)', async () => {
    vi.useFakeTimers();
    let n = 0;
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:stale-${++n}`);
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      const file = () => new File(['x'], 'run.mp4', { type: 'video/mp4' });
      const { container, unmount } = render(<ArmVideoTracker />);
      const input = screen.getByLabelText(/Видео файл схватки/) as HTMLInputElement;
      const statusEl = () => container.querySelector('[data-arm="video-status"]')!.textContent || '';

      fireEvent.change(input, { target: { files: [file()] } });
      expect(statusEl()).toBe('Готовим кадры…');
      // Второй выбор стартует позже (t=100), его таймер сработает после таймера #1.
      await act(async () => {
        vi.advanceTimersByTime(100);
      });
      fireEvent.change(input, { target: { files: [file()] } });
      expect(createSpy).toHaveBeenCalledTimes(2);

      // Резолвим таймер #1 (t=2500): старое продолжение должно выйти по seq.
      await act(async () => {
        vi.advanceTimersByTime(2400);
      });
      expect(statusEl()).toBe('Готовим кадры…');
      expect(input.disabled).toBe(true);

      // Таймер #2 (t=2600): новый выбор доезжает до статуса «Видео …».
      await act(async () => {
        vi.advanceTimersByTime(100);
      });
      expect(statusEl()).toMatch(/^Видео 1\.0с/);
      unmount();
      await act(async () => {
        vi.runOnlyPendingTimers();
      });
    } finally {
      vi.useRealTimers();
      createSpy.mockRestore();
      revokeSpy.mockRestore();
    }
  });

  it('stale pick (catch): ошибка старого выбора не перезатирает статус нового', async () => {
    vi.useFakeTimers();
    let n = 0;
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:err-${++n}`);
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      const file = () => new File(['x'], 'run.mp4', { type: 'video/mp4' });
      const { container } = render(<ArmVideoTracker />);
      const input = screen.getByLabelText(/Видео файл схватки/) as HTMLInputElement;
      const video = container.querySelector('video') as HTMLVideoElement;
      const origAdd = video.addEventListener.bind(video);
      let addCalls = 0;
      const addSpy = vi.spyOn(video, 'addEventListener').mockImplementation((...args: any[]) => {
        // pick #1: первая регистрация loadeddata бросает → await отклоняется;
        // catch-ветка не должна перезатирать статус, если поколение уже сменилось.
        if (++addCalls === 1) throw new Error('boom');
        return origAdd(...(args as [string, any]));
      });
      const statusEl = () => container.querySelector('[data-arm="video-status"]')!.textContent || '';
      try {
        fireEvent.change(input, { target: { files: [file()] } });
        // Второй выбор синхронно до microtask-catch от pick #1.
        fireEvent.change(input, { target: { files: [file()] } });
        expect(createSpy).toHaveBeenCalledTimes(2);
        await act(async () => {
          await Promise.resolve();
        });
        expect(statusEl()).toBe('Готовим кадры…');
        expect(input.disabled).toBe(true);
      } finally {
        addSpy.mockRestore();
      }
    } finally {
      vi.useRealTimers();
      createSpy.mockRestore();
      revokeSpy.mockRestore();
    }
  });

  it('unmount отменяет незавершённый onPick: продолжение не читает кадр', async () => {
    vi.useFakeTimers();
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:unmount');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      const file = () => new File(['x'], 'run.mp4', { type: 'video/mp4' });
      const { container, unmount } = render(<ArmVideoTracker />);
      const input = screen.getByLabelText(/Видео файл схватки/);
      const video = container.querySelector('video') as HTMLVideoElement;
      let durationReads = 0;
      Object.defineProperty(video, 'duration', {
        configurable: true,
        get() {
          durationReads++;
          return 1;
        },
      });
      fireEvent.change(input, { target: { files: [file()] } });
      unmount();
      expect(revokeSpy).toHaveBeenCalledWith('blob:unmount');
      await act(async () => {
        vi.advanceTimersByTime(2600);
      });
      expect(durationReads).toBe(0);
    } finally {
      vi.useRealTimers();
      createSpy.mockRestore();
      revokeSpy.mockRestore();
    }
  });
});
