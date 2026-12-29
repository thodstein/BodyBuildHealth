/**
 * ArmWrestlingMatch3D.tsx — вкладка «Борьба за столом» в «Армрестлинг: биомеханика стола».
 *
 * 3D-сцена: армрестлинг-стол с подушками и ДВА ПОЛНЫХ АТЛЕТА за столом (корпус, голова,
 * руки, ноги) из локального риггированного `public/models/anatomy_athlete.glb` (35 костей,
 * 107 мышечных пучков, включая корпус: широчайшие, разгибатели спины, трапеция, ромбовидная,
 * прямая/косые живота, квадратная поясницы). Правая (борющаяся) рука ставится 2-звенным IK
 * на подушку и в захват, левая — упор в край стола; корпус наклоняется, наклоняется вбок и
 * скручивается к рабочей руке по прогрессу поединка (`armMatchAthleteDrive`).
 *
 * Детерминированная симуляция поединка (ready → go → attack/defend → middle → pin) по углам
 * кисть/локоть/предплечье и выбранной технике; слабые точки из ARM_BIOMECH подсвечиваются
 * на мышцах ТОЛЬКО своей руки/тела по уровню нагрузки (ok/warn/danger, max-severity), а мышцы
 * корпуса дополнительно подсвечиваются как работающие в стойке; список нагрузок с коррекцией.
 *
 * ЧЕСТНЫЕ ГРАНИЦЫ: это учебная модель (эвристика по углу из ARM_BIOMECH + поза корпуса по
 * прогрессу), а не измерение силы/нагрузки и не диагноз; кинематическая постановка без
 * физики тканей. Один WebGL-контекст, on-demand rAF, dispose/forceContextLoss, fallback без WebGL.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { armLocalize, armPick, useArmLang } from '../../../data/arm-i18n';
import { ARM_BIOMECH, angleJointForWeakPoint, type ArmWeakPoint } from '../../../engines/arm/arm-biomechanics.engine';
import { ARM_TECHNIQUE_LABEL } from '../../../engines/arm/arm-types';
import { ARM_TECHNIQUE_LABELS_EN } from '../../../engines/arm/arm-technique-advisor.engine';
import { armWrestlingTechnique, type ArmWrestlingTechniqueId } from '../../../data/arm-biomechanics-wrestling';
import {
  ARM_MATCH_LIMITS,
  ARM_WEAK_POINT_LABELS_EN,
  armMatchInitialState,
  armMatchLoads,
  armMatchPhaseFor,
  armMatchPose,
  armMatchPower,
  parseArmMatchAngles,
  type ArmMatchAngles,
  type ArmMatchLoad,
  type ArmMatchPhase,
  type ArmMatchState,
} from '../../../engines/arm/arm-table-match.engine';
import {
  ARM_FORCE_VECTOR_COLORS,
  ARM_KEY_TO_ATHLETE_MUSCLES,
  ARM_MATCH_DURATION_SEC,
  ARM_MATCH_PRESETS,
  ARM_MATCH_SPEEDS,
  armMatchAthleteDrive,
  armMatchPresetById,
  armMatchStateAtTimelinePct,
  assessArmMatchHumerusSafety,
  computeArmForceVectors,
  computeArmTorqueSummary,
  poseArmMatchAthlete,
  prepareArmAthlete,
  stepArmMatchWithPreset,
  type ArmAthleteRig,
  type ArmForceVectorKey,
  type ArmMatchPresetDef,
  type ArmMatchPresetId,
  type ArmMatchSpeed,
  type ArmTorqueGroupKey,
} from './arm-match-athlete';
import { ARM_BTN, ARM_BTN_ON, ARM_CARD, ARM_H, ARM_ROW, ARM_SMALL, ARM_TAG } from './BiomechanicsArmPanelShared';
import './ArmMuscles3D.css';

export interface ArmWrestlingMatch3DProps {
  techniqueId: ArmWrestlingTechniqueId;
  weakPointId: ArmWeakPoint;
  wristStr: string;
  elbowStr: string;
  forearmStr: string;
  onTechniqueChange: (id: ArmWrestlingTechniqueId) => void;
  onWeakPointChange: (wp: ArmWeakPoint) => void;
  onAngleChange: (field: 'wrist' | 'elbow' | 'forearm', value: string) => void;
  active?: boolean;
}

// ── Геометрия сцены (метры, пол — y=0) ────────────────────────────────────────────────────
const TABLE_W = 0.92;
const TABLE_D = 0.72;
const TABLE_THICK = 0.05;
/** Высота поверхности стола (реальный армрестлинг-стол ~0.74 м). */
const TABLE_Y = 0.74;
const PAD_THICK = 0.03;
const PAD_TOP_Y = TABLE_Y + PAD_THICK;
/** Высота захвата кистей над столом (центр). */
const GRIP_BASE_Y = TABLE_Y + 0.23;
/** Высота сиденья стула (таз атлета). */
const SEAT_Y = 0.57;
/** Подушки: наша — зелёная (слева/ближе), соперника — красная (справа/дальше). */
const OWN_PAD = { x: -0.17, z: -0.1 };
const OPP_PAD = { x: 0.17, z: 0.1 };
/** Ось «вы → соперник» в плане (диагональ стола). */
const MATCH_AXIS = new THREE.Vector3(0.86, 0, 0.51).normalize();
const OWN_YAW = Math.atan2(MATCH_AXIS.x, MATCH_AXIS.z);
const OPP_YAW = OWN_YAW + Math.PI;

const TECH_ORDER: readonly ArmWrestlingTechniqueId[] = ['hook', 'toproll', 'press'];

const PHASES_RU: Record<ArmMatchPhase, string> = {
  ready: 'Готовность',
  go: 'Старт!',
  attack: 'Атака',
  defend: 'Защита',
  middle: 'Борьба в центре',
  pin_win: 'Победа (прижали)',
  pin_loss: 'Проигрыш (прижали нас)',
};
const PHASES_EN: Record<ArmMatchPhase, string> = {
  ready: 'Ready',
  go: 'Go!',
  attack: 'Attack',
  defend: 'Defend',
  middle: 'Centre battle',
  pin_win: 'Win (pinned)',
  pin_loss: 'Loss (we are pinned)',
};

const FORCE_VECTOR_LABELS: Record<ArmForceVectorKey, { ru: string; en: string; es: string }> = {
  back_pressure: { ru: 'Back Pressure (тяга на себя)', en: 'Back Pressure', es: 'Presión atrás (Back Pressure)' },
  side_pressure: { ru: 'Side Pressure (боковое)', en: 'Side Pressure', es: 'Presión lateral (Side Pressure)' },
  pronation: { ru: 'Pronation (пронация)', en: 'Pronation', es: 'Pronación' },
  cupping: { ru: 'Cupping (сгибание кисти)', en: 'Cupping', es: 'Flexión de muñeca (Cupping)' },
  rising: { ru: 'Rising (подъём костяшек)', en: 'Rising', es: 'Elevación de nudillos (Rising)' },
};

const TORQUE_GROUP_LABELS: Record<ArmTorqueGroupKey, { ru: string; en: string; es: string }> = {
  back_pressure: { ru: 'Спина / тяга на себя', en: 'Back pressure / lats', es: 'Espalda / tracción atrás' },
  side_pressure: { ru: 'Плечо / боковое давление', en: 'Side pressure / shoulder', es: 'Hombro / presión lateral' },
  pronators: { ru: 'Пронаторы предплечья', en: 'Forearm pronators', es: 'Pronadores del antebrazo' },
  wrist_flexors: { ru: 'Сгибатели кисти (cup)', en: 'Wrist flexors (cup)', es: 'Flexores de muñeca (cup)' },
  core_anchor: { ru: 'Кор и якорь корпуса', en: 'Core anchor / trunk', es: 'Core y anclaje del tronco' },
};

interface AthleteVisual {
  rig: ArmAthleteRig;
  muscleMats: Map<string, THREE.MeshStandardMaterial[]>;
}

interface SceneApi {
  applyPose: (
    state: ArmMatchState,
    angles: ArmMatchAngles,
    technique: string,
    presetId: ArmMatchPresetId | null,
    showVectors: boolean,
  ) => void;
  applyLoads: (loads: readonly ArmMatchLoad[]) => void;
  setActive: (active: boolean) => void;
  dispose: () => void;
}

const OWN_MUSCLE_BASE = '#9c3f36';
const OPP_MUSCLE_BASE = '#475569';
const OWN_SKIN = '#c9a184';
const OPP_SKIN = '#8fa4bb';

