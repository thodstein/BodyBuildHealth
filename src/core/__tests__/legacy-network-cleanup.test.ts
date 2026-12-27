/**
 * legacy-network-cleanup.test.ts — защита от фонового Supabase-трафика legacy-модулей:
 *  - main.tsx не импортирует/не вызывает initRealtime/initCloudSync/processQueue;
 *  - realtime-sync выключен по умолчанию (VITE_SUPABASE_REALTIME_SYNC !== '1') и не
 *    создаёт клиента/каналов; при включении повторный initRealtime не дублирует каналы;
 *  - sync-queue: isQueueItemTerminal, single-flight processQueue, failed после MAX_RETRIES.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const supabaseMock = vi.hoisted(() => ({ createClient: vi.fn() }));
const dbMock = vi.hoisted(() => ({
  db: {
    get: vi.fn(),
    getAll: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
  securePut: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({ createClient: supabaseMock.createClient }));
vi.mock('../db', () => ({ db: dbMock.db }));
vi.mock('../db-encryption', () => ({ securePut: dbMock.securePut }));

function makeRealtimeClient() {
  const channels: any[] = [];
  const client = {
    channel: vi.fn((name: string) => {
      const ch: any = {
        name,
        active: false,
        on: vi.fn(() => ch),
        subscribe: vi.fn(() => {
          ch.active = true;
          return ch;
        }),
        unsubscribe: vi.fn(() => {
          ch.active = false;
          return ch;
        }),
      };
      channels.push(ch);
      return ch;
    }),
    removeAllChannels: vi.fn(),
    realtime: { disconnect: vi.fn() },
  };
  return { client, channels };
}

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  supabaseMock.createClient.mockReset();
  dbMock.db.get.mockReset();
  dbMock.db.getAll.mockReset();
  dbMock.db.put.mockReset();
  dbMock.db.delete.mockReset();
  dbMock.securePut.mockReset();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubEnv('VITE_SUPABASE_URL', 'https://proj.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
  vi.stubEnv('VITE_SUPABASE_REALTIME_SYNC', '');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('legacy network cleanup: статический guard main.tsx', () => {
  it('main.tsx не содержит импортов/вызовов legacy-синхронизации', () => {
    const src = readFileSync(join(__dirname, '../../main.tsx'), 'utf8');
    expect(src).not.toMatch(/\binitRealtime\b/);
    expect(src).not.toMatch(/\binitCloudSync\b/);
    expect(src).not.toMatch(/\bprocessQueue\b/);
    expect(src).not.toMatch(/sync-queue/);
    expect(src).not.toMatch(/realtime-sync/);
    expect(src).not.toMatch(/cloud-sync/);
  });
});

describe('realtime-sync: opt-in через VITE_SUPABASE_REALTIME_SYNC', () => {
  it('по умолчанию выключен: createClient не вызывается, возвращается null', async () => {
    const mod = await import('../realtime-sync');
    const res = mod.initRealtime('u1');
    expect(res == null).toBe(true);
    expect(supabaseMock.createClient).not.toHaveBeenCalled();
  });

  it('при VITE_SUPABASE_REALTIME_SYNC=1 создаёт клиента, а повторный вызов не дублирует каналы', async () => {
    vi.stubEnv('VITE_SUPABASE_REALTIME_SYNC', '1');
    const fake = makeRealtimeClient();
    supabaseMock.createClient.mockReturnValue(fake.client);

    const mod = await import('../realtime-sync');
    mod.initRealtime('u1');
    expect(supabaseMock.createClient).toHaveBeenCalledTimes(1);
    expect(supabaseMock.createClient).toHaveBeenCalledWith('https://proj.supabase.co', 'anon-key');
    expect(fake.channels.map((ch) => ch.name)).toEqual([
      'public:labs_log',
      'public:nutrition_log',
      'public:diagnostics_log',
    ]);
    expect(fake.channels.every((ch) => ch.active)).toBe(true);
    expect(fake.channels[0].on.mock.calls[0][0]).toBe('postgres_changes');
    expect(fake.channels[0].on.mock.calls[0][1].filter).toBe('user_id=eq.u1');

    const firstChannels = fake.channels.slice();
    mod.initRealtime('u2');
    expect(supabaseMock.createClient).toHaveBeenCalledTimes(2);
    expect(firstChannels.every((ch) => !ch.active && ch.unsubscribe.mock.calls.length === 1)).toBe(true);

    const secondChannels = fake.channels.slice(3);
    expect(secondChannels).toHaveLength(3);
    expect(fake.channels.filter((ch) => ch.active)).toHaveLength(3);

    mod.stopRealtime();
    expect(fake.channels.filter((ch) => ch.active)).toHaveLength(0);
    expect(secondChannels.every((ch) => ch.unsubscribe.mock.calls.length === 1)).toBe(true);
    // Повторный init снимает и прежний сокет, а не только каналы.
    expect(fake.client.removeAllChannels).toHaveBeenCalledTimes(2);
    expect(fake.client.realtime.disconnect).toHaveBeenCalledTimes(2);
  });
});

describe('sync-queue: терминальные элементы и single-flight', () => {
  let onlineHandlers: Array<EventListenerOrEventListenerObject> = [];

  beforeEach(() => {
    vi.useFakeTimers();
    onlineHandlers = [];
    const origAdd = window.addEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation((type: any, listener: any, options?: any) => {
      if (type === 'online') onlineHandlers.push(listener);
      return origAdd(type, listener, options);
    });
  });

  afterEach(() => {
    for (const handler of onlineHandlers) window.removeEventListener('online', handler as EventListener);
    onlineHandlers = [];
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('isQueueItemTerminal: failed и retries >= MAX_RETRIES (5) терминальны', async () => {
    supabaseMock.createClient.mockReturnValue(makeRealtimeClient().client);
    const mod = await import('../sync-queue');
    expect(mod.isQueueItemTerminal({ sync_status: 'failed' })).toBe(true);
    expect(mod.isQueueItemTerminal({ data: { sync_status: 'failed' } })).toBe(true);
    expect(mod.isQueueItemTerminal({ retries: 5 })).toBe(true);
    expect(mod.isQueueItemTerminal({ retries: 0 })).toBe(false);
    expect(mod.isQueueItemTerminal({ retries: 4 })).toBe(false);
    expect(mod.isQueueItemTerminal({})).toBe(false);
  });

  it('два параллельных processQueue дают один upsert только не-терминальных элементов', async () => {
    let resolveUpsert!: (value: any) => void;
    const upsertGate = new Promise((resolve) => {
      resolveUpsert = resolve;
    });
    const upsert = vi.fn(() => upsertGate);
    supabaseMock.createClient.mockReturnValue({ from: vi.fn(() => ({ upsert })) });

    let queue: any[] = [
      { id: 'term-status', table: 'labs_log', data: { id: 't1', sync_status: 'failed' }, createdAt: 1, retries: 0 },
      { id: 'term-retries', table: 'labs_log', data: { id: 't2' }, createdAt: 2, retries: 5 },
      { id: 'pending', table: 'labs_log', data: { id: 'rec-1', value: 42 }, createdAt: 3, retries: 4 },
    ];
    dbMock.db.getAll.mockImplementation(async () => queue);
    dbMock.db.delete.mockImplementation(async (_store: string, id: string) => {
      queue = queue.filter((q) => q.id !== id);
    });

    const mod = await import('../sync-queue');
    const p1 = mod.processQueue();
    const p2 = mod.processQueue();
    expect(p2).toBe(p1);

    resolveUpsert({ error: null });
    await Promise.all([p1, p2]);

    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledWith([{ id: 'rec-1', value: 42 }], { onConflict: 'id' });
    expect(dbMock.db.put).not.toHaveBeenCalled();
    expect(dbMock.db.delete).toHaveBeenCalledTimes(1);
    expect(dbMock.db.delete).toHaveBeenCalledWith('sync_queue', 'pending');
  });

  it('битые элементы очереди не блокируют валидные', async () => {
    const upsert = vi.fn(async () => ({ error: null }));
    supabaseMock.createClient.mockReturnValue({ from: vi.fn(() => ({ upsert })) });
    let queue: any[] = [
      null,
      { id: 'no-table', table: 42, data: { id: 'x' }, createdAt: 1, retries: 0 },
      { id: 'no-data-id', table: 'labs_log', createdAt: 2, retries: 0 },
      { id: 'pending', table: 'labs_log', data: { id: 'rec-9', value: 1 }, createdAt: 3, retries: 0 },
    ];
    dbMock.db.getAll.mockImplementation(async () => queue);
    dbMock.db.delete.mockImplementation(async (_store: string, id: string) => {
      queue = queue.filter((q) => q && q.id !== id);
    });

    const mod = await import('../sync-queue');
    await mod.processQueue();
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledWith([{ id: 'rec-9', value: 1 }], { onConflict: 'id' });
    expect(dbMock.db.delete).toHaveBeenCalledWith('sync_queue', 'pending');
    expect(dbMock.db.delete).toHaveBeenCalledWith('sync_queue', 'no-table');
    expect(dbMock.db.delete).toHaveBeenCalledWith('sync_queue', 'no-data-id');
  });

  it('после MAX_RETRIES элемент помечается failed и больше не отправляется', async () => {
    const upsert = vi.fn(async () => ({ error: { message: 'rls denied' } }));
    supabaseMock.createClient.mockReturnValue({ from: vi.fn(() => ({ upsert })) });

    let queue: any[] = [{ id: 'pending', table: 'labs_log', data: { id: 'rec-1' }, createdAt: 1, retries: 4 }];
    dbMock.db.getAll.mockImplementation(async () => queue);
    dbMock.db.put.mockImplementation(async (_store: string, item: any) => {
      const idx = queue.findIndex((q) => q.id === item.id);
      if (idx >= 0) queue[idx] = item;
      else queue.push(item);
    });

    const mod = await import('../sync-queue');
    await mod.processQueue();
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(dbMock.db.put).toHaveBeenCalledTimes(1);
    const stored = queue[0];
    expect(stored.retries).toBe(5);
    expect(stored.sync_status === 'failed' || stored.data.sync_status === 'failed').toBe(true);
    expect(mod.isQueueItemTerminal(stored)).toBe(true);

    await mod.processQueue();
    expect(upsert).toHaveBeenCalledTimes(1);
  });
});
