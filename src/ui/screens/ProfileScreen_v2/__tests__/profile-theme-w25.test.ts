/**
 * profile-theme-w25.test.ts — светлая/AMOLED темы профиля на токенах:
 * ui.tsx использует var(--pf-…), web light ([data-theme='light']) и APK
 * (data-apk-theme='light'|'amoled') перекрывают поверхности pf-…/profile-…,
 * контраст текста в светлой теме ≥ AA.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const shared = fs.readFileSync(path.join(root, 'src', 'styles.css'), 'utf8');
const uiSrc = fs.readFileSync(path.join(root, 'src', 'ui', 'screens', 'ProfileScreen_v2', 'ui.tsx'), 'utf8');

function blockVars(css: string, selector: RegExp): Record<string, string> {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
  const m = selector.exec(clean);
  if (!m) throw new Error('block not found ' + selector);
  const open = clean.indexOf('{', m.index);
  const close = clean.indexOf('}', open);
  const out: Record<string, string> = {};
  for (const d of clean.slice(open + 1, close).matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
    out[`--${d[1]}`] = d[2].trim();
  }
  return out;
}

type RGB = [number, number, number];
function parseColor(s: string): { rgb: RGB; a: number } {
  const raw = s.trim();
  if (raw.startsWith('#')) {
    const h = raw.slice(1);
    const hex =
      h.length === 3
        ? h
            .split('')
            .map((c) => c + c)
            .join('')
        : h;
    return { rgb: [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)], a: 1 };
  }
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+)\s*)?\)$/.exec(raw);
  if (!m) throw new Error('bad color ' + s);
  return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], a: m[4] === undefined ? 1 : Number(m[4]) };
}
function lum([r, g, b]: RGB): number {
  const c = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
}
function contrast(fg: string, bg: string): number {
  const f = parseColor(fg);
  const b = parseColor(bg);
  const comp = f.rgb.map((v, i) => v * f.a + b.rgb[i] * (1 - f.a)) as RGB;
  const l1 = lum(comp);
  const l2 = lum(b.rgb);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe('темы профиля (светлая/AMOLED)', () => {
  it('ui.tsx: поверхности/текст — var(--pf-*), без жёстких тёмных литералов bg/bgSolid/border/text', () => {
    expect(uiSrc).toContain("bg: 'var(--pf-bg, rgba(28,28,32,0.65))'");
    expect(uiSrc).toContain("bgSolid: 'var(--pf-bg-solid, #1c1c20)'");
    expect(uiSrc).toContain("border: 'var(--pf-border, rgba(255,255,255,0.10))'");
    expect(uiSrc).toContain("borderHover: 'var(--pf-border-hover, rgba(255,255,255,0.20))'");
    expect(uiSrc).toContain("text: 'var(--pf-text, #fff)'");
  });

  it('web light: pf-токены и контраст текста ≥ AA на светлой поверхности', () => {
    const light = blockVars(shared, /\[data-theme='light'\]\s*\{/);
    expect(light['--pf-bg-solid']).toBe('#ffffff');
    expect(light['--pf-text']).toBe('#1d1d1f');
    expect(contrast(light['--pf-text'], light['--pf-bg-solid'])).toBeGreaterThanOrEqual(7);
    expect(contrast(light['--pf-text-muted'], light['--pf-bg-solid'])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(light['--pf-text-subtle'], light['--pf-bg-solid'])).toBeGreaterThanOrEqual(4.5);
    expect(light['--profile-accent']).toContain('var(--accent');
    expect(light['--profile-accent-rgb']).toBe('0, 107, 69');

    for (const sel of [
      "[data-theme='light'] .pf-head",
      "[data-theme='light'] .pf-subnav-btn",
      "[data-theme='light'] .profile-reports-item",
      "[data-theme='light'] .pf-hero-glass",
      "[data-theme='light'] .pf-inner input",
    ]) {
      expect(shared.replace(/\s+/g, ' ')).toContain(sel);
    }
    expect(shared).toMatch(
      /\[data-theme='light'\] \.pf-head,[\s\S]*?background: rgba\(255, 255, 255, 0\.9\) !important/,
    );
  });

  it('APK light/amoled: pf-токены и перекрытия поверхностей профиля', () => {
    expect(shared).toContain("html.app-native[data-apk-theme='light'] {");
    expect(shared).toContain("html.app-native[data-apk-theme='amoled'] {");
    const apkLightRules = shared.replace(/\s+/g, ' ');
    expect(apkLightRules).toContain("html.app-native[data-apk-theme='light'] .pf-head");
    expect(apkLightRules).toContain("html.app-native[data-apk-theme='light'] .pf-subnav-btn");
    expect(apkLightRules).toContain("html.app-native[data-apk-theme='light'] .profile-reports-item");
    expect(apkLightRules).toContain("html.app-native[data-apk-theme='light'] .pf-hero-glass");
    expect(apkLightRules).toContain("html.app-native[data-apk-theme='amoled'] .pf-head");
    // Токены APK light: текст тёмный на светлой подложке (AA).
    // В styles.css выше есть общий блок --tp-*/--kv-* на том же селекторе — берём блок с pf-токенами.
    const m = /html\.app-native\[data-apk-theme='light'\]\s*\{([^}]*--pf-text[^}]*)\}/.exec(shared);
    expect(m).toBeTruthy();
    expect(m![1]).toContain('--pf-text: #0b1526');
    expect(m![1]).toContain('--pf-text-subtle: rgba(11, 21, 38, 0.68)');
  });

  it('THEME V2 не перекрывает APK light: тёмный :root скоуплен и от data-apk-theme', () => {
    expect(shared).toMatch(/:root:not\(\[data-theme='light'\]\):not\(\[data-apk-theme='light'\]\)\s*\{/);
  });
});
