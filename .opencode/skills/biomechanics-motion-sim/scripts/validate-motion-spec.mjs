#!/usr/bin/env node
/**
 * Валидатор MovementSimSpec (полное тело) для навыка biomechanics-motion-sim.
 * Использование: node .opencode/skills/biomechanics-motion-sim/scripts/validate-motion-spec.mjs <spec.json>
 *
 * Без зависимостей. Читает:
 *  - известные JointKey из src/engines/biomechanics/types.ts;
 *  - пул мышц из src/engines/biomechanics/muscles.ts;
 *  - полный каталог суставов/мышц из references/full-body-{joints,muscles}.json.
 * Проверяет схему, фазы, DOF, суставы/пучки, полное покрытие тела и инвариант «мышца только тянет».
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '../../../..');
const skillRoot = resolve(__dirname, '..');
const specPath = process.argv[2] ? resolve(process.cwd(), process.argv[2]) : '';
const errors = [];
const warnings = [];

function fail(msg) {
  errors.push(msg);
}

function isFiniteNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
}

let FB_JOINTS = new Map();
let FB_MUSCLES = new Map();
let FB_REGIONS = [];
try {
  const fj = readJson(join(skillRoot, 'references', 'full-body-joints.json'));
  const fm = readJson(join(skillRoot, 'references', 'full-body-muscles.json'));
  FB_JOINTS = new Map((fj.joints || []).map((j) => [j.id, j]));
  FB_MUSCLES = new Map((fm.muscles || []).map((m) => [m.bundleId, m]));
  FB_REGIONS = Array.isArray(fj.regions) ? fj.regions : [];
} catch (e) {
  console.error(`[validate-motion-spec] FAIL: каталоги полного тела не прочитаны: ${e.message}`);
  process.exit(1);
}

function knownEngineJoints() {
  try {
    const s = readFileSync(join(repoRoot, 'src/engines/biomechanics/types.ts'), 'utf8');
    // JointKey расширен до 35 суставов полного тела; физическое ядро legacy-симулятора — 7 основных DOF.
    const m = s.match(/export const LEGACY_JOINT_KEYS\s*=\s*\[([^\]]+)\]/);
    if (m) {
      const ids = [...m[1].matchAll(/'([A-Z0-9_]+)'/g)].map((x) => x[1]);
      if (ids.length) return new Set(ids);
    }
  } catch {
    // fallback ниже
  }
  return new Set(['ANKLE', 'KNEE', 'HIP', 'LUMBAR_L4_L5', 'SHOULDER', 'ELBOW', 'WRIST']);
}

function knownEngineMuscles() {
  const out = new Set();
  try {
    const s = readFileSync(join(repoRoot, 'src/engines/biomechanics/muscles.ts'), 'utf8');
    for (const m of s.matchAll(/def\(\s*'([a-z0-9_]+)'/g)) out.add(m[1]);
  } catch {
    // пул может быть недоступен в изолированной копии — проверим только структуру
  }
  return out;
}

if (!specPath) {
  console.error('Usage: node validate-motion-spec.mjs <path-to-spec.json>');
  process.exit(2);
}
if (!existsSync(specPath)) {
  console.error(`[validate-motion-spec] FAIL: файл не найден: ${specPath}`);
  process.exit(1);
}

let spec;
try {
  spec = JSON.parse(readFileSync(specPath, 'utf8').replace(/^\uFEFF/, ''));
} catch (e) {
  console.error(`[validate-motion-spec] FAIL: JSON не разобран: ${e.message}`);
  process.exit(1);
}

const ENGINE_JOINTS = knownEngineJoints();
const ENGINE_MUSCLES = knownEngineMuscles();
const REGION_SET = new Set(FB_REGIONS);
const ROLES = new Set(['agonist', 'antagonist', 'synergist', 'stabilizer']);
const SIDES = new Set(['LEFT', 'RIGHT', 'BILATERAL', 'MIDLINE']);
const DISCIPLINES = new Set(['GENERAL', 'BODYBUILDING', 'POWERLIFTING', 'WEIGHTLIFTING']);
const PLANES = new Set(['SAGITTAL', 'FRONTAL', 'DIAGONAL', 'TRANSVERSE', '3D_APPROX', 'MULTI']);

if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
  console.error('[validate-motion-spec] FAIL: корень спецификации должен быть объектом');
  process.exit(1);
}

if (spec.schemaVersion !== 1) fail('schemaVersion должен быть 1');
for (const key of ['id', 'slug', 'titleRu', 'sourceText', 'discipline', 'plane']) {
  if (typeof spec[key] !== 'string' || !spec[key].trim()) fail(`${key}: обязательная непустая строка`);
}
if (spec.slug && !/^[a-z0-9][a-z0-9_-]*$/i.test(spec.slug)) fail('slug: только [a-zA-Z0-9_-]');
if (typeof spec.discipline === 'string' && spec.discipline.trim() && !DISCIPLINES.has(spec.discipline))
  fail(`discipline: допустимо ${[...DISCIPLINES].join(' | ')}`);
if (typeof spec.plane === 'string' && spec.plane.trim() && !PLANES.has(spec.plane))
  fail(`plane: допустимо ${[...PLANES].join(' | ')}`);
if (spec.primaryPlane !== undefined && !PLANES.has(spec.primaryPlane))
  fail(`primaryPlane: допустимо ${[...PLANES].join(' | ')}`);
if (!isFiniteNum(spec.durationSec) || spec.durationSec <= 0 || spec.durationSec > 20)
  fail('durationSec: число (0, 20] c');
if (spec.pullOnly !== true) fail('pullOnly должен быть true (мышцы только тянут)');

if (spec.modelScope !== undefined && !['FULL_BODY', 'REGIONAL', 'JOINT'].includes(spec.modelScope))
  fail('modelScope: FULL_BODY | REGIONAL | JOINT');

// bodyCoverage / FULL_BODY completeness
if (spec.bodyCoverage !== undefined) {
  if (!Array.isArray(spec.bodyCoverage) || spec.bodyCoverage.length === 0) {
    fail('bodyCoverage: непустой массив регионов тела');
  } else {
    if (new Set(spec.bodyCoverage).size !== spec.bodyCoverage.length) fail('bodyCoverage: дубликаты регионов');
    for (const r of spec.bodyCoverage) {
      if (!REGION_SET.has(r)) fail(`bodyCoverage: неизвестный регион ${r} (допустимо: ${FB_REGIONS.join(', ')})`);
    }
  }
}
if (spec.modelScope === 'FULL_BODY') {
  if (!Array.isArray(spec.bodyCoverage)) {
    fail('modelScope=FULL_BODY требует bodyCoverage со всеми регионами тела');
  } else {
    const missing = FB_REGIONS.filter((r) => !spec.bodyCoverage.includes(r));
    if (missing.length) fail(`modelScope=FULL_BODY: в bodyCoverage не хватает регионов: ${missing.join(', ')}`);
  }
}

// phases
if (!Array.isArray(spec.phases) || spec.phases.length < 2) {
  fail('phases: нужно минимум 2 фазы');
} else {
  let prev = -Infinity;
  spec.phases.forEach((p, i) => {
    if (!p || typeof p !== 'object') return fail(`phases[${i}]: объект`);
    if (typeof p.labelRu !== 'string' || !p.labelRu.trim()) fail(`phases[${i}].labelRu: строка`);
    if (!isFiniteNum(p.phasePct) || p.phasePct < 0 || p.phasePct > 100) fail(`phases[${i}].phasePct: 0..100`);
    else {
      if (p.phasePct <= prev) fail(`phases[${i}].phasePct: должен строго возрастать`);
      prev = p.phasePct;
    }
  });
  if (isFiniteNum(spec.phases[0]?.phasePct) && spec.phases[0].phasePct !== 0)
    fail('phases: первая фаза должна быть 0%');
  if (isFiniteNum(spec.phases[spec.phases.length - 1]?.phasePct) && spec.phases.at(-1).phasePct !== 100)
    fail('phases: последняя фаза должна быть 100%');
}

// timeline
if (!spec.timeline || typeof spec.timeline !== 'object') {
  fail('timeline: обязательный объект');
} else {
  for (const flag of ['playPause', 'scrub', 'jointAngleHud', 'phaseLabels']) {
    if (spec.timeline[flag] !== true) fail(`timeline.${flag} должен быть true`);
  }
  if (isFiniteNum(spec.durationSec) && spec.timeline.durationSec !== spec.durationSec)
    fail('timeline.durationSec должен совпадать с durationSec');
}

// kineticChain / contacts (опционально, но проверяем форму)
if (spec.kineticChain !== undefined) {
  if (!Array.isArray(spec.kineticChain) || spec.kineticChain.some((x) => typeof x !== 'string' || !x.trim()))
    fail('kineticChain: массив непустых строк');
}
if (spec.contacts !== undefined) {
  if (!Array.isArray(spec.contacts)) fail('contacts: массив');
  else
    spec.contacts.forEach((c, i) => {
      if (!c || typeof c !== 'object') return fail(`contacts[${i}]: объект`);
      if (typeof c.segment !== 'string' || !c.segment.trim()) fail(`contacts[${i}].segment: строка`);
      if (typeof c.type !== 'string' || !c.type.trim()) fail(`contacts[${i}].type: строка`);
      if (c.side !== undefined && !SIDES.has(c.side)) fail(`contacts[${i}].side: LEFT|RIGHT|BILATERAL|MIDLINE`);
    });
}

// engineExtensions
const ext = spec.engineExtensions && typeof spec.engineExtensions === 'object' ? spec.engineExtensions : {};
const extJoints = Array.isArray(ext.joints) ? ext.joints : [];
const extDofs = Array.isArray(ext.dofs) ? ext.dofs : [];
const extMuscles = Array.isArray(ext.muscleBundles) ? ext.muscleBundles : [];
for (const [name, arr] of [
  ['engineExtensions.joints', extJoints],
  ['engineExtensions.dofs', extDofs],
  ['engineExtensions.muscleBundles', extMuscles],
]) {
  if (new Set(arr).size !== arr.length) fail(`${name}: дубликаты`);
  for (const x of arr) if (typeof x !== 'string' || !x.trim()) fail(`${name}: только непустые строки`);
}
const extJointSet = new Set(extJoints);
const extDofSet = new Set(extDofs);
const extMuscleSet = new Set(extMuscles);

// joints
const declaredJoints = new Set();
const declaredKeys = new Set();
const coveredRegions = new Set();
const usedExtensionJoints = new Set();
const usedExtensionDofs = new Set();
let supportedCount = 0;
if (!Array.isArray(spec.joints) || spec.joints.length < 1) {
  fail('joints: нужен хотя бы один сустав');
} else {
  spec.joints.forEach((j, i) => {
    if (!j || typeof j !== 'object') return fail(`joints[${i}]: объект`);
    if (typeof j.joint !== 'string' || !j.joint.trim()) return fail(`joints[${i}].joint: строка`);
    const name = j.joint;
    const meta = FB_JOINTS.get(name);
    const engineHas = ENGINE_JOINTS.has(name);
    if (!meta && !engineHas)
      fail(`joints[${i}] ${name}: нет в full-body-joints.json и в текущем JointKey (${[...ENGINE_JOINTS].join(', ')})`);
    if (!meta && engineHas) warnings.push(`сустав ${name}: есть в JointKey, но отсутствует в full-body-joints.json`);
    if (meta?.region) coveredRegions.add(meta.region);

    let dof = typeof j.dof === 'string' && j.dof.trim() ? j.dof.trim() : '';
    if (!dof && meta) {
      if (meta.dof?.length === 1) dof = meta.dof[0].id;
      else if (meta.engine?.supported && meta.engine?.primaryDof) dof = meta.engine.primaryDof;
    }
    if (!dof && engineHas) dof = 'primary';
    if (!dof) {
      fail(
        `joints[${i}] ${name}: укажи dof (у сустава несколько DOF: ${(meta?.dof || []).map((d) => d.id).join(', ')})`,
      );
      return;
    }
    if (meta && !meta.dof?.some((d) => d.id === dof))
      fail(
        `joints[${i}] ${name}.dof=${dof}: нет в каталоге (${(meta.dof || []).map((d) => d.id).join(', ') || 'нет данных'})`,
      );

    let curveSide = '';
    if (j.side !== undefined) {
      if (j.side !== 'LEFT' && j.side !== 'RIGHT') fail(`joints[${i}] ${name}.side: допустимо LEFT | RIGHT`);
      else if (meta && meta.side !== 'bilateral')
        fail(`joints[${i}] ${name}.side: только для парных (bilateral) суставов`);
      else curveSide = j.side;
    }

    const key = `${name}.${dof}${curveSide ? `.${curveSide}` : ''}`;
    if (declaredKeys.has(key)) fail(`joints: дубликат ${key}`);
    declaredJoints.add(name);
    declaredKeys.add(key);

    const enginePrimary = Boolean(meta?.engine?.supported && meta.engine.primaryDof === dof) || (!meta && engineHas);
    if (enginePrimary && j.requiresEngineExtension === true)
      fail(`joints[${i}] ${key}: это основной поддерживаемый DOF — requiresEngineExtension должен быть false`);
    if (!enginePrimary) {
      if (j.requiresEngineExtension !== true) fail(`joints[${i}] ${key}: требует requiresEngineExtension: true`);
      if (!engineHas) {
        if (!extJointSet.has(name))
          fail(`joints[${i}] ${key}: сустав не в JointKey и не объявлен в engineExtensions.joints`);
        usedExtensionJoints.add(name);
      } else {
        // engineExtensions.dofs адресует DOF без стороны: `JOINT.dof`.
        const dofKey = `${name}.${dof}`;
        if (!extDofSet.has(dofKey)) fail(`joints[${i}] ${key}: не-основной DOF не объявлен в engineExtensions.dofs`);
        usedExtensionDofs.add(dofKey);
      }
    } else {
      supportedCount++;
    }

    if (j.minDeg !== undefined && !isFiniteNum(j.minDeg)) fail(`joints[${i}].minDeg: число`);
    if (j.maxDeg !== undefined && !isFiniteNum(j.maxDeg)) fail(`joints[${i}].maxDeg: число`);
    if (isFiniteNum(j.minDeg) && isFiniteNum(j.maxDeg) && j.minDeg >= j.maxDeg)
      fail(`joints[${i}] ${name}: minDeg должен быть < maxDeg`);

    const checkRange = (label, deg) => {
      if (!isFiniteNum(deg)) return fail(`joints[${i}] ${name}.${label}: конечное число`);
      if (Math.abs(deg) > 360) fail(`joints[${i}] ${name}.${label}: |deg| > 360`);
      if (isFiniteNum(j.minDeg) && deg < j.minDeg - 1e-6)
        fail(`joints[${i}] ${name}.${label}=${deg} ниже minDeg=${j.minDeg}`);
      if (isFiniteNum(j.maxDeg) && deg > j.maxDeg + 1e-6)
        fail(`joints[${i}] ${name}.${label}=${deg} выше maxDeg=${j.maxDeg}`);
    };

    const c = j.curve;
    if (!c || typeof c !== 'object') return fail(`joints[${i}] ${name}: нет curve`);
    if (Array.isArray(c.keys)) {
      if (c.keys.length < 2) fail(`joints[${i}] ${name}: curve.keys — минимум 2 точки`);
      let prevP = -Infinity;
      c.keys.forEach((k, ki) => {
        if (!k || typeof k !== 'object') return fail(`joints[${i}].curve.keys[${ki}]: объект`);
        if (!isFiniteNum(k.phasePct) || k.phasePct < 0 || k.phasePct > 100)
          fail(`joints[${i}].curve.keys[${ki}].phasePct: 0..100`);
        else if (k.phasePct <= prevP) fail(`joints[${i}].curve.keys: phasePct должен возрастать`);
        else prevP = k.phasePct;
        checkRange(`curve.keys[${ki}].deg`, k.deg);
      });
    } else {
      checkRange('curve.startDeg', c.startDeg);
      checkRange('curve.bottomDeg', c.bottomDeg);
      checkRange('curve.endDeg', c.endDeg);
    }
  });
}

// FULL_BODY: каждый регион из bodyCoverage должен быть реально представлен хотя бы одним суставом
if (spec.modelScope === 'FULL_BODY' && Array.isArray(spec.bodyCoverage)) {
  const missingCoverage = spec.bodyCoverage.filter((r) => REGION_SET.has(r) && !coveredRegions.has(r));
  if (missingCoverage.length)
    fail(`modelScope=FULL_BODY: регионы без объявленного сустава в joints[]: ${missingCoverage.join(', ')}`);
}

// muscles
if (!Array.isArray(spec.muscles) || spec.muscles.length < 1) {
  fail('muscles: нужна хотя бы одна мышца');
} else {
  spec.muscles.forEach((m, i) => {
    if (!m || typeof m !== 'object') return fail(`muscles[${i}]: объект`);
    if (typeof m.bundleId !== 'string' || !m.bundleId.trim()) return fail(`muscles[${i}].bundleId: строка`);
    const id = m.bundleId;
    const meta = FB_MUSCLES.get(id);
    const engineHas = ENGINE_MUSCLES.has(id);
    if (!meta && !engineHas)
      fail(`muscles[${i}] ${id}: нет в full-body-muscles.json и в MUSCLE_CATALOG (${ENGINE_MUSCLES.size} пучков)`);
    if (!engineHas && meta) {
      if (extMuscleSet.has(id) && m.requiresEngineExtension !== true)
        fail(`muscles[${i}] ${id}: требует requiresEngineExtension: true`);
      if (!extMuscleSet.has(id))
        fail(`muscles[${i}] ${id}: не входит в движок (MUSCLE_CATALOG) — объяви в engineExtensions.muscleBundles`);
      if (m.requiresEngineExtension !== true) fail(`muscles[${i}] ${id}: требует requiresEngineExtension: true`);
    } else if (!engineHas) {
      fail(`muscles[${i}] ${id}: не объявлена как engineExtensions.muscleBundles`);
    }
    if (meta?.engine === 'proposed' && engineHas === false && m.requiresEngineExtension !== true)
      fail(`muscles[${i}] ${id}: proposed-пучок требует requiresEngineExtension: true`);
    if (!ROLES.has(m.role)) fail(`muscles[${i}] ${id}: role должен быть agonist|antagonist|synergist|stabilizer`);
    if (!Array.isArray(m.joints) || m.joints.length < 1) fail(`muscles[${i}] ${id}: joints — непустой массив`);
    else
      for (const j of m.joints)
        if (!declaredJoints.has(j)) fail(`muscles[${i}] ${id}: сустав ${j} не объявлен в joints/спецификации`);
    if (m.lineOfAction !== 'PULL') fail(`muscles[${i}] ${id}: lineOfAction должен быть PULL`);
    if (m.tensionSign !== 'NONNEGATIVE') fail(`muscles[${i}] ${id}: tensionSign должен быть NONNEGATIVE`);
    for (const k of ['expectedActivation']) {
      if (m[k] !== undefined && (!isFiniteNum(m[k]) || m[k] < 0 || m[k] > 1)) fail(`muscles[${i}] ${id}.${k}: 0..1`);
    }
    for (const k of ['forceN', 'tensionN']) {
      if (m[k] !== undefined && (!isFiniteNum(m[k]) || m[k] < 0))
        fail(`muscles[${i}] ${id}.${k}: неотрицательное число`);
    }
  });
}

// unmentioned engineExtensions warnings
for (const j of extJoints)
  if (!usedExtensionJoints.has(j)) warnings.push(`engineExtensions.joints содержит неиспользуемый ${j}`);
for (const d of extDofs)
  if (!usedExtensionDofs.has(d)) warnings.push(`engineExtensions.dofs содержит неиспользуемый ${d}`);
for (const m of extMuscles)
  if (!spec.muscles?.some((x) => x.bundleId === m))
    warnings.push(`engineExtensions.muscleBundles содержит неиспользуемый ${m}`);

if (!Array.isArray(spec.assumptions) || spec.assumptions.filter((x) => typeof x === 'string' && x.trim()).length < 1)
  fail('assumptions: минимум одно текстовое допущение');
if (spec.limitations !== undefined && !Array.isArray(spec.limitations)) fail('limitations: массив строк');

if (errors.length) {
  console.error(`[validate-motion-spec] FAIL: ${errors.length} ошибок в ${specPath}`);
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}

const extList = [...extJoints, ...extDofs, ...extMuscles];
const scope = spec.modelScope || 'REGIONAL';
const coverage = Array.isArray(spec.bodyCoverage) ? `${spec.bodyCoverage.length}/${FB_REGIONS.length}` : 'не указано';
console.log(
  `[validate-motion-spec] OK: ${spec.slug} — ${scope}, тело ${coverage}, ${spec.phases.length} фаз, ${spec.joints.length} суставов/DOF (поддерживаемых ${supportedCount}), ${spec.muscles.length} мышц, ${spec.durationSec}s, pullOnly=true`,
);
for (const w of warnings) console.log('  NOTE: ' + w);
if (spec.limitations?.length) console.log(`  LIMITATIONS: ${spec.limitations.length} (в спеке)`);
if (extList.length) {
  console.log(
    `  NOTE: расширение движка (engineExtensions, ${extList.length}): ${extList.join(', ')} — сверх 7 legacy JointKey/34 пучков; в движке это кинематико-нормированный слой full-body.ts (35 суставов/107 пучков, не полная физика ОД).`,
  );
}
