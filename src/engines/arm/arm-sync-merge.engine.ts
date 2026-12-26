/**
 * arm-sync-merge.engine.ts — P2-1: чистое детерминированное entity-level слияние ARM-данных.
 *
 * Назначение: локально исполняемое ядро для облачного/мультиустройственного merge
 * ARM-записей (планы, варианты, заметки, чек-ины, решения по боли, профиль силы).
 * Серверный аккаунт/облако/RLS — внешний блокер; здесь только pure-логика без сети,
 * Storage, системных часов и случайности: все входы — данные + явные timestamps.
 *
 * Правила:
 * - merge по `id` сущности (не «победитель по всему ключу»), результат отсортирован по id;
 * - LWW по ISO `updatedAtIso` (формат валидируется; некорректный timestamp не выигрывает
 *   у валидного и даёт warning);
 * - tombstone (`deletedAtIso` или `deleted: true`) удаляет живую сущность, если он новее;
 *   старый tombstone не воскрешает/не удаляет более новую живую запись; tombstone остаётся
 *   в `merged` (payload очищается) как могила, чтобы удаление доехало до других устройств;
 * - равное время → детерминированный tie-break: deviceId (лексикографически), затем
 *   стабильный serialized payload (tombstone при полном равенстве приоритетнее живой записи);
 *   результат одинаков на любом устройстве;
 * - дубли id внутри стороны детерминированно схлопываются, записи без id отбрасываются
 *   с warning; payload очищается от `__proto__/constructor/prototype` и приводится к
 *   JSON-безопасному виду; число сущностей на вид ограничено cap;
 * - health-виды (`checkin`, `pain_decision`, `force_profile`) не сливаются без явного
 *   `healthConsent === true`: возвращаются только локальные записи + warning (по аналогии
 *   с ARM consent-гейтом хранилищ).
 *
 * Никаких медицинских назначений/доз и никаких обращений к часам/случайности.
 */

export type ArmSyncEntityKind = 'plan' | 'variant' | 'annotation' | 'checkin' | 'pain_decision' | 'force_profile';
export type ArmSyncConflictKind = ArmSyncEntityKind | 'unknown';
export type ArmSyncResolution = 'local' | 'remote' | 'removed' | 'both_kept';

export const ARM_SYNC_ENTITY_KINDS: readonly ArmSyncEntityKind[] = [
  'plan',
  'variant',
  'annotation',
  'checkin',
  'pain_decision',
  'force_profile',
];

/** Health-виды: без явного согласия на устройстве не объединяются. */
export const ARM_SYNC_HEALTH_KINDS: readonly ArmSyncEntityKind[] = ['checkin', 'pain_decision', 'force_profile'];

export const ARM_SYNC_MAX_ENTITIES_PER_KIND = 1000;

export const ARM_SYNC_KIND_LABELS: Record<ArmSyncEntityKind, string> = {
  plan: 'план',
  variant: 'вариант',
  annotation: 'заметка',
  checkin: 'чек-ин',
  pain_decision: 'решение по боли',
  force_profile: 'профиль силы',
};

export interface ArmSyncEnvelope<T = unknown> {
  id: string;
  updatedAtIso: string;
  deletedAtIso?: string;
  deleted?: boolean;
  deviceId?: string;
  payload: T;
}

export interface ArmSyncMergeInput<T = unknown> {
  local: readonly ArmSyncEnvelope<T>[] | null | undefined;
  remote: readonly ArmSyncEnvelope<T>[] | null | undefined;
  kind?: ArmSyncEntityKind;
  localDeviceId?: string;
  /** Явное согласие на слияние health-видов (checkin/pain_decision/force_profile). */
  healthConsent?: boolean;
  /** Технический потолок сущностей на вид (по умолчанию ARM_SYNC_MAX_ENTITIES_PER_KIND). */
  maxPerKind?: number;
}

export interface ArmSyncConflict {
  id: string;
  kind: ArmSyncConflictKind;
  localUpdatedAtIso: string;
  remoteUpdatedAtIso: string;
  resolution: ArmSyncResolution;
  reason: string;
}

export interface ArmSyncMergeStats {
  localOnly: number;
  remoteOnly: number;
  identical: number;
  localWins: number;
  remoteWins: number;
  tombstones: number;
  tiesBroken: number;
}

