/**
 * arm-backup.engine.ts — ARM-R27 (локальный бэкап/восстановление ARM-данных).
 *
 * Безопасно сохраняет/восстанавливает только ключи `he_arm_*` (плюс `he_pl_runtime`
 * если track === 'arm'). Не трогает данные других треков/медицинские модули.
 * Облачный синк требует внешнего бэкенда/аккаунта — вне этого модуля; локальный
 * backup/restore полностью офлайн и APK-safe (через apk-share в UI).
 */
import { ARM_HEALTH_STORAGE_KEYS, ARM_CONSENT_KEY, armConsentGranted } from './arm-consent';

export const ARM_BACKUP_FORMAT = 'arm-backup' as const;
export const ARM_BACKUP_VERSION = 1 as const;
const MAX_BACKUP_BYTES = 8 * 1024 * 1024;
const MAX_ENTRIES = 250;
const HEALTH_KEYS = new Set<string>(ARM_HEALTH_STORAGE_KEYS as readonly string[]);
const DEVICE_LOCAL_KEYS = new Set<string>([ARM_CONSENT_KEY, 'he_arm_migrations_v1', 'he_arm_feature_flags_v1']);
const JSON_OBJECT_KEYS = new Set<string>(['he_arm_last_plan', 'he_arm_plan_saved']);
const JSON_ARRAY_KEYS = new Set<string>(['he_arm_plan_variants', 'he_arm_plan_variants_v2']);

export interface ArmBackupFile {
  format: typeof ARM_BACKUP_FORMAT;
  version: typeof ARM_BACKUP_VERSION;
  exportedAt?: string;
  appVersion?: string;
  entries: Record<string, string>;
  meta?: { keys: string[]; count: number; bytes: number };
}

export interface ArmBackupSummary {
  ok: boolean;
  format?: string;
  version?: number;
  exportedAt?: string;
  entriesCount: number;
  bytes: number;
  keys: string[];
  errors: string[];
  warnings: string[];
}

function isArmBackupKey(key: string): boolean {
  return typeof key === 'string' && key.startsWith('he_arm_') && key.length <= 120;
}

/**
 * Разрешённые ключи бэкапа: `he_arm_*` (кроме маркера согласия) +
 * `he_pl_runtime` только для track=arm. Маркер согласия не экспортируется и не
 * восстанавливается: согласие — локальное решение пользователя на устройстве.
 */
function isAllowedBackupEntry(key: string, value: string): boolean {
  if (DEVICE_LOCAL_KEYS.has(key)) return false;
  if (isArmBackupKey(key)) return typeof value === 'string';
  if (key === 'he_pl_runtime' && typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return !!parsed && String(parsed.track || '').toLowerCase() === 'arm';
    } catch {
      return false;
    }
  }
  return false;
}

