'use strict';

/**
 * diagnostics-crash.test.cjs — D-18: список локальных crash-дампов
 * userData/crashes и их отображение в диагностическом бандле.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { listCrashDumps, buildDiagnosticsBundle } = require('../diagnostics-log.cjs');

let tmpDir = '';
beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'he-crash-'));
});
afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('diagnostics-log: crash-дампы (D-18)', () => {
  it('listCrashDumps находит дампы (включая вложенные папки Crashpad) и сортирует по свежести', () => {
    const crashDir = path.join(tmpDir, 'crashes');
    fs.mkdirSync(path.join(crashDir, 'reports'), { recursive: true });
    const oldFile = path.join(crashDir, 'old.dmp');
    const newFile = path.join(crashDir, 'reports', 'new.dmp');
    fs.writeFileSync(oldFile, 'old');
    fs.writeFileSync(newFile, 'newer-content');
    const oldTime = new Date(2026, 0, 1, 12, 0, 0);
    const newTime = new Date(2026, 0, 2, 12, 0, 0);
    fs.utimesSync(oldFile, oldTime, oldTime);
    fs.utimesSync(newFile, newTime, newTime);

    const dumps = listCrashDumps(crashDir);
    expect(dumps).toHaveLength(2);
    expect(dumps[0]).toMatchObject({ file: 'reports/new.dmp', size: 13 });
    expect(dumps[1]).toMatchObject({ file: 'old.dmp', size: 3 });
    expect(dumps[0].modifiedAt).toBeGreaterThan(dumps[1].modifiedAt);
  });

  it('listCrashDumps безопасен для отсутствующего каталога и ограничивает выдачу', () => {
    expect(listCrashDumps(path.join(tmpDir, 'missing'))).toEqual([]);
    expect(listCrashDumps('')).toEqual([]);
    expect(listCrashDumps(null)).toEqual([]);
    const crashDir = path.join(tmpDir, 'many');
    fs.mkdirSync(crashDir, { recursive: true });
    for (let index = 0; index < 25; index += 1) {
      fs.writeFileSync(path.join(crashDir, `dump-${index}.dmp`), 'x');
    }
    expect(listCrashDumps(crashDir)).toHaveLength(20);
  });

  it('buildDiagnosticsBundle включает crashDumps из meta', () => {
    const dir = path.join(tmpDir, 'diagnostics');
    fs.mkdirSync(dir, { recursive: true });
    const bundle = buildDiagnosticsBundle(dir, {
      appVersion: '3.0.55',
      crashDumps: [{ file: 'reports/abc.dmp', size: 100, modifiedAt: 1 }],
    });
    expect(bundle).toContain('"crashDumps":[{"file":"reports/abc.dmp"');
  });
});
