'use strict';

/**
 * hello-consent.test.cjs — нативный Windows Hello (desktop/hello-consent.cjs):
 * маппинг WinRT-статусов UserConsentVerifier, разбор stdout, сборка
 * ASCII-safe PowerShell/WinRT-скриптов, запуск через внедряемый spawn
 * (без реального PowerShell) и честные отказы (не-Windows, ошибка, таймаут).
 *
 * Фреймворк — Vitest (как остальные desktop cjs-тесты репозитория): файл
 * подхватывается `npm test` по дефолтному include `**\/*.test.cjs`; точечный
 * запуск — `npx vitest run desktop/__tests__/hello-consent.test.cjs`.
 */

const { EventEmitter } = require('node:events');

const hello = require('../hello-consent.cjs');

function createFakeChild() {
  const child = new EventEmitter();
  const stdin = new EventEmitter();
  stdin.chunks = [];
  stdin.ended = false;
  stdin.write = (chunk) => {
    stdin.chunks.push(Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk));
    return true;
  };
  stdin.end = () => {
    stdin.ended = true;
  };
  child.stdin = stdin;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.killed = false;
  child.kill = () => {
    child.killed = true;
  };
  child.emitStdout = (text) => child.stdout.emit('data', Buffer.from(text, 'utf8'));
  child.emitStderr = (text) => child.stderr.emit('data', Buffer.from(text, 'utf8'));
  child.emitClose = (code) => child.emit('close', code);
  return child;
}

/**
 * Фейковый spawn: отдаёт child и асинхронно (setTimeout 0) шлёт stdout/stderr
 * и close, чтобы модуль успел подписаться на события.
 */
function createSpawnStub(options = {}) {
  const { stdout = '', stderr = '', code = 0, chunks = null, delayMs = 0 } = options;
  const calls = [];
  const children = [];
  const spawn = (exe, args, spawnOptions) => {
    const child = createFakeChild();
    calls.push({ exe, args, options: spawnOptions });
    children.push(child);
    setTimeout(() => {
      if (chunks) {
        for (const part of chunks) child.emitStdout(part);
      } else if (stdout) {
        child.emitStdout(stdout);
      }
      if (stderr) child.emitStderr(stderr);
      child.emitClose(code);
    }, delayMs);
    return child;
  };
  return { spawn, calls, children };
}

const POWERSHELL_ARGS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', '-'];
const FALLBACK_LITERAL = "'Confirm your identity in Health Engine'";

describe('hello-consent.cjs — экспорт и константы', () => {
  it('экспортирует функции API и константы', () => {
    expect(typeof hello.parseHelloAvailability).toBe('function');
    expect(typeof hello.parseHelloVerification).toBe('function');
    expect(typeof hello.sanitizeHelloReason).toBe('function');
    expect(typeof hello.buildHelloAvailabilityScript).toBe('function');
    expect(typeof hello.buildHelloVerifyScript).toBe('function');
    expect(typeof hello.runHelloAvailability).toBe('function');
    expect(typeof hello.runHelloVerify).toBe('function');
    expect(hello.DEFAULT_REASON).toBe('Confirm your identity in Health Engine');
    expect(hello.MAX_REASON_LENGTH).toBe(120);
  });

  it('HELLO_STATUS маппит UserConsentVerifierAvailability на канонические статусы', () => {
    expect(hello.HELLO_STATUS).toEqual({
      Available: 'available',
      DeviceNotPresent: 'unavailable',
      NotConfiguredForUser: 'unavailable',
      DisabledByPolicy: 'unavailable',
      DeviceBusy: 'unavailable',
    });
    expect(Object.isFrozen(hello.HELLO_STATUS)).toBe(true);
  });
});

