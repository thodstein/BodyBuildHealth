/**
 * arm-program-ratings.engine.ts — P2-5: community-оценки готовых ARM-программ.
 *
 * Честные границы:
 *  - агрегат (votes/avg) приходит ТОЛЬКО с сервера (`arm_program_rating_summary`),
 *    локальный кэш хранит последний известный серверный снимок и мою оценку;
 *  - никаких засеянных/выдуманных рейтингов: без сети и без оценок — «пока нет оценок»;
 *  - отправка оценки (`arm_program_rate`) идёт через RPC с `x-user-token`; при ошибке
 *    сервера/сети моя оценка НЕ записывается (не врём, что голос учтён);
 *    серверные `rate_limited` (20 новых оценок/час, 100/сутки на токен) и
 *    `invalid_program_id` возвращаются как есть, без подмены оценки;
 *  - ключ `he_arm_program_ratings_v1` — не health-данные (обычный JSON в Storage).
 */
import {
  armClubServerConfigured,
  armClubServerRpc,
  type ArmClubServerErrorCode,
  type ArmClubServerOpts,
  type ArmClubServerResult,
} from './arm-club-server.engine';

export interface ArmProgramRatingSummary {
  programId: string;
  votes: number;
  avg: number;
}

export interface ArmProgramRatingCache {
  version: 1;
  updatedAt: string;
  summaries: Record<string, { votes: number; avg: number }>;
  mine: Record<string, { stars: number; updatedAt: string }>;
}

export interface ArmProgramRatingView {
  avg: number;
  votes: number;
  myStars: number | null;
}

export interface ArmProgramRatingsOpts extends ArmClubServerOpts {
  store?: Storage | null;
  /** Для syncArmProgramRatings/детерминированных тестов; по умолчанию new Date().toISOString(). */
  nowIso?: string;
}

export interface ArmProgramRatingSyncResult {
  ok: boolean;
  cache: ArmProgramRatingCache;
  code?: ArmClubServerErrorCode;
  error?: string;
}

export const ARM_PROGRAM_RATINGS_KEY = 'he_arm_program_ratings_v1';

// v2: единый allowlist с сервером (arm_program_rate) и реальными id ARM_READY_PROGRAMS.
const PROGRAM_ID_RE = /^[a-z0-9][a-z0-9_-]{2,47}$/;
const MAX_STARS = 5;
const MAX_SUMMARIES = 1000;
const MAX_MINE = 500;
const MAX_TIMESTAMP = 40;
const DANGEROUS_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);

function clipStr(value: unknown, cap: number): string {
  return typeof value === 'string' ? value.trim().slice(0, cap) : '';
}

function isValidProgramId(value: unknown): value is string {
  return typeof value === 'string' && !DANGEROUS_KEYS.has(value) && PROGRAM_ID_RE.test(value);
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toVotes(value: unknown): number | null {
  const n = toFiniteNumber(value);
  if (n === null) return null;
  return Math.max(0, Math.trunc(n));
}

function toAvg(value: unknown): number | null {
  const n = toFiniteNumber(value);
  if (n === null) return null;
  return Math.min(MAX_STARS, Math.max(0, n));
}

function toStars(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) return null;
  if (value < 1 || value > MAX_STARS) return null;
  return value;
}

function resolveStore(store?: Storage | null): Storage | null {
  if (store) return store;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/* ── Локальный кэш ─────────────────────────────────────────────────────────── */

export function emptyArmProgramRatingCache(): ArmProgramRatingCache {
  return { version: 1, updatedAt: '', summaries: {}, mine: {} };
}

function normalizeSummaryEntry(value: unknown): { votes: number; avg: number } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const votes = toVotes(row.votes);
  const avg = toAvg(row.avg);
  if (votes === null || avg === null) return null;
  return { votes, avg };
}

function normalizeMineEntry(value: unknown): { stars: number; updatedAt: string } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const stars = toStars(row.stars);
  if (stars === null) return null;
  return { stars, updatedAt: clipStr(row.updatedAt, MAX_TIMESTAMP) };
}

