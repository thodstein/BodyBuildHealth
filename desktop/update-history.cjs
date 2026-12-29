'use strict';

/**
 * update-history.cjs — персистентная история автообновления Windows-версии
 * (desktop/main.cjs). Чистый CommonJS без внешних зависимостей (только
 * встроенные модули Node): нормализация событий по allowlist полей, чтение
 * JSON-массива или JSONL, атомарная запись (mkdir + temp + rename) и
 * публичная выборка «новые сначала».
 *
 * Ошибки чтения/записи наружу не выбрасываются: readHistory отдаёт [],
 * appendHistory возвращает null (и убирает временный файл).
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const HISTORY_PHASES = new Set([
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
]);
const SIGNATURE_STATUSES = new Set(['valid', 'unsigned', 'unknown', 'invalid']);

const MAX_ENTRIES = 100;
const PUBLIC_LIMIT = 12;
const MAX_MESSAGE_LENGTH = 300;
const MAX_VERSION_LENGTH = 64;
const MAX_ERROR_CODE_LENGTH = 64;
const MAX_INSTALLER_NAME_LENGTH = 260;
const MAX_FILE_BYTES = 2 * 1024 * 1024;

function sanitizeVersion(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, MAX_VERSION_LENGTH);
}

function sanitizeErrorCode(value) {
  if (typeof value !== 'string') return '';
  const text = value.trim().toLowerCase();
  if (!text || !/^[a-z0-9][a-z0-9._-]*$/.test(text)) return '';
  return text.slice(0, MAX_ERROR_CODE_LENGTH);
}

function sanitizeInstallerName(value) {
  if (typeof value !== 'string') return '';
  const normalized = value.replace(/\\/g, '/');
  const base = normalized.split('/').pop() || '';
  if (!base || base === '.' || base === '..') return '';
  return base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, MAX_INSTALLER_NAME_LENGTH);
}

function sanitizeMessage(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_MESSAGE_LENGTH);
}

function sanitizeBytes(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0;
  return Math.trunc(value);
}

function sanitizeAt(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.trunc(value);
  return Date.now();
}

/**
 * Нормализует сырое событие истории. Неизвестные поля отбрасываются,
 * строки обрезаются/чистятся, installerName — только basename файла.
 * Не-объект или phase вне allowlist -> null.
 */
function sanitizeHistoryEvent(raw) {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const phase = typeof raw.phase === 'string' ? raw.phase.trim() : '';
    if (!HISTORY_PHASES.has(phase)) return null;
    const sigRaw = typeof raw.signatureStatus === 'string' ? raw.signatureStatus.trim().toLowerCase() : '';
    return {
      at: sanitizeAt(raw.at),
      phase,
      fromVersion: sanitizeVersion(raw.fromVersion),
      latestVersion: sanitizeVersion(raw.latestVersion),
      errorCode: sanitizeErrorCode(raw.errorCode),
      signatureStatus: SIGNATURE_STATUSES.has(sigRaw) ? sigRaw : '',
      installerName: sanitizeInstallerName(raw.installerName),
      bytes: sanitizeBytes(raw.bytes),
      message: sanitizeMessage(raw.message),
    };
  } catch {
    return null;
  }
}

function normalizeMaxEntries(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return MAX_ENTRIES;
  const num = Math.floor(value);
  return num >= 0 ? num : 0;
}

function normalizeLimit(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return PUBLIC_LIMIT;
  const num = Math.floor(value);
  return num >= 0 ? num : 0;
}

function sortByAtAscending(events) {
  return events
    .map((event, index) => ({ event, index }))
    .sort((a, b) => a.event.at - b.event.at || a.index - b.index)
    .map((item) => item.event);
}

function parseHistoryText(text) {
  const normalized = typeof text === 'string' ? text.replace(/^\uFEFF/, '') : '';
  if (!normalized.trim()) return [];

  let parsed;
  let jsonOk = false;
  try {
    parsed = JSON.parse(normalized);
    jsonOk = true;
  } catch {
    jsonOk = false;
  }

  const out = [];
  if (jsonOk && Array.isArray(parsed)) {
    for (const item of parsed) {
      const event = sanitizeHistoryEvent(item);
      if (event) out.push(event);
    }
    return out;
  }
  if (jsonOk && parsed && typeof parsed === 'object') {
    // Одиночный JSON-объект — валидная однострочная JSONL-история.
    const event = sanitizeHistoryEvent(parsed);
    return event ? [event] : [];
  }

  // JSONL: по одному событию в строке; битые строки пропускаем.
  for (const line of normalized.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const event = sanitizeHistoryEvent(JSON.parse(trimmed));
      if (event) out.push(event);
    } catch {
      /* битая строка пропускается */
    }
  }
  return out;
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
 * Читает историю (JSON-массив или JSONL), возвращает очищенный массив
 * oldest→newest, не длиннее maxEntries (оставляются новейшие). Любая ошибка -> [].
 */
function readHistory(filePath, options = {}) {
  try {
    if (typeof filePath !== 'string' || !filePath.trim()) return [];
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      return [];
    }
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return [];
    const text = fs.readFileSync(filePath, 'utf8');
    const cleaned = sortByAtAscending(parseHistoryText(text));
    const opts = options && typeof options === 'object' ? options : {};
    const cap = normalizeMaxEntries(opts.maxEntries);
    if (cap <= 0) return [];
    return cleaned.length > cap ? cleaned.slice(cleaned.length - cap) : cleaned;
  } catch {
    return [];
  }
}

/**
 * Добавляет событие в историю: sanitize -> read -> append -> cap -> atomic write.
 * Возвращает обновлённый массив или null при любой ошибке (не бросает).
 */
function appendHistory(filePath, event, options = {}) {
  try {
    if (typeof filePath !== 'string' || !filePath.trim()) return null;
    const normalized = sanitizeHistoryEvent(event);
    if (!normalized) return null;
    const opts = options && typeof options === 'object' ? options : {};
    const cap = normalizeMaxEntries(opts.maxEntries);
    const existing = cap > 0 ? readHistory(filePath, { maxEntries: cap }) : [];
    const next = cap > 0 ? sortByAtAscending([...existing, normalized]).slice(-cap) : [];
    return writeFileAtomic(filePath, JSON.stringify(next)) ? next : null;
  } catch {
    return null;
  }
}

/**
 * Публичная выборка для UI: новые сначала, не больше limit, только
 * разрешённые поля (без путей/секретов из сырых записей).
 */
function publicHistory(list, options = {}) {
  try {
    if (!Array.isArray(list)) return [];
    const opts = options && typeof options === 'object' ? options : {};
    const limit = normalizeLimit(opts.limit);
    if (limit <= 0) return [];
    const entries = [];
    list.forEach((raw, index) => {
      const event = sanitizeHistoryEvent(raw);
      if (event) entries.push({ event, index });
    });
    entries.sort((a, b) => b.event.at - a.event.at || b.index - a.index);
    return entries.slice(0, limit).map((item) => item.event);
  } catch {
    return [];
  }
}

module.exports = {
  HISTORY_PHASES,
  SIGNATURE_STATUSES,
  MAX_ENTRIES,
  PUBLIC_LIMIT,
  MAX_MESSAGE_LENGTH,
  MAX_INSTALLER_NAME_LENGTH,
  sanitizeHistoryEvent,
  readHistory,
  appendHistory,
  publicHistory,
};
