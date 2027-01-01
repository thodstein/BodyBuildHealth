'use strict';

/**
 * hello-consent.cjs — нативный Windows Hello (WinRT UserConsentVerifier) для
 * Windows-версии (desktop/main.cjs).
 *
 * Electron не даёт прямого доступа к WinRT, поэтому доступность и
 * подтверждение личности запрашиваются через Windows PowerShell 5.1
 * (`powershell.exe`) с классическим await-хелпером
 * `[Windows.Foundation.IAsyncOperation`1]` + `System.WindowsRuntimeSystemExtensions.AsTask`.
 *
 * Скрипты ASCII-safe и однострочные: `-Command -` в Windows PowerShell читает
 * stdin построчно и не продолжает многострочные блоки (`try {` на отдельной
 * строке не исполняется), поэтому весь скрипт — одна строка через `;`.
 *
 * PIN и WebAuthn остаются; Hello — дополнительный фактор и не шифрует
 * IndexedDB. Чистый CommonJS, только встроенные модули Node.js.
 */

const { spawn } = require('node:child_process');

const POWERSHELL_EXE = 'powershell.exe';
const POWERSHELL_ARGS = Object.freeze(['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', '-']);
const DEFAULT_AVAILABILITY_TIMEOUT_MS = 8000;
const DEFAULT_VERIFY_TIMEOUT_MS = 20000;
const MAX_OUTPUT_CHARS = 64 * 1024;
const MAX_REASON_LENGTH = 120;
const DEFAULT_REASON = 'Confirm your identity in Health Engine';
const HELLO_AVAILABILITY_CACHE_TTL_MS = 5 * 60 * 1000;

/**
 * WinRT `Windows.Security.Credentials.UI.UserConsentVerifierAvailability` →
 * канонический статус. Исходное слово enum остаётся в поле `raw`.
 */
const HELLO_STATUS = Object.freeze({
  Available: 'available',
  DeviceNotPresent: 'unavailable',
  NotConfiguredForUser: 'unavailable',
  DisabledByPolicy: 'unavailable',
  DeviceBusy: 'unavailable',
});

/**
 * WinRT `UserConsentVerificationResult` (+ `NotVerified` для моков/скриптов) →
 * канонический статус подтверждения. `Canceled` и `RetriesExhausted` — реальные
 * значения результата `RequestVerificationAsync`, когда пользователь не
 * подтвердил личность; слова доступности трактуются как `unavailable`.
 */
const HELLO_VERIFICATION_STATUS = Object.freeze({
  Verified: 'verified',
  NotVerified: 'not-verified',
  Canceled: 'not-verified',
  RetriesExhausted: 'not-verified',
  Available: 'unavailable',
  DeviceNotPresent: 'unavailable',
  NotConfiguredForUser: 'unavailable',
  DisabledByPolicy: 'unavailable',
  DeviceBusy: 'unavailable',
});

/**
 * Последняя непустая строка stdout (без BOM, обрезанная по краям).
 * Не строка/пусто → ''.
 */
function lastNonEmptyLine(stdout) {
  if (typeof stdout !== 'string' || stdout.length === 0) return '';
  const text = stdout.replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index].trim();
    if (line.length > 0) return line;
  }
  return '';
}

/**
 * Разбор stdout проверки доступности: последняя непустая строка — точное слово
 * enum `UserConsentVerifierAvailability`. Мусор/пусто/не строка → unknown.
 */
function parseHelloAvailability(stdout) {
  const raw = lastNonEmptyLine(stdout);
  if (!raw) return { status: 'unknown', raw: '' };
  const mapped = Object.prototype.hasOwnProperty.call(HELLO_STATUS, raw) ? HELLO_STATUS[raw] : '';
  if (mapped !== 'available' && mapped !== 'unavailable') {
    return { status: 'unknown', raw };
  }
  return { status: mapped, raw };
}

/**
 * Разбор stdout подтверждения: `Verified` → verified, `NotVerified` (и
 * Canceled/RetriesExhausted) → not-verified, слова доступности → unavailable,
 * иначе unknown.
 */
function parseHelloVerification(stdout) {
  const raw = lastNonEmptyLine(stdout);
  if (!raw) return { status: 'unknown', raw: '' };
  const mapped = Object.prototype.hasOwnProperty.call(HELLO_VERIFICATION_STATUS, raw)
    ? HELLO_VERIFICATION_STATUS[raw]
    : '';
  if (mapped !== 'verified' && mapped !== 'not-verified' && mapped !== 'unavailable') {
    return { status: 'unknown', raw };
  }
  return { status: mapped, raw };
}

