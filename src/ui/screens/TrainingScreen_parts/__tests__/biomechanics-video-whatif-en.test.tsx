import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BiomechanicsVideoPanel } from '../BiomechanicsVideoPanel';
import {
  WHATIF_BAR_FALLBACK_NOTE_RU,
  WHATIF_CLOSED_CHAIN_NOTE_RU,
  WHATIF_NOTE_RU,
  WHATIF_SUPERSET_NOTE_RU,
  clampVideoWhatIfEdits,
  computeVideoWhatIf,
  emptyVideoWhatIfEdits,
  whatIfPresets,
  type VideoWhatIfEdits,
  type WhatIfFrameContext,
  type WhatIfPosePoint,
} from '../../../../engines/biomechanics/video-whatif';
import { defaultAnthropometry } from '../../../../engines/biomechanics/anthropometry';
import { getExerciseBySlug } from '../../../../engines/biomechanics/exercises';
import type { DisciplineProfile } from '../../../../engines/biomechanics/types';
import { setLocale } from '../BiomechanicsI18n';
import {
  WHATIF_ERROR_LABEL_EN,
  WHATIF_ERROR_THRESHOLD_EN,
  WHATIF_GROUP_EN,
  WHATIF_MUSCLE_NAME_EN,
  WHATIF_UI_EN,
  whatifErrorLabelEn,
  whatifErrorThresholdEn,
  whatifGroupEn,
  whatifMuscleNameEn,
  whatifNoteEn,
  whatifParamsNoteEn,
  whatifSummaryEn,
  whatifUiEn,
} from '../biomechanics-video-whatif-en';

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

const CYRILLIC = /[А-Яа-яЁё]/;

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

async function openWhatIfDemoAtFrameZero() {
  const props = buildProps();
  const utils = render(<BiomechanicsVideoPanel {...props} />);
  fireEvent.click(screen.getByTestId('biomech-video-demo-ideal'));
  await waitFor(() => expect(screen.getByTestId('biomech-video-result')).toBeTruthy(), { timeout: 10000 });
  const play = screen.getByTestId('biomech-video-play');
  if (play.getAttribute('aria-pressed') === 'true') fireEvent.click(play);
  const slider = screen.getByTestId('biomech-video-timeline-slider') as HTMLInputElement;
  fireEvent.change(slider, { target: { value: '0' } });
  fireEvent.click(screen.getByTestId('biomech-video-tab-whatif'));
  await waitFor(() => expect(screen.getByTestId('whatif-panel')).toBeTruthy());
  return { ...utils, props };
}

function panelTextWithoutExerciseData(): string {
  const panel = screen.getByTestId('whatif-panel');
  const clone = panel.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.bv-whatif-exercise').forEach((el) => el.remove());
  return clone.textContent ?? '';
}

function panelAttrValues(): string[] {
  const panel = screen.getByTestId('whatif-panel');
  return Array.from(panel.querySelectorAll('[aria-label],[title]')).flatMap((el) => [
    el.getAttribute('aria-label') ?? '',
    el.getAttribute('title') ?? '',
  ]);
}

// ── Синтетические позы для прямых вызовов движка (как в video-whatif.test.ts) ──

function blankPose(): WhatIfPosePoint[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.99 }));
}

function put(pose: WhatIfPosePoint[], index: number, x: number, y: number): void {
  pose[index] = { x, y, visibility: 0.99 };
}

function benchPose(): WhatIfPosePoint[] {
  const p = blankPose();
  for (const s of [
    { sh: 11, el: 13, wr: 15, pk: 17, ix: 19, th: 21 },
    { sh: 12, el: 14, wr: 16, pk: 18, ix: 20, th: 22 },
  ]) {
    put(p, s.sh, 0.46, 0.36);
    put(p, s.el, 0.46, 0.22);
    put(p, s.wr, 0.47, 0.08);
    put(p, s.pk, 0.465, 0.07);
    put(p, s.ix, 0.471, 0.03);
    put(p, s.th, 0.46, 0.06);
  }
  put(p, 23, 0.32, 0.38);
  put(p, 24, 0.32, 0.38);
  put(p, 25, 0.22, 0.38);
  put(p, 26, 0.22, 0.38);
  put(p, 27, 0.14, 0.42);
  put(p, 28, 0.14, 0.42);
  put(p, 29, 0.12, 0.44);
  put(p, 30, 0.12, 0.44);
  put(p, 31, 0.17, 0.44);
  put(p, 32, 0.17, 0.44);
  return p;
}

