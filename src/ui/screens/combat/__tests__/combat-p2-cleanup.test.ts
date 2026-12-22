/**
 * combat-p2-cleanup.test.ts — guard'ы P2: новые combat-UI файлы без нативных
 * контролов и браузерных API, удалённые мёртвые токены CombatUI.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../../../..');
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');

const NEW_UI_FILES = [
  'cb-ped-picker.tsx',
  'cb-advanced-controls.tsx',
  'cb-presets.tsx',
  'cb-fight-journal-card.tsx',
  'cb-ready-library.tsx',
  'cb-why-panel.tsx',
  'cb-ped-context.tsx',
];

describe('P2 cleanup: новые UI-файлы без нативных контролов и браузерных API', () => {
  for (const f of NEW_UI_FILES) {
    it(`${f}: нет <select>/checkbox/confirm/download/open/clipboard/window.print`, () => {
      const src = read(`src/ui/screens/combat/${f}`);
      expect(src, f).not.toMatch(/<select[\s>]/);
      expect(src, f).not.toContain('type="checkbox"');
      expect(src, f).not.toContain("type='checkbox'");
      expect(src, f).not.toContain('window.confirm');
      expect(src, f).not.toContain('a.download');
      expect(src, f).not.toContain('window.open');
      expect(src, f).not.toContain('navigator.clipboard.writeText');
      expect(src, f).not.toContain('window.print');
    });
  }

  it('CombatUI.tsx: мёртвые SURFACE_1/SURFACE_2/BORDER_SUBTLE удалены, TEXT_1/2/3 сохранены', () => {
    const ui = read('src/ui/screens/combat/CombatUI.tsx');
    expect(ui).not.toMatch(/\bSURFACE_1\b/);
    expect(ui).not.toMatch(/\bSURFACE_2\b/);
    expect(ui).not.toMatch(/\bBORDER_SUBTLE\b/);
    expect(ui).toMatch(/export const TEXT_1/);
    expect(ui).toMatch(/export const TEXT_2/);
    expect(ui).toMatch(/export const TEXT_3/);
  });
});
