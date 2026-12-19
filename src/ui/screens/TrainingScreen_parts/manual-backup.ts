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
 *    как квоту считает localStorage: 4 МБ на запись (ключ+значение) и 8 МБ
 *    на весь бэкап (ключи+значения). Массив программ не режем по 4 МБ — бэкап
 *    без него бесполезен;
 *  • restore атомарен: сначала снимаем снапшот allowlisted-ключей, проверяем
 *    свободное место, удаляем сирот (чекпоинты/рантайм/история, которых нет
 *    в бэкапе) ДО записи — чтобы освободить место для preflight, — и только
 *    потом пишем. Ошибка записи → откат к снапшоту: возвращаем и записанные
 *    ключи, и удалённых сирот; не удалось откатить — `rolledBack=false`;
 *  • программы проверяются `isUserProgramShape`: битые записи не блокируют
 *    бэкап, в файл попадает только валидное подмножество (`droppedPrograms`),
 *    иначе «успех» перезапишет рабочие программы мусором;
 *  • контрольные точки проверяются `isCheckpoint` + `isUserProgramShape` через
 *    `json`: битые отбрасываются (`droppedCheckpoints`), а не отменяют restore;
 *  • ничего не пишем молча: collect возвращает `oversize[]`, restore —
 *    `restored/skipped/removed/droppedCheckpoints/error/rolledBack`.
 */
import {
  CHECKPOINTS_KEY,
  MAX_CHECKPOINT_BYTES,
  isCheckpoint,
  sanitizeCheckpoints,
  trimCheckpoints,
} from './checkpoints';
import type { ProgramCheckpoint } from './checkpoints';
import { UNDO_HISTORY_KEY, notifyEditorHistoryChanged } from './hooks/program-undo-history';
import { PL_RUNTIME_KEY, notifyPlRuntimeSaved } from '../../../core/pl-runtime-events';
import { PL_RUNTIME_SRC_KEY } from '../../../engines/user-program/plan-auto-advance';
import { isUserProgramShape, normalizeUserProgram } from '../../../engines/user-program/program-store';
import type { UserProgram } from '../../../engines/user-program/user-program.types';

export const MANUAL_BACKUP_KIND = 'manual-planner-backup';
export const MANUAL_BACKUP_VERSION = 1;

/** Ключ массива программ: без него бэкап не создаётся и не принимается. */
export const USER_PROGRAMS_KEY = 'he_user_programs';
export { CHECKPOINTS_KEY, PL_RUNTIME_KEY, PL_RUNTIME_SRC_KEY };

/** Undo-история скоупится по id программы: `he_editor_history:<id>`. */
export const MANUAL_BACKUP_HISTORY_PREFIX = `${UNDO_HISTORY_KEY}:`;

/** Лимит одной записи (ключ + значение) — 4 МБ UTF-16 (~2 млн символов). */
export const MANUAL_BACKUP_VALUE_MAX_BYTES = 4 * 1024 * 1024;
/** Суммарный лимит всех записей (ключи + значения) бэкапа — 8 МБ UTF-16 (~4 млн символов). */
export const MANUAL_BACKUP_TOTAL_MAX_BYTES = 8 * 1024 * 1024;
/** Максимум программ в одном бэкапе — как лимит хранилища (`he_user_programs`). */
export const MANUAL_BACKUP_MAX_PROGRAMS = 30;
/** Файл бэкапа больше 16 МБ не читаем: `file.text()` на нём подвешивает APK-WebView.
 *  Это запас поверх бюджета записей (ключи+значения): лимит 8 МБ считается в UTF-16 байтах
 *  (`length * 2`), а UTF-8 файла для кириллицы/иероглифов и JSON-экранирования
 *  может быть в 1,5–2 раза больше. Реальные лимиты проверяет
 *  `parseManualBackup`, гейт файла — только защита от гигантских файлов. */
