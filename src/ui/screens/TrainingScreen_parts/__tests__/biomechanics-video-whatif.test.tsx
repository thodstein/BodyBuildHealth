import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BiomechanicsVideoPanel } from '../BiomechanicsVideoPanel';
import { defaultAnthropometry } from '../../../../engines/biomechanics/anthropometry';
import { getExerciseBySlug } from '../../../../engines/biomechanics/exercises';
import { parseWhatIfTargetCueJson } from '../../../../engines/biomechanics/video-whatif';
import type { DisciplineProfile } from '../../../../engines/biomechanics/types';

// В jsdom нет WebGL — Split-Screen 3D обязан деградировать в fallback (как в студийном тесте).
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

// Pose Landmarker в jsdom не загружается (локальный WASM); управляемый мок для live-путей панели.
const poseEngineMock = vi.hoisted(() => ({ landmarker: null as any }));
vi.mock('../../../../engines/cv/pose-engine', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    getPoseLandmarker: vi.fn(async () => poseEngineMock.landmarker),
  };
});

// Семплер видео с world_landmarks: управляемый мок (в What-If тестах не используется, но панель его импортирует).
const videoCaptureMock = vi.hoisted(() => ({
  sample: null as null | ((video: HTMLVideoElement, opts?: any) => Promise<any>),
}));
vi.mock('../../../../engines/biomechanics/video-capture', () => ({
  sampleVideoWithWorldLandmarks: (video: HTMLVideoElement, opts?: any) => {
    if (!videoCaptureMock.sample) throw new Error('videoCaptureMock.sample is not configured');
    return videoCaptureMock.sample(video, opts);
  },
}));

// shareBiomechFile: по умолчанию реальная реализация; в тесте экспорта — управляемый mock.
const exportMock = vi.hoisted(() => ({
  share: null as null | ((...args: any[]) => Promise<boolean>),
}));
vi.mock('../../../../engines/biomechanics/export', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    shareBiomechFile: (...args: any[]) =>
      exportMock.share ? exportMock.share(...args) : actual.shareBiomechFile(...args),
  };
});

const WHATIF_CUES_KEY = 'he_biomech_whatif_cues_v1';

function buildProps() {
  const exercise = getExerciseBySlug('barbell_back_squat_high_bar');
  if (!exercise) throw new Error('exercise barbell_back_squat_high_bar not found');
  return {
    anthropometry: defaultAnthropometry({ sex: 'MALE' as const, heightCm: 178, bodyWeightKg: 82 }),
    discipline: 'BODYBUILDING' as DisciplineProfile,
    exercise,
    onExerciseChange: vi.fn(),
  };
}

/** Запускает демо-трек, ставит на паузу и возвращает кадр к 0 (детерминированная геометрия позы). */
async function openDemoAtFrameZero(demoTestId = 'biomech-video-demo-ideal') {
  const props = buildProps();
  const utils = render(<BiomechanicsVideoPanel {...props} />);
  fireEvent.click(screen.getByTestId(demoTestId));
  await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
  const play = screen.getByTestId('biomech-video-play');
  if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);
  const slider = screen.getByTestId('biomech-video-timeline-slider') as HTMLInputElement;
  fireEvent.change(slider, { target: { value: '0' } });
  expect(slider.value).toBe('0');
  return { ...utils, props };
}

function editCount(): number {
  const text = screen.getByTestId('whatif-edit-count').textContent ?? '';
  const m = text.match(/(\d+)/);
  return m ? Number(m[1]) : -1;
}

