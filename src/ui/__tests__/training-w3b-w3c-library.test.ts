/**
 * training-w3b-w3c-library.test.ts — гард волны 19:
 *  W3b — Ledger-студии (TrainingStudio.css) на токенах v2, заголовки без
 *        легаси-градиента `.training-screen h1/h2`;
 *  W3c — Библиотека: library-zone.css на алиасах v2 (--ink/--surface/--rule),
 *        light-переопределения pink/violet/amber для web и APK, фазовые цвета
 *        арм-цикла — непрозрачные AA-тона, звёзды избранного — NativeIcon,
 *        APK-оверрайды §127.19 на токенах v2.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string, base = process.cwd()) => fs.readFileSync(path.join(base, p), 'utf8');
const TRAINING = 'src/ui/screens/TrainingScreen_parts';
const STUDIO_CSS = read(`${TRAINING}/TrainingStudio.css`);
const LIBRARY_CSS = read(`${TRAINING}/library-zone.css`);
const CYCLE_CATALOG = read(`${TRAINING}/CycleCatalog.tsx`);
const ROBOT_CSS = read('src/styles.css');
const NATIVE_CSS = read('src/styles-native.css');

describe('UI-W3b — Ledger-студии на v2', () => {
  it('токены .tstudio берутся из v2 (--ink/--ink-dim/--rule/--font-display/--font-ui)', () => {
    for (const token of [
      '--ts-text: var(--ink',
      '--ts-dim: var(--ink-dim',
      '--ts-surface: var(--surface-1',
      '--ts-surface-2: var(--surface-2',
      '--ts-rule: var(--rule',
      '--ts-rule-strong: var(--rule-strong',
      '--ts-display: var(--font-display',
      '--ts-sans: var(--font-ui',
      '--ts-signal: var(--warn',
    ]) {
      expect(STUDIO_CSS, token).toContain(token);
    }
    expect(STUDIO_CSS).not.toContain('--ts-surface: #091222');
  });

  it('заголовки студий сбрасывают легаси-градиент .training-screen h1/h2 во всех темах', () => {
    const idx = STUDIO_CSS.indexOf('.training-screen .tstudio :is(h1, h2)');
    expect(idx).toBeGreaterThan(0);
    const block = STUDIO_CSS.slice(idx, idx + 520);
    expect(block).toContain('background-image: none !important');
    expect(block).toContain('-webkit-background-clip: border-box !important');
    expect(block).toContain('-webkit-text-fill-color: currentColor !important');
    expect(block).toContain('color: var(--ts-text)');
  });
});

describe('UI-W3c — Библиотека на v2', () => {
  it('library-zone.css: алиасы v2 вместо тёмной палитры зоны и без двойных */ в комментариях', () => {
    for (const token of [
      '--lz-text: var(--ink',
      '--lz-text-2: var(--ink-dim',
      '--lz-text-3: var(--ink-faint',
      '--lz-surface: var(--surface-1',
      '--lz-surface-2: var(--surface-2',
      '--lz-surface-3: var(--surface-3',
      '--lz-border: var(--rule',
      '--lz-border-strong: var(--rule-strong',
      '--lz-danger: var(--danger',
      '--lz-warning: var(--warn',
      '--lz-success: var(--ok',
      '--lz-info: var(--info',
      '-lz-pink: #be185d',
      '--lz-violet: #6d28d9',
      '--lz-amber: #8a5a00',
    ]) {
      expect(LIBRARY_CSS, token).toContain(token.replace(/-lz-pink/, '--lz-pink'));
    }
    expect(LIBRARY_CSS).toContain("[data-theme='light'] :is(.train-library, .train-exlabcatalog)");
    expect(LIBRARY_CSS).toContain("html.app-native[data-apk-theme='light'] :is(.train-library, .train-exlabcatalog)");
    // Незакрытый комментарий (`*/` внутри `--ink*/...`) ломал парсинг правил ниже.
    expect(LIBRARY_CSS).not.toMatch(/--ink\*\/|--surface-\*\/|--rule\*/);
  });

  it('CycleCatalog: фазовые цвета непрозрачные (AA для белой литеры), звёзды — NativeIcon', () => {
    for (const color of ['#0b6e4f', '#8a5a00', '#b42318', '#1d4ed8']) {
      expect(CYCLE_CATALOG, color).toContain(color);
    }
    expect(CYCLE_CATALOG).not.toContain('rgba(0,230,138,0.55)');
    expect(CYCLE_CATALOG).toContain("import { NativeIcon } from '../../native/NativeIcons'");
    expect(CYCLE_CATALOG).toContain('<NativeIcon name="star" size={16} />');
    // Внутри кнопок избранного не осталось текстовой звезды-эмодзи.
    expect(CYCLE_CATALOG).not.toMatch(/className="lib-fav-btn"[\s\S]{0,400}>\s*⭐\s*</);
  });

  it('APK-оверрайды §127.19: solid-поверхности v2, активный сегмент и его span — accent-contrast', () => {
    const idx = NATIVE_CSS.indexOf('127.19. Волна 19 / UI-W3c');
    expect(idx).toBeGreaterThan(0);
    const block = NATIVE_CSS.slice(idx);
    expect(block).toContain('html.app-native .train-library .lib-card');
    expect(block).toContain('background: var(--surface-1, #12151c) !important');
    expect(block).toContain('background: var(--accent) !important');
    expect(block).toContain('color: var(--accent-contrast, #0a1a08) !important');
    expect(block).toContain("html.app-native .train-library .lib-seg button[data-active='true'] span");
    expect(block).not.toContain('rgba(21, 38, 66');
  });

  it('styles.css §127.19: заголовок зоны .tp-tabs-title сбрасывает легаси-градиент h2', () => {
    const idx = ROBOT_CSS.indexOf('.training-screen .tp-tabs-body .tp-tabs-title {');
    expect(idx).toBeGreaterThan(0);
    const block = ROBOT_CSS.slice(idx, idx + 620);
    expect(block).toContain('-webkit-background-clip: border-box !important');
    expect(block).toContain('-webkit-text-fill-color: currentColor !important');
    expect(block).toContain('color: var(--zone-tone');
  });
});
