/**
 * arm-muscle-pick.ts — чистый raycast-выбор мышцы в детальной 3D-анатомии руки
 * (`ArmMuscles3D.tsx`): по лучу камеры возвращает имя меша, базовое имя мышцы и
 * подпись (RU/EN). Вынесено из компонента, чтобы покрыть клик-выбор тестом без WebGL
 * (jsdom: THREE.Raycaster + меши-коробки, делегированные в `ArmMuscles3D`).
 */
import * as THREE from 'three';
import { armMuscleMeshLabel, parseArmMuscleMeshName } from '../../../data/biomechanics/arm-muscle-meshes';

export interface ArmMusclePickResult {
  meshName: string;
  base: string;
  label: string;
}

function isVisibleInTree(mesh: THREE.Object3D): boolean {
  let node: THREE.Object3D | null = mesh;
  while (node) {
    if (!node.visible) return false;
    node = node.parent;
  }
  return true;
}

/**
 * Выбор мышцы лучом: рассматриваются только видимые меши-мышцы (`*_l`/`*_r`, group='muscle');
 * кости, скрытые меши и меши со скрытым предком пропускаются. Промах/не-мышца → null.
 */
export function pickArmMuscleAt(
  raycaster: THREE.Raycaster,
  candidates: readonly THREE.Mesh[],
  locale: 'ru' | 'en',
): ArmMusclePickResult | null {
  const targets: THREE.Mesh[] = [];
  for (const m of candidates) {
    if (!isVisibleInTree(m)) continue;
    const parsed = parseArmMuscleMeshName(m.name);
    if (parsed && parsed.group === 'muscle') targets.push(m);
  }
  if (!targets.length) return null;
  const hits = raycaster.intersectObjects(targets, false);
  if (!hits.length) return null;
  const mesh = hits[0].object as THREE.Mesh;
  const parsed = parseArmMuscleMeshName(mesh.name);
  if (!parsed) return null;
  return { meshName: mesh.name, base: parsed.base, label: armMuscleMeshLabel(parsed.base, locale) };
}
