/**
 * cloud-kv-delta.test.ts — дельта-pull Supabase-транспорта:
 *  - версия манифеста совпала → ни одной строки user_kv не скачивается (steady state);
 *  - версия изменилась → качаются только ключи с другим отпечатком, удалённые выпадают;
 *  - ошибка докачки не фиксирует новую версию (следующий pull повторит);
 *  - RPC user_kv_sync ещё не применён (404/PGRST202) → откат на полный pull + пауза;
 *  - первый pull / opts.full → полный снимок и наполнение манифеста;
 *  - replaceKey/removeKey/removePrefix правят локальные отпечатки (нет эхо-докачки);
 *  - ядро не удаляет неизменившиеся IndexedDB-записи при дельта-строках (onRemoteKeys).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  _resetKvForTests,
  chunkValue,
  initKvSync,
  pullKvNow,
  spaceRevokedKey,
  type IdbAdapter,
  type KvPullOptions,
  type KvRow,
  type KvTransport,
} from '../cloud-kv';
import {
  DATA_SPACE_KEY,
  _resetDataSpaceCache,
  athleteSpaceId,
  emptyRegistry,
  serializeRegistry,
  setActiveSpace,
  upsertSpace,
} from '../data-space';
import { _resetSpaceTokensCache, ensureSpaceToken, markSpaceTokenMigrated } from '../space-tokens';

type DeltaState = Record<
  string,
  { version: string | null; keys: Record<string, string>; stale?: Record<string, number> }
>;

function makeRes(status: number, body: unknown): Response {
  const text = typeof body === 'string' ? body : JSON.stringify(body ?? null);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => (name.toLowerCase() === 'date' ? new Date(1_700_000_000_000).toUTCString() : null),
    },
    json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
    text: async () => text,
  } as unknown as Response;
}

interface FetchCall {
  url: URL;
  method: string;
  body: any;
  headers: Record<string, string>;
}

function installFetch(handler: (call: FetchCall) => Response | Promise<Response> | never) {
  const calls: FetchCall[] = [];
  const fn = vi.fn(async (input: any, init?: any) => {
    const url = new URL(String(input));
    const method = String(init?.method || 'GET').toUpperCase();
    let body: any = undefined;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    const headers = (init?.headers || {}) as Record<string, string>;
    const call: FetchCall = { url, method, body, headers };
    calls.push(call);
    return await handler(call);
  });
  vi.stubGlobal('fetch', fn);
  return { calls, fn };
}

function makeRows(token: string, key: string, value: string, tsMs: number): KvRow[] {
  const chunks = chunkValue(value);
  return chunks.map((c, i) => ({
    id: token,
    key,
    chunk_index: i,
    chunk_count: i === 0 ? chunks.length : 0,
    value: c,
    updated_at: new Date(tsMs).toISOString(),
  }));
}

async function loadTransport(url = 'https://x.supabase.co', key = 'anon') {
  vi.resetModules();
  vi.stubEnv('VITE_SUPABASE_URL', url);
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', key);
  const mod = await import('../cloud-kv');
  return { mod, transport: new mod.SupabaseKvTransport() };
}

function seedDelta(mod: { DELTA_STATE_KEY: string }, state: DeltaState): void {
  localStorage.setItem(mod.DELTA_STATE_KEY, JSON.stringify(state));
}

function readDelta(mod: { DELTA_STATE_KEY: string }): DeltaState {
  return JSON.parse(localStorage.getItem(mod.DELTA_STATE_KEY) || '{}');
}

function requestKind(call: FetchCall): string {
  if (call.url.pathname === '/rest/v1/rpc/user_kv_sync') return 'rpc';
  const key = call.url.searchParams.get('key');
  if (key && key.startsWith('eq.')) return `key:${key.slice(3)}`;
  if (key && key.startsWith('like.')) return `like:${key.slice(5)}`;
  return `${call.method}:table`;
}

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllEnvs();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('cloud-kv delta: SupabaseKvTransport', () => {
  it('версия совпала → только один дешёвый RPC, строки не скачиваются', async () => {
    const { mod, transport } = await loadTransport();
    seedDelta(mod, { tk_a: { version: 'v1', keys: { he_x: '1000:1:1', 'idb:labs_log:l1': '2000:1:1' } } });
    const { calls } = installFetch(() => makeRes(200, { same: true, version: 'v1' }));

    const rows: KvRow[] = [];
    let remoteKeys: string[] = [];
    let serverNow = 0;
    await transport.pull(
      'tk_a',
      (r) => rows.push(...r),
      (ms) => (serverNow = ms),
      { onRemoteKeys: (k) => (remoteKeys = k) },
    );

    expect(calls).toHaveLength(1);
    expect(calls[0].url.pathname).toBe('/rest/v1/rpc/user_kv_sync');
    expect(calls[0].method).toBe('POST');
    expect(calls[0].body).toEqual({ p_token: 'tk_a', p_known_version: 'v1' });
    expect(calls[0].headers['x-user-token']).toBe('tk_a');
    expect(rows).toEqual([]);
    expect(remoteKeys.slice().sort()).toEqual(['he_x', 'idb:labs_log:l1']);
    expect(serverNow).toBeGreaterThan(0);
    expect(readDelta(mod).tk_a).toEqual({ version: 'v1', keys: { he_x: '1000:1:1', 'idb:labs_log:l1': '2000:1:1' } });
  });

  it('версия изменилась → качаются только изменившиеся/новые ключи, удалённый выпадает', async () => {
    const { mod, transport } = await loadTransport();
    seedDelta(mod, {
      tk_a: {
        version: 'v1',
        keys: { he_same: '1000:1:1', he_big: '2000:1:1', he_gone: '3000:1:1' },
      },
    });
    const manifestV2 = { he_same: '1000:1:1', he_big: '2500:1:2', he_new: '4000:1:1' };
    const ts = 1_766_000_000_000;
    const { calls } = installFetch((call) => {
      if (call.url.pathname === '/rest/v1/rpc/user_kv_sync') {
        return makeRes(200, { same: false, version: 'v2', manifest: manifestV2 });
      }
      const kind = requestKind(call);
      if (kind === 'key:he_big') return makeRes(200, makeRows('tk_a', 'he_big', 'B'.repeat(150_000), ts));
      if (kind === 'key:he_new') return makeRes(200, makeRows('tk_a', 'he_new', 'new-value', ts));
      throw new Error(`неожиданный запрос ${call.url.toString()}`);
    });

    const rows: KvRow[] = [];
    let remoteKeys: string[] = [];
    await transport.pull('tk_a', (r) => rows.push(...r), undefined, { onRemoteKeys: (k) => (remoteKeys = k) });

    expect(calls.filter((c) => requestKind(c) === 'rpc')).toHaveLength(1);
    expect(calls.some((c) => requestKind(c) === 'key:he_same')).toBe(false);
    expect(calls.some((c) => requestKind(c) === 'key:he_big')).toBe(true);
    expect(calls.some((c) => requestKind(c) === 'key:he_new')).toBe(true);
    expect(new Set(rows.map((r) => r.key))).toEqual(new Set(['he_big', 'he_new']));
    expect(rows.filter((r) => r.key === 'he_big')).toHaveLength(2);
    expect(remoteKeys.slice().sort()).toEqual(['he_big', 'he_new', 'he_same']);
    expect(readDelta(mod).tk_a).toEqual({ version: 'v2', keys: manifestV2 });
  });

  it('сбой докачки строк не фиксирует новую версию — следующий pull повторит', async () => {
    const { mod, transport } = await loadTransport();
    seedDelta(mod, { tk_a: { version: 'v1', keys: { he_a: '1000:1:1' } } });
    installFetch((call) => {
      if (call.url.pathname === '/rest/v1/rpc/user_kv_sync') {
        return makeRes(200, { same: false, version: 'v2', manifest: { he_a: '2000:1:1' } });
      }
      return makeRes(500, { message: 'boom' });
    });

    let remoteKeysCalled = false;
    await expect(
      transport.pull('tk_a', () => undefined, undefined, { onRemoteKeys: () => (remoteKeysCalled = true) }),
    ).rejects.toThrow('pull failed: HTTP 500');
    expect(remoteKeysCalled).toBe(false);
    expect(readDelta(mod).tk_a).toEqual({ version: 'v1', keys: { he_a: '1000:1:1' } });
  });

  it('RPC ещё не применён (404 PGRST202) → манифест по метаданным (без value) + пауза', async () => {
    const { mod, transport } = await loadTransport();
    seedDelta(mod, { tk_a: { version: 'v1', keys: { he_old: '1000:1:1' } } });
    const tsOld = 1_700_000_000_000;
    const tsNew = 1_700_000_009_000;
    const snapshot = [...makeRows('tk_a', 'he_old', 'old', tsOld), ...makeRows('tk_a', 'he_new', 'new', tsNew)];
    const { calls } = installFetch((call) => {
      if (call.url.pathname === '/rest/v1/rpc/user_kv_sync') {
        return makeRes(404, { code: 'PGRST202', message: 'Could not find the function public.user_kv_sync' });
      }
      const keyParam = call.url.searchParams.get('key');
      if (keyParam && keyParam.startsWith('eq.')) {
        const key = keyParam.slice(3);
        return makeRes(
          200,
          snapshot.filter((r) => r.key === key),
        );
      }
      return makeRes(200, snapshot);
    });

    const rows1: KvRow[] = [];
    let remote1: string[] = [];
    await transport.pull('tk_a', (r) => rows1.push(...r), undefined, { onRemoteKeys: (k) => (remote1 = k) });
    expect(rows1.map((r) => r.key).sort()).toEqual(['he_new', 'he_old']);
    expect(remote1.slice().sort()).toEqual(['he_new', 'he_old']);
    const state1 = readDelta(mod).tk_a;
    expect(state1.version).toBe('v1');
    expect(state1.keys).toEqual({ he_old: `${tsOld}:1:1`, he_new: `${tsNew}:1:1` });
    expect(calls.filter((c) => requestKind(c) === 'rpc')).toHaveLength(1);
    expect(calls.filter((c) => requestKind(c) === 'GET:table')).toHaveLength(1);
    // Откат не скачивает колонку value по всем ключам (select=*) — только метаданные.
    const projection = calls.find((c) => requestKind(c) === 'GET:table');
    expect(projection?.url.searchParams.get('select')).toBe('key,chunk_index,chunk_count,updated_at');

    // В пределах паузы RPC не дёргаем — работаем по метаданным и не тянем строки без изменений.
    const before = calls.length;
    await transport.pull('tk_a', () => undefined);
    expect(calls.filter((c) => requestKind(c) === 'rpc')).toHaveLength(1);
    expect(calls.filter((c) => requestKind(c) === 'GET:table')).toHaveLength(2);
    expect(calls.slice(before).filter((c) => requestKind(c).startsWith('key:'))).toHaveLength(0);
  });

  it('неожиданный ответ RPC → безопасный откат на полный pull', async () => {
    const { mod, transport } = await loadTransport();
    seedDelta(mod, { tk_a: { version: 'v1', keys: { he_a: '1000:1:1' } } });
    const ts = 1_700_000_000_000;
    const { calls } = installFetch((call) => {
      if (call.url.pathname === '/rest/v1/rpc/user_kv_sync') return makeRes(200, { weird: true });
      return makeRes(200, makeRows('tk_a', 'he_a', 'val', ts));
    });
    const rows: KvRow[] = [];
    await transport.pull('tk_a', (r) => rows.push(...r));
    expect(rows.map((r) => r.key)).toEqual(['he_a']);
    expect(calls.some((c) => requestKind(c) === 'GET:table')).toBe(true);
    expect(readDelta(mod).tk_a).toEqual({ version: 'v1', keys: { he_a: `${ts}:1:1` } });
  });

  it('первый pull без дельта-состояния: полный снимок наполняет манифест, затем RPC', async () => {
    const { mod, transport } = await loadTransport();
    const ts = 1_700_000_000_000;
    const snapshot = makeRows('tk_a', 'he_a', 'value', ts);
    const manifest = { he_a: `${ts}:1:1` };
    const { calls } = installFetch((call) => {
      if (call.url.pathname === '/rest/v1/rpc/user_kv_sync') {
        return makeRes(200, { same: false, version: 'v1', manifest });
      }
      return makeRes(200, snapshot);
    });

    const rows1: KvRow[] = [];
    let remote1: string[] = [];
    await transport.pull('tk_a', (r) => rows1.push(...r), undefined, { onRemoteKeys: (k) => (remote1 = k) });
    expect(rows1.map((r) => r.key)).toEqual(['he_a']);
    expect(remote1).toEqual(['he_a']);
    expect(calls.filter((c) => requestKind(c) === 'rpc')).toHaveLength(0);
    expect(readDelta(mod).tk_a).toEqual({ version: null, keys: manifest });

    // Второй pull: версия null → RPC отдаёт манифест; отпечатки совпали → строки не нужны.
    const rows2: KvRow[] = [];
    await transport.pull('tk_a', (r) => rows2.push(...r));
    const rpc = calls.filter((c) => requestKind(c) === 'rpc');
    expect(rpc).toHaveLength(1);
    expect(rpc[0].body).toEqual({ p_token: 'tk_a', p_known_version: null });
    expect(rows2).toEqual([]);
    expect(calls.filter((c) => requestKind(c) === 'GET:table')).toHaveLength(1);
    expect(readDelta(mod).tk_a).toEqual({ version: 'v1', keys: manifest });
  });

  it('replaceKey предсказывает отпечаток → нет эхо-докачки своего ключа', async () => {
    const { mod, transport } = await loadTransport();
    const ts = 1_766_206_800_000;
    const fp = `${ts}:1:1`;
    seedDelta(mod, { tk_a: { version: 'v1', keys: { he_a: '1000:1:1' } } });
    const { calls } = installFetch((call) => {
      if (call.method === 'DELETE') return makeRes(204, null);
      if (call.method === 'POST' && call.url.pathname === '/rest/v1/user_kv') return makeRes(201, null);
      if (call.url.pathname === '/rest/v1/rpc/user_kv_sync') {
        return makeRes(200, { same: false, version: 'v2', manifest: { he_a: fp } });
      }
      throw new Error(`неожиданная докачка строк: ${call.url.toString()}`);
    });

    const rows = makeRows('tk_a', 'he_a', 'new-value', ts);
    await transport.replaceKey(rows);
    expect(readDelta(mod).tk_a.keys.he_a).toBe(fp);

    const pulled: KvRow[] = [];
    await transport.pull('tk_a', (r) => pulled.push(...r));
    expect(pulled).toEqual([]);
    expect(calls.some((c) => c.method === 'GET')).toBe(false);
    expect(readDelta(mod).tk_a).toEqual({ version: 'v2', keys: { he_a: fp } });
  });

  it('removeKey/removePrefix чистят локальные отпечатки', async () => {
    const { mod, transport } = await loadTransport();
    const P = 'he_ath_ivanov__';
    seedDelta(mod, {
      tk_a: {
        version: 'v1',
        keys: { he_a: '1000:1:1', [`${P}one`]: '1000:1:1', [`${P}two`]: '1000:1:1', he_keep: '1000:1:1' },
      },
    });
    installFetch(() => makeRes(204, null));

    await transport.removeKey('tk_a', 'he_a');
    expect(readDelta(mod).tk_a.keys.he_a).toBeUndefined();
    expect(readDelta(mod).tk_a.keys.he_keep).toBe('1000:1:1');

    await transport.removePrefix('tk_a', P);
    expect(readDelta(mod).tk_a.keys).toEqual({ he_keep: '1000:1:1' });
  });

  it('opts.full: полный снимок в обход дельты и без изменения дельта-состояния', async () => {
    const { mod, transport } = await loadTransport();
    const ts = 1_700_000_000_000;
    seedDelta(mod, { tk_a: { version: 'v1', keys: { he_old: '1000:1:1' } } });
    const { calls } = installFetch((call) => {
      if (call.url.pathname === '/rest/v1/rpc/user_kv_sync') throw new Error('RPC не должен вызываться');
      return makeRes(200, makeRows('tk_a', 'he_x', 'value', ts));
    });
    const rows: KvRow[] = [];
    await transport.pull('tk_a', (r) => rows.push(...r), undefined, { full: true });
    expect(rows.map((r) => r.key)).toEqual(['he_x']);
    expect(calls.some((c) => requestKind(c) === 'rpc')).toBe(false);
    // Служебный снимок для миграции/очистки не фиксирует отпечатки: иначе можно
    // потерять строки, которые ядро не применяло этим снимком.
    expect(readDelta(mod).tk_a).toEqual({ version: 'v1', keys: { he_old: '1000:1:1' } });
  });

  it('onDeferredCommit: версия сдвигается только после подтверждения apply', async () => {
    const { mod, transport } = await loadTransport();
    seedDelta(mod, { tk_a: { version: 'v1', keys: { he_a: '1000:1:1' } } });
    const ts = 1_700_000_000_000;
    installFetch((call) => {
      if (call.url.pathname === '/rest/v1/rpc/user_kv_sync') {
        return makeRes(200, { same: false, version: 'v2', manifest: { he_a: `${ts}:1:1` } });
      }
      return makeRes(200, makeRows('tk_a', 'he_a', 'changed', ts));
    });
    const deferred: Array<() => void> = [];
    const rows: KvRow[] = [];
    await transport.pull('tk_a', (r) => rows.push(...r), undefined, {
      onDeferredCommit: (fn) => deferred.push(fn),
    });
    expect(rows.map((r) => r.key)).toEqual(['he_a']);
    // До подтверждения apply — старое состояние (сбой ядра повторит доставку).
    expect(readDelta(mod).tk_a).toEqual({ version: 'v1', keys: { he_a: '1000:1:1' } });
    expect(deferred).toHaveLength(1);
    deferred[0]();
    expect(readDelta(mod).tk_a).toEqual({ version: 'v2', keys: { he_a: `${ts}:1:1` } });
  });

  it('skippedKeys: пропущенный ключ не фиксируется и доставляется повторно', async () => {
    const { mod, transport } = await loadTransport();
    const ts = 1_700_000_000_000;
    seedDelta(mod, {
      tk_a: { version: 'v1', keys: { he_home: '1000:1:1', he_other: '1000:1:1' } },
    });
    const manifestV2 = { he_home: `${ts}:1:1`, he_other: `${ts}:1:1` };
    const { calls } = installFetch((call) => {
      if (call.url.pathname === '/rest/v1/rpc/user_kv_sync') {
        if (call.body.p_known_version === 'v2') return makeRes(200, { same: true, version: 'v2' });
        return makeRes(200, { same: false, version: 'v2', manifest: manifestV2 });
      }
      if (requestKind(call) === 'key:he_home') return makeRes(200, makeRows('tk_a', 'he_home', 'new-home', ts));
      if (requestKind(call) === 'key:he_other') return makeRes(200, makeRows('tk_a', 'he_other', 'new-other', ts));
      throw new Error(`неожиданный запрос ${call.url.toString()}`);
    });

    const deferred: Array<(info?: { skippedKeys?: Iterable<string> }) => void> = [];
    const rows1: KvRow[] = [];
    await transport.pull('tk_a', (r) => rows1.push(...r), undefined, {
      onDeferredCommit: (fn) => deferred.push(fn),
    });
    expect(new Set(rows1.map((r) => r.key))).toEqual(new Set(['he_home', 'he_other']));
    deferred[0]({ skippedKeys: ['he_home'] });
    // he_home не применён ядром → отпечаток зафиксирован как stale; he_other применён.
    expect(readDelta(mod).tk_a).toEqual({
      version: 'v2',
      keys: manifestV2,
      stale: { he_home: 1 },
    });

    // Следующий pull: версия та же, но stale-ключ he_home доставляется повторно.
    const before = calls.length;
    const rows2: KvRow[] = [];
    await transport.pull('tk_a', (r) => rows2.push(...r));
    const second = calls.slice(before);
    expect(second.some((c) => requestKind(c) === 'key:he_home')).toBe(true);
    expect(second.some((c) => requestKind(c) === 'key:he_other')).toBe(false);
    expect(rows2.map((r) => r.key)).toEqual(['he_home']);
    expect(readDelta(mod).tk_a).toEqual({ version: 'v2', keys: manifestV2 });
  });

  it('skipKey: скрытый ключ не скачивается и помечается stale, затем докачивается при возврате', async () => {
    const { mod, transport } = await loadTransport();
    const ts = 1_700_000_000_000;
    seedDelta(mod, {
      tk_a: { version: 'v1', keys: { he_home: '1000:1:1', he_other: '1000:1:1' } },
    });
    const manifestV2 = { he_home: `${ts}:1:1`, he_other: `${ts}:1:1` };
    const { calls } = installFetch((call) => {
      if (call.url.pathname === '/rest/v1/rpc/user_kv_sync') {
        if (call.body.p_known_version === 'v2') return makeRes(200, { same: true, version: 'v2' });
        return makeRes(200, { same: false, version: 'v2', manifest: manifestV2 });
      }
      if (requestKind(call) === 'key:he_home') return makeRes(200, makeRows('tk_a', 'he_home', 'new-home', ts));
      if (requestKind(call) === 'key:he_other') return makeRes(200, makeRows('tk_a', 'he_other', 'new-other', ts));
      throw new Error(`неожиданный запрос ${call.url.toString()}`);
    });

    // В чужом пространстве: he_home скрыт skipKey — не скачивается, но помечен stale.
    const rows1: KvRow[] = [];
    await transport.pull('tk_a', (r) => rows1.push(...r), undefined, { skipKey: (k) => k === 'he_home' });
    expect(rows1.map((r) => r.key)).toEqual(['he_other']);
    expect(calls.some((c) => requestKind(c) === 'key:he_home')).toBe(false);
    expect(readDelta(mod).tk_a).toEqual({
      version: 'v2',
      keys: manifestV2,
      stale: { he_home: 1 },
    });

    // Вернулись домой: тот же RPC отвечает same, но stale-ключ докачивается.
    const before = calls.length;
    const rows2: KvRow[] = [];
    await transport.pull('tk_a', (r) => rows2.push(...r));
    const second = calls.slice(before);
    expect(second.some((c) => requestKind(c) === 'key:he_home')).toBe(true);
    expect(second.some((c) => requestKind(c) === 'key:he_other')).toBe(false);
    expect(rows2.map((r) => r.key)).toEqual(['he_home']);
    expect(readDelta(mod).tk_a).toEqual({ version: 'v2', keys: manifestV2 });
  });

  it('deferred commit не затирает отпечаток ключа, записанного локально во время pull', async () => {
    const { mod, transport } = await loadTransport();
    const ts1 = 1_700_000_000_000;
    const ts2 = 1_700_000_009_000;
    seedDelta(mod, { tk_a: { version: 'v1', keys: { he_a: '1000:1:1' } } });
    installFetch((call) => {
      if (call.url.pathname === '/rest/v1/rpc/user_kv_sync') {
        return makeRes(200, { same: false, version: 'v2', manifest: { he_a: `${ts1}:1:1` } });
      }
      if (call.method === 'DELETE' || call.method === 'POST') return makeRes(204, null);
      return makeRes(200, makeRows('tk_a', 'he_a', 'remote-a', ts1));
    });
    const deferred: Array<(info?: { skippedKeys?: Iterable<string> }) => void> = [];
    await transport.pull('tk_a', () => undefined, undefined, { onDeferredCommit: (fn) => deferred.push(fn) });
    // Пока pull не подтверждён, устройство успело записать свой ключ he_b.
    await transport.replaceKey(makeRows('tk_a', 'he_b', 'local-b', ts2));
    expect(readDelta(mod).tk_a.keys.he_b).toBe(`${ts2}:1:1`);
    deferred[0]();
    const st = readDelta(mod).tk_a;
    expect(st.version).toBe('v2');
    expect(st.keys).toEqual({ he_a: `${ts1}:1:1`, he_b: `${ts2}:1:1` });
  });

  it('keyFingerprint: микросекунды в updated_at отбрасываются как floor в SQL', async () => {
    const { mod, transport } = await loadTransport();
    const rawTs = '2026-12-20T05:00:00.123456+00:00';
    const row: KvRow = {
      id: 'tk_a',
      key: 'he_a',
      chunk_index: 0,
      chunk_count: 1,
      value: 'v',
      updated_at: rawTs,
    };
    installFetch(() => makeRes(200, [row]));
    await transport.pull('tk_a', () => undefined);
    expect(Date.parse(rawTs)).toBe(Date.UTC(2026, 11, 20, 5, 0, 0, 123));
    expect(readDelta(mod).tk_a.keys.he_a).toBe(`${Date.parse(rawTs)}:1:1`);
  });

  it('stale: безнадёжно пропускаемый ключ перестают докачивать после лимита попыток', async () => {
    const { mod, transport } = await loadTransport();
    const ts = 1_700_000_000_000;
    seedDelta(mod, { tk_a: { version: 'v1', keys: { he_a: '1000:1:1' } } });
    const { calls } = installFetch((call) => {
      if (call.url.pathname === '/rest/v1/rpc/user_kv_sync') {
        if (call.body.p_known_version === 'v2') return makeRes(200, { same: true, version: 'v2' });
        return makeRes(200, { same: false, version: 'v2', manifest: { he_a: `${ts}:1:1` } });
      }
      return makeRes(200, makeRows('tk_a', 'he_a', 'value', ts));
    });
    const keyCalls = () => calls.filter((c) => requestKind(c) === 'key:he_a').length;
    for (let i = 0; i < 12; i++) {
      const deferred: Array<(info?: { skippedKeys?: Iterable<string> }) => void> = [];
      await transport.pull('tk_a', () => undefined, undefined, {
        onDeferredCommit: (fn) => deferred.push(fn),
      });
      for (const fn of deferred) fn({ skippedKeys: ['he_a'] });
    }
    const st = readDelta(mod).tk_a;
    expect(st.stale).toBeUndefined();
    expect(st.version).toBe('v2');
    expect(keyCalls()).toBeLessThanOrEqual(11);
    const before = keyCalls();
    await transport.pull('tk_a', () => undefined);
    expect(keyCalls()).toBe(before);
  });

  it('DELTA_STATE_KEY исключён из синхронизации', async () => {
    const { mod } = await loadTransport();
    expect(mod.isKvExcludedKey(mod.DELTA_STATE_KEY)).toBe(true);
  });
});

describe('cloud-kv delta: ядро с onRemoteKeys', () => {
  class FakeIdb implements IdbAdapter {
    stores = new Map<string, Map<string, any>>();
    constructor() {
      for (const s of ['labs_log', 'course_log', 'workout_log', 'training_log', 'cardio_sessions']) {
        this.stores.set(s, new Map());
      }
    }
    async getAll(store: string) {
      return [...(this.stores.get(store)?.values() || [])];
    }
    async get(store: string, id: string) {
      return this.stores.get(store)?.get(String(id));
    }
    async put(store: string, rec: any) {
      this.stores.get(store)!.set(String(rec.id), rec);
    }
    async delete(store: string, id: string) {
      this.stores.get(store)!.delete(String(id));
    }
    has(store: string, id: string) {
      return this.stores.get(store)!.has(String(id));
    }
  }

  class HintTransport implements KvTransport {
    rows: KvRow[] = [];
    remoteKeys: string[] = [];
    perToken?: Record<string, { rows: KvRow[]; keys: string[] }>;
    replaceCalls: string[] = [];
    removeCalls: string[] = [];
    commitsApplied = 0;
    commitInfos: string[][] = [];
    pullOpts: KvPullOptions[] = [];
    async pull(
      token: string,
      onRows: (rows: KvRow[]) => void,
      onServerNow?: (ms: number) => void,
      opts?: KvPullOptions,
    ): Promise<void> {
      if (opts) this.pullOpts.push(opts);
      onServerNow?.(Date.now());
      const bucket = this.perToken?.[token];
      onRows(bucket ? bucket.rows : this.rows);
      opts?.onRemoteKeys?.(bucket ? bucket.keys : this.remoteKeys);
      opts?.onDeferredCommit?.((info) => {
        this.commitsApplied++;
        this.commitInfos.push([...(info?.skippedKeys ?? [])]);
      });
    }
    async replaceKey(rows: KvRow[]): Promise<void> {
      this.replaceCalls.push(rows[0]?.key || '');
    }
    async removeKey(_token: string, key: string): Promise<void> {
      this.removeCalls.push(key);
    }
    keepAlivePush(): void {
      /* no-op */
    }
  }

  beforeEach(() => {
    _resetKvForTests();
    _resetDataSpaceCache();
    _resetSpaceTokensCache();
    localStorage.clear();
  });

  it('дельта-строки без изменений + полный onRemoteKeys не удаляют локальные записи IndexedDB', async () => {
    const t = new HintTransport();
    const idb = new FakeIdb();
    const ts = 1_700_000_000_000;
    t.rows = [
      ...makeRows('tk_test', 'he_profile_v2', '{"name":"A"}', ts),
      ...makeRows('tk_test', 'idb:labs_log:lab1', JSON.stringify({ id: 'lab1', code: 'HGB', value: 150 }), ts),
      ...makeRows('tk_test', 'idb:course_log:c1', JSON.stringify({ id: 'c1', substance: 'test' }), ts),
    ];
    t.remoteKeys = ['he_profile_v2', 'idb:labs_log:lab1', 'idb:course_log:c1'];

    await initKvSync('tg_123', { transport: t, token: 'tk_test', flushDelayMs: 20, idbAdapter: idb });
    expect(idb.has('labs_log', 'lab1')).toBe(true);
    expect(idb.has('course_log', 'c1')).toBe(true);
    expect(t.replaceCalls).toHaveLength(0);
    expect(t.commitsApplied).toBe(1); // ядро подтвердило apply отложенной фиксации

    // Следующий цикл — дельта без изменившихся строк: полный список ключей сообщён отдельно.
    t.rows = [];
    const applied = await pullKvNow();
    expect(applied).toBe(0);
    expect(idb.has('labs_log', 'lab1')).toBe(true);
    expect(idb.has('course_log', 'c1')).toBe(true);
    expect(t.removeCalls).toHaveLength(0);
    expect(t.replaceCalls).toHaveLength(0);

    // Запись реально исчезла из облака (выпала из onRemoteKeys) → удаляется локально.
    t.remoteKeys = ['he_profile_v2', 'idb:labs_log:lab1'];
    await pullKvNow();
    expect(idb.has('course_log', 'c1')).toBe(false);
    expect(idb.has('labs_log', 'lab1')).toBe(true);
  });

  it('в пространстве атлета домашние ключи не применяются и помечаются skipped для дельты', async () => {
    const TRAINER = 'tk_' + '1'.repeat(48);
    const SPACE_TOKEN = 'tk_' + '2'.repeat(48);
    const SID = athleteSpaceId('ivanov');
    const reg = upsertSpace(emptyRegistry(), { id: SID, athleteId: 'ivanov', label: 'Иван' }).registry;
    localStorage.setItem(DATA_SPACE_KEY, serializeRegistry(setActiveSpace(reg, SID)));
    ensureSpaceToken(SID, { token: SPACE_TOKEN, role: 'coach', label: 'Иван' });
    markSpaceTokenMigrated(SID, '2026-11-06T10:00:00.000Z');

    const t = new HintTransport();
    const ts = 1_700_000_000_000;
    t.perToken = {
      [TRAINER]: {
        rows: makeRows(TRAINER, 'he_profile_v2', '{"name":"coach"}', ts),
        keys: ['he_profile_v2'],
      },
      [SPACE_TOKEN]: { rows: [], keys: [] },
    };
    localStorage.setItem('he_profile_v2', '{"name":"old"}');

    await initKvSync('tg_1', {
      transport: t,
      token: TRAINER,
      flushDelayMs: 20,
      idbAdapter: new FakeIdb(),
    });
    expect(localStorage.getItem('he_profile_v2')).toBe('{"name":"old"}');
    expect(t.commitInfos.some((keys) => keys.includes('he_profile_v2'))).toBe(true);

    // skipKey скрывает только домашние LS-ключи: IndexedDB и маркеры отзыва не трогает.
    const optsWithSkip = t.pullOpts.find((o) => o.skipKey);
    expect(optsWithSkip?.skipKey?.('he_profile_v2')).toBe(true);
    expect(optsWithSkip?.skipKey?.('he_theme')).toBe(false);
    expect(optsWithSkip?.skipKey?.('idb:labs_log:lab1')).toBe(false);
    expect(optsWithSkip?.skipKey?.(`idb:${SID}:training_log:w1`)).toBe(false);
    expect(optsWithSkip?.skipKey?.(spaceRevokedKey(SID))).toBe(false);
  });

  it('необработанный маркер отзыва остаётся skipped в дельте (повторится)', async () => {
    const t = new HintTransport();
    const ts = 1_700_000_000_000;
    const markerKey = spaceRevokedKey(athleteSpaceId('ghost'));
    t.rows = makeRows('tk_test', markerKey, '1', ts);
    t.remoteKeys = [markerKey];
    await initKvSync('tg_123', {
      transport: t,
      token: 'tk_test',
      flushDelayMs: 20,
      idbAdapter: new FakeIdb(),
    });
    expect(t.commitInfos.some((keys) => keys.includes(markerKey))).toBe(true);
  });
});