export const MANUAL_BACKUP_FILE_MAX_BYTES = MANUAL_BACKUP_TOTAL_MAX_BYTES * 2;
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
  /** Сколько записей `he_user_programs` не прошли `isUserProgramShape` и не вошли
   *  в бэкап (битые программы не блокируют экспорт валидного подмножества). */
  droppedPrograms: number;
  /** Сколько контрольных точек отброшено при разборе/восстановлении: битый `json`
   *  или превышение лимита 20 на программу / 1 МБ. */
  droppedCheckpoints?: number;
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
 * Собрать бэкап из хранилища. `null` — валидных программ нет вовсе (бэкапить
 * нечего). `getItem` для `he_user_programs` бросил → исключение (это не «нет
 * программ», а отказ доступа: UI обязан сказать «не удалось прочитать», а не
 * «нечего бэкапить»).
 * Битые записи `he_user_programs` не блокируют бэкап: в файл попадает только
 * валидное подмножество, их число — в `droppedPrograms`.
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
  let droppedPrograms = 0;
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
    if (key === USER_PROGRAMS_KEY && !read.ok) {
      throw new Error('Не удалось прочитать программы из локального хранилища — доступ к данным заблокирован.');
    }
    if (!read.ok) {
      oversize.push(key);
      continue;
    }
    let value = read.value;
    if (typeof value !== 'string' || value.length === 0) {
      if (key === USER_PROGRAMS_KEY) return null;
      continue;
    }
    if (key === USER_PROGRAMS_KEY) {
      const filtered = filterUserPrograms(value);
      if (!filtered) return null;
      value = filtered.value;
      droppedPrograms = filtered.dropped;
      sawPrograms = true;
    }
    // Бюджет localStorage считает и имя, и значение ключа — экспорт/парс/restore
    // должны сходиться на одной границе.
    const entryBytes = manualBackupBytes(key) + manualBackupBytes(value);
    // Массив программ не режем по 4 МБ: если он физически лежит в localStorage,
    // бэкап без него бесполезен. Для него действует только общий бюджет.
    if (key !== USER_PROGRAMS_KEY && entryBytes > MANUAL_BACKUP_VALUE_MAX_BYTES) {
      oversize.push(key);
      continue;
    }
    if (total + entryBytes > MANUAL_BACKUP_TOTAL_MAX_BYTES) {
      oversize.push(key);
      continue;
    }
    keys[key] = value;
    total += entryBytes;
  }

  if (!sawPrograms) return null;
  const backup: ManualBackup = {
    app: 'bodybuildhealth',
    kind: MANUAL_BACKUP_KIND,
    version: MANUAL_BACKUP_VERSION,
    createdAt: now(),
    keys,
    droppedPrograms,
  };
  if (oversize.length > 0) backup.oversize = oversize;
  return backup;
}

/**
 * Программы из JSON для бэкапа: легаси-записи (без части meta-полей) мигрируются
 * тем же нормализатором, что `loadUserPrograms`; битые отбрасываются.
 * `null` — не массив / ни одной валидной записи. Экспортируется для превью-карточки.
 */
export function normalizeProgramsForBackup(raw: string): { programs: UserProgram[]; dropped: number } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const programs: UserProgram[] = [];
  for (const item of parsed) {
    if (isUserProgramShape(item)) {
      programs.push(item as UserProgram);
      continue;
    }
    const normalized = normalizeUserProgram(item);
    if (normalized) programs.push(normalized);
  }
  if (programs.length === 0) return null;
  return { programs, dropped: parsed.length - programs.length };
}

/** Оставить валидные программы; `null` — ни одной валидной записи. */
function filterUserPrograms(raw: string): { value: string; dropped: number } | null {
  const prepared = normalizeProgramsForBackup(raw);
  if (!prepared) return null;
  return { value: JSON.stringify(prepared.programs), dropped: prepared.dropped };
}

/** Валидные программы из файла бэкапа (для превью ManualBackupCard). */
export function backupProgramsForPreview(backup: ManualBackup): UserProgram[] {
  return normalizeProgramsForBackup(backup.keys[USER_PROGRAMS_KEY] ?? '[]')?.programs ?? [];
}

/** Программы, которые уже лежат в хранилище (нормализованные, для превью удаления). */
export function storedProgramsForPreview(
  storage: Pick<Storage, 'getItem'> | ManualBackupReadStorage,
): Array<{ id: string; title: string }> {
  try {
    const raw = storage.getItem(USER_PROGRAMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: Array<{ id: string; title: string }> = [];
    for (const item of parsed) {
      // Легаси-запись без части meta-полей `loadUserPrograms` нормально мигрирует —
      // значит и предпросмотр удаления обязан её видеть, а не считать битой.
      const normalized = isUserProgramShape(item) ? (item as UserProgram) : normalizeUserProgram(item);
      if (!normalized) continue;
      out.push({ id: String(normalized.meta.id), title: String(normalized.meta.title || 'Без названия') });
    }
    return out;
  } catch {
    return [];
  }
}

/** Программы, которых нет в файле: restore перезапишет массив, значит они будут удалены. */
export function removedProgramsForPreview(
  backup: ManualBackup,
  storage: Pick<Storage, 'getItem'> | ManualBackupReadStorage,
): Array<{ id: string; title: string }> {
  const incoming = new Set(backupProgramsForPreview(backup).map((program) => String(program.meta.id)));
  return storedProgramsForPreview(storage).filter((program) => !incoming.has(program.id));
}

export interface ManualBackupParseResult {
  backup: ManualBackup | null;
  error: string | null;
}

/** `he_user_programs`: массив ≤30, каждый элемент — валидная (в т.ч. мигрированная легаси) UserProgram. */
function validatePrograms(raw: string): { error: string | null; value: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { error: 'Программы в бэкапе повреждены: he_user_programs — не JSON.', value: '' };
  }
  if (!Array.isArray(parsed)) {
    return { error: 'Программы в бэкапе повреждены: ожидался массив программ.', value: '' };
  }
  // Пустой массив — валидный JSON, но восстановление стёрло бы все программы.
  if (parsed.length === 0) {
    return { error: 'В бэкапе нет программ — восстанавливать нечего (текущие данные не тронуты).', value: '' };
  }
  if (parsed.length > MANUAL_BACKUP_MAX_PROGRAMS) {
    return {
      error: `В бэкапе ${parsed.length} программ — больше ${MANUAL_BACKUP_MAX_PROGRAMS}. Удалите лишние программы из файла и повторите.`,
      value: '',
    };
  }
  const programs: UserProgram[] = [];
  for (let i = 0; i < parsed.length; i += 1) {
    const item = parsed[i];
    if (isUserProgramShape(item)) {
      programs.push(item as UserProgram);
      continue;
    }
    const normalized = normalizeUserProgram(item);
    if (!normalized) {
      return {
        error: `Программа №${i + 1} повреждена — восстановление отменено, текущие данные не тронуты.`,
        value: '',
      };
    }
    programs.push(normalized);
  }
  return { error: null, value: JSON.stringify(programs) };
}

