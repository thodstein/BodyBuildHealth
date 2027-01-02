import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  BiomechanicsVideoPanel,
  recordBurnInCanvas,
  videoCalibrationNoteEn,
  videoDualSummaryEn,
  videoGuardReasonEn,
  videoOcclusionMessageEn,
} from '../BiomechanicsVideoPanel';
import { setLocale } from '../BiomechanicsI18n';
import { BiomechanicsVideoStage } from '../BiomechanicsVideoStage';
import {
  CV_FULL_BODY_NOTE_EN,
  cvFullBodyNoteEn,
  cvOcclusionMessageEn,
  liveCueSpeakLang,
  translateCvWarning,
  translateLiveCue,
  translateVideoEngineError,
} from '../biomechanics-cv-en';
import { localizeCvResultForExport } from '../biomechanics-export-en';
import {
  computeOverlayAngles,
  containFitRect,
  drawPoseOverlay,
  OVERLAY_COLORS,
  POSE_OVERLAY_PAIRS,
} from '../BiomechanicsVideoOverlay';
import { defaultAnthropometry } from '../../../../engines/biomechanics/anthropometry';
import { getExerciseBySlug } from '../../../../engines/biomechanics/exercises';
import { generateSquatTrack } from '../../../../engines/biomechanics/synthetic-tracks';
import {
  CV_FULL_BODY_NOTE_RU,
  type CvAnalysisResult,
  type CvTelemetryFrame,
} from '../../../../engines/biomechanics/cv-pipeline';
import { buildLiveVbtCues, depthFeedbackCue } from '../../../../engines/biomechanics/live';
import type { DisciplineProfile } from '../../../../engines/biomechanics/types';

// В jsdom нет WebGL — 3D-вьюпорт Split-Screen обязан деградировать в fallback (как в Hub-тесте).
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

// Семплер видео с world_landmarks: управляемый мок для отмены анализа/скрытия и PTS-сдвига кадров.
const videoCaptureMock = vi.hoisted(() => ({
  sample: null as null | ((video: HTMLVideoElement, opts?: any) => Promise<any>),
}));
vi.mock('../../../../engines/biomechanics/video-capture', () => ({
  sampleVideoWithWorldLandmarks: (video: HTMLVideoElement, opts?: any) => {
    if (!videoCaptureMock.sample) throw new Error('videoCaptureMock.sample is not configured');
    return videoCaptureMock.sample(video, opts);
  },
}));

// shareBiomechFile: по умолчанию реальная реализация; в тесте гонки burn-in — управляемая задержка.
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Эмулирует выбор файла в input[type=file]: в браузере value = C:\fakepath\<name>, затем панель его сбрасывает. */
function attachFile(input: HTMLInputElement, name: string): void {
  Object.defineProperty(input, 'value', {
    configurable: true,
    writable: true,
    value: `C:\\fakepath\\${name}`,
  });
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [new File(['video-bytes'], name, { type: 'video/mp4' })],
  });
  fireEvent.change(input);
}

interface MockCtxCalls {
  moveTo: number;
  lineTo: number;
  arc: number;
  fillRect: number;
  stroke: number;
  fill: number;
  setLineDash: number;
  fillText: Array<{ text: string; x: number; y: number; font: string }>;
  strokeStyles: string[];
  fillStyles: string[];
  lineWidths: number[];
  fonts: string[];
  strokeEvents: Array<{ style: string; width: number }>;
}

function makeMockCtx(): { ctx: CanvasRenderingContext2D; calls: MockCtxCalls } {
  const calls: MockCtxCalls = {
    moveTo: 0,
    lineTo: 0,
    arc: 0,
    fillRect: 0,
    stroke: 0,
    fill: 0,
    setLineDash: 0,
    fillText: [],
    strokeStyles: [],
    fillStyles: [],
    lineWidths: [],
    fonts: [],
    strokeEvents: [],
  };
  let strokeStyle = '';
  let fillStyle = '';
  let lineWidth = 1;
  let font = '';
  const ctx: any = {
    get strokeStyle() {
      return strokeStyle;
    },
    set strokeStyle(v: string) {
      strokeStyle = String(v);
      calls.strokeStyles.push(String(v));
    },
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(v: string) {
      fillStyle = String(v);
      calls.fillStyles.push(String(v));
    },
    get lineWidth() {
      return lineWidth;
    },
    set lineWidth(v: number) {
      lineWidth = Number(v);
      calls.lineWidths.push(Number(v));
    },
    get font() {
      return font;
    },
    set font(v: string) {
      font = String(v);
      calls.fonts.push(String(v));
    },
    lineCap: 'butt',
    lineJoin: 'miter',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(() => {
      calls.moveTo += 1;
    }),
    lineTo: vi.fn(() => {
      calls.lineTo += 1;
    }),
    arcTo: vi.fn(),
    arc: vi.fn(() => {
      calls.arc += 1;
    }),
    stroke: vi.fn(() => {
      calls.stroke += 1;
      calls.strokeEvents.push({ style: strokeStyle, width: lineWidth });
    }),
    fill: vi.fn(() => {
      calls.fill += 1;
    }),
    fillRect: vi.fn(() => {
      calls.fillRect += 1;
    }),
    setLineDash: vi.fn(() => {
      calls.setLineDash += 1;
    }),
    measureText: vi.fn((text: string) => ({ width: String(text).length * 7 })),
    fillText: vi.fn((text: string, x: number, y: number) => {
      calls.fillText.push({ text: String(text), x, y, font });
    }),
  };
  return { ctx: ctx as CanvasRenderingContext2D, calls };
}

function makePoseLandmarks(): Array<{ x: number; y: number; z: number; visibility: number }> {
  const pts = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.95 }));
  pts[0] = { x: 0.42, y: 0.16, visibility: 0.99 };
  pts[11] = { x: 0.43, y: 0.26, visibility: 0.99 };
  pts[12] = { x: 0.46, y: 0.26, visibility: 0.99 };
  pts[13] = { x: 0.38, y: 0.36, visibility: 0.95 };
  pts[14] = { x: 0.5, y: 0.36, visibility: 0.95 };
  pts[15] = { x: 0.43, y: 0.3, visibility: 0.95 };
  pts[16] = { x: 0.47, y: 0.3, visibility: 0.95 };
  pts[23] = { x: 0.44, y: 0.48, visibility: 0.99 };
  pts[24] = { x: 0.47, y: 0.48, visibility: 0.99 };
  pts[25] = { x: 0.58, y: 0.62, visibility: 0.99 };
  pts[26] = { x: 0.6, y: 0.62, visibility: 0.99 };
  pts[27] = { x: 0.54, y: 0.82, visibility: 0.99 };
  pts[28] = { x: 0.56, y: 0.82, visibility: 0.99 };
  pts[29] = { x: 0.53, y: 0.85, visibility: 0.95 };
  pts[30] = { x: 0.55, y: 0.85, visibility: 0.95 };
  pts[31] = { x: 0.62, y: 0.84, visibility: 0.95 };
  pts[32] = { x: 0.64, y: 0.84, visibility: 0.95 };
  return pts.map((p) => ({ ...p, z: 0 }));
}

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

