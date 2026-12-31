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

/** Последний блок с селектором (Bioforge-переопределения идут после базовых §0). */
function lastBlockVars(css: string, selector: string): Record<string, string> {
  const clean = stripComments(css);
  const idx = clean.lastIndexOf(`${selector} {`);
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
    const stripped = stripComments(workspaceCss).replace(
      /@keyframes\s+[A-Za-z0-9_-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g,
      ' ',
    );
    const bad: string[] = [];
    let last = 0;
    for (let i = 0; i < stripped.length; i += 1) {
      const ch = stripped[i];
      if (ch === '{') {
        // Вложенные @-правила (@starting-style) идут после объявлений —
        // проверяем только хвост после последней ';'.
        const raw = stripped.slice(last, i).trim();
        const cut = raw.lastIndexOf(';');
        const sel = cut >= 0 ? raw.slice(cut + 1).trim() : raw;
        if (sel && !sel.startsWith('@') && !sel.startsWith('html.app-desktop')) bad.push(sel.slice(0, 80));
        last = i + 1;
      } else if (ch === '}') {
        last = i + 1;
      }
    }
    expect(bad).toEqual([]);
  });

  it('7. входы через @starting-style (без infinite), сырых акцентов и blur на карточках/хроме нет', () => {
    expect(stripComments(workspaceCss)).not.toContain('infinite');
    expect((workspaceCss.match(/@starting-style/g) || []).length).toBeGreaterThanOrEqual(15);
    expect(workspaceCss).toContain('--enter-delay');
    expect(workspaceCss).not.toMatch(/(^|\s)animation:\s*d-/m);
    for (const raw of ['#00e68a', '#c9f73a']) {
      expect(workspaceCss.toLowerCase()).not.toContain(raw);
    }
    const clean = stripComments(workspaceCss).replace(
      /@keyframes\s+[A-Za-z0-9_-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g,
      ' ',
    );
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

  it('8. Bioforge Glass: токены фона/свечения, SVG-арт и плотные bento-правила на месте', () => {
    for (const token of [
      '--g-aurora-1',
      '--g-aurora-2',
      '--g-grid-line',
      '--g-art-1',
      '--g-art-opacity',
      '--g-card-bg',
      '--g-card-border',
      '--g-card-rim',
      '--g-glow-soft',
      '--g-sheen-hi',
    ]) {
      expect(workspaceCss, `токен ${token}`).toContain(`${token}:`);
    }
    for (const needle of [
      '.d-ambient-art',
      '.d-ambient-fibers',
      '.d-ambient-ecg',
      '.d-ambient-ring',
      '.d-home-status',
      '.d-kpi-meter-fill',
      '.d-hub-card--summary',
      '.d-hub-summary',
      '.d-hub-metric',
      '.d-hub-meter-fill',
      '.d-hub-list-row',
      '.d-start-grid',
      '.d-start-col',
      '.d-empty-icon',
      '.d-card-icon',
      '.d-quick-icon',
    ]) {
      expect(workspaceCss, `селектор ${needle}`).toContain(needle);
    }
    // Bento-сетка хабов: 12 колонок и модификаторы широких/summary-карточек.
    expect(workspaceCss).toMatch(/\.d-hub-grid\s*\{[^}]*repeat\(12,\s*minmax\(0,\s*1fr\)\)/);
    expect(workspaceCss).toMatch(/\.d-hub-card--wide\s*\{[^}]*grid-column:\s*span 7/);
    expect(workspaceCss).toMatch(/\.d-hub-card--summary\s*\{[^}]*grid-column:\s*span 5/);
    // Stagger-задержки входа (--enter-delay) и уважение reduced-motion.
    expect(workspaceCss).toMatch(/\.d-hub-grid\s*>\s*\*:nth-child\(1\)\s*\{[^}]*--enter-delay/);
    expect(workspaceCss).toMatch(/\[data-motion='reduced'\][\s\S]*?transition-delay:\s*0ms\s*!important/);
    expect(workspaceCss).toMatch(/\.d-pane-screen\s*\{[^}]*@starting-style/);
  });

  it('9. Bioforge 2.2: AMOLED/fallback-инварианты, тени тем, варианты кнопок и ровные заголовки карточек', () => {
    const bioforgeDark = lastBlockVars(workspaceCss, 'html.app-desktop');
    const bioforgeLight = lastBlockVars(workspaceCss, "html.app-desktop[data-theme='light']");
    const bioforgeAmoled = lastBlockVars(workspaceCss, "html.app-desktop[data-theme='amoled']");
    // AMOLED: чисто чёрная канва — ambient скрыт, aurora и арт прозрачны.
    expect(bioforgeAmoled['--g-aurora-1']).toBe('transparent');
    expect(bioforgeAmoled['--g-aurora-2']).toBe('transparent');
    expect(bioforgeAmoled['--g-art-opacity']).toBe('0');
    expect(workspaceCss).toMatch(/\[data-theme='amoled'\]\s+\.d-ambient\s*\{[^}]*display:\s*none/);
    // Reduced transparency скрывает ambient через !important; glass-off не
    // переопределяет display (иначе бил бы reduced-transparency/AMOLED).
    expect(workspaceCss).toMatch(
      /@media \(prefers-reduced-transparency: reduce\)\s*\{\s*html\.app-desktop \.d-ambient\s*\{\s*display:\s*none !important;/,
    );
    expect(workspaceCss).not.toMatch(/\[data-glass='off'\]\s+\.d-ambient\s*\{/);

    // Тени подъёма — токены темы: dark глубокие, light мягкие; старые
    // захардкоженные тёмные значения в hover-правилах не остались.
    for (const token of ['--g-shadow-hover', '--g-shadow-lift', '--g-shadow-pop', '--g-shadow-hero']) {
      expect(bioforgeDark[token], `dark ${token}`).toContain('rgba(0, 0, 0');
      expect(bioforgeLight[token], `light ${token}`).toContain('rgba(15, 23, 42');
    }
    const shadowUsage: Array<[string, number]> = [
      ['--g-shadow-hover', 3],
      ['--g-shadow-lift', 4],
      ['--g-shadow-pop', 1],
      ['--g-shadow-hero', 1],
    ];
    for (const [token, min] of shadowUsage) {
      const uses = (workspaceCss.match(new RegExp(`var\\(${token}\\)`, 'g')) || []).length;
      expect(uses, `использований ${token}`).toBeGreaterThanOrEqual(min);
    }
    // Сами объявления токенов содержат тёмные значения — проверяем, что вне
    // объявлений --g-shadow-* старых захардкоженных теней в правилах нет.
    const cssWithoutShadowTokens = workspaceCss.replace(/--g-shadow-(hover|lift|pop|hero):[^;]+;/g, '');
    for (const stale of [
      '0 12px 30px rgba(0, 0, 0, 0.32)',
      '0 12px 30px rgba(0, 0, 0, 0.3)',
      '0 14px 34px rgba(0, 0, 0, 0.36)',
      '0 18px 46px rgba(0, 0, 0, 0.34)',
      '0 10px 26px rgba(0, 0, 0, 0.28)',
      '0 8px 20px rgba(0, 0, 0, 0.24)',
      '0 8px 20px rgba(0, 0, 0, 0.26)',
    ]) {
      expect(cssWithoutShadowTokens, stale).not.toContain(stale);
    }

    // Заголовок карточки «Пульта» идёт сразу за иконкой (flex:1), а не по центру/справа.
    expect(workspaceCss).toMatch(/\.d-card-head h2\s*\{[^}]*flex:\s*1 1 auto/);

    // Summary-панель не «подпрыгивает»: повышенная специфичность перекрывает общий hover.
    const summaryHover = workspaceCss.match(/\.d-hub-card\.d-hub-card--summary:hover,[\s\S]*?\}/)?.[0] || '';
    expect(summaryHover).toContain('transform: none');
    expect(summaryHover).toContain('background: var(--g-card-bg)');
    expect(workspaceCss).not.toContain('d-hub-card--tip');
    expect(workspaceCss).not.toContain('d-hub-tip-');

    // Кнопки: нейтральная поверхность не накрывает ghost/danger, у primary свой hover-градиент.
    expect(workspaceCss).toContain('.d-btn:not(.d-btn-primary):not(.d-btn-ghost):not(.d-btn-danger)');
    for (const selector of [
      'html.app-desktop .d-btn-ghost {',
      'html.app-desktop .d-btn-ghost:hover {',
      'html.app-desktop .d-btn-danger {',
      'html.app-desktop .d-btn-danger:hover {',
    ]) {
      expect(workspaceCss, selector).toContain(selector);
    }
    // В файле есть и ранний hover-блок (тень), и Bioforge-блок с градиентом:
    // проверяем, что хотя бы один объявляет свой градиент primary-кнопки.
    const primaryHoverBlocks = Array.from(
      workspaceCss.matchAll(/html\.app-desktop \.d-btn-primary:hover \{[\s\S]*?\n\}/g),
      (m) => m[0],
    );
    expect(primaryHoverBlocks.some((block) => block.includes('linear-gradient'))).toBe(true);

    // Экран панели входит только по opacity: translate делал бы containing block
    // для position: fixed потомков (нижние панели/модалки) на время перехода.
    expect(workspaceCss).toMatch(/html\.app-desktop \.d-pane-screen \{\s*transition: opacity 180ms/);
    expect(workspaceCss).not.toMatch(/\.d-pane-screen\s*\{[^}]*translate/);
  });
});
