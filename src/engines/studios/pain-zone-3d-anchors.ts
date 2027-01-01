/**
 * pain-zone-3d-anchors.ts — детальные якоря 3D-карты боли hulk.glb (B2 «3D-боль», HS-2).
 *
 * Отдельный чистый модуль без three.js: его импортируют ленивый 3D-вид «Здоровья»
 * (`StudioHealthPain3D`) и `PainZone3D` (реэкспорт для совместимости). 93 якоря —
 * по одному на каждую зону 95-зонной карты (`BODY_ZONE_LIST` в
 * `health-body-map.engine.ts`), поэтому любая отмеченная на 2D-карте зона
 * подсвечивается в 3D.
 *
 * Координаты измерены по геометрии hulk.glb: фронт тела = +x, спина = −x,
 * анатомически левая сторона = −z, правая = +z; стопы y ≈ −1, голова y ≈ +1.
 * `r` — базовый радиус зоны по поверхности (в компоненте растёт ×1.4).
 * `base` — легаси-ключ базовых зон (`PAIN_ZONES`: shoulders/elbows/wrists/hips/
 * knees/ankles) для фолбэка, если пришли только базовые значения без детальных.
 */
export interface Pain3DZoneAnchor {
  id: string;
  pos: [number, number, number];
  r: number;
  base?: string;
}

