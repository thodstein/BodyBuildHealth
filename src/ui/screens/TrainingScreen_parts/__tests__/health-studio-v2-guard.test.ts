/**
 * health-studio-v2-guard.test.ts — страж волны 23 (HS-2 / HS-3) студии «Здоровье».
 *
 * Проверяет:
 *  - реестр: 22 раздела новых студий (после JT `trigger_points` и `movement`), у «Здоровья» 8 разделов,
 *    поиск находит новые разделы по ключевым словам;
 *  - новые движки: без отладочного вывода, TODO/FIXME, `any`;
 *  - новые CSS: только токены (без сырых hex/rgb, градиентов, backdrop-filter, !important),
 *    каждый селектор scoped под класс `.health-*` / `.supp-cov`, есть prefers-reduced-motion;
 *  - новые TSX: без эмодзи, без сырых h2–h4 в JSX, инлайн-стиль — только CSS-переменная;
 *  - интеграция: оболочка лениво грузит 3 новые секции, «Устройства» монтируют карточку корреляций,
 *    каждая секция импортирует свой CSS и имеет default-экспорт.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { searchStudioIndex, sectionsOfStudio, STUDIO_SECTION_COUNT } from '../training-studios';

const ROOT = process.cwd();
const ENG = 'src/engines/studios';
const UI = 'src/ui/screens/TrainingScreen_parts';

const NEW_ENGINES = [
  'health-timeline.engine.ts',
  'health-episodes.ts',
  'health-visit-report.ts',
  'visit-questions.ts',
  'health-documents.ts',
  'health-devices.engine.ts',
  'health-baselines.engine.ts',
  'health-correlations.engine.ts',
  'pain-correlation.engine.ts',
  'health-neuro.engine.ts',
  'supp-stack-view.ts',
  'supp-interactions.engine.ts',
  'labs-compare.engine.ts',
  'health-explain.engine.ts',
  'labs-report.engine.ts',
  'health-digest.engine.ts',
  'health-streaks.ts',
  'prevention-screening.ts',
  'health-reminders.ts',
  'health-risk-whatif.ts',
  'health-assistant.engine.ts',
  'health-document-files.ts',
  'pain-zone-3d-anchors.ts',
];

const NEW_TSX = [
  'StudioHealthDynamicsSection.tsx',
  'StudioHealthVisitSection.tsx',
  'StudioHealthDevicesSection.tsx',
  'StudioHealthCorrelationsCard.tsx',
  'StudioHealthPain3D.tsx',
  'BodyMapPrintSheet.tsx',
  'StudioHealthBodyExtras.tsx',
  'StudioHealthSuppsFinder.tsx',
  'SuppCoverageMatrix.tsx',
  'HealthExplainSheet.tsx',
  'StudioHealthPulseExtras.tsx',
  'StudioHealthPreventionExtras.tsx',
  'StudioHealthAssistantWorksheet.tsx',
];

const NEW_CSS = [
  'StudioHealthDynamics.css',
  'StudioHealthVisit.css',
  'StudioHealthDevices.css',
  'StudioHealthCorrelations.css',
  'StudioHealthBodyExtras.css',
  'StudioHealthSuppsExtras.css',
  'StudioHealthLabsExtras.css',
  'StudioHealthPulseExtras.css',
  'StudioHealthPreventionExtras.css',
  'StudioHealthAssistant.css',
];

/** Новые секции и их обязательные связи: [tsx, css-файл, default-экспорт]. */
const SECTION_LINKS: Array<[string, string, string]> = [
  ['StudioHealthDynamicsSection.tsx', 'StudioHealthDynamics.css', 'StudioHealthDynamicsSection'],
  ['StudioHealthVisitSection.tsx', 'StudioHealthVisit.css', 'StudioHealthVisitSection'],
  ['StudioHealthDevicesSection.tsx', 'StudioHealthDevices.css', 'StudioHealthDevicesSection'],
];

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function read(rel: string): string {
  return readFileSync(resolve(ROOT, rel), 'utf8');
}

function stripCssComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
}

function linesOf(src: string): string[] {
  return src.split(/\r?\n/);
}