export interface ArmSyncMergeResult<T = unknown> {
  merged: ArmSyncEnvelope<T>[];
  conflicts: ArmSyncConflict[];
  stats: ArmSyncMergeStats;
  warnings: string[];
}

export type ArmSyncStateLike = Partial<Record<ArmSyncEntityKind, readonly ArmSyncEnvelope[] | null | undefined>>;

export interface ArmSyncStateMergeOptions {
  localDeviceId?: string;
  healthConsent?: boolean;
  maxPerKind?: number;
}

export interface ArmSyncStateMergeResult {
  state: Record<ArmSyncEntityKind, ArmSyncEnvelope[]>;
  byKind: Record<ArmSyncEntityKind, ArmSyncMergeResult>;
  conflicts: ArmSyncConflict[];
  stats: ArmSyncMergeStats;
  warnings: string[];
}

/* ── Внутренние константы/типы ─────────────────────────────────────────────── */

const DANGEROUS_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);
const HEALTH_KIND_SET = new Set<string>(ARM_SYNC_HEALTH_KINDS as readonly string[]);
const KIND_SET = new Set<string>(ARM_SYNC_ENTITY_KINDS as readonly string[]);
const MAX_ID_LENGTH = 200;
const MAX_TIMESTAMP_LENGTH = 80;
const MAX_DEVICE_ID_LENGTH = 120;
const MAX_PAYLOAD_DEPTH = 32;
const MAX_CAP = 100_000;

type Side = 'local' | 'remote';

interface NormalizedEnvelope {
  id: string;
  updatedAtIso: string;
  /** Эпоха мс для LWW (для tombstone — максимум из валидных updatedAtIso/deletedAtIso); null — нет валидного времени. */
  tsMs: number | null;
  deletedAtIso?: string;
  deleted: boolean;
  deviceId?: string;
  /** deviceId или localDeviceId-фолбэк (только для локальной стороны) — для tie-break. */
  effDeviceId: string;
  payload: unknown;
  output: ArmSyncEnvelope;
  /** Ключ tie-break: признак могилы + стабильный serialized payload. */
  contentKey: string;
  /** Каноническая подпись выходной записи (для определения identical). */
  signature: string;
}

type RankBy = 'time' | 'invalid' | 'device' | 'payload' | 'raw';

interface RankDecision {
  /** > 0 — побеждает a, < 0 — побеждает b. */
  cmp: number;
  by: RankBy;
}

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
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

function addStats(target: ArmSyncMergeStats, src: ArmSyncMergeStats): void {
  target.localOnly += src.localOnly;
  target.remoteOnly += src.remoteOnly;
  target.identical += src.identical;
  target.localWins += src.localWins;
  target.remoteWins += src.remoteWins;
  target.tombstones += src.tombstones;
  target.tiesBroken += src.tiesBroken;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) return 'null';
    const s = JSON.stringify(value);
    return s === undefined ? 'null' : s;
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => stableStringify(item)).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort(cmpStr);
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(obj[k])).join(',') + '}';
}

/* ── ISO timestamp: строгая валидация и перевод в эпоху без системных часов ── */

const ISO_TS_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}

/** Дни от 1970-01-01 (алгоритм days_from_civil, чистая арифметика). */
function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/**
 * Строгий разбор ISO-8601 timestamp с обязательными датой, временем и зоной (Z/±HH:MM).
 * Возвращает эпоху в мс или null. Не обращается к системным часам/локальной зоне.
 */
function parseIsoTimestampMs(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s || s.length > MAX_TIMESTAMP_LENGTH) return null;
  const m = ISO_TS_RE.exec(s);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;
  const fracRaw = m[7] ?? '';
  const fractionMs = fracRaw ? Number(fracRaw.padEnd(3, '0').slice(0, 3)) : 0;
  let offsetMinutes = 0;
  if (m[8] !== 'Z') {
    const offHour = Number(m[10]);
    const offMin = Number(m[11]);
    if (offHour > 23 || offMin > 59) return null;
    const sign = m[9] === '+' ? 1 : -1;
    offsetMinutes = sign * (offHour * 60 + offMin);
  }
  const days = daysFromCivil(year, month, day);
  return days * 86_400_000 + hour * 3_600_000 + minute * 60_000 + second * 1000 + fractionMs - offsetMinutes * 60_000;
}

