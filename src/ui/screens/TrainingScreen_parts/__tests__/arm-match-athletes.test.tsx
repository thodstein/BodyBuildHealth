/**
 * arm-match-athletes.test.tsx — полные атлеты (корпус, руки, ноги) за столом в 3D-сцене
 * «Борьба за столом»: модель `anatomy_athlete.glb`, карта ARM-мышц → пучки полного тела
 * (включая корпус: back_pressure/core_anchor), детерминированная поза корпуса и IK рук,
 * HUD «Корпус в борьбе», RU/EN/ES-подписи без кириллицы в EN/ES.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { ARM_MUSCLES } from '../../../../engines/arm/arm-types';
import { clearArmLang, setArmLang } from '../../../../data/arm-i18n';
import { setLocale } from '../../../../data/interactions-labels';
import {
  ARM_KEY_TO_ATHLETE_MUSCLES,
  ARM_TRUNK_MUSCLE_KEYS,
  armAthleteMusclesForKey,
  armAthleteMusclesForKeys,
  armMatchAthleteDrive,
  poseArmMatchAthlete,
  prepareArmAthlete,
  type ArmAthleteRig,
} from '../arm-match-athlete';
import { ArmWrestlingMatch3D } from '../ArmWrestlingMatch3D';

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

const ROOT = resolve(__dirname, '../../../../..');
const CYR = /[А-Яа-яЁё]/;

interface AthleteGlbInfo {
  muscles: Set<string>;
  nodes: Array<{ name: string; translation?: [number, number, number]; children?: number[] }>;
  nodeChildren: Map<string, string[]>;
}

function readAthleteGlb(): AthleteGlbInfo {
  const buf = readFileSync(resolve(ROOT, 'public/models/anatomy_athlete.glb'));
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
    nodes: Array<{ name?: string; translation?: [number, number, number]; children?: number[] }>;
    meshes: Array<{ name?: string }>;
  };
  const muscles = new Set<string>();
  for (const m of json.meshes) {
    const n = m.name || '';
    if (n.startsWith('muscle_')) muscles.add(n.slice('muscle_'.length));
  }
  const nodeChildren = new Map<string, string[]>();
  for (const n of json.nodes) {
    if (!n.name) continue;
    nodeChildren.set(n.name, (n.children || []).map((i) => json.nodes[i]?.name || '').filter(Boolean));
  }
  return {
    muscles,
    nodes: json.nodes
      .filter((n): n is { name: string; translation?: [number, number, number]; children?: number[] } => !!n.name)
      .map((n) => ({ name: n.name, translation: n.translation, children: n.children })),
    nodeChildren,
  };
}

/** Синтетический риг костей из реальных rest-смещений GLB (без SkinnedMesh/текстур). */
function buildBoneRig(info: AthleteGlbInfo): ArmAthleteRig {
  const bones: Record<string, THREE.Bone> = {};
  const root = new THREE.Group();
  for (const n of info.nodes) {
    const b = new THREE.Bone();
    b.name = n.name;
    if (n.translation) b.position.set(n.translation[0], n.translation[1], n.translation[2]);
    bones[n.name] = b;
  }
  for (const n of info.nodes) {
    const children = info.nodeChildren.get(n.name) || [];
    for (const c of children) {
      if (bones[c] && bones[n.name]) bones[n.name].add(bones[c]);
    }
  }
  // Корневые кости (Hips) добавляем в root.
  root.add(bones.Hips);
  root.updateMatrixWorld(true);
  return { root, bones, muscleMeshes: new Map(), skin: null, allMeshes: [] };
}

const glb = readAthleteGlb();

