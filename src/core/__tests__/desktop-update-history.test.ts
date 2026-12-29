// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const history = require('../../../desktop/update-history.cjs');

const tempDirs: string[] = [];
async function makeTempDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'he-update-history-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.restoreAllMocks();
  for (const dir of tempDirs.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

describe('desktop/update-history: sanitizeHistoryEvent', () => {
  it('отклоняет не-объекты и события без допустимой phase', () => {
    for (const bad of [null, undefined, [], 'checking', 42, true]) {
      expect(history.sanitizeHistoryEvent(bad)).toBeNull();
    }
    expect(history.sanitizeHistoryEvent({})).toBeNull();
    expect(history.sanitizeHistoryEvent({ phase: 'weird' })).toBeNull();
    expect(history.sanitizeHistoryEvent({ phase: 'idle' })).toBeNull();
    expect(history.sanitizeHistoryEvent({ phase: 123 })).toBeNull();
    for (const phase of [
      'checking',
      'available',
      'downloading',
      'verifying',
      'ready',
      'installing',
      'installed',
      'up-to-date',
      'error',
      'info',
    ]) {
      expect(history.sanitizeHistoryEvent({ phase })?.phase).toBe(phase);
    }
  });

  it('оставляет только разрешённые поля, чистит installerName/message/bytes/at', () => {
    const now = 1_700_000_000_123;
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const event = history.sanitizeHistoryEvent({
      at: 1_700_000_000_000,
      phase: 'downloading',
      fromVersion: '3.0.54',
      latestVersion: '3.0.55',
      errorCode: 'disk-space',
      signatureStatus: 'valid',
      installerName: 'C:\\Users\\secret\\Downloads\\HealthEngine-Setup-3.0.55-windows-x64.exe',
      bytes: 12345.9,
      message: '  Загрузка\n  началась\t\u0007  ',
      token: 'secret',
      installerPath: 'C:\\secret\\path.exe',
      nested: { a: 1 },
    });
    expect(event).toEqual({
      at: 1_700_000_000_000,
      phase: 'downloading',
      fromVersion: '3.0.54',
      latestVersion: '3.0.55',
      errorCode: 'disk-space',
      signatureStatus: 'valid',
      installerName: 'HealthEngine-Setup-3.0.55-windows-x64.exe',
      bytes: 12345,
      message: 'Загрузка началась',
    });
    expect(Object.keys(event)).toEqual([
      'at',
      'phase',
      'fromVersion',
      'latestVersion',
      'errorCode',
      'signatureStatus',
      'installerName',
      'bytes',
      'message',
    ]);
    expect(history.sanitizeHistoryEvent({ phase: 'info' })).toEqual({
      at: now,
      phase: 'info',
      fromVersion: '',
      latestVersion: '',
      errorCode: '',
      signatureStatus: '',
      installerName: '',
      bytes: 0,
      message: '',
    });
  });

  it('обрезает длины, битые поля заменяет безопасными значениями', () => {
    const now = 1_700_000_000_456;
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const event = history.sanitizeHistoryEvent({
      at: 'bad',
      phase: 'info',
      fromVersion: 'v'.repeat(100),
      latestVersion: 123,
      errorCode: 'Disk Space!',
      signatureStatus: 'weird',
      installerName: 'x'.repeat(400),
      bytes: -5,
      message: 'm'.repeat(500),
    });
    expect(event.at).toBe(now);
    expect(event.fromVersion).toHaveLength(64);
    expect(event.latestVersion).toBe('');
    expect(event.errorCode).toBe('');
    expect(event.signatureStatus).toBe('');
    expect(event.installerName).toHaveLength(260);
    expect(event.bytes).toBe(0);
    expect(event.message).toHaveLength(300);

    expect(history.sanitizeHistoryEvent({ phase: 'error', at: -1 }).at).toBe(now);
    expect(history.sanitizeHistoryEvent({ phase: 'error', at: Number.NaN }).at).toBe(now);
    expect(history.sanitizeHistoryEvent({ phase: 'error', bytes: Number.POSITIVE_INFINITY }).bytes).toBe(0);
    expect(history.sanitizeHistoryEvent({ phase: 'error', bytes: '100' }).bytes).toBe(0);
    expect(history.sanitizeHistoryEvent({ phase: 'error', signatureStatus: 'Valid' }).signatureStatus).toBe('valid');
    expect(history.sanitizeHistoryEvent({ phase: 'error', signatureStatus: 'bad' }).signatureStatus).toBe('');
    expect(history.sanitizeHistoryEvent({ phase: 'error', errorCode: 'timeout' }).errorCode).toBe('timeout');
    expect(history.sanitizeHistoryEvent({ phase: 'error', errorCode: 'bad code!' }).errorCode).toBe('');
    expect(history.sanitizeHistoryEvent({ phase: 'error', installerName: '/a/b/../' }).installerName).toBe('');
    expect(history.sanitizeHistoryEvent({ phase: 'error', installerName: 'C:\\a\\..\\' }).installerName).toBe('');
    expect(history.sanitizeHistoryEvent({ phase: 'error', installerName: 'C:\\a\\.' }).installerName).toBe('');
    expect(
      history.sanitizeHistoryEvent({ phase: 'error', installerName: 'x/HealthEngine-Setup-1.exe' }).installerName,
    ).toBe('HealthEngine-Setup-1.exe');
  });
});

describe('desktop/update-history: запись и чтение', () => {
  it('appendHistory/readHistory: roundtrip, порядок oldest→newest, вложенный каталог', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'nested', 'update-history.json');
    expect(history.readHistory(file)).toEqual([]);

    const events = [
      { at: 1000, phase: 'checking', fromVersion: '3.0.54' },
      {
        at: 2000,
        phase: 'available',
        latestVersion: '3.0.55',
        installerName: 'C:\\Temp\\HealthEngine-Setup-3.0.55-windows-x64.exe',
      },
      { at: 3000, phase: 'error', errorCode: 'network', message: 'Ошибка сети', secret: 'x' },
    ];
    let last: any = null;
    for (const event of events) {
      last = history.appendHistory(file, event);
      expect(Array.isArray(last)).toBe(true);
    }
    expect(last).toHaveLength(3);
    const read = history.readHistory(file);
    expect(read.map((e: any) => e.phase)).toEqual(['checking', 'available', 'error']);
    expect(read[0]).toEqual({
      at: 1000,
      phase: 'checking',
      fromVersion: '3.0.54',
      latestVersion: '',
      errorCode: '',
      signatureStatus: '',
      installerName: '',
      bytes: 0,
      message: '',
    });
    expect(read[1].installerName).toBe('HealthEngine-Setup-3.0.55-windows-x64.exe');
    expect(read[2]).not.toHaveProperty('secret');
    expect(JSON.parse(await fs.readFile(file, 'utf8'))).toEqual(read);
  });

  it('readHistory читает JSONL и пропускает битые строки', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'history.jsonl');
    const lines = [
      JSON.stringify({ at: 10, phase: 'checking' }),
      'not-json',
      JSON.stringify({ at: 20, phase: 'bogus' }),
      '',
      JSON.stringify({ at: 30, phase: 'ready', latestVersion: '3.0.55', extra: 1 }),
      JSON.stringify({ at: 40, phase: 'installing', unknown: true }),
    ];
    await fs.writeFile(file, `\uFEFF${lines.join('\r\n')}\n`, 'utf8');
    const read = history.readHistory(file);
    expect(read.map((e: any) => [e.at, e.phase])).toEqual([
      [10, 'checking'],
      [30, 'ready'],
      [40, 'installing'],
    ]);
    expect(read[1]).not.toHaveProperty('extra');
    expect(read[2]).not.toHaveProperty('unknown');
  });

  it('readHistory сортирует по at oldest→newest и применяет maxEntries', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'history.json');
    const items = [
      { at: 300, phase: 'verifying' },
      { at: 100, phase: 'checking' },
      { at: 200, phase: 'available' },
      { at: 400, phase: 'ready' },
      { at: 500, phase: 'installing' },
    ];
    await fs.writeFile(file, JSON.stringify(items), 'utf8');
    expect(history.readHistory(file).map((e: any) => e.at)).toEqual([100, 200, 300, 400, 500]);
    expect(history.readHistory(file, { maxEntries: 2 }).map((e: any) => e.at)).toEqual([400, 500]);
    expect(history.readHistory(file, { maxEntries: 0 })).toEqual([]);
    expect(history.readHistory(file, null)).toHaveLength(5);
  });

  it('appendHistory ограничивает maxEntries, оставляя новейшие', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'history.json');
    for (let i = 1; i <= 5; i += 1) {
      const updated = history.appendHistory(file, { at: i * 1000, phase: 'info', message: `e${i}` }, { maxEntries: 3 });
      expect(updated).toHaveLength(Math.min(i, 3));
    }
    const read = history.readHistory(file);
    expect(read.map((e: any) => e.message)).toEqual(['e3', 'e4', 'e5']);
    expect(history.readHistory(file, { maxEntries: 2 }).map((e: any) => e.message)).toEqual(['e4', 'e5']);

    const updated = history.appendHistory(file, { at: 6000, phase: 'info', message: 'e6' }, { maxEntries: 2 });
    expect(updated.map((e: any) => e.message)).toEqual(['e5', 'e6']);
    expect(history.readHistory(file).map((e: any) => e.message)).toEqual(['e5', 'e6']);
  });
});

