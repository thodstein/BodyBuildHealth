import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ARM_CLUB_DISPLAY_NAME_MAX,
  armClubServerAcceptInvite,
  armClubServerConfigured,
  armClubServerCreate,
  armClubServerInviteCreate,
  armClubServerInviteRevoke,
  armClubServerInvitesList,
  armClubServerLeave,
  armClubServerMemberRemove,
  armClubServerMemberSetRole,
  armClubServerMembers,
  armClubServerRpc,
  armClubServerSetDisplayName,
  mapArmClubServerError,
  normalizeArmClubDisplayName,
  normalizeArmClubServerInvites,
  normalizeArmClubServerMembers,
  type ArmClubServerErrorCode,
} from '../arm-club-server.engine';
import { clearLinkedTgToken, saveLinkedTgToken } from '../../../core/cloud-kv';

const URL_BASE = 'https://x.supabase.co';
const ANON = 'anon-key-test';
const TOKEN = 'tk_' + 'a'.repeat(48);

function jsonResponse(body: unknown, status = 200): Response {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
    json: async () => JSON.parse(text),
  } as unknown as Response;
}

function textOnlyResponse(body: string, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
  } as unknown as Response;
}

function jsonOnlyResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

interface FetchCall {
  url: string;
  init?: RequestInit;
}

function installFetch(resp: Response | (() => Response)) {
  const calls: FetchCall[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return typeof resp === 'function' ? resp() : resp;
  });
  vi.stubGlobal('fetch', fn);
  return { calls, fn };
}

function parseBody(init?: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init?.body ?? '{}'));
}

beforeEach(() => {
  localStorage.clear();
  clearLinkedTgToken();
  vi.stubEnv('VITE_SUPABASE_URL', URL_BASE);
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', ANON);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  clearLinkedTgToken();
  localStorage.clear();
});

