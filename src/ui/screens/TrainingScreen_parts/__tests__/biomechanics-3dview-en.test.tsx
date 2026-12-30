/**
 * biomechanics-3dview-en.test.tsx — RU/EN-слой 3D-вьюера упражнения (`Biomechanics3DView`)
 * и кинематического 3D полного тела (`BiomechanicsFullBody3D`), итерация 15.
 *
 * В jsdom нет WebGL: `WebGLRenderer`/`PMREMGenerator`/OrbitControls/GLTFLoader подменяются
 * минимальными заглушками (rAF не крутит цикл), чтобы смонтировать HUD/бейдж/подсказку/loading/aria
 * и проверить живое переключение locale `en → ru`. RU-ветка остаётся байт-в-байт прежней.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import type { FullBodyFrame } from '../../../../engines/biomechanics/full-body';
import { getExerciseBySlug } from '../../../../engines/biomechanics/exercises';
import {
  simulateExercise,
  simulatorAnthropometry,
  type SimulationFrame,
} from '../../../../engines/biomechanics/simulator';
import { Biomechanics3DView } from '../Biomechanics3DView';
import { BiomechanicsFullBody3D } from '../BiomechanicsFullBody3D';
import { getLocale, setLocale } from '../BiomechanicsI18n';

// В jsdom нет WebGL: минимальные заглушки рендера/PMREM/контролов/загрузчика (без реального GPU).
vi.mock('three', async () => {
  const actual = await vi.importActual<any>('three');
  class FakeRenderer {
    domElement = document.createElement('canvas');
    toneMapping = 0;
    toneMappingExposure = 1;
    outputColorSpace = '';
    setPixelRatio() {}
    setSize() {}
    setClearColor() {}
    render() {}
    dispose() {}
    forceContextLoss() {}
  }
  class FakePMREMGenerator {
    fromScene() {
      return { texture: null, dispose() {} };
    }
    dispose() {}
  }
  return { ...actual, WebGLRenderer: FakeRenderer, PMREMGenerator: FakePMREMGenerator };
});

vi.mock('three/examples/jsm/controls/OrbitControls.js', () => {
  class FakeTarget {
    x = 0;
    y = 0;
    z = 0;
    set(x: number, y: number, z: number): void {
      this.x = x;
      this.y = y;
      this.z = z;
    }
    clone() {
      const t = new FakeTarget();
      t.set(this.x, this.y, this.z);
      return t;
    }
  }
  return {
    OrbitControls: class {
      target = new FakeTarget();
      enableDamping = false;
      dampingFactor = 0;
      enablePan = false;
      minDistance = 0;
      maxDistance = 0;
      maxPolarAngle = 0;
      enabled = true;
      constructor(_camera: unknown, _domElement: unknown) {}
      addEventListener() {}
      removeEventListener() {}
      update() {}
      dispose() {}
    },
  };
});

// GLB не грузим: модель остаётся в состоянии loading (проверяем badge/hint/loading/aria).
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    load() {}
  },
}));

vi.mock('three/examples/jsm/environments/RoomEnvironment.js', async () => {
  const THREE = await vi.importActual<any>('three');
  return { RoomEnvironment: class extends THREE.Scene {} };
});

function makeSimulation(): SimulationFrame {
  const exercise = getExerciseBySlug('barbell_back_squat_high_bar');
  if (!exercise) throw new Error('builtin exercise barbell_back_squat_high_bar is missing');
  return simulateExercise({ exercise, anthropometry: simulatorAnthropometry(), phasePct: 0, loadKg: 100 });
}

const FULL_BODY_FRAME: FullBodyFrame = {
  phasePct: 0,
  tSec: 0,
  durationSec: 4,
  phaseLabel: 'start',
  modelScope: 'full_body',
  bodyCoverage: [],
  joints: [],
  muscles: [],
  centerOfMass: { x: 0, y: 1, z: 0 },
  contacts: [],
  catalog: { joints: 35, muscles: 107, regions: 8 },
  engineSupport: { supportedJoints: 35, extensionJoints: 0 },
  modelNote: '',
};

const HINT_RU = 'Клик по мышце — выбрать пучок · перетаскивание — орбита · колесо — масштаб';
const HINT_EN = 'Click a muscle to select a bundle · drag to orbit · wheel to zoom';

beforeEach(() => {
  cleanup();
  setLocale('ru');
  vi.stubGlobal('WebGLRenderingContext', class {});
  // rAF-цикл не запускаем: сцена монтируется, но кадры не крутятся.
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  vi.unstubAllGlobals();
});

describe('Biomechanics3DView — RU/EN (итерация 15)', () => {
  it('RU по умолчанию: HUD, счётчики, режим/слой, подсказка, FPS; live EN → без кириллицы; возврат RU', () => {
    const simulation = makeSimulation();
    render(
      <Biomechanics3DView
        simulation={simulation}
        renderMode="MUSCLES_3D_PBR"
        layerDepth={1}
        showForces={false}
        showTrajectory={false}
        showGhost={false}
        height={380}
      />,
    );

    const hudRu = screen.getByTestId('biomech-3d-hud').textContent ?? '';
    expect(hudRu).toContain('3D-АНАТОМИЯ · PBR');
    expect(hudRu).toContain('35 костей · 107 пучков · 109 sub-mesh');
    expect(hudRu).toContain('режим: мышцы · слой: поверхностные');
    expect(screen.getByTestId('biomech-3d-hint').textContent).toBe(HINT_RU);
    expect(screen.getByTestId('biomech-fps').textContent).toBe('WebGL2 PBR · мышцы');

    act(() => setLocale('en'));
    expect(getLocale()).toBe('en');
    const hudEn = screen.getByTestId('biomech-3d-hud').textContent ?? '';
    expect(hudEn).toContain('3D ANATOMY · PBR');
    expect(hudEn).toContain('35 bones · 107 bundles · 109 sub-mesh');
    expect(hudEn).toContain('mode: muscles · layer: superficial');
    expect(screen.getByTestId('biomech-3d-hint').textContent).toBe(HINT_EN);
    expect(screen.getByTestId('biomech-fps').textContent).toBe('WebGL2 PBR · muscles');
    expect(hudEn + (screen.getByTestId('biomech-3d-hint').textContent ?? '')).not.toMatch(/[А-Яа-яЁё]/);

    act(() => setLocale('ru'));
    expect(getLocale()).toBe('ru');
    expect(screen.getByTestId('biomech-3d-hud').textContent).toContain('3D-АНАТОМИЯ · PBR');
    expect(screen.getByTestId('biomech-3d-hud').textContent).toContain('режим: мышцы · слой: поверхностные');
    expect(screen.getByTestId('biomech-3d-hint').textContent).toBe(HINT_RU);
  });

  it('выбранный пучок: слой/активация/режим переводятся (поверхностный + 42% и глубокий без данных), возврат RU', () => {
    const base = makeSimulation();
    const superficial: SimulationFrame = {
      ...base,
      heatmap: { vastus_lateralis: { activation: 0.42, color: '#22c55e', mode: 'CONCENTRIC' } },
    };
    const { rerender } = render(
      <Biomechanics3DView
        simulation={superficial}
        renderMode="MUSCLES_3D_PBR"
        layerDepth={1}
        showForces={false}
        showTrajectory={false}
        showGhost={false}
        selectedBundleId="vastus_lateralis"
      />,
    );
    const selectedRu = () => screen.getByTestId('biomech-3d-selected').textContent ?? '';
    expect(selectedRu()).toContain('слой: поверхностный · активация 42% · режим: концентрический');
    expect(selectedRu()).toContain('выбран в 3D-сцене · модельная оценка');

    act(() => setLocale('en'));
    expect(selectedRu()).toContain('layer: superficial · activation 42% · mode: concentric');
    expect(selectedRu()).toContain('selected in the 3D scene · model estimate');
    expect(selectedRu()).not.toMatch(/[А-Яа-яЁё]/);

    // Глубокий пучок без данных активации (heatmap пуст, fullBodyFrame нет).
    const deepEmpty: SimulationFrame = { ...base, heatmap: {} };
    rerender(
      <Biomechanics3DView
        simulation={deepEmpty}
        renderMode="MUSCLES_3D_PBR"
        layerDepth={2}
        showForces={false}
        showTrajectory={false}
        showGhost={false}
        selectedBundleId="vastus_intermedius"
      />,
    );
    expect(selectedRu()).toContain('layer: deep · activation: no data');
    expect(selectedRu()).not.toMatch(/[А-Яа-яЁё]/);

    act(() => setLocale('ru'));
    expect(selectedRu()).toContain('слой: глубокий · активация: нет данных');
  });

  it('WebGL недоступен (jsdom): fallback-заголовок и текст — RU по умолчанию, EN после setLocale, возврат RU', async () => {
    vi.stubGlobal('WebGLRenderingContext', undefined);
    const simulation = makeSimulation();
    render(
      <Biomechanics3DView
        simulation={simulation}
        renderMode="MUSCLES_3D_PBR"
        layerDepth={1}
        showForces={false}
        showTrajectory={false}
        showGhost={false}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('biomech-3d-fallback')).toBeTruthy());
    const fb = () => screen.getByTestId('biomech-3d-fallback').textContent ?? '';
    expect(fb()).toContain('3D-СЦЕНА НЕДОСТУПНА');
    expect(fb()).toContain('анатомическая модель не подменяется примитивами');

    act(() => setLocale('en'));
    expect(fb()).toContain('3D SCENE UNAVAILABLE');
    expect(fb()).toContain('the anatomical model is not replaced with primitives');
    expect(fb()).not.toMatch(/[А-Яа-яЁё]/);

    act(() => setLocale('ru'));
    expect(fb()).toContain('3D-СЦЕНА НЕДОСТУПНА');
    expect(fb()).toContain('анатомическая модель не подменяется примитивами');
  });

  it('whatIfMuscleOverrides переопределяет активацию выбранного пучка в HUD; новые опциональные пропы 32 упражнений и ghostRetarget принимаются безопасно', () => {
    const base = makeSimulation();
    const sim: SimulationFrame = {
      ...base,
      heatmap: { vastus_lateralis: { activation: 0.2, color: '#0ea5e9', mode: 'ECCENTRIC' } },
    };
    const identityRetarget = {
      quaternions: { Hips: { x: 0, y: 0, z: 0, w: 1 } },
      rootOffset: { x: 0, y: 0, z: 0 },
    };
    render(
      <Biomechanics3DView
        simulation={sim}
        renderMode="MUSCLES_3D_PBR"
        layerDepth={2}
        showForces={true}
        showTrajectory={false}
        showGhost={true}
        retarget={identityRetarget}
        ghostRetarget={identityRetarget}
        whatIfMuscleOverrides={{ vastus_lateralis: 0.87 }}
        exerciseSlug="incline_bench_press_30_45"
        exercisePattern="press"
        stanceWidth="WIDE"
        loadSourceType="FREE_WEIGHT"
        pulleyOriginCm={{ x: -80, y: 30 }}
        benchInclineDeg={35}
        selectedBundleId="vastus_lateralis"
      />,
    );
    expect(screen.getByTestId('biomech-3d-selected').textContent).toContain('активация 87%');
  });

  it('Wave 2: принимает equipmentArchetype (из 31 архетипа 627+ упражнений) и 6-точечный footCop6 без ошибок', () => {
    const sim = makeSimulation();
    render(
      <Biomechanics3DView
        simulation={sim}
        renderMode="COMBINED_3D_FORCES"
        layerDepth={2}
        showForces={true}
        showTrajectory={false}
        showGhost={false}
        exerciseSlug="leg_press_45"
        equipmentArchetype="leg_press"
        loadSourceType="LEVER_MACHINE"
        pulleyOriginCm={{ x: 60, y: 180 }}
        footCop6={{ heelL: 0.48, heelR: 0.5, meta1L: 0.3, meta1R: 0.32, meta5L: 0.22, meta5R: 0.18 }}
      />,
    );
    expect(screen.getByTestId('biomech-3d-hud')).toBeTruthy();
  });

  it('Wave 3: принимает isolateSelected, peelSuperficial, flat utility bench (hip_thrust / dumbbell_one_arm_row) и arm_implement без ошибок', () => {
    const sim = makeSimulation();
    const { rerender } = render(
      <Biomechanics3DView
        simulation={sim}
        renderMode="MUSCLES_3D_PBR"
        layerDepth={1}
        showForces={false}
        showTrajectory={false}
        showGhost={false}
        exerciseSlug="hip_thrust_barbell"
        selectedBundleId="gluteus_maximus_superior"
        isolateSelected={true}
        peelSuperficial={true}
      />,
    );
    expect(screen.getByTestId('biomech-3d-selected').textContent).toContain('gluteus_maximus_superior');

    // Смена на Rolling Thunder (+X 3/4 авто-кадрирование) и тягу гантели одной рукой с плоской скамьёй.
    rerender(
      <Biomechanics3DView
        simulation={sim}
        renderMode="MUSCLES_3D_PBR"
        layerDepth={2}
        showForces={false}
        showTrajectory={false}
        showGhost={false}
        exerciseSlug="rolling_thunder_lift"
        equipmentArchetype="arm_implement"
        cameraPreset="SAGITTAL_LEFT"
        isolateSelected={false}
        peelSuperficial={false}
      />,
    );
    expect(screen.getByTestId('biomech-3d-hud')).toBeTruthy();

    rerender(
      <Biomechanics3DView
        simulation={sim}
        renderMode="MUSCLES_3D_PBR"
        layerDepth={2}
        showForces={false}
        showTrajectory={false}
        showGhost={false}
        exerciseSlug="dumbbell_one_arm_row"
        equipmentArchetype="dumbbell_free"
        cameraPreset="THREE_QUARTER"
      />,
    );
    expect(screen.getByTestId('biomech-3d-hud')).toBeTruthy();
  });
});

describe('BiomechanicsFullBody3D — RU/EN (итерация 15)', () => {
  it('RU по умолчанию: aria, badge, hint, loading; live EN → без кириллицы; возврат RU', () => {
    render(
      <BiomechanicsFullBody3D
        frame={FULL_BODY_FRAME}
        view="oblique"
        zoom={1}
        fitNonce={0}
        labels={[]}
        showLabels={false}
        showPull={false}
        showCom={false}
        showGrid={false}
        threshold={0.1}
        equipmentSlug="barbell_back_squat_high_bar"
      />,
    );

    const stage = () => screen.getByTestId('motion-3d-stage');
    expect(stage().getAttribute('aria-label')).toBe(
      '3D-анатомия полного тела: риггированный скелет и 107 мышечных пучков, поза по фазе движения, линии тяги PULL и центр масс; модельная оценка, не медицинская диагностика',
    );
    expect(stage().textContent).toContain('3D-анатомия · WebGL2 PBR · 35 костей / 107 пучков');
    expect(stage().textContent).toContain(HINT_RU);
    expect(screen.getByTestId('motion-3d-loading').textContent).toBe('Загрузка 3D-анатомии…');

    act(() => setLocale('en'));
    expect(getLocale()).toBe('en');
    expect(stage().getAttribute('aria-label')).toBe(
      'Full-body 3D anatomy: rigged skeleton and 107 muscle bundles, pose by movement phase, PULL pull lines and center of mass; model estimate, not a medical diagnosis',
    );
    expect(stage().textContent).toContain('3D anatomy · WebGL2 PBR · 35 bones / 107 bundles');
    expect(stage().textContent).toContain(HINT_EN);
    expect(screen.getByTestId('motion-3d-loading').textContent).toBe('Loading 3D anatomy…');
    expect(stage().textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(stage().getAttribute('aria-label') ?? '').not.toMatch(/[А-Яа-яЁё]/);

    act(() => setLocale('ru'));
    expect(getLocale()).toBe('ru');
    expect(stage().textContent).toContain('3D-анатомия · WebGL2 PBR · 35 костей / 107 пучков');
    expect(stage().textContent).toContain(HINT_RU);
    expect(screen.getByTestId('motion-3d-loading').textContent).toBe('Загрузка 3D-анатомии…');
  });
});
