#!/usr/bin/env node
/**
 * diagnose-windows.mjs — диагностика установленной Windows-версии Health Engine
 * (roadmap, п. 4.1).
 *
 * Скрипт ТОЛЬКО ЧИТАЕТ: не изменяет файлы, не создаёт и не удаляет каталоги,
 * не трогает задания Планировщика Windows и реестр (reg query и PowerShell
 * Get-Item/Get-ScheduledTask — read-only). Ноль внешних зависимостей: только
 * встроенные модули Node (node:*).
 *
 * Использование:
 *   node scripts/diagnose-windows.mjs [--json] [--user-data <dir>] [--exe <path>]
 *                                     [--no-tasks] [--no-registry]
 *
 * Читает и локальный JSONL-журнал диагностики Windows-версии
 * (userData/diagnostics/app-YYYYMMDD*.jsonl; формат и ротация —
 * desktop/diagnostics-log.cjs, каталог — desktop/main.cjs).
 *
 * Экспорт (для тестов и повторного использования):
 *   collectWindowsDiagnostics(options) -> report
 *   formatWindowsDiagnostics(report, { json }) -> string
 *   readDiagnostics(userDataDir, nowMs?, options?) -> diagnostics
 *   parseCliArgs(argv) -> options (бросает Error с code='BAD_ARGS')
 *   runCli(argv, io) -> { exitCode, report? }
 */
import childProcess from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const APP_NAME = 'Health Engine';
export const PROTOCOL_SCHEME = 'healthengine';
export const PROTOCOL_REG_KEY = 'HKCU\\Software\\Classes\\healthengine\\shell\\open\\command';
export const SCHEDULED_TASK_FOLDER = '\\HealthEngine\\';

export const DEFAULT_USER_DATA_DIR_NAME = 'Health Engine';
export const UPDATE_STATE_FILE = 'update-state.json';
export const UPDATE_HISTORY_FILE = 'update-history.json';
export const UPDATE_ROLLBACK_HOLD_FILE = 'update-rollback-hold.json';
export const REMINDER_STATUS_FILE = 'reminder-tasks-status.json';
export const REMINDER_LOG_FILE = 'reminder-tasks-log.json';
export const DESKTOP_SETTINGS_FILE = 'desktop-settings.json';
export const SPEECH_TMP_DIR_NAME = 'speech-tmp';
export const UPDATES_DIR_NAME = 'updates';
// Каталог JSONL-журнала диагностики: desktop/main.cjs (diagnosticsDir) и
// desktop/diagnostics-log.cjs (`<dir>/app-YYYYMMDD.jsonl`, ротации
// `app-YYYYMMDD.N.jsonl`, N=1 — самая свежая).
export const DIAGNOSTICS_DIR_NAME = 'diagnostics';

export const UPDATE_HISTORY_LIMIT = 10;
export const REMINDER_LOG_LIMIT = 5;
export const DIAGNOSTICS_TAIL_DEFAULT = 20;
export const DIAGNOSTICS_TAIL_MAX = 200;
// Активный файл журнала ротируется при ~2 МБ (MAX_LOG_BYTES в
// desktop/diagnostics-log.cjs), поэтому для обычных файлов читается весь
// последний файл; файлы больше лимита — только хвост (защита от гигантских).
export const MAX_DIAGNOSTICS_READ_BYTES = 2 * 1024 * 1024;
// Те же лимиты, что в desktop/updater.cjs (MAX_INSTALLER_BYTES) и в постановке 4.1.
export const MAX_UPDATES_BYTES = 1536 * 1024 * 1024; // 1.5 ГиБ
export const LOW_DISK_BYTES = 2 * 1024 * 1024 * 1024; // 2 ГиБ
export const OLD_ROLLBACK_AGE_DAYS = 30;

export const VERSION_TIMEOUT_MS = 8000;
export const TASKS_TIMEOUT_MS = 10000;
export const REG_TIMEOUT_MS = 5000;

const MAX_JSON_FILE_BYTES = 2 * 1024 * 1024;
// Формат записей desktop/diagnostics-log.cjs: { ts, event, data } (ts — ISO).
// Читатель также терпит расширенный вариант { ts|timestamp, level, event,
// message, data|meta }: неизвестные поля игнорируются, вложенные объекты в
// message не попадают.
const DIAGNOSTICS_FILE_PATTERN = /^app-.*\.jsonl$/;
const DIAGNOSTICS_ROTATED_NAME_PATTERN = /^app-(\d{8})(?:\.(\d+))?\.jsonl$/;
const DIAGNOSTICS_EVENT_MAX = 80;
const DIAGNOSTICS_MESSAGE_MAX = 300;
const DIAGNOSTICS_DATA_VALUE_MAX = 120;
const DIAGNOSTICS_DATA_KEYS_MAX = 8;
const DIAGNOSTICS_LEVELS = new Set(['error', 'warn', 'info', 'debug']);
// Те же ключи, что редактирует desktop/diagnostics-log.cjs при записи.
const DIAGNOSTICS_SENSITIVE_KEY_PATTERN = /token|password|secret|pin|cookie|authorization/i;
const DIAGNOSTICS_REDACTED = '[redacted]';
const SIGNATURE_STATUSES = new Set(['valid', 'unsigned', 'unknown', 'invalid']);
const POWERSHELL_ARGS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command'];
const VERSION_SCRIPT =
  "$ErrorActionPreference = 'Stop'; try { $v = (Get-Item -LiteralPath $env:HE_DIAG_EXE -ErrorAction Stop).VersionInfo.ProductVersion; if ($null -eq $v) { $v = '' }; Write-Output ([string]$v) } catch { [Console]::Error.WriteLine([string]$_.Exception.Message); exit 1 }";
const TASKS_SCRIPT = [
  "$ErrorActionPreference = 'Stop';",
  'try {',
  "  $tasks = @(Get-ScheduledTask -TaskPath '\\HealthEngine\\' -ErrorAction SilentlyContinue | Where-Object { $null -ne $_ } | ForEach-Object { [string]$_.TaskName });",
  '  foreach ($t in $tasks) { if (-not [string]::IsNullOrWhiteSpace($t)) { Write-Output $t } }',
  '  exit 0',
  '} catch {',
  '  [Console]::Error.WriteLine([string]$_.Exception.Message);',
  '  exit 1',
  '}',
].join(' ');

export const CLI_USAGE = `Использование: node scripts/diagnose-windows.mjs [опции]

  --json               Вывести отчёт в формате JSON
  --user-data <dir>    Каталог данных приложения (по умолчанию %APPDATA%\\Health Engine)
  --exe <path>         Путь к установленному Health Engine.exe
  --no-tasks           Не запрашивать задания Планировщика Windows
  --no-registry        Не проверять регистрацию протокола healthengine://
  -h, --help           Показать эту справку

Скрипт только читает данные и ничего не изменяет.`;

/* ------------------------------------------------------------------ */
/* Мелкие безопасные хелперы (никогда не бросают на мусоре)             */
/* ------------------------------------------------------------------ */

function errorMessage(error, maxLen = 300) {
  try {
    if (error && typeof error.message === 'string' && error.message.trim()) {
      return error.message.replace(/\s+/g, ' ').trim().slice(0, maxLen);
    }
    const text = String(error ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    return text ? text.slice(0, maxLen) : 'неизвестная ошибка';
  } catch {
    return 'неизвестная ошибка';
  }
}

function cleanText(value, maxLen = 300) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function cleanToken(value, maxLen = 64) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f\s]+/g, '')
    .trim()
    .slice(0, maxLen);
}

function baseName(value, maxLen = 260) {
  const text = cleanText(value, maxLen * 2);
  if (!text) return '';
  const base = text.replace(/\\/g, '/').split('/').pop() || '';
  if (!base || base === '.' || base === '..') return '';
  return base.slice(0, maxLen);
}

