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
import { readFileSync } from 'node:fs';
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
];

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
];

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

describe('JT — реестр и оболочка', () => {
  it('у «Суставов» 2 раздела (joints, trigger_points), всего 21', () => {
    expect(sectionsOfStudio('joints').map((s) => s.id)).toEqual(['joints', 'trigger_points']);
    expect(STUDIO_SECTION_COUNT).toBe(21);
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
    expect(hub).toContain('<StudioTriggerPoints onOpenStudio={(tab) => openExternal(tab)} />');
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
    for (const f of ENGINES) {
      const src = read(`${ENG}/${f}`);
      expect(src).not.toMatch(/from 'three'/);
      expect(src).not.toMatch(/from 'react'/);
      expect(src).not.toMatch(/\bfetch\(/);
    }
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
