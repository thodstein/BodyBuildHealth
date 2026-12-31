/**
 * profile-w2c-light-theme.test.ts — гард светлой темы .tool-screen (UI-W2c):
 * §127.17 в styles.css обязан маппить пастельные инлайн-цвета W2c-экранов
 * (бейджи/папки/подсказки/уведомления тренера) на тёмные AA-оттенки, а
 * первичные кнопки — на токен --accent-gradient; backdrop-filter в блоке запрещён.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const CSS = fs.readFileSync(path.join(process.cwd(), 'src', 'styles.css'), 'utf8');
const start = CSS.indexOf('127.17.');
const next = CSS.indexOf('127.18.', start);
const block = start >= 0 ? CSS.slice(start, next > start ? next : undefined) : '';

const REQUIRED_RGB = [
  'rgb(255, 255, 255)',
  'rgb(245, 158, 11)',
  'rgb(239, 68, 68)',
  'rgb(252, 165, 165)',
  'rgb(96, 165, 250)',
  'rgb(59, 130, 246)',
  'rgb(251, 207, 232)',
  'rgb(253, 230, 138)',
  'rgb(191, 219, 254)',
  'rgb(199, 210, 254)',
  'rgb(196, 181, 253)',
  'rgb(254, 202, 202)',
  'rgb(167, 243, 208)',
  'rgb(187, 247, 208)',
  'rgb(52, 211, 153)',
  'rgb(34, 197, 94)',
  'rgb(74, 222, 128)',
  'rgb(250, 204, 21)',
  'rgb(251, 191, 36)',
  'rgb(244, 114, 182)',
  'rgb(45, 212, 191)',
  'rgb(251, 146, 60)',
  'rgb(148, 163, 184)',
  'rgb(248, 113, 113)',
  'rgb(167, 139, 250)',
];

describe('UI-W2c — светлая тема .tool-screen (§127.17)', () => {
  it('блок §127.17 присутствует и маппит все пастельные инлайн-цвета (web + APK light)', () => {
    expect(block).not.toBe('');
    for (const rgb of REQUIRED_RGB) {
      const core = rgb.replace(/\)$/, '');
      expect(block, rgb).toContain(`color: ${core}`);
      const sel = (v: string) => `[style^='color: ${v}']`;
      expect(
        block.includes(`[data-theme='light'] .tool-screen ${sel(rgb)}`) ||
          block.includes(`[data-theme='light'] .tool-screen ${sel(core)}`),
        rgb + ' / web',
      ).toBe(true);
      expect(
        block.includes(`html.app-native[data-apk-theme='light'] .tool-screen ${sel(rgb)}`) ||
          block.includes(`html.app-native[data-apk-theme='light'] .tool-screen ${sel(core)}`),
        rgb + ' / apk',
      ).toBe(true);
    }
  });

  it('первичные кнопки используют токен --accent-gradient, а не сырой градиент', () => {
    expect(block).toContain('background: var(--accent-gradient');
    expect(block).not.toMatch(/background:\s*linear-gradient\(135deg,\s*#006b45,\s*#005a3a\)\s*!important/);
  });

  it('в §127.17 нет backdrop-filter и сырых акцентов #00e68a/#c9f73a', () => {
    expect(block).not.toMatch(/backdrop-filter/);
    expect(block).not.toMatch(/#00e68a|#c9f73a/i);
  });
});
