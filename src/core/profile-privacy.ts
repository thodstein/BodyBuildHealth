/**
 * profile-privacy.ts — видимость профиля (private / friends / public) и каркас
 * графа друзей поверх Supabase RPC (`supabase/migrations/20261221_profile_privacy.sql`).
 *
 * Честная модель: пока серверная часть не включена (`VITE_PROFILE_PRIVACY_SERVER=1`
 * + привязанное облако), реально доступен только режим `private` — облако
 * owner-only. `friends`/`public` требуют серверных RPC и без них отклоняются с
 * понятной причиной (никакой имитации локального «public»).
 */
import { getProfile, updateSection } from './profile-manager';
import { getActiveSyncToken, isKvCloudConfigured } from './cloud-kv';

export type ProfilePrivacyLevel = 'private' | 'friends' | 'public';

export type PrivacyCapabilityReason = 'ok' | 'server_disabled' | 'cloud_disabled' | 'no_token';

export interface ProfilePrivacyCapability {
  serverBacked: boolean;
  enforceable: ProfilePrivacyLevel[];
  reason: PrivacyCapabilityReason;
}

export interface ProfilePrivacyLevelMeta {
  id: ProfilePrivacyLevel;
  labelRu: string;
  labelEn: string;
  descRu: string;
  descEn: string;
}

export const PROFILE_PRIVACY_LEVELS: readonly ProfilePrivacyLevelMeta[] = [
  {
    id: 'private',
    labelRu: 'Только я',
    labelEn: 'Only me',
    descRu: 'Данные видны только владельцу (облако owner-only).',
    descEn: 'Visible to the owner only (owner-only cloud).',
  },
  {
    id: 'friends',
    labelRu: 'Друзья',
    labelEn: 'Friends',
    descRu: 'Виден подтверждённым друзьям (нужен серверный граф друзей).',
    descEn: 'Visible to confirmed friends (requires server friend graph).',
  },
  {
    id: 'public',
    labelRu: 'Публично',
    labelEn: 'Public',
    descRu: 'Публичная карточка профиля по ссылке (нужен серверный ACL).',
    descEn: 'Public profile card by link (requires server ACL).',
  },
];

const PRIVACY_LEVELS: readonly ProfilePrivacyLevel[] = ['private', 'friends', 'public'];

export function normalizePrivacyLevel(v: unknown): ProfilePrivacyLevel {
  return v === 'friends' || v === 'public' ? v : 'private';
}

function privacyServerFlag(): boolean {
  return String(import.meta.env.VITE_PROFILE_PRIVACY_SERVER || '') === '1';
}

