/**
 * arm-club-server.engine.ts — P2-5: серверный клуб ARM (Supabase RPC).
 *
 * Тонкий клиент PostgREST RPC для членства в клубе, ролей и приглашений:
 *  - личность вызывающего — ТОЛЬКО заголовок `x-user-token` (как revoke_link_code);
 *  - `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` читаются лениво внутри вызовов
 *    (не const на импорте), чтобы тесты могли подменять env через vi.stubEnv;
 *  - токен по умолчанию — `getActiveSyncToken()`, можно передать явно через opts для тестов;
 *  - без сети/токена/облака честно возвращаем структурированную ошибку, ничего не имитируем;
 *  - ответы PostgREST (snake_case) нормализуются в camelCase, мусорные строки отбрасываются.
 */
import { getActiveSyncToken } from '../../core/cloud-kv';
import { ARM_CLUB_ROLE_ORDER, type ArmClubRole } from './arm-club-roster.engine';

export type ArmClubServerErrorCode =
  | 'no_token'
  | 'invalid_token'
  | 'club_exists'
  | 'invalid_club'
  | 'invite_invalid'
  | 'role_forbidden'
  | 'forbidden'
  | 'invalid_role'
  | 'invalid_ttl'
  | 'invalid_display_name'
  | 'invalid_program'
  | 'invalid_program_id'
  | 'invalid_stars'
  | 'rate_limited'
  | 'network'
  | 'server'
  | 'bad_response';

export interface ArmClubServerResult<T = undefined> {
  ok: boolean;
  code?: ArmClubServerErrorCode;
  error?: string;
  data?: T;
}

export interface ArmClubServerMember {
  clubId: string;
  memberId: string;
  role: ArmClubRole;
  displayName: string;
  joinedAt: string;
  /** v2: строка принадлежит вызывающему (x-user-token). В старой форме сервера — false. */
  isSelf: boolean;
  /** v2: роль вызывающего в этом клубе. В старой форме сервера — null (считаем не-owner). */
  callerRole: ArmClubRole | null;
}

/** v2: активное приглашение клуба (без токенов создателя/пользователя). */
export interface ArmClubInviteActive {
  clubId: string;
  code: string;
  role: ArmClubRole;
  createdAt: string;
  expiresAt: string;
}

export interface ArmClubCreated {
  clubId: string;
  memberId: string;
  role: ArmClubRole;
}

export interface ArmClubJoined extends ArmClubCreated {
  displayName: string;
}

export interface ArmClubInviteCreated {
  code: string;
  expiresAt: string;
}

export interface ArmClubServerOpts {
  /** Явный токен (для тестов); по умолчанию — getActiveSyncToken(). */
  token?: string | null;
  /** Явный fetch (для тестов); по умолчанию — глобальный fetch. */
  fetchImpl?: typeof fetch;
}

export const ARM_CLUB_DEFAULT_INVITE_TTL_HOURS = 24;
export const ARM_CLUB_DISPLAY_NAME_MAX = 40;

const ROLE_SET = new Set<string>(ARM_CLUB_ROLE_ORDER);
const INVITE_ROLE_SET = new Set<string>(['coach', 'athlete', 'viewer']);
const MAX_ID = 80;
const MAX_NAME = 80;
const MAX_TIMESTAMP = 40;
const MAX_ROWS = 500;
const MAX_ERROR = 300;
const INVITE_CODE_RE = /^[A-Za-z0-9_-]{8,64}$/;