/** Текстуры материала (карты — Texture-свойства): нужны, чтобы освободить их на unmount. */
function collectMaterialTextures(mat: THREE.Material | null | undefined, into: Set<THREE.Texture>): void {
  if (!mat) return;
  for (const value of Object.values(mat as unknown as Record<string, unknown>)) {
    const tex = value as { isTexture?: boolean } | null | undefined;
    if (tex && tex.isTexture) into.add(tex as THREE.Texture);
  }
}

function assetUrl(rel: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return `${base}/${rel.replace(/^\//, '')}`;
}

export const ArmWrestlingMatch3D: React.FC<ArmWrestlingMatch3DProps> = (props) => {
  const {
    techniqueId,
    weakPointId,
    wristStr,
    elbowStr,
    forearmStr,
    onTechniqueChange,
    onWeakPointChange,
    onAngleChange,
    active = true,
  } = props;
  const locale = useArmLang();
  const t = <T,>(ru: T, enVal: T): T => armPick(locale, ru, enVal);
  const loc = (ru: string, enVal: string): string => armLocalize(locale, ru, enVal);
  const tri = (ru: string, enVal: string, esVal: string): string =>
    locale === 'es' ? esVal : locale === 'en' ? enVal : ru;

  const angles = useMemo(() => parseArmMatchAngles(wristStr, elbowStr, forearmStr), [wristStr, elbowStr, forearmStr]);
  const loads = useMemo(() => armMatchLoads(techniqueId, angles, weakPointId), [techniqueId, angles, weakPointId]);
  const power = useMemo(() => armMatchPower(loads), [loads]);
  const tech = useMemo(() => armWrestlingTechnique(techniqueId), [techniqueId]);

  const [playing, setPlaying] = useState(false);
  const [display, setDisplay] = useState<ArmMatchState>(() => armMatchInitialState());
  const [speed, setSpeed] = useState<ArmMatchSpeed>(1);
  const [activePresetId, setActivePresetId] = useState<ArmMatchPresetId | null>(null);
  const [showVectors, setShowVectors] = useState(true);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  const stageRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<SceneApi | null>(null);
  const stateRef = useRef<ArmMatchState>(armMatchInitialState());
  const powerRef = useRef(power);
  const anglesRef = useRef(angles);
  const techniqueRef = useRef(techniqueId);
  const loadsRef = useRef(loads);
  const speedRef = useRef<ArmMatchSpeed>(speed);
  const presetRef = useRef<ArmMatchPresetId | null>(activePresetId);
  const showVectorsRef = useRef(showVectors);
  const lastPaintRef = useRef(0);

  powerRef.current = power;
  anglesRef.current = angles;
  techniqueRef.current = techniqueId;
  loadsRef.current = loads;
  speedRef.current = speed;
  presetRef.current = activePresetId;
  showVectorsRef.current = showVectors;

  const applyNow = () => {
    apiRef.current?.applyPose(
      stateRef.current,
      anglesRef.current,
      techniqueRef.current,
      presetRef.current,
      showVectorsRef.current,
    );
  };

  // ── Сцена: стол, стулья, два полных атлета (anatomy_athlete.glb), свет, орбита ─────────────
  useEffect(() => {
    const stage = stageRef.current;
    const mount = mountRef.current;
    if (!stage || !mount) return undefined;

    let disposed = false;
    const fail = (reason: string) => {
      if (!disposed) {
        setUnavailable(reason);
        setStatus('error');
      }
    };
    if (typeof window === 'undefined' || typeof WebGLRenderingContext === 'undefined') {
      fail('webgl_missing');
      return undefined;
    }
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch {
      fail('webgl_context');
      return undefined;
    }

    let viewWidth = Math.max(1, stage.clientWidth || 480);
    let viewHeight = Math.max(1, stage.clientHeight || 420);
    renderer.setPixelRatio(Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 1.75));
    renderer.setSize(viewWidth, viewHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor('#050b16', 1);

    const canvas = renderer.domElement;
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.setAttribute('data-testid', 'armw-match-canvas');
    canvas.setAttribute('aria-hidden', 'true');
    mount.appendChild(canvas);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050b16');
    scene.fog = new THREE.Fog('#050b16', 6.5, 17);

    const pmrem = new THREE.PMREMGenerator(renderer);
    let envRT: THREE.WebGLRenderTarget | null = null;
    const envScene = new RoomEnvironment();
    try {
      envRT = pmrem.fromScene(envScene, 0.04);
      scene.environment = envRT.texture;
    } catch {
      envRT = null;
    } finally {
      envScene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mm of mats) mm?.dispose?.();
      });
    }

    scene.add(new THREE.HemisphereLight('#e8f1ff', '#0b1220', 0.95));
    const key = new THREE.DirectionalLight('#fff2df', 2.4);
    key.position.set(2.2, 3.4, 2.8);
    scene.add(key);
    const fill = new THREE.DirectionalLight('#38bdf8', 0.85);
    fill.position.set(-2.8, 1.8, 1.8);
    scene.add(fill);
    const rim = new THREE.DirectionalLight('#fbbf24', 0.85);
    rim.position.set(0, 2.8, -3.0);
    scene.add(rim);

    // ── Инвентарь (стол, подушки, стулья, пол) — не анатомия ────────────────────────────────
    const disposable: THREE.BufferGeometry[] = [];
    const tableMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.82, metalness: 0 });
    const legMat = new THREE.MeshStandardMaterial({ color: '#141c2b', roughness: 0.85, metalness: 0 });
    const padMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9, metalness: 0 });
    const lineMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.5, metalness: 0 });
    const ownPadMat = new THREE.MeshStandardMaterial({ color: '#14532d', roughness: 0.85, metalness: 0 });
    const oppPadMat = new THREE.MeshStandardMaterial({ color: '#7f1d1d', roughness: 0.85, metalness: 0 });
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#050b16',
      roughness: 0.98,
      metalness: 0,
      envMapIntensity: 0.12,
    });
    const seatMat = new THREE.MeshStandardMaterial({ color: '#1c2638', roughness: 0.8, metalness: 0 });
    const box = (w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh => {
      const geo = new THREE.BoxGeometry(w, h, d);
      disposable.push(geo);
      return new THREE.Mesh(geo, mat);
    };

    // Контактная тень под столом и студией.
    const floorGeo = new THREE.CircleGeometry(3.2, 48);
    disposable.push(floorGeo);
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    scene.add(floor);
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 256;
    shadowCanvas.height = 256;
    const sCtx = shadowCanvas.getContext('2d');
    if (sCtx) {
      const grad = sCtx.createRadialGradient(128, 128, 12, 128, 128, 126);
      grad.addColorStop(0, 'rgba(0,0,0,0.62)');
      grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, 256, 256);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    shadowTex.colorSpace = THREE.SRGBColorSpace;
    const shadowGeo = new THREE.CircleGeometry(1.15, 48);
    disposable.push(shadowGeo);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    const shadowDisk = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisk.rotation.x = -Math.PI / 2;
    shadowDisk.position.y = 0.002;
    scene.add(shadowDisk);

    // Запасная группа примитивов (скрывается сразу после загрузки armwrestling_table.glb).
    const fallbackArena = new THREE.Group();
    scene.add(fallbackArena);

    // Стол: столешница + 4 ножки.
    const tableGroup = new THREE.Group();
    const top = box(TABLE_W, TABLE_THICK, TABLE_D, tableMat);
    top.position.set(0, TABLE_Y - TABLE_THICK / 2, 0);
    tableGroup.add(top);
    const legH = TABLE_Y - TABLE_THICK;
    for (const [lx, lz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      const leg = box(0.055, legH, 0.055, legMat);
      leg.position.set(lx * (TABLE_W / 2 - 0.06), legH / 2, lz * (TABLE_D / 2 - 0.06));
      tableGroup.add(leg);
    }
    const apron = box(TABLE_W * 0.84, 0.05, TABLE_D * 0.78, legMat);
    apron.position.set(0, TABLE_Y - TABLE_THICK - 0.025, 0);
    tableGroup.add(apron);
    fallbackArena.add(tableGroup);

    // Подушки под локоть: наша — зелёная, соперника — красная; центральная линия захвата.
    const ownPad = box(0.16, PAD_THICK, 0.2, ownPadMat);
    ownPad.position.set(OWN_PAD.x, TABLE_Y + PAD_THICK / 2, OWN_PAD.z);
    fallbackArena.add(ownPad);
    const oppPad = box(0.16, PAD_THICK, 0.2, oppPadMat);
    oppPad.position.set(OPP_PAD.x, TABLE_Y + PAD_THICK / 2, OPP_PAD.z);
    fallbackArena.add(oppPad);
    const centreLine = box(0.012, 0.004, TABLE_D * 0.9, lineMat);
    centreLine.position.set(0, TABLE_Y + 0.002, 0);
    fallbackArena.add(centreLine);

    // Стулья под атлетами (сиденье + ножки): позиция по XZ совпадает с тазом атлета.
    const addStool = (cx: number, cz: number) => {
      const seatGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.05, 20);
      disposable.push(seatGeo);
      const seat = new THREE.Mesh(seatGeo, seatMat);
      seat.position.set(cx, 0.48, cz);
      fallbackArena.add(seat);
      for (const [dx, dz] of [
        [-0.11, -0.11],
        [0.11, -0.11],
        [-0.11, 0.11],
        [0.11, 0.11],
      ] as const) {
        const l = box(0.03, 0.46, 0.03, legMat);
        l.position.set(cx + dx, 0.23, cz + dz);
        fallbackArena.add(l);
      }
    };
    // XZ таза сидящих атлетов (прямо под табуретами).
    addStool(-0.5, -0.13);
    addStool(0.5, 0.13);

    const camera = new THREE.PerspectiveCamera(40, viewWidth / viewHeight, 0.05, 40);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 0.7;
    controls.maxDistance = 8;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.set(0, 0.82, 0);
    const fitCamera = () => {
      const aspect = Math.max(0.42, camera.aspect || 1);
      const k = Math.max(1, 1.09 / aspect);
      camera.position.set(-1.0 * k, 0.82 + 0.67 * k, 2.06 * k);
      controls.update();
    };
    fitCamera();

    let needsRender = true;
    let rafId = 0;
    let running = false;
    let visibleInViewport = true;
    let hiddenTab = typeof document !== 'undefined' && document.hidden;
    // Активность приходит через api.setActive из useEffect([active]) (в т.ч. при монтировании).
    let activeScene = false;
    const schedule = () => {
      if (!rafId && running && !disposed) rafId = requestAnimationFrame(tick);
    };
    const invalidate = () => {
      needsRender = true;
      schedule();
    };
    const updateRunning = () => {
      running = activeScene && !hiddenTab && visibleInViewport;
      if (running) invalidate();
    };
    const tick = () => {
      rafId = 0;
      if (disposed || !running) return;
      controls.update();
      if (needsRender) {
        renderer.render(scene, camera);
        needsRender = false;
      }
    };
    controls.addEventListener('change', invalidate);

    let visuals: { own: AthleteVisual; opp: AthleteVisual } | null = null;
    const materials: THREE.Material[] = [];
    const originalMaterials = new Set<THREE.Material>();
    const originalTextures = new Set<THREE.Texture>();
    const disposedGeometries = new Set<THREE.BufferGeometry>();
    let lastPaintSig = '';
    let lastBodyWorking = false;
    let lastEnergy = -1;

    const LEVEL_RANK: Record<ArmMatchLoad['level'], number> = { ok: 1, warn: 2, danger: 3 };
    const LEVEL_COLORS: Record<ArmMatchLoad['level'], { color: string; emissive: string }> = {
      ok: { color: '#22c55e', emissive: '#15803d' },
      warn: { color: '#fbbf24', emissive: '#b45309' },
      danger: { color: '#ef4444', emissive: '#b91c1c' },
    };

    // ── 3D-векторы сил (ArrowHelper, без примитивов тела) и индикатор безопасной зоны плеча ──
    const vectorGroup = new THREE.Group();
    scene.add(vectorGroup);
    const arrowMap = new Map<ArmForceVectorKey, THREE.ArrowHelper>();
    const VECTOR_KEYS: ArmForceVectorKey[] = ['back_pressure', 'side_pressure', 'pronation', 'cupping', 'rising'];
    for (const k of VECTOR_KEYS) {
      const arrow = new THREE.ArrowHelper(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(0, GRIP_BASE_Y, 0),
        0.2,
        new THREE.Color(ARM_FORCE_VECTOR_COLORS[k]).getHex(),
        0.055,
        0.032,
      );
      arrowMap.set(k, arrow);
      vectorGroup.add(arrow);
    }

    const safetyGroup = new THREE.Group();
    scene.add(safetyGroup);
    const haloPts: THREE.Vector3[] = [];
    const HALO_SEGMENTS = 32;
    const HALO_RADIUS = 0.125;
    for (let i = 0; i < HALO_SEGMENTS; i++) {
      const ang = (i / HALO_SEGMENTS) * Math.PI * 2;
      haloPts.push(new THREE.Vector3(Math.cos(ang) * HALO_RADIUS, 0, Math.sin(ang) * HALO_RADIUS));
    }
    const safetyHaloGeo = new THREE.BufferGeometry().setFromPoints(haloPts);
    const safetyHaloMat = new THREE.LineBasicMaterial({ color: '#22c55e' });
    const safetyHalo = new THREE.LineLoop(safetyHaloGeo, safetyHaloMat);
    safetyHalo.position.set(OWN_PAD.x, PAD_TOP_Y + 0.006, OWN_PAD.z);
    safetyGroup.add(safetyHalo);

    const safetyAxisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.35, 0.96, -0.26),
      new THREE.Vector3(OWN_PAD.x, PAD_TOP_Y + 0.015, OWN_PAD.z),
      new THREE.Vector3(0, GRIP_BASE_Y, 0),
    ]);
    const safetyAxisMat = new THREE.LineBasicMaterial({ color: '#22c55e' });
    const safetyAxisLine = new THREE.Line(safetyAxisGeo, safetyAxisMat);
    safetyGroup.add(safetyAxisLine);

    /**
     * Подсветка мышц (только свой атлет; соперник — нейтральный сине-серый тон):
     *  - слабые точки техники → их мышцы (рука + КОРПУС: back_pressure/core_anchor/side_pressure/
     *    shoulder_stab/pectoralis) по уровню нагрузки; при пересечении побеждает САМАЯ ТЯЖЁЛАЯ
     *    нагрузка (danger > warn > ok, выбранная точка в приоритете при равенстве);
     *  - корпус в стойке: когда поединок идёт (bodyWorking), мышцы спины и кора
     *    (back_pressure, core_anchor) подсвечиваются как работающие (базовый 'ok'), если слабая
     *    точка не дала им более тяжёлый уровень; яркость растёт с запасом сил (energy).
     */
    const paintMuscles = (nextLoads: readonly ArmMatchLoad[], bodyWorking: boolean, energy: number) => {
      if (!visuals) return;
      const sig =
        nextLoads.map((l) => `${l.weakPoint}:${l.level}:${l.loadPct}`).join('|') +
        `|bw:${bodyWorking ? 1 : 0}|e:${Math.round(energy * 20)}`;
      if (sig === lastPaintSig) return;
      lastPaintSig = sig;
      lastBodyWorking = bodyWorking;
      lastEnergy = energy;

      for (const v of [visuals.own, visuals.opp]) {
        for (const mats of v.muscleMats.values()) {
          const color = v === visuals.own ? OWN_MUSCLE_BASE : OPP_MUSCLE_BASE;
          for (const m of mats) {
            m.color.set(color);
            m.emissive.set('#000000');
            m.emissiveIntensity = 0;
            m.needsUpdate = true;
          }
        }
      }

      const priority = new Map<string, { level: ArmMatchLoad['level']; rank: number; intensity: number }>();
      nextLoads.forEach((load, idx) => {
        const keys = ARM_BIOMECH[load.weakPoint]?.weakMuscles ?? [];
        const rank = LEVEL_RANK[load.level] * 1000 + (nextLoads.length - idx);
        for (const k of keys) {
          for (const base of ARM_KEY_TO_ATHLETE_MUSCLES[k] || []) {
            const prev = priority.get(base);
            if (!prev || rank > prev.rank) priority.set(base, { level: load.level, rank, intensity: 0.5 });
          }
        }
      });
      if (bodyWorking) {
        const trunkRank = 500; // 'ok' базовая работа корпуса, ниже любой слабой точки
        for (const k of ['back_pressure', 'core_anchor']) {
          for (const base of ARM_KEY_TO_ATHLETE_MUSCLES[k] || []) {
            const prev = priority.get(base);
            if (!prev) priority.set(base, { level: 'ok', rank: trunkRank, intensity: 0.16 + 0.3 * energy });
          }
        }
      }
      for (const [base, info] of priority) {
        const palette = LEVEL_COLORS[info.level];
        for (const m of visuals.own.muscleMats.get(base) || []) {
          m.color.set(palette.color);
          m.emissive.set(palette.emissive);
          m.emissiveIntensity = info.intensity;
          m.needsUpdate = true;
        }
      }
      invalidate();
    };

    /** Цели рук/корпуса для атлета по прогрессу: захват идёт к проигрывающей стороне и вниз. */
    const applyPoseToScene = (
      state: ArmMatchState,
      a: ArmMatchAngles,
      technique: string,
      presetId: ArmMatchPresetId | null,
      vectorsVisible: boolean,
    ) => {
      if (!visuals) return;
      const preset = armMatchPresetById(presetId);
      const pose = armMatchPose(technique, a, state.progress, state.t);
      const p = Math.max(-1, Math.min(1, state.progress));
      const grip = new THREE.Vector3(MATCH_AXIS.x * p * 0.1, GRIP_BASE_Y - Math.abs(p) * 0.15, MATCH_AXIS.z * p * 0.1);
      const energy = Math.max(0, Math.min(1, powerRef.current));
      const baseOwnDrive = armMatchAthleteDrive(p, pose.wobbleDeg);
      const ownDrive = preset
        ? {
            leanDeg: Math.max(4, baseOwnDrive.leanDeg + preset.driveBias.leanDeg),
            sideBendDeg: Math.max(-8, baseOwnDrive.sideBendDeg + preset.driveBias.sideBendDeg),
            twistDeg: baseOwnDrive.twistDeg + preset.driveBias.twistDeg,
            headDeg: baseOwnDrive.headDeg,
          }
        : baseOwnDrive;
      const oppDrive = armMatchAthleteDrive(-p, -pose.wobbleDeg);

      const ownPoseRes = poseArmMatchAthlete(visuals.own.rig, {
        yaw: OWN_YAW,
        seatY: SEAT_Y,
        drive: ownDrive,
        shoulderTarget: new THREE.Vector3(-0.35, 0.96, -0.26),
        elbowTarget: new THREE.Vector3(OWN_PAD.x, PAD_TOP_Y + 0.015, OWN_PAD.z),
        handTarget: grip.clone().addScaledVector(MATCH_AXIS, -0.055),
        armTwistDeg: pose.own.twistDeg,
        wristDeg: pose.own.wristDeg,
        braceHandTarget: new THREE.Vector3(-0.435, TABLE_Y + 0.095, 0.025),
        bracePole: new THREE.Vector3(-0.78, 0.58, 0.08),
      });
      poseArmMatchAthlete(visuals.opp.rig, {
        yaw: OPP_YAW,
        seatY: SEAT_Y,
        drive: oppDrive,
        shoulderTarget: new THREE.Vector3(0.35, 0.96, 0.26),
        elbowTarget: new THREE.Vector3(OPP_PAD.x, PAD_TOP_Y + 0.015, OPP_PAD.z),
        handTarget: grip.clone().addScaledVector(MATCH_AXIS, 0.055),
        armTwistDeg: pose.opp.twistDeg + (preset?.oppTwistBiasDeg ?? 0),
        wristDeg: pose.opp.wristDeg + (preset?.oppWristBiasDeg ?? 0),
        braceHandTarget: new THREE.Vector3(0.435, TABLE_Y + 0.095, -0.025),
        bracePole: new THREE.Vector3(0.78, 0.58, -0.08),
      });

      // Обновление 3D-векторов сил, привязанных к реальным координатам руки.
      vectorGroup.visible = vectorsVisible;
      if (vectorsVisible) {
        const vecs = computeArmForceVectors({
          techniqueId: technique,
          angles: a,
          progress: p,
          pose: ownPoseRes,
          presetId,
        });
        for (const v of vecs) {
          const arrow = arrowMap.get(v.key);
          if (!arrow) continue;
          arrow.position.set(v.origin[0], v.origin[1], v.origin[2]);
          arrow.setDirection(new THREE.Vector3(v.dir[0], v.dir[1], v.dir[2]).normalize());
          arrow.setLength(v.lengthM, Math.min(0.06, v.lengthM * 0.28), 0.032);
        }
      }

      // Обновление 3D-индикатора безопасной зоны плечевой кости (educational biomechanics heuristic).
      const safety = assessArmMatchHumerusSafety({
        angles: a,
        progress: p,
        techniqueId: technique,
        pose: ownPoseRes,
        presetId,
      });
      const safetyColor = safety.level === 'danger' ? '#ef4444' : safety.level === 'caution' ? '#fbbf24' : '#22c55e';
      safetyHaloMat.color.set(safetyColor);
      safetyAxisMat.color.set(safetyColor);
      const posAttr = safetyAxisGeo.getAttribute('position') as THREE.BufferAttribute;
      if (posAttr && posAttr.count >= 3) {
        posAttr.setXYZ(0, ownPoseRes.shoulder[0], ownPoseRes.shoulder[1], ownPoseRes.shoulder[2]);
        posAttr.setXYZ(1, ownPoseRes.elbow[0], ownPoseRes.elbow[1], ownPoseRes.elbow[2]);
        posAttr.setXYZ(2, ownPoseRes.hand[0], ownPoseRes.hand[1], ownPoseRes.hand[2]);
        posAttr.needsUpdate = true;
      }

      const bodyWorking = state.t > 0;
      paintMuscles(loadsRef.current, bodyWorking, energy);
      invalidate();
    };

    const buildAthleteVisual = (rig: ArmAthleteRig, side: 'own' | 'opp'): AthleteVisual => {
      const muscleMats = new Map<string, THREE.MeshStandardMaterial[]>();
      for (const mesh of rig.allMeshes) {
        mesh.frustumCulled = false; // SkinnedMesh: кости выходят за rest-bounds
        const orig = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
        originalMaterials.add(orig); // исходник gltf заменяется клоном — освободим после клонирования
        collectMaterialTextures(orig, originalTextures);
        const mat = orig.clone();
        mat.metalness = 0;
        materials.push(mat);
        mesh.material = mat;
        const name = mesh.name || '';
        if (name === 'skeleton_frame') {
          mat.color.set('#ddd1b8');
          mat.roughness = 0.52;
          mat.envMapIntensity = 1.0;
          mesh.visible = true;
          continue;
        }
        if (name === 'body_skin_surface') {
          mat.color.set(side === 'own' ? OWN_SKIN : OPP_SKIN);
          mat.roughness = 0.52;
          mat.envMapIntensity = 1.1;
          mat.transparent = true;
          mat.opacity = 0.16;
          mat.depthWrite = false;
          mat.side = THREE.DoubleSide;
          mesh.renderOrder = 2;
          continue;
        }
        if (name.startsWith('muscle_')) {
          const base = name.slice('muscle_'.length);
          mat.color.set(side === 'own' ? OWN_MUSCLE_BASE : OPP_MUSCLE_BASE);
          mat.emissive.set('#000000');
          mat.emissiveIntensity = 0;
          mat.roughness = side === 'own' ? 0.44 : 0.48;
          mat.envMapIntensity = 1.15;
          const matArr = muscleMats.get(base) || [];
          matArr.push(mat);
          muscleMats.set(base, matArr);
        }
      }
      return { rig, muscleMats };
    };

    const loader = new GLTFLoader();
    loader.load(
      assetUrl('models/armwrestling_table.glb'),
      (gltf) => {
        if (disposed) {
          const lateTextures = new Set<THREE.Texture>();
          gltf.scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) {
              m.geometry?.dispose();
              const mats = Array.isArray(m.material) ? m.material : [m.material];
              for (const mm of mats) {
                collectMaterialTextures(mm, lateTextures);
                mm?.dispose?.();
              }
            }
          });
          for (const t of lateTextures) t.dispose();
          return;
        }
        gltf.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mm of mats) {
            const sm = mm as THREE.MeshStandardMaterial;
            if (typeof sm.metalness === 'number' && 'envMapIntensity' in sm) {
              sm.envMapIntensity = sm.metalness < 0.5 ? 0.35 : 1.25;
              sm.needsUpdate = true;
            }
            collectMaterialTextures(mm, originalTextures);
            originalMaterials.add(mm);
          }
        });
        fallbackArena.visible = false;
        scene.add(gltf.scene);
        invalidate();
      },
      undefined,
      () => {
        /* запасная геометрия стола остаётся видимой */
      },
    );
    loader.load(
      assetUrl('models/anatomy_athlete.glb'),
      (gltf) => {
        if (disposed) {
          const lateTextures = new Set<THREE.Texture>();
          gltf.scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) {
              m.geometry?.dispose();
              const mats = Array.isArray(m.material) ? m.material : [m.material];
              for (const mm of mats) {
                collectMaterialTextures(mm, lateTextures);
                mm?.dispose?.();
              }
            }
          });
          for (const t of lateTextures) t.dispose();
          return;
        }
        // Клон соперника — через SkeletonUtils (корректная перевязка SkinnedMesh на свои кости).
        const ownRoot = gltf.scene;
        const oppRoot = skeletonClone(gltf.scene);
        scene.add(ownRoot);
        scene.add(oppRoot);
        const ownVisual = buildAthleteVisual(prepareArmAthlete(ownRoot), 'own');
        const oppVisual = buildAthleteVisual(prepareArmAthlete(oppRoot), 'opp');
        // Исходные материалы gltf больше не на мешах (заменены клонами): освобождаем их ресурсы.
        // dispose() материала не трогает общие с клонами текстуры — они остаются валидны.
        for (const orig of originalMaterials) orig.dispose();
        visuals = { own: ownVisual, opp: oppVisual };

        applyPoseToScene(
          stateRef.current,
          anglesRef.current,
          techniqueRef.current,
          presetRef.current,
          showVectorsRef.current,
        );
        setStatus('ready');
      },
      undefined,
      () => fail('model_load'),
    );

    const applySize = () => {
      const w = Math.max(1, stage.clientWidth || viewWidth);
      const h = Math.max(1, stage.clientHeight || viewHeight);
      if (w === viewWidth && h === viewHeight) return;
      viewWidth = w;
      viewHeight = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      fitCamera();
      invalidate();
    };
    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObs = new ResizeObserver(applySize);
      resizeObs.observe(stage);
    }
    window.addEventListener('resize', applySize);
    let interObs: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      interObs = new IntersectionObserver(
        (entries) => {
          const e = entries[0];
          visibleInViewport = e ? e.isIntersecting : true;
          updateRunning();
        },
        { threshold: 0.01 },
      );
      interObs.observe(stage);
    }
    const onVisibility = () => {
      hiddenTab = document.hidden;
      updateRunning();
    };
    document.addEventListener('visibilitychange', onVisibility);
    updateRunning();

    apiRef.current = {
      applyPose: applyPoseToScene,
      applyLoads: (nextLoads) => paintMuscles(nextLoads, lastBodyWorking, Math.max(0, lastEnergy)),
      setActive: (v: boolean) => {
        activeScene = v;
        updateRunning();
      },
      dispose: () => {
        if (rafId) cancelAnimationFrame(rafId);
        resizeObs?.disconnect();
        interObs?.disconnect();
        window.removeEventListener('resize', applySize);
        document.removeEventListener('visibilitychange', onVisibility);
        controls.removeEventListener('change', invalidate);
        controls.dispose();
        scene.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh) return;
          const geo = m.geometry;
          if (geo && !disposedGeometries.has(geo)) {
            disposedGeometries.add(geo);
            geo.dispose();
          }
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mm of mats) mm?.dispose?.();
        });
        for (const arrow of arrowMap.values()) {
          arrow.line?.geometry?.dispose?.();
          (arrow.line?.material as THREE.Material | undefined)?.dispose?.();
          arrow.cone?.geometry?.dispose?.();
          (arrow.cone?.material as THREE.Material | undefined)?.dispose?.();
        }
        arrowMap.clear();
        safetyHaloGeo.dispose();
        safetyHaloMat.dispose();
        safetyAxisGeo.dispose();
        safetyAxisMat.dispose();
        for (const g of disposable) g.dispose();
        for (const m of materials) m.dispose();
        for (const orig of originalMaterials) orig.dispose();
        // Текстуры gltf общие для исходных материалов и клонов: освобождаем после всех материалов.
        for (const t of originalTextures) t.dispose();
        originalTextures.clear();
        shadowTex.dispose();
        shadowMat.dispose();
        for (const baseMat of [tableMat, legMat, padMat, lineMat, ownPadMat, oppPadMat, floorMat, seatMat]) {
          baseMat.dispose();
        }
        scene.environment = null;
        try {
          envRT?.dispose();
          pmrem.dispose();
        } catch {
          /* ignore */
        }
        renderer.dispose();
        renderer.forceContextLoss();
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      },
    };

    return () => {
      disposed = true;
      apiRef.current?.dispose();
      apiRef.current = null;
    };
  }, []);

  // Перерисовка позы при смене углов/техники/пресета/векторов; подсветка нагрузок при смене списка.
  useEffect(() => {
    applyNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [angles.wrist, angles.elbow, angles.forearm, techniqueId, activePresetId, showVectors]);
  useEffect(() => {
    apiRef.current?.applyLoads(loads);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loads]);
  useEffect(() => {
    apiRef.current?.setActive(active !== false);
  }, [active]);

  // Игровой цикл: детерминированные шаги stepArmMatchWithPreset по rAF-времени (без Date.now/Math.random).
  useEffect(() => {
    if (!playing) return undefined;
    let raf = 0;
    let last: number | null = null;
    let stopped = false;
    const loop = (ts: number) => {
      if (stopped) return;
      if (last == null) last = ts;
      const dt = Math.min(0.05, Math.max(0, (ts - last) / 1000)) * speedRef.current;
      last = ts;
      const next = stepArmMatchWithPreset(stateRef.current, dt, powerRef.current, presetRef.current);
      stateRef.current = next;
      apiRef.current?.applyPose(
        next,
        anglesRef.current,
        techniqueRef.current,
        presetRef.current,
        showVectorsRef.current,
      );
      if (ts - lastPaintRef.current >= 80) {
        lastPaintRef.current = ts;
        setDisplay(next);
      } else {
        setDisplay((prev) => (prev.phase === next.phase ? prev : { ...next }));
      }
      if (next.phase === 'pin_win' || next.phase === 'pin_loss') {
        setDisplay(next);
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    if (active) raf = requestAnimationFrame(loop);
    return () => {
      stopped = true;
      if (raf) cancelAnimationFrame(raf);
    };
  }, [playing, active]);

  useEffect(() => {
    if (playing) return;
    // при смене углов/техники на паузе фаза пересчитывается от текущего progress
    const next: ArmMatchState = {
      ...stateRef.current,
      phase: armMatchPhaseFor(stateRef.current.progress, stateRef.current.t, stateRef.current.t > 0),
    };
    stateRef.current = next;
    setDisplay(next);
  }, [angles.wrist, angles.elbow, angles.forearm, techniqueId, playing]);

  const togglePlay = () => {
    if (display.phase === 'pin_win' || display.phase === 'pin_loss') {
      // повторный запуск после фиксации — сброс
      stateRef.current = armMatchInitialState();
      setDisplay(stateRef.current);
      applyNow();
      setPlaying(true);
      return;
    }
    setPlaying((p) => !p);
  };
  const resetMatch = () => {
    setPlaying(false);
    stateRef.current = armMatchInitialState();
    setDisplay(stateRef.current);
    applyNow();
  };

  const applyPreset = (preset: ArmMatchPresetDef) => {
    setPlaying(false);
    setActivePresetId(preset.id);
    presetRef.current = preset.id;
    onTechniqueChange(preset.techniqueId);
    onWeakPointChange(preset.weakPointId);
    onAngleChange('wrist', String(preset.angles.wrist));
    onAngleChange('elbow', String(preset.angles.elbow));
    onAngleChange('forearm', String(preset.angles.forearm));
    stateRef.current = armMatchInitialState();
    setDisplay(stateRef.current);
  };

  const onScrub = (rawPct: number) => {
    setPlaying(false);
    const next = armMatchStateAtTimelinePct(rawPct, powerRef.current, presetRef.current);
    stateRef.current = next;
    setDisplay(next);
    apiRef.current?.applyPose(next, anglesRef.current, techniqueRef.current, presetRef.current, showVectorsRef.current);
  };

  const phaseLabel = (phase: ArmMatchPhase): string => loc(PHASES_RU[phase], PHASES_EN[phase]);
  const techniqueLabel = (id: ArmWrestlingTechniqueId): string =>
    loc(ARM_TECHNIQUE_LABEL[id] ?? id, ARM_TECHNIQUE_LABELS_EN[id] ?? id);
  const weakPointLabel = (wp: ArmWeakPoint): string =>
    loc(ARM_BIOMECH[wp]?.label || wp, ARM_WEAK_POINT_LABELS_EN[wp] || wp);
  const presetLabel = (p: ArmMatchPresetDef): string => tri(p.labelRu, p.labelEn, p.labelEs);
  const presetSummary = (p: ArmMatchPresetDef): string => tri(p.summaryRu, p.summaryEn, p.summaryEs);
  const progressPct = Math.round(((display.progress + 1) / 2) * 100);
  const timelinePct =
    display.phase === 'pin_win' || display.phase === 'pin_loss'
      ? 100
      : Math.max(0, Math.min(100, Math.round((display.t / ARM_MATCH_DURATION_SEC) * 100)));
  const rawJoint = angleJointForWeakPoint(weakPointId);
  const selectedJoint = rawJoint === 'wrist' || rawJoint === 'elbow' || rawJoint === 'forearm' ? rawJoint : null;
  const selectedRange = ARM_BIOMECH[weakPointId]?.angleRangeDeg;
  const fixTarget = selectedJoint && selectedRange ? Math.round((selectedRange[0] + selectedRange[1]) / 2) : null;

  // Поза корпуса для HUD (та же детерминированная функция, что и в 3D): корпус работает в борьбе.
  const activePreset = armMatchPresetById(activePresetId);
  const wobble = Math.sin(display.t * 5.2) * 3.5 * (1 - Math.min(1, Math.abs(display.progress)));
  const baseOwnDrive = armMatchAthleteDrive(display.progress, wobble);
  const ownDrive = activePreset
    ? {
        leanDeg: Math.max(4, baseOwnDrive.leanDeg + activePreset.driveBias.leanDeg),
        sideBendDeg: Math.max(-8, baseOwnDrive.sideBendDeg + activePreset.driveBias.sideBendDeg),
        twistDeg: baseOwnDrive.twistDeg + activePreset.driveBias.twistDeg,
        headDeg: baseOwnDrive.headDeg,
      }
    : baseOwnDrive;
  const oppDrive = armMatchAthleteDrive(-display.progress, -wobble);

  const forceVectors = useMemo(
    () =>
      computeArmForceVectors({
        techniqueId,
        angles,
        progress: display.progress,
        presetId: activePresetId,
      }),
    [techniqueId, angles, display.progress, activePresetId],
  );
  const humerusSafety = useMemo(
    () =>
      assessArmMatchHumerusSafety({
        angles,
        progress: display.progress,
        techniqueId,
        presetId: activePresetId,
      }),
    [angles, display.progress, techniqueId, activePresetId],
  );
  const torqueSummary = useMemo(
    () =>
      computeArmTorqueSummary({
        techniqueId,
        angles,
        progress: display.progress,
        loads,
        presetId: activePresetId,
      }),
    [techniqueId, angles, display.progress, loads, activePresetId],
  );

  const fallbackReason = loc(
    unavailable === 'webgl_missing'
      ? 'WebGL нет в этой среде'
      : unavailable === 'webgl_context'
        ? 'WebGL-контекст недоступен'
        : 'не удалось загрузить локальную модель атлета',
    unavailable === 'webgl_missing'
      ? 'WebGL is not available in this environment'
      : unavailable === 'webgl_context'
        ? 'WebGL context is unavailable'
        : 'could not load the local athlete model',
  );
  const fallbackText = unavailable
    ? t(
        `3D-сцена борьбы недоступна: ${fallbackReason}. Управление углами, нагрузки и коррекция ниже работают без 3D.`,
        `Table match 3D scene is unavailable: ${fallbackReason}. Angle controls, loads and corrections below still work without 3D.`,
      )
    : '';

  return (
    <section data-testid="armw-match" data-arm="armw-match" style={ARM_CARD}>
      <div style={ARM_H}>{t('🤼 Борьба за столом — 3D-симуляция', '🤼 Table wrestling — 3D simulation')}</div>
      <div style={ARM_SMALL}>
        {t(
          'Два атлета за столом: выбери технику, слабую точку и углы (кисть / локоть / предплечье) — модель покажет борьбу и подсветит мышцы слабых точек и работающий корпус по нагрузке. Учебная детерминированная модель, не измерение и не диагноз.',
          'Two athletes at the table: pick a technique, a weak point and the angles (wrist / elbow / forearm) — the model plays the match and highlights weak-point muscles and the working torso by load. Educational deterministic model, not a measurement and not a diagnosis.',
        )}
      </div>

      <div ref={stageRef} className="am-viewer" data-testid="armw-match-stage" style={{ marginTop: 8 }}>
        {unavailable ? (
          <div className="am-fallback" data-testid="armw-match-fallback" role="status">
            <div className="am-fallback-kicker">{t('3D-БОРЬБА НЕДОСТУПНА', '3D MATCH UNAVAILABLE')}</div>
            <p className="am-fallback-text">{fallbackText}</p>
          </div>
        ) : (
          <>
            <div ref={mountRef} className="am-canvas-host" />
            <div className="am-vignette" aria-hidden="true" />
            <span className="am-corner am-corner--tl" aria-hidden="true" />
            <span className="am-corner am-corner--tr" aria-hidden="true" />
            <span className="am-corner am-corner--bl" aria-hidden="true" />
            <span className="am-corner am-corner--br" aria-hidden="true" />
            <div className="am-badge" aria-hidden="true">
              {t('СТОЛ И АТЛЕТЫ · борьба (учебная модель)', 'TABLE & ATHLETES · match (training model)')}
            </div>
            {status === 'loading' && (
              <div className="am-loading" data-testid="armw-match-loading" role="status">
                <span className="am-spinner" aria-hidden="true" />{' '}
                {t('Загрузка сцены борьбы…', 'Loading the match scene…')}
              </div>
            )}
            <div className="am-hint" aria-hidden="true">
              {t(
                'Колесо — масштаб · перетаскивание — орбита · зелёная подушка — вы, красная — соперник',
                'Wheel — zoom · drag — orbit · green pad — you, red pad — opponent',
              )}
            </div>
          </>
        )}
      </div>

      {/* ── Корпус в борьбе (HUD) ───────────────────────────────────────────────── */}
      <div
        data-testid="armw-match-body"
        data-own-lean={Math.round(ownDrive.leanDeg)}
        data-own-side={Math.round(ownDrive.sideBendDeg)}
        data-own-twist={Math.round(ownDrive.twistDeg)}
        data-opp-lean={Math.round(oppDrive.leanDeg)}
        style={{ ...ARM_SMALL, marginTop: 6 }}
      >
        <b>{t('Корпус в борьбе', 'Torso in the match')}:</b> {t('вы', 'you')} — {t('наклон', 'lean')}{' '}
        {Math.round(ownDrive.leanDeg)}° · {t('бок', 'side')} {Math.round(ownDrive.sideBendDeg)}° ·{' '}
        {t('скрутка', 'twist')} {Math.round(ownDrive.twistDeg)}° · {t('соперник', 'opponent')} —{' '}
        {Math.round(oppDrive.leanDeg)}° / {Math.round(oppDrive.sideBendDeg)}° / {Math.round(oppDrive.twistDeg)}°
        <div style={{ marginTop: 2 }}>
          {t(
            'Корпус работает: наклон, боковой наклон и скрутка туловища к рабочей руке; мышцы спины и кора (широчайшие, разгибатели спины, трапеция, ромбовидная, прямая и косые живота, квадратная поясницы) подсвечиваются как работающие, слабые точки техники — по нагрузке. Эвристика, не измерение силы.',
            'The torso works: forward lean, side bend and trunk twist toward the working arm; back and core muscles (lats, spinal erectors, trapezius, rhomboid, rectus and oblique abdominals, quadratus lumborum) are highlighted as working, technique weak points — by load. Heuristic, not a strength measurement.',
          )}
        </div>
      </div>

      {/* ── 5 Pro Matchup Presets ──────────────────────────────────────────────── */}
      <div style={{ marginTop: 8 }} data-testid="armw-match-presets">
        <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
          {tri('⚡ 5 Про-матчапов стола', '⚡ 5 Pro Table Matchups', '⚡ 5 Enfrentamientos Pro de Mesa')}
        </div>
        <div
          style={ARM_ROW}
          role="group"
          aria-label={tri('Про-матчапы армрестлинга', 'Armwrestling pro matchups', 'Enfrentamientos pro de pulso')}
        >
          {ARM_MATCH_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              data-testid={`armw-match-preset-${preset.id}`}
              aria-pressed={activePresetId === preset.id}
              style={activePresetId === preset.id ? ARM_BTN_ON : ARM_BTN}
              onClick={() => applyPreset(preset)}
            >
              {presetLabel(preset)}
            </button>
          ))}
        </div>
        {activePreset && (
          <div data-testid="armw-match-preset-summary" style={{ ...ARM_SMALL, marginTop: 4 }}>
            <b>{presetLabel(activePreset)}:</b> {presetSummary(activePreset)}
          </div>
        )}
      </div>

      {/* ── 3D-векторы сил и зона безопасности плечевой кости (HUD) ────────────── */}
      <div style={{ ...ARM_ROW, marginTop: 8 }}>
        <button
          type="button"
          data-testid="armw-match-toggle-vectors"
          aria-pressed={showVectors}
          style={showVectors ? ARM_BTN_ON : ARM_BTN}
          onClick={() => setShowVectors((v) => !v)}
        >
          {showVectors
            ? tri('↗ 3D-векторы сил: вкл', '↗ 3D Force Vectors: ON', '↗ Vectores de fuerza 3D: SÍ')
            : tri('↗ 3D-векторы сил: выкл', '↗ 3D Force Vectors: OFF', '↗ Vectores de fuerza 3D: NO')}
        </button>
      </div>
      {showVectors && (
        <div
          data-testid="armw-match-vectors-hud"
          style={{
            ...ARM_ROW,
            marginTop: 6,
            padding: '6px 8px',
            borderRadius: 10,
            background: 'var(--surface-2, rgba(255,255,255,0.04))',
          }}
        >
          {forceVectors.map((vec) => (
            <span
              key={vec.key}
              data-testid={`armw-match-vec-${vec.key}`}
              data-magnitude={Math.round(vec.magnitude * 100)}
              style={{ ...ARM_TAG, borderColor: vec.colorHex, color: 'var(--text, #f8fafc)' }}
            >
              <span
                aria-hidden="true"
                style={{
                  display: 'inline-block',
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  background: vec.colorHex,
                  marginRight: 5,
                }}
              />
              {tri(FORCE_VECTOR_LABELS[vec.key].ru, FORCE_VECTOR_LABELS[vec.key].en, FORCE_VECTOR_LABELS[vec.key].es)} ·{' '}
              {Math.round(vec.magnitude * 100)}%
            </span>
          ))}
        </div>
      )}

      {/* ── Humerus Safety Zone Indicator (educational biomechanics heuristic) ── */}
      <div
        data-testid="armw-match-humerus-safety"
        data-level={humerusSafety.level}
        data-risk={humerusSafety.riskScore}
        aria-live="polite"
        style={{
          ...ARM_SMALL,
          marginTop: 8,
          padding: '8px 10px',
          borderRadius: 10,
          border: `1px solid ${
            humerusSafety.level === 'danger' ? '#ef4444' : humerusSafety.level === 'caution' ? '#fbbf24' : '#22c55e'
          }`,
          background: 'var(--surface-2, rgba(255,255,255,0.04))',
        }}
      >
        <div style={{ ...ARM_ROW, justifyContent: 'space-between' }}>
          <b
            style={{
              color:
                humerusSafety.level === 'danger'
                  ? '#ef4444'
                  : humerusSafety.level === 'caution'
                    ? '#fbbf24'
                    : '#22c55e',
            }}
          >
            {humerusSafety.level === 'danger'
              ? tri(
                  '⚠ Зона риска плечевой кости (break-arm plane)',
                  '⚠ Humerus Danger Zone (break-arm plane)',
                  '⚠ Zona de riesgo humeral (plano break-arm)',
                )
              : humerusSafety.level === 'caution'
                ? tri(
                    '△ Зона внимания оси плечевой кости',
                    '△ Humerus Axis Caution Zone',
                    '△ Zona de precaución del eje humeral',
                  )
                : tri(
                    '✓ Безопасная зона оси плечевой кости',
                    '✓ Safe Humerus Axis Zone',
                    '✓ Zona segura del eje humeral',
                  )}
          </b>
          <span style={{ color: 'var(--text, #f8fafc)', fontWeight: 700 }}>
            {tri('индекс риска', 'risk index', 'índice de riesgo')} {humerusSafety.riskScore}/100 ·{' '}
            {tri('локоть', 'elbow', 'codo')} {humerusSafety.elbowAngleDeg}°
          </span>
        </div>
        <div style={{ marginTop: 3 }}>
          {(locale === 'es'
            ? humerusSafety.reasonsEs
            : locale === 'en'
              ? humerusSafety.reasonsEn
              : humerusSafety.reasonsRu
          ).join(' · ')}
        </div>
        <div style={{ marginTop: 2, opacity: 0.85 }}>
          {tri(
            'Учебная биомеханическая эвристика, не медицинский диагноз.',
            'Educational biomechanics heuristic, not a medical diagnosis.',
            'Heurística biomecánica educativa, no es diagnóstico médico.',
          )}
        </div>
      </div>

      {/* ── Live Biomechanics Torque & Leverage Summary HUD ──────────────────── */}
      <div
        data-testid="armw-match-torque-hud"
        data-leverage={torqueSummary.leverageIndex.toFixed(2)}
        style={{
          ...ARM_SMALL,
          marginTop: 8,
          padding: '8px 10px',
          borderRadius: 10,
          background: 'var(--surface-2, rgba(255,255,255,0.04))',
        }}
      >
        <div style={{ ...ARM_ROW, justifyContent: 'space-between', marginBottom: 4 }}>
          <b style={{ color: 'var(--text, #f8fafc)' }}>
            {tri(
              '⚙ Сводка моментов и рычага (корпус / рука)',
              '⚙ Torque & Leverage Summary (trunk / arm)',
              '⚙ Resumen de torque y palanca (tronco / brazo)',
            )}
          </b>
          <span
            data-testid="armw-match-pad-status"
            data-aligned={torqueSummary.elbowPadAligned ? 'true' : 'false'}
            style={{ color: torqueSummary.elbowPadAligned ? '#22c55e' : '#f59e0b', fontWeight: 700 }}
          >
            {torqueSummary.elbowPadAligned
              ? tri(
                  `✓ Локоть на подушке (дрейф ${torqueSummary.elbowPadDriftCm} см)`,
                  `✓ Elbow aligned on pad (drift ${torqueSummary.elbowPadDriftCm} cm)`,
                  `✓ Codo alineado en almohadilla (deriva ${torqueSummary.elbowPadDriftCm} cm)`,
                )
              : tri(
                  `⚠ Смещение локтя (${torqueSummary.elbowPadDriftCm} см)`,
                  `⚠ Elbow off pad (${torqueSummary.elbowPadDriftCm} cm)`,
                  `⚠ Codo fuera de almohadilla (${torqueSummary.elbowPadDriftCm} cm)`,
                )}{' '}
            · {tri('рычаг', 'leverage', 'palanca')} {torqueSummary.leverageIndex.toFixed(2)}×
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 6 }}>
          {torqueSummary.groups.map((g) => {
            const barColor = g.level === 'danger' ? '#ef4444' : g.level === 'warn' ? '#fbbf24' : '#22c55e';
            return (
              <div
                key={g.key}
                data-testid={`armw-match-torque-${g.key}`}
                data-load={g.loadPct}
                style={{
                  padding: '5px 7px',
                  borderRadius: 8,
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.1))',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                  <span style={{ color: 'var(--text, #f8fafc)', fontWeight: 700 }}>
                    {tri(TORQUE_GROUP_LABELS[g.key].ru, TORQUE_GROUP_LABELS[g.key].en, TORQUE_GROUP_LABELS[g.key].es)}
                  </span>
                  <span style={{ color: barColor, fontWeight: 800 }}>{g.loadPct}%</span>
                </div>
                <div
                  aria-hidden="true"
                  style={{ height: 5, borderRadius: 999, background: 'rgba(148,163,184,0.25)', marginTop: 4 }}
                >
                  <div style={{ height: 5, borderRadius: 999, width: `${g.loadPct}%`, background: barColor }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Техника и слабая точка ─────────────────────────────────────────────── */}
      <div style={{ ...ARM_ROW, marginTop: 8 }} role="group" aria-label={t('Техника борьбы', 'Match technique')}>
        {TECH_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            data-testid={`armw-match-tech-${id}`}
            aria-pressed={techniqueId === id}
            style={techniqueId === id ? ARM_BTN_ON : ARM_BTN}
            onClick={() => {
              setActivePresetId(null);
              presetRef.current = null;
              onTechniqueChange(id);
            }}
          >
            {techniqueLabel(id)}
          </button>
        ))}
      </div>
      <div
        style={{ ...ARM_ROW, marginTop: 6 }}
        role="group"
        aria-label={t('Слабая точка техники', 'Technique weak point')}
      >
        {(tech.weakPoints as ArmWeakPoint[]).map((wp) => (
          <button
            key={wp}
            type="button"
            data-testid={`armw-match-wp-${wp}`}
            aria-pressed={weakPointId === wp}
            style={weakPointId === wp ? ARM_BTN_ON : ARM_BTN}
            onClick={() => onWeakPointChange(wp)}
          >
            {weakPointLabel(wp)}
          </button>
        ))}
      </div>

      {/* ── Углы (общие с вкладкой «Справочник») ───────────────────────────────── */}
      <div style={{ marginTop: 8 }} data-testid="armw-match-angles">
        {(
          [
            ['wrist', t('Кисть, °', 'Wrist, °'), angles.wrist, ARM_MATCH_LIMITS.wrist],
            ['elbow', t('Локоть, °', 'Elbow, °'), angles.elbow, ARM_MATCH_LIMITS.elbow],
            [
              'forearm',
              t('Предплечье, ° (0° супинация ↔ 180° пронация)', 'Forearm, ° (0° supination ↔ 180° pronation)'),
              angles.forearm,
              ARM_MATCH_LIMITS.forearm,
            ],
          ] as const
        ).map(([field, label, value, lim]) => (
          <label key={field} style={{ display: 'block', marginTop: 4 }}>
            <span style={ARM_SMALL}>
              {label}: <b>{value}°</b>
            </span>
            <input
              type="range"
              data-testid={`armw-match-${field}`}
              aria-label={label}
              min={lim[0]}
              max={lim[1]}
              step={1}
              value={value}
              onChange={(e) => onAngleChange(field, e.target.value)}
              style={{ width: '100%', minHeight: 44, accentColor: '#f59e0b' }}
            />
          </label>
        ))}
        <div style={{ ...ARM_ROW, marginTop: 4 }}>
          <button
            type="button"
            data-testid="armw-match-fix-angle"
            style={ARM_BTN}
            disabled={fixTarget == null || selectedJoint == null}
            onClick={() => {
              if (selectedJoint && fixTarget != null) onAngleChange(selectedJoint, String(fixTarget));
            }}
          >
            {selectedJoint && fixTarget != null
              ? t(
                  `Угол к рабочему диапазону (${selectedRange?.[0]}–${selectedRange?.[1]}°)`,
                  `Set angle to working range (${selectedRange?.[0]}–${selectedRange?.[1]}°)`,
                )
              : t('Для этой точки нет числового угла', 'No numeric angle for this weak point')}
          </button>
          <button type="button" data-testid="armw-match-toggle" style={ARM_BTN_ON} onClick={togglePlay}>
            {playing
              ? t('⏸ Пауза', '⏸ Pause')
              : display.phase === 'pin_win' || display.phase === 'pin_loss'
                ? t('↻ Ещё раз', '↻ Again')
                : t('▶ Старт', '▶ Start')}
          </button>
          <button type="button" data-testid="armw-match-reset" style={ARM_BTN} onClick={resetMatch}>
            {t('Сброс', 'Reset')}
          </button>
        </div>

        {/* ── Интерактивный таймлайн-скраббер (0–100%) и скорость (0.25x | 0.5x | 1.0x) ── */}
        <div style={{ marginTop: 8 }} data-testid="armw-match-timeline-controls">
          <label style={{ display: 'block' }}>
            <span style={ARM_SMALL}>
              {tri(
                'Таймлайн поединка (0–100%)',
                'Match timeline scrubber (0–100%)',
                'Línea de tiempo del combate (0–100%)',
              )}
              : <b>{timelinePct}%</b> · {display.t.toFixed(1)} {tri('с', 's', 's')}
            </span>
            <input
              type="range"
              data-testid="armw-match-scrubber"
              aria-label={tri(
                'Таймлайн поединка, %',
                'Match timeline scrubber, %',
                'Control de línea de tiempo del combate, %',
              )}
              min={0}
              max={100}
              step={1}
              value={timelinePct}
              onChange={(e) => onScrub(Number(e.target.value))}
              style={{ width: '100%', minHeight: 44, accentColor: '#38bdf8' }}
            />
          </label>
          <div
            style={{ ...ARM_ROW, marginTop: 4 }}
            role="group"
            aria-label={tri('Скорость симуляции', 'Simulation speed', 'Velocidad de simulación')}
          >
            <span style={ARM_SMALL}>{tri('Скорость:', 'Speed:', 'Velocidad:')}</span>
            {ARM_MATCH_SPEEDS.map((sp) => (
              <button
                key={sp}
                type="button"
                data-testid={`armw-match-speed-${sp}`}
                aria-pressed={speed === sp}
                style={speed === sp ? ARM_BTN_ON : ARM_BTN}
                onClick={() => setSpeed(sp)}
              >
                {sp === 1 ? '1.0x' : `${sp}x`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Состояние поединка ─────────────────────────────────────────────────── */}
      <div
        data-testid="armw-match-status"
        data-phase={display.phase}
        data-progress={display.progress.toFixed(2)}
        aria-live="polite"
        style={{ ...ARM_SMALL, marginTop: 8 }}
      >
        <b>{t('Фаза', 'Phase')}:</b> {phaseLabel(display.phase)} ·{' '}
        <span data-testid="armw-match-phase">{phaseLabel(display.phase)}</span> · {t('перевес', 'advantage')}{' '}
        {Math.round(display.progress * 100)}% · {t('запас сил', 'power')} {Math.round(power * 100)}%
        <div
          aria-hidden="true"
          style={{
            height: 8,
            borderRadius: 999,
            background: 'rgba(148,163,184,0.25)',
            marginTop: 4,
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              bottom: 0,
              width: `${progressPct}%`,
              background: display.progress >= 0 ? '#22c55e' : '#ef4444',
              transition: 'width 80ms linear',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: 0,
              bottom: 0,
              width: 1,
              background: 'rgba(248,250,252,0.5)',
            }}
          />
        </div>
        {(display.phase === 'pin_win' || display.phase === 'pin_loss') && (
          <div data-testid="armw-match-outcome" style={{ marginTop: 4, fontWeight: 800 }}>
            {display.phase === 'pin_win'
              ? t(
                  '✓ Победа: соперник прижат — углы и техника выдержали.',
                  '✓ Win: opponent pinned — angles and technique held.',
                )
              : t(
                  '✗ Поражение: слабая точка не выдержала — исправь угол и попробуй снова.',
                  '✗ Loss: the weak point failed — fix the angle and try again.',
                )}
          </div>
        )}
      </div>

      {/* ── Нагрузка слабых точек и коррекция углов ────────────────────────────── */}
      <div data-testid="armw-match-loads" style={{ marginTop: 8 }}>
        <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
          {t('Нагрузка слабых точек (эвристика по углу)', 'Weak-point load (angle-based heuristic)')}
        </div>
        {loads.map((load) => {
          const color = load.level === 'danger' ? '#ef4444' : load.level === 'warn' ? '#fbbf24' : '#22c55e';
          const statusText =
            load.inRange === null
              ? t('нет числового угла — контроль по технике', 'no numeric angle — control by technique')
              : load.level === 'danger'
                ? t('вне диапазона', 'out of range')
                : load.level === 'warn'
                  ? t('у границы', 'near the edge')
                  : t('в диапазоне', 'in range');
          return (
            <div
              key={load.weakPoint}
              data-testid={`armw-match-load-${load.weakPoint}`}
              data-level={load.level}
              data-load={load.loadPct}
              style={{ ...ARM_TAG, display: 'block', marginTop: 6, whiteSpace: 'normal' }}
            >
              <div style={{ ...ARM_ROW, justifyContent: 'space-between' }}>
                <b>{weakPointLabel(load.weakPoint)}</b>
                <span style={{ color }}>
                  {load.loadPct}% · {statusText}
                  {load.angle != null ? ` · ${t('угол', 'angle')} ${load.angle}°` : ''}
                </span>
              </div>
              <div
                aria-hidden="true"
                style={{ height: 6, borderRadius: 999, background: 'rgba(148,163,184,0.25)', marginTop: 4 }}
              >
                <div style={{ height: 6, borderRadius: 999, width: `${load.loadPct}%`, background: color }} />
              </div>
              <div style={{ ...ARM_SMALL, marginTop: 4 }}>{loc(load.correctionRu, load.correctionEn)}</div>
            </div>
          );
        })}
      </div>

      <div style={{ ...ARM_SMALL, marginTop: 8 }} data-testid="armw-match-disclaimer">
        {t(
          'Учебная модель: нагрузка — эвристика по удалённости угла от рабочего диапазона ARM_BIOMECH, а не измерение силы; 3D-сцена — кинематическая постановка полного тела (корпус, руки, ноги) из локальной анатомической модели, без физики тканей. Не диагноз и не медицинская рекомендация.',
          'Training model: load is a heuristic based on distance from the ARM_BIOMECH working range, not a strength measurement; the 3D scene is a kinematic staging of the full body (torso, arms, legs) from the local anatomical model, without tissue physics. Not a diagnosis or medical advice.',
        )}
      </div>
    </section>
  );
};

export default ArmWrestlingMatch3D;
