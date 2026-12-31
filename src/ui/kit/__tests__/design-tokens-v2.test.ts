/**
 * design-tokens-v2.test.ts — контракт токенов «Lumen Ledger» (волна 16 / UI-W0).
 *
 * Каскадно-осознанная проверка: из styles.css → styles-athletic.css → styles-native.css
 * считается победитель по специфичности и порядку (как в браузере) для 5 окружений:
 * web dark/light, APK dark/amoled/light (+ пользовательские акценты) — затем
 * проверяются эффективные значения, WCAG AA пар и инварианты стекла/kit.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const stylesCss = readFileSync('src/styles.css', 'utf8');
const athleticCss = readFileSync('src/styles-athletic.css', 'utf8');
const nativeCss = readFileSync('src/styles-native.css', 'utf8');

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

interface CssRule {
  selector: string;
  body: string;
}

/** Только top-level правила: @media/@supports/@keyframes пропускаются целиком (вместе с вложенностью). */
function topLevelRules(css: string): CssRule[] {
  const clean = stripComments(css);
  const out: CssRule[] = [];
  let i = 0;
  const n = clean.length;
  while (i < n) {
    while (i < n && /\s/.test(clean[i])) i += 1;
    if (i >= n) break;
    const start = i;
    while (i < n && clean[i] !== '{' && clean[i] !== '}') i += 1;
    if (i >= n) break;
    if (clean[i] === '}') {
      i += 1;
      continue;
    }
    const selector = clean.slice(start, i).trim();
    let depth = 1;
    i += 1;
    const bodyStart = i;
    while (i < n && depth > 0) {
      if (clean[i] === '{') depth += 1;
      else if (clean[i] === '}') depth -= 1;
      i += 1;
    }
    const body = clean.slice(bodyStart, i - 1);
    if (selector.startsWith('@')) continue;
    out.push({ selector, body });
  }
  return out;
}

function varsOf(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /(--[\w-]+)\s*:\s*([^;]+);/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) out[m[1]] = m[2].trim();
  return out;
}

