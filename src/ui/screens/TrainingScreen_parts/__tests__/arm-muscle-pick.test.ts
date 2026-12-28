/**
 * arm-muscle-pick.test.ts — raycast-выбор мышцы в детальной 3D-анатомии руки без WebGL:
 * луч из камеры попадает в ближайший видимый меш-мышцу (`*_r`/`*_l`, group='muscle'),
 * возвращает base + подпись RU/EN; кости/скрытые меши игнорируются, промах → null.
 * Компонент `ArmMuscles3D` делегирует выбор в `pickArmMuscleAt` (тот же код).
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { pickArmMuscleAt } from '../arm-muscle-pick';
import { armMuscleMeshLabel } from '../../../../data/biomechanics/arm-muscle-meshes';

function boxMesh(name: string, x: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial());
  m.name = name;
  m.position.set(x, 0, z);
  m.updateMatrixWorld(true);
  return m;
}

function rayFromFront(): THREE.Raycaster {
  const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 10);
  cam.position.set(0, 0, 3);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld(true);
  const rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2(0, 0), cam);
  return rc;
}

describe('pickArmMuscleAt: raycast-клик по мышце', () => {
  const far = boxMesh('biceps_brachii_longum_r', -1.2, 0.6); // в стороне от луча
  const near = boxMesh('brachioradialis_r', 0, 0);
  const behind = boxMesh('supinator_r', 0, -0.8);
  const bone = boxMesh('radius_r', 0, 0.1); // кость ближе мышцы, но не мышца
  const hidden = boxMesh('pronator_teres_r', 0, 0.05);
  hidden.visible = false;

  it('возвращает ближайшую видимую мышцу (кость и скрытый меш пропущены), RU-подпись', () => {
    const res = pickArmMuscleAt(rayFromFront(), [far, bone, behind, hidden, near], 'ru');
    expect(res).not.toBeNull();
    expect(res!.meshName).toBe('brachioradialis_r');
    expect(res!.base).toBe('brachioradialis');
    expect(res!.label).toBe(armMuscleMeshLabel('brachioradialis', 'ru'));
  });

  it('EN-локаль даёт EN-подпись, отличную от RU', () => {
    const en = pickArmMuscleAt(rayFromFront(), [near], 'en');
    const ru = pickArmMuscleAt(rayFromFront(), [near], 'ru');
    expect(en!.label).toBe(armMuscleMeshLabel('brachioradialis', 'en'));
    expect(en!.label).not.toBe(ru!.label);
    expect(en!.label).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('промах и пустой список → null; только кости → null', () => {
    const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 10);
    cam.position.set(0, 0, 3);
    cam.lookAt(5, 5, 0);
    cam.updateMatrixWorld(true);
    const miss = new THREE.Raycaster();
    miss.setFromCamera(new THREE.Vector2(0, 0), cam);
    expect(pickArmMuscleAt(miss, [near, bone], 'ru')).toBeNull();
    expect(pickArmMuscleAt(rayFromFront(), [], 'ru')).toBeNull();
    expect(pickArmMuscleAt(rayFromFront(), [bone], 'ru')).toBeNull();
  });

  it('скрытая мышца не выбирается даже без конкурентов', () => {
    const hiddenOnly = boxMesh('pronator_teres_l', 0, 0);
    hiddenOnly.visible = false;
    expect(pickArmMuscleAt(rayFromFront(), [hiddenOnly], 'ru')).toBeNull();
  });

  it('скрытый родитель (Group.visible=false) → null, даже если сам меш видим', () => {
    const parent = new THREE.Group();
    const child = boxMesh('brachioradialis_l', 0, 0);
    expect(child.visible).toBe(true);
    parent.add(child);
    parent.visible = false;
    parent.updateMatrixWorld(true);
    expect(pickArmMuscleAt(rayFromFront(), [child], 'ru')).toBeNull();
    // Видимый родитель — выбор снова работает.
    parent.visible = true;
    parent.updateMatrixWorld(true);
    const res = pickArmMuscleAt(rayFromFront(), [child], 'ru');
    expect(res?.meshName).toBe('brachioradialis_l');
  });
});
