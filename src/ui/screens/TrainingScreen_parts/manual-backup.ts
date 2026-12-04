/**
 * manual-backup.ts — полный перенос данных ручного планировщика.
 *
 * Зачем: PL-бэкап (`pl-backup.engine.ts`) переносит только PL-сессию, а экспорт
 * одной программы JSON не содержит именованных контрольных точек, sidecar
 * авто-перехода недель и undo-истории. Очистка данных браузера/сброс приложения
 * стирали их без возможности вернуть.
 *
 * Правила безопасности (как у PL-бэкапа):
 *  • восстанавливаем ТОЛЬКО ключи белого списка: `he_user_programs`,
 *    `he_planner_checkpoints`, `he_pl_runtime`, `he_pl_runtime_src` и
 *    `he_editor_history:*`;
 *  • значения — только строки; лимиты считаются в UTF-16 байтах (`length * 2`),
 *    как квоту считает localStorage: 4 МБ на значение и 8 МБ на весь бэкап.
 *    Массив программ не режем по 4 МБ — бэкап без него бесполезен;
 *  • restore атомарен: сначала снимаем снапшот allowlisted-ключей и проверяем
 *    свободное место, и только потом пишем. Ошибка записи → откат к снапшоту;
 *  • программы проверяются `isUserProgramShape`: битый JSON не восстанавливаем,
 *    иначе «успех» перезапишет рабочие программы мусором;
 *  • ничего не пишем молча: collect возвращает `oversize[]`, restore —
 *    `restored/skipped/removed/error/rolledBack`.
 */
import { CHECKPOINTS_KEY, isCheckpoint } from './checkpoints';
import { UNDO_HISTORY_KEY, notifyEditorHistoryChanged } from './hooks/program-undo-history';
import { PL_RUNTIME_KEY, notifyPlRuntimeSaved } from '../../../core/pl-runtime-events';
import { PL_RUNTIME_SRC_KEY } from '../../../engines/user-program/plan-auto-advance';
import { isUserProgramShape } from '../../../engines/user-program/program-store';

export const MANUAL_BACKUP_KIND = 'manual-planner-backup';
export const MANUAL_BACKUP_VERSION = 1;

/** Ключ массива программ: без него бэкап не создаётся и не принимается. */
export const USER_PROGRAMS_KEY = 'he_user_programs';
export { CHECKPOINTS_KEY, PL_RUNTIME_KEY, PL_RUNTIME_SRC_KEY };

/** Undo-история скоупится по id программы: `he_editor_history:<id>`. */
export const MANUAL_BACKUP_HISTORY_PREFIX = `${UNDO_HISTORY_KEY}:`;

/** Лимит одного значения — 4 МБ UTF-16 (~2 млн символов). */
export const MANUAL_BACKUP_VALUE_MAX_BYTES = 4 * 1024 * 1024;
/** Суммарный лимит всех значений бэкапа — 8 МБ UTF-16 (~4 млн символов). */
export const MANUAL_BACKUP_TOTAL_MAX_BYTES = 8 * 1024 * 1024;
/** Максимум программ в одном бэкапе — как лимит хранилища (`he_user_programs`). */
export const MANUAL_BACKUP_MAX_PROGRAMS = 30;
/** Файл бэкапа больше 8 МБ (== TOTAL) не читаем: `file.text()` на нём подвешивает APK-WebView.
 *  Гейт должен совпадать с экспортным бюджетом, иначе собственный бэкап не импортируется. */
export const MANUAL_BACKUP_FILE_MAX_BYTES = MANUAL_BACKUP_TOTAL_MAX_BYTES;
/** Оценка квоты localStorage в UTF-16 байтах: ~5 млн символов, как в Chromium. */
export const MANUAL_BACKUP_STORAGE_LIMIT_BYTES = 10 * 1024 * 1024;

const EXACT_KEYS: readonly string[] = [USER_PROGRAMS_KEY, CHECKPOINTS_KEY, PL_RUNTIME_KEY, PL_RUNTIME_SRC_KEY];

