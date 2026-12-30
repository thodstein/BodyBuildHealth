import { describe, expect, it } from 'vitest';
import {
  ConfigError,
  SCREENSHOT_MIN_BYTES,
  SCREENSHOT_MIN_DIMENSION,
  findCrashes,
  parseArgs,
  parseDevices,
  parseResumedActivity,
  selectOnlineDevice,
  validateScreenshotPng,
} from '../android-smoke.mjs';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function makePng(width, height, size = 20000) {
  const buf = Buffer.alloc(size);
  PNG_SIGNATURE.copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

describe('android-smoke parseArgs', () => {
  it('дефолты', () => {
    expect(parseArgs([])).toEqual({
      apk: 'android/app/build/outputs/apk/debug/app-debug.apk',
      out: 'android-smoke-report',
      pkg: 'com.healthengine.app',
      timeoutMs: 30000,
      help: false,
    });
  });

  it('флаги --apk/--out/--package/--timeout и форма =', () => {
    expect(parseArgs(['--apk', 'a.apk', '--out', 'o', '--package', 'com.x.y', '--timeout', '45000'])).toEqual({
      apk: 'a.apk',
      out: 'o',
      pkg: 'com.x.y',
      timeoutMs: 45000,
      help: false,
    });
    expect(parseArgs(['--apk=a.apk', '--out=dist', '--package=com.a.b', '--timeout=1500'])).toEqual({
      apk: 'a.apk',
      out: 'dist',
      pkg: 'com.a.b',
      timeoutMs: 1500,
      help: false,
    });
    expect(parseArgs(['-h'])).toMatchObject({ help: true, timeoutMs: 30000 });
    expect(parseArgs(['--help'])).toMatchObject({ help: true });
  });

  it('ошибки: timeout, неизвестный флаг, отсутствие значения, пустой/кривой package', () => {
    const fail = (argv) => expect(() => parseArgs(argv)).toThrow(ConfigError);
    fail(['--timeout', '-5']);
    fail(['--timeout', '0']);
    fail(['--timeout', 'abc']);
    fail(['--timeout=1.5']);
    fail(['--bogus']);
    fail(['--apk']);
    fail(['--out']);
    fail(['--package']);
    fail(['--timeout']);
    fail(['--timeout', '--out', 'x']);
    fail(['--apk=']);
    fail(['--out=']);
    fail(['--package', 'not a package']);
  });
});

describe('android-smoke parseDevices / selectOnlineDevice', () => {
  const output = [
    '* daemon not running; starting now at tcp:5037',
    '* daemon started successfully',
    'List of devices attached',
    'emulator-5554\tdevice',
    'R58M1234\tunauthorized',
    'emulator-5556\toffline',
    '',
  ].join('\n');

  it('парсит строки устройств, заголовок и *-строки игнорируются', () => {
    expect(parseDevices(output)).toEqual([
      { serial: 'emulator-5554', state: 'device' },
      { serial: 'R58M1234', state: 'unauthorized' },
      { serial: 'emulator-5556', state: 'offline' },
    ]);
    expect(parseDevices('')).toEqual([]);
  });

  it('одно online: offline/unauthorized игнорируются', () => {
    expect(selectOnlineDevice(parseDevices(output))).toBe('emulator-5554');
  });

  it('несколько online / нет online / пусто → ConfigError', () => {
    const twoOnline = parseDevices(
      ['List of devices attached', 'emulator-5554\tdevice', 'emulator-5556\tdevice'].join('\n'),
    );
    expect(() => selectOnlineDevice(twoOnline)).toThrow(ConfigError);
    const noOnline = parseDevices(
      ['List of devices attached', 'R58M1234\tunauthorized', 'emulator-5556\toffline'].join('\n'),
    );
    expect(() => selectOnlineDevice(noOnline)).toThrow(ConfigError);
    expect(() => selectOnlineDevice([])).toThrow(ConfigError);
  });
});

describe('android-smoke parseResumedActivity', () => {
  const pkg = 'com.healthengine.app';

  it('ResumedActivity', () => {
    const dump = [
      '  ResumedActivity: ActivityRecord{1a2b3c u0 com.healthengine.app/.MainActivity t42}',
      '  mFocusedApp=ActivityRecord{1a2b3c u0 com.healthengine.app/.MainActivity t42}',
    ].join('\n');
    const resumed = parseResumedActivity(dump, pkg);
    expect(resumed?.component).toBe('com.healthengine.app/.MainActivity');
    expect(resumed?.line).toContain('ResumedActivity');
  });

  it('mResumedActivity и topResumedActivity', () => {
    const m = parseResumedActivity(
      '  mResumedActivity: ActivityRecord{9f u0 com.healthengine.app/.MainActivity t7}',
      pkg,
    );
    expect(m?.component).toBe('com.healthengine.app/.MainActivity');
    const top = parseResumedActivity(
      '  topResumedActivity=ActivityRecord{7a u0 com.healthengine.app/.MainActivity t9}',
      pkg,
    );
    expect(top?.component).toBe('com.healthengine.app/.MainActivity');
  });

  it('чужой пакет и отсутствие resumed-строки → null', () => {
    expect(
      parseResumedActivity('  ResumedActivity: ActivityRecord{1 u0 com.other.app/.MainActivity t1}', pkg),
    ).toBeNull();
    expect(parseResumedActivity('', pkg)).toBeNull();
  });
});

describe('android-smoke findCrashes', () => {
  const pkg = 'com.healthengine.app';

  it('FATAL EXCEPTION с Process: <pkg> в окне → 1 запись с 1-based строкой', () => {
    const log = [
      '12-31 10:00:00.000  1000  1000 E AndroidRuntime: FATAL EXCEPTION: main',
      '12-31 10:00:00.001  1000  1000 E AndroidRuntime: Process: com.healthengine.app, PID: 1000',
      '12-31 10:00:00.002  1000  1000 E AndroidRuntime: java.lang.RuntimeException: boom',
    ].join('\n');
    const crashes = findCrashes(log, pkg);
    expect(crashes).toHaveLength(1);
    expect(crashes[0].line).toBe(1);
    expect(crashes[0].text).toContain('FATAL EXCEPTION');
  });

  it('FATAL EXCEPTION чужого пакета → 0 (даже если наш пакет встречается дальше окна)', () => {
    const foreign = [
      '12-31 10:00:00.000  1000  1000 E AndroidRuntime: FATAL EXCEPTION: main',
      '12-31 10:00:00.001  1000  1000 E AndroidRuntime: Process: com.other.app, PID: 1000',
    ].join('\n');
    expect(findCrashes(foreign, pkg)).toEqual([]);
    const lines = [
      '12-31 10:00:00.000  1000  1000 E AndroidRuntime: FATAL EXCEPTION: main',
      '12-31 10:00:00.001  1000  1000 E AndroidRuntime: Process: com.other.app, PID: 1000',
    ];
    for (let i = 0; i < 9; i++) lines.push(`filler ${i}`);
    lines.push('12-31 10:00:00.100  1000  1000 I ActivityManager: Process: com.healthengine.app');
    expect(findCrashes(lines.join('\n'), pkg)).toEqual([]);
  });

  it('Fatal signal рядом с >>> <pkg> <<< → 1; чужой/далёкий пакет → 0', () => {
    const near = [
      '12-31 10:00:00.000  1000  1000 I DEBUG: pid: 1000, tid: 1000, name: main  >>> com.healthengine.app <<<',
      '12-31 10:00:00.001  1000  1000 F libc    : Fatal signal 11 (SIGSEGV), code 1 (SEGV_MAPERR), fault addr 0x0 in tid 1000 (main)',
      '12-31 10:00:00.002  1000  1000 I DEBUG: backtrace:',
    ].join('\n');
    const crashes = findCrashes(near, pkg);
    expect(crashes).toHaveLength(1);
    expect(crashes[0].line).toBe(2);
    expect(crashes[0].text).toContain('Fatal signal');

    const foreign = [
      '12-31 10:00:00.000  1000  1000 I DEBUG: >>> com.other.app <<<',
      '12-31 10:00:00.001  1000  1000 F libc    : Fatal signal 11 (SIGSEGV), code 1 (SEGV_MAPERR), fault addr 0x0',
    ].join('\n');
    expect(findCrashes(foreign, pkg)).toEqual([]);

    const farLines = [
      '12-31 10:00:00.000  1000  1000 I DEBUG: >>> com.healthengine.app <<<',
      ...Array.from({ length: 9 }, (_, i) => `filler ${i}`),
      '12-31 10:00:00.100  1000  1000 F libc    : Fatal signal 11 (SIGSEGV), code 1 (SEGV_MAPERR), fault addr 0x0',
    ];
    expect(findCrashes(farLines.join('\n'), pkg)).toEqual([]);
  });

  it('ANR in <pkg> → 1; ANR in чужого пакета → 0', () => {
    const ours =
      '12-31 10:00:00.000  1000  1001 E ActivityManager: ANR in com.healthengine.app (com.healthengine.app/.MainActivity)';
    const crashes = findCrashes(ours, pkg);
    expect(crashes).toHaveLength(1);
    expect(crashes[0].line).toBe(1);
    expect(crashes[0].text).toContain('ANR in com.healthengine.app');
    const foreign =
      '12-31 10:00:00.000  1000  1001 E ActivityManager: ANR in com.other.app (com.other.app/.MainActivity)';
    expect(findCrashes(foreign, pkg)).toEqual([]);
    expect(findCrashes('ANR in com.healthengine.app.debug (com.healthengine.app.debug/.MainActivity)', pkg)).toEqual(
      [],
    );
  });

  it('чистый лог → 0; пустой пакет → 0', () => {
    const clean = [
      '12-31 10:00:00.000  1000  1000 I ActivityManager: Start proc 1000:com.healthengine.app/u0a123 for activity',
      '12-31 10:00:00.100  1000  1000 I flutter : all good',
    ].join('\n');
    expect(findCrashes(clean, pkg)).toEqual([]);
    expect(findCrashes(clean, '')).toEqual([]);
    expect(findCrashes('', pkg)).toEqual([]);
  });
});

describe('android-smoke validateScreenshotPng', () => {
  it('корректный PNG: сигнатура, IHDR 1080×2400, размер ≥ порога', () => {
    const verdict = validateScreenshotPng(makePng(1080, 2400));
    expect(verdict.ok).toBe(true);
    expect(verdict.signatureOk).toBe(true);
    expect(verdict.dimensionsOk).toBe(true);
    expect(verdict.sizeOk).toBe(true);
    expect(verdict.width).toBe(1080);
    expect(verdict.height).toBe(2400);
    expect(verdict.bytes).toBe(20000);
    expect(verdict.detail).toContain('1080×2400');
  });

  it('разрешение меньше 300 px → fail с понятным сообщением', () => {
    const verdict = validateScreenshotPng(makePng(SCREENSHOT_MIN_DIMENSION - 100, 2400));
    expect(verdict.ok).toBe(false);
    expect(verdict.dimensionsOk).toBe(false);
    expect(verdict.detail).toContain('разрешению');
    expect(verdict.detail).toContain('200×2400');
    const tiny = validateScreenshotPng(makePng(1080, SCREENSHOT_MIN_DIMENSION - 1));
    expect(tiny.ok).toBe(false);
    expect(tiny.dimensionsOk).toBe(false);
  });

  it('размер файла меньше SCREENSHOT_MIN_BYTES → fail', () => {
    const verdict = validateScreenshotPng(makePng(1080, 2400, SCREENSHOT_MIN_BYTES - 1));
    expect(verdict.ok).toBe(false);
    expect(verdict.signatureOk).toBe(true);
    expect(verdict.dimensionsOk).toBe(true);
    expect(verdict.sizeOk).toBe(false);
    expect(verdict.detail).toContain('маленький');
    expect(SCREENSHOT_MIN_BYTES).toBe(15000);
    expect(validateScreenshotPng(makePng(1080, 2400, SCREENSHOT_MIN_BYTES)).ok).toBe(true);
  });

  it('битая сигнатура и обрезанный заголовок → fail', () => {
    const badSig = validateScreenshotPng(Buffer.alloc(20000));
    expect(badSig.ok).toBe(false);
    expect(badSig.signatureOk).toBe(false);
    expect(badSig.detail).toContain('не PNG');
    const truncated = validateScreenshotPng(PNG_SIGNATURE);
    expect(truncated.ok).toBe(false);
    expect(truncated.signatureOk).toBe(true);
    expect(truncated.dimensionsOk).toBe(false);
    expect(truncated.detail).toContain('повреждён');
    expect(validateScreenshotPng(null).ok).toBe(false);
  });
});
