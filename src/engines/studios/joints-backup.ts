/**
 * joints-backup.ts — JT W11 (SX-15): бэкап и восстановление студии «Суставы».
 *
 * Экспорт JSON всех пользовательских ключей студии (дневники, сессии движения,
 * избранное, мои ТТ, орто-тесты, напоминания, онбординг) с версией формата;
 * импорт — строгая валидация (формат, версия, JSON-значения, только известные ключи).
 */
export const JOINTS_BACKUP_VERSION = 1;

export const JOINTS_BACKUP_KEYS = [
  'he_trigger_point_log_v1',
  'he_joint_symptom_log_v1',
  'he_movement_results_v1',
  'he_joints_favorites_v1',
  'he_joints_recent_v1',
  'he_tp_my_points_v1',
  'he_joint_ortho_tests_v1',
  'he_joints_reminders_v1',
  'he_tp_onboarding_v1',
] as const;

export interface JointsBackup {
  app: 'bodybuildhealth';
  studio: 'joints';
  version: number;
  exportedAt: string;
  keys: Record<string, string>;
}

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    /* квота/приватный режим */
  }
}

/** Экспорт: только непустые известные ключи. */
export function buildJointsBackup(nowIso?: string): JointsBackup {
  const keys: Record<string, string> = {};
  for (const k of JOINTS_BACKUP_KEYS) {
    const v = storageGet(k);
    if (v != null && v !== '') keys[k] = v;
  }
  return {
    app: 'bodybuildhealth',
    studio: 'joints',
    version: JOINTS_BACKUP_VERSION,
    exportedAt: nowIso ?? new Date().toISOString(),
    keys,
  };
}

export function exportJointsBackupJson(nowIso?: string): string {
  return JSON.stringify(buildJointsBackup(nowIso), null, 2);
}

export interface JointsBackupValidation {
  ok: boolean;
  errors: string[];
  backup?: JointsBackup;
}

/** Проверка структуры бэкапа (до записи в localStorage). */
export function validateJointsBackup(raw: unknown): JointsBackupValidation {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['Бэкап должен быть объектом JSON'] };
  }
  const r = raw as Record<string, unknown>;
  const errors: string[] = [];
  if (r.app !== 'bodybuildhealth') errors.push('Это не бэкап BodyBuildHealth (поле app)');
  if (r.studio !== 'joints') errors.push('Это бэкап другой студии (поле studio)');
  if (r.version !== JOINTS_BACKUP_VERSION) errors.push(`Неподдерживаемая версия бэкапа: ${String(r.version)}`);
  if (typeof r.exportedAt !== 'string' || !r.exportedAt) errors.push('Нет даты экспорта (exportedAt)');
  if (!r.keys || typeof r.keys !== 'object' || Array.isArray(r.keys)) {
    errors.push('Нет объекта keys');
    return { ok: false, errors };
  }
  const known = new Set<string>(JOINTS_BACKUP_KEYS);
  const keys: Record<string, string> = {};
  for (const [k, v] of Object.entries(r.keys as Record<string, unknown>)) {
    if (!known.has(k)) {
      errors.push(`Неизвестный ключ бэкапа: ${k}`);
      continue;
    }
    if (typeof v !== 'string') {
      errors.push(`Значение ключа ${k} должно быть строкой`);
      continue;
    }
    try {
      JSON.parse(v);
    } catch {
      errors.push(`Ключ ${k}: повреждённый JSON`);
      continue;
    }
    keys[k] = v;
  }
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    backup: {
      app: 'bodybuildhealth',
      studio: 'joints',
      version: JOINTS_BACKUP_VERSION,
      exportedAt: String(r.exportedAt),
      keys,
    },
  };
}

export interface JointsBackupImportResult {
  ok: boolean;
  errors: string[];
  importedKeys: number;
}

/** Импорт из JSON-строки: валидирует и записывает ключи в localStorage. */
export function importJointsBackupJson(text: string): JointsBackupImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['Не удалось разобрать JSON бэкапа'], importedKeys: 0 };
  }
  const res = validateJointsBackup(parsed);
  if (!res.ok || !res.backup) return { ok: false, errors: res.errors, importedKeys: 0 };
  let imported = 0;
  for (const [k, v] of Object.entries(res.backup.keys)) {
    storageSet(k, v);
    imported += 1;
  }
  return { ok: true, errors: [], importedKeys: imported };
}
