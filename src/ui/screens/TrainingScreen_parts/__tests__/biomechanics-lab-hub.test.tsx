import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BiomechanicsLabHub } from '../BiomechanicsLabHub';
import {
  ARM_WRESTLING_DISCLAIMER,
  ARM_WRESTLING_LEVERS,
  ARM_WRESTLING_SAFETY,
  ARM_WRESTLING_TECHNIQUES,
  ARM_WRESTLING_VECTORS,
} from '../../../../data/arm-biomechanics-wrestling';
import {
  ARMLIFT_CATEGORY_RU,
  ARMLIFT_DISCLAIMER,
  ARMLIFT_DISCIPLINES,
  ARMLIFT_GRIP_TYPES,
  ARMLIFT_SAFETY,
  armliftMuscleRu,
} from '../../../../data/arm-biomechanics-armlift';
import {
  ARM_BIOMECH,
  isValidAngleForArmWeakPoint,
  type ArmWeakPoint,
} from '../../../../engines/arm/arm-biomechanics.engine';
import { ARM_TECHNIQUE_DRILLS } from '../../../../engines/arm/arm-technique-curriculum.engine';
import { HUMERUS_CHECKS } from '../../../../engines/arm/arm-humerus-checklist.engine';
import { ARM_MUSCLE_RU } from '../../../../engines/arm/arm-types';
import { ARM_TECH_RU } from '../arm-labels-ru';
import { getArmExerciseById } from '../../../../core/exercise-catalog-arm';
import {
  platformIsInternal,
  platformWrFor,
  platformWrKnown,
  planAttempts,
  scorePlatform,
} from '../../../../engines/arm/arm-platform.engine';
import { ARMLIFT_FAILURES } from '../../../../engines/arm/armlift-failure-modes.engine';
import { attemptTimelineFor } from '../../../../engines/arm/armlift-attempt-timeline.engine';
import { estimateGripMax } from '../../../../engines/arm/arm-grip.engine';
import { assessArmliftHand, holdCurveFor } from '../../../../engines/arm/armlift-hand.engine';
import { assessArmliftConditions } from '../../../../engines/arm/armlift-conditions.engine';
import { ARMLIFT_LEVEL_RU, benchmarkFarmerHold } from '../../../../engines/arm/armlift-benchmarks.engine';
import { getExerciseBySlug } from '../../../../engines/biomechanics/exercises';
import { saveAnalysisSession } from '../../../../engines/biomechanics/store';
import { setLocale } from '../../../../data/interactions-labels';

// В jsdom нет WebGL — 3D-вьюпорт обязан деградировать в диагностику без процедурных примитивов.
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

// MediaPipe Pose в jsdom не загружается: управляемый мок getPoseLandmarker/nextPoseTimestampMs.
const poseMock = vi.hoisted(() => ({
  getPoseLandmarker: vi.fn(),
  nextPoseTimestampMs: vi.fn(() => 123456),
}));
vi.mock('../../../../engines/cv/pose-engine', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    getPoseLandmarker: (...args: unknown[]) => poseMock.getPoseLandmarker(...args),
    nextPoseTimestampMs: () => poseMock.nextPoseTimestampMs(),
  };
});

function createFakeImage(mode: 'load' | 'error' | 'hang') {
  return class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    width = 1280;
    height = 778;
    private _src = '';
    set src(value: string) {
      this._src = value;
      if (!value) return;
      if (mode === 'load') queueMicrotask(() => this.onload?.());
      else if (mode === 'error') queueMicrotask(() => this.onerror?.());
    }
    get src() {
      return this._src;
    }
  };
}

function stubCanvas2d() {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => ({ drawImage: vi.fn() }) as unknown as CanvasRenderingContext2D,
  );
}

/** 33 валидные точки MediaPipe Pose для measureFromPose/scanTwoPhotos. */
function makeScanLandmarks() {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
  const set = (i: number, x: number, y: number) => {
    lm[i] = { x, y, z: 0, visibility: 0.95 };
  };
  set(0, 0.5, 0.12); // нос
  set(11, 0.42, 0.3); // левое плечо
  set(12, 0.58, 0.3); // правое плечо
  set(13, 0.37, 0.42); // левый локоть
  set(14, 0.63, 0.42); // правый локоть
  set(15, 0.34, 0.54); // левое запястье
  set(16, 0.66, 0.54); // правое запястье
  set(23, 0.45, 0.55); // левый тазобедренный
  set(24, 0.55, 0.55); // правый тазобедренный
  set(25, 0.45, 0.72); // левое колено
  set(26, 0.55, 0.72); // правое колено
  set(27, 0.45, 0.9); // левая лодыжка
  set(28, 0.55, 0.9); // правая лодыжка
  return lm;
}