function toTimestamp(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.trunc(value) : 0;
}

function toCount(value) {
  if (Array.isArray(value)) return value.length;
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.trunc(value);
  return 0;
}

function normalizeSignatureStatus(value) {
  const text = cleanToken(value, 16).toLowerCase();
  return SIGNATURE_STATUSES.has(text) ? text : '';
}

function toBooleanOrNull(value) {
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === 0) return value === 1;
  return null;
}

export function formatBytes(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${Math.trunc(bytes)} Б`;
  const units = ['КиБ', 'МиБ', 'ГиБ', 'ТиБ'];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[index]}`;
}

function parseVersionParts(value) {
  if (typeof value !== 'string') return null;
  const match = /^[vV]?(\d+(?:\.\d+){0,3})$/.exec(value.trim());
  if (!match) return null;
  const parts = [];
  for (const raw of match[1].split('.')) {
    const num = Number(raw);
    if (!Number.isSafeInteger(num) || num < 0) return null;
    parts.push(num);
  }
  return parts;
}

export function isNewerVersion(latest, current) {
  const left = parseVersionParts(latest);
  const right = parseVersionParts(current);
  if (!left || !right) return false;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const lv = left[i] || 0;
    const rv = right[i] || 0;
    if (lv > rv) return true;
    if (lv < rv) return false;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Пути по умолчанию                                                   */
/* ------------------------------------------------------------------ */

function resolveEnv(options) {
  return options && options.env && typeof options.env === 'object' ? options.env : process.env;
}

function defaultUserDataDir(env) {
  const appData = typeof env.APPDATA === 'string' && env.APPDATA.trim() ? env.APPDATA.trim() : '';
  const base = appData || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(base, DEFAULT_USER_DATA_DIR_NAME);
}

function defaultInstalledExePath(env) {
  const localAppData = typeof env.LOCALAPPDATA === 'string' && env.LOCALAPPDATA.trim() ? env.LOCALAPPDATA.trim() : '';
  const base = localAppData || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, 'Programs', DEFAULT_USER_DATA_DIR_NAME, `${APP_NAME}.exe`);
}

/* ------------------------------------------------------------------ */
/* Толерантное чтение файлов (только чтение)                            */
/* ------------------------------------------------------------------ */

function readJsonFile(filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch (error) {
    const missing = error && error.code === 'ENOENT';
    return { exists: false, parseError: missing ? null : errorMessage(error, 200), value: null };
  }
  try {
    if (!stat.isFile()) return { exists: true, parseError: 'не файл', value: null };
    if (stat.size > MAX_JSON_FILE_BYTES) return { exists: true, parseError: 'файл слишком большой', value: null };
    const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    try {
      return { exists: true, parseError: null, value: JSON.parse(text) };
    } catch (error) {
      return { exists: true, parseError: `некорректный JSON: ${errorMessage(error, 160)}`, value: null };
    }
  } catch (error) {
    return { exists: true, parseError: errorMessage(error, 200), value: null };
  }
}

function readUserDataInfo(userDataDir) {
  const result = { dir: userDataDir, exists: false, error: null };
  try {
    const stat = fs.statSync(userDataDir);
    if (stat.isDirectory()) result.exists = true;
    else result.error = 'путь не является каталогом';
  } catch (error) {
    if (!(error && error.code === 'ENOENT')) result.error = errorMessage(error, 200);
  }
  return result;
}

function readUpdateState(userDataDir) {
  const file = path.join(userDataDir, UPDATE_STATE_FILE);
  const { exists, parseError, value } = readJsonFile(file);
  const result = {
    file,
    exists,
    parseError,
    phase: '',
    currentVersion: '',
    latestVersion: '',
    errorCode: '',
    signatureStatus: '',
    checksumVerified: false,
    installerName: '',
  };
  if (!exists || parseError) return result;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    result.parseError = 'ожидался JSON-объект';
    return result;
  }
  // Формат desktop/main.cjs: { version: 1, status: {...}, installerPath, sha256 }.
  // installerPath/sha256 намеренно не попадают в отчёт.
  const status =
    value.status && typeof value.status === 'object' && !Array.isArray(value.status) ? value.status : value;
  result.phase = cleanToken(status.phase, 32);
  result.currentVersion = cleanToken(status.currentVersion, 64);
  result.latestVersion = cleanToken(status.latestVersion, 64);
  result.errorCode = cleanToken(status.errorCode, 64);
  result.signatureStatus = normalizeSignatureStatus(status.signatureStatus);
  result.checksumVerified = status.checksumVerified === true;
  result.installerName = baseName(status.installerName, 260);
  return result;
}

function sanitizeHistoryEvent(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const phase = cleanToken(raw.phase, 32);
  if (!phase) return null;
  return {
    at: toTimestamp(raw.at),
    phase,
    fromVersion: cleanToken(raw.fromVersion, 64),
    latestVersion: cleanToken(raw.latestVersion, 64),
    errorCode: cleanToken(raw.errorCode, 64),
  };
}

function readUpdateHistory(userDataDir) {
  const file = path.join(userDataDir, UPDATE_HISTORY_FILE);
  const { exists, parseError, value } = readJsonFile(file);
  const result = { file, exists, parseError, total: 0, events: [] };
  if (!exists || parseError) return result;
  const list = Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : null;
  if (!list) {
    result.parseError = 'ожидался JSON-массив событий';
    return result;
  }
  const events = [];
  for (const raw of list) {
    const clean = sanitizeHistoryEvent(raw);
    if (clean) events.push(clean);
  }
  result.total = events.length;
  result.events = events.slice(-UPDATE_HISTORY_LIMIT);
  return result;
}

function readReminderStatus(userDataDir) {
  const file = path.join(userDataDir, REMINDER_STATUS_FILE);
  const { exists, parseError, value } = readJsonFile(file);
  const result = {
    file,
    exists,
    parseError,
    ok: false,
    expected: 0,
    registered: 0,
    missing: 0,
    error: '',
    lastSyncAt: 0,
  };
  if (!exists || parseError) return result;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    result.parseError = 'ожидался JSON-объект';
    return result;
  }
  result.ok = value.ok === true;
  result.expected = toCount(value.expected);
  result.registered = toCount(value.registered);
  result.missing = toCount(value.missing);
  result.error = cleanText(value.error, 400);
  result.lastSyncAt = toTimestamp(value.lastSyncAt);
  return result;
}

function sanitizeReminderLogEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return {
    at: toTimestamp(raw.at),
    ok: raw.ok === true,
    skipped: raw.skipped === true,
    expected: toCount(raw.expected),
    registered: toCount(raw.registered),
    missing: toCount(raw.missing),
    error: cleanText(raw.error, 400),
  };
}

function readReminderLog(userDataDir) {
  const file = path.join(userDataDir, REMINDER_LOG_FILE);
  const { exists, parseError, value } = readJsonFile(file);
  const result = { file, exists, parseError, total: 0, events: [] };
  if (!exists || parseError) return result;
  if (!Array.isArray(value)) {
    result.parseError = 'ожидался JSON-массив записей';
    return result;
  }
  const events = [];
  for (const raw of value) {
    const clean = sanitizeReminderLogEntry(raw);
    if (clean) events.push(clean);
  }
  result.total = events.length;
  result.events = events.slice(-REMINDER_LOG_LIMIT);
  return result;
}

