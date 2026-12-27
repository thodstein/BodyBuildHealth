/**
 * arm-backup-merge.engine.ts — P2-1 (практическое применение в локальном контуре):
 * entity-level слияние ARM-бэкапа (файла с другого устройства) с текущим Storage.
 *
 * Зачем: обычный `restoreArmBackup(..., { mode: 'merge' })` перезаписывает ключи целиком
 * (побеждает файл), а `mode: 'replace'` удаляет локальное. Здесь тот же формат `arm-backup`
 * раскладывается на сущности (план, варианты, заметки, чек-ины, решения по боли, профиль
 * силы) и сливается детерминированно через `mergeArmSyncState` (LWW по ISO-времени,
 * tie-break по deviceId/payload, health-виды — только при явном согласии).
 *
 * Честные границы:
 * - надгробий (tombstone) в локальном бэкапе нет: удаления между устройствами этот слой
 *   не переносит (это задача серверного контура/будущих записей с deletedAtIso);
 * - у сущностей без собственного времени (например, чек-ин/замер с dateIso без часов)
 *   дата нормализуется в 00:00:00Z; при равенстве времени побеждает детерминированный
 *   tie-break (deviceId → payload). Для удалённой стороны без даты используется
 *   `exportedAt` бэкапа, для локальной — нет: запись без валидного времени проигрывает
 *   валидному времени из бэкапа (и это видно в предпросмотре);
 * - health-виды (заметки, чек-ины, решения по боли, профиль силы) не сливаются и не
 *   пишутся без `healthConsent === true` (как и `restoreArmBackup` без согласия ARM);
 * - по умолчанию режим предпросмотра (`apply: false`): Storage не меняется до явного
 *   подтверждения; при ошибке записи выполняется откат затронутых ключей.
 */
import { parseArmBackup } from './arm-backup.engine';
import {
  mergeArmSyncState,
  type ArmSyncConflict,
  type ArmSyncEnvelope,
  type ArmSyncEntityKind,
  type ArmSyncMergeStats,
} from './arm-sync-merge.engine';
import { ARM_ANNOTATIONS_CAP, ARM_ANNOTATIONS_KEY, isArmAnnotation } from './arm-annotations.engine';
import { ARM_CHECKIN_CAP, ARM_CHECKIN_KEY } from './arm-weekly-checkin.engine';
import { ARM_PAIN_DECISION_CAP, ARM_PAIN_DECISION_KEY } from './arm-pain-feedback.engine';
import { ARM_FORCE_PROFILE_CAP, ARM_FORCE_PROFILE_KEY, cleanArmForceProfileRecord } from './arm-force-profile.engine';
import {
  ARM_VARIANTS_CAP,
  ARM_VARIANTS_LEGACY_KEY,
  ARM_VARIANTS_V2_KEY,
  normalizeArmStoredVariant,
  writeArmVariantStore,
  type ArmStoredVariant,
} from './arm-variants';

export const ARM_BACKUP_PLAN_KEY = 'he_arm_plan_saved';
/** Второй ключ плана: планировщик/конструктор читают его первым — пишем/снимаем синхронно. */
export const ARM_BACKUP_LAST_PLAN_KEY = 'he_arm_last_plan';
export const ARM_BACKUP_PLAN_BUILT_KEY = 'he_arm_plan_built_at';

/** Виды, которые не сливаются и не пишутся без явного согласия на health-данные. */
export const ARM_BACKUP_MERGE_HEALTH_KINDS: readonly ArmSyncEntityKind[] = Object.freeze([
  'annotation',
  'checkin',
  'pain_decision',
  'force_profile',
]);

/** Ключи, которые читаются из локального Storage для слияния (порядок фиксирован). */
export const ARM_BACKUP_MERGE_LOCAL_KEYS: readonly string[] = Object.freeze([
  ARM_BACKUP_PLAN_KEY,
  ARM_BACKUP_LAST_PLAN_KEY,
  ARM_BACKUP_PLAN_BUILT_KEY,
  ARM_VARIANTS_V2_KEY,
  ARM_VARIANTS_LEGACY_KEY,
  ARM_ANNOTATIONS_KEY,
  ARM_CHECKIN_KEY,
  ARM_PAIN_DECISION_KEY,
  ARM_FORCE_PROFILE_KEY,
]);

