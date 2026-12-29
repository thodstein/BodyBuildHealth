/**
 * desktop-reminder-sync-log.test.ts — персистентный статус и кольцевой журнал
 * фоновой синхронизации напоминаний Windows-версии (desktop/reminder-sync-log.cjs):
 * атомарная запись, устойчивое чтение, санитизация, лимит записей и публичный
 * статус для IPC.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

interface TaskStatus {
  version: number;
  lastSyncAt: number;
  ok: boolean;
  skipped: boolean;
  expected: number;
  registered: number;
  missing: number;
  error: string;
}

interface SyncLogEntry {
  at: number;
  ok: boolean;
  skipped: boolean;
  expected: number;
  registered: number;
  missing: number;
  error: string;
}

interface ReminderSyncLogModule {
  VERSION: number;
  STATUS_FILE: string;
  LOG_FILE: string;
  MAX_ERROR_CHARS: number;
  DEFAULT_MAX_ENTRIES: number;
  defaultStatus: () => TaskStatus;
  publicTaskStatus: (status: unknown) => TaskStatus;
  buildStatusFromResult: (result: unknown, nowMs?: number) => TaskStatus & { at: number };
  readStatus: (userDataDir: unknown) => TaskStatus;
  writeStatus: (userDataDir: unknown, status: unknown) => boolean;
  readSyncLog: (userDataDir: unknown) => SyncLogEntry[];
  appendSyncLog: (userDataDir: unknown, entry: unknown, options?: { maxEntries?: number }) => SyncLogEntry[] | null;
}

const syncLog = require('../../../desktop/reminder-sync-log.cjs') as ReminderSyncLogModule;

const {
  VERSION,
  STATUS_FILE,
  LOG_FILE,
  MAX_ERROR_CHARS,
  DEFAULT_MAX_ENTRIES,
  defaultStatus,
  publicTaskStatus,
  buildStatusFromResult,
  readStatus,
  writeStatus,
  readSyncLog,
  appendSyncLog,
} = syncLog;

const DEFAULT_STATUS: TaskStatus = {
  version: 1,
  lastSyncAt: 0,
  ok: false,
  skipped: false,
  expected: 0,
  registered: 0,
  missing: 0,
  error: '',
};

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'he-reminder-sync-log-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* уже удалён */
    }
  }
});