describe('BiomechanicsVideoPanel — вкладка «Правка (What-If)» (ТЗ §5.7)', () => {
  beforeEach(() => {
    localStorage.clear();
    poseEngineMock.landmarker = null;
    videoCaptureMock.sample = null;
    exportMock.share = null;
  });

  it('вкладка открывается; до анализа — честное пустое состояние; после демо — панель с 0 правок, «Правок нет» и дисклеймером', async () => {
    const props = buildProps();
    const first = render(<BiomechanicsVideoPanel {...props} />);
    fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));
    expect(screen.getByTestId('biomech-video-tab-whatif').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('biomech-video-tabpanel-whatif').hidden).toBe(false);
    expect(screen.getByTestId('biomech-video-whatif-empty').textContent).toMatch(/после анализа/);
    expect(screen.queryByTestId('whatif-panel')).toBeNull();
    first.unmount();

    await openDemoAtFrameZero();
    fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));
    expect(screen.getByTestId('biomech-video-tabpanel-whatif').hidden).toBe(false);
    expect(screen.getByTestId('whatif-panel')).toBeTruthy();

    // До правок: счётчик 0, сводка «Правок нет», note — «не диагноз», ROM-клампа нет.
    expect(editCount()).toBe(0);
    expect(screen.getByTestId('whatif-edit-count').textContent).toMatch(/Правок:\s*0/);
    expect(screen.getByTestId('whatif-summary').textContent).toMatch(/Правок нет/);
    expect(screen.getByTestId('whatif-note').textContent).toMatch(/не диагноз/);
    expect(screen.queryByTestId('whatif-rom-clamp')).toBeNull();
    expect(screen.getByTestId('whatif-errors-none')).toBeTruthy();
    expect(screen.getByTestId('whatif-params-note').textContent).toMatch(/параметры плана|статическ|пересчитан/i);
    expect(screen.getByTestId('whatif-parameters').textContent).toMatch(/Вес грифа/);

    // MuscleDeltaList: топ-4 строки и полная таблица по кнопке «Все пучки (N)».
    const topRows = screen.getByTestId('whatif-top-muscles').querySelectorAll('[data-testid^="whatif-muscle-row-"]');
    expect(topRows.length).toBe(4);
    const showAll = screen.getByTestId('whatif-show-all');
    expect(showAll.textContent).toMatch(/Все пучки \(\d+\)/);
    expect(screen.queryByTestId('whatif-muscle-table')).toBeNull();
    fireEvent.click(showAll);
    const table = screen.getByTestId('whatif-muscle-table');
    const allRows = table.querySelectorAll('tbody tr');
    expect(allRows.length).toBeGreaterThanOrEqual(20);
    expect(showAll.getAttribute('aria-expanded')).toBe('true');

    // Моменты суставов (топ-6).
    const jointRows = screen.getByTestId('whatif-joint-moments').querySelectorAll('tbody tr');
    expect(jointRows.length).toBeGreaterThan(0);
    expect(jointRows.length).toBeLessThanOrEqual(6);

    // Слайдеры диапазонов из WHATIF_LIMITS, узлы сплайна и пресеты.
    for (const key of [
      'elbowFlexDeg',
      'elbowFlareDeg',
      'shoulderFlexDeg',
      'forearmStackDeg',
      'wristExtDeg',
      'hipFlexDeg',
      'kneeFlexDeg',
      'ankleFlexDeg',
      'kneeValgusDeg',
      'heelLiftCm',
      'stanceWidthCm',
      'toeOutDeg',
      'torsoLeanDeg',
      'pelvicTiltDeg',
      'hipShiftCm',
      'lumbarDeltaDeg',
      'thoracicDeltaDeg',
      'cervicalDeltaDeg',
      'barOffsetXCm',
      'barOffsetYCm',
      'barWeightKg',
      'gripWidthRatio',
      'benchAngleDeg',
      'tempoSec',
      'pauseSec',
      'romPct',
    ]) {
      const input = screen.getByTestId(`whatif-range-${key}`) as HTMLInputElement;
      expect(input.type).toBe('range');
      expect(screen.getByTestId(`whatif-val-${key}`)).toBeTruthy();
      expect(screen.getByTestId(`whatif-minus-${key}`)).toBeTruthy();
      expect(screen.getByTestId(`whatif-plus-${key}`)).toBeTruthy();
    }
    expect((screen.getByTestId('whatif-range-gripWidthRatio') as HTMLInputElement).step).toBe('0.01');
    expect((screen.getByTestId('whatif-range-elbowFlareDeg') as HTMLInputElement).min).toBe('-60');
    expect((screen.getByTestId('whatif-range-elbowFlareDeg') as HTMLInputElement).max).toBe('60');
    for (let i = 0; i < 3; i += 1) {
      expect(screen.getByTestId(`whatif-range-barNode${i}-dx`)).toBeTruthy();
      expect(screen.getByTestId(`whatif-range-barNode${i}-dy`)).toBeTruthy();
    }
    expect(screen.getByTestId('whatif-barpath-reset')).toBeTruthy();
    expect(screen.getByTestId('whatif-barpath-clear')).toBeTruthy();
    expect(screen.getByTestId('whatif-preset-elbows_tucked')).toBeTruthy();
    expect(screen.getByTestId('whatif-undo')).toBeDisabled();
    expect(screen.getByTestId('whatif-redo')).toBeDisabled();
  });

  it('слайдер/шаг меняют правки: edit-count, summary, MuscleDeltaList; undo/redo/reset работают', async () => {
    await openDemoAtFrameZero();
    fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));

    const summary0 = screen.getByTestId('whatif-summary').textContent ?? '';
    const range = screen.getByTestId('whatif-range-elbowFlareDeg') as HTMLInputElement;
    fireEvent.change(range, { target: { value: '-25' } });

    expect(editCount()).toBe(1);
    expect(screen.getByTestId('whatif-val-elbowFlareDeg').textContent).toMatch(/−25°|\+?-25°/);
    const summary1 = screen.getByTestId('whatif-summary').textContent ?? '';
    expect(summary1).not.toBe(summary0);
    expect(summary1).toMatch(/Факт → Правка/);
    expect(screen.getByTestId('whatif-undo')).not.toBeDisabled();

    // MuscleDeltaList: 4 строки топа, «Было % → Стало %», ±Δ п.п., ±Δ Н·м, мини-бары.
    const top = screen.getByTestId('whatif-top-muscles');
    const rows = Array.from(top.querySelectorAll<HTMLElement>('[data-testid^="whatif-muscle-row-"]'));
    expect(rows.length).toBe(4);
    for (const row of rows) {
      expect(row.textContent).toMatch(/Было \d+\.\d% → Стало \d+\.\d%/);
      expect(row.textContent).toMatch(/[+−]\d+\.\d п\.п\./);
      expect(row.textContent).toMatch(/[+−]\d+\.\d Н·м/);
      expect(row.getAttribute('data-before')).not.toBeNull();
      expect(row.getAttribute('data-after')).not.toBeNull();
      expect(row.querySelectorAll('.bv-whatif-fill').length).toBe(2);
    }
    // Полная таблица: строк столько же, сколько пучков в результате движка.
    fireEvent.click(screen.getByTestId('whatif-show-all'));
    const table = screen.getByTestId('whatif-muscle-table');
    expect(table.querySelectorAll('tbody tr').length).toBeGreaterThanOrEqual(rows.length);

    // Undo → 0 правок; Redo → правка возвращается; Reset → 0 и история очищена.
    fireEvent.click(screen.getByTestId('whatif-undo'));
    expect(editCount()).toBe(0);
    expect(screen.getByTestId('whatif-summary').textContent).toMatch(/Правок нет/);
    expect(screen.getByTestId('whatif-undo')).toBeDisabled();
    expect(screen.getByTestId('whatif-redo')).not.toBeDisabled();

    fireEvent.click(screen.getByTestId('whatif-redo'));
    expect(editCount()).toBe(1);
    expect(screen.getByTestId('whatif-summary').textContent).toMatch(/Факт → Правка/);

    fireEvent.click(screen.getByTestId('whatif-reset'));
    expect(editCount()).toBe(0);
    expect(screen.getByTestId('whatif-summary').textContent).toMatch(/Правок нет/);
    expect(screen.getByTestId('whatif-undo')).toBeDisabled();
    expect(screen.getByTestId('whatif-redo')).toBeDisabled();

    // Крупная кнопка nudge локтя: +5° → elbowFlexDeg = 5 (edit-count 1).
    fireEvent.click(screen.getByTestId('whatif-nudge-elbow-plus'));
    expect(editCount()).toBe(1);
    expect(screen.getByTestId('whatif-val-elbowFlexDeg').textContent).toMatch(/\+5°/);
    expect(screen.getByTestId('whatif-summary').textContent).toMatch(/Факт → Правка/);

    // Слайдер узла сплайна грифа: dx = 5 см учитывается как правка.
    fireEvent.click(screen.getByTestId('whatif-reset'));
    fireEvent.change(screen.getByTestId('whatif-range-barNode0-dx'), { target: { value: '5' } });
    expect(screen.getByTestId('whatif-val-barNode0-dx').textContent).toMatch(/\+5\.0 см/);
    expect(editCount()).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByTestId('whatif-barpath-clear'));
    expect(editCount()).toBe(0);

    // ROM Clamping: чрезмерное сгибание локтя ограничивается анатомическим ROM → предупреждение.
    fireEvent.change(screen.getByTestId('whatif-range-elbowFlexDeg'), { target: { value: '110' } });
    expect(screen.getByTestId('whatif-rom-clamp')).toBeTruthy();
    expect(screen.getByTestId('whatif-rom-clamp').textContent).toMatch(/ELBOW_/);
    fireEvent.click(screen.getByTestId('whatif-reset'));

    // ErrorDiff introduced: виртуальный каблук +2.5 см > порога 1.5 см → «Новая ошибка: Отрыв пятки».
    fireEvent.change(screen.getByTestId('whatif-range-heelLiftCm'), { target: { value: '2.5' } });
    expect(screen.getByTestId('whatif-introduced')).toBeTruthy();
    const introduced = screen.getByTestId('whatif-introduced-heel_lift');
    expect(introduced.textContent).toMatch(/Новая ошибка: Отрыв пятки/);
    expect(introduced.textContent).toMatch(/порог ≤ 1\.5 см/);
  });

  it('пресет elbows_tucked применяется; сохранение ориентира пишет localStorage (устойчиво к битому JSON); экспорт JSON отдаёт схему biomechanics.whatif.v1; охват переключается', async () => {
    const { props } = await openDemoAtFrameZero();
    fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));

    // Охват: по умолчанию frame; переключение aria-pressed.
    expect(screen.getByTestId('whatif-scope-frame').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('whatif-scope-phase').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByTestId('whatif-scope-phase'));
    expect(screen.getByTestId('whatif-scope-phase').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('whatif-scope-frame').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('whatif-scope-set').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByTestId('whatif-scope-set'));
    expect(screen.getByTestId('whatif-scope-set').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('whatif-scope-phase').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByTestId('whatif-scope-frame'));
    expect(screen.getByTestId('whatif-scope-frame').getAttribute('aria-pressed')).toBe('true');
    expect(editCount()).toBe(0);

    // Пресет: локти к корпусу (−25°) → правок ≥ 1, сводка «Факт → Правка».
    fireEvent.click(screen.getByTestId('whatif-preset-elbows_tucked'));
    expect(editCount()).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId('whatif-summary').textContent).toMatch(/Факт → Правка/);
    expect(screen.getByTestId('whatif-val-elbowFlareDeg').textContent).toMatch(/−25°/);
    expect(screen.getByTestId('whatif-save-cue')).not.toBeDisabled();

    // Сохранение целевого ориентира в localStorage.
    fireEvent.click(screen.getByTestId('whatif-save-cue'));
    expect(screen.getByTestId('whatif-cue-status').textContent).toMatch(/Ориентир сохранён \(1\)/);
    const stored = JSON.parse(localStorage.getItem(WHATIF_CUES_KEY) || '[]');
    expect(Array.isArray(stored)).toBe(true);
    expect(stored.length).toBe(1);
    expect(stored[0].exerciseSlug).toBe(props.exercise.slug);
    expect(stored[0].scope).toBe('frame');
    expect(stored[0].edits.elbowFlareDeg).toBe(-25);
    expect(typeof stored[0].id).toBe('string');
    expect(typeof stored[0].ts).toBe('number');
    expect(stored[0].summaryRu).toMatch(/Факт → Правка/);

    // Битый JSON в localStorage не роняет сохранение — запись перезаписывается валидным массивом.
    localStorage.setItem(WHATIF_CUES_KEY, '{broken json');
    fireEvent.click(screen.getByTestId('whatif-save-cue'));
    expect(screen.getByTestId('whatif-cue-status').textContent).toMatch(/Ориентир сохранён \(1\)/);
    const recovered = JSON.parse(localStorage.getItem(WHATIF_CUES_KEY) || '[]');
    expect(Array.isArray(recovered)).toBe(true);
    expect(recovered.length).toBe(1);

    // Экспорт JSON: shareBiomechFile с именем biomech-whatif-<slug>.json и валидной схемой ориентира.
    const shareFn = vi.fn(async () => true);
    exportMock.share = shareFn;
    fireEvent.click(screen.getByTestId('whatif-export-json'));
    await waitFor(() => expect(shareFn).toHaveBeenCalledTimes(1));
    const [filename, json, mime] = shareFn.mock.calls[0] as unknown as [string, string, string];
    expect(filename).toBe(`biomech-whatif-${props.exercise.slug}.json`);
    expect(mime).toBe('application/json');
    const parsed = parseWhatIfTargetCueJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.schema).toBe('biomechanics.whatif.v1');
      expect(parsed.value.exerciseSlug).toBe(props.exercise.slug);
      expect(parsed.value.edits.elbowFlareDeg).toBe(-25);
      expect(parsed.value.derived.editCount).toBeGreaterThanOrEqual(1);
    }
    await waitFor(() => expect(screen.getByTestId('whatif-cue-status').textContent).toMatch(/JSON ориентира сохранён/));
  });

  it('drag-хэндл локтя на SVG-сцене меняет elbowFlexDeg/счётчик правок; призрак факта и правленая поза рисуются', async () => {
    await openDemoAtFrameZero();
    fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));

    // Сцена What-If: призрак факта (пунктир), правленая поза и 6 хэндлов суставов.
    expect(screen.getByTestId('whatif-ghost-pose')).toBeTruthy();
    expect(screen.getByTestId('whatif-edited-pose')).toBeTruthy();
    for (const id of [
      'whatif-handle-elbow-L',
      'whatif-handle-elbow-R',
      'whatif-handle-knee-L',
      'whatif-handle-knee-R',
      'whatif-handle-hip-L',
      'whatif-handle-hip-R',
    ]) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }

    const handle = screen.getByTestId('whatif-handle-elbow-R');
    const cx = Number(handle.getAttribute('cx'));
    const cy = Number(handle.getAttribute('cy'));
    expect(Number.isFinite(cx)).toBe(true);
    expect(Number.isFinite(cy)).toBe(true);
    expect(editCount()).toBe(0);

    // jsdom не имеет PointerEvent; MouseEvent несёт clientX/clientY, а React слушает native 'pointerdown/move/up'.
    // В jsdom getBoundingClientRect() = 0 → координаты сцены 1:1 с clientX/clientY.
    const pointer = (type: string, x: number, y: number) =>
      fireEvent(handle, new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    pointer('pointerdown', cx, cy);
    pointer('pointermove', cx - 40, cy + 30);
    pointer('pointerup', cx - 40, cy + 30);

    await waitFor(() => expect(editCount()).toBeGreaterThan(0));
    expect(screen.getByTestId('whatif-summary').textContent).toMatch(/Факт → Правка/);
    const elbowVal = screen.getByTestId('whatif-val-elbowFlexDeg').textContent ?? '';
    expect(elbowVal).not.toBe('0°');
    expect(elbowVal).toMatch(/[+−]?\d+°/);
    // Правленая поза остаётся в сцене, хэндлы не пропадают.
    expect(screen.getByTestId('whatif-edited-pose')).toBeTruthy();
    expect(screen.getByTestId('whatif-handle-elbow-R')).toBeTruthy();

    // Повторный drag после отпускания не «залипает»: без pointerdown move игнорируется.
    const countAfterDrag = editCount();
    pointer('pointermove', cx - 80, cy + 60);
    expect(editCount()).toBe(countAfterDrag);
  });

  it('клавиатура и ARIA: хэндл — role=button/tabIndex/aria-label, svg role=group; ArrowRight +2°, Enter +2°, ArrowLeft −2°', async () => {
    await openDemoAtFrameZero();
    fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));
    const handle = screen.getByTestId('whatif-handle-elbow-R');
    const btn = handle.closest('[role="button"]') as Element | null;
    expect(btn).toBeTruthy();
    expect(btn?.getAttribute('tabindex')).toBe('0');
    expect(btn?.getAttribute('aria-label') ?? '').toMatch(/←\/→|Enter\/Space/);
    // В интерактивном режиме сцена — group (role=img скрыл бы кнопки-хэндлы от скринридера).
    expect(screen.getByTestId('biomech-scene-svg').getAttribute('role')).toBe('group');
    expect(screen.getByTestId('whatif-edited-pose')).toBeTruthy();

    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(editCount()).toBe(1);
    expect(screen.getByTestId('whatif-val-elbowFlexDeg').textContent ?? '').toMatch(/\+2°/);
    // Счётчик «Правок» — число изменённых параметров; повторное нажатие меняет значение того же сустава.
    fireEvent.keyDown(handle, { key: 'Enter' });
    expect(editCount()).toBe(1);
    expect(screen.getByTestId('whatif-val-elbowFlexDeg').textContent ?? '').toMatch(/\+4°/);
    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    expect(editCount()).toBe(1);
    expect(screen.getByTestId('whatif-val-elbowFlexDeg').textContent ?? '').toMatch(/\+2°/);
  });

  it('правки сохраняются при переключении вкладок и сбрасываются при смене упражнения', async () => {
    const { props, rerender } = await openDemoAtFrameZero();
    fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));
    fireEvent.click(screen.getByTestId('whatif-preset-elbows_tucked'));
    expect(editCount()).toBeGreaterThanOrEqual(1);

    // Переключение на другую вкладку и обратно: правки/история на месте.
    fireEvent.click(screen.getByTestId('biomech-video-tab-score'));
    expect(screen.getByTestId('biomech-video-tabpanel-whatif').hidden).toBe(true);
    fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));
    expect(screen.getByTestId('biomech-video-tabpanel-whatif').hidden).toBe(false);
    expect(editCount()).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId('whatif-val-elbowFlareDeg').textContent).toMatch(/−25°/);
    expect(screen.getByTestId('whatif-undo')).not.toBeDisabled();

    // Смена упражнения (slug) сбрасывает правки, историю и якорь.
    const bench = getExerciseBySlug('barbell_bench_press_flat');
    if (!bench) throw new Error('exercise barbell_bench_press_flat not found');
    rerender(<BiomechanicsVideoPanel {...props} exercise={bench} />);
    await waitFor(() => expect(editCount()).toBe(0));
    expect(screen.getByTestId('whatif-summary').textContent).toMatch(/Правок нет/);
    expect(screen.getByTestId('whatif-val-elbowFlareDeg').textContent).toMatch(/^0°/);
    expect(screen.getByTestId('whatif-undo')).toBeDisabled();
    expect(screen.getByTestId('whatif-redo')).toBeDisabled();
  });

  it('вход на вкладку What-If ставит таймлайн на паузу, а новый разбор/демо сбрасывает слой правок', async () => {
    const props = buildProps();
    render(<BiomechanicsVideoPanel {...props} />);
    fireEvent.click(screen.getByTestId('biomech-video-demo-ideal'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
    const play = () => screen.getByTestId('biomech-video-play');
    if (play().getAttribute('aria-pressed') !== 'true') fireEvent.click(play());
    expect(play().getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));
    expect(play().getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByTestId('whatif-nudge-elbow-plus'));
    expect(editCount()).toBeGreaterThan(0);

    // Новый демо-ролик меняет трек — правки прошлого ролика не должны молча применяться к новому кадру/PTS.
    fireEvent.click(screen.getByTestId('biomech-video-demo-wink'));
    await waitFor(() => expect(editCount()).toBe(0), { timeout: 10000 });
    expect(screen.getByTestId('whatif-summary').textContent).toMatch(/Правок нет/);
    expect(screen.getByTestId('whatif-undo')).toBeDisabled();
  });

  it('замкнутая цепь: переключатель whatif-closed-chain, счётчик правок, whatif-ik-info и сброс к факту', async () => {
    await openDemoAtFrameZero();
    fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));

    const toggle = screen.getByTestId('whatif-closed-chain');
    expect(toggle.textContent).toMatch(/Замкнутая цепь \(Two-Bone IK\)/);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(toggle.className).toMatch(/bv-whatif-btn/);
    expect(screen.getByTestId('whatif-panel').textContent).toMatch(/кисти на грифе, стопы на полу/);
    expect(screen.getByTestId('whatif-ik-info').textContent ?? '').toMatch(/Two-Bone IK выключена/);
    expect(editCount()).toBe(0);

    fireEvent.click(toggle);
    expect(screen.getByTestId('whatif-closed-chain').getAttribute('aria-pressed')).toBe('true');
    expect(editCount()).toBe(1);
    expect(screen.getByTestId('whatif-ik-info').textContent ?? '').toMatch(
      /Two-Bone IK: руки \d+ · ноги \d+ · невязка \d+\.\d см/,
    );
    expect(screen.getByTestId('whatif-summary').textContent ?? '').toMatch(
      /Замкнутая цепь \(Two-Bone IK\): руки \d+, ноги \d+, невязка \d+\.\d см/,
    );
    expect(screen.getByTestId('whatif-note').textContent ?? '').toMatch(/Two-Bone IK, 2D/);
    expect(screen.getByTestId('whatif-save-cue')).not.toBeDisabled();

    fireEvent.click(screen.getByTestId('whatif-reset'));
    expect(screen.getByTestId('whatif-closed-chain').getAttribute('aria-pressed')).toBe('false');
    expect(editCount()).toBe(0);
    expect(screen.getByTestId('whatif-ik-info').textContent ?? '').toMatch(/Two-Bone IK выключена/);
    expect(screen.getByTestId('whatif-undo')).toBeDisabled();
  });

  it('замкнутая цепь: undo/redo, ориентир и экспорт JSON сохраняют closedChainIk', async () => {
    await openDemoAtFrameZero();
    fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));

    fireEvent.click(screen.getByTestId('whatif-closed-chain'));
    expect(editCount()).toBe(1);
    expect(screen.getByTestId('whatif-closed-chain').getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByTestId('whatif-undo'));
    expect(editCount()).toBe(0);
    expect(screen.getByTestId('whatif-closed-chain').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByTestId('whatif-redo'));
    expect(editCount()).toBe(1);
    expect(screen.getByTestId('whatif-closed-chain').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('whatif-ik-info').textContent ?? '').toMatch(/Two-Bone IK: руки/);

    fireEvent.click(screen.getByTestId('whatif-save-cue'));
    const stored = JSON.parse(localStorage.getItem(WHATIF_CUES_KEY) || '[]');
    expect(Array.isArray(stored)).toBe(true);
    expect(stored[0].edits.closedChainIk).toBe(true);

    const shareFn = vi.fn(async () => true);
    exportMock.share = shareFn;
    fireEvent.click(screen.getByTestId('whatif-export-json'));
    await waitFor(() => expect(shareFn).toHaveBeenCalledTimes(1));
    const [, json] = shareFn.mock.calls[0] as unknown as [string, string, string];
    const parsed = parseWhatIfTargetCueJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.edits.closedChainIk).toBe(true);
  });
});