describe('desktop/update-history: устойчивость к ошибкам', () => {
  it('readHistory: отсутствующий файл, битый JSON, не-массив, мусорные элементы', async () => {
    const dir = await makeTempDir();
    const missing = path.join(dir, 'missing.json');
    expect(history.readHistory(missing)).toEqual([]);
    expect(history.readHistory('')).toEqual([]);
    expect(history.readHistory(null)).toEqual([]);
    expect(history.readHistory(123)).toEqual([]);

    const file = path.join(dir, 'bad.json');
    await fs.writeFile(file, '{bad json', 'utf8');
    expect(history.readHistory(file)).toEqual([]);

    await fs.writeFile(file, 'not json at all', 'utf8');
    expect(history.readHistory(file)).toEqual([]);

    await fs.writeFile(file, JSON.stringify({ phase: 'ready' }), 'utf8');
    expect(history.readHistory(file).map((e: any) => e.phase)).toEqual(['ready']);

    await fs.writeFile(file, JSON.stringify('just-a-string'), 'utf8');
    expect(history.readHistory(file)).toEqual([]);

    await fs.writeFile(
      file,
      JSON.stringify([null, 1, 'x', [], { phase: 'nope' }, { at: 5, phase: 'available' }]),
      'utf8',
    );
    const read = history.readHistory(file);
    expect(read).toHaveLength(1);
    expect(read[0]).toMatchObject({ at: 5, phase: 'available' });

    expect(history.readHistory(dir)).toEqual([]);
  });

  it('appendHistory не бросает при ошибках записи и возвращает null', async () => {
    const dir = await makeTempDir();
    const blocker = path.join(dir, 'blocker');
    await fs.writeFile(blocker, 'x', 'utf8');
    expect(history.appendHistory(path.join(blocker, 'sub', 'history.json'), { phase: 'info' })).toBeNull();
    expect(await fs.readdir(dir)).toEqual(['blocker']);

    const targetDir = path.join(dir, 'as-dir');
    await fs.mkdir(targetDir, { recursive: true });
    expect(history.appendHistory(targetDir, { phase: 'info' })).toBeNull();
    expect((await fs.readdir(dir)).sort()).toEqual(['as-dir', 'blocker']);
    expect(await fs.readdir(targetDir)).toEqual([]);

    const file = path.join(dir, 'history.json');
    expect(history.appendHistory('', { phase: 'info' })).toBeNull();
    expect(history.appendHistory(null, { phase: 'info' })).toBeNull();
    expect(history.appendHistory(file, { phase: 'bogus' })).toBeNull();
    expect(history.appendHistory(file, null)).toBeNull();
    await expect(fs.access(file)).rejects.toThrow();
  });

  it('appendHistory восстанавливается после повреждённого файла', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'history.json');
    await fs.writeFile(file, '{corrupt', 'utf8');
    const updated = history.appendHistory(file, { at: 500, phase: 'checking' });
    expect(updated).toHaveLength(1);
    expect(updated[0]).toMatchObject({ at: 500, phase: 'checking' });
    expect(history.readHistory(file)).toHaveLength(1);
  });
});