/** Ключ разрешён к переносу? Точные ключи планировщика + префикс undo-истории. */
export function isManualBackupKeyAllowed(key: string): boolean {
  return EXACT_KEYS.includes(key) || key.startsWith(MANUAL_BACKUP_HISTORY_PREFIX);
}

/** Размер строки в UTF-16 байтах — так localStorage считает занятую квоту. */
export function manualBackupBytes(text: string): number {
  return text.length * 2;
}

/** Мегабайты для сообщений: `4194304` → `4,0`. */
export function manualBackupMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',');
}

export interface ManualBackup {
  app: 'bodybuildhealth';
  kind: typeof MANUAL_BACKUP_KIND;
  version: number;
  /** ISO-время создания. */
  createdAt: string;
  /** Ключ → JSON-строка значения. */
  keys: Record<string, string>;
  /** Ключи, которые есть в хранилище, но не вошли (больше лимита или не читаются) —
   *  UI обязан это показать, а не молча потерять данные. */
  oversize?: string[];
}

/** Минимальный контракт чтения (localStorage или фейк в тестах). */
export interface ManualBackupReadStorage {
  getItem(key: string): string | null;
  key?(index: number): string | null;
  readonly length?: number;
}

export interface ManualBackupWriteStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key?(index: number): string | null;
  readonly length?: number;
}

type ReadOutcome = { ok: true; value: string | null } | { ok: false };

function readValue(storage: ManualBackupReadStorage, key: string): ReadOutcome {
  try {
    return { ok: true, value: storage.getItem(key) };
  } catch {
    return { ok: false };
  }
}

/** Все ключи хранилища с префиксом undo-истории; среда без перечисления даёт []. */
function listHistoryKeys(storage: ManualBackupReadStorage): string[] {
  const keys: string[] = [];
  try {
    const len = typeof storage.length === 'number' ? storage.length : 0;
    if (typeof storage.key !== 'function') return keys;
    for (let i = 0; i < len; i += 1) {
      const key = storage.key(i);
      if (typeof key === 'string' && key.startsWith(MANUAL_BACKUP_HISTORY_PREFIX)) keys.push(key);
    }
  } catch {
    /* хранилище не перечисляется — историю не переносим, но и не врём */
  }
  return Array.from(new Set(keys)).sort((a, b) => a.localeCompare(b));
}

/**
 * Собрать бэкап из хранилища. `null` — программ нет вовсе (бэкапить нечего).
 * `getItem` для `he_user_programs` бросил → исключение (это не «нет программ»,
 * а отказ доступа: UI обязан сказать «не удалось прочитать», а не «нечего бэкапить»).
 * Программы идут первыми: если места/лимита не хватит, в `oversize` попадут
 * менее важные данные, а не сам массив программ.
 */
export function collectManualBackup(
  storage: ManualBackupReadStorage,
  now: () => string = () => new Date().toISOString(),
): ManualBackup | null {
  const keys: Record<string, string> = {};
  const oversize: string[] = [];
  let sawPrograms = false;
  let total = 0;

  for (const key of [
    USER_PROGRAMS_KEY,
    CHECKPOINTS_KEY,
    PL_RUNTIME_KEY,
    PL_RUNTIME_SRC_KEY,
    ...listHistoryKeys(storage),
  ]) {
    if (!isManualBackupKeyAllowed(key)) continue;
    const read = readValue(storage, key);
    if (key === USER_PROGRAMS_KEY) {
      if (!read.ok) {
        throw new Error('Не удалось прочитать программы из локального хранилища — доступ к данным заблокирован.');
      }
      if (typeof read.value !== 'string' || read.value.length === 0) return null;
      sawPrograms = true;
    }
    if (!read.ok) {
      oversize.push(key);
      continue;
    }
    const value = read.value;
    if (typeof value !== 'string' || value.length === 0) continue;
    const bytes = manualBackupBytes(value);
    // Массив программ не режем по 4 МБ: если он физически лежит в localStorage,
    // бэкап без него бесполезен. Для него действует только общий бюджет.
    if (key !== USER_PROGRAMS_KEY && bytes > MANUAL_BACKUP_VALUE_MAX_BYTES) {
      oversize.push(key);
      continue;
    }
    if (total + bytes > MANUAL_BACKUP_TOTAL_MAX_BYTES) {
      oversize.push(key);
      continue;
    }
    keys[key] = value;
    total += bytes;
  }

  if (!sawPrograms) return null;
  const backup: ManualBackup = {
    app: 'bodybuildhealth',
    kind: MANUAL_BACKUP_KIND,
    version: MANUAL_BACKUP_VERSION,
    createdAt: now(),
    keys,
  };
  if (oversize.length > 0) backup.oversize = oversize;
  return backup;
}

