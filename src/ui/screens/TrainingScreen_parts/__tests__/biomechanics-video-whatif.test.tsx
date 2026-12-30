import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BiomechanicsVideoPanel } from '../BiomechanicsVideoPanel';
import { BiomechanicsRadarChart, BiomechanicsVideoStage } from '../BiomechanicsVideoStage';
import { BiomechanicsVideoWhatIfPanel } from '../BiomechanicsVideoWhatIfPanel';
import {
  computeAngleArcGeometry,
  computeCameraFramingStatus,
  computeSparklineSeries,
  drawDisciplineHudOverlay,
  drawSideBySideExportFrame,
  sampleSplinePoints2D,
  segmentBarPathByWlPhases,
} from '../BiomechanicsVideoOverlay';
import { defaultAnthropometry } from '../../../../engines/biomechanics/anthropometry';
import { getExerciseBySlug } from '../../../../engines/biomechanics/exercises';
import {
  computeVideoWhatIf,
  defaultBarPathNodes,
  emptyVideoWhatIfEdits,
  parseWhatIfTargetCueJson,
  type WhatIfPosePoint,
} from '../../../../engines/biomechanics/video-whatif';
import type { CvAnalysisResult, CvTelemetryFrame } from '../../../../engines/biomechanics/cv-pipeline';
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
    // When onJointPointerDrag (computeJointDragEdit) is wired, dragging elbow pivots at the shoulder (shoulderFlexDeg);
    // legacy onJointDrag fallback updates elbowFlexDeg directly.
    const elbowVal = screen.getByTestId('whatif-val-elbowFlexDeg').textContent ?? '';
    const shoulderVal = screen.getByTestId('whatif-val-shoulderFlexDeg').textContent ?? '';
    expect(elbowVal !== '0°' || shoulderVal !== '0°').toBe(true);
    expect(elbowVal).toMatch(/[+−]?\d+°/);
    expect(shoulderVal).toMatch(/[+−]?\d+°/);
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

function makeStagePose(): WhatIfPosePoint[] {
  const pts: WhatIfPosePoint[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.99 }));
  pts[0] = { x: 0.5, y: 0.14, visibility: 0.99 };
  pts[11] = { x: 0.44, y: 0.28, visibility: 0.99 };
  pts[12] = { x: 0.56, y: 0.28, visibility: 0.99 };
  pts[13] = { x: 0.36, y: 0.4, visibility: 0.99 };
  pts[14] = { x: 0.64, y: 0.4, visibility: 0.99 };
  pts[15] = { x: 0.32, y: 0.3, visibility: 0.99 };
  pts[16] = { x: 0.68, y: 0.3, visibility: 0.99 };
  pts[19] = { x: 0.31, y: 0.27, visibility: 0.99 };
  pts[20] = { x: 0.69, y: 0.27, visibility: 0.99 };
  pts[23] = { x: 0.46, y: 0.52, visibility: 0.99 };
  pts[24] = { x: 0.54, y: 0.52, visibility: 0.99 };
  pts[25] = { x: 0.42, y: 0.7, visibility: 0.99 };
  pts[26] = { x: 0.58, y: 0.7, visibility: 0.99 };
  pts[27] = { x: 0.42, y: 0.88, visibility: 0.99 };
  pts[28] = { x: 0.58, y: 0.88, visibility: 0.99 };
  pts[31] = { x: 0.4, y: 0.92, visibility: 0.99 };
  pts[32] = { x: 0.6, y: 0.92, visibility: 0.99 };
  return pts;
}

