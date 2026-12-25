/**
 * glb.ts — встроенный импортёр и валидатор .glb (glTF 2.0) и контракта
 * anatomy_rig_manifest.json (ТЗ 4.2): проверка skin/joints, sub-mesh пучков,
 * PBR-материалов, отсутствия процедурных примитивов, бюджета размера и импорт
 * пользовательской риггированной анатомии из памяти устройства.
 */
import rigManifestRaw from '../../data/biomechanics/anatomy-rig-manifest.json';

export interface GlbSummary {
  validContainer: boolean;
  version: number;
  byteLength: number;
  generator: string;
  extensionsUsed: string[];
  sceneCount: number;
  nodeCount: number;
  meshCount: number;
  meshNames: string[];
  nodeNames: string[];
  skinCount: number;
  jointCount: number;
  materialCount: number;
  materialNames: string[];
  pbrMaterialCount: number;
  normalMappedMaterials: number;
  textureCount: number;
  imageCount: number;
  hasJointsAttributes: boolean;
  hasNormals: boolean;
  hasTexcoords: boolean;
  primitiveNames: string[];
  binChunkLength: number;
}

export interface GlbValidationResult {
  valid: boolean;
  issues: string[];
  summary: GlbSummary | null;
  stats: {
    sizeBytes: number;
    sizeMB: number;
    muscleBundlesFound: number;
    muscleBundlesExpected: number;
    skinCount: number;
    jointCount: number;
    pbrMaterials: number;
    primitiveModels: number;
  };
}

export interface RigManifest {
  schemaVersion: string;
  asset: {
    model: string;
    equipmentModel?: string;
    upAxis: string;
    units: string;
    generator: string;
    license: string;
    hdPack?: string;
  };
  mediapipeMapping: Record<string, string>;
  rig: {
    root: string;
    bones: Array<{
      name: string;
      humanoid: string;
      parent: string | null;
      mpFrom: number;
      mpTo: number;
      restDir?: number[];
    }>;
  };
  muscleBundles: Array<{ bundleId: string; mesh: string; layer: string; groupId: string; joints: string[] }>;
  equipment?: Record<string, string[]>;
  budget?: { maxModelBytes?: number; maxRuntimeMemMB?: number };
}

export const RIG_MANIFEST: RigManifest = rigManifestRaw as unknown as RigManifest;

const GLB_MAGIC = 0x46546c67; // 'glTF'
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const PRIMITIVE_RE =
  /\b(sphere|cylinder|capsule|box|cube|cone|plane|oval|ellipsoid|primitive|icosphere|uv_sphere|cylinder_low)\b/i;