/* ── Очистка payload (proto-scrub, JSON-безопасность) ──────────────────────── */

function sanitizePayloadValue(
  value: unknown,
  warnings: string[],
  path: string,
  seen: Set<object>,
  depth: number,
): unknown {
  if (value === null) return null;
  const t = typeof value;
  if (t === 'string' || t === 'boolean') return value;
  if (t === 'number') return Number.isFinite(value as number) ? value : null;
  if (t === 'bigint') return String(value);
  if (t === 'undefined' || t === 'function' || t === 'symbol') return undefined;
  if (depth >= MAX_PAYLOAD_DEPTH) {
    warnings.push(`payload ${path}: глубина > ${MAX_PAYLOAD_DEPTH} — значение заменено на null.`);
    return null;
  }
  const obj = value as object;
  if (seen.has(obj)) {
    warnings.push(`payload ${path}: циклическая ссылка — значение заменено на null.`);
    return null;
  }
  seen.add(obj);
  let out: unknown;
  if (Array.isArray(value)) {
    out = value.map((item, idx) => {
      const cleaned = sanitizePayloadValue(item, warnings, `${path}[${idx}]`, seen, depth + 1);
      return cleaned === undefined ? null : cleaned;
    });
  } else {
    const src = value as Record<string, unknown>;
    const dst: Record<string, unknown> = {};
    for (const key of Object.keys(src)) {
      if (DANGEROUS_KEYS.has(key)) {
        warnings.push(`payload ${path}: удалён небезопасный ключ «${key}».`);
        continue;
      }
      const cleaned = sanitizePayloadValue(src[key], warnings, `${path}.${key}`, seen, depth + 1);
      if (cleaned === undefined) continue;
      dst[key] = cleaned;
    }
    out = dst;
  }
  seen.delete(obj);
  return out;
}

/* ── Нормализация входных записей ──────────────────────────────────────────── */

function normalizeEnvelope(
  raw: unknown,
  side: Side,
  index: number,
  fallbackDeviceId: string,
  warnings: string[],
): NormalizedEnvelope | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    warnings.push(`Запись ${side}[${index}] отброшена: ожидался объект.`);
    return null;
  }
  const r = raw as Record<string, unknown>;
  const rawId = typeof r.id === 'string' ? r.id.trim() : '';
  if (!rawId) {
    warnings.push(`Запись ${side}[${index}] отброшена: отсутствует id.`);
    return null;
  }
  if (DANGEROUS_KEYS.has(rawId)) {
    warnings.push(`Запись ${side}[${index}] отброшена: небезопасный id «${rawId}».`);
    return null;
  }
  if (rawId.length > MAX_ID_LENGTH) {
    warnings.push(`Запись ${side}[${index}] отброшена: id длиннее ${MAX_ID_LENGTH} символов.`);
    return null;
  }
  const id = rawId;

  const updatedAtIso = typeof r.updatedAtIso === 'string' ? r.updatedAtIso.trim().slice(0, MAX_TIMESTAMP_LENGTH) : '';
  const updatedMs = parseIsoTimestampMs(updatedAtIso);
  if (updatedMs === null) {
    warnings.push(
      `Запись ${side} «${id}»: некорректный updatedAtIso — по времени она не может выиграть у валидной записи.`,
    );
  }

  const deletedAtRaw = typeof r.deletedAtIso === 'string' ? r.deletedAtIso.trim().slice(0, MAX_TIMESTAMP_LENGTH) : '';
  const deletedAtMs = deletedAtRaw ? parseIsoTimestampMs(deletedAtRaw) : null;
  if (deletedAtRaw && deletedAtMs === null) {
    warnings.push(`Запись ${side} «${id}»: некорректный deletedAtIso — поле проигнорировано.`);
  }
  const deleted = r.deleted === true || deletedAtRaw !== '';

  let tsMs: number | null = updatedMs;
  let deletedAtIso: string | undefined;
  if (deleted) {
    if (deletedAtMs !== null) {
      tsMs = tsMs === null ? deletedAtMs : Math.max(tsMs, deletedAtMs);
    }
    const canonicalDeletedAt = deletedAtMs !== null ? deletedAtRaw : updatedAtIso || undefined;
    if (canonicalDeletedAt) deletedAtIso = canonicalDeletedAt;
  }

  const rawDevice = typeof r.deviceId === 'string' ? r.deviceId.trim().slice(0, MAX_DEVICE_ID_LENGTH) : '';
  const deviceId = rawDevice || undefined;

  let payload: unknown;
  if (deleted) {
    // Могила не хранит данные удалённой сущности (в т.ч. health-поля).
    payload = null;
  } else {
    payload = sanitizePayloadValue(r.payload, warnings, `${side}:${id}`, new Set<object>(), 0);
    if (payload === undefined) payload = null;
  }

  const output: ArmSyncEnvelope = {
    id,
    updatedAtIso,
    ...(deleted ? { deleted: true } : {}),
    ...(deleted && deletedAtIso ? { deletedAtIso } : {}),
    ...(deviceId ? { deviceId } : {}),
    payload,
  };

  return {
    id,
    updatedAtIso,
    tsMs,
    deletedAtIso,
    deleted,
    deviceId,
    effDeviceId: deviceId ?? fallbackDeviceId,
    payload,
    output,
    contentKey: (deleted ? '1|' : '0|') + stableStringify(payload),
    signature: stableStringify(output),
  };
}