describe('Kinovea Stage + Overlay helpers + upgraded WhatIfPanel', () => {
  it('render all 12 joint handles + torso + bar + 3 bar-path spline nodes, live angle arc, and 2× loupe on drag', () => {
    const pose = makeStagePose();
    const videoRef = { current: null } as React.RefObject<HTMLVideoElement>;
    const onJointPointerDrag = vi.fn();
    const onBarOffsetDrag = vi.fn();
    const onBarNodeDrag = vi.fn();
    const fakeResult = {
      frames: [
        { tMs: 0, barYCm: 50, barVyMps: 0.1 },
        { tMs: 100, barYCm: 80, barVyMps: 0.55 },
        { tMs: 200, barYCm: 100, barVyMps: 0.2 },
      ],
      planeView: 'SAGITTAL',
      meanFps: 30,
      calibration: { cmPerPx: 0.25 },
      score: { total: 88, grade: 'A' },
    } as unknown as CvAnalysisResult;
    const fakeFrame = {
      tMs: 100,
      phasePct: 50,
      angles: { KNEE: 95, HIP: 110, ANKLE: 72 },
      barYCm: 80,
      barVyMps: 0.55,
      occluded: false,
      manualEdited: false,
    } as unknown as CvTelemetryFrame;

    render(
      <BiomechanicsVideoStage
        videoUrl={null}
        fileName=""
        videoRef={videoRef}
        result={fakeResult}
        rawFrames={[
          { tMs: 0, width: 640, height: 360, landmarks: pose, barPx: { x: 0.5, y: 0.45 } },
          { tMs: 100, width: 640, height: 360, landmarks: pose, barPx: { x: 0.51, y: 0.35 } },
          { tMs: 200, width: 640, height: 360, landmarks: pose, barPx: { x: 0.5, y: 0.25 } },
        ]}
        frameIdx={1}
        frame={fakeFrame}
        activeDefects={[]}
        validity={{ valid: 10, low: 0, na: 0, total: 10 }}
        synthetic
        busy={false}
        progress={0}
        nudgeX={0}
        nudgeY={0}
        onRunDemo={vi.fn()}
        exerciseName="Back Squat"
        repPhase="pull"
        repScore={88}
        repIndex={1}
        repCount={3}
        speedMps={0.55}
        repStatus="green"
        repChecks={[
          {
            ruleId: 'depth',
            labelRu: 'Глубина',
            labelEn: 'Depth',
            actualTextRu: '95°',
            actualTextEn: '95°',
            targetTextRu: '≤ 100°',
            targetTextEn: '≤ 100°',
            status: 'pass',
          },
        ]}
        repCue={{ ru: 'Держите грудь выше', en: 'Keep chest higher' }}
        kineticChainLeaks={[
          {
            id: 'leak-1',
            rootCauseRu: 'Подъём пятки',
            rootCauseEn: 'Heel lift',
            chainRu: 'стопа → колено → таз',
            chainEn: 'foot → knee → hip',
            severity: 'warning',
          },
        ]}
        whatIf={{
          active: true,
          editedPose: pose,
          ghostPose: pose,
          edits: { ...emptyVideoWhatIfEdits(), barPathNodes: defaultBarPathNodes() },
          onJointDrag: vi.fn(),
          onJointPointerDrag,
          onBarOffsetDrag,
          onBarNodeDrag,
          live3dSynced: true,
        }}
      />,
    );

    // 12 суставных хэндлов + корпус + гриф + 3 узла сплайна.
    for (const key of [
      'shoulder-L',
      'shoulder-R',
      'elbow-L',
      'elbow-R',
      'wrist-L',
      'wrist-R',
      'hip-L',
      'hip-R',
      'knee-L',
      'knee-R',
      'ankle-L',
      'ankle-R',
    ]) {
      expect(screen.getByTestId(`whatif-handle-${key}`)).toBeTruthy();
    }
    expect(screen.getByTestId('whatif-handle-torso')).toBeTruthy();
    expect(screen.getByTestId('whatif-handle-bar')).toBeTruthy();
    expect(screen.getByTestId('whatif-bar-spline')).toBeTruthy();
    for (let i = 0; i < 3; i += 1) {
      expect(screen.getByTestId(`whatif-handle-bar-node-${i}`)).toBeTruthy();
    }
    expect(screen.getByTestId('bv-stage-3d-sync')).toBeTruthy();
    expect(screen.getByTestId('bv-stage-rep-hud')).toBeTruthy();
    expect(screen.getByTestId('bv-stage-kinetic-leak')).toBeTruthy();

    // Drag плеча → дуга угла + 2× лупа + вызов onJointPointerDrag.
    const sh = screen.getByTestId('whatif-handle-shoulder-L');
    const sx = Number(sh.getAttribute('cx'));
    const sy = Number(sh.getAttribute('cy'));
    fireEvent(sh, new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: sx, clientY: sy }));
    expect(screen.getByTestId('whatif-angle-arc')).toBeTruthy();
    expect(screen.getByTestId('bv-loupe-magnifier')).toBeTruthy();
    fireEvent(
      sh,
      new MouseEvent('pointermove', { bubbles: true, cancelable: true, clientX: sx + 20, clientY: sy + 12 }),
    );
    expect(onJointPointerDrag).toHaveBeenCalled();
    fireEvent(sh, new MouseEvent('pointerup', { bubbles: true, cancelable: true, clientX: sx + 20, clientY: sy + 12 }));
    expect(screen.queryByTestId('bv-loupe-magnifier')).toBeNull();

    // Drag грифа → вызов onBarOffsetDrag.
    const bar = screen.getByTestId('whatif-handle-bar');
    const bx = Number(bar.getAttribute('cx'));
    const by = Number(bar.getAttribute('cy'));
    fireEvent(bar, new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: bx, clientY: by }));
    fireEvent(
      bar,
      new MouseEvent('pointermove', { bubbles: true, cancelable: true, clientX: bx + 16, clientY: by - 12 }),
    );
    expect(onBarOffsetDrag).toHaveBeenCalled();
    fireEvent(
      bar,
      new MouseEvent('pointerup', { bubbles: true, cancelable: true, clientX: bx + 16, clientY: by - 12 }),
    );

    // Drag узла сплайна → вызов onBarNodeDrag.
    const node = screen.getByTestId('whatif-handle-bar-node-1');
    const nx = Number(node.getAttribute('cx'));
    const ny = Number(node.getAttribute('cy'));
    fireEvent(node, new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: nx, clientY: ny }));
    fireEvent(
      node,
      new MouseEvent('pointermove', { bubbles: true, cancelable: true, clientX: nx + 14, clientY: ny - 8 }),
    );
    expect(onBarNodeDrag).toHaveBeenCalled();
    fireEvent(
      node,
      new MouseEvent('pointerup', { bubbles: true, cancelable: true, clientX: nx + 14, clientY: ny - 8 }),
    );
  });

  it('Coach Tools Toolbar: goniometer (3 pts), ruler (cm), floor line drag, ghost/grid/sparklines toggles', () => {
    const pose = makeStagePose();
    const videoRef = { current: null } as React.RefObject<HTMLVideoElement>;
    const onFloorLineChange = vi.fn();
    const fakeResult = {
      frames: [
        { tMs: 0, barYCm: 40, barVyMps: 0.1 },
        { tMs: 100, barYCm: 90, barVyMps: 0.6 },
      ],
      planeView: 'SAGITTAL',
      meanFps: 30,
      calibration: { cmPerPx: 0.5 },
      score: { total: 82, grade: 'B' },
    } as unknown as CvAnalysisResult;
    const fakeFrame = {
      tMs: 100,
      phasePct: 50,
      angles: { KNEE: 100, HIP: 115, ANKLE: 75 },
      barYCm: 90,
      barVyMps: 0.6,
      occluded: false,
      manualEdited: false,
    } as unknown as CvTelemetryFrame;

    render(
      <BiomechanicsVideoStage
        videoUrl={null}
        fileName=""
        videoRef={videoRef}
        result={fakeResult}
        rawFrames={[
          { tMs: 0, width: 640, height: 360, landmarks: pose },
          { tMs: 100, width: 640, height: 360, landmarks: pose },
        ]}
        frameIdx={1}
        frame={fakeFrame}
        activeDefects={[]}
        validity={{ valid: 10, low: 0, na: 0, total: 10 }}
        synthetic
        busy={false}
        progress={0}
        nudgeX={0}
        nudgeY={0}
        onRunDemo={vi.fn()}
        onFloorLineChange={onFloorLineChange}
        whatIf={{ active: true, editedPose: pose, ghostPose: pose, onJointDrag: vi.fn() }}
      />,
    );

    const svg = screen.getByTestId('biomech-scene-svg');

    // Ghost toggle.
    expect(screen.getByTestId('whatif-ghost-pose')).toBeTruthy();
    fireEvent.click(screen.getByTestId('bv-tool-ghost'));
    expect(screen.queryByTestId('whatif-ghost-pose')).toBeNull();
    fireEvent.click(screen.getByTestId('bv-tool-ghost'));
    expect(screen.getByTestId('whatif-ghost-pose')).toBeTruthy();

    // Grid toggle.
    expect(screen.queryByTestId('bv-camera-grid')).toBeNull();
    fireEvent.click(screen.getByTestId('bv-tool-grid'));
    expect(screen.getByTestId('bv-camera-grid')).toBeTruthy();

    // Sparklines toggle.
    expect(screen.queryByTestId('bv-stage-sparklines')).toBeNull();
    fireEvent.click(screen.getByTestId('bv-tool-sparklines'));
    expect(screen.getByTestId('bv-stage-sparklines')).toBeTruthy();

    // 3-point goniometer (90° right angle).
    fireEvent.click(screen.getByTestId('bv-tool-goniometer'));
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 100, clientY: 100 }));
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 100, clientY: 200 }));
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
    expect(screen.getByTestId('bv-goniometer-angle').textContent).toBe('90.0°');

    // 2-point calibrated ruler (100 px * 0.5 cm/px = 50.0 cm).
    fireEvent.click(screen.getByTestId('bv-tool-ruler'));
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 }));
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 150, clientY: 50 }));
    expect(screen.getByTestId('bv-ruler-value').textContent).toBe('50.0 см');

    // Draggable floor line.
    fireEvent.click(screen.getByTestId('bv-tool-floor'));
    const floorHandle = screen.getByTestId('bv-floor-drag-handle');
    fireEvent(
      floorHandle,
      new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 200, clientY: 320 }),
    );
    fireEvent(
      floorHandle,
      new MouseEvent('pointermove', { bubbles: true, cancelable: true, clientX: 200, clientY: 290 }),
    );
    expect(onFloorLineChange).toHaveBeenCalledWith(290);
    fireEvent(
      floorHandle,
      new MouseEvent('pointerup', { bubbles: true, cancelable: true, clientX: 200, clientY: 290 }),
    );

    // Clear resets custom marks.
    fireEvent.click(screen.getByTestId('bv-tool-clear'));
    expect(screen.queryByTestId('bv-goniometer-overlay')).toBeNull();
    expect(screen.queryByTestId('bv-ruler-overlay')).toBeNull();
  });

  it('empty stage keeps 4 baseline demo testids AND renders 3 extra lift demos (deadlift/ohp/row)', () => {
    const videoRef = { current: null } as React.RefObject<HTMLVideoElement>;
    const onRunDemo = vi.fn();
    const { container } = render(
      <BiomechanicsVideoStage
        videoUrl={null}
        fileName=""
        videoRef={videoRef}
        result={null}
        rawFrames={[]}
        frameIdx={0}
        frame={null}
        activeDefects={[]}
        validity={{ valid: 0, low: 0, na: 0, total: 0 }}
        synthetic={false}
        busy={false}
        progress={0}
        nudgeX={0}
        nudgeY={0}
        onRunDemo={onRunDemo}
      />,
    );
    expect(container.querySelectorAll('[data-testid^="biomech-video-empty-demo-"]').length).toBe(4);
    fireEvent.click(screen.getByTestId('biomech-video-empty-extra-deadlift'));
    fireEvent.click(screen.getByTestId('biomech-video-empty-extra-ohp'));
    fireEvent.click(screen.getByTestId('biomech-video-empty-extra-row'));
    fireEvent.click(screen.getByTestId('biomech-video-empty-extra-snatch'));
    fireEvent.click(screen.getByTestId('biomech-video-empty-extra-cable-curl'));
    expect(onRunDemo.mock.calls.map((c) => c[0])).toEqual(['deadlift', 'ohp', 'row', 'snatch', 'cable_curl']);
  });

  it('WhatIfPanel renders 8 quick nudge regions, live 3D sync badge, kinetic chain leaks, and ROM zones', () => {
    const pose = makeStagePose();
    const wi = computeVideoWhatIf({
      frame: { frameIndex: 0, totalFrames: 1, tMs: 0, phasePct: 50, width: 640, height: 360, landmarks: pose },
      edits: emptyVideoWhatIfEdits(),
      scope: 'frame',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    render(
      <BiomechanicsVideoWhatIfPanel
        result={wi}
        edits={emptyVideoWhatIfEdits()}
        scope="frame"
        onScope={vi.fn()}
        onChange={vi.fn()}
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        onReset={vi.fn()}
        canUndo={false}
        canRedo={false}
        onPreset={vi.fn()}
        onNudge={vi.fn()}
        onExportJson={vi.fn()}
        onSaveCue={vi.fn()}
        cueStatus=""
        showAllMuscles={false}
        onToggleAll={vi.fn()}
        frameIndex={0}
        totalFrames={1}
        exerciseName="Присед"
        live3dSynced
        romZones={{
          bottom: { rectus_femoris: 18, gluteus_maximus_lower: 22 },
          mid: { rectus_femoris: 15, gluteus_maximus_lower: 16 },
          top: { rectus_femoris: 9, gluteus_maximus_lower: 12 },
        }}
        kineticChainLeaks={[
          {
            id: 'k1',
            rootCauseRu: 'Смещение таза',
            rootCauseEn: 'Hip shift',
            chainRu: 'таз → L4–L5',
            chainEn: 'hip → L4–L5',
            cueRu: 'Держите вес равномерно на обеих стопах',
            cueEn: 'Keep weight balanced on both feet',
            severity: 'danger',
          },
        ]}
      />,
    );
    for (const id of ['elbow', 'shoulder', 'torso', 'hip', 'knee', 'ankle', 'barX', 'barY']) {
      expect(screen.getByTestId(`whatif-nudge-${id}-minus`)).toBeTruthy();
      expect(screen.getByTestId(`whatif-nudge-${id}-plus`)).toBeTruthy();
    }
    expect(screen.getByTestId('whatif-live3d-badge').textContent).toContain('3D Ghost синхр.');
    expect(screen.getByTestId('whatif-rom-zones')).toBeTruthy();
    expect(screen.getByTestId('whatif-kinetic-leaks').textContent).toContain('Смещение таза');
  });

  it('Overlay pure helpers: computeAngleArcGeometry, sampleSplinePoints2D, computeSparklineSeries', () => {
    const arc = computeAngleArcGeometry({ x: 0, y: 0 }, { x: 0, y: 50 }, { x: 50, y: 50 }, 20);
    expect(arc).not.toBeNull();
    expect(arc?.sweepDeg).toBeCloseTo(90, 1);
    expect(arc?.arcPath).toMatch(/^M/);
    expect(arc?.wedgePath).toMatch(/Z$/);

    const sp = sampleSplinePoints2D(
      [
        { x: 0, y: 10 },
        { x: 50, y: 30 },
        { x: 100, y: 10 },
      ],
      6,
    );
    expect(sp.points.length).toBeGreaterThan(10);
    expect(sp.path).toMatch(/^M0\.0 10\.0/);

    const series = computeSparklineSeries([
      { tMs: 0, barYCm: 20, barVyMps: 0 },
      { tMs: 100, barYCm: 55, barVyMps: 0.7 },
    ]);
    expect(series).toEqual([
      { tMs: 0, heightCm: 0, velocityMps: 0 },
      { tMs: 100, heightCm: 35, velocityMps: 0.7 },
    ]);

    const wlSegs = segmentBarPathByWlPhases([
      { x: 100, y: 300 },
      { x: 104, y: 240 },
      { x: 96, y: 180 },
      { x: 112, y: 120 },
      { x: 105, y: 80 },
      { x: 102, y: 110 },
    ]);
    expect(wlSegs.length).toBe(5);
    expect(wlSegs.map((s) => s.name)).toEqual(['first_pull', 'transition', 'second_pull', 'turnover', 'catch']);

    const framing = computeCameraFramingStatus(makeStagePose());
    expect(framing.status).toBe('ok');
    expect(framing.heightRatio).toBeGreaterThan(0.5);
  });

  it('Wave 2: Smart Camera Guide, Discipline Pro Overlays (BB/PL/WL), and Side-by-Side Compare toggle cleanly', () => {
    const pose = makeStagePose();
    const videoRef = { current: null } as React.RefObject<HTMLVideoElement>;
    const fakeResult = {
      frames: [
        {
          tMs: 0,
          phasePct: 0,
          angles: { KNEE: 170, HIP: 175, ANKLE: 95 },
          trunkFromVerticalDeg: 8,
          barYCm: 40,
          barVyMps: 0.1,
        },
        {
          tMs: 500,
          phasePct: 50,
          angles: { KNEE: 88, HIP: 92, ANKLE: 72 },
          trunkFromVerticalDeg: 32,
          barYCm: 10,
          barVyMps: 0.25,
        },
        {
          tMs: 1000,
          phasePct: 100,
          angles: { KNEE: 168, HIP: 172, ANKLE: 94 },
          trunkFromVerticalDeg: 10,
          barYCm: 42,
          barVyMps: 0.65,
        },
      ],
      vbt: {
        velocityLossPct: 12,
        reps: [
          { startMs: 0, bottomMs: 500, endMs: 800 },
          { startMs: 800, bottomMs: 950, endMs: 1000 },
        ],
      },
      planeView: 'SAGITTAL',
      meanFps: 30,
      calibration: { cmPerPx: 0.25 },
      bilateral: { barTiltMaxDeg: 1.5 },
      score: { total: 86, grade: 'A' },
    } as unknown as CvAnalysisResult;
    const fakeFrame = fakeResult.frames[1] as CvTelemetryFrame;

    render(
      <BiomechanicsVideoStage
        videoUrl={null}
        fileName=""
        videoRef={videoRef}
        result={fakeResult}
        rawFrames={[
          { tMs: 0, width: 640, height: 360, landmarks: pose, barPx: { x: 0.5, y: 0.72 } },
          { tMs: 500, width: 640, height: 360, landmarks: pose, barPx: { x: 0.55, y: 0.45 } },
          { tMs: 1000, width: 640, height: 360, landmarks: pose, barPx: { x: 0.48, y: 0.2 } },
        ]}
        frameIdx={1}
        frame={fakeFrame}
        activeDefects={[]}
        validity={{ valid: 10, low: 0, na: 0, total: 10 }}
        synthetic
        busy={false}
        progress={0}
        nudgeX={0}
        nudgeY={0}
        onRunDemo={vi.fn()}
        cameraTiltDeg={1.2}
        bbOverlay={{
          smhIndex: 84,
          turnaroundMode: 'PAUSE',
          momentumPct: 8,
          effectiveTutSec: 28.4,
          sfr: 4.2,
          stimulatingReps: 5,
          lengthenedPartials: true,
        }}
        plOverlay={{
          lights: [true, true, false],
          verdict: 'GOOD_LIFT',
          violationRu: 'Боковой судья: пограничная глубина',
          violationEn: 'Side judge: borderline depth',
          belowParallel: true,
          stickingPointFrameIdx: 1,
          stickingPointVelocityMps: 0.25,
        }}
        wlOverlay={{
          barLoopCm: 5.4,
          barLoopFrameIdx: 1,
          peakHeightPct: 76,
          catchDropCm: 14.5,
          turnoverMs: 185,
          powerW: 2450,
          powerWPerKg: 29.8,
          flags: [{ code: 'BAR_LOOP', labelRu: 'Петля грифа', labelEn: 'Bar Loop' }],
        }}
        whatIf={{ active: true, editedPose: pose, ghostPose: pose, onJointDrag: vi.fn() }}
      />,
    );

    // Smart Camera Level & Framing Guide toggle.
    expect(screen.queryByTestId('bv-camera-guide')).toBeNull();
    fireEvent.click(screen.getByTestId('bv-tool-camera-guide'));
    expect(screen.getByTestId('bv-camera-guide')).toBeTruthy();

    // Discipline overlays on SVG & HUD.
    expect(screen.getByTestId('bv-bb-smh-zone')).toBeTruthy();
    expect(screen.getByTestId('bv-pl-parallel-line')).toBeTruthy();
    expect(screen.getByTestId('bv-pl-sticking-point')).toBeTruthy();
    expect(screen.getByTestId('bv-wl-scurve')).toBeTruthy();
    expect(screen.getByTestId('bv-wl-bar-loop')).toBeTruthy();
    expect(screen.getByTestId('bv-stage-pl-lights').textContent).toContain('ЗАСЧИТАНО');
    expect(screen.getByTestId('bv-stage-bb-hud').textContent).toContain('SMH 84');
    expect(screen.getByTestId('bv-stage-wl-hud').textContent).toContain('29.8 Вт/кг');

    // Side-by-Side Compare toggle & 3 modes.
    expect(screen.queryByTestId('bv-stage-compare')).toBeNull();
    fireEvent.click(screen.getByTestId('bv-tool-compare'));
    expect(screen.getByTestId('bv-stage-compare')).toBeTruthy();
    expect(screen.getByTestId('bv-stage-compare-delta')).toBeTruthy();
    fireEvent.click(screen.getByTestId('bv-compare-mode-ref'));
    expect(screen.getByTestId('bv-compare-mode-ref').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('bv-compare-mode-whatif'));
    expect(screen.getByTestId('bv-compare-mode-whatif').getAttribute('aria-pressed')).toBe('true');
  });

  it('Wave 3: 1-Tap Barbell Lock reticle, 2-Point 45cm Caliper, 5-Axis Radar SVG, and Burn-In/Side-by-Side Canvas helpers', () => {
    const pose = makeStagePose();
    const videoRef = { current: null } as React.RefObject<HTMLVideoElement>;
    const onBarLockPoint = vi.fn();
    const onCalibrateScale = vi.fn();
    const fakeResult = {
      frames: [{ tMs: 0, phasePct: 50, angles: { KNEE: 95, HIP: 110, ANKLE: 72 }, barYCm: 80, barVyMps: 0.5 }],
      planeView: 'SAGITTAL',
      meanFps: 30,
      calibration: { cmPerPx: 0.25 },
      score: { total: 85, grade: 'A' },
    } as unknown as CvAnalysisResult;
    const fakeFrame = fakeResult.frames[0] as CvTelemetryFrame;

    render(
      <BiomechanicsVideoStage
        videoUrl={null}
        fileName=""
        videoRef={videoRef}
        result={fakeResult}
        rawFrames={[{ tMs: 0, width: 640, height: 360, landmarks: pose, barPx: { x: 0.5, y: 0.4 } }]}
        frameIdx={0}
        frame={fakeFrame}
        activeDefects={[]}
        validity={{ valid: 10, low: 0, na: 0, total: 10 }}
        synthetic
        busy={false}
        progress={0}
        nudgeX={0}
        nudgeY={0}
        onRunDemo={vi.fn()}
        onBarLockPoint={onBarLockPoint}
        onCalibrateScale={onCalibrateScale}
        calibrationRefCm={45}
      />,
    );

    const svg = screen.getByTestId('biomech-scene-svg');

    // 1-Tap Barbell Lock.
    fireEvent.click(screen.getByTestId('bv-tool-bar-lock'));
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 320, clientY: 140 }));
    expect(screen.getByTestId('bv-bar-lock-reticle')).toBeTruthy();
    expect(onBarLockPoint).toHaveBeenCalledWith(320, 140);

    // 2-Point 45 cm Plate Calibration (90 px -> 45 / 90 = 0.5 cm/px).
    fireEvent.click(screen.getByTestId('bv-tool-calibrate'));
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 100, clientY: 100 }));
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 190, clientY: 100 }));
    expect(screen.getByTestId('bv-calibrate-caliper')).toBeTruthy();
    expect(screen.getByTestId('bv-calibrate-value').textContent).toContain('45 см · 90 px');
    expect(onCalibrateScale).toHaveBeenCalledWith(0.5, 90, 45);

    // 5-Axis Performance Radar Chart with comparison ghost polygon.
    render(
      <BiomechanicsRadarChart
        title="Оценка техники"
        scores={{ trajectory: 88, safety: 92, rom: 80, loadDistribution: 76, tempo: 84 }}
        compareScores={{ trajectory: 95, safety: 95, rom: 90, loadDistribution: 90, tempo: 90 }}
        primaryLabel="Текущий"
        compareLabel="Эталон"
      />,
    );
    const radar = screen.getByTestId('biomech-performance-radar');
    expect(radar.textContent).toContain('Траектория');
    expect(radar.textContent).toContain('88');
    expect(screen.getByTestId('biomech-performance-radar-compare')).toBeTruthy();

    // Burn-In Discipline HUD & Side-by-Side Export Canvas helpers (pure Canvas2D calls).
    const texts: string[] = [];
    const mockCtx: any = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      globalAlpha: 1,
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arcTo: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillRect: vi.fn(),
      setLineDash: vi.fn(),
      measureText: vi.fn((t: string) => ({ width: String(t).length * 7 })),
      fillText: vi.fn((t: string) => texts.push(String(t))),
    };

    drawDisciplineHudOverlay(mockCtx, {
      width: 960,
      height: 540,
      locale: 'en',
      barTrail: [
        { x: 0.5, y: 0.7 },
        { x: 0.53, y: 0.5 },
        { x: 0.49, y: 0.25 },
      ],
      bb: { smhIndex: 86, turnaroundMode: 'PAUSE', momentumPct: 6, sfr: 4.1 },
      pl: { lights: [true, true, true], parallelNormY: 0.65, belowParallel: true },
      wl: { barLoopCm: 4.2, peakHeightPct: 78, catchDropCm: 12, powerWPerKg: 31.4 },
    });
    expect(texts.some((t) => t.includes('GOOD LIFT'))).toBe(true);
    expect(texts.some((t) => t.includes('SMH 86'))).toBe(true);
    expect(texts.some((t) => t.includes('31.4 W/kg'))).toBe(true);

    drawSideBySideExportFrame(mockCtx, {
      width: 960,
      height: 540,
      locale: 'en',
      title: 'Fact vs What-If',
      deltaText: 'Knee -12 deg',
      left: { label: 'Fact', landmarks: pose, bar: { x: 0.5, y: 0.4 } },
      right: { label: 'Edited', landmarks: pose, bar: { x: 0.5, y: 0.35 }, showAngleArcs: true },
    });
    expect(texts).toContain('Fact vs What-If');
    expect(texts).toContain('Knee -12 deg');
    expect(mockCtx.translate).toHaveBeenCalled();
  });
});