/**
 * Общий ASCII-safe фрагмент: загрузка WinRT-проекции `[Windows.Foundation.IAsyncOperation`1]`
 * и поиск generic-метода `System.WindowsRuntimeSystemExtensions.AsTask`.
 */
function buildAwaitSetup() {
  return [
    'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
    '$null = [Windows.Foundation.IAsyncOperation`1, Windows.Foundation, ContentType=WindowsRuntime]',
    '$asyncOperationType = [Windows.Foundation.IAsyncOperation`1]',
    "$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.IsGenericType -and $_.GetParameters()[0].ParameterType.GetGenericTypeDefinition() -eq $asyncOperationType } | Select-Object -First 1)",
    "if ($null -eq $asTaskGeneric) { throw 'AsTask helper not found' }",
  ].join('; ');
}

/**
 * Однострочный ASCII-safe скрипт проверки доступности Windows Hello.
 * Печатает `$result.ToString()` (имя enum) и выходит с кодом 0; при ошибке
 * печатает `Error`, пишет сообщение в stderr и выходит с кодом 1.
 */
function buildHelloAvailabilityScript() {
  const body = [
    buildAwaitSetup(),
    '$null = [Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType=WindowsRuntime]',
    '$null = [Windows.Security.Credentials.UI.UserConsentVerifierAvailability, Windows.Security.Credentials.UI, ContentType=WindowsRuntime]',
    '$resultType = [Windows.Security.Credentials.UI.UserConsentVerifierAvailability]',
    '$operation = [Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()',
    '$task = $asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($operation))',
    '$task.Wait(-1) | Out-Null',
    '$result = $task.Result',
    'Write-Output $result.ToString()',
    'exit 0',
  ];
  return `$ErrorActionPreference='Stop'; try { ${body.join('; ')} } catch { Write-Output 'Error'; [Console]::Error.WriteLine([string]$_.Exception.Message); exit 1 }`;
}