describe('BiomechanicsVideoPanel — «Моё видео · Биомеханический разбор» (dark-blueprint студия)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders the studio shell: crumbs/title/chips, stage empty state, disabled timeline, dual/live cards without native select or external URLs', () => {
    const props = buildProps();
    const { container } = render(<BiomechanicsVideoPanel {...props} />);

    expect(screen.getByTestId('biomech-video-panel')).toBeTruthy();
    const text = container.textContent ?? '';
    expect(text).toMatch(/МОЁ ВИДЕО/);
    expect(text).toMatch(/БИОМЕХАНИЧЕСКИЙ РАЗБОР/);
    expect(text).toContain(props.exercise.name_ru);
    for (const chip of ['On-device CV', 'MediaPipe Pose', '33 точки', 'PTS/VFR', 'Offline']) {
      expect(text).toContain(chip);
    }

    // Пустая сцена без выдуманных цифр + крупные демо-кнопки.
    const stageEmpty = screen.getByTestId('biomech-video-stage-empty');
    expect(stageEmpty.textContent).toMatch(/Загрузите MP4\/MOV или запустите демо/);
    expect(screen.queryByTestId('biomech-video-hud')).toBeNull();
    expect(container.querySelectorAll('[data-testid^="biomech-video-empty-demo-"]').length).toBe(4);

    // Тулбар: файл-инпут, анализ (disabled без файла), 4 демо-кнопки.
    expect(screen.getByTestId('biomech-video-file')).toBeTruthy();
    expect(screen.getByTestId('biomech-video-analyze')).toBeDisabled();
    for (const id of [
      'biomech-video-demo-ideal',
      'biomech-video-demo-wink',
      'biomech-video-demo-frontal',
      'biomech-video-demo-bench',
    ]) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }

    // Таймлайн без результата: слайдер/play disabled, метрики — прочерки (не выдуманные нули).
    expect((screen.getByTestId('biomech-video-timeline-slider') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByTestId('biomech-video-play')).toBeDisabled();
    expect(screen.getByTestId('biomech-video-frame-info').textContent).toMatch(/Кадры не загружены/);

    // Инспектор: табы есть всегда, панель «Оценка» показывает пустое состояние (результата ещё нет).
    expect(screen.getByTestId('biomech-video-tabpanel-score').textContent).toMatch(/Результат появится после анализа/);
    expect(screen.queryByTestId('biomech-video-result')).toBeNull();

    // Вторичные карточки и live-деградация без камеры.
    expect(screen.getByTestId('biomech-dual-card')).toBeTruthy();
    expect(screen.getByTestId('biomech-live-card')).toBeTruthy();
    fireEvent.click(screen.getByTestId('biomech-live-toggle'));
    expect(screen.getByTestId('biomech-live-msg').textContent).toMatch(/Камера недоступна/);
    expect(screen.queryByTestId('biomech-live-hud')).toBeNull();

    // APK-правила и офлайн: без нативных select/checkbox, без внешних URL/картинок.
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.innerHTML).not.toMatch(/https?:\/\//i);
  });

  it('supports tab roles, roving tabindex and ArrowLeft/ArrowRight/Home/End keyboard navigation', () => {
    const props = buildProps();
    const { container } = render(<BiomechanicsVideoPanel {...props} />);
    const tablist = container.querySelector('[role="tablist"]') as HTMLElement | null;
    expect(tablist).not.toBeNull();
    const tabs = Array.from(container.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
    expect(tabs.length).toBe(6);
    expect(tabs.map((t) => t.textContent)).toEqual([
      'Оценка',
      'Дефекты',
      'Метрики',
      '3D Split-Screen',
      'Правка (What-If)',
      'Данные',
    ]);

    const scoreTab = screen.getByTestId('biomech-video-tab-score');
    const defectsTab = screen.getByTestId('biomech-video-tab-defects');
    const dataTab = screen.getByTestId('biomech-video-tab-data');
    expect(scoreTab.getAttribute('aria-selected')).toBe('true');
    expect(scoreTab.getAttribute('tabindex')).toBe('0');
    expect(defectsTab.getAttribute('tabindex')).toBe('-1');
    const panels = Array.from(container.querySelectorAll('[role="tabpanel"]')) as HTMLElement[];
    expect(panels.length).toBe(6);
    expect(screen.getByTestId('biomech-video-tabpanel-score').hidden).toBe(false);
    expect(screen.getByTestId('biomech-video-tabpanel-defects').hidden).toBe(true);

    fireEvent.keyDown(scoreTab, { key: 'ArrowRight' });
    expect(defectsTab.getAttribute('aria-selected')).toBe('true');
    expect(defectsTab.getAttribute('tabindex')).toBe('0');
    expect(document.activeElement).toBe(defectsTab);
    expect(screen.getByTestId('biomech-video-tabpanel-defects').hidden).toBe(false);
    expect(screen.getByTestId('biomech-video-tabpanel-score').hidden).toBe(true);

    fireEvent.keyDown(defectsTab, { key: 'End' });
    expect(dataTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(dataTab);

    fireEvent.keyDown(dataTab, { key: 'Home' });
    expect(screen.getByTestId('biomech-video-tab-score').getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(screen.getByTestId('biomech-video-tab-score'), { key: 'ArrowLeft' });
    expect(screen.getByTestId('biomech-video-tab-data').getAttribute('aria-selected')).toBe('true');

    // Клик по табу тоже переключает панель.
    fireEvent.click(screen.getByTestId('biomech-video-tab-metrics'));
    expect(screen.getByTestId('biomech-video-tab-metrics').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('biomech-video-tabpanel-metrics').hidden).toBe(false);
  });

  it('runs the Butt Wink demo: animated synthetic scene, skeleton/bar SVG, HUD, timeline markers and result', async () => {
    const props = buildProps();
    const { container } = render(<BiomechanicsVideoPanel {...props} />);

    fireEvent.click(screen.getByTestId('biomech-video-demo-wink'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });

    // Результат/вердикт/дефект — как в Hub-контракте.
    expect(screen.getByText(/Вердикт тренера/)).toBeTruthy();
    expect(screen.getByTestId('biomech-defect-BUTT_WINK')).toBeTruthy();
    expect(screen.getByText(/кватернионным ретаргетингом world_landmarks/)).toBeTruthy();
    expect(screen.getByTestId('biomech-video-status').textContent).toMatch(/Butt Wink|оценка|повторов/);

    // Демо-сцена: SVG-скелет + гриф + честная подпись «синтетическое демо».
    expect(screen.getByTestId('biomech-video-stage').getAttribute('data-synthetic')).toBe('true');
    expect(screen.getByTestId('biomech-video-synthetic-note').textContent).toMatch(
      /Синтетическое демо \(не реальное видео\)/,
    );
    const svg = screen.getByTestId('biomech-scene-svg');
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toMatch(/не медицинская диагностика|Сцена видеоразбора/i);
    expect(screen.getByTestId('biomech-scene-skeleton').querySelectorAll('line').length).toBeGreaterThan(5);
    expect(screen.getByTestId('biomech-scene-skeleton').querySelectorAll('circle').length).toBeGreaterThan(10);
    expect(screen.getByTestId('biomech-scene-bar')).toBeTruthy();

    // HUD: кадр/PTS, плоскость, валидность, оценка.
    const hud = screen.getByTestId('biomech-video-hud').textContent ?? '';
    expect(hud).toMatch(/Кадр/);
    expect(hud).toMatch(/PTS/);
    expect(hud).toMatch(/Плоскость/);
    expect(hud).toMatch(/валидность/);
    expect(hud).toMatch(/Оценка/);
    expect(hud).toMatch(/100/);

    // Таймлайн: слайдер активен, маркеры дефектов/повторов/фаз присутствуют.
    const slider = screen.getByTestId('biomech-video-timeline-slider') as HTMLInputElement;
    expect(slider.disabled).toBe(false);
    expect(Number(slider.max)).toBeGreaterThan(5);
    const markers = screen.getByTestId('biomech-timeline-markers');
    expect(markers.querySelectorAll('[data-marker="defect"]').length).toBeGreaterThan(0);
    expect(markers.querySelector('[data-marker="defect"][data-code="BUTT_WINK"]')).not.toBeNull();
    expect(markers.querySelectorAll('[data-marker="rep"]').length).toBeGreaterThan(0);
    expect(markers.querySelectorAll('[data-marker="phase-ecc"], [data-marker="phase-con"]').length).toBeGreaterThan(0);
    expect(screen.getByTestId('biomech-timeline-cursor')).toBeTruthy();

    // Демо запускает автоплей; пауза останавливает анимацию (aria-pressed + подпись).
    const play = screen.getByTestId('biomech-video-play');
    expect(play.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(play);
    expect(play.getAttribute('aria-pressed')).toBe('false');
    expect(play.textContent).toContain('Воспроизвести');
    fireEvent.click(play);
    expect(play.getAttribute('aria-pressed')).toBe('true');
    expect(play.textContent).toContain('Пауза');
    fireEvent.click(play);
    expect(play.getAttribute('aria-pressed')).toBe('false');

    // Офлайн/без внешних URL и без нативных select/checkbox в заполненной студии.
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.innerHTML).not.toMatch(/https?:\/\//i);
  });

  it('scrubbing the frame changes scene skeleton/bar, HUD and frame metrics; step buttons and defect jump work', async () => {
    const props = buildProps();
    render(<BiomechanicsVideoPanel {...props} />);
    fireEvent.click(screen.getByTestId('biomech-video-demo-wink'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
    const play = screen.getByTestId('biomech-video-play');
    if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);

    const slider = screen.getByTestId('biomech-video-timeline-slider') as HTMLInputElement;
    const max = Number(slider.max);
    expect(max).toBeGreaterThan(5);

    const svg0 = screen.getByTestId('biomech-scene-svg').innerHTML;
    const hud0 = screen.getByTestId('biomech-video-hud').textContent ?? '';
    const info0 = screen.getByTestId('biomech-video-frame-info').textContent ?? '';
    const knee0 = screen.getByTestId('biomech-frame-knee').textContent ?? '';
    const bar0 = screen.getByTestId('biomech-scene-bar').innerHTML;

    const mid = Math.floor(max / 2);
    fireEvent.change(slider, { target: { value: String(mid) } });
    expect(slider.value).toBe(String(mid));

    const svgMid = screen.getByTestId('biomech-scene-svg').innerHTML;
    const hudMid = screen.getByTestId('biomech-video-hud').textContent ?? '';
    const infoMid = screen.getByTestId('biomech-video-frame-info').textContent ?? '';
    const kneeMid = screen.getByTestId('biomech-frame-knee').textContent ?? '';
    const barMid = screen.getByTestId('biomech-scene-bar').innerHTML;

    expect(svgMid).not.toBe(svg0);
    expect(barMid).not.toBe(bar0);
    expect(hudMid).not.toBe(hud0);
    expect(infoMid).not.toBe(info0);
    expect(infoMid).toContain(`Кадр ${mid + 1} / ${max + 1}`);
    expect(kneeMid).not.toBe(knee0);
    expect(kneeMid).toMatch(/°/);

    // Шаг ±1 кадр.
    fireEvent.click(screen.getByTestId('biomech-video-prev'));
    expect(Number(slider.value)).toBe(mid - 1);
    fireEvent.click(screen.getByTestId('biomech-video-next'));
    expect(Number(slider.value)).toBe(mid);

    // Дефект из инспектора: переход к кадру + статус с подсказкой.
    fireEvent.click(screen.getByTestId('biomech-video-tab-defects'));
    fireEvent.click(screen.getByTestId('biomech-defect-BUTT_WINK'));
    expect(screen.getByTestId('biomech-video-status').textContent).toMatch(/Butt Wink|таз|поясниц|наклон/i);
    expect(Number(slider.value)).toBeGreaterThanOrEqual(0);
    expect(screen.getByTestId('biomech-video-tabpanel-defects').hidden).toBe(false);
  });

  it('manual correction: preview shift, apply status, ticker in timeline; save to diary and CSV/PDF exports work', async () => {
    const props = buildProps();
    render(<BiomechanicsVideoPanel {...props} />);
    fireEvent.click(screen.getByTestId('biomech-video-demo-wink'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
    const play = screen.getByTestId('biomech-video-play');
    if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);

    // Ручная правка живёт во вкладке «Данные».
    fireEvent.click(screen.getByTestId('biomech-video-tab-data'));
    expect(screen.getByTestId('biomech-video-tabpanel-data').hidden).toBe(false);
    fireEvent.click(screen.getByLabelText('Сдвиг грифа вправо'));
    expect(screen.getByTestId('biomech-apply-correction').textContent).toMatch(/\+5, \+0/);
    expect(screen.getByText(/правка грифа: \+5, \+0 px/)).toBeTruthy();

    fireEvent.click(screen.getByTestId('biomech-apply-correction'));
    expect(screen.getByTestId('biomech-video-status').textContent).toMatch(/Ручная правка/);
    expect(screen.getByTestId('biomech-apply-correction').textContent).toMatch(/\+0, \+0/);

    // Сохранение в дневник.
    fireEvent.click(screen.getByTestId('biomech-video-save'));
    expect(screen.getByTestId('biomech-video-status').textContent).toMatch(/сохранена в дневник/);

    // Кнопки экспорта существуют и CSV/PDF работают (сообщение — одно на инспектор).
    for (const id of [
      'biomech-export-csv',
      'biomech-export-json',
      'biomech-export-svg',
      'biomech-export-pdf',
      'biomech-export-png',
      'biomech-export-video',
    ]) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }
    fireEvent.click(screen.getByTestId('biomech-export-csv'));
    fireEvent.click(screen.getByTestId('biomech-export-pdf'));
    await waitFor(() =>
      expect(screen.getByTestId('biomech-video-export-msg').textContent).toMatch(
        /Экспорт (CSV|PDF) выполнен|Ошибка экспорта/,
      ),
    );
  });

  it('Split-Screen 3D mounts only on scene3d tab (no WebGL/GLB on other tabs), degrades to fallback in jsdom and keeps retarget caption + second-projection controls', async () => {
    const props = buildProps();
    render(<BiomechanicsVideoPanel {...props} />);
    fireEvent.click(screen.getByTestId('biomech-video-demo-wink'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
    const play = screen.getByTestId('biomech-video-play');
    if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);

    // Вкладка «Оценка» активна: 3D-вьюер (WebGL/GLB) не монтируется вовсе.
    expect(screen.getByTestId('biomech-video-tabpanel-scene3d').hidden).toBe(true);
    expect(screen.queryByTestId('biomech-3d-view')).toBeNull();
    expect(screen.queryByTestId('biomech-3d-fallback')).toBeNull();
    // Другая вкладка инспектора тоже не монтирует 3D Split-Screen.
    fireEvent.click(screen.getByTestId('biomech-video-tab-metrics'));
    expect(screen.queryByTestId('biomech-3d-view')).toBeNull();
    expect(screen.queryByTestId('biomech-3d-fallback')).toBeNull();

    // Открытие таба «3D Split-Screen» монтирует вьюер (в jsdom — честный fallback).
    fireEvent.click(screen.getByTestId('biomech-video-tab-scene3d'));
    expect(screen.getByTestId('biomech-video-tabpanel-scene3d').hidden).toBe(false);
    expect(screen.getByText(/кватернионным ретаргетингом world_landmarks/)).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('biomech-3d-fallback')).toBeTruthy());

    // Уход с таба размонтирует 3D-вьюер (не держим WebGL-контекст/GLB).
    fireEvent.click(screen.getByTestId('biomech-video-tab-score'));
    expect(screen.queryByTestId('biomech-3d-view')).toBeNull();
    expect(screen.queryByTestId('biomech-3d-fallback')).toBeNull();

    // Вторая проекция: file-input и disabled-анализ без второго файла; 360°-подпись на месте.
    expect(screen.getByTestId('biomech-video-file-front')).toBeTruthy();
    expect(screen.getByTestId('biomech-dual-analyze')).toBeDisabled();
    expect(screen.getByTestId('biomech-dual-card').textContent).toMatch(/Side \+ Front \(360°\)/);
    expect(screen.getByTestId('biomech-live-card').textContent).toMatch(/Live VBT/);
  });

  it('prefers-reduced-motion disables demo autoplay and shows the reduced-motion note', async () => {
    const original = window.matchMedia;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: /prefers-reduced-motion/.test(query),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });
    try {
      const props = buildProps();
      render(<BiomechanicsVideoPanel {...props} />);
      expect(screen.getByTestId('biomech-video-reduced-note').textContent).toMatch(/prefers-reduced-motion/);
      fireEvent.click(screen.getByTestId('biomech-video-demo-wink'));
      await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
      expect(screen.getByTestId('biomech-video-play').getAttribute('aria-pressed')).toBe('false');
      expect(screen.getByTestId('biomech-video-synthetic-note').textContent).toMatch(/Синтетическое демо/);
    } finally {
      Object.defineProperty(window, 'matchMedia', { writable: true, configurable: true, value: original });
    }
  });

  it('stage is honest when the frame has no landmark/bar data (no invented skeleton)', () => {
    const videoRef = { current: null } as React.RefObject<HTMLVideoElement>;
    const fakeResult = {
      frames: [{ tMs: 1000 } as CvTelemetryFrame],
      planeView: 'SAGITTAL',
      score: { total: 70, grade: 'B' },
    } as unknown as CvAnalysisResult;
    const fakeFrame = {
      tMs: 1000,
      phasePct: 12,
      angles: {},
      barVyMps: 0,
      occluded: false,
      manualEdited: false,
    } as unknown as CvTelemetryFrame;

    render(
      <BiomechanicsVideoStage
        videoUrl={null}
        fileName=""
        videoRef={videoRef}
        result={fakeResult}
        rawFrames={[{ tMs: 1000, width: 640, height: 480 }]}
        frameIdx={0}
        frame={fakeFrame}
        activeDefects={[]}
        validity={{ valid: 0, low: 0, na: 15, total: 15 }}
        synthetic={false}
        busy={false}
        progress={0}
        nudgeX={0}
        nudgeY={0}
        onRunDemo={() => {}}
      />,
    );

    expect(screen.getByTestId('biomech-scene-no-landmarks').textContent).toMatch(/нет landmark-данных/);
    expect(screen.queryByTestId('biomech-scene-skeleton')).toBeNull();
    expect(screen.queryByTestId('biomech-scene-bar')).toBeNull();
    // Числовые метрики кадра при этом не выдумываются — прочерки.
    expect(screen.getByTestId('biomech-video-hud').textContent).toMatch(/Кадр/);
    expect(screen.getByTestId('biomech-video-stage').textContent).toMatch(/—/);
  });

  it('video stage draws two-layer clear skeleton and angle labels with ° on demo frames', async () => {
    const props = buildProps();
    render(<BiomechanicsVideoPanel {...props} />);
    fireEvent.click(screen.getByTestId('biomech-video-demo-ideal'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
    const play = screen.getByTestId('biomech-video-play');
    if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);

    const skeleton = screen.getByTestId('biomech-scene-skeleton');
    expect(skeleton.querySelectorAll('line.bv-scene-bone-under').length).toBeGreaterThan(5);
    expect(skeleton.querySelectorAll('line.bv-scene-bone').length).toBeGreaterThan(5);
    expect(skeleton.querySelectorAll('circle.bv-scene-joint-halo').length).toBeGreaterThan(10);
    expect(skeleton.querySelectorAll('circle.bv-scene-joint--key').length).toBeGreaterThan(5);

    const angles = screen.getByTestId('biomech-scene-angles');
    expect(angles.textContent).toMatch(/Колено \d+°/);
    expect(angles.textContent).toMatch(/ТБС \d+°/);
    expect(angles.querySelectorAll('rect.bv-scene-angle-box').length).toBeGreaterThan(0);
  });

  it('full-body descriptive metrics card: six rows with mean/max 1-decimal °, honest note, «н/д» when metrics are null', async () => {
    const keys = [
      'headTiltDeg',
      'shoulderTiltDeg',
      'pelvicTiltDeg',
      'trunkLateralLeanDeg',
      'kneeAsymmetryDeg',
      'hipAsymmetryDeg',
    ];
    const props = buildProps();
    render(<BiomechanicsVideoPanel {...props} />);
    // До анализа карточки нет (та же привязка к результату, что у соседних блоков).
    expect(screen.queryByTestId('biomech-cv-full-body')).toBeNull();

    fireEvent.click(screen.getByTestId('biomech-video-demo-wink'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
    const play = screen.getByTestId('biomech-video-play');
    if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);

    const card = screen.getByTestId('biomech-cv-full-body');
    expect(card.textContent).toContain('Полное тело · описательные измерения (без вердикта)');
    for (const label of [
      'наклон головы',
      'наклон плеч',
      'наклон таза',
      'боковой наклон корпуса',
      'асимметрия коленей',
      'асимметрия ТБС',
    ]) {
      expect(card.textContent).toContain(label);
    }
    // В синтетическом сагиттальном демо уши совпадают (вырожденная линия) → честное «н/д»;
    // остальные измеренные строки показывают среднее и максимум модуля с 1 знаком и °.
    expect(screen.getByTestId('biomech-cv-fb-headTiltDeg').textContent).toContain('н/д');
    for (const key of keys.filter((k) => k !== 'headTiltDeg')) {
      const row = screen.getByTestId(`biomech-cv-fb-${key}`);
      expect(row.textContent).not.toMatch(/н\/д/);
      // Ровно два значения (сред. и макс.) вида «0.0°».
      expect(row.textContent?.match(/-?\d+\.\d°/g)?.length).toBe(2);
    }
    // Симметричные плечи синтетического демо → 0.0° и в среднем, и в максимуме.
    expect(screen.getByTestId('biomech-cv-fb-shoulderTiltDeg').textContent).toMatch(/0\.0°.*0\.0°/);
    const note = screen.getByTestId('biomech-cv-full-body-note').textContent ?? '';
    expect(note).toMatch(/MediaPipe/);
    expect(note).toMatch(/без порогов/i);
    expect(note).toMatch(/не диагноз/);

    // Кадры без landmark-данных: сводка честно показывает «н/д» во всех шести строках и не выдумывает углы.
    try {
      videoCaptureMock.sample = vi.fn(async () => ({
        frames: [
          { tMs: 0, width: 640, height: 480, barPx: { x: 320, y: 240, confidence: 0.9 } },
          { tMs: 100, width: 640, height: 480, barPx: { x: 320, y: 240, confidence: 0.9 } },
          { tMs: 200, width: 640, height: 480, barPx: { x: 320, y: 240, confidence: 0.9 } },
        ],
        width: 640,
        height: 480,
        sampled: 3,
        total: 3,
      }));
      attachFile(screen.getByTestId('biomech-video-file') as HTMLInputElement, 'no-pose.mp4');
      fireEvent.click(screen.getByTestId('biomech-video-analyze'));
      await waitFor(() => expect(screen.getByTestId('biomech-cv-full-body')).toBeTruthy(), { timeout: 10000 });
      for (const key of keys) {
        const rowText = screen.getByTestId(`biomech-cv-fb-${key}`).textContent ?? '';
        expect(rowText.match(/н\/д/g)?.length).toBe(2);
        expect(rowText).not.toMatch(/\d/);
      }
      expect(screen.getByTestId('biomech-cv-full-body-note').textContent).toMatch(/не диагноз/);
    } finally {
      videoCaptureMock.sample = null;
    }
  });

  it('V-01: карточка качества трекинга (detection/occluded/confidence/gaps/spread) и предупреждение при detectionRate < 0.7', async () => {
    const first = render(<BiomechanicsVideoPanel {...buildProps()} />);
    fireEvent.click(screen.getByTestId('biomech-video-demo-wink'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
    const play = screen.getByTestId('biomech-video-play');
    if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);
    const card = screen.getByTestId('biomech-track-quality');
    expect(card.textContent).toContain('Качество трекинга');
    expect(card.textContent).toContain('100%');
    expect(card.textContent).toContain('0.95');
    expect(card.textContent).toContain('—'); // spreadPct null (калибровка по росту)
    expect(screen.queryByTestId('biomech-track-quality-low')).toBeNull();
    first.unmount();

    // Низкая детекция: только 2 из 6 кадров с barPx → 33 % < 70 %.
    try {
      videoCaptureMock.sample = vi.fn(async () => ({
        frames: [
          { tMs: 0, width: 640, height: 480, barPx: { x: 320, y: 240, confidence: 0.9 } },
          { tMs: 100, width: 640, height: 480 },
          { tMs: 200, width: 640, height: 480, barPx: { x: 320, y: 230, confidence: 0.9 } },
          { tMs: 300, width: 640, height: 480 },
          { tMs: 400, width: 640, height: 480 },
          { tMs: 500, width: 640, height: 480 },
        ],
        width: 640,
        height: 480,
        sampled: 6,
        total: 6,
      }));
      render(<BiomechanicsVideoPanel {...buildProps()} />);
      attachFile(screen.getByTestId('biomech-video-file') as HTMLInputElement, 'low-detection.mp4');
      fireEvent.click(screen.getByTestId('biomech-video-analyze'));
      await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
      const lowCard = screen.getByTestId('biomech-track-quality');
      expect(lowCard.textContent).toContain('33%');
      const lowWarn = screen.getByTestId('biomech-track-quality-low');
      expect(lowWarn.textContent).toContain('Качество трекинга низкое');
      const warns = Array.from(document.querySelectorAll('.bv-warn')).map((el) => el.textContent ?? '');
      expect(warns.join(' | ')).toContain('Качество трекинга низкое: обнаружено 33% кадров (< 70%)');
    } finally {
      videoCaptureMock.sample = null;
    }
  });
});

describe('BiomechanicsVideoOverlay — чистый чёткий оверлей (скелет/углы/подложка)', () => {
  it('drawPoseOverlay рисует двухслойный скелет 14 пар, точки суставов, подписи углов ° и тёмные капсулы', () => {
    const { ctx, calls } = makeMockCtx();
    const res = drawPoseOverlay(ctx, {
      landmarks: makePoseLandmarks(),
      width: 960,
      height: 540,
      sourceSize: { width: 960, height: 540 },
      axisX: 0.5,
      bar: { x: 0.45, y: 0.3, halfWidthPx: 70 },
      trail: [
        { x: 0.45, y: 0.3 },
        { x: 0.46, y: 0.42 },
      ],
      floorY: 0.86,
      status: { title: 'LIVE VBT · 0.64 м/с', detail: 'Повтор 2 · MCV 0.64 м/с', tone: 'good' },
      chips: [
        { text: 'ROM 42 см', tone: 'info' },
        { text: 'ОТСЕЧКА: порог Velocity Loss', tone: 'danger' },
      ],
      metrics: [{ label: 'Колено', value: '92°' }],
    });

    expect(res.hasPose).toBe(true);
    expect(res.segments).toBe(POSE_OVERLAY_PAIRS.length);
    expect(res.segments).toBeGreaterThanOrEqual(14);
    expect(res.joints).toBeGreaterThanOrEqual(20);
    expect(res.lineWidth).toBeGreaterThanOrEqual(4);
    expect(res.lineWidth).toBeLessThanOrEqual(6);
    expect(res.angles.some((a) => a.key === 'knee' && a.label.includes('°'))).toBe(true);

    // Скелет: ≥14 сегментов и два слоя (тёмная подложка + яркая линия).
    expect(calls.lineTo).toBeGreaterThanOrEqual(14);
    expect(calls.stroke).toBeGreaterThanOrEqual(2);
    expect(calls.strokeStyles).toContain(OVERLAY_COLORS.backdrop);
    expect(calls.strokeStyles).toContain(OVERLAY_COLORS.skeleton);
    // Яркий слой скелета рисуется толщиной lineWidth ≥ 4, подложка — заметно толще.
    expect(calls.strokeEvents.some((e) => e.style === OVERLAY_COLORS.skeleton && e.width === res.lineWidth)).toBe(true);
    expect(calls.strokeEvents.some((e) => e.style === OVERLAY_COLORS.backdrop && e.width > res.lineWidth + 2)).toBe(
      true,
    );
    expect(Math.max(...calls.lineWidths)).toBeGreaterThanOrEqual(7);
    expect(Math.max(...calls.lineWidths)).toBeGreaterThan(res.lineWidth);

    // Точки суставов: тёмный контур + яркая заливка (ключевые — янтарные).
    expect(calls.arc).toBeGreaterThanOrEqual(12);
    expect(calls.fillStyles).toContain(OVERLAY_COLORS.joint);
    expect(calls.fillStyles).toContain(OVERLAY_COLORS.backdrop);

    // Подписи углов и HUD на русском, значения в градусах, тёмные капсулы и жирный шрифт.
    const texts = calls.fillText.map((c) => c.text);
    expect(texts.some((t) => /Колено \d+°/.test(t))).toBe(true);
    expect(texts.some((t) => /ТБС \d+°/.test(t))).toBe(true);
    expect(texts).toContain('LIVE VBT · 0.64 м/с');
    expect(texts).toContain('Повтор 2 · MCV 0.64 м/с');
    expect(texts).toContain('ROM 42 см');
    expect(texts).toContain('ОТСЕЧКА: порог Velocity Loss');
    expect(calls.fillStyles).toContain(OVERLAY_COLORS.plateStrong);
    expect(calls.fillStyles).toContain(OVERLAY_COLORS.plate);
    expect(calls.fonts.some((f) => /800 .*px/.test(f))).toBe(true);
    // Ось/пол/траектория рисуются со сбросом пунктира.
    expect(calls.setLineDash).toBeGreaterThanOrEqual(2);
  });

  it('масштабирует толщину линий/шрифт под 640×360 и 1280×720, вписывает 4:3 кадр в 16:9 (contain-fit)', () => {
    const small = makeMockCtx();
    const r640 = drawPoseOverlay(small.ctx, { landmarks: makePoseLandmarks(), width: 640, height: 360 });
    expect(r640.lineWidth).toBeGreaterThanOrEqual(3);
    expect(r640.lineWidth).toBe(4);

    const big = makeMockCtx();
    const r720 = drawPoseOverlay(big.ctx, { landmarks: makePoseLandmarks(), width: 1280, height: 720 });
    expect(r720.lineWidth).toBeGreaterThanOrEqual(4);
    expect(r720.lineWidth).toBeLessThanOrEqual(6);
    expect(r720.lineWidth).toBeGreaterThan(r640.lineWidth);
    expect(Math.max(...big.calls.lineWidths)).toBeGreaterThanOrEqual(9);
    expect(big.calls.fonts.some((f) => /(1[89]|2[0-9])px/.test(f))).toBe(true);

    // 640×480 (4:3) в канвасе 960×540 (16:9): 720×540 со сдвигом 120 px.
    expect(containFitRect(960, 540, 640, 480)).toEqual({ x: 120, y: 0, w: 720, h: 540, scale: 1.125 });
    expect(containFitRect(640, 360, 1280, 720)).toEqual({ x: 0, y: 0, w: 640, h: 360, scale: 0.5 });

    // Зеркалирование по X (например, фронтальная камера) не ломает отрисовку.
    const mirrored = makeMockCtx();
    const rm = drawPoseOverlay(mirrored.ctx, {
      landmarks: makePoseLandmarks(),
      width: 640,
      height: 360,
      mirrorX: true,
    });
    expect(rm.hasPose).toBe(true);
    expect(rm.segments).toBe(POSE_OVERLAY_PAIRS.length);
  });

  it('computeOverlayAngles считает aspect-corrected углы (90° в колене) и русские подписи', () => {
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.99 }));
    lm[11] = { x: 0.45, y: 0.1, visibility: 1 }; // плечо
    lm[23] = { x: 0.45, y: 0.3, visibility: 1 }; // ТБС
    lm[25] = { x: 0.45, y: 0.5, visibility: 1 }; // колено
    lm[27] = { x: 0.65, y: 0.5, visibility: 1 }; // голеностоп
    lm[31] = { x: 0.85, y: 0.6, visibility: 1 }; // носок
    lm[12] = { x: 0.55, y: 0.3, visibility: 0.1 }; // правая сторона скрыта

    const angles = computeOverlayAngles(lm, 640, 480);
    const knee = angles.find((a) => a.key === 'knee');
    expect(knee).toBeTruthy();
    expect(knee!.side).toBe('LEFT');
    expect(knee!.valueDeg).toBe(90);
    expect(knee!.label).toBe('Колено 90°');
    expect(knee!.jointIndex).toBe(25);
    const hip = angles.find((a) => a.key === 'hip');
    expect(hip).toBeTruthy();
    expect(hip!.label).toMatch(/^ТБС \d+°$/);
    expect(hip!.valueDeg).toBe(180);
    const ankle = angles.find((a) => a.key === 'ankle');
    expect(ankle).toBeTruthy();
    expect(ankle!.label).toMatch(/^Голеностоп \d+°$/);
    // Прямые руки (≈180°) не подписываются, чтобы не перегружать кадр.
    expect(angles.some((a) => a.key === 'elbow')).toBe(false);
  });

  it('при null/пустых/частичных landmarks не бросает; без позы — честная заглушка без линий скелета', () => {
    const emptyCases: Array<unknown> = [null, undefined, [], new Array(12).fill(null), [{ x: Number.NaN, y: 0.5 }]];
    for (const landmarks of emptyCases) {
      const { ctx, calls } = makeMockCtx();
      const res = drawPoseOverlay(ctx, {
        landmarks: landmarks as any,
        width: 640,
        height: 360,
        status: { title: 'LIVE VBT · 0.00 м/с', detail: 'VL 0% · 30 FPS' },
      });
      expect(res.hasPose).toBe(false);
      expect(res.segments).toBe(0);
      expect(res.joints).toBe(0);
      expect(res.angles).toEqual([]);
      const texts = calls.fillText.map((c) => c.text);
      expect(texts.join(' ')).toMatch(/Поза не распознана — встаньте в кадр полностью/);
      expect(texts).toContain('LIVE VBT · 0.00 м/с');
      // Нет линий скелета (толстый stroke цветом скелета) и нет точек суставов (arc).
      expect(calls.strokeEvents.some((e) => e.style === OVERLAY_COLORS.skeleton && e.width >= 3)).toBe(false);
      expect(calls.arc).toBe(0);
      expect(calls.lineTo).toBeLessThan(40);
    }

    // Частичный массив (20 точек: голова/торс/руки) — только доступные сегменты, без исключений.
    const partial = makePoseLandmarks().slice(0, 20);
    const p = makeMockCtx();
    let partialRes: ReturnType<typeof drawPoseOverlay> | null = null;
    expect(() => {
      partialRes = drawPoseOverlay(p.ctx, { landmarks: partial, width: 640, height: 360 });
    }).not.toThrow();
    expect(partialRes!.hasPose).toBe(true);
    expect(partialRes!.segments).toBeGreaterThan(0);
    expect(partialRes!.segments).toBeLessThan(POSE_OVERLAY_PAIRS.length);

    // Все точки ниже порога видимости — снова заглушка.
    const hidden = makePoseLandmarks().map((l) => ({ ...l, visibility: 0.1 }));
    const h = makeMockCtx();
    const hiddenRes = drawPoseOverlay(h.ctx, { landmarks: hidden, width: 640, height: 360 });
    expect(hiddenRes.hasPose).toBe(false);
    expect(hiddenRes.segments).toBe(0);
  });

  it('showNumbers: по умолчанию вывод прежний (без номеров узлов); при showNumbers: true рисует номера 0/11–16/23–32 и numbersDrawn', () => {
    const plain = makeMockCtx();
    const plainRes = drawPoseOverlay(plain.ctx, { landmarks: makePoseLandmarks(), width: 640, height: 360 });
    expect(plainRes.numbersDrawn).toBeUndefined();
    expect(plain.calls.fillText.some((c) => /^\d+$/.test(c.text))).toBe(false);

    const numbered = makeMockCtx();
    const numRes = drawPoseOverlay(numbered.ctx, {
      landmarks: makePoseLandmarks(),
      width: 640,
      height: 360,
      showNumbers: true,
    });
    expect(numRes.numbersDrawn).toBe(17);
    const texts = numbered.calls.fillText.map((c) => c.text);
    for (const n of [
      '0',
      '11',
      '12',
      '13',
      '14',
      '15',
      '16',
      '23',
      '24',
      '25',
      '26',
      '27',
      '28',
      '29',
      '30',
      '31',
      '32',
    ]) {
      expect(texts).toContain(n);
    }
    expect(texts).not.toContain('1');
    // Углы при этом по-прежнему подписаны (тексты с ° остаются).
    expect(texts.some((t) => /°$/.test(t))).toBe(true);

    const noJoints = makeMockCtx();
    const nj = drawPoseOverlay(noJoints.ctx, {
      landmarks: makePoseLandmarks(),
      width: 640,
      height: 360,
      showNumbers: true,
      showJoints: false,
    });
    expect(nj.numbersDrawn).toBe(0);
  });
});

