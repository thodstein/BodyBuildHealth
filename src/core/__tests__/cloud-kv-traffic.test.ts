/**
 * cloud-kv-traffic.test.ts — защита от повторной перегрузки Supabase одним и тем же:
 *  - кэши/производные ключи (OFF, retail, workout, snapshots, crash, widget-fallback)
 *    не синхронизируются и не создают dirty при записи;
 *  - removeItem несуществующего ключа не создаёт удаление в облаке;
 *  - keepalive-пара pagehide/beforeunload шлёт строки один раз;
 *  - параллельные pull не дублируют запросы (single-flight);
 *  - focus/online/visibility склеиваются, hidden не тянет, интервал затухает;
 *  - фоновый pull троттлит чужие токены пространств (ростер тренера);
 *  - откат при недоступном RPC: манифест без колонки value, докачка только
 *    изменившихся ключей, пауза переживает перезапуск;
 *  - replaceKey делает один POST вместо DELETE+POST и чистит только хвост чанков.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  CHUNK_SIZE,
  _resetKvForTests,
  flushKvKeepAlive,
  flushKvNow,
  forcePushAllKv,
  getKvSyncState,
  initKvSync,
  isKvExcludedKey,
  pullKvNow,
  type IdbAdapter,
  type KvRow,
  type KvTransport,
} from '../cloud-kv';
import {
  DATA_SPACE_KEY,
  HOME_SPACE_ID,
  _resetDataSpaceCache,
  athleteSpaceId,
  emptyRegistry,
  serializeRegistry,
  setActiveSpace,
  upsertSpace,
} from '../data-space';
import { _resetSpaceTokensCache, ensureSpaceToken, markSpaceTokenMigrated } from '../space-tokens';

class TrafficTransport implements KvTransport {
  pullCalls: string[] = [];
  rows: KvRow[] = [];
  pullDelayMs = 0;
  replaceCalls: string[] = [];
  replaceAttempts = 0;
  failReplaces = 0;
  removeCalls: string[] = [];
  keepAliveCalls = 0;
  keepAliveRows: KvRow[] = [];
  pullGate: Promise<void> | null = null;

  async pull(token: string, onRows: (rows: KvRow[]) => void, onServerNow?: (ms: number) => void): Promise<void> {
    this.pullCalls.push(token);
    if (this.pullGate) await this.pullGate;
    if (this.pullDelayMs > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, this.pullDelayMs));
    }
    onServerNow?.(Date.now());
    onRows(this.rows);
  }

  async replaceKey(rows: KvRow[]): Promise<void> {
    this.replaceAttempts += 1;
    if (this.failReplaces > 0) {
      this.failReplaces -= 1;
      throw new Error('HTTP 402');
    }
    this.replaceCalls.push(rows[0]?.key || '');
  }

  async removeKey(_token: string, key: string): Promise<void> {
    this.removeCalls.push(key);
  }

  keepAlivePush(rows: KvRow[]): void {
    this.keepAliveCalls += 1;
    this.keepAliveRows = rows;
  }
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function initCore(transport: TrafficTransport, extra: Record<string, unknown> = {}) {
  return initKvSync('tg_1', {
    transport,
    token: 'tk_trainer',
    flushDelayMs: 5,
    pullIntervalMs: 100_000,
    ...extra,
  });
}

beforeEach(() => {
  _resetKvForTests();
  _resetDataSpaceCache();
  _resetSpaceTokensCache();
  localStorage.clear();
});

afterEach(() => {
  _resetKvForTests();
  _resetDataSpaceCache();
  _resetSpaceTokensCache();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('cloud-kv: кэши не синхронизируются (анти-эгресс)', () => {
  it('производные/кэширующие ключи исключены, реальные данные — нет', () => {
    const excluded = [
      'he_retail_search_cache_v2',
      'he_off_cache',
      'he_workout_progress_cache',
      'he_workout_stats_cache',
      'he_profile_snapshots_v1',
      'he_crash_reports',
      'he_search_history',
      'he_training_planning_track',
      'he_widget_fallback_queue',
      'he_widget_fallback_training',
      'he_sync_delta_rpc_until_v1',
      'he_web_push_v1',
      'he_web_push_sync_sig_v1',
      // физический вид ключа пространства атлета тоже исключён
      'he_ath_asp_a1_x__he_off_cache',
    ];
    for (const key of excluded) expect(isKvExcludedKey(key), key).toBe(true);
    for (const key of ['he_profile_v2', 'he_weight_log', 'he_workout_log_v2', 'he_nutrition_diary_v2']) {
      expect(isKvExcludedKey(key), key).toBe(false);
    }
  });

  it('запись кэша не создаёт dirty и не уходит в облако; реальный ключ уходит', async () => {
    const transport = new TrafficTransport();
    await initCore(transport);

    localStorage.setItem('he_off_cache', '{"4600":{"name":"x"}}');
    localStorage.setItem('he_retail_search_cache_v2', '{"milk":{"items":[]}}');
    localStorage.setItem('he_profile_snapshots_v1', '[{"version":1}]');
    localStorage.setItem('he_widget_fallback_queue', '[{"type":"water"}]');
    await flushKvNow();
    expect(transport.replaceCalls).toEqual([]);

    localStorage.setItem('he_profile_v2', '{"name":"A"}');
    await flushKvNow();
    expect(transport.replaceCalls).toEqual(['he_profile_v2']);
  });

  it('removeItem несуществующего ключа не помечает его удалённым в облаке', async () => {
    const transport = new TrafficTransport();
    await initCore(transport);

    localStorage.removeItem('he_never_existed');
    await flushKvNow();
    expect(transport.removeCalls).toEqual([]);

    localStorage.setItem('he_x', '1');
    await flushKvNow();
    localStorage.removeItem('he_x');
    await flushKvNow();
    expect(transport.removeCalls).toEqual(['he_x']);
  });

  it('keepalive-пара pagehide/beforeunload отправляет строки один раз', async () => {
    const transport = new TrafficTransport();
    await initCore(transport);
    localStorage.setItem('he_ka', '1');

    flushKvKeepAlive();
    flushKvKeepAlive();
    expect(transport.keepAliveCalls).toBe(1);
    expect(transport.keepAliveRows.map((r) => r.key)).toEqual(['he_ka']);
  });

  it('откат часов назад не глушит keepalive', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_800_000_000_000);
    const transport = new TrafficTransport();
    await initCore(transport);
    localStorage.setItem('he_ka_clock', '1');
    flushKvKeepAlive();
    expect(transport.keepAliveCalls).toBe(1);
    vi.setSystemTime(1_800_000_000_000 - 60_000);
    flushKvKeepAlive();
    expect(transport.keepAliveCalls).toBe(2);
  });

  it('forcePushAllKv обходит паузу ошибок flush и честно возвращает 0 при отказе', async () => {
    const transport = new TrafficTransport();
    await initCore(transport);
    localStorage.setItem('he_force_one', '1');
    transport.failReplaces = 1;
    await flushKvNow(); // 402 → пауза flush 30 с, ключ остался dirty
    expect(transport.replaceCalls).not.toContain('he_force_one');

    const n = await forcePushAllKv();
    expect(n).toBeGreaterThan(0);
    expect(transport.replaceCalls).toContain('he_force_one');

    localStorage.setItem('he_force_two', '2');
    transport.failReplaces = 1;
    const n2 = await forcePushAllKv();
    expect(n2).toBe(0);
    expect(transport.replaceCalls).not.toContain('he_force_two');
  });

  it('apply-исключение в pull не заклинивает activePullRun, следующий pull работает', async () => {
    const transport = new TrafficTransport();
    const store = new Map<string, any>();
    let failOnce = true;
    const adapter: IdbAdapter = {
      getAll: async () => [...store.values()],
      get: async (_store, id) => store.get(id),
      put: async (_store, rec) => {
        if (failOnce) {
          failOnce = false;
          throw new Error('QuotaExceededError');
        }
        store.set(String(rec.id), rec);
      },
      delete: async (_store, id) => {
        store.delete(String(id));
      },
    };
    await initCore(transport, { idbAdapter: adapter });
    transport.pullCalls = [];
    const rec = { id: 'boom', code: 'HGB', value: 150 };
    transport.rows = [
      {
        id: 'tk_trainer',
        key: 'idb:labs_log:boom',
        chunk_index: 0,
        chunk_count: 1,
        value: JSON.stringify(rec),
        updated_at: new Date(Date.now() + 60_000).toISOString(),
      },
    ];

    const first = await pullKvNow();
    expect(first).toBe(0);
    expect(getKvSyncState().status).toBe('error');
    expect(store.has('boom')).toBe(false);

    // Главное: активный прогон освобождён, повторный pull не заблокирован.
    const second = await pullKvNow();
    expect(second).toBe(1);
    expect(store.has('boom')).toBe(true);
    expect(getKvSyncState().status).toBe('idle');
  });

  it('авто-повтор стартового pull растёт по бюджету и дожимает медленный канал', async () => {
    vi.useFakeTimers();
    const transport = new TrafficTransport();
    transport.pullDelayMs = 50;
    const initPromise = initKvSync('tg_1', {
      transport,
      token: 'tk_trainer',
      pullTimeoutMs: 20,
      flushDelayMs: 100_000,
      pullIntervalMs: 100,
    });
    await vi.advanceTimersByTimeAsync(20);
    const first = await initPromise;
    expect(first.status).toBe('error');
    expect(first.error).toContain('pull timeout');
    expect(transport.pullCalls).toHaveLength(1);

    // Retry с бюджетом ×4 (20 → 80 мс) укладывается в 50 мс задержки транспорта.
    await vi.advanceTimersByTimeAsync(100);
    expect(transport.pullCalls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(50);
    await vi.advanceTimersByTimeAsync(0);
    expect(getKvSyncState().status).toBe('idle');
    expect(transport.pullCalls).toHaveLength(2);
  });
});

describe('cloud-kv: один полёт и адаптивный фон', () => {
  it('параллельный pullKvNow не дублирует pull (single-flight)', async () => {
    const transport = new TrafficTransport();
    await initCore(transport);
    transport.pullCalls = [];
    const gate = deferred();
    transport.pullGate = gate.promise;

    const p1 = pullKvNow();
    expect(transport.pullCalls).toHaveLength(1);
    const second = await pullKvNow();
    expect(second).toBe(0);
    expect(transport.pullCalls).toHaveLength(1);

    gate.resolve();
    await p1;
  });

  it('стартовый таймаут передаёт AbortSignal в транспорт и прерывает его', async () => {
    let captured: AbortSignal | undefined;
    const transport: KvTransport = {
      pull: (_token, _onRows, _onNow, opts) => {
        captured = opts?.signal;
        return new Promise<void>(() => {});
      },
      replaceKey: async () => {},
      removeKey: async () => {},
      keepAlivePush: () => {},
    };
    const state = await initKvSync('tg_1', {
      transport,
      token: 'tk_trainer',
      pullTimeoutMs: 20,
      flushDelayMs: 100,
      pullIntervalMs: 100_000,
    });
    expect(state.status).toBe('error');
    expect(captured).toBeDefined();
    expect(captured?.aborted).toBe(true);
  });

  it('интервал фонового pull затухает при неизменной версии: 100, 300, 700 мс', async () => {
    vi.useFakeTimers();
    const transport = new TrafficTransport();
    await initCore(transport, { pullIntervalMs: 100 });
    const offsets: number[] = [];
    const base = Date.now();
    transport.pullCalls = [];
    const originalPull = transport.pull.bind(transport);
    transport.pull = async (token, onRows, onNow) => {
      offsets.push(Date.now() - base);
      return originalPull(token, onRows, onNow);
    };

    await vi.advanceTimersByTimeAsync(800);
    expect(offsets).toEqual([100, 300, 700]);
  });

  it('focus+online склеиваются в один фон, hidden не тянет', async () => {
    vi.useFakeTimers();
    const transport = new TrafficTransport();
    await initCore(transport, { pullIntervalMs: 1000, flushDelayMs: 100_000 });
    expect(transport.pullCalls).toHaveLength(1); // boot pull
    transport.pullCalls = [];

    // cooldown = min(5000, 1000/2) = 500 мс
    await vi.advanceTimersByTimeAsync(600);
    const gate1 = deferred();
    transport.pullGate = gate1.promise;

    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('online'));
    expect(transport.pullCalls).toHaveLength(1);

    gate1.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(transport.pullCalls).toHaveLength(1);
    transport.pullGate = null;

    // hidden не запускает pull и не шлёт keepalive
    const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
    } finally {
      if (originalVisibility) Object.defineProperty(document, 'visibilityState', originalVisibility);
      else delete (document as unknown as { visibilityState?: string }).visibilityState;
    }
    expect(transport.pullCalls).toHaveLength(1);
    expect(transport.keepAliveCalls).toBe(0);

    // после паузы (cooldown прошёл) следующий focus даёт ровно один фон
    await vi.advanceTimersByTimeAsync(500);
    const gate2 = deferred();
    transport.pullGate = gate2.promise;
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('online'));
    expect(transport.pullCalls).toHaveLength(2);
    gate2.resolve();
    await vi.advanceTimersByTimeAsync(0);
  });

  it('фон троттлит чужие токены пространств, явный pull тянет все', async () => {
    vi.useFakeTimers();
    const spaces = 6;
    let registry = emptyRegistry();
    const tokens: string[] = [];
    for (let i = 0; i < spaces; i++) {
      const sid = athleteSpaceId(`athlete_${i}`);
      registry = upsertSpace(registry, { id: sid, athleteId: `athlete_${i}`, label: `A${i}` }).registry;
      const token = `tk_${String(i).padStart(2, '0')}${'a'.repeat(46)}`;
      tokens.push(token);
      ensureSpaceToken(sid, { token, role: 'coach', label: `A${i}` });
      markSpaceTokenMigrated(sid, '2026-11-06T10:00:00.000Z');
    }
    localStorage.setItem(DATA_SPACE_KEY, serializeRegistry(setActiveSpace(registry, HOME_SPACE_ID)));

    const transport = new TrafficTransport();
    await initCore(transport, { pullIntervalMs: 100, flushDelayMs: 100_000 });
    // boot (не фон): свой токен + SPACE_PULL_BATCH=4 чужих
    expect(transport.pullCalls).toHaveLength(1 + 4);
    expect(transport.pullCalls[0]).toBe('tk_trainer');

    // первый фон: добирает оставшиеся 2 чужих токена (свой + 2)
    transport.pullCalls = [];
    await vi.advanceTimersByTimeAsync(150);
    expect(transport.pullCalls).toHaveLength(3);
    expect(transport.pullCalls[0]).toBe('tk_trainer');
    expect(new Set(transport.pullCalls).size).toBe(3);

    // следующий фон: чужие токены недавно опрошены → только свой
    transport.pullCalls = [];
    await vi.advanceTimersByTimeAsync(400);
    expect(transport.pullCalls).toEqual(['tk_trainer']);

    // явный pull по-прежнему обновляет пачку чужих токенов
    transport.pullCalls = [];
    await pullKvNow();
    expect(transport.pullCalls).toHaveLength(1 + 4);
    expect(transport.pullCalls).toEqual(expect.arrayContaining(tokens.slice(0, 2)));
  });
});

/* ------------------------------------------------------------------ */
/* Транспорт на Supabase REST (свежий модуль под env-заглушками)       */
/* ------------------------------------------------------------------ */

