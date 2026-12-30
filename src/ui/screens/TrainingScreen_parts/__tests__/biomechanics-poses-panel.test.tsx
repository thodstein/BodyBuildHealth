/**
 * biomechanics-poses-panel.test.tsx — UI-тест инструмента «Позы» (BiomechanicsPosesPanel).
 *
 * jsdom: MediaPipe Pose подменён моком cv/pose-engine (getPoseLandmarker → detect/detectForVideo),
 * изображения — фейковый Image с мгновенным onload, canvas 2D — заглушка контекста (пиксели не проверяем).
 * Чистую геометрию/критерии проверяет poses.test.ts; здесь — поток «файл/демо → распознавание →
 * вердикт/углы/критерии», переключение поз, честные отказы (нет человека, нет модели, нет камеры).
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { BiomechanicsPosesPanel } from '../BiomechanicsPosesPanel';
import { setLocale } from '../BiomechanicsI18n';
import { POSES_EN_DICT, poseEn } from '../biomechanics-poses-en';
import {
  POSE_DEFINITIONS,
  POSE_IDS,
  evaluateBodybuildingPose,
  type BodybuildingPoseResult,
  type PoseLandmarkLike,
} from '../../../../engines/biomechanics/poses';

const { detectMock, getPoseLandmarkerMock, saveTextFileApkMock, nativeFlag } = vi.hoisted(() => ({
  detectMock: vi.fn(),
  getPoseLandmarkerMock: vi.fn(),
  saveTextFileApkMock: vi.fn(),
  nativeFlag: { native: false },
}));

vi.mock('../../../../engines/cv/pose-engine', () => ({
  getPoseLandmarker: (...args: unknown[]) => getPoseLandmarkerMock(...args),
  nextPoseTimestampMs: () => 123456,
}));

vi.mock('../../../../core/app-platform', () => ({
  isCapacitorNative: () => nativeFlag.native,
  isNativeApp: () => nativeFlag.native,
}));

vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: (...args: unknown[]) => saveTextFileApkMock(...args),
}));

const D2R = Math.PI / 180;

const DEMO_FRAME_W = 1280;
const DEMO_FRAME_H = 778;

let fakeImageWidth = DEMO_FRAME_W;
let fakeImageHeight = DEMO_FRAME_H;

/**
 * Геометрия как в poses.test.ts, но в пиксельных координатах кадра 1280×778:
 * точки строятся полярно в пикселях и нормируются (x/1280, y/778). В пиксельном
 * пространстве углы равны 155°/160°/90°/95° → good; без поправки на аспект они искажаются.
 */
function makeLandmarks(
  overrides: { leftElbowDeg?: number; rightElbowDeg?: number; visibility?: number } = {},
  frame: { width: number; height: number } = { width: DEMO_FRAME_W, height: DEMO_FRAME_H },
) {
  const { leftElbowDeg = 90, rightElbowDeg = 95, visibility = 0.95 } = overrides;
  const lm: PoseLandmarkLike[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility }));
  const fromPolarPx = (origin: { px: number; py: number }, deg: number, len: number) => ({
    px: origin.px + Math.cos(deg * D2R) * len,
    py: origin.py + Math.sin(deg * D2R) * len,
  });
  const setPx = (idx: number, p: { px: number; py: number }) => {
    lm[idx] = { x: p.px / frame.width, y: p.py / frame.height, visibility };
  };
  const armPx = 0.11 * frame.width;
  const LS = { px: 0.42 * frame.width, py: 0.3 * frame.height };
  const RS = { px: 0.58 * frame.width, py: 0.3 * frame.height };
  const LE = fromPolarPx(LS, 155, armPx);
  const LW = fromPolarPx(LE, 155 + 180 - leftElbowDeg, armPx);
  const RE = fromPolarPx(RS, 180 + 160, armPx);
  const RW = fromPolarPx(RE, 160 + rightElbowDeg, armPx);
  setPx(11, LS);
  setPx(12, RS);
  setPx(13, LE);
  setPx(14, RE);
  setPx(15, LW);
  setPx(16, RW);
  setPx(23, { px: 0.44 * frame.width, py: 0.55 * frame.height });
  setPx(24, { px: 0.56 * frame.width, py: 0.55 * frame.height });
  setPx(25, { px: 0.44 * frame.width, py: 0.72 * frame.height });
  setPx(26, { px: 0.56 * frame.width, py: 0.72 * frame.height });
  setPx(27, { px: 0.44 * frame.width, py: 0.9 * frame.height });
  setPx(28, { px: 0.56 * frame.width, py: 0.9 * frame.height });
  return lm;
}

const fakeImageSources: string[] = [];

class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  width = fakeImageWidth;
  height = fakeImageHeight;
  naturalWidth = fakeImageWidth;
  naturalHeight = fakeImageHeight;
  private _src = '';
  set src(value: string) {
    this._src = value;
    fakeImageSources.push(value);
    queueMicrotask(() => this.onload?.());
  }
  get src() {
    return this._src;
  }
}

function makeCtxStub() {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    drawImage: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn(() => ({ width: 10 })),
    setLineDash: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
  };
}

let createUrlSpy: MockInstance<[obj: Blob | MediaSource], string>;
let revokeUrlSpy: MockInstance<[url: string], void>;
let blobCounter = 0;

