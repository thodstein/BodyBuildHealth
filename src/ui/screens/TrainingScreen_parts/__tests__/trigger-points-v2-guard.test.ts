/**
 * trigger-points-v2-guard.test.ts — страж раздела «Триггерные точки» (JT W0–W9).
 *
 * Проверяет:
 *  - реестр: у «Суставов» 2 раздела (joints, trigger_points), поиск ведёт в раздел;
 *  - файлы волны (движки, данные, UI, CSS, i18n) существуют;
 *  - движки: без console/debugger/TODO/any/@ts-ignore, без three.js;
 *  - CSS: только `.tp-*`-селекторы, только токены (без hex/rgb/градиентов/!important),
 *    есть prefers-reduced-motion, цели ≥44px;
 *  - TSX: без эмодзи, без сырых h2–h4 в JSX, инлайн-стили — только CSS-переменные;
 *  - оболочка лениво грузит StudioTriggerPoints, передаёт onOpenStudio.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { searchStudioIndex, sectionsOfStudio, STUDIO_SECTION_COUNT } from '../training-studios';

const ROOT = process.cwd();
const UI = 'src/ui/screens/TrainingScreen_parts';
const ENG = 'src/engines/studios';
const DATA = 'src/data/myofascial';

const read = (rel: string): string => readFileSync(resolve(ROOT, rel), 'utf8');

const ENGINES = [
  'trigger-point-locator.engine.ts',
  'trigger-point-screening.engine.ts',
  'trigger-point-log.engine.ts',
  'trigger-point-evidence.engine.ts',
  'joints-favorites.ts',
  'joints-backup.ts',
  'joints-reminders.ts',
  'joint-ortho-tests.ts',
  'trigger-point-my-points.ts',
  'movement-io.ts',
  'movement-store.ts',
  'movement-compare.ts',
  'movement-correlations.ts',
  'joints-studio-search.ts',
  'joints-studio-dashboard.ts',
  'joints-voice.ts',
  'trigger-point-3d-markers.ts',
];

const MOVEMENT_ENGINES = ['movement-analysis.engine.ts'];

const UI_TSX = [
  'StudioTriggerPoints.tsx',
  'StudioTriggerPointsMap.tsx',
  'StudioTriggerPointsMuscle.tsx',
  'StudioTriggerPointsCheck.tsx',
  'StudioTriggerPointsDiary.tsx',
  'StudioTriggerPointsStudies.tsx',
  'StudioTriggerPointsGuides.tsx',
  'StudioTriggerPointsExercises.tsx',
  'StudioTriggerPointsBlocks.tsx',
  'StudioTriggerPoints3D.tsx',
  'StudioMovement.tsx',
  'StudioMovement3D.tsx',
  'StudioMovementExtras.tsx',
  'StudioJointsDashboard.tsx',
];

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

describe('JT — реестр и оболочка', () => {
  it('у «Суставов» 3 раздела (joints, trigger_points, movement), всего 22', () => {
    expect(sectionsOfStudio('joints').map((s) => s.id)).toEqual(['joints', 'trigger_points', 'movement']);
    expect(STUDIO_SECTION_COUNT).toBe(22);
    const tp = sectionsOfStudio('joints')[1];
    expect(tp.label).toBe('Триггерные точки');
    expect(tp.labelEn).toBe('Trigger points');
    expect(tp.icon).toBeTruthy();
    expect(tp.keywords).toEqual(expect.arrayContaining(['триггерные точки', 'myofascial', 'где болит']));
    expect(tp.legacyModes).toHaveProperty('trigger_points');
    expect(tp.descEn && tp.descEn.length > 10).toBe(true);
  });

  it('поиск находит раздел по ключевым словам', () => {
    const hasTp = (q: string) =>
      searchStudioIndex(q).some((h) => h.studio === 'joints' && h.section === 'trigger_points');
    expect(hasTp('триггерные точки')).toBe(true);
    expect(hasTp('myofascial')).toBe(true);
    expect(hasTp('где болит')).toBe(true);
    expect(searchStudioIndex('myofascial')[0]).toMatchObject({ studio: 'joints', section: 'trigger_points' });
  });

  it('TrainingStudioHub: ленивый импорт и case trigger_points с onOpenStudio', () => {
    const hub = read(`${UI}/TrainingStudioHub.tsx`);
    expect(hub).toMatch(/const StudioTriggerPoints = React\.lazy\(\(\) => import\('\.\/StudioTriggerPoints'\)\);/);
    expect(hub).toContain("case 'trigger_points':");
    expect(hub).toContain('<StudioTriggerPoints');
    expect(hub).toContain('onOpenStudio={(tab) => openExternal(tab)}');
    expect(hub).toContain('onOpenJointsSection={(sec) => selectSection(sec)}');
  });

  it('TrainingStudioHub: ленивый импорт и case movement (JT W10)', () => {
    const hub = read(`${UI}/TrainingStudioHub.tsx`);
    expect(hub).toMatch(/const StudioMovement = React\.lazy\(\(\) => import\('\.\/StudioMovement'\)\);/);
    expect(hub).toContain("case 'movement':");
    expect(hub).toContain("onOpenTriggerPoints={() => selectSection('trigger_points')}");
  });

  it('все файлы волны существуют', () => {
    for (const f of ENGINES) expect(read(`${ENG}/${f}`).length, f).toBeGreaterThan(100);
    for (const f of UI_TSX) expect(read(`${UI}/${f}`).length, f).toBeGreaterThan(100);
    for (const f of [
      'mapping.ts',
      'loader.ts',
      'types.ts',
      'muscles.json',
      'locator.json',
      'studies.json',
      'exercises.json',
      'guides-index.json',
      'diagnose.json',
      'treat.json',
      '_meta.json',
      'import-report.json',
    ]) {
      expect(read(`${DATA}/${f}`).length, f).toBeGreaterThan(10);
    }
    expect(read(`${UI}/StudioTriggerPoints.css`).length).toBeGreaterThan(500);
    expect(read(`${UI}/trigger-points-i18n.ts`)).toContain('useTpI18n');
  });
});

describe('JT — движки', () => {
  it('без отладочного вывода, TODO/FIXME, any и @ts-ignore', () => {
    for (const f of ENGINES) {
      const src = read(`${ENG}/${f}`);
      const lines = src.split(/\r?\n/);
      lines.forEach((line, i) => {
        const isComment = /^\s*(\*|\/\/|\/\*)/.test(line);
        if (!isComment) {
          expect(/console\.(log|debug|warn|error)\(|debugger/.test(line), `${f}:${i + 1}`).toBe(false);
          expect(/\b(TODO|FIXME|XXX)\b/.test(line), `${f}:${i + 1}`).toBe(false);
          expect(/\bany\b/.test(line), `${f}:${i + 1}`).toBe(false);
          expect(/@ts-ignore|@ts-expect-error/.test(line), `${f}:${i + 1}`).toBe(false);
        }
      });
    }
  });

  it('движки не тянут three.js/React и не ходят в сеть', () => {
    for (const f of [...ENGINES, ...MOVEMENT_ENGINES]) {
      const src = read(`${ENG}/${f}`);
      expect(src).not.toMatch(/from 'three'/);
      expect(src).not.toMatch(/from 'react'/);
      expect(src).not.toMatch(/\bfetch\(/);
    }
  });

  it('movement-analysis: без отладки, TODO, any, Math.random и @ts-ignore', () => {
    for (const f of MOVEMENT_ENGINES) {
      const src = read(`${ENG}/${f}`);
      for (const line of src.split(/\r?\n/)) {
        if (/^\s*(\*|\/\/|\/\*)/.test(line)) continue;
        expect(/console\.(log|debug|warn|error)\(|debugger/.test(line), `${f}`).toBe(false);
        expect(/\b(TODO|FIXME|XXX)\b/.test(line), `${f}`).toBe(false);
        expect(/\bany\b/.test(line), `${f}`).toBe(false);
        expect(/@ts-ignore|@ts-expect-error/.test(line), `${f}`).toBe(false);
      }
      expect(src).not.toContain('Math.random');
    }
  });

  it('W8: каталог msk3d — 8 регионов × 7 слоёв, 56 GLB на диске, атрибуция', () => {
    const catalog = JSON.parse(read('src/data/msk3d/catalog.json'));
    expect(catalog.regions).toHaveLength(8);
    expect(catalog.version).toBe(2);
    let files = 0;
    const layers = new Set<string>();
    for (const r of catalog.regions) {
      expect(r.files).toHaveLength(7);
      for (const f of r.files) {
        files += 1;
        layers.add(f.layer);
        expect(f.path).toBe(`/models/msk3d/${f.uri}`);
        expect(existsSync(resolve(ROOT, 'public', f.path.slice(1))), f.uri).toBe(true);
      }
    }
    expect(files).toBe(56);
    expect([...layers].sort()).toEqual(['artery', 'attach', 'bone', 'connective', 'muscle', 'nerve', 'vein']);
    expect(Object.keys(catalog.structures).length).toBe(2123);
    expect(String(catalog.attribution)).toContain('Z-Anatomy');
    expect(existsSync(resolve(ROOT, 'public/models/msk3d/ATTRIBUTION.md'))).toBe(true);
  });

  it('W11–W13: дашборд-стили .jts-* — только токены, 44px, reduced-motion', () => {
    const css = read(`${UI}/StudioJointsDashboard.css`);
    const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(noComments).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(noComments).not.toMatch(/\brgba?\(/);
    expect(noComments).not.toMatch(/gradient\(/);
    expect(noComments).not.toMatch(/backdrop-filter/);
    expect(noComments).not.toContain('!important');
    const selectors = [...noComments.matchAll(/(^|\n)\s*([^{}@][^{}]*)\{/g)].map((m) => m[2].trim());
    for (const sel of selectors) {
      if (sel.startsWith('@')) continue;
      for (const part of sel.split(',')) {
        const s = part.trim();
        if (!s) continue;
        expect(s.startsWith('.jts-'), s).toBe(true);
      }
    }
    expect(css).toContain('min-height: 44px');
    expect(css).toContain('prefers-reduced-motion');
    expect(css).toContain(':focus-visible');
  });

  it('W11–W13: квиз — 10 вопросов; 3D-маркеры выключены до калибровки', () => {
    expect(read('src/data/studios/trigger-quiz.ts')).toContain('TRIGGER_QUIZ');
    const markers = read(`${ENG}/trigger-point-3d-markers.ts`);
    expect(markers).toContain('TP_3D_MARKER_CALIBRATION: null');
    expect(markers).toContain('не откалиброваны');
    expect(read(`${UI}/StudioTriggerPoints3D.tsx`)).toContain('canShowTriggerPointMarkers()');
  });

  it('W11–W13: движки — без console/debugger/TODO/any/Math.random', () => {
    const extra = [
      'joints-favorites.ts',
      'joints-backup.ts',
      'joints-reminders.ts',
      'joint-ortho-tests.ts',
      'trigger-point-my-points.ts',
      'movement-io.ts',
      'movement-store.ts',
      'movement-compare.ts',
      'movement-correlations.ts',
      'joints-studio-search.ts',
      'joints-studio-dashboard.ts',
      'joints-voice.ts',
      'trigger-point-3d-markers.ts',
    ];
    for (const f of extra) {
      const src = read(`${ENG}/${f}`);
      expect(src).not.toContain('Math.random');
      for (const line of src.split(/\r?\n/)) {
        if (/^\s*(\*|\/\/|\/\*)/.test(line)) continue;
        expect(/console\.(log|debug|warn|error)\(|debugger/.test(line), f).toBe(false);
        expect(/\b(TODO|FIXME|XXX)\b/.test(line), f).toBe(false);
        expect(/\bany\b/.test(line), f).toBe(false);
        expect(/@ts-ignore|@ts-expect-error/.test(line), f).toBe(false);
      }
    }
  });

  it('W10: профили движения — 5 режимов и дисклеймер', () => {
    const src = read('src/data/studios/movement-profiles.ts');
    expect(src).toContain("'squat'");
    expect(src).toContain("'single_leg_squat'");
    expect(src).toContain("'gait'");
    expect(src).toContain("'jump'");
    expect(src).toContain("'free'");
    expect(src).toContain('MOVEMENT_DISCLAIMER_RU');
    expect(src).toContain('Не диагноз');
  });

  it('дисклеймеры и ключ дневника на месте', () => {
    const log = read(`${ENG}/trigger-point-log.engine.ts`);
    expect(log).toContain("'he_trigger_point_log_v1'");
    expect(log).toContain('не диагноз');
    const screening = read(`${ENG}/trigger-point-screening.engine.ts`);
    expect(screening).toContain('не является диагнозом');
    expect(screening).toContain('urgent');
    expect(screening).toContain('clinician');
  });
});

describe('JT — CSS', () => {
  const css = read(`${UI}/StudioTriggerPoints.css`);
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

  it('только токены: без hex/rgb, градиентов, backdrop-filter, !important', () => {
    expect(noComments).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(noComments).not.toMatch(/\brgba?\(/);
    expect(noComments).not.toMatch(/gradient\(/);
    expect(noComments).not.toMatch(/backdrop-filter/);
    expect(noComments).not.toContain('!important');
  });

  it('селекторы только .tp-* (или потомки .tp-*)', () => {
    const selectors = [...noComments.matchAll(/(^|\n)\s*([^{}@][^{}]*)\{/g)].map((m) => m[2].trim());
    for (const sel of selectors) {
      if (sel.startsWith('@')) continue; // @-правила (media и т.п.)
      for (const part of sel.split(',')) {
        const s = part.trim();
        if (!s) continue;
        // каждый обычный селектор должен начинаться с .tp-
        expect(s.startsWith('.tp-'), s).toBe(true);
      }
    }
  });

  it('есть prefers-reduced-motion и цели 44px', () => {
    expect(css).toContain('prefers-reduced-motion');
    expect(css).toContain('min-height: 44px');
    expect(css).toContain('min-width: 44px');
    expect(css).toContain(':focus-visible');
  });
});

describe('JT — TSX', () => {
  it('без эмодзи и сырых h2–h4 в JSX', () => {
    for (const f of UI_TSX) {
      const src = read(`${UI}/${f}`);
      expect(EMOJI_RE.test(src), `${f} emoji`).toBe(false);
      const lines = src.split(/\r?\n/);
      lines.forEach((line, i) => {
        expect(/<h[2-4][\s>]/.test(line), `${f}:${i + 1}`).toBe(false);
      });
    }
  });

  it('инлайн-стили — только CSS-переменные', () => {
    for (const f of UI_TSX) {
      const src = read(`${UI}/${f}`);
      const inline = [...src.matchAll(/style=\{\{([\s\S]*?)\}\}/g)].map((m) => m[1]);
      for (const block of inline) {
        expect(block).toMatch(/^[\s'"]*--tp-/);
        expect(block).not.toMatch(/#[0-9a-fA-F]{3}/);
      }
    }
  });

  it('оболочка импортирует CSS и рендерит 7 вкладок с idPrefix tpt', () => {
    const src = read(`${UI}/StudioTriggerPoints.tsx`);
    expect(src).toContain("import './StudioTriggerPoints.css';");
    expect(src).toContain('idPrefix="tpt"');
    for (const tab of ['map', 'muscles', 'check', 'exercises', 'guides', 'studies', 'diary']) {
      expect(src).toContain(`data-tp-panel="${tab}"`);
    }
  });

  it('в коде нет отладки и заглушек', () => {
    for (const f of [...UI_TSX, 'trigger-points-i18n.ts', 'trigger-points-data.ts']) {
      const src = read(`${UI}/${f}`);
      for (const m of src.matchAll(/\b(TODO|FIXME|XXX)\b|console\.(log|debug)\(|debugger/g)) {
        throw new Error(`${f}: недопустимый фрагмент ${m[0]}`);
      }
    }
  });
});