function readUpdatesDir(updatesDir, nowMs) {
  const result = {
    dir: updatesDir,
    exists: false,
    parseError: null,
    entries: [],
    totalBytes: 0,
    installerCount: 0,
    partCount: 0,
  };
  let dirents;
  try {
    const stat = fs.statSync(updatesDir);
    if (!stat.isDirectory()) {
      result.exists = true;
      result.parseError = 'не каталог';
      return result;
    }
    result.exists = true;
    dirents = fs.readdirSync(updatesDir, { withFileTypes: true });
  } catch (error) {
    if (!(error && error.code === 'ENOENT')) result.parseError = errorMessage(error, 200);
    return result;
  }
  for (const dirent of dirents) {
    const name = typeof dirent.name === 'string' ? dirent.name : String(dirent.name || '');
    if (!/\.(exe|part)$/i.test(name)) continue;
    let stat;
    try {
      stat = fs.statSync(path.join(updatesDir, name));
    } catch {
      continue;
    }
    if (!stat.isFile()) continue;
    const ageDays = Math.max(0, Math.round(((nowMs - stat.mtimeMs) / 86400000) * 10) / 10);
    const kind = /\.part$/i.test(name) ? 'part' : 'exe';
    const entry = {
      name,
      kind,
      size: stat.size,
      mtimeMs: Math.trunc(stat.mtimeMs),
      mtime: new Date(stat.mtimeMs).toISOString(),
      ageDays,
    };
    result.entries.push(entry);
    result.totalBytes += stat.size;
    if (kind === 'part') result.partCount += 1;
    else result.installerCount += 1;
  }
  result.entries.sort((a, b) => a.name.localeCompare(b.name));
  return result;
}

function readRollbackHold(userDataDir) {
  const file = path.join(userDataDir, UPDATE_ROLLBACK_HOLD_FILE);
  const { exists, parseError, value } = readJsonFile(file);
  const result = { file, exists, parseError, value: null };
  if (!exists || parseError) return result;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    result.parseError = 'ожидался JSON-объект';
    return result;
  }
  const subset = {};
  let count = 0;
  for (const key of Object.keys(value)) {
    if (count >= 24) break;
    const cleanKey = cleanToken(key, 64);
    if (!cleanKey) continue;
    const raw = value[key];
    if (typeof raw === 'string') subset[cleanKey] = cleanText(raw, 300);
    else if (typeof raw === 'number' && Number.isFinite(raw)) subset[cleanKey] = raw;
    else if (typeof raw === 'boolean' || raw === null) subset[cleanKey] = raw;
    else continue;
    count += 1;
  }
  result.value = subset;
  return result;
}

function readSpeechTmp(userDataDir) {
  const dir = path.join(userDataDir, SPEECH_TMP_DIR_NAME);
  const result = { dir, exists: false, fileCount: 0, totalBytes: 0, files: [], parseError: null };
  try {
    const stat = fs.statSync(dir);
    if (!stat.isDirectory()) {
      result.exists = true;
      result.parseError = 'не каталог';
      return result;
    }
    result.exists = true;
    const names = fs.readdirSync(dir);
    for (const name of names) {
      try {
        const fileStat = fs.statSync(path.join(dir, name));
        if (!fileStat.isFile()) continue;
        result.fileCount += 1;
        result.totalBytes += fileStat.size;
        result.files.push({ name, size: fileStat.size });
      } catch {
        /* запись могла исчезнуть — пропускаем */
      }
    }
  } catch (error) {
    if (!(error && error.code === 'ENOENT')) result.parseError = errorMessage(error, 200);
  }
  result.files.sort((a, b) => a.name.localeCompare(b.name));
  return result;
}

function readDesktopSettings(userDataDir) {
  const file = path.join(userDataDir, DESKTOP_SETTINGS_FILE);
  const { exists, parseError, value } = readJsonFile(file);
  const result = { file, exists, parseError, closeToTray: null, startAtLogin: null };
  if (!exists || parseError) return result;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    result.parseError = 'ожидался JSON-объект';
    return result;
  }
  result.closeToTray = toBooleanOrNull(value.closeToTray);
  result.startAtLogin = toBooleanOrNull(value.startAtLogin);
  return result;
}

/* ------------------------------------------------------------------ */
/* Журнал локальной диагностики (userData/diagnostics/*.jsonl)          */
/* ------------------------------------------------------------------ */

function normalizeDiagnosticsTail(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DIAGNOSTICS_TAIL_DEFAULT;
  const intValue = Math.floor(value);
  if (intValue < 1) return 1;
  if (intValue > DIAGNOSTICS_TAIL_MAX) return DIAGNOSTICS_TAIL_MAX;
  return intValue;
}

function parseDiagnosticsFileName(name) {
  const match = DIAGNOSTICS_ROTATED_NAME_PATTERN.exec(name);
  if (!match) return null;
  return { date: match[1], index: match[2] ? Number(match[2]) : 0 };
}

/**
 * Хронологический порядок файлов (старые → новые), как в
 * desktop/diagnostics-log.cjs: по дате, внутри даты ротации .max → .1,
 * активный файл `app-YYYYMMDD.jsonl` последний.
 */
function sortDiagnosticsFilesChronologically(names) {
  return names.slice().sort((left, right) => {
    const leftParsed = parseDiagnosticsFileName(left);
    const rightParsed = parseDiagnosticsFileName(right);
    if (leftParsed && rightParsed) {
      if (leftParsed.date !== rightParsed.date) return leftParsed.date < rightParsed.date ? -1 : 1;
      return rightParsed.index - leftParsed.index;
    }
    if (leftParsed) return -1;
    if (rightParsed) return 1;
    if (left < right) return -1;
    return left > right ? 1 : 0;
  });
}

function normalizeDiagnosticsLevel(value) {
  const token = typeof value === 'string' ? cleanToken(value, 16).toLowerCase() : '';
  if (!token) return '';
  if (token === 'warning') return 'warn';
  if (token === 'err' || token === 'fatal' || token === 'critical') return 'error';
  return DIAGNOSTICS_LEVELS.has(token) ? token : '';
}

/**
 * Уровень для реальных событий desktop/main.cjs, где в записи нет поля level
 * (пишется только `{ ts, event, data }`).
 */
function deriveDiagnosticsLevel(eventName) {
  if (/error|fail|gone|crash|exception|fatal/i.test(eventName)) return 'error';
  if (/warn|unresponsive|timeout|retry|slow/i.test(eventName)) return 'warn';
  return 'info';
}

function nestedObjectField(object, key) {
  return object && typeof object === 'object' && !Array.isArray(object) ? object[key] : undefined;
}

function resolveDiagnosticsTimestamp(raw) {
  const candidates = [raw.ts, raw.timestamp, raw.at];
  for (const value of candidates) {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.trunc(value);
    if (typeof value === 'string' && value.trim()) {
      const text = value.trim();
      if (/^\d{10,16}$/.test(text)) {
        const numeric = Number(text);
        if (Number.isFinite(numeric) && numeric >= 0) return Math.trunc(numeric);
      }
      const parsed = Date.parse(text);
      if (Number.isFinite(parsed) && parsed >= 0) return Math.trunc(parsed);
    }
  }
  return 0;
}

function formatDiagnosticsDataValue(value, maxLen) {
  if (typeof value === 'string') return cleanText(value, maxLen);
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return '';
}

/** Скалярные поля data/meta в строку `key=value`; вложенные объекты/массивы — мимо. */
function formatDiagnosticsMessageFromData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return '';
  const parts = [];
  for (const key of Object.keys(data)) {
    if (parts.length >= DIAGNOSTICS_DATA_KEYS_MAX) break;
    const cleanKey = cleanToken(key, 32);
    if (!cleanKey) continue;
    const value = data[key];
    if (value === null || typeof value === 'object' || typeof value === 'function' || typeof value === 'undefined') {
      continue;
    }
    const rendered = DIAGNOSTICS_SENSITIVE_KEY_PATTERN.test(cleanKey)
      ? DIAGNOSTICS_REDACTED
      : formatDiagnosticsDataValue(value, DIAGNOSTICS_DATA_VALUE_MAX);
    if (!rendered) continue;
    parts.push(`${cleanKey}=${rendered}`);
  }
  return parts.join(', ').slice(0, DIAGNOSTICS_MESSAGE_MAX);
}