interface PreparedCheckpointValue {
  value: string;
  dropped: number;
}

/** Разобрать массив точек в безопасное подмножество: битый json и лишнее — в `dropped`. */
function prepareCheckpointValue(parsed: readonly unknown[]): PreparedCheckpointValue {
  const sanitized = sanitizeCheckpoints(parsed);
  const trimmed = trimCheckpoints(sanitized.points);
  return { value: JSON.stringify(trimmed.points), dropped: sanitized.dropped + trimmed.dropped };
}

/** `he_planner_checkpoints`: массив, каждая запись — валидная точка (`isCheckpoint`).
 *  Точки с `json`, не разбирающимся в UserProgram, отбрасываются и считаются в `dropped`. */
function validateCheckpoints(raw: string): { value: string; dropped: number; error: string | null } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { value: '', dropped: 0, error: 'Контрольные точки в бэкапе повреждены: he_planner_checkpoints — не JSON.' };
  }
  if (!Array.isArray(parsed)) {
    return { value: '', dropped: 0, error: 'Контрольные точки в бэкапе повреждены: ожидался массив.' };
  }
  for (let i = 0; i < parsed.length; i += 1) {
    if (!isCheckpoint(parsed[i])) {
      return { value: '', dropped: 0, error: `Контрольная точка №${i + 1} повреждена — восстановление отменено.` };
    }
  }
  return { ...prepareCheckpointValue(parsed), error: null };
}

/** Разбор файла: формат, версия, allowlist, лимиты и валидность программ/точек.
 *  UTF-8 BOM (как у CSV-импорта) снимается до `JSON.parse`. */