export interface ManualBackupParseResult {
  backup: ManualBackup | null;
  error: string | null;
}

/** `he_user_programs`: массив ≤30, каждый элемент — валидная UserProgram. */
function validatePrograms(raw: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return 'Программы в бэкапе повреждены: he_user_programs — не JSON.';
  }
  if (!Array.isArray(parsed)) return 'Программы в бэкапе повреждены: ожидался массив программ.';
  // Пустой массив — валидный JSON, но восстановление стёрло бы все программы.
  if (parsed.length === 0) return 'В бэкапе нет программ — восстанавливать нечего (текущие данные не тронуты).';
  if (parsed.length > MANUAL_BACKUP_MAX_PROGRAMS) {
    return `В бэкапе ${parsed.length} программ — больше ${MANUAL_BACKUP_MAX_PROGRAMS}. Удалите лишние программы из файла и повторите.`;
  }
  for (let i = 0; i < parsed.length; i += 1) {
    if (!isUserProgramShape(parsed[i])) {
      return `Программа №${i + 1} повреждена — восстановление отменено, текущие данные не тронуты.`;
    }
  }
  return null;
}

/** `he_planner_checkpoints`: массив, каждая запись — валидная точка (`isCheckpoint`). */
function validateCheckpoints(raw: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return 'Контрольные точки в бэкапе повреждены: he_planner_checkpoints — не JSON.';
  }
  if (!Array.isArray(parsed)) return 'Контрольные точки в бэкапе повреждены: ожидался массив.';
  for (let i = 0; i < parsed.length; i += 1) {
    if (!isCheckpoint(parsed[i])) {
      return `Контрольная точка №${i + 1} повреждена — восстановление отменено.`;
    }
  }
  return null;
}