function resolveDiagnosticsMessage(raw) {
  if (typeof raw.message === 'string') {
    const text = cleanText(raw.message, DIAGNOSTICS_MESSAGE_MAX);
    if (text) return text;
  } else if ((typeof raw.message === 'number' && Number.isFinite(raw.message)) || typeof raw.message === 'boolean') {
    return String(raw.message);
  }
  const fromData = formatDiagnosticsMessageFromData(raw.data);
  if (fromData) return fromData;
  return formatDiagnosticsMessageFromData(raw.meta);
}

function resolveDiagnosticsLevel(raw, eventName) {
  const explicit =
    normalizeDiagnosticsLevel(raw.level) ||
    normalizeDiagnosticsLevel(raw.severity) ||
    normalizeDiagnosticsLevel(nestedObjectField(raw.data, 'level')) ||
    normalizeDiagnosticsLevel(nestedObjectField(raw.data, 'severity')) ||
    normalizeDiagnosticsLevel(nestedObjectField(raw.meta, 'level')) ||
    normalizeDiagnosticsLevel(nestedObjectField(raw.meta, 'severity'));
  return explicit || deriveDiagnosticsLevel(eventName);
}

function sanitizeDiagnosticsEvent(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rawEvent = typeof raw.event === 'string' ? raw.event : typeof raw.event === 'number' ? String(raw.event) : '';
  const event = cleanToken(rawEvent, DIAGNOSTICS_EVENT_MAX);
  if (!event) return null;
  return {
    at: resolveDiagnosticsTimestamp(raw),
    level: resolveDiagnosticsLevel(raw, event),
    event,
    message: resolveDiagnosticsMessage(raw),
  };
}

/**
 * Читает последний файл журнала: целиком, если он не больше maxBytes, иначе
 * только хвост в maxBytes байт. У хвоста отбрасывается первая (обрезанная)
 * строка, чтобы она не считалась битой.
 */
function readFileTailText(filePath, size, maxBytes) {
  if (size <= maxBytes) {
    const raw = fs.readFileSync(filePath, 'utf8');
    const text = typeof raw === 'string' ? raw.replace(/^\uFEFF/, '') : '';
    return { text, truncated: false };
  }
  const fd = fs.openSync(filePath, 'r');
  try {
    const tailStart = Math.max(0, size - maxBytes);
    const readStart = tailStart > 0 ? tailStart - 1 : 0;
    const readLength = size - readStart;
    const buffer = Buffer.alloc(readLength);
    let offset = 0;
    while (offset < readLength) {
      const bytesRead = fs.readSync(fd, buffer, offset, readLength - offset, readStart + offset);
      if (bytesRead <= 0) break;
      offset += bytesRead;
    }
    let bytes = buffer.subarray(0, offset);
    let chopFirstLine = false;
    if (tailStart > 0 && bytes.length > 0) {
      chopFirstLine = bytes[0] !== 0x0a;
      bytes = bytes.subarray(1);
    }
    let text = bytes.toString('utf8');
    if (chopFirstLine) {
      const newlineIndex = text.indexOf('\n');
      text = newlineIndex === -1 ? '' : text.slice(newlineIndex + 1);
    }
    return { text, truncated: true };
  } finally {
    fs.closeSync(fd);
  }
}

function readDiagnosticsDir(dir, nowMs, tailLimit) {
  const result = {
    dir,
    exists: false,
    error: null,
    fileCount: 0,
    totalBytes: 0,
    lastFile: '',
    lastFileSize: 0,
    lastFileMtime: null,
    lastFileAgeDays: null,
    lines: 0,
    parseErrors: 0,
    events: [],
    truncated: false,
  };
  if (!dir) return result;
  let dirStat;
  try {
    dirStat = fs.statSync(dir);
  } catch (error) {
    if (!(error && error.code === 'ENOENT')) result.error = errorMessage(error, 200);
    return result;
  }
  if (!dirStat.isDirectory()) {
    result.exists = true;
    result.error = 'не каталог';
    return result;
  }
  result.exists = true;
  let names;
  try {
    const entries = fs.readdirSync(dir);
    names = Array.isArray(entries)
      ? entries.filter((name) => typeof name === 'string' && DIAGNOSTICS_FILE_PATTERN.test(name))
      : [];
  } catch (error) {
    result.error = errorMessage(error, 200);
    return result;
  }
  const fileStats = new Map();
  for (const name of names) {
    try {
      const stat = fs.statSync(path.join(dir, name));
      if (!stat.isFile()) continue;
      fileStats.set(name, { size: stat.size, mtimeMs: stat.mtimeMs });
      result.fileCount += 1;
      result.totalBytes += stat.size;
    } catch {
      /* файл мог исчезнуть между readdir и stat — пропускаем */
    }
  }
  const sorted = sortDiagnosticsFilesChronologically([...fileStats.keys()]);
  if (sorted.length === 0) return result;
  const parsedNames = sorted.filter((name) => parseDiagnosticsFileName(name) !== null);
  const lastFile = parsedNames.length > 0 ? parsedNames[parsedNames.length - 1] : sorted[sorted.length - 1];
  const lastStat = fileStats.get(lastFile);
  result.lastFile = lastFile;
  result.lastFileSize = lastStat ? lastStat.size : 0;
  result.lastFileMtime = lastStat ? Math.trunc(lastStat.mtimeMs) : null;
  if (lastStat && typeof nowMs === 'number' && Number.isFinite(nowMs)) {
    result.lastFileAgeDays = Math.max(0, Math.round(((nowMs - lastStat.mtimeMs) / 86400000) * 10) / 10);
  }
  if (result.lastFileSize === 0) return result;
  let tail;
  try {
    tail = readFileTailText(path.join(dir, lastFile), result.lastFileSize, MAX_DIAGNOSTICS_READ_BYTES);
  } catch (error) {
    result.error = errorMessage(error, 200);
    return result;
  }
  result.truncated = tail.truncated;
  for (const rawLine of tail.text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    result.lines += 1;
    let parsedValue;
    try {
      parsedValue = JSON.parse(line);
    } catch {
      result.parseErrors += 1;
      continue;
    }
    const event = sanitizeDiagnosticsEvent(parsedValue);
    if (!event) {
      result.parseErrors += 1;
      continue;
    }
    result.events.push(event);
    if (result.events.length > tailLimit) result.events.shift();
  }
  return result;
}

/**
 * Читает локальный JSONL-журнал диагностики из `<userDataDir>/diagnostics`
 * (или из явного `options.dir`). Только чтение; ошибки ФС возвращаются в
 * поле `error`, отсутствие каталога/файлов — `exists:false` без исключений.
 * Хвост: последние `options.tail` (1..200, по умолчанию 20) валидных событий
 * последнего файла (по имени/дате, активный `app-YYYYMMDD.jsonl` — последний).
 *
 * @param {string} userDataDir каталог данных приложения
 * @param {number|Date} [nowMs] момент расчёта (для lastFileAgeDays)
 * @param {{ dir?: string, tail?: number }} [options]
 * @returns {object} diagnostics-часть отчёта
 */
export function readDiagnostics(userDataDir, nowMs = Date.now(), options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const resolvedNow =
    nowMs instanceof Date ? nowMs.getTime() : typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const tailLimit = normalizeDiagnosticsTail(opts.tail);
  const base = typeof userDataDir === 'string' && userDataDir.trim() ? userDataDir : '';
  const override = typeof opts.dir === 'string' && opts.dir.trim() ? opts.dir : '';
  const dir = override || (base ? path.join(base, DIAGNOSTICS_DIR_NAME) : '');
  return readDiagnosticsDir(dir, resolvedNow, tailLimit);
}

