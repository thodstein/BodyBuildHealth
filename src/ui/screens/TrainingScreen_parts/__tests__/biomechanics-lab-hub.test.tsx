import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BiomechanicsLabHub } from '../BiomechanicsLabHub';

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

  it('renders the new tool with discipline switch, 7 sections, 32 exercises and one active sim mode at a time', () => {
    const { container } = render(<BiomechanicsLabHub />);
    expect(screen.getByTestId('biomechanics-lab-hub')).toBeTruthy();
    // 3 дисциплины
    for (const d of ['BODYBUILDING', 'POWERLIFTING', 'WEIGHTLIFTING']) {
      const btn = container.querySelector(`[data-biomech-discipline="${d}"]`) as HTMLButtonElement;
      expect(btn).not.toBeNull();
    }
    // 7 секций (добавлена вкладка «Анатомия · 3D»)
    for (const s of ['sim', 'video', 'poses', 'anatomy', 'diary', 'optimize', 'match']) {
      expect(container.querySelector(`[data-biomech-section="${s}"]`)).not.toBeNull();
    }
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

  it('переключает источник 3D упражнения: наш симулятор ↔ 3D-анимация TalkToFit (один WebGL-контекст)', async () => {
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

    // Переключение на 3D-анимацию TalkToFit: наш 3D-вьюер размонтирован (один WebGL), ленивый чанк грузится.
    fireEvent.click(screen.getByTestId('biomech-3d-source-talktofit'));
    expect(screen.getByTestId('biomechanics-lab-hub').style.position).not.toBe('fixed');
    expect(screen.getByTestId('biomech-3d-source-talktofit').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('biomech-3d-fallback')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('talktofit-panel')).toBeTruthy(), { timeout: 8000 });
    // В jsdom WebGL недоступен → честный fallback внутри панели, атрибуция и подпись соответствия.
    await waitFor(() => expect(screen.getByTestId('talktofit-fallback')).toBeTruthy(), { timeout: 8000 });
    expect(screen.getByTestId('talktofit-attribution').textContent).toMatch(/TalkToFit 3D Exercises/);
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
    // Новая 7-я секция «Анатомия · 3D»: Open Anatomy (в jsdom WebGL недоступен → честный fallback).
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

void act;
