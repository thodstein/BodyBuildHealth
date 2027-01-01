import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cloud = vi.hoisted(() => ({ configured: true, token: 'tk_test' as string | null }));
const app = vi.hoisted(() => ({ native: false, desktop: false }));

vi.mock('../cloud-kv', () => ({
  isKvCloudConfigured: () => cloud.configured,
  getActiveSyncToken: () => cloud.token,
}));
vi.mock('../app-platform', () => ({ isNativeApp: () => app.native, isDesktopApp: () => app.desktop }));

import {
  WEB_PUSH_PREFS_KEY,
  WEB_PUSH_SYNC_MIN_INTERVAL_MS,
  WEB_PUSH_SYNC_SIG_KEY,
  _resetWebPushForTests,
  clearWebPushJobs,
  describeWebPushReason,
  disableWebPush,
  enableWebPush,
  getWebPushCapability,
  getWebPushPrefs,
  isWebPushEnabled,
  syncWebPushJobs,
  urlBase64ToUint8Array,
} from '../web-push';

const okResp = () =>
  ({
    ok: true,
    status: 200,
    text: async () => '',
    json: async () => ({}),
  }) as unknown as Response;

function installBrowserStubs() {
  vi.stubGlobal('PushManager', function PushManager() {});
  vi.stubGlobal('Notification', {
    permission: 'granted',
    requestPermission: vi.fn(async () => 'granted'),
  });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { register: vi.fn(async () => ({ pushManager: {} })), getRegistration: vi.fn(async () => undefined) },
  });
}

function makeSubscription(endpoint = 'https://push.example/sub-1') {
  return {
    endpoint,
    getKey: (name: string) => (name === 'p256dh' ? new Uint8Array([1, 2, 3]).buffer : new Uint8Array([4, 5]).buffer),
    unsubscribe: vi.fn(async () => true),
  };
}

async function enableForSync() {
  const sub = makeSubscription();
  const reg = {
    pushManager: { getSubscription: vi.fn(async () => sub), subscribe: vi.fn(async () => sub) },
  } as unknown as ServiceWorkerRegistration;
  const res = await enableWebPush({ registration: reg, fetchImpl: vi.fn(async () => okResp()) });
  expect(res.ok).toBe(true);
  return { sub, reg };
}