export function parseManualBackup(text: string): ManualBackupParseResult {
  const clean = text.replace(/^\uFEFF/, '');
  if (!clean || !clean.trim()) return { backup: null, error: 'Пустой файл — это не бэкап планировщика.' };
  let raw: unknown;
  try {
    raw = JSON.parse(clean);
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
  let droppedCheckpoints = 0;
  for (const [key, value] of Object.entries(obj.keys as Record<string, unknown>)) {
    if (!isManualBackupKeyAllowed(key)) continue; // чужие ключи не принимаем
    if (typeof value !== 'string' || value.length === 0) continue;
    let prepared = value;
    if (key === CHECKPOINTS_KEY) {
      const checkpoints = validateCheckpoints(value);
      if (checkpoints.error) return { backup: null, error: checkpoints.error };
      prepared = checkpoints.value;
      droppedCheckpoints += checkpoints.dropped;
    }
    const entryBytes = manualBackupBytes(key) + manualBackupBytes(prepared);
    const limit = key === USER_PROGRAMS_KEY ? MANUAL_BACKUP_TOTAL_MAX_BYTES : MANUAL_BACKUP_VALUE_MAX_BYTES;
    if (entryBytes > limit) {
      return {
        backup: null,
        error: `Значение «${key}» (${manualBackupMb(entryBytes)} МБ) больше лимита ${manualBackupMb(limit)} МБ — такой бэкап не восстанавливаем.`,
      };
    }
    total += entryBytes;
    if (total > MANUAL_BACKUP_TOTAL_MAX_BYTES) {
      return {
        backup: null,
        error: `Бэкап больше ${manualBackupMb(MANUAL_BACKUP_TOTAL_MAX_BYTES)} МБ — локальное хранилище его не примет.`,
      };
    }
    keys[key] = prepared;
  }

  const programsRaw = keys[USER_PROGRAMS_KEY];
  if (!programsRaw) {
    return { backup: null, error: 'В бэкапе нет программ (he_user_programs) — восстанавливать нечего.' };
  }
  const programsCheck = validatePrograms(programsRaw);
  if (programsCheck.error) return { backup: null, error: programsCheck.error };
  // Легаси-записи в файле нормализованы как при загрузке: превью и restore видят один состав.
  keys[USER_PROGRAMS_KEY] = programsCheck.value;
  // Сохраняем счётчик битых записей, отброшенных при экспорте (collectManualBackup):
  // превью/статус восстановления должны показывать реальное число, а не 0.
  const reportedDroppedRaw = (obj as { droppedPrograms?: unknown }).droppedPrograms;
  const reportedDropped = Number.isFinite(Number(reportedDroppedRaw))
    ? Math.max(0, Math.trunc(Number(reportedDroppedRaw)))
    : 0;

  return {
    backup: {
      app: 'bodybuildhealth',
      kind: MANUAL_BACKUP_KIND,
      version: MANUAL_BACKUP_VERSION,
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : '',
      keys,
      droppedPrograms: reportedDropped,
      ...(droppedCheckpoints > 0 ? { droppedCheckpoints } : {}),
    },
    error: null,
  };
}

export interface ManualBackupRestoreResult {
  /** Ключи, реально записанные и оставшиеся в хранилище. */
  restored: string[];
  /** Ключи, которые не записаны (чужой формат/ошибка, при откате — все). */
  skipped: string[];
  /** Сироты, удалённые до записи (история/чекпоинты/план недели), которых нет в бэкапе. */
  removed: string[];
  /** Точки, выброшенные при восстановлении: битый json, >20 на программу или >1 МБ. */
  droppedCheckpoints: number;
  error: string | null;
  /** Запись упала, и изменения откачены к снапшоту. */
  rolledBack: boolean;
  /** id программ, реально записанных в `he_user_programs`: для 'all' — все из файла,
   *  для списка id — выбранные и записанные, для false/ошибки — []. */
  restoredProgramIds?: string[];
}

/** Что делать с массивом программ: 'all' — полное замещение, string[] — merge
 *  выбранных по id (остальные локальные сохраняются), false — не трогать. */
export type ManualBackupProgramSelection = 'all' | readonly string[] | false;

export interface ManualBackupRestoreSelection {
  programs: ManualBackupProgramSelection;
  checkpoints: boolean;
  runtime: boolean;
  history: boolean;
}

export interface ManualBackupRestoreOptions {
  /** Оценка квоты localStorage в UTF-16 байтах (тесты/диагностика). */
  limitBytes?: number;
  /** Выборочное восстановление; без него — прежнее полное поведение. */
  selection?: ManualBackupRestoreSelection;
}

function isPartialPrograms(programs: ManualBackupProgramSelection): programs is readonly string[] {
  return Array.isArray(programs);
}

interface RestoreScope {
  programs: ManualBackupProgramSelection;
  checkpoints: boolean;
  runtime: boolean;
  history: boolean;
  /** id выбранных программ в частичном режиме; null — программы не фильтруются. */
  selectedProgramIds: ReadonlySet<string> | null;
}

function normalizeRestoreScope(selection: ManualBackupRestoreSelection | undefined): RestoreScope {
  if (!selection) {
    return { programs: 'all', checkpoints: true, runtime: true, history: true, selectedProgramIds: null };
  }
  const rawPrograms: ManualBackupProgramSelection = isPartialPrograms(selection.programs)
    ? Array.from(new Set(selection.programs.map(String)))
    : selection.programs;
  // Пустой список программ = «программы не выбраны» (то же, что false).
  const programs: ManualBackupProgramSelection =
    isPartialPrograms(rawPrograms) && rawPrograms.length === 0 ? false : rawPrograms;
  // Без выбранных программ per-program категории (чекпоинты/история) не применяются:
  // иначе можно молча удалить данные программ, которые пользователь не выбирал.
  const perProgramAllowed = programs !== false;
  return {
    programs,
    checkpoints: perProgramAllowed && selection.checkpoints === true,
    runtime: selection.runtime === true,
    history: perProgramAllowed && selection.history === true,
    selectedProgramIds: isPartialPrograms(programs) ? new Set(programs) : null,
  };
}

/** id программ файла (нормализованные, без дублей) в порядке бэкапа. */
function backupProgramIds(backup: ManualBackup): string[] {
  const ids: string[] = [];
  for (const program of backupProgramsForPreview(backup)) {
    const id = String(program.meta.id);
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Прочитать текущие программы для merge. Ошибка чтения/битый JSON — до записи. */
function readStoredProgramsForMerge(
  storage: ManualBackupWriteStorage,
): { ok: true; programs: UserProgram[] } | { ok: false; error: string } {
  let raw: string | null;
  try {
    raw = storage.getItem(USER_PROGRAMS_KEY);
  } catch {
    return {
      ok: false,
      error:
        'Не удалось прочитать текущие программы из локального хранилища — восстановление отменено, данные не тронуты.',
    };
  }
  if (typeof raw !== 'string' || raw.length === 0) return { ok: true, programs: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      error: 'Текущие программы в хранилище повреждены (не JSON) — восстановление отменено, данные не тронуты.',
    };
  }
  if (!Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'Текущие программы в хранилище повреждены (ожидался массив) — восстановление отменено, данные не тронуты.',
    };
  }
  const programs: UserProgram[] = [];
  for (const item of parsed) {
    if (isUserProgramShape(item)) {
      programs.push(item as UserProgram);
      continue;
    }
    const normalized = normalizeUserProgram(item);
    if (normalized) programs.push(normalized);
  }
  return { ok: true, programs };
}

/** Merge выбранных программ бэкапа в локальный массив: выбранные заменяют/дополняют
 *  по id, остальные локальные остаются. Итог ≤30 программ и лимит 8 МБ — до записи. */
function mergeSelectedPrograms(
  storage: ManualBackupWriteStorage,
  backup: ManualBackup,
  selectedIds: ReadonlySet<string>,
): { ok: true; value: string; ids: string[] } | { ok: false; error: string } {
  const outgoing: UserProgram[] = [];
  const seen = new Set<string>();
  for (const program of backupProgramsForPreview(backup)) {
    const id = String(program.meta.id);
    if (!selectedIds.has(id) || seen.has(id)) continue;
    seen.add(id);
    outgoing.push(program);
  }
  if (outgoing.length === 0) return { ok: true, value: '', ids: [] };
  const current = readStoredProgramsForMerge(storage);
  if (!current.ok) return current;
  const incoming = new Map(outgoing.map((program) => [String(program.meta.id), program]));
  const merged: UserProgram[] = current.programs.map((program) => {
    const id = String(program.meta.id);
    const replacement = incoming.get(id);
    if (replacement) {
      incoming.delete(id);
      return replacement;
    }
    return program;
  });
  for (const program of outgoing) {
    if (incoming.has(String(program.meta.id))) merged.push(program);
  }
  if (merged.length > MANUAL_BACKUP_MAX_PROGRAMS) {
    return {
      ok: false,
      error: `После объединения получится ${merged.length} программ — больше ${MANUAL_BACKUP_MAX_PROGRAMS}. Удалите лишние программы и повторите — текущие данные не тронуты.`,
    };
  }
  return { ok: true, value: JSON.stringify(merged), ids: outgoing.map((program) => String(program.meta.id)) };
}

interface PartialCheckpointsResult {
  value: string;
  dropped: number;
  /** Нужно ли писать ключ: в файле есть выбранные записи, которые заменят локальные. */
  include: boolean;
  error: string | null;
}

/** Частичный merge `he_planner_checkpoints`: записи выбранных id, которые реально
 *  есть в файле, заменяют локальные точки этих программ; точки остальных
 *  программ сохраняются. Если для выбранных id в файле точек нет (или ключа нет
 *  вовсе) — локальные точки не трогаем и не удаляем. */
function mergePartialCheckpoints(
  rawBackup: string | null,
  selectedIds: ReadonlySet<string>,
  storage: ManualBackupWriteStorage,
): PartialCheckpointsResult {
  const backupPoints: ProgramCheckpoint[] = [];
  let dropped = 0;
  if (rawBackup) {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(rawBackup);
    } catch {
      parsed = null;
    }
    if (Array.isArray(parsed)) {
      const candidates = parsed.filter(
        (item): item is ProgramCheckpoint => isCheckpoint(item) && selectedIds.has(String(item.programId)),
      );
      const sanitized = sanitizeCheckpoints(candidates);
      dropped = sanitized.dropped;
      backupPoints.push(...sanitized.points);
    }
  }
  if (backupPoints.length === 0) {
    return { value: '', dropped, include: false, error: null };
  }
  const localKept: ProgramCheckpoint[] = [];
  try {
    const localRaw = storage.getItem(CHECKPOINTS_KEY);
    if (localRaw) {
      let parsedLocal: unknown = null;
      try {
        parsedLocal = JSON.parse(localRaw);
      } catch {
        parsedLocal = null;
      }
      if (Array.isArray(parsedLocal)) {
        for (const item of parsedLocal) {
          if (!isCheckpoint(item)) continue;
          if (!selectedIds.has(String(item.programId))) localKept.push(item);
        }
      }
    }
  } catch {
    return {
      value: '',
      dropped,
      include: false,
      error: 'Не удалось прочитать текущие контрольные точки — восстановление отменено, данные не тронуты.',
    };
  }
  // Partial-режим: точки невыбранных локальных программ защищаем от вытеснения
  // общим бюджетом 1 МБ. Сначала укладываем их по собственным лимитам (20/1 МБ),
  // затем добавляем точки выбранных программ и при переполнении режем только их.
  const localTrimmed = trimCheckpoints(localKept);
  const backupTrimmed = trimCheckpoints(backupPoints);
  const merged = [...backupTrimmed.points, ...localTrimmed.points].sort((a, b) =>
    a.at < b.at ? 1 : a.at > b.at ? -1 : 0,
  );
  let mergedDropped = localTrimmed.dropped + backupTrimmed.dropped;
  let serialized = JSON.stringify(merged);
  while (serialized.length * 2 > MAX_CHECKPOINT_BYTES) {
    let dropIndex = -1;
    for (let i = merged.length - 1; i >= 0; i -= 1) {
      if (!selectedIds.has(String(merged[i].programId))) continue;
      dropIndex = i;
      break;
    }
    // Защищённые локальные точки уже уложены в лимит — если резать больше нечего, стоп.
    if (dropIndex < 0) break;
    merged.splice(dropIndex, 1);
    mergedDropped += 1;
    serialized = JSON.stringify(merged);
  }
  return { value: serialized, dropped: dropped + mergedDropped, include: true, error: null };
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

/** Сирота в выбранном scope: allowlisted-ключ не из бэкапа (чекпоинты, рантайм
 *  недели или undo-история). Невыбранные категории не трогаем; в частичном
 *  merge-режиме общий ключ чекпоинтов не удаляем целиком — его собирает
 *  `mergePartialCheckpoints`, сохраняя точки невыбранных программ. */
function isScopedOrphanKey(key: string, backupKeys: ReadonlySet<string>, scope: RestoreScope): boolean {
  if (backupKeys.has(key)) return false;
  if (key === CHECKPOINTS_KEY) return scope.checkpoints && scope.selectedProgramIds === null;
  if (key === PL_RUNTIME_KEY || key === PL_RUNTIME_SRC_KEY) return scope.runtime;
  if (key.startsWith(MANUAL_BACKUP_HISTORY_PREFIX)) {
    if (!scope.history) return false;
    // Частичный merge: пишем только ключи выбранных id из файла; локальную
    // историю (в т.ч. выбранных id, которых нет в файле) не удаляем.
    if (scope.selectedProgramIds !== null) return false;
    return true;
  }
  return false;
}

interface StorageUsage {
  usedBytes: number;
  /** Байты allowlisted-ключей, которые restore перезапишет или удалит как сирот. */
  reclaimableBytes: number;
}

/** Занятое место (ключ + значение) и сколько из него освободит restore в выбранном scope. */
function readStorageUsage(
  storage: ManualBackupWriteStorage,
  entryKeys: ReadonlySet<string>,
  isOrphan: (key: string) => boolean,
): StorageUsage | null {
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
      if (entryKeys.has(key) || isOrphan(key)) reclaimableBytes += bytes;
    }
    return { usedBytes, reclaimableBytes };
  } catch {
    return null;
  }
}