// Ленивое чтение env — тесты подменяют через vi.stubEnv до вызова.
const supabaseUrl = (): string => String(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const supabaseAnon = (): string => String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

function clipStr(value: unknown, cap: number): string {
  return typeof value === 'string' ? value.trim().slice(0, cap) : '';
}

function isRole(value: unknown): value is ArmClubRole {
  return typeof value === 'string' && ROLE_SET.has(value);
}

/**
 * Маппинг сообщений сервера (JSON `{message}`) в код ошибки.
 * Регистронезависимый поиск подстроки; неизвестное сообщение → 'server'.
 */
export function mapArmClubServerError(message: string): ArmClubServerErrorCode {
  const m = String(message ?? '').toLowerCase();
  if (m.includes('invalid caller token')) return 'invalid_token';
  if (m.includes('club already exists')) return 'club_exists';
  if (m.includes('invalid club id')) return 'invalid_club';
  if (m.includes('invite is invalid or expired')) return 'invite_invalid';
  if (m.includes('invalid invite code')) return 'invite_invalid';
  if (m.includes('owner role cannot be changed')) return 'role_forbidden';
  if (m.includes('invalid role')) return 'invalid_role';
  if (m.includes('invalid ttl')) return 'invalid_ttl';
  if (m.includes('invalid_display_name') || m.includes('invalid display name')) return 'invalid_display_name';
  if (m.includes('invalid_program_id')) return 'invalid_program_id';
  if (m.includes('invalid program id')) return 'invalid_program';
  if (m.includes('invalid stars')) return 'invalid_stars';
  if (m.includes('rate_limited') || m.includes('rate limited')) return 'rate_limited';
  if (m.includes('forbidden')) return 'forbidden';
  return 'server';
}

/**
 * Нормализация display_name: без управляющих символов (C0, DEL и C1 \u0080–\u009f —
 * как [[:cntrl:]] на сервере v2), trim, ≤40 символов.
 * Пустая строка — «имя не задано» (для accept — не отправляем параметр).
 */
export function normalizeArmClubDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .trim()
    .slice(0, ARM_CLUB_DISPLAY_NAME_MAX);
}

/** Облако настроено (URL + anon) и есть активный токен синхронизации. */
export function armClubServerConfigured(): boolean {
  if (!supabaseUrl() || !supabaseAnon()) return false;
  const token = getActiveSyncToken();
  return typeof token === 'string' && token.trim().length > 0;
}

interface ReadBodyResult {
  text: string;
  parsed: boolean;
  value: unknown;
}

/** Чтение тела ответа: сначала text+JSON.parse, затем fallback на json() (моки/нестандартные Response). */
async function readRpcBody(resp: Response): Promise<ReadBodyResult> {
  let text = '';
  let textAvailable = false;
  try {
    if (typeof (resp as any).text === 'function') {
      const raw = await (resp as any).text();
      if (typeof raw === 'string') {
        text = raw;
        textAvailable = true;
      }
    }
  } catch {
    textAvailable = false;
  }
  if (textAvailable && text.trim()) {
    try {
      return { text, parsed: true, value: JSON.parse(text) };
    } catch {
      return { text, parsed: false, value: undefined };
    }
  }
  try {
    if (typeof (resp as any).json === 'function') {
      const value = await (resp as any).json();
      return { text: value === undefined ? '' : JSON.stringify(value), parsed: true, value };
    }
  } catch {
    /* ignore */
  }
  return { text: textAvailable ? text : '', parsed: false, value: undefined };
}

/**
 * Общий вызов PostgREST RPC с `x-user-token`.
 * Ошибки: env не настроено → 'server' с error 'cloud not configured';
 * нет токена → 'no_token'; HTTP 4xx/5xx → mapArmClubServerError(message);
 * исключение сети → 'network'; битый/пустой JSON на успехе → 'bad_response'.
 */
