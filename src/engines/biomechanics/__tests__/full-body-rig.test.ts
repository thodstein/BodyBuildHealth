import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  RIG_MANIFEST,
  importUserGlb,
  readGlbJson,
  readGlbSummary,
  validateAnatomyGlb,
  validateGlbBufferLayout,
  validateRigManifest,
  type RigManifest,
} from '../glb';

const ROOT = process.cwd();
const MANIFEST_PATH = join(ROOT, 'public/biomechanics/anatomy_rig_manifest.json');
const MANIFEST_SRC_PATH = join(ROOT, 'src/data/biomechanics/anatomy-rig-manifest.json');
const ANATOMY_PATH = join(ROOT, 'public/models/anatomy_athlete.glb');
const EQUIPMENT_PATH = join(ROOT, 'public/models/equipment_atlas.glb');

const EXISTING_17_BONES = [
  'Hips',
  'Spine',
  'Chest',
  'Neck',
  'Head',
  'LeftUpperArm',
  'LeftForearm',
  'LeftHand',
  'RightUpperArm',
  'RightForearm',
  'RightHand',
  'LeftUpperLeg',
  'LeftLowerLeg',
  'LeftFoot',
  'RightUpperLeg',
  'RightLowerLeg',
  'RightFoot',
];
const NEW_18_BONES = [
  'Pelvis',
  'Jaw',
  'LeftClavicle',
  'RightClavicle',
  'LeftScapula',
  'RightScapula',
  'LeftFootArch',
  'RightFootArch',
  'LeftToe',
  'RightToe',
  'LeftThumb1',
  'RightThumb1',
  'LeftThumb2',
  'RightThumb2',
  'LeftFingers1',
  'RightFingers1',
  'LeftFingers2',
  'RightFingers2',
];
const ALL_35_BONES = [...EXISTING_17_BONES, ...NEW_18_BONES];
const EXISTING_BUNDLES = [
  'rectus_femoris',
  'vastus_lateralis',
  'gluteus_maximus_superior',
  'erector_spinae_lumbar',
  'pectoralis_major_clavicularis',
  'biceps_brachii_longum',
  'gastrocnemius_medialis',
  'tibialis_anterior',
];

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as RigManifest;
const anatomyGlb = new Uint8Array(readFileSync(ANATOMY_PATH));

