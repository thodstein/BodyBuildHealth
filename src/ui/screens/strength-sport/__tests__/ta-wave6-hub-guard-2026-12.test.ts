/**
 * ta-wave6-hub-guard-2026-12.test.ts — паритет APK-guard на хабы диагностики
 * ТА/стронга (Волна 6): check-apk-markers сканирует оба хаба тем же SS_HOSTILE,
 * держит mustContain на core/apk-share, а в самих хабах нет hostile-вызовов
 * в не-комментарных строках и нет URL.createObjectURL.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../../../..');
const GUARD = readFileSync(resolve(ROOT, 'scripts/check-apk-markers.mjs'), 'utf8');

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
  it('check-apk-markers сканирует оба хаба через SS_HOSTILE_FILES', () => {
    expect(GUARD).toContain('const SS_HUB_FILES = [');
    for (const hub of HUBS) expect(GUARD, hub.label).toContain(`'${hub.path}'`);
    expect(GUARD).toMatch(/SS_HOSTILE_FILES[\s\S]{0,600}\.\.\.SS_HUB_FILES/);
  });

  it('check-apk-markers держит mustContain на оба хаба (4 вызова apk-share)', () => {
    for (const hub of HUBS) {
      for (const needle of SHARED_NEEDLES) {
        expect(GUARD, `${hub.label}: mustContain ${needle}`).toContain(`['${hub.path}', '${needle}',`);
      }
    }
    // 7e-SS проверяет код без комментариев: mustContain вынесен в общий цикл с code.includes
    expect(GUARD).toContain(
      'if (!code.includes(needle)) fails.push(`MISS ss apk ${label} (code, not comments): ${file}`);',
    );
    expect(GUARD).toContain(".replace(/^\\s*\\/\\/.*$/gm, '')");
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