/**
 * Безопасная нормализация кэша (prototype-safe, без исключений):
 * - только объект; version всегда 1; updatedAt ≤40;
 * - summaries: ключ `[a-z0-9][a-z0-9_-]{2,47}`, votes ≥0 (целое), avg в 0..5;
 * - mine: ключ `[a-z0-9][a-z0-9_-]{2,47}`, stars — целое 1..5, updatedAt ≤40;
 * - невалидные записи и опасные ключи отбрасываются, размеры ограничены.
 */
export function normalizeArmProgramRatingCache(raw: unknown): ArmProgramRatingCache {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyArmProgramRatingCache();
    const src = raw as Record<string, unknown>;
    const updatedAt = clipStr(src.updatedAt, MAX_TIMESTAMP);
    const summaries: ArmProgramRatingCache['summaries'] = {};
    if (src.summaries && typeof src.summaries === 'object' && !Array.isArray(src.summaries)) {
      const map = src.summaries as Record<string, unknown>;
      let count = 0;
      for (const key of Object.keys(map)) {
        if (count >= MAX_SUMMARIES) break;
        if (DANGEROUS_KEYS.has(key) || !isValidProgramId(key)) continue;
        const entry = normalizeSummaryEntry(map[key]);
        if (!entry) continue;
        summaries[key] = entry;
        count += 1;
      }
    }
    const mine: ArmProgramRatingCache['mine'] = {};
    if (src.mine && typeof src.mine === 'object' && !Array.isArray(src.mine)) {
      const map = src.mine as Record<string, unknown>;
      let count = 0;
      for (const key of Object.keys(map)) {
        if (count >= MAX_MINE) break;
        if (DANGEROUS_KEYS.has(key) || !isValidProgramId(key)) continue;
        const entry = normalizeMineEntry(map[key]);
        if (!entry) continue;
        mine[key] = entry;
        count += 1;
      }
    }
    return { version: 1, updatedAt, summaries, mine };
  } catch {
    return emptyArmProgramRatingCache();
  }
}

export function loadArmProgramRatingCache(store?: Storage | null): ArmProgramRatingCache {
  try {
    const s = resolveStore(store);
    if (!s) return emptyArmProgramRatingCache();
    const raw = s.getItem(ARM_PROGRAM_RATINGS_KEY);
    return normalizeArmProgramRatingCache(raw ? JSON.parse(raw) : null);
  } catch {
    return emptyArmProgramRatingCache();
  }
}

export function saveArmProgramRatingCache(
  cache: ArmProgramRatingCache,
  store?: Storage | null,
): { ok: boolean; cache?: ArmProgramRatingCache; error?: string } {
  try {
    const s = resolveStore(store);
    if (!s) return { ok: false, error: 'Storage недоступен.' };
    const clean = normalizeArmProgramRatingCache(cache);
    s.setItem(ARM_PROGRAM_RATINGS_KEY, JSON.stringify(clean));
    return { ok: true, cache: clean };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e) };
  }
}

/** Текущая сводка по программе из кэша: серверные avg/votes + моя оценка (null — не оценивал). */
export function armProgramRatingFor(
  cache: ArmProgramRatingCache | null | undefined,
  programId: string,
): ArmProgramRatingView {
  const id = typeof programId === 'string' ? programId.trim() : '';
  if (!isValidProgramId(id)) return { avg: 0, votes: 0, myStars: null };
  const summary =
    cache && cache.summaries && typeof cache.summaries === 'object' && !DANGEROUS_KEYS.has(id)
      ? cache.summaries[id]
      : undefined;
  const mineEntry =
    cache && cache.mine && typeof cache.mine === 'object' && !DANGEROUS_KEYS.has(id) ? cache.mine[id] : undefined;
  const avg = summary ? toAvg(summary.avg) : null;
  const votes = summary ? toVotes(summary.votes) : null;
  const myStars = mineEntry ? toStars(mineEntry.stars) : null;
  return {
    avg: avg === null ? 0 : avg,
    votes: votes === null ? 0 : votes,
    myStars,
  };
}

/**
 * Слияние серверных сводок в локальный кэш: серверные строки перезаписывают
 * записи по своим programId, остальные локальные записи сохраняются.
 * avg ограничивается 0..5, votes ≥0; невалидные строки пропускаются.
 */
