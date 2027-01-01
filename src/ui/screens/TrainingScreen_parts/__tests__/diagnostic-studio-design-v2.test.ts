/**
 * diagnostic-studio-design-v2.test.ts — контракт дизайн-системы v2 «Студии диагностики»
 * (волна 22: DG-01 оболочка + DG-02 6 хаба + DG-05 гарды).
 *
 * Проверяет: оболочка и 6 направлений — без эмодзи, без `.dl-*`/`--dl-*`
 * (Blackline Lab удалён), без инлайн-стилей кроме CSS-переменных, CSS на
 * токенах v2 (`styles.css` §127), все селекторы scoped под `.diag-studio`,
 * без градиентов/`!important`/сырых hex; APK-маркеры и data-хуки сохранены.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts');
const read = (name: string) => fs.readFileSync(path.join(ROOT, name), 'utf-8');
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const WIDE_EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2300}-\u{23FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2139}\u{3030}]/u;
const SHELL_TSX = [
  'DiagnosticStudioHub.tsx',
  'DiagnosticStageRail.tsx',
  'DiagnosticStagePanel.tsx',
  'DiagnosticCasesPanel.tsx',
];
const SHELL_CSS = ['DiagnosticStudio.css', 'DiagnosticStudioStages.css'];
const HUB_CSS = [
  'bb-hub-lab.css',
  'movement-diag-lab.css',
  'wl-diag-lab.css',
  'strongman-diag-lab.css',
  'arm-diag-lab.css',
  'armlifting-diag-lab.css',
];
const HUB_TSX = [
  'BBDiagnosticsHub.tsx',
  'bb-hub-screening-tab.tsx',
  'bb-hub-weak-tab.tsx',
  'bb-hub-exercise-tab.tsx',
  'bb-hub-stimulus-tab.tsx',
  'bb-hub-symmetry-tab.tsx',
  'bb-hub-volume-tab.tsx',
  'bb-hub-controls.tsx',
  'bb-hub-next-actions-card.tsx',
  'bb-hub-pose-card.tsx',
  'bb-hub-state.ts',
  'DiagnosticsHub.tsx',
  'LiftMasterCard.tsx',
  'WLDiagnosticsHub.tsx',
  'StrongmanDiagnosticsHub.tsx',
  'ArmDiagnosticsHub.tsx',
  'arm-hub-tabs1.tsx',
  'arm-hub-tabs2.tsx',
  'arm-hub-panels.tsx',
  'arm-hub-correction-tab.tsx',
  'arm-hub-pick.tsx',
  'arm-hub-shared.ts',
  'ArmliftingDiagnosticsHub.tsx',
];

/** Селекторы CSS без комментариев и блоков @keyframes. */
function selectorGroups(css: string): string[] {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const noKeyframes = noComments.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  const groups: string[] = [];
  const re = /([^{}]+)\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(noKeyframes))) {
    const sel = m[1].trim();
    if (!sel || sel.startsWith('@')) continue;
    for (const part of sel.split(',')) {
      const p = part.trim();
      if (p) groups.push(p);
    }
  }
  return groups;
}

/** Все `style=` атрибуты должны быть только динамическими CSS-переменными. */
function badInlineStyles(src: string): string[] {
  const out: string[] = [];
  let idx = 0;
  while ((idx = src.indexOf('style=', idx)) >= 0) {
    const chunk = src.slice(idx, idx + 120);
    if (!/--[a-z0-9-]+/.test(chunk)) out.push(chunk.split('\n')[0].slice(0, 90));
    idx += 6;
  }
  return out;
}

