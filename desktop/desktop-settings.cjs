'use strict';

/**
 * desktop-settings.cjs — настройки Windows-версии (desktop/main.cjs):
 * сворачивание в трей при закрытии, автозапуск при входе в Windows и
 * глобальный хоткей Quick Capture (Ctrl+Shift+Space).
 *
 * Чистый CommonJS без внешних зависимостей. Файл настроек:
 * `{ version: 1, closeToTray: boolean, startAtLogin: boolean, quickCaptureHotkey: boolean, betaChannel: boolean }`,
 * запись атомарная (временный файл + rename). Ошибки не выбрасываются: чтение
 * отдаёт дефолты, запись возвращает нормализованный результат слияния.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const VERSION = 1;
const DEFAULT_SETTINGS = {
  closeToTray: true,
  startAtLogin: false,
  quickCaptureHotkey: false,
  betaChannel: false,
};
const AUTOSTART_FLAG = '--autostart';
const MAX_SETTINGS_BYTES = 64 * 1024;

function coerceBoolean(value, fallback) {
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === 0) return value === 1;
  return fallback;
}

function normalizeSettings(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    closeToTray: coerceBoolean(source.closeToTray, DEFAULT_SETTINGS.closeToTray),
    startAtLogin: coerceBoolean(source.startAtLogin, DEFAULT_SETTINGS.startAtLogin),
    quickCaptureHotkey: coerceBoolean(source.quickCaptureHotkey, DEFAULT_SETTINGS.quickCaptureHotkey),
    betaChannel: coerceBoolean(source.betaChannel, DEFAULT_SETTINGS.betaChannel),
  };
}

function loadSettings(filePath) {
  try {
    if (typeof filePath !== 'string' || filePath.length === 0) return { ...DEFAULT_SETTINGS };
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size > MAX_SETTINGS_BYTES) return { ...DEFAULT_SETTINGS };
    const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ...DEFAULT_SETTINGS };
    return normalizeSettings(parsed);
  } catch {
    return { ...DEFAULT_SETTINGS };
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

function saveSettings(filePath, patch) {
  const current = loadSettings(filePath);
  let merged = { ...current };
  try {
    if (patch && typeof patch === 'object' && !Array.isArray(patch)) {
      if (typeof patch.closeToTray !== 'undefined') merged.closeToTray = patch.closeToTray;
      if (typeof patch.startAtLogin !== 'undefined') merged.startAtLogin = patch.startAtLogin;
      if (typeof patch.quickCaptureHotkey !== 'undefined') merged.quickCaptureHotkey = patch.quickCaptureHotkey;
      if (typeof patch.betaChannel === 'boolean') merged.betaChannel = patch.betaChannel;
    }
    const next = normalizeSettings(merged);
    if (typeof filePath === 'string' && filePath.length > 0) {
      try {
        writeFileAtomic(
          filePath,
          JSON.stringify({
            version: VERSION,
            closeToTray: next.closeToTray,
            startAtLogin: next.startAtLogin,
            quickCaptureHotkey: next.quickCaptureHotkey,
            betaChannel: next.betaChannel,
          }),
        );
      } catch {
        /* ошибка записи не должна ронять сохранение настроек в UI */
      }
    }
    return next;
  } catch {
    return normalizeSettings(merged);
  }
}

module.exports = {
  DEFAULT_SETTINGS,
  AUTOSTART_FLAG,
  normalizeSettings,
  loadSettings,
  saveSettings,
};
