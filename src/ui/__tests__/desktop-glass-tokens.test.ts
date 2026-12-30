/**
 * desktop-glass-tokens.test.ts — токены v2 и fallback-режимы Precision Glass
 * Workspace (§11.3.4, W4-01/W4-10/W4-11/W4-12): парсинг CSS, контраст пар
 * text/bg в dark/light/amoled и accent/accent-contrast, скоуп всех селекторов
 * под html.app-desktop, наличие fallback-правил (glass off, reduced
 * transparency/motion, forced-colors, prefers-contrast) и blur-бюджет
 * (backdrop-filter только у оверлеев, не у карточек/хрома).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const workspaceCss = readFileSync(resolve(root, 'src/styles-desktop-workspace.css'), 'utf8');
const desktopCss = readFileSync(resolve(root, 'src/styles-desktop.css'), 'utf8');
const baseCss = readFileSync(resolve(root, 'src/styles.css'), 'utf8');

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, ' ');
}

function parseVars(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /(--[\w-]+)\s*:\s*([^;]+);/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(block))) {
    out[m[1]] = m[2].trim();
  }
  return out;
}

function blockVars(css: string, selector: string): Record<string, string> {
  const clean = stripComments(css);
  const idx = clean.indexOf(`${selector} {`);
  if (idx < 0) return {};
  const open = clean.indexOf('{', idx);
  const close = clean.indexOf('}', open);
  return parseVars(clean.slice(open + 1, close));
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrast(fg: string, bg: string): number {
  const a = hexToRgb(fg);
  const b = hexToRgb(bg);
  if (!a || !b) return 0;
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

const darkBase = { ...blockVars(desktopCss, 'html.app-desktop'), ...blockVars(workspaceCss, 'html.app-desktop') };
const lightVars = {
  ...darkBase,
  ...blockVars(desktopCss, "html.app-desktop[data-theme='light']"),
  ...blockVars(workspaceCss, "html.app-desktop[data-theme='light']"),
};
const amoledVars = { ...darkBase, ...blockVars(workspaceCss, "html.app-desktop[data-theme='amoled']") };

describe('desktop-glass-tokens — токены v2', () => {
  it('1. токены материалов, света, теней, движения, радиусов и z-index объявлены', () => {
    for (const token of [
      '--g-blur-chrome',
      '--g-blur-overlay',
      '--g-blur-floating',
      '--g-chrome-bg',
      '--g-overlay-bg',
      '--g-floating-bg',
      '--g-border',
      '--g-border-strong',
      '--g-highlight',
      '--g-ambient-1',
      '--g-ambient-2',
      '--g-sheen',
      '--elev-1',
      '--elev-2',
      '--elev-3',
      '--elev-4',
      '--elev-5',
      '--glow-accent',
      '--dur-1',
      '--dur-2',
      '--dur-3',
      '--dur-4',
      '--dur-5',
      '--ease-out',
      '--ease-in-out',
      '--ease-spring',
      '--r-xs',
      '--r-sm',
      '--r-md',
      '--r-lg',
      '--r-xl',
      '--r-full',
      '--w-reading',
      '--w-standard',
      '--w-wide',
      '--z-overlay',
      '--z-dialog',
      '--d-top-h',
      '--d-rail-h',
    ]) {
      expect(workspaceCss, `токен ${token}`).toContain(`${token}:`);
    }
    expect(workspaceCss).toContain('--d-top-h: 88px;');
    expect(workspaceCss).toContain('--d-rail-h: 40px;');
    expect(workspaceCss).toContain('--dur-1: 90ms;');
    expect(workspaceCss).toContain('--dur-5: 360ms;');
  });

  it('2. темам dark/light/amoled заданы поверхности и ambient (AMOLED без ambient)', () => {
    expect(darkBase['--g-ambient-1']).toContain('color-mix');
    expect(lightVars['--g-ambient-1']).toContain('color-mix');
    expect(amoledVars['--g-ambient-1']).toBe('transparent');
    expect(amoledVars['--g-ambient-2']).toBe('transparent');
    expect(amoledVars['--d-bg']).toBe('#000000');
    expect(lightVars['--g-chrome-bg']).toContain('#ffffff');
  });

  it('3. контраст текстовых пар ≥ 4.5:1 в dark, light и amoled', () => {
    const pairs: Array<[string, string, string]> = [
      ['dark text/bg', darkBase['--d-text'], darkBase['--d-bg']],
      ['dark text/surface', darkBase['--d-text'], darkBase['--d-surface']],
      ['dark dim/surface', darkBase['--d-text-dim'], darkBase['--d-surface']],
      ['dark faint/surface', darkBase['--d-text-faint'], darkBase['--d-surface']],
      ['light text/bg', lightVars['--d-text'], lightVars['--d-bg']],
      ['light text/surface', lightVars['--d-text'], lightVars['--d-surface']],
      ['light dim/surface', lightVars['--d-text-dim'], lightVars['--d-surface']],
      ['light faint/surface', lightVars['--d-text-faint'], lightVars['--d-surface']],
      ['amoled text/bg', amoledVars['--d-text'], amoledVars['--d-bg']],
      ['amoled text/surface', amoledVars['--d-text'], amoledVars['--d-surface']],
      ['amoled dim/surface', amoledVars['--d-text-dim'], amoledVars['--d-surface']],
    ];
    for (const [label, fg, bg] of pairs) {
      const ratio = contrast(fg || '', bg || '');
      expect(ratio, `${label}: ${fg} на ${bg} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('4. контраст пар accent/accent-contrast в styles.css ≥ 4.5:1', () => {
    const clean = stripComments(baseCss);
    const blocks = clean.split('}');
    let checked = 0;
    for (const block of blocks) {
      const vars = parseVars(block);
      if (vars['--accent'] && vars['--accent-contrast']) {
        const ratio = contrast(vars['--accent'], vars['--accent-contrast']);
        expect(
          ratio,
          `${vars['--accent']} на ${vars['--accent-contrast']} = ${ratio.toFixed(2)}`,
        ).toBeGreaterThanOrEqual(4.5);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(3);
  });
});

describe('desktop-glass-tokens — fallback-режимы и blur-бюджет', () => {
  it('5. есть fallback-правила: glass off, reduced transparency/motion, forced-colors, prefers-contrast', () => {
    for (const needle of [
      "html.app-desktop[data-glass='off']",
      '(prefers-reduced-transparency: reduce)',
      '(prefers-reduced-motion: reduce)',
      '(forced-colors: active)',
      '(prefers-contrast: more)',
      "html.app-desktop[data-motion='reduced']",
      "html.app-desktop[data-density='compact']",
    ]) {
      expect(workspaceCss, `fallback ${needle}`).toContain(needle);
    }
    // При glass off хром непрозрачный и без blur.
    expect(workspaceCss).toMatch(/\[data-glass='off'\][\s\S]*?backdrop-filter:\s*none\s*!important/);
  });

  it('6. все селекторы workspace CSS начинаются с html.app-desktop', () => {
    const stripped = stripComments(workspaceCss);
    const bad: string[] = [];
    let last = 0;
    for (let i = 0; i < stripped.length; i += 1) {
      const ch = stripped[i];
      if (ch === '{') {
        const sel = stripped.slice(last, i).trim();
        if (sel && !sel.startsWith('@') && !sel.startsWith('html.app-desktop')) bad.push(sel.slice(0, 80));
        last = i + 1;
      } else if (ch === '}') {
        last = i + 1;
      }
    }
    expect(bad).toEqual([]);
  });

  it('7. нет @keyframes (бесконечные пульсации запрещены), сырых акцентов и blur на карточках/хроме', () => {
    expect(workspaceCss).not.toMatch(/@keyframes/);
    for (const raw of ['#00e68a', '#c9f73a']) {
      expect(workspaceCss.toLowerCase()).not.toContain(raw);
    }
    const clean = stripComments(workspaceCss);
    const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
    let m: RegExpExecArray | null;
    const allowed = [
      'd-palette',
      'd-dialog',
      'd-switcher',
      'd-drawer',
      'd-sheet',
      'd-context-menu',
      'd-findbar',
      'd-overlay',
    ];
    let blurRules = 0;
    while ((m = ruleRe.exec(clean))) {
      const selector = m[1].trim();
      const body = m[2];
      const bf = /backdrop-filter\s*:\s*([^;]+);/.exec(body);
      if (!bf) continue;
      const value = bf[1].trim();
      if (value.startsWith('none')) continue;
      blurRules += 1;
      expect(
        allowed.some((token) => selector.includes(token)),
        `blur вне оверлеев: ${selector}`,
      ).toBe(true);
      expect(selector).not.toMatch(/d-hub-card|d-kpi2|d-tab-rail|d-titlebar|d-sidebar/);
    }
    expect(blurRules).toBeGreaterThanOrEqual(4);
    expect(blurRules).toBeLessThanOrEqual(12);
  });
});