describe('desktop reminder-sync-log: статус', () => {
  it('1. константы и статус по умолчанию', () => {
    expect(VERSION).toBe(1);
    expect(STATUS_FILE).toBe('reminder-tasks-status.json');
    expect(LOG_FILE).toBe('reminder-tasks-log.json');
    expect(MAX_ERROR_CHARS).toBe(400);
    expect(DEFAULT_MAX_ENTRIES).toBe(50);
    expect(defaultStatus()).toEqual(DEFAULT_STATUS);
    // каждый вызов возвращает новый объект
    const a = defaultStatus();
    a.ok = true;
    expect(defaultStatus().ok).toBe(false);
  });

  it('2. status round-trip: атомарная запись в <userData>/reminder-tasks-status.json и чтение', () => {
    const dir = makeTempDir();
    const status: TaskStatus = {
      version: 1,
      lastSyncAt: 1_767_000_000_123,
      ok: true,
      skipped: false,
      expected: 3,
      registered: 3,
      missing: 0,
      error: '',
    };
    expect(writeStatus(dir, status)).toBe(true);

    const filePath = path.join(dir, STATUS_FILE);
    expect(fs.existsSync(filePath)).toBe(true);
    // временных файлов после rename не осталось
    expect(fs.readdirSync(dir)).toEqual([STATUS_FILE]);
    expect(JSON.parse(fs.readFileSync(filePath, 'utf8'))).toEqual(status);

    expect(readStatus(dir)).toEqual(status);
    expect(publicTaskStatus(readStatus(dir))).toEqual(status);

    // перезапись поверх существующего файла
    const second: TaskStatus = {
      ...status,
      lastSyncAt: 1_767_000_001_000,
      ok: false,
      skipped: true,
      expected: 2,
      registered: 0,
      missing: 2,
      error: 'Task Scheduler unavailable',
    };
    expect(writeStatus(dir, second)).toBe(true);
    expect(readStatus(dir)).toEqual(second);
    expect(fs.readdirSync(dir)).toEqual([STATUS_FILE]);
  });

  it('3. sanitize: невалидные поля, лишние ключи, error обрезается до 400 символов', () => {
    const dir = makeTempDir();
    const longError = `  ${'E'.repeat(500)}  `;
    const written = writeStatus(dir, {
      version: 99,
      lastSyncAt: -5,
      ok: 'yes',
      skipped: 1,
      expected: -3,
      registered: 2.9,
      missing: 'x',
      error: longError,
      extra: 'must-be-dropped',
    });
    expect(written).toBe(true);

    const status = readStatus(dir);
    expect(status).toEqual({
      version: 1,
      lastSyncAt: 0,
      ok: false,
      skipped: false,
      expected: 0,
      registered: 2,
      missing: 0,
      error: 'E'.repeat(400),
    });
    expect(Object.keys(status)).toEqual([
      'version',
      'lastSyncAt',
      'ok',
      'skipped',
      'expected',
      'registered',
      'missing',
      'error',
    ]);
    expect(status.error.length).toBe(400);
    expect('extra' in status).toBe(false);

    // бесконечности/NaN и отсутствующий объект → значения по умолчанию
    expect(writeStatus(dir, { lastSyncAt: Number.NaN, expected: Infinity, missing: null, error: 42 })).toBe(true);
    expect(readStatus(dir)).toEqual(DEFAULT_STATUS);
    expect(writeStatus(dir, null)).toBe(true);
    expect(readStatus(dir)).toEqual(DEFAULT_STATUS);

    // float timestamp усекается до целого, missing-массив считается как count
    expect(
      writeStatus(dir, {
        lastSyncAt: 1700.9,
        ok: true,
        skipped: false,
        expected: 1,
        registered: 1,
        missing: ['Reminder-1'],
        error: '  spaced  ',
      }),
    ).toBe(true);
    expect(readStatus(dir)).toEqual({
      version: 1,
      lastSyncAt: 1700,
      ok: true,
      skipped: false,
      expected: 1,
      registered: 1,
      missing: 1,
      error: 'spaced',
    });
  });

  it('4. readStatus устойчив к отсутствующему/битому файлу и невалидному userDataDir', () => {
    const dir = makeTempDir();
    expect(readStatus(dir)).toEqual(DEFAULT_STATUS);

    const filePath = path.join(dir, STATUS_FILE);
    fs.writeFileSync(filePath, '{bad json', 'utf8');
    expect(readStatus(dir)).toEqual(DEFAULT_STATUS);

    fs.writeFileSync(filePath, '[]', 'utf8');
    expect(readStatus(dir)).toEqual(DEFAULT_STATUS);

    fs.writeFileSync(filePath, 'null', 'utf8');
    expect(readStatus(dir)).toEqual(DEFAULT_STATUS);

    // частично валидный объект санитизируется, а не отбрасывается целиком
    fs.writeFileSync(
      filePath,
      JSON.stringify({ version: 1, ok: true, expected: '3', error: 'oops', extra: true }),
      'utf8',
    );
    expect(readStatus(dir)).toEqual({
      ...DEFAULT_STATUS,
      ok: true,
      error: 'oops',
    });

    // BOM не мешает разбору
    fs.writeFileSync(filePath, `\uFEFF${JSON.stringify({ ...DEFAULT_STATUS, ok: true })}`, 'utf8');
    expect(readStatus(dir).ok).toBe(true);

    expect(readStatus(null)).toEqual(DEFAULT_STATUS);
    expect(readStatus('')).toEqual(DEFAULT_STATUS);
    expect(readStatus('   ')).toEqual(DEFAULT_STATUS);
    expect(readStatus(42)).toEqual(DEFAULT_STATUS);
  });

  it('5. writeStatus возвращает false при ошибке записи (никогда не бросает)', () => {
    const dir = makeTempDir();
    const blocked = path.join(dir, 'not-a-dir');
    fs.writeFileSync(blocked, 'file', 'utf8');

    expect(writeStatus(blocked, DEFAULT_STATUS)).toBe(false);
    expect(writeStatus(null, DEFAULT_STATUS)).toBe(false);
    expect(writeStatus('', DEFAULT_STATUS)).toBe(false);
    expect(writeStatus(dir, DEFAULT_STATUS)).toBe(true);

    // если путь к статусу занят каталогом — запись не удаётся, но не бросает
    const dirAsStatus = makeTempDir();
    fs.mkdirSync(path.join(dirAsStatus, STATUS_FILE));
    expect(writeStatus(dirAsStatus, DEFAULT_STATUS)).toBe(false);
  });
});

