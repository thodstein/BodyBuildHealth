#!/usr/bin/env node
/**
 * android-smoke.mjs — boot-смоук debug-APK на эмуляторе/устройстве через adb.
 *
 * Используется:
 *   • в CI джобой smoke (.github/workflows/android-apk.yml) на эмуляторе API 36
 *     (reactivecircus/android-emulator-runner) — проверяет, что debug-APK
 *     ставится, MainActivity выходит на передний план, WebView рисует экран
 *     (PNG-скриншот), процесс жив и в logcat нет крашей;
 *   • локально — при запущенном эмуляторе (см. .opencode/skills/android-emulator):
 *     node scripts/android-smoke.mjs --apk android/app/build/outputs/apk/debug/app-debug.apk
 *
 * Только встроенные модули Node >= 20, кроссплатформенно (Windows/linux/macOS).
 * adb ищется в ANDROID_HOME / ANDROID_SDK_ROOT / %LOCALAPPDATA%\Android\Sdk /
 * C:\Android\Sdk / ~/Android/Sdk / PATH.
 *
 * Артефакты в --out (по умолчанию android-smoke-report):
 *   smoke-01-launch.png, logcat.txt, report.json, report.txt.
 *
 * Коды выхода: 0 — все проверки прошли; 1 — смоук упал (есть [FAIL] в отчёте);
 * 2 — ошибка использования/окружения (флаги, нет adb/устройства/APK).
 *
 * Примеры:
 *   node scripts/android-smoke.mjs --apk android-smoke/app-debug.apk --out android-smoke-report
 *   node scripts/android-smoke.mjs --package com.healthengine.app --timeout 45000
 *   node scripts/android-smoke.mjs --help
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_APK = 'android/app/build/outputs/apk/debug/app-debug.apk';
const DEFAULT_OUT = 'android-smoke-report';
const DEFAULT_PACKAGE = 'com.healthengine.app';
const DEFAULT_TIMEOUT_MS = 30000;
const WEBVIEW_SETTLE_MS = 4000;
export const SCREENSHOT_MIN_BYTES = 15000;
export const SCREENSHOT_MIN_DIMENSION = 300;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_CRASH_ENTRIES = 20;
const CRASH_WINDOW_LINES = 8;
const RESUMED_KEY = /(?:ResumedActivity|mResumedActivity|topResumedActivity)\b/;

const USAGE = `[android-smoke] boot-смоук debug-APK через adb

Использование:
  node scripts/android-smoke.mjs [--apk <path>] [--out <dir>] [--package <id>] [--timeout <ms>]

Флаги:
  --apk <path>      APK для установки (по умолчанию ${DEFAULT_APK})
  --out <dir>       каталог отчёта (по умолчанию ${DEFAULT_OUT})
  --package <id>    package id приложения (по умолчанию ${DEFAULT_PACKAGE})
  --timeout <ms>    ожидание resumed-активности после am start (по умолчанию ${DEFAULT_TIMEOUT_MS})
  -h, --help        эта справка

Требуется ровно одно онлайн-устройство/эмулятор в состоянии device (adb devices).`;

export class ConfigError extends Error {}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function oneLine(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncate(value, max) {
  const s = String(value ?? '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function envGet(name) {
  const direct = process.env[name];
  if (direct !== undefined) return direct;
  const key = Object.keys(process.env).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? process.env[key] : '';
}

export function parseArgs(argv) {
  const opts = { apk: DEFAULT_APK, out: DEFAULT_OUT, pkg: DEFAULT_PACKAGE, timeoutMs: DEFAULT_TIMEOUT_MS, help: false };
  const valueFor = (raw, i) => {
    if (raw.includes('=')) return { value: raw.slice(raw.indexOf('=') + 1), next: i };
    const next = argv[i + 1];
    if (next === undefined || String(next).startsWith('--')) throw new ConfigError(`флаг ${raw} требует значение`);
    return { value: String(next), next: i + 1 };
  };
  for (let i = 0; i < argv.length; i++) {
    const raw = String(argv[i]);
    const flag = raw.includes('=') ? raw.slice(0, raw.indexOf('=')) : raw;
    if (flag === '-h' || flag === '--help') {
      opts.help = true;
    } else if (flag === '--apk') {
      const r = valueFor(raw, i);
      opts.apk = r.value.trim();
      i = r.next;
    } else if (flag === '--out') {
      const r = valueFor(raw, i);
      opts.out = r.value.trim();
      i = r.next;
    } else if (flag === '--package') {
      const r = valueFor(raw, i);
      opts.pkg = r.value.trim();
      i = r.next;
    } else if (flag === '--timeout') {
      const r = valueFor(raw, i);
      const n = Number(r.value);
      if (!Number.isInteger(n) || n <= 0) {
        throw new ConfigError(`--timeout должен быть целым > 0 (мс), получено "${r.value}"`);
      }
      opts.timeoutMs = n;
      i = r.next;
    } else {
      throw new ConfigError(`неизвестный аргумент: ${raw}`);
    }
  }
  if (opts.help) return opts;
  if (!opts.apk) throw new ConfigError('--apk не может быть пустым');
  if (!opts.out) throw new ConfigError('--out не может быть пустым');
  if (!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/.test(opts.pkg)) {
    throw new ConfigError(`--package не похож на Android package id: "${opts.pkg}"`);
  }
  return opts;
}

function resolveAdb() {
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const candidates = [];
  for (const key of ['ANDROID_HOME', 'ANDROID_SDK_ROOT']) {
    const sdk = envGet(key);
    if (sdk) candidates.push(join(sdk, 'platform-tools', exe));
  }
  if (process.platform === 'win32') {
    const local = envGet('LOCALAPPDATA');
    if (local) candidates.push(join(local, 'Android', 'Sdk', 'platform-tools', exe));
    candidates.push('C:\\Android\\Sdk\\platform-tools\\adb.exe');
  }
  candidates.push(join(homedir(), 'Android', 'Sdk', 'platform-tools', exe));
  for (const dir of envGet('PATH').split(delimiter)) {
    if (dir) candidates.push(join(dir, exe));
  }
  let checked = 0;
  for (const candidate of candidates) {
    checked++;
    try {
      if (existsSync(candidate) && statSync(candidate).isFile()) return { path: candidate, checked };
    } catch {
      // нечитаемый кандидат — пробуем следующий
    }
  }
  return { path: null, checked };
}

/**
 * Запуск adb с обязательным таймаутом. Возвращает { ok, status, stdout, stderr, message }.
 * При binary: true stdout — Buffer (для screencap -p), иначе — строка utf8.
 */
