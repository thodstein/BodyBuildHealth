'use strict';

/**
 * diagnostics-log.test.cjs — локальная диагностика Windows-версии
 * (desktop/diagnostics-log.cjs): JSON-безопасная санитизация, запись JSONL,
 * ротация по размеру/числу файлов, чтение хвоста и сборка бандла.
 *
 * Фреймворк — Vitest (как остальные desktop cjs-тесты репозитория): файл
 * подхватывается `npm test` по дефолтному include `**\/*.test.cjs`; точечный
 * запуск — `npx vitest run desktop/__tests__/diagnostics-log.test.cjs`.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  MAX_LOG_BYTES,
  MAX_LOG_FILES,
  sanitizeDiagnosticData,
  createDiagnosticsLog,
  listDiagnosticFiles,
  readDiagnosticTail,
  buildDiagnosticsBundle,
} = require('../diagnostics-log.cjs');

// Локальная дата 2026-01-15 12:00 — полдень, чтобы ключ даты не зависел от TZ.
const FIXED_NOW = new Date(2026, 0, 15, 12, 0, 0, 0).getTime();
const FIXED_ISO = new Date(FIXED_NOW).toISOString();
const FIXED_DAY = '20260115';
const ACTIVE_FILE = `app-${FIXED_DAY}.jsonl`;
const HEADER = '# Health Engine diagnostics\n';

let tmpDir = '';

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'he-diag-'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function readJsonLines(filePath) {
  return fs
    .readFileSync(filePath, 'utf8')
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line));
}

function splitTail(tail) {
  return tail
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line));
}

describe('diagnostics-log.cjs — константы', () => {
  it('экспортирует лимиты 2 МБ × 5 файлов', () => {
    expect(MAX_LOG_BYTES).toBe(2 * 1024 * 1024);
    expect(MAX_LOG_FILES).toBe(5);
  });
});

describe('diagnostics-log.cjs — sanitizeDiagnosticData', () => {
  it('заменяет чувствительные ключи на [redacted] и не мутирует вход', () => {
    const input = {
      token: 'tok-1',
      accessToken: 'tok-2',
      password: 'p1',
      userPassword: 'p2',
      apiSecret: 's1',
      pin: '1234',
      pinCode: 1234,
      cookie: 'sid=1',
      Authorization: 'Bearer abc',
      normal: 'keep',
      nested: { secretKey: 's2', value: 5 },
      list: [{ password: 'p3', ok: true }],
    };
    const out = sanitizeDiagnosticData(input);

    expect(out.token).toBe('[redacted]');
    expect(out.accessToken).toBe('[redacted]');
    expect(out.password).toBe('[redacted]');
    expect(out.userPassword).toBe('[redacted]');
    expect(out.apiSecret).toBe('[redacted]');
    expect(out.pin).toBe('[redacted]');
    expect(out.pinCode).toBe('[redacted]');
    expect(out.cookie).toBe('[redacted]');
    expect(out.Authorization).toBe('[redacted]');
    expect(out.normal).toBe('keep');
    expect(out.nested).toEqual({ secretKey: '[redacted]', value: 5 });
    expect(out.list).toEqual([{ password: '[redacted]', ok: true }]);
    // JSON-safe и вход не изменён.
    expect(JSON.parse(JSON.stringify(out))).toEqual(out);
    expect(input.token).toBe('tok-1');
    expect(input.nested.secretKey).toBe('s2');
  });

  it('обрезает строки длиннее 500 символов с многоточием', () => {
    const long = 'a'.repeat(600);
    expect(sanitizeDiagnosticData(long)).toBe(`${'a'.repeat(500)}…`);
    expect(sanitizeDiagnosticData(long).length).toBe(501);

    const exact = 'b'.repeat(500);
    expect(sanitizeDiagnosticData(exact)).toBe(exact);
    expect(sanitizeDiagnosticData('short')).toBe('short');
    expect(sanitizeDiagnosticData({ note: long })).toEqual({ note: `${'a'.repeat(500)}…` });
  });

  it('ограничивает вложенность объектов четырьмя уровнями', () => {
    const input = { a: { b: { c: { d: { e: 'too-deep' }, keep: 'ok' } } } };
    const out = sanitizeDiagnosticData(input);

    expect(out.a.b.c.d).toBe('[max-depth]');
    expect(out.a.b.c.keep).toBe('ok');
    expect(JSON.stringify(out)).toContain('[max-depth]');
    expect(JSON.stringify(out)).not.toContain('too-deep');
  });

  it('ограничивает массивы 50 элементами', () => {
    const input = Array.from({ length: 120 }, (_, index) => index);
    const out = sanitizeDiagnosticData(input);
    expect(out).toHaveLength(50);
    expect(out[0]).toBe(0);
    expect(out[49]).toBe(49);
  });

  it('безопасно обрабатывает циклы, общие ссылки и нестандартные значения', () => {
    const cyclic = { name: 'root' };
    cyclic.self = cyclic;

    const shared = { value: 1 };
    const withShared = { first: shared, second: shared };

    const out = sanitizeDiagnosticData(cyclic);
    expect(out.name).toBe('root');
    expect(out.self).toBe('[circular]');
    expect(() => JSON.stringify(out)).not.toThrow();

    const sharedOut = sanitizeDiagnosticData(withShared);
    expect(sharedOut.first).toEqual({ value: 1 });
    expect(sharedOut.second).toEqual({ value: 1 });

    const extras = sanitizeDiagnosticData({
      nan: Number.NaN,
      inf: Number.POSITIVE_INFINITY,
      date: new Date(FIXED_NOW),
      big: 10n,
      undef: undefined,
      fn: () => 1,
    });
    expect(extras.nan).toBeNull();
    expect(extras.inf).toBeNull();
    expect(extras.date).toBe(FIXED_ISO);
    expect(extras.big).toBe('10');
    expect(extras.undef).toBeNull();
    expect(extras.fn).toBe('[function]');
  });
});

describe('diagnostics-log.cjs — createDiagnosticsLog', () => {
  it('создаёт каталог лениво и пишет JSONL с ts/event/data', () => {
    const dir = path.join(tmpDir, 'nested', 'diagnostics');
    expect(fs.existsSync(dir)).toBe(false);

    const logger = createDiagnosticsLog({ dir, now: () => FIXED_NOW });
    expect(logger.log('boot', { appVersion: '3.0.54', count: 2 })).toBe(true);
    expect(fs.existsSync(dir)).toBe(true);

    const filePath = path.join(dir, ACTIVE_FILE);
    expect(fs.existsSync(filePath)).toBe(true);
    expect(fs.readFileSync(filePath, 'utf8').endsWith('\n')).toBe(true);

    expect(logger.log('ready')).toBe(true);
    const lines = readJsonLines(filePath);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual({
      ts: FIXED_ISO,
      event: 'boot',
      data: { appVersion: '3.0.54', count: 2 },
    });
    expect(lines[1]).toEqual({ ts: FIXED_ISO, event: 'ready', data: {} });
  });

  it('редактирует секреты и обрезает длинные строки в data', () => {
    const dir = path.join(tmpDir, 'diagnostics');
    const logger = createDiagnosticsLog({ dir, now: () => FIXED_NOW });
    const long = 'x'.repeat(700);

    expect(
      logger.log('login', { token: 'secret', password: 'pw', note: long, nested: { apiSecret: 's', ok: 'v' } }),
    ).toBe(true);
    const line = readJsonLines(path.join(dir, ACTIVE_FILE))[0];
    expect(line.data.token).toBe('[redacted]');
    expect(line.data.password).toBe('[redacted]');
    expect(line.data.note).toBe(`${'x'.repeat(500)}…`);
    expect(line.data.nested).toEqual({ apiSecret: '[redacted]', ok: 'v' });
  });

  it('обрезает event до 80 символов', () => {
    const dir = path.join(tmpDir, 'diagnostics');
    const logger = createDiagnosticsLog({ dir, now: () => FIXED_NOW });
    expect(logger.log('e'.repeat(120), {})).toBe(true);
    const line = readJsonLines(path.join(dir, ACTIVE_FILE))[0];
    expect(line.event).toHaveLength(80);
    expect(line.event).toBe('e'.repeat(80));
  });

  it('ротирует файл при превышении maxBytes и держит не больше maxFiles', () => {
    const dir = path.join(tmpDir, 'diagnostics');
    const logger = createDiagnosticsLog({ dir, now: () => FIXED_NOW, maxBytes: 200, maxFiles: 3 });

    for (let index = 1; index <= 12; index += 1) {
      expect(logger.log(`evt-${index}`, { n: index })).toBe(true);
    }

    const expectedNames = [`app-${FIXED_DAY}.1.jsonl`, `app-${FIXED_DAY}.2.jsonl`, ACTIVE_FILE];
    expect(listDiagnosticFiles(dir)).toEqual(expectedNames);
    expect(fs.existsSync(path.join(dir, `app-${FIXED_DAY}.3.jsonl`))).toBe(false);

    const allFiles = fs.readdirSync(dir).filter((name) => name.startsWith('app-'));
    expect(allFiles).toHaveLength(3);
    for (const name of allFiles) {
      expect(fs.statSync(path.join(dir, name)).size).toBeLessThanOrEqual(200);
    }

    // .2 — самые старые из оставшихся, активный — самые новые.
    const oldest = readJsonLines(path.join(dir, `app-${FIXED_DAY}.2.jsonl`));
    const newest = readJsonLines(path.join(dir, ACTIVE_FILE));
    expect(oldest[0].event).toBe('evt-7');
    expect(newest[newest.length - 1].event).toBe('evt-12');

    const tailEvents = splitTail(readDiagnosticTail(dir, 5)).map((line) => line.event);
    expect(tailEvents).toEqual(['evt-8', 'evt-9', 'evt-10', 'evt-11', 'evt-12']);
  });

  it('при maxFiles = 1 оставляет только активный файл', () => {
    const dir = path.join(tmpDir, 'diagnostics');
    const logger = createDiagnosticsLog({ dir, now: () => FIXED_NOW, maxBytes: 100, maxFiles: 1 });
    expect(logger.log('one', { n: 1 })).toBe(true);
    expect(logger.log('two', { n: 2 })).toBe(true);
    expect(listDiagnosticFiles(dir)).toEqual([ACTIVE_FILE]);
    expect(fs.existsSync(path.join(dir, `app-${FIXED_DAY}.1.jsonl`))).toBe(false);
    const lines = readJsonLines(path.join(dir, ACTIVE_FILE));
    expect(lines.map((line) => line.event)).toEqual(['two']);
  });

  it('не бросает и возвращает false при ошибке (каталог — файл, сбой fs)', () => {
    const badDir = path.join(tmpDir, 'plain-file');
    fs.writeFileSync(badDir, 'not a directory');
    const logger = createDiagnosticsLog({ dir: badDir, now: () => FIXED_NOW });

    expect(() => logger.log('evt', { a: 1 })).not.toThrow();
    expect(logger.log('evt', { a: 1 })).toBe(false);

    expect(createDiagnosticsLog({}).log('evt')).toBe(false);
    expect(createDiagnosticsLog({ dir: '   ' }).log('evt')).toBe(false);

    const failingFs = {
      mkdirSync() {
        throw new Error('boom');
      },
    };
    const failingLogger = createDiagnosticsLog({
      dir: path.join(tmpDir, 'never'),
      now: () => FIXED_NOW,
      fsModule: failingFs,
    });
    expect(failingLogger.log('evt')).toBe(false);
    expect(fs.existsSync(path.join(tmpDir, 'never'))).toBe(false);
  });
});

describe('diagnostics-log.cjs — listDiagnosticFiles / readDiagnosticTail', () => {
  it('listDiagnosticFiles возвращает только app-*.jsonl и сортирует по имени', () => {
    const dir = path.join(tmpDir, 'diagnostics');
    fs.mkdirSync(dir, { recursive: true });
    for (const name of [
      'app-20260110.1.jsonl',
      'app-20260110.2.jsonl',
      'app-20260110.jsonl',
      'app-20260111.jsonl',
      'other.log',
      'app-notes.txt',
      'app-notes.json',
    ]) {
      fs.writeFileSync(path.join(dir, name), '');
    }

    expect(listDiagnosticFiles(dir)).toEqual([
      'app-20260110.1.jsonl',
      'app-20260110.2.jsonl',
      'app-20260110.jsonl',
      'app-20260111.jsonl',
    ]);
    expect(listDiagnosticFiles(path.join(tmpDir, 'missing'))).toEqual([]);
    expect(listDiagnosticFiles(path.join(dir, 'app-20260110.jsonl'))).toEqual([]);
  });

  it('readDiagnosticTail отдаёт последние строки по файлам от старых к новым', () => {
    const dir = path.join(tmpDir, 'diagnostics');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'app-20260110.1.jsonl'), '{"n":1}\n{"n":2}\n');
    fs.writeFileSync(path.join(dir, 'app-20260110.jsonl'), '{"n":3}\n');
    fs.writeFileSync(path.join(dir, 'app-20260111.1.jsonl'), '{"n":4}\n');
    fs.writeFileSync(path.join(dir, 'app-20260111.jsonl'), '{"n":5}\n');

    expect(splitTail(readDiagnosticTail(dir, 3)).map((line) => line.n)).toEqual([3, 4, 5]);
    expect(splitTail(readDiagnosticTail(dir, 10)).map((line) => line.n)).toEqual([1, 2, 3, 4, 5]);
    expect(readDiagnosticTail(dir, 0)).toBe('');
    expect(readDiagnosticTail(path.join(tmpDir, 'missing'))).toBe('');
    expect(readDiagnosticTail(path.join(dir, 'app-20260110.jsonl'))).toBe('');
  });

  it('readDiagnosticTail по умолчанию ограничивает хвост 80 строками', () => {
    const dir = path.join(tmpDir, 'diagnostics');
    const logger = createDiagnosticsLog({ dir, now: () => FIXED_NOW, maxBytes: 10 * 1024 * 1024, maxFiles: 5 });
    for (let index = 1; index <= 100; index += 1) {
      expect(logger.log('tick', { n: index })).toBe(true);
    }
    const tail = splitTail(readDiagnosticTail(dir));
    expect(tail).toHaveLength(80);
    expect(tail[0].data.n).toBe(21);
    expect(tail[79].data.n).toBe(100);
  });
});

describe('diagnostics-log.cjs — buildDiagnosticsBundle', () => {
  it('собирает заголовок, мета JSON и содержимое файлов', () => {
    const dir = path.join(tmpDir, 'diagnostics');
    const logger = createDiagnosticsLog({ dir, now: () => FIXED_NOW });
    expect(logger.log('evt-one', { n: 1 })).toBe(true);
    expect(logger.log('evt-two', { n: 2 })).toBe(true);

    const meta = {
      appVersion: '3.0.54',
      platform: 'win32',
      generatedAt: '2026-01-15T12:00:00.000Z',
    };
    const bundle = buildDiagnosticsBundle(dir, meta);

    expect(bundle.startsWith(HEADER)).toBe(true);
    const metaEnd = bundle.indexOf('\n', HEADER.length);
    expect(metaEnd).toBeGreaterThan(HEADER.length);
    expect(JSON.parse(bundle.slice(HEADER.length, metaEnd))).toEqual(meta);

    const content = bundle.slice(metaEnd + 1);
    expect(content).toContain('"event":"evt-one"');
    expect(content).toContain('"event":"evt-two"');
    expect(content.indexOf('evt-one')).toBeLessThan(content.indexOf('evt-two'));
    expect(bundle.endsWith('\n')).toBe(true);
  });

  it('подставляет платформу и дату по умолчанию, если meta не передан', () => {
    const dir = path.join(tmpDir, 'diagnostics');
    fs.mkdirSync(dir, { recursive: true });
    const bundle = buildDiagnosticsBundle(dir);
    const metaEnd = bundle.indexOf('\n', HEADER.length);
    const meta = JSON.parse(bundle.slice(HEADER.length, metaEnd));

    expect(meta.appVersion).toBe('');
    expect(typeof meta.platform).toBe('string');
    expect(meta.platform.length).toBeGreaterThan(0);
    expect(typeof meta.generatedAt).toBe('string');
    expect(Number.isNaN(Date.parse(meta.generatedAt))).toBe(false);
    expect(bundle.slice(metaEnd + 1)).toBe('');
  });

  it('не бросает при отсутствующем каталоге и файле вместо каталога', () => {
    const missingBundle = buildDiagnosticsBundle(path.join(tmpDir, 'missing'), { appVersion: '1.0.0' });
    expect(missingBundle.startsWith(HEADER)).toBe(true);
    const missingMetaEnd = missingBundle.indexOf('\n', HEADER.length);
    expect(JSON.parse(missingBundle.slice(HEADER.length, missingMetaEnd)).appVersion).toBe('1.0.0');
    expect(missingBundle.slice(missingMetaEnd + 1)).toBe('');

    const badDir = path.join(tmpDir, 'plain-file');
    fs.writeFileSync(badDir, 'not a directory');
    let bundle = '';
    expect(() => {
      bundle = buildDiagnosticsBundle(badDir);
    }).not.toThrow();
    expect(bundle.startsWith(HEADER)).toBe(true);
  });

  it('обрезает содержимое до 1 МБ и добавляет маркер …truncated', () => {
    const dir = path.join(tmpDir, 'diagnostics');
    fs.mkdirSync(dir, { recursive: true });
    const chunkA = 'a'.repeat(700 * 1024);
    const chunkB = 'b'.repeat(700 * 1024);
    fs.writeFileSync(path.join(dir, 'app-20260101.jsonl'), chunkA);
    fs.writeFileSync(path.join(dir, 'app-20260102.jsonl'), chunkB);

    const bundle = buildDiagnosticsBundle(dir, { appVersion: '3.0.54' });
    const metaEnd = bundle.indexOf('\n', HEADER.length);
    expect(JSON.parse(bundle.slice(HEADER.length, metaEnd)).appVersion).toBe('3.0.54');
    const content = bundle.slice(metaEnd + 1);

    const marker = '…truncated';
    const markerIndex = content.indexOf(marker);
    expect(markerIndex).toBeGreaterThan(chunkA.length);
    expect(content.startsWith(chunkA)).toBe(true);
    expect(content.endsWith(marker)).toBe(true);
    expect(content.length).toBe(markerIndex + marker.length);
    expect(content.slice(chunkA.length, markerIndex)).toBe(chunkB.slice(0, markerIndex - chunkA.length));
    expect(content.slice(chunkA.length, markerIndex).length).toBeLessThan(chunkB.length);
    expect(Buffer.byteLength(content, 'utf8')).toBe(1024 * 1024);
  });
});
