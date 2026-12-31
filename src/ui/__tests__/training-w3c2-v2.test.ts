/**
 * training-w3c2-v2.test.ts — гард волны 19 / UI-W3c-2:
 *  - проведение тренировки (exec-hub) на токенах v2 и --heat-0…4;
 *  - дневник (diary-tokens / TrainingDiaryHub) без инлайн-белого и легаси-акцентов,
 *    палитра категорий — --chart-N, кегль ≥9px;
 *  - Pulse Console (таймеры) — один слой градиента и AA-текст на тёмной обложке;
 *  - слой светлой темы дневника §127.20 (web + APK) и поверхности APK §127.20;
 *  - APK light accent #366b00 (AA на акцентных подложках).
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');
const EXEC = read('src/ui/screens/TrainingScreen_parts/exec-hub/exec-styles.ts');
const DIARY_TOKENS = read('src/ui/screens/TrainingScreen_parts/diary-tokens.ts');
const DIARY_HUB = read('src/ui/screens/TrainingScreen_parts/TrainingDiaryHub.tsx');
const WEB_CSS = read('src/styles.css');
const NATIVE_CSS = read('src/styles-native.css');

describe('UI-W3c-2 — проведение тренировки на v2', () => {
  it('exec-styles: ink/surface/rule/heat-токены, без rgba(255,255,255) и accentRgb', () => {
    for (const s of [
      "EXEC_TEXT = 'var(--ink)'",
      "EXEC_MUTED = 'var(--ink-dim)'",
      "EXEC_FAINT = 'var(--ink-faint)'",
      "EXEC_ACCENT = 'var(--accent)'",
      "background: 'var(--surface-1)'",
      "background: 'var(--surface-2)'",
      "color: 'var(--accent-contrast)'",
      "background: 'var(--accent)'",
      "'var(--heat-0)'",
      "'var(--heat-4)'",
    ]) {
      expect(EXEC, s).toContain(s);
    }
    expect(EXEC).not.toMatch(/rgba\(255,\s*255,\s*255/);
    expect(EXEC).not.toContain('accentRgb');
  });
});

describe('UI-W3c-2 — дневник на v2', () => {
  it('diary-tokens: карточки/инпуты/кнопки на токенах, палитра --chart-N', () => {
    for (const s of [
      "ACCENT = 'var(--accent)'",
      "DIM = 'var(--ink)'",
      "chest: 'var(--chart-1)'",
      "arms: 'var(--chart-5)'",
      "background: 'var(--surface-1)'",
      "background: 'var(--surface-2)'",
      "border: '1px solid var(--rule)'",
      "color: 'var(--accent-contrast)'",
      "color: 'var(--ink-dim)'",
    ]) {
      expect(DIARY_TOKENS, s).toContain(s);
    }
    expect(DIARY_TOKENS).not.toContain('#18181b');
  });

  it('TrainingDiaryHub: без rgba(255,255,255), кегль ≥9, навигация на --chart/--accent', () => {
    expect(DIARY_HUB).not.toMatch(/rgba\(255, ?255, ?255/);
    expect(DIARY_HUB).not.toMatch(/fontSize: 8\b/);
    for (const s of [
      "color: 'var(--accent)'",
      "activeColor: 'var(--accent-contrast)'",
      "color: 'var(--chart-11)'",
      "'var(--chart-6)'",
      "background: 'var(--surface-1)'",
    ]) {
      expect(DIARY_HUB, s).toContain(s);
    }
    expect(DIARY_HUB).not.toContain('#22d3ee');
  });

  it('стили дневника: слой светлой темы §127.20 (web + APK) и APK-поверхности §127.20', () => {
    const webIdx = WEB_CSS.indexOf('127.20. Волна 19 / UI-W3c-2');
    expect(webIdx).toBeGreaterThan(0);
    const webBlock = WEB_CSS.slice(webIdx);
    expect(webBlock).toContain("html[data-theme='light'] .hub-diary [style*='color: rgb(255, 255, 255)']");
    expect(webBlock).toContain(
      "html.app-native[data-apk-theme='light'] .hub-diary [style*='color: rgb(255, 255, 255)']",
    );
    expect(webBlock).toContain(".hub-diary [style*='font-size: 8']");
    expect(webBlock).toContain("html[data-theme='light'] .hub-diary [style*='color: rgb(96, 165, 250)']");

    const nativeIdx = NATIVE_CSS.indexOf('127.20. Волна 19 / UI-W3c-2');
    expect(nativeIdx).toBeGreaterThan(0);
    const nativeBlock = NATIVE_CSS.slice(nativeIdx);
    expect(nativeBlock).toContain('html.app-native .training-screen .card');
    expect(nativeBlock).toContain('html.app-native .hub-diary .td-today');
    expect(nativeBlock).toContain('html.app-native .hub-diary .td-subnav');
    expect(nativeBlock).toContain('html.app-native .train-quickentry');
    expect(nativeBlock).toContain('background: var(--surface-1, #12151c) !important');
    expect(nativeBlock).not.toContain('rgba(21, 38, 66');
  });
});

describe('UI-W3c-2 — токены и таймеры', () => {
  it('--chart-1…12 и --heat-0…4 есть в v2 dark и light (web) и в APK dark/light', () => {
    expect((WEB_CSS.match(/--chart-1:/g) || []).length).toBe(2);
    expect((WEB_CSS.match(/--heat-4:/g) || []).length).toBe(2);
    expect((NATIVE_CSS.match(/--chart-1:/g) || []).length).toBe(2);
    expect((NATIVE_CSS.match(/--heat-4:/g) || []).length).toBe(2);
    // светлые значения отличаются от тёмных
    expect((WEB_CSS.match(/--chart-11: #0e7490;/g) || []).length).toBe(1);
    expect((WEB_CSS.match(/--chart-11: #22d3ee;/g) || []).length).toBe(1);
  });

  it('Pulse Console hero: один слой градиента, eyebrow ≥ 0.66; mh-sky AA', () => {
    const heroIdx = WEB_CSS.indexOf('.tt-hero {');
    expect(heroIdx).toBeGreaterThan(0);
    const hero = WEB_CSS.slice(heroIdx, heroIdx + 1200);
    expect(hero).not.toContain('radial-gradient');
    expect(hero).toContain('linear-gradient(160deg, #121a1f 0%, #0b0e12 60%, #07090c 100%)');
    expect(WEB_CSS).toContain('color: rgba(255, 255, 255, 0.66);');
    expect(WEB_CSS).toContain('--mh-sky: #075985;');
  });

  it('APK light accent #366b00 (вместо #3a7300) во всех токенах темы', () => {
    const i = NATIVE_CSS.lastIndexOf('--accent: #366b00;');
    expect(i).toBeGreaterThan(0);
    const block = NATIVE_CSS.slice(i, i + 1200);
    expect(block).not.toContain('#3a7300');
    expect(block).toContain('--accent-rgb: 54, 107, 0;');
    expect(block).toContain('--accent-soft: rgba(54, 107, 0, 0.12);');
    expect(block).toContain('linear-gradient(135deg, #366b00 0%, #006b45 100%)');
  });
});