export const ARM_BACKUP_MERGE_KIND_LABELS_RU: Record<ArmSyncEntityKind, string> = {
  plan: 'план',
  variant: 'варианты',
  annotation: 'заметки',
  checkin: 'чек-ины',
  pain_decision: 'решения по боли',
  force_profile: 'профиль силы',
};

export const ARM_BACKUP_MERGE_KIND_LABELS_EN: Record<ArmSyncEntityKind, string> = {
  plan: 'plan',
  variant: 'variants',
  annotation: 'notes',
  checkin: 'check-ins',
  pain_decision: 'pain decisions',
  force_profile: 'force profile',
};

const STORAGE_CAP: Record<ArmSyncEntityKind, number> = {
  plan: 1,
  variant: ARM_VARIANTS_CAP,
  annotation: ARM_ANNOTATIONS_CAP,
  checkin: ARM_CHECKIN_CAP,
  pain_decision: ARM_PAIN_DECISION_CAP,
  force_profile: ARM_FORCE_PROFILE_CAP,
};

const HEALTH_KIND_SET = new Set<string>(ARM_BACKUP_MERGE_HEALTH_KINDS as readonly string[]);
const ALL_KINDS: readonly ArmSyncEntityKind[] = [
  'plan',
  'variant',
  'annotation',
  'checkin',
  'pain_decision',
  'force_profile',
];

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_TS_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/;
const PAIN_ACTIONS = new Set<string>(['reduce_volume', 'swap_exercise', 'decline']);

export interface ArmBackupEntityKindSummary {
  kind: ArmSyncEntityKind;
  localCount: number;
  remoteCount: number;
  mergedCount: number;
  conflicts: number;
  /** true — при apply=true этот вид записан (в dry-run — был бы записан). */
  changed: boolean;
}

export interface ArmBackupEntityMergeResult {
  ok: boolean;
  /** true — данные записаны в Storage; false — предпросмотр или ошибка. */
  applied: boolean;
  kinds: ArmBackupEntityKindSummary[];
  stats: ArmSyncMergeStats;
  conflicts: ArmSyncConflict[];
  warnings: string[];
  errors: string[];
  /** Ключи Storage, которые записаны (apply=true) или были бы записаны (dry-run). */
  keys: string[];
  /** true — health-виды не сливались, потому что не передано явное согласие. */
  healthSkipped: boolean;
}

export interface ArmBackupEntityMergeOptions {
  store?: Storage | null;
  /** Явное согласие на слияние health-видов (заметки/чек-ины/боль/профиль силы). */
  healthConsent?: boolean;
  /** Идентификатор устройства для детерминированного tie-break при равном времени. */
  localDeviceId?: string;
  /** false (по умолчанию) — предпросмотр без записи; true — применить к Storage. */
  apply?: boolean;
}

/* ── Утилиты ───────────────────────────────────────────────────────────────── */

function isValidDateParts(y: number, mo: number, d: number): boolean {
  if (!Number.isInteger(y) || y < 1 || y > 9999) return false;
  if (!Number.isInteger(mo) || mo < 1 || mo > 12) return false;
  if (!Number.isInteger(d) || d < 1) return false;
  const days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return d <= days;
}

function isDateOnly(raw: string): boolean {
  const m = DATE_ONLY_RE.exec(raw);
  if (!m) return false;
  return isValidDateParts(Number(m[1]), Number(m[2]), Number(m[3]));
}

/**
 * Нормализация времени сущности в ISO-8601 с зоной:
 * - `YYYY-MM-DD` → `YYYY-MM-DDT00:00:00Z` (детерминированно, без локальной зоны);
 * - полный ISO с `Z`/`±HH:MM` → как есть (строгая проверка календаря и диапазонов);
 * - иначе null (некорректное/пустое).
 */
