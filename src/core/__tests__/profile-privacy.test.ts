import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cloud = vi.hoisted(() => ({ configured: true, token: 'tk_owner' as string | null }));
const pm = vi.hoisted(() => ({ level: 'private' as string }));

vi.mock('../cloud-kv', () => ({
  isKvCloudConfigured: () => cloud.configured,
  getActiveSyncToken: () => cloud.token,
}));
vi.mock('../profile-manager', () => ({
  getProfile: () => ({
    name: 'Test User',
    settings: { system: { privacyLevel: pm.level }, goals: { primaryGoal: 'cut' } },
  }),
  updateSection: (_section: string, patch: { privacyLevel?: string }) => {
    if (patch.privacyLevel) pm.level = patch.privacyLevel;
    return {};
  },
}));

import {
  describePrivacyReason,
  getLocalPrivacyPreference,
  getPrivacyState,
  getProfilePrivacyCapability,
  normalizePrivacyLevel,
  PROFILE_PRIVACY_LEVELS,
  respondFriendRequest,
  sendFriendRequest,
  setPrivacyLevel,
} from '../profile-privacy';

const okJson = (data: unknown) =>
  ({ ok: true, status: 200, json: async () => data, text: async () => JSON.stringify(data) }) as unknown as Response;

beforeEach(() => {
  pm.level = 'private';
  cloud.configured = true;
  cloud.token = 'tk_owner';
  vi.stubEnv('VITE_PROFILE_PRIVACY_SERVER', '');
  vi.stubEnv('VITE_SUPABASE_URL', 'https://proj.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('profile-privacy: capability и решения', () => {
  it('по умолчанию серверный режим выключен: доступен только private, friends/public отклоняются честно', async () => {
    expect(normalizePrivacyLevel('public')).toBe('public');
    expect(normalizePrivacyLevel('x')).toBe('private');
    expect(getLocalPrivacyPreference()).toBe('private');
    expect(getProfilePrivacyCapability()).toEqual({
      serverBacked: false,
      enforceable: ['private'],
      reason: 'server_disabled',
    });
    const denied = await setPrivacyLevel('friends');
    expect(denied).toMatchObject({ ok: false, changed: false, error: 'server_disabled', level: 'private' });
    expect(pm.level).toBe('private');
    const priv = await setPrivacyLevel('private');
    expect(priv).toMatchObject({ ok: true, level: 'private', changed: false });
    expect(PROFILE_PRIVACY_LEVELS.map((l) => l.id)).toEqual(['private', 'friends', 'public']);
    expect(describePrivacyReason('server_disabled', 'en')).toContain('friends/public');
  });

  it('флаг VITE_PROFILE_PRIVACY_SERVER=1 + облако + токен включают серверный путь', async () => {
    vi.stubEnv('VITE_PROFILE_PRIVACY_SERVER', '1');
    expect(getProfilePrivacyCapability()).toEqual({
      serverBacked: true,
      enforceable: ['private', 'friends', 'public'],
      reason: 'ok',
    });
    cloud.token = null;
    expect(getProfilePrivacyCapability().reason).toBe('no_token');
    cloud.token = 'tk_owner';
  });

  it('setPrivacyLevel: RPC profile_privacy_set, затем локальная настройка; ошибка сервера не меняет уровень', async () => {
    vi.stubEnv('VITE_PROFILE_PRIVACY_SERVER', '1');
    const calls: Array<{ url: string; body: Record<string, unknown>; headers: Record<string, string> }> = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({
        url,
        body: JSON.parse(String(init?.body || '{}')),
        headers: (init?.headers || {}) as Record<string, string>,
      });
      return okJson('friends');
    });
    const res = await setPrivacyLevel('friends', { fetchImpl });
    expect(res).toMatchObject({ ok: true, level: 'friends', changed: true });
    expect(pm.level).toBe('friends');
    expect(calls[0].url).toBe('https://proj.supabase.co/rest/v1/rpc/profile_privacy_set');
    expect(calls[0].body).toEqual({ p_token: 'tk_owner', p_level: 'friends' });
    expect(calls[0].headers['x-user-token']).toBe('tk_owner');

    const failFetch = vi.fn(
      async () => ({ ok: false, status: 403, text: async () => 'forbidden' }) as unknown as Response,
    );
    const fail = await setPrivacyLevel('public', { fetchImpl: failFetch });
    expect(fail).toMatchObject({ ok: false, error: 'server', level: 'friends' });
    expect(pm.level).toBe('friends');
  });

  it('getPrivacyState парсит jsonb и синхронизирует локальный уровень', async () => {
    vi.stubEnv('VITE_PROFILE_PRIVACY_SERVER', '1');
    const fetchImpl = vi.fn(async () =>
      okJson({ level: 'public', friends_accepted: 2, requests_incoming: 1, requests_outgoing: 3 }),
    );
    const state = await getPrivacyState({ fetchImpl });
    expect(state).toMatchObject({
      ok: true,
      serverBacked: true,
      level: 'public',
      friendsAccepted: 2,
      requestsIncoming: 1,
      requestsOutgoing: 3,
    });
    expect(pm.level).toBe('public');
  });

  it('без сервера getPrivacyState возвращает локальное состояние с причиной', async () => {
    const state = await getPrivacyState();
    expect(state).toMatchObject({ ok: false, serverBacked: false, level: 'private', error: 'server_disabled' });
  });

  it('friend graph: запрос/ответ идут через RPC с валидацией токена и self', async () => {
    vi.stubEnv('VITE_PROFILE_PRIVACY_SERVER', '1');
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init?.body || '{}')) });
      return {
        ok: true,
        status: 200,
        text: async () => (url.endsWith('profile_friend_request') ? 'pending' : 'accepted'),
      } as unknown as Response;
    });
    expect(await sendFriendRequest('bad', { fetchImpl })).toMatchObject({ ok: false, error: 'invalid_token' });
    expect(await sendFriendRequest('tk_owner', { fetchImpl })).toMatchObject({ ok: false, error: 'self' });
    const sent = await sendFriendRequest('tk_friend', { fetchImpl });
    expect(sent).toEqual({ ok: true, status: 'pending' });
    expect(calls[0].url).toContain('/rpc/profile_friend_request');
    expect(calls[0].body).toEqual({ p_token: 'tk_owner', p_friend: 'tk_friend' });

    const answered = await respondFriendRequest('tk_friend', true, { fetchImpl });
    expect(answered).toEqual({ ok: true, status: 'accepted' });
    expect(calls[1].url).toContain('/rpc/profile_friend_respond');
    expect(calls[1].body).toEqual({ p_token: 'tk_owner', p_friend: 'tk_friend', p_accept: true });
  });

  it('без сервера friend graph отклоняется с причиной', async () => {
    expect(await sendFriendRequest('tk_friend')).toMatchObject({ ok: false, error: 'server_disabled' });
    expect(await respondFriendRequest('tk_friend', true)).toMatchObject({ ok: false, error: 'server_disabled' });
  });

  it('устаревший локальный friends/public без сервера показывается как private и мигрирует', async () => {
    pm.level = 'friends';
    expect(getLocalPrivacyPreference()).toBe('private');
    const fixed = await setPrivacyLevel('private');
    expect(fixed).toMatchObject({ ok: true, level: 'private', changed: true });
    expect(pm.level).toBe('private');
  });

  it('публичная карточка пишется только для friends/public и удаляется для private; битый ответ не затирает уровень', async () => {
    localStorage.clear();
    vi.stubEnv('VITE_PROFILE_PRIVACY_SERVER', '1');
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith('profile_privacy_set')) return okJson('friends');
      return okJson('friends');
    });
    const res = await setPrivacyLevel('friends', { fetchImpl });
    expect(res.ok).toBe(true);
    const card = JSON.parse(localStorage.getItem('he_public_profile_v1') || 'null');
    expect(card).toMatchObject({ version: 1, name: 'Test User', goal: 'cut', units: 'metric' });

    const badState = vi.fn(
      async () => ({ ok: true, status: 200, json: async () => ({ level: 'alien' }) }) as unknown as Response,
    );
    const state = await getPrivacyState({ fetchImpl: badState });
    expect(state).toMatchObject({ ok: false, error: 'server', level: 'friends' });
    expect(pm.level).toBe('friends');

    const back = vi.fn(async () => okJson('private'));
    await setPrivacyLevel('private', { fetchImpl: back });
    expect(pm.level).toBe('private');
    expect(localStorage.getItem('he_public_profile_v1')).toBeNull();
  });
});
