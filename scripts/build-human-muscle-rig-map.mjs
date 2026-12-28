#!/usr/bin/env node
/**
 * build-human-muscle-rig-map.mjs — генератор карты `human-muscle-rig` v1.2.0 → полная мышечная модель BodyBuildHealth.
 *
 * Источник: robin38n/human-muscle-rig, release v1.2.0 (CC BY 4.0; адаптировано из BodyParts3D © DBCLS, CC BY 4.0).
 * Вход:  src/data/biomechanics/human-muscle-rig-meta.json (компактная выжимка human-muscle-rig.json)
 *        src/data/biomechanics/full-body-muscles.json (107 пучков / 28 групп движка)
 * Выход: src/data/biomechanics/human-muscle-rig-map.ts (типы, константы, HMR_STRUCTURES/HMR_GROUPS,
 *        HMR_BUNDLE_CELLS, HMR_ENGINE_GROUP_CELLS, HMR_GROUP_TO_ENGINE_GROUPS, HMR_COVERAGE, хелперы).
 *
 * Опции:
 *   --from-full <path>  пересобрать компактный human-muscle-rig-meta.json из полного human-muscle-rig.json
 *                       (например, из распакованного архива релиза v1.2.0) и затем сгенерировать карту;
 *   --check             ничего не писать: проверить, что human-muscle-rig-map.ts совпадает с генерацией.
 *
 * Детерминированно (без Date.now/Math.random), идемпотентно. Соответствие bundleId → структуры HMR задаётся
 * таблицей BUNDLE_HMR_BASES ниже; отсутствующие в HMR пучки перечислены с пустым массивом (честно unmapped).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'src', 'data', 'biomechanics');
const META_PATH = path.join(DATA_DIR, 'human-muscle-rig-meta.json');
const MUSCLES_PATH = path.join(DATA_DIR, 'full-body-muscles.json');
const OUT_PATH = path.join(DATA_DIR, 'human-muscle-rig-map.ts');
const PRINT_WIDTH = 120;

const MODEL_FILES = {
  MALE: '/models/human-muscle-rig.complete.meshopt.glb',
  FEMALE: '/models/human-muscle-rig.female.complete.meshopt.glb',
};

const LAYER_IDS = ['muscles', 'bones', 'connective', 'shell'];
const PALETTE_KEYS = ['cells', 'cellPixels', 'rows', 'width', 'height'];

/**
 * bundleId движка (full-body-muscles.json, 107) → базовые имена структур human-muscle-rig (base без _r/_l).
 * [] — в HMR нет соответствующей структуры (не выдумываем; пучок попадёт в HMR_UNMAPPED_BUNDLES).
 * Комментарии фиксируют объединяющие/приблизительные соответствия (HMR не делит структуру на части движка).
 */