function readU32(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

function readU32View(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

/** Разбирает бинарный GLB и возвращает сводку (без сторонних библиотек). */
export function readGlbSummary(input: Uint8Array | ArrayBuffer): GlbSummary | null {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < 20) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = readU32View(view, 0);
  if (magic !== GLB_MAGIC) return null;
  const version = readU32View(view, 4);
  const declaredLen = readU32View(view, 8);
  const totalLen = Math.min(bytes.byteLength, declaredLen || bytes.byteLength);
  let offset = 12;
  let json: any = null;
  let binLen = 0;
  while (offset + 8 <= totalLen) {
    const chunkLen = readU32View(view, offset);
    const chunkType = readU32View(view, offset + 4);
    const start = offset + 8;
    if (start + chunkLen > bytes.byteLength) break;
    if (chunkType === CHUNK_JSON && json == null) {
      const text = new TextDecoder().decode(bytes.subarray(start, start + chunkLen)).replace(/\0+$/g, '');
      try {
        json = JSON.parse(text);
      } catch {
        return null;
      }
    } else if (chunkType === CHUNK_BIN) {
      binLen += chunkLen;
    }
    offset = start + chunkLen;
  }
  if (!json) return null;
  const nodes: any[] = Array.isArray(json.nodes) ? json.nodes : [];
  const meshes: any[] = Array.isArray(json.meshes) ? json.meshes : [];
  const skins: any[] = Array.isArray(json.skins) ? json.skins : [];
  const materials: any[] = Array.isArray(json.materials) ? json.materials : [];
  const meshNames = meshes.map((m) => String(m.name ?? ''));
  const nodeNames = nodes.map((n) => String(n.name ?? ''));
  const materialNames = materials.map((m) => String(m.name ?? ''));
  const primitiveNames = [...meshNames, ...nodeNames].filter((n) => PRIMITIVE_RE.test(n));
  let jointCount = 0;
  for (const s of skins) jointCount += Array.isArray(s.joints) ? s.joints.length : 0;
  let hasJointsAttributes = false;
  let hasNormals = false;
  let hasTexcoords = false;
  for (const m of meshes) {
    for (const p of m.primitives ?? []) {
      const attrs = p.attributes ?? {};
      if (attrs.JOINTS_0 != null && attrs.WEIGHTS_0 != null) hasJointsAttributes = true;
      if (attrs.NORMAL != null) hasNormals = true;
      if (attrs.TEXCOORD_0 != null) hasTexcoords = true;
    }
  }
  const pbrMaterialCount = materials.filter((m) => m.pbrMetallicRoughness != null).length;
  const normalMappedMaterials = materials.filter((m) => m.normalTexture != null).length;
  return {
    validContainer: version === 2 && !!json.asset,
    version,
    byteLength: bytes.byteLength,
    generator: String(json.asset?.generator ?? ''),
    extensionsUsed: Array.isArray(json.extensionsUsed) ? json.extensionsUsed.map(String) : [],
    sceneCount: Array.isArray(json.scenes) ? json.scenes.length : 0,
    nodeCount: nodes.length,
    meshCount: meshes.length,
    meshNames,
    nodeNames,
    skinCount: skins.length,
    jointCount,
    materialCount: materials.length,
    materialNames,
    pbrMaterialCount,
    normalMappedMaterials,
    textureCount: Array.isArray(json.textures) ? json.textures.length : 0,
    imageCount: Array.isArray(json.images) ? json.images.length : 0,
    hasJointsAttributes,
    hasNormals,
    hasTexcoords,
    primitiveNames,
    binChunkLength: binLen,
  };
}

function normName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '_');
}

/**
 * Проверка бинарной раскладки GLB: bufferView в границах BIN-чанка, accessor
 * помещается в свой bufferView с учётом componentType/type/byteStride.
 * Ловит класс ошибок «неверный byteLength / испорченные сырые байты массива».
 */
export function validateGlbBufferLayout(input: Uint8Array): string[] {
  const issues: string[] = [];
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const totalLen = Math.min(input.byteLength, readU32View(view, 8) || input.byteLength);
  let offset = 12;
  let json: any = null;
  let binChunkLen = 0;
  while (offset + 8 <= totalLen) {
    const chunkLen = readU32View(view, offset);
    const chunkType = readU32View(view, offset + 4);
    const start = offset + 8;
    if (start + chunkLen > input.byteLength) {
      issues.push('Чанк GLB выходит за границы файла');
      break;
    }
    if (chunkType === CHUNK_JSON && json == null) {
      try {
        json = JSON.parse(new TextDecoder().decode(input.subarray(start, start + chunkLen)).replace(/\0+$/g, ''));
      } catch {
        return ['JSON-чанк GLB невалиден'];
      }
    } else if (chunkType === CHUNK_BIN) {
      binChunkLen += chunkLen;
    }
    offset = start + chunkLen;
  }
  if (!json) return ['В GLB нет JSON-чанка'];
  const compSize: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  const typeComps: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
  const bufferViews: any[] = Array.isArray(json.bufferViews) ? json.bufferViews : [];
  const accessors: any[] = Array.isArray(json.accessors) ? json.accessors : [];
  const declaredBufferLen = Number(json.buffers?.[0]?.byteLength ?? 0);
  const binLen = binChunkLen || declaredBufferLen;
  bufferViews.forEach((bv, i) => {
    const off = Number(bv.byteOffset ?? 0);
    const len = Number(bv.byteLength ?? 0);
    if (!(len > 0) || off < 0 || off + len > binLen) {
      issues.push(`bufferViews[${i}]: диапазон ${off}+${len} вне BIN (${binLen})`);
    }
  });
  accessors.forEach((a, i) => {
    const bvIdx = a.bufferView;
    if (bvIdx == null) return;
    const bv = bufferViews[bvIdx];
    if (!bv) {
      issues.push(`accessors[${i}]: ссылка на несуществующий bufferView ${bvIdx}`);
      return;
    }
    const cs = compSize[a.componentType];
    const tc = typeComps[a.type];
    if (!cs || !tc) {
      issues.push(`accessors[${i}]: неизвестный componentType/type`);
      return;
    }
    const count = Number(a.count);
    const elemSize = cs * tc;
    const accOff = Number(a.byteOffset ?? 0);
    const stride = Number(bv.byteStride ?? 0) || elemSize;
    if (!(count > 0) || accOff < 0 || accOff + (count - 1) * stride + elemSize > Number(bv.byteLength ?? 0)) {
      issues.push(
        `accessors[${i}]: ${count}×${a.type}/${a.componentType} (${elemSize} Б) не помещается в bufferView ${bvIdx} (${bv.byteLength} Б)`,
      );
    }
  });
  return issues;
}