export function normalizeArmEntityTimestamp(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  if (isDateOnly(s)) return `${s}T00:00:00Z`;
  if (s.length > 80) return null;
  const m = ISO_TS_RE.exec(s);
  if (!m) return null;
  const [y, mo, d, h, mi, sec] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])];
  if (!isValidDateParts(y, mo, d) || h > 23 || mi > 59 || sec > 59) return null;
  if (m[8] !== 'Z') {
    if (Number(m[10]) > 23 || Number(m[11]) > 59) return null;
  }
  return s;
}

function firstTimestamp(candidates: readonly unknown[], fallback?: string | null): string {
  for (const c of candidates) {
    const t = normalizeArmEntityTimestamp(c);
    if (t) return t;
  }
  const f = normalizeArmEntityTimestamp(fallback);
  return f || '';
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    const s = JSON.stringify(value);
    return s === undefined ? 'null' : s;
  }
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  const obj = value as Record<string, unknown>;
  return (
    '{' +
    Object.keys(obj)
      .sort()
      .map((k) => JSON.stringify(k) + ':' + stableJson(obj[k]))
      .join(',') +
    '}'
  );
}

function parseEntryJson(entries: Record<string, string>, key: string, warnings: string[]): unknown {
  const raw = entries[key];
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    warnings.push(`Ключ ${key} пропущен: некорректный JSON.`);
    return undefined;
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function trimId(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().slice(0, 200) : '';
}

function parseMs(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : -Infinity;
}

/** Разворачивает формат плана: «голый» ArmPlan или обёртка `{...meta, plan: ArmPlan}`. */
function unwrapPlanPayload(raw: unknown): { plan: Record<string, unknown>; meta: Record<string, unknown> } | null {
  if (!isPlainObject(raw)) return null;
  if (Array.isArray(raw.weeks)) return { plan: raw, meta: {} };
  if (isPlainObject(raw.plan) && Array.isArray(raw.plan.weeks)) {
    return { plan: raw.plan, meta: raw };
  }
  return null;
}

/* ── Извлечение сущностей из entries бэкапа/Storage ────────────────────────── */

/**
 * Чистая функция: раскладывает entries (ключи `he_arm_*`) в сущности sync-слоя.
 * `fallbackIso` (обычно `exportedAt` бэкапа) используется только когда у сущности
 * нет собственного валидного времени.
 */
export function extractArmSyncStateFromEntries(
  entries: Record<string, string> | null | undefined,
  opts: { fallbackIso?: string | null; warnings?: string[] } = {},
): Record<ArmSyncEntityKind, ArmSyncEnvelope[]> {
  const e: Record<string, string> = isPlainObject(entries) ? (entries as Record<string, string>) : {};
  const warnings = opts.warnings || [];
  const fallback = opts.fallbackIso ?? null;
  const state = {
    plan: [] as ArmSyncEnvelope[],
    variant: [] as ArmSyncEnvelope[],
    annotation: [] as ArmSyncEnvelope[],
    checkin: [] as ArmSyncEnvelope[],
    pain_decision: [] as ArmSyncEnvelope[],
    force_profile: [] as ArmSyncEnvelope[],
  };

  // План: he_arm_plan_saved, иначе he_arm_last_plan; поддерживается обёртка {plan: ArmPlan}.
  const savedPlanRaw = parseEntryJson(e, ARM_BACKUP_PLAN_KEY, warnings);
  const lastPlanRaw = savedPlanRaw === undefined ? parseEntryJson(e, ARM_BACKUP_LAST_PLAN_KEY, warnings) : undefined;
  const planSourceKey = savedPlanRaw !== undefined ? ARM_BACKUP_PLAN_KEY : ARM_BACKUP_LAST_PLAN_KEY;
  const planRaw = savedPlanRaw !== undefined ? savedPlanRaw : lastPlanRaw;
  if (planRaw !== undefined) {
    const unwrapped = unwrapPlanPayload(planRaw);
    if (unwrapped) {
      const { plan, meta } = unwrapped;
      const id = trimId(plan.planSnapshotId) || trimId(meta.planSnapshotId) || 'saved_plan';
      const ts = firstTimestamp(
        [
          e[ARM_BACKUP_PLAN_BUILT_KEY],
          meta.builtAt,
          meta.updatedAtIso,
          plan.builtAt,
          plan.savedAtIso,
          plan.updatedAtIso,
        ],
        fallback,
      );
      state.plan.push({ id, updatedAtIso: ts, payload: plan });
    } else if (planRaw !== null) {
      warnings.push(`Ключ ${planSourceKey} пропущен: ожидался объект плана с weeks[].`);
    }
  }

  // Варианты: объединяем legacy и v2 (v2 приоритетнее по id); только отсутствие обоих = пусто.
  const legacyRaw = parseEntryJson(e, ARM_VARIANTS_LEGACY_KEY, warnings);
  const v2Raw = parseEntryJson(e, ARM_VARIANTS_V2_KEY, warnings);
  const variantsRaw = v2Raw !== undefined || legacyRaw !== undefined;
  if (variantsRaw) {
    const byId = new Map<string, { variant: ArmStoredVariant; fromV2: boolean; item: unknown }>();
    const pushVariantList = (list: unknown, fromV2: boolean, key: string) => {
      if (list === undefined || list === null) return;
      if (!Array.isArray(list)) {
        warnings.push(`Ключ ${key} пропущен: ожидался массив.`);
        return;
      }
      for (const item of list) {
        const n = normalizeArmStoredVariant(item);
        if (!n) {
          warnings.push('Вариант плана без id пропущен.');
          continue;
        }
        const prev = byId.get(n.id);
        if (!prev || fromV2) byId.set(n.id, { variant: n, fromV2, item });
      }
    };
    pushVariantList(legacyRaw, false, ARM_VARIANTS_LEGACY_KEY);
    pushVariantList(v2Raw, true, ARM_VARIANTS_V2_KEY);
    for (const { variant: n, item } of byId.values()) {
      const ts = firstTimestamp([n.savedAtIso, n.dateIso, isPlainObject(item) ? item.updatedAtIso : null], fallback);
      state.variant.push({ id: n.id, updatedAtIso: ts, payload: n });
    }
  }

  // Заметки: he_arm_annotations_v1 (id + createdAt).
  const annRaw = parseEntryJson(e, ARM_ANNOTATIONS_KEY, warnings);
  if (annRaw !== undefined) {
    if (Array.isArray(annRaw)) {
      for (const item of annRaw) {
        if (!isArmAnnotation(item) || !isPlainObject(item)) {
          warnings.push('Заметка к упражнению пропущена: некорректная структура.');
          continue;
        }
        const id = trimId(item.id);
        if (!id) {
          warnings.push('Заметка к упражнению без id пропущена.');
          continue;
        }
        const ts = firstTimestamp([item.createdAt, item.updatedAtIso], fallback);
        state.annotation.push({ id, updatedAtIso: ts, payload: item });
      }
    } else if (annRaw !== null) {
      warnings.push(`Ключ ${ARM_ANNOTATIONS_KEY} пропущен: ожидался массив.`);
    }
  }

  // Чек-ины: he_arm_checkins_v1 (id, week, dateIso).
  const checkinsRaw = parseEntryJson(e, ARM_CHECKIN_KEY, warnings);
  if (checkinsRaw !== undefined) {
    if (Array.isArray(checkinsRaw)) {
      for (const item of checkinsRaw) {
        if (!isPlainObject(item)) {
          warnings.push('Чек-ин пропущен: ожидался объект.');
          continue;
        }
        const id = trimId(item.id);
        const dateIso = typeof item.dateIso === 'string' ? item.dateIso.trim() : '';
        const week = Number(item.week);
        if (!id || !isDateOnly(dateIso) || !Number.isInteger(week) || week < 1) {
          warnings.push('Чек-ин пропущен: нет id/week/dateIso.');
          continue;
        }
        const ts = firstTimestamp([dateIso, item.createdAt, item.updatedAtIso], fallback);
        state.checkin.push({ id, updatedAtIso: ts, payload: item });
      }
    } else if (checkinsRaw !== null) {
      warnings.push(`Ключ ${ARM_CHECKIN_KEY} пропущен: ожидался массив.`);
    }
  }

  // Решения по боли: he_arm_pain_decisions_v1 (id, week, dateIso, action).
  const painRaw = parseEntryJson(e, ARM_PAIN_DECISION_KEY, warnings);
  if (painRaw !== undefined) {
    if (Array.isArray(painRaw)) {
      for (const item of painRaw) {
        if (!isPlainObject(item)) {
          warnings.push('Решение по боли пропущено: ожидался объект.');
          continue;
        }
        const id = trimId(item.id);
        const dateIso = typeof item.dateIso === 'string' ? item.dateIso.trim() : '';
        const week = Number(item.week);
        const action = typeof item.action === 'string' ? item.action : '';
        if (!id || !isDateOnly(dateIso) || !Number.isInteger(week) || week < 1 || !PAIN_ACTIONS.has(action)) {
          warnings.push('Решение по боли пропущено: нет id/week/dateIso/action.');
          continue;
        }
        const ts = firstTimestamp([dateIso, item.updatedAtIso], fallback);
        state.pain_decision.push({ id, updatedAtIso: ts, payload: item });
      }
    } else if (painRaw !== null) {
      warnings.push(`Ключ ${ARM_PAIN_DECISION_KEY} пропущен: ожидался массив.`);
    }
  }

  // Профиль силы: he_arm_force_profile_v1 (валидируется cleanArmForceProfileRecord).
  const forceRaw = parseEntryJson(e, ARM_FORCE_PROFILE_KEY, warnings);
  if (forceRaw !== undefined) {
    if (Array.isArray(forceRaw)) {
      for (const item of forceRaw) {
        const clean = cleanArmForceProfileRecord(item);
        if (!clean) {
          warnings.push('Запись профиля силы пропущена: невалидные поля.');
          continue;
        }
        const ts = firstTimestamp([clean.dateIso, isPlainObject(item) ? item.updatedAtIso : null], fallback);
        state.force_profile.push({ id: clean.id, updatedAtIso: ts, payload: clean });
      }
    } else if (forceRaw !== null) {
      warnings.push(`Ключ ${ARM_FORCE_PROFILE_KEY} пропущен: ожидался массив.`);
    }
  }

  return state;
}

/* ── Сериализация и запись ─────────────────────────────────────────────────── */

function payloadSignature(envs: readonly ArmSyncEnvelope[]): string {
  return stableJson(
    envs
      .map((x) => [x.id, x.payload] as const)
      .slice()
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
  );
}

/** Детерминированный порядок «свежее → старее» (updatedAtIso, затем меньший id). */
function compareNewestFirst(a: ArmSyncEnvelope, b: ArmSyncEnvelope): number {
  const ta = parseMs(a.updatedAtIso);
  const tb = parseMs(b.updatedAtIso);
  if (ta !== tb) return tb - ta;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Чек-ины и решения по боли приложение хранит как upsert по неделе: после entity-merge
 * по id две записи одной недели с разных устройств дали бы дубль в тренде — схлопываем
 * по номеру недели, оставляя самую свежую (tie-break по id детерминированный).
 */
function dedupeByWeek(
  envs: readonly ArmSyncEnvelope[],
  kind: ArmSyncEntityKind,
  warnings: string[],
): ArmSyncEnvelope[] {
  if (kind !== 'checkin' && kind !== 'pain_decision') return envs.slice();
  const byWeek = new Map<number, ArmSyncEnvelope>();
  const withoutWeek: ArmSyncEnvelope[] = [];
  let removed = 0;
  for (const env of envs) {
    const week = isPlainObject(env.payload) ? Number(env.payload.week) : NaN;
    if (!Number.isInteger(week) || week < 1) {
      withoutWeek.push(env);
      continue;
    }
    const prev = byWeek.get(week);
    if (!prev) {
      byWeek.set(week, env);
      continue;
    }
    removed++;
    byWeek.set(week, compareNewestFirst(env, prev) < 0 ? env : prev);
  }
  if (removed > 0) {
    warnings.push(
      `Вид «${ARM_BACKUP_MERGE_KIND_LABELS_RU[kind]}»: дублей одной недели после слияния — оставлен самый свежий (убрано ${removed}).`,
    );
  }
  return [...byWeek.values(), ...withoutWeek];
}

/** Отбор не более cap записей: остаются самые свежие (по updatedAtIso, затем id). */
function capNewest(envs: readonly ArmSyncEnvelope[], cap: number): ArmSyncEnvelope[] {
  if (envs.length <= cap) return envs.slice();
  return envs.slice().sort(compareNewestFirst).slice(0, cap);
}

/** Порядок хранения для вида: старые→новые (хвост-кап) или новые→старые (голова-кап). */
function orderForStorage(kind: ArmSyncEntityKind, envs: readonly ArmSyncEnvelope[]): ArmSyncEnvelope[] {
  const asc = (a: ArmSyncEnvelope, b: ArmSyncEnvelope) => {
    const ta = parseMs(a.updatedAtIso);
    const tb = parseMs(b.updatedAtIso);
    if (ta !== tb) return ta - tb;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  };
  const out = envs.slice().sort(asc);
  if (kind === 'variant' || kind === 'annotation' || kind === 'plan') return out; // старые первыми
  return out.reverse(); // checkin / pain_decision / force_profile — новейшие первыми
}

function readLocalEntries(store: Storage): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of ARM_BACKUP_MERGE_LOCAL_KEYS) {
    try {
      const v = store.getItem(k);
      if (typeof v === 'string') out[k] = v;
    } catch {
      /* нечитаемый ключ — считаем отсутствующим (ошибку покажет запись/чтение UI) */
    }
  }
  return out;
}

