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
    // 32 упражнения в каталоге-селекторе
    const exButtons = container.querySelectorAll('[data-biomech-exercise]');
    expect(exButtons.length).toBe(32);
    expect(screen.getByText(/32 конфигураций/)).toBeTruthy();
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
    // каталог 32 упражнений и блок «Точки настройки» доступны в обоих режимах.
    fireEvent.click(fullBtn);
    expect(fullBtn.getAttribute('aria-pressed')).toBe('true');
    expect(exBtn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('biomech-motion-sim')).toBeTruthy();
    expect(screen.queryByTestId('biomech-3d-fallback')).toBeNull();
    expect(container.querySelectorAll('[data-biomech-exercise]').length).toBe(32);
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
    const nameInput = screen.getByLabelText('Название пресета') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Гакк-машина 45 тест' } });
    fireEvent.click(screen.getByTestId('biomech-custom-save'));
    expect(screen.getByText(/Пользовательский пресет сохранён локально/)).toBeTruthy();
    expect(localStorage.getItem('he_biomech_custom_exercises_v1')).toContain('Гакк-машина 45 тест');
    expect(container.querySelectorAll('[data-biomech-exercise]').length).toBe(33);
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

  it('секция video: 3 подрежима — CV-студия, Видео-лаборатория PRO (video-lab-hub/stage), Медиатека (biomech-media-library)', () => {
    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(container.querySelector('[data-biomech-section="video"]')!);

    const cvBtn = screen.getByTestId('biomech-video-mode-cv');
    const labBtn = screen.getByTestId('biomech-video-mode-lab');
    const mediaBtn = screen.getByTestId('biomech-video-mode-media');
    // По умолчанию — CV-студия; другие подрежимы не смонтированы.
    expect(cvBtn.getAttribute('aria-pressed')).toBe('true');
    expect(labBtn.getAttribute('aria-pressed')).toBe('false');
    expect(mediaBtn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('biomech-video-panel')).toBeTruthy();
    expect(screen.getByTestId('biomech-video-cv-wrap').style.display).toBe('block');
    expect(screen.queryByTestId('video-lab-hub')).toBeNull();
    expect(screen.queryByTestId('biomech-media-library')).toBeNull();

    // Видео-лаборатория PRO: встроенный VideoLabHub (embedded) + единый stage; CV-студия жива, но скрыта.
    fireEvent.click(labBtn);
    expect(labBtn.getAttribute('aria-pressed')).toBe('true');
    expect(cvBtn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('biomechanics-lab-hub')).toBeTruthy();
    expect(screen.getByTestId('video-lab-hub')).toBeTruthy();
    expect(screen.getByTestId('video-lab-hub').getAttribute('data-embedded')).toBe('true');
    expect(screen.getByTestId('video-lab-stage')).toBeTruthy();
    expect(container.querySelectorAll('[data-testid="video-lab-stage"]').length).toBe(1);
    expect(screen.getByTestId('biomech-video-panel')).toBeTruthy();
    expect(screen.getByTestId('biomech-video-cv-wrap').style.display).toBe('none');
    // Встроенный VideoLabHub не дублирует собственную шапку.
    expect(screen.queryByText(/Единый видео-инструмент для всех хабов/)).toBeNull();

    // Медиатека упражнений: VideoLabHub размонтирован, CV-студия по-прежнему в DOM скрыта.
    fireEvent.click(mediaBtn);
    expect(mediaBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('biomech-media-library')).toBeTruthy();
    expect(screen.queryByTestId('video-lab-hub')).toBeNull();
    expect(screen.getByTestId('biomech-video-panel')).toBeTruthy();
    expect(screen.getByTestId('biomech-video-cv-wrap').style.display).toBe('none');

    // Возврат в CV-студию: медиатека размонтирована, CV-студия снова видима.
    fireEvent.click(cvBtn);
    expect(cvBtn.getAttribute('aria-pressed')).toBe('true');
    expect(mediaBtn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('biomech-media-library')).toBeNull();
    expect(screen.getByTestId('biomech-video-cv-wrap').style.display).toBe('block');
    expect(screen.getByTestId('biomech-video-panel')).toBeTruthy();
  });

  it('deep-link video_lab_hub: initialSection="video" + initialVideoMode="lab" открывает единый хаб с Видео-лабораторией PRO', () => {
    render(<BiomechanicsLabHub initialSection="video" initialVideoMode="lab" />);
    expect(screen.getByTestId('biomechanics-lab-hub')).toBeTruthy();
    expect(screen.getByTestId('video-lab-hub')).toBeTruthy();
    expect(screen.getByTestId('video-lab-stage')).toBeTruthy();
    expect(screen.getByTestId('biomech-video-mode-lab').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('biomech-video-mode-cv').getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelector('[data-biomech-section="video"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('biomech-motion-sim')).toBeNull();
    // CV-студия скрыта (display:none), но не размонтирована.
    expect(screen.getByTestId('biomech-video-panel')).toBeTruthy();
    expect(screen.getByTestId('biomech-video-cv-wrap').style.display).toBe('none');
    // Шапка VideoLabHub в embedded-режиме не дублируется.
    expect(screen.queryByText(/Единый видео-инструмент для всех хабов/)).toBeNull();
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
});

void act;