describe('hello-consent.cjs — parseHelloAvailability', () => {
  it('Available → available с сохранённым raw', () => {
    expect(hello.parseHelloAvailability('Available\n')).toEqual({ status: 'available', raw: 'Available' });
    expect(hello.parseHelloAvailability('Available')).toEqual({ status: 'available', raw: 'Available' });
  });

  it('все enum-слова недоступности → unavailable с сохранённым raw', () => {
    for (const word of ['DeviceNotPresent', 'NotConfiguredForUser', 'DisabledByPolicy', 'DeviceBusy']) {
      expect(hello.parseHelloAvailability(`${word}\n`)).toEqual({ status: 'unavailable', raw: word });
      expect(hello.parseHelloAvailability(`${word}\r\n`)).toEqual({ status: 'unavailable', raw: word });
    }
  });

  it('берёт последнюю непустую строку, снимает BOM и пробелы', () => {
    expect(hello.parseHelloAvailability('\uFEFFwarning\n\n  Available  \r\n\r\n')).toEqual({
      status: 'available',
      raw: 'Available',
    });
    expect(hello.parseHelloAvailability('Available\r\nDeviceBusy\r\n')).toEqual({
      status: 'unavailable',
      raw: 'DeviceBusy',
    });
  });

  it('мусор, пусто, не строка и неверный регистр → unknown', () => {
    expect(hello.parseHelloAvailability('NotAnEnum')).toEqual({ status: 'unknown', raw: 'NotAnEnum' });
    expect(hello.parseHelloAvailability('available')).toEqual({ status: 'unknown', raw: 'available' });
    expect(hello.parseHelloAvailability('Available extra')).toEqual({
      status: 'unknown',
      raw: 'Available extra',
    });
    expect(hello.parseHelloAvailability('Error')).toEqual({ status: 'unknown', raw: 'Error' });
    expect(hello.parseHelloAvailability('')).toEqual({ status: 'unknown', raw: '' });
    expect(hello.parseHelloAvailability('  \r\n\n ')).toEqual({ status: 'unknown', raw: '' });
    expect(hello.parseHelloAvailability(null)).toEqual({ status: 'unknown', raw: '' });
    expect(hello.parseHelloAvailability(undefined)).toEqual({ status: 'unknown', raw: '' });
    expect(hello.parseHelloAvailability(42)).toEqual({ status: 'unknown', raw: '' });
  });
});

describe('hello-consent.cjs — parseHelloVerification', () => {
  it('Verified → verified, NotVerified → not-verified', () => {
    expect(hello.parseHelloVerification('Verified\n')).toEqual({ status: 'verified', raw: 'Verified' });
    expect(hello.parseHelloVerification('NotVerified\n')).toEqual({ status: 'not-verified', raw: 'NotVerified' });
  });

  it('Canceled и RetriesExhausted (реальные результаты WinRT) → not-verified', () => {
    expect(hello.parseHelloVerification('Canceled')).toEqual({ status: 'not-verified', raw: 'Canceled' });
    expect(hello.parseHelloVerification('RetriesExhausted')).toEqual({
      status: 'not-verified',
      raw: 'RetriesExhausted',
    });
  });

  it('слова доступности → unavailable', () => {
    for (const word of ['Available', 'DeviceNotPresent', 'NotConfiguredForUser', 'DisabledByPolicy', 'DeviceBusy']) {
      expect(hello.parseHelloVerification(`${word}\n`)).toEqual({ status: 'unavailable', raw: word });
    }
  });

  it('последняя непустая строка; мусор/пусто/не строка → unknown', () => {
    expect(hello.parseHelloVerification('\uFEFFnoise\r\n Verified \r\n')).toEqual({
      status: 'verified',
      raw: 'Verified',
    });
    expect(hello.parseHelloVerification('Bogus')).toEqual({ status: 'unknown', raw: 'Bogus' });
    expect(hello.parseHelloVerification('verified')).toEqual({ status: 'unknown', raw: 'verified' });
    expect(hello.parseHelloVerification('Error')).toEqual({ status: 'unknown', raw: 'Error' });
    expect(hello.parseHelloVerification('')).toEqual({ status: 'unknown', raw: '' });
    expect(hello.parseHelloVerification(' \n\t\n')).toEqual({ status: 'unknown', raw: '' });
    expect(hello.parseHelloVerification(null)).toEqual({ status: 'unknown', raw: '' });
    expect(hello.parseHelloVerification(7)).toEqual({ status: 'unknown', raw: '' });
  });
});

