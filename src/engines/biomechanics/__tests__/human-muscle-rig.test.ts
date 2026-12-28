import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import rawMuscles from '../../../data/biomechanics/full-body-muscles.json';
import {
  HMR_AXES,
  HMR_ATTRIBUTION,
  HMR_BUNDLE_CELLS,
  HMR_CLIPS,
  HMR_COVERAGE,
  HMR_ENGINE_BUNDLE_IDS,
  HMR_ENGINE_GROUP_CELLS,
  HMR_ENGINE_GROUP_IDS,
  HMR_ENGINE_GROUP_STRUCTURE_IDS,
  HMR_GROUPS,
  HMR_GROUP_BY_ID,
  HMR_GROUP_TO_ENGINE_GROUPS,
  HMR_JOINT_COUNT,
  HMR_JOINT_NAMES,
  HMR_LAYER_IDS,
  HMR_LAYER_INDEX,
  HMR_LICENSE,
  HMR_MODEL_FILES,
  HMR_PALETTE,
  HMR_POSES,
  HMR_STRUCTURES,
  HMR_STRUCTURE_BY_CELL,
  HMR_STRUCTURE_BY_ID,
  HMR_UNITS,
  HMR_UNMAPPED_BUNDLES,
  HMR_VERSION,
  hmrCellUv,
  hmrCellsForBundle,
  hmrCellsForEngineGroup,
  hmrGroupById,
  hmrStructureByCell,
  hmrStructureById,
  hmrStructuresForBundle,
  hmrStructuresForEngineGroup,
} from '../../../data/biomechanics/human-muscle-rig-map';

const ROOT = process.cwd();

const RAW_BUNDLES = ((rawMuscles as { muscles?: Array<{ bundleId?: string; groupId?: string }> }).muscles ??
  []) as Array<{
  bundleId?: string;
  groupId?: string;
}>;

interface GlbJson {
  asset?: { version?: string };
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  meshes?: Array<{ name?: string; primitives?: Array<{ material?: number; attributes?: Record<string, unknown> }> }>;
  materials?: Array<{ name?: string }>;
  skins?: Array<{ joints?: number[] }>;
  nodes?: Array<{ name?: string }>;
  animations?: Array<{ name?: string }>;
}

function readGlb(rel: string) {
  const file = resolve(ROOT, rel);
  expect(existsSync(file), file).toBe(true);
  const buf = readFileSync(file);
  expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF');
  expect(buf.readUInt32LE(4)).toBe(2);
  expect(buf.readUInt32LE(8)).toBe(buf.length);
  expect(buf.readUInt32LE(16)).toBe(0x4e4f534a);
  const jsonLen = buf.readUInt32LE(12);
  expect(jsonLen).toBeGreaterThan(0);
  expect(20 + jsonLen).toBeLessThanOrEqual(buf.length);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as GlbJson;
  return { buf, json };
}