/** Создает объект бэкапа из Storage. Ошибки чтения отдельных ключей → warnings. */
export function createArmBackup(
  store: Storage | null | undefined,
  opts: { exportedAt?: string; appVersion?: string } = {},
): { backup: ArmBackupFile; warnings: string[] } {
  const warnings: string[] = [];
  const entries: Record<string, string> = {};
  const s = store || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!s) {
    warnings.push('Storage недоступен — бэкап пустой.');
    return {
      backup: {
        format: ARM_BACKUP_FORMAT,
        version: ARM_BACKUP_VERSION,
        entries: {},
        meta: { keys: [], count: 0, bytes: 0 },
      },
      warnings,
    };
  }
  let keys: string[] = [];
  let skippedHealthCreate = 0;
  try {
    const consent = s.getItem(ARM_CONSENT_KEY) === '1';
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (!k || k === ARM_CONSENT_KEY || DEVICE_LOCAL_KEYS.has(k)) continue;
      if (HEALTH_KEYS.has(k) && !consent) {
        skippedHealthCreate++;
        continue;
      }
      if (isArmBackupKey(k)) keys.push(k);
      else if (k === 'he_pl_runtime') {
        try {
          const raw = s.getItem(k);
          const parsed = raw ? JSON.parse(raw) : null;
          if (parsed && String(parsed.track || '').toLowerCase() === 'arm') keys.push(k);
        } catch {
          /* ignore malformed runtime */
        }
      }
    }
  } catch {
    warnings.push('Не удалось перечислить ключи Storage.');
  }
  if (skippedHealthCreate > 0) {
    warnings.push(`Нет согласия ARM на health-данные — health-ключей в бэкап не включено: ${skippedHealthCreate}.`);
  }
  keys = Array.from(new Set(keys)).sort();
  if (keys.length > MAX_ENTRIES) {
    warnings.push(`Ключей больше ${MAX_ENTRIES} — сохранены первые ${MAX_ENTRIES}.`);
    keys = keys.slice(0, MAX_ENTRIES);
  }
  let bytes = 0;
  for (const k of keys) {
    try {
      const v = s.getItem(k);
      if (typeof v !== 'string') continue;
      if (entries[k] != null) continue;
      bytes += k.length + v.length;
      if (bytes > MAX_BACKUP_BYTES) {
        warnings.push('Достигнут лимит размера бэкапа (8 МБ) — часть ключей пропущена.');
        break;
      }
      entries[k] = v;
    } catch {
      warnings.push(`Не удалось прочитать ключ ${k}.`);
    }
  }
  const outKeys = Object.keys(entries);
  const backup: ArmBackupFile = {
    format: ARM_BACKUP_FORMAT,
    version: ARM_BACKUP_VERSION,
    ...(opts.exportedAt ? { exportedAt: opts.exportedAt } : {}),
    ...(opts.appVersion ? { appVersion: opts.appVersion } : {}),
    entries,
    meta: { keys: outKeys, count: outKeys.length, bytes },
  };
  if (opts.exportedAt === undefined) delete (backup as any).exportedAt;
  return { backup, warnings };
}

