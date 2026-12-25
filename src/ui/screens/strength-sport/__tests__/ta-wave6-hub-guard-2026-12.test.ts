/**
 * ta-wave6-hub-guard-2026-12.test.ts — паритет APK-guard на хабы диагностики
 * ТА/стронга (Волна 6): Rust-гард (`tools/he-verify/src/apk_markers.rs`,
 * запускается через `npm run verify:apk-design`) сканирует оба хаба тем же
 * SS_HOSTILE, держит mustContain на core/apk-share, а в самих хабах нет
 * hostile-вызовов в не-комментарных строках и нет URL.createObjectURL.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../../../..');
const GUARD = readFileSync(resolve(ROOT, 'tools/he-verify/src/apk_markers.rs'), 'utf8');

const HUBS = [
  { path: 'src/ui/screens/TrainingScreen_parts/WLDiagnosticsHub.tsx', label: 'ТА' },
  { path: 'src/ui/screens/TrainingScreen_parts/StrongmanDiagnosticsHub.tsx', label: 'стронг' },
] as const;

const SHARED_NEEDLES = ['printHtmlApk', 'saveTextFileApk', 'saveCsvApk', 'shareOutcomeLabel'] as const;

const HOSTILE: Array<[RegExp, string]> = [
  [/a\.download\s*=/, '<a download>'],
  [/window\.open\s*\(/, 'window.open('],
  [/window\.print\s*\(/, 'window.print('],
  [/<select[\s>]/, 'нативный <select>'],
  [/type=\{?["']checkbox["']/, 'checkbox'],
  [/navigator\.clipboard\.writeText/, 'clipboard.writeText'],
  [/window\.confirm\s*\(/, 'window.confirm('],
  [/setAttribute\(\s*['"]download['"]/, 'setAttribute download'],
];

describe('Волна 6: APK-guard хабов диагностики ТА/стронга', () => {
  it('Rust-гард сканирует оба хаба через ss_hub_files', () => {
    expect(GUARD).toContain('let ss_hub_files = [');
    for (const hub of HUBS) expect(GUARD, hub.label).toContain(`"${hub.path}"`);
    expect(GUARD).toMatch(/ss_files\.extend\(ss_hub_files\.iter\(\)/);
  });

  it('Rust-гард держит mustContain на оба хаба (4 вызова apk-share)', () => {
    for (const hub of HUBS) {
      for (const needle of SHARED_NEEDLES) {
        // hub path + needle присутствуют в таблице маркеров (и путь — в ss_hub_files)
        const occurrences = GUARD.split(`"${hub.path}"`).length - 1;
        expect(occurrences, `${hub.label}: путь хаба в ss_hub_files + 4 маркерах`).toBeGreaterThanOrEqual(5);
        expect(GUARD, `${hub.label}: ${needle}`).toContain(`"${needle}"`);
      }
    }
    // 7e-SS проверяет код без комментариев: strip_code_comments + code.contains(needle)
    expect(GUARD).toContain('fn strip_code_comments');
    expect(GUARD).toContain('if !code.contains(needle)');
    expect(GUARD).toMatch(/\(\?m\)\^\\s\*\/\/\.\*\$/);
  });

  for (const hub of HUBS) {
    it(`${hub.label}: импорт core/apk-share и реальные вызовы printHtmlApk/saveTextFileApk/saveCsvApk/shareOutcomeLabel`, () => {
      const src = readFileSync(resolve(ROOT, hub.path), 'utf8');
      expect(src).toContain("from '../../../core/apk-share'");
      expect(src).toMatch(/import \{[^}]*printHtmlApk[^}]*\} from '\.\.\/\.\.\/\.\.\/core\/apk-share'/);
      expect(src).toContain('printHtmlApk(');
      expect(src).toContain('saveTextFileApk(');
      expect(src).toContain('saveCsvApk(');
      expect(src).toContain('shareOutcomeLabel(');
    });

    it(`${hub.label}: в не-комментарных строках нет hostile-паттернов и URL.createObjectURL`, () => {
      const src = readFileSync(resolve(ROOT, hub.path), 'utf8');
      expect(src).not.toContain('URL.createObjectURL');
      const lines = src.split(/\r?\n/);
      const codeLines = lines
        .map((line, i) => ({ line, no: i + 1 }))
        .filter(({ line }) => !/^\s*(\*|\/\/|\/\*)/.test(line));
      for (const [re, label] of HOSTILE) {
        const hits = codeLines.filter(({ line }) => re.test(line));
        expect(
          hits.map((h) => `${h.no}: ${h.line.trim().slice(0, 80)}`),
          `${hub.label}: ${label}`,
        ).toEqual([]);
      }
      expect(codeLines.some(({ line }) => /\.open\(\)\s*\.\s*print\(/.test(line))).toBe(false);
    });
  }
});