describe('hello-consent.cjs — sanitizeHelloReason', () => {
  it('нормализует ASCII-строку, убирает управляющие символы и двойные кавычки', () => {
    expect(hello.sanitizeHelloReason('  Unlock   Health Engine  ')).toBe('Unlock Health Engine');
    expect(hello.sanitizeHelloReason('  A\nB\t"C"  ')).toBe('A B C');
    expect(hello.sanitizeHelloReason("O'Brien")).toBe("O'Brien");
  });

  it('пустое/не-строковое/не-ASCII → английский фолбэк', () => {
    expect(hello.sanitizeHelloReason(undefined)).toBe(hello.DEFAULT_REASON);
    expect(hello.sanitizeHelloReason(null)).toBe(hello.DEFAULT_REASON);
    expect(hello.sanitizeHelloReason(42)).toBe(hello.DEFAULT_REASON);
    expect(hello.sanitizeHelloReason('')).toBe(hello.DEFAULT_REASON);
    expect(hello.sanitizeHelloReason('   \n\t ')).toBe(hello.DEFAULT_REASON);
    expect(hello.sanitizeHelloReason('Подтвердите личность')).toBe(hello.DEFAULT_REASON);
  });

  it('обрезает до 120 символов', () => {
    expect(hello.sanitizeHelloReason('x'.repeat(300))).toBe('x'.repeat(120));
    expect(hello.sanitizeHelloReason('x'.repeat(120))).toBe('x'.repeat(120));
    expect(hello.sanitizeHelloReason('x'.repeat(121))).toBe('x'.repeat(120));
  });
});

describe('hello-consent.cjs — buildHelloAvailabilityScript', () => {
  it('содержит WinRT-типы, await-хелпер и печать результата', () => {
    const script = hello.buildHelloAvailabilityScript();
    expect(script).toContain(
      '[Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType=WindowsRuntime]',
    );
    expect(script).toContain(
      '[Windows.Security.Credentials.UI.UserConsentVerifierAvailability, Windows.Security.Credentials.UI, ContentType=WindowsRuntime]',
    );
    expect(script).toContain('[Windows.Foundation.IAsyncOperation`1]');
    expect(script).toContain('System.WindowsRuntimeSystemExtensions');
    expect(script).toContain('AsTask');
    expect(script).toContain('CheckAvailabilityAsync()');
    expect(script).toContain('Write-Output $result.ToString()');
    expect(script).toContain("Write-Output 'Error'");
    expect(script).toContain('exit 0');
    expect(script).toContain('exit 1');
  });

  it('ASCII-only, однострочный и детерминированный', () => {
    const first = hello.buildHelloAvailabilityScript();
    const second = hello.buildHelloAvailabilityScript();
    expect(first).toBe(second);
    expect(/^[\x20-\x7E]+$/.test(first)).toBe(true);
    expect(first.includes('\n')).toBe(false);
    expect(first.includes('\r')).toBe(false);
  });
});