function runAdb(adb, args, opts = {}) {
  const { timeout = 30000, binary = false, maxBuffer = binary ? 32 * 1024 * 1024 : 8 * 1024 * 1024 } = opts;
  const result = spawnSync(adb, args, {
    timeout,
    maxBuffer,
    windowsHide: true,
    ...(binary ? {} : { encoding: 'utf8' }),
  });
  const rawOut = result.stdout ?? (binary ? Buffer.alloc(0) : '');
  const rawErr = result.stderr ?? (binary ? Buffer.alloc(0) : '');
  const stdout = binary ? (Buffer.isBuffer(rawOut) ? rawOut : Buffer.from(String(rawOut))) : String(rawOut);
  const stderr = Buffer.isBuffer(rawErr) ? rawErr.toString('utf8') : String(rawErr);
  const cmd = `adb ${args.join(' ')}`;
  if (result.error) {
    const timedOut = result.error.code === 'ETIMEDOUT' || result.signal === 'SIGTERM';
    const message = timedOut ? `${cmd}: таймаут ${timeout} мс` : `${cmd}: не запустился (${result.error.message})`;
    return { ok: false, status: result.status, stdout, stderr, message };
  }
  if (result.status !== 0) {
    const detail = truncate(oneLine(stderr) || oneLine(stdout), 300);
    return {
      ok: false,
      status: result.status,
      stdout,
      stderr,
      message: `${cmd}: exit ${result.status}${detail ? ` — ${detail}` : ''}`,
    };
  }
  return { ok: true, status: 0, stdout, stderr, message: '' };
}

export function parseDevices(output) {
  const devices = [];
  for (const raw of String(output ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('*') || /^List of devices/i.test(line)) continue;
    const m = /^(\S+)\s+(\S+)/.exec(line);
    if (m) devices.push({ serial: m[1], state: m[2] });
  }
  return devices;
}