beforeEach(() => {
  cleanup();
  setLocale('ru');
  blobCounter = 0;
  fakeImageWidth = DEMO_FRAME_W;
  fakeImageHeight = DEMO_FRAME_H;
  fakeImageSources.length = 0;
  detectMock.mockReset();
  getPoseLandmarkerMock.mockReset();
  getPoseLandmarkerMock.mockResolvedValue({ detect: detectMock });
  detectMock.mockResolvedValue({ landmarks: [makeLandmarks()] });
  vi.stubGlobal('Image', FakeImage as unknown as typeof Image);
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => makeCtxStub() as unknown as CanvasRenderingContext2D,
  );
  createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:pose-${++blobCounter}`);
  revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  nativeFlag.native = false;
  saveTextFileApkMock.mockReset();
  saveTextFileApkMock.mockResolvedValue('saved');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
});

function makeFakeStream() {
  const track = { stop: vi.fn(), kind: 'video' };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  return { stream, track };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function stubMediaDevices(getUserMedia: (...args: unknown[]) => unknown) {
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
  });
}

function uploadFile(container: HTMLElement, name = 'pose.jpg') {
  const input = screen.getByTestId('bp-file') as HTMLInputElement;
  expect(input).toBe(container.querySelector('input[type="file"]'));
  expect(input.accept).toBe('image/*');
  const file = new File(['fake-jpeg-bytes'], name, { type: 'image/jpeg' });
  fireEvent.change(input, { target: { files: [file] } });
}

describe('BiomechanicsPosesPanel — разметка, тексты и границы', () => {
  it('рендерит русскую шапку, чипы, дисклеймер, ориентиры и дефолтную позу', () => {
    const { container } = render(<BiomechanicsPosesPanel />);
    const root = screen.getByTestId('biomech-poses-panel');

    expect(root.textContent).toContain('ПОЗЫ · БОДИБИЛДИНГ');
    expect(root.textContent).toContain('Разбор позы');
    expect(root.textContent).toContain('on-device');
    expect(root.textContent).toContain('MediaPipe Pose 33 точки');
    expect(root.textContent).toContain('офлайн');

    const defBtn = screen.getByTestId('bp-pose-double_biceps_front') as HTMLButtonElement;
    const freeBtn = screen.getByTestId('bp-pose-free') as HTMLButtonElement;
    expect(defBtn.getAttribute('aria-pressed')).toBe('true');
    expect(freeBtn.getAttribute('aria-pressed')).toBe('false');
    expect(defBtn.textContent).toContain('Двойной бицепс спереди');
    expect(freeBtn.textContent).toContain('Свободная поза');

    const disclaimer = screen.getByTestId('bp-disclaimer').textContent ?? '';
    expect(disclaimer).toContain(
      'Скрининговая оценка позы, не судейская оценка и не медицинская диагностика/рекомендация',
    );
    expect(disclaimer).toContain('обратитесь к врачу');

    const source = screen.getByTestId('bp-source-note').textContent ?? '';
    expect(source).toContain('референсного прототипа');
    expect(source).toContain('не судейские нормы');
    expect(source).toContain('скрининговая эвристика');
    expect(source).not.toMatch(/BODYBUILDING-POSES-DETECTION|guilhermegobbo|github|https?:\/\//i);

    // Пустая сцена: подсказка и плейсхолдер вердикта.
    expect(screen.getByTestId('bp-stage-empty').textContent).toContain('Загрузите фото или включите камеру');
    const plate = screen.getByTestId('bp-verdict');
    expect(plate.getAttribute('data-verdict')).toBe('idle');
    expect(screen.getByTestId('bp-angles')).toBeTruthy();
    expect(screen.getByTestId('bp-howto')).toBeTruthy();

    // Файл, камера, демо — на месте; нативных select/checkbox и внешних URL нет.
    expect(screen.getByTestId('bp-file')).toBeTruthy();
    expect(screen.getByTestId('bp-camera')).toBeTruthy();
    expect(screen.getByTestId('bp-demo')).toBeTruthy();
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.innerHTML).not.toMatch(/https?:\/\//i);
    // SVG-скелета и угол-подписей до распознавания нет.
    expect(screen.queryByTestId('bp-skeleton')).toBeNull();
    expect(screen.queryByTestId('bp-angle-label-leftElbow')).toBeNull();
  });

  it('локальный демо-кадр существует в public/biomechanics/poses и является JPG', () => {
    const p = resolve(process.cwd(), 'public/biomechanics/poses/demo_double_biceps.jpg');
    expect(existsSync(p)).toBe(true);
    expect(statSync(p).size).toBeGreaterThan(10_000);
    const head = readFileSync(p);
    expect(head[0]).toBe(0xff);
    expect(head[1]).toBe(0xd8);
    expect(head[2]).toBe(0xff);
  });
});

describe('BiomechanicsPosesPanel — переключение позы', () => {
  it('переключает aria-pressed, описание и строки таблицы (ноги только в свободной позе)', () => {
    render(<BiomechanicsPosesPanel />);
    const noteBefore = screen.getByTestId('bp-pose-note').textContent;
    expect(noteBefore).toContain('не судейские нормы');
    expect(screen.queryByTestId('bp-angle-row-knee')).toBeNull();

    fireEvent.click(screen.getByTestId('bp-pose-free'));
    expect(screen.getByTestId('bp-pose-free').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('bp-pose-double_biceps_front').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('bp-pose-note').textContent).toContain('измерения без вердикта');
    expect(screen.getByTestId('bp-angle-row-knee')).toBeTruthy();
    expect(screen.getByTestId('bp-angle-row-hip')).toBeTruthy();

    fireEvent.click(screen.getByTestId('bp-pose-double_biceps_front'));
    expect(screen.getByTestId('bp-pose-double_biceps_front').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('bp-angle-row-knee')).toBeNull();
  });
});

describe('BiomechanicsPosesPanel — распознавание и результат', () => {
  it('файл → распознавание с мок-ландмарками → вердикт «Хорошо», углы, критерии, скелет и подписи', async () => {
    const { container, unmount } = render(<BiomechanicsPosesPanel />);
    uploadFile(container, 'front-pose.jpg');

    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );

    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(getPoseLandmarkerMock).toHaveBeenCalledTimes(1);
    expect(detectMock).toHaveBeenCalledTimes(1);
    expect(fakeImageSources[0]).toMatch(/^blob:pose-/);

    const plate = screen.getByTestId('bp-verdict').textContent ?? '';
    expect(plate).toContain('Хорошо');
    expect(plate).toContain('Ориентиры двойного бицепса спереди выполнены');
    expect(screen.getByTestId('bp-status').textContent).toContain('Поза распознана');

    // Критерии: 6 строк, все ok, значения и диапазоны на русском.
    const criteriaCard = screen.getByTestId('bp-criteria');
    const rows = criteriaCard.querySelectorAll('[data-testid^="bp-criterion-"]');
    expect(rows.length).toBe(6);
    for (const row of Array.from(rows)) {
      expect(row.getAttribute('data-severity')).toBe('ok');
    }
    const elbowLeft = screen.getByTestId('bp-criterion-elbow_left');
    expect(elbowLeft.textContent).toContain('90.0°');
    expect(elbowLeft.textContent).toContain('60–110°');
    expect(elbowLeft.textContent).toContain('выполнено');
    const symElbow = screen.getByTestId('bp-criterion-symmetry_elbow');
    expect(symElbow.textContent).toContain('5.0°');
    expect(symElbow.textContent).toContain('эвристика');

    // Таблица углов: лево/право/дельта.
    const elbowRow = screen.getByTestId('bp-angle-row-elbow').textContent ?? '';
    expect(elbowRow).toContain('90.0°');
    expect(elbowRow).toContain('95.0°');
    expect(elbowRow).toContain('5.0°');
    const shoulderRow = screen.getByTestId('bp-angle-row-shoulder').textContent ?? '';
    expect(shoulderRow).toContain('155.0°');
    expect(shoulderRow).toContain('160.0°');

    // Сцена: скелет линиями и точками + подписи углов у локтей/плеч.
    const skeleton = screen.getByTestId('bp-skeleton');
    expect(skeleton.querySelectorAll('line').length).toBeGreaterThanOrEqual(6);
    expect(skeleton.querySelectorAll('circle').length).toBeGreaterThanOrEqual(6);
    expect(screen.getByTestId('bp-angle-label-leftElbow').textContent).toBe('Локоть Л 90.0°');
    expect(screen.getByTestId('bp-angle-label-rightElbow').textContent).toBe('Локоть П 95.0°');
    expect(screen.getByTestId('bp-angle-label-leftShoulder').textContent).toContain('155.0°');
    expect(screen.getByTestId('bp-angle-label-rightShoulder').textContent).toContain('160.0°');
    expect(screen.queryByTestId('bp-stage-empty')).toBeNull();

    // Подсказки и предупреждения.
    expect(screen.getByTestId('bp-tips').textContent).toMatch(/Ориентиры выполнены/);
    expect(screen.queryByTestId('bp-warnings')).toBeNull();

    // Внешних URL и нативных контролов по-прежнему нет.
    expect(container.innerHTML).not.toMatch(/https?:\/\//i);
    expect(container.querySelector('select')).toBeNull();

    // Размонтирование освобождает blob-URL.
    unmount();
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:pose-1');
  });

  it('асимметрия 25° при углах в норме → зелёный вердикт «Хорошо · проверьте симметрию» и warn-критерий', async () => {
    detectMock.mockResolvedValue({ landmarks: [makeLandmarks({ leftElbowDeg: 75, rightElbowDeg: 100 })] });
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));

    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );

    expect(screen.getByTestId('bp-verdict').textContent).toContain('Хорошо');
    expect(screen.getByTestId('bp-verdict').textContent).toContain('проверьте симметрию');
    const sym = screen.getByTestId('bp-criterion-symmetry_elbow');
    expect(sym.getAttribute('data-severity')).toBe('warn');
    expect(sym.textContent).toContain('25.0°');
    expect(screen.getByTestId('bp-warnings').textContent).toMatch(/Симметрия L\/R/);
    expect(screen.getByTestId('bp-verdict').textContent).toMatch(/симметрия L\/R выходит за 15°/);
  });

  it('демо-кадр использует локальный путь через BASE_URL (не внешний URL)', async () => {
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));

    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );
    expect(fakeImageSources[0]).toBe('/biomechanics/poses/demo_double_biceps.jpg');
    expect(fakeImageSources[0]).not.toMatch(/^https?:/i);
  });

  it('переключение на «Свободную позу» после распознавания даёт neutral-плашку, измерения и без вердикта', async () => {
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );

    fireEvent.click(screen.getByTestId('bp-pose-free'));
    expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('neutral');
    expect(screen.getByTestId('bp-free-note').textContent).toContain('Свободная поза: измерения без вердикта');
    expect(screen.getByTestId('bp-verdict').textContent).not.toContain('Хорошо');
    expect(screen.getByTestId('bp-verdict').textContent).not.toContain('Проверьте углы');
    expect(screen.getByTestId('bp-criterion-free_elbow_left').textContent).toContain('90.0°');
    expect(screen.getByTestId('bp-angle-row-knee').textContent).toContain('180.0°');
    // Повторная детекция не требуется: результат пересчитан из сохранённых ландмарков.
    expect(detectMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('bp-pose-double_biceps_front'));
    expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
    expect(screen.queryByTestId('bp-free-note')).toBeNull();
  });

  it('detectForVideo-fallback (без detect) тоже работает', async () => {
    const detectForVideo = vi.fn().mockResolvedValue({ landmarks: [makeLandmarks()] });
    getPoseLandmarkerMock.mockResolvedValue({ detectForVideo });
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));

    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );
    expect(detectForVideo).toHaveBeenCalledTimes(1);
    expect(detectForVideo.mock.calls[0][1]).toBe(123456);
  });

  it('detectForVideo успешен при наличии detect → fallback detect() не вызывается', async () => {
    const detectForVideo = vi.fn().mockResolvedValue({ landmarks: [makeLandmarks()] });
    getPoseLandmarkerMock.mockResolvedValue({ detectForVideo, detect: detectMock });
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));

    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );
    expect(detectForVideo).toHaveBeenCalledTimes(1);
    expect(detectForVideo.mock.calls[0][1]).toBe(123456);
    expect(detectMock).not.toHaveBeenCalled();
  });

  it('detectForVideo бросил → используется fallback detect()', async () => {
    const detectForVideo = vi.fn().mockRejectedValue(new Error('video mode failed'));
    getPoseLandmarkerMock.mockResolvedValue({ detectForVideo, detect: detectMock });
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));

    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );
    expect(detectForVideo).toHaveBeenCalledTimes(1);
    expect(detectMock).toHaveBeenCalledTimes(1);
    expect(detectMock.mock.calls[0][0]).toBeInstanceOf(HTMLCanvasElement);
    expect(screen.getByTestId('bp-status').textContent).toContain('Поза распознана');
    expect(screen.getByTestId('bp-angle-row-elbow').textContent).toContain('90.0°');
  });

  it('панель передаёт naturalWidth×naturalHeight изображения: квадратный кадр 960×960 искажает 16:9-геометрию → fix', async () => {
    fakeImageWidth = 960;
    fakeImageHeight = 960;
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));

    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('fix');
      },
      { timeout: 5000 },
    );
    expect(screen.getByTestId('bp-criterion-elbow_right').getAttribute('data-severity')).toBe('fail');
    expect(screen.getByTestId('bp-angle-row-elbow').textContent).not.toContain('90.0°');
  });
});

describe('BiomechanicsPosesPanel — честные отказы', () => {
  it('пустые ландмарки → «Человек не найден», no_person, без критериев и без вердикта', async () => {
    detectMock.mockResolvedValue({ landmarks: [] });
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));

    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('no_person');
      },
      { timeout: 5000 },
    );

    const plate = screen.getByTestId('bp-verdict').textContent ?? '';
    expect(plate).toContain('Нет человека');
    expect(plate).toContain('Человек не найден на кадре');
    expect(plate).toContain('Вердикт не выносится');
    expect(screen.getByTestId('bp-status').textContent).toContain('Человек не найден');
    expect(screen.queryByTestId('bp-criteria')).toBeNull();
    expect(screen.queryByTestId('bp-skeleton')).toBeNull();
    expect(screen.getByTestId('bp-angle-row-elbow').textContent).toContain('—');
    // Все ответы (в т.ч. no_person) без исключений и без внешних URL.
    expect(screen.getByTestId('bp-tips').textContent).toContain('полный рост');
  });

  it('модель MediaPipe Pose недоступна (getPoseLandmarker → null) → русское сообщение без выдуманного результата', async () => {
    getPoseLandmarkerMock.mockResolvedValue(null);
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));

    await waitFor(
      () => {
        expect(screen.getByTestId('bp-status').textContent).toContain('Модель MediaPipe Pose недоступна');
      },
      { timeout: 5000 },
    );
    expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('idle');
    expect(screen.getByTestId('bp-verdict').textContent).toContain('Результат не получен');
    expect(screen.queryByTestId('bp-criteria')).toBeNull();
    expect(screen.queryByTestId('bp-skeleton')).toBeNull();
  });

  it('ошибка детектора → русское сообщение, панель не падает', async () => {
    detectMock.mockRejectedValue(new Error('wasm crashed'));
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));

    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').textContent).toContain('Результат не получен');
      },
      { timeout: 5000 },
    );
    expect(screen.getByTestId('bp-status').textContent).toMatch(/Не удалось распознать позу|Модель MediaPipe Pose/);
    expect(screen.getByTestId('bp-verdict').textContent).toContain('Результат не получен');
    expect(screen.queryByTestId('bp-criteria')).toBeNull();
  });

  it('камера недоступна в jsdom → честное сообщение, без исключений', async () => {
    render(<BiomechanicsPosesPanel />);
    const camBtn = screen.getByTestId('bp-camera');
    expect(camBtn.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(camBtn);
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-status').textContent).toContain('Камера недоступна');
      },
      { timeout: 5000 },
    );
    expect(screen.getByTestId('bp-status').textContent).toContain('Фото и демо-кадр работают офлайн');
    expect(screen.getByTestId('bp-camera').getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('bp-capture')).toBeNull();
  });

  it('getUserMedia отклонён → «Камера недоступна: доступ не предоставлен…»', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(new Error('NotAllowedError'));
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });
    try {
      render(<BiomechanicsPosesPanel />);
      fireEvent.click(screen.getByTestId('bp-camera'));
      await waitFor(
        () => {
          expect(screen.getByTestId('bp-status').textContent).toContain('Камера недоступна');
        },
        { timeout: 5000 },
      );
      expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: 'user' }, audio: false });
      expect(screen.getByTestId('bp-status').textContent).toContain('доступ не предоставлен');
    } finally {
      // Возвращаем исходное состояние jsdom (mediaDevices отсутствует).
      Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
    }
  });

  it('битое изображение → «Не удалось открыть изображение», без вердикта', async () => {
    class BrokenImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      width = 0;
      height = 0;
      naturalWidth = 0;
      naturalHeight = 0;
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', BrokenImage as unknown as typeof Image);
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));

    await waitFor(
      () => {
        expect(screen.getByTestId('bp-status').textContent).toContain('Не удалось открыть изображение');
      },
      { timeout: 5000 },
    );
    expect(screen.getByTestId('bp-verdict').textContent).toContain('Результат не получен');
    expect(detectMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId('bp-criteria')).toBeNull();
  });
});

describe('BiomechanicsPosesPanel — камера: гонки запуска и очистка', () => {
  it('отложенный getUserMedia: запрос в процессе → после резолва камера активна; unmount останавливает трек', async () => {
    const d = deferred<MediaStream>();
    const getUserMedia = vi.fn(() => d.promise);
    stubMediaDevices(getUserMedia);
    const { unmount } = render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-camera'));

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('bp-status').textContent).toContain('Запрос доступа к камере');
    expect(screen.getByTestId('bp-camera').getAttribute('aria-pressed')).toBe('false');

    const { stream, track } = makeFakeStream();
    await act(async () => {
      d.resolve(stream);
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-camera').getAttribute('aria-pressed')).toBe('true');
      },
      { timeout: 5000 },
    );
    expect(screen.getByTestId('bp-status').textContent).toContain('Камера включена');
    expect(screen.getByTestId('bp-capture')).toBeTruthy();
    expect(track.stop).not.toHaveBeenCalled();

    unmount();
    expect(track.stop).toHaveBeenCalledTimes(1);
  });

  it('двойной клик «Камера» во время pending: поток первого запроса остановлен, активен второй', async () => {
    const first = deferred<MediaStream>();
    const second = deferred<MediaStream>();
    const getUserMedia = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    stubMediaDevices(getUserMedia);
    render(<BiomechanicsPosesPanel />);
    const camBtn = screen.getByTestId('bp-camera');
    fireEvent.click(camBtn);
    fireEvent.click(camBtn);
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(camBtn.getAttribute('aria-pressed')).toBe('false');

    const s1 = makeFakeStream();
    const s2 = makeFakeStream();
    await act(async () => {
      first.resolve(s1.stream);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(s1.track.stop).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('bp-camera').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('bp-status').textContent).toContain('Запрос доступа к камере');

    await act(async () => {
      second.resolve(s2.stream);
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-camera').getAttribute('aria-pressed')).toBe('true');
      },
      { timeout: 5000 },
    );
    expect(s2.track.stop).not.toHaveBeenCalled();
    expect(screen.getByTestId('bp-status').textContent).toContain('Камера включена');
  });

  it('двойной клик: второй запрос резолвится первым → активен второй, поздний первый остановлен и не перетирает его', async () => {
    const first = deferred<MediaStream>();
    const second = deferred<MediaStream>();
    const getUserMedia = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    stubMediaDevices(getUserMedia);
    render(<BiomechanicsPosesPanel />);
    const camBtn = screen.getByTestId('bp-camera');
    fireEvent.click(camBtn);
    fireEvent.click(camBtn);

    const s1 = makeFakeStream();
    const s2 = makeFakeStream();
    await act(async () => {
      second.resolve(s2.stream);
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-camera').getAttribute('aria-pressed')).toBe('true');
      },
      { timeout: 5000 },
    );
    expect(s2.track.stop).not.toHaveBeenCalled();

    await act(async () => {
      first.resolve(s1.stream);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(s1.track.stop).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('bp-camera').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('bp-status').textContent).toContain('Камера включена');
    expect(s2.track.stop).not.toHaveBeenCalled();
  });

  it('unmount до резолва getUserMedia → полученный поток остановлен, без исключений', async () => {
    const d = deferred<MediaStream>();
    stubMediaDevices(vi.fn(() => d.promise));
    const { unmount } = render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-camera'));
    unmount();

    const { stream, track } = makeFakeStream();
    await act(async () => {
      d.resolve(stream);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(track.stop).toHaveBeenCalledTimes(1);
  });

  it('выбор фото во время pending-камеры инвалидирует запуск: поток остановлен, камера не включается', async () => {
    const d = deferred<MediaStream>();
    stubMediaDevices(vi.fn(() => d.promise));
    const { container } = render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-camera'));
    uploadFile(container, 'front-during-camera.jpg');

    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );

    const { stream, track } = makeFakeStream();
    await act(async () => {
      d.resolve(stream);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('bp-camera').getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('bp-capture')).toBeNull();
    expect(screen.getByTestId('bp-status').textContent).toContain('Поза распознана');
    expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
  });

  it('демо-кадр во время pending-камеры инвалидирует запуск: поток остановлен, камера не включается', async () => {
    const d = deferred<MediaStream>();
    stubMediaDevices(vi.fn(() => d.promise));
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-camera'));
    fireEvent.click(screen.getByTestId('bp-demo'));

    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );

    const { stream, track } = makeFakeStream();
    await act(async () => {
      d.resolve(stream);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('bp-camera').getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('bp-capture')).toBeNull();
    expect(screen.getByTestId('bp-status').textContent).toContain('Поза распознана');
  });

  it('active=false во время pending-камеры инвалидирует запуск и останавливает поток', async () => {
    const d = deferred<MediaStream>();
    stubMediaDevices(vi.fn(() => d.promise));
    const { rerender } = render(<BiomechanicsPosesPanel active />);
    fireEvent.click(screen.getByTestId('bp-camera'));
    rerender(<BiomechanicsPosesPanel active={false} />);
    expect(screen.getByTestId('bp-status').textContent).toContain('Камера остановлена: секция скрыта');

    const { stream, track } = makeFakeStream();
    await act(async () => {
      d.resolve(stream);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('bp-camera').getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('bp-capture')).toBeNull();
  });

  it('«Остановить камеру» останавливает трек и отменяет rAF', async () => {
    const { stream, track } = makeFakeStream();
    stubMediaDevices(vi.fn().mockResolvedValue(stream));
    render(<BiomechanicsPosesPanel />);
    const camBtn = screen.getByTestId('bp-camera');
    fireEvent.click(camBtn);
    await waitFor(
      () => {
        expect(camBtn.getAttribute('aria-pressed')).toBe('true');
      },
      { timeout: 5000 },
    );
    expect(requestAnimationFrame).toHaveBeenCalled();

    fireEvent.click(camBtn);
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(cancelAnimationFrame).toHaveBeenCalledWith(1);
    expect(camBtn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('bp-status').textContent).toContain('Камера выключена');
  });

  it('live-кадр: «Снять кадр» передаёт videoWidth×videoHeight (1280×778) → 90.0° и good, трек остановлен', async () => {
    const { stream, track } = makeFakeStream();
    stubMediaDevices(vi.fn().mockResolvedValue(stream));
    const { container } = render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-camera'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-camera').getAttribute('aria-pressed')).toBe('true');
      },
      { timeout: 5000 },
    );

    const video = container.querySelector('video') as HTMLVideoElement;
    expect(video).toBeTruthy();
    Object.defineProperty(video, 'videoWidth', { value: 1280, configurable: true });
    Object.defineProperty(video, 'videoHeight', { value: 778, configurable: true });
    Object.defineProperty(video, 'readyState', { value: 4, configurable: true });

    fireEvent.click(screen.getByTestId('bp-capture'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );
    expect(screen.getByTestId('bp-angle-row-elbow').textContent).toContain('90.0°');
    expect(screen.getByTestId('bp-angle-row-elbow').textContent).toContain('95.0°');
    expect(screen.getByTestId('bp-status').textContent).toContain('Поза распознана');
    expect(track.stop).toHaveBeenCalled();
    expect(screen.getByTestId('bp-camera').getAttribute('aria-pressed')).toBe('false');
  });
});

describe('BiomechanicsPosesPanel — классические позы и позы-измерения', () => {
  it('рендерит кнопки всех поз из POSE_IDS; measure-поза показывает пояснение без вердикта, колени/ТБС и не показывает критерии', () => {
    const { container } = render(<BiomechanicsPosesPanel />);

    expect(container.querySelectorAll('button[data-testid^="bp-pose-"]').length).toBe(POSE_IDS.length);
    expect(POSE_IDS.length).toBe(9);
    for (const id of POSE_IDS) {
      const btn = screen.getByTestId(`bp-pose-${id}`);
      expect(btn.getAttribute('aria-pressed')).toBe(id === 'double_biceps_front' ? 'true' : 'false');
      expect(btn.textContent).toContain(POSE_DEFINITIONS[id].labelRu);
    }
    expect(screen.getByTestId('bp-pose-double_biceps_back').textContent).toContain('Двойной бицепс сзади');
    expect(screen.getByTestId('bp-pose-side_chest').textContent).toContain('Боковая грудь');
    expect(screen.getByTestId('bp-pose-most_muscular').textContent).toContain('Самая мускулистая');
    expect((screen.getByTestId('bp-export-json') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('bp-export-csv') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByTestId('bp-pose-lat_spread_back'));
    expect(screen.getByTestId('bp-pose-lat_spread_back').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('bp-pose-double_biceps_front').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('bp-pose-note').textContent).toContain(
      'Ориентиры не калиброваны; только измерения, без оценки',
    );
    expect(screen.getByTestId('bp-angle-row-knee')).toBeTruthy();
    expect(screen.getByTestId('bp-angle-row-hip')).toBeTruthy();
    expect(screen.queryByTestId('bp-measure-note')).toBeNull();
    expect(screen.queryByTestId('bp-criteria')).toBeNull();

    fireEvent.click(screen.getByTestId('bp-pose-side_chest'));
    expect(screen.getByTestId('bp-pose-side_chest').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('bp-pose-note').textContent).toContain(
      'Ориентиры не калиброваны; только измерения, без оценки',
    );
  });

  it('«Двойной бицепс сзади» после распознавания: критерии как у reference с пометкой о переносе порогов', async () => {
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );

    fireEvent.click(screen.getByTestId('bp-pose-double_biceps_back'));
    expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
    const plate = screen.getByTestId('bp-verdict').textContent ?? '';
    expect(plate).toContain('двойного бицепса сзади');
    expect(plate).toContain('не судейская оценка');
    expect(screen.getByTestId('bp-pose-note').textContent).toContain(
      'перенесены с переднего ракурса прототипа на задний',
    );

    const criteriaCard = screen.getByTestId('bp-criteria');
    expect(criteriaCard.textContent).toContain('Пороги перенесены с переднего ракурса прототипа');
    expect(criteriaCard.querySelectorAll('[data-testid^="bp-criterion-"]').length).toBe(6);
    const elbow = screen.getByTestId('bp-criterion-elbow_left').textContent ?? '';
    expect(elbow).toContain('90.0°');
    expect(elbow).toContain('60–110°');
    expect(elbow).toContain('перенесён с переднего ракурса на задний');
    expect(elbow).toContain('не судейская оценка');
    expect(screen.getByTestId('bp-criterion-symmetry_elbow').textContent).toContain('5.0°');

    expect(screen.queryByTestId('bp-angle-row-knee')).toBeNull();
    expect(screen.queryByTestId('bp-free-note')).toBeNull();
    expect(screen.queryByTestId('bp-measure-note')).toBeNull();
    expect(detectMock).toHaveBeenCalledTimes(1);
  });

  it('переключение на measure-позу после распознавания: neutral, пояснение «без вердикта», колени/ТБС, без критериев', async () => {
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );

    fireEvent.click(screen.getByTestId('bp-pose-side_chest'));
    expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('neutral');
    const plate = screen.getByTestId('bp-verdict').textContent ?? '';
    expect(plate).toContain('Измерения позы (без вердикта)');
    expect(plate).toContain('Ориентиры не калиброваны; только измерения, без оценки');
    expect(plate).not.toContain('Хорошо');
    expect(plate).not.toContain('Проверьте углы');

    const measureNote = screen.getByTestId('bp-measure-note').textContent ?? '';
    expect(measureNote).toContain('«Боковая грудь»: измерения без вердикта');
    expect(measureNote).toContain('Ориентиры не калиброваны; только измерения, без оценки');
    expect(screen.queryByTestId('bp-free-note')).toBeNull();
    expect(screen.queryByTestId('bp-criteria')).toBeNull();
    expect(screen.queryByTestId('bp-criterion-elbow_left')).toBeNull();
    expect(screen.queryByTestId('bp-criterion-free_elbow_left')).toBeNull();

    expect(screen.getByTestId('bp-angle-row-elbow').textContent).toContain('90.0°');
    expect(screen.getByTestId('bp-angle-row-knee').textContent).toContain('180.0°');
    expect(screen.getByTestId('bp-angle-row-hip')).toBeTruthy();
    expect(screen.getByTestId('bp-angle-label-leftElbow').textContent).toBe('Локоть Л 90.0°');
    expect(screen.getByTestId('bp-angle-label-leftElbow').className).toContain('bp-angle-chip--info');
    expect(detectMock).toHaveBeenCalledTimes(1);

    for (const id of ['triceps_side', 'lat_spread_front', 'lat_spread_back', 'abs_thigh', 'most_muscular'] as const) {
      fireEvent.click(screen.getByTestId(`bp-pose-${id}`));
      expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('neutral');
      expect(screen.getByTestId('bp-measure-note').textContent).toContain(POSE_DEFINITIONS[id].labelRu);
      expect(screen.queryByTestId('bp-criteria')).toBeNull();
    }
    expect(detectMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('bp-pose-double_biceps_front'));
    expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
    expect(screen.getByTestId('bp-criteria')).toBeTruthy();
    expect(screen.queryByTestId('bp-measure-note')).toBeNull();
  });

  it('measure-поза с асимметрией 40°: neutral, предупреждение-эвристика, без критериев', async () => {
    detectMock.mockResolvedValue({ landmarks: [makeLandmarks({ leftElbowDeg: 60, rightElbowDeg: 100 })] });
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );

    fireEvent.click(screen.getByTestId('bp-pose-abs_thigh'));
    expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('neutral');
    const warnings = screen.getByTestId('bp-warnings').textContent ?? '';
    expect(warnings).toMatch(/15°/);
    expect(warnings).toMatch(/эвристика/);
    expect(warnings).toMatch(/вердикт не выносится/);
    expect(screen.getByTestId('bp-measure-note')).toBeTruthy();
    expect(screen.queryByTestId('bp-criteria')).toBeNull();
  });
});

describe('BiomechanicsPosesPanel — подсказки ракурса по выбранной позе', () => {
  it('пустая сцена и «Как снять кадр» честно меняют ракурс: сзади/сбоку/спереди/произвольный', () => {
    render(<BiomechanicsPosesPanel />);
    const stageSub = () => screen.getByTestId('bp-stage-empty').textContent ?? '';
    const howto = () => screen.getByTestId('bp-howto').textContent ?? '';

    expect(stageSub()).toContain('спереди (или произвольный ракурс, где видны точки)');
    expect(howto()).toContain('спереди (или произвольный ракурс, где видны точки)');

    fireEvent.click(screen.getByTestId('bp-pose-double_biceps_back'));
    expect(stageSub()).toContain('сзади');
    expect(stageSub()).not.toMatch(/спереди/);
    expect(howto()).toContain('сзади');
    expect(howto()).not.toMatch(/спереди/);

    fireEvent.click(screen.getByTestId('bp-pose-side_chest'));
    expect(stageSub()).toContain('сбоку');
    expect(stageSub()).not.toMatch(/спереди/);
    expect(howto()).toContain('сбоку');
    expect(howto()).not.toMatch(/спереди/);

    fireEvent.click(screen.getByTestId('bp-pose-lat_spread_back'));
    expect(stageSub()).toContain('сзади');
    expect(stageSub()).not.toMatch(/спереди/);
    expect(howto()).toContain('сзади');
    expect(howto()).not.toMatch(/спереди/);

    fireEvent.click(screen.getByTestId('bp-pose-lat_spread_front'));
    expect(stageSub()).toContain('спереди');
    expect(howto()).toContain('спереди');

    fireEvent.click(screen.getByTestId('bp-pose-free'));
    expect(stageSub()).toContain('произвольный ракурс');
    expect(stageSub()).not.toMatch(/спереди/);
    expect(howto()).toContain('произвольный ракурс');
    expect(howto()).not.toMatch(/спереди/);
  });

  it.each([
    ['double_biceps_back', /сзади/, /спереди/],
    ['lat_spread_back', /сзади/, /спереди/],
    ['side_chest', /сбоку/, /спереди/],
    ['triceps_side', /сбоку/, /спереди/],
    ['lat_spread_front', /спереди/, null],
    ['abs_thigh', /спереди \(или произвольный ракурс, где видны точки\)/, null],
    ['most_muscular', /спереди \(или произвольный ракурс, где видны точки\)/, null],
    ['free', /произвольный ракурс/, /спереди/],
  ] as const)(
    'no_person для %s: статус, плашка и подсказки называют верный ракурс',
    async (id, expected, forbidden) => {
      detectMock.mockResolvedValue({ landmarks: [] });
      const { unmount } = render(<BiomechanicsPosesPanel />);
      fireEvent.click(screen.getByTestId(`bp-pose-${id}`));
      fireEvent.click(screen.getByTestId('bp-demo'));
      await waitFor(
        () => {
          expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('no_person');
        },
        { timeout: 5000 },
      );
      const status = screen.getByTestId('bp-status').textContent ?? '';
      const plate = screen.getByTestId('bp-verdict').textContent ?? '';
      const tips = screen.getByTestId('bp-tips').textContent ?? '';
      for (const text of [status, plate, tips]) {
        expect(text).toMatch(expected);
        if (forbidden) expect(text).not.toMatch(forbidden);
      }
      unmount();
    },
  );

  it('ошибка распознавания называет ракурс выбранной позы, а не всегда «спереди»', async () => {
    detectMock.mockRejectedValue(new Error('detector failed'));
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-pose-side_chest'));
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-status').textContent).toContain('Не удалось распознать позу');
      },
      { timeout: 5000 },
    );
    expect(screen.getByTestId('bp-status').textContent).toContain('сбоку');
    expect(screen.getByTestId('bp-status').textContent).not.toMatch(/спереди/);
  });
});

describe('BiomechanicsPosesPanel — экспорт результата JSON/CSV', () => {
  function setupAnchorSpy() {
    const clicks: Array<{ download: string; href: string }> = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push({ download: this.getAttribute('download') ?? '', href: this.getAttribute('href') ?? '' });
    });
    return clicks;
  }

  async function readBlobText(blob: Blob): Promise<string> {
    if (typeof blob.text === 'function') return blob.text();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
  }

  async function readBlobBytes(blob: Blob): Promise<Uint8Array> {
    if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer());
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    });
  }

  it('«Экспорт JSON»: доступен после результата, создаёт biomech-pose-result.json с полями и освобождает URL', async () => {
    const clicks = setupAnchorSpy();
    render(<BiomechanicsPosesPanel />);
    const jsonBtn = screen.getByTestId('bp-export-json') as HTMLButtonElement;
    expect(jsonBtn.disabled).toBe(true);

    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );
    expect(jsonBtn.disabled).toBe(false);

    fireEvent.click(jsonBtn);
    expect(saveTextFileApkMock).not.toHaveBeenCalled();
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    const blob = createUrlSpy.mock.calls[0][0] as Blob;
    expect(blob.type).toContain('application/json');
    expect(clicks).toEqual([{ download: 'biomech-pose-result.json', href: 'blob:pose-1' }]);
    // web-ветка: revoke отложен (не синхронно до возврата), временная ссылка уже удалена.
    expect(revokeUrlSpy).not.toHaveBeenCalled();
    expect(document.querySelectorAll('a[download]').length).toBe(0);
    expect(screen.getByTestId('bp-status').textContent).toContain('biomech-pose-result.json');
    expect(screen.getByTestId('bp-status').textContent).toContain('Скачивание');
    await waitFor(() => expect(revokeUrlSpy).toHaveBeenCalledWith('blob:pose-1'));

    const raw = await readBlobText(blob);
    expect(raw).toContain('\n  "poseId": "double_biceps_front"');
    const payload = JSON.parse(raw);
    expect(payload.poseId).toBe('double_biceps_front');
    expect(payload.poseLabelRu).toBe('Двойной бицепс спереди');
    expect(payload.personFound).toBe(true);
    expect(payload.visibilityOk).toBe(true);
    expect(payload.verdict).toBe('good');
    expect(payload.headlineRu).toBe('Хорошо');
    expect(payload.summaryRu).toContain('Ориентиры двойного бицепса спереди выполнены');
    expect(payload.angles.leftElbow).toBeCloseTo(90, 1);
    expect(payload.angles.rightElbow).toBeCloseTo(95, 1);
    expect(payload.angles.leftKnee).toBeNull();
    expect(payload.symmetry.elbowDelta).toBeCloseTo(5, 1);
    expect(payload.criteria.length).toBe(6);
    expect(payload.criteria[0].id).toBe('elbow_left');
    expect(payload.criteria[0].severity).toBe('ok');
    expect(payload.warningsRu).toEqual([]);
    expect(payload.tipsRu.length).toBeGreaterThan(0);
    expect(payload.sourceNoteRu).toContain('референсного прототипа');
    expect(payload.sourceNoteRu).toContain('не судейская оценка');
    expect(payload.sourceNoteRu).not.toMatch(/BODYBUILDING-POSES-DETECTION|guilhermegobbo|github/i);
    expect(payload.disclaimerRu).toContain('не судейская оценка');
    expect(payload.disclaimerRu).toContain('не медицинская диагностика');
  });

  it('«Экспорт CSV» для measure-позы: BOM, кириллица, экранирование, neutral без критериев, колени/ТБС', async () => {
    const clicks = setupAnchorSpy();
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );
    fireEvent.click(screen.getByTestId('bp-pose-side_chest'));
    fireEvent.click(screen.getByTestId('bp-export-csv'));

    expect(saveTextFileApkMock).not.toHaveBeenCalled();
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    const blob = createUrlSpy.mock.calls[0][0] as Blob;
    expect(blob.type).toContain('text/csv');
    expect(clicks).toEqual([{ download: 'biomech-pose-result.csv', href: 'blob:pose-1' }]);
    expect(revokeUrlSpy).not.toHaveBeenCalled();
    expect(document.querySelectorAll('a[download]').length).toBe(0);
    await waitFor(() => expect(revokeUrlSpy).toHaveBeenCalledWith('blob:pose-1'));

    // BOM проверяем на уровне байтов: Blob.text() декодирует UTF-8 и снимает BOM.
    const bytes = await readBlobBytes(blob);
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const text = (await readBlobText(blob)).replace(/^\uFEFF/, '');
    expect(text).toContain('раздел,параметр,значение');
    expect(text).toContain('поза,poseId,side_chest');
    expect(text).toContain('поза,labelRu,Боковая грудь');
    expect(text).toContain('результат,verdict,neutral');
    expect(text).toContain('угол,leftElbow,90');
    expect(text).toContain('угол,leftKnee,180');
    expect(text).toContain('угол,leftHip,');
    expect(text).toContain('симметрия,elbowDelta,5');
    expect(text).not.toContain('критерий,');
    const lines = text.split('\r\n');
    const summaryLine = lines.find((l) => l.startsWith('результат,summaryRu,'));
    expect(summaryLine).toBeTruthy();
    expect(summaryLine!.startsWith('результат,summaryRu,"')).toBe(true);
    expect(summaryLine!.endsWith('"')).toBe(true);
    expect(text).toContain('источник,sourceNoteRu,');
    expect(text).toContain('дисклеймер,disclaimerRu,');
  });

  it('URL.createObjectURL недоступен → честное сообщение статуса, без падения и без временных ссылок', async () => {
    const clicks = setupAnchorSpy();
    createUrlSpy.mockImplementation(() => {
      throw new Error('createObjectURL unavailable');
    });
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );

    expect(() => fireEvent.click(screen.getByTestId('bp-export-json'))).not.toThrow();
    expect(screen.getByTestId('bp-status').textContent).toContain(
      'Не удалось сформировать файл biomech-pose-result.json',
    );
    expect(clicks.length).toBe(0);
    expect(revokeUrlSpy).not.toHaveBeenCalled();
    expect(document.querySelectorAll('a[download]').length).toBe(0);
    expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
  });

  it('native (APK): «Экспорт JSON» вызывает saveTextFileApk с именем/MIME/JSON без BOM и без web-скачивания', async () => {
    nativeFlag.native = true;
    saveTextFileApkMock.mockResolvedValue('saved');
    const clicks = setupAnchorSpy();
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );

    fireEvent.click(screen.getByTestId('bp-export-json'));
    await waitFor(() => expect(saveTextFileApkMock).toHaveBeenCalledTimes(1));
    const [filename, content, mime] = saveTextFileApkMock.mock.calls[0] as [string, string, string];
    expect(filename).toBe('biomech-pose-result.json');
    expect(mime).toBe('application/json;charset=utf-8');
    expect(content.charCodeAt(0)).not.toBe(0xfeff);
    expect(content).toContain('Двойной бицепс спереди');
    const payload = JSON.parse(content);
    expect(payload.poseId).toBe('double_biceps_front');
    expect(payload.verdict).toBe('good');
    expect(payload.summaryRu).toContain('Ориентиры двойного бицепса спереди выполнены');

    await waitFor(() => {
      const status = screen.getByTestId('bp-status').textContent ?? '';
      expect(status).toContain('biomech-pose-result.json');
      expect(status).toContain('передан/сохранён (APK)');
    });
    expect(createUrlSpy).not.toHaveBeenCalled();
    expect(clicks.length).toBe(0);
    expect(revokeUrlSpy).not.toHaveBeenCalled();
    expect(document.querySelectorAll('a[download]').length).toBe(0);
  });

  it('native (APK): «Экспорт CSV» передаёт имя/MIME/CSV с BOM, кириллицей и CRLF', async () => {
    nativeFlag.native = true;
    saveTextFileApkMock.mockResolvedValue('saved');
    const clicks = setupAnchorSpy();
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );
    fireEvent.click(screen.getByTestId('bp-pose-side_chest'));
    fireEvent.click(screen.getByTestId('bp-export-csv'));

    await waitFor(() => expect(saveTextFileApkMock).toHaveBeenCalledTimes(1));
    const [filename, content, mime] = saveTextFileApkMock.mock.calls[0] as [string, string, string];
    expect(filename).toBe('biomech-pose-result.csv');
    expect(mime).toBe('text/csv;charset=utf-8');
    expect(content.charCodeAt(0)).toBe(0xfeff);
    expect(content.slice(1)).toContain('поза,poseId,side_chest');
    expect(content).toContain('Боковая грудь');
    expect(content).toContain('\r\n');
    await waitFor(() => {
      const status = screen.getByTestId('bp-status').textContent ?? '';
      expect(status).toContain('biomech-pose-result.csv');
      expect(status).toContain('передан/сохранён (APK)');
    });
    expect(createUrlSpy).not.toHaveBeenCalled();
    expect(clicks.length).toBe(0);
    expect(revokeUrlSpy).not.toHaveBeenCalled();
  });

  it('native (APK): отказ/ошибка saveTextFileApk → честный статус ошибки, без web-скачивания и падения', async () => {
    nativeFlag.native = true;
    saveTextFileApkMock.mockResolvedValueOnce('failed').mockRejectedValueOnce(new Error('bridge down'));
    const clicks = setupAnchorSpy();
    render(<BiomechanicsPosesPanel />);
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );

    fireEvent.click(screen.getByTestId('bp-export-json'));
    await waitFor(() => {
      const status = screen.getByTestId('bp-status').textContent ?? '';
      expect(status).toContain('Не удалось сохранить файл biomech-pose-result.json');
      expect(status).toContain('APK');
    });

    fireEvent.click(screen.getByTestId('bp-export-csv'));
    await waitFor(() => {
      expect(saveTextFileApkMock).toHaveBeenCalledTimes(2);
      const status = screen.getByTestId('bp-status').textContent ?? '';
      expect(status).toContain('Не удалось сохранить файл biomech-pose-result.csv');
      expect(status).toContain('APK');
    });
    expect(createUrlSpy).not.toHaveBeenCalled();
    expect(clicks.length).toBe(0);
    expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
  });

  it('EN «Экспорт JSON» (web): locale=en, EN-ключи/значения без кириллицы, старые RU-ключи отсутствуют', async () => {
    const clicks = setupAnchorSpy();
    render(<BiomechanicsPosesPanel />);
    act(() => setLocale('en'));
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );

    fireEvent.click(screen.getByTestId('bp-export-json'));
    expect(saveTextFileApkMock).not.toHaveBeenCalled();
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    const blob = createUrlSpy.mock.calls[0][0] as Blob;
    expect(blob.type).toContain('application/json');
    expect(clicks).toEqual([{ download: 'biomech-pose-result.json', href: 'blob:pose-1' }]);
    expect(screen.getByTestId('bp-status').textContent).toContain(
      'Download of biomech-pose-result.json started locally',
    );
    await waitFor(() => expect(revokeUrlSpy).toHaveBeenCalledWith('blob:pose-1'));

    const raw = await readBlobText(blob);
    expect(raw).not.toMatch(/[А-Яа-яЁё]/);
    const payload = JSON.parse(raw);
    expect(Object.keys(payload)).toEqual([
      'locale',
      'poseId',
      'poseLabel',
      'personFound',
      'visibilityOk',
      'verdict',
      'headline',
      'summary',
      'angles',
      'symmetry',
      'criteria',
      'warnings',
      'tips',
      'sourceNote',
      'disclaimer',
      'disclaimerSub',
    ]);
    expect(payload.locale).toBe('en');
    expect(payload.poseId).toBe('double_biceps_front');
    expect(payload.poseLabel).toBe('Front double biceps');
    expect(payload.personFound).toBe(true);
    expect(payload.visibilityOk).toBe(true);
    expect(payload.verdict).toBe('good');
    expect(payload.headline).toBe('Good');
    expect(payload.summary).toBe(
      'Front double biceps references met: elbows 90.0° and 95.0° (60–110°), shoulders 155.0° and 160.0° (≥140°), L/R difference ≤15° (app screening heuristic).',
    );
    expect(payload.angles.leftElbow).toBeCloseTo(90, 1);
    expect(payload.angles.rightElbow).toBeCloseTo(95, 1);
    expect(payload.angles.leftKnee).toBeNull();
    expect(payload.symmetry.elbowDelta).toBeCloseTo(5, 1);
    expect(payload.criteria.length).toBe(6);
    const elbow = payload.criteria[0];
    expect(Object.keys(elbow)).toEqual(['id', 'label', 'valueDeg', 'required', 'severity', 'passed', 'note']);
    expect(elbow.id).toBe('elbow_left');
    expect(elbow.label).toBe('Left elbow angle (shoulder–elbow–wrist)');
    expect(elbow.valueDeg).toBeCloseTo(90, 1);
    expect(elbow.required).toBe('60–110° (prototype reference)');
    expect(elbow.severity).toBe('ok');
    expect(elbow.passed).toBe(true);
    expect(elbow.note).toBe('Left elbow angle is within the 60–110° reference.');
    expect(payload.criteria[4].id).toBe('symmetry_elbow');
    expect(payload.criteria[4].note).toBe('Elbow L/R difference 5.0° is within the ≤15° screening heuristic.');
    expect(payload.warnings).toEqual([]);
    expect(payload.tips).toEqual([
      'References met — compare the frame with the reference and check symmetry in the next photo.',
    ]);
    expect(payload.sourceNote).toContain('Front double biceps references are taken from the reference prototype');
    expect(payload.sourceNote).not.toMatch(/[А-Яа-яЁё]/);
    expect(payload.disclaimer).toBe('Screening pose assessment, not a judging score and not medical diagnosis/advice.');
    expect(payload.disclaimerSub).toContain('The photo is processed locally on the device');
    for (const oldKey of [
      'poseLabelRu',
      'headlineRu',
      'summaryRu',
      'warningsRu',
      'tipsRu',
      'sourceNoteRu',
      'disclaimerRu',
      'disclaimerSubRu',
    ]) {
      expect(oldKey in payload, `старый RU-ключ ${oldKey}`).toBe(false);
    }
  });

  it('EN «Экспорт JSON» (native, free поза): EN-поля без BOM и кириллицы', async () => {
    nativeFlag.native = true;
    saveTextFileApkMock.mockResolvedValue('saved');
    render(<BiomechanicsPosesPanel />);
    act(() => setLocale('en'));
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );
    fireEvent.click(screen.getByTestId('bp-pose-free'));
    expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('neutral');
    fireEvent.click(screen.getByTestId('bp-export-json'));
    await waitFor(() => expect(saveTextFileApkMock).toHaveBeenCalledTimes(1));
    const [filename, content, mime] = saveTextFileApkMock.mock.calls[0] as [string, string, string];
    expect(filename).toBe('biomech-pose-result.json');
    expect(mime).toBe('application/json;charset=utf-8');
    expect(content.charCodeAt(0)).not.toBe(0xfeff);
    expect(content).not.toMatch(/[А-Яа-яЁё]/);
    const payload = JSON.parse(content);
    expect(payload.locale).toBe('en');
    expect(payload.poseId).toBe('free');
    expect(payload.poseLabel).toBe('Free pose');
    expect(payload.verdict).toBe('neutral');
    expect(payload.headline).toBe('Measurements without a verdict');
    expect(payload.summary).toBe(
      'Free pose: measurements without a verdict. Angles calculated: 8 of 8 (elbows, shoulders, knees, hips); the L/R difference is shown in the table. Choose the “Front double biceps” pose to check against the references.',
    );
    expect(payload.criteria.length).toBe(12);
    expect(payload.criteria[0].id).toBe('free_elbow_left');
    expect(payload.criteria[0].label).toBe('Left elbow angle (shoulder–elbow–wrist)');
    expect(payload.criteria[0].required).toBe('No reference: free pose');
    expect(payload.criteria[0].note).toBe(
      'Measurement without scoring: choose the “Front double biceps” pose to check against the references.',
    );
    const freeSym = payload.criteria.find((c: { id: string }) => c.id === 'free_symmetry_elbow');
    expect(freeSym.required).toBe('No threshold: free pose');
    expect(freeSym.note).toBe(
      'The L/R difference is measured; in the free pose neither verdict nor threshold applies.',
    );
    expect(payload.warnings).toEqual([]);
    expect(payload.tips).toEqual([
      'Choose “Front double biceps” to check against the prototype references.',
      'The free pose shows measurements only — no “good/fix” verdict is made.',
      'Capture a full-body shot, any angle, in even lighting so that all key points are visible.',
    ]);
    expect(payload.sourceNote).not.toMatch(/[А-Яа-яЁё]/);
    await waitFor(() => {
      const status = screen.getByTestId('bp-status').textContent ?? '';
      expect(status).toContain('biomech-pose-result.json');
      expect(status).toContain('transferred/saved (APK)');
    });
  });

  it('EN «Экспорт CSV» (native, measure поза): BOM/CRLF, английские разделы и подписи, без кириллицы', async () => {
    nativeFlag.native = true;
    saveTextFileApkMock.mockResolvedValue('saved');
    render(<BiomechanicsPosesPanel />);
    act(() => setLocale('en'));
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );
    fireEvent.click(screen.getByTestId('bp-pose-side_chest'));
    fireEvent.click(screen.getByTestId('bp-export-csv'));
    await waitFor(() => expect(saveTextFileApkMock).toHaveBeenCalledTimes(1));
    const [filename, content, mime] = saveTextFileApkMock.mock.calls[0] as [string, string, string];
    expect(filename).toBe('biomech-pose-result.csv');
    expect(mime).toBe('text/csv;charset=utf-8');
    expect(content.charCodeAt(0)).toBe(0xfeff);
    expect(content).not.toMatch(/[А-Яа-яЁё]/);
    const text = content.slice(1);
    expect(text.startsWith('section,parameter,value\r\n')).toBe(true);
    expect(text.endsWith('\r\n')).toBe(true);
    expect(text).toContain('\r\npose,poseId,side_chest\r\n');
    expect(text).toContain('\r\npose,label,Side chest\r\n');
    expect(text).toContain('\r\nresult,verdict,neutral\r\n');
    expect(text).toContain('\r\nresult,headline,Pose measurements (no verdict)\r\n');
    expect(text).toContain(
      '\r\nresult,summary,"Pose “Side chest”. References are not calibrated; measurements only, no scoring.',
    );
    expect(text).toContain('\r\nangle,leftElbow,90\r\n');
    expect(text).toContain('\r\nangle,leftKnee,180\r\n');
    expect(text).toContain('\r\nangle,leftHip,');
    expect(text).toContain('\r\nsymmetry,elbowDelta,5\r\n');
    expect(text).not.toContain('\r\ncriterion,');
    expect(text).toContain(
      '\r\ntip,1,"Pose “Side chest”: references are not calibrated — measurements only are shown, without a “good/fix” verdict."\r\n',
    );
    expect(text).toContain(
      '\r\ntip,2,"Capture a full-body frame, from the side, in even lighting so that all key points are visible."\r\n',
    );
    expect(text).toContain(
      '\r\nsource,sourceNote,"Front double biceps references are taken from the reference prototype',
    );
    expect(text).toContain(
      '\r\ndisclaimer,disclaimer,"Screening pose assessment, not a judging score and not medical diagnosis/advice."\r\n',
    );
    expect(text).toContain(
      '\r\ndisclaimer,disclaimerSub,"If you feel pain or have an injury, stop and consult a doctor.',
    );
    for (const ruSection of [
      'раздел,',
      'поза,',
      'результат,',
      'угол,',
      'симметрия,',
      'критерий,',
      'предупреждение,',
      'подсказка,',
      'источник,',
      'дисклеймер,',
    ]) {
      expect(content).not.toContain(ruSection);
    }
    await waitFor(() => {
      const status = screen.getByTestId('bp-status').textContent ?? '';
      expect(status).toContain('biomech-pose-result.csv');
      expect(status).toContain('transferred/saved (APK)');
    });
  });

  it('EN «Экспорт CSV» (web, double biceps с асимметрией): criterion/warning-строки EN, BOM/CRLF', async () => {
    const clicks = setupAnchorSpy();
    detectMock.mockResolvedValue({ landmarks: [makeLandmarks({ leftElbowDeg: 75, rightElbowDeg: 100 })] });
    render(<BiomechanicsPosesPanel />);
    act(() => setLocale('en'));
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );
    expect(screen.getByTestId('bp-verdict').textContent).toContain('Good · check symmetry');
    fireEvent.click(screen.getByTestId('bp-export-csv'));
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    const blob = createUrlSpy.mock.calls[0][0] as Blob;
    expect(clicks).toEqual([{ download: 'biomech-pose-result.csv', href: 'blob:pose-1' }]);
    await waitFor(() => expect(revokeUrlSpy).toHaveBeenCalledWith('blob:pose-1'));
    const bytes = await readBlobBytes(blob);
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const content = (await readBlobText(blob)).replace(/^\uFEFF/, '');
    expect(content).not.toMatch(/[А-Яа-яЁё]/);
    expect(content).toContain('\r\nresult,headline,Good · check symmetry\r\n');
    expect(content).toContain(
      '\r\ncriterion,elbow_left,Left elbow angle (shoulder–elbow–wrist) | 75° | 60–110° (prototype reference) | ok | passed | Left elbow angle is within the 60–110° reference.\r\n',
    );
    expect(content).toContain(
      '\r\ncriterion,symmetry_elbow,"L/R elbow symmetry (difference) | 25° | ≤15° (app screening heuristic) | warn | failed | Elbow L/R difference 25.0° is greater than 15° — check arm position symmetry (app screening heuristic, not a standard)."\r\n',
    );
    expect(content).toContain(
      '\r\nwarning,1,"L/R symmetry exceeds 15° (elbows Δ 25.0°) — app screening heuristic, not a standard."\r\n',
    );
    expect(content).toContain(
      '\r\ntip,1,Level the left and right sides: the difference is greater than 15° (screening heuristic).\r\n',
    );
    expect(content.split('\r\n').filter((line) => line.startsWith('criterion,'))).toHaveLength(6);
    expect(content.split('\r\n').filter((line) => line.startsWith('warning,'))).toHaveLength(1);
  });

  it('возврат RU после EN: экспорт снова даёт прежние RU-ключи и кириллицу, без locale', async () => {
    const clicks = setupAnchorSpy();
    render(<BiomechanicsPosesPanel />);
    act(() => setLocale('en'));
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(
      () => {
        expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good');
      },
      { timeout: 5000 },
    );
    fireEvent.click(screen.getByTestId('bp-export-json'));
    await waitFor(() => expect(revokeUrlSpy).toHaveBeenCalledWith('blob:pose-1'));

    act(() => setLocale('ru'));
    fireEvent.click(screen.getByTestId('bp-export-json'));
    expect(createUrlSpy).toHaveBeenCalledTimes(2);
    const blob = createUrlSpy.mock.calls[1][0] as Blob;
    const raw = await readBlobText(blob);
    expect(raw).toMatch(/[А-Яа-яЁё]/);
    const payload = JSON.parse(raw);
    expect('locale' in payload).toBe(false);
    expect(payload.poseLabelRu).toBe('Двойной бицепс спереди');
    expect(payload.headlineRu).toBe('Хорошо');
    expect(payload.summaryRu).toContain('Ориентиры двойного бицепса спереди выполнены');
    expect(payload.warningsRu).toEqual([]);
    expect(payload.tipsRu).toContain(
      'Ориентиры выполнены — сравните кадр с эталоном и проверьте симметрию на следующем фото.',
    );
    expect(payload.sourceNoteRu).toContain('референсного прототипа');
    expect(payload.disclaimerRu).toContain('не судейская оценка');
    expect(clicks).toEqual([
      { download: 'biomech-pose-result.json', href: 'blob:pose-1' },
      { download: 'biomech-pose-result.json', href: 'blob:pose-2' },
    ]);
    await waitFor(() => expect(revokeUrlSpy).toHaveBeenCalledWith('blob:pose-2'));
  });
});

describe('BiomechanicsPosesPanel — RU/EN слой', () => {
  it('UI-словарь poses.ts: непустые EN без кириллицы, RU байт-в-байт, неизвестная строка → честный RU-fallback', () => {
    const keys = Object.keys(POSES_EN_DICT);
    expect(keys.length).toBeGreaterThanOrEqual(40);
    for (const key of keys) {
      const en = POSES_EN_DICT[key];
      expect(typeof en, `EN для «${key}» — строка`).toBe('string');
      expect(en.trim().length, `пустой EN для «${key}»`).toBeGreaterThan(0);
      expect(en, `EN с крайними пробелами для «${key}»`).toBe(en.trim());
      expect(en, `EN совпадает с RU для «${key}»`).not.toBe(key);
      expect(/[А-Яа-яЁё]/.test(en), `кириллица в EN для «${key}»: ${en}`).toBe(false);
    }
    expect(poseEn('ru', 'Хорошо')).toBe('Хорошо');
    expect(poseEn('en', 'Хорошо')).toBe('Good');
    expect(poseEn('en', 'неизвестная динамическая строка 12.3°')).toBe('неизвестная динамическая строка 12.3°');
    // Только собственные ключи словаря: прототипные имена → строка, не функция.
    expect(poseEn('en', 'constructor')).toBe('constructor');
    expect(poseEn('en', '__proto__')).toBe('__proto__');
    expect(poseEn('en', 'toString')).toBe('toString');
    expect(typeof poseEn('en', 'constructor')).toBe('string');
    // Все 9 названий поз и подсказки ракурса движка покрыты словарём.
    for (const id of POSE_IDS) {
      expect(POSES_EN_DICT[POSE_DEFINITIONS[id].labelRu], `labelRu для ${id}`).toBeTruthy();
      expect(POSES_EN_DICT[POSE_DEFINITIONS[id].viewHintRu], `viewHintRu для ${id}`).toBeTruthy();
    }
  });

  it('живое переключение RU → EN → RU: шапка, вкладки поз, кнопки, статус, дисклеймер и источник переведены без смены data-testid', () => {
    render(<BiomechanicsPosesPanel />);

    // RU по умолчанию — как раньше.
    expect(screen.getByTestId('biomech-poses-panel').textContent).toContain('ПОЗЫ · БОДИБИЛДИНГ');
    expect(screen.getByTestId('bp-pose-double_biceps_front').textContent).toContain('Двойной бицепс спереди');
    expect(screen.getByTestId('bp-status').textContent).toContain('Загрузите фото, демо-кадр или включите камеру');

    act(() => setLocale('en'));

    const root = screen.getByTestId('biomech-poses-panel');
    expect(root.getAttribute('aria-label')).toBe('Bodybuilding pose analysis');
    expect(root.textContent).toContain('POSES · BODYBUILDING');
    expect(root.textContent).toContain('Pose analysis');
    expect(root.textContent).toContain('MediaPipe Pose 33 points');
    expect(root.textContent).toContain('offline');
    expect(root.textContent).toContain('on-device');

    // Вкладки поз: EN-названия 9 поз и пометки вида «references / measurements · no verdict / no verdict».
    const defTab = screen.getByTestId('bp-pose-double_biceps_front');
    expect(defTab.textContent).toContain('Front double biceps');
    expect(defTab.textContent).toContain('references');
    expect(screen.getByTestId('bp-pose-free').textContent).toContain('Free pose');
    expect(screen.getByTestId('bp-pose-free').textContent).toContain('no verdict');
    expect(screen.getByTestId('bp-pose-side_chest').textContent).toContain('Side chest');
    expect(screen.getByTestId('bp-pose-side_chest').textContent).toContain('measurements · no verdict');
    // data-testid / aria-pressed не изменились.
    expect(screen.getByTestId('bp-pose-double_biceps_front').getAttribute('aria-pressed')).toBe('true');

    // Пустая сцена, статус, кнопки, дисклеймер/источник — EN.
    expect(screen.getByTestId('bp-stage-empty').textContent).toContain('Upload a photo or turn on the camera');
    expect(screen.getByTestId('bp-stage-empty').textContent).toContain('from the front');
    expect(screen.getByTestId('bp-status').textContent).toContain(
      'Upload a photo, use the demo frame or turn on the camera',
    );
    expect(screen.getByTestId('bp-demo').textContent).toBe('Demo frame');
    expect(screen.getByTestId('bp-camera').textContent).toBe('Camera');
    expect(screen.getByText('Upload photo')).toBeTruthy();
    expect(screen.getByTestId('bp-export-json').textContent).toBe('Export JSON');
    expect(screen.getByTestId('bp-export-csv').textContent).toBe('Export CSV');
    expect(screen.getByTestId('bp-pose-note').textContent).toContain('References from the reference prototype');
    const disclaimer = screen.getByTestId('bp-disclaimer').textContent ?? '';
    expect(disclaimer).toContain('Screening pose assessment, not a judging score');
    expect(disclaimer).not.toMatch(/[А-Яа-яЁё]/);
    const source = screen.getByTestId('bp-source-note').textContent ?? '';
    expect(source).toContain('Front double biceps references are taken from the reference prototype');
    expect(source).not.toMatch(/[А-Яа-яЁё]/);

    // Обратно RU — живые подписи вернулись.
    act(() => setLocale('ru'));
    expect(screen.getByTestId('biomech-poses-panel').textContent).toContain('ПОЗЫ · БОДИБИЛДИНГ');
    expect(screen.getByTestId('bp-pose-double_biceps_front').textContent).toContain('Двойной бицепс спереди');
    expect(screen.getByTestId('bp-status').textContent).toContain('Загрузите фото, демо-кадр или включите камеру');
    expect(screen.getByTestId('bp-demo').textContent).toBe('Демо-кадр');
    expect(screen.getByTestId('bp-disclaimer').textContent).toContain('Скрининговая оценка позы');
  });

  it('EN после распознавания: вердикт/сводка/критерии/таблица без кириллицы; возврат в RU байт-в-байт', async () => {
    render(<BiomechanicsPosesPanel />);
    act(() => setLocale('en'));
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(() => expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good'), {
      timeout: 5000,
    });

    const plate = screen.getByTestId('bp-verdict').textContent ?? '';
    expect(plate).toContain('VERDICT · REFERENCES MET');
    expect(plate).toContain('Good');
    expect(plate).not.toContain('Хорошо');
    // Динамическая summary движка с числами теперь переведена по шаблону (числа/° сохранены).
    expect(plate).toContain(
      'Front double biceps references met: elbows 90.0° and 95.0° (60–110°), shoulders 155.0° and 160.0° (≥140°), L/R difference ≤15° (app screening heuristic).',
    );
    expect(screen.getByTestId('bp-status').textContent).toContain('Pose recognized');
    expect(screen.getByTestId('bp-status').textContent).toContain('on-device');

    const criteriaCard = screen.getByTestId('bp-criteria');
    expect(criteriaCard.textContent).toContain('CRITERIA · FRONT DOUBLE BICEPS');
    expect(criteriaCard.textContent).toContain('Reference prototype targets — not judging standards');
    const elbow = screen.getByTestId('bp-criterion-elbow_left').textContent ?? '';
    expect(elbow).toContain('Left elbow angle (shoulder–elbow–wrist)');
    expect(elbow).toContain('90.0°');
    expect(elbow).toContain('Reference: 60–110° (prototype reference)');
    expect(elbow).toContain('passed');
    expect(elbow).toContain('Left elbow angle is within the 60–110° reference.');
    expect(elbow).not.toContain('выполнено');
    const symElbow = screen.getByTestId('bp-criterion-symmetry_elbow').textContent ?? '';
    expect(symElbow).toContain('Elbow L/R difference 5.0° is within the ≤15° screening heuristic.');
    expect(symElbow).not.toMatch(/[А-Яа-яЁё]/);

    expect(screen.getByTestId('bp-angle-label-leftElbow').textContent).toBe('Elbow L 90.0°');
    expect(screen.getByTestId('bp-angle-label-rightElbow').textContent).toBe('Elbow R 95.0°');
    expect(screen.getByTestId('bp-angle-row-elbow').textContent).toContain('Elbow');
    expect(screen.getByTestId('bp-angles').textContent).toContain('ANGLES AND L/R SYMMETRY');
    expect(screen.getByTestId('bp-tips').textContent).toContain('TIPS');
    expect(screen.getByTestId('bp-tips').textContent).toContain(
      'References met — compare the frame with the reference',
    );
    // В EN-ветке после распознавания на всей панели нет кириллицы.
    expect(screen.getByTestId('biomech-poses-panel').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);

    // Переключение обратно в RU: строки движка возвращаются байт-в-байт.
    act(() => setLocale('ru'));
    expect(screen.getByTestId('bp-verdict').textContent).toContain('Хорошо');
    expect(screen.getByTestId('bp-verdict').textContent).toContain(
      'Ориентиры двойного бицепса спереди выполнены: локти 90.0° и 95.0° (60–110°), плечи 155.0° и 160.0° (≥140°), разница L/R ≤15° (скрининговая эвристика приложения).',
    );
    expect(screen.getByTestId('bp-criterion-elbow_left').textContent).toContain(
      'Угол локтя слева в ориентире 60–110°.',
    );
    expect(screen.getByTestId('bp-criterion-symmetry_elbow').textContent).toContain(
      'Разница локтей L/R 5.0° — в пределах скрининговой эвристики ≤15°.',
    );
    expect(screen.getByTestId('bp-status').textContent).toContain('Поза распознана');
    expect(screen.getByTestId('bp-angle-label-leftElbow').textContent).toBe('Локоть Л 90.0°');
    expect(screen.getByTestId('bp-criteria').textContent).toContain('КРИТЕРИИ · ДВОЙНОЙ БИЦЕПС СПЕРЕДИ');
    expect(screen.getByTestId('bp-tips').textContent).toContain(
      'Ориентиры выполнены — сравните кадр с эталоном и проверьте симметрию на следующем фото.',
    );
  });

  it('EN measure/free/no_person: сводка/подсказки/предупреждения движка переведены без кириллицы; возврат RU', async () => {
    detectMock.mockResolvedValue({ landmarks: [makeLandmarks({ leftElbowDeg: 60, rightElbowDeg: 100 })] });
    const first = render(<BiomechanicsPosesPanel />);
    act(() => setLocale('en'));
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(() => expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good'), {
      timeout: 5000,
    });

    fireEvent.click(screen.getByTestId('bp-pose-side_chest'));
    expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('neutral');
    expect(screen.getByTestId('bp-verdict').textContent).toContain(
      'Pose “Side chest”. References are not calibrated; measurements only, no scoring.',
    );
    expect(screen.getByTestId('bp-measure-note').textContent).toContain('“Side chest”: measurements without a verdict');
    expect(screen.getByTestId('bp-warnings').textContent).toContain(
      'L/R difference exceeds 15° (elbows Δ 40.0°) — app screening heuristic, not a standard; no verdict is made.',
    );
    expect(screen.getByTestId('bp-tips').textContent).toContain(
      'Pose “Side chest”: references are not calibrated — measurements only are shown, without a “good/fix” verdict.',
    );
    expect(screen.getByTestId('bp-tips').textContent).toContain(
      'Capture a full-body frame, from the side, in even lighting so that all key points are visible.',
    );
    expect(screen.getByTestId('biomech-poses-panel').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);

    fireEvent.click(screen.getByTestId('bp-pose-free'));
    expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('neutral');
    expect(screen.getByTestId('bp-verdict').textContent).toContain(
      'Free pose: measurements without a verdict. Angles calculated: 8 of 8 (elbows, shoulders, knees, hips); the L/R difference is shown in the table.',
    );
    expect(screen.getByTestId('bp-tips').textContent).toContain(
      'Capture a full-body shot, any angle, in even lighting so that all key points are visible.',
    );
    expect(screen.getByTestId('bp-tips').textContent).toContain(
      'The free pose shows measurements only — no “good/fix” verdict is made.',
    );
    expect(screen.getByTestId('biomech-poses-panel').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);

    act(() => setLocale('ru'));
    expect(screen.getByTestId('bp-verdict').textContent).toContain(
      'Свободная поза: измерения без вердикта. Рассчитано углов: 8 из 8 (локти, плечи, колени, ТБС)',
    );
    first.unmount();

    // no_person в EN: динамические summary/tips движка без кириллицы.
    detectMock.mockResolvedValue({ landmarks: [] });
    render(<BiomechanicsPosesPanel />);
    act(() => setLocale('en'));
    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(() => expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('no_person'), {
      timeout: 5000,
    });
    expect(screen.getByTestId('bp-verdict').textContent).toContain('Person not detected');
    expect(screen.getByTestId('bp-verdict').textContent).toContain(
      'Person not detected in the frame: key points (shoulders, elbows, wrists) were not recognized or are not visible.',
    );
    expect(screen.getByTestId('bp-tips').textContent).toContain(
      'Upload a full-body photo, from the front (or any angle where the points are visible), in even lighting.',
    );
    expect(screen.getByTestId('bp-tips').textContent).toContain(
      'Make sure the shoulders, elbows and wrists are not cropped by the frame edge and are fully visible.',
    );
    expect(screen.getByTestId('biomech-poses-panel').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
  });

  it('pattern-переводы poses.ts: все динамические шаблоны → EN с теми же числами/°, RU passthrough', () => {
    const cases: Array<[string, string]> = [
      [
        'Человек не найден на кадре: ключевые точки (плечи, локти, запястья) не распознаны или не видны. Вердикт не выносится — загрузите фото в полный рост, спереди (или произвольный ракурс, где видны точки), при ровном свете.',
        'Person not detected in the frame: key points (shoulders, elbows, wrists) were not recognized or are not visible. No verdict is made — upload a full-body photo, from the front (or any angle where the points are visible), in even lighting.',
      ],
      [
        'Человек не найден на кадре: часть ключевых точек (плечи, локти, запястья) не видна достаточно уверенно. Вердикт не выносится — загрузите фото в полный рост, сзади, при ровном свете.',
        'Person not detected in the frame: some key points (shoulders, elbows, wrists) are not visible with enough confidence. No verdict is made — upload a full-body photo, from the back, in even lighting.',
      ],
      [
        'Загрузите фото в полный рост, сбоку, при ровном свете.',
        'Upload a full-body photo, from the side, in even lighting.',
      ],
      [
        'Не видны или отсутствуют ключевые точки: левое плечо, правый локоть, левая лодыжка (порог visibility ≥ 0.5).',
        'Key points are not visible or missing: left shoulder, right elbow, left ankle (visibility threshold ≥ 0.5).',
      ],
      [
        'Не видны или отсутствуют ключевые точки: точка 17 (порог visibility ≥ 0.5).',
        'Key points are not visible or missing: point 17 (visibility threshold ≥ 0.5).',
      ],
      [
        'Не видны ключевые точки тела (порог visibility ≥ 0.5).',
        'Body key points are not visible (visibility threshold ≥ 0.5).',
      ],
      [
        'Точки видны, но углы не рассчитаны: пары точек вырождены (совпадают) или скрыты (порог visibility ≥ 0.5).',
        'Points are visible, but angles were not calculated: point pairs are degenerate (coincide) or hidden (visibility threshold ≥ 0.5).',
      ],
      [
        'Точки рук видны не полностью — часть углов рук не рассчитана (нужно visibility ≥ 0.5 для плеч, локтей и запястий).',
        'Arm points are not fully visible — some arm angles were not calculated (visibility ≥ 0.5 is needed for shoulders, elbows and wrists).',
      ],
      [
        'Точки ног видны не полностью — часть углов ног не рассчитана (нужно visibility ≥ 0.5 для бёдер, коленей и лодыжек).',
        'Leg points are not fully visible — some leg angles were not calculated (visibility ≥ 0.5 is needed for hips, knees and ankles).',
      ],
      [
        'Симметрия L/R выходит за 15° (локти Δ 25.0°, плечи Δ 20.0°) — скрининговая эвристика приложения, не норматив.',
        'L/R symmetry exceeds 15° (elbows Δ 25.0°, shoulders Δ 20.0°) — app screening heuristic, not a standard.',
      ],
      [
        'Разница L/R больше 15° (локти Δ 40.0°, плечи Δ 20.0°, колени Δ 18.0°, ТБС Δ 16.0°) — скрининговая эвристика приложения, не норматив; вердикт не выносится.',
        'L/R difference exceeds 15° (elbows Δ 40.0°, shoulders Δ 20.0°, knees Δ 18.0°, hips Δ 16.0°) — app screening heuristic, not a standard; no verdict is made.',
      ],
      [
        'Локоть слева слишком согнут: 40.0° < 60° — немного разогните руку к диапазону 60–110°.',
        'Left elbow is too bent: 40.0° < 60° — straighten the arm slightly toward the 60–110° range.',
      ],
      [
        'Локоть справа слишком разогнут: 130.0° > 110° — согните руку к диапазону 60–110°.',
        'Right elbow is too straight: 130.0° > 110° — bend the arm toward the 60–110° range.',
      ],
      [
        'Плечо справа раскрыто недостаточно: 120.0° < 140° — поднимите и отведите локоть, чтобы увеличить угол до 140° и выше.',
        'Right shoulder is not open enough: 120.0° < 140° — raise and abduct the elbow to increase the angle to 140° and above.',
      ],
      [
        'Разница локтей L/R 5.0° — в пределах скрининговой эвристики ≤15°.',
        'Elbow L/R difference 5.0° is within the ≤15° screening heuristic.',
      ],
      [
        'Разница плеч L/R 25.0° больше 15° — проверьте симметрию положения рук (скрининговая эвристика приложения, не норматив).',
        'Shoulder L/R difference 25.0° is greater than 15° — check arm position symmetry (app screening heuristic, not a standard).',
      ],
      [
        'Угол не рассчитан — проверьте кадр и видимость точек (локоть слева).',
        'Angle not calculated — check the frame and point visibility (left elbow).',
      ],
      [
        'Угол не рассчитан — проверьте кадр и видимость точек (плечо справа).',
        'Angle not calculated — check the frame and point visibility (right shoulder).',
      ],
      [
        'Разогните руку слева: угол локтя 44.0° меньше 60° (нужно 60–110°).',
        'Straighten the left arm: elbow angle 44.0° is less than 60° (needed 60–110°).',
      ],
      [
        'Согните руку справа: угол локтя 125.0° больше 110° (нужно 60–110°).',
        'Bend the right arm: elbow angle 125.0° is greater than 110° (needed 60–110°).',
      ],
      [
        'Раскройте плечо слева: угол 120.0° меньше 140° — поднимите локоть к уровню плеча.',
        'Open the left shoulder: the angle 120.0° is less than 140° — raise the elbow to shoulder level.',
      ],
      [
        'Выровняйте левую и правую стороны: разница больше 15° (скрининговая эвристика).',
        'Level the left and right sides: the difference is greater than 15° (screening heuristic).',
      ],
      [
        'Проверьте кадр в полный рост спереди при ровном свете — так углы определяются точнее.',
        'Check the full-body frame from the front in even lighting — this makes angles more accurate.',
      ],
      [
        'Проверьте кадр в полный рост сзади при ровном свете — так углы определяются точнее.',
        'Check the full-body frame from the back in even lighting — this makes angles more accurate.',
      ],
      [
        'Ориентиры двойного бицепса спереди выполнены: локти 90.0° и 95.0° (60–110°), плечи 155.0° и 160.0° (≥140°), разница L/R ≤15° (скрининговая эвристика приложения).',
        'Front double biceps references met: elbows 90.0° and 95.0° (60–110°), shoulders 155.0° and 160.0° (≥140°), L/R difference ≤15° (app screening heuristic).',
      ],
      [
        'Ориентиры двойного бицепса сзади выполнены (пороги перенесены с переднего ракурса прототипа на задний; не судейская оценка): локти 90.0° и 95.0° (60–110°), плечи 155.0° и 160.0° (≥140°), разница L/R ≤15° (скрининговая эвристика приложения).',
        'Back double biceps references met (thresholds transferred from the prototype front view to the back; not a judging score): elbows 90.0° and 95.0° (60–110°), shoulders 155.0° and 160.0° (≥140°), L/R difference ≤15° (app screening heuristic).',
      ],
      [
        'Углы локтей и плеч в ориентирах, но симметрия L/R выходит за 15° (локти Δ 25.0°). Проверьте симметрию положения рук — это скрининговая эвристика приложения, не норматив.',
        'Elbow and shoulder angles are within the references, but L/R symmetry exceeds 15° (elbows Δ 25.0°). Check arm position symmetry — this is an app screening heuristic, not a standard.',
      ],
      [
        'Углы локтей и плеч в ориентирах (пороги перенесены с переднего ракурса прототипа на задний; не судейская оценка), но симметрия L/R выходит за 15° (локти Δ 25.0°, плечи Δ 20.0°). Проверьте симметрию положения рук — это скрининговая эвристика приложения, не норматив.',
        'Elbow and shoulder angles are within the references (thresholds transferred from the prototype front view to the back; not a judging score), but L/R symmetry exceeds 15° (elbows Δ 25.0°, shoulders Δ 20.0°). Check arm position symmetry — this is an app screening heuristic, not a standard.',
      ],
      [
        'Есть отклонения от ориентиров: Угол локтя слева: 44.0° (нужно 60–110° (ориентир прототипа)); Угол плеча справа: 120.0° (нужно ≥140° (ориентир прототипа)).',
        'There are deviations from the references: Left elbow angle: 44.0° (needed 60–110° (prototype reference)); Right shoulder angle: 120.0° (needed ≥140° (prototype reference)).',
      ],
      [
        'Есть отклонения от ориентиров (пороги перенесены с переднего ракурса прототипа на задний; не судейская оценка): Угол локтя справа: 130.0° (нужно 60–110° (ориентир прототипа, перенесён с переднего ракурса на задний; не судейская оценка)). Также превышена симметрия L/R (скрининговая эвристика).',
        'There are deviations from the references (thresholds transferred from the prototype front view to the back; not a judging score): Right elbow angle: 130.0° (needed 60–110° (prototype reference transferred from the front view to the back; not a judging score)). L/R symmetry is also exceeded (screening heuristic).',
      ],
      [
        'Свободная поза: измерения без вердикта. Рассчитано углов: 8 из 8 (локти, плечи, колени, ТБС); разница L/R показана в таблице. Выберите позу «Двойной бицепс спереди» для проверки по ориентирам.',
        'Free pose: measurements without a verdict. Angles calculated: 8 of 8 (elbows, shoulders, knees, hips); the L/R difference is shown in the table. Choose the “Front double biceps” pose to check against the references.',
      ],
      [
        'Снимите в полный рост, произвольный ракурс, при ровном свете, чтобы все ключевые точки были видны.',
        'Capture a full-body shot, any angle, in even lighting so that all key points are visible.',
      ],
      [
        'Поза «Боковая грудь». Ориентиры не калиброваны; только измерения, без оценки. Рассчитано углов: 8 из 8 (локти, плечи, колени, ТБС); разница L/R показана в таблице. Порог симметрии ≤15° — скрининговая эвристика приложения, не вердикт и не норматив.',
        'Pose “Side chest”. References are not calibrated; measurements only, no scoring. Angles calculated: 8 of 8 (elbows, shoulders, knees, hips); the L/R difference is shown in the table. The symmetry threshold ≤15° is an app screening heuristic, not a verdict and not a standard.',
      ],
      [
        'Поза «Боковая грудь»: ориентиры не калиброваны — показываются только измерения, без вердикта «хорошо/исправить».',
        'Pose “Side chest”: references are not calibrated — measurements only are shown, without a “good/fix” verdict.',
      ],
      [
        'Снимите кадр в полный рост, сбоку, при ровном свете, чтобы все ключевые точки были видны.',
        'Capture a full-body frame, from the side, in even lighting so that all key points are visible.',
      ],
      [
        'Снимите кадр в полный рост, спереди (или произвольный ракурс, где видны точки), при ровном свете, чтобы все ключевые точки были видны.',
        'Capture a full-body frame, from the front (or any angle where the points are visible), in even lighting so that all key points are visible.',
      ],
    ];
    for (const [ru, en] of cases) {
      expect(poseEn('ru', ru), `RU passthrough: ${ru}`).toBe(ru);
      const got = poseEn('en', ru);
      expect(got, `EN для «${ru}»`).toBe(en);
      expect(got).not.toMatch(/[А-Яа-яЁё]/);
      expect(got.match(/[0-9]+(?:\.[0-9]+)?/g) ?? [], `числа в «${ru}»`).toEqual(
        ru.match(/[0-9]+(?:\.[0-9]+)?/g) ?? [],
      );
      expect((got.match(/°/g) ?? []).length, `° в «${ru}»`).toBe((ru.match(/°/g) ?? []).length);
    }
  });

  it('EN-шаблоны из evaluateBodybuildingPose: все 9 поз в good/fix/асимметрии/no_person дают EN без кириллицы', () => {
    const lowVisibility = makeLandmarks({ visibility: 0.1 });
    const missingPoint = makeLandmarks();
    missingPoint[11] = { ...missingPoint[11], visibility: 0.1 };
    const partial = makeLandmarks();
    partial[15] = { ...partial[15], visibility: 0.1 };
    partial[25] = { ...partial[25], visibility: 0.1 };
    const degenerate: PoseLandmarkLike[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.95 }));
    const scenarios: Array<{ name: string; landmarks: PoseLandmarkLike[] }> = [
      { name: 'good', landmarks: makeLandmarks() },
      { name: 'asymmetry', landmarks: makeLandmarks({ leftElbowDeg: 60, rightElbowDeg: 100 }) },
      { name: 'fail', landmarks: makeLandmarks({ leftElbowDeg: 40, rightElbowDeg: 130 }) },
      { name: 'none', landmarks: [] },
      { name: 'low-visibility', landmarks: lowVisibility },
      { name: 'missing-point', landmarks: missingPoint },
      { name: 'partial', landmarks: partial },
      { name: 'degenerate', landmarks: degenerate },
    ];
    const collect = (r: BodybuildingPoseResult): string[] => [
      r.headlineRu,
      r.summaryRu,
      ...r.warningsRu,
      ...r.tipsRu,
      ...r.criteria.flatMap((c) => [c.labelRu, c.requiredRu, c.noteRu]),
    ];
    for (const id of POSE_IDS) {
      for (const scenario of scenarios) {
        const res = evaluateBodybuildingPose(id, scenario.landmarks);
        for (const str of collect(res)) {
          const en = poseEn('en', str);
          expect(en, `${id}/${scenario.name}: «${str}»`).not.toMatch(/[А-Яа-яЁё]/);
          expect(en, `${id}/${scenario.name}: пустой EN для «${str}»`).toBeTruthy();
          expect(en, `${id}/${scenario.name}: неизвестный шаблон «${str}»`).not.toBe(str);
        }
      }
    }
  });

  it('EN measure/reference: пояснения без вердикта и пометка переноса порогов переведены, возврат в RU', () => {
    render(<BiomechanicsPosesPanel />);
    act(() => setLocale('en'));
    fireEvent.click(screen.getByTestId('bp-pose-side_chest'));
    expect(screen.getByTestId('bp-pose-note').textContent).toBe(
      'References are not calibrated; measurements only, no scoring.',
    );
    fireEvent.click(screen.getByTestId('bp-pose-double_biceps_back'));
    expect(screen.getByTestId('bp-pose-note').textContent).toContain(
      'Thresholds transferred from the prototype front view to the back',
    );
    expect(screen.getByTestId('bp-pose-double_biceps_back').textContent).toContain('Back double biceps');
    act(() => setLocale('ru'));
    expect(screen.getByTestId('bp-pose-note').textContent).toContain(
      'Пороги перенесены с переднего ракурса прототипа на задний',
    );
  });

  it('Wave 4: история поз (he_biomech_poses_history_v1), сохранение, сравнение До/После, удаление и EN без кириллицы', async () => {
    localStorage.removeItem('he_biomech_poses_history_v1');
    render(<BiomechanicsPosesPanel />);
    expect(screen.getByTestId('bp-history')).toBeTruthy();
    expect((screen.getByTestId('bp-history-save') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByTestId('bp-demo'));
    await waitFor(() => expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good'), {
      timeout: 5000,
    });

    const saveBtn = screen.getByTestId('bp-history-save') as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);
    fireEvent.click(saveBtn);

    const savedRaw = localStorage.getItem('he_biomech_poses_history_v1');
    expect(savedRaw).toBeTruthy();
    const saved = JSON.parse(savedRaw!) as Array<{ id: string; seq: number }>;
    expect(saved.length).toBe(1);
    expect(saved[0].id).toBe('pose_snap_1');

    fireEvent.click(screen.getByTestId('bp-history-compare-pose_snap_1'));
    expect(screen.getByTestId('bp-history-diff')).toBeTruthy();
    expect(screen.getByTestId('bp-history-diff').textContent).toContain('Локоть Δ');

    // EN проверка: 0 кириллицы в истории и diff.
    act(() => setLocale('en'));
    expect(screen.getByTestId('bp-history').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('bp-history-diff').textContent).toContain('Elbow Δ');
    act(() => setLocale('ru'));

    fireEvent.click(screen.getByTestId('bp-history-delete-pose_snap_1'));
    expect(screen.queryByTestId('bp-history-item-pose_snap_1')).toBeNull();
    expect(screen.queryByTestId('bp-history-diff')).toBeNull();
  });

  it('Wave 5: «Кадр из видео» открывает скраббер, разбирает выбранный кадр (RU/EN 0 кириллицы) и освобождает blob URL', async () => {
    render(<BiomechanicsPosesPanel />);
    const videoInput = screen.getByTestId('bp-video-file') as HTMLInputElement;
    const fakeFile = new File([new Uint8Array([0, 0, 0, 24])], 'pose.mp4', { type: 'video/mp4' });
    fireEvent.change(videoInput, { target: { files: [fakeFile] } });
    expect(screen.getByTestId('bp-video-picker')).toBeTruthy();
    expect(screen.getByTestId('bp-video-scrubber')).toBeTruthy();

    act(() => setLocale('en'));
    expect(screen.getByTestId('bp-video-picker').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    act(() => setLocale('ru'));

    // Задаём ненулевые размеры видеокадра и жмём «Разобрать этот кадр».
    const videoEl = screen.getByTestId('bp-video-picker').querySelector('video') as HTMLVideoElement;
    Object.defineProperty(videoEl, 'videoWidth', { configurable: true, value: 960 });
    Object.defineProperty(videoEl, 'videoHeight', { configurable: true, value: 720 });
    fireEvent.click(screen.getByTestId('bp-video-capture'));
    await waitFor(() => expect(screen.getByTestId('bp-verdict').getAttribute('data-verdict')).toBe('good'), {
      timeout: 5000,
    });

    fireEvent.click(screen.getByTestId('bp-video-close'));
    expect(screen.queryByTestId('bp-video-picker')).toBeNull();
  });
});