/** Разбор файла: формат, версия, allowlist, лимиты и валидность программ/точек. */
export function parseManualBackup(text: string): ManualBackupParseResult {
  if (!text || !text.trim()) return { backup: null, error: 'Пустой файл — это не бэкап планировщика.' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { backup: null, error: 'Это не JSON — выберите файл бэкапа целиком.' };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { backup: null, error: 'Неверная структура бэкапа.' };
  }
  const obj = raw as Partial<ManualBackup>;
  if (obj.app !== 'bodybuildhealth' || obj.kind !== MANUAL_BACKUP_KIND) {
    return { backup: null, error: 'Это не бэкап ручного планировщика (другой тип файла).' };
  }
  if (obj.version !== MANUAL_BACKUP_VERSION) {
    return {
      backup: null,
      error: `Версия бэкапа ${String(obj.version)} не поддерживается (нужна ${MANUAL_BACKUP_VERSION}).`,
    };
  }
  if (!obj.keys || typeof obj.keys !== 'object' || Array.isArray(obj.keys)) {
    return { backup: null, error: 'В бэкапе нет данных (поле keys).' };
  }

  const keys: Record<string, string> = {};
  let total = 0;
  for (const [key, value] of Object.entries(obj.keys as Record<string, unknown>)) {
    if (!isManualBackupKeyAllowed(key)) continue; // чужие ключи не принимаем
    if (typeof value !== 'string' || value.length === 0) continue;
    const bytes = manualBackupBytes(value);
    const limit = key === USER_PROGRAMS_KEY ? MANUAL_BACKUP_TOTAL_MAX_BYTES : MANUAL_BACKUP_VALUE_MAX_BYTES;
    if (bytes > limit) {
      return {
        backup: null,
        error: `Значение «${key}» (${manualBackupMb(bytes)} МБ) больше лимита ${manualBackupMb(limit)} МБ — такой бэкап не восстанавливаем.`,
      };
    }
    total += bytes;
    if (total > MANUAL_BACKUP_TOTAL_MAX_BYTES) {
      return {
        backup: null,
        error: `Бэкап больше ${manualBackupMb(MANUAL_BACKUP_TOTAL_MAX_BYTES)} МБ — локальное хранилище его не примет.`,
      };
    }
    keys[key] = value;
  }

  const programsRaw = keys[USER_PROGRAMS_KEY];
  if (!programsRaw) {
    return { backup: null, error: 'В бэкапе нет программ (he_user_programs) — восстанавливать нечего.' };
  }
  const programsError = validatePrograms(programsRaw);
  if (programsError) return { backup: null, error: programsError };
  const checkpointsRaw = keys[CHECKPOINTS_KEY];
  if (checkpointsRaw !== undefined) {
    const checkpointsError = validateCheckpoints(checkpointsRaw);
    if (checkpointsError) return { backup: null, error: checkpointsError };
  }

  return {
    backup: {
      app: 'bodybuildhealth',
      kind: MANUAL_BACKUP_KIND,
      version: MANUAL_BACKUP_VERSION,
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : '',
      keys,
    },
    error: null,
  };
}

export interface ManualBackupRestoreResult {
  /** Ключи, реально записанные и оставшиеся в хранилище. */
  restored: string[];
  /** Ключи, которые не записаны (чужой формат/ошибка, при откате — все). */
  skipped: string[];
  /** Сироты, удалённые после успешной записи (история/план недели). */
  removed: string[];
  error: string | null;
  /** Запись упала, и изменения откачены к снапшоту. */
  rolledBack: boolean;
}

export interface ManualBackupRestoreOptions {
  /** Оценка квоты localStorage в UTF-16 байтах (тесты/диагностика). */
  limitBytes?: number;
}

/** Снапшот текущих allowlisted-ключей: без него откат после ошибки невозможен. */
function takeSnapshot(
  storage: ManualBackupWriteStorage,
  extraKeys: readonly string[],
): Map<string, string | null> | null {
  try {
    const snapshot = new Map<string, string | null>();
    const len = typeof storage.length === 'number' ? storage.length : 0;
    if (typeof storage.key === 'function') {
      for (let i = 0; i < len; i += 1) {
        const key = storage.key(i);
        if (typeof key !== 'string' || !isManualBackupKeyAllowed(key) || snapshot.has(key)) continue;
        snapshot.set(key, storage.getItem(key));
      }
    }
    for (const key of extraKeys) {
      if (!isManualBackupKeyAllowed(key) || snapshot.has(key)) continue;
      snapshot.set(key, storage.getItem(key));
    }
    return snapshot;
  } catch {
    return null;
  }
}

interface StorageUsage {
  usedBytes: number;
  /** Байты allowlisted-ключей, которые restore перезапишет или удалит как сирот. */
  reclaimableBytes: number;
}