/** Разбить список селекторов по запятым вне скобок/кавычек. */
function splitSelectors(selector: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = '';
  let cur = '';
  for (const ch of selector) {
    if (quote) {
      cur += ch;
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '(' || ch === '[') depth += 1;
    if (ch === ')' || ch === ']') depth -= 1;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

interface Env {
  attrs: Record<string, string>;
  classes: string[];
}

function stripFuncs(s: string): string {
  let out = '';
  let depth = 0;
  for (const ch of s) {
    if (ch === '(') {
      depth += 1;
      continue;
    }
    if (ch === ')') {
      depth -= 1;
      continue;
    }
    if (depth === 0) out += ch;
  }
  return out;
}

function findClosing(s: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < s.length; i += 1) {
    if (s[i] === '(') depth += 1;
    else if (s[i] === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function attrMatches(inner: string, env: Env): boolean | null {
  const m = /^\[([\w-]+)(?:=['"]?([^'"\]]+)['"]?)?\]$/.exec(inner.trim());
  if (!m) return null;
  const [, attr, val] = m;
  if (val === undefined) return attr in env.attrs;
  return env.attrs[attr] === val;
}

/** Специфичность компаунд-селектора на html (b — классы/атрибуты/псевдоклассы, c — типы); null — не матчится/не наш. */
function matchCompound(selector: string, env: Env): { b: number; c: number } | null {
  const s = selector.trim();
  if (!s) return null;
  if (/[\s>+~]/.test(stripFuncs(s))) return null;
  let i = 0;
  let b = 0;
  let c = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '*') {
      i += 1;
      continue;
    }
    if (ch === ':') {
      if (s.startsWith(':root', i)) {
        b += 1;
        i += 5;
        continue;
      }
      if (s.startsWith(':not(', i)) {
        const end = findClosing(s, i + 4);
        if (end < 0) return null;
        const inner = s.slice(i + 5, end).trim();
        const res = attrMatches(inner, env);
        if (res === null) return null;
        b += 1;
        if (res) return null;
        i = end + 1;
        continue;
      }
      return null;
    }
    if (ch === '.') {
      const m = /^\.([\w-]+)/.exec(s.slice(i));
      if (!m) return null;
      b += 1;
      if (!env.classes.includes(m[1])) return null;
      i += m[0].length;
      continue;
    }
    if (ch === '[') {
      const end = s.indexOf(']', i);
      if (end < 0) return null;
      const res = attrMatches(s.slice(i, end + 1), env);
      if (res === null) return null;
      b += 1;
      if (!res) return null;
      i = end + 1;
      continue;
    }
    const m = /^[a-zA-Z][\w-]*/.exec(s.slice(i));
    if (m) {
      if (m[0].toLowerCase() !== 'html') return null;
      c += 1;
      i += m[0].length;
      continue;
    }
    return null;
  }
  return { b, c };
}

const SHEETS = [topLevelRules(stylesCss), topLevelRules(athleticCss), topLevelRules(nativeCss)];

/** Победившие объявления оператора `html` в данном окружении (специфичность → порядок). */
function effectiveTokens(env: Env, sheetCount: number): Record<string, string> {
  const winner: Record<string, { b: number; c: number; order: number; value: string }> = {};
  let order = 0;
  for (let si = 0; si < sheetCount; si += 1) {
    for (const rule of SHEETS[si]) {
      order += 1;
      const decls = varsOf(rule.body);
      const names = Object.keys(decls);
      if (names.length === 0) continue;
      for (const part of splitSelectors(rule.selector)) {
        const spec = matchCompound(part, env);
        if (!spec) continue;
        for (const name of names) {
          const cur = winner[name];
          const better =
            !cur ||
            spec.b > cur.b ||
            (spec.b === cur.b && (spec.c > cur.c || (spec.c === cur.c && order >= cur.order)));
          if (better) winner[name] = { b: spec.b, c: spec.c, order, value: decls[name] };
        }
      }
    }
  }
  return Object.fromEntries(Object.entries(winner).map(([k, v]) => [k, v.value]));
}

const ENVS = {
  dark: { env: { attrs: {}, classes: [] } as Env, sheets: 2 },
  light: { env: { attrs: { 'data-theme': 'light' }, classes: [] } as Env, sheets: 2 },
  apkDark: { env: { attrs: {}, classes: ['app-native'] } as Env, sheets: 3 },
  apkAmoled: { env: { attrs: { 'data-apk-theme': 'amoled' }, classes: ['app-native'] } as Env, sheets: 3 },
  apkLight: { env: { attrs: { 'data-apk-theme': 'light' }, classes: ['app-native'] } as Env, sheets: 3 },
  accentMintDark: { env: { attrs: { 'data-apk-accent': 'mint' }, classes: ['app-native'] } as Env, sheets: 3 },
  accentSkyLight: {
    env: { attrs: { 'data-apk-accent': 'sky', 'data-apk-theme': 'light' }, classes: ['app-native'] } as Env,
    sheets: 3,
  },
  accentSkyDark: { env: { attrs: { 'data-apk-accent': 'sky' }, classes: ['app-native'] } as Env, sheets: 3 },
  accentVioletDark: { env: { attrs: { 'data-apk-accent': 'violet' }, classes: ['app-native'] } as Env, sheets: 3 },
  accentAmberDark: { env: { attrs: { 'data-apk-accent': 'amber' }, classes: ['app-native'] } as Env, sheets: 3 },
  accentMintAmoled: {
    env: { attrs: { 'data-apk-accent': 'mint', 'data-apk-theme': 'amoled' }, classes: ['app-native'] } as Env,
    sheets: 3,
  },
} as const;

const themes: Record<string, Record<string, string>> = {};
for (const [name, cfg] of Object.entries(ENVS)) {
  themes[name] = effectiveTokens(cfg.env, cfg.sheets);
}

function resolveVar(value: string, map: Record<string, string>, depth = 0): string {
  if (depth > 10) return value;
  const re = /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/g;
  let changed = false;
  const out = value.replace(re, (_all, name: string, fallback: string | undefined) => {
    changed = true;
    const raw = map[name];
    if (typeof raw === 'string' && raw.length > 0) return resolveVar(raw, map, depth + 1);
    return fallback !== undefined ? resolveVar(fallback.trim(), map, depth + 1) : '';
  });
  return changed ? resolveVar(out, map, depth + 1) : out;
}

type RGB = [number, number, number];
function parseColor(raw: string): RGB | null {
  const v = raw.trim();
  const hex = /^#([0-9a-fA-F]{6})$/.exec(v);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(v);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return null;
}

const chan = (c: number) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};
const lum = (c: RGB) => 0.2126 * chan(c[0]) + 0.7152 * chan(c[1]) + 0.0722 * chan(c[2]);
const contrast = (a: RGB, b: RGB) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

function colorOf(theme: Record<string, string>, token: string): RGB {
  const resolved = resolveVar(theme[token] || '', theme);
  const c = parseColor(resolved);
  if (!c) throw new Error(`unparsed color ${token} = ${resolved}`);
  return c;
}

const REQUIRED_TOKENS = [
  '--bg',
  '--surface-1',
  '--surface-2',
  '--surface-3',
  '--surface-glass',
  '--ink',
  '--ink-dim',
  '--ink-faint',
  '--rule',
  '--rule-strong',
  '--accent',
  '--accent-soft',
  '--accent-contrast',
  '--ok',
  '--ok-soft',
  '--warn',
  '--warn-soft',
  '--danger',
  '--danger-soft',
  '--info',
  '--info-soft',
  '--glass-bg',
  '--glass-bg-strong',
  '--glass-border',
  '--glass-blur',
  '--aurora-1',
  '--aurora-2',
  '--aurora-3',
  '--elev-1',
  '--elev-2',
  '--focus-ring',
  '--radius-s',
  '--radius-m',
  '--radius-l',
  '--radius-sm',
  '--radius',
  '--radius-lg',
  '--font-display',
  '--font-ui',
  '--font-main',
  '--motion-fast',
  '--motion-base',
  '--motion-slow',
  '--ease-out',
];

const PAIRS: Array<[string, string, number]> = [
  ['--ink', '--bg', 7],
  ['--ink', '--surface-1', 7],
  ['--ink-dim', '--bg', 4.5],
  ['--ink-faint', '--bg', 4.5],
  ['--ink-dim', '--surface-1', 4.5],
  ['--ink-faint', '--surface-1', 4.5],
  ['--ink-dim', '--surface-2', 4.5],
  ['--ink-faint', '--surface-2', 4.5],
  ['--ink-dim', '--surface-3', 4.5],
  ['--ink-faint', '--surface-3', 4.5],
  ['--ink-dim', '--bg-tertiary', 4.5],
  ['--accent', '--bg', 4.5],
  ['--accent', '--surface-1', 4.5],
  ['--accent-contrast', '--accent', 4.5],
  ['--ok', '--bg', 4.5],
  ['--warn', '--bg', 4.5],
  ['--danger', '--bg', 4.5],
  ['--info', '--bg', 4.5],
  ['--ok', '--surface-1', 4.5],
  ['--warn', '--surface-1', 4.5],
  ['--danger', '--surface-1', 4.5],
  ['--info', '--surface-1', 4.5],
];

const BASE_THEMES = ['dark', 'light', 'apkDark', 'apkAmoled', 'apkLight'];
const ACCENT_THEMES = ['accentMintDark', 'accentSkyDark', 'accentVioletDark', 'accentAmberDark', 'accentMintAmoled'];

describe('Lumen Ledger tokens v2 — каскад и 4 темы', () => {
  it('эффективный каскад: web dark (радиусы/шрифт v2 побеждают старый THEME V2), light, APK dark/amoled/light', () => {
    const d = themes.dark;
    expect(d['--bg']).toBe('#0b0d11');
    expect(d['--surface-1']).toBe('#12151c');
    expect(d['--radius']).toBe('var(--radius-m)');
    expect(d['--radius-sm']).toBe('var(--radius-s)');
    expect(d['--radius-lg']).toBe('var(--radius-l)');
    expect(resolveVar(d['--radius'], d)).toBe('14px');
    expect(resolveVar(d['--radius-sm'], d)).toBe('10px');
    expect(resolveVar(d['--radius-lg'], d)).toBe('20px');
    expect(resolveVar(d['--font-main'], d)).toContain('Inter');
    expect(resolveVar(d['--font-main'], d)).toContain('Aptos');
    expect(d['--ink']).toBe('#f2f4f8');

    const l = themes.light;
    expect(l['--bg']).toBe('#f3f1ec');
    expect(l['--card-bg']).toBe('#fffdfa');
    expect(l['--ink']).toBe('#15171c');
    expect(resolveVar(l['--radius'], l)).toBe('14px');
    expect(resolveVar(l['--font-main'], l)).toContain('Inter');

    const ad = themes.apkDark;
    expect(ad['--bg']).toBe('#0b0d11');
    expect(ad['--accent']).toBe('#c9f73a');
    expect(resolveVar(ad['--radius'], ad)).toBe('14px');

    // AMOLED обязан побеждать тёмную палитру (раньше селектор dark перекрывал amoled).
    const am = themes.apkAmoled;
    expect(am['--bg']).toBe('#000000');
    expect(am['--bg-primary']).toBe('#000000');
    expect(am['--surface-1']).toBe('#08090c');
    expect(am['--surface-2']).toBe('#0d0f13');
    expect(am['--ink']).toBe('#f2f4f8');
    expect(am['--accent']).toBe('#c9f73a');
    expect(resolveVar(am['--radius'], am)).toBe('14px');

    const al = themes.apkLight;
    expect(al['--bg']).toBe('#f3f1ec');
    expect(al['--card-bg']).toBe('#fffdfa');
    expect(al['--accent']).toBe('#366b00');
    expect(al['--accent-contrast']).toBe('#ffffff');
    expect(resolveVar(al['--radius'], al)).toBe('14px');
    expect(resolveVar(al['--font-main'], al)).toContain('Inter');
  });

  it('пользовательские акценты APK: работают в тёмной/amoled, в светлой — фиксированный контрастный #366b00', () => {
    expect(themes.accentMintDark['--accent']).toBe('#00e68a');
    expect(resolveVar(themes.accentMintDark['--accent-soft'], themes.accentMintDark)).toBe('rgba(0, 230, 138, 0.14)');
    expect(themes.accentSkyDark['--accent']).toBe('#38bdf8');
    expect(themes.accentVioletDark['--accent']).toBe('#a78bfa');
    expect(themes.accentAmberDark['--accent']).toBe('#fbbf24');
    expect(themes.accentMintAmoled['--accent']).toBe('#00e68a');
    expect(themes.accentMintAmoled['--bg']).toBe('#000000');
    expect(themes.accentSkyLight['--accent']).toBe('#366b00');
  });

  it('обязательные роли заданы и резолвятся в каждой базовой теме', () => {
    for (const name of BASE_THEMES) {
      const theme = themes[name];
      for (const token of REQUIRED_TOKENS) {
        expect(theme[token], `${name}: ${token}`).toBeTruthy();
      }
      expect(resolveVar(theme['--font-main'], theme), `${name}: --font-main`).toContain('Inter');
      expect(resolveVar(theme['--radius'], theme), `${name}: --radius`).toBe('14px');
    }
  });

  it('WCAG AA: ink/поверхности/акцент/семантика/стекло — во всех 4 темах и у акцентов', () => {
    for (const name of BASE_THEMES) {
      const theme = themes[name];
      for (const [fg, bg, min] of PAIRS) {
        const ratio = contrast(colorOf(theme, fg), colorOf(theme, bg));
        expect(ratio, `${name}: ${fg} на ${bg} = ${ratio.toFixed(2)} (нужно ≥ ${min})`).toBeGreaterThanOrEqual(min);
      }
      const glassText = contrast(colorOf(theme, '--ink-dim'), colorOf(theme, '--glass-bg-strong'));
      expect(glassText, `${name}: ink-dim на glass-bg-strong`).toBeGreaterThanOrEqual(4.5);
    }
    for (const name of ACCENT_THEMES) {
      const theme = themes[name];
      const onBg = contrast(colorOf(theme, '--accent'), colorOf(theme, '--bg'));
      expect(onBg, `${name}: accent на bg`).toBeGreaterThanOrEqual(4.5);
      const inkOnAccent = contrast(colorOf(theme, '--accent-contrast'), colorOf(theme, '--accent'));
      expect(inkOnAccent, `${name}: accent-contrast на accent`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

function section(text: string, marker: string): string {
  const i = text.indexOf(marker);
  if (i < 0) throw new Error(`section not found: ${marker}`);
  const start = text.lastIndexOf('/*', i);
  return text.slice(start >= 0 ? start : i);
}

const webV2 = section(stylesCss, '127. DESIGN V2 (LUMEN LEDGER)');
const nativeV2 = section(nativeCss, '127. DESIGN V2 (LUMEN LEDGER) — APK');
const webV2Rules = topLevelRules(webV2);
const nativeV2Rules = topLevelRules(nativeV2);

describe('Lumen Ledger — инварианты CSS kit', () => {
  it('стекло (backdrop-filter) — только на chrome-классах .lx-rail/.lx-bar/.lx-sheet', () => {
    const blocksWithBlur = webV2Rules.filter((r) => /backdrop-filter\s*:/.test(r.body));
    expect(blocksWithBlur.length).toBeGreaterThanOrEqual(3);
    for (const r of blocksWithBlur) {
      for (const sel of splitSelectors(r.selector)) {
        expect(sel, `blur вне chrome: ${sel}`).toMatch(/^\.lx-(rail|bar|sheet)(\b|__|--)/);
      }
    }
    expect(webV2).toContain('@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))');
    expect(webV2).toContain('@media (prefers-reduced-transparency: reduce)');
    expect(webV2).toContain('@media (prefers-reduced-motion: reduce)');
  });

  it('styles-native §127: все селекторы html.app-native, без raw-hex запрещённых акцентов', () => {
    for (const r of nativeV2Rules) {
      for (const sel of splitSelectors(r.selector)) {
        expect(sel.startsWith('html.app-native'), `UNSCOPED ${sel}`).toBe(true);
      }
    }
    for (const line of nativeV2.split('\n')) {
      const trimmed = line.trim();
      if (/(#c9f73a|#00e68a)/i.test(trimmed)) {
        expect(trimmed.startsWith('--accent'), `RAWHEX ${trimmed.slice(0, 80)}`).toBe(true);
      }
    }
  });

  it('примитивы и 44px тач-цели kit есть в styles.css §127', () => {
    const hasRule = (sel: string) => webV2Rules.some((r) => splitSelectors(r.selector).includes(sel));
    for (const sel of [
      '.lx-overline',
      '.lx-display',
      '.lx-num',
      '.lx-header__title',
      '.lx-ruler__value',
      '.lx-rail',
      '.lx-sheet__title',
      '.lx-hub-card__title',
      '.lx-btn--primary',
      '.lx-badge',
    ]) {
      expect(hasRule(sel), `нет правила ${sel}`).toBe(true);
    }
    for (const sel of [
      '.lx-rail__item',
      '.lx-btn',
      '.lx-sheet__close',
      '.lx-bar__back',
      '.lx-bar__search',
      '.lx-bar__avatar',
    ]) {
      const matched = webV2Rules.filter((r) => splitSelectors(r.selector).includes(sel));
      expect(matched.length, `нет правила ${sel}`).toBeGreaterThan(0);
      const body = matched.map((r) => r.body).join(';');
      expect(body, `44px у ${sel}`).toMatch(/min-height:\s*44px|height:\s*44px/);
    }
  });

  it('styles-native §127.16 (волна 18): v2-поверхности «Сегодня»/Профиля — solid, без blur', () => {
    const i = nativeV2.indexOf('127.16.');
    expect(i, 'нет секции §127.16').toBeGreaterThan(0);
    const block = nativeV2.slice(i);
    const solidRules = nativeV2Rules.filter(
      (r) =>
        /backdrop-filter:\s*none\s*!important/.test(r.body) &&
        /-webkit-backdrop-filter:\s*none\s*!important/.test(r.body),
    );
    expect(solidRules.length, 'нет solid-правила с backdrop-filter: none').toBeGreaterThan(0);
    const selectors = solidRules.flatMap((r) => splitSelectors(r.selector));
    for (const sel of [
      'html.app-native .native-home-stat',
      'html.app-native .native-home-rail-item',
      'html.app-native .native-home-alert',
      'html.app-native .profile-hero.pf-hero .pf-hero-card',
      'html.app-native .profile-hero.pf-hero .pf-hero-glass',
    ]) {
      expect(selectors, `нет solid-правила для ${sel}`).toContain(sel);
    }
    expect(block).toContain('v2-поверхности');
  });
});