describe('полные атлеты за столом: карта мышц и модель', () => {
  it('anatomy_athlete.glb содержит 107 пучков и кости корпуса/рук/ног', () => {
    expect(glb.muscles.size).toBe(107);
    for (const bone of [
      'Hips',
      'Spine',
      'Chest',
      'Head',
      'RightUpperArm',
      'RightForearm',
      'RightHand',
      'RightUpperLeg',
      'RightLowerLeg',
    ]) {
      expect(
        glb.nodes.some((n) => n.name === bone),
        bone,
      ).toBe(true);
    }
  });

  it('каждая ARM-мышца (+pectoralis) замаплена на реальные пучки полного тела', () => {
    for (const key of [...ARM_MUSCLES, 'pectoralis']) {
      const list = armAthleteMusclesForKey(key);
      expect(list.length, key).toBeGreaterThan(0);
      for (const name of list) expect(glb.muscles.has(name), `${key} → ${name}`).toBe(true);
    }
    // Корпус: спина и кор — конкретные мышцы туловища (не только руки).
    const back = ARM_KEY_TO_ATHLETE_MUSCLES.back_pressure;
    expect(back).toEqual(
      expect.arrayContaining([
        'latissimus_dorsi_superior',
        'erector_spinae_lumbar',
        'trapezius_lower',
        'rhomboid_major',
      ]),
    );
    const core = ARM_KEY_TO_ATHLETE_MUSCLES.core_anchor;
    expect(core).toEqual(
      expect.arrayContaining(['rectus_abdominis', 'external_oblique', 'internal_oblique', 'quadratus_lumborum']),
    );
    // Ключи корпуса помечены для HUD/подсветки.
    expect(ARM_TRUNK_MUSCLE_KEYS).toEqual(expect.arrayContaining(['back_pressure', 'core_anchor', 'side_pressure']));
  });

  it('armAthleteMusclesForKeys объединяет пучки без дублей', () => {
    const out = armAthleteMusclesForKeys(['wrist_flexors', 'grip_support', 'wrist_flexors']);
    expect(out.length).toBeGreaterThan(0);
    expect(new Set(out).size).toBe(out.length);
    expect(out).toEqual(expect.arrayContaining(['flexor_carpi_radialis', 'flexor_digitorum_profundus']));
  });
});