/** Занятое место (ключ + значение) и сколько из него освободит restore. */
function readStorageUsage(storage: ManualBackupWriteStorage, backupKeys: ReadonlySet<string>): StorageUsage | null {
  try {
    if (typeof storage.key !== 'function' || typeof storage.length !== 'number') return null;
    const len = storage.length;
    let usedBytes = 0;
    let reclaimableBytes = 0;
    for (let i = 0; i < len; i += 1) {
      const key = storage.key(i);
      if (typeof key !== 'string') continue;
      const bytes = manualBackupBytes(key) + manualBackupBytes(storage.getItem(key) ?? '');
      usedBytes += bytes;
      if (!isManualBackupKeyAllowed(key)) continue;
      const orphan =
        !backupKeys.has(key) &&
        (key === PL_RUNTIME_KEY || key === PL_RUNTIME_SRC_KEY || key.startsWith(MANUAL_BACKUP_HISTORY_PREFIX));
      if (backupKeys.has(key) || orphan) reclaimableBytes += bytes;
    }
    return { usedBytes, reclaimableBytes };
  } catch {
    return null;
  }
}

/** Вернуть записанные ключи к снапшоту; ключи, которых не было, удалить. */
function rollbackWritten(
  storage: ManualBackupWriteStorage,
  snapshot: Map<string, string | null>,
  written: readonly string[],
): boolean {
  let ok = true;
  for (const key of [...written].reverse()) {
    try {
      if (snapshot.has(key)) {
        const previous = snapshot.get(key);
        if (previous === null || previous === undefined) storage.removeItem(key);
        else storage.setItem(key, previous);
      } else {
        storage.removeItem(key);
      }
    } catch {
      ok = false;
    }
  }
  return ok;
}

/**
 * Удалить сирот после успешного restore: undo-историю и sidecar/рантайм недели,
 * которых нет в бэкапе. Иначе «чистое» восстановление оставляет чужой план и
 * `syncPlanWeek` выкидывает sidecar как `replaced`.
 */
function removeOrphans(storage: ManualBackupWriteStorage, backupKeys: ReadonlySet<string>): string[] {
  const removed: string[] = [];
  try {
    const len = typeof storage.length === 'number' ? storage.length : 0;
    if (typeof storage.key !== 'function') {
      for (const key of [PL_RUNTIME_KEY, PL_RUNTIME_SRC_KEY]) {
        if (backupKeys.has(key)) continue;
        storage.removeItem(key);
        removed.push(key);
      }
      return removed;
    }
    const orphans: string[] = [];
    for (let i = 0; i < len; i += 1) {
      const key = storage.key(i);
      if (typeof key !== 'string' || backupKeys.has(key) || !isManualBackupKeyAllowed(key)) continue;
      if (key === PL_RUNTIME_KEY || key === PL_RUNTIME_SRC_KEY || key.startsWith(MANUAL_BACKUP_HISTORY_PREFIX)) {
        orphans.push(key);
      }
    }
    for (const key of orphans) {
      storage.removeItem(key);
      removed.push(key);
    }
  } catch {
    /* уборка сирот — best effort: восстановленные данные уже записаны */
  }
  return removed;
}

/**
 * Записать значения бэкапа атомарно: снапшот → preflight по свободному месту →
 * запись; ошибка `setItem` откатывает уже записанное и возвращает `rolledBack`.
 */