/* ------------------------------------------------------------------ */
/* Установленное приложение, протокол, Планировщик                      */
/* ------------------------------------------------------------------ */

function runExec(execImpl, file, args, options) {
  if (typeof execImpl !== 'function') return { ok: false, stdout: '', error: 'execFileSync недоступен' };
  try {
    const out = execImpl(file, args, options);
    let stdout = '';
    if (typeof out === 'string') stdout = out;
    else if (Buffer.isBuffer(out)) stdout = out.toString('utf8');
    else if (out && typeof out === 'object' && 'stdout' in out && out.stdout != null) stdout = String(out.stdout);
    else if (out != null) stdout = String(out);
    return { ok: true, stdout, error: null };
  } catch (error) {
    return { ok: false, stdout: '', error: errorMessage(error, 300) };
  }
}

function parseVersionText(stdout) {
  const text = typeof stdout === 'string' ? stdout.replace(/^\uFEFF/, '') : '';
  for (const line of text.split(/\r?\n/)) {
    const token = cleanToken(line, 64);
    if (token) return token;
  }
  return '';
}

function readInstalled(options, env, isWindows, execImpl) {
  const exePath = options.installedExePath || defaultInstalledExePath(env);
  const result = {
    exePath,
    exists: false,
    size: null,
    mtimeMs: null,
    mtime: null,
    version: null,
    versionSource: 'none',
    versionError: null,
    appAsarExists: false,
    error: null,
  };
  try {
    const stat = fs.statSync(exePath);
    if (stat.isFile()) {
      result.exists = true;
      result.size = stat.size;
      result.mtimeMs = Math.trunc(stat.mtimeMs);
      result.mtime = new Date(stat.mtimeMs).toISOString();
    } else {
      result.error = 'путь не является файлом';
    }
  } catch (error) {
    if (!(error && error.code === 'ENOENT')) result.error = errorMessage(error, 200);
  }
  try {
    result.appAsarExists = fs.existsSync(path.join(path.dirname(exePath), 'resources', 'app.asar'));
  } catch {
    result.appAsarExists = false;
  }
  const providedVersion = cleanToken(options.installedVersion, 64);
  if (providedVersion) {
    result.version = providedVersion;
    result.versionSource = 'option';
    return result;
  }
  if (!result.exists || !isWindows) return result;
  const run = runExec(execImpl, 'powershell.exe', [...POWERSHELL_ARGS, VERSION_SCRIPT], {
    encoding: 'utf8',
    timeout: VERSION_TIMEOUT_MS,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...env, HE_DIAG_EXE: exePath },
  });
  if (!run.ok) {
    result.versionError = run.error || 'PowerShell завершился с ошибкой';
    return result;
  }
  const version = parseVersionText(run.stdout);
  if (!version) {
    result.versionError = 'PowerShell не вернул ProductVersion';
    return result;
  }
  result.version = version;
  result.versionSource = 'powershell';
  return result;
}

function parseRegQueryCommand(stdout) {
  const text = typeof stdout === 'string' ? stdout.replace(/^\uFEFF/, '') : '';
  for (const line of text.split(/\r?\n/)) {
    const match = /\bREG_(?:EXPAND_)?SZ\b\s+(.+)$/i.exec(line.trim());
    if (match && match[1].trim()) return cleanText(match[1], 1000);
  }
  return '';
}