describe('full-body rig: 35 bones / 107 muscle bundles (anatomy_athlete.glb + manifest)', () => {
  it('manifest declares 35 bones, 107 muscle bundles and 33 MediaPipe landmarks; copies match', () => {
    expect(manifest.rig.root).toBe('Hips');
    expect(manifest.rig.bones).toHaveLength(35);
    expect(manifest.muscleBundles).toHaveLength(107);
    expect(Object.keys(manifest.mediapipeMapping)).toHaveLength(33);
    expect(manifest.rig.bones.map((b) => b.name)).toEqual(expect.arrayContaining(ALL_35_BONES));
    expect(new Set(manifest.rig.bones.map((b) => b.name)).size).toBe(35);
    for (const b of manifest.rig.bones) {
      expect(b.mpFrom).toBeGreaterThanOrEqual(0);
      expect(b.mpFrom).toBeLessThanOrEqual(32);
      expect(b.mpTo).toBeGreaterThanOrEqual(0);
      expect(b.mpTo).toBeLessThanOrEqual(32);
      const pos = (b as { pos?: number[] }).pos;
      expect(Array.isArray(pos), `${b.name}: pos`).toBe(true);
      expect(pos).toHaveLength(3);
      if (b.parent)
        expect(
          manifest.rig.bones.some((x) => x.name === b.parent),
          `${b.name} parent`,
        ).toBe(true);
    }
    const manifestCheck = validateRigManifest(manifest);
    expect(manifestCheck.issues).toEqual([]);
    expect(manifestCheck.valid).toBe(true);
    // Все 107 пучков: уникальные bundleId/mesh, имена muscle_<bundleId>.
    expect(new Set(manifest.muscleBundles.map((b) => b.bundleId)).size).toBe(107);
    expect(new Set(manifest.muscleBundles.map((b) => b.mesh)).size).toBe(107);
    for (const b of manifest.muscleBundles) expect(b.mesh).toBe(`muscle_${b.bundleId}`);
    expect(manifest.muscleBundles.map((b) => b.bundleId)).toEqual(expect.arrayContaining(EXISTING_BUNDLES));
    // Сгенерированные копии манифеста совпадают, бюджет не изменился.
    expect(JSON.parse(readFileSync(MANIFEST_SRC_PATH, 'utf8'))).toEqual(manifest);
    expect(RIG_MANIFEST).toEqual(manifest);
    expect(manifest.budget?.maxModelBytes).toBe(35 * 1024 * 1024);
  });

  it('anatomy GLB is valid skinned full-body PBR with 107 muscle sub-meshes and 0 primitives', () => {
    expect(validateGlbBufferLayout(anatomyGlb)).toEqual([]);
    const res = validateAnatomyGlb(anatomyGlb, manifest);
    expect(res.issues).toEqual([]);
    expect(res.valid).toBe(true);
    expect(res.stats.muscleBundlesExpected).toBe(107);
    expect(res.stats.muscleBundlesFound).toBe(107);
    expect(res.stats.primitiveModels).toBe(0);
    expect(res.stats.skinCount).toBe(1);
    expect(res.stats.jointCount).toBe(35);
    expect(res.stats.sizeMB).toBeLessThanOrEqual(35);
    expect(anatomyGlb.byteLength).toBeLessThanOrEqual(35 * 1024 * 1024);
    expect(res.summary).not.toBeNull();
    const summary = res.summary!;
    expect(summary.validContainer).toBe(true);
    expect(summary.version).toBe(2);
    expect(summary.skinCount).toBe(1);
    expect(summary.jointCount).toBe(35);
    expect(summary.meshCount).toBeGreaterThanOrEqual(107 + 2);
    expect(summary.primitiveNames).toEqual([]);
    expect(summary.hasJointsAttributes).toBe(true);
    expect(summary.hasNormals).toBe(true);
    expect(summary.hasTexcoords).toBe(true);
    expect(summary.pbrMaterialCount).toBeGreaterThanOrEqual(107 + 2);
    expect(summary.materialCount).toBe(summary.pbrMaterialCount);
    expect(summary.normalMappedMaterials).toBe(summary.materialCount);
    expect(summary.textureCount).toBeGreaterThanOrEqual(3);
    expect(summary.imageCount).toBeGreaterThanOrEqual(3);
    // Все 107 пучков реально присутствуют как muscle_<bundleId>.
    const muscleMeshNames = summary.meshNames.filter((n) => n.startsWith('muscle_'));
    expect(muscleMeshNames).toHaveLength(107);
    expect(new Set(muscleMeshNames).size).toBe(107);
    const meshNameSet = new Set(summary.meshNames);
    for (const b of manifest.muscleBundles) expect(meshNameSet.has(b.mesh), b.mesh).toBe(true);
    // Все 35 костей присутствуют как узлы.
    const nodeNameSet = new Set(summary.nodeNames);
    for (const name of ALL_35_BONES) expect(nodeNameSet.has(name), name).toBe(true);
    const importRes = importUserGlb(anatomyGlb, manifest);
    expect(importRes.importable).toBe(true);
    expect(importRes.issues).toEqual([]);
  });

  it('skin joints include all 35 bones, bind pose matches manifest, PBR materials have normalTexture', () => {
    const json = readGlbJson(anatomyGlb);
    expect(json).toBeTruthy();
    expect(json.skins).toHaveLength(1);
    const skin = json.skins[0];
    const jointNames: string[] = skin.joints.map((idx: number) => String(json.nodes[idx]?.name));
    expect(jointNames).toHaveLength(35);
    expect(new Set(jointNames).size).toBe(35);
    for (const name of ALL_35_BONES) expect(jointNames, `skin joint ${name}`).toContain(name);
    expect(json.nodes[skin.skeleton]?.name).toBe('Hips');
    const ibm = json.accessors[skin.inverseBindMatrices];
    expect(ibm.type).toBe('MAT4');
    expect(ibm.componentType).toBe(5126);
    expect(ibm.count).toBe(35);
    // Skinned-меши: body_skin_surface, skeleton_frame и 107 muscle_* с JOINTS_0/WEIGHTS_0/NORMAL/TEXCOORD_0.
    const skinnedNodes = json.nodes.filter((n: { skin?: number; mesh?: number }) => n.skin === 0 && n.mesh != null);
    expect(skinnedNodes).toHaveLength(107 + 2);
    for (const node of skinnedNodes) {
      const mesh = json.meshes[node.mesh];
      for (const prim of mesh.primitives) {
        expect(prim.attributes.JOINTS_0, `${mesh.name} JOINTS_0`).toBeDefined();
        expect(prim.attributes.WEIGHTS_0, `${mesh.name} WEIGHTS_0`).toBeDefined();
        expect(prim.attributes.NORMAL, `${mesh.name} NORMAL`).toBeDefined();
        expect(prim.attributes.TEXCOORD_0, `${mesh.name} TEXCOORD_0`).toBeDefined();
      }
    }
    // PBR: каждый материал с pbrMetallicRoughness и встроенной normalTexture.
    expect(json.materials.length).toBeGreaterThanOrEqual(109);
    for (const mat of json.materials) {
      expect(mat.pbrMetallicRoughness, mat.name).toBeTruthy();
      expect(mat.normalTexture?.index, mat.name).toBeGreaterThanOrEqual(0);
      expect(mat.normalTexture.index).toBeLessThan(json.textures.length);
    }
    // Bind-поза: абсолютные translation по иерархии совпадают с pos костей манифеста.
    const parentOf = new Map<number, number>();
    json.nodes.forEach((n: { children?: number[] }, i: number) =>
      (n.children ?? []).forEach((child: number) => parentOf.set(child, i)),
    );
    const absTranslation = (idx: number): [number, number, number] => {
      const t = (json.nodes[idx].translation ?? [0, 0, 0]) as [number, number, number];
      const p = parentOf.get(idx);
      if (p == null) return [t[0], t[1], t[2]];
      const ap = absTranslation(p);
      return [ap[0] + t[0], ap[1] + t[1], ap[2] + t[2]];
    };
    const nodeIndexByName = new Map<string, number>();
    json.nodes.forEach((n: { name?: string }, i: number) => nodeIndexByName.set(String(n.name ?? ''), i));
    for (const bone of manifest.rig.bones) {
      const idx = nodeIndexByName.get(bone.name);
      expect(idx, `node ${bone.name}`).toBeDefined();
      const pos = (bone as { pos?: number[] }).pos;
      expect(pos, `${bone.name} pos`).toHaveLength(3);
      const abs = absTranslation(idx as number);
      for (let k = 0; k < 3; k++) expect(abs[k], `${bone.name} axis ${k}`).toBeCloseTo(pos![k], 9);
    }
  });

  it('equipment_atlas.glb is a valid glTF 2.0 with all 29 apparatus nodes, zero primitives, 0 flipped rigid tris, and <= 8.5 MB', () => {
    const equipmentGlb = new Uint8Array(readFileSync(EQUIPMENT_PATH));
    expect(validateGlbBufferLayout(equipmentGlb)).toEqual([]);
    const summary = readGlbSummary(equipmentGlb);
    expect(summary).not.toBeNull();
    expect(summary!.validContainer).toBe(true);
    expect(summary!.version).toBe(2);
    const expectedNodes = [
      'equip_barbell',
      'equip_plate_450',
      'equip_dumbbell',
      'equip_bench_pad',
      'equip_incline_bench',
      'equip_cable_stack',
      'equip_plyo_platform',
      'equip_lat_pulldown',
      'equip_leg_extension',
      'equip_seated_leg_curl',
      'equip_lying_leg_curl',
      'equip_pullup_rig',
      'equip_dip_station',
      'equip_pull_blocks',
      'equip_board_press_pad',
      'equip_deficit_platform',
      'equip_split_squat_stand',
      'equip_leg_press',
      'equip_smith_hack',
      'equip_preacher_bench',
      'equip_ez_bar',
      'equip_kettlebell',
      'equip_pec_deck',
      'equip_hyperextension',
      'equip_calf_block',
      'equip_arm_implement',
      'equip_strongman_log',
      'equip_atlas_stone',
      'equip_flat_utility_bench',
    ];
    for (const nodeName of expectedNodes) {
      expect(summary!.meshNames, `mesh ${nodeName}`).toContain(nodeName);
      expect(summary!.nodeNames, `node ${nodeName}`).toContain(nodeName);
    }
    const json = readGlbJson(equipmentGlb);
    const primWordRe = /\b(sphere|cylinder|capsule|cone|box|cube|plane|oval|ellipsoid|primitive)\b/i;
    for (const coll of [json.nodes, json.meshes, json.materials]) {
      for (const item of coll ?? []) {
        expect(primWordRe.test(String(item?.name ?? '')), `primitive name: ${item?.name}`).toBe(false);
      }
    }
    expect(summary!.primitiveNames).toEqual([]);
    expect(equipmentGlb.byteLength).toBeLessThanOrEqual(8.5 * 1024 * 1024);
    // Проверяем согласованность обхода треугольников (winding) на жёстких/неупрощённых снарядах.
    const binStart =
      20 + equipmentGlb[12] + (equipmentGlb[13] << 8) + (equipmentGlb[14] << 16) + (equipmentGlb[15] << 24) + 8;
    const readAcc = (idx: number): Float32Array | Uint16Array | Uint32Array => {
      const acc = json.accessors[idx];
      const bv = json.bufferViews[acc.bufferView];
      const off = binStart + (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
      const comps = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as Record<string, number>)[acc.type];
      if (acc.componentType === 5126) {
        return new Float32Array(
          equipmentGlb.buffer.slice(
            equipmentGlb.byteOffset + off,
            equipmentGlb.byteOffset + off + acc.count * comps * 4,
          ),
        );
      }
      if (acc.componentType === 5123) {
        return new Uint16Array(
          equipmentGlb.buffer.slice(
            equipmentGlb.byteOffset + off,
            equipmentGlb.byteOffset + off + acc.count * comps * 2,
          ),
        );
      }
      return new Uint32Array(
        equipmentGlb.buffer.slice(equipmentGlb.byteOffset + off, equipmentGlb.byteOffset + off + acc.count * comps * 4),
      );
    };
    const strictWindingMeshes = new Set([
      'equip_barbell',
      'equip_plate_450',
      'equip_dumbbell',
      'equip_bench_pad',
      'equip_incline_bench',
      'equip_plyo_platform',
      'equip_pullup_rig',
      'equip_dip_station',
      'equip_pull_blocks',
      'equip_board_press_pad',
      'equip_deficit_platform',
      'equip_split_squat_stand',
      'equip_leg_press',
      'equip_smith_hack',
      'equip_preacher_bench',
      'equip_ez_bar',
      'equip_kettlebell',
      'equip_pec_deck',
      'equip_hyperextension',
      'equip_calf_block',
      'equip_arm_implement',
      'equip_strongman_log',
      'equip_atlas_stone',
      'equip_flat_utility_bench',
    ]);
    for (const mesh of json.meshes) {
      if (!strictWindingMeshes.has(String(mesh.name))) continue;
      let flipped = 0;
      for (const prim of mesh.primitives) {
        const pos = readAcc(prim.attributes.POSITION);
        const nrm = readAcc(prim.attributes.NORMAL);
        const idx = readAcc(prim.indices);
        for (let i = 0; i < idx.length; i += 3) {
          const a = idx[i] * 3;
          const b = idx[i + 1] * 3;
          const c = idx[i + 2] * 3;
          const e1x = pos[b] - pos[a];
          const e1y = pos[b + 1] - pos[a + 1];
          const e1z = pos[b + 2] - pos[a + 2];
          const e2x = pos[c] - pos[a];
          const e2y = pos[c + 1] - pos[a + 1];
          const e2z = pos[c + 2] - pos[a + 2];
          const cx = e1y * e2z - e1z * e2y;
          const cy = e1z * e2x - e1x * e2z;
          const cz = e1x * e2y - e1y * e2x;
          const nx = nrm[a] + nrm[b] + nrm[c];
          const ny = nrm[a + 1] + nrm[b + 1] + nrm[c + 1];
          const nz = nrm[a + 2] + nrm[b + 2] + nrm[c + 2];
          if (cx * nx + cy * ny + cz * nz < 0) flipped++;
        }
      }
      expect(flipped, `${mesh.name} flipped triangles`).toBe(0);
    }
  });
});