/** Детерминированное сравнение двух записей: > 0 — побеждает a. */
function compareEnvelopes(a: NormalizedEnvelope, b: NormalizedEnvelope): RankDecision {
  const aValid = a.tsMs !== null;
  const bValid = b.tsMs !== null;
  if (aValid !== bValid) return { cmp: aValid ? 1 : -1, by: 'invalid' };
  if (aValid && bValid && a.tsMs !== b.tsMs) {
    return { cmp: (a.tsMs as number) > (b.tsMs as number) ? 1 : -1, by: 'time' };
  }
  const devCmp = cmpStr(a.effDeviceId, b.effDeviceId);
  if (devCmp !== 0) return { cmp: devCmp, by: 'device' };
  const contentCmp = cmpStr(a.contentKey, b.contentKey);
  if (contentCmp !== 0) return { cmp: contentCmp, by: 'payload' };
  const tsRawCmp = cmpStr(a.updatedAtIso, b.updatedAtIso);
  if (tsRawCmp !== 0) return { cmp: tsRawCmp, by: 'raw' };
  const delCmp = cmpStr(a.deletedAtIso ?? '', b.deletedAtIso ?? '');
  if (delCmp !== 0) return { cmp: delCmp, by: 'raw' };
  return { cmp: 0, by: 'time' };
}

function normalizeSide(
  rawList: unknown,
  side: Side,
  fallbackDeviceId: string,
  warnings: string[],
): Map<string, NormalizedEnvelope> {
  const map = new Map<string, NormalizedEnvelope>();
  if (rawList == null) return map;
  if (!Array.isArray(rawList)) {
    warnings.push(`Список ${side} не является массивом — проигнорирован.`);
    return map;
  }
  for (let i = 0; i < rawList.length; i++) {
    const n = normalizeEnvelope(rawList[i], side, i, fallbackDeviceId, warnings);
    if (!n) continue;
    const prev = map.get(n.id);
    if (!prev) {
      map.set(n.id, n);
      continue;
    }
    const winner = compareEnvelopes(prev, n).cmp >= 0 ? prev : n;
    map.set(n.id, winner);
    warnings.push(`Дубль id «${n.id}» в списке ${side}: оставлена детерминированно выбранная запись.`);
  }
  return map;
}

function normalizeCap(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return ARM_SYNC_MAX_ENTITIES_PER_KIND;
  const n = Math.floor(value);
  if (n < 1) return 1;
  return Math.min(n, MAX_CAP);
}

/** Отбор не более cap записей: остаются самые свежие; при равном времени — меньший id. */
function applyCap(
  entries: readonly NormalizedEnvelope[],
  cap: number,
  warnings: string[] | null,
): NormalizedEnvelope[] {
  if (entries.length <= cap) return entries.slice();
  const ranked = entries.slice().sort((a, b) => {
    const aValid = a.tsMs !== null;
    const bValid = b.tsMs !== null;
    if (aValid !== bValid) return aValid ? -1 : 1;
    if (aValid && bValid && a.tsMs !== b.tsMs) return (b.tsMs as number) - (a.tsMs as number);
    return cmpStr(a.id, b.id);
  });
  const keep = new Set<string>(ranked.slice(0, cap).map((x) => x.id));
  const kept = entries.filter((x) => keep.has(x.id));
  const dropped = entries.length - kept.length;
  if (warnings && dropped > 0) {
    warnings.push(`Превышен лимит ${cap} сущностей на вид — отброшено старейших: ${dropped}.`);
  }
  return kept;
}