function supabaseUrl(): string {
  return String(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
}

function supabaseAnon(): string {
  return String(import.meta.env.VITE_SUPABASE_ANON_KEY || '');
}

/** Локальная настройка профиля (`settings.system.privacyLevel`), нормализованная. */
/** Сохранённый локально уровень (может быть устаревшим friends/public от импорта). */
function readStoredPrivacyPreference(): ProfilePrivacyLevel {
  try {
    const p = getProfile() as { settings?: { system?: { privacyLevel?: unknown } } } | null | undefined;
    return normalizePrivacyLevel(p?.settings?.system?.privacyLevel);
  } catch {
    return 'private';
  }
}

/**
 * Фактически действующий локальный уровень: без серверного ACL всё owner-only,
 * поэтому устаревшие friends/public из импорта показываем как private.
 */
export function getLocalPrivacyPreference(): ProfilePrivacyLevel {
  const stored = readStoredPrivacyPreference();
  if (stored === 'private') return 'private';
  return getProfilePrivacyCapability().serverBacked ? stored : 'private';
}

/** Алиас фактически действующего уровня (для UI/вызовов). */
export function getEffectivePrivacyPreference(): ProfilePrivacyLevel {
  return getLocalPrivacyPreference();
}

const PUBLIC_PROFILE_CARD_KEY = 'he_public_profile_v1';

/**
 * Срез профиля для публичной/дружеской карточки (RPC profile_public_card читает
 * `user_kv[he_public_profile_v1]`). Только безопасные поля, без медицинских данных.
 */
export function buildPublicProfileCard(): Record<string, unknown> {
  try {
    const p = getProfile() as {
      name?: unknown;
      settings?: {
        goals?: { primaryGoal?: unknown };
        system?: { preferredUnits?: unknown };
      };
    } | null;
    const name = typeof p?.name === 'string' ? p.name.trim().slice(0, 60) : '';
    const goal = typeof p?.settings?.goals?.primaryGoal === 'string' ? p.settings.goals.primaryGoal.slice(0, 40) : '';
    const units = p?.settings?.system?.preferredUnits === 'imperial' ? 'imperial' : 'metric';
    return { version: 1, name, goal, units };
  } catch {
    return { version: 1, name: '', goal: '', units: 'metric' };
  }
}

/** Синхронизировать публичную карточку: пишем только для friends/public, иначе удаляем. */
function syncPublicProfileCard(level: ProfilePrivacyLevel): void {
  const storage = (() => {
    try {
      return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
      return null;
    }
  })();
  if (!storage) return;
  try {
    if (level === 'private') storage.removeItem(PUBLIC_PROFILE_CARD_KEY);
    else storage.setItem(PUBLIC_PROFILE_CARD_KEY, JSON.stringify(buildPublicProfileCard()));
  } catch {
    /* quota — карточка обновится при следующем сохранении */
  }
}

export function getProfilePrivacyCapability(): ProfilePrivacyCapability {
  if (!privacyServerFlag()) {
    return { serverBacked: false, enforceable: ['private'], reason: 'server_disabled' };
  }
  if (!supabaseUrl() || !supabaseAnon() || !isKvCloudConfigured()) {
    return { serverBacked: false, enforceable: ['private'], reason: 'cloud_disabled' };
  }
  if (!getActiveSyncToken()) {
    return { serverBacked: false, enforceable: ['private'], reason: 'no_token' };
  }
  return { serverBacked: true, enforceable: [...PRIVACY_LEVELS], reason: 'ok' };
}

export function describePrivacyReason(
  reason: PrivacyCapabilityReason | 'server' | 'self' | 'invalid_token' | 'exception',
  locale: 'ru' | 'en',
): string {
  const ru: Record<string, string> = {
    ok: 'Серверная модель видимости доступна.',
    server_disabled:
      'Серверная модель видимости (friends/public) не включена на сборке — доступен только режим «Только я».',
    cloud_disabled: 'Облако Supabase не настроено в сборке.',
    no_token: 'Облако не привязано: привяжите синхронизацию.',
    server: 'Сервер отклонил запрос.',
    self: 'Нельзя добавить самого себя.',
    invalid_token: 'Некорректный идентификатор пользователя.',
    exception: 'Не удалось выполнить запрос приватности.',
  };
  const en: Record<string, string> = {
    ok: 'Server visibility model is available.',
    server_disabled:
      'Server visibility model (friends/public) is not enabled in this build — only “Only me” is available.',
    cloud_disabled: 'Supabase cloud is not configured in this build.',
    no_token: 'Cloud is not linked: link sync first.',
    server: 'Server rejected the request.',
    self: 'You cannot add yourself.',
    invalid_token: 'Invalid user identifier.',
    exception: 'Privacy request failed.',
  };
  return (locale === 'en' ? en : ru)[reason] ?? (locale === 'en' ? en.exception : ru.exception);
}

interface FetchLike {
  (input: string, init?: RequestInit): Promise<Response>;
}

function rpcHeaders(token: string): Record<string, string> {
  return {
    apikey: supabaseAnon(),
    Authorization: `Bearer ${supabaseAnon()}`,
    'Content-Type': 'application/json',
    'x-user-token': token,
  };
}

function isValidUserToken(v: unknown): v is string {
  return typeof v === 'string' && v.startsWith('tk_') && v.length <= 200;
}

async function rpcText(resp: Response): Promise<string> {
  try {
    return (await resp.text()).trim().slice(0, 200);
  } catch {
    return '';
  }
}

export interface PrivacyActionOptions {
  fetchImpl?: FetchLike;
}

export interface SetPrivacyResult {
  ok: boolean;
  level: ProfilePrivacyLevel;
  changed: boolean;
  error?: PrivacyCapabilityReason | 'server' | 'exception';
  detail?: string;
}

/** Сохранить уровень видимости: серверный RPC (если включён) + локальная настройка. */
export async function setPrivacyLevel(
  level: ProfilePrivacyLevel,
  opts: PrivacyActionOptions = {},
): Promise<SetPrivacyResult> {
  const target = normalizePrivacyLevel(level);
  const stored = readStoredPrivacyPreference();
  const current = getLocalPrivacyPreference();
  const capability = getProfilePrivacyCapability();
  if (!capability.serverBacked) {
    if (target === 'private') {
      if (stored !== 'private') {
        try {
          updateSection('system', { privacyLevel: 'private' });
          syncPublicProfileCard('private');
        } catch {
          return {
            ok: false,
            level: current,
            changed: false,
            error: 'exception',
            detail: describePrivacyReason('exception', 'ru'),
          };
        }
      }
      return { ok: true, level: 'private', changed: stored !== 'private' };
    }
    return {
      ok: false,
      level: current,
      changed: false,
      error: capability.reason,
      detail: describePrivacyReason(capability.reason, 'ru'),
    };
  }
  const token = getActiveSyncToken();
  if (!token) {
    return {
      ok: false,
      level: current,
      changed: false,
      error: 'no_token',
      detail: describePrivacyReason('no_token', 'ru'),
    };
  }
  const fetchImpl: FetchLike = opts.fetchImpl ?? ((input, init) => fetch(input, init));
  try {
    const resp = await fetchImpl(`${supabaseUrl()}/rest/v1/rpc/profile_privacy_set`, {
      method: 'POST',
      headers: rpcHeaders(token),
      body: JSON.stringify({ p_token: token, p_level: target }),
    });
    if (!resp.ok) {
      return { ok: false, level: current, changed: false, error: 'server', detail: await rpcText(resp) };
    }
    try {
      if (target !== stored) updateSection('system', { privacyLevel: target });
      syncPublicProfileCard(target);
    } catch {
      return {
        ok: false,
        level: current,
        changed: false,
        error: 'exception',
        detail: describePrivacyReason('exception', 'ru'),
      };
    }
    return { ok: true, level: target, changed: target !== current };
  } catch (err) {
    return {
      ok: false,
      level: current,
      changed: false,
      error: 'exception',
      detail: (err instanceof Error ? err.message : String(err)).slice(0, 200),
    };
  }
}

export interface PrivacyState {
  ok: boolean;
  serverBacked: boolean;
  level: ProfilePrivacyLevel;
  friendsAccepted: number;
  requestsIncoming: number;
  requestsOutgoing: number;
  error?: PrivacyCapabilityReason | 'server' | 'exception';
  detail?: string;
}

/** Прочитать состояние видимости/заявок с сервера (или честно вернуть локальное). */
export async function getPrivacyState(opts: PrivacyActionOptions = {}): Promise<PrivacyState> {
  const local = getLocalPrivacyPreference();
  const capability = getProfilePrivacyCapability();
  if (!capability.serverBacked) {
    return {
      ok: false,
      serverBacked: false,
      level: local,
      friendsAccepted: 0,
      requestsIncoming: 0,
      requestsOutgoing: 0,
      error: capability.reason,
      detail: describePrivacyReason(capability.reason, 'ru'),
    };
  }
  const token = getActiveSyncToken();
  if (!token) {
    return {
      ok: false,
      serverBacked: true,
      level: local,
      friendsAccepted: 0,
      requestsIncoming: 0,
      requestsOutgoing: 0,
      error: 'no_token',
      detail: describePrivacyReason('no_token', 'ru'),
    };
  }
  const fetchImpl: FetchLike = opts.fetchImpl ?? ((input, init) => fetch(input, init));
  try {
    const resp = await fetchImpl(`${supabaseUrl()}/rest/v1/rpc/profile_privacy_state`, {
      method: 'POST',
      headers: rpcHeaders(token),
      body: JSON.stringify({ p_token: token }),
    });
    if (!resp.ok) {
      return {
        ok: false,
        serverBacked: true,
        level: local,
        friendsAccepted: 0,
        requestsIncoming: 0,
        requestsOutgoing: 0,
        error: 'server',
        detail: await rpcText(resp),
      };
    }
    const raw = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
    if (
      !raw ||
      typeof raw !== 'object' ||
      (raw.level !== 'private' && raw.level !== 'friends' && raw.level !== 'public')
    ) {
      return {
        ok: false,
        serverBacked: true,
        level: local,
        friendsAccepted: 0,
        requestsIncoming: 0,
        requestsOutgoing: 0,
        error: 'server',
        detail: 'Некорректный ответ сервера видимости.',
      };
    }
    const level = normalizePrivacyLevel(raw.level);
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.trunc(v) : 0);
    try {
      if (level !== readStoredPrivacyPreference()) updateSection('system', { privacyLevel: level });
      syncPublicProfileCard(level);
    } catch {
      /* локальная запись — best effort */
    }
    return {
      ok: true,
      serverBacked: true,
      level,
      friendsAccepted: num(raw.friends_accepted),
      requestsIncoming: num(raw.requests_incoming),
      requestsOutgoing: num(raw.requests_outgoing),
    };
  } catch (err) {
    return {
      ok: false,
      serverBacked: true,
      level: local,
      friendsAccepted: 0,
      requestsIncoming: 0,
      requestsOutgoing: 0,
      error: 'exception',
      detail: (err instanceof Error ? err.message : String(err)).slice(0, 200),
    };
  }
}

