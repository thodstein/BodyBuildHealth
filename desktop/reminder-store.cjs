'use strict';

/**
 * reminder-store.cjs — персистентное хранилище напоминаний Windows-версии
 * (desktop/main.cjs). Чистый CommonJS без внешних зависимостей: нормализация
 * записей, атомарная запись JSON `{ version: 1, items: [...] }` и расчёт плана
 * восстановления таймеров после перезапуска приложения.
 *
 * Ошибки чтения/записи наружу не выбрасываются: loadEntries отдаёт [],
 * saveEntries возвращает false (и убирает временный файл).
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_ENTRIES = 1000;
const MAX_TITLE = 200;
const MAX_BODY = 1000;
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const VERSION = 1;

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = raw.id;
  if (typeof id !== 'number' || !Number.isInteger(id) || id < 0) return null;
  const kind = raw.kind;
  if (kind !== 'once' && kind !== 'recurring') return null;

  const title = typeof raw.title === 'string' ? raw.title.slice(0, MAX_TITLE) : '';
  const body = typeof raw.body === 'string' ? raw.body.slice(0, MAX_BODY) : '';
  const createdAt =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) && raw.createdAt >= 0 ? raw.createdAt : 0;
  const lastFiredAt = raw.lastFiredAt;
  const firedAt =
    typeof lastFiredAt === 'number' && Number.isFinite(lastFiredAt) && lastFiredAt >= 0 ? lastFiredAt : null;
  const base = { id, kind, title, body, createdAt };

  if (kind === 'once') {
    const atMs = raw.atMs;
    if (typeof atMs !== 'number' || !Number.isFinite(atMs)) return null;
    return firedAt === null ? { ...base, atMs } : { ...base, atMs, lastFiredAt: firedAt };
  }

  const repeat = raw.repeat;
  if (repeat !== 'daily' && repeat !== 'weekly') return null;
  const hour = raw.hour;
  const minute = raw.minute;
  if (typeof hour !== 'number' || !Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  if (typeof minute !== 'number' || !Number.isInteger(minute) || minute < 0 || minute > 59) return null;

  if (repeat === 'weekly') {
    const weekday = raw.weekday;
    if (typeof weekday !== 'number' || !Number.isInteger(weekday) || weekday < 1 || weekday > 7) return null;
    return firedAt === null
      ? { ...base, repeat, hour, minute, weekday }
      : { ...base, repeat, hour, minute, weekday, lastFiredAt: firedAt };
  }
  return firedAt === null ? { ...base, repeat, hour, minute } : { ...base, repeat, hour, minute, lastFiredAt: firedAt };
}

function loadEntries(filePath) {
  try {
    if (typeof filePath !== 'string' || filePath.length === 0) return [];
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      return [];
    }
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return [];
    const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const payload = JSON.parse(text);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return [];
    if (payload.version !== VERSION || !Array.isArray(payload.items)) return [];
    const out = [];
    for (const raw of payload.items) {
      if (out.length >= MAX_ENTRIES) break;
      const entry = normalizeEntry(raw);
      if (entry) out.push(entry);
    }
    return out;
  } catch {
    return [];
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

function saveEntries(filePath, entries) {
  try {
    if (typeof filePath !== 'string' || filePath.length === 0) return false;
    if (!Array.isArray(entries)) return false;
    const items = [];
    for (const raw of entries) {
      if (items.length >= MAX_ENTRIES) break;
      const entry = normalizeEntry(raw);
      if (entry) items.push(entry);
    }
    const text = JSON.stringify({ version: VERSION, items });
    return writeFileAtomic(filePath, text);
  } catch {
    return false;
  }
}

function recurringSpec(entry) {
  const spec = { repeat: entry.repeat, hour: entry.hour, minute: entry.minute };
  if (entry.repeat === 'weekly') spec.weekday = entry.weekday;
  return spec;
}

/**
 * План восстановления после перезапуска:
 *  - once: только будущие (atMs > nowMs), с fireAt;
 *  - recurring: nextAt от переданного nextOccurrence(nowMs, spec), null → пропуск.
 */
function planRestore(entries, nowMs, nextOccurrence) {
  const out = { once: [], recurring: [] };
  try {
    if (!Array.isArray(entries) || typeof nowMs !== 'number' || !Number.isFinite(nowMs)) return out;
    for (const raw of entries) {
      const entry = normalizeEntry(raw);
      if (!entry) continue;
      if (entry.kind === 'once') {
        if (entry.atMs > nowMs) out.once.push({ ...entry, fireAt: entry.atMs });
        continue;
      }
      if (typeof nextOccurrence !== 'function') continue;
      let next;
      try {
        next = nextOccurrence(nowMs, recurringSpec(entry));
      } catch {
        next = null;
      }
      if (next === null || next === undefined) continue;
      const nextAt = Number(next);
      if (!Number.isFinite(nextAt)) continue;
      out.recurring.push({ ...entry, nextAt });
    }
  } catch {
    /* некорректный вход — пустой план */
  }
  return out;
}

module.exports = {
  MAX_ENTRIES,
  MAX_FILE_BYTES,
  normalizeEntry,
  loadEntries,
  saveEntries,
  planRestore,
};