function squatPose(): WhatIfPosePoint[] {
  const p = blankPose();
  for (const s of [
    { sh: 11, el: 13, wr: 15, pk: 17, ix: 19, th: 21 },
    { sh: 12, el: 14, wr: 16, pk: 18, ix: 20, th: 22 },
  ]) {
    put(p, s.sh, 0.5, 0.32);
    put(p, s.el, 0.54, 0.42);
    put(p, s.wr, 0.58, 0.32);
    put(p, s.pk, 0.585, 0.31);
    put(p, s.ix, 0.6, 0.28);
    put(p, s.th, 0.59, 0.3);
  }
  put(p, 23, 0.44, 0.46);
  put(p, 24, 0.44, 0.46);
  put(p, 25, 0.64, 0.5);
  put(p, 26, 0.64, 0.5);
  put(p, 27, 0.54, 0.7);
  put(p, 28, 0.54, 0.7);
  put(p, 29, 0.51, 0.75);
  put(p, 30, 0.51, 0.75);
  put(p, 31, 0.6, 0.75);
  put(p, 32, 0.6, 0.75);
  return p;
}

function ctx(landmarks: WhatIfPosePoint[] | null, overrides: Partial<WhatIfFrameContext> = {}): WhatIfFrameContext {
  return {
    frameIndex: 10,
    totalFrames: 60,
    tMs: 1000,
    phasePct: 50,
    width: 1000,
    height: 1000,
    cmPerPx: 0.25,
    barPx: { x: 470, y: 80 },
    landmarks,
    ...overrides,
  };
}

function edits(partial: Partial<VideoWhatIfEdits>): VideoWhatIfEdits {
  return clampVideoWhatIfEdits({ ...emptyVideoWhatIfEdits(), ...partial });
}