function describeDecision(
  dec: RankDecision,
  winner: NormalizedEnvelope,
  loser: NormalizedEnvelope,
  winnerIsLocal: boolean,
): string {
  const sideLabel = winnerIsLocal ? 'локальная' : 'удалённая';
  let base: string;
  if (dec.by === 'time') base = `более новая версия по updatedAtIso (${sideLabel})`;
  else if (dec.by === 'invalid') base = `у проигравшей стороны некорректный updatedAtIso (${sideLabel})`;
  else if (dec.by === 'device') base = `равное время: tie-break по deviceId (${sideLabel})`;
  else if (dec.by === 'payload') base = `равное время: tie-break по payload (${sideLabel})`;
  else base = `равное время: tie-break по строке timestamp (${sideLabel})`;
  if (winner.deleted && !loser.deleted) return `надгробие удалило живую версию: ${base}`;
  if (!winner.deleted && loser.deleted) return `старое надгробие не удалило более новую запись: ${base}`;
  return base;
}

/* ── Публичное API ─────────────────────────────────────────────────────────── */

/**
 * Слияние одного вида ARM-сущностей.
 * Чистая функция: не мутирует входы, не обращается к Storage/сети/часам.
 */
export function mergeArmSync<T = unknown>(input: ArmSyncMergeInput<T>): ArmSyncMergeResult<T> {
  const warnings: string[] = [];
  const localDeviceId =
    typeof input.localDeviceId === 'string' ? input.localDeviceId.trim().slice(0, MAX_DEVICE_ID_LENGTH) : '';
  const cap = normalizeCap(input.maxPerKind);
  const kind = input.kind;
  const kindIsKnown = typeof kind === 'string' && KIND_SET.has(kind);
  const conflictKind: ArmSyncConflictKind = kindIsKnown ? (kind as ArmSyncEntityKind) : 'unknown';

  // Consent-гейт health-видов: без явного согласия remote не трогаем, возвращаем локальное.
  if (kindIsKnown && HEALTH_KIND_SET.has(kind as string) && input.healthConsent !== true) {
    const label = ARM_SYNC_KIND_LABELS[kind as ArmSyncEntityKind];
    warnings.push(
      `Health-вид «${label}» не объединён: нет ARM-согласия на health-данные; возвращены только локальные записи.`,
    );
    const localMap = normalizeSide(input.local, 'local', localDeviceId, warnings);
    const kept = applyCap([...localMap.values()], cap, warnings);
    const merged = kept
      .slice()
      .sort((a, b) => cmpStr(a.id, b.id))
      .map((n) => n.output as ArmSyncEnvelope<T>);
    const stats = emptyStats();
    stats.localOnly = merged.length;
    stats.tombstones = merged.filter((e) => e.deleted === true).length;
    return { merged, conflicts: [], stats, warnings };
  }

  const localMap = normalizeSide(input.local, 'local', localDeviceId, warnings);
  const remoteMap = normalizeSide(input.remote, 'remote', '', warnings);
  const allIds = Array.from(new Set([...localMap.keys(), ...remoteMap.keys()])).sort(cmpStr);

  const mergedById = new Map<string, NormalizedEnvelope>();
  const conflicts: ArmSyncConflict[] = [];
  const stats = emptyStats();

  for (const id of allIds) {
    const local = localMap.get(id);
    const remote = remoteMap.get(id);
    if (local && !remote) {
      mergedById.set(id, local);
      stats.localOnly++;
      continue;
    }
    if (!local && remote) {
      mergedById.set(id, remote);
      stats.remoteOnly++;
      continue;
    }
    if (!local || !remote) continue;

    if (local.signature === remote.signature) {
      mergedById.set(id, local);
      stats.identical++;
      continue;
    }

    const dec = compareEnvelopes(local, remote);
    if (dec.cmp === 0) {
      mergedById.set(id, local);
      stats.identical++;
      continue;
    }
    const localWins = dec.cmp > 0;
    const winner = localWins ? local : remote;
    const loser = localWins ? remote : local;
    const timeDecided = dec.by === 'time' || dec.by === 'invalid';
    if (!timeDecided) stats.tiesBroken++;
    if (localWins) stats.localWins++;
    else stats.remoteWins++;
    mergedById.set(id, winner);
    const resolution: ArmSyncResolution = winner.deleted && !loser.deleted ? 'removed' : localWins ? 'local' : 'remote';
    conflicts.push({
      id,
      kind: conflictKind,
      localUpdatedAtIso: local.updatedAtIso,
      remoteUpdatedAtIso: remote.updatedAtIso,
      resolution,
      reason: describeDecision(dec, winner, loser, localWins),
    });
  }

  const kept = applyCap([...mergedById.values()], cap, warnings);
  const merged = kept
    .slice()
    .sort((a, b) => cmpStr(a.id, b.id))
    .map((n) => n.output as ArmSyncEnvelope<T>);
  stats.tombstones = merged.filter((e) => e.deleted === true).length;

  return { merged, conflicts, stats, warnings };
}