describe('Студия диагностики v2: оболочка (DG-01)', () => {
  it('в исходниках оболочки и модели нет эмодзи', () => {
    for (const file of [...SHELL_TSX, 'diagnostic-studio-model.ts']) {
      expect(read(file), `${file}: emoji`).not.toMatch(EMOJI_RE);
      expect(read(file), `${file}: wide emoji`).not.toMatch(WIDE_EMOJI_RE);
    }
  });

  it('классы оболочки только .dg-*; ds-* остаётся лишь scope-классом ds-workspace у двух секций рабочей области', () => {
    for (const file of SHELL_TSX) {
      const src = read(file);
      const legacy = (src.match(/\b(?:ds|dl)-[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? []).filter(
        (t) => !(file === 'DiagnosticStudioHub.tsx' && t === 'ds-workspace'),
      );
      expect(legacy, `${file}: legacy ds-/dl- токены`).toEqual([]);
    }
    const hub = read('DiagnosticStudioHub.tsx');
    expect(hub.match(/\bds-workspace\b/g) ?? []).toHaveLength(2);
    expect(hub).toContain('className="ds-workspace dg-workspace"');
    expect(hub).toContain('className="ds-workspace dg-workspace dg-workspace--cases"');
    const model = read('diagnostic-studio-model.ts');
    expect(model).not.toMatch(/\bicon:\s*['"]/);
    expect(model).toContain('iconName');
    expect(model).toMatch(/import type \{ IconName \} from '\.\.\/\.\.\/kit\/Icon'/);
  });

  it('hub подключает CSS оболочки, содержит LAB-коды, dg-классы и data-diag-panel', () => {
    const hub = read('DiagnosticStudioHub.tsx');
    expect(hub).toContain("import './DiagnosticStudio.css'");
    expect(hub).not.toContain('DiagnosticLab.css');
    expect(hub).toContain('LAB-');
    expect(hub).toContain('dg-tabs');
    expect(hub).toContain('dg-hero');
    expect(hub).toContain('dg-btn--card');
    expect(hub).toContain('data-diag-panel');
    expect(hub).toContain('data-diag="continue"');
    expect(hub).toContain('dg-crumb');
    expect(hub).toContain("mode === 'overview' ?");
    expect(hub).not.toContain('dg-hero--compact');
    expect(hub).not.toContain('ds-hero');
  });

  it.each(SHELL_CSS)(
    '%s: токены v2, без градиентов/размытия/форсированных правил/старых --ds-*/сырых цветов',
    (file) => {
      const css = read(file);
      expect(css, `${file}: scoped`).toContain('.diag-studio');
      expect(css, `${file}: tokens`).toMatch(/var\(--(ink|surface-)/);
      expect(css, `${file}: accent hex`).not.toMatch(/#c9f73a|#00e68a/i);
      expect(css, `${file}: raw hex`).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      expect(css, `${file}: no gradients`).not.toMatch(/gradient\(/i);
      expect(css, `${file}: no backdrop`).not.toMatch(/backdrop-filter|backdropFilter/i);
      expect(css, `${file}: no important`).not.toMatch(/!important/i);
      expect(css, `${file}: no legacy vars`).not.toMatch(/--ds-|--dl-/);
    },
  );

  it('CSS оболочки: локальные --dg-* собраны из глобальных токенов v2', () => {
    const css = read('DiagnosticStudio.css');
    expect(css).toMatch(/--dg-[a-z0-9-]+:\s*var\(--[a-z0-9-]+\)/);
    expect(css).toContain('var(--ink)');
    expect(css).toContain('var(--surface-1)');
    expect(css).toContain('var(--radius-l)');
    expect(css).toContain('var(--font-display)');
    expect(css).toContain('var(--focus-ring)');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('@media (max-width: 520px)');
    expect(css).toContain('@media (max-width: 900px)');
  });

  it.each(SHELL_CSS)('%s: каждый селектор scoped под .diag-studio', (file) => {
    const groups = selectorGroups(read(file));
    expect(groups.length, `${file}: selectors`).toBeGreaterThan(20);
    const unscoped = groups.filter((sel) => !sel.startsWith('.diag-studio'));
    expect(unscoped, `${file}: unscoped`).toEqual([]);
  });

  it('CSS этапов/кейсов: reduced-motion, вертикальный рельс на десктопе, Ledger-строки и раскрытия', () => {
    const css = read('DiagnosticStudioStages.css');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain("data-stage-open='1'");
    expect(css).toContain('.dg-stage-layout');
    expect(css).toContain('.dg-evidence > summary');
    expect(css).toContain('.dg-explain > summary');
    expect(css).toContain('.dg-tech-step');
    expect(css).toContain('.dg-fact-list');
    expect(css).toContain('.dg-rail-track');
  });
});

describe('Студия диагностики v2: 6 хабов (DG-02 / DG-05)', () => {
  it('Blackline Lab удалён: DiagnosticLab.css нет, --dl-* и .dl-* не встречаются', () => {
    expect(fs.existsSync(path.join(ROOT, 'DiagnosticLab.css'))).toBe(false);
    for (const file of [...SHELL_TSX, 'diagnostic-studio-model.ts', ...HUB_TSX]) {
      const code = stripComments(read(file));
      expect(code, `${file}: --dl-/--ds-`).not.toMatch(/--(?:dl|ds)-/);
      expect(code, `${file}: dl-* class`).not.toMatch(/\bdl-[a-z0-9]+/);
    }
    for (const file of [...SHELL_CSS, ...HUB_CSS]) {
      const code = stripComments(read(file));
      expect(code, `${file}: --dl-/--ds-`).not.toMatch(/--(?:dl|ds)-/);
      expect(code, `${file}: .dl-/non-scope .ds-`).not.toMatch(/\.dl-[a-z0-9]|\.ds-(?!workspace)[a-z0-9]/);
    }
  });

  it('хабы без эмодзи и без инлайн-стилей (кроме динамических CSS-переменных)', () => {
    for (const file of HUB_TSX) {
      const src = read(file);
      expect(src, `${file}: emoji`).not.toMatch(EMOJI_RE);
      expect(src, `${file}: wide emoji`).not.toMatch(WIDE_EMOJI_RE);
      expect(badInlineStyles(src), `${file}: inline styles`).toEqual([]);
    }
  });

  it.each(HUB_CSS)(
    '%s: только v2-токены, scoped под .diag-studio (кроме :has()-подъёмов z-index), без gradient/backdrop/!important/hex',
    (file) => {
      const css = read(file);
      const code = stripComments(css);
      expect(css).toContain('.diag-studio');
      expect(css).toMatch(/var\(--(ink|surface-|rule|accent|ok|warn|danger|info|radius|font-|motion|ease|focus)/);
      expect(code).not.toMatch(/gradient\(/i);
      expect(code).not.toMatch(/backdrop-filter|backdropFilter/i);
      expect(code).not.toContain('!important');
      expect(code).not.toMatch(/#c9f73a|#00e68a/i);
      expect(code).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      expect(code).not.toMatch(/--(?:dl|ds)-/);
      const groups = selectorGroups(css);
      expect(groups.length, `${file}: selectors`).toBeGreaterThan(50);
      const unscoped = groups.filter((sel) => !sel.startsWith('.diag-studio'));
      // Исключение — подъём z-index для шитов/сцены BB-хаба через :has(.bb-lab-*).
      for (const sel of unscoped) {
        expect(sel, `${file}: unscoped ${sel}`).toMatch(
          /^(:?main|\.screen\.training-screen):has\(\.bb-lab-(select__backdrop|pose-stage)\)/,
        );
      }
      expect(unscoped.length).toBeLessThanOrEqual(4);
    },
  );

  it('хабы сохранили data-хуки, ключи localStorage и корневые классы', () => {
    const bb = read('BBDiagnosticsHub.tsx');
    expect(bb).toContain('data-bb');
    expect(bb).toContain('bb-lab');
    expect(bb).toContain('train-bbdiag');
    expect(read('bb-hub-state.ts')).toContain('he_bb_diagnostics_hub_v1');

    const diagHub = read('DiagnosticsHub.tsx');
    expect(diagHub).toContain('./movement-diag-lab.css');
    expect(diagHub).toContain('lm-mast');
    const lift = read('LiftMasterCard.tsx');
    expect(lift.length).toBeGreaterThan(10000);
    expect(lift).toContain('data-lift=');
    expect(lift).toContain('HUB_SECTIONS');
    expect(lift).toContain('sec-13');
    expect(lift).toContain('he_lift_master_v1');

    const wl = read('WLDiagnosticsHub.tsx');
    expect(wl).toContain("import './wl-diag-lab.css'");
    expect(wl).toContain('data-wl="tab"');
    expect(wl).toContain('wl-lab');
    expect(wl).toContain('he_wl_diagnostics_hub_v1');

    const sm = read('StrongmanDiagnosticsHub.tsx');
    expect(sm).toContain("import './strongman-diag-lab.css'");
    expect(sm).toContain('data-sm="hero"');
    expect(sm).toContain('train-strongdiag');
    expect(sm).toContain('he_strongman_diagnostics_hub_v1');

    const arm = read('ArmDiagnosticsHub.tsx');
    expect(arm).toContain("import './arm-diag-lab.css'");
    expect(arm).toContain('data-arm="hub-tabbar"');
    expect(arm).toContain('he_arm_diagnostics_hub_v4');
    expect(read('arm-hub-panels.tsx').length).toBeGreaterThan(500);

    const al = read('ArmliftingDiagnosticsHub.tsx');
    expect(al).toContain("import './armlifting-diag-lab.css'");
    expect(al).toContain('rootClass="train-armdiag"');
    expect(al).toContain('data-arm="lift-hero"');
    expect(al).toContain('he_armlifting_diag_v1');
  });

  it('APK-маркеры WL/Strongman: экспортные вызовы на месте, запрещённых API нет', () => {
    for (const file of ['WLDiagnosticsHub.tsx', 'StrongmanDiagnosticsHub.tsx']) {
      const code = stripComments(read(file));
      for (const call of ['printHtmlApk', 'saveTextFileApk', 'saveCsvApk', 'shareOutcomeLabel']) {
        expect(code, `${file}: ${call}`).toContain(call);
      }
      for (const bad of [
        'window.open(',
        '<select',
        'type="checkbox"',
        'navigator.clipboard',
        '<a download',
        'window.confirm(',
        'window.print(',
      ]) {
        expect(code, `${file}: forbidden ${bad}`).not.toContain(bad);
      }
    }
  });
});