describe('arm-club-server: конфигурация и env-гейты', () => {
  it('armClubServerConfigured: нужны env (URL+anon) и токен синхронизации', () => {
    expect(armClubServerConfigured()).toBe(false);
    saveLinkedTgToken(TOKEN);
    expect(armClubServerConfigured()).toBe(true);
    vi.stubEnv('VITE_SUPABASE_URL', '');
    expect(armClubServerConfigured()).toBe(false);
    vi.stubEnv('VITE_SUPABASE_URL', URL_BASE);
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    expect(armClubServerConfigured()).toBe(false);
  });

  it('нет токена → no_token без вызова fetch', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const res = await armClubServerMembers();
    expect(res).toEqual({ ok: false, code: 'no_token' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('env не настроено → server / cloud not configured без вызова fetch', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const res = await armClubServerMembers({ token: TOKEN });
    expect(res).toEqual({ ok: false, code: 'server', error: 'cloud not configured' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('URL с хвостовыми слэшами нормализуется', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co///');
    const { calls } = installFetch(jsonResponse([]));
    const res = await armClubServerMembers({ token: TOKEN });
    expect(res.ok).toBe(true);
    expect(calls[0].url).toBe('https://x.supabase.co/rest/v1/rpc/arm_club_members_list');
  });
});

describe('arm-club-server: RPC-вызовы, заголовки и тело', () => {
  it('armClubServerCreate: POST /rpc/arm_club_create, заголовки с x-user-token и тело p_club_id/p_display_name', async () => {
    const { calls } = installFetch(jsonResponse([{ club_id: 'forearm-lab', member_id: 'm-owner', role: 'owner' }]));
    const res = await armClubServerCreate(' forearm-lab ', ' Forearm Lab ', { token: TOKEN });
    expect(res).toEqual({
      ok: true,
      data: { clubId: 'forearm-lab', memberId: 'm-owner', role: 'owner' },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${URL_BASE}/rest/v1/rpc/arm_club_create`);
    expect(calls[0].init?.method).toBe('POST');
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers.apikey).toBe(ANON);
    expect(headers.Authorization).toBe(`Bearer ${ANON}`);
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['x-user-token']).toBe(TOKEN);
    expect(parseBody(calls[0].init)).toEqual({ p_club_id: 'forearm-lab', p_display_name: 'Forearm Lab' });
  });

  it('armClubServerAcceptInvite: тело p_code (без имени) и нормализация display_name', async () => {
    const { calls } = installFetch(
      jsonResponse([{ club_id: 'forearm-lab', member_id: 'm-new', role: 'athlete', display_name: 'Новый атлет' }]),
    );
    const res = await armClubServerAcceptInvite(' INV-123 ', { token: TOKEN });
    expect(res).toEqual({
      ok: true,
      data: { clubId: 'forearm-lab', memberId: 'm-new', role: 'athlete', displayName: 'Новый атлет' },
    });
    expect(calls[0].url).toBe(`${URL_BASE}/rest/v1/rpc/arm_club_accept_invite`);
    // Старое поведение: без имени p_display_name не отправляется (совместимость со старым сервером).
    expect(parseBody(calls[0].init)).toEqual({ p_code: 'INV-123' });
  });

  it('armClubServerAcceptInvite: необязательное имя (2-й аргумент-строка) → p_display_name trim/≤40', async () => {
    const { calls } = installFetch(
      jsonResponse([{ club_id: 'forearm-lab', member_id: 'm-new', role: 'athlete', display_name: 'Новый' }]),
    );
    const long = '  ' + 'Я'.repeat(60) + '  ';
    const res = await armClubServerAcceptInvite('INV-123', long, { token: TOKEN });
    expect(res.ok).toBe(true);
    expect(parseBody(calls[0].init)).toEqual({
      p_code: 'INV-123',
      p_display_name: 'Я'.repeat(ARM_CLUB_DISPLAY_NAME_MAX),
    });
    expect(calls[0].init?.headers).toMatchObject({ 'x-user-token': TOKEN });
  });

  it('armClubServerMembers: тело {} и нормализация строк v2 (is_self/caller_role)', async () => {
    const { calls } = installFetch(
      jsonResponse([
        {
          club_id: 'forearm-lab',
          member_id: 'm-1',
          role: 'owner',
          display_name: 'Иван',
          joined_at: '2026-12-28T10:00:00Z',
          is_self: true,
          caller_role: 'owner',
        },
        {
          club_id: 'forearm-lab',
          member_id: 'm-2',
          role: 'athlete',
          display_name: 'Пётр',
          joined_at: '2026-12-28T10:05:00Z',
          is_self: false,
          caller_role: 'owner',
        },
        { club_id: 'forearm-lab', member_id: '', role: 'athlete' },
        { club_id: 'forearm-lab', member_id: 'm-3', role: 'superadmin' },
      ]),
    );
    const res = await armClubServerMembers({ token: TOKEN });
    expect(res).toEqual({
      ok: true,
      data: [
        {
          clubId: 'forearm-lab',
          memberId: 'm-1',
          role: 'owner',
          displayName: 'Иван',
          joinedAt: '2026-12-28T10:00:00Z',
          isSelf: true,
          callerRole: 'owner',
        },
        {
          clubId: 'forearm-lab',
          memberId: 'm-2',
          role: 'athlete',
          displayName: 'Пётр',
          joinedAt: '2026-12-28T10:05:00Z',
          isSelf: false,
          callerRole: 'owner',
        },
      ],
    });
    expect(calls[0].url).toBe(`${URL_BASE}/rest/v1/rpc/arm_club_members_list`);
    expect(parseBody(calls[0].init)).toEqual({});
  });

  it('armClubServerMembers: старая форма без v2-полей не падает → isSelf=false, callerRole=null', async () => {
    installFetch(
      jsonResponse([
        {
          club_id: 'forearm-lab',
          member_id: 'm-1',
          role: 'owner',
          display_name: 'Иван',
          joined_at: '2026-12-28T10:00:00Z',
        },
      ]),
    );
    const res = await armClubServerMembers({ token: TOKEN });
    expect(res).toEqual({
      ok: true,
      data: [
        {
          clubId: 'forearm-lab',
          memberId: 'm-1',
          role: 'owner',
          displayName: 'Иван',
          joinedAt: '2026-12-28T10:00:00Z',
          isSelf: false,
          callerRole: null,
        },
      ],
    });
  });

  it('armClubServerInviteCreate: роль/ttl в теле, ttl по умолчанию 24, ответ code/expires_at', async () => {
    const { calls } = installFetch(jsonResponse([{ code: 'INV-123', expires_at: '2027-01-01T00:00:00Z' }]));
    const res = await armClubServerInviteCreate('forearm-lab', 'coach', 48, { token: TOKEN });
    expect(res).toEqual({ ok: true, data: { code: 'INV-123', expiresAt: '2027-01-01T00:00:00Z' } });
    expect(calls[0].url).toBe(`${URL_BASE}/rest/v1/rpc/arm_club_invite_create`);
    expect(parseBody(calls[0].init)).toEqual({
      p_club_id: 'forearm-lab',
      p_role: 'coach',
      p_ttl_hours: 48,
    });

    const second = installFetch(jsonResponse([{ code: 'INV-456', expires_at: '2027-01-02T00:00:00Z' }]));
    await armClubServerInviteCreate('forearm-lab', 'viewer', undefined, { token: TOKEN });
    expect(parseBody(second.calls[0].init)).toEqual({
      p_club_id: 'forearm-lab',
      p_role: 'viewer',
      p_ttl_hours: 24,
    });
  });

  it('armClubServerInviteRevoke / MemberSetRole / MemberRemove: boolean-скаляры и аргументы', async () => {
    const inv = installFetch(jsonResponse(true));
    expect(await armClubServerInviteRevoke('INV-123', { token: TOKEN })).toEqual({ ok: true, data: true });
    expect(inv.calls[0].url).toBe(`${URL_BASE}/rest/v1/rpc/arm_club_invite_revoke`);
    expect(parseBody(inv.calls[0].init)).toEqual({ p_code: 'INV-123' });

    const setRole = installFetch(jsonResponse(false));
    expect(await armClubServerMemberSetRole('m-2', 'coach', { token: TOKEN })).toEqual({
      ok: true,
      data: false,
    });
    expect(setRole.calls[0].url).toBe(`${URL_BASE}/rest/v1/rpc/arm_club_member_set_role`);
    expect(parseBody(setRole.calls[0].init)).toEqual({ p_member_id: 'm-2', p_role: 'coach' });

    const remove = installFetch(jsonResponse(true));
    expect(await armClubServerMemberRemove('m-2', { token: TOKEN })).toEqual({ ok: true, data: true });
    expect(remove.calls[0].url).toBe(`${URL_BASE}/rest/v1/rpc/arm_club_member_remove`);
    expect(parseBody(remove.calls[0].init)).toEqual({ p_member_id: 'm-2' });
  });

  it('armClubServerLeave: integer-скаляр и отбрасывание нечислового ответа', async () => {
    const ok = installFetch(jsonResponse(2));
    expect(await armClubServerLeave({ token: TOKEN })).toEqual({ ok: true, data: 2 });
    expect(ok.calls[0].url).toBe(`${URL_BASE}/rest/v1/rpc/arm_club_leave`);

    installFetch(jsonResponse('nope'));
    expect(await armClubServerLeave({ token: TOKEN })).toMatchObject({ ok: false, code: 'bad_response' });

    installFetch(jsonResponse([1, 2]));
    expect(await armClubServerLeave({ token: TOKEN })).toMatchObject({ ok: false, code: 'bad_response' });
  });

  it('неожиданная форма успешного ответа → bad_response', async () => {
    installFetch(jsonResponse([{ club_id: 'c', member_id: 'm', role: 'wizard' }]));
    expect(await armClubServerCreate('c', 'C', { token: TOKEN })).toMatchObject({
      ok: false,
      code: 'bad_response',
    });
    installFetch(jsonResponse([]));
    expect(await armClubServerCreate('c', 'C', { token: TOKEN })).toMatchObject({
      ok: false,
      code: 'bad_response',
    });
    installFetch(jsonResponse({ not: 'array' }));
    expect(await armClubServerMembers({ token: TOKEN })).toMatchObject({ ok: false, code: 'bad_response' });
    installFetch(jsonResponse([{ expires_at: 'x' }]));
    expect(await armClubServerInviteCreate('c', 'coach', 24, { token: TOKEN })).toMatchObject({
      ok: false,
      code: 'bad_response',
    });
    installFetch(jsonResponse('yes'));
    expect(await armClubServerInviteRevoke('code', { token: TOKEN })).toMatchObject({
      ok: false,
      code: 'bad_response',
    });
  });

  it('поддерживает fetchImpl из opts (без глобального fetch) и токен из сохранённой привязки', async () => {
    saveLinkedTgToken(TOKEN);
    const calls: FetchCall[] = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return jsonResponse([]);
    }) as unknown as typeof fetch;
    const res = await armClubServerMembers({ fetchImpl });
    expect(res.ok).toBe(true);
    expect((calls[0].init?.headers as Record<string, string>)['x-user-token']).toBe(TOKEN);
  });
});

describe('arm-club-server: mapArmClubServerError', () => {
  it('известные сообщения сервера → коды (регистронезависимо)', () => {
    const cases: Array<[string, ArmClubServerErrorCode]> = [
      ['invalid caller token', 'invalid_token'],
      ['INVALID CALLER TOKEN', 'invalid_token'],
      ['invalid club id', 'invalid_club'],
      ['club already exists', 'club_exists'],
      ['invite is invalid or expired', 'invite_invalid'],
      ['invalid invite code', 'invite_invalid'],
      ['owner role cannot be changed by invite', 'role_forbidden'],
      ['owner role cannot be changed', 'role_forbidden'],
      ['invalid role', 'invalid_role'],
      ['invalid ttl', 'invalid_ttl'],
      ['invalid_display_name', 'invalid_display_name'],
      ['INVALID DISPLAY NAME', 'invalid_display_name'],
      ['forbidden', 'forbidden'],
      ['invalid_program_id', 'invalid_program_id'],
      ['invalid program id', 'invalid_program'],
      ['invalid stars', 'invalid_stars'],
      ['rate_limited', 'rate_limited'],
      ['rate limited', 'rate_limited'],
      ['something totally unknown', 'server'],
      ['', 'server'],
    ];
    for (const [message, code] of cases) {
      expect(mapArmClubServerError(message), message).toBe(code);
    }
  });

  it('HTTP 400 с JSON {message} → mapped code и error; HTTP 500 без message → server', async () => {
    installFetch(jsonResponse({ message: 'club already exists' }, 400));
    const conflict = await armClubServerCreate('c', 'C', { token: TOKEN });
    expect(conflict).toMatchObject({ ok: false, code: 'club_exists', error: 'club already exists' });

    installFetch(jsonResponse({ message: 'forbidden' }, 403));
    expect(await armClubServerMemberRemove('m-1', { token: TOKEN })).toMatchObject({
      ok: false,
      code: 'forbidden',
    });

    installFetch(jsonResponse({ message: 'owner role cannot be changed by invite' }, 400));
    expect(await armClubServerMemberSetRole('m-1', 'coach', { token: TOKEN })).toMatchObject({
      ok: false,
      code: 'role_forbidden',
    });

    installFetch(jsonResponse({ message: 'invite is invalid or expired' }, 400));
    expect(await armClubServerAcceptInvite('bad', { token: TOKEN })).toMatchObject({
      ok: false,
      code: 'invite_invalid',
    });

    installFetch(jsonResponse({}, 500));
    const five = await armClubServerMembers({ token: TOKEN });
    expect(five).toMatchObject({ ok: false, code: 'server', error: 'HTTP 500' });

    installFetch(textOnlyResponse('oops', 502));
    expect(await armClubServerMembers({ token: TOKEN })).toMatchObject({
      ok: false,
      code: 'server',
      error: 'oops',
    });

    // Ответ только с json() (без text()) тоже разбирается.
    installFetch(jsonOnlyResponse({ message: 'invalid caller token' }, 401));
    expect(await armClubServerMembers({ token: TOKEN })).toMatchObject({
      ok: false,
      code: 'invalid_token',
    });
  });

  it('сетевое исключение → network; битый JSON на успехе → bad_response; пустое тело → bad_response', async () => {
    installFetch(() => {
      throw new Error('offline');
    });
    const net = await armClubServerMembers({ token: TOKEN });
    expect(net).toMatchObject({ ok: false, code: 'network', error: 'offline' });

    installFetch(textOnlyResponse('{not json', 200));
    expect(await armClubServerMembers({ token: TOKEN })).toMatchObject({ ok: false, code: 'bad_response' });

    installFetch(textOnlyResponse('', 200));
    expect(await armClubServerMembers({ token: TOKEN })).toMatchObject({ ok: false, code: 'bad_response' });
  });

  it('armClubServerRpc экспортирован: явная ошибка invalid club id маппится в invalid_club', async () => {
    installFetch(jsonResponse({ message: 'invalid club id' }, 400));
    const res = await armClubServerRpc('arm_club_create', { p_club_id: '' }, { token: TOKEN });
    expect(res).toMatchObject({ ok: false, code: 'invalid_club', error: 'invalid club id' });
  });
});

describe('arm-club-server: normalizeArmClubServerMembers', () => {
  it('snake_case → camelCase, отбрасывает невалидные строки, обрезает строки, приводит роль к нижнему регистру', () => {
    const longName = 'x'.repeat(200);
    const raw = [
      null,
      'str',
      [],
      { club_id: 'c1', member_id: 'm1', role: 'OWNER', display_name: '  Иван  ', joined_at: ' 2026-12-28T10:00:00Z ' },
      { club_id: '', member_id: 'm2', role: 'athlete' },
      { club_id: 'c1', role: 'athlete' },
      { club_id: 'c1', member_id: 'm3', role: 'admin' },
      { club_id: 'c1', member_id: 'm4', role: 'athlete', display_name: longName },
    ];
    const out = normalizeArmClubServerMembers(raw);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({
      clubId: 'c1',
      memberId: 'm1',
      role: 'owner',
      displayName: 'Иван',
      joinedAt: '2026-12-28T10:00:00Z',
      isSelf: false,
      callerRole: null,
    });
    expect(out[1]).toEqual({
      clubId: 'c1',
      memberId: 'm4',
      role: 'athlete',
      displayName: 'x'.repeat(80),
      joinedAt: '',
      isSelf: false,
      callerRole: null,
    });
    expect(normalizeArmClubServerMembers(null)).toEqual([]);
    expect(normalizeArmClubServerMembers({})).toEqual([]);
  });

  it('v2-поля: is_self true/строка и caller_role (валидная роль → роль, мусор → null)', () => {
    const out = normalizeArmClubServerMembers([
      { club_id: 'c1', member_id: 'm1', role: 'coach', is_self: true, caller_role: 'COACH' },
      { club_id: 'c1', member_id: 'm2', role: 'athlete', is_self: 'true', caller_role: 'wizard' },
      { club_id: 'c1', member_id: 'm3', role: 'viewer', is_self: 'nope', caller_role: 42 },
    ]);
    expect(out.map((m) => [m.memberId, m.isSelf, m.callerRole])).toEqual([
      ['m1', true, 'coach'],
      ['m2', true, null],
      ['m3', false, null],
    ]);
  });
});

describe('arm-club-server v2: invites_list, set_display_name, display name', () => {
  it('armClubServerInvitesList: RPC без аргументов, нормализация строк, без токенов', async () => {
    const { calls } = installFetch(
      jsonResponse([
        {
          club_id: 'forearm-lab',
          code: 'ABCDEF123456',
          role: 'athlete',
          created_at: '2026-12-28T10:00:00Z',
          expires_at: '2026-12-29T10:00:00Z',
        },
        { club_id: 'forearm-lab', code: 'short', role: 'viewer' },
        { club_id: 'forearm-lab', code: 'ABCDEF999999', role: 'owner' },
        { club_id: '', code: 'ABCDEF777777', role: 'coach' },
      ]),
    );
    const res = await armClubServerInvitesList({ token: TOKEN });
    expect(res).toEqual({
      ok: true,
      data: [
        {
          clubId: 'forearm-lab',
          code: 'ABCDEF123456',
          role: 'athlete',
          createdAt: '2026-12-28T10:00:00Z',
          expiresAt: '2026-12-29T10:00:00Z',
        },
      ],
    });
    expect(calls[0].url).toBe(`${URL_BASE}/rest/v1/rpc/arm_club_invites_list`);
    expect(parseBody(calls[0].init)).toEqual({});
    expect(calls[0].init?.headers).toMatchObject({ 'x-user-token': TOKEN });
    // В ответе нет токенов (даже если сервер их прислал — нормализатор их не берёт).
    expect(JSON.stringify(res.data)).not.toContain('tk_');
    expect(JSON.stringify(res.data)).not.toContain('created_by_token');
  });

  it('armClubServerInvitesList: не-массив → bad_response', async () => {
    installFetch(jsonResponse({ not: 'array' }));
    expect(await armClubServerInvitesList({ token: TOKEN })).toMatchObject({ ok: false, code: 'bad_response' });
  });

  it('armClubServerSetDisplayName: пустое/пробельное имя → invalid_display_name без сети', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    expect(await armClubServerSetDisplayName('   ', { token: TOKEN })).toEqual({
      ok: false,
      code: 'invalid_display_name',
    });
    expect(await armClubServerSetDisplayName('\u0007\u0000', { token: TOKEN })).toEqual({
      ok: false,
      code: 'invalid_display_name',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('armClubServerSetDisplayName: POST p_display_name (trim/≤40), boolean-ответ', async () => {
    const { calls } = installFetch(jsonResponse(true));
    const res = await armClubServerSetDisplayName('  ' + 'И'.repeat(50) + '  ', { token: TOKEN });
    expect(res).toEqual({ ok: true, data: true });
    expect(calls[0].url).toBe(`${URL_BASE}/rest/v1/rpc/arm_club_set_display_name`);
    expect(parseBody(calls[0].init)).toEqual({ p_display_name: 'И'.repeat(40) });

    installFetch(jsonResponse(false));
    expect(await armClubServerSetDisplayName('Иван', { token: TOKEN })).toEqual({ ok: true, data: false });

    installFetch(jsonResponse({ message: 'invalid_display_name' }, 400));
    expect(await armClubServerSetDisplayName('Иван', { token: TOKEN })).toMatchObject({
      ok: false,
      code: 'invalid_display_name',
    });
  });

  it('normalizeArmClubDisplayName: trim, без управляющих символов (C0/DEL/C1), ≤40', () => {
    expect(normalizeArmClubDisplayName('  Иван  ')).toBe('Иван');
    expect(normalizeArmClubDisplayName('a\u0000b\tc\nd')).toBe('abcd');
    // C1 \u0080–\u009f — сервер v2 считает их [[:cntrl:]] (invalid_display_name), поэтому
    // клиент обязан вычищать их локально (иначе локальная проверка пройдёт, а сервер откажет).
    expect(normalizeArmClubDisplayName('a\u0080b\u0085c\u009fd')).toBe('abcd');
    expect(normalizeArmClubDisplayName('\u0085\u009b')).toBe('');
    expect(normalizeArmClubDisplayName('x'.repeat(100))).toBe('x'.repeat(40));
    expect(normalizeArmClubDisplayName('   ')).toBe('');
    expect(normalizeArmClubDisplayName(null)).toBe('');
    expect(normalizeArmClubDisplayName(42)).toBe('');
  });

  it('arm-club-server v2: create нормализует имя по правилам v2 (trim, ≤40, без C0/DEL/C1)', async () => {
    const long = '  ' + 'Я'.repeat(60) + '  ';
    const { calls } = installFetch(jsonResponse([{ club_id: 'forearm-lab', member_id: 'm-owner', role: 'owner' }]));
    const res = await armClubServerCreate('forearm-lab', long, { token: TOKEN });
    expect(res.ok).toBe(true);
    expect(parseBody(calls[0].init)).toEqual({
      p_club_id: 'forearm-lab',
      p_display_name: 'Я'.repeat(ARM_CLUB_DISPLAY_NAME_MAX),
    });

    // Управляющие C1/DEL/C0 не уходят на сервер (v2 ответил бы invalid_display_name).
    const c1 = installFetch(jsonResponse([{ club_id: 'forearm-lab', member_id: 'm-owner', role: 'owner' }]));
    await armClubServerCreate('forearm-lab', 'Иван\u0085\u009f\u007f\u0000', { token: TOKEN });
    const c1Body = parseBody(c1.calls[0].init);
    expect(c1Body).toEqual({ p_club_id: 'forearm-lab', p_display_name: 'Иван' });
    expect(JSON.stringify(c1Body)).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/);

    // Имя только из C1 символов нормализуется в пустое (как «имя не задано»), без управляющих байтов.
    const onlyC1 = installFetch(jsonResponse([{ club_id: 'forearm-lab', member_id: 'm-owner', role: 'owner' }]));
    await armClubServerCreate('forearm-lab', '\u0085\u009b', { token: TOKEN });
    expect(parseBody(onlyC1.calls[0].init)).toEqual({ p_club_id: 'forearm-lab', p_display_name: '' });
  });

  it('arm-club-server v2: rename отклоняет имя только из C1-символов локально, без сети', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    expect(await armClubServerSetDisplayName('\u0085\u009b', { token: TOKEN })).toEqual({
      ok: false,
      code: 'invalid_display_name',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('normalizeArmClubServerInvites: null/мусор → пусто', () => {
    expect(normalizeArmClubServerInvites(null)).toEqual([]);
    expect(normalizeArmClubServerInvites({})).toEqual([]);
    expect(normalizeArmClubServerInvites([null, 'x', [], { club_id: 'c1' }])).toEqual([]);
  });

  it('armClubServerAcceptInvite: 2-й аргумент opts остаётся совместимым (токен берётся из opts)', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse([{ club_id: 'c', member_id: 'm', role: 'athlete', display_name: '' }]),
    ) as unknown as typeof fetch;
    const res = await armClubServerAcceptInvite('INV-123', { token: TOKEN, fetchImpl });
    expect(res.ok).toBe(true);
  });
});