/** Вернуть ключи, которых коснулся restore (записанные + удалённые сироты), к снапшоту;
 *  ключи, которых в снапшоте не было, удалить. `false` — хоть один ключ вернуть не удалось. */
function rollbackTouched(
  storage: ManualBackupWriteStorage,
  snapshot: Map<string, string | null>,
  written: readonly string[],
  removedOrphans: readonly string[],
): boolean {
  let ok = true;
  const touched = [...written].reverse().concat([...removedOrphans].reverse());
  for (const key of touched) {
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

/** Перечислить сирот без удаления: allowlisted-ключи вне выбранного scope, которых нет в бэкапе.
 *  Хранилище без перечисления даёт только три известных ключа (историю не найти). */
function listOrphanKeys(storage: ManualBackupWriteStorage, isOrphan: (key: string) => boolean): string[] {
  const candidates: string[] = [];
  try {
    if (typeof storage.key !== 'function' || typeof storage.length !== 'number') {
      for (const key of [CHECKPOINTS_KEY, PL_RUNTIME_KEY, PL_RUNTIME_SRC_KEY]) {
        if (isOrphan(key) && storage.getItem(key) !== null) candidates.push(key);
      }
      return candidates;
    }
    const len = storage.length;
    for (let i = 0; i < len; i += 1) {
      const key = storage.key(i);
      if (typeof key !== 'string' || !isManualBackupKeyAllowed(key) || !isOrphan(key)) continue;
      candidates.push(key);
    }
  } catch {
    /* хранилище не перечисляется — сирот не трогаем */
  }
  return candidates;
}

/**
 * Удалить сирот (best effort) и вернуть те, что реально удалось удалить.
 * Вызывается ДО записи бэкапа: preflight рассчитывает на освобождённое ими
 * место, иначе первый `setItem` у квоты падал раньше уборки. Снапшот уже
 * содержит их значения — при ошибке записи `rollbackTouched` вернёт их.
 */
function removeOrphans(storage: ManualBackupWriteStorage, isOrphan: (key: string) => boolean): string[] {
  const removed: string[] = [];
  for (const key of listOrphanKeys(storage, isOrphan)) {
    try {
      storage.removeItem(key);
      removed.push(key);
    } catch {
      /* не удалось удалить сироту — попробуем остальные */
    }
  }
  return removed;
}

/** Безопасно подготовить `he_planner_checkpoints` из бэкапа (битые записи отбрасываются). */
function prepareRestoredCheckpoints(raw: string): PreparedCheckpointValue {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { value: '[]', dropped: 0 };
  }
  if (!Array.isArray(parsed)) return { value: '[]', dropped: 0 };
  return prepareCheckpointValue(parsed);
}

/**
 * Записать значения бэкапа атомарно: снапшот → preflight по свободному месту →
 * удаление сирот (освобождает место) → запись; ошибка `setItem` откатывает
 * записанное и возвращает удалённых сирот. Точки с битым `json` и точки сверх
 * лимита 20/1 МБ отбрасываются и считаются в `droppedCheckpoints`.
 */
export function restoreManualBackup(
  backup: ManualBackup,
  storage: ManualBackupWriteStorage,
  options: ManualBackupRestoreOptions = {},
): ManualBackupRestoreResult {
  const scope = normalizeRestoreScope(options.selection);
  const partialIds = scope.selectedProgramIds;

  const entries: Array<[string, string]> = [];
  const ignored: string[] = [];
  /** Allowlisted-непустые ключи файла (даже не выбранные): они не сироты. */
  const backupKeysPresent = new Set<string>();
  let backupBytes = 0;
  let droppedCheckpoints = backup.droppedCheckpoints ?? 0;
  let oversizeKey: { key: string; bytes: number } | null = null;
  let restoredProgramIds: string[] = [];
  let selectionError: string | null = null;

  for (const [key, value] of Object.entries(backup.keys)) {
    if (!isManualBackupKeyAllowed(key) || typeof value !== 'string' || value.length === 0) {
      ignored.push(key);
      continue;
    }
    backupKeysPresent.add(key);

    if (key === USER_PROGRAMS_KEY) {
      if (scope.programs === false) {
        ignored.push(key);
        continue;
      }
      let prepared = value;
      if (isPartialPrograms(scope.programs)) {
        if (!partialIds || partialIds.size === 0) {
          ignored.push(key);
          continue;
        }
        const merged = mergeSelectedPrograms(storage, backup, partialIds);
        if (!merged.ok) {
          selectionError = merged.error;
          break;
        }
        if (!merged.value) {
          ignored.push(key);
          continue;
        }
        prepared = merged.value;
        restoredProgramIds = merged.ids;
      } else {
        restoredProgramIds = backupProgramIds(backup);
      }
      const entryBytes = manualBackupBytes(key) + manualBackupBytes(prepared);
      if (entryBytes > MANUAL_BACKUP_TOTAL_MAX_BYTES) {
        oversizeKey = { key, bytes: entryBytes };
        break;
      }
      backupBytes += entryBytes;
      entries.push([key, prepared]);
      continue;
    }

    if (key === CHECKPOINTS_KEY) {
      if (!scope.checkpoints) {
        ignored.push(key);
        continue;
      }
      if (partialIds) {
        if (partialIds.size === 0) {
          ignored.push(key);
          continue;
        }
        const merged = mergePartialCheckpoints(value, partialIds, storage);
        if (merged.error) {
          selectionError = merged.error;
          break;
        }
        droppedCheckpoints += merged.dropped;
        if (!merged.include) {
          ignored.push(key);
          continue;
        }
        const entryBytes = manualBackupBytes(key) + manualBackupBytes(merged.value);
        if (entryBytes > MANUAL_BACKUP_VALUE_MAX_BYTES) {
          oversizeKey = { key, bytes: entryBytes };
          break;
        }
        backupBytes += entryBytes;
        entries.push([key, merged.value]);
        continue;
      }
      const checkpoints = prepareRestoredCheckpoints(value);
      const prepared = checkpoints.value;
      droppedCheckpoints += checkpoints.dropped;
      const entryBytes = manualBackupBytes(key) + manualBackupBytes(prepared);
      if (entryBytes > MANUAL_BACKUP_VALUE_MAX_BYTES) {
        oversizeKey = { key, bytes: entryBytes };
        break;
      }
      backupBytes += entryBytes;
      entries.push([key, prepared]);
      continue;
    }

    if (key === PL_RUNTIME_KEY || key === PL_RUNTIME_SRC_KEY) {
      if (!scope.runtime) {
        ignored.push(key);
        continue;
      }
      const entryBytes = manualBackupBytes(key) + manualBackupBytes(value);
      if (entryBytes > MANUAL_BACKUP_VALUE_MAX_BYTES) {
        oversizeKey = { key, bytes: entryBytes };
        break;
      }
      backupBytes += entryBytes;
      entries.push([key, value]);
      continue;
    }

    // he_editor_history:<programId>
    if (!scope.history) {
      ignored.push(key);
      continue;
    }
    if (partialIds && !partialIds.has(key.slice(MANUAL_BACKUP_HISTORY_PREFIX.length))) {
      ignored.push(key);
      continue;
    }
    const entryBytes = manualBackupBytes(key) + manualBackupBytes(value);
    if (entryBytes > MANUAL_BACKUP_VALUE_MAX_BYTES) {
      oversizeKey = { key, bytes: entryBytes };
      break;
    }
    backupBytes += entryBytes;
    entries.push([key, value]);
  }

  const failBeforeWrite = (message: string): ManualBackupRestoreResult => ({
    restored: [],
    skipped: Object.keys(backup.keys),
    removed: [],
    droppedCheckpoints,
    error: message,
    rolledBack: false,
    restoredProgramIds: [],
  });

  if (selectionError) return failBeforeWrite(selectionError);
  if (oversizeKey) {
    return failBeforeWrite(
      `Значение «${oversizeKey.key}» (${manualBackupMb(oversizeKey.bytes)} МБ) больше лимита — восстановление отменено.`,
    );
  }

  if (backupBytes > MANUAL_BACKUP_TOTAL_MAX_BYTES) {
    return failBeforeWrite(
      `Бэкап больше ${manualBackupMb(MANUAL_BACKUP_TOTAL_MAX_BYTES)} МБ — восстановление отменено.`,
    );
  }

  const isOrphan = (key: string) => isScopedOrphanKey(key, backupKeysPresent, scope);
  const entryKeys = new Set(entries.map(([key]) => key));
  // Снапшот включает и сирот: перечисляемые ключи снимаются целиком, а для
  // хранилища без перечисления добавляем три известных ключа-сироты.
  const snapshot = takeSnapshot(storage, [
    ...entries.map(([key]) => key),
    CHECKPOINTS_KEY,
    PL_RUNTIME_KEY,
    PL_RUNTIME_SRC_KEY,
  ]);
  if (!snapshot) {
    return failBeforeWrite(
      'Не удалось прочитать текущее состояние хранилища — восстановление отменено, данные не тронуты.',
    );
  }

  // Preflight: не начинаем писать, если бэкап заведомо не влезет в свободное
  // место (localStorage бросает QuotaExceeded только на записи, посреди restore).
  // В выбранном scope reclaimable считаются только ключи, которые реально
  // перезапишутся или удалятся как сироты.
  const usage = readStorageUsage(storage, entryKeys, isOrphan);
  if (usage) {
    const limitBytes = options.limitBytes ?? MANUAL_BACKUP_STORAGE_LIMIT_BYTES;
    const freeBytes = Math.max(0, limitBytes - (usage.usedBytes - usage.reclaimableBytes));
    if (backupBytes > freeBytes) {
      return failBeforeWrite(
        `Не хватает места в локальном хранилище: бэкап ${manualBackupMb(backupBytes)} МБ, ` +
          `свободно ${manualBackupMb(freeBytes)} МБ. Освободите данные и повторите — текущие данные не тронуты.`,
      );
    }
  }

  // Сирот удаляем ДО записи: preflight рассчитывает на освобождённое ими место,
  // иначе первый setItem у квоты падает раньше уборки. Снапшот уже содержит их
  // значения — при ошибке записи откат вернёт и записанное, и сирот.
  const removedOrphans = removeOrphans(storage, isOrphan);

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
    const rolledBack = rollbackTouched(storage, snapshot, written, removedOrphans);
    const persisted: string[] = rolledBack ? [] : restored;
    return {
      restored: persisted,
      skipped: Object.keys(backup.keys).filter((key) => !persisted.includes(key)),
      removed: rolledBack ? [] : removedOrphans,
      droppedCheckpoints,
      error: rolledBack
        ? `${error} Изменения откачены — текущие данные остались как были.`
        : `${error} Откатить изменения не удалось — проверьте программы перед продолжением.`,
      rolledBack,
      restoredProgramIds: rolledBack || !persisted.includes(USER_PROGRAMS_KEY) ? [] : restoredProgramIds,
    };
  }

  const removed = removedOrphans;
  notifyEditorHistoryChanged();
  if (
    restored.includes(PL_RUNTIME_KEY) ||
    restored.includes(PL_RUNTIME_SRC_KEY) ||
    removed.includes(PL_RUNTIME_KEY) ||
    removed.includes(PL_RUNTIME_SRC_KEY)
  ) {
    notifyPlRuntimeSaved();
  }

  return {
    restored,
    skipped: ignored,
    removed,
    droppedCheckpoints,
    error: null,
    rolledBack: false,
    restoredProgramIds,
  };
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
