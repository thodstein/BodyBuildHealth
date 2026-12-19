/**
 * shared-contrast.test.tsx — WCAG-контрасты ОБЩЕГО слоя (styles.css):
 * тёмная база + светлая тема. TG и APK делят эти токены, поэтому пороги
 * держат обе платформы сразу. Методика 1-в-1 с APK-аудитом (волна 17).
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

function readCss(): string {
  return fs.readFileSync(path.join(process.cwd(), 'src', 'styles.css'), 'utf-8');
}

function block(css: string, sel: string): string {
  // Комментарии могут упоминать селектор (например, исключение светлой темы
  // в правиле GRAY-TEXT → WHITE ниже) — без их удаления block() цепляет
  // следующий `{` и читает чужую декларацию. Prettier в CSS нормализует
  // кавычки в одинарные, поэтому ищем и такой вариант селектора.
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let i = clean.indexOf(sel);
  if (i < 0) i = clean.indexOf(sel.replace(/"/g, "'"));
  if (i < 0) throw new Error(`no block ${sel}`);
  const open = clean.indexOf('{', i);
  const close = clean.indexOf('}', open);
  return clean.slice(open + 1, close);
}

function vars(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

type RGB = [number, number, number];
const hex = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const chan = (c: number) => {
  c /= 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};
const lum = (c: RGB) => 0.2126 * chan(c[0]) + 0.7152 * chan(c[1]) + 0.0722 * chan(c[2]);
const ratio = (a: RGB, b: RGB) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

function paint(v: Record<string, string>, name: string, bg: RGB): RGB {
  const raw = v[name];
  const mHex = /^#([0-9a-fA-F]{6})$/.exec(raw);
  if (mHex) return hex(raw);
  const mRgba = /^rgba\(\s*(.+?)\s*,\s*([0-9.]+)\s*\)$/.exec(raw);
  if (!mRgba) throw new Error(`unparsed ${name} = ${raw}`);
  const trip = mRgba[1].split(',').map((s) => Number(s.trim())) as RGB;
  const a = Number(mRgba[2]);
  return trip.map((c, i) => Math.round(c * a + bg[i] * (1 - a))) as RGB;
}

describe('shared layer WCAG', () => {
  const css = readCss();
  const base = vars(block(css, ':root'));
  const navy: RGB = [10, 10, 10];
  const paper: RGB = [245, 245, 247];

  it('тёмная база: текст 7+, faint/акцент 4.5+', () => {
    expect(ratio(paint(base, 'text', navy), navy)).toBeGreaterThanOrEqual(7);
    expect(ratio(paint(base, 'text-faint', navy), navy)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(paint(base, 'accent', navy), navy)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(paint(base, 'accent-contrast', navy), paint(base, 'accent', navy))).toBeGreaterThanOrEqual(4.5);
  });

  it('светлая тема: текст 7+, dim/faint/акцент 4.5+, accent-ink на accent/accent-2 4.5+', () => {
    const light = { ...base, ...vars(block(css, '[data-theme="light"]')) };
    expect(ratio(paint(light, 'text', paper), paper)).toBeGreaterThanOrEqual(7);
    expect(ratio(paint(light, 'text-dim', paper), paper)).toBeGreaterThanOrEqual(4.5);
    // faint используется как текст 8–11 px (дневник/плеер/мобильность), не декор.
    expect(ratio(paint(light, 'text-faint', paper), paper)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(paint(light, 'accent', paper), paper)).toBeGreaterThanOrEqual(4.5);
    // Реальная пара light-темы для var(--accent-contrast, …) ink: белый на
    // --accent #006b45 (6.59:1) и --accent-2 #005a3a (8.32:1), а не тёмный
    // #06281c (~2.4:1 на --accent).
    expect(light['accent-contrast']).toBe('#ffffff');
    expect(ratio(paint(light, 'accent-contrast', paper), paint(light, 'accent', paper))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(paint(light, 'accent-contrast', paper), paint(light, 'accent-2', paper))).toBeGreaterThanOrEqual(4.5);
  });

  it('THEME V2 :root не перекрывает light-токены, светлый фон и поверхности заданы', () => {
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
    // Поздний блок THEME V2 обязан быть скоуплен на тёмные темы.
    expect(clean).not.toMatch(/(^|\})\s*:root\s*\{[^}]*--bg:\s*#050b16/);
    expect(clean).toMatch(
      /:root:not\(\[data-theme=['"]light['"]\]\):not\(\[data-apk-theme=['"]light['"]\]\)\s*\{[^}]*--bg:\s*#050b16/,
    );
    expect(clean).toMatch(/\[data-theme=['"]light['"]\] body\s*\{[^}]*#f5f5f7/);
    expect(clean).toMatch(/\[data-theme=['"]light['"]\] \.tabs\s*\{[^}]*rgba\(255, 255, 255/);
    // Симуляция каскада для html[data-theme='light']: :root без :not не матчится
    // после скоупа, поэтому побеждают светлые значения из [data-theme='light'].
    const lightOnly = { ...base, ...vars(block(css, '[data-theme="light"]')) };
    expect(lightOnly['bg']).toBe('#f5f5f7');
    expect(lightOnly['bg-primary']).toBe('#f5f5f7');
    expect(lightOnly['text']).toBe('#1d1d1f');
    expect(lightOnly['card-bg']).toBe('#ffffff');
    expect(lightOnly['accent']).toBe('#006b45');
    expect(lightOnly['accent-contrast']).toBe('#ffffff');
  });

  it('APK light: токены из styles-native.css держат AA на светлом фоне', () => {
    const native = fs.readFileSync(path.join(process.cwd(), 'src', 'styles-native.css'), 'utf-8');
    const apkLight = vars(block(native, "html.app-native[data-apk-theme='light']"));
    const apkPaper: RGB = [238, 242, 246]; // --bg светлой APK-темы
    expect(ratio(paint(apkLight, 'text', apkPaper), apkPaper)).toBeGreaterThanOrEqual(7);
    expect(ratio(paint(apkLight, 'text-dim', apkPaper), apkPaper)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(paint(apkLight, 'text-faint', apkPaper), apkPaper)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(paint(apkLight, 'accent', apkPaper), apkPaper)).toBeGreaterThanOrEqual(4.5);
  });

  it('::selection задан в обеих темах (не системный синий)', () => {
    expect(css).toContain('::selection');
    // Prettier нормализует кавычки селектора — принимаем оба варианта.
    expect(css.includes('[data-theme="light"] ::selection') || css.includes("[data-theme='light'] ::selection")).toBe(
      true,
    );
  });

  it('табличные цифры в статистике (без прыжков при обновлении)', () => {
    expect(css.replace(/\s+/g, ' ')).toContain('td, .stat-value, [data-stat]');
  });
});

describe('document lang', () => {
  it('setLocale синхронизирует <html lang> для скринридеров', async () => {
    const { setLocale, getLocale } = await import('../../data/interactions-labels');
    setLocale('en');
    expect(getLocale()).toBe('en');
    expect(document.documentElement.getAttribute('lang')).toBe('en');
    setLocale('ru');
    expect(document.documentElement.getAttribute('lang')).toBe('ru');
  });
});

describe('below-fold images', () => {
  const src = (p: string) => fs.readFileSync(path.join(process.cwd(), 'src', p), 'utf-8');
  it('списки/отчёты грузят фото лениво (hero — eager, не трогаем)', () => {
    for (const f of [
      'ui/screens/ReportsScreen.tsx',
      'ui/screens/ProfileScreen_v2/diaries/WeightDiary/PhotoTimeline.tsx',
    ]) {
      expect(src(f), f).toContain('loading="lazy"');
    }
  });
});