/** Разбор и валидация JSON-бэкапа (без записи в Storage). */
export function parseArmBackup(raw: string): { ok: boolean; backup?: ArmBackupFile; summary: ArmBackupSummary } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const empty: ArmBackupSummary = {
    ok: false,
    entriesCount: 0,
    bytes: 0,
    keys: [],
    errors,
    warnings,
  };
  if (typeof raw !== 'string' || !raw.trim()) {
    errors.push('Пустой бэкап.');
    return { ok: false, summary: empty };
  }
  if (raw.length > MAX_BACKUP_BYTES * 1.5) {
    errors.push('Файл бэкапа слишком большой.');
    return { ok: false, summary: empty };
  }
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    errors.push('Некорректный JSON бэкапа.');
    return { ok: false, summary: empty };
  }
  if (!parsed || typeof parsed !== 'object' || parsed.format !== ARM_BACKUP_FORMAT) {
    errors.push('Неизвестный формат бэкапа (ожидается arm-backup).');
    return { ok: false, summary: empty };
  }
  if (Number(parsed.version) !== ARM_BACKUP_VERSION) {
    errors.push(`Неподдерживаемая версия бэкапа: ${String(parsed.version)}.`);
    return { ok: false, summary: empty };
  }
  const entriesRaw = parsed.entries;
  if (!entriesRaw || typeof entriesRaw !== 'object' || Array.isArray(entriesRaw)) {
    errors.push('В бэкапе нет entries.');
    return { ok: false, summary: empty };
  }
  const entries: Record<string, string> = {};
  let bytes = 0;
  let skipped = 0;
  for (const [k, v] of Object.entries(entriesRaw)) {
    if (k === ARM_CONSENT_KEY) {
      skipped++;
      warnings.push('Маркер согласия ARM не восстанавливается из бэкапа (согласие даётся на устройстве).');
      continue;
    }
    if (typeof v !== 'string' || !isAllowedBackupEntry(k, v)) {
      skipped++;
      continue;
    }
    if (JSON_OBJECT_KEYS.has(k) || JSON_ARRAY_KEYS.has(k)) {
      try {
        const parsed = JSON.parse(v);
        const okShape = JSON_ARRAY_KEYS.has(k)
          ? Array.isArray(parsed)
          : !!parsed && typeof parsed === 'object' && !Array.isArray(parsed);
        if (!okShape) {
          skipped++;
          warnings.push(`Ключ ${k} пропущен: некорректная структура JSON.`);
          continue;
        }
      } catch {
        skipped++;
        warnings.push(`Ключ ${k} пропущен: некорректный JSON.`);
        continue;
      }
    }
    if (Object.keys(entries).length >= MAX_ENTRIES) {
      warnings.push(`Лимит ${MAX_ENTRIES} записей — остальные пропущены.`);
      break;
    }
    bytes += k.length + v.length;
    if (bytes > MAX_BACKUP_BYTES) {
      warnings.push('Лимит размера бэкапа достигнут — часть записей пропущена.');
      break;
    }
    entries[k] = v;
  }
  if (skipped > 0) warnings.push(`Пропущено записей вне ARM-пространства/неверного типа: ${skipped}.`);
  if (Object.keys(entries).length === 0 && errors.length === 0) warnings.push('Бэкап не содержит ARM-записей.');
  const backup: ArmBackupFile = {
    format: ARM_BACKUP_FORMAT,
    version: ARM_BACKUP_VERSION,
    ...(parsed.exportedAt ? { exportedAt: String(parsed.exportedAt).slice(0, 40) } : {}),
    ...(parsed.appVersion ? { appVersion: String(parsed.appVersion).slice(0, 40) } : {}),
    entries,
    meta: { keys: Object.keys(entries), count: Object.keys(entries).length, bytes },
  };
  const summary: ArmBackupSummary = {
    ok: errors.length === 0,
    format: String(parsed.format),
    version: Number(parsed.version),
    exportedAt: backup.exportedAt,
    entriesCount: Object.keys(entries).length,
    bytes,
    keys: Object.keys(entries),
    errors,
    warnings,
  };
  return { ok: errors.length === 0, backup, summary };
}

/**
 * Восстановление бэкапа в Storage.
 * mode 'replace' удаляет существующие ARM-ключи перед записью (кроме флагов/миграций);
 * mode 'merge' (по умолчанию) перезаписывает только ключи из бэкапа.
 */
