/**
 * biomechanics-poses-panel.test.tsx — UI-тест инструмента «Позы» (BiomechanicsPosesPanel).
 *
 * jsdom: MediaPipe Pose подменён моком cv/pose-engine (getPoseLandmarker → detect/detectForVideo),
 * изображения — фейковый Image с мгновенным onload, canvas 2D — заглушка контекста (пиксели не проверяем).
 * Чистую геометрию/критерии проверяет poses.test.ts; здесь — поток «файл/демо → распознавание →
 * вердикт/углы/критерии», переключение поз, честные отказы (нет человека, нет модели, нет камеры).
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { BiomechanicsPosesPanel } from '../BiomechanicsPosesPanel';
import type { PoseLandmarkLike } from '../../../../engines/biomechanics/poses';

const { detectMock, getPoseLandmarkerMock } = vi.hoisted(() => ({
  detectMock: vi.fn(),
  getPoseLandmarkerMock: vi.fn(),
}));

vi.mock('../../../../engines/cv/pose-engine', () => ({
  getPoseLandmarker: (...args: unknown[]) => getPoseLandmarkerMock(...args),
  nextPoseTimestampMs: () => 123456,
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
});

afterEach(() => {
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
    expect(source).toContain('BODYBUILDING-POSES-DETECTION');
    expect(source).toContain('не судейские нормы');
    expect(source).toContain('скрининговая эвристика');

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