describe('hello-consent.cjs — buildHelloVerifyScript', () => {
  it('содержит RequestVerificationAsync и WinRT-типы результата', () => {
    const script = hello.buildHelloVerifyScript('Unlock Health Engine');
    expect(script).toContain(
      '[Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType=WindowsRuntime]',
    );
    expect(script).toContain(
      '[Windows.Security.Credentials.UI.UserConsentVerificationResult, Windows.Security.Credentials.UI, ContentType=WindowsRuntime]',
    );
    expect(script).toContain('[Windows.Foundation.IAsyncOperation`1]');
    expect(script).toContain('System.WindowsRuntimeSystemExtensions');
    expect(script).toContain('AsTask');
    expect(script).toContain("RequestVerificationAsync('Unlock Health Engine')");
    expect(script).toContain('Write-Output $result.ToString()');
    expect(script).toContain("Write-Output 'Error'");
    expect(script).toContain('exit 0');
    expect(script).toContain('exit 1');
    expect(/^[\x20-\x7E]+$/.test(script)).toBe(true);
    expect(script.includes('\n')).toBe(false);
  });

  it("экранирует одинарные кавычки: O'Brien → O''Brien", () => {
    const script = hello.buildHelloVerifyScript("O'Brien");
    expect(script).toContain("RequestVerificationAsync('O''Brien')");
    expect(script).not.toContain("RequestVerificationAsync('O'Brien')");
  });

  it('обрезает длинную причину до 120 символов', () => {
    const script = hello.buildHelloVerifyScript('x'.repeat(300));
    expect(script).toContain(`RequestVerificationAsync('${'x'.repeat(120)}')`);
    expect(script).not.toContain('x'.repeat(121));
    expect(script).not.toContain('x'.repeat(300));
  });

  it('пустая/не-ASCII/не-строковая причина → английский фолбэк', () => {
    expect(hello.buildHelloVerifyScript()).toContain(`RequestVerificationAsync(${FALLBACK_LITERAL})`);
    expect(hello.buildHelloVerifyScript('')).toContain(`RequestVerificationAsync(${FALLBACK_LITERAL})`);
    expect(hello.buildHelloVerifyScript('   ')).toContain(`RequestVerificationAsync(${FALLBACK_LITERAL})`);
    expect(hello.buildHelloVerifyScript(null)).toContain(`RequestVerificationAsync(${FALLBACK_LITERAL})`);
    expect(hello.buildHelloVerifyScript('Подтвердите личность')).toContain(
      `RequestVerificationAsync(${FALLBACK_LITERAL})`,
    );
    expect(/^[\x20-\x7E]+$/.test(hello.buildHelloVerifyScript('Подтвердите личность'))).toBe(true);
  });

  it('убирает управляющие символы и двойные кавычки, схлопывает пробелы', () => {
    const script = hello.buildHelloVerifyScript('  A\nB\t"C"  ');
    expect(script).toContain("RequestVerificationAsync('A B C')");
    expect(script.includes('\n')).toBe(false);
    expect(script.includes('"')).toBe(false);
  });

  it('попытка инъекции остаётся внутри одинарного литерала', () => {
    const script = hello.buildHelloVerifyScript("x'); Write-Output 'pwn");
    expect(script).toContain("RequestVerificationAsync('x''); Write-Output ''pwn')");
    expect(script).toContain('exit 0');
  });
});