function emptyStats(): ArmSyncMergeStats {
  return {
    localOnly: 0,
    remoteOnly: 0,
    identical: 0,
    localWins: 0,
    remoteWins: 0,
    tombstones: 0,
    tiesBroken: 0,
  };
}

function failResult(errors: string[], warnings: string[] = []): ArmBackupEntityMergeResult {
  return {
    ok: false,
    applied: false,
    kinds: [],
    stats: emptyStats(),
    conflicts: [],
    warnings,
    errors,
    keys: [],
    healthSkipped: false,
  };
}

/**
 * Слияние ARM-бэкапа (JSON строки `arm-backup`) с текущим Storage по сущностям.
 * По умолчанию — предпросмотр (`apply` не задан/false): Storage не меняется.
 */
export function mergeArmBackupEntities(
  raw: string,
  opts: ArmBackupEntityMergeOptions = {},
): ArmBackupEntityMergeResult {
  const parsed = parseArmBackup(raw);
  if (!parsed.ok || !parsed.backup) {
    return failResult(parsed.summary.errors.slice(), parsed.summary.warnings.slice());
  }
  let store: Storage | null = null;
  try {
    store = opts.store ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  } catch {
    store = null;
  }
  if (!store) return failResult(['Storage недоступен — слияние невозможно.']);

  const warnings: string[] = parsed.summary.warnings.slice();
  const errors: string[] = [];
  const consent = opts.healthConsent === true;
  const healthSkipped = !consent;

  const localEntries = readLocalEntries(store);
  const localState = extractArmSyncStateFromEntries(localEntries, { warnings });
  const remoteState = extractArmSyncStateFromEntries(parsed.backup.entries, {
    fallbackIso: parsed.backup.exportedAt ?? null,
    warnings,
  });

  // Гейт health-видов: без явного согласия удалённые health-сущности не участвуют в слиянии
  // (для checkin/pain_decision/force_profile это дополнительно делает mergeArmSyncState;
  // заметки он не гейтит, поэтому для них remote-список очищаем здесь).
  const remoteForMerge = { ...remoteState };
  if (!consent) {
    for (const kind of ALL_KINDS) {
      if (HEALTH_KIND_SET.has(kind)) remoteForMerge[kind] = [];
    }
  }

  const merged = mergeArmSyncState(localState, remoteForMerge, {
    localDeviceId: opts.localDeviceId,
    healthConsent: consent,
  });
  for (const w of merged.warnings) warnings.push(w);

  const kinds: ArmBackupEntityKindSummary[] = [];
  const writes: Array<{ key: string; value: string }> = [];
  const variantPayloads: ArmStoredVariant[] = [];
  let variantChanged = false;

  for (const kind of ALL_KINDS) {
    const localEnvs = localState[kind] || [];
    const remoteEnvs = remoteState[kind] || [];
    const mergedEnvs = merged.state[kind] || [];
    const deduped = dedupeByWeek(mergedEnvs, kind, warnings);
    const cap = STORAGE_CAP[kind];
    const kept = capNewest(deduped, cap);
    if (kept.length < deduped.length) {
      warnings.push(
        `Вид «${ARM_BACKUP_MERGE_KIND_LABELS_RU[kind]}»: лимит хранения ${cap} — при слиянии отброшено старых записей: ${
          deduped.length - kept.length
        }.`,
      );
    }

    const localBuiltAt = String(localEntries[ARM_BACKUP_PLAN_BUILT_KEY] ?? '').trim();
    const keptPlanDate = kind === 'plan' && kept[0] ? kept[0].updatedAtIso.slice(0, 10) : '';
    // Для плана дата сборки лежит в отдельном ключе: даже при том же payload более новая
    // дата сборки — это изменение (иначе якорь недель останется старым).
    const planDateChanged =
      kind === 'plan' &&
      !!kept[0] &&
      /^\d{4}-\d{2}-\d{2}$/.test(keptPlanDate) &&
      keptPlanDate !== localBuiltAt &&
      (localEnvs.length === 0 || keptPlanDate > localBuiltAt || !/^\d{4}-\d{2}-\d{2}$/.test(localBuiltAt));
    const changed = payloadSignature(kept) !== payloadSignature(localEnvs) || planDateChanged;
    const conflicts = merged.conflicts.filter((c) => c.kind === kind).length;

    if (changed) {
      if (kind === 'plan') {
        const env = kept[0];
        if (env && isPlainObject(env.payload)) {
          const json = JSON.stringify(env.payload);
          // Оба ключа плана: планировщик/конструктор читают he_arm_last_plan первым.
          writes.push({ key: ARM_BACKUP_PLAN_KEY, value: json });
          writes.push({ key: ARM_BACKUP_LAST_PLAN_KEY, value: json });
          if (env.updatedAtIso) {
            const builtDate = env.updatedAtIso.slice(0, 10);
            if (isDateOnly(builtDate)) {
              writes.push({ key: ARM_BACKUP_PLAN_BUILT_KEY, value: builtDate });
            }
          }
        }
      } else if (kind === 'variant') {
        variantChanged = true;
        for (const env of orderForStorage('variant', kept)) {
          if (isPlainObject(env.payload)) variantPayloads.push(env.payload as unknown as ArmStoredVariant);
        }
      } else {
        const key =
          kind === 'annotation'
            ? ARM_ANNOTATIONS_KEY
            : kind === 'checkin'
              ? ARM_CHECKIN_KEY
              : kind === 'pain_decision'
                ? ARM_PAIN_DECISION_KEY
                : ARM_FORCE_PROFILE_KEY;
        writes.push({
          key,
          value: JSON.stringify(orderForStorage(kind, kept).map((x) => x.payload)),
        });
      }
    }

    kinds.push({
      kind,
      localCount: localEnvs.length,
      remoteCount: remoteEnvs.length,
      mergedCount: kept.length,
      conflicts,
      changed,
    });
  }

  if (healthSkipped) {
    warnings.push(
      'Health-виды (заметки, чек-ины, решения по боли, профиль силы) не сливались: нужно явное согласие ARM на health-данные.',
    );
  }
  const keys = writes.map((w) => w.key);
  if (variantChanged) keys.push(ARM_VARIANTS_V2_KEY, ARM_VARIANTS_LEGACY_KEY);
  const totalEntities = kinds.reduce((n, k) => n + k.mergedCount, 0);
  const remoteTotal = ALL_KINDS.reduce((n, k) => n + (remoteState[k]?.length || 0), 0);
  if (totalEntities === 0 && remoteTotal === 0) {
    warnings.push('В бэкапе нет ARM-сущностей для слияния (план/варианты/заметки/чек-ины/боль/профиль силы).');
  }

  const base: ArmBackupEntityMergeResult = {
    ok: errors.length === 0,
    applied: false,
    kinds,
    stats: merged.stats,
    conflicts: merged.conflicts.slice(),
    warnings,
    errors,
    keys,
    healthSkipped,
  };
  if (opts.apply !== true) return base;

  // Применение с откатом: снимаем снимок только затрагиваемых ключей.
  const touched = Array.from(
    new Set([...keys, ...(variantChanged ? [ARM_VARIANTS_V2_KEY, ARM_VARIANTS_LEGACY_KEY] : [])]),
  );
  const snapshot = new Map<string, { ok: boolean; value: string | null }>();
  for (const k of touched) {
    try {
      snapshot.set(k, { ok: true, value: store.getItem(k) });
    } catch {
      snapshot.set(k, { ok: false, value: null });
    }
  }
  try {
    for (const w of writes) store.setItem(w.key, w.value);
    if (variantChanged) {
      const okVariants = writeArmVariantStore(variantPayloads, store);
      if (!okVariants) throw new Error('writeArmVariantStore вернул false');
    }
  } catch (e: unknown) {
    // Откат затронутых ключей к состоянию до слияния; честно сообщаем, если откат неполный.
    const failedRollback: string[] = [];
    for (const [k, snap] of snapshot) {
      if (!snap.ok) {
        failedRollback.push(k);
        continue;
      }
      try {
        if (snap.value == null) store.removeItem(k);
        else store.setItem(k, snap.value);
      } catch {
        failedRollback.push(k);
      }
    }
    const msg = e instanceof Error ? e.message : String(e);
    errors.push(
      failedRollback.length === 0
        ? `Ошибка записи при слиянии: ${msg}. Изменения откачены.`
        : `Ошибка записи при слиянии: ${msg}. Откат выполнен неполностью (ключи: ${failedRollback.join(', ')}).`,
    );
    return { ...base, ok: false, applied: false, errors, keys: [] };
  }

  return { ...base, ok: true, applied: true };
}