/** Выбирает ровно одно онлайн-устройство (state=device); иначе бросает ConfigError. */
export function selectOnlineDevice(devices) {
  const list = Array.isArray(devices) ? devices : [];
  const online = list.filter((d) => d.state === 'device');
  if (list.length === 0) {
    throw new ConfigError(
      'adb не видит ни одного устройства/эмулятора (adb devices пуст). Запустите эмулятор (например, bbh_api36) и повторите.',
    );
  }
  if (online.length === 0) {
    const states = list.map((d) => `${d.serial}: ${d.state}`).join(', ');
    throw new ConfigError(
      `нет онлайн-устройств в состоянии device (${states}). Разблокируйте/авторизуйте устройство или перезапустите эмулятор.`,
    );
  }
  if (online.length > 1) {
    throw new ConfigError(
      `найдено несколько онлайн-устройств (${online.map((d) => d.serial).join(', ')}). ` +
        'Оставьте одно устройство/эмулятор — смоук запускается на конкретном APK.',
    );
  }
  return online[0].serial;
}

/** Ищет строку ResumedActivity/mResumedActivity/topResumedActivity с нашим пакетом. */
export function parseResumedActivity(dump, pkg) {
  const escaped = escapeRegExp(pkg);
  const componentRe = new RegExp(`(${escaped}\\/[\\w.$]+)`);
  for (const raw of String(dump ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || !line.includes(pkg) || !RESUMED_KEY.test(line)) continue;
    const m = componentRe.exec(line);
    return { component: m ? m[1] : line.slice(0, 200), line: line.slice(0, 300) };
  }
  return null;
}

/**
 * Ищет краши приложения в logcat.
 * События краша — строки с `FATAL EXCEPTION`, `Fatal signal` или `ANR in `:
 *   • `FATAL EXCEPTION` — только если `Process: <pkg>` есть в этой строке или
 *     одной из следующих ≤ 8 строк (чужие краши не считаются);
 *   • `Fatal signal` — если `<pkg>` (например `>>> <pkg> <<<` / Cmdline) есть в
 *     окне ±8 строк вокруг события;
 *   • `ANR in <pkg>` — совпадение пакета в самой строке события.
 * Возвращает массив уникальных записей `{ line, text }`: `line` — 1-based номер
 * строки в logcat, `text` — обрезанная строка события (≤ 300 символов).
 */
export function findCrashes(logcat, pkg) {
  const lines = String(logcat ?? '').split(/\r?\n/);
  const pkgText = String(pkg ?? '').trim();
  if (!pkgText) return [];
  const escaped = escapeRegExp(pkgText);
  const pkgRe = new RegExp(`(?<![A-Za-z0-9_.])${escaped}(?![A-Za-z0-9_.])`);
  const processRe = new RegExp(`Process:\\s*${escaped}(?![A-Za-z0-9_.])`);
  const anrRe = new RegExp(`ANR in\\s+${escaped}(?![A-Za-z0-9_.])`);
  const crashes = [];
  for (let i = 0; i < lines.length; i++) {
    if (crashes.length >= MAX_CRASH_ENTRIES) break;
    const line = lines[i];
    let hit = false;
    if (line.includes('FATAL EXCEPTION')) {
      const end = Math.min(lines.length - 1, i + CRASH_WINDOW_LINES);
      for (let j = i; j <= end; j++) {
        if (processRe.test(lines[j])) {
          hit = true;
          break;
        }
      }
    } else if (line.includes('Fatal signal')) {
      const start = Math.max(0, i - CRASH_WINDOW_LINES);
      const end = Math.min(lines.length - 1, i + CRASH_WINDOW_LINES);
      for (let j = start; j <= end; j++) {
        if (pkgRe.test(lines[j])) {
          hit = true;
          break;
        }
      }
    } else if (line.includes('ANR in ')) {
      hit = anrRe.test(line);
    }
    if (!hit) continue;
    crashes.push({ line: i + 1, text: line.trim().slice(0, 300) });
  }
  return crashes;
}

/**
 * Проверяет PNG-скриншот: сигнатуру PNG, IHDR-размеры (ширина/высота — байты
 * 16..24 big-endian, ≥ SCREENSHOT_MIN_DIMENSION px) и размер файла
 * (≥ SCREENSHOT_MIN_BYTES байт). Возвращает вердикт `{ ok, ..., detail }`.
 */