export const DETAILED_ZONE_ANCHORS: Pain3DZoneAnchor[] = [
  { id: 'head', pos: [0.06, 0.93, 0], r: 0.2 },
  { id: 'face_l', pos: [0.13, 0.86, -0.06], r: 0.14 },
  { id: 'face_r', pos: [0.13, 0.86, 0.06], r: 0.14 },
  { id: 'jaw', pos: [0.14, 0.79, 0], r: 0.14 },
  { id: 'neck', pos: [0.07, 0.69, 0], r: 0.16 },
  { id: 'neck_back', pos: [-0.18, 0.68, 0], r: 0.18 },
  { id: 'collarbone_l', pos: [0.1, 0.57, -0.17], r: 0.16 },
  { id: 'collarbone_r', pos: [0.1, 0.56, 0.17], r: 0.16 },
  { id: 'shoulder_l', pos: [0, 0.6, -0.38], r: 0.24, base: 'shoulders' },
  { id: 'shoulder_r', pos: [-0.2, 0.56, 0.36], r: 0.28, base: 'shoulders' },
  { id: 'axilla_l', pos: [0.02, 0.48, -0.28], r: 0.16 },
  { id: 'axilla_r', pos: [-0.05, 0.48, 0.3], r: 0.16 },
  { id: 'chest_l', pos: [0.12, 0.47, -0.17], r: 0.22 },
  { id: 'chest_r', pos: [0.12, 0.45, 0.17], r: 0.22 },
  { id: 'sternum', pos: [0.14, 0.48, 0], r: 0.16 },
  { id: 'chest_side_l', pos: [0.05, 0.4, -0.27], r: 0.16 },
  { id: 'chest_side_r', pos: [0.03, 0.4, 0.28], r: 0.16 },
  { id: 'upper_abdomen', pos: [0.09, 0.31, 0], r: 0.18 },
  { id: 'navel', pos: [0.11, 0.24, 0], r: 0.14 },
  { id: 'lower_abdomen', pos: [0.1, 0.17, 0], r: 0.16 },
  { id: 'flank_l', pos: [0.02, 0.18, -0.26], r: 0.18 },
  { id: 'flank_r', pos: [0, 0.2, 0.28], r: 0.18 },
  { id: 'pelvis', pos: [0.05, -0.06, 0], r: 0.22 },
  { id: 'groin_l', pos: [-0.02, -0.27, -0.1], r: 0.16 },
  { id: 'groin_r', pos: [-0.04, -0.27, 0.12], r: 0.16 },
  { id: 'hip_l', pos: [-0.02, -0.22, -0.3], r: 0.22, base: 'hips' },
  { id: 'hip_r', pos: [-0.12, -0.22, 0.32], r: 0.22, base: 'hips' },
  { id: 'biceps_l', pos: [-0.08, 0.46, -0.5], r: 0.22 },
  { id: 'triceps_l', pos: [-0.2, 0.4, -0.42], r: 0.22 },
  { id: 'elbow_l', pos: [0.12, 0.3, -0.56], r: 0.2, base: 'elbows' },
  { id: 'elbow_back_l', pos: [-0.05, 0.27, -0.56], r: 0.16, base: 'elbows' },
  { id: 'forearm_l', pos: [0.33, 0.19, -0.5], r: 0.2 },
  { id: 'forearm_back_l', pos: [-0.08, 0.2, -0.56], r: 0.16 },
  { id: 'wrist_l', pos: [0.38, 0.12, -0.46], r: 0.14, base: 'wrists' },
  { id: 'wrist_back_l', pos: [0.08, 0.12, -0.5], r: 0.14, base: 'wrists' },
  { id: 'hand_l', pos: [0.42, 0.08, -0.42], r: 0.18, base: 'wrists' },
  { id: 'hand_back_l', pos: [0.25, 0.07, -0.42], r: 0.14, base: 'wrists' },
  { id: 'fingers_l', pos: [0.52, 0.1, -0.42], r: 0.14 },
  { id: 'biceps_r', pos: [-0.18, 0.43, 0.42], r: 0.22 },
  { id: 'triceps_r', pos: [-0.38, 0.4, 0.42], r: 0.24 },
  { id: 'elbow_r', pos: [-0.45, 0.28, 0.36], r: 0.2, base: 'elbows' },
  { id: 'elbow_back_r', pos: [-0.3, 0.26, 0.48], r: 0.16, base: 'elbows' },
  { id: 'forearm_r', pos: [-0.18, 0.19, 0.5], r: 0.2 },
  { id: 'forearm_back_r', pos: [-0.25, 0.19, 0.4], r: 0.16 },
  { id: 'wrist_r', pos: [0.02, 0.12, 0.52], r: 0.14, base: 'wrists' },
  { id: 'wrist_back_r', pos: [-0.1, 0.12, 0.42], r: 0.14, base: 'wrists' },
  { id: 'hand_r', pos: [0.13, 0.08, 0.5], r: 0.18, base: 'wrists' },
  { id: 'hand_back_r', pos: [-0.02, 0.05, 0.44], r: 0.14, base: 'wrists' },
  { id: 'fingers_r', pos: [0.17, 0.09, 0.6], r: 0.14 },
  { id: 'trapezius_l', pos: [-0.235, 0.686, -0.319], r: 0.22 },
  { id: 'trapezius_r', pos: [-0.22, 0.7, 0.26], r: 0.22 },
  { id: 'scapula_l', pos: [-0.3, 0.45, -0.25], r: 0.22 },
  { id: 'scapula_r', pos: [-0.3, 0.47, 0.3], r: 0.24 },
  { id: 'upper_back', pos: [-0.38, 0.52, 0], r: 0.22 },
  { id: 'rib_back_l', pos: [-0.34, 0.36, -0.2], r: 0.18 },
  { id: 'rib_back_r', pos: [-0.34, 0.36, 0.22], r: 0.18 },
  { id: 'paraspinal_l', pos: [-0.36, 0.3, -0.07], r: 0.16 },
  { id: 'paraspinal_r', pos: [-0.36, 0.3, 0.08], r: 0.16 },
  { id: 'mid_back', pos: [-0.36, 0.24, 0], r: 0.2 },
  { id: 'lower_back', pos: [-0.3, 0.08, 0], r: 0.2 },
  { id: 'sacrum', pos: [-0.28, -0.06, 0], r: 0.18 },
  { id: 'glute_l', pos: [-0.32, -0.22, -0.22], r: 0.22 },
  { id: 'glute_r', pos: [-0.32, -0.22, 0.22], r: 0.22 },
  { id: 'hip_back_l', pos: [-0.3, -0.28, -0.34], r: 0.18 },
  { id: 'hip_back_r', pos: [-0.3, -0.28, 0.34], r: 0.18 },
  { id: 'thigh_l', pos: [0.11, -0.37, -0.3], r: 0.24 },
  { id: 'thigh_back_l', pos: [-0.25, -0.37, -0.31], r: 0.2 },
  { id: 'hamstring_l', pos: [-0.15, -0.5, -0.35], r: 0.18 },
  { id: 'knee_l', pos: [0.01, -0.575, -0.4], r: 0.18, base: 'knees' },
  { id: 'knee_back_l', pos: [-0.1, -0.62, -0.42], r: 0.17, base: 'knees' },
  { id: 'shin_l', pos: [0, -0.76, -0.44], r: 0.18 },
  { id: 'calf_l', pos: [-0.12, -0.72, -0.43], r: 0.18 },
  { id: 'ankle_l', pos: [-0.05, -0.88, -0.42], r: 0.16, base: 'ankles' },
  { id: 'ankle_back_l', pos: [-0.15, -0.85, -0.45], r: 0.14, base: 'ankles' },
  { id: 'achilles_l', pos: [-0.12, -0.9, -0.45], r: 0.13 },
  { id: 'heel_l', pos: [-0.15, -0.93, -0.45], r: 0.15 },
  { id: 'foot_l', pos: [0.25, -0.94, -0.35], r: 0.15 },
  { id: 'sole_l', pos: [0.12, -0.985, -0.42], r: 0.14 },
  { id: 'toes_l', pos: [0.3, -0.95, -0.5], r: 0.14 },
  { id: 'thigh_r', pos: [-0.1, -0.38, 0.4], r: 0.24 },
  { id: 'thigh_back_r', pos: [-0.25, -0.37, 0.31], r: 0.2 },
  { id: 'hamstring_r', pos: [-0.2, -0.5, 0.4], r: 0.18 },
  { id: 'knee_r', pos: [-0.2, -0.6, 0.4], r: 0.18, base: 'knees' },
  { id: 'knee_back_r', pos: [-0.3, -0.63, 0.35], r: 0.17, base: 'knees' },
  { id: 'shin_r', pos: [-0.24, -0.78, 0.36], r: 0.18 },
  { id: 'calf_r', pos: [-0.4, -0.78, 0.35], r: 0.18 },
  { id: 'ankle_r', pos: [-0.33, -0.88, 0.38], r: 0.16, base: 'ankles' },
  { id: 'ankle_back_r', pos: [-0.42, -0.86, 0.36], r: 0.14, base: 'ankles' },
  { id: 'achilles_r', pos: [-0.4, -0.88, 0.36], r: 0.12 },
  { id: 'heel_r', pos: [-0.42, -0.94, 0.34], r: 0.14 },
  { id: 'foot_r', pos: [-0.22, -0.93, 0.46], r: 0.15 },
  { id: 'sole_r', pos: [-0.28, -0.985, 0.45], r: 0.14 },
  { id: 'toes_r', pos: [-0.09, -0.95, 0.56], r: 0.14 },
];