export function restoreArmBackup(
  raw: string,
  opts: { store?: Storage | null; mode?: 'merge' | 'replace'; dryRun?: boolean } = {},
): ArmBackupSummary {
  const parsed = parseArmBackup(raw);
  if (!parsed.ok || !parsed.backup) return parsed.summary;
  const warnings = [...parsed.summary.warnings];
  const errors = [...parsed.summary.errors];
  const s = opts.store || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!s) {
    errors.push('Storage недоступен — восстановление невозможно.');
    return { ...parsed.summary, ok: false, errors, warnings };
  }
  const entries = parsed.backup.entries;
  const dryRun = opts.dryRun === true;
  const consent = (() => {
    try {
      return s.getItem(ARM_CONSENT_KEY) === '1';
    } catch {
      return armConsentGranted();
    }
  })();
  if (opts.mode === 'replace' && Object.keys(entries).length === 0) {
    errors.push('Пустой бэкап: замена ARM-данных отменена (нечего восстанавливать).');
    return { ...parsed.summary, ok: false, entriesCount: 0, errors, warnings };
  }
  // Фильтр записей: маркер согласия не пишем; health-ключи — только при согласии на устройстве.
  const toWrite: Array<[string, string]> = [];
  let skippedHealth = 0;
  for (const [k, v] of Object.entries(entries)) {
    if (!isAllowedBackupEntry(k, v)) continue;
    if (!consent && HEALTH_KEYS.has(k)) {
      skippedHealth++;
      continue;
    }
    toWrite.push([k, v]);
  }
  if (skippedHealth > 0) {
    warnings.push(`Health-ключи не восстановлены без согласия ARM: ${skippedHealth}.`);
  }
  let restored = 0;
  let snapshot: Array<[string, string]> | null = null;
  let snapshotNewKeys: string[] | null = null;
  try {
    if (!dryRun && opts.mode === 'replace') {
      const toRemove: string[] = [];
      for (let i = 0; i < s.length; i++) {
        const k = s.key(i);
        if (!k) continue;
        // he_pl_runtime: чужой трек не трогаем; ARM-runtime при replace удаляем,
        // если бэкап его не содержит (иначе осталась бы устаревшая ARM-неделя).
        if (k === 'he_pl_runtime') {
          try {
            const raw = s.getItem(k);
            const rt = raw ? JSON.parse(raw) : null;
            if (rt && String(rt.track || '').toLowerCase() === 'arm') toRemove.push(k);
          } catch {
            /* битый runtime — не трогаем */
          }
          continue;
        }
        if (!isArmBackupKey(k)) continue;
        if (k === ARM_CONSENT_KEY || k === 'he_arm_feature_flags_v1') continue;
        // Без согласия health-ключи не удаляем (их и не восстанавливаем) — иначе replace
        // молча уничтожал бы health-данные, исключённые из восстановления.
        if (!consent && HEALTH_KEYS.has(k)) continue;
        toRemove.push(k);
      }
      snapshot = [];
      for (const k of toRemove) {
        const old = s.getItem(k);
        if (typeof old === 'string') snapshot.push([k, old]);
      }
      for (const k of toRemove) s.removeItem(k);
    }
    const newKeys: string[] = [];
    const snapshotKeys = new Set((snapshot || []).map(([k]) => k));
    for (const [k, v] of toWrite) {
      if (k === 'he_pl_runtime') {
        // Не перезаписываем активный runtime чужого трека (bb/pl/…): читаем текущее значение.
        try {
          const cur = s.getItem(k);
          if (cur) {
            const parsed = JSON.parse(cur);
            const track = String(parsed?.track || '').toLowerCase();
            if (track && track !== 'arm') {
              warnings.push('he_pl_runtime активного другого трека не перезаписан.');
              continue;
            }
          }
        } catch {
          /* битый/пустой runtime можно заменить ARM-значением */
        }
      }
      if (!dryRun) {
        if (!snapshotKeys.has(k) && typeof s.getItem(k) !== 'string') newKeys.push(k);
        s.setItem(k, v);
      }
      restored++;
    }
    if (!dryRun && newKeys.length) snapshotNewKeys = newKeys;
  } catch (e: any) {
    errors.push(`Ошибка записи: ${String(e?.message || e)}`);
    if (!dryRun) {
      try {
        for (const k of snapshotNewKeys || []) s.removeItem(k);
        for (const [k, v] of snapshot || []) s.setItem(k, v);
        if ((snapshot && snapshot.length > 0) || (snapshotNewKeys && snapshotNewKeys.length > 0)) {
          warnings.push('Выполнен откат к состоянию до восстановления.');
        }
      } catch {
        warnings.push('Не удалось выполнить откат после ошибки записи.');
      }
    }
  }
  if (!dryRun && restored > 0)
    warnings.push(`Восстановлено ключей: ${restored}. Перезагрузите экран/приложение для применения.`);
  return {
    ...parsed.summary,
    ok: errors.length === 0,
    entriesCount: restored,
    errors,
    warnings,
  };
}

/** Список ключей ARM, попадающих в бэкап (для UI-подсказки). */
export function listArmBackupKeys(store?: Storage | null): string[] {
  const { backup } = createArmBackup(store);
  return Object.keys(backup.entries);
}