interface FetchCall {
  url: URL;
  method: string;
  body: any;
}

type DeltaState = Record<string, { version: string | null; keys: Record<string, string> }>;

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

function installFetch(handler: (call: FetchCall) => Response | Promise<Response>) {
  const calls: FetchCall[] = [];
  const fn = vi.fn(async (input: any, init?: any) => {
    const url = new URL(String(input));
    const method = String(init?.method || 'GET').toUpperCase();
    let body: any;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    const call: FetchCall = { url, method, body };
    calls.push(call);
    return await handler(call);
  });
  vi.stubGlobal('fetch', fn);
  return { calls };
}

function manifestRow(token: string, key: string, tsMs: number, chunkCount = 1) {
  return {
    id: token,
    key,
    chunk_index: 0,
    chunk_count: chunkCount,
    updated_at: new Date(tsMs).toISOString(),
  };
}

function valueRow(token: string, key: string, value: string, tsMs: number): KvRow {
  return {
    id: token,
    key,
    chunk_index: 0,
    chunk_count: 1,
    value,
    updated_at: new Date(tsMs).toISOString(),
  };
}

async function loadTransport() {
  vi.resetModules();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
  const mod = await import('../cloud-kv');
  return { mod, transport: new mod.SupabaseKvTransport() };
}

