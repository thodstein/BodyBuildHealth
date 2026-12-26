/**
 * arm-video-tracker-keyboard.test.tsx — P1-6: клавиатурная/числовая калибровка
 * видео-трекера без pointer-drag (числовой ввод, range-слайдер, стрелки на кадре).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ArmVideoTracker } from '../arm-video-tracker';

afterEach(() => cleanup());

const calText = (container: HTMLElement): string =>
  container.querySelector('[data-arm="video-cal"]')?.textContent ?? '';

const getCanvas = (): HTMLCanvasElement => screen.getByLabelText('Кадр для калибровки') as HTMLCanvasElement;
const getSpanInput = (): HTMLInputElement => screen.getByLabelText('Длина отрезка калибровки, px') as HTMLInputElement;
const getSlider = (): HTMLInputElement => screen.getByLabelText('Длина калибровочного отрезка, px') as HTMLInputElement;

describe('ArmVideoTracker: клавиатурная/числовая калибровка (P1-6)', () => {
  it('числовой input, range-слайдер и canvas доступны с клавиатуры и подписаны', () => {
    render(<ArmVideoTracker />);
    const input = getSpanInput();
    expect(input.tagName).toBe('INPUT');
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(input.getAttribute('min')).toBe('2');
    expect(input.getAttribute('max')).toBe('160');

    const slider = getSlider();
    expect(slider.type).toBe('range');
    expect(slider.getAttribute('min')).toBe('2');
    expect(slider.getAttribute('max')).toBe('160');
    expect(slider.getAttribute('step')).toBe('1');
    expect(slider.getAttribute('aria-valuetext')).toBeTruthy();
    expect(slider.value).toBe('40'); // дефолт до калибровки, работает без загрузки видео

    const canvas = getCanvas();
    expect(canvas.tabIndex).toBe(0);
    expect(canvas.getAttribute('role')).toBe('slider');
    expect(canvas.getAttribute('aria-label')).toBe('Кадр для калибровки');
    expect(canvas.getAttribute('aria-valuemin')).toBe('2');
    expect(canvas.getAttribute('aria-valuemax')).toBe('160');
    expect(canvas.getAttribute('aria-valuenow')).toBe('40');
    expect(canvas.getAttribute('aria-valuetext')).toBe('не задан');
    expect(screen.getByRole('slider', { name: 'Кадр для калибровки' })).toBe(canvas);
    expect(screen.getByText('Стрелки на кадре/слайдере — длина отрезка; Esc — сброс')).toBeTruthy();
  });

  it('числовой ввод «64» задаёт калибровку, рисует ruler по центру и показывает px/см', () => {
    const { container } = render(<ArmVideoTracker />);
    expect(calText(container)).toContain('Проведите drag');

    fireEvent.change(getSpanInput(), { target: { value: '64' } });

    expect(calText(container)).toContain('Отрезок 64px');
    expect(calText(container)).toContain('≈ 6.4 px/см'); // knownCm=10 по умолчанию
    expect(getSlider().value).toBe('64');
    expect(getSlider().getAttribute('aria-valuenow')).toBe('64');
    expect(getSlider().getAttribute('aria-valuetext')).toBe('64 px');
    expect(getSpanInput().value).toBe('64');
    // Canvas-слайдер отражает тот же отрезок (role=slider + value-атрибуты).
    expect(getCanvas().getAttribute('aria-valuenow')).toBe('64');
    expect(getCanvas().getAttribute('aria-valuetext')).toBe('Отрезок 64 px');

    const ruler = container.querySelector('[data-arm="video-ruler"]') as HTMLElement | null;
    expect(ruler).toBeTruthy();
    const left = parseFloat(ruler!.style.left);
    const width = parseFloat(ruler!.style.width);
    expect(width).toBeCloseTo(64, 5);
    // jsdom: clientWidth=0 → fallback; отрезок симметричен центру кадра (SAMPLE_W/2 = 80).
    expect(left + width / 2).toBeCloseTo(80, 5);
  });

  it('изменение range-слайдера обновляет отрезок и синхронизирует числовое поле', () => {
    const { container } = render(<ArmVideoTracker />);
    fireEvent.change(getSlider(), { target: { value: '120' } });
    expect(calText(container)).toContain('Отрезок 120px');
    expect(calText(container)).toContain('≈ 12 px/см');
    expect(getSpanInput().value).toBe('120');
    expect(getSlider().value).toBe('120');
  });

  it('canvas: ArrowRight/ArrowLeft ±2, Shift ±10, Home/End, Escape — сброс', () => {
    const { container } = render(<ArmVideoTracker />);
    const canvas = getCanvas();

    // Первое нажатие стрелки при span=null ставит дефолт 40 px.
    fireEvent.keyDown(canvas, { key: 'ArrowRight' });
    expect(calText(container)).toContain('Отрезок 40px');
    expect(canvas.getAttribute('aria-valuenow')).toBe('40');
    expect(canvas.getAttribute('aria-valuetext')).toBe('Отрезок 40 px');

    fireEvent.keyDown(canvas, { key: 'ArrowRight' });
    expect(calText(container)).toContain('Отрезок 42px');
    fireEvent.keyDown(canvas, { key: 'ArrowLeft' });
    expect(calText(container)).toContain('Отрезок 40px');
    fireEvent.keyDown(canvas, { key: 'ArrowRight', shiftKey: true });
    expect(calText(container)).toContain('Отрезок 50px');
    fireEvent.keyDown(canvas, { key: 'ArrowLeft', shiftKey: true });
    expect(calText(container)).toContain('Отрезок 40px');

    fireEvent.keyDown(canvas, { key: 'Home' });
    expect(calText(container)).toContain('Отрезок 2px');
    fireEvent.keyDown(canvas, { key: 'End' });
    expect(calText(container)).toContain('Отрезок 160px');
    fireEvent.keyDown(canvas, { key: 'ArrowRight' });
    expect(calText(container)).toContain('Отрезок 160px'); // кламп на границе

    fireEvent.keyDown(canvas, { key: 'Escape' });
    expect(calText(container)).not.toContain('px');
    expect(calText(container)).toContain('Проведите drag');
    expect(container.querySelector('[data-arm="video-ruler"]')).toBeNull();
    expect(getSlider().value).toBe('40');
    expect(getSpanInput().value).toBe('');
    expect(canvas.getAttribute('aria-valuenow')).toBe('40');
    expect(canvas.getAttribute('aria-valuetext')).toBe('не задан');
  });

  it('range-слайдер: стрелки/Shift/Home/End двигают span и работают до загрузки видео', () => {
    const { container } = render(<ArmVideoTracker />);
    const slider = getSlider();

    fireEvent.keyDown(slider, { key: 'ArrowRight' }); // с дефолта 40 → 41
    expect(calText(container)).toContain('Отрезок 41px');
    expect(getSpanInput().value).toBe('41');

    fireEvent.keyDown(slider, { key: 'ArrowRight', shiftKey: true });
    expect(calText(container)).toContain('Отрезок 51px');
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(calText(container)).toContain('Отрезок 50px');

    fireEvent.keyDown(slider, { key: 'Home' });
    expect(calText(container)).toContain('Отрезок 2px');
    fireEvent.keyDown(slider, { key: 'End' });
    expect(calText(container)).toContain('Отрезок 160px');
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(calText(container)).toContain('Отрезок 159px');
  });

  it('мусор и значения вне 2..160 игнорируются, пустое поле сбрасывает калибровку', () => {
    const { container } = render(<ArmVideoTracker />);
    const input = getSpanInput();

    fireEvent.change(input, { target: { value: '64' } });
    expect(calText(container)).toContain('Отрезок 64px');

    fireEvent.change(input, { target: { value: 'abc' } });
    expect(input.value).toBe('64');
    expect(calText(container)).toContain('Отрезок 64px');

    fireEvent.change(input, { target: { value: '999' } });
    expect(input.value).toBe('64');
    expect(calText(container)).toContain('Отрезок 64px');

    // Промежуточный черновик «1» (<2) калибровку не ставит, набор «12» — ставит.
    fireEvent.change(input, { target: { value: '1' } });
    expect(input.value).toBe('1');
    expect(calText(container)).toContain('Проведите drag');
    expect(container.querySelector('[data-arm="video-ruler"]')).toBeNull();

    fireEvent.change(input, { target: { value: '12' } });
    expect(calText(container)).toContain('Отрезок 12px');

    // Дробное значение (запятая/точка) принимается.
    fireEvent.change(input, { target: { value: '12,5' } });
    expect(calText(container)).toContain('Отрезок 12.5px');
    expect(input.value).toBe('12.5');

    fireEvent.change(input, { target: { value: '' } });
    expect(calText(container)).toContain('Проведите drag');
    expect(container.querySelector('[data-arm="video-ruler"]')).toBeNull();
  });

  it('изменение knownCm не сбрасывает отрезок и пересчитывает px/см', () => {
    const { container } = render(<ArmVideoTracker />);
    fireEvent.change(getSpanInput(), { target: { value: '64' } });
    expect(calText(container)).toContain('≈ 6.4 px/см');

    const known = screen.getByLabelText('Известный размер в кадре см');
    fireEvent.change(known, { target: { value: '8' } });
    expect(calText(container)).toContain('Отрезок 64px');
    expect(calText(container)).toContain('≈ 8 px/см');
    expect(container.querySelector('[data-arm="video-ruler"]')).not.toBeNull();

    fireEvent.change(known, { target: { value: '' } });
    expect(calText(container)).toContain('Отрезок 64px');
    expect(calText(container)).not.toContain('px/см');
  });

  it('после числовой калибровки без drag «Разобрать» запускает анализ, а не ругается на калибровку', async () => {
    vi.useFakeTimers();
    const ctx = {
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(160 * 90 * 4) })),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => ctx as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:kb');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      const { container, unmount } = render(<ArmVideoTracker />);
      const input = screen.getByLabelText(/Видео файл схватки/) as HTMLInputElement;
      const video = container.querySelector('video') as HTMLVideoElement;
      let currentTime = 0;
      Object.defineProperty(video, 'currentTime', {
        configurable: true,
        get: () => currentTime,
        set: (v: number) => {
          currentTime = v;
        },
      });
      Object.defineProperty(video, 'duration', { configurable: true, get: () => 1 });
      Object.defineProperty(video, 'videoWidth', { configurable: true, get: () => 160 });
      Object.defineProperty(video, 'videoHeight', { configurable: true, get: () => 160 });

      fireEvent.change(input, { target: { files: [new File(['x'], 'run.mp4', { type: 'video/mp4' })] } });
      await act(async () => {
        vi.advanceTimersByTime(2500);
      });
      await act(async () => {
        fireEvent(video, new Event('seeked'));
      });

      // Калибровка только числом/с клавиатуры — pointer-drag не было.
      fireEvent.change(getSpanInput(), { target: { value: '64' } });
      const btn = screen.getByLabelText('Разобрать видео') as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
      fireEvent.click(btn);

      const status = container.querySelector('[data-arm="video-status"]')?.textContent ?? '';
      expect(status).toContain('Считаем движение по кадрам');
      expect(container.querySelector('[data-arm="video-reason"]')).toBeNull();

      unmount();
      await act(async () => {
        vi.runOnlyPendingTimers();
      });
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it('известный размер в кадре принимает RU-запятую (10,5 см → ≈ 4.762 px/см при 50 px)', () => {
    const { container } = render(<ArmVideoTracker />);
    fireEvent.change(getSpanInput(), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('Известный размер в кадре см'), { target: { value: '10,5' } });
    expect(calText(container)).toContain('50px');
    expect(calText(container)).toContain('≈ 4.762 px/см');
    fireEvent.change(screen.getByLabelText('Известный размер в кадре см'), { target: { value: '0' } });
    expect(calText(container)).not.toContain('px/см');
  });
});