describe('BiomechanicsLabHub — новый инструмент «Интеллектуальных тренировок»', () => {
  beforeEach(() => {
    localStorage.clear();
    poseMock.getPoseLandmarker.mockReset();
    poseMock.getPoseLandmarker.mockResolvedValue(null);
    poseMock.nextPoseTimestampMs.mockReset();
    poseMock.nextPoseTimestampMs.mockReturnValue(123456);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    setLocale('ru');
    localStorage.clear();
  });

  it('renders the new tool with discipline switch, 10 sections, 32 exercises and one active sim mode at a time', () => {
    const { container } = render(<BiomechanicsLabHub />);
    expect(screen.getByTestId('biomechanics-lab-hub')).toBeTruthy();
    // 3 дисциплины
    for (const d of ['BODYBUILDING', 'POWERLIFTING', 'WEIGHTLIFTING']) {
      const btn = container.querySelector(`[data-biomech-discipline="${d}"]`) as HTMLButtonElement;
      expect(btn).not.toBeNull();
    }
    // 10 секций: 7 прежних + «3D-ролик» + «Армрестлинг» и «Армлифтинг».
    for (const s of [
      'sim',
      'video',
      'clip',
      'poses',
      'anatomy',
      'diary',
      'optimize',
      'match',
      'wrestling',
      'armlift',
    ]) {
      expect(container.querySelector(`[data-biomech-section="${s}"]`)).not.toBeNull();
    }
    expect(container.querySelectorAll('[data-biomech-section]').length).toBe(10);
    expect(container.querySelector('[data-biomech-section="wrestling"]')?.textContent).toMatch(/Армрестлинг/);
    expect(container.querySelector('[data-biomech-section="armlift"]')?.textContent).toMatch(/Армлифтинг/);
    expect(container.querySelector('[data-biomech-section="clip"]')?.textContent).toMatch(/3D-ролик/);
    // 69 базовых + 627+ универсальных упражнений в 3D-браузере
    const exButtons = container.querySelectorAll('[data-biomech-exercise]');
    expect(exButtons.length).toBeGreaterThanOrEqual(69);
    expect(screen.getByTestId('biomech-exercise-browser').textContent).toMatch(/в 3D/);
    expect(screen.getByText(/Offline-First/)).toBeTruthy();

    // Режим по умолчанию — «Полное тело · Motion Studio»: в jsdom WebGL недоступен, поэтому
    // Motion Studio показывает честный 2D-фолбэк (SVG), а 3D-вьюер упражнения не смонтирован.
    const fullBtn = screen.getByTestId('biomech-sim-mode-fullbody');
    const exBtn = screen.getByTestId('biomech-sim-mode-exercise');
    expect(fullBtn.getAttribute('aria-pressed')).toBe('true');
    expect(exBtn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('biomech-motion-sim')).toBeTruthy();
    expect(screen.getByTestId('motion-stage').getAttribute('data-scene')).toBe('svg-fallback');
    expect(screen.queryByTestId('biomech-3d-fallback')).toBeNull();
    expect(container.textContent).not.toMatch(/cylinder|capsule|огуречик/i);

    // Переключение на «Упражнение · 3D-симулятор»: Motion Studio размонтирован,
    // монтируется 3D-вьюер (в jsdom — biomech-3d-fallback без примитивов).
    fireEvent.click(exBtn);
    expect(exBtn.getAttribute('aria-pressed')).toBe('true');
    expect(fullBtn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('biomech-3d-fallback')).toBeTruthy();
    expect(screen.queryByTestId('biomech-motion-sim')).toBeNull();
    expect(container.textContent).not.toMatch(/cylinder|capsule|огуречик/i);

    // Таймлайн упражнения работает: слайдер фазы, Play/Pause.
    const range = screen.getByTestId('biomech-phase') as HTMLInputElement;
    fireEvent.change(range, { target: { value: '50' } });
    expect(screen.getByText(/Фаза выполнения/).parentElement?.textContent).toContain('50%');
    const play = screen.getByTestId('biomech-play');
    fireEvent.click(play);
    expect(play.textContent).toContain('Пауза');
    fireEvent.click(play);
    expect(play.textContent).toContain('Воспроизвести');
    // Переключение дисциплины.
    fireEvent.click(container.querySelector('[data-biomech-discipline="POWERLIFTING"]')!);
    expect(container.querySelector('[data-biomech-discipline="POWERLIFTING"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
    // Переключение упражнения.
    fireEvent.click(container.querySelector('[data-biomech-exercise="snatch"]')!);
    expect(screen.getAllByText(/Рывок классический/).length).toBeGreaterThan(0);

    // Обратно на полное тело: 3D-вьюер размонтирован, Motion Studio снова активен;
    // каталог упражнений и блок «Точки настройки» доступны в обоих режимах.
    fireEvent.click(fullBtn);
    expect(fullBtn.getAttribute('aria-pressed')).toBe('true');
    expect(exBtn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('biomech-motion-sim')).toBeTruthy();
    expect(screen.queryByTestId('biomech-3d-fallback')).toBeNull();
    expect(container.querySelectorAll('[data-biomech-exercise]').length).toBeGreaterThanOrEqual(69);
    expect(container.textContent).toMatch(/Точки настройки и антропометрия/);
    expect(screen.getByText(/⚙ Точки настройки/)).toBeTruthy();
  });

  it('переключает источник 3D упражнения: наш симулятор ↔ 3D-анимация (один WebGL-контекст)', async () => {
    render(<BiomechanicsLabHub />);
    fireEvent.click(screen.getByTestId('biomech-sim-mode-exercise'));
    expect(screen.getByTestId('biomech-3d-fallback')).toBeTruthy();
    expect(screen.getByTestId('biomech-3d-source-own').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('biomech-3d-source-talktofit').getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('talktofit-panel')).toBeNull();

    // «На всё окно» включает immersive (fixed-оболочка); при переходе на TalkToFit immersive сбрасывается,
    // чтобы не остаться без кнопки выхода (в панели TalkToFit её нет).
    fireEvent.click(screen.getByTestId('biomech-fullscreen'));
    expect(screen.getByTestId('biomechanics-lab-hub').style.position).toBe('fixed');

    // Переключение на 3D-анимацию упражнения: наш 3D-вьюер размонтирован (один WebGL), ленивый чанк грузится.
    const tfBtn = screen.getByTestId('biomech-3d-source-talktofit');
    expect(tfBtn.textContent).toContain('3D-анимация');
    fireEvent.click(tfBtn);
    expect(screen.getByTestId('biomechanics-lab-hub').style.position).not.toBe('fixed');
    expect(screen.getByTestId('biomech-3d-source-talktofit').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('biomech-3d-fallback')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('talktofit-panel')).toBeTruthy(), { timeout: 8000 });
    // В jsdom WebGL недоступен → честный fallback внутри панели, нейтральная подпись и соответствие.
    await waitFor(() => expect(screen.getByTestId('talktofit-fallback')).toBeTruthy(), { timeout: 8000 });
    expect(screen.getByTestId('talktofit-attribution').textContent).toMatch(/не эталон техники и не диагноз/);
    expect(screen.getByTestId('talktofit-match-note').textContent).toMatch(/точное|Близкий паттерн/);
    expect(screen.queryByTestId('talktofit-canvas')).toBeNull();

    // Обратно на наш 3D-симулятор: панель TalkToFit размонтирована.
    fireEvent.click(screen.getByTestId('biomech-3d-source-own'));
    expect(screen.getByTestId('biomech-3d-fallback')).toBeTruthy();
    expect(screen.queryByTestId('talktofit-panel')).toBeNull();
    expect(screen.getByTestId('biomech-3d-source-own').getAttribute('aria-pressed')).toBe('true');
  });

  it('switches across all sections and keeps Safe Zone / What-If / Matchmaker / Archetype / Sync reachable', async () => {
    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(container.querySelector('[data-biomech-section="poses"]')!);
    expect(screen.getByTestId('biomech-poses-panel')).toBeTruthy();
    expect(screen.getByText(/Разбор позы/)).toBeTruthy();
    expect(screen.getAllByText(/не судейская оценка/).length).toBeGreaterThan(0);
    // Новая 7-я секция «Анатомия · 3D»: 3D-анатомия (в jsdom WebGL недоступен → честный fallback).
    fireEvent.click(container.querySelector('[data-biomech-section="anatomy"]')!);
    expect(screen.getByTestId('biomech-anatomy-panel')).toBeTruthy();
    expect(screen.getByText(/АНАТОМИЯ · 3D/)).toBeTruthy();
    expect(container.querySelectorAll('[data-testid^="anatomy-muscle-"]').length).toBe(41);
    expect(screen.getByTestId('anatomy-muscle-quadriceps_l').textContent).toMatch(/Квадрицепс/);
    expect(screen.getByTestId('open-anatomy-fallback')).toBeTruthy();
    expect(screen.queryByTestId('biomech-motion-sim')).toBeNull();
    fireEvent.click(container.querySelector('[data-biomech-section="video"]')!);
    expect(screen.getByTestId('biomech-video-panel')).toBeTruthy();
    fireEvent.click(container.querySelector('[data-biomech-section="diary"]')!);
    expect(screen.getByText(/Замкнутый контур/)).toBeTruthy();
    expect(screen.getByTestId('biomech-sync-run')).toBeTruthy();
    fireEvent.click(screen.getByTestId('biomech-sync-run'));
    await waitFor(() =>
      expect(screen.getByText(/Синхронизация выключена|Нет сети|Синхронизация завершена/)).toBeTruthy(),
    );
    fireEvent.click(container.querySelector('[data-biomech-section="optimize"]')!);
    expect(screen.getByText(/'What-If'|«What-If»/)).toBeTruthy();
    expect(screen.getByTestId('biomech-whatif-run')).toBeTruthy();
    fireEvent.click(screen.getByTestId('biomech-rehab-L4_L5'));
    expect(screen.getByText(/Активные лимиты/)).toBeTruthy();
    fireEvent.click(container.querySelector('[data-biomech-section="match"]')!);
    expect(screen.getByText(/Biomechanical Matchmaker/)).toBeTruthy();
    expect(screen.getByText(/2-фото антропометрический скан/)).toBeTruthy();
    expect(container.querySelectorAll('[data-biomech-target]').length).toBeGreaterThanOrEqual(30);
  });

  it('runs offline synthetic video demo, shows verdict/score/defects, applies manual correction and saves to diary', async () => {
    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(container.querySelector('[data-biomech-section="video"]')!);
    fireEvent.click(screen.getByTestId('biomech-video-demo-wink'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
    expect(screen.getByText(/Вердикт тренера/)).toBeTruthy();
    expect(screen.getByTestId('biomech-defect-BUTT_WINK')).toBeTruthy();
    // Split-Screen: world_landmarks из синтетического трека → кватернионный ретаргетинг.
    expect(screen.getByText(/кватернионным ретаргетингом world_landmarks/)).toBeTruthy();
    const status = screen.getByTestId('biomech-video-status').textContent ?? '';
    expect(status).toMatch(/Butt Wink|оценка|повторов/);
    // Ручная микрокоррекция и пересчёт.
    fireEvent.click(screen.getByTestId('biomech-apply-correction'));
    expect(screen.getByTestId('biomech-video-status').textContent).toMatch(/Ручная правка/);
    // Сохранение в дневник и отображение сессии.
    fireEvent.click(screen.getByTestId('biomech-video-save'));
    expect(screen.getByTestId('biomech-video-status').textContent).toMatch(/сохранена в дневник/);
    fireEvent.click(container.querySelector('[data-biomech-section="diary"]')!);
    await waitFor(() => expect(screen.getAllByText(/Butt Wink|Приседания/).length).toBeGreaterThan(0));
    expect(screen.getByText(/Сессии биомеханики \(1\)/)).toBeTruthy();
    // Closed-Loop: применение VBT-авторегуляции и объёма по пучкам через planner-bridge.
    fireEvent.click(screen.getByTestId('biomech-loop-apply-autoreg'));
    const applied = JSON.parse(localStorage.getItem('he_planner_apply') || 'null');
    expect(applied?.kind).toBe('pri');
    expect(typeof applied?.data?.volumeMult).toBe('number');
    fireEvent.click(screen.getByTestId('biomech-loop-apply-volume'));
    const appliedVol = JSON.parse(localStorage.getItem('he_planner_apply') || 'null');
    expect(appliedVol?.kind).toBe('volume');
    expect(Object.keys(appliedVol?.data?.sets ?? {}).length).toBeGreaterThan(0);
    // Экспорт CSV/PDF не падает.
    fireEvent.click(container.querySelector('[data-biomech-section="video"]')!);
    fireEvent.click(screen.getByTestId('biomech-export-csv'));
    fireEvent.click(screen.getByTestId('biomech-export-pdf'));
    await waitFor(() => expect(screen.getByText(/Экспорт (CSV|PDF) выполнен|Ошибка экспорта/)).toBeTruthy());
  });

  it('live VBT / dual projection cards are present and degrade honestly without camera in jsdom', () => {
    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(container.querySelector('[data-biomech-section="video"]')!);
    expect(screen.getByTestId('biomech-dual-card')).toBeTruthy();
    expect(screen.getByTestId('biomech-live-card')).toBeTruthy();
    fireEvent.click(screen.getByTestId('biomech-live-toggle'));
    expect(screen.getByTestId('biomech-live-msg').textContent).toMatch(/Камера недоступна/);
    expect(container.querySelector('[data-testid="biomech-live-hud"]')).toBeNull();
  });

  it('custom exercise builder saves a local preset; phase controls work', () => {
    const { container } = render(<BiomechanicsLabHub />);
    // Конструктор и таймлайн упражнения — в режиме «Упражнение · 3D-симулятор».
    fireEvent.click(screen.getByTestId('biomech-sim-mode-exercise'));
    const baseCount = container.querySelectorAll('[data-biomech-exercise]').length;
    const nameInput = screen.getByLabelText('Название пресета') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Гакк-машина 45 тест' } });
    fireEvent.click(screen.getByTestId('biomech-custom-save'));
    expect(screen.getByText(/Пользовательский пресет сохранён локально/)).toBeTruthy();
    expect(localStorage.getItem('he_biomech_custom_exercises_v1')).toContain('Гакк-машина 45 тест');
    expect(container.querySelectorAll('[data-biomech-exercise]').length).toBe(baseCount + 1);
    const play = screen.getByTestId('biomech-play');
    fireEvent.click(play);
    expect(play.textContent).toContain('Пауза');
    fireEvent.click(play);
    expect(play.textContent).toContain('Воспроизвести');
  });

  it('останавливает таймер фазы при уходе из секции sim и не тикает вне неё', () => {
    vi.useFakeTimers();
    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(screen.getByTestId('biomech-sim-mode-exercise'));
    fireEvent.click(screen.getByTestId('biomech-play'));
    const range = screen.getByTestId('biomech-phase') as HTMLInputElement;
    act(() => {
      vi.advanceTimersByTime(500);
    });
    const phaseInSim = Number(range.value);
    expect(phaseInSim).toBeGreaterThan(0);

    fireEvent.click(container.querySelector('[data-biomech-section="diary"]')!);
    expect(screen.queryByTestId('biomech-phase')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(3000);
    });

    // Возврат в sim: пока секция была размонтирована, phase не менялся.
    fireEvent.click(container.querySelector('[data-biomech-section="sim"]')!);
    const rangeBack = screen.getByTestId('biomech-phase') as HTMLInputElement;
    expect(Number(rangeBack.value)).toBe(phaseInSim);
  });

  it('сбрасывает immersive при переключении exercise → fullbody, чтобы не остаться без кнопки выхода', () => {
    render(<BiomechanicsLabHub />);
    const hub = screen.getByTestId('biomechanics-lab-hub');
    fireEvent.click(screen.getByTestId('biomech-sim-mode-exercise'));
    fireEvent.click(screen.getByTestId('biomech-fullscreen'));
    expect(hub.style.position).toBe('fixed');

    fireEvent.click(screen.getByTestId('biomech-sim-mode-fullbody'));
    expect(screen.getByTestId('biomech-motion-sim')).toBeTruthy();
    expect(screen.queryByTestId('biomech-fullscreen')).toBeNull();
    expect(hub.style.position).not.toBe('fixed');
  });

  it('2-фото скан использует detectForVideo (не detect), строит карточку и сбрасывает input для повторного выбора', async () => {
    const detectForVideoMock = vi.fn().mockResolvedValue({ landmarks: [makeScanLandmarks()] });
    const detectMock = vi.fn();
    poseMock.getPoseLandmarker.mockResolvedValue({ detectForVideo: detectForVideoMock, detect: detectMock });
    vi.stubGlobal('Image', createFakeImage('load'));
    stubCanvas2d();
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:scan-front');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const { container, unmount } = render(<BiomechanicsLabHub />);
    fireEvent.click(container.querySelector('[data-biomech-section="match"]')!);
    const frontInput = screen.getByLabelText(/Фронтальное фото/) as HTMLInputElement;
    const sideInput = screen.getByLabelText(/Фото сбоку/) as HTMLInputElement;
    expect(frontInput.type).toBe('file');
    expect(sideInput.type).toBe('file');
    // Непустое значение файлового инпута: после чтения файла оно должно сброситься.
    Object.defineProperty(frontInput, 'value', {
      configurable: true,
      writable: true,
      value: 'C:\\fakepath\\front.jpg',
    });
    const file = new File(['fake-jpeg'], 'front.jpg', { type: 'image/jpeg' });
    fireEvent.change(frontInput, { target: { files: [file] } });

    await waitFor(() => expect(screen.getByTestId('biomech-archetype-card')).toBeTruthy(), { timeout: 3000 });
    expect(detectForVideoMock).toHaveBeenCalledTimes(1);
    expect(detectMock).not.toHaveBeenCalled();
    expect(poseMock.nextPoseTimestampMs).toHaveBeenCalled();
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:scan-front');
    expect(frontInput.value).toBe('');
    expect(screen.getByTestId('biomech-archetype-card').textContent).toContain('Femur / Torso');
    expect(screen.getByText(/Архетип:/)).toBeTruthy();
    unmount();
  });

  it('2-фото скан: зависшее изображение получает таймаут 10 с, статус не зависает, objectURL освобождается', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('Image', createFakeImage('hang'));
    stubCanvas2d();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:scan-hang');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(container.querySelector('[data-biomech-section="match"]')!);
    const input = screen.getByLabelText(/Фронтальное фото/) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'hang.jpg', { type: 'image/jpeg' })] } });
    expect(screen.getByText(/Распознавание пропорций/)).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_999);
      await Promise.resolve();
    });
    expect(screen.getByText(/Распознавание пропорций/)).toBeTruthy();
    expect(poseMock.getPoseLandmarker).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.queryByText(/Распознавание пропорций/)).toBeNull();
    expect(screen.getByText(/Поза не распознана на фото/)).toBeTruthy();
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:scan-hang');
    expect(poseMock.getPoseLandmarker).not.toHaveBeenCalled();
  });

  it('2-фото скан: битое фото даёт честный отказ и освобождает objectURL', async () => {
    vi.stubGlobal('Image', createFakeImage('error'));
    stubCanvas2d();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:scan-broken');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(container.querySelector('[data-biomech-section="match"]')!);
    const input = screen.getByLabelText(/Фронтальное фото/) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'broken.jpg', { type: 'image/jpeg' })] } });

    await waitFor(() => expect(screen.getByText(/Поза не распознана на фото/)).toBeTruthy());
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:scan-broken');
    expect(poseMock.getPoseLandmarker).not.toHaveBeenCalled();
  });

  it('2-фото скан: новый выбор отменяет прежний, а ответ после unmount не обновляет состояние', async () => {
    const resolvers: Array<(value: unknown) => void> = [];
    const detectForVideoMock = vi.fn(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    poseMock.getPoseLandmarker.mockResolvedValue({ detectForVideo: detectForVideoMock });
    vi.stubGlobal('Image', createFakeImage('load'));
    stubCanvas2d();
    let urlSeq = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:scan-${++urlSeq}`);
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const { container, unmount } = render(<BiomechanicsLabHub />);
    fireEvent.click(container.querySelector('[data-biomech-section="match"]')!);
    const input = screen.getByLabelText(/Фронтальное фото/) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['a'], 'front-a.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(detectForVideoMock).toHaveBeenCalledTimes(1));
    fireEvent.change(input, { target: { files: [new File(['b'], 'front-b.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(detectForVideoMock).toHaveBeenCalledTimes(2));
    expect(resolvers.length).toBe(2);

    // Запоздний ответ отменённого скана не строит карточку и не меняет статус.
    await act(async () => {
      resolvers[0]({ landmarks: [makeScanLandmarks()] });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.queryByTestId('biomech-archetype-card')).toBeNull();
    expect(screen.getByText(/Распознавание пропорций/)).toBeTruthy();
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:scan-1');

    // Уход с экрана: поздний ответ второго скана освобождает objectURL и не пишет state.
    unmount();
    await act(async () => {
      resolvers[1]({ landmarks: [makeScanLandmarks()] });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:scan-2');
  });

  it('«Точки настройки»: слайдеры, постановка/гриф/ротация/источник нагрузки/экипировка/бар и «Применить каблук»', () => {
    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(screen.getByTestId('biomech-sim-mode-exercise'));

    // Блок «Точки настройки» раскрыт по умолчанию; кнопка сворачивает и возвращает его.
    expect(screen.getByText('Точки настройки и антропометрия')).toBeTruthy();
    const setupToggle = screen.getByRole('button', { name: '⚙ Точки настройки' });
    fireEvent.click(setupToggle);
    expect(screen.queryByText('Точки настройки и антропометрия')).toBeNull();
    fireEvent.click(setupToggle);
    expect(screen.getByText('Точки настройки и антропометрия')).toBeTruthy();

    const slider = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
    const rowText = (input: HTMLInputElement) => input.parentElement?.textContent ?? '';

    const load = slider('Вес снаряда');
    fireEvent.change(load, { target: { value: '200' } });
    expect(load.value).toBe('200');
    expect(rowText(load)).toMatch(/200\s*кг/);

    const heel = slider('Высота каблука');
    fireEvent.change(heel, { target: { value: '2.5' } });
    expect(heel.value).toBe('2.5');
    expect(rowText(heel)).toMatch(/2\.5\s*см/);

    const flare = slider('Угол носков');
    fireEvent.change(flare, { target: { value: '30' } });
    expect(rowText(flare)).toContain('30°');

    const incline = slider('Наклон скамьи');
    fireEvent.change(incline, { target: { value: '30' } });
    expect(rowText(incline)).toContain('30°');

    const grip = slider('Ширина хвата');
    fireEvent.change(grip, { target: { value: '80' } });
    expect(rowText(grip)).toContain('80 см');

    const ankle = slider('Дорсифлексия');
    fireEvent.change(ankle, { target: { value: '15' } });
    expect(rowText(ankle)).toContain('15°');

    const hip = slider('Сгибание ТБС');
    fireEvent.change(hip, { target: { value: '130' } });
    expect(rowText(hip)).toContain('130°');

    const thoracic = slider('Мобильность грудного отдела');
    fireEvent.change(thoracic, { target: { value: '155' } });
    expect(rowText(thoracic)).toContain('155°');

    // Постановка, гриф, ротация предплечья.
    fireEvent.click(screen.getByRole('button', { name: 'Узкая' }));
    fireEvent.click(screen.getByRole('button', { name: 'Широкая' }));
    fireEvent.click(screen.getByRole('button', { name: 'Задние дельты (Low-Bar)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Супинация' }));
    fireEvent.click(screen.getByRole('button', { name: 'Пронация' }));
    fireEvent.click(screen.getByRole('button', { name: 'Нейтраль' }));

    // Источник нагрузки: появление/скрытие точки ролика и пересчёт X/Y.
    fireEvent.click(screen.getByRole('button', { name: 'Трос / блок' }));
    expect(screen.getByText(/Точка ролика\/оси/)).toBeTruthy();
    const pulleyX = slider('Ролик X');
    const pulleyY = slider('Ролик Y');
    fireEvent.change(pulleyX, { target: { value: '10' } });
    fireEvent.change(pulleyY, { target: { value: '120' } });
    expect(screen.getByText(/Точка ролика\/оси/).textContent).toContain('X 10, Y 120');
    fireEvent.click(screen.getByRole('button', { name: 'Рычажный тренажёр' }));
    fireEvent.click(screen.getByRole('button', { name: 'Свободный вес' }));
    expect(screen.queryByLabelText('Ролик X')).toBeNull();

    // Экипировка: пояс снижает компрессию L4–L5; наколенники/лямки переключаются.
    const metricValue = (label: string) => screen.getByText(label).parentElement?.textContent ?? '';
    const compressionBefore = metricValue('L4–L5 компрессия');
    fireEvent.click(screen.getByRole('button', { name: 'Тяжелоатлетический пояс' }));
    const compressionAfter = metricValue('L4–L5 компрессия');
    expect(compressionBefore).not.toBe(compressionAfter);
    fireEvent.click(screen.getByRole('button', { name: 'Наколенники/бинты' }));
    fireEvent.click(screen.getByRole('button', { name: 'Кистевые лямки' }));

    // Тип грифа: whip-поправка появляется на 200 кг и обнуляется на жёстком грифе.
    const whipValue = () =>
      (screen.getByText('Bar Whip поправка').parentElement?.textContent ?? '').replace('Bar Whip поправка', '').trim();
    expect(whipValue()).toBe('0 см');
    fireEvent.click(screen.getByRole('button', { name: 'Тяговый гриф (whip)' }));
    expect(parseFloat(whipValue())).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Жёсткий пауэрлифтерский' }));
    expect(whipValue()).toBe('0 см');
    fireEvent.click(screen.getByRole('button', { name: 'Тяжелоатлетический' }));

    // «Применить каблук»: IK-солвер показывает минимальный каблук и ставит его в слайдер (шаг 0.5 см).
    const applyHeel = screen.getByRole('button', { name: /^Применить каблук/ });
    const minHeel = parseFloat((applyHeel.textContent ?? '').replace(/^Применить каблук\s*/, ''));
    expect(minHeel).toBeGreaterThan(0);
    fireEvent.click(applyHeel);
    const expectedHeel = Math.min(3.5, Math.max(0, Math.round(minHeel * 2) / 2));
    expect(Number(heel.value)).toBe(expectedHeel);

    // Сводка What-If отражает изменённые настройки (вес, каблук, постановка, гриф).
    fireEvent.click(container.querySelector('[data-biomech-section="optimize"]')!);
    const summary = screen.getByText(/Текущее:/).textContent ?? '';
    expect(summary).toContain('вес 200 кг');
    expect(summary).toContain(`каблук ${expectedHeel} см`);
    expect(summary).toContain('постановка WIDE');
    expect(summary).toContain('гриф LOW_BAR');
  });

  it('каталог упражнений: переключение, Heatmap → карточка пучка → «Закрыть», экспорт JSON и удаление пресета', async () => {
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:catalog-export');
    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(screen.getByTestId('biomech-sim-mode-exercise'));

    const squatBtn = container.querySelector(
      '[data-biomech-exercise="barbell_back_squat_high_bar"]',
    ) as HTMLButtonElement;
    expect(squatBtn.getAttribute('aria-pressed')).toBe('true');
    const benchBtn = container.querySelector('[data-biomech-exercise="barbell_bench_press_flat"]') as HTMLButtonElement;
    fireEvent.click(benchBtn);
    expect(benchBtn.getAttribute('aria-pressed')).toBe('true');
    expect(squatBtn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getAllByText(/Жим штанги лёжа/).length).toBeGreaterThan(0);

    const deadBtn = container.querySelector('[data-biomech-exercise="conventional_deadlift"]') as HTMLButtonElement;
    fireEvent.click(deadBtn);
    expect(deadBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getAllByText(/Классическая становая тяга/).length).toBeGreaterThan(0);

    // Heatmap пучков: выбор открывает карточку, «Закрыть» закрывает, смена упражнения сбрасывает выбор.
    const bundleButtons = container.querySelectorAll('[data-biomech-bundle]');
    expect(bundleButtons.length).toBeGreaterThan(0);
    fireEvent.click(bundleButtons[0] as HTMLButtonElement);
    const card = screen.getByTestId('biomech-bundle-card');
    expect(card.textContent).toContain('Вклад в момент');
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(screen.queryByTestId('biomech-bundle-card')).toBeNull();
    fireEvent.click(bundleButtons[1] as HTMLButtonElement);
    expect(screen.getByTestId('biomech-bundle-card')).toBeTruthy();
    fireEvent.click(container.querySelector('[data-biomech-exercise="snatch"]')!);
    expect(screen.queryByTestId('biomech-bundle-card')).toBeNull();

    // Экспорт JSON каталога: shareBiomechFile формирует application/json-блоб и инициирует скачивание.
    fireEvent.click(screen.getByTestId('biomech-catalog-export'));
    await waitFor(() => expect(createUrl).toHaveBeenCalled());
    const exported = createUrl.mock.calls.at(-1)?.[0] as Blob;
    expect(exported.type).toBe('application/json');
    expect(exported.size).toBeGreaterThan(100);
    expect(anchorClick).toHaveBeenCalled();

    // Конструктор: сохранение и удаление пользовательского пресета.
    const countBefore = container.querySelectorAll('[data-biomech-exercise]').length;
    const nameInput = screen.getByLabelText('Название пресета') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Тестовый пресет WS-E2' } });
    fireEvent.click(screen.getByTestId('biomech-custom-save'));
    expect(screen.getByText(/Пользовательский пресет сохранён локально/)).toBeTruthy();
    expect(container.querySelectorAll('[data-biomech-exercise]').length).toBe(countBefore + 1);
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    expect(container.querySelectorAll('[data-biomech-exercise]').length).toBe(countBefore);
    expect(localStorage.getItem('he_biomech_custom_exercises_v1') ?? '').not.toContain('Тестовый пресет WS-E2');
  });

  it('exercise: фаза/скорость, Ghost, силы/траектория, режимы рендера, камера/слои и экспорт PDF/SVG', async () => {
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:sim-export');
    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(screen.getByTestId('biomech-sim-mode-exercise'));
    expect(screen.getByTestId('biomech-3d-fallback')).toBeTruthy();

    // Фаза и скорость.
    const phase = screen.getByTestId('biomech-phase') as HTMLInputElement;
    fireEvent.click(screen.getByRole('button', { name: 'Яма 50%' }));
    expect(Number(phase.value)).toBe(50);
    fireEvent.click(screen.getByRole('button', { name: /−1%/ }));
    expect(Number(phase.value)).toBe(49);
    fireEvent.click(screen.getByRole('button', { name: /\+1%/ }));
    expect(Number(phase.value)).toBe(50);
    fireEvent.click(screen.getByRole('button', { name: '0.25x' }));
    fireEvent.click(screen.getByRole('button', { name: '1x' }));

    // Ghost: сначала пусто → «Призрак» выключен; фиксация позы А включает сравнение, очистка убирает.
    const ghostToggle = screen.getByRole('button', { name: 'Призрак' }) as HTMLButtonElement;
    expect(ghostToggle.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Зафиксировать Позу А/ }));
    expect(ghostToggle.disabled).toBe(false);
    fireEvent.change(phase, { target: { value: '25' } });
    expect(screen.getByText(/Ghost: Δ плеча ТБС/)).toBeTruthy();
    fireEvent.click(ghostToggle);
    fireEvent.click(screen.getByRole('button', { name: 'Очистить призрак' }));
    expect(screen.queryByRole('button', { name: 'Очистить призрак' })).toBeNull();
    expect(ghostToggle.disabled).toBe(true);

    // Силы / траектория и режимы рендера (aria-pressed).
    fireEvent.click(screen.getByRole('button', { name: 'Силы' }));
    fireEvent.click(screen.getByRole('button', { name: 'Траектория' }));
    const modeBtn = (name: string) => screen.getByRole('button', { name });
    expect(modeBtn('Мышцы и пучки (PBR)').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(modeBtn('Комбинированный + силы'));
    expect(modeBtn('Комбинированный + силы').getAttribute('aria-pressed')).toBe('true');
    expect(modeBtn('Мышцы и пучки (PBR)').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(modeBtn('3D-скелет и суставы'));
    expect(modeBtn('3D-скелет и суставы').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(modeBtn('CAD-схема'));
    expect(modeBtn('CAD-схема').getAttribute('aria-pressed')).toBe('true');

    // Пресеты камеры и слои (в jsdom без WebGL — переключение состояния без падения).
    for (const preset of ['Фронтальная', '3/4', 'Сзади', 'Сагиттальная']) {
      fireEvent.click(screen.getByRole('button', { name: preset }));
    }
    for (const layer of ['Кожа', 'Поверхностные', 'Глубокие', 'Скелет']) {
      fireEvent.click(screen.getByRole('button', { name: layer }));
    }

    // Экспорт PDF и SVG профиля: формируются локальные файлы (blob + download), без ошибок.
    fireEvent.click(screen.getByRole('button', { name: 'PDF профиль' }));
    await waitFor(() => expect(screen.getByText(/Отчёт PDF сформирован локально/)).toBeTruthy(), {
      timeout: 5000,
    });
    const pdfBlob = createUrl.mock.calls.at(-1)?.[0] as Blob;
    expect(pdfBlob.type).toBe('application/pdf');
    expect(pdfBlob.size).toBeGreaterThan(100);
    expect(downloads).toContain('biomech_barbell_back_squat_high_bar_profile.pdf');

    fireEvent.click(screen.getByRole('button', { name: 'SVG профиль' }));
    await waitFor(() => expect(screen.getByText(/Отчёт SVG сформирован локально/)).toBeTruthy(), {
      timeout: 5000,
    });
    const svgBlob = createUrl.mock.calls.at(-1)?.[0] as Blob;
    expect(svgBlob.type).toBe('image/svg+xml');
    expect(svgBlob.size).toBeGreaterThan(100);
    expect(downloads).toContain('biomech_barbell_back_squat_high_bar_profile.svg');
    expect(container.textContent).not.toMatch(/Ошибка экспорта/);
  });

  it('дневник/What-If/Safe Zone/матчмейкер: Golden, удаление, сравнение, синк, бэкап, what-if apply, лимиты и переход в симулятор', async () => {
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:backup-json');
    const exercise = getExerciseBySlug('barbell_back_squat_high_bar')!;
    expect(exercise).toBeTruthy();
    const makeResult = (score: number) => ({
      frames: [
        { tMs: 0, phasePct: 0, barXCm: 0, barYCm: 0, angles: { KNEE: 95 }, activations: { quadriceps_femoris: 0.4 } },
        {
          tMs: 400,
          phasePct: 50,
          barXCm: 0.2,
          barYCm: 1,
          angles: { KNEE: 120 },
          activations: { quadriceps_femoris: 0.85 },
        },
        {
          tMs: 800,
          phasePct: 100,
          barXCm: 0.1,
          barYCm: 0,
          angles: { KNEE: 95 },
          activations: { quadriceps_femoris: 0.3 },
        },
      ],
      score: { total: score, components: { depth: 90 } },
      defects: [],
      vbt: {
        meanConcentricVelocityMps: 0.45,
        peakConcentricVelocityMps: 0.62,
        velocityLossPct: 6,
        estimated1RMKg: 120,
        rirEstimate: 2,
        reps: [
          {
            repIndex: 1,
            startMs: 0,
            bottomMs: 300,
            endMs: 780,
            eccentricMs: 300,
            pauseBottomMs: 40,
            concentricMs: 440,
            mcvMps: 0.45,
            pcvMps: 0.62,
            peakPowerW: 350,
            stickingPointPct: 35,
            barDriftCm: 2.4,
          },
        ],
      },
      bilateral: { asymmetryPct: 4 },
      cop: { heelPct: 45, toePct: 55 },
      verdict: { plus: 'Глубина достаточная', loss: 'Темп ровный', cue: 'Держите корпус' },
    });
    const now = Date.now();
    saveAnalysisSession({
      result: makeResult(84) as any,
      exercise,
      videoLocalUri: 'demo://ws-e2-a',
      plane: 'SAGITTAL',
      discipline: 'BODYBUILDING',
      loadWeightKg: 100,
      createdAt: now - 10_000,
      id: 'ws_e2_ses_a',
    });
    saveAnalysisSession({
      result: makeResult(91) as any,
      exercise,
      videoLocalUri: 'demo://ws-e2-b',
      plane: 'SAGITTAL',
      discipline: 'BODYBUILDING',
      loadWeightKg: 110,
      createdAt: now - 2_000,
      id: 'ws_e2_ses_b',
    });

    const { container } = render(<BiomechanicsLabHub initialSection="diary" />);
    expect(screen.getByText(/Сессии биомеханики/).textContent).toContain('(2)');
    expect(screen.getByRole('img', { name: 'Оценка техники по сессиям' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'MCV по сессиям, м/с' })).toBeTruthy();

    // Сравнение «До / После» (DTW): обе кнопки выбирают сессии, появляется дельта.
    fireEvent.click(screen.getByRole('button', { name: /^До:/ }));
    fireEvent.click(screen.getByRole('button', { name: /^После:/ }));
    expect(screen.getByText(/Δ оценки/).textContent).toContain('+7');

    // Golden Reference: закрепление, снятие, повторное закрепление и удаление сессии.
    fireEvent.click(screen.getByTestId('biomech-golden-ws_e2_ses_a'));
    expect(screen.getByText(/Подход закреплён как личный «Золотой эталон»/)).toBeTruthy();
    expect(screen.getByText('ws_e2_ses_a')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Снять золотой эталон' }));
    expect(screen.getByText('Золотой эталон снят.')).toBeTruthy();
    expect(screen.getByText('не закреплён')).toBeTruthy();
    fireEvent.click(screen.getByTestId('biomech-golden-ws_e2_ses_a'));
    fireEvent.click(screen.getByTestId('biomech-delete-ws_e2_ses_a'));
    expect(screen.getByText(/Сессии биомеханики/).textContent).toContain('(1)');
    expect(screen.queryByTestId('biomech-golden-ws_e2_ses_a')).toBeNull();
    expect(screen.getByText(/Сессия удалена из локального дневника/)).toBeTruthy();

    // Онлайн-слой: переключатели и локальная резервная копия JSON.
    const syncToggle = () => screen.getByRole('button', { name: /Онлайн-слой:/ });
    expect(syncToggle().textContent).toContain('ВЫКЛ');
    fireEvent.click(syncToggle());
    expect(screen.getByText(/Онлайн-слой включён/)).toBeTruthy();
    expect(syncToggle().textContent).toContain('ВКЛ');
    fireEvent.click(syncToggle());
    expect(screen.getByText(/Онлайн-слой выключен/)).toBeTruthy();
    const backupToggle = () => screen.getByRole('button', { name: /Видео-бэкап:/ });
    expect(backupToggle().textContent).toContain('запрещён');
    fireEvent.click(backupToggle());
    expect(backupToggle().textContent).toContain('разрешён');
    fireEvent.click(screen.getByRole('button', { name: 'Резервная копия JSON' }));
    await waitFor(() => expect(createUrl).toHaveBeenCalled());
    const backupBlob = createUrl.mock.calls.at(-1)?.[0] as Blob;
    expect(backupBlob.type).toBe('application/json');
    expect(backupBlob.size).toBeGreaterThan(50);
    expect(anchorClick).toHaveBeenCalled();

    // What-If: цели, запуск, применение лучшей конфигурации и Ghost.
    fireEvent.click(container.querySelector('[data-biomech-section="optimize"]')!);
    for (const goal of ['Максимум ягодичных', 'Минимум сдвига L4–L5', 'Разгрузить колено', 'Максимум мощности']) {
      fireEvent.click(screen.getByRole('button', { name: goal }));
    }
    fireEvent.click(screen.getByTestId('biomech-whatif-run'));
    await waitFor(() => expect(screen.getByTestId('biomech-whatif-result')).toBeTruthy(), { timeout: 10000 });
    expect(screen.getByTestId('biomech-whatif-apply')).toBeTruthy();
    expect((screen.getByTestId('biomech-whatif-result').textContent ?? '').length).toBeGreaterThan(10);
    fireEvent.click(screen.getByTestId('biomech-whatif-apply'));
    expect(screen.getByTestId('biomech-whatif-result').textContent).toContain('Лучшая конфигурация применена');

    // Safe Zone: слайдеры лимитов и переключатели режима/зон.
    const shearSlider = screen.getByLabelText('Предел сдвига Safe Zone') as HTMLInputElement;
    fireEvent.change(shearSlider, { target: { value: '800' } });
    expect(shearSlider.value).toBe('800');
    expect(screen.getByText(/Активные лимиты/).textContent).toContain('сдвиг ≤ 800');
    const kneeSlider = screen.getByLabelText('Предел сгибания колена') as HTMLInputElement;
    fireEvent.change(kneeSlider, { target: { value: '80' } });
    expect(kneeSlider.value).toBe('80');
    expect(screen.getByText(/Активные лимиты/).textContent).toContain('сгибание колена ≤ 80');
    const safeToggle = () => screen.getByRole('button', { name: /Режим Safe Zone:/ });
    expect(safeToggle().textContent).toContain('ВЫКЛ');
    fireEvent.click(safeToggle());
    expect(safeToggle().textContent).toContain('ВКЛ');
    fireEvent.click(screen.getByTestId('biomech-rehab-PATELLOFEMORAL'));
    fireEvent.click(screen.getByTestId('biomech-rehab-KNEE'));

    // Матчмейкер: смена целевого пучка и «Открыть в симуляторе» с Ghost после What-If.
    fireEvent.click(container.querySelector('[data-biomech-section="match"]')!);
    expect(screen.getByText(/Целевой пучок:/).textContent).toContain('Латеральная широкая мышца');
    fireEvent.click(container.querySelector('[data-biomech-target="rectus_femoris"]')!);
    expect(screen.getByText(/Целевой пучок:/).textContent).toContain('Прямая мышца бедра');
    const openInSim = screen.getAllByRole('button', { name: 'Открыть в симуляторе' });
    expect(openInSim.length).toBeGreaterThan(0);
    fireEvent.click(openInSim[0]);
    expect(container.querySelector('[data-biomech-section="sim"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('biomech-motion-sim')).toBeTruthy();
    // Ghost, зафиксированный What-If, доступен в режиме упражнения.
    fireEvent.click(screen.getByTestId('biomech-sim-mode-exercise'));
    expect(screen.getByRole('button', { name: 'Очистить призрак' })).toBeTruthy();
  });

  it('EN экспорт профиля (SVG/PDF): английский отчёт без кириллицы; возврат RU — прежний русский профиль', async () => {
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:profile-en');
    const readBlobText = async (blob: Blob): Promise<string> => {
      if (typeof blob.text === 'function') return blob.text();
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob);
      });
    };
    setLocale('en');
    render(<BiomechanicsLabHub />);
    fireEvent.click(screen.getByTestId('biomech-sim-mode-exercise'));

    fireEvent.click(screen.getByRole('button', { name: 'SVG profile' }));
    await waitFor(() => expect(screen.getByText(/Report SVG generated locally \(offline\)/)).toBeTruthy(), {
      timeout: 5000,
    });
    const svgBlobEn = createUrl.mock.calls.at(-1)?.[0] as Blob;
    expect(svgBlobEn.type).toBe('image/svg+xml');
    const svgEn = await readBlobText(svgBlobEn);
    expect(svgEn).toContain('Biomechanics profile · Barbell Back Squat (High-Bar)');
    expect(svgEn).toContain('Bodybuilding (BB)');
    expect(svgEn).toContain('Coach verdict');
    expect(svgEn).toMatch(/No obvious losses|Loss in the “|No critical defects found/);
    expect(svgEn).not.toMatch(/[А-Яа-яЁё]/);
    expect(downloads).toContain('biomech_barbell_back_squat_high_bar_profile.svg');

    // PDF в EN строится из того же локализованного summary (ASCII-транслитерация): blob создан и скачан.
    fireEvent.click(screen.getByRole('button', { name: 'PDF profile' }));
    await waitFor(() => expect(screen.getByText(/Report PDF generated locally \(offline\)/)).toBeTruthy(), {
      timeout: 5000,
    });
    const pdfBlobEn = createUrl.mock.calls.at(-1)?.[0] as Blob;
    expect(pdfBlobEn.type).toBe('application/pdf');
    expect(pdfBlobEn.size).toBeGreaterThan(100);
    expect(downloads).toContain('biomech_barbell_back_squat_high_bar_profile.pdf');
    const pdfEn = await readBlobText(pdfBlobEn);
    expect(pdfEn).toContain('Biomechanics profile - Barbell Back Squat');

    // Возврат RU: прежний заголовок/дисциплина/кириллица.
    act(() => setLocale('ru'));
    fireEvent.click(screen.getByRole('button', { name: 'SVG профиль' }));
    await waitFor(() => expect(screen.getByText(/Отчёт SVG сформирован локально/)).toBeTruthy(), { timeout: 5000 });
    const svgBlobRu = createUrl.mock.calls.at(-1)?.[0] as Blob;
    const svgRu = await readBlobText(svgBlobRu);
    expect(svgRu).toContain('Биомеханический профиль · Приседания со штангой на спине (High-Bar)');
    expect(svgRu).toContain('BODYBUILDING');
    expect(svgRu).toContain('Вердикт тренера');
    expect(svgRu).toMatch(/[А-Яа-яЁё]/);
    expect(svgRu).not.toContain('Biomechanics profile');
  });

  it('EN дневник/сравнение: name_en упражнения каталога в строках сессий и кнопках «До/После»; RU-возврат — name_ru', () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const exercise = getExerciseBySlug('barbell_back_squat_high_bar')!;
    expect(exercise.name_ru).toContain('Приседания');
    expect(exercise.name_en).toBe('Barbell Back Squat (High-Bar)');
    const makeResult = (score: number) => ({
      frames: [
        { tMs: 0, phasePct: 0, barXCm: 0, barYCm: 0, angles: { KNEE: 95 }, activations: { quadriceps_femoris: 0.4 } },
        {
          tMs: 400,
          phasePct: 50,
          barXCm: 0.2,
          barYCm: 1,
          angles: { KNEE: 120 },
          activations: { quadriceps_femoris: 0.85 },
        },
        {
          tMs: 800,
          phasePct: 100,
          barXCm: 0.1,
          barYCm: 0,
          angles: { KNEE: 95 },
          activations: { quadriceps_femoris: 0.3 },
        },
      ],
      score: { total: score, components: { depth: 90 } },
      defects: [],
      vbt: {
        meanConcentricVelocityMps: 0.45,
        peakConcentricVelocityMps: 0.62,
        velocityLossPct: 6,
        estimated1RMKg: 120,
        rirEstimate: 2,
        reps: [
          {
            repIndex: 1,
            startMs: 0,
            bottomMs: 300,
            endMs: 780,
            eccentricMs: 300,
            pauseBottomMs: 40,
            concentricMs: 440,
            mcvMps: 0.45,
            pcvMps: 0.62,
            peakPowerW: 350,
            stickingPointPct: 35,
            barDriftCm: 2.4,
          },
        ],
      },
      bilateral: { asymmetryPct: 4 },
      cop: { heelPct: 45, toePct: 55 },
      verdict: { plus: 'Глубина достаточная', loss: 'Темп ровный', cue: 'Держите корпус' },
    });
    const now = Date.now();
    saveAnalysisSession({
      result: makeResult(84) as any,
      exercise,
      videoLocalUri: 'demo://ws-f-en-a',
      plane: 'SAGITTAL',
      discipline: 'BODYBUILDING',
      loadWeightKg: 100,
      createdAt: now - 10_000,
      id: 'ws_f_en_a',
    });
    saveAnalysisSession({
      result: makeResult(91) as any,
      exercise,
      videoLocalUri: 'demo://ws-f-en-b',
      plane: 'SAGITTAL',
      discipline: 'BODYBUILDING',
      loadWeightKg: 110,
      createdAt: now - 2_000,
      id: 'ws_f_en_b',
    });

    setLocale('en');
    render(<BiomechanicsLabHub initialSection="diary" />);
    const hub = () => screen.getByTestId('biomechanics-lab-hub').textContent ?? '';
    const textEn = hub();
    expect(textEn).toContain('Barbell Back Squat (High-Bar)');
    expect(textEn).not.toContain('Приседания со штангой на спине');
    expect(screen.getByRole('button', { name: /^Before:/ }).textContent).toContain('Barbell Back Squat (High-Bar)');
    expect(screen.getByRole('button', { name: /^After:/ }).textContent).toContain('Barbell Back Squat (High-Bar)');
    fireEvent.click(screen.getByRole('button', { name: /^Before:/ }));
    fireEvent.click(screen.getByRole('button', { name: /^After:/ }));
    expect(screen.getByText(/Δ score/).textContent).toContain('+7');

    // Live-возврат RU: дневник и кнопки сравнения снова показывают name_ru (как сохранено).
    act(() => setLocale('ru'));
    const textRu = hub();
    expect(textRu).toContain('Приседания со штангой на спине (High-Bar)');
    expect(textRu).not.toContain('Barbell Back Squat (High-Bar)');
    expect(screen.getByRole('button', { name: /^До:/ }).textContent).toContain(
      'Приседания со штангой на спине (High-Bar)',
    );
    expect(screen.getByRole('button', { name: /^После:/ }).textContent).toContain(
      'Приседания со штангой на спине (High-Bar)',
    );
    expect(screen.getByText(/Δ оценки/).textContent).toContain('+7');
  });

  it('EN дневник: custom/отсутствующий в каталоге exerciseId честно падает обратно на сохранённое имя', () => {
    const exercise = getExerciseBySlug('barbell_back_squat_high_bar')!;
    saveAnalysisSession({
      result: {
        frames: [
          { tMs: 0, phasePct: 0, barXCm: 0, barYCm: 0, angles: { KNEE: 95 }, activations: { quadriceps_femoris: 0.4 } },
          {
            tMs: 400,
            phasePct: 100,
            barXCm: 0,
            barYCm: 0,
            angles: { KNEE: 120 },
            activations: { quadriceps_femoris: 0.8 },
          },
        ],
        score: { total: 80, components: { depth: 90 } },
        defects: [],
        vbt: {
          meanConcentricVelocityMps: 0.45,
          peakConcentricVelocityMps: 0.62,
          velocityLossPct: 6,
          estimated1RMKg: 120,
          rirEstimate: 2,
          reps: [],
        },
        bilateral: { asymmetryPct: 4 },
        cop: { heelPct: 45, toePct: 55 },
        verdict: { plus: 'Глубина достаточная', loss: 'Темп ровный', cue: 'Держите корпус' },
      } as any,
      exercise: {
        ...exercise,
        id: 'custom_unknown_preset_x',
        slug: 'custom_unknown_preset_x',
        name_ru: 'Мой кастомный пресет',
      },
      videoLocalUri: 'demo://ws-f-en-custom',
      plane: 'SAGITTAL',
      discipline: 'BODYBUILDING',
      loadWeightKg: 90,
      createdAt: Date.now() - 1_000,
      id: 'ws_f_en_custom',
    });

    setLocale('en');
    render(<BiomechanicsLabHub initialSection="diary" />);
    const textEn = screen.getByTestId('biomechanics-lab-hub').textContent ?? '';
    // Каталог не знает custom id → в строке дневника остаётся сохранённое имя (честный fallback, EN не выдумывается).
    expect(textEn).toContain('Мой кастомный пресет ·');
    expect(textEn).not.toContain('Barbell Back Squat (High-Bar) ·');
  });
});

describe('ARM-биомеханика — данные вкладок «Армрестлинг» и «Армлифтинг»', () => {
  it('армрестлинг: техники/векторы/слабые точки/дриллы/упражнения согласованы с ARM-движками', () => {
    expect(ARM_WRESTLING_TECHNIQUES.map((t) => t.id)).toEqual(['hook', 'toproll', 'press']);
    expect(ARM_WRESTLING_VECTORS.map((v) => v.id).sort()).toEqual(
      [
        'back_pressure',
        'cup',
        'finger_containment',
        'pronation',
        'rising',
        'side_pressure',
        'supination',
        'wrist_extension',
      ].sort(),
    );
    for (const t of ARM_WRESTLING_TECHNIQUES) {
      expect(ARM_TECH_RU[t.id], t.id).toBeTruthy();
      expect(t.summaryRu.length).toBeGreaterThan(30);
      expect(t.vectors.length).toBeGreaterThan(0);
      for (const v of t.vectors)
        expect(
          ARM_WRESTLING_VECTORS.some((x) => x.id === v),
          v,
        ).toBe(true);
      for (const m of t.muscles) expect(ARM_MUSCLE_RU[m], m).toBeTruthy();
      for (const wp of t.weakPoints) {
        expect(ARM_BIOMECH[wp], wp).toBeTruthy();
        const [lo, hi] = ARM_BIOMECH[wp].angleRangeDeg;
        expect(isValidAngleForArmWeakPoint(wp, Math.floor((lo + hi) / 2)), wp).toBe(true);
        for (const exId of ARM_BIOMECH[wp].corrections) {
          expect(getArmExerciseById(exId), `${wp}: ${exId}`).toBeTruthy();
        }
      }
      for (const d of t.drillIds)
        expect(
          ARM_TECHNIQUE_DRILLS.some((x) => x.id === d),
          d,
        ).toBe(true);
    }
    for (const v of ARM_WRESTLING_VECTORS) {
      expect(v.cuesRu.length).toBeGreaterThan(0);
      expect(v.mistakesRu.length).toBeGreaterThan(0);
      for (const m of v.muscles) expect(ARM_MUSCLE_RU[m], `${v.id}: ${m}`).toBeTruthy();
      for (const wp of v.weakPoints) expect(ARM_BIOMECH[wp], `${v.id}: ${wp}`).toBeTruthy();
      expect(
        ARM_WRESTLING_TECHNIQUES.some((t) => t.vectors.includes(v.id)),
        `vector ${v.id} unused`,
      ).toBe(true);
    }
    // Все 12 мёртвых точек ARM_BIOMECH покрыты техниками.
    const covered = new Set(ARM_WRESTLING_TECHNIQUES.flatMap((t) => t.weakPoints));
    expect(covered.size).toBe(Object.keys(ARM_BIOMECH).length);
    // Каждое упражнение из всех corrections существует в ARM-каталоге.
    for (const wp of Object.keys(ARM_BIOMECH) as ArmWeakPoint[]) {
      for (const exId of ARM_BIOMECH[wp].corrections) {
        expect(getArmExerciseById(exId), `${wp}: ${exId}`).toBeTruthy();
      }
    }
    for (const n of [...ARM_WRESTLING_LEVERS, ...ARM_WRESTLING_SAFETY]) {
      expect(n.titleRu.length).toBeGreaterThan(3);
      expect(n.detailRu.length).toBeGreaterThan(30);
      expect(n.sourceRu.length).toBeGreaterThan(3);
      expect(`${n.titleRu} ${n.detailRu} ${n.cueRu} ${n.sourceRu}`).not.toMatch(/https?:\/\//i);
    }
    expect(ARM_WRESTLING_DISCLAIMER).toMatch(/не медицинский диагноз/);
  });

  it('армлифтинг: дисциплины/хваты/мышцы/упражнения валидны, форматы без движка честно пишут «нет данных»', () => {
    const ids = ARMLIFT_DISCIPLINES.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const need of [
      'rolling_thunder',
      'saxon_bar',
      'apollon_axle',
      'thick_bar_deadlift',
      'wrist_roller',
      'rim_lift',
      'two_hand_pinch',
      'stub',
    ]) {
      expect(ids, need).toContain(need);
    }
    for (const d of ARMLIFT_DISCIPLINES) {
      expect(ARMLIFT_CATEGORY_RU[d.category], `${d.id}: category`).toBeTruthy();
      expect(d.summaryRu.length, `${d.id}: summary`).toBeGreaterThan(20);
      expect(d.muscles.length, `${d.id}: muscles`).toBeGreaterThan(0);
      for (const m of d.muscles) expect(armliftMuscleRu(m), `${d.id}: ${m}`).not.toBe(m);
      expect(d.catalogExerciseIds.length, `${d.id}: catalog`).toBeGreaterThan(0);
      for (const exId of d.catalogExerciseIds) {
        expect(getArmExerciseById(exId), `${d.id}: ${exId}`).toBeTruthy();
      }
      if (d.engineId) {
        expect(ARMLIFT_FAILURES[d.engineId], `${d.id}: engineId ${d.engineId}`).toBeTruthy();
        expect(attemptTimelineFor(d.engineId).length, `${d.id}: timeline`).toBeGreaterThan(1);
      } else {
        expect(d.cuesRu && d.cuesRu.length, `${d.id}: cues`).toBeGreaterThan(0);
        expect(d.mistakesRu && d.mistakesRu.length, `${d.id}: mistakes`).toBeGreaterThan(0);
      }
    }
    // Форматы без движковых правил/норматива: wrist roller, rim lift, stub.
    expect(
      ARMLIFT_DISCIPLINES.filter((d) => !d.engineId)
        .map((d) => d.id)
        .sort(),
    ).toEqual(['rim_lift', 'stub', 'wrist_roller']);
    for (const id of ['wrist_roller', 'rim_lift', 'stub']) {
      expect(ARMLIFT_DISCIPLINES.find((d) => d.id === id)!.summaryRu, id).toMatch(/нет данных/);
    }
    // Шкалы: RT — IronMind WR, Saxon — внутренний ориентир (не WR).
    expect(platformWrKnown('rolling_thunder')).toBe(true);
    expect(platformIsInternal('rolling_thunder')).toBe(false);
    expect(platformWrKnown('saxon_bar')).toBe(true);
    expect(platformIsInternal('saxon_bar')).toBe(true);
    // 4 семейства хватов и мышцы резолвятся.
    expect(ARMLIFT_GRIP_TYPES.map((g) => g.id)).toEqual(['support', 'pinch', 'crush', 'wrist']);
    for (const g of ARMLIFT_GRIP_TYPES) {
      expect(g.cuesRu.length).toBeGreaterThan(0);
      expect(g.mistakesRu.length).toBeGreaterThan(0);
      for (const m of g.muscles) expect(armliftMuscleRu(m), `${g.id}: ${m}`).not.toBe(m);
    }
    for (const s of ARMLIFT_SAFETY) {
      expect(s.titleRu.length).toBeGreaterThan(3);
      expect(s.detailRu.length).toBeGreaterThan(30);
      expect(s.sourceRu.length).toBeGreaterThan(3);
      expect(`${s.titleRu} ${s.detailRu} ${s.cueRu} ${s.sourceRu}`).not.toMatch(/https?:\/\//i);
    }
    expect(ARMLIFT_DISCLAIMER).toMatch(/не медицинский диагноз/);
  });
});

describe('BiomechanicsLabHub — вкладки «Армрестлинг» и «Армлифтинг» (lazy, offline, a11y)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('«Армрестлинг»: техники, векторы и мышцы, слабые точки, углы и humerus-чек-лист', async () => {
    const { container } = render(<BiomechanicsLabHub />);
    const tab = container.querySelector('[data-biomech-section="wrestling"]') as HTMLButtonElement;
    expect(tab).not.toBeNull();
    fireEvent.click(tab);
    expect(tab.getAttribute('aria-pressed')).toBe('true');

    const panel = await screen.findByTestId('biomech-armwrestling-panel', undefined, { timeout: 10000 });
    expect(screen.queryByTestId('biomech-motion-sim')).toBeNull();
    expect(panel.textContent).toMatch(/АРМРЕСТЛИНГ/);
    expect(container.querySelector('[data-biomech-section="sim"]')?.getAttribute('aria-pressed')).toBe('false');

    // Техники hook / toproll / press; по умолчанию hook.
    const hook = screen.getByTestId('armw-technique-hook');
    expect(hook.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('armw-technique-toproll').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('armw-technique-press').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('armw-technique-detail').textContent).toContain('Крюк (hook)');
    expect(screen.getByTestId('armw-drill-hook_entry')).toBeTruthy();

    // 8 векторов и мышцы (из ARM_MUSCLE_RU).
    const vectorsCard = screen.getByTestId('armw-vectors-card').textContent ?? '';
    for (const id of [
      'cup',
      'pronation',
      'supination',
      'rising',
      'wrist_extension',
      'side_pressure',
      'back_pressure',
      'finger_containment',
    ]) {
      expect(screen.getByTestId(`armw-vector-${id}`), id).toBeTruthy();
    }
    for (const needle of [
      'Cupping',
      'Pronation',
      'Supination',
      'Rising',
      'Wrist extension',
      'Side pressure',
      'Back pressure',
    ]) {
      expect(vectorsCard).toContain(needle);
    }
    expect(vectorsCard).toContain(ARM_MUSCLE_RU.pronators);
    expect(vectorsCard).toContain(ARM_MUSCLE_RU.wrist_flexors);
    expect(vectorsCard).toContain(ARM_MUSCLE_RU.back_pressure);

    // Переключение техники: toproll → наружный рычаг + дрилл toproll; press → боковое давление.
    fireEvent.click(screen.getByTestId('armw-technique-toproll'));
    expect(screen.getByTestId('armw-technique-toproll').getAttribute('aria-pressed')).toBe('true');
    expect(hook.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('armw-technique-detail').textContent).toMatch(/Верх \(toproll\)/);
    expect(screen.getByTestId('armw-technique-detail').textContent).toMatch(/наружный рычаг/i);
    expect(screen.getByTestId('armw-drill-toproll')).toBeTruthy();
    fireEvent.click(screen.getByTestId('armw-technique-press'));
    expect(screen.getByTestId('armw-technique-detail').textContent).toMatch(/Пресс \(press\)/);
    expect(screen.getByTestId('armw-technique-detail').textContent).toMatch(/боковое давление/i);
    expect(screen.getByTestId('armw-drill-press')).toBeTruthy();

    // 12 слабых точек из ARM_BIOMECH с углами и упражнениями каталога.
    for (const wp of Object.keys(ARM_BIOMECH)) {
      expect(screen.getByTestId(`armw-wp-${wp}`), wp).toBeTruthy();
    }
    fireEvent.click(screen.getByTestId('armw-wp-pron_open'));
    expect(screen.getByTestId('armw-wp-pron_open').getAttribute('aria-pressed')).toBe('true');
    const wpDetail = screen.getByTestId('armw-wp-detail').textContent ?? '';
    expect(wpDetail).toContain(ARM_BIOMECH.pron_open.label);
    expect(wpDetail).toContain(`${ARM_BIOMECH.pron_open.angleRangeDeg[0]}–${ARM_BIOMECH.pron_open.angleRangeDeg[1]}°`);
    expect(wpDetail).toContain(getArmExerciseById('pronation_cable')!.name);
    expect(wpDetail).toMatch(/не норматив|Практика/);

    // Быстрый чек углов: 60° кисти вне 0–20° для cup_start; 100° локтя в 80–110° для sup_drag.
    fireEvent.change(screen.getByTestId('armw-angle-wrist'), { target: { value: '60' } });
    expect(screen.getByTestId('armw-angle-result-cup_start').textContent).toMatch(/вне/);
    fireEvent.change(screen.getByTestId('armw-angle-elbow'), { target: { value: '100' } });
    expect(screen.getByTestId('armw-angle-result-sup_drag').textContent).toMatch(/в диапазоне/);
    fireEvent.click(screen.getByTestId('armw-angle-reset'));
    expect(screen.queryByTestId('armw-angle-results')).toBeNull();

    // Чек-лист humerus: 5 пунктов × 2 кнопки; все «Ок» → 5/5; «Проблема» по оси → стоп.
    expect(screen.getByTestId('armw-humerus-checklist').querySelectorAll('button').length).toBe(
      HUMERUS_CHECKS.length * 2,
    );
    for (const c of HUMERUS_CHECKS) fireEvent.click(screen.getByTestId(`armw-humerus-${c.id}-pass`));
    expect(screen.getByTestId('armw-humerus-status').textContent).toMatch(/Чек-лист пройден: 5\/5/);
    fireEvent.click(screen.getByTestId('armw-humerus-axis-fail'));
    expect(screen.getByTestId('armw-humerus-status').textContent).toMatch(/стоп/i);
    expect(screen.getByTestId('armw-humerus-status').textContent).toContain(HUMERUS_CHECKS[0].label);

    // Профилактика (без диагнозов) и дисклеймер.
    for (const item of ARM_WRESTLING_SAFETY) {
      expect(screen.getByTestId(`armw-safety-${item.id}`).textContent).toContain(item.titleRu);
    }
    expect(screen.getByTestId('armw-lever-axis').textContent).toContain('PMID 42204597');
    expect(screen.getByTestId('armw-disclaimer').textContent).toContain(ARM_WRESTLING_DISCLAIMER);

    // Доступность/APK: все кнопки и поля ≥44px, нет select/checkbox/ссылок/внешних URL.
    for (const el of Array.from(panel.querySelectorAll('button, input'))) {
      expect(parseFloat((el as HTMLElement).style.minHeight), el.outerHTML.slice(0, 90)).toBeGreaterThanOrEqual(44);
    }
    for (const el of Array.from(panel.querySelectorAll('button[aria-pressed]'))) {
      expect(el.getAttribute('aria-pressed')).toMatch(/^(true|false)$/);
    }
    expect(panel.querySelector('a')).toBeNull();
    expect(panel.querySelector('select')).toBeNull();
    expect(panel.querySelector('input[type="checkbox"]')).toBeNull();
    expect(panel.innerHTML).not.toMatch(/https?:\/\//i);
    expect(panel.textContent).not.toMatch(/Math\.random|TODO|FIXME/);
  });

  it('«Армлифтинг»: дисциплины, WR/ориентир, фазы и фолы, калькулятор, рука, условия', async () => {
    const { container } = render(<BiomechanicsLabHub />);
    const tab = container.querySelector('[data-biomech-section="armlift"]') as HTMLButtonElement;
    expect(tab).not.toBeNull();
    fireEvent.click(tab);
    expect(tab.getAttribute('aria-pressed')).toBe('true');

    const panel = await screen.findByTestId('biomech-armlifting-panel', undefined, { timeout: 10000 });
    expect(screen.queryByTestId('biomech-motion-sim')).toBeNull();
    expect(panel.textContent).toMatch(/АРМЛИФТИНГ/);

    // Все дисциплины — кнопки с aria-pressed; по умолчанию Rolling Thunder.
    for (const d of ARMLIFT_DISCIPLINES) expect(screen.getByTestId(`armlift-disc-${d.id}`), d.id).toBeTruthy();
    expect(screen.getByTestId('armlift-disc-rolling_thunder').getAttribute('aria-pressed')).toBe('true');

    // Rolling Thunder: WR 130.5/77.2 из канона, правила, фазы, фолы.
    const refText = screen.getByTestId('armlift-reference').textContent ?? '';
    expect(refText).toContain(String(platformWrFor('rolling_thunder', 'male')));
    expect(refText).toContain(String(platformWrFor('rolling_thunder', 'female')));
    expect(refText).toMatch(/WR/);
    expect(refText).toMatch(/Мировой рекорд/);
    expect(screen.getByTestId('armlift-rule').textContent).toMatch(/Хват:/);
    expect(screen.getByTestId('armlift-phase-off_floor').textContent).toMatch(/Отрыв/);
    expect(screen.getByTestId('armlift-fault-thumbless').textContent).toMatch(/thumbless/i);
    expect(screen.getByTestId('armlift-muscle-finger_flexors').textContent).toMatch(/Сгибатели пальцев/);

    // Saxon Bar: внутренний ориентир (не WR).
    fireEvent.click(screen.getByTestId('armlift-disc-saxon_bar'));
    expect(screen.getByTestId('armlift-disc-saxon_bar').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('armlift-disc-rolling_thunder').getAttribute('aria-pressed')).toBe('false');
    const saxonRef = screen.getByTestId('armlift-reference').textContent ?? '';
    expect(saxonRef).toContain(String(platformWrFor('saxon_bar', 'male')));
    expect(saxonRef).toMatch(/ориентир/i);
    expect(saxonRef).toMatch(/не мировой рекорд/i);

    // Rim Lift: движка/норматива нет — честное «нет данных».
    fireEvent.click(screen.getByTestId('armlift-disc-rim_lift'));
    expect(screen.getByTestId('armlift-reference').textContent).toMatch(/нет данных/);
    expect(screen.getByTestId('armlift-disc-detail').textContent).toMatch(/нет данных/);
    expect(screen.getByTestId('armlift-disc-detail').textContent).toContain(getArmExerciseById('plate_pinch_1h')!.name);

    // Калькулятор на Rolling Thunder: 1ПМ по удержанию, % WR, попытки, кривая удержания, уровень.
    fireEvent.click(screen.getByTestId('armlift-disc-rolling_thunder'));
    fireEvent.change(screen.getByTestId('armlift-calc-weight'), { target: { value: '60' } });
    fireEvent.change(screen.getByTestId('armlift-calc-hold'), { target: { value: '10' } });
    const expected1rm = estimateGripMax(60, 10, 'rolling_thunder');
    expect(screen.getByTestId('armlift-calc-1rm').textContent).toContain(`${expected1rm} кг`);
    const expectedLevel = benchmarkFarmerHold(10);
    expect(expectedLevel).toBe('beginner');
    expect(screen.getByTestId('armlift-calc-level').textContent).toContain(ARMLIFT_LEVEL_RU[expectedLevel!]);
    const expectedPct = scorePlatform({
      implement: 'rolling_thunder',
      sex: 'male',
      attempts: [{ attempt: 1, weightKg: 60, success: true }],
    }).wrPct;
    expect(screen.getByTestId('armlift-calc-pct').textContent).toContain(`${expectedPct}%`);
    expect(screen.getByTestId('armlift-calc-pct').textContent).toMatch(/WR/);

    fireEvent.change(screen.getByTestId('armlift-calc-target'), { target: { value: '100' } });
    const expectedAttempts = planAttempts(100);
    expect(expectedAttempts).toEqual([90, 96, 102]);
    expect(screen.getByTestId('armlift-calc-attempts').textContent).toContain(`${expectedAttempts.join(' / ')} кг`);

    fireEvent.change(screen.getByTestId('armlift-calc-subhold'), { target: { value: '60' } });
    expect(screen.getByTestId('armlift-calc-curve').textContent).toContain(holdCurveFor(10, 60)!.note);

    // Рука: размах 18 см → текстовая поправка assessArmliftHand (не штраф к %WR).
    fireEvent.change(screen.getByTestId('armlift-hand-span'), { target: { value: '18' } });
    expect(screen.getByTestId('armlift-hand-note').textContent).toContain(
      assessArmliftHand({ implement: 'rolling_thunder', spanCm: 18 }).handNote,
    );

    // Условия замера: Saxon чистый → в зачёт; «диски не калиброваны» → тренировочный.
    fireEvent.click(screen.getByTestId('armlift-disc-saxon_bar'));
    expect(screen.getByTestId('armlift-conditions').textContent).toMatch(/чистые/i);
    fireEvent.click(screen.getByTestId('armlift-cond-uncalibrated'));
    expect(screen.getByTestId('armlift-cond-uncalibrated').getAttribute('aria-pressed')).toBe('true');
    const cond = assessArmliftConditions({ implement: 'saxon_bar', uncalibratedPlates: true });
    expect(cond.trainingOnly).toBe(true);
    expect(screen.getByTestId('armlift-conditions').textContent).toContain(cond.conditionsNote);
    fireEvent.click(screen.getByTestId('armlift-cond-chalk'));
    expect(screen.getByTestId('armlift-cond-chalk').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('armlift-cond-cold'));
    expect(screen.getByTestId('armlift-cond-cold').getAttribute('aria-pressed')).toBe('true');

    // Версия Rolling Thunder: по умолчанию «не знаю» → замер тренировочный; V3 переключается.
    fireEvent.click(screen.getByTestId('armlift-disc-rolling_thunder'));
    expect(screen.getByTestId('armlift-rt-unknown').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('armlift-rt-v3'));
    expect(screen.getByTestId('armlift-rt-v3').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('armlift-rt-unknown').getAttribute('aria-pressed')).toBe('false');

    // Хваты/мышцы предплечья, ключевые дисциплины, профилактика и дисклеймер.
    for (const g of ARMLIFT_GRIP_TYPES) expect(screen.getByTestId(`armlift-grip-${g.id}`), g.id).toBeTruthy();
    for (const needle of ['Rolling Thunder', 'Apollon Axle', 'Saxon Bar', 'Wrist Roller', 'Rim Lift', 'Stub']) {
      expect(panel.textContent).toContain(needle);
    }
    for (const s of ARMLIFT_SAFETY) {
      expect(screen.getByTestId(`armlift-safety-${s.id}`).textContent).toContain(s.titleRu);
    }
    expect(screen.getByTestId('armlift-lms-rules').textContent).toMatch(/60с|минут/i);
    expect(screen.getByTestId('armlift-disclaimer').textContent).toContain(ARMLIFT_DISCLAIMER);

    // Доступность/APK: все кнопки и поля ≥44px, нет select/checkbox/ссылок/внешних URL.
    for (const el of Array.from(panel.querySelectorAll('button, input'))) {
      expect(parseFloat((el as HTMLElement).style.minHeight), el.outerHTML.slice(0, 90)).toBeGreaterThanOrEqual(44);
    }
    expect(panel.querySelector('a')).toBeNull();
    expect(panel.querySelector('select')).toBeNull();
    expect(panel.querySelector('input[type="checkbox"]')).toBeNull();
    expect(panel.innerHTML).not.toMatch(/https?:\/\//i);
    expect(panel.textContent).not.toMatch(/Math\.random|TODO|FIXME/);
  });

  it('секция «3D-ролик» монтирует редактор клипа и размонтирует Motion Studio (один WebGL)', () => {
    const { container } = render(<BiomechanicsLabHub />);
    expect(screen.getByTestId('biomech-motion-sim')).toBeTruthy();
    fireEvent.click(container.querySelector('[data-biomech-section="clip"]')!);
    expect(screen.getByTestId('biomech-clip-editor')).toBeTruthy();
    expect(screen.queryByTestId('biomech-motion-sim')).toBeNull();
    // jsdom без WebGL: честный fallback, параметры и HUD доступны.
    expect(screen.getByTestId('biomech-clip-3d-fallback')).toBeTruthy();
    expect(screen.getByTestId('clip-hud-elbow')).toBeTruthy();
    fireEvent.click(container.querySelector('[data-biomech-section="sim"]')!);
    expect(screen.getByTestId('biomech-motion-sim')).toBeTruthy();
    expect(screen.queryByTestId('biomech-clip-editor')).toBeNull();
  });

  it('вкладки взаимоисключающие: армрестлинг ↔ армлифтинг ↔ симулятор размонтируют друг друга', async () => {
    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(container.querySelector('[data-biomech-section="wrestling"]')!);
    await screen.findByTestId('biomech-armwrestling-panel', undefined, { timeout: 10000 });
    expect(screen.queryByTestId('biomech-motion-sim')).toBeNull();
    expect(screen.queryByTestId('biomech-armlifting-panel')).toBeNull();

    fireEvent.click(container.querySelector('[data-biomech-section="armlift"]')!);
    await screen.findByTestId('biomech-armlifting-panel', undefined, { timeout: 10000 });
    expect(screen.queryByTestId('biomech-armwrestling-panel')).toBeNull();
    expect(screen.queryByTestId('biomech-motion-sim')).toBeNull();

    fireEvent.click(container.querySelector('[data-biomech-section="sim"]')!);
    expect(screen.getByTestId('biomech-motion-sim')).toBeTruthy();
    expect(screen.queryByTestId('biomech-armlifting-panel')).toBeNull();
    expect(screen.queryByTestId('biomech-armwrestling-panel')).toBeNull();
  });

  it('секция video: 2 объединённых подрежима — Видео-студия (CV + 8 видов спорта + What-If) и Медиатека (без дубля lab)', () => {
    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(container.querySelector('[data-biomech-section="video"]')!);

    const cvBtn = screen.getByTestId('biomech-video-mode-cv');
    const mediaBtn = screen.getByTestId('biomech-video-mode-media');
    // Дублирующая вкладка «Видео-лаборатория PRO» удалена.
    expect(screen.queryByTestId('biomech-video-mode-lab')).toBeNull();
    // По умолчанию — единая Видео-студия; Медиатека не смонтирована.
    expect(cvBtn.getAttribute('aria-pressed')).toBe('true');
    expect(mediaBtn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('biomech-video-panel')).toBeTruthy();
    expect(screen.getByTestId('biomech-sport-bridge')).toBeTruthy();
    expect(screen.getByTestId('biomech-video-cv-wrap').style.display).toBe('block');
    expect(screen.queryByTestId('biomech-media-library')).toBeNull();

    // Внутренний переключатель PRO 8-спорт (ZNCC-трек) открывает VideoAnalysisStage внутри единой студии.
    fireEvent.click(screen.getByTestId('biomech-pro-stage-toggle'));
    expect(screen.getByTestId('video-lab-stage')).toBeTruthy();
    expect(container.querySelectorAll('[data-testid="video-lab-stage"]').length).toBe(1);

    // Медиатека упражнений: Видео-студия по-прежнему в DOM скрыта.
    fireEvent.click(mediaBtn);
    expect(mediaBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('biomech-media-library')).toBeTruthy();
    expect(screen.getByTestId('biomech-video-panel')).toBeTruthy();
    expect(screen.getByTestId('biomech-video-cv-wrap').style.display).toBe('none');

    // Возврат в Видео-студию: медиатека размонтирована, студия снова видима.
    fireEvent.click(cvBtn);
    expect(cvBtn.getAttribute('aria-pressed')).toBe('true');
    expect(mediaBtn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('biomech-media-library')).toBeNull();
    expect(screen.getByTestId('biomech-video-cv-wrap').style.display).toBe('block');
    expect(screen.getByTestId('biomech-video-panel')).toBeTruthy();
  });

  it('deep-link video_lab_hub: initialSection="video" открывает единую Видео-студию без отдельного дубля lab', () => {
    render(<BiomechanicsLabHub initialSection="video" />);
    expect(screen.getByTestId('biomechanics-lab-hub')).toBeTruthy();
    expect(screen.getByTestId('biomech-video-mode-cv').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('biomech-video-mode-lab')).toBeNull();
    expect(document.querySelector('[data-biomech-section="video"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('biomech-motion-sim')).toBeNull();
    expect(screen.getByTestId('biomech-video-panel')).toBeTruthy();
    expect(screen.getByTestId('biomech-sport-bridge')).toBeTruthy();
    expect(screen.getByTestId('biomech-video-cv-wrap').style.display).toBe('block');
  });

  it('медиатека → «Открыть 3D-разбор» переключает хаб в секцию sim и режим «Упражнение · 3D-симулятор»', () => {
    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(container.querySelector('[data-biomech-section="video"]')!);
    fireEvent.click(screen.getByTestId('biomech-video-mode-media'));
    const first3d = document.querySelector('[data-testid^="biomech-media-open-3d-"]') as HTMLButtonElement | null;
    expect(first3d).toBeTruthy();
    fireEvent.click(first3d!);
    expect(container.querySelector('[data-biomech-section="sim"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('biomech-sim-mode-exercise').getAttribute('aria-pressed')).toBe('true');
    expect(
      document.querySelector('[data-testid="biomech-3d-view"]') ||
        document.querySelector('[data-testid="biomech-3d-fallback"]'),
    ).toBeTruthy();
  });

  it('Wave 2: 627+ 3D-браузер (поиск/фильтры), 6-точечный CoP и Pro-дашборды ББ / ПЛ / ТА', () => {
    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(screen.getByTestId('biomech-sim-mode-exercise'));

    // Поиск по полной базе 627+ упражнений (RU/EN) и переключение на новое упражнение.
    const search = screen.getByTestId('biomech-exercise-search') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'leg_press' } });
    const legPressBtn = container.querySelector('[data-biomech-exercise="leg_press_45"]') as HTMLButtonElement | null;
    expect(legPressBtn).toBeTruthy();
    fireEvent.click(legPressBtn!);
    expect(screen.getByTestId('biomech-active-equipment').textContent).toBe('leg_press');

    // 6-точечный CoP и ББ Pro-дашборд (SMH, ранжирование 100%, Lengthened Partials).
    expect(screen.getByTestId('biomech-foot-cop6-card')).toBeTruthy();
    expect(screen.getByTestId('biomech-bb-pro-dashboard')).toBeTruthy();
    expect(screen.getByTestId('biomech-bb-ranked-muscles')).toBeTruthy();
    const lpBtn = screen.getByTestId('biomech-bb-lengthened-toggle');
    expect(lpBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(lpBtn);
    expect(lpBtn.getAttribute('aria-pressed')).toBe('true');

    // Переключение на ПЛ: 3 судейских огня IPF + LVP 1ПМ дня + команды судьи.
    fireEvent.click(container.querySelector('[data-biomech-discipline="POWERLIFTING"]')!);
    expect(screen.getByTestId('biomech-pl-pro-dashboard')).toBeTruthy();
    expect(screen.getByTestId('biomech-pl-lights')).toBeTruthy();
    expect(screen.getByTestId('biomech-pl-lvp')).toBeTruthy();

    // Переключение на ТА: 5 фаз, S-траектория и график мощности.
    fireEvent.click(container.querySelector('[data-biomech-discipline="WEIGHTLIFTING"]')!);
    expect(screen.getByTestId('biomech-wl-pro-dashboard')).toBeTruthy();
    expect(screen.getByTestId('biomech-wl-phases')).toBeTruthy();

    // Wave 3: 5-осевой радар, MuscleView 5★ рейтинг, расширенная физика и 3D isolate/peel.
    expect(screen.getByTestId('biomech-performance-radar')).toBeTruthy();
    expect(screen.getByTestId('biomech-muscleview-rating')).toBeTruthy();
    expect(screen.getByTestId('biomech-advanced-physics')).toBeTruthy();
    const isoBtn = screen.getByTestId('biomech-3d-isolate');
    const peelBtn = screen.getByTestId('biomech-3d-peel');
    expect(isoBtn.getAttribute('aria-pressed')).toBe('false');
    expect(peelBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(isoBtn);
    fireEvent.click(peelBtn);
    expect(isoBtn.getAttribute('aria-pressed')).toBe('true');
    expect(peelBtn.getAttribute('aria-pressed')).toBe('true');
  });

  it('Wave 4: BottomToTopProfileCard (Σ=100%, кривые, Ghost Было→Стало) + Diary trend SVG & DTW scrubber (RU/EN)', () => {
    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(screen.getByTestId('biomech-sim-mode-exercise'));

    // Bottom→Mid→Top карточка и SVG с кривыми.
    const btp = screen.getByTestId('biomech-bottom-to-top');
    expect(btp).toBeTruthy();
    expect(screen.getByTestId('biomech-bottom-to-top-svg')).toBeTruthy();
    expect(screen.getByTestId('biomech-bottom-to-top-sum').textContent).toMatch(/Σ = 100\.0%|Σ = 99\.9%|Σ = 100\.1%/);

    // Фиксируем Ghost (Поза A) и меняем ширину/условия — проверяем отображение дельты Было → Стало.
    fireEvent.click(screen.getByRole('button', { name: /Зафиксировать Позу [AА]/ }));
    const deltaEls = btp.querySelectorAll('[data-testid^="biomech-btp-delta-"]');
    expect(deltaEls.length).toBeGreaterThan(0);
    expect(deltaEls[0].textContent).toContain('Было');

    // EN проверка: 0 кириллицы в BottomToTopProfileCard.
    act(() => setLocale('en'));
    expect(screen.getByTestId('biomech-bottom-to-top').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    act(() => setLocale('ru'));

    // Дневник: 2 сессии с реальными треками → Trend SVG + синхронный DTW-скраббер.
    const exercise = getExerciseBySlug('barbell_back_squat_high_bar')!;
    const mkResult = (score: number, mcv: number, drift: number) => ({
      frames: Array.from({ length: 8 }, (_, i) => ({
        tMs: i * 250,
        phasePct: Math.round((i / 7) * 100),
        barXCm: Math.sin(i * 0.6) * drift,
        barYCm: 100 - Math.sin((i / 7) * Math.PI) * 55,
        angles: { KNEE: 170 - Math.sin((i / 7) * Math.PI) * 80, HIP: 175 - Math.sin((i / 7) * Math.PI) * 90 },
        activations: { quadriceps_femoris: 0.7 },
        dynamics: { joints: { KNEE: { momentNm: 120 }, HIP: { momentNm: 150 } } },
      })),
      score: {
        total: score,
        grade: score >= 80 ? 'A' : 'B',
        components: { trajectory: score, safety: score, rom: score, loadDistribution: score, tempo: score },
      },
      defects: [],
      vbt: {
        meanConcentricVelocityMps: mcv,
        peakConcentricVelocityMps: mcv + 0.15,
        velocityLossPct: 6,
        estimated1RMKg: 130,
        rirEstimate: 2,
        reps: [],
      },
      bilateral: { asymmetryPct: 3 },
      cop: { heelPct: 45, toePct: 55 },
      verdict: { plus: 'Глубина достаточная', loss: 'Темп ровный', cue: 'Держите корпус' },
    });
    saveAnalysisSession({
      result: mkResult(74, 0.45, 2.5) as any,
      exercise,
      videoLocalUri: 'demo://w4-before',
      plane: 'SAGITTAL',
      discipline: 'POWERLIFTING',
      loadWeightKg: 100,
      createdAt: 1_700_000_000_000,
      id: 'w4_ses_before',
    });
    saveAnalysisSession({
      result: mkResult(88, 0.58, 1.1) as any,
      exercise,
      videoLocalUri: 'demo://w4-after',
      plane: 'SAGITTAL',
      discipline: 'POWERLIFTING',
      loadWeightKg: 105,
      createdAt: 1_700_086_400_000,
      id: 'w4_ses_after',
    });

    fireEvent.click(container.querySelector('[data-biomech-section="diary"]')!);
    expect(screen.getByTestId('biomech-diary-trend-svg')).toBeTruthy();
    expect(screen.getByTestId('biomech-diary-dtw-scrubber')).toBeTruthy();
    const dtwSlider = screen.getByTestId('biomech-diary-dtw-slider') as HTMLInputElement;
    fireEvent.change(dtwSlider, { target: { value: '25' } });
    expect(dtwSlider.value).toBe('25');

    // EN проверка дневника (Trend SVG + DTW scrubber) — 0 кириллицы.
    act(() => setLocale('en'));
    expect(screen.getByTestId('biomech-diary-dtw-scrubber').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    act(() => setLocale('ru'));
  });

  it('Wave 6: What-If визуальные бары До→После и 1-клик Matchmaker пресет в симулятор (RU/EN)', async () => {
    const { container } = render(<BiomechanicsLabHub initialSection="optimize" />);
    fireEvent.click(screen.getByTestId('biomech-whatif-run'));
    await waitFor(() => expect(screen.getByTestId('biomech-whatif-bars')).toBeTruthy(), { timeout: 5000 });
    act(() => setLocale('en'));
    expect(screen.getByTestId('biomech-whatif-bars').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    act(() => setLocale('ru'));

    fireEvent.click(container.querySelector('[data-biomech-section="match"]')!);
    const openBtn = container.querySelector('[data-testid^="biomech-match-open-"]') as HTMLButtonElement | null;
    expect(openBtn).toBeTruthy();
    fireEvent.click(openBtn!);
    expect(container.querySelector('[data-biomech-section="sim"]')?.getAttribute('aria-pressed')).toBe('true');
  });
});

void act;