/**
 * Валидация анатомического .glb по контракту:
 *  - glTF 2.0 контейнер, skin + ≥14 суставов, JOINTS_0/WEIGHTS_0;
 *  - все именованные sub-mesh пучков из манифеста присутствуют;
 *  - PBR-материалы; ровно 0 процедурных primitive-моделей;
 *  - размер в бюджете (≤35 МБ по умолчанию).
 */
export function validateAnatomyGlb(
  input: Uint8Array | ArrayBuffer,
  manifest: RigManifest = RIG_MANIFEST,
): GlbValidationResult {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const issues: string[] = [];
  const summary = readGlbSummary(bytes);
  if (!summary) {
    return {
      valid: false,
      issues: ['Не удалось прочитать GLB-контейнер (ожидается бинарный glTF 2.0)'],
      summary: null,
      stats: {
        sizeBytes: bytes.byteLength,
        sizeMB: bytes.byteLength / 1048576,
        muscleBundlesFound: 0,
        muscleBundlesExpected: manifest.muscleBundles.length,
        skinCount: 0,
        jointCount: 0,
        pbrMaterials: 0,
        primitiveModels: 0,
      },
    };
  }
  if (summary.version !== 2) issues.push(`Версия glTF ${summary.version}, требуется 2.0`);
  if (summary.skinCount < 1) issues.push('Отсутствует skin (риггированный скелет)');
  if (summary.jointCount < 14) issues.push(`Слишком мало суставов скелета: ${summary.jointCount} (<14 Humanoid)`);
  if (!summary.hasJointsAttributes) issues.push('Нет атрибутов вершин JOINTS_0/WEIGHTS_0 (weight painting)');
  if (summary.pbrMaterialCount < 1) issues.push('Нет PBR-материалов (pbrMetallicRoughness)');
  if (summary.normalMappedMaterials < 1) issues.push('Нет normal maps (PBR-рельеф мышечных волокон/кожи)');
  if (summary.textureCount < 1) issues.push('Нет встроенных текстур (KTX2/PNG)');
  if (summary.primitiveNames.length > 0)
    issues.push(`Обнаружены процедурные примитивы: ${summary.primitiveNames.slice(0, 5).join(', ')}`);
  for (const layoutIssue of validateGlbBufferLayout(bytes)) issues.push(layoutIssue);
  const maxBytes = (manifest.budget?.maxModelBytes ?? 35 * 1024 * 1024) || 35 * 1024 * 1024;
  if (bytes.byteLength > maxBytes)
    issues.push(
      `Размер ${(bytes.byteLength / 1048576).toFixed(1)} МБ превышает бюджет ${(maxBytes / 1048576).toFixed(0)} МБ`,
    );

  const meshNameSet = new Set(summary.meshNames.map(normName));
  const nodeNameSet = new Set(summary.nodeNames.map(normName));
  let found = 0;
  const missing: string[] = [];
  for (const b of manifest.muscleBundles) {
    const meshKey = normName(b.mesh);
    const bundleKey = normName(b.bundleId);
    const ok =
      meshNameSet.has(meshKey) ||
      nodeNameSet.has(meshKey) ||
      meshNameSet.has(bundleKey) ||
      nodeNameSet.has(bundleKey) ||
      summary.meshNames.some((m) => normName(m).includes(bundleKey));
    if (ok) found++;
    else missing.push(b.bundleId);
  }
  if (missing.length > 0) {
    issues.push(
      `В .glb отсутствуют sub-mesh пучков (${missing.length}/${manifest.muscleBundles.length}): ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '…' : ''}`,
    );
  }
  // Иерархия костей из манифеста должна присутствовать в нодах.
  const missingBones = manifest.rig.bones.filter((b) => !nodeNameSet.has(normName(b.name))).map((b) => b.name);
  if (missingBones.length > 0) issues.push(`В .glb отсутствуют кости рига: ${missingBones.slice(0, 8).join(', ')}`);

  return {
    valid: issues.length === 0,
    issues,
    summary,
    stats: {
      sizeBytes: bytes.byteLength,
      sizeMB: Math.round((bytes.byteLength / 1048576) * 100) / 100,
      muscleBundlesFound: found,
      muscleBundlesExpected: manifest.muscleBundles.length,
      skinCount: summary.skinCount,
      jointCount: summary.jointCount,
      pbrMaterials: summary.pbrMaterialCount,
      primitiveModels: summary.primitiveNames.length,
    },
  };
}