export interface FriendActionOptions extends PrivacyActionOptions {}

export interface FriendActionResult {
  ok: boolean;
  status?: string;
  error?: PrivacyCapabilityReason | 'server' | 'exception' | 'self' | 'invalid_token';
  detail?: string;
}

/** Отправить заявку в друзья (RPC profile_friend_request). */
export async function sendFriendRequest(
  friendToken: string,
  opts: FriendActionOptions = {},
): Promise<FriendActionResult> {
  if (!isValidUserToken(friendToken)) {
    return { ok: false, error: 'invalid_token', detail: describePrivacyReason('invalid_token', 'ru') };
  }
  const capability = getProfilePrivacyCapability();
  if (!capability.serverBacked) {
    return { ok: false, error: capability.reason, detail: describePrivacyReason(capability.reason, 'ru') };
  }
  const token = getActiveSyncToken();
  if (!token) return { ok: false, error: 'no_token', detail: describePrivacyReason('no_token', 'ru') };
  if (friendToken === token) return { ok: false, error: 'self', detail: describePrivacyReason('self', 'ru') };
  const fetchImpl: FetchLike = opts.fetchImpl ?? ((input, init) => fetch(input, init));
  try {
    const resp = await fetchImpl(`${supabaseUrl()}/rest/v1/rpc/profile_friend_request`, {
      method: 'POST',
      headers: rpcHeaders(token),
      body: JSON.stringify({ p_token: token, p_friend: friendToken }),
    });
    if (!resp.ok) return { ok: false, error: 'server', detail: await rpcText(resp) };
    const status = (await resp.text().catch(() => '')).trim().replace(/^"|"$/g, '');
    return { ok: true, status: status || 'pending' };
  } catch (err) {
    return { ok: false, error: 'exception', detail: (err instanceof Error ? err.message : String(err)).slice(0, 200) };
  }
}

