/**
 * biomechanics-sr-advisory.test.tsx — VX-03: справочная карточка SportsReflector Open
 * (advisory-only) в видео-студии биомеханики.
 *
 * Проверяем: для сопоставленного slug рендерятся заголовок, название упражнения донора,
 * до 3 ошибок (тяжесть/сустав), до 3 замен и дисклеймер «не влияет на оценку/What-If»,
 * data-testid/data-sr-slug; для неизвестного/несопоставленного slug — пустой контейнер;
 * EN-локаль без кириллицы; опциональный проп exerciseSlug в BiomechanicsVideoWhatIfPanel
 * (карточка в конце панели, расчёт What-If не меняется); реальная интеграция в
 * BiomechanicsVideoPanel — карточка в «Дефектах» и в «What-If».
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BiomechanicsSportsReflectorAdvisory } from '../BiomechanicsSportsReflectorAdvisory';
import { BiomechanicsVideoWhatIfPanel } from '../BiomechanicsVideoWhatIfPanel';
import { BiomechanicsVideoPanel } from '../BiomechanicsVideoPanel';
import { setLocale } from '../BiomechanicsI18n';
import { defaultAnthropometry } from '../../../../engines/biomechanics/anthropometry';
import { getExerciseBySlug } from '../../../../engines/biomechanics/exercises';
import {
  computeVideoWhatIf,
  emptyVideoWhatIfEdits,
  type WhatIfPosePoint,
} from '../../../../engines/biomechanics/video-whatif';
import type { DisciplineProfile } from '../../../../engines/biomechanics/types';

// В jsdom нет WebGL — Split-Screen 3D обязан деградировать в fallback (как в тестах студии).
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

const poseEngineMock = vi.hoisted(() => ({ landmarker: null as any }));
vi.mock('../../../../engines/cv/pose-engine', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    getPoseLandmarker: vi.fn(async () => poseEngineMock.landmarker),
  };
});

const videoCaptureMock = vi.hoisted(() => ({
  sample: null as null | ((video: HTMLVideoElement, opts?: any) => Promise<any>),
}));
vi.mock('../../../../engines/biomechanics/video-capture', () => ({
  sampleVideoWithWorldLandmarks: (video: HTMLVideoElement, opts?: any) => {
    if (!videoCaptureMock.sample) throw new Error('videoCaptureMock.sample is not configured');
    return videoCaptureMock.sample(video, opts);
  },
}));

const CYRILLIC = /[А-Яа-яЁё]/;
const RU_DISCLAIMER = 'Справочник-ориентир (CC BY 4.0); не влияет на оценку техники и расчёт What-If; не диагноз.';

function makePose(): WhatIfPosePoint[] {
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

function whatIfPanelProps(exerciseSlug?: string | null) {
  const wi = computeVideoWhatIf({
    frame: { frameIndex: 0, totalFrames: 1, tMs: 0, phasePct: 50, width: 640, height: 360, landmarks: makePose() },
    edits: emptyVideoWhatIfEdits(),
    scope: 'frame',
    exerciseSlug: 'barbell_back_squat_high_bar',
    loadKg: 100,
  });
  return {
    result: wi,
    edits: emptyVideoWhatIfEdits(),
    scope: 'frame' as const,
    onScope: vi.fn(),
    onChange: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onReset: vi.fn(),
    canUndo: false,
    canRedo: false,
    onPreset: vi.fn(),
    onNudge: vi.fn(),
    onExportJson: vi.fn(),
    onSaveCue: vi.fn(),
    cueStatus: '',
    showAllMuscles: false,
    onToggleAll: vi.fn(),
    frameIndex: 0,
    totalFrames: 1,
    exerciseName: 'Приседания со штангой на спине (High-Bar)',
    live3dSynced: false,
    ...(exerciseSlug !== undefined ? { exerciseSlug } : {}),
  };
}

function buildVideoProps(slug = 'barbell_back_squat_high_bar') {
  const exercise = getExerciseBySlug(slug);
  if (!exercise) throw new Error(`exercise ${slug} not found`);
  return {
    anthropometry: defaultAnthropometry({ sex: 'MALE' as const, heightCm: 178, bodyWeightKg: 82 }),
    discipline: 'BODYBUILDING' as DisciplineProfile,
    exercise,
    onExerciseChange: vi.fn(),
  };
}

beforeEach(() => {
  localStorage.clear();
  poseEngineMock.landmarker = null;
  videoCaptureMock.sample = null;
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
});

describe('BiomechanicsSportsReflectorAdvisory — справочная карточка (VX-03)', () => {
  it('сопоставленный slug: заголовок, упражнение донора, до 3 ошибок (тяжесть/сустав), до 3 замен, дисклеймер', () => {
    const { container } = render(<BiomechanicsSportsReflectorAdvisory exerciseSlug="barbell_back_squat_high_bar" />);
    const card = screen.getByTestId('biomech-sr-advisory');
    expect(card.getAttribute('data-sr-slug')).toBe('barbell-squat');
    expect(card.getAttribute('aria-label')).toBe('Справочник SportsReflector (ориентир)');
    expect(card.textContent).toContain('Справочник SportsReflector (ориентир)');
    expect(card.textContent).toContain('CC BY 4.0');
    expect(screen.getByTestId('biomech-sr-match').textContent).toContain('Barbell Squat');
    expect(screen.getByTestId('biomech-sr-match').textContent).toContain('barbell-squat');

    const faults = screen.getAllByTestId('biomech-sr-fault');
    expect(faults).toHaveLength(3);
    expect(faults[0].textContent).toContain('Insufficient Squat Depth');
    expect(faults[0].textContent).toContain('средняя');
    expect(faults[0].textContent).toContain('колено');
    expect(faults[1].textContent).toContain('Excessive Forward Torso Lean (Good-Morning Squat)');
    expect(faults[1].textContent).toContain('высокая');
    expect(faults[2].textContent).toContain('Dynamic Knee Valgus or Left-Right Shift');

    const subs = screen.getAllByTestId('biomech-sr-sub');
    expect(subs).toHaveLength(3);
    expect(subs[0].textContent).toContain('Goblet Squat');
    expect(subs[0].textContent).toContain('db-goblet-squat');
    expect(subs[1].textContent).toContain('Front Squat');
    expect(subs[1].textContent).toContain('barbell-front-squat');

    expect(screen.getByTestId('biomech-sr-disclaimer').textContent).toBe(RU_DISCLAIMER);
    expect(card.textContent).toContain('не влияет на оценку техники и расчёт What-If');
    expect(card.textContent).toContain('не диагноз');

    // Карточка только справочная: без кнопок/ссылок/картинок/внешних URL.
    expect(container.querySelector('button')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.innerHTML).not.toMatch(/https?:\/\//i);
  });

  it('className прокидывается в контейнер; длинные списки обрезаны до 3', () => {
    render(<BiomechanicsSportsReflectorAdvisory exerciseSlug="barbell_bench_press_flat" className="bv-mt" />);
    const card = screen.getByTestId('biomech-sr-advisory');
    expect(card.className).toBe('bv-sr-advisory bv-mt');
    expect(card.getAttribute('data-sr-slug')).toBe('barbell-bench');
    expect(screen.getByTestId('biomech-sr-match').textContent).toContain('Bench Press');
    expect(screen.getAllByTestId('biomech-sr-fault').length).toBeLessThanOrEqual(3);
    expect(screen.getAllByTestId('biomech-sr-sub')).toHaveLength(3);
  });

  it('неизвестный / несопоставленный / пустой slug → карточка не рендерится (пустой контейнер)', () => {
    for (const slug of ['atlas_stone_load', 'no_such_exercise', '', null, undefined]) {
      const { container, unmount } = render(<BiomechanicsSportsReflectorAdvisory exerciseSlug={slug} />);
      expect(container.firstChild).toBeNull();
      expect(screen.queryByTestId('biomech-sr-advisory')).toBeNull();
      unmount();
    }
  });

  it('EN-локаль: все подписи и дисклеймер без кириллицы; RU-возврат — исходные строки', () => {
    setLocale('en');
    render(<BiomechanicsSportsReflectorAdvisory exerciseSlug="barbell_back_squat_high_bar" />);
    const card = screen.getByTestId('biomech-sr-advisory');
    expect(card.textContent).toContain('SportsReflector reference (advisory)');
    expect(card.textContent).toContain('Donor typical faults (3)');
    expect(card.textContent).toContain('Substitutions (top 3)');
    expect(card.textContent).toContain('Barbell Squat');
    expect(card.textContent).not.toMatch(CYRILLIC);
    expect(screen.getByTestId('biomech-sr-disclaimer').textContent).toBe(
      'Advisory reference (CC BY 4.0); does not affect technique scoring or What-If calculations; not a diagnosis.',
    );
    expect(card.getAttribute('aria-label')).not.toMatch(CYRILLIC);
  });
});

describe('BiomechanicsVideoWhatIfPanel — опциональный exerciseSlug (advisory, расчёт не меняется)', () => {
  it('exerciseSlug сопоставлен → карточка в конце панели; сводка/счётчик правок прежние', () => {
    render(<BiomechanicsVideoWhatIfPanel {...whatIfPanelProps('barbell_back_squat_high_bar')} />);
    const panel = screen.getByTestId('whatif-panel');
    const advisory = within(panel).getByTestId('biomech-sr-advisory');
    expect(advisory.getAttribute('data-sr-slug')).toBe('barbell-squat');
    expect(advisory.textContent).toContain('Barbell Squat');
    expect(advisory.textContent).toContain(RU_DISCLAIMER);
    // Карточка — последний ребёнок панели (после карточки параметров повтора).
    expect(panel.lastElementChild).toBe(advisory);
    // Расчёт What-If не изменён: правок 0, сводка «Правок нет», ErrorDiff не активен.
    expect(screen.getByTestId('whatif-edit-count').textContent).toMatch(/Правок:\s*0/);
    expect(screen.getByTestId('whatif-summary').textContent).toMatch(/Правок нет/);
    expect(screen.getByTestId('whatif-errors-none')).toBeTruthy();
  });

  it('exerciseSlug не передан или не сопоставлен → карточки нет (существующая панель не меняется)', () => {
    const without = render(<BiomechanicsVideoWhatIfPanel {...whatIfPanelProps()} />);
    expect(screen.queryByTestId('biomech-sr-advisory')).toBeNull();
    expect(screen.getByTestId('whatif-panel')).toBeTruthy();
    without.unmount();

    render(<BiomechanicsVideoWhatIfPanel {...whatIfPanelProps('atlas_stone_load')} />);
    expect(screen.queryByTestId('biomech-sr-advisory')).toBeNull();
    expect(screen.getByTestId('whatif-panel')).toBeTruthy();
  });

  it('EN-локаль: карточка внутри What-If панели без кириллицы', () => {
    setLocale('en');
    render(<BiomechanicsVideoWhatIfPanel {...whatIfPanelProps('barbell_back_squat_high_bar')} />);
    const advisory = within(screen.getByTestId('whatif-panel')).getByTestId('biomech-sr-advisory');
    expect(advisory.textContent).toContain('SportsReflector reference (advisory)');
    expect(advisory.textContent).not.toMatch(CYRILLIC);
  });
});

describe('BiomechanicsVideoPanel — интеграция карточки в «Дефектах» и «What-If»', () => {
  it('карточка в «Дефектах» доступна до анализа; после демо появляется и в «What-If» (тот же slug)', async () => {
    render(<BiomechanicsVideoPanel {...buildVideoProps()} />);

    // Дефекты: карточка ориентира есть даже без результата (после пустого состояния).
    const defectsPanel = screen.getByTestId('biomech-video-tabpanel-defects');
    const defectAdvisory = within(defectsPanel).getByTestId('biomech-sr-advisory');
    expect(defectAdvisory.getAttribute('data-sr-slug')).toBe('barbell-squat');
    expect(defectAdvisory.textContent).toContain('Barbell Squat');
    expect(defectAdvisory.textContent).toContain(RU_DISCLAIMER);
    // What-If панель без результата не смонтирована — карточка одна (в «Дефектах»).
    expect(screen.getAllByTestId('biomech-sr-advisory')).toHaveLength(1);

    // Демо → результат → What-If панель с exerciseSlug получает ту же карточку.
    fireEvent.click(screen.getByTestId('biomech-video-demo-ideal'));
    await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
    const play = screen.getByTestId('biomech-video-play');
    if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);
    fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));
    await waitFor(() => expect(screen.getByTestId('whatif-panel')).toBeTruthy());

    const whatIfPanel = screen.getByTestId('whatif-panel');
    const whatIfAdvisory = within(whatIfPanel).getByTestId('biomech-sr-advisory');
    expect(whatIfAdvisory.getAttribute('data-sr-slug')).toBe('barbell-squat');
    expect(whatIfAdvisory.textContent).toContain('Barbell Squat');
    expect(whatIfAdvisory.textContent).toBe(defectAdvisory.textContent);
    expect(screen.getAllByTestId('biomech-sr-advisory')).toHaveLength(2);
  });

  it('несопоставленное упражнение (atlas_stone_load): карточки нет ни в «Дефектах», ни в What-If', () => {
    render(<BiomechanicsVideoPanel {...buildVideoProps('atlas_stone_load')} />);
    const defectsPanel = screen.getByTestId('biomech-video-tabpanel-defects');
    expect(within(defectsPanel).queryByTestId('biomech-sr-advisory')).toBeNull();
    expect(screen.queryByTestId('biomech-sr-advisory')).toBeNull();
  });

  it('скрытая студия (active=false, LabHub держит панель смонтированной): карточка не попадает в DOM других секций', () => {
    const { container, rerender } = render(<BiomechanicsVideoPanel {...buildVideoProps()} active={false} />);
    expect(container.querySelector('[data-testid="biomech-sr-advisory"]')).toBeNull();
    // При возврате в секцию «Моё видео» (active=true) ориентир снова доступен в «Дефектах».
    rerender(<BiomechanicsVideoPanel {...buildVideoProps()} active />);
    expect(
      within(screen.getByTestId('biomech-video-tabpanel-defects')).getByTestId('biomech-sr-advisory'),
    ).toBeTruthy();
  });
});