/** Валидация манифеста рига: кости Humanoid, маппинг MediaPipe, словарь пучков. */
export function validateRigManifest(manifest: RigManifest = RIG_MANIFEST): { valid: boolean; issues: string[] } {
  const issues: string[] = [];
  if (!manifest || typeof manifest !== 'object') return { valid: false, issues: ['манифест не объект'] };
  if (!manifest.rig?.bones?.length) issues.push('rig.bones пуст');
  else {
    if (manifest.rig.bones.length < 14) issues.push(`rig.bones: ${manifest.rig.bones.length} < 14`);
    const names = new Set<string>();
    for (const b of manifest.rig.bones) {
      if (names.has(b.name)) issues.push(`дублирующаяся кость ${b.name}`);
      names.add(b.name);
      if (!(b.mpFrom >= 0 && b.mpFrom < 33) || !(b.mpTo >= 0 && b.mpTo < 33))
        issues.push(`кость ${b.name}: индексы MediaPipe вне 0..32`);
      if (b.parent && b.parent !== b.name && !manifest.rig.bones.some((x) => x.name === b.parent))
        issues.push(`кость ${b.name}: родитель ${b.parent} не найден`);
    }
    if (!manifest.rig.bones.some((b) => b.name === manifest.rig.root))
      issues.push('корневая кость rig.root отсутствует');
  }
  if (!manifest.muscleBundles?.length) issues.push('muscleBundles пуст');
  else {
    if (manifest.muscleBundles.length < 20)
      issues.push(`muscleBundles: ${manifest.muscleBundles.length} < 20 (номенклатура ТЗ 4.3)`);
    const ids = new Set<string>();
    const meshes = new Set<string>();
    for (const b of manifest.muscleBundles) {
      if (ids.has(b.bundleId)) issues.push(`дублирующийся bundleId ${b.bundleId}`);
      if (meshes.has(b.mesh)) issues.push(`дублирующийся mesh ${b.mesh}`);
      ids.add(b.bundleId);
      meshes.add(b.mesh);
      if (!['SUPERFICIAL', 'DEEP'].includes(b.layer)) issues.push(`bundle ${b.bundleId}: слой ${b.layer}`);
    }
  }
  const mappingKeys = Object.keys(manifest.mediapipeMapping ?? {});
  if (mappingKeys.length < 33) issues.push(`mediapipeMapping: ${mappingKeys.length} < 33`);
  return { valid: issues.length === 0, issues };
}

/** Импорт пользовательского .glb из памяти устройства с проверкой контракта. */
export function importUserGlb(
  input: Uint8Array | ArrayBuffer,
  manifest: RigManifest = RIG_MANIFEST,
): GlbValidationResult & { importable: boolean } {
  const res = validateAnatomyGlb(input, manifest);
  return { ...res, importable: res.valid && res.summary?.validContainer === true };
}

/** Извлекает JSON-часть GLB (для отладки/аудита). */
export function readGlbJson(input: Uint8Array | ArrayBuffer): any | null {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < 20) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (readU32View(view, 0) !== GLB_MAGIC) return null;
  const chunkLen = readU32View(view, 12);
  const chunkType = readU32View(view, 16);
  if (chunkType !== CHUNK_JSON || 20 + chunkLen > bytes.byteLength) return null;
  try {
    return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + chunkLen)).replace(/\0+$/g, ''));
  } catch {
    return null;
  }
}

/** Целостность GLB: магический заголовок и длина. */
export function isGlbBytes(input: Uint8Array | ArrayBuffer): boolean {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < 12) return false;
  return readU32(bytes, 0) === GLB_MAGIC && readU32(bytes, 4) === 2;
}
