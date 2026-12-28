/**
 * ArmWrestlingMatch3D.tsx — вкладка «Борьба за столом» в «Армрестлинг: биомеханика стола».
 *
 * 3D-сцена: две руки (наша и соперника) из локального `public/models/arm-muscles.glb` на
 * армрестлинг-столе с подушками; детерминированная симуляция поединка (ready → go → attack/
 * defend → pin) по углам кисть/локоть/предплечье и выбранной технике; слабые точки из
 * ARM_BIOMECH подсвечиваются на мышцах по уровню нагрузки (ok/warn/danger) и показываются
 * списком с подсказкой коррекции угла.
 *
 * ЧЕСТНЫЕ ГРАНИЦЫ: это учебная модель (эвристика по углу из ARM_BIOMECH), а не измерение
 * силы/нагрузки и не диагноз; сегментная анимация рук (плечо/предплечье/кисть вращаются
 * группами мешей) не является анатомической биомеханической симуляцией тканей.
 * Один WebGL-контекст, on-demand rAF, dispose/forceContextLoss, fallback без примитивов.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { useLocale } from '../../../data/interactions-labels';
import { ARM_KEY_TO_MUSCLE_MESHES, parseArmMuscleMeshName } from '../../../data/biomechanics/arm-muscle-meshes';
import armMusclesMeta from '../../../data/biomechanics/arm-muscles-meta.json';
import { ARM_BIOMECH, angleJointForWeakPoint, type ArmWeakPoint } from '../../../engines/arm/arm-biomechanics.engine';
import { ARM_TECHNIQUE_LABEL } from '../../../engines/arm/arm-types';
import { ARM_TECHNIQUE_LABELS_EN } from '../../../engines/arm/arm-technique-advisor.engine';
import { armWrestlingTechnique, type ArmWrestlingTechniqueId } from '../../../data/arm-biomechanics-wrestling';
import {
  ARM_MATCH_LIMITS,
  armMatchInitialState,
  armMatchLoads,
  armMatchPhaseFor,
  armMatchPose,
  armMatchPower,
  armMatchWeakPointLabel,
  parseArmMatchAngles,
  stepArmMatch,
  type ArmMatchAngles,
  type ArmMatchLoad,
  type ArmMatchPhase,
  type ArmMatchState,
} from '../../../engines/arm/arm-table-match.engine';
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

const HAND_BASES = new Set([
  'abductor_pollicis_brevis',
  'flexor_pollicis_brevis',
  'flexor_pollicis_brevis_superficial',
  'opponens_pollicis',
  'adductor_pollicis_oblique',
  'adductor_pollicis_transverse',
  'abductor_digiti_minimi',
  'flexor_digiti_minimi_brevis',
  'opponens_digiti_minimi',
  'dorsal_interossei',
  'lumbricals',
  'palmar_interossei',
]);

const FOREARM_BASES = new Set([
  'pronator_teres_humeral',
  'pronator_teres_ulnar',
  'pronator_quadratus',
  'supinator',
  'flexor_carpi_radialis',
  'flexor_carpi_ulnaris_humeral',
  'flexor_carpi_ulnaris_ulnar',
  'palmaris_longus',
  'flexor_digitorum_superficialis_1',
  'flexor_digitorum_superficialis_2',
  'flexor_digitorum_profundus',
  'flexor_pollicis_longus',
  'extensor_carpi_radialis_longus',
  'extensor_carpi_radialis_brevis',
  'extensor_carpi_ulnaris_1',
  'extensor_carpi_ulnaris_2',
  'extensor_digitorum',
  'extensor_indicis',
  'extensor_pollicis_longus',
  'extensor_pollicis_brevis',
  'abductor_pollicis_longus',
  'brachioradialis',
  'anconeus',
  'radius',
  'ulna',
]);

function regionOfBase(base: string): 'upper' | 'forearm' | 'hand' {
  if (HAND_BASES.has(base)) return 'hand';
  if (FOREARM_BASES.has(base)) return 'forearm';
  return 'upper';
}

/** Крупные листы плечевого пояса/корпуса (трапеция, зубчатая, лопатка, ключица, манжета) —
 *  в настольной сцене не используются: без них рука на столе выглядит как рука, а не «веер». */