describe('biomechanics-video-whatif-en: словари и трансляторы движковых строк', () => {
  it('RU-локаль возвращает исходные строки байт-в-байт; неизвестное в EN → честный RU-fallback', () => {
    const ru = 'Факт → Правка: локоть 80° → 70° (−10°).';
    expect(whatifSummaryEn('ru', ru)).toBe(ru);
    expect(whatifNoteEn('ru', WHATIF_NOTE_RU)).toBe(WHATIF_NOTE_RU);
    expect(whatifParamsNoteEn('ru', 'x')).toBe('x');
    expect(whatifMuscleNameEn('ru', 'Прямая мышца бедра')).toBe('Прямая мышца бедра');
    expect(whatifGroupEn('ru', 'Квадрицепс')).toBe('Квадрицепс');
    expect(whatifErrorLabelEn('ru', 'Отрыв пятки')).toBe('Отрыв пятки');
    expect(whatifErrorThresholdEn('ru', '≤ 1.5 см')).toBe('≤ 1.5 см');
    expect(whatifUiEn('ru', 'Только этот кадр')).toBe('Только этот кадр');

    const unknownSummary = 'Совершенно новая сводка движка без перевода';
    expect(whatifSummaryEn('en', unknownSummary)).toBe(unknownSummary);
    const unknownNote = 'Новый неизвестный дисклеймер.';
    expect(whatifNoteEn('en', unknownNote)).toBe(unknownNote);
    expect(whatifMuscleNameEn('en', 'Неизвестная мышца')).toBe('Неизвестная мышца');
    expect(whatifGroupEn('en', 'Неизвестная группа')).toBe('Неизвестная группа');
    expect(whatifErrorLabelEn('en', 'Неизвестная ошибка')).toBe('Неизвестная ошибка');
    expect(whatifUiEn('en', 'Неизвестная подпись')).toBe('Неизвестная подпись');
  });

  it('словари EN полны и без кириллицы', () => {
    for (const dict of [
      WHATIF_UI_EN,
      WHATIF_MUSCLE_NAME_EN,
      WHATIF_GROUP_EN,
      WHATIF_ERROR_LABEL_EN,
      WHATIF_ERROR_THRESHOLD_EN,
    ]) {
      const entries = Object.entries(dict);
      expect(entries.length).toBeGreaterThan(0);
      for (const [ru, en] of entries) {
        expect(ru.length).toBeGreaterThan(0);
        expect(en.length).toBeGreaterThan(0);
        expect(en).not.toMatch(CYRILLIC);
      }
    }
    expect(Object.keys(WHATIF_MUSCLE_NAME_EN).length).toBe(32);
    expect(Object.keys(WHATIF_ERROR_LABEL_EN).length).toBe(9);
    // 9 кодов ошибок используют 8 уникальных строк порогов (thoracic/pelvic делят «≤ 10°»).
    expect(Object.keys(WHATIF_ERROR_THRESHOLD_EN).length).toBe(8);
    expect(Object.keys(WHATIF_UI_EN).length).toBeGreaterThanOrEqual(45);
  });

  it('пресеты движка переводятся полностью; неизвестный пресет не ломает fallback', () => {
    const presets = whatIfPresets();
    expect(presets.length).toBe(11);
    for (const p of presets) {
      const label = whatifUiEn('en', p.labelRu);
      const desc = whatifUiEn('en', p.descriptionRu);
      expect(label).not.toMatch(CYRILLIC);
      expect(desc).not.toMatch(CYRILLIC);
      expect(label).not.toBe(p.labelRu);
      expect(desc).not.toBe(p.descriptionRu);
    }
    expect(whatifUiEn('ru', presets[0].labelRu)).toBe(presets[0].labelRu);
  });

  it('реальные summary/note/parameters/muscles/errors движка (присед/жим) переводятся без кириллицы и сохраняют числа/единицы', () => {
    const noEdit = computeVideoWhatIf({
      frame: ctx(squatPose(), { barPx: { x: 500, y: 300 } }),
      edits: emptyVideoWhatIfEdits(),
      scope: 'frame',
      exerciseSlug: 'barbell_back_squat_high_bar',
      sex: 'MALE',
      bodyMassKg: 82,
      loadKg: 100,
    });
    expect(noEdit.summaryRu).toMatch(/Правок нет/);
    const noEditEn = whatifSummaryEn('en', noEdit.summaryRu);
    expect(noEditEn).toMatch(/No edits: actual frame values shown\. Angles: elbow .+, knee .+, hip .+\./);
    expect(noEditEn).not.toMatch(CYRILLIC);
    expect(whatifNoteEn('en', noEdit.noteRu)).not.toMatch(CYRILLIC);
    expect(whatifParamsNoteEn('en', noEdit.parameters.noteRu)).not.toMatch(CYRILLIC);
    expect(whatifParamsNoteEn('en', noEdit.parameters.noteRu)).toContain('recalculated with the final bar weight');

    // Правка локтей (жим): снятая ошибка, углы, нагрузка пучков, моменты, вес/хват/скамья/амплитуда.
    const benchFixed = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: edits({
        elbowFlareDeg: -30,
        barWeightKg: 20,
        gripWidthRatio: 0.85,
        benchAngleDeg: 30,
        romPct: 90,
      }),
      scope: 'frame',
      exerciseSlug: 'barbell_bench_press_flat',
      sex: 'MALE',
      bodyMassKg: 80,
      loadKg: 100,
    });
    expect(benchFixed.errors.resolved.length).toBeGreaterThan(0);
    expect(benchFixed.summaryRu).toMatch(/Факт → Правка/);
    expect(benchFixed.summaryRu).toMatch(/снято ошибок:/);
    expect(benchFixed.summaryRu).toMatch(/вес грифа \+20 кг/);
    expect(benchFixed.summaryRu).toMatch(/хват ×0\.85/);
    expect(benchFixed.summaryRu).toMatch(/скамья 30°/);
    expect(benchFixed.summaryRu).toMatch(/амплитуда 90%/);
    const summaryEn = whatifSummaryEn('en', benchFixed.summaryRu);
    expect(summaryEn).toMatch(/^Fact → Edit: /);
    expect(summaryEn).toMatch(/resolved errors: Excessive elbow flare \(shoulder impingement\)/);
    expect(summaryEn).toMatch(/bar weight \+20 kg/);
    expect(summaryEn).toMatch(/grip ×0\.85/);
    expect(summaryEn).toMatch(/bench 30°/);
    expect(summaryEn).toMatch(/amplitude 90%/);
    expect(summaryEn).toMatch(/\d+\.\d% → \d+\.\d% \([+−]?\d+\.\d pp, [+−]?\d+\.\d N·m\)/);
    expect(summaryEn).toMatch(/N·m/);
    expect(summaryEn).not.toMatch(CYRILLIC);
    expect(summaryEn).not.toMatch(/п\.п\.|Н·м| кг\b/);
    for (const m of benchFixed.muscles) {
      const name = whatifMuscleNameEn('en', m.nameRu);
      const group = whatifGroupEn('en', m.groupRu);
      expect(name).not.toMatch(CYRILLIC);
      expect(group).not.toMatch(CYRILLIC);
    }
    for (const e of [...benchFixed.errors.resolved, ...benchFixed.errors.introduced]) {
      expect(whatifErrorLabelEn('en', e.labelRu)).not.toMatch(CYRILLIC);
      expect(whatifErrorThresholdEn('en', e.thresholdRu)).not.toMatch(CYRILLIC);
    }

    // Новая ошибка (отрыв пятки) + замкнутая цепь + недостаток данных + вне охвата.
    const heel = computeVideoWhatIf({
      frame: ctx(squatPose(), { barPx: { x: 500, y: 300 } }),
      edits: edits({ heelLiftCm: 2.5, closedChainIk: true }),
      scope: 'frame',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    expect(heel.errors.introduced.map((e) => e.code)).toContain('heel_lift');
    const heelEn = whatifSummaryEn('en', heel.summaryRu);
    expect(heelEn).toMatch(/new errors: Heel lift/);
    expect(heelEn).toMatch(/Closed chain \(Two-Bone IK\): arms \d+, legs \d+, residual \d+\.\d cm/);
    expect(heelEn).not.toMatch(CYRILLIC);
    const heelNoteEn = whatifNoteEn('en', heel.noteRu);
    expect(heelNoteEn).toContain('Closed chain (Two-Bone IK, 2D)');
    expect(heelNoteEn).toContain('Model estimate from 2D MediaPipe points');
    expect(heelNoteEn).not.toMatch(CYRILLIC);

    const infeasible = computeVideoWhatIf({
      frame: ctx(null),
      edits: emptyVideoWhatIfEdits(),
      scope: 'frame',
      exerciseSlug: 'barbell_back_squat_high_bar',
    });
    expect(whatifSummaryEn('en', infeasible.summaryRu)).toBe(
      'Not enough pose data on the frame — the edit is not computed (≥20 visible MediaPipe points required).',
    );
    expect(whatifNoteEn('en', infeasible.noteRu)).not.toMatch(CYRILLIC);

    // Прочие точные шаблоны summary и приписки note.
    for (const ru of [
      'На этом кадре правка не применяется (охват «только выбранный кадр»); значения совпадают с фактом.',
      'Правка вне области действия (Gaussian-вес < 1e-4); значения на кадре совпадают с фактом.',
      'Правка применена (изменения меньше порога отображения).',
      'Факт → Правка: вес правки на кадре 0.50 · локоть 80° → 70° (−10°); плечо 90° → 85° (−5°).',
      'Факт → Правка: KNEE: 100 → 120 Н·м (+20 Н·м); HIP LEFT: — → 50 Н·м (+50 Н·м).',
    ]) {
      expect(whatifSummaryEn('en', ru)).not.toMatch(CYRILLIC);
    }
    expect(whatifSummaryEn('en', 'Факт → Правка: вес правки на кадре 0.50.')).toMatch(
      /^Fact → Edit: edit weight on frame 0\.50\.$/,
    );
    const comboNote = `${WHATIF_NOTE_RU} ${WHATIF_BAR_FALLBACK_NOTE_RU} ${WHATIF_SUPERSET_NOTE_RU} ${WHATIF_CLOSED_CHAIN_NOTE_RU}`;
    const comboEn = whatifNoteEn('en', comboNote);
    expect(comboEn).not.toMatch(CYRILLIC);
    expect(comboEn).toMatch(/midpoint of the wrists/);
    expect(comboEn).toMatch(/Knee valgus is displayed/);
    expect(comboEn).toMatch(/closed kinetic chain/);
    expect(whatifErrorThresholdEn('en', '≤ 1.5 см')).toBe('≤ 1.5 cm');
  });
});