export function validateScreenshotPng(buffer) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer ?? []);
  const signatureOk =
    bytes.length >= PNG_SIGNATURE.length && bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
  const hasHeader = signatureOk && bytes.length >= 24;
  const width = hasHeader ? bytes.readUInt32BE(16) : 0;
  const height = hasHeader ? bytes.readUInt32BE(20) : 0;
  const dimensionsOk = hasHeader && width >= SCREENSHOT_MIN_DIMENSION && height >= SCREENSHOT_MIN_DIMENSION;
  const sizeOk = bytes.length >= SCREENSHOT_MIN_BYTES;
  let detail;
  if (!signatureOk) detail = `не PNG: сигнатура ${bytes.subarray(0, 8).toString('hex') || 'пусто'}`;
  else if (!hasHeader) detail = `PNG повреждён: меньше 24 байт (${bytes.length})`;
  else if (!dimensionsOk)
    detail = `PNG слишком мал по разрешению: ${width}×${height} (нужно ≥ ${SCREENSHOT_MIN_DIMENSION}×${SCREENSHOT_MIN_DIMENSION})`;
  else if (!sizeOk) detail = `PNG слишком маленький: ${bytes.length} байт (нужно ≥ ${SCREENSHOT_MIN_BYTES})`;
  else detail = `${bytes.length} байт, ${width}×${height} → smoke-01-launch.png`;
  return {
    ok: signatureOk && dimensionsOk && sizeOk,
    signatureOk,
    dimensionsOk,
    sizeOk,
    width,
    height,
    bytes: bytes.length,
    detail,
  };
}