describe('поза атлета: посадка, IK руки, корпус', () => {
  const TABLE_Y = 0.74;
  const PAD_TOP_Y = TABLE_Y + 0.03;
  const GRIP_Y = TABLE_Y + 0.24;
  const axis = new THREE.Vector3(0.86, 0, 0.51).normalize();
  const ownYaw = Math.atan2(axis.x, axis.z);

  function solve(progress: number, isOpp: boolean) {
    const rig = buildBoneRig(glb);
    const p = isOpp ? -progress : progress;
    const sign = isOpp ? 1 : -1;
    const grip = new THREE.Vector3(
      axis.x * progress * 0.1,
      GRIP_Y - Math.abs(progress) * 0.15,
      axis.z * progress * 0.1,
    );
    const handTarget = grip.clone().addScaledVector(axis, sign * 0.008);
    const pad = new THREE.Vector3(sign * 0.17, PAD_TOP_Y + 0.018, sign * 0.1);
    const shoulderTarget = new THREE.Vector3(sign * 0.26, 1.0, sign * 0.23);
    const braceHandTarget = new THREE.Vector3(sign * 0.38, TABLE_Y + 0.03, sign * 0.05);
    const res = poseArmMatchAthlete(rig, {
      yaw: isOpp ? ownYaw + Math.PI : ownYaw,
      seatY: 0.57,
      drive: armMatchAthleteDrive(p, 0),
      shoulderTarget,
      elbowTarget: pad,
      handTarget,
      armTwistDeg: 15,
      wristDeg: 10,
      braceHandTarget,
      bracePole: new THREE.Vector3(sign * 0.85, 0.35, sign * 0.65),
    });
    return { res, handTarget, pad, shoulderTarget, braceHandTarget };
  }

  it('для прогресса −1…+1 кисть в захвате, локоть у подушки, вторая рука на столе, ноги на полу', () => {
    for (const progress of [-1, -0.5, 0, 0.5, 1]) {
      for (const isOpp of [false, true]) {
        const { res, handTarget, pad, shoulderTarget, braceHandTarget } = solve(progress, isOpp);
        const tag = `${isOpp ? 'opp' : 'own'} p=${progress}`;
        // Конечность кисти в захвате (промах IK ≈ 0).
        expect(res.armReachDelta, tag).toBeLessThan(0.01);
        const handErr = Math.hypot(res.hand[0] - handTarget.x, res.hand[1] - handTarget.y, res.hand[2] - handTarget.z);
        expect(handErr, `${tag} hand`).toBeLessThan(0.015);
        // Локоть рядом с подушкой (не идеально — IK уводит его при прижатии).
        const elbowPad = Math.hypot(res.elbow[0] - pad.x, res.elbow[1] - pad.y, res.elbow[2] - pad.z);
        expect(elbowPad, `${tag} elbow`).toBeLessThan(0.2);
        // Плечо в цели.
        const shoulderErr = Math.hypot(
          res.shoulder[0] - shoulderTarget.x,
          res.shoulder[1] - shoulderTarget.y,
          res.shoulder[2] - shoulderTarget.z,
        );
        expect(shoulderErr, `${tag} shoulder`).toBeLessThan(0.02);
        // Свободная рука упирается в стол.
        const braceErr = Math.hypot(
          res.braceHand[0] - braceHandTarget.x,
          res.braceHand[1] - braceHandTarget.y,
          res.braceHand[2] - braceHandTarget.z,
        );
        expect(braceErr, `${tag} brace`).toBeLessThan(0.02);
        // Стопы у пола (не ниже −2 см и не выше 15 см), таз на сиденье, голова выше плеч.
        for (const footY of [res.footR[1], res.footL[1]]) {
          expect(footY, `${tag} foot`).toBeGreaterThan(-0.02);
          expect(footY, `${tag} foot`).toBeLessThan(0.16);
        }
        expect(res.hips[1], `${tag} hips`).toBeGreaterThan(0.45);
        expect(res.hips[1], `${tag} hips`).toBeLessThan(0.72);
        expect(res.head[1], `${tag} head`).toBeGreaterThan(res.shoulder[1] + 0.1);
      }
    }
  });

  it('корпус работает: при атаке наклон/боковой наклон/скрутка растут к рабочей руке, при защите — назад', () => {
    const attack = armMatchAthleteDrive(0.9, 0);
    const middle = armMatchAthleteDrive(0, 0);
    const defend = armMatchAthleteDrive(-0.9, 0);
    expect(attack.leanDeg).toBeGreaterThan(middle.leanDeg);
    expect(middle.leanDeg).toBeGreaterThan(defend.leanDeg);
    expect(attack.sideBendDeg).toBeGreaterThan(middle.sideBendDeg);
    expect(middle.sideBendDeg).toBeGreaterThan(defend.sideBendDeg);
    expect(attack.twistDeg).toBeGreaterThan(defend.twistDeg);
    // Клэмп и NaN-устойчивость.
    const clamped = armMatchAthleteDrive(99, 0);
    expect(clamped.leanDeg).toBeCloseTo(armMatchAthleteDrive(1, 0).leanDeg, 5);
    const nan = armMatchAthleteDrive(Number.NaN, Number.NaN);
    expect(Number.isFinite(nan.leanDeg)).toBe(true);
    expect(Number.isFinite(nan.sideBendDeg)).toBe(true);
    // Детерминизм.
    expect(armMatchAthleteDrive(0.4, 2.5)).toEqual(armMatchAthleteDrive(0.4, 2.5));
  });

  it('prepareArmAthlete собирает кости/мышцы из сцены (на синтетическом узле)', () => {
    const root = new THREE.Group();
    const bone = new THREE.Bone();
    bone.name = 'Hips';
    root.add(bone);
    const muscle = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshBasicMaterial());
    muscle.name = 'muscle_biceps_brachii_longum';
    root.add(muscle);
    const skin = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshBasicMaterial());
    skin.name = 'body_skin_surface';
    root.add(skin);
    const rig = prepareArmAthlete(root);
    expect(rig.bones.Hips).toBe(bone);
    expect(rig.muscleMeshes.get('biceps_brachii_longum')?.length).toBe(1);
    expect(rig.skin).toBe(skin);
  });
});