function seedDelta(mod: { DELTA_STATE_KEY: string }, state: DeltaState): void {
  localStorage.setItem(mod.DELTA_STATE_KEY, JSON.stringify(state));
}

describe('cloud-kv delta: откат без value и пауза RPC переживают перезапуск', () => {
  it('404 RPC: манифест по метаданным, качает только изменившиеся ключи, пауза сохраняется', async () => {
    const { mod, transport } = await loadTransport();
    const ts = 1_700_000_000_000;
    const tsNew = 1_700_000_009_000;
    seedDelta(mod, {
      tk_a: {
        version: 'v1',
        keys: { he_same: `${ts}:1:1`, he_chg: `${ts}:1:1` },
      },
    });
    const manifestRows = [
      manifestRow('tk_a', 'he_same', ts),
      manifestRow('tk_a', 'he_chg', tsNew),
      manifestRow('tk_a', 'he_new', tsNew),
    ];
    const valueRows: KvRow[] = [valueRow('tk_a', 'he_chg', 'changed', tsNew), valueRow('tk_a', 'he_new', 'new', tsNew)];
    const { calls } = installFetch((call) => {
      if (call.url.pathname === '/rest/v1/rpc/user_kv_sync') {
        return makeRes(404, { code: 'PGRST202', message: 'missing' });
      }
      const keyParam = call.url.searchParams.get('key');
      if (keyParam && keyParam.startsWith('eq.')) {
        const key = keyParam.slice(3);
        return makeRes(
          200,
          valueRows.filter((r) => r.key === key),
        );
      }
      return makeRes(200, manifestRows);
    });

    const delivered: KvRow[] = [];
    await transport.pull('tk_a', (rows) => delivered.push(...rows));
    expect(delivered.map((r) => r.key).sort()).toEqual(['he_chg', 'he_new']);
    const projection = calls.filter(
      (c) => c.url.pathname === '/rest/v1/user_kv' && c.method === 'GET' && !c.url.searchParams.get('key'),
    );
    expect(projection).toHaveLength(1);
    expect(projection[0].url.searchParams.get('select')).toBe('key,chunk_index,chunk_count,updated_at');
    expect(projection[0].url.searchParams.get('select')).not.toBe('*');
    expect(calls.some((c) => c.url.searchParams.get('key') === 'eq.he_same')).toBe(false);
    expect(calls.some((c) => c.url.searchParams.get('key') === 'eq.he_chg')).toBe(true);
    expect(calls.some((c) => c.url.searchParams.get('key') === 'eq.he_new')).toBe(true);
    expect(localStorage.getItem(mod.DELTA_RPC_BACKOFF_KEY)).toBeTruthy();
    const st = JSON.parse(localStorage.getItem(mod.DELTA_STATE_KEY) || '{}').tk_a;
    expect(st.version).toBe('v1');
    expect(st.keys).toEqual({ he_same: `${ts}:1:1`, he_chg: `${tsNew}:1:1`, he_new: `${tsNew}:1:1` });

    // «Перезапуск приложения»: новый модуль, тот же localStorage → RPC не дёргаем.
    const second = await loadTransport();
    const calls2 = installFetch((call) => {
      if (call.url.pathname === '/rest/v1/rpc/user_kv_sync') return makeRes(200, { same: true, version: 'v9' });
      return makeRes(200, manifestRows);
    });
    const delivered2: KvRow[] = [];
    await second.transport.pull('tk_a', (rows) => delivered2.push(...rows));
    expect(calls2.calls.filter((c) => c.url.pathname === '/rest/v1/rpc/user_kv_sync')).toHaveLength(0);
    expect(
      calls2.calls.filter((c) => c.url.pathname === '/rest/v1/user_kv' && !c.url.searchParams.get('key')),
    ).toHaveLength(1);
    expect(calls2.calls.some((c) => c.url.searchParams.get('key'))).toBe(false);
    expect(delivered2).toEqual([]);

    // Пауза истекла: RPC снова вызывается, при успехе сохранённая пауза очищается.
    localStorage.setItem(second.mod.DELTA_RPC_BACKOFF_KEY, String(Date.now() - 1));
    const calls3 = installFetch(() => makeRes(200, { same: true, version: 'v10' }));
    await second.transport.pull('tk_a', () => undefined);
    expect(calls3.calls.filter((c) => c.url.pathname === '/rest/v1/rpc/user_kv_sync')).toHaveLength(1);
    expect(localStorage.getItem(second.mod.DELTA_RPC_BACKOFF_KEY)).toBeNull();
  });

  it('ошибка flush включает паузу и не повторяет те же ключи каждые 2.5 с', async () => {
    vi.useFakeTimers();
    const transport = new TrafficTransport();
    transport.failReplaces = 1;
    await initCore(transport, { flushDelayMs: 5, pullIntervalMs: 100_000 });

    localStorage.setItem('he_backoff_key', '1');
    await vi.advanceTimersByTimeAsync(10);
    expect(transport.replaceAttempts).toBe(1);

    // Новая правка во время паузы не шлёт тот же ключ повторно.
    localStorage.setItem('he_backoff_key', '2');
    await vi.advanceTimersByTimeAsync(10);
    expect(transport.replaceAttempts).toBe(1);

    // По истечении паузы (30 с) — один автоматический повтор и успех.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(transport.replaceAttempts).toBe(2);
    expect(transport.replaceCalls).toContain('he_backoff_key');
  });

  it('replaceKey нового ключа (нет в дельта-состоянии) — один POST без DELETE', async () => {
    const { transport } = await loadTransport();
    const ts = 1_700_000_000_000;
    const { calls } = installFetch((call) => {
      if (call.method === 'DELETE') return makeRes(204, null);
      return makeRes(201, null);
    });
    await transport.replaceKey([valueRow('tk_a', 'he_brand_new', 'v', ts)]);
    expect(calls.map((c) => c.method)).toEqual(['POST']);
  });

  it('replaceKey: один POST без DELETE; DELETE только хвоста при уменьшении чанков', async () => {
    const { mod, transport } = await loadTransport();
    const ts = 1_700_000_000_000;
    seedDelta(mod, {
      tk_a: {
        version: 'v1',
        keys: { he_short: `${ts}:1:1`, he_long: `${ts}:2:2` },
      },
    });
    const { calls } = installFetch((call) => {
      if (call.method === 'DELETE') return makeRes(204, null);
      return makeRes(201, null);
    });

    await transport.replaceKey([valueRow('tk_a', 'he_short', 'v', ts)]);
    expect(calls.map((c) => c.method)).toEqual(['POST']);

    await transport.replaceKey([
      { ...valueRow('tk_a', 'he_long', 'a'.repeat(CHUNK_SIZE), ts), chunk_index: 0, chunk_count: 2 },
      { ...valueRow('tk_a', 'he_long', 'b', ts), chunk_index: 1, chunk_count: 0 },
    ]);
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(0);

    calls.length = 0;
    await transport.replaceKey([valueRow('tk_a', 'he_long', 'short', ts + 1000)]);
    expect(calls.map((c) => c.method)).toEqual(['DELETE', 'POST']);
    expect(calls[0].url.searchParams.get('chunk_index')).toBe('gte.1');
    expect(calls[0].url.searchParams.get('key')).toBe('eq.he_long');
  });
});