function writeReports(outDir, report) {
  const jsonPath = join(outDir, 'report.json');
  const txtPath = join(outDir, 'report.txt');
  writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  const lines = [
    `Android debug APK smoke — ${report.pass ? 'PASS' : 'FAIL'}`,
    `time: ${report.timestamp}`,
    `package: ${report.package}`,
    `version: ${report.versionName ?? '—'} (${report.versionCode ?? '—'})`,
    `apk: ${report.apk}`,
    `device: ${report.device}`,
    `adb: ${report.adb}`,
    `launch: status=${report.launchStatus ?? '—'} state=${report.launchState ?? '—'} totalTime=${report.launchTotalTimeMs ?? '—'} ms`,
    `resumedActivity: ${report.resumedActivity ?? '—'}`,
    `processAlive: ${report.processAlive ? 'yes' : 'no'}${report.pid ? ` (pid ${report.pid})` : ''}`,
    `screenshot: ${report.screenshot ?? '—'} (${report.screenshotBytes} bytes)`,
    `crashes: ${report.crashes.length}`,
    'checks:',
    ...report.checks.map((c) => `  [${c.ok ? 'PASS' : 'FAIL'}] ${c.name}${c.detail ? ` — ${c.detail}` : ''}`),
  ];
  writeFileSync(txtPath, `${lines.join('\n')}\n`, 'utf8');
  return { jsonPath, txtPath };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }
  const apkPath = resolve(process.cwd(), opts.apk);
  const outDir = resolve(process.cwd(), opts.out);

  const adbInfo = resolveAdb();
  if (!adbInfo.path) {
    throw new ConfigError(
      'adb не найден. Проверьте ANDROID_HOME / ANDROID_SDK_ROOT / %LOCALAPPDATA%\\Android\\Sdk / ' +
        `C:\\Android\\Sdk / ~/Android/Sdk / PATH (проверено путей: ${adbInfo.checked}).`,
    );
  }
  const adb = adbInfo.path;

  const devicesRes = runAdb(adb, ['devices'], { timeout: 15000 });
  if (!devicesRes.ok) throw new ConfigError(`не удалось получить список устройств: ${devicesRes.message}`);
  const devices = parseDevices(devicesRes.stdout);
  const serial = selectOnlineDevice(devices);

  if (!existsSync(apkPath)) {
    throw new ConfigError(`APK не найден: ${apkPath}. Соберите debug-APK или укажите --apk.`);
  }
  const apkStat = statSync(apkPath);
  if (!apkStat.isFile() || apkStat.size === 0) {
    throw new ConfigError(`APK пустой или не является файлом: ${apkPath}`);
  }
  mkdirSync(outDir, { recursive: true });

  const checks = [];
  const errors = [];
  const check = (name, ok, detail = '') => {
    const passed = Boolean(ok);
    checks.push({ name, ok: passed, detail: String(detail ?? '') });
    return passed;
  };
  check('adb devices', true, `1 online: ${serial}`);

  let versionName = null;
  let versionCode = null;
  let launchStatus = null;
  let launchState = null;
  let launchTotalTimeMs = null;
  let resumedActivity = null;
  let processAlive = false;
  let pid = '';
  let screenshotBytes = 0;
  let crashes = [];

  const finalize = () => {
    const pass = checks.length > 0 && checks.every((c) => c.ok);
    const report = {
      package: opts.pkg,
      versionName,
      versionCode,
      launchStatus,
      launchState,
      launchTotalTimeMs,
      resumedActivity,
      processAlive,
      pid: pid || null,
      screenshot: screenshotBytes > 0 ? 'smoke-01-launch.png' : null,
      screenshotBytes,
      crashes,
      errors,
      device: serial,
      adb,
      apk: apkPath,
      timestamp: new Date().toISOString(),
      checks,
      pass,
    };
    const { jsonPath, txtPath } = writeReports(outDir, report);
    console.log(`[android-smoke] ${pass ? 'PASS' : 'FAIL'} ${opts.pkg} ${versionName ?? '?'} (${versionCode ?? '?'})`);
    console.log(
      `  launch: ${launchStatus ?? '—'} ${launchState ?? ''} ${launchTotalTimeMs ?? '—'} ms | resumed: ${resumedActivity ?? '—'}`,
    );
    console.log(
      `  process: ${processAlive ? `alive${pid ? ` (${pid})` : ''}` : 'dead'} | screenshot: ${screenshotBytes} bytes | crashes: ${crashes.length}`,
    );
    for (const c of checks) {
      if (!c.ok) console.error(`  [FAIL] ${c.name}: ${c.detail}`);
    }
    console.log(`  report: ${jsonPath}`);
    console.log(`  text:   ${txtPath}`);
    return pass ? 0 : 1;
  };

  // 1. Установка (перезапись, test-флаг, выдача runtime-разрешений).
  const install = runAdb(adb, ['-s', serial, 'install', '-r', '-t', '-g', apkPath], { timeout: 180000 });
  const installText = `${install.stdout}\n${install.stderr}`;
  const installOk = install.ok && /^\s*Success\s*$/m.test(installText);
  check(
    'install APK',
    installOk,
    installOk ? truncate(oneLine(installText), 120) : install.message || truncate(oneLine(installText), 300),
  );
  if (!installOk) {
    errors.push('установка APK не удалась — проверки запуска пропущены');
    return finalize();
  }

  // 2. Версия установленного пакета (должна совпасть с версией сборки).
  const dump = runAdb(adb, ['-s', serial, 'shell', 'dumpsys', 'package', opts.pkg], { timeout: 20000 });
  if (dump.ok) {
    const nameMatch = /versionName=([^\s]+)/.exec(dump.stdout);
    const codeMatch = /versionCode=(\d+)/.exec(dump.stdout);
    versionName = nameMatch ? nameMatch[1] : null;
    versionCode = codeMatch ? Number(codeMatch[1]) : null;
  }
  const versionOk = Boolean(versionName) && Number.isInteger(versionCode);
  check(
    'installed package version',
    versionOk,
    versionOk
      ? `${versionName} (${versionCode})`
      : `не найдены versionName/versionCode: ${dump.ok ? 'поля отсутствуют в dumpsys' : dump.message}`,
  );

  // 3. Чистый logcat и холодный старт.
  const clear = runAdb(adb, ['-s', serial, 'logcat', '-c'], { timeout: 15000 });
  check('logcat clear', clear.ok, clear.ok ? '' : clear.message);

  const stop = runAdb(adb, ['-s', serial, 'shell', 'am', 'force-stop', opts.pkg], { timeout: 15000 });
  check('force-stop', stop.ok, stop.ok ? opts.pkg : stop.message);

  const component = `${opts.pkg}/.MainActivity`;
  const start = runAdb(adb, ['-s', serial, 'shell', 'am', 'start', '-W', '-n', component], { timeout: 30000 });
  const startText = `${start.stdout}\n${start.stderr}`;
  const statusMatch = /Status:\s*(\S+)/.exec(startText);
  const totalMatch = /TotalTime:\s*(\d+)/.exec(startText);
  const stateMatch = /LaunchState:\s*(\S+)/.exec(startText);
  launchStatus = statusMatch ? statusMatch[1] : null;
  launchState = stateMatch ? stateMatch[1] : null;
  launchTotalTimeMs = totalMatch ? Number(totalMatch[1]) : null;
  const startOk = start.ok && launchStatus?.toLowerCase() === 'ok' && Number.isFinite(launchTotalTimeMs);
  check(
    'am start -W',
    startOk,
    startOk
      ? `${launchStatus} ${launchState ?? ''} ${launchTotalTimeMs} ms`
      : start.message || truncate(oneLine(startText), 300),
  );

  // 4. Ждём выхода MainActivity на передний план (опрос раз в секунду до timeout).
  const pollStarted = Date.now();
  let resumed = null;
  let pollAttempts = 0;
  let lastPollError = '';
  for (;;) {
    pollAttempts++;
    const activityDump = runAdb(adb, ['-s', serial, 'shell', 'dumpsys', 'activity', 'activities'], {
      timeout: 20000,
    });
    if (activityDump.ok) {
      resumed = parseResumedActivity(activityDump.stdout, opts.pkg);
      if (resumed) break;
    } else {
      lastPollError = activityDump.message;
    }
    const elapsed = Date.now() - pollStarted;
    if (elapsed >= opts.timeoutMs) break;
    await sleep(Math.min(1000, opts.timeoutMs - elapsed));
  }
  resumedActivity = resumed ? resumed.component : null;
  check(
    'resumed activity',
    Boolean(resumedActivity),
    resumedActivity
      ? `${resumedActivity} (${pollAttempts} проверок)`
      : `активность ${opts.pkg} не на переднем плане за ${opts.timeoutMs} мс (${pollAttempts} проверок)` +
          (lastPollError ? `; последняя ошибка: ${lastPollError}` : ''),
  );

  // 5. Даём WebView время загрузить стартовый экран.
  await sleep(WEBVIEW_SETTLE_MS);

  // 6. Процесс жив.
  const pidRes = runAdb(adb, ['-s', serial, 'shell', 'pidof', opts.pkg], { timeout: 10000 });
  pid = pidRes.ok ? pidRes.stdout.trim() : '';
  processAlive = /^\d+(?:\s+\d+)*$/.test(pid);
  check(
    'process alive',
    processAlive,
    processAlive ? `pid ${pid}` : pidRes.ok ? 'pidof пуст — процесс завершился' : pidRes.message,
  );

  // 7. Скриншот: бинарный вывод exec-out, проверка PNG-сигнатуры, IHDR-размеров и размера.
  const shot = runAdb(adb, ['-s', serial, 'exec-out', 'screencap', '-p'], { timeout: 30000, binary: true });
  if (shot.ok && shot.stdout.length > 0) {
    screenshotBytes = shot.stdout.length;
    writeFileSync(join(outDir, 'smoke-01-launch.png'), shot.stdout);
    const verdict = validateScreenshotPng(shot.stdout);
    check('screenshot', verdict.ok, verdict.detail);
  } else {
    check('screenshot', false, shot.message || 'screencap вернул пустой вывод');
  }

  // 8. Logcat целиком — в файл; в консоль только вердикт по крашам.
  const logRes = runAdb(adb, ['-s', serial, 'logcat', '-d', '-v', 'time'], {
    timeout: 30000,
    maxBuffer: 64 * 1024 * 1024,
  });
  const logcatText = logRes.stdout;
  writeFileSync(join(outDir, 'logcat.txt'), logcatText, 'utf8');
  check('logcat dump', logRes.ok, logRes.ok ? `${logcatText.length} символов → logcat.txt` : logRes.message);
  crashes = findCrashes(logcatText, opts.pkg);
  check(
    'no crash markers',
    crashes.length === 0,
    crashes.length === 0
      ? 'FATAL EXCEPTION / Fatal signal / ANR in чисто'
      : `${crashes.length} строк: ${crashes[0].text}`,
  );

  return finalize();
}

function isDirectRun() {
  const entry = process.argv[1];
  if (!entry) return false;
  const self = pathToFileURL(entry).href;
  return process.platform === 'win32' ? self.toLowerCase() === import.meta.url.toLowerCase() : self === import.meta.url;
}

if (isDirectRun()) {
  try {
    process.exitCode = await main();
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(`[android-smoke] ОШИБКА: ${err.message}`);
      console.error(
        'Использование: node scripts/android-smoke.mjs [--apk <path>] [--out <dir>] [--package <id>] [--timeout <ms>]',
      );
      process.exitCode = 2;
    } else {
      console.error(`[android-smoke] НЕОЖИДАННАЯ ОШИБКА: ${err?.stack || err}`);
      process.exitCode = 1;
    }
  }
}