describe('desktop reminder-sync-log: кольцевой журнал', () => {
  function entry(at: number, extra: Partial<SyncLogEntry> = {}): SyncLogEntry {
    return {
      at,
      ok: true,
      skipped: false,
      expected: 1,
      registered: 1,
      missing: 0,
      error: '',
      ...extra,
    };
  }

  it('6. appendSyncLog: кольцо, новые в конце, cap maxEntries, файл <userData>/reminder-tasks-log.json', () => {
    const dir = makeTempDir();
    const results: SyncLogEntry[][] = [];
    for (let i = 1; i <= 5; i += 1) {
      const updated = appendSyncLog(dir, entry(i * 100, { ok: i % 2 === 1 }), { maxEntries: 3 });
      expect(updated).not.toBeNull();
      results.push(updated as SyncLogEntry[]);
    }

    expect(results.map((arr) => arr.length)).toEqual([1, 2, 3, 3, 3]);
    expect(results[2].map((e) => e.at)).toEqual([100, 200, 300]);
    expect(results[4].map((e) => e.at)).toEqual([300, 400, 500]);
    expect(results[4].map((e) => e.ok)).toEqual([true, false, true]);

    const filePath = path.join(dir, LOG_FILE);
    expect(fs.existsSync(filePath)).toBe(true);
    expect(fs.readdirSync(dir)).toEqual([LOG_FILE]);
    const onDisk = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    expect(onDisk).toEqual(results[4]);
    expect(readSyncLog(dir)).toEqual(results[4]);
  });

  it('7. appendSyncLog: maxEntries по умолчанию = 50', () => {
    const dir = makeTempDir();
    let last: SyncLogEntry[] | null = null;
    for (let i = 1; i <= 55; i += 1) {
      last = appendSyncLog(dir, entry(i));
    }
    expect(last).not.toBeNull();
    expect(last!).toHaveLength(50);
    expect(last![0].at).toBe(6);
    expect(last![49].at).toBe(55);
    expect(readSyncLog(dir)).toEqual(last);
  });

  it('8. appendSyncLog: санитизация записи, fallback времени, лишние поля отбрасываются', () => {
    const dir = makeTempDir();
    const before = Date.now();
    const updated = appendSyncLog(dir, {
      at: -10,
      ok: 'true',
      skipped: 'true',
      expected: 4.9,
      registered: -2,
      missing: ['Reminder-5', 'Reminder-7'],
      error: `  ${'X'.repeat(450)}  `,
      extra: 'drop',
    });
    const after = Date.now();

    expect(updated).not.toBeNull();
    const item = updated![0];
    expect(item.at).toBeGreaterThanOrEqual(before);
    expect(item.at).toBeLessThanOrEqual(after);
    expect(item).toEqual({
      at: item.at,
      ok: false,
      skipped: false,
      expected: 4,
      registered: 0,
      missing: 2,
      error: 'X'.repeat(400),
    });
    expect(Object.keys(item)).toEqual(['at', 'ok', 'skipped', 'expected', 'registered', 'missing', 'error']);

    // явный валидный at сохраняется
    const withAt = appendSyncLog(dir, entry(123_456), { maxEntries: 1 });
    expect(withAt).toEqual([entry(123_456)]);

    // невалидные аргументы → null, без исключений
    expect(appendSyncLog(dir, null)).toBeNull();
    expect(appendSyncLog(dir, 'nope')).toBeNull();
    expect(appendSyncLog(null, entry(1))).toBeNull();
    expect(appendSyncLog('', entry(1))).toBeNull();
    // maxEntries <= 0 / не число → дефолтный лимит
    expect(appendSyncLog(dir, entry(2), { maxEntries: 0 })).not.toBeNull();
    expect(appendSyncLog(dir, entry(3), { maxEntries: Number.NaN })).not.toBeNull();
  });

  it('9. appendSyncLog/readSyncLog: битый файл и ошибки записи не бросают', () => {
    const dir = makeTempDir();
    const logPath = path.join(dir, LOG_FILE);

    // отсутствующий журнал
    expect(readSyncLog(dir)).toEqual([]);
    expect(readSyncLog(null)).toEqual([]);

    // битый JSON → пустой журнал, затем append перезаписывает валидный массив
    fs.writeFileSync(logPath, '{not-json', 'utf8');
    expect(readSyncLog(dir)).toEqual([]);
    const recovered = appendSyncLog(dir, entry(500));
    expect(recovered).toEqual([entry(500)]);
    expect(JSON.parse(fs.readFileSync(logPath, 'utf8'))).toEqual([entry(500)]);

    // не-массив в файле → []
    fs.writeFileSync(logPath, '{"entries":[]}', 'utf8');
    expect(readSyncLog(dir)).toEqual([]);

    // массив с мусором: не-объекты отбрасываются, объекты санитизируются
    fs.writeFileSync(
      logPath,
      JSON.stringify([null, 42, 'x', { at: 7, ok: true, expected: 2, error: '  e  ' }]),
      'utf8',
    );
    expect(readSyncLog(dir)).toEqual([
      {
        at: 7,
        ok: true,
        skipped: false,
        expected: 2,
        registered: 0,
        missing: 0,
        error: 'e',
      },
    ]);

    // путь занят файлом → запись невозможна → null
    const blocked = path.join(dir, 'blocked');
    fs.writeFileSync(blocked, 'file', 'utf8');
    expect(appendSyncLog(blocked, entry(1))).toBeNull();
  });
});