const MATCH_EXCLUDED_BASES = new Set([
  'scapula',
  'clavicle',
  'trapezius_ascending',
  'trapezius_transverse',
  'trapezius_descending',
  'serratus_anterior',
  'levator_scapulae',
  'supraspinatus',
  'infraspinatus',
  'teres_minor',
  'teres_major',
  'subscapularis',
]);

const META = armMusclesMeta as unknown as { anchors: Record<string, [number, number, number]> };
const ANCHORS_R = {
  shoulder: META.anchors?.shoulder_r ?? [-0.165, 0.23, 0],
  elbow: META.anchors?.elbow_r ?? [-0.21, -0.04, 0],
  wrist: META.anchors?.wrist_r ?? [-0.25, -0.27, 0.03],
};

const PAD_TOP_Y = 0.1;
const TABLE_W = 0.92;
const TABLE_D = 0.72;
const TABLE_H = 0.06;

function assetUrl(rel: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return `${base}/${rel.replace(/^\//, '')}`;
}

interface ArmRig {
  root: THREE.Group;
  forearmFlex: THREE.Group;
  forearmTwist: THREE.Group;
  wristPivot: THREE.Group;
  twistAxis: THREE.Vector3;
  anatForearmAngle: number;
}

interface SceneApi {
  applyPose: (state: ArmMatchState, angles: ArmMatchAngles, technique: string) => void;
  applyLoads: (loads: readonly ArmMatchLoad[]) => void;
  setActive: (active: boolean) => void;
  dispose: () => void;
}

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

function buildRig(sceneRoot: THREE.Object3D, materials: THREE.Material[], geometries: THREE.BufferGeometry[]): ArmRig {
  const { elbow: E, wrist: W } = ANCHORS_R;
  const root = new THREE.Group();
  const upper = new THREE.Group();
  const forearmFlex = new THREE.Group();
  const forearmTwist = new THREE.Group();
  const wristPivot = new THREE.Group();
  wristPivot.position.set(W[0] - E[0], W[1] - E[1], W[2] - E[2]);
  forearmFlex.add(forearmTwist);
  forearmTwist.add(wristPivot);
  root.add(upper);
  root.add(forearmFlex);

  const meshes: THREE.Mesh[] = [];
  sceneRoot.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) meshes.push(mesh);
  });
  for (const mesh of meshes) {
    const parsed = parseArmMuscleMeshName(mesh.name);
    if (!parsed || parsed.side !== 'r') continue;
    if (MATCH_EXCLUDED_BASES.has(parsed.base)) continue;
    const region = regionOfBase(parsed.base);
    const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
    mat.metalness = 0;
    mat.roughness = parsed.group === 'bone' ? 0.72 : 0.6;
    mat.color.set(parsed.group === 'bone' ? '#b9ab90' : '#7f3b35');
    mesh.material = mat;
    materials.push(mat);
    geometries.push(mesh.geometry);
    const clone = mesh.clone();
    clone.material = mat;
    if (region === 'hand') {
      clone.position.set(-W[0], -W[1], -W[2]);
      clone.rotation.set(0, 0, 0);
      clone.scale.set(1, 1, 1);
      wristPivot.add(clone);
    } else if (region === 'forearm') {
      clone.position.set(-E[0], -E[1], -E[2]);
      forearmTwist.add(clone);
    } else {
      clone.position.set(-E[0], -E[1], -E[2]);
      upper.add(clone);
    }
  }
  const fdir = new THREE.Vector3(W[0] - E[0], W[1] - E[1], W[2] - E[2]);
  const anatForearmAngle = Math.atan2(fdir.z, fdir.y);
  const twistAxis = fdir.clone().normalize();
  return { root, forearmFlex, forearmTwist, wristPivot, twistAxis, anatForearmAngle };
}