/**
 * Слияние одного явно указанного вида (с consent-гейтом для health-видов).
 * Удобная обёртка для вызова из UI/синка, когда вид известен вызывающему коду.
 */
export function mergeArmSyncByKind<T = unknown>(
  kind: ArmSyncEntityKind,
  local: readonly ArmSyncEnvelope<T>[] | null | undefined,
  remote: readonly ArmSyncEnvelope<T>[] | null | undefined,
  opts: { localDeviceId?: string; healthConsent?: boolean; maxPerKind?: number } = {},
): ArmSyncMergeResult<T> {
  return mergeArmSync<T>({
    local,
    remote,
    kind,
    localDeviceId: opts.localDeviceId,
    healthConsent: opts.healthConsent,
    maxPerKind: opts.maxPerKind,
  });
}

/**
 * Слияние состояния из нескольких видов ARM-сущностей (stateA — локальное, stateB — удалённое).
 * Каждый вид обрабатывается независимо; health-виды без consent возвращают локальные записи.
 */
export function mergeArmSyncState(
  stateA: ArmSyncStateLike | null | undefined,
  stateB: ArmSyncStateLike | null | undefined,
  opts: ArmSyncStateMergeOptions = {},
): ArmSyncStateMergeResult {
  const a: ArmSyncStateLike = stateA && typeof stateA === 'object' ? stateA : {};
  const b: ArmSyncStateLike = stateB && typeof stateB === 'object' ? stateB : {};
  const state = {} as Record<ArmSyncEntityKind, ArmSyncEnvelope[]>;
  const byKind = {} as Record<ArmSyncEntityKind, ArmSyncMergeResult>;
  const conflicts: ArmSyncConflict[] = [];
  const stats = emptyStats();
  const warnings: string[] = [];

  for (const kind of ARM_SYNC_ENTITY_KINDS) {
    const res = mergeArmSync({
      local: a[kind],
      remote: b[kind],
      kind,
      localDeviceId: opts.localDeviceId,
      healthConsent: opts.healthConsent,
      maxPerKind: opts.maxPerKind,
    });
    byKind[kind] = res;
    state[kind] = res.merged;
    for (const c of res.conflicts) conflicts.push(c);
    addStats(stats, res.stats);
    for (const w of res.warnings) warnings.push(`[${ARM_SYNC_KIND_LABELS[kind]}] ${w}`);
  }

  return { state, byKind, conflicts, stats, warnings };
}

/**
 * Компактная человекочитаемая строка об итоге слияния (без сырых enum-значений).
 */
export function summarizeArmSyncMerge(result: ArmSyncMergeResult): string {
  const mergedCount = Array.isArray(result.merged) ? result.merged.length : 0;
  const conflictsCount = Array.isArray(result.conflicts) ? result.conflicts.length : 0;
  const warningsCount = Array.isArray(result.warnings) ? result.warnings.length : 0;
  const s = result.stats;
  return (
    `Слияние ARM: записей ${mergedCount}, конфликтов ${conflictsCount}, предупреждений ${warningsCount}; ` +
    `только локально ${s.localOnly}, только удалённо ${s.remoteOnly}, совпало ${s.identical}, ` +
    `побед локально ${s.localWins}, побед удалённо ${s.remoteWins}, ` +
    `надгробий ${s.tombstones}, разрешено ничьих ${s.tiesBroken}.`
  );
}