beforeEach(() => {
  localStorage.clear();
  cloud.configured = true;
  cloud.token = 'tk_test';
  app.native = false;
  app.desktop = false;
  vi.stubEnv('VITE_SUPABASE_URL', 'https://proj.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
  vi.stubEnv('VITE_WEB_PUSH_PUBLIC_KEY', 'BPublicKeyTestValue');
  installBrowserStubs();
});
afterEach(() => {
  _resetWebPushForTests();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('web-push: capability и env-гейты', () => {
  it('без VAPID ключа — no-config (без имитации)', () => {
    vi.stubEnv('VITE_WEB_PUSH_PUBLIC_KEY', '');
    const cap = getWebPushCapability();
    expect(cap.supported).toBe(false);
    expect(cap.reason).toBe('no-config');
    expect(cap.hasVapidKey).toBe(false);
  });

  it('native (APK) — native; нет токена — no-token', () => {
    app.native = true;
    expect(getWebPushCapability()).toMatchObject({ supported: false, reason: 'native' });
    app.native = false;
    cloud.token = null;
    expect(getWebPushCapability()).toMatchObject({ supported: false, reason: 'no-token' });
    cloud.token = 'tk_test';
    expect(getWebPushCapability()).toMatchObject({ supported: true, reason: 'ok' });
  });

  it('D-29: Windows desktop — причина desktop (SW снимается), контрол не предлагается', () => {
    app.desktop = true;
    const cap = getWebPushCapability();
    expect(cap).toMatchObject({ supported: false, reason: 'desktop' });
    expect(describeWebPushReason('desktop', cap, 'ru')).toMatch(/Планировщик/);
    expect(describeWebPushReason('desktop', cap, 'en')).toMatch(/Task Scheduler/);
    app.desktop = false;
    expect(getWebPushCapability()).toMatchObject({ supported: true, reason: 'ok' });
  });

  it('urlBase64ToUint8Array декодирует base64url', () => {
    expect(Array.from(urlBase64ToUint8Array('AQID'))).toEqual([1, 2, 3]);
  });

  it('describeWebPushReason даёт RU/EN тексты', () => {
    const cap = getWebPushCapability();
    expect(describeWebPushReason('no-config', cap, 'ru')).toContain('VAPID');
    expect(describeWebPushReason('native', cap, 'en')).toContain('APK');
  });
});

describe('web-push: enable / sync / disable', () => {
  it('D-29: enableWebPush на Windows desktop отказывает с причиной desktop и не зовёт сеть', async () => {
    app.desktop = true;
    const fetchImpl = vi.fn(async () => okResp());
    const res = await enableWebPush({ fetchImpl });
    expect(res).toMatchObject({ ok: false, error: 'desktop' });
    expect(res.detail).toMatch(/Планировщик/);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(isWebPushEnabled()).toBe(false);
    app.desktop = false;
  });

  it('enableWebPush регистрирует подписку через RPC и сохраняет prefs', async () => {
    const sub = makeSubscription();
    const reg = {
      pushManager: { getSubscription: vi.fn(async () => null), subscribe: vi.fn(async () => sub) },
    } as unknown as ServiceWorkerRegistration;
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return okResp();
    });
    const res = await enableWebPush({ registration: reg, fetchImpl });
    expect(res.ok).toBe(true);
    expect(isWebPushEnabled()).toBe(true);
    expect(getWebPushPrefs().endpoint).toBe(sub.endpoint);
    expect(calls[0].url).toBe('https://proj.supabase.co/rest/v1/rpc/web_push_register');
    const body = JSON.parse(String(calls[0].init?.body));
    expect(body.p_token).toBe('tk_test');
    expect(body.p_endpoint).toBe(sub.endpoint);
    expect(body.p_p256dh).toBe('AQID');
    expect(body.p_auth).toBe('BAU');
    expect((calls[0].init?.headers as Record<string, string>)['x-user-token']).toBe('tk_test');
  });

  it('syncWebPushJobs загружает только будущие уникальные задания; без включения — skipped', async () => {
    const now = 1_800_000_000_000;
    expect(await syncWebPushJobs([{ key: 'k', title: 'T', body: 'B', atMs: now + 1000 }])).toMatchObject({
      ok: false,
      skipped: 'disabled',
    });
    const sub = makeSubscription();
    const reg = {
      pushManager: { getSubscription: vi.fn(async () => sub), subscribe: vi.fn(async () => sub) },
    } as unknown as ServiceWorkerRegistration;
    const fetchImpl = vi.fn(async () => okResp());
    await enableWebPush({ registration: reg, fetchImpl });
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const syncFetch = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return okResp();
    });
    const res = await syncWebPushJobs(
      [
        { key: 'a', title: 'Утро', body: '1', atMs: now + 60_000 },
        { key: 'a', title: 'Дубль', body: 'dup', atMs: now + 60_000 },
        { key: 'past', title: 'Прошло', body: 'x', atMs: now - 1 },
        { key: 'b', title: 'День', body: '2', atMs: now + 120_000 },
      ],
      { fetchImpl: syncFetch, now },
    );
    expect(res).toEqual({ ok: true, uploaded: 2 });
    expect(calls[0].url).toContain('/rpc/web_push_sync_jobs');
    const body = JSON.parse(String(calls[0].init?.body));
    expect(body.p_jobs.map((j: { job_key: string }) => j.job_key)).toEqual(['a', 'b']);
    expect(getWebPushPrefs().lastSyncAt).toBe(now);
  });

  it('disableWebPush отписывает браузер, вызывает RPC и чистит prefs', async () => {
    const sub = makeSubscription('https://push.example/sub-2');
    const reg = {
      pushManager: { getSubscription: vi.fn(async () => sub), subscribe: vi.fn(async () => sub) },
    } as unknown as ServiceWorkerRegistration;
    const enableFetch = vi.fn(async () => okResp());
    await enableWebPush({ registration: reg, fetchImpl: enableFetch });
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return okResp();
    });
    const res = await disableWebPush({ registration: reg, fetchImpl });
    expect(res.ok).toBe(true);
    expect(sub.unsubscribe).toHaveBeenCalled();
    expect(calls[0].url).toContain('/rpc/web_push_unregister');
    expect(JSON.parse(String(calls[0].init?.body)).p_endpoint).toBe(sub.endpoint);
    expect(isWebPushEnabled()).toBe(false);
    expect(localStorage.getItem(WEB_PUSH_PREFS_KEY)).toContain('"enabled":false');
  });

  it('clearWebPushJobs отправляет пустой p_jobs при включённом web push', async () => {
    const sub = makeSubscription();
    const reg = {
      pushManager: { getSubscription: vi.fn(async () => sub), subscribe: vi.fn(async () => sub) },
    } as unknown as ServiceWorkerRegistration;
    await enableWebPush({ registration: reg, fetchImpl: vi.fn(async () => okResp()) });
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const res = await clearWebPushJobs({
      fetchImpl: vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        return okResp();
      }),
    });
    expect(res).toMatchObject({ ok: true, uploaded: 0 });
    expect(calls[0].url).toContain('/rpc/web_push_sync_jobs');
    expect(JSON.parse(String(calls[0].init?.body)).p_jobs).toEqual([]);
  });

  it('disableWebPush: сбой RPC/браузера возвращает ошибку, а не ложный успех', async () => {
    const sub = makeSubscription();
    const reg = {
      pushManager: { getSubscription: vi.fn(async () => sub), subscribe: vi.fn(async () => sub) },
    } as unknown as ServiceWorkerRegistration;
    await enableWebPush({ registration: reg, fetchImpl: vi.fn(async () => okResp()) });
    const failFetch = vi.fn(
      async () => ({ ok: false, status: 402, text: async () => 'egress quota' }) as unknown as Response,
    );
    const res = await disableWebPush({ registration: reg, fetchImpl: failFetch });
    expect(res).toMatchObject({ ok: false, error: 'server' });
    expect(res.detail).toContain('402');
    // Браузерная подписка уже снята — локально выключено, но ошибка сервера честно возвращена.
    expect(isWebPushEnabled()).toBe(false);

    // Браузерная отписка не удалась и RPC упал — enabled остаётся для повтора.
    await enableWebPush({ registration: reg, fetchImpl: vi.fn(async () => okResp()) });
    const badSub = {
      ...makeSubscription(),
      unsubscribe: vi.fn(async () => {
        throw new Error('boom');
      }),
    };
    const badReg = {
      pushManager: { getSubscription: vi.fn(async () => badSub), subscribe: vi.fn(async () => badSub) },
    } as unknown as ServiceWorkerRegistration;
    const res2 = await disableWebPush({ registration: badReg, fetchImpl: failFetch });
    expect(res2.ok).toBe(false);
    expect(isWebPushEnabled()).toBe(true);
  });

  it('enableWebPush при отказе сервера возвращает server и не включает prefs', async () => {
    const sub = makeSubscription();
    const reg = {
      pushManager: { getSubscription: vi.fn(async () => sub), subscribe: vi.fn(async () => sub) },
    } as unknown as ServiceWorkerRegistration;
    const fetchImpl = vi.fn(
      async () => ({ ok: false, status: 402, text: async () => 'egress quota' }) as unknown as Response,
    );
    const res = await enableWebPush({ registration: reg, fetchImpl });
    expect(res).toMatchObject({ ok: false, error: 'server' });
    expect(res.detail).toContain('402');
    expect(isWebPushEnabled()).toBe(false);
  });
});

