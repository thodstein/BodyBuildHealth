import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BiomechanicsClipEditor, drawClipExportFrame, drawClipOverlay } from '../BiomechanicsClipEditor';
import {
  clampClipEdit,
  clipJointAngle,
  defaultClipEdit,
  simulateClipCurve,
  type ClipEditState,
} from '../../../../engines/biomechanics/clip-edit';

// В jsdom нет WebGL: сцена обязана деградировать в честный fallback (без исключений и без примитивов).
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

const shareMock = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => true));
vi.mock('../../../../engines/biomechanics/export', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    shareBiomechFile: (...args: unknown[]) => shareMock(...args),
  };
});

function hudValue(key: string): string {
  return screen.getByTestId(`clip-hud-${key}`).textContent ?? '';
}

function stepUpHudAt(phasePct: number, patch?: Partial<ClipEditState>): Record<string, string> {
  const base = defaultClipEdit('step_up');
  const edit = clampClipEdit({ ...base, ...(patch ?? {}) });
  const curve = simulateClipCurve(edit, { stepPct: 2 });
  const sample = curve.samples.find((s) => s.phasePct === phasePct) ?? curve.samples[0];
  const out: Record<string, string> = {};
  for (const def of curve.resolved.template.hud) {
    const a = clipJointAngle(sample.frame, def.joint, def.dof);
    const deg =
      def.pick === 'RIGHT'
        ? (a.rightDeg ?? a.meanDeg)
        : def.pick === 'LEFT'
          ? (a.leftDeg ?? a.meanDeg)
          : def.pick === 'MIDLINE'
            ? (a.midlineDeg ?? a.meanDeg)
            : a.meanDeg;
    out[def.key] = deg === null ? '—' : `${Math.round(deg * 10) / 10}°`;
  }
  return out;
}