describe('desktop/update-history: publicHistory', () => {
  it('отдаёт новейшие первыми, только публичные поля, соблюдает limit', () => {
    const raw = [
      { at: 100, phase: 'checking', token: 'secret' },
      {
        at: 300,
        phase: 'ready',
        installerName: 'C:\\Users\\x\\HealthEngine-Setup-3.0.55-windows-x64.exe',
        extra: true,
      },
      { at: 200, phase: 'error', errorCode: 'disk-space', message: 'Мало места' },
      { phase: 'bogus', at: 400 },
      null,
      { at: 500, phase: 'installing' },
    ];
    const pub = history.publicHistory(raw, { limit: 3 });
    expect(pub.map((e: any) => e.at)).toEqual([500, 300, 200]);
    expect(pub.map((e: any) => e.phase)).toEqual(['installing', 'ready', 'error']);
    for (const item of pub) {
      expect(Object.keys(item)).toEqual([
        'at',
        'phase',
        'fromVersion',
        'latestVersion',
        'errorCode',
        'signatureStatus',
        'installerName',
        'bytes',
        'message',
      ]);
    }
    expect(pub[1].installerName).toBe('HealthEngine-Setup-3.0.55-windows-x64.exe');
    expect(pub[1]).not.toHaveProperty('extra');
    expect(pub[0]).not.toHaveProperty('token');
  });

  it('limit по умолчанию 12, не-массив/limit<=0 -> []', () => {
    const list = Array.from({ length: 20 }, (_, i) => ({ at: (i + 1) * 100, phase: 'info' }));
    const pub = history.publicHistory(list);
    expect(pub).toHaveLength(12);
    expect(pub[0].at).toBe(2000);
    expect(pub[11].at).toBe(900);
    expect(history.publicHistory(null)).toEqual([]);
    expect(history.publicHistory('x')).toEqual([]);
    expect(history.publicHistory(list, { limit: 0 })).toEqual([]);
    expect(history.publicHistory(list, { limit: -3 })).toEqual([]);
    expect(history.publicHistory(list, null)).toHaveLength(12);
  });
});
