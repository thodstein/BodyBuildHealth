/**
 * appearance-accent-light.test.ts — A-04 / A-05 сторожа темы APK:
 *  - themeMetaColor = --bg v2 для dark / amoled / light;
 *  - в светлой теме системный акцент НЕ пишет инлайн-переменные и не
 *    перекрывает табличный AA-акцент (#366b00);
 *  - возврат в тёмную тему восстанавливает сохранённый системный акцент.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  applyApkAccent,
  applyApkTheme,
  applySystemAccentFromDevice,
  clearSystemVars,
  contrastForHex,
  initApkAppearance,
  setApkAccent,
  setApkTheme,
  themeMetaColor,
  writeSystemVars,
  LIGHT_ACCENT,
} from '../appearance';

const SYSTEM_HEX = '#8b5cf6|#22d3ee';

function cleanDom() {
  try {
    const root = document.documentElement;
    root.removeAttribute('data-apk-theme');
    root.removeAttribute('data-apk-accent');
    root.removeAttribute('data-boot-theme');
    clearSystemVars();
  } catch {
    /* ignore */
  }
  try {
    document.querySelector('meta[name="theme-color"]')?.remove();
  } catch {
    /* ignore */
  }
}

describe('APK appearance v2: themeMetaColor и светлый акцент (A-04 / A-05)', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
    (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    cleanDom();
  });

  afterEach(() => {
    cleanDom();
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
    delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  });

  it('themeMetaColor = --bg v2: dark #0b0d11, amoled #000000, light #f3f1ec', () => {
    expect(themeMetaColor('')).toBe('#0b0d11');
    expect(themeMetaColor('amoled')).toBe('#000000');
    expect(themeMetaColor('light')).toBe('#f3f1ec');
    // Таблица стилей APK согласована с themeMetaColor и AA-акцентом света.
    const css = fs.readFileSync(path.join(process.cwd(), 'src/styles-native.css'), 'utf8');
    expect(css).toMatch(/html\.app-native:root:not\([^)]*\)[^{]*\{[^}]*-{2}bg:\s*#0b0d11/);
    expect(css).toMatch(/html\.app-native:root\[data-apk-theme='light'\]\s*\{[^}]*-{2}bg:\s*#f3f1ec/);
    expect(css).toMatch(/html\.app-native:root\[data-apk-theme='light'\]\s*\{[^}]*-{2}accent:\s*#366b00/);
    expect(LIGHT_ACCENT).toBe('#366b00');
  });

  it('system + light: инлайн --accent не пишется, действует табличный #366b00 (AA)', () => {
    localStorage.setItem('he_apk_theme_v1', 'light');
    localStorage.setItem('he_apk_accent_v1', 'system');
    localStorage.setItem('he_apk_system_hex_v1', SYSTEM_HEX);
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);

    expect(initApkAppearance()).toBe('light');
    expect(document.documentElement.getAttribute('data-apk-theme')).toBe('light');
    expect(meta.getAttribute('content')).toBe('#f3f1ec');
    const st = document.documentElement.style;
    expect(st.getPropertyValue('--accent')).toBe('');
    expect(st.getPropertyValue('--accent-rgb')).toBe('');
    expect(st.getPropertyValue('--accent-2')).toBe('');
    expect(st.getPropertyValue('--accent-contrast')).toBe('');

    // Прямой вызов writeSystemVars в light тоже не перекрывает таблицу.
    expect(writeSystemVars('#8b5cf6', '#22d3ee')).toBe(false);
    expect(st.getPropertyValue('--accent')).toBe('');
    applyApkAccent('system');
    expect(st.getPropertyValue('--accent')).toBe('');
  });

  it('светлый AA-акцент #366b00 на #f3f1ec действительно ≥ 4.5:1', () => {
    const lum = (hex: string): number => {
      const n = parseInt(hex.slice(1), 16);
      const ch = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
    };
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    expect(ratio(LIGHT_ACCENT, '#f3f1ec')).toBeGreaterThanOrEqual(4.5);
    const ink = contrastForHex(LIGHT_ACCENT);
    expect(['#f4f7ff', '#ffffff']).toContain(ink);
    expect(ratio(LIGHT_ACCENT, '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });

  it('system + dark: инлайн-палитра применяется; переключение в light снимает, обратно — возвращает', () => {
    localStorage.setItem('he_apk_accent_v1', 'system');
    localStorage.setItem('he_apk_system_hex_v1', SYSTEM_HEX);

    expect(initApkAppearance()).toBe('');
    const st = document.documentElement.style;
    expect(st.getPropertyValue('--accent')).toBe('#8b5cf6');
    expect(st.getPropertyValue('--accent-rgb')).toBe('139, 92, 246');
    expect(st.getPropertyValue('--accent-2')).toBe('#22d3ee');
    expect(st.getPropertyValue('--accent-contrast')).toBe(contrastForHex('#8b5cf6'));

    setApkTheme('light');
    expect(document.documentElement.getAttribute('data-apk-theme')).toBe('light');
    expect(st.getPropertyValue('--accent')).toBe('');
    expect(st.getPropertyValue('--accent-2')).toBe('');

    setApkTheme('');
    expect(document.documentElement.getAttribute('data-apk-theme')).toBeNull();
    expect(st.getPropertyValue('--accent')).toBe('#8b5cf6');
    expect(st.getPropertyValue('--accent-2')).toBe('#22d3ee');
  });

  it('любой сохранённый акцент в light не перекрывает #366b00 инлайном', () => {
    setApkTheme('light');
    setApkAccent('sky');
    const st = document.documentElement.style;
    expect(localStorage.getItem('he_apk_accent_v1')).toBe('sky');
    expect(document.documentElement.getAttribute('data-apk-accent')).toBe('sky');
    expect(st.getPropertyValue('--accent')).toBe('');
  });

  it('applySystemAccentFromDevice в светлой теме — false без записи инлайна', async () => {
    applyApkTheme('light');
    await expect(applySystemAccentFromDevice()).resolves.toBe(false);
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('');
  });

  it('вне native DOM не трогается (TG/web 1-в-1)', async () => {
    delete (window as unknown as { Capacitor?: unknown }).Capacitor;
    applyApkTheme('light');
    expect(document.documentElement.getAttribute('data-apk-theme')).toBeNull();
    await expect(applySystemAccentFromDevice()).resolves.toBe(false);
  });
});