describe('BiomechanicsVideoWhatIfPanel — EN-ветка без кириллицы, RU-возврат', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    poseEngineMock.landmarker = null;
    videoCaptureMock.sample = null;
    exportMock.share = null;
  });

  afterEach(() => {
    cleanup();
    setLocale('ru');
    localStorage.clear();
  });

  it('EN: вся панель What-If (сводка/примечание/пресеты/слайдеры/пучки/ошибки/параметры) без кириллицы, включая имя упражнения (name_en)', async () => {
    localStorage.setItem('he_locale_v1', 'en');
    setLocale('en');
    const { props } = await openWhatIfDemoAtFrameZero();

    // Имя упражнения в EN — name_en (exerciseDisplayName), не name_ru.
    expect(props.exercise.name_en).toBeTruthy();
    const exerciseBlock = screen.getByTestId('whatif-panel').querySelector('.bv-whatif-exercise');
    expect(exerciseBlock?.textContent).toContain(props.exercise.name_en);
    expect(exerciseBlock?.textContent).not.toContain(props.exercise.name_ru);

    expect(screen.getByTestId('whatif-summary').textContent).toMatch(/^No edits: actual frame values shown/);
    expect(screen.getByTestId('whatif-summary').textContent).not.toMatch(CYRILLIC);
    const note = screen.getByTestId('whatif-note').textContent ?? '';
    expect(note).toContain('Model estimate from 2D MediaPipe points');
    expect(note).toMatch(/not a diagnosis/);
    expect(note).not.toMatch(CYRILLIC);
    const paramsNote = screen.getByTestId('whatif-params-note').textContent ?? '';
    expect(paramsNote).toContain('recalculated with the final bar weight');
    expect(paramsNote).not.toMatch(CYRILLIC);

    // Статические подписи/кнопки/охват/группы/подсказки.
    expect(panelTextWithoutExerciseData()).not.toMatch(CYRILLIC);
    expect(panelAttrValues().join(' | ')).not.toMatch(CYRILLIC);
    expect(screen.getByTestId('whatif-scope-frame').textContent).toBe('This frame only');
    expect(screen.getByTestId('whatif-scope-phase').textContent).toBe('This phase');
    expect(screen.getByTestId('whatif-scope-set').textContent).toBe('Whole set');
    expect(screen.getByTestId('whatif-undo').textContent).toBe('↶ Undo');
    expect(screen.getByTestId('whatif-redo').textContent).toBe('↷ Redo');
    expect(screen.getByTestId('whatif-reset').textContent).toBe('⟲ Reset to fact');
    expect(screen.getByTestId('whatif-closed-chain').textContent).toBe('Closed chain (Two-Bone IK)');
    expect(screen.getByTestId('whatif-barpath-reset').textContent).toBe('Spline: reset (3 nodes)');
    expect(screen.getByTestId('whatif-barpath-clear').textContent).toBe('Remove spline');

    // Пресеты: label/title/aria EN, data-testid прежние.
    const preset = screen.getByTestId('whatif-preset-elbows_tucked');
    expect(preset.textContent).toBe('Elbows tucked (−25°)');
    expect(preset.getAttribute('title')).toContain('Reduce elbow flare by 25°');
    expect(preset.getAttribute('aria-label')).toBe(
      'Elbows tucked (−25°) — Reduce elbow flare by 25°: lowers impingement and anterior delt load.',
    );

    // Слайдеры: подпись + aria EN, значения в EN-единицах (см/кг/с).
    expect(screen.getByTestId('whatif-range-barOffsetXCm').getAttribute('aria-label')).toBe('Bar offset X');
    expect(screen.getByTestId('whatif-minus-elbowFlexDeg').getAttribute('aria-label')).toBe(
      'Elbow flexion (+ = flex): decrease by 5',
    );
    expect(screen.getByTestId('whatif-plus-elbowFlexDeg').getAttribute('aria-label')).toBe(
      'Elbow flexion (+ = flex): increase by 5',
    );
    expect(screen.getByTestId('whatif-val-barOffsetXCm').textContent).toBe('0 cm');
    expect(screen.getByTestId('whatif-val-barWeightKg').textContent).toBe('0 kg');
    expect(screen.getByTestId('whatif-val-tempoSec').textContent).toBe('0.0 s');

    // Пучки: топ-4 и полная таблица — name/group EN.
    const topRows = screen.getByTestId('whatif-top-muscles').querySelectorAll('[data-testid^="whatif-muscle-row-"]');
    expect(topRows.length).toBe(4);
    expect(screen.getByTestId('whatif-top-muscles').textContent).not.toMatch(CYRILLIC);
    expect(screen.getByTestId('whatif-top-muscles').textContent).toMatch(/Before \d+\.\d% → After \d+\.\d%/);
    fireEvent.click(screen.getByTestId('whatif-show-all'));
    const table = screen.getByTestId('whatif-muscle-table');
    const allRows = table.querySelectorAll('tbody tr');
    expect(allRows.length).toBeGreaterThanOrEqual(20);
    expect(table.textContent).not.toMatch(CYRILLIC);
    expect(table.textContent).toContain('Quadriceps');
    expect(table.textContent).toContain('Before, %');

    // Параметры повтора: EN-подписи/единицы.
    const params = screen.getByTestId('whatif-parameters');
    expect(params.textContent).toContain('Bar weight');
    expect(params.textContent).toContain('kg');
    expect(params.textContent).not.toMatch(CYRILLIC);

    // Правка пресетом → сводка/пучки/моменты EN; новая ошибка (пятка) → EN label/threshold.
    fireEvent.click(preset);
    const summary1 = screen.getByTestId('whatif-summary').textContent ?? '';
    expect(summary1).toMatch(/^Fact → Edit: /);
    expect(summary1).toMatch(/load — /);
    expect(summary1).not.toMatch(CYRILLIC);
    fireEvent.change(screen.getByTestId('whatif-range-heelLiftCm'), { target: { value: '2.5' } });
    const introduced = screen.getByTestId('whatif-introduced-heel_lift');
    expect(introduced.textContent).toContain('New error: Heel lift');
    expect(introduced.textContent).toContain('threshold ≤ 1.5 cm');
    expect(introduced.textContent).not.toMatch(CYRILLIC);
    expect(screen.getByTestId('whatif-summary').textContent).toMatch(/new errors: Heel lift/);
    expect(panelTextWithoutExerciseData()).not.toMatch(CYRILLIC);

    // Замкнутая цепь: сводка/примечание/строка IK EN.
    fireEvent.click(screen.getByTestId('whatif-closed-chain'));
    expect(screen.getByTestId('whatif-ik-info').textContent).toMatch(
      /^Two-Bone IK: arms \d+ · legs \d+ · residual \d+\.\d cm/,
    );
    const summaryChain = screen.getByTestId('whatif-summary').textContent ?? '';
    expect(summaryChain).toMatch(/Closed chain \(Two-Bone IK\): arms \d+, legs \d+, residual \d+\.\d cm/);
    expect(summaryChain).not.toMatch(CYRILLIC);
    expect(screen.getByTestId('whatif-note').textContent).toContain('Closed chain (Two-Bone IK, 2D)');
    expect(screen.getByTestId('whatif-note').textContent).not.toMatch(CYRILLIC);
    expect(panelTextWithoutExerciseData()).not.toMatch(CYRILLIC);
    expect(panelAttrValues().join(' | ')).not.toMatch(CYRILLIC);
  });

  it('RU по умолчанию/возврат: панель показывает исходные RU-строки движка и подписи, data-testid не меняются', async () => {
    await openWhatIfDemoAtFrameZero();
    expect(screen.getByTestId('whatif-scope-frame').textContent).toBe('Только этот кадр');
    expect(screen.getByTestId('whatif-summary').textContent).toMatch(/Правок нет/);
    expect(screen.getByTestId('whatif-note').textContent).toMatch(/не диагноз/);
    expect(screen.getByTestId('whatif-params-note').textContent).toMatch(/параметры плана/);
    expect(screen.getByTestId('whatif-preset-elbows_tucked').textContent).toBe('Локти к корпусу (−25°)');
    expect(screen.getByTestId('whatif-preset-elbows_tucked').getAttribute('title')).toMatch(/Уменьшить отведение/);
    expect(screen.getByTestId('whatif-range-barOffsetXCm').getAttribute('aria-label')).toBe('Смещение грифа X');
    expect(screen.getByTestId('whatif-minus-elbowFlexDeg').getAttribute('aria-label')).toBe(
      'Сгибание локтя (+ = сгибание): уменьшить на 5',
    );
    expect(screen.getByTestId('whatif-val-barOffsetXCm').textContent).toBe('0 см');
    expect(screen.getByTestId('whatif-top-muscles').textContent).toMatch(/Было \d+\.\d% → Стало \d+\.\d%/);
    expect(screen.getByTestId('whatif-top-muscles').textContent).toMatch(CYRILLIC);
    expect(screen.getByTestId('whatif-parameters').textContent).toContain('Вес грифа');
    expect(screen.getByTestId('whatif-parameters').textContent).toContain('кг');
    expect(screen.getByTestId('whatif-panel').textContent).toContain('Хэндлы локтей/коленей/ТБС');
    fireEvent.change(screen.getByTestId('whatif-range-heelLiftCm'), { target: { value: '2.5' } });
    expect(screen.getByTestId('whatif-introduced-heel_lift').textContent).toMatch(/Новая ошибка: Отрыв пятки/);
    expect(screen.getByTestId('whatif-introduced-heel_lift').textContent).toMatch(/порог ≤ 1\.5 см/);

    // EN → снова RU: строки возвращаются.
    act(() => setLocale('en'));
    expect(screen.getByTestId('whatif-summary').textContent).toMatch(/^Fact → Edit: /);
    expect(screen.getByTestId('whatif-introduced-heel_lift').textContent).toContain('New error: Heel lift');
    expect(screen.getByTestId('whatif-edit-count')).toBeTruthy();
    act(() => setLocale('ru'));
    expect(screen.getByTestId('whatif-summary').textContent).toMatch(/^Факт → Правка: /);
    expect(screen.getByTestId('whatif-introduced-heel_lift').textContent).toContain('Новая ошибка: Отрыв пятки');
    expect(screen.getByTestId('whatif-preset-elbows_tucked').textContent).toBe('Локти к корпусу (−25°)');
  });
});