describe('desktop reminder-sync-log: publicTaskStatus', () => {
  it('10. нормализует поля, обрезает error, не мутирует вход и не пропускает лишнее', () => {
    const input = {
      version: 7,
      lastSyncAt: 1_700_000_000_000,
      ok: true,
      skipped: false,
      expected: 3,
      registered: 2,
      missing: ['Reminder-7'],
      error: `  ${'Z'.repeat(500)}  `,
      raw: 'secret',
    };
    const out = publicTaskStatus(input);
    expect(out).toEqual({
      version: 1,
      lastSyncAt: 1_700_000_000_000,
      ok: true,
      skipped: false,
      expected: 3,
      registered: 2,
      missing: 1,
      error: 'Z'.repeat(400),
    });
    expect(Object.keys(out)).toEqual([
      'version',
      'lastSyncAt',
      'ok',
      'skipped',
      'expected',
      'registered',
      'missing',
      'error',
    ]);
    // вход не изменён (2 пробела + 500 + 2 пробела)
    expect(input.error.length).toBe(504);
    expect(input.version).toBe(7);
    expect(input.raw).toBe('secret');

    expect(publicTaskStatus(null)).toEqual(DEFAULT_STATUS);
    expect(publicTaskStatus(undefined)).toEqual(DEFAULT_STATUS);
    expect(publicTaskStatus([])).toEqual(DEFAULT_STATUS);
    expect(publicTaskStatus({})).toEqual(DEFAULT_STATUS);
    expect(publicTaskStatus({ ok: 1, skipped: 'true', error: 123, missing: -1 })).toEqual(DEFAULT_STATUS);
  });

  it('buildStatusFromResult: маппит результат syncReminderTasks в статус с lastSyncAt/at и санитизирует', () => {
    const ok = buildStatusFromResult(
      { ok: true, skipped: false, expected: 2, registered: 2, missing: [], error: '' },
      1_700_000_000_000,
    );
    expect(ok).toEqual({
      at: 1_700_000_000_000,
      version: 1,
      lastSyncAt: 1_700_000_000_000,
      ok: true,
      skipped: false,
      expected: 2,
      registered: 2,
      missing: 0,
      error: '',
    });
    const failed = buildStatusFromResult(
      { ok: false, expected: 3, registered: 1, missing: ['Reminder-1', 'Reminder-2'], error: 'access denied' },
      1_700_000_000_500,
    );
    expect(failed).toMatchObject({
      at: 1_700_000_000_500,
      lastSyncAt: 1_700_000_000_500,
      ok: false,
      skipped: false,
      expected: 3,
      registered: 1,
      missing: 2,
      error: 'access denied',
    });
    expect(publicTaskStatus(failed)).toEqual({
      version: 1,
      lastSyncAt: 1_700_000_000_500,
      ok: false,
      skipped: false,
      expected: 3,
      registered: 1,
      missing: 2,
      error: 'access denied',
    });
    const skipped = buildStatusFromResult({ ok: true, skipped: true, expected: 1, registered: 0, missing: [] }, 42);
    expect(skipped).toMatchObject({ lastSyncAt: 42, ok: true, skipped: true, expected: 1, registered: 0 });
    const garbage = buildStatusFromResult(null, Number.NaN);
    expect(garbage.ok).toBe(false);
    expect(garbage.lastSyncAt).toBeGreaterThan(0);
    expect(publicTaskStatus(garbage).lastSyncAt).toBe(garbage.lastSyncAt);
  });
});
