'use strict';

/**
 * reminder-sync-log.cjs — персистентная диагностика фоновой синхронизации
 * напоминаний Windows-версии (desktop/main.cjs). Чистый CommonJS, только
 * встроенные модули Node.js:
 *  - <userData>/reminder-tasks-status.json — последний статус синхронизации;
 *  - <userData>/reminder-tasks-log.json — кольцевой журнал последних запусков.
 *
 * Запись атомарная (временный файл + rename). Ошибки чтения/записи наружу не
 * выбрасываются: чтение возвращает безопасное значение по умолчанию, запись —
 * false/null.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const VERSION = 1;
const STATUS_FILE = 'reminder-tasks-status.json';
const LOG_FILE = 'reminder-tasks-log.json';
const MAX_ERROR_CHARS = 400;
const DEFAULT_MAX_ENTRIES = 50;
const MAX_FILE_BYTES = 2 * 1024 * 1024;

function normalizeTimestamp(value, fallback = 0) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback;
  return Math.floor(value);
}

function normalizeCount(value) {
  if (Array.isArray(value)) return value.length;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0;
  return Math.floor(value);
}

function normalizeBoolean(value) {
  return value === true;
}

function normalizeError(value) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, MAX_ERROR_CHARS);
}

function defaultStatus() {
  return {
    version: VERSION,
    lastSyncAt: 0,
    ok: false,
    skipped: false,
    expected: 0,
    registered: 0,
    missing: 0,
    error: '',
  };
}

function sanitizeStatus(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultStatus();
  return {
    version: VERSION,
    lastSyncAt: normalizeTimestamp(raw.lastSyncAt, 0),
    ok: normalizeBoolean(raw.ok),
    skipped: normalizeBoolean(raw.skipped),
    expected: normalizeCount(raw.expected),
    registered: normalizeCount(raw.registered),
    missing: normalizeCount(raw.missing),
    error: normalizeError(raw.error),
  };
}

/**
 * Нормализованный публичный статус для IPC (без лишних/невалидных полей,
 * error обрезан до 400 символов).
 */
function publicTaskStatus(status) {
  return sanitizeStatus(status);
}

/**
 * Собирает запись статуса/журнала из результата `syncReminderTasks`
 * (`{ ok, skipped?, expected, registered, missing: string[]|number, error }`).
 * `lastSyncAt`/`at` — момент синхронизации, чтобы producer и sanitizeStatus
 * использовали одно поле.
 */
function buildStatusFromResult(result, nowMs = Date.now()) {
  const source = result && typeof result === 'object' && !Array.isArray(result) ? result : {};
  const at = normalizeTimestamp(nowMs, Date.now());
  const ok = normalizeBoolean(source.ok);
  const skipped = normalizeBoolean(source.skipped);
  return {
    at,
    version: VERSION,
    lastSyncAt: at,
    ok,
    skipped,
    expected: normalizeCount(source.expected),
    registered: normalizeCount(source.registered),
    missing: normalizeCount(source.missing),
    error: ok ? '' : normalizeError(source.error),
  };
}

function sanitizeLogEntry(raw, fallbackAt = 0) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return {
    at: normalizeTimestamp(raw.at, fallbackAt),
    ok: normalizeBoolean(raw.ok),
    skipped: normalizeBoolean(raw.skipped),
    expected: normalizeCount(raw.expected),
    registered: normalizeCount(raw.registered),
    missing: normalizeCount(raw.missing),
    error: normalizeError(raw.error),
  };
}

function validUserDataDir(userDataDir) {
  return typeof userDataDir === 'string' && userDataDir.trim().length > 0;
}

function statusPath(userDataDir) {
  return path.join(userDataDir, STATUS_FILE);
}

function logPath(userDataDir) {
  return path.join(userDataDir, LOG_FILE);
}

function readJsonText(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return null;
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

function writeFileAtomic(filePath, text) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(
    dir,
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.${crypto.randomBytes(6).toString('hex')}.tmp`,
  );
  try {
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, filePath);
    return true;
  } catch {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* временный файл уже удалён/не создан */
    }
    return false;
  }
}

/**
 * Читает статус синхронизации. Отсутствующий/битый файл → безопасный статус
 * по умолчанию (никогда не бросает).
 */
function readStatus(userDataDir) {
  try {
    if (!validUserDataDir(userDataDir)) return defaultStatus();
    const text = readJsonText(statusPath(userDataDir));
    if (!text) return defaultStatus();
    const payload = JSON.parse(text.replace(/^\uFEFF/, ''));
    return sanitizeStatus(payload);
  } catch {
    return defaultStatus();
  }
}

/**
 * Атомарно пишет нормализованный статус синхронизации. Возвращает true/false.
 */
function writeStatus(userDataDir, status) {
  try {
    if (!validUserDataDir(userDataDir)) return false;
    const clean = sanitizeStatus(status);
    return writeFileAtomic(statusPath(userDataDir), JSON.stringify(clean));
  } catch {
    return false;
  }
}

/**
 * Читает кольцевой журнал синхронизаций (новые в конце). Битый/отсутствующий
 * файл → [].
 */
function readSyncLog(userDataDir) {
  try {
    if (!validUserDataDir(userDataDir)) return [];
    const text = readJsonText(logPath(userDataDir));
    if (!text) return [];
    const payload = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (!Array.isArray(payload)) return [];
    const out = [];
    for (const raw of payload) {
      const clean = sanitizeLogEntry(raw, 0);
      if (clean) out.push(clean);
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Добавляет запись в кольцевой журнал (новые в конце, не больше maxEntries,
 * по умолчанию 50). Возвращает обновлённый массив или null (никогда не бросает).
 */
function appendSyncLog(userDataDir, entry, options = {}) {
  try {
    if (!validUserDataDir(userDataDir)) return null;
    const opts = options && typeof options === 'object' ? options : {};
    const rawMax = opts.maxEntries === undefined ? DEFAULT_MAX_ENTRIES : opts.maxEntries;
    const maxEntries =
      typeof rawMax === 'number' && Number.isFinite(rawMax) && rawMax >= 1 ? Math.floor(rawMax) : DEFAULT_MAX_ENTRIES;
    const clean = sanitizeLogEntry(entry, Date.now());
    if (!clean) return null;
    const existing = readSyncLog(userDataDir);
    const next = existing.concat([clean]).slice(-maxEntries);
    if (!writeFileAtomic(logPath(userDataDir), JSON.stringify(next))) return null;
    return next;
  } catch {
    return null;
  }
}

module.exports = {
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
};