/** Ответить на входящую заявку (accept=true → accepted, иначе declined). */
export async function respondFriendRequest(
  friendToken: string,
  accept: boolean,
  opts: FriendActionOptions = {},
): Promise<FriendActionResult> {
  if (!isValidUserToken(friendToken)) {
    return { ok: false, error: 'invalid_token', detail: describePrivacyReason('invalid_token', 'ru') };
  }
  const capability = getProfilePrivacyCapability();
  if (!capability.serverBacked) {
    return { ok: false, error: capability.reason, detail: describePrivacyReason(capability.reason, 'ru') };
  }
  const token = getActiveSyncToken();
  if (!token) return { ok: false, error: 'no_token', detail: describePrivacyReason('no_token', 'ru') };
  const fetchImpl: FetchLike = opts.fetchImpl ?? ((input, init) => fetch(input, init));
  try {
    const resp = await fetchImpl(`${supabaseUrl()}/rest/v1/rpc/profile_friend_respond`, {
      method: 'POST',
      headers: rpcHeaders(token),
      body: JSON.stringify({ p_token: token, p_friend: friendToken, p_accept: accept === true }),
    });
    if (!resp.ok) return { ok: false, error: 'server', detail: await rpcText(resp) };
    const status = (await resp.text().catch(() => '')).trim().replace(/^"|"$/g, '');
    return { ok: true, status: status || (accept ? 'accepted' : 'declined') };
  } catch (err) {
    return { ok: false, error: 'exception', detail: (err instanceof Error ? err.message : String(err)).slice(0, 200) };
  }
}