function applyRigPose(rig: ArmRig, targetDeg: number, twistDeg: number, wristDeg: number, tiltDeg: number): void {
  const DEG = Math.PI / 180;
  rig.forearmFlex.rotation.x = targetDeg * DEG - rig.anatForearmAngle;
  rig.forearmTwist.quaternion.setFromAxisAngle(rig.twistAxis, twistDeg * DEG);
  rig.wristPivot.rotation.x = -wristDeg * DEG * 0.7;
  rig.root.rotation.z = -tiltDeg * DEG;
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
  const locale = useLocale();
  const en = locale === 'en';
  const t = <T,>(ru: T, enVal: T): T => (en ? enVal : ru);

  const angles = useMemo(() => parseArmMatchAngles(wristStr, elbowStr, forearmStr), [wristStr, elbowStr, forearmStr]);
  const loads = useMemo(() => armMatchLoads(techniqueId, angles, weakPointId), [techniqueId, angles, weakPointId]);
  const power = useMemo(() => armMatchPower(loads), [loads]);
  const tech = useMemo(() => armWrestlingTechnique(techniqueId), [techniqueId]);

  const [playing, setPlaying] = useState(false);
  const [display, setDisplay] = useState<ArmMatchState>(() => armMatchInitialState());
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
  const lastPaintRef = useRef(0);

  powerRef.current = power;
  anglesRef.current = angles;
  techniqueRef.current = techniqueId;
  loadsRef.current = loads;

  const applyNow = () => {
    apiRef.current?.applyPose(stateRef.current, anglesRef.current, techniqueRef.current);
  };

  // ── Сцена: стол, две руки из arm-muscles.glb, свет, орбита ────────────────────────────────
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
    scene.fog = new THREE.Fog('#050b16', 2.6, 6.5);

    scene.add(new THREE.HemisphereLight('#e8f1ff', '#0b1220', 0.95));
    const key = new THREE.DirectionalLight('#fff2df', 2.2);
    key.position.set(1.8, 2.8, 2.6);
    scene.add(key);
    const fill = new THREE.DirectionalLight('#38bdf8', 0.8);
    fill.position.set(-2.4, 1.6, 1.4);
    scene.add(fill);
    const rim = new THREE.DirectionalLight('#fbbf24', 0.65);
    rim.position.set(0, 2.2, -2.6);
    scene.add(rim);

    // Стол и подушки (инвентарь, не анатомия).
    const tableMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.82, metalness: 0 });
    const padMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9, metalness: 0 });
    const lineMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.5, metalness: 0 });
    const ownPadMat = new THREE.MeshStandardMaterial({ color: '#14532d', roughness: 0.85, metalness: 0 });
    const oppPadMat = new THREE.MeshStandardMaterial({ color: '#7f1d1d', roughness: 0.85, metalness: 0 });
    const tableGroup = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(TABLE_W, TABLE_H, TABLE_D), tableMat);
    top.position.set(0, -TABLE_H / 2, 0);
    tableGroup.add(top);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(TABLE_W * 0.86, 0.5, TABLE_D * 0.82), tableMat);
    leg.position.set(0, -0.31, 0);
    tableGroup.add(leg);
    tableGroup.position.y = PAD_TOP_Y;
    scene.add(tableGroup);
    // Подушки под локоть: наша — зелёная (слева/ближе), соперника — красная (справа/дальше).
    const ownPad = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.2), ownPadMat);
    ownPad.position.set(-0.17, PAD_TOP_Y - 0.015, -0.1);
    scene.add(ownPad);
    const oppPad = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.2), oppPadMat);
    oppPad.position.set(0.17, PAD_TOP_Y - 0.015, 0.1);
    scene.add(oppPad);
    const centreLine = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.004, TABLE_D * 0.9), lineMat);
    centreLine.position.set(0, PAD_TOP_Y + 0.002, 0);
    scene.add(centreLine);

    const camera = new THREE.PerspectiveCamera(40, viewWidth / viewHeight, 0.02, 20);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 0.35;
    controls.maxDistance = 3.4;
    controls.maxPolarAngle = Math.PI * 0.92;
    controls.target.set(0, 0.24, 0);
    const fitCamera = () => {
      const aspect = Math.max(0.45, camera.aspect || 1);
      const k = Math.max(1, 1.05 / aspect);
      camera.position.set(-0.38 * k, 0.52 * k, 0.98 * k);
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

    let rigs: { own: ArmRig; opp: ArmRig } | null = null;
    const materials: THREE.Material[] = [];
    const geometries: THREE.BufferGeometry[] = [];
    const meshByName = new Map<string, { mesh: THREE.Mesh; group: 'muscle' | 'bone'; arm: 'own' | 'opp' }[]>();

    const setMeshMat = (mesh: THREE.Mesh, color: string, emissive: string, emissiveIntensity: number, opacity = 1) => {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.color.set(color);
      mat.emissive.set(emissive);
      mat.emissiveIntensity = emissiveIntensity;
      mat.opacity = opacity;
      mat.transparent = opacity < 1;
      mat.depthWrite = true;
      mat.needsUpdate = true;
    };

    const LEVEL_RANK: Record<ArmMatchLoad['level'], number> = { ok: 1, warn: 2, danger: 3 };
    const LEVEL_COLORS: Record<ArmMatchLoad['level'], { color: string; emissive: string }> = {
      ok: { color: '#22c55e', emissive: '#15803d' },
      warn: { color: '#fbbf24', emissive: '#b45309' },
      danger: { color: '#ef4444', emissive: '#b91c1c' },
    };

    /**
     * Подсветка нагрузок: только наша рука (рука соперника — нейтральный сине-серый тон).
     * Для пересекающихся мышц побеждает САМАЯ ТЯЖЁЛАЯ нагрузка (danger > warn > ok) с приоритетом
     * выбранной (первой) слабой точки при равной тяжести — порядок списка не перекрашивает danger.
     */
    const applyLoadsToScene = (nextLoads: readonly ArmMatchLoad[]) => {
      for (const list of meshByName.values()) {
        for (const { mesh, group, arm } of list) {
          if (group === 'bone') {
            setMeshMat(mesh, arm === 'own' ? '#8f897d' : '#6b7280', '#000000', 0, 0.5);
          } else if (arm === 'own') {
            setMeshMat(mesh, '#6b3732', '#000000', 0, 0.88);
          } else {
            setMeshMat(mesh, '#3f4b63', '#000000', 0, 0.9);
          }
        }
      }
      const priority = new Map<string, { level: ArmMatchLoad['level']; rank: number }>();
      nextLoads.forEach((load, idx) => {
        const keys = ARM_BIOMECH[load.weakPoint]?.weakMuscles ?? [];
        const rank = LEVEL_RANK[load.level] * 1000 + (nextLoads.length - idx);
        for (const k of keys) {
          for (const b of ARM_KEY_TO_MUSCLE_MESHES[k] || []) {
            const meshName = `${b}_r`;
            const prev = priority.get(meshName);
            if (!prev || rank > prev.rank) priority.set(meshName, { level: load.level, rank });
          }
        }
      });
      for (const [meshName, info] of priority) {
        const palette = LEVEL_COLORS[info.level];
        for (const { mesh, arm, group } of meshByName.get(meshName) || []) {
          if (arm !== 'own' || group !== 'muscle') continue;
          setMeshMat(mesh, palette.color, palette.emissive, 0.35, 1);
        }
      }
      invalidate();
    };

    const applyPoseToScene = (state: ArmMatchState, a: ArmMatchAngles, technique: string) => {
      if (!rigs) return;
      const pose = armMatchPose(technique, a, state.progress, state.t);
      applyRigPose(rigs.own, pose.own.forearmTargetDeg, pose.own.twistDeg, pose.own.wristDeg, pose.own.tiltDeg);
      applyRigPose(rigs.opp, pose.opp.forearmTargetDeg, pose.opp.twistDeg, pose.opp.wristDeg, pose.opp.tiltDeg);
      invalidate();
    };

    const loader = new GLTFLoader();
    loader.load(
      assetUrl('models/arm-muscles.glb'),
      (gltf) => {
        if (disposed) {
          gltf.scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) {
              m.geometry?.dispose();
              const mats = Array.isArray(m.material) ? m.material : [m.material];
              for (const mm of mats) mm?.dispose?.();
            }
          });
          return;
        }
        // Материалы обоих ригов (клоны из gltf) — регистрируем для dispose.
        const collectMaterials = (obj: THREE.Object3D) => {
          obj.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            for (const mm of mats) if (mm) materials.push(mm);
          });
        };
        collectMaterials(gltf.scene);
        const ownRoot = gltf.scene;
        const oppRoot = gltf.scene.clone(true);
        collectMaterials(oppRoot);

        const ownRig = buildRig(ownRoot, materials, geometries);
        const oppRig = buildRig(oppRoot, materials, geometries);
        ownRig.root.position.set(-0.17, PAD_TOP_Y, -0.1);
        ownRig.root.rotation.y = 0.85;
        oppRig.root.position.set(0.17, PAD_TOP_Y, 0.1);
        oppRig.root.rotation.y = Math.PI + 0.85;
        ownRig.root.rotation.order = 'YXZ';
        oppRig.root.rotation.order = 'YXZ';
        scene.add(ownRig.root);
        scene.add(oppRig.root);
        rigs = { own: ownRig, opp: oppRig };

        for (const [rig, arm] of [
          [ownRig, 'own'],
          [oppRig, 'opp'],
        ] as const) {
          rig.root.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            const parsed = parseArmMuscleMeshName(m.name);
            if (!parsed) return;
            // В сцену идут только меши правой стороны (клонированы в риги).
            if (parsed.side !== 'r') return;
            const arr = meshByName.get(m.name) || [];
            arr.push({ mesh: m, group: parsed.group, arm });
            meshByName.set(m.name, arr);
            m.geometry?.computeBoundingSphere?.();
          });
        }
        // Прячем лишние (не наши) меши в исходных объектах до clone не нужно: clone содержит все;
        // в риги попали только _r, остальные узлы-пустышки можно удалить.
        for (const rootObj of [ownRoot, oppRoot]) {
          const stray: THREE.Object3D[] = [];
          rootObj.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) {
              const parsed = parseArmMuscleMeshName(m.name);
              if (!parsed || parsed.side !== 'r') stray.push(m);
            }
          });
          for (const s of stray) s.parent?.remove(s);
        }

        applyLoadsToScene(loadsRef.current);
        applyPoseToScene(stateRef.current, anglesRef.current, techniqueRef.current);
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
      applyLoads: applyLoadsToScene,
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
          if (m.isMesh) {
            m.geometry?.dispose();
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            for (const mm of mats) mm?.dispose?.();
          }
        });
        for (const g of geometries) g.dispose();
        for (const m of materials) m.dispose();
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

  // Перерисовка позы при смене углов/техники; подсветка нагрузок при смене списка.
  useEffect(() => {
    applyNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [angles.wrist, angles.elbow, angles.forearm, techniqueId]);
  useEffect(() => {
    apiRef.current?.applyLoads(loads);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loads]);
  useEffect(() => {
    apiRef.current?.setActive(active !== false);
  }, [active]);

  // Игровой цикл: детерминированные шаги stepArmMatch по rAF-времени (без Date.now/Math.random).
  useEffect(() => {
    if (!playing) return undefined;
    let raf = 0;
    let last: number | null = null;
    let stopped = false;
    const loop = (ts: number) => {
      if (stopped) return;
      if (last == null) last = ts;
      const dt = Math.min(0.05, Math.max(0, (ts - last) / 1000));
      last = ts;
      const next = stepArmMatch(stateRef.current, dt, powerRef.current);
      stateRef.current = next;
      apiRef.current?.applyPose(next, anglesRef.current, techniqueRef.current);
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

  const phaseLabel = (phase: ArmMatchPhase): string => (en ? PHASES_EN[phase] : PHASES_RU[phase]);
  const techniqueLabel = (id: ArmWrestlingTechniqueId): string =>
    en ? (ARM_TECHNIQUE_LABELS_EN[id] ?? id) : (ARM_TECHNIQUE_LABEL[id] ?? id);
  const progressPct = Math.round(((display.progress + 1) / 2) * 100);
  const rawJoint = angleJointForWeakPoint(weakPointId);
  const selectedJoint = rawJoint === 'wrist' || rawJoint === 'elbow' || rawJoint === 'forearm' ? rawJoint : null;
  const selectedRange = ARM_BIOMECH[weakPointId]?.angleRangeDeg;
  const fixTarget = selectedJoint && selectedRange ? Math.round((selectedRange[0] + selectedRange[1]) / 2) : null;

  const fallbackText = unavailable
    ? t(
        `3D-сцена борьбы недоступна: ${unavailable === 'webgl_missing' ? 'WebGL нет в этой среде' : unavailable === 'webgl_context' ? 'WebGL-контекст недоступен' : 'не удалось загрузить локальную модель мышц'}. Управление углами, нагрузки и коррекция ниже работают без 3D.`,
        `Table match 3D scene is unavailable: ${unavailable === 'webgl_missing' ? 'WebGL is not available in this environment' : unavailable === 'webgl_context' ? 'WebGL context is unavailable' : 'could not load the local muscle model'}. Angle controls, loads and corrections below still work without 3D.`,
      )
    : '';

  return (
    <section data-testid="armw-match" data-arm="armw-match" style={ARM_CARD}>
      <div style={ARM_H}>{t('🤼 Борьба за столом — 3D-симуляция', '🤼 Table wrestling — 3D simulation')}</div>
      <div style={ARM_SMALL}>
        {t(
          'Две руки на столе: выбери технику, слабую точку и углы (кисть / локоть / предплечье) — модель покажет борьбу и подсветит мышцы слабых точек по нагрузке. Учебная детерминированная модель, не измерение и не диагноз.',
          'Two arms at the table: pick a technique, a weak point and the angles (wrist / elbow / forearm) — the model plays the match and highlights weak-point muscles by load. Educational deterministic model, not a measurement and not a diagnosis.',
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
              {t('СТОЛ · борьба (учебная модель)', 'TABLE · match (training model)')}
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

      {/* ── Техника и слабая точка ─────────────────────────────────────────────── */}
      <div style={{ ...ARM_ROW, marginTop: 8 }} role="group" aria-label={t('Техника борьбы', 'Match technique')}>
        {TECH_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            data-testid={`armw-match-tech-${id}`}
            aria-pressed={techniqueId === id}
            style={techniqueId === id ? ARM_BTN_ON : ARM_BTN}
            onClick={() => onTechniqueChange(id)}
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
            {armMatchWeakPointLabel(wp, en ? 'en' : 'ru')}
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
                <b>{armMatchWeakPointLabel(load.weakPoint, en ? 'en' : 'ru')}</b>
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
              <div style={{ ...ARM_SMALL, marginTop: 4 }}>{en ? load.correctionEn : load.correctionRu}</div>
            </div>
          );
        })}
      </div>

      <div style={{ ...ARM_SMALL, marginTop: 8 }} data-testid="armw-match-disclaimer">
        {t(
          'Учебная модель: нагрузка — эвристика по удалённости угла от рабочего диапазона ARM_BIOMECH, а не измерение силы; 3D-руки — сегментная анимация локальных мышц. Не диагноз и не медицинская рекомендация.',
          'Training model: load is a heuristic based on distance from the ARM_BIOMECH working range, not a strength measurement; 3D arms are a segmented animation of local muscles. Not a diagnosis or medical advice.',
        )}
      </div>
    </section>
  );
};

export default ArmWrestlingMatch3D;