const BUNDLE_HMR_BASES = {
  // quadriceps
  rectus_femoris: ['rectus_femoris'],
  vastus_lateralis: ['vastus_lateralis'],
  vastus_medialis: ['vastus_medialis'],
  vastus_intermedius: ['vastus_intermedius'],
  // glutes (HMR gluteus_maximus — одна структура на верх/низ движка)
  gluteus_maximus_superior: ['gluteus_maximus'],
  gluteus_maximus_inferior: ['gluteus_maximus'],
  gluteus_medius: ['gluteus_medius'],
  gluteus_minimus: ['gluteus_minimus'],
  // adductors
  adductor_magnus: ['adductor_magnus'],
  // hamstrings
  biceps_femoris_longum: ['biceps_femoris_long'],
  biceps_femoris_breve: ['biceps_femoris_short'],
  semitendinosus_semimembranosus: ['semitendinosus', 'semimembranosus'],
  // spinal_erectors (HMR erector_spinae — общая структура: lumbar/thoracicus/iliocostalis/longissimus)
  erector_spinae_lumbar: ['erector_spinae'],
  erector_spinae_thoracicus: ['erector_spinae'],
  iliocostalis_lumborum: ['erector_spinae'],
  longissimus_thoracis: ['erector_spinae'],
  // lats
  latissimus_dorsi_superior: ['latissimus_dorsi'],
  latissimus_dorsi_inferior: ['latissimus_dorsi'],
  // traps
  trapezius_upper: ['trapezius_upper'],
  trapezius_middle: ['trapezius_middle'],
  trapezius_lower: ['trapezius_lower'],
  // chest
  pectoralis_major_clavicularis: ['pectoralis_major_clavicular'],
  pectoralis_major_sternocostalis: ['pectoralis_major_sternocostal'],
  pectoralis_major_abdominalis: ['pectoralis_major_abdominal'],
  // deltoids
  deltoideus_anterior: ['deltoid_anterior'],
  deltoideus_lateralis: ['deltoid_lateral'],
  deltoideus_posterior: ['deltoid_posterior'],
  // biceps
  biceps_brachii_longum: ['biceps_brachii_long'],
  biceps_brachii_breve: ['biceps_brachii_short'],
  brachialis: ['brachialis'],
  // triceps
  triceps_brachii_lateralis: ['triceps_lateral'],
  triceps_brachii_medialis: ['triceps_medial'],
  triceps_brachii_longum: ['triceps_long'],
  // calves (в движке tibialis_anterior отнесён к группе calves)
  gastrocnemius_medialis: ['gastrocnemius_medial'],
  gastrocnemius_lateralis: ['gastrocnemius_lateral'],
  soleus: ['soleus'],
  tibialis_anterior: ['tibialis_anterior'],
  // neck
  sternocleidomastoid: ['sternocleidomastoid'],
  scalenes: ['scalenes'],
  splenius_capitis_cervicis: ['splenius'],
  longus_colli: [],
  // mastication
  masseter: ['masseter'],
  temporalis: ['temporalis'],
  // abdominals
  rectus_abdominis: ['rectus_abdominis'],
  external_oblique: ['external_oblique'],
  internal_oblique: ['internal_oblique'],
  transversus_abdominis: ['transversus_abdominis'],
  quadratus_lumborum: ['quadratus_lumborum'],
  // deep_spine (HMR deep_spinal_muscles — «multifidus group»)
  multifidus: ['deep_spinal_muscles'],
  rotatores: ['deep_spinal_muscles'],
  // thorax
  intercostales: ['intercostals'],
  diaphragm: [],
  // shoulder_girdle (HMR rhomboids — одна структура на major/minor)
  serratus_anterior: ['serratus_anterior'],
  pectoralis_minor: ['pectoralis_minor'],
  rhomboid_major: ['rhomboids'],
  rhomboid_minor: ['rhomboids'],
  levator_scapulae: ['levator_scapulae'],
  subclavius: [],
  // rotator_cuff
  supraspinatus: ['supraspinatus'],
  infraspinatus: ['infraspinatus'],
  teres_minor: ['teres_minor'],
  subscapularis: ['subscapularis'],
  // shoulder
  teres_major: ['teres_major'],
  coracobrachialis: ['coracobrachialis'],
  // forearm (HMR thumb_extensors — общая структура: abductor pollicis longus + extensors pollicis)
  brachioradialis: ['brachioradialis'],
  pronator_teres: ['pronator_teres'],
  pronator_quadratus: ['pronator_quadratus'],
  supinator: ['supinator'],
  flexor_carpi_radialis: ['flexor_carpi_radialis'],
  flexor_carpi_ulnaris: ['flexor_carpi_ulnaris'],
  palmaris_longus: ['palmaris_longus'],
  flexor_digitorum_superficialis: ['flexor_digitorum_superficialis'],
  flexor_digitorum_profundus: ['flexor_digitorum_profundus'],
  flexor_pollicis_longus: ['flexor_pollicis_longus'],
  extensor_carpi_radialis_longus: ['extensor_carpi_radialis_longus'],
  extensor_carpi_radialis_brevis: ['extensor_carpi_radialis_brevis'],
  extensor_carpi_ulnaris: ['extensor_carpi_ulnaris'],
  extensor_digitorum: ['extensor_digitorum'],
  extensor_pollicis_longus: ['thumb_extensors'],
  abductor_pollicis_longus: ['thumb_extensors'],
  // hand_intrinsic (HMR: thenar_muscles + adductor_pollicis; interossei + lumbricals отдельными структурами)
  thenar_intrinsic: ['thenar_muscles', 'adductor_pollicis'],
  hypothenar_intrinsic: ['hypothenar_muscles'],
  lumbricals_interossei: ['interossei_hand', 'lumbricals_hand'],
  // hip_flexors
  iliopsoas: ['iliacus', 'psoas_major'],
  // pelvic_floor
  pelvic_floor: ['pelvic_floor'],
  // deep_hip_rotators (HMR deep_hip_rotators — общая структура: obturators, gemelli, quadratus femoris)
  piriformis: ['piriformis'],
  obturator_internus: ['deep_hip_rotators'],
  obturator_externus: ['deep_hip_rotators'],
  gemelli: ['deep_hip_rotators'],
  quadratus_femoris: ['deep_hip_rotators'],
  // hip
  tensor_fasciae_latae: ['tensor_fasciae_latae'],
  sartorius: ['sartorius'],
  pectineus: ['pectineus'],
  gracilis: ['gracilis'],
  adductor_longus: ['adductor_longus'],
  adductor_brevis: ['adductor_brevis'],
  // lower_leg
  tibialis_posterior: ['tibialis_posterior'],
  fibularis_longus: ['fibularis_longus'],
  fibularis_brevis: ['fibularis_brevis'],
  fibularis_tertius: [],
  extensor_digitorum_longus: ['extensor_digitorum_longus'],
  extensor_hallucis_longus: ['extensor_hallucis_longus'],
  flexor_hallucis_longus: ['flexor_hallucis_longus'],
  flexor_digitorum_longus: ['flexor_digitorum_longus'],
  popliteus: ['popliteus'],
  plantaris: [],
  // foot_intrinsic (все 9 мышечных структур HMR-группы foot_muscles; foot_r/foot_l — shell, не мышцы)
  intrinsic_foot: [
    'abductor_hallucis',
    'flexor_digitorum_brevis',
    'little_toe_muscles',
    'flexor_hallucis_brevis',
    'adductor_hallucis',
    'extensor_hallucis_brevis',
    'interossei_foot',
    'extensor_digitorum_brevis',
    'quadratus_plantae',
  ],
};