export function restoreManualBackup(
  backup: ManualBackup,
  storage: ManualBackupWriteStorage,
  options: ManualBackupRestoreOptions = {},
): ManualBackupRestoreResult {
  const entries: Array<[string, string]> = [];
  const ignored: string[] = [];
  let backupBytes = 0;
  let oversizeKey: { key: string; bytes: number } | null = null;

  for (const [key, value] of Object.entries(backup.keys)) {
    if (!isManualBackupKeyAllowed(key) || typeof value !== 'string' || value.length === 0) {
      ignored.push(key);
      continue;
    }
    const bytes = manualBackupBytes(value);
    const limit = key === USER_PROGRAMS_KEY ? MANUAL_BACKUP_TOTAL_MAX_BYTES : MANUAL_BACKUP_VALUE_MAX_BYTES;
    if (bytes > limit) {
      oversizeKey = { key, bytes };
      break;
    }
    backupBytes += bytes;
    entries.push([key, value]);
  }

  if (oversizeKey) {
    return {
      restored: [],
      skipped: Object.keys(backup.keys),
      removed: [],
      error: `Значение «${oversizeKey.key}» (${manualBackupMb(oversizeKey.bytes)} МБ) больше лимита — восстановление отменено.`,
      rolledBack: false,
    };
  }
  if (backupBytes > MANUAL_BACKUP_TOTAL_MAX_BYTES) {
    return {
      restored: [],
      skipped: Object.keys(backup.keys),
      removed: [],
      error: `Бэкап больше ${manualBackupMb(MANUAL_BACKUP_TOTAL_MAX_BYTES)} МБ — восстановление отменено.`,
      rolledBack: false,
    };
  }

  const backupKeys = new Set(entries.map(([key]) => key));
  const snapshot = takeSnapshot(
    storage,
    entries.map(([key]) => key),
  );
  if (!snapshot) {
    return {
      restored: [],
      skipped: Object.keys(backup.keys),
      removed: [],
      error: 'Не удалось прочитать текущее состояние хранилища — восстановление отменено, данные не тронуты.',
      rolledBack: false,
    };
  }

  // Preflight: не начинаем писать, если бэкап заведомо не влезет в свободное
  // место (localStorage бросает QuotaExceeded только на записи, посреди restore).
  const usage = readStorageUsage(storage, backupKeys);
  if (usage) {
    const limitBytes = options.limitBytes ?? MANUAL_BACKUP_STORAGE_LIMIT_BYTES;
    const freeBytes = Math.max(0, limitBytes - (usage.usedBytes - usage.reclaimableBytes));
    if (backupBytes > freeBytes) {
      return {
        restored: [],
        skipped: Object.keys(backup.keys),
        removed: [],
        error:
          `Не хватает места в локальном хранилище: бэкап ${manualBackupMb(backupBytes)} МБ, ` +
          `свободно ${manualBackupMb(freeBytes)} МБ. Освободите данные и повторите — текущие данные не тронуты.`,
        rolledBack: false,
      };
    }
  }

  const restored: string[] = [];
  const written: string[] = [];
  let error: string | null = null;

  for (const [key, value] of entries) {
    try {
      storage.setItem(key, value);
      written.push(key);
      restored.push(key);
    } catch {
      error = 'Не хватило места в localStorage — восстановление отменено.';
      break;
    }
  }

  if (error) {
    const rolledBack = rollbackWritten(storage, snapshot, written);
    const persisted: string[] = rolledBack ? [] : restored;
    return {
      restored: persisted,
      skipped: Object.keys(backup.keys).filter((key) => !persisted.includes(key)),
      removed: [],
      error: rolledBack
        ? `${error} Изменения откачены — текущие данные остались как были.`
        : `${error} Откатить изменения не удалось — проверьте программы перед продолжением.`,
      rolledBack,
    };
  }

  const removed = removeOrphans(storage, backupKeys);
  notifyEditorHistoryChanged();
  if (
    restored.includes(PL_RUNTIME_KEY) ||
    restored.includes(PL_RUNTIME_SRC_KEY) ||
    removed.includes(PL_RUNTIME_KEY) ||
    removed.includes(PL_RUNTIME_SRC_KEY)
  ) {
    notifyPlRuntimeSaved();
  }

  return { restored, skipped: ignored, removed, error: null, rolledBack: false };
}

/** Человекочитаемое имя ключа для статусов в UI. */
export function manualBackupKeyLabel(key: string): string {
  if (key === USER_PROGRAMS_KEY) return 'программы';
  if (key === CHECKPOINTS_KEY) return 'контрольные точки';
  if (key === PL_RUNTIME_KEY) return 'план недели';
  if (key === PL_RUNTIME_SRC_KEY) return 'авто-переход недель';
  if (key.startsWith(MANUAL_BACKUP_HISTORY_PREFIX)) {
    const programId = key.slice(MANUAL_BACKUP_HISTORY_PREFIX.length);
    return programId ? `история правок (${programId})` : 'история правок';
  }
  return key;
}