/**
 * Человекочитаемая сводка слияния (RU/EN, без сырых enum-значений).
 * Для UI-тоста/панели: сколько видов изменено, конфликтов, предупреждений.
 */
export function summarizeArmBackupEntityMerge(result: ArmBackupEntityMergeResult, locale: 'ru' | 'en' = 'ru'): string {
  const en = locale === 'en';
  if (!result.ok) {
    if (en) {
      return result.errors.length
        ? `Merge failed: ${result.errors.length} error(s); technical details are shown in the Russian locale.`
        : 'Merge failed: unknown error.';
    }
    const errs = result.errors.length ? result.errors.join('; ') : 'неизвестная ошибка';
    return `Слияние не выполнено: ${errs}`;
  }
  const labels = en ? ARM_BACKUP_MERGE_KIND_LABELS_EN : ARM_BACKUP_MERGE_KIND_LABELS_RU;
  const changed = result.kinds.filter((k) => k.changed);
  const changedText = changed.length
    ? changed.map((k) => `${labels[k.kind]} → ${k.mergedCount}`).join(', ')
    : en
      ? 'no changes'
      : 'изменений нет';
  const totalMerged = result.kinds.reduce((n, k) => n + k.mergedCount, 0);
  if (en) {
    const mode = result.applied ? 'applied' : 'preview only (nothing written)';
    const warn = result.warnings.length ? `, warnings ${result.warnings.length}` : '';
    return `Entity merge: entities ${totalMerged}, conflicts ${result.conflicts.length}; changed: ${changedText}; ${mode}${warn}.`;
  }
  const mode = result.applied ? 'применено' : 'предпросмотр (Storage не изменён)';
  const warn = result.warnings.length ? `, предупреждений ${result.warnings.length}` : '';
  return `Слияние по сущностям: записей ${totalMerged}, конфликтов ${result.conflicts.length}; изменено: ${changedText}; ${mode}${warn}.`;
}
