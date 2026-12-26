/**
 * build-risk-organs.mjs — собирает компактные GLB-паки для вкладки
 * «Риски → Механизм-ориентированная → 3D модель».
 *
 * Источник: public/models/open-anatomy-{male,female}.glb (open-anatomy-3d,
 * MervinR07, CC BY 4.0; внутри BodyParts3D DBCLS CC BY 4.0 + HRA/HuBMAP
 * CC BY 4.0 + MakeHuman CC0). Из полного набора остаются слои:
 *   skin     — полупрозрачная кожа (силуэт)
 *   skeleton — скелет (28 костей: череп, позвоночник, рёбра, конечности)
 *   muscles  — 41 группа мышц (экорше-«бодибилдер», полупрозрачный рентген)
 *   organs   — все органы, включая мозг (объёмные меши на своих местах)
 * Сосуды/нервы в риск-модель не входят и отсекаются prune.
 *
 * Запуск (нужны пакеты, ставятся без изменения package.json):
 *   npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions
 *   node scripts/build-risk-organs.mjs [srcDir=public/models] [outDir=public/organs]
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import fs from 'node:fs';
import path from 'node:path';

const srcDir = process.argv[2] || path.join(process.cwd(), 'public', 'models');
const outDir = process.argv[3] || path.join(process.cwd(), 'public', 'organs');
fs.mkdirSync(outDir, { recursive: true });

const KEEP_SYSTEMS = new Set(['skin', 'skeleton', 'muscles', 'organs']);

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
});

for (const sex of ['male', 'female']) {
  const src = path.join(srcDir, `open-anatomy-${sex}.glb`);
  if (!fs.existsSync(src)) {
    console.error('missing', src);
    process.exit(1);
  }
  const doc = await io.read(src);
  const root = doc.getRoot();
  const scene = root.listScenes()[0];
  const kept = scene.listChildren().filter((n) => KEEP_SYSTEMS.has(n.getName()));
  if (kept.length !== KEEP_SYSTEMS.size) {
    console.error(
      `unexpected scene roots in ${src}: ${scene
        .listChildren()
        .map((n) => n.getName())
        .join(',')}`,
    );
    process.exit(1);
  }
  for (const child of scene.listChildren()) {
    if (!KEEP_SYSTEMS.has(child.getName())) scene.removeChild(child);
  }
  await doc.transform(
    prune({ keepAttributes: false, keepExtras: false }),
    dedup(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  const out = path.join(outDir, `risk-anatomy-${sex}.glb`);
  await io.write(out, doc);
  const counts = kept.map((n) => `${n.getName()}=${n.listChildren().length}`).join(' ');
  console.log(`${out}: ${counts}, ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
}