/** Экранирование для PowerShell-литерала в одинарных кавычках: `'` → `''`. */
function escapePowerShellSingleQuoted(value) {
  return String(value ?? '').replace(/'/g, "''");
}

/**
 * Причина запроса подтверждения: только печатный ASCII, без управляющих
 * символов и двойных кавычек, пробелы схлопнуты, максимум 120 символов.
 * Пустое/не-строковое/не-ASCII → английский фолбэк (скрипт остаётся ASCII-safe).
 */
function sanitizeHelloReason(value) {
  if (typeof value !== 'string') return DEFAULT_REASON;
  let text = value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/"/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return DEFAULT_REASON;
  if (!/^[\x20-\x7E]+$/.test(text)) return DEFAULT_REASON;
  if (text.length > MAX_REASON_LENGTH) {
    text = text.slice(0, MAX_REASON_LENGTH).trim();
  }
  return text || DEFAULT_REASON;
}

/**
 * Однострочный ASCII-safe скрипт подтверждения Windows Hello:
 * `RequestVerificationAsync(<причина>)`, печать имени enum результата,
 * выход 0/1. Причина санитизируется и экранируется для одинарных кавычек.
 */
function buildHelloVerifyScript(reason) {
  const literal = `'${escapePowerShellSingleQuoted(sanitizeHelloReason(reason))}'`;
  const body = [
    buildAwaitSetup(),
    '$null = [Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType=WindowsRuntime]',
    '$null = [Windows.Security.Credentials.UI.UserConsentVerificationResult, Windows.Security.Credentials.UI, ContentType=WindowsRuntime]',
    '$resultType = [Windows.Security.Credentials.UI.UserConsentVerificationResult]',
    `$operation = [Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync(${literal})`,
    '$task = $asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($operation))',
    '$task.Wait(-1) | Out-Null',
    '$result = $task.Result',
    'Write-Output $result.ToString()',
    'exit 0',
  ];
  return `$ErrorActionPreference='Stop'; try { ${body.join('; ')} } catch { Write-Output 'Error'; [Console]::Error.WriteLine([string]$_.Exception.Message); exit 1 }`;
}

function normalizeTimeout(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Запуск PowerShell со скриптом на stdin (`-Command -`). Никогда не бросает:
 * ошибка spawn/таймаут/ненулевой код возвращаются как `failed`/`timedOut`.
 */
function runPowerShellScript(script, options, defaultTimeoutMs) {
  const opts = options && typeof options === 'object' ? options : {};
  const spawnImpl = typeof opts.spawn === 'function' ? opts.spawn : spawn;
  const timeoutMs = normalizeTimeout(opts.timeoutMs, defaultTimeoutMs);

  return new Promise((resolve) => {
    let settled = false;
    let child = null;
    let timer = null;
    let exitTimer = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (exitTimer) {
        clearTimeout(exitTimer);
        exitTimer = null;
      }
      resolve(result);
    };
    const failedResult = () => ({ code: -1, stdout: '', stderr: '', timedOut: false, failed: true });

    try {
      const text = typeof script === 'string' ? script : '';
      let stdout = '';
      let stderr = '';
      const append = (current, chunk) => {
        if (current.length >= MAX_OUTPUT_CHARS) return current;
        const part = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk ?? '');
        return current + part.slice(0, MAX_OUTPUT_CHARS - current.length);
      };

      child = spawnImpl(POWERSHELL_EXE, Array.from(POWERSHELL_ARGS), {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      if (!child || typeof child.on !== 'function') {
        finish(failedResult());
        return;
      }

      if (child.stdin && typeof child.stdin.on === 'function') {
        // Ранний выход PowerShell (EPIPE) не должен валить процесс необработанным error.
        child.stdin.on('error', () => {});
      }
      if (child.stdout && typeof child.stdout.on === 'function') {
        child.stdout.on('data', (chunk) => {
          stdout = append(stdout, chunk);
        });
      }
      if (child.stderr && typeof child.stderr.on === 'function') {
        child.stderr.on('data', (chunk) => {
          stderr = append(stderr, chunk);
        });
      }

      child.on('error', () => finish(failedResult()));
      child.on('close', (code) => {
        finish({
          code: Number.isInteger(code) ? code : -1,
          stdout,
          stderr,
          timedOut: false,
          failed: false,
        });
      });
      child.on('exit', (code) => {
        if (settled || exitTimer) return;
        // Мок/платформа может не прислать close — короткий запас на дозапись stdio.
        exitTimer = setTimeout(() => {
          finish({
            code: Number.isInteger(code) ? code : -1,
            stdout,
            stderr,
            timedOut: false,
            failed: false,
          });
        }, 25);
      });

      try {
        if (child.stdin && typeof child.stdin.write === 'function') {
          child.stdin.write(text);
          if (typeof child.stdin.end === 'function') child.stdin.end();
        } else if (child.stdin && typeof child.stdin.end === 'function') {
          child.stdin.end();
        }
      } catch {
        /* ошибка записи в stdin — результат придёт по событиям процесса/таймауту */
      }

      timer = setTimeout(() => {
        try {
          if (child && typeof child.kill === 'function') child.kill();
        } catch {
          /* процесс уже завершён */
        }
        finish({
          code: -1,
          stdout,
          stderr,
          timedOut: true,
          failed: false,
        });
      }, timeoutMs);
    } catch {
      finish(failedResult());
    }
  });
}

/**
 * Кеш доступности Windows Hello.
 *
 * Ключ — функция spawn (реальный `child_process.spawn` стабилен в пределах
 * процесса; каждый внедрённый в тестах стаб spawn получает собственный
 * изолированный кеш через WeakMap, поэтому инъекции не конфликтуют между
 * тестами) и платформа. Храним только определённые ответы WinRT
 * (`available`/`unavailable`) на TTL ~5 минут; `unknown` (ошибка/таймаут/мусор)
 * не кешируем, чтобы следующий вызов мог повторить проверку. Параллельные
 * вызовы разделяют один in-flight запрос.
 */
let availabilityCache = new WeakMap();

function cacheClock(opts) {
  const value = typeof opts.now === 'function' ? Number(opts.now()) : Date.now();
  return Number.isFinite(value) ? value : Date.now();
}

function availabilityBucket(spawnImpl) {
  let bucket = availabilityCache.get(spawnImpl);
  if (!bucket) {
    bucket = new Map();
    availabilityCache.set(spawnImpl, bucket);
  }
  return bucket;
}

/** Сбросить кеш доступности (например, после смены окружения/в тестах). */
function resetHelloAvailabilityCache() {
  availabilityCache = new WeakMap();
}

function invalidateHelloAvailability(spawnImpl, platform) {
  const bucket = availabilityCache.get(spawnImpl);
  if (bucket) bucket.delete(platform);
}

/**
 * Доступность Windows Hello (`UserConsentVerifier.CheckAvailabilityAsync`).
 * Возвращает `{ status, raw, ok }`; `ok: true` только при `status: 'available'`.
 * Вне Windows и при любой ошибке — `{ status: 'unknown', raw: '', ok: false }`.
 * Никогда не отклоняется. Определённый ответ кешируется на
 * `HELLO_AVAILABILITY_CACHE_TTL_MS` (см. `resetHelloAvailabilityCache`).
 *
 * @param {{ spawn?: Function, timeoutMs?: number, platform?: string, now?: () => number }} [options]
 */
async function runHelloAvailability(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const platform = typeof opts.platform === 'string' ? opts.platform : process.platform;
  if (platform !== 'win32') return { status: 'unknown', raw: '', ok: false };
  const spawnImpl = typeof opts.spawn === 'function' ? opts.spawn : spawn;
  const nowMs = cacheClock(opts);
  const bucket = availabilityCache.get(spawnImpl);
  const cached = bucket ? bucket.get(platform) : undefined;
  if (cached) {
    if (cached.pending) {
      const shared = await cached.pending;
      return { ...shared };
    }
    if (typeof cached.expiresAt === 'number' && cached.expiresAt > nowMs) {
      return { ...cached.result };
    }
  }
  const entry = { pending: null, result: null, expiresAt: 0 };
  entry.pending = (async () => {
    const result = await runPowerShellScript(buildHelloAvailabilityScript(), opts, DEFAULT_AVAILABILITY_TIMEOUT_MS);
    if (result.timedOut || result.failed) return { status: 'unknown', raw: '', ok: false };
    const parsed = parseHelloAvailability(result.stdout);
    if (result.code !== 0) return { status: 'unknown', raw: parsed.raw, ok: false };
    return { status: parsed.status, raw: parsed.raw, ok: parsed.status === 'available' };
  })();
  availabilityBucket(spawnImpl).set(platform, entry);
  let result;
  try {
    result = await entry.pending;
  } catch {
    result = { status: 'unknown', raw: '', ok: false };
  }
  entry.pending = null;
  const definitive = result.status === 'available' || result.status === 'unavailable';
  if (definitive) {
    entry.result = result;
    entry.expiresAt = cacheClock(opts) + HELLO_AVAILABILITY_CACHE_TTL_MS;
  } else {
    // Неопределённый ответ не кешируем — следующий вызов повторит проверку.
    const currentBucket = availabilityCache.get(spawnImpl);
    if (currentBucket && currentBucket.get(platform) === entry) currentBucket.delete(platform);
  }
  return { ...result };
}

/**
 * Подтверждение личности Windows Hello (`RequestVerificationAsync`).
 * Возвращает `{ status, raw, ok }`; `ok: true` только при `status: 'verified'`.
 * Таймаут/ошибка запуска → `status: 'unknown', ok: false`; никогда не
 * отклоняется. Ответ `unavailable`/`unknown` сбрасывает закешированную
 * доступность, чтобы следующая проверка отразила изменение состояния ОС.
 *
 * @param {unknown} reason
 * @param {{ spawn?: Function, timeoutMs?: number, platform?: string }} [options]
 */
async function runHelloVerify(reason, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const platform = typeof opts.platform === 'string' ? opts.platform : process.platform;
  if (platform !== 'win32') return { status: 'unknown', raw: '', ok: false };
  const spawnImpl = typeof opts.spawn === 'function' ? opts.spawn : spawn;
  const result = await runPowerShellScript(buildHelloVerifyScript(reason), opts, DEFAULT_VERIFY_TIMEOUT_MS);
  if (result.timedOut || result.failed) {
    invalidateHelloAvailability(spawnImpl, platform);
    return { status: 'unknown', raw: '', ok: false };
  }
  const parsed = parseHelloVerification(result.stdout);
  if (result.code !== 0) {
    invalidateHelloAvailability(spawnImpl, platform);
    return { status: 'unknown', raw: parsed.raw, ok: false };
  }
  if (parsed.status === 'unavailable' || parsed.status === 'unknown') {
    invalidateHelloAvailability(spawnImpl, platform);
  }
  return { status: parsed.status, raw: parsed.raw, ok: parsed.status === 'verified' };
}

module.exports = {
  HELLO_STATUS,
  HELLO_VERIFICATION_STATUS,
  DEFAULT_REASON,
  MAX_REASON_LENGTH,
  HELLO_AVAILABILITY_CACHE_TTL_MS,
  parseHelloAvailability,
  parseHelloVerification,
  sanitizeHelloReason,
  buildHelloAvailabilityScript,
  buildHelloVerifyScript,
  runHelloAvailability,
  runHelloVerify,
  resetHelloAvailabilityCache,
};