export function applyArmProgramRatingSummary(
  cache: ArmProgramRatingCache | null | undefined,
  rows: ReadonlyArray<ArmProgramRatingSummary> | null | undefined,
): ArmProgramRatingCache {
  const base = normalizeArmProgramRatingCache(cache);
  if (!Array.isArray(rows) || rows.length === 0) return base;
  const summaries: ArmProgramRatingCache['summaries'] = { ...base.summaries };
  let added = 0;
  for (const row of rows) {
    if (added >= MAX_SUMMARIES) break;
    if (!row || typeof row !== 'object') continue;
    const programId = typeof row.programId === 'string' ? row.programId.trim() : '';
    if (!isValidProgramId(programId)) continue;
    const votes = toVotes(row.votes);
    const avg = toAvg(row.avg);
    if (votes === null || avg === null) continue;
    summaries[programId] = { votes, avg };
    added++;
  }
  // Ограничиваем число записей кэша (prototype-ключи уже отсечены isValidProgramId).
  const keys = Object.keys(summaries);
  if (keys.length > MAX_SUMMARIES) {
    for (const k of keys.slice(0, keys.length - MAX_SUMMARIES)) delete summaries[k];
  }
  return { version: 1, updatedAt: base.updatedAt, summaries, mine: { ...base.mine } };
}

/**
 * Записать мою оценку в кэш (чистая функция): stars — целое 1..5, иначе undefined.
 * Возвращает новый кэш, входной не мутируется.
 */
export function setMyArmProgramRating(
  cache: ArmProgramRatingCache | null | undefined,
  programId: string,
  stars: number,
  nowIso = '',
): ArmProgramRatingCache | undefined {
  const id = typeof programId === 'string' ? programId.trim() : '';
  if (!isValidProgramId(id)) return undefined;
  const value = toStars(stars);
  if (value === null) return undefined;
  const base = normalizeArmProgramRatingCache(cache);
  return {
    version: 1,
    updatedAt: base.updatedAt,
    summaries: { ...base.summaries },
    mine: { ...base.mine, [id]: { stars: value, updatedAt: clipStr(nowIso, MAX_TIMESTAMP) } },
  };
}

/* ── Серверные RPC ─────────────────────────────────────────────────────────── */

/** Настроен ли серверный рейтинг (облако + токен синхронизации). */
export function armProgramRatingsConfigured(): boolean {
  return armClubServerConfigured();
}

/** Нормализация строк `arm_program_rating_summary` (`program_id`, `votes`, `avg`). */
export function normalizeArmProgramRatingRows(raw: unknown): ArmProgramRatingSummary[] {
  if (!Array.isArray(raw)) return [];
  const out: ArmProgramRatingSummary[] = [];
  for (const row of raw) {
    if (out.length >= MAX_SUMMARIES) break;
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const r = row as Record<string, unknown>;
    const programId = typeof r.program_id === 'string' ? r.program_id.trim() : '';
    if (!isValidProgramId(programId)) continue;
    const votes = toVotes(r.votes);
    const avg = toAvg(r.avg);
    if (votes === null || avg === null) continue;
    out.push({ programId, votes, avg });
  }
  return out;
}

/** `arm_program_rating_summary()` → `[{program_id, votes, avg}]`. */
export async function fetchArmProgramRatingSummary(
  opts: ArmClubServerOpts = {},
): Promise<ArmClubServerResult<ArmProgramRatingSummary[]>> {
  const res = await armClubServerRpc<unknown>('arm_program_rating_summary', {}, opts);
  if (!res.ok) return { ok: false, code: res.code, error: res.error };
  if (!Array.isArray(res.data)) return { ok: false, code: 'bad_response', error: 'expected array' };
  return { ok: true, data: normalizeArmProgramRatingRows(res.data) };
}

/**
 * `arm_program_rate(p_program_id, p_stars)` → boolean.
 * Локальная проверка до сети: programId `^[a-z0-9][a-z0-9_-]{2,47}$`, stars — целое 1..5.
 * Серверные ошибки `rate_limited` / `invalid_program_id` пробрасываются кодом и текстом.
 */