function fail(message) {
  console.error(`[build-human-muscle-rig-map] ERROR: ${message}`);
  process.exit(1);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function parseArgs(argv) {
  const args = { fromFull: null, check: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') args.check = true;
    else if (a === '--from-full') {
      args.fromFull = argv[++i];
      if (!args.fromFull) fail('--from-full требует путь к human-muscle-rig.json');
    } else fail(`неизвестный аргумент: ${a}`);
  }
  return args;
}

/** Полный human-muscle-rig.json → компактная выжимка для карты/тестов/генератора. */
function compactMetaFromFull(full) {
  if (!full || typeof full !== 'object') fail('полные метаданные не объект');
  if (!full.palette || !Array.isArray(full.structures) || !Array.isArray(full.groups)) {
    fail('полные метаданные: нет palette/structures/groups');
  }
  const palette = {};
  for (const key of [...PALETTE_KEYS, 'shadeMin', 'isolateShadeMin', 'uv']) {
    if (full.palette[key] === undefined) fail(`полные метаданные: нет palette.${key}`);
    palette[key] = full.palette[key];
  }
  const layers = [...full.layers].sort((a, b) => a.index - b.index).map((l) => ({ id: l.id, index: l.index }));
  const structures = full.structures.map((s) => ({
    id: s.id,
    base: s.base,
    cell: s.cell,
    layer: s.layer,
    side: s.side,
    group: s.group,
    nameEn: s.names && s.names.en ? s.names.en : s.id,
    triangles: s.triangles,
  }));
  const groups = full.groups.map((g) => ({
    id: g.id,
    nameEn: g.names && g.names.en ? g.names.en : g.id,
    region: g.region,
    structures: [...g.structures],
  }));
  const clips = (full.clips || []).map((c) => c.name);
  const poses = Object.keys(full.poses || {});
  const joints = (full.joints || []).map((j) => j.name);
  return {
    name: full.name,
    version: full.version,
    license: full.license,
    copyright: full.copyright,
    attribution: full.attribution,
    units: full.units,
    axes: full.axes,
    palette,
    layers,
    structures,
    groups,
    clips,
    poses,
    joints,
    jointCount: joints.length,
  };
}

function validateMeta(meta) {
  if (meta.version !== '1.2.0') fail(`ожидалась версия human-muscle-rig 1.2.0, получено ${meta.version}`);
  if (meta.units !== 'metres') fail(`ожидались units=metres, получено ${meta.units}`);
  if (!meta.axes || meta.axes.up !== '+Y' || meta.axes.front !== '+Z' || meta.axes.left !== '+X') {
    fail(`axes не +Y/+Z/+X: ${JSON.stringify(meta.axes)}`);
  }
  for (const key of PALETTE_KEYS) {
    if (typeof meta.palette[key] !== 'number') fail(`palette.${key} не число`);
  }
  if (meta.palette.cells !== 512 || meta.palette.rows !== 8) fail('ожидалась палитра 512 ячеек × 8 строк');
  if (meta.layers.length !== LAYER_IDS.length || meta.layers.some((l, i) => l.id !== LAYER_IDS[i] || l.index !== i)) {
    fail(`слои не [${LAYER_IDS.join(', ')}]: ${JSON.stringify(meta.layers)}`);
  }
  if (!Array.isArray(meta.clips) || meta.clips.length !== 8) fail(`клипов ${meta.clips && meta.clips.length} != 8`);
  if (!Array.isArray(meta.poses) || meta.poses.length !== 29) fail(`поз ${meta.poses && meta.poses.length} != 29`);
  if (!Array.isArray(meta.joints) || meta.joints.length !== meta.jointCount) fail('jointCount не совпадает с joints');
  if (meta.structures.length !== 328) fail(`структур ${meta.structures.length} != 328`);
  if (meta.groups.length !== 44) fail(`групп ${meta.groups.length} != 44`);

  const groupIds = new Set(meta.groups.map((g) => g.id));
  const structureIds = new Set();
  const cells = new Set();
  for (const s of meta.structures) {
    if (structureIds.has(s.id)) fail(`дубль структуры ${s.id}`);
    structureIds.add(s.id);
    if (!Number.isInteger(s.cell) || s.cell < 0 || s.cell >= meta.palette.cells) fail(`${s.id}: cell ${s.cell}`);
    if (cells.has(s.cell)) fail(`дубль cell ${s.cell}`);
    cells.add(s.cell);
    if (!LAYER_IDS.includes(s.layer)) fail(`${s.id}: неизвестный слой ${s.layer}`);
    if (!['right', 'left', 'midline'].includes(s.side)) fail(`${s.id}: неизвестная сторона ${s.side}`);
    if (!groupIds.has(s.group)) fail(`${s.id}: группа ${s.group} не объявлена`);
    if (!s.nameEn) fail(`${s.id}: пустое nameEn`);
    if (!Number.isInteger(s.triangles) || s.triangles <= 0) fail(`${s.id}: triangles ${s.triangles}`);
  }
  const groupSeen = new Set();
  for (const g of meta.groups) {
    if (groupSeen.has(g.id)) fail(`дубль группы ${g.id}`);
    groupSeen.add(g.id);
    for (const sid of g.structures) {
      if (!structureIds.has(sid)) fail(`группа ${g.id}: неизвестная структура ${sid}`);
    }
  }
  for (const s of meta.structures) {
    const group = meta.groups.find((g) => g.id === s.group);
    if (!group.structures.includes(s.id)) fail(`${s.id}: нет в списке своей группы ${s.group}`);
  }
}

function buildData(meta, musclesJson) {
  const muscles = Array.isArray(musclesJson.muscles) ? musclesJson.muscles : [];
  if (muscles.length !== 107) fail(`full-body-muscles.json: пучков ${muscles.length} != 107`);
  const bundleIds = muscles.map((m) => m.bundleId);
  const bundleGroups = new Map(muscles.map((m) => [m.bundleId, m.groupId]));
  const engineGroupOrder = [];
  for (const g of bundleGroups.values()) if (!engineGroupOrder.includes(g)) engineGroupOrder.push(g);

  const mapKeys = Object.keys(BUNDLE_HMR_BASES);
  const missingInTable = bundleIds.filter((b) => !mapKeys.includes(b));
  const extraInTable = mapKeys.filter((b) => !bundleIds.includes(b));
  if (missingInTable.length || extraInTable.length) {
    fail(
      `BUNDLE_HMR_BASES не совпадает с full-body-muscles.json: нет в таблице [${missingInTable}], лишние [${extraInTable}]`,
    );
  }

  const structuresByBase = new Map();
  for (const s of meta.structures) {
    if (s.layer !== 'muscles') continue;
    if (!structuresByBase.has(s.base)) structuresByBase.set(s.base, []);
    structuresByBase.get(s.base).push(s);
  }

  const bundleCells = {};
  const baseToEngineGroups = new Map();
  const baseToStructures = new Map();
  for (const bundleId of bundleIds) {
    const bases = BUNDLE_HMR_BASES[bundleId];
    const cells = [];
    const seen = new Set();
    for (const base of bases) {
      const list = structuresByBase.get(base);
      if (!list || list.length === 0) fail(`${bundleId}: в HMR нет мышечной структуры base=${base}`);
      for (const s of list) {
        if (seen.has(s.id)) fail(`${bundleId}: дубль структуры ${s.id}`);
        seen.add(s.id);
        cells.push(s.cell);
      }
      const sides = new Set(list.map((s) => s.side));
      if (list.length !== 1 && !(sides.has('right') && sides.has('left'))) {
        fail(`${bundleId}: base=${base} должен иметь парные right/left (${[...sides].join(',')})`);
      }
      baseToStructures.set(base, list);
      if (!baseToEngineGroups.has(base)) baseToEngineGroups.set(base, new Set());
      baseToEngineGroups.get(base).add(bundleGroups.get(bundleId));
    }
    cells.sort((a, b) => a - b);
    if (new Set(cells).size !== cells.length) fail(`${bundleId}: дублирующиеся ячейки`);
    bundleCells[bundleId] = cells;
  }

  // HMR группа (primary group структуры) → группы движка, чьи пучки используют её структуры.
  const groupOrder = meta.groups.map((g) => g.id);
  const groupToEngine = Object.fromEntries(groupOrder.map((g) => [g, new Set()]));
  for (const [base, list] of baseToStructures) {
    for (const s of list) {
      const set = groupToEngine[s.group];
      if (!set) fail(`base=${base}: группа ${s.group} не найдена`);
      for (const eg of baseToEngineGroups.get(base)) set.add(eg);
    }
  }
  const engineIndex = new Map(engineGroupOrder.map((g, i) => [g, i]));
  const groupToEngineSorted = {};
  for (const g of groupOrder) {
    groupToEngineSorted[g] = [...groupToEngine[g]].sort((a, b) => engineIndex.get(a) - engineIndex.get(b));
  }

  const structures = [...meta.structures].sort((a, b) => a.cell - b.cell);
  const groups = meta.groups.map((g) => ({
    id: g.id,
    nameEn: g.nameEn,
    region: g.region,
    structureIds: [...g.structures],
    muscleStructureIds: g.structures.filter((sid) => {
      const s = meta.structures.find((x) => x.id === sid);
      return s && s.layer === 'muscles';
    }),
  }));

  const engineGroupsCovered = engineGroupOrder.filter((g) =>
    bundleIds.some((b) => bundleGroups.get(b) === g && bundleCells[b].length > 0),
  );
  const unmapped = bundleIds.filter((b) => bundleCells[b].length === 0);
  const mapped = bundleIds.length - unmapped.length;
  if (engineGroupsCovered.length !== engineGroupOrder.length) {
    const missing = engineGroupOrder.filter((g) => !engineGroupsCovered.includes(g));
    fail(`группы движка без ячеек HMR: ${missing.join(', ')}`);
  }

  return {
    bundleIds,
    engineGroupOrder,
    bundleCells,
    structures,
    groups,
    groupToEngineSorted,
    unmapped,
    mapped,
    engineGroupsCovered,
  };
}

// ── Форматирование сгенерированного TypeScript (совместимо с Prettier: 120 колонок, 2 пробела, trailing comma) ──

function q(value) {
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function fits(indent, text) {
  return indent.length + text.length <= PRINT_WIDTH;
}

/** Массив строк в одну строку или по одному элементу на строку (как Prettier). */
function strArray(items, indent, prefix, suffix) {
  const quoted = items.map(q);
  const inline = `${prefix}[${quoted.join(', ')}]${suffix}`;
  if (fits(indent, inline)) return `${indent}${inline}`;
  const lines = [`${indent}${prefix}[`];
  for (const item of quoted) lines.push(`${indent}  ${item},`);
  lines.push(`${indent}]${suffix}`);
  return lines.join('\n');
}

function numArray(items) {
  return `[${items.join(', ')}]`;
}

/** Объект из скалярных свойств на одной строке (если влезает) или многострочно. */
function scalarObject(props, indent, suffix) {
  const inline = `{ ${props.join(', ')} }${suffix}`;
  if (fits(indent, inline)) return `${indent}${inline}`;
  const lines = [`${indent}{`];
  for (const p of props) lines.push(`${indent}  ${p},`);
  lines.push(`${indent}}${suffix}`);
  return lines.join('\n');
}

function exportConstArray(name, items, suffix) {
  const quoted = items.map(q);
  const inline = `export const ${name} = [${quoted.join(', ')}]${suffix};`;
  if (inline.length <= PRINT_WIDTH) return inline;
  return [`export const ${name} = [`, ...quoted.map((s) => `  ${s},`), `]${suffix};`].join('\n');
}

function exportTypeUnion(name, values) {
  const quoted = values.map(q);
  const single = `export type ${name} = ${quoted.join(' | ')};`;
  if (single.length <= PRINT_WIDTH) return single;
  const wrapped = `  ${quoted.join(' | ')};`;
  if (wrapped.length <= PRINT_WIDTH) return `export type ${name} =\n${wrapped}`;
  return [`export type ${name} =`, ...quoted.map((v, i) => `  | ${v}${i === quoted.length - 1 ? ';' : ''}`)].join('\n');
}

function formatStructure(s) {
  const indent = '  ';
  const props = [
    `id: ${q(s.id)}`,
    `base: ${q(s.base)}`,
    `cell: ${s.cell}`,
    `layer: ${q(s.layer)}`,
    `side: ${q(s.side)}`,
    `group: ${q(s.group)}`,
    `nameEn: ${q(s.nameEn)}`,
    `triangles: ${s.triangles}`,
  ];
  return scalarObject(props, indent, ',');
}

function formatGroup(g) {
  const lines = ['  {'];
  lines.push(`    id: ${q(g.id)},`);
  lines.push(`    nameEn: ${q(g.nameEn)},`);
  lines.push(`    region: ${q(g.region)},`);
  lines.push(strArray(g.structureIds, '    ', 'structureIds: ', ','));
  lines.push(strArray(g.muscleStructureIds, '    ', 'muscleStructureIds: ', ','));
  lines.push('  },');
  return lines.join('\n');
}

function generateTs(meta, data) {
  const palette = {};
  for (const key of PALETTE_KEYS) palette[key] = meta.palette[key];

  const lines = [];
  lines.push('/**');
  lines.push(
    ' * human-muscle-rig-map.ts — карта соответствия полной мышечной модели BodyBuildHealth (28 групп / 107 пучков',
  );
  lines.push(' * из full-body-muscles.json) анатомическому ригу human-muscle-rig v1.2.0 (robin38n/human-muscle-rig).');
  lines.push(' *');
  lines.push(' * СГЕНЕРИРОВАНО: scripts/build-human-muscle-rig-map.mjs (не править вручную).');
  lines.push(' * Метаданные: src/data/biomechanics/human-muscle-rig-meta.json (выжимка human-muscle-rig.json v1.2.0).');
  lines.push(
    ' * GLB (glTF 2.0, EXT_meshopt_compression + KHR_mesh_quantization, 118 суставов скина, 4 примитива-слоя):',
  );
  lines.push(` *   ${MODEL_FILES.MALE} (male, 2 171 700 Б),`);
  lines.push(` *   ${MODEL_FILES.FEMALE} (female, 2 189 996 Б).`);
  lines.push(' * Палитра: 512 ячеек × 8 строк; UV: u = (cell + 0.5) / 512, v = (0.5 + shade * (rows - 1)) / rows.');
  lines.push(
    ' * Треугольники — по мужской модели; у женской те же 328 id/cell/base/group, отличаются треугольники 5 shell-структур.',
  );
  lines.push(
    ' * Честность: 102/107 пучков движка имеют ячейки HMR; структуры без аналога в HMR (longus_colli, diaphragm,',
  );
  lines.push(
    ' * subclavius, fibularis_tertius, plantaris) перечислены в HMR_UNMAPPED_BUNDLES — соответствие не выдумано.',
  );
  lines.push(
    ' * Атрибуция: human-muscle-rig © 2026 Robin Neubauer, CC BY 4.0; Adapted from BodyParts3D, © DBCLS, CC BY 4.0',
  );
  lines.push(' * (полный текст — public/models/human-muscle-rig.NOTICE.md).');
  lines.push(' */');
  lines.push("import rawMuscles from './full-body-muscles.json';");
  lines.push('');
  lines.push(`/** Версия анатомического рига human-muscle-rig. */`);
  lines.push(`export const HMR_VERSION = ${q(meta.version)} as const;`);
  lines.push(
    `/** Лицензия релиза (атрибуция обязательна: HMR_ATTRIBUTION / public/models/human-muscle-rig.NOTICE.md). */`,
  );
  lines.push(`export const HMR_LICENSE = ${q(meta.license)} as const;`);
  lines.push(`/** Строка атрибуции из метаданных/GLB релиза; показывать в разделе лицензий приложения. */`);
  lines.push(`export const HMR_ATTRIBUTION =`);
  lines.push(`  ${q(meta.attribution)} as const;`);
  lines.push(`/** Единицы координат GLB. */`);
  lines.push(`export const HMR_UNITS = ${q(meta.units)} as const;`);
  lines.push(`/** Оси модели: вверх +Y, лицом к +Z, левая сторона +X. */`);
  lines.push(
    `export const HMR_AXES = { up: ${q(meta.axes.up)}, front: ${q(meta.axes.front)}, left: ${q(meta.axes.left)} } as const;`,
  );
  lines.push('');
  lines.push('/** Локальные GLB-файлы рига (meshopt; мужской и женский). */');
  lines.push('export const HMR_MODEL_FILES = {');
  lines.push(`  MALE: ${q(MODEL_FILES.MALE)},`);
  lines.push(`  FEMALE: ${q(MODEL_FILES.FEMALE)},`);
  lines.push('} as const;');
  lines.push('export type HmrModelFileKey = keyof typeof HMR_MODEL_FILES;');
  lines.push('');
  lines.push('/** Палитра ячеек: текстура 2048×8 (512 ячеек по 4 px, 8 строк shade). */');
  lines.push(
    `export const HMR_PALETTE = { cells: ${palette.cells}, cellPixels: ${palette.cellPixels}, rows: ${palette.rows}, width: ${palette.width}, height: ${palette.height} } as const;`,
  );
  lines.push('');
  lines.push('export interface HmrUv {');
  lines.push('  readonly u: number;');
  lines.push('  readonly v: number;');
  lines.push('}');
  lines.push('');
  lines.push('/**');
  lines.push(' * UV-координаты ячейки палитры human-muscle-rig (формула из метаданных):');
  lines.push(' * u = (cell + 0.5) / cells, v = (0.5 + shade * (rows - 1)) / rows.');
  lines.push(' * cell округляется и зажимается в 0..cells-1, shade — в 0..1; нечисловые значения → 0.');
  lines.push(' * Детерминированно, возвращает новый объект (без мутаций).');
  lines.push(' */');
  lines.push('export function hmrCellUv(cell: number, shade = 0): HmrUv {');
  lines.push('  const rounded = Number.isFinite(cell) ? Math.round(cell) : 0;');
  lines.push('  const c = Math.min(HMR_PALETTE.cells - 1, Math.max(0, rounded));');
  lines.push('  const rawShade = Number.isFinite(shade) ? shade : 0;');
  lines.push('  const s = Math.min(1, Math.max(0, rawShade));');
  lines.push('  return {');
  lines.push('    u: (c + 0.5) / HMR_PALETTE.cells,');
  lines.push('    v: (0.5 + s * (HMR_PALETTE.rows - 1)) / HMR_PALETTE.rows,');
  lines.push('  };');
  lines.push('}');
  lines.push('');
  lines.push(
    '/** Слои GLB по индексу материала/примитива (meta.layers): 0 muscles, 1 bones, 2 connective, 3 shell. */',
  );
  lines.push(`export const HMR_LAYER_IDS = [${LAYER_IDS.map(q).join(', ')}] as const;`);
  lines.push('export type HmrLayerId = (typeof HMR_LAYER_IDS)[number];');
  lines.push('export const HMR_LAYER_INDEX: Readonly<Record<HmrLayerId, number>> = {');
  LAYER_IDS.forEach((id, i) => lines.push(`  ${id}: ${i},`));
  lines.push('};');
  lines.push('');
  lines.push("export type HmrSide = 'right' | 'left' | 'midline';");
  lines.push('');
  lines.push(
    exportTypeUnion(
      'HmrGroupId',
      data.groups.map((g) => g.id),
    ),
  );
  lines.push('');
  lines.push(exportTypeUnion('HmrClipName', meta.clips));
  lines.push('');
  lines.push(exportTypeUnion('HmrPoseName', meta.poses));
  lines.push('');
  lines.push('/** 28 groupId движка (full-body-muscles.json). */');
  lines.push(exportTypeUnion('FullBodyMuscleGroupId', data.engineGroupOrder));
  lines.push('');
  lines.push('export interface HmrStructure {');
  lines.push('  readonly id: string;');
  lines.push('  readonly base: string;');
  lines.push('  readonly cell: number;');
  lines.push('  readonly layer: HmrLayerId;');
  lines.push('  readonly side: HmrSide;');
  lines.push('  readonly group: HmrGroupId;');
  lines.push('  readonly nameEn: string;');
  lines.push('  readonly triangles: number;');
  lines.push('}');
  lines.push('');
  lines.push('export interface HmrGroup {');
  lines.push('  readonly id: HmrGroupId;');
  lines.push('  readonly nameEn: string;');
  lines.push('  readonly region: string;');
  lines.push('  readonly structureIds: readonly string[];');
  lines.push('  readonly muscleStructureIds: readonly string[];');
  lines.push('}');
  lines.push('');
  lines.push('export interface HmrCoverage {');
  lines.push('  readonly engineGroupsTotal: number;');
  lines.push('  readonly engineGroupsMapped: number;');
  lines.push('  readonly bundlesTotal: number;');
  lines.push('  readonly bundlesMapped: number;');
  lines.push('  readonly unmappedGroupIds: readonly FullBodyMuscleGroupId[];');
  lines.push('  readonly unmappedBundleIds: readonly string[];');
  lines.push('}');
  lines.push('');
  lines.push(`/** Все ${data.structures.length} структур human-muscle-rig (сортировка по cell). */`);
  lines.push('export const HMR_STRUCTURES: readonly HmrStructure[] = [');
  for (const s of data.structures) lines.push(formatStructure(s));
  lines.push('];');
  lines.push('');
  lines.push(
    `/** ${data.groups.length} групп human-muscle-rig: все структуры и только мышечные (layer === 'muscles'). */`,
  );
  lines.push('export const HMR_GROUPS: readonly HmrGroup[] = [');
  for (const g of data.groups) lines.push(formatGroup(g));
  lines.push('];');
  lines.push('');
  lines.push('/** 8 клипов анимаций GLB (порядок совпадает с glTF animations). */');
  lines.push(exportConstArray('HMR_CLIPS', meta.clips, ' as const'));
  lines.push('');
  lines.push('/** 29 поз из метаданных human-muscle-rig. */');
  lines.push(exportConstArray('HMR_POSES', meta.poses, ' as const'));
  lines.push('');
  lines.push('/** 118 суставов скина GLB (порядок совпадает с skin.joints → nodes[].name). */');
  lines.push(exportConstArray('HMR_JOINT_NAMES', meta.joints, ''));
  lines.push(`export const HMR_JOINT_COUNT = ${meta.joints.length} as const;`);
  lines.push('');
  lines.push('/** Индексы структур по id / ячейкам палитры (для Heatmap и поиска). */');
  lines.push('export const HMR_STRUCTURE_BY_ID: Readonly<Record<string, HmrStructure>> = (() => {');
  lines.push('  const out: Record<string, HmrStructure> = {};');
  lines.push('  for (const s of HMR_STRUCTURES) out[s.id] = s;');
  lines.push('  return out;');
  lines.push('})();');
  lines.push('');
  lines.push('export const HMR_STRUCTURE_BY_CELL: Readonly<Record<number, HmrStructure>> = (() => {');
  lines.push('  const out: Record<number, HmrStructure> = {};');
  lines.push('  for (const s of HMR_STRUCTURES) out[s.cell] = s;');
  lines.push('  return out;');
  lines.push('})();');
  lines.push('');
  lines.push('export const HMR_GROUP_BY_ID: Readonly<Record<string, HmrGroup>> = (() => {');
  lines.push('  const out: Record<string, HmrGroup> = {};');
  lines.push('  for (const g of HMR_GROUPS) out[g.id] = g;');
  lines.push('  return out;');
  lines.push('})();');
  lines.push('');
  lines.push('/**');
  lines.push(' * groupId human-muscle-rig (44) → группы движка, чьи пучки соответствуют структурам этой группы');
  lines.push(' * (по primary-группе структур). Группы без соответствий движку (лицо, кости, связки, shell) — [].');
  lines.push(' */');
  lines.push(
    'export const HMR_GROUP_TO_ENGINE_GROUPS: Readonly<Record<HmrGroupId, readonly FullBodyMuscleGroupId[]>> = {',
  );
  for (const g of data.groups) {
    lines.push(`  ${g.id}: ${numOrStringArray(data.groupToEngineSorted[g.id])},`);
  }
  lines.push('};');
  lines.push('');
  lines.push('const RAW_BUNDLE_CELLS: Readonly<Record<string, readonly number[]>> = {');
  for (const bundleId of data.bundleIds) {
    if (data.bundleCells[bundleId].length === 0) continue;
    lines.push(`  ${bundleId}: ${numArray(data.bundleCells[bundleId])},`);
  }
  lines.push('};');
  lines.push('');
  lines.push('/**');
  lines.push(' * bundleId движка → ячейки палитры HMR (парные структуры дают r/l-ячейки; 102 из 107 пучков).');
  lines.push(' * Отсутствующие в HMR — в HMR_UNMAPPED_BUNDLES (без пустых заглушек). Массивы заморожены.');
  lines.push(' */');
  lines.push('export const HMR_BUNDLE_CELLS: Readonly<Record<string, readonly number[]>> = (() => {');
  lines.push('  const out: Record<string, readonly number[]> = {};');
  lines.push(
    '  for (const [bundleId, cells] of Object.entries(RAW_BUNDLE_CELLS)) out[bundleId] = Object.freeze([...cells]);',
  );
  lines.push('  return Object.freeze(out);');
  lines.push('})();');
  lines.push('');
  lines.push('interface RawFullBodyMuscle {');
  lines.push('  bundleId?: string;');
  lines.push('  groupId?: string;');
  lines.push('}');
  lines.push('');
  lines.push('const RAW_FULL_BODY_MUSCLES: readonly RawFullBodyMuscle[] = Array.isArray(');
  lines.push('  (rawMuscles as { muscles?: RawFullBodyMuscle[] }).muscles,');
  lines.push(')');
  lines.push('  ? ((rawMuscles as { muscles?: RawFullBodyMuscle[] }).muscles as RawFullBodyMuscle[])');
  lines.push('  : [];');
  lines.push('');
  lines.push('/** Все 107 пучков движка в порядке full-body-muscles.json. */');
  lines.push('export const HMR_ENGINE_BUNDLE_IDS: readonly string[] = RAW_FULL_BODY_MUSCLES.map((m) =>');
  lines.push("  String(m.bundleId ?? ''),");
  lines.push(').filter(Boolean);');
  lines.push('');
  lines.push('/** 28 групп движка в порядке первого появления в full-body-muscles.json. */');
  lines.push('export const HMR_ENGINE_GROUP_IDS: readonly FullBodyMuscleGroupId[] = (() => {');
  lines.push('  const seen = new Set<string>();');
  lines.push('  const out: FullBodyMuscleGroupId[] = [];');
  lines.push('  for (const m of RAW_FULL_BODY_MUSCLES) {');
  lines.push("    const groupId = String(m.groupId ?? '');");
  lines.push('    if (groupId && !seen.has(groupId)) {');
  lines.push('      seen.add(groupId);');
  lines.push('      out.push(groupId as FullBodyMuscleGroupId);');
  lines.push('    }');
  lines.push('  }');
  lines.push('  return out;');
  lines.push('})();');
  lines.push('');
  lines.push('const HMR_BUNDLE_TO_ENGINE_GROUP: Readonly<Record<string, FullBodyMuscleGroupId>> = (() => {');
  lines.push('  const out: Record<string, FullBodyMuscleGroupId> = {};');
  lines.push('  for (const m of RAW_FULL_BODY_MUSCLES) {');
  lines.push("    const bundleId = String(m.bundleId ?? '');");
  lines.push("    const groupId = String(m.groupId ?? '');");
  lines.push('    if (bundleId && groupId) out[bundleId] = groupId as FullBodyMuscleGroupId;');
  lines.push('  }');
  lines.push('  return out;');
  lines.push('})();');
  lines.push('');
  lines.push('/** Пучки движка без структуры в human-muscle-rig (в порядке full-body-muscles.json). */');
  lines.push('export const HMR_UNMAPPED_BUNDLES: readonly string[] = HMR_ENGINE_BUNDLE_IDS.filter(');
  lines.push('  (bundleId) => !Object.prototype.hasOwnProperty.call(HMR_BUNDLE_CELLS, bundleId),');
  lines.push(');');
  lines.push('');
  lines.push('/** Ячейки HMR для всех 28 групп движка (объединение ячеек их пучков, по возрастанию). */');
  lines.push(
    'export const HMR_ENGINE_GROUP_CELLS: Readonly<Record<FullBodyMuscleGroupId, readonly number[]>> = (() => {',
  );
  lines.push('  const acc: Record<string, Set<number>> = {};');
  lines.push('  for (const groupId of HMR_ENGINE_GROUP_IDS) acc[groupId] = new Set<number>();');
  lines.push('  for (const [bundleId, cells] of Object.entries(HMR_BUNDLE_CELLS)) {');
  lines.push('    const groupId = HMR_BUNDLE_TO_ENGINE_GROUP[bundleId];');
  lines.push('    const set = groupId ? acc[groupId] : undefined;');
  lines.push('    if (!set) continue;');
  lines.push('    for (const cell of cells) set.add(cell);');
  lines.push('  }');
  lines.push('  const out: Record<string, readonly number[]> = {};');
  lines.push(
    '  for (const groupId of HMR_ENGINE_GROUP_IDS) out[groupId] = Object.freeze([...acc[groupId]].sort((a, b) => a - b));',
  );
  lines.push('  return Object.freeze(out) as Readonly<Record<FullBodyMuscleGroupId, readonly number[]>>;');
  lines.push('})();');
  lines.push('');
  lines.push('/** Структуры HMR для всех 28 групп движка (id в порядке ячеек). */');
  lines.push(
    'export const HMR_ENGINE_GROUP_STRUCTURE_IDS: Readonly<Record<FullBodyMuscleGroupId, readonly string[]>> = (() => {',
  );
  lines.push('  const out: Record<string, readonly string[]> = {};');
  lines.push('  for (const groupId of HMR_ENGINE_GROUP_IDS) {');
  lines.push('    out[groupId] = Object.freeze(');
  lines.push('      HMR_ENGINE_GROUP_CELLS[groupId]');
  lines.push('        .map((cell) => HMR_STRUCTURE_BY_CELL[cell]?.id)');
  lines.push("        .filter((id): id is string => typeof id === 'string'),");
  lines.push('    );');
  lines.push('  }');
  lines.push('  return Object.freeze(out) as Readonly<Record<FullBodyMuscleGroupId, readonly string[]>>;');
  lines.push('})();');
  lines.push('');
  lines.push('/** Покрытие движка ригом HMR (посчитано из данных, не хардкод). */');
  lines.push('export const HMR_COVERAGE: HmrCoverage = (() => {');
  lines.push(
    '  const unmappedGroupIds = HMR_ENGINE_GROUP_IDS.filter((groupId) => HMR_ENGINE_GROUP_CELLS[groupId].length === 0);',
  );
  lines.push('  return {');
  lines.push('    engineGroupsTotal: HMR_ENGINE_GROUP_IDS.length,');
  lines.push('    engineGroupsMapped: HMR_ENGINE_GROUP_IDS.length - unmappedGroupIds.length,');
  lines.push('    bundlesTotal: HMR_ENGINE_BUNDLE_IDS.length,');
  lines.push('    bundlesMapped: Object.keys(HMR_BUNDLE_CELLS).length,');
  lines.push('    unmappedGroupIds,');
  lines.push('    unmappedBundleIds: HMR_UNMAPPED_BUNDLES,');
  lines.push('  };');
  lines.push('})();');
  lines.push('');
  lines.push('function ownHmr<T>(obj: object, key: string | null | undefined): T | undefined {');
  lines.push('  if (!key || !Object.prototype.hasOwnProperty.call(obj, key)) return undefined;');
  lines.push('  return (obj as Record<string, T>)[key];');
  lines.push('}');
  lines.push('');
  lines.push('/** Ячейки HMR для пучка движка (копия массива; [] для неизвестного/несопоставленного пучка). */');
  lines.push('export function hmrCellsForBundle(bundleId: string | null | undefined): number[] {');
  lines.push('  const cells = ownHmr<readonly number[]>(HMR_BUNDLE_CELLS, bundleId);');
  lines.push('  return cells ? [...cells] : [];');
  lines.push('}');
  lines.push('');
  lines.push('/** Структуры HMR для пучка движка (копия массива, порядок по ячейкам). */');
  lines.push('export function hmrStructuresForBundle(bundleId: string | null | undefined): HmrStructure[] {');
  lines.push('  return hmrCellsForBundle(bundleId)');
  lines.push('    .map((cell) => HMR_STRUCTURE_BY_CELL[cell])');
  lines.push('    .filter((s): s is HmrStructure => Boolean(s));');
  lines.push('}');
  lines.push('');
  lines.push('/** Ячейки HMR для группы движка (копия массива; [] для неизвестной группы). */');
  lines.push('export function hmrCellsForEngineGroup(groupId: string | null | undefined): number[] {');
  lines.push('  const cells = ownHmr<readonly number[]>(HMR_ENGINE_GROUP_CELLS, groupId);');
  lines.push('  return cells ? [...cells] : [];');
  lines.push('}');
  lines.push('');
  lines.push('/** Структуры HMR для группы движка (копия массива, порядок по ячейкам). */');
  lines.push('export function hmrStructuresForEngineGroup(groupId: string | null | undefined): HmrStructure[] {');
  lines.push('  return hmrCellsForEngineGroup(groupId)');
  lines.push('    .map((cell) => HMR_STRUCTURE_BY_CELL[cell])');
  lines.push('    .filter((s): s is HmrStructure => Boolean(s));');
  lines.push('}');
  lines.push('');
  lines.push('/** Структура HMR по номеру ячейки палитры (0..511); null для неизвестной/нечисловой ячейки. */');
  lines.push('export function hmrStructureByCell(cell: number): HmrStructure | null {');
  lines.push('  if (!Number.isFinite(cell)) return null;');
  lines.push('  const c = Math.round(cell);');
  lines.push('  if (c < 0 || c >= HMR_PALETTE.cells) return null;');
  lines.push('  return HMR_STRUCTURE_BY_CELL[c] ?? null;');
  lines.push('}');
  lines.push('');
  lines.push('/** Структура HMR по id (например `rectus_femoris_r`); null, если нет. */');
  lines.push('export function hmrStructureById(id: string | null | undefined): HmrStructure | null {');
  lines.push('  return ownHmr<HmrStructure>(HMR_STRUCTURE_BY_ID, id) ?? null;');
  lines.push('}');
  lines.push('');
  lines.push('/** Группа HMR по id (44 группы); null, если нет. */');
  lines.push('export function hmrGroupById(id: string | null | undefined): HmrGroup | null {');
  lines.push('  return ownHmr<HmrGroup>(HMR_GROUP_BY_ID, id) ?? null;');
  lines.push('}');
  lines.push('');
  return lines.join('\n');
}

function numOrStringArray(items) {
  return `[${items.map(q).join(', ')}]`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.fromFull) {
    const full = readJson(path.resolve(args.fromFull));
    const compact = compactMetaFromFull(full);
    validateMeta(compact);
    fs.writeFileSync(META_PATH, JSON.stringify(compact, null, 2) + '\n', 'utf8');
    console.log(
      `[build-human-muscle-rig-map] meta → ${path.relative(ROOT, META_PATH)} (${compact.structures.length} структур, ${compact.groups.length} групп)`,
    );
  }
  const meta = readJson(META_PATH);
  validateMeta(meta);
  const muscles = readJson(MUSCLES_PATH);
  const data = buildData(meta, muscles);
  const ts = generateTs(meta, data);

  if (args.check) {
    const current = fs.existsSync(OUT_PATH) ? fs.readFileSync(OUT_PATH, 'utf8') : '';
    if (current !== ts)
      fail(`${path.relative(ROOT, OUT_PATH)} устарел — перезапустите node scripts/build-human-muscle-rig-map.mjs`);
    console.log(`[build-human-muscle-rig-map] OK: ${path.relative(ROOT, OUT_PATH)} актуален`);
    return;
  }
  fs.writeFileSync(OUT_PATH, ts, 'utf8');
  console.log(
    `[build-human-muscle-rig-map] ${path.relative(ROOT, OUT_PATH)}: структур ${data.structures.length}, групп ${data.groups.length}, ` +
      `пучков ${data.mapped}/${data.bundleIds.length} (unmapped: ${data.unmapped.join(', ')}), групп движка ${data.engineGroupsCovered.length}/${data.engineGroupOrder.length}`,
  );
}

main();