describe('hello-consent.cjs — runHelloAvailability', () => {
  it('вне Windows возвращает unknown и не вызывает spawn', async () => {
    let calls = 0;
    const spawn = () => {
      calls += 1;
      return createFakeChild();
    };
    await expect(hello.runHelloAvailability({ spawn, platform: 'linux' })).resolves.toEqual({
      status: 'unknown',
      raw: '',
      ok: false,
    });
    await expect(hello.runHelloAvailability({ spawn, platform: 'darwin' })).resolves.toEqual({
      status: 'unknown',
      raw: '',
      ok: false,
    });
    expect(calls).toBe(0);
  });

  it('Available на stdout → available / ok:true; аргументы и stdin', async () => {
    const stub = createSpawnStub({ stdout: 'Available\n', code: 0 });
    const result = await hello.runHelloAvailability({ spawn: stub.spawn, platform: 'win32' });
    expect(result).toEqual({ status: 'available', raw: 'Available', ok: true });
    expect(stub.calls).toHaveLength(1);
    expect(stub.calls[0].exe).toBe('powershell.exe');
    expect(stub.calls[0].args).toEqual(POWERSHELL_ARGS);
    expect(stub.calls[0].options).toMatchObject({ windowsHide: true });
    expect(stub.children[0].stdin.chunks).toEqual([hello.buildHelloAvailabilityScript()]);
    expect(stub.children[0].stdin.ended).toBe(true);
  });

  it('unavailable-слово → unavailable / ok:false, raw сохраняется', async () => {
    const stub = createSpawnStub({ stdout: 'DeviceNotPresent\n', code: 0 });
    const result = await hello.runHelloAvailability({ spawn: stub.spawn, platform: 'win32' });
    expect(result).toEqual({ status: 'unavailable', raw: 'DeviceNotPresent', ok: false });
  });

  it('мусор на stdout при коде 0 → unknown с raw', async () => {
    const stub = createSpawnStub({ stdout: 'garbage-line\n', code: 0 });
    const result = await hello.runHelloAvailability({ spawn: stub.spawn, platform: 'win32' });
    expect(result).toEqual({ status: 'unknown', raw: 'garbage-line', ok: false });
  });

  it('собирает stdout из нескольких чанков', async () => {
    const stub = createSpawnStub({ chunks: ['Avai', 'lable', '\r\n'], code: 0 });
    const result = await hello.runHelloAvailability({ spawn: stub.spawn, platform: 'win32' });
    expect(result).toEqual({ status: 'available', raw: 'Available', ok: true });
  });

  it('ненулевой код выхода → unknown даже при enum в stdout', async () => {
    const stubError = createSpawnStub({ stdout: 'Error\n', stderr: 'boom', code: 1 });
    await expect(hello.runHelloAvailability({ spawn: stubError.spawn, platform: 'win32' })).resolves.toEqual({
      status: 'unknown',
      raw: 'Error',
      ok: false,
    });

    const stubAvailable = createSpawnStub({ stdout: 'Available\n', code: 1 });
    await expect(hello.runHelloAvailability({ spawn: stubAvailable.spawn, platform: 'win32' })).resolves.toEqual({
      status: 'unknown',
      raw: 'Available',
      ok: false,
    });
  });

  it('событие error у процесса → unknown, промис не отклоняется', async () => {
    const child = createFakeChild();
    const promise = hello.runHelloAvailability({
      spawn: () => child,
      platform: 'win32',
      timeoutMs: 500,
    });
    setTimeout(() => child.emit('error', new Error('spawn powershell.exe ENOENT')), 0);
    await expect(promise).resolves.toEqual({ status: 'unknown', raw: '', ok: false });
  });

  it('синхронное исключение spawn → unknown без reject', async () => {
    const spawn = () => {
      throw new Error('spawn ENOENT');
    };
    await expect(hello.runHelloAvailability({ spawn, platform: 'win32' })).resolves.toEqual({
      status: 'unknown',
      raw: '',
      ok: false,
    });
  });

  it('spawn вернул null или объект без on → unknown', async () => {
    await expect(hello.runHelloAvailability({ spawn: () => null, platform: 'win32' })).resolves.toEqual({
      status: 'unknown',
      raw: '',
      ok: false,
    });
    await expect(hello.runHelloAvailability({ spawn: () => ({}), platform: 'win32' })).resolves.toEqual({
      status: 'unknown',
      raw: '',
      ok: false,
    });
  });

  it('таймаут убивает процесс и возвращает unknown', async () => {
    const child = createFakeChild();
    const started = Date.now();
    const result = await hello.runHelloAvailability({
      spawn: () => child,
      platform: 'win32',
      timeoutMs: 20,
    });
    expect(result).toEqual({ status: 'unknown', raw: '', ok: false });
    expect(child.killed).toBe(true);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('событие exit без close тоже завершает запрос', async () => {
    const child = createFakeChild();
    const promise = hello.runHelloAvailability({
      spawn: () => child,
      platform: 'win32',
      timeoutMs: 1000,
    });
    setTimeout(() => {
      child.emitStdout('Available\n');
      child.emit('exit', 0);
    }, 0);
    await expect(promise).resolves.toEqual({ status: 'available', raw: 'Available', ok: true });
  });
});

describe('hello-consent.cjs — runHelloVerify', () => {
  it('вне Windows возвращает unknown и не вызывает spawn', async () => {
    let calls = 0;
    const spawn = () => {
      calls += 1;
      return createFakeChild();
    };
    await expect(hello.runHelloVerify('Unlock', { spawn, platform: 'linux' })).resolves.toEqual({
      status: 'unknown',
      raw: '',
      ok: false,
    });
    expect(calls).toBe(0);
  });

  it("Verified → verified / ok:true; причина O'Brien экранируется в stdin", async () => {
    const stub = createSpawnStub({ stdout: 'Verified\n', code: 0 });
    const result = await hello.runHelloVerify("O'Brien", { spawn: stub.spawn, platform: 'win32' });
    expect(result).toEqual({ status: 'verified', raw: 'Verified', ok: true });
    expect(stub.calls).toHaveLength(1);
    expect(stub.calls[0].exe).toBe('powershell.exe');
    expect(stub.calls[0].args).toEqual(POWERSHELL_ARGS);
    expect(stub.calls[0].options).toMatchObject({ windowsHide: true });
    expect(stub.children[0].stdin.chunks).toHaveLength(1);
    expect(stub.children[0].stdin.chunks[0]).toContain("RequestVerificationAsync('O''Brien')");
    expect(stub.children[0].stdin.ended).toBe(true);
  });

  it('NotVerified → not-verified / ok:false', async () => {
    const stub = createSpawnStub({ stdout: 'NotVerified\n', code: 0 });
    await expect(hello.runHelloVerify('Unlock', { spawn: stub.spawn, platform: 'win32' })).resolves.toEqual({
      status: 'not-verified',
      raw: 'NotVerified',
      ok: false,
    });
  });

  it('Canceled и RetriesExhausted → not-verified / ok:false', async () => {
    for (const word of ['Canceled', 'RetriesExhausted']) {
      const stub = createSpawnStub({ stdout: `${word}\n`, code: 0 });
      await expect(hello.runHelloVerify('Unlock', { spawn: stub.spawn, platform: 'win32' })).resolves.toEqual({
        status: 'not-verified',
        raw: word,
        ok: false,
      });
    }
  });

  it('слово доступности → unavailable / ok:false', async () => {
    const stub = createSpawnStub({ stdout: 'DeviceBusy\n', code: 0 });
    await expect(hello.runHelloVerify('Unlock', { spawn: stub.spawn, platform: 'win32' })).resolves.toEqual({
      status: 'unavailable',
      raw: 'DeviceBusy',
      ok: false,
    });
  });

  it('длинная и не-ASCII причина санитизируются в stdin', async () => {
    const stubLong = createSpawnStub({ stdout: 'Verified\n', code: 0 });
    await hello.runHelloVerify('y'.repeat(250), { spawn: stubLong.spawn, platform: 'win32' });
    const longScript = stubLong.children[0].stdin.chunks[0];
    expect(longScript).toContain(`RequestVerificationAsync('${'y'.repeat(120)}')`);
    expect(longScript).not.toContain('y'.repeat(121));

    const stubRu = createSpawnStub({ stdout: 'Verified\n', code: 0 });
    await hello.runHelloVerify('Подтвердите личность', { spawn: stubRu.spawn, platform: 'win32' });
    expect(stubRu.children[0].stdin.chunks[0]).toContain(`RequestVerificationAsync(${FALLBACK_LITERAL})`);
    expect(/^[\x20-\x7E]+$/.test(stubRu.children[0].stdin.chunks[0])).toBe(true);
  });

  it('событие error у процесса → unknown / ok:false', async () => {
    const child = createFakeChild();
    const promise = hello.runHelloVerify('Unlock', {
      spawn: () => child,
      platform: 'win32',
      timeoutMs: 500,
    });
    setTimeout(() => child.emit('error', new Error('spawn powershell.exe ENOENT')), 0);
    await expect(promise).resolves.toEqual({ status: 'unknown', raw: '', ok: false });
  });

  it('таймаут убивает процесс → unknown / ok:false', async () => {
    const child = createFakeChild();
    const result = await hello.runHelloVerify('Unlock', {
      spawn: () => child,
      platform: 'win32',
      timeoutMs: 20,
    });
    expect(result).toEqual({ status: 'unknown', raw: '', ok: false });
    expect(child.killed).toBe(true);
  });

  it('синхронное исключение spawn → unknown без reject', async () => {
    const spawn = () => {
      throw new Error('boom');
    };
    await expect(hello.runHelloVerify('Unlock', { spawn, platform: 'win32' })).resolves.toEqual({
      status: 'unknown',
      raw: '',
      ok: false,
    });
  });

  it('код выхода 1 → unknown даже при enum в stdout', async () => {
    const stubError = createSpawnStub({ stdout: 'Error\n', stderr: 'boom', code: 1 });
    await expect(hello.runHelloVerify('Unlock', { spawn: stubError.spawn, platform: 'win32' })).resolves.toEqual({
      status: 'unknown',
      raw: 'Error',
      ok: false,
    });

    const stubVerified = createSpawnStub({ stdout: 'Verified\n', code: 1 });
    await expect(hello.runHelloVerify('Unlock', { spawn: stubVerified.spawn, platform: 'win32' })).resolves.toEqual({
      status: 'unknown',
      raw: 'Verified',
      ok: false,
    });
  });

  it('мусор на stdout при коде 0 → unknown с raw', async () => {
    const stub = createSpawnStub({ stdout: 'unexpected\n', code: 0 });
    await expect(hello.runHelloVerify('Unlock', { spawn: stub.spawn, platform: 'win32' })).resolves.toEqual({
      status: 'unknown',
      raw: 'unexpected',
      ok: false,
    });
  });
});