export async function submitArmProgramRating(
  programId: string,
  stars: number,
  opts: ArmClubServerOpts = {},
): Promise<ArmClubServerResult<boolean>> {
  const id = typeof programId === 'string' ? programId.trim() : '';
  if (!isValidProgramId(id)) return { ok: false, code: 'invalid_program' };
  const value = toStars(stars);
  if (value === null) return { ok: false, code: 'invalid_stars' };
  const res = await armClubServerRpc<unknown>('arm_program_rate', { p_program_id: id, p_stars: value }, opts);
  if (!res.ok) return { ok: false, code: res.code, error: res.error };
  if (typeof res.data !== 'boolean') return { ok: false, code: 'bad_response', error: 'expected boolean' };
  return { ok: true, data: res.data };
}

/**
 * Загрузить серверные сводки → слить в локальный кэш → сохранить.
 * При ошибке сети/сервера возвращает ok:false и локальный кэш без изменений.
 */
export async function syncArmProgramRatings(opts: ArmProgramRatingsOpts = {}): Promise<ArmProgramRatingSyncResult> {
  const store = opts.store;
  const fetched = await fetchArmProgramRatingSummary(opts);
  // Перечитываем кэш ПОСЛЕ ответа сети: пока шёл запрос, пользователь мог успеть поставить свою
  // оценку (rateArmProgram сохраняет myStars), и старый снимок не должен её перетирать.
  const latest = loadArmProgramRatingCache(store);
  if (!fetched.ok || !fetched.data) {
    return {
      ok: false,
      cache: latest,
      ...(fetched.code ? { code: fetched.code } : {}),
      ...(fetched.error ? { error: fetched.error } : {}),
    };
  }
  const merged = applyArmProgramRatingSummary(latest, fetched.data);
  const now = clipStr(opts.nowIso ? opts.nowIso : new Date().toISOString(), MAX_TIMESTAMP);
  const next: ArmProgramRatingCache = { ...merged, updatedAt: now };
  const saved = saveArmProgramRatingCache(next, store);
  if (!saved.ok) {
    // Честно сообщаем о сбое записи в Storage (серверные сводки получены, но не сохранены).
    return { ok: false, cache: latest, code: 'server', error: saved.error || 'storage save failed' };
  }
  return { ok: true, cache: saved.cache ?? next };
}

/**
 * Поставить оценку программе: локальная проверка → RPC `arm_program_rate`.
 * При ошибке сервера/сети моя оценка НЕ записывается (ok:false, кэш без изменений).
 * При успехе: сохранить мою оценку, затем перечитать серверную сводку
 * (если перечитывание не удалось — моя оценка сохранена, сводка остаётся прежней).
 */
export async function rateArmProgram(
  programId: string,
  stars: number,
  nowIso: string,
  opts: ArmProgramRatingsOpts = {},
): Promise<ArmProgramRatingSyncResult> {
  const store = opts.store;
  const local = loadArmProgramRatingCache(store);
  const id = typeof programId === 'string' ? programId.trim() : '';
  if (!isValidProgramId(id)) return { ok: false, cache: local, code: 'invalid_program' };
  const value = toStars(stars);
  if (value === null) return { ok: false, cache: local, code: 'invalid_stars' };

  const submit = await submitArmProgramRating(id, value, opts);
  if (!submit.ok) {
    return {
      ok: false,
      cache: local,
      ...(submit.code ? { code: submit.code } : {}),
      ...(submit.error ? { error: submit.error } : {}),
    };
  }
  if (submit.data !== true) {
    return { ok: false, cache: local, code: 'server', error: 'rating rejected' };
  }

  // Перечитываем кэш ПОСЛЕ ответа сети: пока шёл RPC, параллельный syncArmProgramRatings
  // мог обновить сводки, и старый снимок не должен их перетирать.
  const latest = loadArmProgramRatingCache(store);
  const withMine = setMyArmProgramRating(latest, id, value, nowIso) ?? latest;
  const saved = saveArmProgramRatingCache(withMine, store);
  const mineCache = saved.ok && saved.cache ? saved.cache : withMine;

  const synced = await syncArmProgramRatings({ ...opts, store });
  if (!synced.ok) {
    // Сводка устарела/недоступна, но голос принят сервером — сохраняем myStars честно.
    return { ok: true, cache: mineCache };
  }
  const mergedLocal = setMyArmProgramRating(synced.cache, id, value, nowIso) ?? synced.cache;
  return { ok: true, cache: mergedLocal };
}