export async function armClubServerRpc<T = unknown>(
  fn: string,
  args: Record<string, unknown>,
  opts: ArmClubServerOpts = {},
): Promise<ArmClubServerResult<T>> {
  const url = supabaseUrl();
  const anon = supabaseAnon();
  if (!url || !anon) return { ok: false, code: 'server', error: 'cloud not configured' };
  const rawToken = opts.token !== undefined ? opts.token : getActiveSyncToken();
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!token) return { ok: false, code: 'no_token' };
  const fetchImpl = opts.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) return { ok: false, code: 'network', error: 'fetch unavailable' };

  const headers: Record<string, string> = {
    apikey: anon,
    Authorization: `Bearer ${anon}`,
    'Content-Type': 'application/json',
    'x-user-token': token,
  };

  let resp: Response;
  try {
    resp = await fetchImpl(`${url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(args ?? {}),
    });
  } catch (e: any) {
    return { ok: false, code: 'network', error: clipStr(String(e?.message || e || 'network error'), MAX_ERROR) };
  }
  if (!resp || typeof resp.ok !== 'boolean') {
    return { ok: false, code: 'bad_response', error: 'invalid response object' };
  }

  const body = await readRpcBody(resp);

  if (!resp.ok) {
    let message = '';
    if (body.parsed) {
      const value = body.value;
      if (typeof value === 'string') message = value;
      else if (value && typeof value === 'object' && typeof (value as any).message === 'string') {
        message = (value as any).message;
      }
    } else if (body.text) {
      message = body.text;
    }
    message = message.trim();
    if (!message) return { ok: false, code: 'server', error: `HTTP ${resp.status}` };
    return { ok: false, code: mapArmClubServerError(message), error: message.slice(0, MAX_ERROR) };
  }

  if (!body.parsed) {
    return { ok: false, code: 'bad_response', error: body.text.trim() ? 'invalid json' : 'empty response' };
  }
  return { ok: true, data: body.value as T };
}

function readRow(raw: unknown): Record<string, unknown> | null {
  const row = Array.isArray(raw) ? raw[0] : raw;
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  return row as Record<string, unknown>;
}

function parseCreated(raw: unknown): ArmClubCreated | null {
  const row = readRow(raw);
  if (!row) return null;
  const clubId = clipStr(row.club_id, MAX_ID);
  const memberId = clipStr(row.member_id, MAX_ID);
  const role = typeof row.role === 'string' ? row.role.trim().toLowerCase() : '';
  if (!clubId || !memberId || !isRole(role)) return null;
  return { clubId, memberId, role };
}

function parseJoined(raw: unknown): ArmClubJoined | null {
  const base = parseCreated(raw);
  if (!base) return null;
  const row = readRow(raw)!;
  return { ...base, displayName: clipStr(row.display_name, MAX_NAME) };
}

function parseInvite(raw: unknown): ArmClubInviteCreated | null {
  const row = readRow(raw);
  if (!row) return null;
  const code = clipStr(row.code, MAX_ID);
  if (!code) return null;
  return { code, expiresAt: clipStr(row.expires_at, MAX_TIMESTAMP) };
}

/**
 * Нормализация списка участников из PostgREST (`club_id`, `member_id`, `role`,
 * `display_name`, `joined_at`, опционально v2 `is_self`, `caller_role` → camelCase).
 * Невалидные строки (нет id/клуба, роль вне owner/coach/athlete/viewer)
 * отбрасываются; строки обрезаются по длине. Старая форма без v2-полей
 * безопасно даёт isSelf=false и callerRole=null (UI считает вызывающего не-owner).
 */
export function normalizeArmClubServerMembers(raw: unknown): ArmClubServerMember[] {
  if (!Array.isArray(raw)) return [];
  const out: ArmClubServerMember[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const clubId = clipStr(row.club_id, MAX_ID);
    const memberId = clipStr(row.member_id, MAX_ID);
    const role = typeof row.role === 'string' ? row.role.trim().toLowerCase() : '';
    if (!clubId || !memberId || !isRole(role)) continue;
    const rawCallerRole = typeof row.caller_role === 'string' ? row.caller_role.trim().toLowerCase() : '';
    out.push({
      clubId,
      memberId,
      role,
      displayName: clipStr(row.display_name, MAX_NAME),
      joinedAt: clipStr(row.joined_at, MAX_TIMESTAMP),
      isSelf: row.is_self === true || row.is_self === 'true',
      callerRole: isRole(rawCallerRole) ? rawCallerRole : null,
    });
    if (out.length >= MAX_ROWS) break;
  }
  return out;
}

/**
 * Нормализация активных приглашений (`club_id`, `code`, `role`, `created_at`,
 * `expires_at` → camelCase). Токены не принимаются и не хранятся; строки с
 * невалидным кодом/ролью/клубом отбрасываются, размер ограничен MAX_ROWS.
 */
export function normalizeArmClubServerInvites(raw: unknown): ArmClubInviteActive[] {
  if (!Array.isArray(raw)) return [];
  const out: ArmClubInviteActive[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const clubId = clipStr(row.club_id, MAX_ID);
    const code = clipStr(row.code, MAX_ID);
    const role = typeof row.role === 'string' ? row.role.trim().toLowerCase() : '';
    if (!clubId || !code || !INVITE_CODE_RE.test(code)) continue;
    if (!isRole(role) || !INVITE_ROLE_SET.has(role)) continue;
    out.push({
      clubId,
      code,
      role,
      createdAt: clipStr(row.created_at, MAX_TIMESTAMP),
      expiresAt: clipStr(row.expires_at, MAX_TIMESTAMP),
    });
    if (out.length >= MAX_ROWS) break;
  }
  return out;
}

function toBooleanResult(res: ArmClubServerResult<unknown>): ArmClubServerResult<boolean> {
  if (!res.ok) return { ok: false, code: res.code, error: res.error };
  if (typeof res.data !== 'boolean') return { ok: false, code: 'bad_response', error: 'expected boolean' };
  return { ok: true, data: res.data };
}

/* ── RPC-обёртки клуба ─────────────────────────────────────────────────────── */

/** `arm_club_create(p_club_id, p_display_name)` → `[{club_id, member_id, role}]`. */
export async function armClubServerCreate(
  clubId: string,
  displayName = '',
  opts: ArmClubServerOpts = {},
): Promise<ArmClubServerResult<ArmClubCreated>> {
  const res = await armClubServerRpc<unknown>(
    'arm_club_create',
    {
      p_club_id: String(clubId ?? '').trim(),
      p_display_name: normalizeArmClubDisplayName(displayName),
    },
    opts,
  );
  if (!res.ok) return { ok: false, code: res.code, error: res.error };
  const data = parseCreated(res.data);
  if (!data) return { ok: false, code: 'bad_response', error: 'unexpected club response' };
  return { ok: true, data };
}

/**
 * `arm_club_accept_invite(p_code[, p_display_name])` → `[{club_id, member_id, role, display_name}]`.
 * Совместимая сигнатура: 2-й аргумент — либо имя (строка), либо opts (как раньше).
 * Пустое имя не отправляется вовсе — старый сервер без p_display_name продолжает работать.
 */
export async function armClubServerAcceptInvite(
  code: string,
  displayNameOrOpts: string | ArmClubServerOpts = '',
  maybeOpts: ArmClubServerOpts = {},
): Promise<ArmClubServerResult<ArmClubJoined>> {
  const displayName = typeof displayNameOrOpts === 'string' ? displayNameOrOpts : '';
  const opts = typeof displayNameOrOpts === 'string' ? maybeOpts : (displayNameOrOpts ?? {});
  const name = normalizeArmClubDisplayName(displayName);
  const args: Record<string, unknown> = { p_code: String(code ?? '').trim() };
  if (name) args.p_display_name = name;
  const res = await armClubServerRpc<unknown>('arm_club_accept_invite', args, opts);
  if (!res.ok) return { ok: false, code: res.code, error: res.error };
  const data = parseJoined(res.data);
  if (!data) return { ok: false, code: 'bad_response', error: 'unexpected invite response' };
  return { ok: true, data };
}

/** `arm_club_members_list()` → `[{club_id, member_id, role, display_name, joined_at}]`. */
export async function armClubServerMembers(
  opts: ArmClubServerOpts = {},
): Promise<ArmClubServerResult<ArmClubServerMember[]>> {
  const res = await armClubServerRpc<unknown>('arm_club_members_list', {}, opts);
  if (!res.ok) return { ok: false, code: res.code, error: res.error };
  if (!Array.isArray(res.data)) return { ok: false, code: 'bad_response', error: 'expected array' };
  return { ok: true, data: normalizeArmClubServerMembers(res.data) };
}

/**
 * `arm_club_invites_list()` → `[{club_id, code, role, created_at, expires_at}]`.
 * Только активные приглашения клубов, где вызывающий owner/coach (без токенов).
 */
export async function armClubServerInvitesList(
  opts: ArmClubServerOpts = {},
): Promise<ArmClubServerResult<ArmClubInviteActive[]>> {
  const res = await armClubServerRpc<unknown>('arm_club_invites_list', {}, opts);
  if (!res.ok) return { ok: false, code: res.code, error: res.error };
  if (!Array.isArray(res.data)) return { ok: false, code: 'bad_response', error: 'expected array' };
  return { ok: true, data: normalizeArmClubServerInvites(res.data) };
}

/**
 * `arm_club_set_display_name(p_display_name)` → boolean.
 * Локальная валидация: имя после trim/≤40 не пустое, иначе invalid_display_name.
 */
export async function armClubServerSetDisplayName(
  displayName: string,
  opts: ArmClubServerOpts = {},
): Promise<ArmClubServerResult<boolean>> {
  const name = normalizeArmClubDisplayName(displayName);
  if (!name) return { ok: false, code: 'invalid_display_name' };
  const res = await armClubServerRpc<unknown>('arm_club_set_display_name', { p_display_name: name }, opts);
  return toBooleanResult(res);
}

/** `arm_club_invite_create(p_club_id, p_role, p_ttl_hours)` → `[{code, expires_at}]`. */
export async function armClubServerInviteCreate(
  clubId: string,
  role: ArmClubRole | string,
  ttlHours: number = ARM_CLUB_DEFAULT_INVITE_TTL_HOURS,
  opts: ArmClubServerOpts = {},
): Promise<ArmClubServerResult<ArmClubInviteCreated>> {
  const ttl =
    typeof ttlHours === 'number' && Number.isFinite(ttlHours)
      ? Math.trunc(ttlHours)
      : ARM_CLUB_DEFAULT_INVITE_TTL_HOURS;
  const res = await armClubServerRpc<unknown>(
    'arm_club_invite_create',
    {
      p_club_id: String(clubId ?? '').trim(),
      p_role: String(role ?? ''),
      p_ttl_hours: ttl,
    },
    opts,
  );
  if (!res.ok) return { ok: false, code: res.code, error: res.error };
  const data = parseInvite(res.data);
  if (!data) return { ok: false, code: 'bad_response', error: 'unexpected invite response' };
  return { ok: true, data };
}

/** `arm_club_invite_revoke(p_code)` → boolean. */
export async function armClubServerInviteRevoke(
  code: string,
  opts: ArmClubServerOpts = {},
): Promise<ArmClubServerResult<boolean>> {
  const res = await armClubServerRpc<unknown>('arm_club_invite_revoke', { p_code: String(code ?? '').trim() }, opts);
  return toBooleanResult(res);
}

/** `arm_club_member_set_role(p_member_id, p_role)` → boolean. */
export async function armClubServerMemberSetRole(
  memberId: string,
  role: ArmClubRole | string,
  opts: ArmClubServerOpts = {},
): Promise<ArmClubServerResult<boolean>> {
  const res = await armClubServerRpc<unknown>(
    'arm_club_member_set_role',
    { p_member_id: String(memberId ?? '').trim(), p_role: String(role ?? '') },
    opts,
  );
  return toBooleanResult(res);
}

/** `arm_club_member_remove(p_member_id)` → boolean. */
export async function armClubServerMemberRemove(
  memberId: string,
  opts: ArmClubServerOpts = {},
): Promise<ArmClubServerResult<boolean>> {
  const res = await armClubServerRpc<unknown>(
    'arm_club_member_remove',
    { p_member_id: String(memberId ?? '').trim() },
    opts,
  );
  return toBooleanResult(res);
}

/** `arm_club_leave()` → integer. */
export async function armClubServerLeave(opts: ArmClubServerOpts = {}): Promise<ArmClubServerResult<number>> {
  const res = await armClubServerRpc<unknown>('arm_club_leave', {}, opts);
  if (!res.ok) return { ok: false, code: res.code, error: res.error };
  if (typeof res.data !== 'number' || !Number.isFinite(res.data)) {
    return { ok: false, code: 'bad_response', error: 'expected integer' };
  }
  return { ok: true, data: Math.trunc(res.data) };
}