describe('BiomechanicsClipEditor — «3D-ролик» (редактор 3D-клипов биомеханики)', () => {
  beforeEach(() => {
    shareMock.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('рендерит редактор: шаблоны, HUD, фазы, честный 3D-fallback и сводку без внешних URL', () => {
    const { container } = render(<BiomechanicsClipEditor anthropometry={{ heightCm: 178, bodyWeightKg: 80 }} />);
    expect(screen.getByTestId('biomech-clip-editor')).toBeTruthy();
    // 3D в jsdom недоступен → честный fallback, без процедурных примитивов вместо анатомии.
    expect(screen.getByTestId('biomech-clip-3d-fallback')).toBeTruthy();
    expect(screen.queryByTestId('motion-3d-stage')).toBeNull();
    expect(container.textContent).not.toMatch(/огуречик|cylinder|capsule/i);

    // Шаблоны и тест-иды.
    expect(screen.getByTestId('clip-template-step_up').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('clip-template-straight_punch')).toBeTruthy();
    expect(screen.getByTestId('clip-kpi-box').textContent).toContain('40');
    expect(screen.getByTestId('clip-kpi-duration').textContent).toContain('3.2');
    expect(container.querySelectorAll('[data-testid^="clip-joint-btn-"]').length).toBe(6);
    expect(container.querySelectorAll('[data-testid^="clip-phase-btn-"]').length).toBe(7);
    expect(container.querySelectorAll('[data-testid^="clip-preset-"]').length).toBe(4);

    // HUD: 7 строк (5 углов + тумба + таз), значения на 0% совпадают с моделью.
    expect(container.querySelectorAll('[data-testid^="clip-hud-"]').length).toBe(7);
    const expected0 = stepUpHudAt(0);
    expect(hudValue('elbow')).toContain(expected0.elbow);
    expect(hudValue('knee')).toContain(expected0.knee);
    expect(hudValue('box')).toContain('40 см');
    expect(hudValue('root')).toContain('вперёд 0 см');
    expect(screen.getByTestId('clip-phase-status').textContent).toContain('0%');

    // Сводка модели и дисклеймер.
    expect(screen.getByTestId('clip-summary-box').textContent).toContain('40 см');
    expect(screen.getByTestId('clip-summary-forward').textContent).toContain('50 см');
    expect(screen.getByTestId('clip-summary-ranges').textContent).toContain('Колено');
    expect(screen.getByTestId('clip-model-note').textContent).toMatch(/не медицинская/);
    expect(screen.getByTestId('clip-summary-path').textContent).toMatch(/Путь таза/);

    // Никаких внешних URL/нативных select/checkbox/ссылок.
    expect(container.innerHTML).not.toMatch(/https?:\/\//i);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    expect(container.textContent).not.toMatch(/Math\.random|TODO|FIXME/);
  });

  it('высота тумбы меняет сгибание в HUD и геометрический ориентир; фаза/слайдеры работают', () => {
    render(<BiomechanicsClipEditor />);
    const phaseSlider = screen.getByTestId('clip-phase') as HTMLInputElement;
    fireEvent.change(phaseSlider, { target: { value: '30' } });
    expect(screen.getByTestId('clip-phase-status').textContent).toContain('30%');

    const expected40 = stepUpHudAt(30);
    expect(hudValue('knee')).toContain(expected40.knee);
    expect(hudValue('hip')).toContain(expected40.hip);
    expect(hudValue('elbow')).toContain(expected40.elbow);

    const noteBefore = screen.getByTestId('clip-geometry-note').textContent ?? '';
    const boxSlider = screen.getByTestId('clip-box-height') as HTMLInputElement;
    fireEvent.change(boxSlider, { target: { value: '60' } });
    expect(boxSlider.value).toBe('60');
    expect(screen.getByTestId('clip-box-height-value').textContent).toBe('60');
    expect(screen.getByTestId('clip-kpi-box').textContent).toContain('60');
    expect(screen.getByTestId('clip-summary-box').textContent).toContain('60');
    expect(screen.getByTestId('clip-geometry-note').textContent).not.toBe(noteBefore);
    expect(screen.getByTestId('clip-geometry-note').textContent).toContain('≈');

    const expected60 = stepUpHudAt(30, {
      equipment: { ...defaultClipEdit('step_up').equipment, heightCm: 60 },
    });
    expect(hudValue('knee')).toContain(expected60.knee);
    expect(hudValue('knee')).not.toBe(hudValue('elbow'));
    expect(expected60.knee).not.toBe(expected40.knee);
  });

  it('правки сустава: смещение пика и амплитуда меняют HUD, сброс возвращает исходное', () => {
    render(<BiomechanicsClipEditor />);
    fireEvent.change(screen.getByTestId('clip-phase'), { target: { value: '30' } });
    const elbowBefore = hudValue('elbow');
    const peakSlider = screen.getByTestId('clip-joint-peak') as HTMLInputElement;
    fireEvent.change(peakSlider, { target: { value: '20' } });
    expect(screen.getByTestId('clip-joint-peak-value').textContent).toBe('20');
    const edited = clampClipEdit({
      ...defaultClipEdit('step_up'),
      joints: [{ joint: 'ELBOW', dof: 'flexion_extension', peakDeltaDeg: 20, amplitudeScale: 1 }],
    });
    const curve = simulateClipCurve(edited, { stepPct: 2 });
    const sample = curve.samples.find((s) => s.phasePct === 30)!;
    const expectedDeg = clipJointAngle(sample.frame, 'ELBOW', 'flexion_extension').meanDeg;
    expect(hudValue('elbow')).toContain(`${expectedDeg}°`);
    expect(hudValue('elbow')).not.toBe(elbowBefore);

    const ampSlider = screen.getByTestId('clip-joint-amplitude') as HTMLInputElement;
    fireEvent.change(ampSlider, { target: { value: '60' } });
    expect(screen.getByTestId('clip-joint-amplitude-value').textContent).toBe('60%');
    expect(hudValue('elbow')).not.toContain(`${expectedDeg}°`);

    fireEvent.click(screen.getByTestId('clip-joint-reset'));
    expect(screen.getByTestId('clip-joint-peak-value').textContent).toBe('0');
    expect(screen.getByTestId('clip-joint-amplitude-value').textContent).toBe('100%');
    expect(hudValue('elbow')).toBe(elbowBefore);

    // Переключение сустава: туловище (midline) редактируется отдельно.
    fireEvent.click(screen.getByTestId('clip-joint-btn-2'));
    expect(screen.getByTestId('clip-joint-btn-2').getAttribute('aria-pressed')).toBe('true');
    const torsoBefore = hudValue('torso');
    fireEvent.change(screen.getByTestId('clip-phase'), { target: { value: '50' } });
    fireEvent.change(screen.getByTestId('clip-joint-peak'), { target: { value: '10' } });
    expect(hudValue('torso')).not.toBe(torsoBefore);
    expect(hudValue('torso')).toContain('26°');
  });

  it('динамика, траектория, пресеты, фазы и переключение шаблона', () => {
    const { container } = render(<BiomechanicsClipEditor />);

    // Транспорт: шаг фазы и чипы фаз.
    fireEvent.click(screen.getByTestId('clip-step-forward'));
    expect((screen.getByTestId('clip-phase') as HTMLInputElement).value).toBe('2');
    expect(screen.getByTestId('clip-phase-status').textContent).toContain('2%');
    fireEvent.click(screen.getByTestId('clip-step-back'));
    expect((screen.getByTestId('clip-phase') as HTMLInputElement).value).toBe('0');
    fireEvent.click(screen.getByTestId('clip-phase-btn-4'));
    expect((screen.getByTestId('clip-phase') as HTMLInputElement).value).toBe('75');
    expect(screen.getByTestId('clip-phase-status').textContent).toContain('Верхняя точка');
    expect(hudValue('knee')).toContain('170°');
    expect(screen.getByTestId('clip-speed').textContent).toContain('0.5');
    fireEvent.click(screen.getByTestId('clip-speed'));
    expect(screen.getByTestId('clip-speed').textContent).toContain('1');

    // Динамика: длительность и пауза (максимум паузы зависит от длительности: 21% таймлайна).
    fireEvent.change(screen.getByTestId('clip-duration'), { target: { value: '4' } });
    expect(screen.getByTestId('clip-duration-value').textContent).toBe('4.0');
    expect(screen.getByTestId('clip-kpi-duration').textContent).toContain('4.0');
    const holdInput = screen.getByTestId('clip-hold') as HTMLInputElement;
    expect(holdInput.max).toBe('0.8');
    fireEvent.change(holdInput, { target: { value: '0.5' } });
    expect(screen.getByTestId('clip-hold-value').textContent).toBe('0.50');
    fireEvent.change(screen.getByTestId('clip-duration'), { target: { value: '1.5' } });
    expect(holdInput.max).toBe('0.3');
    expect(holdInput.value).toBe('0.3');
    expect(screen.getByTestId('clip-hold-value').textContent).toBe('0.30');
    fireEvent.change(screen.getByTestId('clip-duration'), { target: { value: '4' } });

    // Траектория: перенос вперёд и подъём.
    fireEvent.change(screen.getByTestId('clip-trajectory-forward'), { target: { value: '50' } });
    expect(screen.getByTestId('clip-trajectory-value').textContent).toBe('50');
    fireEvent.click(screen.getByTestId('clip-phase-btn-4'));
    expect(hudValue('root')).toContain('вперёд 50 см');
    expect(hudValue('root')).toContain('вверх 40 см');
    fireEvent.change(screen.getByTestId('clip-trajectory-rise'), { target: { value: '50' } });
    expect(screen.getByTestId('clip-rise-value').textContent).toBe('50%');
    expect(hudValue('root')).toContain('вверх 20 см');
    expect(screen.getByTestId('clip-summary-rise').textContent).toContain('20 см');

    // Пресеты.
    fireEvent.click(screen.getByTestId('clip-preset-high_box'));
    expect((screen.getByTestId('clip-box-height') as HTMLInputElement).value).toBe('60');
    fireEvent.click(screen.getByTestId('clip-preset-slow_hold'));
    expect((screen.getByTestId('clip-duration') as HTMLInputElement).value).toBe('4.6');
    expect((screen.getByTestId('clip-hold') as HTMLInputElement).value).toBe('0.7');
    expect(screen.getByTestId('clip-export-msg').textContent).toContain('Пресет применён');

    // Сброс всего.
    fireEvent.click(screen.getByTestId('clip-reset-all'));
    expect((screen.getByTestId('clip-box-height') as HTMLInputElement).value).toBe('40');
    expect((screen.getByTestId('clip-duration') as HTMLInputElement).value).toBe('3.2');

    // Шаблон «Прямой удар правой»: без тумбы, 7 суставов, другой HUD.
    fireEvent.click(screen.getByTestId('clip-template-straight_punch'));
    expect(screen.getByTestId('clip-template-straight_punch').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('clip-kpi-box')).toBeNull();
    expect(container.querySelector('[data-testid="clip-box-height"]')).toBeNull();
    expect(container.querySelectorAll('[data-testid^="clip-joint-btn-"]').length).toBe(7);
    expect(screen.getByTestId('clip-hud-shoulder')).toBeTruthy();
    expect(screen.getByTestId('clip-joint-btn-2').textContent).toContain('Плечо · приведение');
    fireEvent.click(screen.getByTestId('clip-preset-punch_amplitude'));
    expect(screen.getByTestId('clip-joint-peak-value').textContent).toBe('12');
    fireEvent.click(screen.getByTestId('clip-phase-btn-4'));
    expect(hudValue('torso')).not.toContain('—');
    // Возврат к зашагиванию.
    fireEvent.click(screen.getByTestId('clip-template-step_up'));
    expect(screen.getByTestId('clip-kpi-box').textContent).toContain('40');
  });

  it('Play/Pause идёт по таймеру, reduced-motion отключает автоплей, ручной шаг работает', () => {
    vi.useFakeTimers();
    render(<BiomechanicsClipEditor />);
    const play = screen.getByTestId('clip-play') as HTMLButtonElement;
    fireEvent.click(play);
    expect(play.getAttribute('aria-pressed')).toBe('true');
    act(() => {
      vi.advanceTimersByTime(250);
    });
    const slider = screen.getByTestId('clip-phase') as HTMLInputElement;
    expect(Number(slider.value)).toBeGreaterThan(0);
    fireEvent.click(play);
    const stopped = Number(slider.value);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(Number(slider.value)).toBe(stopped);
    vi.useRealTimers();

    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      render(<BiomechanicsClipEditor />);
      const plays = screen.getAllByTestId('clip-play') as HTMLButtonElement[];
      const reducedPlay = plays[plays.length - 1];
      expect(reducedPlay.disabled).toBe(true);
      expect(screen.getAllByText(/reduced-motion/).length).toBeGreaterThan(0);
      fireEvent.click(screen.getAllByTestId('clip-step-forward')[1]);
      const sliders = screen.getAllByTestId('clip-phase') as HTMLInputElement[];
      expect(sliders[sliders.length - 1].value).toBe('2');
    } finally {
      window.matchMedia = original;
    }
  });

  it('экспорт JSON сохраняет проект локально; видео/PNG честно отказывают без WebGL/MediaRecorder', async () => {
    render(<BiomechanicsClipEditor />);
    fireEvent.click(screen.getByTestId('clip-export-json'));
    await waitFor(() => expect(shareMock).toHaveBeenCalledTimes(1));
    const call = shareMock.mock.calls[0] as unknown as [string, string, string];
    expect(call[0]).toBe('biomech-clip-step_up_right.json');
    expect(call[2]).toContain('application/json');
    const parsed = JSON.parse(call[1]) as {
      schema: string;
      templateId: string;
      equipment: { heightCm: number };
      derived: { box: { heightCm: number } | null };
    };
    expect(parsed.schema).toBe('biomechanics.clip.v1');
    expect(parsed.templateId).toBe('step_up');
    expect(parsed.equipment.heightCm).toBe(40);
    expect(parsed.derived.box?.heightCm).toBe(40);
    await waitFor(() => expect(screen.getByTestId('clip-export-msg').textContent).toMatch(/сохранён|скачан/));

    fireEvent.click(screen.getByTestId('clip-export-video'));
    await waitFor(() => expect(screen.getByTestId('clip-export-msg').textContent).toMatch(/WebGL|MediaRecorder/));
    expect(shareMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('clip-export-png'));
    await waitFor(() => expect(screen.getByTestId('clip-export-msg').textContent).toMatch(/3D-сцена недоступна/));
    expect(shareMock).toHaveBeenCalledTimes(1);
  });

  it('drawClipExportFrame вписывает 3D-кадр без обрезки (contain) и рисует HUD', () => {
    const drawCalls: unknown[][] = [];
    const texts: string[] = [];
    const fakeCtx = {
      save: () => {},
      restore: () => {},
      fillRect: () => {},
      fillText: (text: string) => texts.push(text),
      drawImage: (...args: unknown[]) => drawCalls.push(args),
    } as unknown as CanvasRenderingContext2D;
    const state = {
      titleRu: 'Зашагивание на тумбу',
      phaseLabel: 'Верхняя точка',
      phasePct: 75,
      timeSec: 2.4,
      durationSec: 3.2,
      rows: [{ labelRu: 'Колено (вед. нога)', valueRu: '170°' }],
    };
    // Портретный источник (как мобильный контейнер): весь кадр вписан в 1280×720 с полями по бокам.
    const portrait = { width: 400, height: 400 } as unknown as CanvasImageSource;
    drawClipExportFrame(fakeCtx, portrait, 1280, 720, state);
    expect(drawCalls[0]).toEqual([portrait, 280, 0, 720, 720]);
    expect(texts).toContain('Зашагивание на тумбу');
    expect(texts.some((t) => t.includes('Колено (вед. нога): 170°'))).toBe(true);

    // 16:9 экспортный рендер (1280×720): вписывается без полей и обрезки — фигура не теряется.
    drawCalls.length = 0;
    const wide = { width: 1280, height: 720 } as unknown as CanvasImageSource;
    drawClipExportFrame(fakeCtx, wide, 1280, 720, state);
    expect(drawCalls[0]).toEqual([wide, 0, 0, 1280, 720]);
    // Без источника (честный fallback) drawImage не вызывается, но HUD рисуется.
    drawCalls.length = 0;
    drawClipExportFrame(fakeCtx, null, 1280, 720, state);
    expect(drawCalls.length).toBe(0);
  });

  it('drawClipOverlay рисует заголовок, фазу, строки HUD и прогресс-бар (2D canvas)', () => {
    const calls: string[] = [];
    const fakeCtx = {
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      fillRect: (...args: number[]) => calls.push(`rect:${args.join(',')}`),
      fillText: (text: string, _x: number, _y: number) => calls.push(`text:${text}`),
      drawImage: () => calls.push('drawImage'),
    } as unknown as CanvasRenderingContext2D;
    drawClipOverlay(fakeCtx, 1280, 720, {
      titleRu: 'Зашагивание на тумбу',
      phaseLabel: 'Верхняя точка',
      phasePct: 75,
      timeSec: 2.4,
      durationSec: 3.2,
      rows: [
        { labelRu: 'Колено (вед. нога)', valueRu: '170°' },
        { labelRu: 'Тумба', valueRu: '60 см' },
      ],
    });
    expect(calls).toContain('save');
    expect(calls).toContain('restore');
    expect(calls).toContain('text:Зашагивание на тумбу');
    expect(calls.some((c) => c.includes('75% · Верхняя точка'))).toBe(true);
    expect(calls.some((c) => c.includes('2.4 / 3.2 с'))).toBe(true);
    expect(calls.some((c) => c.includes('Колено (вед. нога): 170°'))).toBe(true);
    expect(calls.some((c) => c.includes('Тумба: 60 см'))).toBe(true);
    // Прогресс-бар: фон + заполнение 75% ширины.
    expect(calls).toContain('rect:0,712,1280,8');
    expect(calls).toContain('rect:0,712,960,8');
  });
});
