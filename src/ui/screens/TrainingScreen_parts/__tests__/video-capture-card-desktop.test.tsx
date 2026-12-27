/**
 * video-capture-card-desktop.test.tsx — Windows desktop использует web-путь
 * getUserMedia: живая камера открывается полноэкранным окном, копии и подписи
 * не обещают APK-камеру.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { resetAppPlatformCache } from '../../../../core/app-platform';
import { VideoCaptureCard } from '../VideoCaptureCard';

describe('VideoCaptureCard на Windows desktop', () => {
  beforeEach(() => {
    (window as unknown as { heDesktop?: { isDesktop: boolean } }).heDesktop = { isDesktop: true };
    resetAppPlatformCache();
  });

  afterEach(() => {
    cleanup();
    delete (window as unknown as { heDesktop?: unknown }).heDesktop;
    try {
      delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
    } catch {
      /* ignore */
    }
    resetAppPlatformCache();
    vi.restoreAllMocks();
  });

  it('1. живая камера работает через getUserMedia и открывается полноэкранным окном', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve() as never);
    const stop = vi.fn();
    const fakeStream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue(fakeStream) },
    });

    const { container } = render(<VideoCaptureCard lift="bench" />);
    await waitFor(() => expect(container.textContent).toContain('Windows: камера по клику'));
    expect(container.querySelector('[data-vc="file"]')?.textContent).toContain('Выбрать видеофайл');
    expect(container.querySelector('[data-vc="live"]')).not.toBeNull();
    expect(container.querySelector('[data-vc="camera"]')).toBeNull();

    fireEvent.click(screen.getByLabelText('Включить живую камеру'));
    await waitFor(() => expect(document.querySelector('[data-vc="stage"]')).not.toBeNull());
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.click(screen.getByLabelText('Остановить камеру и закрыть'));
    await waitFor(() => expect(document.querySelector('[data-vc="stage"]')).toBeNull());
    expect(stop).toHaveBeenCalled();
  });

  it('2. отказ камеры на desktop даёт подсказку про Windows/видеофайл', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockRejectedValue({}) },
    });
    const { container } = render(<VideoCaptureCard lift="squat" />);
    await waitFor(() => expect(container.textContent).toContain('Windows: камера по клику'));
    fireEvent.click(screen.getByLabelText('Включить живую камеру'));
    await waitFor(() => expect(container.textContent).toContain('Камера недоступна'));
    expect(container.textContent).not.toContain('Камера отклонена. Используйте кнопку камеры телефона');
    expect(document.querySelector('[data-vc="stage"]')).toBeNull();
  });

  it('3. повторный клик и закрытие во время getUserMedia не оставляют второй поток', async () => {
    let resolveStream: ((s: MediaStream) => void) | null = null;
    const getUserMedia = vi.fn(
      () =>
        new Promise<MediaStream>((resolve) => {
          resolveStream = resolve;
        }),
    );
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    const { container } = render(<VideoCaptureCard lift="squat" />);
    await waitFor(() => expect(container.textContent).toContain('Windows: камера по клику'));
    const btn = screen.getByLabelText('Включить живую камеру');
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    const track = { stop: vi.fn() };
    const stream = { getTracks: () => [track] } as unknown as MediaStream;
    resolveStream?.(stream);
    await waitFor(() => expect(document.querySelector('[data-vc="stop"]')).not.toBeNull());
    fireEvent.click(screen.getByLabelText('Остановить камеру'));
    await waitFor(() => expect(track.stop).toHaveBeenCalled());
  });
});