describe('ArmWrestlingMatch3D: HUD корпуса, RU/EN/ES', () => {
  const baseProps = {
    techniqueId: 'hook' as const,
    weakPointId: 'cup_start' as const,
    wristStr: '10',
    elbowStr: '110',
    forearmStr: '90',
    onTechniqueChange: vi.fn(),
    onWeakPointChange: vi.fn(),
    onAngleChange: vi.fn(),
  };

  beforeEach(() => {
    localStorage.clear();
    setLocale('ru');
    clearArmLang();
  });
  afterEach(() => {
    cleanup();
    clearArmLang();
    setLocale('ru');
  });

  it('RU: HUD «Корпус в борьбе» показывает наклон/бок/скрутку и меняется в поединке', async () => {
    const { container } = render(<ArmWrestlingMatch3D {...baseProps} />);
    await waitFor(() => expect(screen.getByTestId('armw-match-fallback')).toBeTruthy());
    const body = () => screen.getByTestId('armw-match-body');
    expect(body().textContent).toContain('Корпус в борьбе');
    expect(body().textContent).toMatch(/наклон \d+°/);
    expect(body().textContent).toContain('мышцы спины и кора');
    const ownLeanBefore = body().getAttribute('data-own-lean');
    expect(Number(ownLeanBefore)).toBeGreaterThan(10);
    expect(screen.getByTestId('armw-match').textContent).toContain('Два атлета за столом');
    expect(screen.getByTestId('armw-match-disclaimer').textContent).toContain('полного тела');

    // Поединок: прогресс уходит от 0 → поза корпуса меняется (HUD следует за прогрессом).
    fireEvent.click(container.querySelector('[data-testid="armw-match-toggle"]')!);
    await waitFor(
      () => {
        const phase = screen.getByTestId('armw-match-status').getAttribute('data-phase');
        expect(phase).not.toBe('ready');
      },
      { timeout: 4000 },
    );
    await waitFor(() => {
      const p = Number(screen.getByTestId('armw-match-status').getAttribute('data-progress'));
      expect(Math.abs(p)).toBeGreaterThan(0.01);
    });
    const ownLeanAfter = body().getAttribute('data-own-lean');
    const oppLeanAfter = body().getAttribute('data-opp-lean');
    // Наклон/скрутка в HUD пересчитаны от ненулевого прогресса (не дефолтные 18°/7°).
    expect(ownLeanAfter).not.toBe(ownLeanBefore);
    expect(Number(oppLeanAfter)).not.toBe(18);
  });

  it('EN и ES: вкладка без кириллицы при setArmLang', async () => {
    const { container, unmount } = render(<ArmWrestlingMatch3D {...baseProps} />);
    await waitFor(() => expect(screen.getByTestId('armw-match-fallback')).toBeTruthy());
    setArmLang('en');
    await waitFor(() => expect(screen.getByTestId('armw-match-body').textContent).toContain('Torso in the match'));
    expect(container.querySelector('[data-testid="armw-match"]')?.textContent).not.toMatch(CYR);
    setArmLang('es');
    await waitFor(() => expect(screen.getByTestId('armw-match-body').textContent).toContain('Tronco en la lucha'));
    expect(container.querySelector('[data-testid="armw-match"]')?.textContent).not.toMatch(CYR);
    expect(container.querySelector('[data-testid="armw-match"]')?.textContent).toContain('LUCHA 3D NO DISPONIBLE');
    unmount();
  });
});