describe('web-push: дедупликация sync по подписи', () => {
  it('идентичный payload не переотправляется до интервала, изменённый — отправляется', async () => {
    const now = 1_800_000_000_000;
    await enableForSync();
    const fetchImpl = vi.fn(async () => okResp());
    const jobs = [
      { key: 'a', title: 'Утро', body: '1', atMs: now + 60_000 },
      { key: 'b', title: 'День', body: '2', atMs: now + 120_000 },
    ];
    expect(await syncWebPushJobs(jobs, { fetchImpl, now })).toEqual({ ok: true, uploaded: 2 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    expect(await syncWebPushJobs(jobs, { fetchImpl, now: now + 1000 })).toEqual({ ok: true, uploaded: 0 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const changed = [
      { key: 'a', title: 'Утро!', body: '1', atMs: now + 60_000 },
      { key: 'b', title: 'День', body: '2', atMs: now + 120_000 },
    ];
    expect(await syncWebPushJobs(changed, { fetchImpl, now: now + 2000 })).toEqual({ ok: true, uploaded: 2 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('идентичный payload после WEB_PUSH_SYNC_MIN_INTERVAL_MS (и при откате времени) отправляется снова', async () => {
    const now = 1_800_000_000_000;
    await enableForSync();
    const fetchImpl = vi.fn(async () => okResp());
    const jobs = [{ key: 'a', title: 'Утро', body: '1', atMs: now + 10 * 60_000 }];
    expect(await syncWebPushJobs(jobs, { fetchImpl, now })).toEqual({ ok: true, uploaded: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const later = now + WEB_PUSH_SYNC_MIN_INTERVAL_MS + 1;
    expect(await syncWebPushJobs(jobs, { fetchImpl, now: later })).toEqual({ ok: true, uploaded: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    // Часы ушли назад — запись считается устаревшей, payload загружается снова.
    expect(await syncWebPushJobs(jobs, { fetchImpl, now: later - 10 })).toEqual({ ok: true, uploaded: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('смена токена синхронизации не считается тем же payload (scope подписи)', async () => {
    const now = 1_800_000_000_000;
    await enableForSync();
    const fetchImpl = vi.fn(async () => okResp());
    const jobs = [{ key: 'a', title: 'Утро', body: '1', atMs: now + 60_000 }];
    expect(await syncWebPushJobs(jobs, { fetchImpl, now })).toEqual({ ok: true, uploaded: 1 });
    expect(await syncWebPushJobs(jobs, { fetchImpl, now: now + 1000 })).toEqual({ ok: true, uploaded: 0 });
    cloud.token = 'tk_other';
    expect(await syncWebPushJobs(jobs, { fetchImpl, now: now + 2000 })).toEqual({ ok: true, uploaded: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    cloud.token = 'tk_test';
  });

  it('успешный clearWebPushJobs сбрасывает подпись и тот же payload загружается заново', async () => {
    const now = 1_800_000_000_000;
    await enableForSync();
    const syncFetch = vi.fn(async () => okResp());
    const jobs = [{ key: 'a', title: 'Утро', body: '1', atMs: now + 60_000 }];
    expect(await syncWebPushJobs(jobs, { fetchImpl: syncFetch, now })).toEqual({ ok: true, uploaded: 1 });
    expect(localStorage.getItem(WEB_PUSH_SYNC_SIG_KEY)).not.toBeNull();

    expect(await clearWebPushJobs({ fetchImpl: vi.fn(async () => okResp()) })).toMatchObject({ ok: true, uploaded: 0 });
    expect(localStorage.getItem(WEB_PUSH_SYNC_SIG_KEY)).toBeNull();

    expect(await syncWebPushJobs(jobs, { fetchImpl: syncFetch, now: now + 1000 })).toEqual({ ok: true, uploaded: 1 });
    expect(syncFetch).toHaveBeenCalledTimes(2);
  });
});