function readProtocol(options, isWindows, execImpl) {
  const result = { scheme: PROTOCOL_SCHEME, registered: false, command: '', skipped: false, error: null };
  if (!options.checkRegistry || !isWindows) {
    result.skipped = true;
    return result;
  }
  const run = runExec(execImpl, 'reg.exe', ['query', PROTOCOL_REG_KEY, '/ve'], {
    encoding: 'utf8',
    timeout: REG_TIMEOUT_MS,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (!run.ok) {
    result.error = run.error || 'reg query завершился с ошибкой';
    return result;
  }
  const command = parseRegQueryCommand(run.stdout);
  if (command) {
    result.registered = true;
    result.command = command;
  } else {
    result.error = 'ключ протокола не найден или значение пустое';
  }
  return result;
}

function parseTaskNames(stdout) {
  const text = typeof stdout === 'string' ? stdout.replace(/^\uFEFF/, '') : '';
  const names = new Set();
  for (const line of text.split(/\r?\n/)) {
    const name = cleanText(line, 120);
    if (name) names.add(name);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

function readScheduledTasks(options, isWindows, execImpl) {
  const result = { folder: SCHEDULED_TASK_FOLDER, tasks: null, tasksError: null, skipped: false };
  if (!options.checkTasks || !isWindows) {
    result.skipped = true;
    return result;
  }
  const run = runExec(execImpl, 'powershell.exe', [...POWERSHELL_ARGS, TASKS_SCRIPT], {
    encoding: 'utf8',
    timeout: TASKS_TIMEOUT_MS,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (!run.ok) {
    result.tasksError = run.error || 'PowerShell завершился с ошибкой';
    return result;
  }
  result.tasks = parseTaskNames(run.stdout);
  result.tasksError = null;
  return result;
}

/* ------------------------------------------------------------------ */
/* Свободное место на диске                                             */
/* ------------------------------------------------------------------ */

function statfsNumber(value) {
  if (typeof value === 'bigint') {
    const num = Number(value);
    return Number.isFinite(num) && num >= 0 ? num : null;
  }
  if (typeof value !== 'number') return null;
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function nearestExistingDir(dirPath) {
  let current = path.resolve(dirPath);
  for (let i = 0; i < 32; i += 1) {
    try {
      if (fs.existsSync(current)) return current;
    } catch {
      return current;
    }
    const parent = path.dirname(current);
    if (!parent || parent === current) return current;
    current = parent;
  }
  return current;
}

function readDiskSpace(userDataDir, statfsImpl) {
  const result = { path: userDataDir, freeBytes: null, totalBytes: null, error: null };
  if (typeof statfsImpl !== 'function') {
    result.error = 'statfs недоступен';
    return result;
  }
  try {
    const target = nearestExistingDir(userDataDir);
    result.path = target;
    const stat = statfsImpl(target);
    if (!stat || typeof stat !== 'object') {
      result.error = 'statfs вернул пустой результат';
      return result;
    }
    const bsize = statfsNumber(stat.bsize);
    const blocks = statfsNumber(stat.blocks);
    const bavail = statfsNumber(stat.bavail) ?? statfsNumber(stat.bfree);
    if (bsize !== null && bavail !== null) result.freeBytes = bsize * bavail;
    if (bsize !== null && blocks !== null) result.totalBytes = bsize * blocks;
    if (result.freeBytes === null) result.error = 'statfs не вернул свободное место';
  } catch (error) {
    result.error = errorMessage(error, 200);
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Предупреждения                                                      */
/* ------------------------------------------------------------------ */

function buildWarnings(parts) {
  const {
    userData,
    installed,
    updateState,
    updateHistory,
    reminderStatus,
    reminderLog,
    updates,
    rollbackHold,
    speechTmp,
    desktopSettings,
    diagnostics,
    disk,
  } = parts;
  const warnings = [];

  if (!userData.exists) warnings.push(`Каталог данных приложения не найден: ${userData.dir}.`);
  if (!installed.exists) warnings.push(`Приложение не найдено: ${installed.exePath}.`);

  const jsonFiles = [
    [UPDATE_STATE_FILE, updateState],
    [UPDATE_HISTORY_FILE, updateHistory],
    [REMINDER_STATUS_FILE, reminderStatus],
    [REMINDER_LOG_FILE, reminderLog],
    [DESKTOP_SETTINGS_FILE, desktopSettings],
    [UPDATE_ROLLBACK_HOLD_FILE, rollbackHold],
  ];
  for (const [label, part] of jsonFiles) {
    if (part && part.exists && part.parseError) warnings.push(`Файл ${label} повреждён: ${part.parseError}.`);
  }

  if (updateState.exists && !updateState.parseError) {
    if (updateState.phase === 'error') {
      const code = updateState.errorCode ? ` (код: ${updateState.errorCode})` : '';
      warnings.push(`Последнее обновление завершилось ошибкой${code}.`);
    }
    if (updateState.signatureStatus === 'unsigned') {
      warnings.push(
        'Установщик обновления без цифровой подписи Authenticode (unsigned) — SmartScreen может предупреждать.',
      );
    }
    const current = updateState.currentVersion || installed.version || '';
    if (updateState.latestVersion && current && isNewerVersion(updateState.latestVersion, current)) {
      warnings.push(
        `Доступно обновление: установлена ${current}, доступна ${updateState.latestVersion} (фаза: ${updateState.phase || '—'}).`,
      );
    }
  }

  if (reminderStatus.exists && !reminderStatus.parseError && reminderStatus.ok === false) {
    const detail = reminderStatus.error ? `, ошибка: ${reminderStatus.error}` : '';
    warnings.push(
      `Синхронизация заданий напоминаний не удалась: зарегистрировано ${reminderStatus.registered} из ${reminderStatus.expected}${detail}.`,
    );
  }

  const parts_ = updates.entries.filter((entry) => entry.kind === 'part');
  if (parts_.length > 0) {
    const bytes = parts_.reduce((sum, entry) => sum + entry.size, 0);
    const names = parts_
      .slice(0, 5)
      .map((entry) => entry.name)
      .join(', ');
    warnings.push(
      `Найдены незавершённые загрузки (.part): ${parts_.length} (${formatBytes(bytes)})${names ? ` — ${names}${parts_.length > 5 ? ', …' : ''}` : ''}.`,
    );
  }

  if (speechTmp.fileCount > 0) {
    warnings.push(
      `Во временной папке speech-tmp осталось файлов: ${speechTmp.fileCount} (${formatBytes(speechTmp.totalBytes)}).`,
    );
  }

  if (diagnostics && diagnostics.error) {
    warnings.push(`Журнал диагностики недоступен: ${diagnostics.error}.`);
  }
  if (diagnostics && Array.isArray(diagnostics.events)) {
    const errorEvents = diagnostics.events.filter((event) => event.level === 'error');
    if (errorEvents.length > 0) {
      const lastError = errorEvents[errorEvents.length - 1];
      const atText = formatDateText(lastError.at);
      warnings.push(
        `В журнале диагностики есть ошибки: ${errorEvents.length} из ${diagnostics.events.length} последних событий; последняя: ${lastError.event || '—'} (${atText}).`,
      );
    }
  }
  if (diagnostics && diagnostics.parseErrors > 0) {
    const fileLabel = diagnostics.lastFile ? ` (${diagnostics.lastFile})` : '';
    warnings.push(`В журнале диагностики повреждённые строки: ${diagnostics.parseErrors}${fileLabel}.`);
  }

  for (const entry of updates.entries) {
    if (entry.kind === 'exe' && entry.ageDays > OLD_ROLLBACK_AGE_DAYS) {
      warnings.push(
        `Установщик для отката старше ${OLD_ROLLBACK_AGE_DAYS} дней: ${entry.name} (${entry.ageDays} дн.).`,
      );
    }
  }

  if (updates.totalBytes > MAX_UPDATES_BYTES) {
    warnings.push(`Папка updates занимает ${formatBytes(updates.totalBytes)} — больше 1,5 ГиБ.`);
  }

  if (typeof disk.freeBytes === 'number' && disk.freeBytes < LOW_DISK_BYTES) {
    warnings.push(`Мало свободного места на диске: ${formatBytes(disk.freeBytes)} (меньше 2 ГиБ).`);
  }

  return warnings;
}

/* ------------------------------------------------------------------ */
/* Сбор отчёта                                                         */
/* ------------------------------------------------------------------ */

/**
 * Собирает диагностический отчёт об установленной Windows-версии.
 * Только чтение; любые ошибки файлов/подпроцессов возвращаются как поля отчёта.
 *
 * @param {object} [options]
 * @param {string} [options.userDataDir] каталог userData (по умолчанию %APPDATA%\Health Engine)
 * @param {string} [options.updatesDir] каталог установщиков (по умолчанию <userData>/updates)
 * @param {string} [options.diagnosticsDir] каталог журнала диагностики (по умолчанию <userData>/diagnostics)
 * @param {number} [options.diagnosticsTail] сколько последних событий журнала показать (1..200, по умолчанию 20)
 * @param {string} [options.installedExePath] путь к Health Engine.exe
 * @param {string} [options.installedVersion] версия без опроса PowerShell
 * @param {string} [options.platform] 'win32' по умолчанию (process.platform)
 * @param {number|Date} [options.now] момент расчёта возраста/отчёта
 * @param {object} [options.env] окружение (APPDATA, LOCALAPPDATA)
 * @param {Function} [options.execFileSyncImpl] инъекция child_process.execFileSync
 * @param {Function} [options.statfsImpl] инъекция fs.statfsSync
 * @param {boolean} [options.checkTasks=true] false — не запрашивать Планировщик
 * @param {boolean} [options.checkRegistry=true] false — не проверять протокол в реестре
 */
export function collectWindowsDiagnostics(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const env = resolveEnv(opts);
  const platform = typeof opts.platform === 'string' && opts.platform ? opts.platform : process.platform;
  const isWindows = platform === 'win32';
  const nowMs =
    opts.now instanceof Date
      ? opts.now.getTime()
      : typeof opts.now === 'number' && Number.isFinite(opts.now)
        ? opts.now
        : Date.now();
  const execImpl = typeof opts.execFileSyncImpl === 'function' ? opts.execFileSyncImpl : childProcess.execFileSync;
  const statfsImpl =
    typeof opts.statfsImpl === 'function'
      ? opts.statfsImpl
      : typeof fs.statfsSync === 'function'
        ? fs.statfsSync
        : null;
  const checkTasks = opts.checkTasks !== false;
  const checkRegistry = opts.checkRegistry !== false;
  const subOptions = { ...opts, checkTasks, checkRegistry };

  const userDataDir =
    typeof opts.userDataDir === 'string' && opts.userDataDir.trim() ? opts.userDataDir : defaultUserDataDir(env);
  const updatesDir =
    typeof opts.updatesDir === 'string' && opts.updatesDir.trim()
      ? opts.updatesDir
      : path.join(userDataDir, UPDATES_DIR_NAME);
  const diagnosticsDir =
    typeof opts.diagnosticsDir === 'string' && opts.diagnosticsDir.trim() ? opts.diagnosticsDir : '';
  const diagnosticsTail = normalizeDiagnosticsTail(opts.diagnosticsTail);

  const userData = readUserDataInfo(userDataDir);
  const installed = readInstalled(subOptions, env, isWindows, execImpl);
  const updateState = readUpdateState(userDataDir);
  const updateHistory = readUpdateHistory(userDataDir);
  const reminderStatus = readReminderStatus(userDataDir);
  const reminderLog = readReminderLog(userDataDir);
  const updates = readUpdatesDir(updatesDir, nowMs);
  const rollbackHold = readRollbackHold(userDataDir);
  const speechTmp = readSpeechTmp(userDataDir);
  const desktopSettings = readDesktopSettings(userDataDir);
  const diagnostics = readDiagnostics(userDataDir, nowMs, {
    ...(diagnosticsDir ? { dir: diagnosticsDir } : {}),
    tail: diagnosticsTail,
  });
  const protocol = readProtocol(subOptions, isWindows, execImpl);
  const scheduledTasks = readScheduledTasks(subOptions, isWindows, execImpl);
  const disk = readDiskSpace(userDataDir, statfsImpl);

  let generatedAt;
  try {
    generatedAt = new Date(nowMs).toISOString();
  } catch {
    generatedAt = new Date().toISOString();
  }

  const warnings = buildWarnings({
    userData,
    installed,
    updateState,
    updateHistory,
    reminderStatus,
    reminderLog,
    updates,
    rollbackHold,
    speechTmp,
    desktopSettings,
    diagnostics,
    disk,
  });

  return {
    app: APP_NAME,
    platform,
    generatedAt,
    now: nowMs,
    userData,
    installed,
    updateState,
    updateHistory,
    reminderStatus,
    reminderLog,
    updates,
    rollbackHold,
    speechTmp,
    desktopSettings,
    diagnostics,
    protocol,
    scheduledTasks,
    disk,
    warnings,
  };
}

/* ------------------------------------------------------------------ */
/* Форматирование                                                      */
/* ------------------------------------------------------------------ */

function yesNo(value) {
  if (value === true) return 'да';
  if (value === false) return 'нет';
  return '—';
}

function boolText(value) {
  if (value === true) return 'да';
  if (value === false) return 'нет';
  return '—';
}

function formatDateText(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return '—';
    try {
      return new Date(value).toISOString();
    } catch {
      return '—';
    }
  }
  if (typeof value === 'string' && value.trim()) return value.trim();
  return '—';
}

function formatKeyValues(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'нет данных';
  const keys = Object.keys(value);
  if (keys.length === 0) return 'пустой объект';
  return keys.map((key) => `${key}=${String(value[key])}`).join(', ');
}

function versionSourceLabel(source) {
  if (source === 'option') return 'параметр';
  if (source === 'powershell') return 'PowerShell';
  return 'не определена';
}

/**
 * Форматирует отчёт: текст с секциями (Приложение, Обновления, Напоминания,
 * Диагностика, Протокол, Планировщик, Хранилище, Предупреждения) или JSON-строку.
 */
export function formatWindowsDiagnostics(report, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  if (opts.json === true) return JSON.stringify(report, null, 2);
  const r = report && typeof report === 'object' ? report : {};
  const lines = [];
  lines.push('Диагностика Health Engine для Windows');
  lines.push(`Сформировано: ${formatDateText(r.generatedAt)}`);
  lines.push(`Платформа: ${r.platform || '—'}`);
  lines.push('');

  lines.push('== Приложение ==');
  const inst = r.installed || {};
  lines.push(`Путь: ${inst.exePath || '—'}`);
  lines.push(`Установлено: ${yesNo(inst.exists)}`);
  if (inst.exists) {
    lines.push(`Размер: ${formatBytes(inst.size)}`);
    lines.push(`Изменён: ${formatDateText(inst.mtime)}`);
    lines.push(`resources/app.asar: ${yesNo(inst.appAsarExists)}`);
  }
  lines.push(
    `Версия: ${inst.version ? `${inst.version} (${versionSourceLabel(inst.versionSource)})` : 'не определена'}`,
  );
  if (inst.error) lines.push(`Ошибка: ${inst.error}`);
  if (inst.versionError) lines.push(`Ошибка определения версии: ${inst.versionError}`);
  const ud = r.userData || {};
  lines.push(`Данные пользователя: ${ud.dir || '—'} (${ud.exists ? 'есть' : 'нет'})`);
  const ds = r.desktopSettings || {};
  lines.push(
    `Настройки: closeToTray=${boolText(ds.closeToTray)}, startAtLogin=${boolText(ds.startAtLogin)}${ds.exists ? '' : ' (файл не найден)'}`,
  );
  lines.push('');

  lines.push('== Обновления ==');
  const us = r.updateState || {};
  if (!us.exists) lines.push('update-state.json: не найден');
  else if (us.parseError) lines.push(`update-state.json: ошибка чтения (${us.parseError})`);
  else {
    lines.push(`Фаза: ${us.phase || '—'}`);
    lines.push(`Текущая версия: ${us.currentVersion || '—'}`);
    lines.push(`Доступная версия: ${us.latestVersion || '—'}`);
    if (us.errorCode) lines.push(`Код ошибки: ${us.errorCode}`);
    lines.push(`Подпись установщика: ${us.signatureStatus || '—'}`);
    lines.push(`Контрольная сумма проверена: ${yesNo(us.checksumVerified)}`);
    lines.push(`Установщик: ${us.installerName || '—'}`);
  }
  const uh = r.updateHistory || {};
  const uhEvents = Array.isArray(uh.events) ? uh.events : [];
  lines.push(
    `История (последние ${uhEvents.length}${typeof uh.total === 'number' ? ` из ${uh.total}` : ''}):${uh.exists ? '' : ' файл не найден'}${uh.parseError ? ` ошибка чтения (${uh.parseError})` : ''}`,
  );
  for (const ev of uhEvents) {
    lines.push(
      `  - ${formatDateText(ev.at)} | ${ev.phase}${ev.fromVersion || ev.latestVersion ? ` | ${ev.fromVersion || '—'} → ${ev.latestVersion || '—'}` : ''}${ev.errorCode ? ` | ошибка: ${ev.errorCode}` : ''}`,
    );
  }
  const up = r.updates || {};
  const upEntries = Array.isArray(up.entries) ? up.entries : [];
  lines.push(`Папка updates: ${up.dir || '—'}${up.exists ? '' : ' (не найдена)'}`);
  lines.push(
    `Файлов: ${upEntries.length} (установщиков: ${up.installerCount || 0}, .part: ${up.partCount || 0}), всего: ${formatBytes(up.totalBytes)}`,
  );
  for (const entry of upEntries) {
    lines.push(
      `  - ${entry.name} — ${formatBytes(entry.size)}, изменён ${formatDateText(entry.mtime)}, возраст ${entry.ageDays} дн.${entry.kind === 'part' ? ' [незавершённая загрузка]' : ''}`,
    );
  }
  const rh = r.rollbackHold || {};
  if (!rh.exists) lines.push('update-rollback-hold.json: нет');
  else if (rh.parseError) lines.push(`update-rollback-hold.json: ошибка чтения (${rh.parseError})`);
  else lines.push(`update-rollback-hold.json: ${formatKeyValues(rh.value)}`);
  lines.push('');

  lines.push('== Напоминания ==');
  const rs = r.reminderStatus || {};
  if (!rs.exists) lines.push('reminder-tasks-status.json: не найден');
  else if (rs.parseError) lines.push(`reminder-tasks-status.json: ошибка чтения (${rs.parseError})`);
  else {
    lines.push(`Статус: ${yesNo(rs.ok)}`);
    lines.push(`Заданий: ожидается ${rs.expected}, зарегистрировано ${rs.registered}, отсутствует ${rs.missing}`);
    if (rs.error) lines.push(`Ошибка: ${rs.error}`);
    lines.push(`Последняя синхронизация: ${formatDateText(rs.lastSyncAt)}`);
  }
  const rl = r.reminderLog || {};
  const rlEvents = Array.isArray(rl.events) ? rl.events : [];
  lines.push(
    `Журнал (последние ${rlEvents.length}${typeof rl.total === 'number' ? ` из ${rl.total}` : ''}):${rl.exists ? '' : ' файл не найден'}${rl.parseError ? ` ошибка чтения (${rl.parseError})` : ''}`,
  );
  for (const ev of rlEvents) {
    lines.push(
      `  - ${formatDateText(ev.at)} | ${ev.ok ? 'ok' : 'ошибка'} | ожидается ${ev.expected}, зарегистрировано ${ev.registered}, отсутствует ${ev.missing}${ev.error ? ` | ${ev.error}` : ''}`,
    );
  }
  lines.push('');

  lines.push('== Диагностика ==');
  const dg = r.diagnostics || {};
  const dgEvents = Array.isArray(dg.events) ? dg.events : [];
  lines.push(`Путь: ${dg.dir || '—'}`);
  if (dg.error) lines.push(`Ошибка чтения: ${dg.error}`);
  if (!dg.exists || !dg.lastFile) {
    lines.push(`Состояние: журнал не найден${dg.exists ? ' (каталог пуст)' : ''}.`);
  } else {
    const dgFileCount = typeof dg.fileCount === 'number' ? dg.fileCount : 0;
    const dgParseErrors = typeof dg.parseErrors === 'number' ? dg.parseErrors : 0;
    const dgLines = typeof dg.lines === 'number' ? dg.lines : 0;
    lines.push(
      `Файлов: ${dgFileCount} (${formatBytes(dg.totalBytes)}), последний: ${dg.lastFile} (${formatBytes(dg.lastFileSize)})`,
    );
    lines.push(
      `Строк: ${dgLines}, событий в хвосте: ${dgEvents.length}${dg.truncated ? ', файл прочитан не полностью (хвост)' : ''}${dgParseErrors > 0 ? `, ошибок разбора: ${dgParseErrors}` : ''}`,
    );
    for (const ev of dgEvents) {
      lines.push(
        `  - ${formatDateText(ev.at)} | ${ev.level || '—'} | ${ev.event || '—'}${ev.message ? ` | ${ev.message}` : ''}`,
      );
    }
  }
  lines.push('');

  lines.push('== Протокол ==');
  const pr = r.protocol || {};
  if (pr.skipped) lines.push(`${PROTOCOL_SCHEME}://: проверка пропущена (--no-registry или не Windows)`);
  else {
    lines.push(`${PROTOCOL_SCHEME}://: ${pr.registered ? 'зарегистрирован' : 'не зарегистрирован'}`);
    if (pr.command) lines.push(`Команда: ${pr.command}`);
    if (pr.error) lines.push(`Ошибка проверки: ${pr.error}`);
  }
  lines.push('');

  lines.push('== Планировщик ==');
  const st = r.scheduledTasks || {};
  if (st.skipped) lines.push('Проверка заданий пропущена (--no-tasks или не Windows)');
  else if (st.tasksError) lines.push(`Ошибка: ${st.tasksError}`);
  else if (!Array.isArray(st.tasks)) lines.push('Задания: не определены');
  else if (st.tasks.length === 0) lines.push(`Папка ${st.folder || SCHEDULED_TASK_FOLDER}: заданий нет`);
  else lines.push(`Задания (${st.tasks.length}): ${st.tasks.join(', ')}`);
  lines.push('');

  lines.push('== Хранилище ==');
  const dk = r.disk || {};
  if (typeof dk.freeBytes !== 'number') lines.push('Свободно на диске: нет данных');
  else {
    lines.push(
      `Свободно на диске: ${formatBytes(dk.freeBytes)}${typeof dk.totalBytes === 'number' ? ` из ${formatBytes(dk.totalBytes)}` : ''}`,
    );
  }
  if (dk.error) lines.push(`Ошибка statfs: ${dk.error}`);
  const sp = r.speechTmp || {};
  lines.push(`speech-tmp: ${sp.exists ? `${sp.fileCount || 0} файл(ов), ${formatBytes(sp.totalBytes)}` : 'нет папки'}`);
  const updatesForStorage = r.updates || {};
  lines.push(`Папка updates: ${formatBytes(updatesForStorage.totalBytes)}`);
  lines.push('');

  lines.push('== Предупреждения ==');
  const warnings = Array.isArray(r.warnings) ? r.warnings : [];
  if (warnings.length === 0) lines.push('Нет');
  else for (const warning of warnings) lines.push(`- ${warning}`);

  return `${lines.join('\n')}\n`;
}

/* ------------------------------------------------------------------ */
/* CLI                                                                 */
/* ------------------------------------------------------------------ */

function badArgsError(message) {
  const error = new Error(message);
  error.code = 'BAD_ARGS';
  return error;
}

/**
 * Разбирает аргументы CLI. Бросает Error с code='BAD_ARGS' при ошибке.
 * @param {string[]} argv
 */
export function parseCliArgs(argv) {
  const args = Array.isArray(argv) ? argv : [];
  const parsed = {
    json: false,
    userDataDir: null,
    installedExePath: null,
    checkTasks: true,
    checkRegistry: true,
    help: false,
  };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--json') {
      parsed.json = true;
    } else if (arg === '--no-tasks') {
      parsed.checkTasks = false;
    } else if (arg === '--no-registry') {
      parsed.checkRegistry = false;
    } else if (arg === '-h' || arg === '--help') {
      parsed.help = true;
    } else if (arg === '--user-data' || arg.startsWith('--user-data=')) {
      const value = arg === '--user-data' ? args[(i += 1)] : arg.slice('--user-data='.length);
      if (typeof value !== 'string' || !value.trim()) throw badArgsError('--user-data требует путь к каталогу');
      parsed.userDataDir = value;
    } else if (arg === '--exe' || arg.startsWith('--exe=')) {
      const value = arg === '--exe' ? args[(i += 1)] : arg.slice('--exe='.length);
      if (typeof value !== 'string' || !value.trim()) throw badArgsError('--exe требует путь к Health Engine.exe');
      parsed.installedExePath = value;
    } else {
      throw badArgsError(`неизвестный аргумент: ${String(arg)}`);
    }
  }
  return parsed;
}

/**
 * Выполняет CLI с перехватом вывода (для тестов). Возвращает { exitCode, report? }.
 */
export function runCli(argv, io = {}) {
  const writeStdout = typeof io.stdout === 'function' ? io.stdout : (text) => process.stdout.write(text);
  const writeStderr = typeof io.stderr === 'function' ? io.stderr : (text) => process.stderr.write(text);
  let parsed;
  try {
    parsed = parseCliArgs(argv);
  } catch (error) {
    writeStderr(`Ошибка аргументов: ${errorMessage(error, 300)}\n\n${CLI_USAGE}\n`);
    return { exitCode: 2 };
  }
  if (parsed.help) {
    writeStdout(`${CLI_USAGE}\n`);
    return { exitCode: 0 };
  }
  try {
    const collectOptions = {
      checkTasks: parsed.checkTasks,
      checkRegistry: parsed.checkRegistry,
    };
    if (parsed.userDataDir) collectOptions.userDataDir = parsed.userDataDir;
    if (parsed.installedExePath) collectOptions.installedExePath = parsed.installedExePath;
    const report = collectWindowsDiagnostics(collectOptions);
    const output = formatWindowsDiagnostics(report, { json: parsed.json });
    writeStdout(output.endsWith('\n') ? output : `${output}\n`);
    return { exitCode: 0, report };
  } catch (error) {
    writeStderr(`Ошибка диагностики: ${errorMessage(error, 500)}\n`);
    return { exitCode: 1 };
  }
}

function isDirectInvocation() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    const entryUrl = pathToFileURL(path.resolve(entry)).href;
    if (import.meta.url === entryUrl) return true;
    // Windows: буква диска в file:/// может отличаться регистром.
    return process.platform === 'win32' && import.meta.url.toLowerCase() === entryUrl.toLowerCase();
  } catch {
    return false;
  }
}

if (isDirectInvocation()) {
  const result = runCli(process.argv.slice(2));
  process.exitCode = result.exitCode;
}
