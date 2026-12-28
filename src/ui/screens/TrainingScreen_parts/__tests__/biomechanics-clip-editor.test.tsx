import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BiomechanicsClipEditor, drawClipExportFrame, drawClipOverlay } from '../BiomechanicsClipEditor';
import { CLIP_EN_DICT, clipEn, clipEnHudValue, clipEnWarning } from '../biomechanics-clip-en';
import { setLocale } from '../../../../data/interactions-labels';
import {
  clampClipEdit,
  clipJointAngle,
  defaultClipEdit,
  resolveClip,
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
    cleanup();
    setLocale('ru');
    shareMock.mockClear();
  });

  afterEach(() => {
    cleanup();
    setLocale('ru');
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

describe('BiomechanicsClipEditor — RU/EN (UI-side словарь статических строк движка clip-edit)', () => {
  beforeEach(() => {
    cleanup();
    setLocale('ru');
  });

  afterEach(() => {
    cleanup();
    setLocale('ru');
  });

  it('CLIP_EN_DICT: все EN непустые, без кириллицы и отличны от RU; неизвестная строка → RU-fallback', () => {
    const keys = Object.keys(CLIP_EN_DICT);
    expect(keys.length).toBeGreaterThanOrEqual(30);
    for (const key of keys) {
      const en = CLIP_EN_DICT[key];
      expect(typeof en, `EN для «${key}» — строка`).toBe('string');
      expect(en.trim().length, `пустой EN для «${key}»`).toBeGreaterThan(0);
      expect(en, `EN с крайними пробелами для «${key}»`).toBe(en.trim());
      expect(en, `EN совпадает с RU для «${key}»`).not.toBe(key);
      expect(/[А-Яа-яЁё]/.test(en), `кириллица в EN для «${key}»: ${en}`).toBe(false);
    }
    expect(clipEn('ru', 'Зашагивание на тумбу')).toBe('Зашагивание на тумбу');
    expect(clipEn('en', 'Зашагивание на тумбу')).toBe('Step-up onto box');
    expect(clipEn('en', 'неизвестная строка движка')).toBe('неизвестная строка движка');
    expect(clipEnHudValue('ru', 'box', '40 см')).toBe('40 см');
    expect(clipEnHudValue('ru', 'root', 'вперёд 50 см · вверх 40 см')).toBe('вперёд 50 см · вверх 40 см');
    expect(clipEnHudValue('en', 'box', '40 см')).toBe('40 cm');
    expect(clipEnHudValue('en', 'root', 'вперёд 50 см · вверх 40 см')).toBe('forward 50 cm · up 40 cm');
    expect(clipEnHudValue('en', 'knee', '170°')).toBe('170°');
  });

  it('EN: шаблоны, KPI, HUD, фазы, пресеты, карточки и сводка переведены, RU-утечек в тексте нет', () => {
    act(() => setLocale('en'));
    const { container } = render(<BiomechanicsClipEditor anthropometry={{ heightCm: 178, bodyWeightKg: 80 }} />);
    expect(screen.getByTestId('biomech-clip-editor').getAttribute('aria-label')).toBe('Biomechanics 3D clip editor');
    expect(container.textContent).toContain('3D clip · clip editor');
    expect(screen.getByTestId('clip-template-step_up').textContent).toBe('Step-up onto box');
    expect(screen.getByTestId('clip-template-straight_punch').textContent).toBe('Straight right punch');
    expect(container.textContent).toContain(
      'The right foot steps onto the box, the body rises by extending the support leg with a trunk lean',
    );
    expect(screen.getByTestId('clip-kpi-duration').textContent).toBe('Duration: 3.2 s');
    expect(screen.getByTestId('clip-kpi-box').textContent).toBe('Box: 40 cm');
    expect(container.textContent).toContain('35 joints · 107 bundles');
    expect(screen.getByTestId('biomech-clip-3d-fallback').textContent).toContain('3D scene unavailable (no WebGL)');

    // HUD: подписи суставов/тумбы/таза и единицы EN.
    expect(screen.getByTestId('clip-hud-elbow').textContent).toContain('Elbow');
    expect(screen.getByTestId('clip-hud-torso').textContent).toContain('Torso');
    expect(screen.getByTestId('clip-hud-knee').textContent).toContain('Knee (lead leg)');
    expect(screen.getByTestId('clip-hud-box').textContent).toMatch(/Box.*40 cm/);
    expect(screen.getByTestId('clip-hud-root').textContent).toContain('Pelvis');
    expect(screen.getByTestId('clip-hud-root').textContent).toContain('forward 0 cm · up 0 cm');

    // Фазы, пресеты, суставы, камера, транспорт.
    expect(screen.getByTestId('clip-phase-btn-4').textContent).toBe('Top · stand on box');
    expect(screen.getByTestId('clip-phase-status').textContent).toContain('Stand before box');
    expect(screen.getByTestId('clip-preset-standard').textContent).toBe('Standard');
    expect(screen.getByTestId('clip-preset-high_box').textContent).toBe('High box 60 cm');
    expect(screen.getByTestId('clip-preset-slow_hold').textContent).toBe('Slow · pause');
    expect(screen.getByTestId('clip-joint-btn-0').textContent).toBe('Elbow');
    expect(screen.getByTestId('clip-joint-btn-2').textContent).toBe('Torso · lean');
    expect(screen.getByTestId('clip-view-side').textContent).toBe('Side');
    expect(screen.getByTestId('clip-view-front').textContent).toBe('Front');
    expect(screen.getByTestId('clip-speed').textContent).toBe('Speed 0.5×');
    expect(screen.getByTestId('clip-play').textContent).toBe('▶ Play');

    // Карточки, геометрия, экспорт, сводка и дисклеймер.
    expect(screen.getByTestId('clip-card-equipment').textContent).toContain('Box (equipment)');
    expect(screen.getByTestId('clip-card-joints').textContent).toContain('Joint and angle');
    expect(screen.getByTestId('clip-card-dynamics').textContent).toContain('Dynamics and trajectory');
    expect(screen.getByTestId('clip-card-export').textContent).toContain('Export (local, offline)');
    expect(screen.getByTestId('clip-export-png').textContent).toBe('🖼 PNG frame');
    expect(screen.getByTestId('clip-export-json').textContent).toBe('📦 JSON project');
    expect(screen.getByTestId('clip-export-msg').textContent).toContain('Video: canvas.captureStream');
    expect(screen.getByTestId('clip-geometry-note').textContent).toContain('Model estimate: hip flexion');
    expect(screen.getByTestId('clip-summary-path').textContent).toMatch(/^Pelvis path: [\d.]+ cm$/);
    expect(screen.getByTestId('clip-summary-duration').textContent).toBe('Duration: 3.2 s');
    expect(screen.getByTestId('clip-summary-ranges').textContent).toContain('Knee:');
    expect(screen.getByTestId('clip-summary-ranges').textContent).toContain('Torso · lean:');
    expect(screen.getByTestId('clip-model-note').textContent).toContain('Model illustrative animation');
    expect(screen.getByTestId('clip-model-note').textContent).not.toContain('не медицинская');
    expect(screen.getByTestId('biomech-clip-editor').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);

    // Сообщения действий EN.
    fireEvent.click(screen.getByTestId('clip-preset-high_box'));
    expect(screen.getByTestId('clip-export-msg').textContent).toBe('Preset applied.');
    fireEvent.click(screen.getByTestId('clip-reset-all'));
    expect(screen.getByTestId('clip-export-msg').textContent).toBe('Clip reset to default parameters.');

    // Шаблон «Straight right punch»: суставы/фазы/HUD из движка тоже EN.
    fireEvent.click(screen.getByTestId('clip-template-straight_punch'));
    expect(screen.getByTestId('clip-phase-btn-0').textContent).toBe('Stance/guard');
    expect(screen.getByTestId('clip-joint-btn-2').textContent).toBe('Shoulder · adduction');
    expect(screen.getByTestId('clip-hud-shoulder').textContent).toContain('Shoulder (strike)');
    expect(screen.getByTestId('clip-summary-ranges').textContent).toContain('Torso · rotation:');
    expect(screen.getByTestId('biomech-clip-editor').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
  });

  it('clipEnWarning: все 6 шаблонов warnings из clip-edit.ts → EN без кириллицы (payload валидации — RU), RU-ветка и неизвестное — fallback', () => {
    const fixedHeight =
      'Высота тумбы выше предела упрощённой 2-звенной модели: сгибание показано по предельному ориентиру (модельно).';
    const fixedBox = 'Часть углов тумбы ограничена границами модели (minDeg…maxDeg).';
    const jointMissing = 'Сустав ELBOW.flexion_extension не найден в клипе.';
    const curveClamped = 'KNEE: часть кривой ограничена границами модели (minDeg…maxDeg).';
    const pelvisMin =
      'Перенос таза вперёд увеличен до 18.5 см: модельный минимум по длине стопы, чтобы стопа не входила в тумбу.';
    const validation = 'Валидация: joints[0] KNEE: неизвестный сустав (нет в каталоге 35)';

    for (const w of [fixedHeight, fixedBox, jointMissing, curveClamped, pelvisMin]) {
      expect(clipEnWarning('ru', w)).toBe(w);
      const en = clipEnWarning('en', w);
      expect(en).not.toBe(w);
      expect(en, `кириллица в EN warning: ${en}`).not.toMatch(/[А-Яа-яЁё]/);
    }
    expect(clipEnWarning('en', fixedHeight)).toContain('Box height is above the limit');
    expect(clipEnWarning('en', fixedBox)).toBe('Some box angles are limited by the model bounds (minDeg…maxDeg).');
    expect(clipEnWarning('en', jointMissing)).toBe('Joint ELBOW.flexion_extension was not found in the clip.');
    expect(clipEnWarning('en', curveClamped)).toBe(
      'KNEE: part of the curve is limited by the model bounds (minDeg…maxDeg).',
    );
    expect(clipEnWarning('en', pelvisMin)).toContain('Pelvis forward shift increased to 18.5 cm');

    // Валидация: префикс EN, payload движка (RU) остаётся честно как есть; RU-ветка — байт-в-байт.
    expect(clipEnWarning('en', validation)).toBe('Validation: joints[0] KNEE: неизвестный сустав (нет в каталоге 35)');
    expect(clipEnWarning('ru', validation)).toBe(validation);
    // Неизвестное → честный RU-fallback.
    expect(clipEnWarning('en', 'неизвестное предупреждение движка')).toBe('неизвестное предупреждение движка');
  });

  it('EN warnings в UI: тумба 90 см → предупреждения переведены без кириллицы; live-возврат RU — прежние фразы', () => {
    act(() => setLocale('en'));
    const anthropometry = { heightCm: 178, bodyWeightKg: 80 };
    const { container } = render(<BiomechanicsClipEditor anthropometry={anthropometry} />);
    const slider = screen.getByTestId('clip-box-height') as HTMLInputElement;
    fireEvent.change(slider, { target: { value: '90' } });

    const base = defaultClipEdit('step_up');
    const expected = resolveClip(
      clampClipEdit({ ...base, equipment: { ...base.equipment, heightCm: 90 } }),
      anthropometry,
    );
    expect(expected.warnings.length).toBeGreaterThan(0);
    const warningsEl = screen.getByTestId('clip-warnings');
    const warnText = warningsEl.textContent ?? '';
    expect(warnText).not.toMatch(/[А-Яа-яЁё]/);
    expect(warnText).toContain('Box height is above the limit');
    for (const w of expected.warnings) {
      expect(warnText).toContain(clipEnWarning('en', w));
    }

    // Live-переключение на RU: предупреждения возвращаются байт-в-байт как в движке.
    act(() => setLocale('ru'));
    const ruText = screen.getByTestId('clip-warnings').textContent ?? '';
    expect(ruText).toContain('Высота тумбы выше предела');
    for (const w of expected.warnings) expect(ruText).toContain(w);
    expect(container.querySelector('[data-testid="clip-warnings"]')).toBeTruthy();
  });

  it('RU по умолчанию и live-переключение RU↔EN возвращает подписи (шаблон/HUD/фаза/пресет)', () => {
    const { container } = render(<BiomechanicsClipEditor />);
    expect(screen.getByTestId('clip-template-step_up').textContent).toBe('Зашагивание на тумбу');
    expect(screen.getByTestId('clip-hud-knee').textContent).toContain('Колено (вед. нога)');
    expect(screen.getByTestId('clip-phase-btn-4').textContent).toBe('Верхняя точка · стойка на тумбе');
    expect(screen.getByTestId('clip-preset-high_box').textContent).toBe('Высокая тумба 60 см');
    expect(screen.getByTestId('clip-export-msg').textContent).toContain('Видео: canvas.captureStream');

    act(() => setLocale('en'));
    expect(screen.getByTestId('clip-template-step_up').textContent).toBe('Step-up onto box');
    expect(screen.getByTestId('clip-hud-knee').textContent).toContain('Knee (lead leg)');
    expect(screen.getByTestId('clip-phase-btn-4').textContent).toBe('Top · stand on box');
    expect(screen.getByTestId('clip-preset-high_box').textContent).toBe('High box 60 cm');
    expect(container.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);

    act(() => setLocale('ru'));
    expect(screen.getByTestId('clip-template-step_up').textContent).toBe('Зашагивание на тумбу');
    expect(screen.getByTestId('clip-hud-knee').textContent).toContain('Колено (вед. нога)');
    expect(screen.getByTestId('clip-phase-btn-4').textContent).toBe('Верхняя точка · стойка на тумбе');
    expect(screen.getByTestId('clip-preset-high_box').textContent).toBe('Высокая тумба 60 см');
  });

  it('drawClipOverlay: locale=en рисует EN-дисклеймер/единицы; state без locale — прежний RU', () => {
    const calls: string[] = [];
    const fakeCtx = {
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      fillRect: () => {},
      fillText: (text: string) => calls.push(`text:${text}`),
      drawImage: () => {},
    } as unknown as CanvasRenderingContext2D;
    drawClipOverlay(fakeCtx, 1280, 720, {
      titleRu: clipEn('en', 'Зашагивание на тумбу'),
      phaseLabel: clipEn('en', 'Верхняя точка · стойка на тумбе'),
      phasePct: 75,
      timeSec: 2.4,
      durationSec: 3.2,
      rows: [
        { labelRu: clipEn('en', 'Колено (вед. нога)'), valueRu: '170°' },
        { labelRu: clipEn('en', 'Тумба'), valueRu: clipEnHudValue('en', 'box', '60 см') },
      ],
      locale: 'en',
    });
    expect(calls).toContain('text:Step-up onto box');
    expect(calls.some((c) => c.includes('75% · Top · stand on box'))).toBe(true);
    expect(calls.some((c) => c.includes('2.4 / 3.2 s'))).toBe(true);
    expect(calls.some((c) => c.includes('BodyBuildHealth · 3D biomechanics · model estimate, not a diagnosis'))).toBe(
      true,
    );
    expect(calls.some((c) => c.includes('Knee (lead leg): 170°'))).toBe(true);
    expect(calls.some((c) => c.includes('Box: 60 cm'))).toBe(true);
    expect(calls.join('\n')).not.toMatch(/[А-Яа-яЁё]/);

    // Без locale state (как в старых вызовах) — прежний RU-вывод.
    calls.length = 0;
    drawClipOverlay(fakeCtx, 1280, 720, {
      titleRu: 'Зашагивание на тумбу',
      phaseLabel: 'Верхняя точка',
      phasePct: 75,
      timeSec: 2.4,
      durationSec: 3.2,
      rows: [{ labelRu: 'Колено (вед. нога)', valueRu: '170°' }],
    });
    expect(calls.some((c) => c.includes('2.4 / 3.2 с'))).toBe(true);
    expect(calls.some((c) => c.includes('3D-биомеханика'))).toBe(true);
    expect(calls.some((c) => c.includes('Колено (вед. нога): 170°'))).toBe(true);
  });
});