const MALE_REL = HMR_MODEL_FILES.MALE.replace(/^\//, 'public/');
const FEMALE_REL = HMR_MODEL_FILES.FEMALE.replace(/^\//, 'public/');

describe('human-muscle-rig — GLB-ассеты (male/female complete meshopt)', () => {
  it('male/female GLB: glTF 2.0 + JSON-чанк, Meshopt/quantization, 4 примитива-слоя, ≤35 МБ, размеры и sha256 совпадают', () => {
    const male = readGlb(MALE_REL);
    const female = readGlb(FEMALE_REL);
    expect(male.buf.length).toBe(2_171_700);
    expect(female.buf.length).toBe(2_189_996);
    expect(createHash('sha256').update(male.buf).digest('hex')).toBe(
      'cd33635131bb09a929fa30b5a12922f1fb95ee7d1c4a79e3d497f174e069d6dd',
    );
    expect(createHash('sha256').update(female.buf).digest('hex')).toBe(
      'bd93d23048059cfdc12f3932a7588f9aa7fd42e511fcd1284aa3e87c0663a20c',
    );
    for (const { buf, json } of [male, female]) {
      expect(buf.length).toBeLessThanOrEqual(35 * 1024 * 1024);
      expect(json.asset?.version).toBe('2.0');
      expect(json.extensionsUsed).toEqual(expect.arrayContaining(['EXT_meshopt_compression', 'KHR_mesh_quantization']));
      expect(json.extensionsRequired).toEqual(
        expect.arrayContaining(['EXT_meshopt_compression', 'KHR_mesh_quantization']),
      );
      const meshes = json.meshes ?? [];
      const primitives = meshes.flatMap((m) => m.primitives ?? []);
      expect(meshes.length).toBeGreaterThanOrEqual(1);
      expect(primitives.length).toBeGreaterThanOrEqual(4);
      expect(primitives.map((p) => p.material)).toEqual([0, 1, 2, 3]);
      expect((json.materials ?? []).map((m) => m.name)).toEqual([...HMR_LAYER_IDS]);
      for (const prim of primitives) {
        expect(prim.attributes).toBeTruthy();
        for (const attr of ['NORMAL', 'JOINTS_0', 'WEIGHTS_0', 'POSITION', 'TEXCOORD_0']) {
          expect(prim.attributes?.[attr], attr).toBeDefined();
        }
      }
    }
    // Мужской и женский файлы — разные ассеты, оба лежат по путям из HMR_MODEL_FILES.
    expect(male.buf.equals(female.buf)).toBe(false);
    expect(existsSync(resolve(ROOT, MALE_REL))).toBe(true);
    expect(existsSync(resolve(ROOT, FEMALE_REL))).toBe(true);
  });

  it('скин 118 суставов (≥100) с именами HMR_JOINT_NAMES и 8 клипов = HMR_CLIPS', () => {
    for (const rel of [MALE_REL, FEMALE_REL]) {
      const { json } = readGlb(rel);
      const skins = json.skins ?? [];
      expect(skins.length).toBeGreaterThanOrEqual(1);
      const totalJoints = skins.reduce((sum, s) => sum + (s.joints?.length ?? 0), 0);
      expect(totalJoints).toBeGreaterThanOrEqual(100);
      expect(totalJoints).toBe(118);
      expect(totalJoints).toBe(HMR_JOINT_COUNT);
      const nodes = json.nodes ?? [];
      const jointNames = (skins[0].joints ?? []).map((idx) => String(nodes[idx]?.name ?? ''));
      expect(jointNames).toEqual([...HMR_JOINT_NAMES]);
      expect(new Set(jointNames).size).toBe(118);
      const animations = (json.animations ?? []).map((a) => String(a.name ?? ''));
      expect(animations).toEqual([...HMR_CLIPS]);
    }
  });
});

describe('human-muscle-rig-map — структуры, группы, позы, клипы и палитра', () => {
  it('328 структур: уникальные id/cell в 0..511, слои 258/39/22/9, стороны 153/153/22', () => {
    expect(HMR_STRUCTURES).toHaveLength(328);
    expect(new Set(HMR_STRUCTURES.map((s) => s.id)).size).toBe(328);
    expect(new Set(HMR_STRUCTURES.map((s) => s.cell)).size).toBe(328);
    const layers: Record<string, number> = {};
    const sides: Record<string, number> = {};
    for (const s of HMR_STRUCTURES) {
      expect(Number.isInteger(s.cell), s.id).toBe(true);
      expect(s.cell).toBeGreaterThanOrEqual(0);
      expect(s.cell).toBeLessThanOrEqual(HMR_PALETTE.cells - 1);
      expect(HMR_LAYER_IDS).toContain(s.layer);
      expect(['right', 'left', 'midline']).toContain(s.side);
      expect(HMR_GROUP_BY_ID[s.group], `${s.id} group`).toBeTruthy();
      expect(s.nameEn.length).toBeGreaterThan(0);
      expect(s.triangles).toBeGreaterThan(0);
      layers[s.layer] = (layers[s.layer] ?? 0) + 1;
      sides[s.side] = (sides[s.side] ?? 0) + 1;
    }
    expect(layers).toEqual({ bones: 39, muscles: 258, connective: 22, shell: 9 });
    expect(sides).toEqual({ right: 153, left: 153, midline: 22 });
    // Структуры отсортированы по ячейке палитры (детерминированный обход для Heatmap).
    const cells = HMR_STRUCTURES.map((s) => s.cell);
    expect(cells).toEqual([...cells].sort((a, b) => a - b));
    expect(Object.keys(HMR_STRUCTURE_BY_CELL)).toHaveLength(328);
    expect(Object.keys(HMR_STRUCTURE_BY_ID)).toHaveLength(328);
    expect(HMR_STRUCTURE_BY_ID.hip_bone_r.cell).toBe(0);
    expect(HMR_STRUCTURE_BY_ID.rectus_femoris_r.cell).toBe(258);
    expect(HMR_STRUCTURE_BY_ID.rectus_femoris_l.cell).toBe(259);
    expect(HMR_STRUCTURE_BY_ID.gluteus_maximus_r.cell).toBe(240);
    expect(HMR_STRUCTURE_BY_ID.masseter_r.cell).toBe(422);
    expect(HMR_STRUCTURE_BY_ID.rectus_femoris_r.layer).toBe('muscles');
    expect(HMR_STRUCTURE_BY_ID.rectus_femoris_r.nameEn).toBe('Rectus femoris');
    expect(HMR_STRUCTURE_BY_ID.foot_r.cell).toBe(487);
    expect(HMR_STRUCTURE_BY_ID.foot_r.layer).toBe('shell');
  });

  it('44 группы: muscleStructureIds ⊆ structureIds ⊆ структуры; покрытие всех 328 структур', () => {
    expect(HMR_GROUPS).toHaveLength(44);
    expect(new Set(HMR_GROUPS.map((g) => g.id)).size).toBe(44);
    const covered = new Set<string>();
    for (const g of HMR_GROUPS) {
      expect(HMR_GROUP_BY_ID[g.id]).toBe(g);
      expect(g.nameEn.length).toBeGreaterThan(0);
      expect(g.region.length).toBeGreaterThan(0);
      const idSet = new Set(g.structureIds);
      expect(new Set(g.structureIds).size, g.id).toBe(g.structureIds.length);
      for (const sid of g.structureIds) {
        expect(HMR_STRUCTURE_BY_ID[sid], `${g.id} → ${sid}`).toBeTruthy();
        covered.add(sid);
      }
      for (const sid of g.muscleStructureIds) {
        expect(idSet.has(sid), `${g.id}: ${sid}`).toBe(true);
        expect(HMR_STRUCTURE_BY_ID[sid].layer, `${g.id}: ${sid}`).toBe('muscles');
      }
      const musclesInGroup = g.structureIds.filter((sid) => HMR_STRUCTURE_BY_ID[sid].layer === 'muscles');
      expect(g.muscleStructureIds).toEqual(musclesInGroup);
    }
    expect(covered.size).toBe(328);
    for (const s of HMR_STRUCTURES) expect(HMR_GROUP_BY_ID[s.group].structureIds, s.id).toContain(s.id);
    expect(HMR_GROUP_BY_ID.quads.muscleStructureIds).toHaveLength(8);
    expect(HMR_GROUP_BY_ID.chest.muscleStructureIds).toHaveLength(8);
    expect(HMR_GROUP_BY_ID.shell.structureIds).toHaveLength(44);
    expect(HMR_GROUP_BY_ID.shell.region).toBe('upper_body');
    expect(HMR_GROUP_BY_ID.face_muscles.muscleStructureIds.length).toBe(35);
  });

  it('позы 29, клипы 8, 118 суставов, палитра/слои/оси/версия/атрибуция', () => {
    expect(HMR_VERSION).toBe('1.2.0');
    expect(HMR_LICENSE).toBe('CC-BY-4.0');
    expect(HMR_ATTRIBUTION).toContain('CC BY 4.0');
    expect(HMR_ATTRIBUTION).toContain('Robin Neubauer');
    expect(HMR_ATTRIBUTION).toContain('BodyParts3D');
    expect(HMR_UNITS).toBe('metres');
    expect(HMR_AXES).toEqual({ up: '+Y', front: '+Z', left: '+X' });
    expect(HMR_PALETTE).toEqual({ cells: 512, cellPixels: 4, rows: 8, width: 2048, height: 8 });
    expect([...HMR_LAYER_IDS]).toEqual(['muscles', 'bones', 'connective', 'shell']);
    expect(HMR_LAYER_INDEX).toEqual({ muscles: 0, bones: 1, connective: 2, shell: 3 });
    expect(HMR_MODEL_FILES).toEqual({
      MALE: '/models/human-muscle-rig.complete.meshopt.glb',
      FEMALE: '/models/human-muscle-rig.female.complete.meshopt.glb',
    });
    expect([...HMR_CLIPS]).toEqual([
      'crunch',
      'side_bend',
      'chin_up',
      'push_up',
      'handstand_push_up',
      'jumping_jack',
      'pike_push_up',
      'squat',
    ]);
    expect(HMR_POSES).toHaveLength(29);
    expect(new Set(HMR_POSES).size).toBe(29);
    expect(HMR_POSES).toContain('stand');
    expect(HMR_POSES).toContain('squat_bottom');
    expect(HMR_JOINT_COUNT).toBe(118);
    expect(HMR_JOINT_NAMES).toHaveLength(118);
    expect(new Set(HMR_JOINT_NAMES).size).toBe(118);
    expect(HMR_JOINT_NAMES[0]).toBe('root');
  });

  it('компактные метаданные human-muscle-rig-meta.json согласованы с картой', () => {
    const metaPath = resolve(ROOT, 'src/data/biomechanics/human-muscle-rig-meta.json');
    expect(existsSync(metaPath)).toBe(true);
    const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as {
      version: string;
      palette: Record<string, unknown>;
      structures: Array<{
        id: string;
        cell: number;
        base: string;
        layer: string;
        side: string;
        group: string;
        nameEn: string;
      }>;
      groups: Array<{ id: string }>;
      clips: string[];
      poses: string[];
      joints: string[];
      jointCount: number;
    };
    expect(meta.version).toBe('1.2.0');
    expect(meta.palette.cells).toBe(512);
    expect(meta.palette.rows).toBe(8);
    expect(meta.structures).toHaveLength(328);
    expect(meta.groups.map((g) => g.id)).toEqual(HMR_GROUPS.map((g) => g.id));
    expect(meta.clips).toEqual([...HMR_CLIPS]);
    expect(meta.poses).toEqual([...HMR_POSES]);
    expect(meta.joints).toEqual([...HMR_JOINT_NAMES]);
    expect(meta.jointCount).toBe(118);
    const metaById = new Map(meta.structures.map((s) => [s.id, s]));
    for (const s of HMR_STRUCTURES) {
      const m = metaById.get(s.id);
      expect(m, s.id).toBeTruthy();
      expect(m?.cell).toBe(s.cell);
      expect(m?.base).toBe(s.base);
      expect(m?.layer).toBe(s.layer);
      expect(m?.side).toBe(s.side);
      expect(m?.group).toBe(s.group);
      expect(m?.nameEn).toBe(s.nameEn);
    }
  });
});

describe('human-muscle-rig-map — покрытие движка (28 групп / 107 пучков)', () => {
  it('HMR_COVERAGE: 28/28 групп движка, 102/107 пучков, 5 unmapped зафиксированы честно', () => {
    expect(HMR_ENGINE_GROUP_IDS).toHaveLength(28);
    expect(new Set(HMR_ENGINE_GROUP_IDS).size).toBe(28);
    expect(HMR_ENGINE_BUNDLE_IDS).toHaveLength(107);
    expect(new Set(HMR_ENGINE_BUNDLE_IDS).size).toBe(107);
    expect(HMR_COVERAGE).toEqual({
      engineGroupsTotal: 28,
      engineGroupsMapped: 28,
      bundlesTotal: 107,
      bundlesMapped: 102,
      unmappedGroupIds: [],
      unmappedBundleIds: ['longus_colli', 'diaphragm', 'subclavius', 'fibularis_tertius', 'plantaris'],
    });
    expect(HMR_COVERAGE.bundlesMapped).toBeGreaterThanOrEqual(90);
    expect(HMR_COVERAGE.bundlesMapped + HMR_COVERAGE.unmappedBundleIds.length).toBe(107);
    expect([...HMR_UNMAPPED_BUNDLES]).toEqual(HMR_COVERAGE.unmappedBundleIds);
    expect(HMR_COVERAGE.unmappedGroupIds).toEqual([]);
    expect(Object.keys(HMR_BUNDLE_CELLS)).toHaveLength(102);
    for (const bundleId of HMR_UNMAPPED_BUNDLES) {
      expect(bundleId in HMR_BUNDLE_CELLS, `${bundleId} не должен иметь ячеек`).toBe(false);
      expect(hmrCellsForBundle(bundleId)).toEqual([]);
    }
    // Каждая группа движка (28/28) непустая, объединение ячеек = ячейки её пучков.
    expect(Object.keys(HMR_ENGINE_GROUP_CELLS)).toEqual([...HMR_ENGINE_GROUP_IDS]);
    for (const groupId of HMR_ENGINE_GROUP_IDS) {
      const groupCells = HMR_ENGINE_GROUP_CELLS[groupId];
      expect(groupCells.length, groupId).toBeGreaterThan(0);
      expect(groupCells).toEqual([...groupCells].sort((a, b) => a - b));
      expect(new Set(groupCells).size).toBe(groupCells.length);
      const fromBundles = new Set<number>();
      for (const m of RAW_BUNDLES) {
        if (m.groupId !== groupId || !m.bundleId) continue;
        for (const c of HMR_BUNDLE_CELLS[m.bundleId] ?? []) fromBundles.add(c);
      }
      expect(
        [...fromBundles].sort((a, b) => a - b),
        `${groupId} = union пучков`,
      ).toEqual(groupCells);
      expect(HMR_ENGINE_GROUP_STRUCTURE_IDS[groupId]).toEqual(groupCells.map((cell) => HMR_STRUCTURE_BY_CELL[cell].id));
    }
    // Каждая ячейка пучка принадлежит HMR-структуре слоя muscles.
    for (const [bundleId, cells] of Object.entries(HMR_BUNDLE_CELLS)) {
      expect(cells.length, bundleId).toBeGreaterThan(0);
      expect(new Set(cells).size, bundleId).toBe(cells.length);
      for (const cell of cells) {
        const s = HMR_STRUCTURE_BY_ID[HMR_STRUCTURE_BY_CELL[cell].id];
        expect(s.layer, `${bundleId} → ${cell}`).toBe('muscles');
        expect(s.cell).toBe(cell);
      }
    }
  });

  it('точечные соответствия пучков (стороны r/l, объединённые структуры HMR, несопоставленные пусты)', () => {
    expect(HMR_BUNDLE_CELLS.rectus_femoris).toEqual([258, 259]);
    expect(HMR_BUNDLE_CELLS.vastus_lateralis).toEqual([260, 261]);
    expect(HMR_BUNDLE_CELLS.vastus_medialis).toEqual([262, 263]);
    expect(HMR_BUNDLE_CELLS.vastus_intermedius).toEqual([264, 265]);
    expect(HMR_BUNDLE_CELLS.gluteus_maximus_superior).toEqual([240, 241]);
    expect(HMR_BUNDLE_CELLS.gluteus_maximus_inferior).toEqual([240, 241]);
    expect(HMR_BUNDLE_CELLS.gluteus_medius).toEqual([242, 243]);
    expect(HMR_BUNDLE_CELLS.gluteus_minimus).toEqual([244, 245]);
    expect(HMR_BUNDLE_CELLS.adductor_magnus).toEqual([270, 271]);
    expect(HMR_BUNDLE_CELLS.biceps_femoris_longum).toEqual([276, 277]);
    expect(HMR_BUNDLE_CELLS.biceps_femoris_breve).toEqual([278, 279]);
    expect(HMR_BUNDLE_CELLS.semitendinosus_semimembranosus).toEqual([280, 281, 282, 283]);
    expect(HMR_BUNDLE_CELLS.erector_spinae_lumbar).toEqual([158, 159]);
    expect(HMR_BUNDLE_CELLS.erector_spinae_thoracicus).toEqual([158, 159]);
    expect(HMR_BUNDLE_CELLS.iliocostalis_lumborum).toEqual([158, 159]);
    expect(HMR_BUNDLE_CELLS.longissimus_thoracis).toEqual([158, 159]);
    expect(HMR_BUNDLE_CELLS.latissimus_dorsi_superior).toEqual([138, 139]);
    expect(HMR_BUNDLE_CELLS.latissimus_dorsi_inferior).toEqual([138, 139]);
    expect(HMR_BUNDLE_CELLS.trapezius_upper).toEqual([178, 179]);
    expect(HMR_BUNDLE_CELLS.trapezius_middle).toEqual([150, 151]);
    expect(HMR_BUNDLE_CELLS.trapezius_lower).toEqual([152, 153]);
    expect(HMR_BUNDLE_CELLS.pectoralis_major_clavicularis).toEqual([142, 143]);
    expect(HMR_BUNDLE_CELLS.pectoralis_major_sternocostalis).toEqual([144, 145]);
    expect(HMR_BUNDLE_CELLS.pectoralis_major_abdominalis).toEqual([146, 147]);
    expect(HMR_BUNDLE_CELLS.deltoideus_anterior).toEqual([180, 181]);
    expect(HMR_BUNDLE_CELLS.deltoideus_lateralis).toEqual([182, 183]);
    expect(HMR_BUNDLE_CELLS.deltoideus_posterior).toEqual([184, 185]);
    expect(HMR_BUNDLE_CELLS.biceps_brachii_longum).toEqual([194, 195]);
    expect(HMR_BUNDLE_CELLS.biceps_brachii_breve).toEqual([196, 197]);
    expect(HMR_BUNDLE_CELLS.brachialis).toEqual([200, 201]);
    expect(HMR_BUNDLE_CELLS.triceps_brachii_lateralis).toEqual([204, 205]);
    expect(HMR_BUNDLE_CELLS.triceps_brachii_medialis).toEqual([206, 207]);
    expect(HMR_BUNDLE_CELLS.triceps_brachii_longum).toEqual([202, 203]);
    expect(HMR_BUNDLE_CELLS.gastrocnemius_medialis).toEqual([284, 285]);
    expect(HMR_BUNDLE_CELLS.gastrocnemius_lateralis).toEqual([286, 287]);
    expect(HMR_BUNDLE_CELLS.soleus).toEqual([288, 289]);
    expect(HMR_BUNDLE_CELLS.tibialis_anterior).toEqual([298, 299]);
    expect(HMR_BUNDLE_CELLS.sternocleidomastoid).toEqual([166, 167]);
    expect(HMR_BUNDLE_CELLS.scalenes).toEqual([168, 169]);
    expect(HMR_BUNDLE_CELLS.splenius_capitis_cervicis).toEqual([172, 173]);
    expect(HMR_BUNDLE_CELLS.masseter).toEqual([422, 423]);
    expect(HMR_BUNDLE_CELLS.temporalis).toEqual([420, 421]);
    expect(HMR_BUNDLE_CELLS.rectus_abdominis).toEqual([128, 129]);
    expect(HMR_BUNDLE_CELLS.external_oblique).toEqual([130, 131]);
    expect(HMR_BUNDLE_CELLS.internal_oblique).toEqual([132, 133]);
    expect(HMR_BUNDLE_CELLS.transversus_abdominis).toEqual([134, 135]);
    expect(HMR_BUNDLE_CELLS.quadratus_lumborum).toEqual([136, 137]);
    expect(HMR_BUNDLE_CELLS.multifidus).toEqual([160, 161]);
    expect(HMR_BUNDLE_CELLS.rotatores).toEqual([160, 161]);
    expect(HMR_BUNDLE_CELLS.intercostales).toEqual([164, 165]);
    expect(HMR_BUNDLE_CELLS.serratus_anterior).toEqual([140, 141]);
    expect(HMR_BUNDLE_CELLS.pectoralis_minor).toEqual([148, 149]);
    expect(HMR_BUNDLE_CELLS.rhomboid_major).toEqual([154, 155]);
    expect(HMR_BUNDLE_CELLS.rhomboid_minor).toEqual([154, 155]);
    expect(HMR_BUNDLE_CELLS.levator_scapulae).toEqual([170, 171]);
    expect(HMR_BUNDLE_CELLS.supraspinatus).toEqual([186, 187]);
    expect(HMR_BUNDLE_CELLS.infraspinatus).toEqual([188, 189]);
    expect(HMR_BUNDLE_CELLS.teres_minor).toEqual([190, 191]);
    expect(HMR_BUNDLE_CELLS.subscapularis).toEqual([192, 193]);
    expect(HMR_BUNDLE_CELLS.teres_major).toEqual([156, 157]);
    expect(HMR_BUNDLE_CELLS.coracobrachialis).toEqual([198, 199]);
    expect(HMR_BUNDLE_CELLS.brachioradialis).toEqual([210, 211]);
    expect(HMR_BUNDLE_CELLS.pronator_teres).toEqual([212, 213]);
    expect(HMR_BUNDLE_CELLS.pronator_quadratus).toEqual([226, 227]);
    expect(HMR_BUNDLE_CELLS.supinator).toEqual([236, 237]);
    expect(HMR_BUNDLE_CELLS.flexor_carpi_radialis).toEqual([214, 215]);
    expect(HMR_BUNDLE_CELLS.flexor_carpi_ulnaris).toEqual([218, 219]);
    expect(HMR_BUNDLE_CELLS.palmaris_longus).toEqual([216, 217]);
    expect(HMR_BUNDLE_CELLS.flexor_digitorum_superficialis).toEqual([220, 221]);
    expect(HMR_BUNDLE_CELLS.flexor_digitorum_profundus).toEqual([222, 223]);
    expect(HMR_BUNDLE_CELLS.flexor_pollicis_longus).toEqual([224, 225]);
    expect(HMR_BUNDLE_CELLS.extensor_carpi_radialis_longus).toEqual([228, 229]);
    expect(HMR_BUNDLE_CELLS.extensor_carpi_radialis_brevis).toEqual([230, 231]);
    expect(HMR_BUNDLE_CELLS.extensor_carpi_ulnaris).toEqual([234, 235]);
    expect(HMR_BUNDLE_CELLS.extensor_digitorum).toEqual([232, 233]);
    expect(HMR_BUNDLE_CELLS.extensor_pollicis_longus).toEqual([238, 239]);
    expect(HMR_BUNDLE_CELLS.abductor_pollicis_longus).toEqual([238, 239]);
    expect(HMR_BUNDLE_CELLS.thenar_intrinsic).toEqual([310, 311, 312, 313]);
    expect(HMR_BUNDLE_CELLS.hypothenar_intrinsic).toEqual([314, 315]);
    expect(HMR_BUNDLE_CELLS.lumbricals_interossei).toEqual([316, 317, 318, 319]);
    expect(HMR_BUNDLE_CELLS.iliopsoas).toEqual([252, 253, 254, 255]);
    expect(HMR_BUNDLE_CELLS.pelvic_floor).toEqual([308, 309]);
    expect(HMR_BUNDLE_CELLS.piriformis).toEqual([248, 249]);
    expect(HMR_BUNDLE_CELLS.obturator_internus).toEqual([250, 251]);
    expect(HMR_BUNDLE_CELLS.obturator_externus).toEqual([250, 251]);
    expect(HMR_BUNDLE_CELLS.gemelli).toEqual([250, 251]);
    expect(HMR_BUNDLE_CELLS.quadratus_femoris).toEqual([250, 251]);
    expect(HMR_BUNDLE_CELLS.tensor_fasciae_latae).toEqual([246, 247]);
    expect(HMR_BUNDLE_CELLS.sartorius).toEqual([256, 257]);
    expect(HMR_BUNDLE_CELLS.pectineus).toEqual([274, 275]);
    expect(HMR_BUNDLE_CELLS.gracilis).toEqual([272, 273]);
    expect(HMR_BUNDLE_CELLS.adductor_longus).toEqual([266, 267]);
    expect(HMR_BUNDLE_CELLS.adductor_brevis).toEqual([268, 269]);
    expect(HMR_BUNDLE_CELLS.tibialis_posterior).toEqual([292, 293]);
    expect(HMR_BUNDLE_CELLS.fibularis_longus).toEqual([304, 305]);
    expect(HMR_BUNDLE_CELLS.fibularis_brevis).toEqual([306, 307]);
    expect(HMR_BUNDLE_CELLS.extensor_digitorum_longus).toEqual([300, 301]);
    expect(HMR_BUNDLE_CELLS.extensor_hallucis_longus).toEqual([302, 303]);
    expect(HMR_BUNDLE_CELLS.flexor_hallucis_longus).toEqual([296, 297]);
    expect(HMR_BUNDLE_CELLS.flexor_digitorum_longus).toEqual([294, 295]);
    expect(HMR_BUNDLE_CELLS.popliteus).toEqual([290, 291]);
    expect(HMR_BUNDLE_CELLS.intrinsic_foot).toEqual([
      320, 321, 322, 323, 324, 325, 326, 327, 328, 329, 330, 331, 332, 333, 470, 471, 472, 473,
    ]);
    expect('longus_colli' in HMR_BUNDLE_CELLS).toBe(false);
    expect('diaphragm' in HMR_BUNDLE_CELLS).toBe(false);
    expect('subclavius' in HMR_BUNDLE_CELLS).toBe(false);
    expect('fibularis_tertius' in HMR_BUNDLE_CELLS).toBe(false);
    expect('plantaris' in HMR_BUNDLE_CELLS).toBe(false);
  });

  it('HMR_GROUP_TO_ENGINE_GROUPS: 44 группы HMR → группы движка (без выдуманных связей)', () => {
    expect(Object.keys(HMR_GROUP_TO_ENGINE_GROUPS)).toHaveLength(44);
    const engineGroupSet = new Set<string>(HMR_ENGINE_GROUP_IDS);
    const seen = new Set<string>();
    for (const g of HMR_GROUPS) {
      expect(Object.prototype.hasOwnProperty.call(HMR_GROUP_TO_ENGINE_GROUPS, g.id), g.id).toBe(true);
      for (const engineGroup of HMR_GROUP_TO_ENGINE_GROUPS[g.id]) {
        expect(engineGroupSet.has(engineGroup), `${g.id} → ${engineGroup}`).toBe(true);
        seen.add(engineGroup);
      }
    }
    // Каждая из 28 групп движка имеет хотя бы одну HMR-группу.
    expect([...seen].sort()).toEqual([...HMR_ENGINE_GROUP_IDS].sort());
    expect(HMR_GROUP_TO_ENGINE_GROUPS.quads).toEqual(['quadriceps']);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.chewing_muscles).toEqual(['mastication']);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.face_muscles).toEqual([]);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.shell).toEqual([]);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.hip_rotators).toEqual(['deep_hip_rotators']);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.chest).toEqual(['chest', 'shoulder_girdle']);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.upper_back).toEqual(['shoulder_girdle', 'shoulder']);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.biceps).toEqual(['biceps', 'shoulder']);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.neck).toEqual(['neck', 'shoulder_girdle']);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.lower_back).toEqual(['spinal_erectors', 'deep_spine']);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.hip_flexors).toEqual(['hip_flexors', 'hip']);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.adductors).toEqual(['adductors', 'hip']);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.hip_abductors).toEqual(['hip']);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.forearm_flexors).toEqual(['forearm']);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.forearm_extensors).toEqual(['forearm']);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.shins).toEqual(['calves', 'lower_leg']);
    expect(HMR_GROUP_TO_ENGINE_GROUPS.deep_core).toEqual(['abdominals', 'pelvic_floor']);
  });

  it('хелперы детерминированы, возвращают копии и не мутируют внутренние данные', () => {
    expect(Object.isFrozen(HMR_BUNDLE_CELLS)).toBe(true);
    expect(Object.isFrozen(HMR_BUNDLE_CELLS.rectus_femoris)).toBe(true);
    expect(Object.isFrozen(HMR_ENGINE_GROUP_CELLS)).toBe(true);

    const cells = hmrCellsForBundle('rectus_femoris');
    expect(cells).toEqual([258, 259]);
    cells.push(999);
    expect(hmrCellsForBundle('rectus_femoris')).toEqual([258, 259]);
    expect(hmrCellsForBundle('unknown_bundle')).toEqual([]);
    expect(hmrCellsForBundle('diaphragm')).toEqual([]);
    expect(hmrCellsForBundle(null)).toEqual([]);
    expect(hmrCellsForBundle(undefined)).toEqual([]);
    expect(hmrCellsForBundle('')).toEqual([]);
    expect(hmrCellsForBundle('toString')).toEqual([]);

    const groupCells = hmrCellsForEngineGroup('quadriceps');
    expect(groupCells).toEqual([258, 259, 260, 261, 262, 263, 264, 265]);
    groupCells.length = 0;
    expect(hmrCellsForEngineGroup('quadriceps')).toHaveLength(8);
    expect(hmrCellsForEngineGroup('unknown_group')).toEqual([]);
    expect(hmrCellsForEngineGroup(null)).toEqual([]);

    const quadStructures = hmrStructuresForEngineGroup('quadriceps');
    expect(quadStructures).toHaveLength(8);
    expect(quadStructures.map((s) => s.id)).toEqual([
      'rectus_femoris_r',
      'rectus_femoris_l',
      'vastus_lateralis_r',
      'vastus_lateralis_l',
      'vastus_medialis_r',
      'vastus_medialis_l',
      'vastus_intermedius_r',
      'vastus_intermedius_l',
    ]);
    expect(quadStructures.every((s) => s.layer === 'muscles')).toBe(true);
    expect(quadStructures[0].nameEn).toBe('Rectus femoris');
    quadStructures.pop();
    expect(hmrStructuresForEngineGroup('quadriceps')).toHaveLength(8);
    expect(hmrStructuresForEngineGroup('unknown_group')).toEqual([]);

    const hipStructures = hmrStructuresForEngineGroup('hip');
    expect(hipStructures.map((s) => s.cell)).toEqual(HMR_ENGINE_GROUP_CELLS.hip);
    expect(hipStructures.map((s) => s.base)).toEqual(expect.arrayContaining(['tensor_fasciae_latae', 'sartorius']));

    const iliopsoas = hmrStructuresForBundle('iliopsoas');
    expect(iliopsoas.map((s) => s.id)).toEqual(['iliacus_r', 'iliacus_l', 'psoas_major_r', 'psoas_major_l']);
    expect(hmrStructuresForBundle('diaphragm')).toEqual([]);

    expect(hmrStructureByCell(258)?.id).toBe('rectus_femoris_r');
    expect(hmrStructureByCell(258.4)?.id).toBe('rectus_femoris_r');
    expect(hmrStructureByCell(0)?.id).toBe('hip_bone_r');
    expect(hmrStructureByCell(511)).toBeNull();
    expect(hmrStructureByCell(-1)).toBeNull();
    expect(hmrStructureByCell(Number.NaN)).toBeNull();
    expect(hmrStructureById('sacrum')?.cell).toBe(2);
    expect(hmrStructureById('nope')).toBeNull();
    expect(hmrStructureById(null)).toBeNull();
    expect(hmrGroupById('quads')?.nameEn).toBe('Quads');
    expect(hmrGroupById('nope')).toBeNull();
  });

  it('hmrCellUv: формула палитры, clamp ячейки/тени, детерминизм без мутаций', () => {
    expect(hmrCellUv(0, 0)).toEqual({ u: 0.5 / 512, v: 0.5 / 8 });
    expect(hmrCellUv(0)).toEqual({ u: 0.5 / 512, v: 0.5 / 8 });
    expect(hmrCellUv(511, 1)).toEqual({ u: 511.5 / 512, v: 7.5 / 8 });
    expect(hmrCellUv(511, 1).v).toBe(0.9375);
    expect(hmrCellUv(258, 0.42)).toEqual({
      u: 258.5 / 512,
      v: (0.5 + 0.42 * 7) / 8,
    });
    // Clamp ячейки: отрицательные/сверх 511/дробные округляются к крайнему значению.
    expect(hmrCellUv(-5, -1)).toEqual(hmrCellUv(0, 0));
    expect(hmrCellUv(9999, 5)).toEqual(hmrCellUv(511, 1));
    expect(hmrCellUv(512, 1)).toEqual(hmrCellUv(511, 1));
    expect(hmrCellUv(258.6, 0.5)).toEqual(hmrCellUv(259, 0.5));
    expect(hmrCellUv(Number.NaN, Number.NaN)).toEqual(hmrCellUv(0, 0));
    expect(hmrCellUv(10, Number.POSITIVE_INFINITY)).toEqual(hmrCellUv(10, 0));
    // Внутри диапазона UV: 0 < u < 1, 0 < v < 1.
    for (const cell of [0, 1, 128, 258, 384, 511]) {
      for (const shade of [0, 0.42, 0.72, 1]) {
        const uv = hmrCellUv(cell, shade);
        expect(uv.u).toBeGreaterThan(0);
        expect(uv.u).toBeLessThan(1);
        expect(uv.v).toBeGreaterThan(0);
        expect(uv.v).toBeLessThan(1);
      }
    }
    // Детерминизм и новые объекты (без мутации общего состояния).
    const a = hmrCellUv(258, 0.71);
    const b = hmrCellUv(258, 0.71);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    (a as { u: number }).u = -1;
    expect(hmrCellUv(258, 0.71).u).toBe(258.5 / 512);
    expect(HMR_PALETTE).toEqual({ cells: 512, cellPixels: 4, rows: 8, width: 2048, height: 8 });
  });
});