describe('BiomechanicsVideoPanel — live-камера, burn-in и отмена', () => {
  beforeEach(() => {
    localStorage.clear();
    poseEngineMock.landmarker = null;
  });

  function defineMediaDevices(value: unknown): () => void {
    const desc = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value });
    return () => {
      if (desc) Object.defineProperty(navigator, 'mediaDevices', desc);
      else delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
    };
  }

  it('live-card показывает описание чёткого оверлея и честно деградирует при отказе getUserMedia', async () => {
    const restoreMd = defineMediaDevices({
      getUserMedia: vi.fn().mockRejectedValue(new Error('Permission denied')),
    });
    try {
      const props = buildProps();
      const { unmount } = render(<BiomechanicsVideoPanel {...props} />);
      const canvas = screen.getByTestId('biomech-live-canvas');
      expect(canvas.getAttribute('width')).toBe('960');
      expect(canvas.getAttribute('height')).toBe('540');
      expect(canvas.getAttribute('aria-label')).toMatch(/скелет/i);
      expect(screen.getByTestId('biomech-live-card').textContent).toMatch(/чёткий оверлей/);
      expect(screen.queryByTestId('biomech-live-hud')).toBeNull();

      fireEvent.click(screen.getByTestId('biomech-live-toggle'));
      await waitFor(() =>
        expect(screen.getByTestId('biomech-live-msg').textContent).toMatch(/Не удалось запустить live-камеру/),
      );
      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith(
        expect.objectContaining({
          video: expect.objectContaining({ facingMode: 'environment' }),
          audio: false,
        }),
      );
      expect(screen.queryByTestId('biomech-live-hud')).toBeNull();
      expect(screen.getByTestId('biomech-live-toggle').textContent).toMatch(/Live VBT \(камера\)/);
      unmount();
    } finally {
      restoreMd();
    }
  });

  it('live: без Pose Landmarker останавливается без псевдо-данных, HUD скрыт, дорожки камеры закрыты', async () => {
    poseEngineMock.landmarker = null;
    const stop = vi.fn();
    const restoreMd = defineMediaDevices({
      getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }),
    });
    try {
      const { unmount } = render(<BiomechanicsVideoPanel {...buildProps()} />);
      fireEvent.click(screen.getByTestId('biomech-live-toggle'));
      await waitFor(() =>
        expect(screen.getByTestId('biomech-live-msg').textContent).toMatch(/Pose Landmarker не загрузился/),
      );
      expect(stop).toHaveBeenCalled();
      expect(screen.queryByTestId('biomech-live-hud')).toBeNull();
      expect(screen.getByTestId('biomech-live-toggle').textContent).toMatch(/Live VBT \(камера\)/);
      unmount();
    } finally {
      restoreMd();
    }
  });

  it('burn-in без MediaRecorder показывает честное сообщение (файл не подменяется)', async () => {
    const props = buildProps();
    const { unmount } = render(<BiomechanicsVideoPanel {...props} />);
    fireEvent.click(screen.getByTestId('biomech-video-demo-ideal'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
    const play = screen.getByTestId('biomech-video-play');
    if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);
    fireEvent.click(screen.getByTestId('biomech-video-tab-data'));
    const btn = screen.getByTestId('biomech-export-video');
    expect(btn).toBeTruthy();
    fireEvent.click(btn);
    await waitFor(() =>
      expect(screen.getByTestId('biomech-video-export-msg').textContent).toMatch(/Запись видео недоступна/),
    );
    unmount();
  });

  it('recordBurnInCanvas записывает canvas.captureStream и освобождает дорожки при финише и abort', async () => {
    const origMR = (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder;
    const origCapture = (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream;
    const origGetCtx = HTMLCanvasElement.prototype.getContext;
    const tracks: Array<{ stop: Mock<[], void>; stopped: boolean }> = [];
    const { ctx } = makeMockCtx();
    class InstantRecorder {
      static isTypeSupported = (type: string) => /webm/.test(type);
      state = 'inactive';
      mimeType = 'video/webm';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(_stream: unknown, _opts?: unknown) {}
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob([new Uint8Array(2048)], { type: 'video/webm' }) });
        this.onstop?.();
      }
    }
    try {
      (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder = InstantRecorder;
      (HTMLCanvasElement.prototype as unknown as { captureStream: unknown }).captureStream = vi.fn(() => {
        const track = {
          stopped: false,
          stop: vi.fn(() => {
            track.stopped = true;
          }),
        };
        tracks.push(track);
        return { getVideoTracks: () => [track] };
      });
      HTMLCanvasElement.prototype.getContext = (() => ctx) as any;

      const canvas = document.createElement('canvas');
      let draws = 0;
      const res = await recordBurnInCanvas(
        canvas,
        () => {
          draws += 1;
        },
        { durationMs: 25, fps: 30 },
      );
      expect(res).toBeTruthy();
      expect(res!.blob.size).toBeGreaterThan(0);
      expect(res!.mime).toContain('webm');
      expect(draws).toBeGreaterThanOrEqual(1);
      expect(tracks[0].stop).toHaveBeenCalled();
      expect(tracks[0].stopped).toBe(true);

      const ctrl = new AbortController();
      const pending = recordBurnInCanvas(canvas, () => {}, { durationMs: 5000, fps: 30, signal: ctrl.signal });
      ctrl.abort();
      const aborted = await pending;
      expect(aborted).toBeNull();
      expect(tracks[1].stop).toHaveBeenCalled();
      expect(tracks[1].stopped).toBe(true);

      // Пустой WebM-заголовок (~110 байт) от первого кандидата → перебор следующего MIME-кандидата.
      let spottyCount = 0;
      class SpottyRecorder {
        static isTypeSupported = (type: string) => /webm/.test(type);
        state = 'inactive';
        mimeType = 'video/webm';
        ondataavailable: ((e: { data: Blob }) => void) | null = null;
        onstop: (() => void) | null = null;
        onerror: (() => void) | null = null;
        attempt: number;
        constructor(_stream: unknown, _opts?: unknown) {
          spottyCount += 1;
          this.attempt = spottyCount;
        }
        start() {
          this.state = 'recording';
        }
        stop() {
          this.state = 'inactive';
          const bytes = this.attempt === 1 ? 110 : 2048;
          this.ondataavailable?.({ data: new Blob([new Uint8Array(bytes)], { type: 'video/webm' }) });
          this.onstop?.();
        }
      }
      (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder = SpottyRecorder;
      const retried = await recordBurnInCanvas(canvas, () => {}, { durationMs: 15, fps: 30 });
      expect(retried).toBeTruthy();
      expect(retried!.blob.size).toBeGreaterThanOrEqual(512);
      expect(spottyCount).toBe(2);
      expect(tracks[2].stopped).toBe(true);
      expect(tracks[3].stopped).toBe(true);

      delete (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder;
      const unsupported = await recordBurnInCanvas(canvas, () => {}, { durationMs: 10 });
      expect(unsupported).toBeNull();
    } finally {
      if (origMR === undefined) delete (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder;
      else (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder = origMR;
      if (origCapture === undefined)
        delete (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream;
      else (HTMLCanvasElement.prototype as unknown as { captureStream: unknown }).captureStream = origCapture;
      HTMLCanvasElement.prototype.getContext = origGetCtx;
    }
  });

  it('скрытие вкладки (active=false) отменяет идущую burn-in запись, останавливает MediaRecorder и чистит дорожки', async () => {
    const origMR = (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder;
    const origCapture = (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream;
    const origGetCtx = HTMLCanvasElement.prototype.getContext;
    const instances: Array<{ state: string; stopCalls: number; stop: () => void }> = [];
    const tracks: Array<{ stop: Mock<[], void>; stopped: boolean }> = [];
    const { ctx } = makeMockCtx();
    class HangingRecorder {
      static isTypeSupported = (type: string) => /webm/.test(type);
      state = 'inactive';
      mimeType = 'video/webm';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      stopCalls = 0;
      constructor(_stream: unknown, _opts?: unknown) {
        instances.push(this);
      }
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.stopCalls += 1;
      }
    }
    try {
      (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder = HangingRecorder;
      (HTMLCanvasElement.prototype as unknown as { captureStream: unknown }).captureStream = vi.fn(() => {
        const track = {
          stopped: false,
          stop: vi.fn(() => {
            track.stopped = true;
          }),
        };
        tracks.push(track);
        return { getVideoTracks: () => [track] };
      });
      HTMLCanvasElement.prototype.getContext = (() => ctx) as any;

      const props = buildProps();
      const { rerender, unmount } = render(<BiomechanicsVideoPanel {...props} active />);
      fireEvent.click(screen.getByTestId('biomech-video-demo-ideal'));
      await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
      const play = screen.getByTestId('biomech-video-play');
      if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);
      fireEvent.click(screen.getByTestId('biomech-video-tab-data'));
      fireEvent.click(screen.getByTestId('biomech-export-video'));
      await waitFor(() =>
        expect(screen.getByTestId('biomech-video-export-msg').textContent).toMatch(/Рендер burn-in видео/),
      );
      expect(instances.length).toBe(1);
      expect(instances[0].state).toBe('recording');
      expect(screen.getByTestId('biomech-export-video').textContent).toMatch(/Запись burn-in/);
      expect(tracks.length).toBe(1);

      rerender(<BiomechanicsVideoPanel {...props} active={false} />);
      await waitFor(() =>
        expect(screen.getByTestId('biomech-video-export-msg').textContent).toMatch(/Запись burn-in остановлена/),
      );
      expect(instances[0].stopCalls).toBeGreaterThanOrEqual(1);
      expect(tracks[0].stopped).toBe(true);
      expect(screen.getByTestId('biomech-export-video').textContent).toMatch(/Видео burn-in/);
      unmount();
    } finally {
      if (origMR === undefined) delete (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder;
      else (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder = origMR;
      if (origCapture === undefined)
        delete (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream;
      else (HTMLCanvasElement.prototype as unknown as { captureStream: unknown }).captureStream = origCapture;
      HTMLCanvasElement.prototype.getContext = origGetCtx;
    }
  });

  it('отказ Pose Landmarker закрывает AudioContext, очищает video.srcObject и оставляет честный статус', async () => {
    poseEngineMock.landmarker = null;
    const stop = vi.fn();
    const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
    const restoreMd = defineMediaDevices({ getUserMedia: vi.fn().mockResolvedValue(stream) });
    const close = vi.fn(() => Promise.resolve());
    const resume = vi.fn(() => Promise.resolve());
    class MockAudioContext {
      close = close;
      resume = resume;
      destination = {};
      currentTime = 0;
    }
    const descAC = Object.getOwnPropertyDescriptor(window, 'AudioContext');
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      writable: true,
      value: MockAudioContext,
    });
    try {
      const { container, unmount } = render(<BiomechanicsVideoPanel {...buildProps()} />);
      const videoEl = container.querySelector('video') as HTMLVideoElement & { srcObject?: MediaStream | null };
      expect(videoEl).toBeTruthy();

      fireEvent.click(screen.getByTestId('biomech-live-toggle'));
      await waitFor(() =>
        expect(screen.getByTestId('biomech-live-msg').textContent).toMatch(/Pose Landmarker не загрузился/),
      );
      // AudioContext создан в жесте и закрыт при отказе landmarker; дорожки остановлены, srcObject сброшен.
      await waitFor(() => expect(close).toHaveBeenCalled());
      expect(resume).toHaveBeenCalled();
      expect(stop).toHaveBeenCalled();
      expect(videoEl.srcObject).toBeNull();
      expect(screen.queryByTestId('biomech-live-hud')).toBeNull();
      expect(screen.getByTestId('biomech-live-toggle').textContent).toMatch(/Live VBT \(камера\)/);

      // Повторный запуск после отказа не заблокирован (liveStarting сброшен).
      const getUserMedia = navigator.mediaDevices.getUserMedia as unknown as Mock;
      const callsBefore = getUserMedia.mock.calls.length;
      fireEvent.click(screen.getByTestId('biomech-live-toggle'));
      await waitFor(() => expect(getUserMedia.mock.calls.length).toBeGreaterThan(callsBefore));
      await waitFor(() =>
        expect(screen.getByTestId('biomech-live-msg').textContent).toMatch(/Pose Landmarker не загрузился/),
      );
      expect(close.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(videoEl.srcObject).toBeNull();
      unmount();
    } finally {
      if (descAC) Object.defineProperty(window, 'AudioContext', descAC);
      else delete (window as unknown as { AudioContext?: unknown }).AudioContext;
      restoreMd();
    }
  });
});

describe('BiomechanicsVideoPanel — отмена анализа при скрытии, PTS дефектов, повторный выбор файла и гонка burn-in', () => {
  beforeEach(() => {
    localStorage.clear();
    videoCaptureMock.sample = null;
    exportMock.share = null;
  });

  it('скрытие секции (active=false) отменяет незавершённый анализ файла, не применяет поздний результат, не трогает objectURL и позволяет перезапуск', async () => {
    const d = deferred<any>();
    let seenSignal: AbortSignal | undefined;
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 4200, fps: 15 });
    videoCaptureMock.sample = vi.fn((_video: HTMLVideoElement, opts?: { signal?: AbortSignal }) => {
      seenSignal = opts?.signal;
      return d.promise;
    });
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL');
    const props = buildProps();
    const { rerender, unmount } = render(<BiomechanicsVideoPanel {...props} active />);
    try {
      attachFile(screen.getByTestId('biomech-video-file') as HTMLInputElement, 'squat.mp4');
      expect(screen.getByTestId('biomech-video-element')).toBeTruthy();
      const analyze = screen.getByTestId('biomech-video-analyze') as HTMLButtonElement;
      expect(analyze.disabled).toBe(false);

      fireEvent.click(analyze);
      await waitFor(() => expect(videoCaptureMock.sample).toHaveBeenCalledTimes(1));
      expect(analyze.disabled).toBe(true); // busy
      expect(seenSignal?.aborted).toBe(false);

      rerender(<BiomechanicsVideoPanel {...props} active={false} />);
      // AbortController анализа отменён, busy/progress сброшены, статус честный, objectURL не отозван.
      expect(seenSignal?.aborted).toBe(true);
      expect(screen.getByTestId('biomech-video-status').textContent).toMatch(/Анализ отменён: секция скрыта/);
      expect(analyze.disabled).toBe(false);
      expect(revokeSpy).not.toHaveBeenCalled();
      expect(screen.getByTestId('biomech-video-element')).toBeTruthy();

      // Поздний ответ семплера (уже после abort) не применяется и не перетирает статус/busy.
      await act(async () => {
        d.resolve({
          frames: track.frames,
          width: 640,
          height: 480,
          sampled: track.frames.length,
          total: track.frames.length,
        });
      });
      expect(screen.queryByTestId('biomech-video-result')).toBeNull();
      expect(screen.getByTestId('biomech-video-status').textContent).toMatch(/Анализ отменён: секция скрыта/);
      expect(analyze.disabled).toBe(false);

      // Возврат во вкладку: файл/objectURL живы, повторный запуск анализа работает.
      const track2 = generateSquatTrack({ variant: 'ideal', durationMs: 4200, fps: 15 });
      videoCaptureMock.sample = vi.fn(async () => ({
        frames: track2.frames,
        width: 640,
        height: 480,
        sampled: track2.frames.length,
        total: track2.frames.length,
      }));
      rerender(<BiomechanicsVideoPanel {...props} active />);
      expect(screen.getByTestId('biomech-video-element')).toBeTruthy();
      fireEvent.click(screen.getByTestId('biomech-video-analyze'));
      await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
      unmount();
    } finally {
      revokeSpy.mockRestore();
    }
  });

  it('скрытие секции отменяет незавершённый анализ второй проекции (Side + Front)', async () => {
    const props = buildProps();
    const { rerender, unmount } = render(<BiomechanicsVideoPanel {...props} active />);
    try {
      fireEvent.click(screen.getByTestId('biomech-video-demo-ideal'));
      await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
      const play = screen.getByTestId('biomech-video-play');
      if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);

      const d = deferred<any>();
      let seenSignal: AbortSignal | undefined;
      videoCaptureMock.sample = vi.fn((_video: HTMLVideoElement, opts?: { signal?: AbortSignal }) => {
        seenSignal = opts?.signal;
        return d.promise;
      });
      attachFile(screen.getByTestId('biomech-video-file-front') as HTMLInputElement, 'front.mp4');
      const dualBtn = screen.getByTestId('biomech-dual-analyze') as HTMLButtonElement;
      await waitFor(() => expect(dualBtn.disabled).toBe(false));
      fireEvent.click(dualBtn);
      await waitFor(() => expect(videoCaptureMock.sample).toHaveBeenCalledTimes(1));
      expect(dualBtn.disabled).toBe(true); // busy

      rerender(<BiomechanicsVideoPanel {...props} active={false} />);
      expect(seenSignal?.aborted).toBe(true);
      expect(screen.getByTestId('biomech-dual-msg').textContent).toMatch(/второй проекции отменён: секция скрыта/);
      expect(dualBtn.disabled).toBe(false);
      expect(screen.queryByTestId('biomech-dual-summary')).toBeNull();
      expect(screen.getByTestId('biomech-video-result')).toBeTruthy();

      const track = generateSquatTrack({ variant: 'ideal', durationMs: 3200, fps: 15 });
      await act(async () => {
        d.resolve({
          frames: track.frames,
          width: 640,
          height: 480,
          sampled: track.frames.length,
          total: track.frames.length,
        });
      });
      expect(screen.getByTestId('biomech-dual-msg').textContent).toMatch(/второй проекции отменён: секция скрыта/);
      expect(screen.queryByTestId('biomech-dual-summary')).toBeNull();
    } finally {
      unmount();
    }
  });

  it('jumpToDefect: currentTime = PTS первого кадра + относительный timestampMs; подпись «+мс от начала разбора»', async () => {
    const shiftMs = 4000;
    const track = generateSquatTrack({ variant: 'butt_wink', durationMs: 4200, fps: 15 });
    const shifted = track.frames.map((f) => ({ ...f, tMs: f.tMs + shiftMs }));
    videoCaptureMock.sample = vi.fn(async () => ({
      frames: shifted,
      width: 640,
      height: 480,
      sampled: shifted.length,
      total: shifted.length,
    }));
    render(<BiomechanicsVideoPanel {...buildProps()} active />);
    attachFile(screen.getByTestId('biomech-video-file') as HTMLInputElement, 'butt-wink.mp4');
    fireEvent.click(screen.getByTestId('biomech-video-analyze'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
    const play = screen.getByTestId('biomech-video-play');
    if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);

    const videoEl = screen.getByTestId('biomech-video-element') as HTMLVideoElement;
    let currentTimeSet: number | null = null;
    Object.defineProperty(videoEl, 'currentTime', {
      configurable: true,
      get: () => currentTimeSet ?? 0,
      set: (v: number) => {
        currentTimeSet = v;
      },
    });

    fireEvent.click(screen.getByTestId('biomech-video-tab-defects'));
    const defectBtn = screen.getByTestId('biomech-defect-BUTT_WINK');
    const meta = defectBtn.textContent ?? '';
    expect(meta).not.toMatch(/PTS/);
    const m = meta.match(/\+(\d+) мс от начала разбора/);
    expect(m).toBeTruthy();
    const relativeMs = Number(m![1]);

    fireEvent.click(defectBtn);
    expect(currentTimeSet).not.toBeNull();
    const absMs = currentTimeSet! * 1000;
    // Абсолютный PTS = PTS первого кадра разбора (сдвиг 4000 мс) + относительный timestampMs дефекта.
    expect(Math.abs(absMs - (shiftMs + relativeMs))).toBeLessThanOrEqual(1);
    expect(absMs).toBeGreaterThanOrEqual(shiftMs);
  });

  it('повторный выбор того же файла сбрасывает input.value (основное видео и вторая проекция)', () => {
    render(<BiomechanicsVideoPanel {...buildProps()} active />);
    const main = screen.getByTestId('biomech-video-file') as HTMLInputElement;
    const front = screen.getByTestId('biomech-video-file-front') as HTMLInputElement;

    attachFile(main, 'squat.mp4');
    expect(main.value).toBe('');
    expect(screen.getByTestId('biomech-video-status').textContent).toMatch(/Загружено: squat\.mp4/);
    expect(screen.getByTestId('biomech-video-element')).toBeTruthy();
    // Повторный выбор того же имени снова обрабатывается (change срабатывает).
    attachFile(main, 'squat.mp4');
    expect(main.value).toBe('');
    expect(screen.getByTestId('biomech-video-status').textContent).toMatch(/Загружено: squat\.mp4/);

    attachFile(front, 'front.mp4');
    expect(front.value).toBe('');
    expect(screen.getByTestId('biomech-dual-msg').textContent).toMatch(/Второе видео: front\.mp4/);
    expect(screen.getByLabelText(/Вторая проекция front\.mp4/)).toBeTruthy();
  });

  it('гонка двух burn-in записей: поздний share старого запуска не перетирает сообщение и состояние нового', async () => {
    const origMR = (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder;
    const origCapture = (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream;
    const origGetCtx = HTMLCanvasElement.prototype.getContext;
    const origShare = exportMock.share;
    const tracks: Array<{ stop: Mock<[], void>; stopped: boolean }> = [];
    const { ctx } = makeMockCtx();
    class AutoRecorder {
      static isTypeSupported = (type: string) => /webm/.test(type);
      state = 'inactive';
      mimeType = 'video/webm';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(_stream: unknown, _opts?: unknown) {}
      start() {
        this.state = 'recording';
        setTimeout(() => this.stop(), 0);
      }
      stop() {
        if (this.state === 'inactive') return;
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob([new Uint8Array(2048)], { type: 'video/webm' }) });
        this.onstop?.();
      }
    }
    try {
      (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder = AutoRecorder;
      (HTMLCanvasElement.prototype as unknown as { captureStream: unknown }).captureStream = vi.fn(() => {
        const track = {
          stopped: false,
          stop: vi.fn(() => {
            track.stopped = true;
          }),
        };
        tracks.push(track);
        return { getVideoTracks: () => [track] };
      });
      HTMLCanvasElement.prototype.getContext = (() => ctx) as any;

      const shareA = deferred<boolean>();
      let shareCall = 0;
      const shareFn = vi.fn(() => {
        shareCall += 1;
        return shareCall === 1 ? shareA.promise : Promise.resolve(true);
      });
      exportMock.share = shareFn;

      const { unmount } = render(<BiomechanicsVideoPanel {...buildProps()} active />);
      fireEvent.click(screen.getByTestId('biomech-video-demo-ideal'));
      await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
      const play = screen.getByTestId('biomech-video-play');
      if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);
      fireEvent.click(screen.getByTestId('biomech-video-tab-data'));

      // Запуск A: запись завершается быстро, но share «зависает» (deferred).
      fireEvent.click(screen.getByTestId('biomech-export-video'));
      await waitFor(() => expect(shareFn).toHaveBeenCalledTimes(1), { timeout: 10000 });
      const exportBtn = screen.getByTestId('biomech-export-video') as HTMLButtonElement;
      await waitFor(() => expect(exportBtn.disabled).toBe(false));

      // Запуск B поверх незавершённого share у A: завершается успешно.
      fireEvent.click(exportBtn);
      await waitFor(() => expect(shareFn).toHaveBeenCalledTimes(2), { timeout: 10000 });
      await waitFor(() =>
        expect(screen.getByTestId('biomech-video-export-msg').textContent).toMatch(/Burn-in видео готово локально/),
      );
      expect(tracks.length).toBeGreaterThanOrEqual(2);

      // Поздний ответ A (ошибка сохранения) не должен перетереть сообщение/состояние B.
      await act(async () => {
        shareA.resolve(false);
      });
      const msg = screen.getByTestId('biomech-video-export-msg').textContent ?? '';
      expect(msg).toMatch(/Burn-in видео готово локально/);
      expect(msg).not.toMatch(/не удалось/);
      expect(exportBtn.textContent).toMatch(/Видео burn-in/);
      expect(exportBtn.disabled).toBe(false);
      unmount();
    } finally {
      exportMock.share = origShare;
      if (origMR === undefined) delete (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder;
      else (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder = origMR;
      if (origCapture === undefined)
        delete (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream;
      else (HTMLCanvasElement.prototype as unknown as { captureStream: unknown }).captureStream = origCapture;
      HTMLCanvasElement.prototype.getContext = origGetCtx;
    }
  });
});

describe('BiomechanicsVideoPanel — RU/EN слой CV-студии', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    setLocale('ru');
    localStorage.clear();
  });

  it('EN до рендера: крошки/тулбар/демо/табы/пустые состояния/aria и дисклеймер переведены, data-testid и офлайн-инварианты прежние', () => {
    localStorage.setItem('he_locale_v1', 'en');
    setLocale('en');
    const props = buildProps();
    const { container } = render(<BiomechanicsVideoPanel {...props} />);

    const panel = screen.getByTestId('biomech-video-panel');
    expect(panel.getAttribute('aria-label')).toBe(
      'My video · Biomechanical video analysis (screening, not a diagnosis)',
    );
    const text = container.textContent ?? '';
    expect(text).toContain('MY VIDEO');
    expect(text).toContain('BIOMECHANICAL ANALYSIS');
    expect(text).toContain('33 points');
    expect(text).not.toContain('МОЁ ВИДЕО');
    expect(text).not.toContain('БИОМЕХАНИЧЕСКИЙ РАЗБОР');
    // Название упражнения в EN — name_en (exerciseDisplayName), не name_ru.
    expect(props.exercise.name_en).toBeTruthy();
    expect(container.querySelector('.bv-title')?.textContent).toBe(props.exercise.name_en);
    expect(text).not.toContain(props.exercise.name_ru);

    // Табы: EN-подписи, роли/id/data-testid прежние.
    const tabs = Array.from(container.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
    expect(tabs.map((t) => t.textContent)).toEqual([
      'Score',
      'Defects',
      'Metrics',
      '3D Split-Screen',
      'Edit (What-If)',
      'Data',
    ]);
    expect(container.querySelectorAll('[role="tabpanel"]').length).toBe(6);
    for (const t of tabs) {
      expect(t.id).toMatch(/-tab-(score|defects|metrics|scene3d|whatif|data)$/);
      expect(t.getAttribute('aria-controls')).toMatch(/-panel-(score|defects|metrics|scene3d|whatif|data)$/);
    }
    expect(screen.getByTestId('biomech-video-tab-score')).toBeTruthy();
    expect(screen.getByTestId('biomech-video-tabpanel-score').hidden).toBe(false);

    // Тулбар: EN-кнопки/aria/подписи полей.
    expect(screen.getByTestId('biomech-video-analyze').textContent).toBe('▶ Analyze video');
    expect(screen.getByTestId('biomech-video-demo-ideal').textContent).toBe('Reference');
    expect(screen.getByTestId('biomech-video-demo-ideal').getAttribute('aria-label')).toBe('Demo: reference squat');
    expect(screen.getByTestId('biomech-video-demo-wink').getAttribute('aria-label')).toBe('Demo: Butt Wink');
    expect(screen.getByTestId('biomech-video-demo-frontal').textContent).toBe('Valgus');
    expect(screen.getByTestId('biomech-video-demo-frontal').getAttribute('aria-label')).toBe(
      'Demo: frontal knee valgus',
    );
    expect(screen.getByTestId('biomech-video-demo-bench').textContent).toBe('Bench · pause');
    expect(screen.getByTestId('biomech-video-demo-bench').getAttribute('aria-label')).toBe('Demo: paused bench press');
    expect(screen.getByLabelText('Working weight kg')).toBeTruthy();
    expect(screen.getByLabelText('Change exercise').textContent).toBe('⟳ Next exercise');

    // Статус по умолчанию и пустые состояния — EN.
    expect(screen.getByTestId('biomech-video-status').textContent).toContain('Ready for analysis');
    expect(screen.getByTestId('biomech-video-tabpanel-score').textContent).toContain(
      'The result will appear after analysis',
    );
    expect(screen.getByTestId('biomech-video-frame-info').textContent).toBe('No frames loaded');
    expect(screen.getByTestId('biomech-video-timeline').getAttribute('aria-label')).toBe(
      'Frame-by-frame analysis timeline',
    );
    expect(screen.getByTestId('biomech-video-timeline').textContent).toContain('Analysis timeline');
    expect(screen.getByTestId('biomech-video-timeline-slider').getAttribute('aria-label')).toBe('Telemetry frame');
    expect(screen.getByTestId('biomech-video-play').getAttribute('aria-label')).toBe('Play');
    expect(screen.getByTestId('biomech-video-play').textContent).toBe('▶ Play');
    expect(screen.getByTestId('biomech-video-prev').textContent).toBe('−1 frame');
    expect(screen.getByTestId('biomech-video-prev').getAttribute('aria-label')).toBe('Previous frame');
    expect(screen.getByTestId('biomech-video-next').textContent).toBe('+1 frame');
    expect(screen.getByTestId('biomech-video-next').getAttribute('aria-label')).toBe('Next frame');

    // Вторичные карточки: EN-заголовки/кнопки и aria live-канваса.
    expect(screen.getByTestId('biomech-dual-card').textContent).toContain('Second projection Side + Front (360°)');
    expect(screen.getByTestId('biomech-dual-analyze').textContent).toBe('🧭 Analyze 2nd projection');
    expect(screen.getByTestId('biomech-live-card').textContent).toContain('Live VBT · camera and audio biofeedback');
    expect(screen.getByTestId('biomech-live-toggle').textContent).toBe('🎥 Live VBT (camera)');
    expect(screen.getByTestId('biomech-live-canvas').getAttribute('aria-label')).toBe(
      'Live VBT: camera frame with a crisp overlay of skeleton, angles and bar axis',
    );
    expect(screen.getByTestId('biomech-live-card').textContent).toContain('Guard: awaiting session');

    // Дисклеймер EN без кириллицы.
    const disclaimer = screen.getByTestId('biomech-video-disclaimer').textContent ?? '';
    expect(disclaimer).toContain('Screening by pose and CV heuristics');
    expect(disclaimer).not.toMatch(/[А-Яа-яЁё]/);

    // Офлайн-инварианты и отсутствие результата — как в RU.
    expect(screen.queryByTestId('biomech-video-result')).toBeNull();
    expect(container.querySelector('select')).toBeNull();
    expect(container.innerHTML).not.toMatch(/https?:\/\//i);
  });

  it('EN после демо: метрики/экспорт/дефекты/полное тело (n/a) и note/warnings переведены без кириллицы; вердикт/дефекты/Safe Zone движка — EN; RU-возврат note', async () => {
    localStorage.setItem('he_locale_v1', 'en');
    setLocale('en');
    render(<BiomechanicsVideoPanel {...buildProps()} />);
    fireEvent.click(screen.getByTestId('biomech-video-demo-wink'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
    const play = screen.getByTestId('biomech-video-play');
    if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);

    // Статус: EN-шаблон панели + EN-подпись синтетического источника.
    const status = screen.getByTestId('biomech-video-status').textContent ?? '';
    expect(status).toMatch(/Synthetic: Butt Wink/);
    expect(status).toMatch(/score \d+(\.\d+)?\/100/);
    expect(status).toMatch(/reps: \d+/);

    // Оценка: EN-кикер/подписи; вердикт scoring.ts переведён EN-транслятором (без кириллицы).
    const result = screen.getByTestId('biomech-video-result');
    expect(result.textContent).toContain('Coach verdict');
    expect(result.textContent).toContain('score · ');
    expect(result.textContent).toContain('View');
    expect(result.textContent).toContain('Calibration');
    expect(result.textContent).toContain('Occlusion');
    expect(result.textContent).toContain('VBT summary');
    expect(result.textContent).toContain('daily 1RM');
    const verdictLines = Array.from(result.querySelectorAll('.bv-verdict-line')).map((el) => el.textContent ?? '');
    expect(verdictLines).toHaveLength(3);
    for (const line of verdictLines) {
      expect(line.trim().length).toBeGreaterThan(1);
      expect(line).not.toMatch(/[А-Яа-яЁё]/);
    }
    // Карточка результата в EN полностью без кириллицы: noteRu полного тела и warnings переведены.
    expect(result.textContent).not.toMatch(/[А-Яа-яЁё]/);

    // Карточка полного тела: заголовок/шапка/6 строк EN, «н/д» → «n/a»; noteRu переведён.
    const card = screen.getByTestId('biomech-cv-full-body');
    expect(card.textContent).toContain('Full body · descriptive measurements (no verdict)');
    const fbTable = card.querySelector('[role="table"]') as HTMLElement;
    expect(fbTable).toBeTruthy();
    expect(fbTable.getAttribute('aria-label')).toBe('Mean and max absolute angle over 2D MediaPipe points, degrees');
    for (const label of [
      'Metric',
      'mean',
      'max',
      'head tilt',
      'shoulder tilt',
      'pelvic tilt',
      'trunk lateral lean',
      'knee asymmetry',
      'hip asymmetry',
    ]) {
      expect(fbTable.textContent).toContain(label);
    }
    expect(fbTable.textContent).not.toContain('наклон');
    expect(fbTable.textContent).not.toContain('асимметрия');
    expect(fbTable.textContent).toContain('n/a');
    const fullBodyNoteEn = screen.getByTestId('biomech-cv-full-body-note').textContent ?? '';
    expect(fullBodyNoteEn).toContain('Descriptive measurements from 2D MediaPipe points (33 points)');
    expect(fullBodyNoteEn).toContain('No thresholds and no verdict, not a diagnosis');
    expect(fullBodyNoteEn).not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('biomech-cv-fb-headTiltDeg').textContent).toContain('n/a');
    expect(screen.getByTestId('biomech-cv-fb-headTiltDeg').textContent).not.toContain('н/д');

    // Метрики: EN-заголовки/единицы; названия пучков (nameRu движка) остаются RU.
    fireEvent.click(screen.getByTestId('biomech-video-tab-metrics'));
    const metrics = screen.getByTestId('biomech-video-tabpanel-metrics').textContent ?? '';
    expect(metrics).toContain('VBT and tempo');
    expect(metrics).toContain('Peak power');
    expect(metrics).toContain('Max drift');
    expect(metrics).toContain('CoP, asymmetry and load distribution');
    expect(metrics).toContain('CoP along the foot');
    expect(metrics).toContain('Bundle activation (frame):');
    expect(metrics).toMatch(/m\/s/);
    expect(metrics).toMatch(/ W/);
    expect(metrics).not.toContain('VBT и темп');
    expect(metrics).not.toContain('Активация пучков');
    expect(metrics).not.toMatch(/м\/с| Вт/);
    expect(screen.getByTestId('biomech-frame-knee')).toBeTruthy();

    // Данные: EN-кнопки экспорта/сохранения и aria ручной правки; data-testid прежние.
    fireEvent.click(screen.getByTestId('biomech-video-tab-data'));
    const dataPanel = screen.getByTestId('biomech-video-tabpanel-data');
    expect(dataPanel.textContent).toContain('Manual micro-correction (Kinovea level)');
    expect(dataPanel.textContent).toContain('Diary and export (local, offline)');
    expect(screen.getByTestId('biomech-video-save').textContent).toBe('💾 Save to biomechanics diary');
    expect(screen.getByTestId('biomech-export-csv').textContent).toBe('CSV telemetry');
    expect(screen.getByTestId('biomech-export-json').textContent).toBe('JSON telemetry');
    expect(screen.getByTestId('biomech-export-svg').textContent).toBe('SVG report');
    expect(screen.getByTestId('biomech-export-pdf').textContent).toBe('PDF report');
    expect(screen.getByTestId('biomech-export-png').textContent).toBe('PNG infographic');
    expect(screen.getByTestId('biomech-export-video').textContent).toBe('Burn-in video (local)');
    expect(screen.getByLabelText('Shift bar left')).toBeTruthy();
    expect(screen.getByLabelText('Shift bar right')).toBeTruthy();
    expect(screen.getByLabelText('Shift bar up')).toBeTruthy();
    expect(screen.getByLabelText('Shift bar down')).toBeTruthy();
    expect(screen.getByTestId('biomech-apply-correction').textContent).toMatch(/^Apply correction \(/);

    // Дефекты: code/id не переводятся; message/cue движка переведены EN-трансляторами, мета — EN.
    fireEvent.click(screen.getByTestId('biomech-video-tab-defects'));
    const defectBtn = screen.getByTestId('biomech-defect-BUTT_WINK');
    expect(defectBtn.textContent).toContain('BUTT_WINK');
    expect(defectBtn.textContent).toMatch(/phase \d+%/);
    expect(defectBtn.textContent).toMatch(/ms from analysis start/);
    const defectMsg = defectBtn.querySelector('.bv-defect-msg')?.textContent ?? '';
    const defectCue = defectBtn.querySelector('.bv-defect-cue')?.textContent ?? '';
    expect(defectMsg.trim().length).toBeGreaterThan(1);
    expect(defectMsg).not.toMatch(/[А-Яа-яЁё]/);
    expect(defectCue.trim().length).toBeGreaterThan(1);
    expect(defectCue).not.toMatch(/[А-Яа-яЁё]/);

    // Таймлайн: EN-кадр/легенда/подписи.
    const timelineEl = screen.getByTestId('biomech-video-timeline');
    const timeline = timelineEl.textContent ?? '';
    expect(timeline).toMatch(/Frame \d+ \/ \d+/);
    expect(timeline).toMatch(/\d+% phase\b/);
    expect(timelineEl.querySelector('.bv-tl-legend')?.getAttribute('aria-label')).toBe('Timeline legend');
    expect(timeline).toContain('eccentric');
    expect(timeline).toContain('rep bottom');
    expect(timeline).toContain('Bar speed');

    // Live-переключение на RU: статические подписи возвращаются, data-testid на месте.
    act(() => setLocale('ru'));
    expect(Array.from(document.querySelectorAll('[role="tab"]')).map((t) => t.textContent)).toEqual([
      'Оценка',
      'Дефекты',
      'Метрики',
      '3D Split-Screen',
      'Правка (What-If)',
      'Данные',
    ]);
    expect(screen.getByTestId('biomech-export-csv').textContent).toBe('CSV телеметрия');
    expect(screen.getByTestId('biomech-cv-full-body').textContent).toContain(
      'Полное тело · описательные измерения (без вердикта)',
    );
    const fullBodyNoteRu = screen.getByTestId('biomech-cv-full-body-note').textContent ?? '';
    expect(fullBodyNoteRu).toMatch(/без порогов/i);
    expect(fullBodyNoteRu).toMatch(/не диагноз/);
    expect(screen.getByTestId('biomech-cv-fb-headTiltDeg').textContent).toContain('н/д');
    expect(screen.getByTestId('biomech-video-play').textContent).toBe('▶ Воспроизвести');
    expect(screen.getByTestId('biomech-video-save').textContent).toBe('💾 В дневник биомеханики');
    expect(screen.getByLabelText('Сдвиг грифа вправо')).toBeTruthy();
  });

  it('EN: Safe Zone движка (message/flags/advice) и статус клика по дефекту переведены без кириллицы; RU-возврат исходных строк', async () => {
    localStorage.setItem('he_locale_v1', 'en');
    setLocale('en');
    render(<BiomechanicsVideoPanel {...buildProps()} rehab={{ active: true, zones: [] }} />);
    fireEvent.click(screen.getByTestId('biomech-video-demo-wink'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
    const play = screen.getByTestId('biomech-video-play');
    if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);

    const safeZone = screen.getByTestId('biomech-video-safezone');
    expect((safeZone.textContent ?? '').trim().length).toBeGreaterThan(1);
    expect(safeZone.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);

    fireEvent.click(screen.getByTestId('biomech-video-tab-defects'));
    const defectBtn = screen.getByTestId('biomech-defect-BUTT_WINK');
    fireEvent.click(defectBtn);
    const statusEn = screen.getByTestId('biomech-video-status').textContent ?? '';
    expect(statusEn).toMatch(/→/);
    expect(statusEn).not.toMatch(/[А-Яа-яЁё]/);

    // Возврат на RU: движковые строки снова исходные русские.
    act(() => setLocale('ru'));
    const safeZoneRu = screen.getByTestId('biomech-video-safezone');
    expect(safeZoneRu.textContent ?? '').toMatch(/[А-Яа-яЁё]/);
    const defectRu = screen.getByTestId('biomech-defect-BUTT_WINK');
    expect(defectRu.querySelector('.bv-defect-msg')?.textContent ?? '').toMatch(/[А-Яа-яЁё]/);
    expect(defectRu.querySelector('.bv-defect-cue')?.textContent ?? '').toMatch(/[А-Яа-яЁё]/);
    fireEvent.click(defectRu);
    expect(screen.getByTestId('biomech-video-status').textContent ?? '').toMatch(/[А-Яа-яЁё]/);
  });

  it('EN: калибровка/активация пучков (nameLatin) и простые движковые шаблоны (calibration/occlusion/guard/dual) без кириллицы; RU-возврат', async () => {
    // RU-ветка возвращает строку движка байт-в-байт; EN переводит простые шаблоны; неизвестное → честный RU-fallback.
    for (const fn of [videoCalibrationNoteEn, videoOcclusionMessageEn, videoGuardReasonEn, videoDualSummaryEn]) {
      expect(fn('ru', 'неизвестная строка')).toBe('неизвестная строка');
      expect(fn('en', 'неизвестная строка')).toBe('неизвестная строка');
    }
    expect(videoCalibrationNoteEn('ru', 'Рост 178 см / 400 px')).toBe('Рост 178 см / 400 px');
    expect(videoCalibrationNoteEn('en', 'Рост 178 см / 400 px')).toBe('Height 178 cm / 400 px');
    expect(videoCalibrationNoteEn('en', 'Диск 450 мм = 45.0 см / 100.0 px')).toBe('Disc 450 mm = 45.0 cm / 100.0 px');
    expect(videoCalibrationNoteEn('en', '30 см / 60.0 px')).toBe('30 cm / 60.0 px');
    expect(videoCalibrationNoteEn('en', 'Масштаб оценён по высоте кадра и росту (нет разметки)')).toBe(
      'Scale estimated from frame height and body height (no markers)',
    );
    expect(videoCalibrationNoteEn('en', 'Нет калибровки: задайте диск, рост или отрезок')).toBe(
      'No calibration: set a disc, height or segment',
    );
    expect(videoCalibrationNoteEn('en', 'Диаметр диска не измерен')).toBe('Disc diameter not measured');
    expect(videoCalibrationNoteEn('en', 'Нет роста/высоты силуэта')).toBe('No height / silhouette height');
    expect(videoCalibrationNoteEn('en', 'Не задан отрезок')).toBe('No segment set');
    expect(videoCalibrationNoteEn('ru', 'Диаметр диска не измерен')).toBe('Диаметр диска не измерен');
    expect(videoOcclusionMessageEn('en', 'Окклюзий ключевых суставов не обнаружено.')).toBe(
      'No key-joint occlusions detected.',
    );
    expect(
      videoOcclusionMessageEn(
        'en',
        'Окклюзия суставов на 5 кадрах — координаты восстановлены сплайном без ложных штрафов.',
      ),
    ).toBe('Joint occlusion on 5 frames — coordinates reconstructed by spline without false penalties.');
    expect(
      videoOcclusionMessageEn(
        'en',
        'Критическая потеря узлов: visibility < 0.5 на 45% кадров. Данные не штрафуются; переснимите ракурс/свет.',
      ),
    ).toBe(
      'Critical joint loss: visibility < 0.5 on 45% of frames. Data is not penalized; re-shoot the angle/lighting.',
    );
    expect(videoGuardReasonEn('en', 'Норма: инференс 30 FPS, полный live-конвейер.')).toBe(
      'Normal: 30 FPS inference, full live pipeline.',
    );
    expect(
      videoGuardReasonEn(
        'en',
        'Тепловой троттлинг (MODERATE): инференс снижен 30 → 20 FPS, интерполяция по PTS сохранена.',
      ),
    ).toBe('Thermal throttling (MODERATE): inference reduced 30 → 20 FPS, PTS interpolation preserved.');
    expect(
      videoGuardReasonEn(
        'en',
        'Критический нагрев (SEVERE): инференс ограничен 15 FPS, 3D-сцена отключена. Низкий заряд (<15%): частота ограничена 20 FPS.',
      ),
    ).toBe(
      'Critical heat (SEVERE): inference limited to 15 FPS, 3D scene disabled. Low battery (<15%): rate limited to 20 FPS.',
    );
    expect(videoDualSummaryEn('en', '360° отчёт Side+Front: оценка 82.5/100 (бок 80 · фронт 85), дефектов: 3.')).toBe(
      '360° Side+Front report: score 82.5/100 (side 80 · front 85), defects: 3.',
    );

    // UI: в EN-демо калибровка и названия активных пучков — латиница; в RU возвращаются исходные строки.
    localStorage.setItem('he_locale_v1', 'en');
    setLocale('en');
    render(<BiomechanicsVideoPanel {...buildProps()} />);
    fireEvent.click(screen.getByTestId('biomech-video-demo-wink'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
    const play = screen.getByTestId('biomech-video-play');
    if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);

    const scoreText = screen.getByTestId('biomech-video-result').textContent ?? '';
    expect(scoreText).toContain('Height 178 cm / 400 px');
    expect(scoreText).not.toContain('Рост 178');
    fireEvent.click(screen.getByTestId('biomech-video-tab-metrics'));
    const metricsText = screen.getByTestId('biomech-video-tabpanel-metrics').textContent ?? '';
    expect(metricsText).toContain('m. rectus femoris');
    expect(metricsText).not.toContain('Прямая мышца бедра');

    act(() => setLocale('ru'));
    expect(screen.getByTestId('biomech-video-result').textContent).toContain('Рост 178 см / 400 px');
    expect(screen.getByTestId('biomech-video-tabpanel-metrics').textContent).toContain('Прямая мышца бедра');
  });

  it('EN: трансляторы cv-pipeline warnings/note и live-куи — все шаблоны без кириллицы, числа сохранены, RU passthrough, неизвестное → RU-fallback', () => {
    const warningsRu = [
      'Анализ ограничен первыми 60 с сета (обрезаны хвосты)',
      'PTS не монотонен на 3 кадрах — использована сортировка по аппаратным меткам',
      'VFR: переменный шаг кадров (16–67 мс) — dt берётся по PTS',
      'Критическая потеря узлов: visibility < 0.5 на 45% кадров. Данные не штрафуются; переснимите ракурс/свет.',
      'Целевой атлет потерян (Subject Lock): кадры без ROI исключены из метрик',
      'Калибровка приближённая: нет диска/измеренной высоты силуэта в кадре',
      'Диск не найден — трекер переключился на центр запястий (fallback)',
      'Трек грифа: fallback на центр запястий (инициализируйте 1-Tap по диску для точности)',
      'Повторы не распознаны: в кадре менее одного полного повторения или низкая видимость — переснимите подход',
      'CoP: опасный «клевок на носки» в нижней точке — держи давление на середине стопы',
      'Safe Zone (видео): 2 опасных фаз — Фаза 40%: вальгус колена 9° > 5°; сгибание колена 102° > 95°',
    ];
    for (const ru of warningsRu) {
      expect(translateCvWarning('ru', ru)).toBe(ru);
      const en = translateCvWarning('en', ru);
      expect(en, ru).not.toBe(ru);
      expect(en, ru).not.toMatch(/[А-Яа-яЁё]/);
    }
    // Числа/единицы сохранены в каждом шаблоне.
    expect(translateCvWarning('en', warningsRu[0])).toBe(
      'Analysis limited to the first 60 s of the set (tails trimmed)',
    );
    expect(translateCvWarning('en', warningsRu[1])).toBe(
      'PTS is non-monotonic on 3 frames — sorting by hardware timestamps used',
    );
    expect(translateCvWarning('en', warningsRu[2])).toBe(
      'VFR: variable frame interval (16–67 ms) — dt is taken from PTS',
    );
    expect(translateCvWarning('en', warningsRu[3])).toBe(
      'Critical joint loss: visibility < 0.5 on 45% of frames. Data is not penalized; re-shoot the angle/lighting.',
    );
    expect(translateCvWarning('en', warningsRu[4])).toBe(
      'Target athlete lost (Subject Lock): frames without ROI excluded from metrics',
    );
    expect(translateCvWarning('en', warningsRu[5])).toBe(
      'Approximate calibration: no disc / measured silhouette height in frame',
    );
    expect(translateCvWarning('en', warningsRu[6])).toBe(
      'Disc not found — tracker switched to wrist midpoint (fallback)',
    );
    expect(translateCvWarning('en', warningsRu[7])).toBe(
      'Bar track: fallback to wrist midpoint (initialize 1-Tap on a disc for accuracy)',
    );
    expect(translateCvWarning('en', warningsRu[8])).toBe(
      'No reps detected: less than one full rep in frame or low visibility — re-shoot the set',
    );
    expect(translateCvWarning('en', warningsRu[9])).toBe(
      'CoP: risky “toe dive” at the bottom — keep pressure at midfoot',
    );
    expect(translateCvWarning('en', warningsRu[10])).toBe(
      'Safe Zone (video): 2 risk phases — Phase 40%: knee valgus 9° > 5°; knee flexion 102° > 95°',
    );
    // Неизвестный шаблон (включая неизвестное внутреннее сообщение Safe Zone) → честный RU-fallback.
    expect(translateCvWarning('ru', 'неизвестная строка')).toBe('неизвестная строка');
    expect(translateCvWarning('en', 'неизвестная строка')).toBe('неизвестная строка');
    const unknownSafeZone = 'Safe Zone (видео): 1 опасных фаз — Фаза 10%: неизвестная метрика 5° > 2°';
    expect(translateCvWarning('en', unknownSafeZone)).toBe(unknownSafeZone);
    // Только собственные ключи словаря: ключи прототипа не переводятся и не возвращают функцию.
    expect(translateCvWarning('en', 'constructor')).toBe('constructor');
    expect(translateCvWarning('en', '__proto__')).toBe('__proto__');
    expect(translateCvWarning('en', 'toString')).toBe('toString');

    // Общий хелпер окклюзии совпадает с прежним videoOcclusionMessageEn (3 варианта + RU passthrough).
    const occMessages = [
      'Окклюзий ключевых суставов не обнаружено.',
      'Окклюзия суставов на 5 кадрах — координаты восстановлены сплайном без ложных штрафов.',
      'Критическая потеря узлов: visibility < 0.5 на 45% кадров. Данные не штрафуются; переснимите ракурс/свет.',
    ];
    for (const msg of occMessages) {
      expect(cvOcclusionMessageEn('ru', msg)).toBe(msg);
      expect(cvOcclusionMessageEn('en', msg)).toBe(videoOcclusionMessageEn('en', msg));
    }

    // Подпись полного тела: RU passthrough, EN — точный перевод константы, неизвестное → RU-fallback.
    expect(cvFullBodyNoteEn('ru', CV_FULL_BODY_NOTE_RU)).toBe(CV_FULL_BODY_NOTE_RU);
    expect(cvFullBodyNoteEn('en', CV_FULL_BODY_NOTE_RU)).toBe(CV_FULL_BODY_NOTE_EN);
    expect(CV_FULL_BODY_NOTE_EN).toContain('MediaPipe');
    expect(CV_FULL_BODY_NOTE_EN).toContain('33 points');
    expect(CV_FULL_BODY_NOTE_EN).toContain('not a diagnosis');
    expect(CV_FULL_BODY_NOTE_EN).not.toMatch(/[А-Яа-яЁё]/);
    expect(cvFullBodyNoteEn('en', 'неизвестная подпись')).toBe('неизвестная подпись');

    // Live-куи: spoken/summary/depth label (реальные выходы live.ts) — числа сохранены, RU passthrough.
    const plan = buildLiveVbtCues([{ mcvMps: 0.64 }, { mcvMps: 0.58 }, { mcvMps: 0.49 }], {
      targetVelocityLossPct: 20,
    });
    expect(plan.cues[0].spoken).toBe('0.64…');
    expect(plan.cues[2].spoken).toBe('0.49 — стоп!');
    expect(plan.summary).toBe('Отсечка по Velocity Loss 20% на повторе 3');
    expect(translateLiveCue('ru', plan.cues[0].spoken)).toBe('0.64…');
    expect(translateLiveCue('ru', plan.cues[2].spoken)).toBe('0.49 — стоп!');
    expect(translateLiveCue('en', plan.cues[0].spoken)).toBe('0.64…');
    expect(translateLiveCue('en', plan.cues[2].spoken)).toBe('0.49 — stop!');
    expect(translateLiveCue('en', plan.summary)).toBe('Velocity Loss cutoff 20% at rep 3');
    const noStopPlan = buildLiveVbtCues([{ mcvMps: 0.64 }, { mcvMps: 0.6 }]);
    expect(translateLiveCue('en', noStopPlan.summary)).toBe(
      'Target Velocity Loss threshold not reached — continue the set',
    );
    expect(translateLiveCue('en', buildLiveVbtCues([]).summary)).toBe('No reps to speak.');
    expect(depthFeedbackCue(true, 1000).label).toBe('Глубина норматива достигнута');
    expect(depthFeedbackCue(false, 1000).label).toBe('Глубже');
    expect(translateLiveCue('en', depthFeedbackCue(true, 1000).label)).toBe('Required depth reached');
    expect(translateLiveCue('en', depthFeedbackCue(false, 1000).label)).toBe('Deeper');
    expect(translateLiveCue('ru', 'неизвестная строка')).toBe('неизвестная строка');
    expect(translateLiveCue('en', 'неизвестная строка')).toBe('неизвестная строка');
    expect(liveCueSpeakLang('ru')).toBe('ru-RU');
    expect(liveCueSpeakLang('en')).toBe('en-US');
  });

  it('EN: warnings cv-pipeline в статусе и карточке переведены (калибровка/повторы), после возврата RU — снова RU', async () => {
    localStorage.setItem('he_locale_v1', 'en');
    setLocale('en');
    videoCaptureMock.sample = vi.fn(async () => ({
      frames: [
        { tMs: 0, width: 640, height: 480, barPx: { x: 320, y: 240, confidence: 0.9 } },
        { tMs: 100, width: 640, height: 480, barPx: { x: 320, y: 240, confidence: 0.9 } },
        { tMs: 200, width: 640, height: 480, barPx: { x: 320, y: 240, confidence: 0.9 } },
      ],
      width: 640,
      height: 480,
      sampled: 3,
      total: 3,
    }));
    try {
      render(<BiomechanicsVideoPanel {...buildProps()} />);
      attachFile(screen.getByTestId('biomech-video-file') as HTMLInputElement, 'no-pose.mp4');
      fireEvent.click(screen.getByTestId('biomech-video-analyze'));
      await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
      const play = screen.getByTestId('biomech-video-play');
      if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);

      const warns = Array.from(document.querySelectorAll('.bv-warn')).map((el) => el.textContent ?? '');
      expect(warns.length).toBeGreaterThanOrEqual(2);
      expect(warns.join(' | ')).toContain('Approximate calibration: no disc / measured silhouette height in frame');
      expect(warns.join(' | ')).toContain(
        'No reps detected: less than one full rep in frame or low visibility — re-shoot the set',
      );
      for (const w of warns) expect(w).not.toMatch(/[А-Яа-яЁё]/);
      const status = screen.getByTestId('biomech-video-status').textContent ?? '';
      expect(status).toContain('Approximate calibration');
      expect(status).not.toMatch(/[А-Яа-яЁё]/);

      act(() => setLocale('ru'));
      const warnsRu = Array.from(document.querySelectorAll('.bv-warn')).map((el) => el.textContent ?? '');
      expect(warnsRu.join(' | ')).toContain('Калибровка приближённая: нет диска/измеренной высоты силуэта в кадре');
      expect(warnsRu.join(' | ')).toContain('Повторы не распознаны');
    } finally {
      videoCaptureMock.sample = null;
    }
  });

  it('EN burn-in: вызов drawPoseOverlay получает locale="en" — подписи углов на canvas английские (Knee/Hip), без RU-капсул', async () => {
    localStorage.setItem('he_locale_v1', 'en');
    setLocale('en');
    const origMR = (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder;
    const origCapture = (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream;
    const origGetCtx = HTMLCanvasElement.prototype.getContext;
    const origShare = exportMock.share;
    const { ctx, calls } = makeMockCtx();
    class AutoRecorder {
      static isTypeSupported = (type: string) => /webm/.test(type);
      state = 'inactive';
      mimeType = 'video/webm';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(_stream: unknown, _opts?: unknown) {}
      start() {
        this.state = 'recording';
        setTimeout(() => this.stop(), 0);
      }
      stop() {
        if (this.state === 'inactive') return;
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob([new Uint8Array(4096)], { type: 'video/webm' }) });
        this.onstop?.();
      }
    }
    try {
      (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder = AutoRecorder;
      (HTMLCanvasElement.prototype as unknown as { captureStream: unknown }).captureStream = vi.fn(() => {
        const track = { stop: vi.fn() };
        return { getVideoTracks: () => [track] };
      });
      HTMLCanvasElement.prototype.getContext = (() => ctx) as any;
      exportMock.share = vi.fn(async () => true);

      render(<BiomechanicsVideoPanel {...buildProps()} active />);
      fireEvent.click(screen.getByTestId('biomech-video-demo-ideal'));
      await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
      const play = screen.getByTestId('biomech-video-play');
      if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);
      fireEvent.click(screen.getByTestId('biomech-video-tab-data'));
      fireEvent.click(screen.getByTestId('biomech-export-video'));
      await waitFor(
        () => expect(screen.getByTestId('biomech-video-export-msg').textContent).toMatch(/Burn-in video ready locally/),
        { timeout: 10000 },
      );

      // Капсулы углов рисует computeOverlayAngles внутри drawPoseOverlay: EN-подписи возможны только при locale='en'.
      const texts = calls.fillText.map((c) => c.text);
      expect(texts.some((t) => /^Knee \d+°$/.test(t))).toBe(true);
      expect(texts.some((t) => /^Hip \d+°$/.test(t))).toBe(true);
      expect(texts.some((t) => /^(Колено|ТБС|Голеностоп|Локоть|Плечо) \d+°$/.test(t))).toBe(false);
    } finally {
      exportMock.share = origShare;
      if (origMR === undefined) delete (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder;
      else (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder = origMR;
      if (origCapture === undefined)
        delete (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream;
      else (HTMLCanvasElement.prototype as unknown as { captureStream: unknown }).captureStream = origCapture;
      HTMLCanvasElement.prototype.getContext = origGetCtx;
    }
  });

  it('EN: translateVideoEngineError — известные ошибки движка/store → EN, RU passthrough, неизвестное и prototype-ключи → исходная строка', () => {
    const cases: Array<[string, string]> = [
      ['Нет кадров для CV-анализа', 'No frames for CV analysis'],
      [
        'Не удалось сохранить антропометрию: локальное хранилище недоступно или переполнено.',
        'Failed to save anthropometry: local storage is unavailable or full.',
      ],
      [
        'Не удалось сохранить ограничения: локальное хранилище переполнено или недоступно.',
        'Failed to save restrictions: local storage is full or unavailable.',
      ],
      ['persist failed', 'Failed to persist changes'],
    ];
    for (const [ru, en] of cases) {
      expect(translateVideoEngineError('ru', ru)).toBe(ru);
      expect(translateVideoEngineError('en', ru)).toBe(en);
      expect(translateVideoEngineError('en', ru)).not.toMatch(/[А-Яа-яЁё]/);
    }
    expect(translateVideoEngineError('ru', 'неизвестная ошибка')).toBe('неизвестная ошибка');
    expect(translateVideoEngineError('en', 'неизвестная ошибка')).toBe('неизвестная ошибка');
    for (const key of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
      expect(translateVideoEngineError('en', key)).toBe(key);
    }
  });

  it('EN: localizeCvResultForExport — ru возвращает тот же объект; en переводит verdict/defects/warnings/occlusion/noteRu/calibration.note/score, остальные поля не меняет', () => {
    const zeros = {
      headTiltDeg: null,
      shoulderTiltDeg: null,
      pelvicTiltDeg: null,
      trunkLateralLeanDeg: null,
      kneeAsymmetryDeg: null,
      hipAsymmetryDeg: null,
    };
    const ruVerdict = {
      plus: 'Стабильная вертикальная траектория грифа',
      loss: 'Явных потерь нет — резерв в тонкой настройке техники и темпа',
      cue: 'Веди гриф строго над серединой стопы',
    };
    const ruDefect = {
      code: 'BUTT_WINK',
      severity: 'warning',
      value: 12,
      threshold: 10,
      message: 'Клевок таза (Butt Wink): ротация поясницы 12° при сгибании колена >100°',
      cue: 'Останови глубину до нейтрального таза или добавь мобильности ТБС/голеностопа',
    };
    const components = { trajectory: 80, safety: 70, rom: 90, loadDistribution: 85, tempo: 75 };
    const weights = { trajectory: 15, safety: 20, rom: 20, loadDistribution: 25, tempo: 20 };
    const base = {
      verdict: ruVerdict,
      defects: [ruDefect],
      warnings: ['PTS не монотонен на 3 кадрах — использована сортировка по аппаратным меткам'],
      occlusion: {
        occludedFrames: 1,
        totalFrames: 10,
        massLoss: false,
        message: 'Окклюзий ключевых суставов не обнаружено.',
      },
      fullBodyMetrics: { frames: 2, meanAbs: zeros, maxAbs: zeros, noteRu: CV_FULL_BODY_NOTE_RU },
      frames: [],
      score: {
        total: 80,
        grade: 'B',
        components,
        weights,
        discipline: 'BODYBUILDING',
        verdict: ruVerdict,
        defects: [ruDefect],
        recommendations: ['Увеличь целевую глубину (или проверь мобильность голеностопа/ТБС в Safe Zone)'],
      },
      calibration: { cmPerPx: 0.445, source: 'HEIGHT', note: 'Рост 178 см / 400 px' },
      vbt: { reps: [] },
    } as unknown as CvAnalysisResult;

    // RU: тот же объект байт-в-байт.
    expect(localizeCvResultForExport(base, 'ru')).toBe(base);

    const en = localizeCvResultForExport(base, 'en');
    expect(en).not.toBe(base);
    expect(en.verdict.plus).toBe('Stable vertical bar path');
    expect(en.verdict.loss).toBe('No obvious losses — reserve is in fine-tuning technique and tempo');
    expect(en.verdict.cue).toBe('Keep the bar directly over the mid-foot');
    expect(en.defects).toHaveLength(1);
    expect(en.defects[0].message).toBe('Butt Wink: lumbar rotation 12° with knee flexion >100°');
    expect(en.defects[0].cue).toBe('Stop depth at a neutral pelvis or add hip/ankle mobility');
    expect(en.warnings[0]).toBe('PTS is non-monotonic on 3 frames — sorting by hardware timestamps used');
    expect(en.occlusion.message).toBe('No key-joint occlusions detected.');
    expect(en.fullBodyMetrics.noteRu).toBe(CV_FULL_BODY_NOTE_EN);
    // calibration.note и вложенный score локализованы (score — новый объект).
    expect(en.calibration).not.toBe(base.calibration);
    expect(en.calibration.note).toBe('Height 178 cm / 400 px');
    expect(en.calibration.cmPerPx).toBe(0.445);
    expect(en.calibration.source).toBe('HEIGHT');
    expect(en.score).not.toBe(base.score);
    expect(en.score.verdict.plus).toBe('Stable vertical bar path');
    expect(en.score.verdict.loss).toBe('No obvious losses — reserve is in fine-tuning technique and tempo');
    expect(en.score.verdict.cue).toBe('Keep the bar directly over the mid-foot');
    expect(en.score.defects).toHaveLength(1);
    expect(en.score.defects[0].message).toBe('Butt Wink: lumbar rotation 12° with knee flexion >100°');
    expect(en.score.defects[0].cue).toBe('Stop depth at a neutral pelvis or add hip/ankle mobility');
    expect(en.score.recommendations).toEqual(['Increase target depth (or check ankle/hip mobility in Safe Zone)']);
    expect(en.score.total).toBe(80);
    expect(en.score.grade).toBe('B');
    expect(en.score.components).toBe(base.score.components);
    expect(en.score.weights).toBe(base.score.weights);
    expect(en.score.discipline).toBe('BODYBUILDING');
    for (const text of [
      en.verdict.plus,
      en.verdict.loss,
      en.verdict.cue,
      en.defects[0].message,
      en.defects[0].cue,
      en.warnings[0],
      en.occlusion.message,
      en.fullBodyMetrics.noteRu,
      en.calibration.note,
      en.score.verdict.plus,
      en.score.verdict.loss,
      en.score.verdict.cue,
      en.score.defects[0].message,
      en.score.defects[0].cue,
      ...en.score.recommendations,
    ]) {
      expect(text).not.toMatch(/[А-Яа-яЁё]/);
    }
    // Остальные поля не подменяются (те же ссылки/значения), ключ схемы noteRu сохранён.
    expect(en.frames).toBe(base.frames);
    expect(en.vbt).toBe(base.vbt);
    expect(en.fullBodyMetrics).toHaveProperty('noteRu');
    expect(en.occlusion.occludedFrames).toBe(1);
    expect(en.occlusion.totalFrames).toBe(10);
    // Исходный RU-объект не мутирован.
    expect(base.warnings[0]).toContain('PTS не монотонен');
    expect(base.fullBodyMetrics.noteRu).toBe(CV_FULL_BODY_NOTE_RU);
    expect(base.verdict.plus).toContain('Стабильная');
    expect(base.calibration.note).toBe('Рост 178 см / 400 px');
    expect(base.score.verdict.plus).toContain('Стабильная');
    expect(base.score.defects[0].message).toContain('Клевок таза');
    expect(base.score.recommendations[0]).toContain('Увеличь');

    // Частичный score (`{ total: 80 }` без verdict/defects/recommendations) и отсутствие calibration не роняют.
    const partial = { ...base, score: { total: 80 }, calibration: undefined } as unknown as CvAnalysisResult;
    const partialEn = localizeCvResultForExport(partial, 'en');
    expect(partialEn.score).toEqual({ total: 80 });
    expect(partialEn.calibration).toBeUndefined();
    const partialNoNote = localizeCvResultForExport(
      { ...base, calibration: { cmPerPx: 0.4, source: 'UNKNOWN' } } as unknown as CvAnalysisResult,
      'en',
    );
    expect(partialNoNote.calibration).toEqual({ cmPerPx: 0.4, source: 'UNKNOWN' });
    // Неполный/legacy-объект без verdict/defects/warnings/occlusion/fullBodyMetrics не роняет экспорт.
    const bare = { score: undefined, calibration: undefined } as unknown as CvAnalysisResult;
    const bareEn = localizeCvResultForExport(bare, 'en');
    expect(bareEn.verdict).toBeUndefined();
    expect(bareEn.defects).toBeUndefined();
    expect(bareEn.warnings).toBeUndefined();
    expect(bareEn.occlusion).toBeUndefined();
    expect(bareEn.fullBodyMetrics).toBeUndefined();
  });

  it('EN: экспорт JSON/SVG/PDF/CSV — EN-подписи/единицы и локализованные поля без кириллицы (CSV — технический)', async () => {
    localStorage.setItem('he_locale_v1', 'en');
    setLocale('en');
    const captured: Array<{ filename: string; content: unknown; mime: string }> = [];
    const origShare = exportMock.share;
    exportMock.share = vi.fn(async (filename: string, content: unknown, mime: string) => {
      captured.push({ filename, content, mime });
      return true;
    });
    try {
      const props = buildProps();
      render(<BiomechanicsVideoPanel {...props} />);
      fireEvent.click(screen.getByTestId('biomech-video-demo-wink'));
      await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
      const play = screen.getByTestId('biomech-video-play');
      if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);
      fireEvent.click(screen.getByTestId('biomech-video-tab-data'));
      for (const id of ['biomech-export-csv', 'biomech-export-json', 'biomech-export-svg', 'biomech-export-pdf']) {
        fireEvent.click(screen.getByTestId(id));
      }
      await waitFor(() => expect(captured.length).toBe(4), { timeout: 10000 });

      const bySuffix = (suffix: string) => {
        const hit = captured.find((c) => c.filename.endsWith(suffix));
        if (!hit) throw new Error(`missing export ${suffix}`);
        return hit;
      };

      // CSV телеметрии — технические латинские заголовки/числа, без кириллицы.
      const csv = bySuffix('_telemetry.csv');
      expect(csv.mime).toBe('text/csv');
      const csvText = String(csv.content);
      expect(csvText).toContain('PTS_ms');
      expect(csvText).not.toMatch(/[А-Яа-яЁё]/);

      // JSON: схема прежняя; весь файл без кириллицы (включая score.* и calibration.note) — EN.
      const jsonEntry = bySuffix('_telemetry.json');
      expect(jsonEntry.mime).toBe('application/json');
      const jsonText = String(jsonEntry.content);
      const json = JSON.parse(jsonText);
      expect(json.schema).toBe('biomechanics.telemetry.v1');
      expect(jsonText).not.toMatch(/[А-Яа-яЁё]/);
      expect(JSON.stringify(json)).not.toMatch(/[А-Яа-яЁё]/);
      expect(json.fullBodyMetrics).toHaveProperty('noteRu');
      expect(json.calibration.note).toContain('Height 178 cm / 400 px');
      expect(json.calibration.note).not.toMatch(/[А-Яа-яЁё]/);
      expect(json.verdict.plus.trim().length).toBeGreaterThan(1);
      expect(json.verdict.plus).not.toMatch(/[А-Яа-яЁё]/);
      expect(json.defects.length).toBeGreaterThan(0);
      expect(Array.isArray(json.warnings)).toBe(true);
      for (const w of json.warnings) expect(w).not.toMatch(/[А-Яа-яЁё]/);
      for (const d of [...json.defects, ...json.score.defects]) {
        expect(d.message).not.toMatch(/[А-Яа-яЁё]/);
        expect(d.cue).not.toMatch(/[А-Яа-яЁё]/);
      }
      expect(json.score.verdict.plus.trim().length).toBeGreaterThan(1);
      expect(json.score.verdict.plus).not.toMatch(/[А-Яа-яЁё]/);
      expect(json.score.verdict.loss).not.toMatch(/[А-Яа-яЁё]/);
      expect(json.score.verdict.cue).not.toMatch(/[А-Яа-яЁё]/);
      expect(Array.isArray(json.score.recommendations)).toBe(true);
      expect(json.score.recommendations.length).toBeGreaterThan(0);
      for (const r of json.score.recommendations) expect(r).not.toMatch(/[А-Яа-яЁё]/);
      expect(json.fullBodyMetrics.noteRu).toContain('Descriptive measurements from 2D MediaPipe points (33 points)');

      // SVG отчёт: EN-заголовок/дисциплина/подписи/единицы, без кириллицы.
      const svgEntry = bySuffix('_report.svg');
      expect(svgEntry.mime).toBe('image/svg+xml');
      const svg = String(svgEntry.content);
      expect(svg).toContain(`Biomechanics analysis · ${props.exercise.name_en}`);
      expect(svg).toContain('Bodybuilding (BB)');
      expect(svg).toContain('Coach verdict');
      expect(svg).toContain('Muscle Heatmap (peak, %)');
      expect(svg).toContain('1RM≈');
      expect(svg).toContain('m/s');
      expect(svg).toContain('kg');
      expect(svg).toContain('Score ');
      expect(svg).not.toMatch(/[А-Яа-яЁё]/);
      expect(svg).not.toContain('Биомеханический разбор');
      expect(svg).not.toContain('Вердикт тренера');

      // PDF: заголовки/метрики EN, кириллицы нет (транслитерация WinAnsi), EN-поля summary.
      const pdfEntry = bySuffix('_report.pdf');
      expect(pdfEntry.mime).toBe('application/pdf');
      expect(pdfEntry.content).toBeInstanceOf(Uint8Array);
      const pdfBytes = pdfEntry.content as Uint8Array;
      const pdfText = Array.from(pdfBytes)
        .map((b) => String.fromCharCode(b))
        .join('');
      expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
      expect(pdfText).toContain('Biomechanics analysis');
      expect(pdfText).toContain('Bodybuilding \\(BB\\)');
      expect(pdfText).toContain('Score:');
      expect(pdfText).toContain('PLUS:');
      expect(pdfText).toContain('CUE:');
      expect(pdfText).not.toMatch(/[А-Яа-яЁё]/);
    } finally {
      exportMock.share = origShare;
    }
  });
});

describe('BiomechanicsVideoStage: RU/EN', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    setLocale('ru');
  });

  afterEach(() => {
    cleanup();
    setLocale('ru');
    localStorage.clear();
  });

  it('RU по умолчанию: пустая сцена/демо-кнопки/подсказки прежние; EN переводит статические подписи и возвращается в RU', () => {
    const videoRef = { current: null } as React.RefObject<HTMLVideoElement>;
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
        onRunDemo={() => {}}
      />,
    );

    const stage = screen.getByTestId('biomech-video-stage');
    expect(stage.textContent).toContain('Сцена разбора · ожидание видео');
    expect(stage.textContent).toContain('On-device CV · MediaPipe Pose 33 точки · без выгрузки видео');
    const empty = screen.getByTestId('biomech-video-stage-empty');
    expect(empty.textContent).toContain('Сцена ожидает видео');
    expect(empty.textContent).toContain('Загрузите MP4/MOV или запустите демо');
    expect(empty.querySelector('.bv-empty-demos')?.getAttribute('aria-label')).toBe('Демо-треки разбора');
    expect(screen.getByTestId('biomech-video-empty-demo-ideal').textContent).toBe('Эталонный присед');
    expect(screen.getByTestId('biomech-video-empty-demo-wink').textContent).toBe('Butt Wink');
    expect(screen.getByTestId('biomech-video-empty-demo-frontal').textContent).toBe('Фронтальный вальгус');
    expect(screen.getByTestId('biomech-video-empty-demo-bench').textContent).toBe('Жим с паузой');
    expect(stage.textContent).toContain('Выберите файл или демо-трек');

    act(() => setLocale('en'));

    expect(stage.textContent).toContain('Analysis scene · awaiting video');
    expect(stage.textContent).toContain('On-device CV · MediaPipe Pose 33 points · no video upload');
    expect(empty.textContent).toContain('Scene awaits video');
    expect(empty.textContent).toContain('Load an MP4/MOV or run a demo');
    expect(empty.querySelector('.bv-empty-demos')?.getAttribute('aria-label')).toBe('Analysis demo tracks');
    expect(screen.getByTestId('biomech-video-empty-demo-ideal').textContent).toBe('Reference squat');
    expect(screen.getByTestId('biomech-video-empty-demo-wink').textContent).toBe('Butt Wink');
    expect(screen.getByTestId('biomech-video-empty-demo-frontal').textContent).toBe('Frontal knee valgus');
    expect(screen.getByTestId('biomech-video-empty-demo-bench').textContent).toBe('Paused bench press');
    expect(container.textContent).not.toMatch(/[А-Яа-яЁё]/);

    act(() => setLocale('ru'));

    expect(stage.textContent).toContain('Сцена разбора · ожидание видео');
    expect(screen.getByTestId('biomech-video-empty-demo-ideal').textContent).toBe('Эталонный присед');
    expect(screen.getByTestId('biomech-video-empty-demo-bench').textContent).toBe('Жим с паузой');
  });

  it('EN: HUD/бейджи/углы сцены/метрики стопы и aria SVG переведены; live setLocale возвращает RU', () => {
    localStorage.setItem('he_locale_v1', 'en');
    setLocale('en');
    const videoRef = { current: null } as React.RefObject<HTMLVideoElement>;
    const fakeResult = {
      frames: [{ tMs: 1000 } as CvTelemetryFrame],
      planeView: 'SAGITTAL',
      meanFps: 15,
      score: { total: 70, grade: 'B' },
    } as unknown as CvAnalysisResult;
    const fakeFrame = {
      tMs: 1000,
      phasePct: 12,
      angles: { KNEE: 90, HIP: 120, ANKLE: 10 },
      barVyMps: 0.5,
      occluded: false,
      manualEdited: false,
    } as unknown as CvTelemetryFrame;
    const { container } = render(
      <BiomechanicsVideoStage
        videoUrl={null}
        fileName=""
        videoRef={videoRef}
        result={fakeResult}
        rawFrames={[{ tMs: 1000, width: 640, height: 480, landmarks: makePoseLandmarks() }]}
        frameIdx={0}
        frame={fakeFrame}
        activeDefects={[]}
        validity={{ valid: 1, low: 0, na: 0, total: 1 }}
        synthetic={false}
        busy={false}
        progress={0}
        nudgeX={0}
        nudgeY={0}
        onRunDemo={() => {}}
      />,
    );

    const hud = screen.getByTestId('biomech-video-hud').textContent ?? '';
    expect(hud).toContain('Frame');
    expect(hud).toContain('Plane');
    expect(hud).toContain('PTS 1000 ms');
    expect(hud).toContain('validity 1/1');
    expect(hud).toContain('Score');
    expect(hud).toContain('no defects on this frame');
    expect(hud).not.toContain('Кадр');
    expect(hud).not.toContain('Плоскость');
    expect(hud).not.toContain('мс');
    expect(hud).not.toMatch(/валидность|Оценка/);

    expect(screen.getByTestId('biomech-video-hud-score').textContent).toBe('Score 70 · B');
    expect(screen.getByTestId('biomech-scene-svg').getAttribute('aria-label')).toBe(
      'Analysis scene: frame 1 of 1, view SAGITTAL',
    );
    const stageHeadText = screen.getByTestId('biomech-video-stage').textContent ?? '';
    expect(stageHeadText).toContain('SAGITTAL · 1 frame · 15 fps (PTS/VFR)');
    expect(stageHeadText).toContain('Validity 1/1');
    const angles = screen.getByTestId('biomech-scene-angles').textContent ?? '';
    expect(angles).toMatch(/Knee \d+°/);
    expect(angles).toMatch(/Hip \d+°/);
    expect(angles).not.toContain('Колено');
    expect(angles).not.toContain('ТБС');
    const foot = container.querySelector('.bv-foot-metrics')?.textContent ?? '';
    expect(foot).toContain('Knee');
    expect(foot).toContain('Hip');
    expect(foot).toContain('Ankle');
    expect(foot).toContain('Bar');
    expect(foot).toContain('m/s');
    expect(foot).not.toMatch(/Колено|ТБС|Голеностоп|Гриф|м\/с/);
    const stage = screen.getByTestId('biomech-video-stage');
    expect(stage.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);

    act(() => setLocale('ru'));

    const ruHud = screen.getByTestId('biomech-video-hud').textContent ?? '';
    expect(ruHud).toContain('Кадр');
    expect(ruHud).toContain('PTS 1000 мс');
    expect(ruHud).toContain('валидность 1/1');
    expect(ruHud).toContain('Оценка');
    expect(ruHud).toContain('дефектов на кадре нет');
    expect(screen.getByTestId('biomech-video-hud-score').textContent).toBe('Оценка 70 · B');
    expect(screen.getByTestId('biomech-scene-svg').getAttribute('aria-label')).toBe(
      'Сцена видеоразбора: кадр 1 из 1, плоскость SAGITTAL',
    );
    const ruAngles = screen.getByTestId('biomech-scene-angles').textContent ?? '';
    expect(ruAngles).toMatch(/Колено \d+°/);
    expect(ruAngles).toMatch(/ТБС \d+°/);
    const ruFoot = container.querySelector('.bv-foot-metrics')?.textContent ?? '';
    expect(ruFoot).toContain('Колено');
    expect(ruFoot).toContain('ТБС');
    expect(ruFoot).toContain('Голеностоп');
    expect(ruFoot).toContain('Гриф');
    expect(ruFoot).toContain('м/с');
  });

  it('What-If хэндлы: RU/EN подписи сустава, aria-label и title; data-testid не меняются', () => {
    const videoRef = { current: null } as React.RefObject<HTMLVideoElement>;
    const fakeResult = {
      frames: [{ tMs: 1000 } as CvTelemetryFrame],
      planeView: 'SAGITTAL',
      meanFps: 15,
      score: { total: 70, grade: 'B' },
    } as unknown as CvAnalysisResult;
    const fakeFrame = {
      tMs: 1000,
      phasePct: 12,
      angles: { KNEE: 90, HIP: 120, ANKLE: 10 },
      barVyMps: 0.5,
      occluded: false,
      manualEdited: false,
    } as unknown as CvTelemetryFrame;
    const pose = makePoseLandmarks();
    render(
      <BiomechanicsVideoStage
        videoUrl={null}
        fileName=""
        videoRef={videoRef}
        result={fakeResult}
        rawFrames={[{ tMs: 1000, width: 640, height: 480, landmarks: pose }]}
        frameIdx={0}
        frame={fakeFrame}
        activeDefects={[]}
        validity={{ valid: 1, low: 0, na: 0, total: 1 }}
        synthetic={false}
        busy={false}
        progress={0}
        nudgeX={0}
        nudgeY={0}
        onRunDemo={() => {}}
        whatIf={{ active: true, editedPose: pose, ghostPose: null, onJointDrag: vi.fn() }}
      />,
    );

    const ruHandle = screen.getByTestId('whatif-handle-knee-L');
    expect(ruHandle.parentElement?.getAttribute('aria-label')).toMatch(/^Колено левое: потяните хэндл/);
    expect(ruHandle.parentElement?.querySelector('title')?.textContent).toMatch(
      /^Колено левое: потяните, чтобы изменить угол/,
    );

    act(() => setLocale('en'));

    const enHandle = screen.getByTestId('whatif-handle-knee-L');
    expect(enHandle.parentElement?.getAttribute('aria-label')).toBe(
      'Left knee: drag the handle or press ←/→ (±2°) or Enter/Space (+2°) to change the angle (fact → edit)',
    );
    expect(enHandle.parentElement?.querySelector('title')?.textContent).toBe(
      'Left knee: drag to change the angle (fact → edit); keys ←/→ — ±2°, Enter/Space — +2°',
    );
    const handlesText = screen.getByTestId('whatif-handles').outerHTML;
    expect(handlesText).not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('biomech-scene-svg').getAttribute('aria-label')).toBe(
      'Analysis scene: frame 1 of 1, view SAGITTAL, interactive joint handles',
    );
  });

  it('Overlay: computeOverlayAngles и drawPoseOverlay — RU по умолчанию, EN по параметру locale (углы и заглушка)', () => {
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.99 }));
    lm[11] = { x: 0.45, y: 0.1, visibility: 1 };
    lm[23] = { x: 0.45, y: 0.3, visibility: 1 };
    lm[25] = { x: 0.45, y: 0.5, visibility: 1 };
    lm[27] = { x: 0.65, y: 0.5, visibility: 1 };
    lm[31] = { x: 0.85, y: 0.6, visibility: 1 };
    lm[12] = { x: 0.55, y: 0.3, visibility: 0.1 };

    expect(computeOverlayAngles(lm, 640, 480).find((a) => a.key === 'knee')?.label).toBe('Колено 90°');
    const enAngles = computeOverlayAngles(lm, 640, 480, 'en');
    expect(enAngles.find((a) => a.key === 'knee')?.label).toBe('Knee 90°');
    expect(enAngles.find((a) => a.key === 'hip')?.label).toMatch(/^Hip \d+°$/);
    expect(enAngles.find((a) => a.key === 'ankle')?.label).toMatch(/^Ankle \d+°$/);
    expect(enAngles.some((a) => /[А-Яа-яЁё]/.test(a.label))).toBe(false);

    const ruCtx = makeMockCtx();
    drawPoseOverlay(ruCtx.ctx, { landmarks: lm, width: 640, height: 360 });
    expect(ruCtx.calls.fillText.some((c) => /Колено \d+°/.test(c.text))).toBe(true);

    const enCtx = makeMockCtx();
    drawPoseOverlay(enCtx.ctx, { landmarks: lm, width: 640, height: 360, locale: 'en' });
    expect(enCtx.calls.fillText.some((c) => /Knee \d+°/.test(c.text))).toBe(true);
    expect(enCtx.calls.fillText.some((c) => /[А-Яа-яЁё]/.test(c.text))).toBe(false);

    const ruStub = makeMockCtx();
    drawPoseOverlay(ruStub.ctx, { landmarks: null, width: 640, height: 360 });
    expect(ruStub.calls.fillText.map((c) => c.text).join(' ')).toMatch(
      /Поза не распознана — встаньте в кадр полностью/,
    );

    const enStub = makeMockCtx();
    drawPoseOverlay(enStub.ctx, { landmarks: null, width: 640, height: 360, locale: 'en' });
    const stubText = enStub.calls.fillText.map((c) => c.text).join(' ');
    expect(stubText).toContain('Pose not recognized');
    expect(stubText).toContain('Full silhouette visible, even light, camera at 2.5–3 m');
    expect(stubText).not.toMatch(/[А-Яа-яЁё]/);
  });
});

describe('BiomechanicsVideoPanel — повторы (docs/2): чек-лист, тайминги, HUD, аддитивность', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    setLocale('ru');
  });

  afterEach(() => {
    cleanup();
    setLocale('ru');
    localStorage.clear();
    videoCaptureMock.sample = null;
  });

  it('после демо-приседания: карточка «Повторы: чек-лист и тайминги» с таймингами/фазами и честным no-profile; HUD фазы/скорости; What-If и активации на месте', async () => {
    render(<BiomechanicsVideoPanel {...buildProps()} />);
    fireEvent.click(screen.getByTestId('biomech-video-demo-ideal'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
    const play = screen.getByTestId('biomech-video-play');
    if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);

    const card = screen.getByTestId('biomech-rep-analysis');
    expect(card.getAttribute('data-profile')).toBe('barbell_back_squat_high_bar');
    expect(Number(card.getAttribute('data-reps'))).toBeGreaterThanOrEqual(1);
    expect(card.textContent).toContain('Повторы: чек-лист и тайминги');
    expect(screen.getByTestId('biomech-rep-identify').textContent).toContain('Присед со штангой (High-Bar)');
    expect(screen.getByTestId('biomech-rep-identify').textContent).toContain('таз относительно середины стопы');
    // 4 фазы повтора и 6 таймингов (подписи + значения с единицами).
    expect(card.querySelectorAll('.bv-rep-phase').length).toBe(4);
    expect(screen.getByTestId('biomech-rep-timing-pull').textContent).toContain('Время подъёма');
    expect(screen.getByTestId('biomech-rep-timing-pull').textContent).toMatch(/\d+(,\d+)?\s*с/);
    expect(screen.getByTestId('biomech-rep-timing-lowering').textContent).toContain('Время опускания');
    expect(screen.getByTestId('biomech-rep-timing-peak').textContent).toContain('Пиковая скорость');
    expect(screen.getByTestId('biomech-rep-timing-peak').textContent).toContain('м/с');
    expect(screen.getByTestId('biomech-rep-timing-avg-up').textContent).toContain('Средняя скорость подъёма');
    expect(screen.getByTestId('biomech-rep-timing-squeeze').textContent).toContain('Фиксация вверху');
    expect(screen.getByTestId('biomech-rep-timing-vs-rep1').textContent).toContain('Пиковая скорость к повтору 1');
    // Профиль приседа без правил: честная строка no-profile, а не выдуманный чек-лист.
    expect(screen.getByTestId('biomech-rep-no-profile').textContent).toContain('нет правил');
    expect(screen.getByTestId('biomech-rep-note').textContent).toMatch(/пороги не выдумываются/i);
    expect(card.querySelectorAll('[data-testid^="biomech-rep-check-"]').length).toBe(0);

    // HUD повтора (после выбора повтора кадр переходит к нижней точке): фаза и скорость.
    const repBtn = card.querySelector('.bv-rep-select-btn') as HTMLButtonElement;
    expect(repBtn).toBeTruthy();
    fireEvent.click(repBtn);
    expect(screen.getByTestId('biomech-video-hud-rep-phase').textContent).toMatch(
      /Фаза: (растяжение|тяга|фиксация|опускание)/,
    );
    expect(screen.getByTestId('biomech-video-hud-rep-speed').textContent).toMatch(/^\d+,\d{2} м\/с$/);

    // Аддитивность: существующие What-If (ghost/хэндлы/таблица дельт) и активации/метрики не тронуты.
    fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));
    expect(screen.getByTestId('whatif-panel')).toBeTruthy();
    expect(screen.getByTestId('whatif-edit-count').textContent).toContain('0');
    expect(screen.getByTestId('whatif-top-muscles')).toBeTruthy();
    fireEvent.click(screen.getByTestId('biomech-video-tab-metrics'));
    expect(document.querySelectorAll('.bv-act-list .bv-act-row').length).toBeGreaterThan(0);
    expect(screen.getByTestId('biomech-next-rep')).toBeTruthy();
    fireEvent.click(screen.getByTestId('biomech-video-tab-score'));
    expect(screen.getByTestId('biomech-video-result')).toBeTruthy();
    expect(screen.getByTestId('biomech-cv-full-body')).toBeTruthy();
    expect(screen.getByTestId('biomech-rep-analysis')).toBeTruthy();
  });

  it('T-Bar Row профиль: чек-лист 8 правил, балл/статус, cue, переключение повторов; ручная правка пересчитывает карточку из текущего result; EN без кириллицы', async () => {
    const squat = getExerciseBySlug('barbell_back_squat_high_bar');
    if (!squat) throw new Error('exercise barbell_back_squat_high_bar not found');
    const rowExercise = { ...squat, slug: 't_bar_row', name_ru: 'T-Bar Row (тест)' };
    // Два цикла приседа (эксцентрика→концентрика) = два повтора; профиль t_bar_row даёт чек-лист.
    const one = generateSquatTrack({ variant: 'ideal', durationMs: 3000, fps: 15 });
    const offset = 3250;
    const frames = [...one.frames, ...one.frames.map((f) => ({ ...f, tMs: f.tMs + offset }))];
    videoCaptureMock.sample = vi.fn(async () => ({
      frames,
      width: 640,
      height: 480,
      sampled: frames.length,
      total: frames.length,
    }));
    render(<BiomechanicsVideoPanel {...buildProps()} exercise={rowExercise} />);
    attachFile(screen.getByTestId('biomech-video-file') as HTMLInputElement, 'tbar-row.mp4');
    fireEvent.click(screen.getByTestId('biomech-video-analyze'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 15000 });
    const play = screen.getByTestId('biomech-video-play');
    if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);

    const card = screen.getByTestId('biomech-rep-analysis');
    expect(card.getAttribute('data-profile')).toBe('t_bar_row');
    const repCount = Number(card.getAttribute('data-reps'));
    expect(repCount).toBeGreaterThanOrEqual(2);
    expect(screen.getByTestId('biomech-rep-identify').textContent).toContain('T-Bar Row');
    expect(screen.getByTestId('biomech-rep-identify').textContent).toContain('рукоять относительно таза');

    // Чек-лист 8 правил с фактом и целью (единицы/пороги из JSON-профиля).
    const checks = card.querySelectorAll('[data-testid^="biomech-rep-check-"]');
    expect(checks.length).toBe(8);
    const elbowBottom = screen.getByTestId('biomech-rep-check-elbowBottomDeg');
    expect(elbowBottom.textContent).toContain('Полное растяжение внизу');
    expect(elbowBottom.textContent).toContain('≥ 145°');
    expect(elbowBottom.textContent).toMatch(/цель:/);
    const lowering = screen.getByTestId('biomech-rep-check-loweringMs');
    expect(lowering.textContent).toContain('Время опускания');
    expect(lowering.textContent).toContain('1,5–2 с');
    expect(screen.getByTestId('biomech-rep-check-hipsDisplacementCm')).toBeTruthy();
    expect(screen.getByTestId('biomech-rep-score').textContent).toMatch(/^\d+\/100$/);
    expect(screen.getByTestId('biomech-rep-status').textContent).toMatch(/✓ норма|! погранично|✗ ошибка|– н\/д/);
    expect(screen.getByTestId('biomech-rep-average').textContent).toMatch(/Средний балл подхода/);
    // Есть провалы → cue и главная повторяющаяся ошибка с цифрой факта/цели.
    expect(card.querySelectorAll('.bv-rep-check--fail').length).toBeGreaterThan(0);
    expect(screen.getByTestId('biomech-rep-cue').textContent).toMatch(/цель —/);
    expect(screen.getByTestId('biomech-rep-main-error').textContent).toContain('Главная повторяющаяся ошибка');
    expect(screen.getByTestId('biomech-rep-note').textContent).toContain('иллюстративн');
    expect(screen.getByTestId('biomech-rep-note').textContent).toContain('не норматив');

    // Переключение повторов чипами (aria-pressed, без <select>).
    expect(document.querySelector('select')).toBeNull();
    const btn0 = screen.getByTestId('biomech-rep-select-0');
    const btn1 = screen.getByTestId('biomech-rep-select-1');
    expect(btn0.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(btn1);
    expect(btn1.getAttribute('aria-pressed')).toBe('true');
    expect(btn0.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('biomech-rep-analysis').textContent).toContain('Повтор 2/');
    // HUD текущего повтора: фаза + балл повтора + скорость.
    expect(screen.getByTestId('biomech-video-hud-rep-phase').textContent).toMatch(/^Фаза: /);
    expect(screen.getByTestId('biomech-video-hud-rep-score').textContent).toMatch(/\d+\/100$/);
    expect(screen.getByTestId('biomech-video-hud-rep-speed').textContent).toMatch(/^\d+,\d{2} м\/с$/);

    // Аддитивность: What-If (ghost/дельты мышц) и активации существуют рядом с чек-листом.
    fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));
    expect(screen.getByTestId('whatif-panel')).toBeTruthy();
    expect(
      screen.getByTestId('whatif-top-muscles').querySelectorAll('[data-testid^="whatif-muscle-row-"]').length,
    ).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId('whatif-show-all'));
    expect(screen.getByTestId('whatif-muscle-table')).toBeTruthy();
    fireEvent.click(screen.getByTestId('biomech-video-tab-metrics'));
    expect(document.querySelectorAll('.bv-act-list .bv-act-row').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId('biomech-video-tab-score'));
    expect(screen.getByTestId('biomech-rep-analysis')).toBeTruthy();

    // Ручная правка кадра (вкладка «Данные»): result пересчитан, карточка остаётся привязанной к текущему result
    // (число повторов = числу повторов в инспекторе), а не к прежнему снимку.
    fireEvent.click(screen.getByTestId('biomech-video-tab-data'));
    fireEvent.click(screen.getByLabelText('Сдвиг грифа вправо'));
    fireEvent.click(screen.getByTestId('biomech-apply-correction'));
    const inspTitle = document.querySelector('.bv-insp-title')?.textContent ?? '';
    const repsFromTitle = /повторов:\s*(\d+)/.exec(inspTitle)?.[1];
    expect(repsFromTitle).toBeTruthy();
    expect(screen.getByTestId('biomech-rep-analysis').getAttribute('data-reps')).toBe(repsFromTitle);
    // После пересчёта существующие блоки (What-If/дельты мышц/активации) на месте и прежней логики.
    fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));
    expect(screen.getByTestId('whatif-panel')).toBeTruthy();
    expect(screen.getByTestId('whatif-edit-count').textContent).toContain('0');
    expect(screen.getByTestId('whatif-summary')).toBeTruthy();
    fireEvent.click(screen.getByTestId('biomech-video-tab-metrics'));
    expect(document.querySelectorAll('.bv-act-list .bv-act-row').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId('biomech-video-tab-score'));
    expect(screen.getByTestId('biomech-rep-analysis').getAttribute('data-profile')).toBe('t_bar_row');

    // EN: карточка и HUD без кириллицы (подписи таймингов/правил/нот — EN), возврат в RU.
    act(() => setLocale('en'));
    const cardEn = screen.getByTestId('biomech-rep-analysis');
    expect(cardEn.textContent).toContain('Reps: checklist and timings');
    for (const label of [
      'Pull time',
      'Lowering time',
      'Peak speed',
      'Avg speed up',
      'Squeeze at the top',
      'Peak speed vs rep 1',
    ]) {
      expect(cardEn.textContent).toContain(label);
    }
    expect(cardEn.textContent).toContain('Full stretch at the bottom');
    expect(cardEn.textContent).toContain('1.5 to 2 s');
    expect(cardEn.textContent).toContain('illustrative');
    expect(cardEn.textContent).not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('biomech-rep-cue').textContent).toMatch(/aim for/);
    const hudEn = screen.getByTestId('biomech-video-hud').textContent ?? '';
    expect(hudEn).toMatch(/Phase: (lower|stretch|pull|squeeze)/);
    expect(hudEn).toMatch(/m\/s/);
    expect(hudEn).not.toMatch(/[А-Яа-яЁё]/);
    act(() => setLocale('ru'));
    expect(screen.getByTestId('biomech-rep-analysis').textContent).toContain('Время подъёма');
  });

  it('HUD повтора в Stage (опциональные props): RU/EN, без props новые элементы не рендерятся', () => {
    const videoRef = { current: null } as React.RefObject<HTMLVideoElement>;
    const fakeResult = {
      frames: [{ tMs: 1000 } as CvTelemetryFrame],
      planeView: 'SAGITTAL',
      meanFps: 15,
      score: { total: 70, grade: 'B' },
    } as unknown as CvAnalysisResult;
    const fakeFrame = {
      tMs: 1000,
      phasePct: 12,
      angles: { KNEE: 90, HIP: 120, ANKLE: 10 },
      barVyMps: 0.59,
      occluded: false,
      manualEdited: false,
    } as unknown as CvTelemetryFrame;
    const baseProps = {
      videoUrl: null,
      fileName: '',
      videoRef,
      result: fakeResult,
      rawFrames: [{ tMs: 1000, width: 640, height: 480, landmarks: makePoseLandmarks() }],
      frameIdx: 0,
      frame: fakeFrame,
      activeDefects: [],
      validity: { valid: 1, low: 0, na: 0, total: 1 },
      synthetic: false,
      busy: false,
      progress: 0,
      nudgeX: 0,
      nudgeY: 0,
      onRunDemo: () => {},
    };
    const { rerender } = render(<BiomechanicsVideoStage {...baseProps} />);
    expect(screen.queryByTestId('biomech-video-hud-rep-phase')).toBeNull();
    expect(screen.queryByTestId('biomech-video-hud-rep-score')).toBeNull();
    expect(screen.queryByTestId('biomech-video-hud-rep-speed')).toBeNull();

    rerender(
      <BiomechanicsVideoStage {...baseProps} repPhase="pull" repScore={85} repIndex={2} repCount={3} speedMps={0.59} />,
    );
    expect(screen.getByTestId('biomech-video-hud-rep-phase').textContent).toBe('Фаза: тяга');
    expect(screen.getByTestId('biomech-video-hud-rep-score').textContent).toBe('Повтор 2/3 · 85/100');
    expect(screen.getByTestId('biomech-video-hud-rep-speed').textContent).toBe('0,59 м/с');

    act(() => setLocale('en'));
    expect(screen.getByTestId('biomech-video-hud-rep-phase').textContent).toBe('Phase: pull');
    expect(screen.getByTestId('biomech-video-hud-rep-score').textContent).toBe('Rep 2/3 · 85/100');
    expect(screen.getByTestId('biomech-video-hud-rep-speed').textContent).toBe('0.59 m/s');
    expect(screen.getByTestId('biomech-video-hud').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);

    act(() => setLocale('ru'));
    expect(screen.getByTestId('biomech-video-hud-rep-phase').textContent).toBe('Фаза: тяга');
  });

  it('Wave 2: демо snatch (ТА) и cable_curl (ББ) подключают Pro-дашборды и 6-точечный CoP', async () => {
    const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
    const { rerender } = render(
      <BiomechanicsVideoPanel
        anthropometry={defaultAnthropometry({})}
        discipline="BODYBUILDING"
        exercise={squat}
        onExerciseChange={() => {}}
      />,
    );
    fireEvent.click(screen.getByTestId('biomech-video-demo-cable-curl'));
    await waitFor(() => expect(screen.getByTestId('biomech-bb-pro-dashboard')).toBeTruthy(), { timeout: 10000 });
    fireEvent.click(screen.getByTestId('biomech-video-tab-metrics'));
    expect(screen.getByTestId('biomech-foot-cop6-card')).toBeTruthy();

    rerender(
      <BiomechanicsVideoPanel
        anthropometry={defaultAnthropometry({})}
        discipline="WEIGHTLIFTING"
        exercise={getExerciseBySlug('snatch') ?? squat}
        onExerciseChange={() => {}}
      />,
    );
    fireEvent.click(screen.getByTestId('biomech-video-tab-score'));
    fireEvent.click(screen.getByTestId('biomech-video-demo-snatch'));
    await waitFor(() => expect(screen.getByTestId('biomech-wl-pro-dashboard')).toBeTruthy(), { timeout: 10000 });

    // Регрессия P2 (#70): при глобальном discipline="WEIGHTLIFTING" запуск cable_curl (ББ)
    // или ideal приседа (ПЛ) должен переключать видео-оверлей на ББ / ПЛ, а не показывать ТА-оверлей.
    fireEvent.click(screen.getByTestId('biomech-video-demo-cable-curl'));
    await waitFor(() => expect(screen.getByTestId('biomech-bb-pro-dashboard')).toBeTruthy(), { timeout: 10000 });
    expect(screen.queryByTestId('biomech-wl-pro-dashboard')).toBeNull();
    fireEvent.click(screen.getByTestId('biomech-video-demo-ideal'));
    await waitFor(() => expect(screen.getByTestId('biomech-pl-pro-dashboard')).toBeTruthy(), { timeout: 10000 });
    expect(screen.queryByTestId('biomech-wl-pro-dashboard')).toBeNull();

    // Wave 3: 5-осевой радар в Score, расширенная физика в Metrics, триммер диапазона и Side-by-Side экспорт.
    expect(screen.getByTestId('biomech-performance-radar')).toBeTruthy();
    fireEvent.click(screen.getByTestId('biomech-video-tab-metrics'));
    expect(screen.getByTestId('biomech-advanced-physics')).toBeTruthy();
    expect(screen.getByTestId('biomech-video-trim-start')).toBeTruthy();
    expect(screen.getByTestId('biomech-video-trim-end')).toBeTruthy();
    fireEvent.change(screen.getByTestId('biomech-video-trim-start'), { target: { value: '2' } });
    fireEvent.change(screen.getByTestId('biomech-video-trim-end'), { target: { value: '12' } });
    fireEvent.click(screen.getByTestId('biomech-video-trim-apply'));
    expect(screen.getByTestId('biomech-video-status').textContent).toMatch(/Диапазон обрезан/);
    fireEvent.click(screen.getByTestId('biomech-video-tab-data'));
    expect(screen.getByTestId('biomech-export-sidebyside')).toBeTruthy();
  });

  it('Wave 4+5: Multi-Rep Fatigue Drift (3-rep fatigue demo, overlay SVG + diagnosis) и RU/EN без кириллицы в EN', async () => {
    const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
    render(
      <BiomechanicsVideoPanel
        anthropometry={defaultAnthropometry({})}
        discipline="POWERLIFTING"
        exercise={squat}
        onExerciseChange={() => {}}
      />,
    );
    fireEvent.click(screen.getByTestId('biomech-video-demo-fatigue'));
    await waitFor(() => expect(screen.getByTestId('biomech-rep-analysis')).toBeTruthy(), { timeout: 10000 });
    fireEvent.click(screen.getByTestId('biomech-video-tab-metrics'));
    const fatigueCard = screen.getByTestId('biomech-fatigue-drift');
    expect(fatigueCard).toBeTruthy();
    expect(screen.getByTestId('biomech-fatigue-overlay-svg')).toBeTruthy();
    expect(screen.getByTestId('biomech-fatigue-diagnosis')).toBeTruthy();
    act(() => setLocale('en'));
    expect(fatigueCard.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    act(() => setLocale('ru'));

    // Wave 6: клавиатурные шорткаты транспорта ([ ] ±1 кадр, Пробел старт/пауза) и EN-подсказка.
    expect(screen.getByTestId('biomech-video-kbd-hint')).toBeTruthy();
    act(() => setLocale('en'));
    expect(screen.getByTestId('biomech-video-kbd-hint').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    act(() => setLocale('ru'));
    const hudBefore = screen.getByTestId('biomech-video-hud').textContent ?? '';
    fireEvent.keyDown(window, { key: ']' });
    fireEvent.keyDown(window, { key: ']' });
    const hudAfterRight = screen.getByTestId('biomech-video-hud').textContent ?? '';
    expect(hudAfterRight).not.toBe(hudBefore);
    fireEvent.keyDown(window, { key: '[' });
    fireEvent.keyDown(window, { key: ' ' });
    expect(screen.getByTestId('biomech-video-play').getAttribute('aria-pressed')).toBe('true');
  });
});
