/**
 * header-light-tokens.test.ts — APK-light получает те же токены контраста
 * шапки вкладок и кнопок, что и web-light.
 *
 * ПОЧЕМУ ТЕСТ. APK-light не выставляет data-theme="light": на <html> только
 * class="app-native" и data-apk-theme="light" (ui/native/appearance.ts), а
 * поверхности светлые (styles-athletic.css). Если токены объявлены лишь в
 * [data-theme='light'], в APK-light инлайн-стили падают в fallback и дают
 * белый текст на белом. Тест читает src/styles.css и держит общее правило
 * `[data-theme='light'], html.app-native[data-apk-theme='light']`.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/styles.css', 'utf8');

/** Светлые значения (поверхности #fff/#f5f5f7): тёмный ink, не белый текст. */
const LIGHT_TOKENS: Record<string, string> = {
  '--tp-tabs-fg': '#1d1d1f',
  '--tp-tabs-bg': 'rgba(60, 60, 67, 0.08)',
  '--tp-tabs-bd': 'rgba(60, 60, 67, 0.22)',
  '--tp-zone-fg': '#1d1d1f',
  '--locale-toggle-fg': '#1d4ed8',
  '--locale-toggle-bg': '#dbeafe',
  '--locale-toggle-bd': '#93c5fd',
  '--kv-fg-ok': '#047857',
  '--kv-bg-ok': '#d1fae5',
  '--kv-bd-ok': '#6ee7b7',
  '--kv-fg-warn': '#92400e',
  '--kv-bg-warn': '#fef3c7',
  '--kv-bd-warn': '#fcd34d',
  '--kv-fg-work': '#3f3f46',
  '--kv-bg-work': 'rgba(60, 60, 67, 0.08)',
  '--kv-bd-work': 'rgba(60, 60, 67, 0.2)',
};

interface CssRule {
  selectors: string[];
  body: string;
}

/** Верхнеуровневые правила (блоки @media пропускаются целиком). */
function topLevelRules(source: string): CssRule[] {
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/url\((?:[^)(]|\([^)(]*\))*\)/g, 'url()');
  const rules: CssRule[] = [];
  let depth = 0;
  let segStart = 0;
  let pending: { selectors: string[]; bodyStart: number } | null = null;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '{') {
      if (depth === 0) {
        const head = clean.slice(segStart, i).trim();
        pending = head.startsWith('@')
          ? null
          : {
              selectors: head
                .split(',')
                .map((s) => s.replace(/\s+/g, ' ').trim())
                .filter(Boolean),
              bodyStart: i + 1,
            };
      }
      depth++;
      continue;
    }
    if (ch === '}') {
      depth--;
      if (depth === 0) {
        if (pending) rules.push({ selectors: pending.selectors, body: clean.slice(pending.bodyStart, i) });
        pending = null;
        segStart = i + 1;
      }
      continue;
    }
    if (ch === ';' && depth === 0) segStart = i + 1;
  }
  return rules;
}

function declarations(body: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of body.split(';')) {
    const at = part.indexOf(':');
    if (at < 0) continue;
    const name = part.slice(0, at).trim();
    if (!name.startsWith('--')) continue;
    out.set(name, part.slice(at + 1).trim());
  }
  return out;
}

type Rgba = [number, number, number, number];

function parseColor(v: string): Rgba | null {
  const hex = /^#([0-9a-f]{6})$/i.exec(v.trim());
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgba = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(v.trim());
  if (rgba) {
    return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), rgba[4] === undefined ? 1 : Number(rgba[4])];
  }
  return null;
}

/** Полупрозрачный слой поверх белой поверхности APK-light (#ffffff). */
function overWhite([r, g, b, a]: Rgba): [number, number, number] {
  return [r * a + 255 * (1 - a), g * a + 255 * (1 - a), b * a + 255 * (1 - a)];
}

function luminance([r, g, b]: [number, number, number]): number {
  const ch = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

function contrast(fg: string, bg: string): number {
  const f = parseColor(fg);
  const b = parseColor(bg);
  if (!f || !b) throw new Error(`не разобрать цвет: ${fg} / ${bg}`);
  const l1 = luminance(overWhite(f));
  const l2 = luminance(overWhite(b));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const WEB_LIGHT = "[data-theme='light']";
const APK_LIGHT = "html.app-native[data-apk-theme='light']";

describe('APK-light: токены контраста шапки студий (styles.css)', () => {
  const rules = topLevelRules(css);

  it('общее правило покрывает и web-light, и APK-light', () => {
    const shared = rules.filter((r) => r.selectors.includes(WEB_LIGHT) && r.selectors.includes(APK_LIGHT));
    expect(
      shared.length,
      "нет правила `[data-theme='light'], html.app-native[data-apk-theme='light']`",
    ).toBeGreaterThan(0);
    const declared = new Set(shared.flatMap((r) => [...declarations(r.body).keys()]));
    for (const token of Object.keys(LIGHT_TOKENS)) {
      expect(declared.has(token), `${token}: нет в общем правиле web-light + APK-light`).toBe(true);
    }
  });

  it('все 16 токенов доступны обоим селекторам и равны светлым значениям', () => {
    for (const [token, expected] of Object.entries(LIGHT_TOKENS)) {
      const forWeb = rules.filter((r) => r.selectors.includes(WEB_LIGHT) && declarations(r.body).has(token));
      const forApk = rules.filter((r) => r.selectors.includes(APK_LIGHT) && declarations(r.body).has(token));
      expect(forWeb.length, `${token}: нет в [data-theme='light']`).toBeGreaterThan(0);
      expect(forApk.length, `${token}: нет в html.app-native[data-apk-theme='light']`).toBeGreaterThan(0);
      expect(
        forApk.map((r) => declarations(r.body).get(token)),
        `${token}: значение в APK-light`,
      ).toEqual(expect.arrayContaining([expected]));
    }
  });

  it('пары ink/фон читаемы на белых поверхностях APK-light (WCAG AA ≥ 4.5:1)', () => {
    const pairs: Array<[string, string]> = [
      ['--tp-tabs-fg', '--tp-tabs-bg'],
      ['--tp-zone-fg', '#ffffff'],
      ['--locale-toggle-fg', '--locale-toggle-bg'],
      ['--kv-fg-ok', '--kv-bg-ok'],
      ['--kv-fg-warn', '--kv-bg-warn'],
      ['--kv-fg-work', '--kv-bg-work'],
    ];
    for (const [fgToken, bg] of pairs) {
      const fg = LIGHT_TOKENS[fgToken];
      const bgValue = bg.startsWith('--') ? LIGHT_TOKENS[bg] : bg;
      expect(contrast(fg, bgValue), `${fgToken} на ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    // Фолбэк-белый текст на белом исключён: ink-токены не белые.
    for (const token of ['--tp-tabs-fg', '--tp-zone-fg', '--kv-fg-work']) {
      const [r, g, b] = overWhite(parseColor(LIGHT_TOKENS[token]) as Rgba);
      expect(Math.max(r, g, b), token).toBeLessThan(120);
    }
  });
});