/** Заменяет шаблонные строки (HTML печати/письма) пробелами, сохраняя номера строк. */
function stripTemplateLiterals(src: string): string {
  return src.replace(/`(?:\\[\s\S]|[^`\\])*`/g, (m) => m.replace(/[^\n]/g, ' '));
}

describe('волна 23 — реестр студии «Здоровье» (8 разделов, 22 всего)', () => {
  it('22 раздела и 8 разделов «Здоровья» в каноническом порядке', () => {
    expect(STUDIO_SECTION_COUNT).toBe(22);
    expect(sectionsOfStudio('health').map((s) => s.id)).toEqual([
      'pulse',
      'labs',
      'body',
      'supps',
      'prevention',
      'dynamics',
      'visit',
      'devices',
    ]);
    const labels = Object.fromEntries(sectionsOfStudio('health').map((s) => [s.id, s.label]));
    expect(labels.dynamics).toBe('Динамика');
    expect(labels.visit).toBe('Визит и документы');
    expect(labels.devices).toBe('Устройства');
  });

  it('поиск по студии находит новые разделы по ключевым словам', () => {
    expect(searchStudioIndex('таймлайн')[0]).toMatchObject({ studio: 'health', section: 'dynamics' });
    expect(searchStudioIndex('врач')[0]).toMatchObject({ studio: 'health', section: 'visit' });
    expect(searchStudioIndex('корреляции')[0]).toMatchObject({ studio: 'health', section: 'devices' });
    expect(searchStudioIndex('wearable')[0]).toMatchObject({ studio: 'health', section: 'devices' });
  });

  it('все новые файлы волны 23 существуют', () => {
    for (const f of NEW_ENGINES) expect(existsSync(resolve(ROOT, ENG, f)), `${ENG}/${f}`).toBe(true);
    for (const f of NEW_TSX) expect(existsSync(resolve(ROOT, UI, f)), `${UI}/${f}`).toBe(true);
    for (const f of NEW_CSS) expect(existsSync(resolve(ROOT, UI, f)), `${UI}/${f}`).toBe(true);
  });
});

describe('волна 23 — новые движки чистые', () => {
  for (const f of NEW_ENGINES) {
    it(`${f}: без console/debugger/TODO/any`, () => {
      const src = stripCssComments(read(`${ENG}/${f}`));
      const lines = linesOf(src);
      const bad: string[] = [];
      lines.forEach((line, i) => {
        if (/console\.(log|debug|warn|error)\(|debugger/.test(line)) bad.push(`${i + 1}: ${line.trim().slice(0, 100)}`);
        if (/\b(TODO|FIXME|XXX)\b/.test(line)) bad.push(`${i + 1}: ${line.trim().slice(0, 100)}`);
        if (/:\s*any\b|\bas\s+any\b/.test(line)) bad.push(`${i + 1}: ${line.trim().slice(0, 100)}`);
      });
      expect(bad).toEqual([]);
    });
  }
});

describe('волна 23 — новые CSS только на токенах v2 и scoped', () => {
  for (const f of NEW_CSS) {
    it(`${f}: без градиентов/glass/!important/сырых цветов, селекторы под .health-*`, () => {
      const src = stripCssComments(read(`${UI}/${f}`));
      const violations: string[] = [];
      const bad: Array<[string, RegExp]> = [
        ['gradient', /gradient\(/i],
        ['backdrop', /backdrop-filter/i],
        ['important', /!important/],
        ['raw-hex', /#[0-9a-fA-F]{3,8}\b/],
        ['rgb-literal', /\brgba?\(\s*\d/],
      ];
      linesOf(src).forEach((line, i) => {
        for (const [kind, re] of bad) {
          if (re.test(line)) violations.push(`${kind} @${i + 1}: ${line.trim().slice(0, 90)}`);
        }
      });
      expect(violations).toEqual([]);
      expect(src).toMatch(/\.(health-|supp-cov)/);
      expect(src).toMatch(/prefers-reduced-motion/);
      // Каждый селектор (вне @-правил и ключевых кадров) ограничен классом .health-* / .supp-cov.
      const unscoped: string[] = [];
      const re = /([^{}]+)\{/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        const sel = m[1].trim().replace(/\s+/g, ' ');
        if (!sel || sel.startsWith('@')) continue;
        if (/^(from|to|\d+%)$/.test(sel)) continue;
        if (!/\.(health-|supp-cov)/.test(sel)) unscoped.push(sel.slice(0, 90));
      }
      expect(unscoped).toEqual([]);
    });
  }
});

describe('волна 23 — новые TSX без эмодзи и inline-стилей', () => {
  for (const f of NEW_TSX) {
    it(`${f}: без эмодзи, без сырых h2–h4 в JSX, style только CSS-переменная`, () => {
      const src = read(`${UI}/${f}`);
      const violations: string[] = [];
      // Сырые h2–h4 ищем только в JSX: шаблонные строки (печатный HTML) исключены.
      const jsxLines = linesOf(stripTemplateLiterals(src));
      linesOf(src).forEach((line, i) => {
        if (EMOJI_RE.test(line)) violations.push(`emoji @${i + 1}: ${line.trim().slice(0, 80)}`);
        if (/<(h[234])[\s>]/.test(jsxLines[i] || '')) {
          violations.push(`heading @${i + 1}: ${line.trim().slice(0, 80)}`);
        }
        if (/console\.(log|debug)\(|debugger/.test(line)) violations.push(`debug @${i + 1}`);
        if (/\b(TODO|FIXME|XXX)\b/.test(line)) violations.push(`todo @${i + 1}`);
        const styleAt = line.indexOf('style={{');
        if (styleAt >= 0) {
          const rest = line.slice(styleAt);
          // Разрешены только динамические CSS-переменные вида style={{ '--x': value } as React.CSSProperties}
          if (!/'--/.test(rest.slice(0, 40))) violations.push(`inline-style @${i + 1}: ${line.trim().slice(0, 90)}`);
        }
      });
      expect(violations).toEqual([]);
    });
  }
});

describe('волна 23 — интеграция в оболочку', () => {
  it('TrainingStudioHub лениво грузит 3 новые секции и рендерит их по case', () => {
    const hub = read(`${UI}/TrainingStudioHub.tsx`);
    for (const name of ['StudioHealthDynamicsSection', 'StudioHealthVisitSection', 'StudioHealthDevicesSection']) {
      expect(hub).toContain(`React.lazy(() => import('./${name}'))`);
    }
    for (const id of ['dynamics', 'visit', 'devices']) {
      expect(hub).toContain(`case '${id}':`);
    }
  });

  it('секции импортируют свой CSS и экспортируют именованный + default компонент', () => {
    for (const [tsx, css, name] of SECTION_LINKS) {
      const src = read(`${UI}/${tsx}`);
      expect(src, tsx).toContain(`import './${css}';`);
      expect(src, tsx).toContain(`export const ${name}`);
      expect(src, tsx).toContain(`export default ${name}`);
    }
  });

  it('«Устройства» монтируют карточку корреляций W2', () => {
    const src = read(`${UI}/StudioHealthDevicesSection.tsx`);
    expect(src).toContain("import { StudioHealthCorrelationsCard } from './StudioHealthCorrelationsCard';");
    expect(src).toContain('<StudioHealthCorrelationsCard />');
    expect(read(`${UI}/StudioHealthCorrelationsCard.tsx`)).toContain('export const StudioHealthCorrelationsCard');
  });

  it('карта тела: 3D-боль подключается лениво (отдельный chunk, не статический импорт)', () => {
    const src = read(`${UI}/StudioHealthPain3D.tsx`);
    expect(src).toMatch(/React\.lazy\(\(\)\s*=>\s*import\('[^']*PainZone3D'\)/);
    expect(src).not.toMatch(/^import .*PainZone3D/m);
  });

  it('B2: 3D-боль — 93 детальных якоря 95-зонной карты (данные без three.js) + 95-зонные значения', () => {
    const anchors = read(`${ENG}/pain-zone-3d-anchors.ts`);
    expect(anchors).not.toMatch(/from 'three'/);
    expect(anchors.match(/\{ id: '/g) || []).toHaveLength(93);
    const view = read(`${UI}/StudioHealthPain3D.tsx`);
    expect(view).toContain("import { DETAILED_ZONE_ANCHORS } from '../../../engines/studios/pain-zone-3d-anchors';");
    expect(view).toContain('anchors={DETAILED_ZONE_ANCHORS}');
    expect(view).toContain('showChips={false}');
    expect(view).toContain('normalizeZonesToDetail(zones)');
    const pz = read('src/ui/screens/ProfileScreen_v2/diaries/HealthDiary/PainZone3D.tsx');
    expect(pz).toContain('anchors?: ZoneAnchor[];');
    expect(pz).toContain('showChips?: boolean;');
    expect(pz).toContain(
      "export { DETAILED_ZONE_ANCHORS } from '../../../../../engines/studios/pain-zone-3d-anchors';",
    );
  });

  it('B5: «Тело и боль» ведёт в студию «Суставы» через onOpenStudio (без дублирования триггерных точек)', () => {
    const hub = read(`${UI}/TrainingStudioHub.tsx`);
    expect(hub).toContain('<StudioHealthBodySection onOpenStudio={(tab) => openExternal(tab)} />');
    const body = read(`${UI}/StudioHealthBodySection.tsx`);
    expect(body).toContain("onOpenStudio('joints_studio')");
    expect(body).toContain('data-body-trigger-link="1"');
    // Ссылка ведёт в студию «Суставы» (раздел trigger_points есть с волны 24 / JT W0) — без дублирования данных.
    expect(body).not.toContain("onOpenSection('trigger_points')");
  });
});
