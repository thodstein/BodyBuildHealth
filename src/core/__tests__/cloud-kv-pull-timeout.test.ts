/**
 * Стартовый pull не должен вечно блокировать первый рендер (boot-watchdog):
 * зависший транспорт прерывается по pullTimeoutMs, синк выключается до retry/перезапуска,
 * поздний ответ не применяет строки, а локальные правки продолжают трекаться (mtimes/dirty)
 * и не уходят в облако, пока синк выключен.
 */
import { describe, it, expect, afterEach } from 'vitest';
import {
  META_KEY,
  PENDING_DIRTY_KEY,
  initKvSync,
  syncKvNow,
  stopKvSync,
  _resetKvForTests,
  getKvSyncState,
  type KvRow,
  type KvTransport,
} from '../cloud-kv';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

afterEach(() => {
  _resetKvForTests();
  localStorage.clear();
});

function remoteRow(key: string, value: string): KvRow {
  return {
    id: 'tk_test',
    key,
    chunk_index: 0,
    chunk_count: 1,
    value,
    updated_at: new Date().toISOString(),
  };
}

describe('initKvSync: ограниченный стартовый pull', () => {
  it('таймаут выключает синк, но трекает локальные правки и не шлёт их в облако', async () => {
    const remoteRows = [remoteRow('he_remote_kv', 'from-cloud')];
    let finishPull: (() => void) | null = null;
    let latePush: ((rows: KvRow[]) => void) | null = null;
    let replaceCalls = 0;
    let keepAliveCalls = 0;
    const transport: KvTransport = {
      pull: (_token, onRows) =>
        new Promise<void>((resolve) => {
          latePush = onRows;
          finishPull = () => {
            latePush?.(remoteRows);
            resolve();
          };
        }),
      replaceKey: async () => {
        replaceCalls++;
      },
      removeKey: async () => {},
      keepAlivePush: () => {
        keepAliveCalls++;
      },
    };

    const startedAt = Date.now();
    const state = await initKvSync('tg_123', {
      transport,
      token: 'tk_test',
      pullTimeoutMs: 30,
      flushDelayMs: 10,
      pullIntervalMs: 1000,
    });
    expect(Date.now() - startedAt).toBeLessThan(1000);
    expect(state.status).toBe('error');
    expect(state.error).toContain('pull timeout');
    expect(getKvSyncState().status).toBe('error');

    // Локальная правка после таймаута трекается (mtimes в meta), но не уходит в облако.
    localStorage.setItem('he_local_after', '1');
    await sleep(360);
    const meta = JSON.parse(localStorage.getItem(META_KEY) || '{}') as Record<string, number>;
    expect(meta.he_local_after).toBeGreaterThan(0);
    expect(replaceCalls).toBe(0);
    expect(keepAliveCalls).toBe(0);

    // Поздний ответ зависшего pull: строки не применяются и не перезаписывают локальное.
    finishPull?.();
    await sleep(40);
    expect(latePush).not.toBeNull();
    expect(localStorage.getItem('he_remote_kv')).toBeNull();
    expect(localStorage.getItem('he_local_after')).toBe('1');
    expect(getKvSyncState().status).toBe('error');
  });

  it('ручной retry после таймаута переинициализирует синк и применяет облако', async () => {
    const remoteRows = [remoteRow('he_remote_kv', 'from-cloud')];
    let pulls = 0;
    const transport: KvTransport = {
      pull: (_token, onRows) => {
        pulls++;
        if (pulls === 1) return new Promise<void>(() => {});
        onRows(remoteRows);
        return Promise.resolve();
      },
      replaceKey: async () => {},
      removeKey: async () => {},
      keepAlivePush: () => {},
    };

    const failed = await initKvSync('tg_123', {
      transport,
      token: 'tk_test',
      pullTimeoutMs: 30,
      flushDelayMs: 10,
      pullIntervalMs: 100_000,
    });
    expect(failed.status).toBe('error');

    const applied = await syncKvNow();
    expect(applied).toBe(1);
    expect(pulls).toBe(2);
    expect(getKvSyncState().status).toBe('idle');
    expect(localStorage.getItem('he_remote_kv')).toBe('from-cloud');
  });

  it('новый локальный ключ из timeout-сессии переживает перезапуск и уходит в облако', async () => {
    const hangTransport: KvTransport = {
      pull: () => new Promise<void>(() => {}),
      replaceKey: async () => {},
      removeKey: async () => {},
      keepAlivePush: () => {},
    };
    const failed = await initKvSync('tg_123', {
      transport: hangTransport,
      token: 'tk_test',
      pullTimeoutMs: 30,
      flushDelayMs: 10,
      pullIntervalMs: 100_000,
    });
    expect(failed.status).toBe('error');

    // Новый ключ, созданный уже после таймаута (синк выключен, но tracking работает).
    localStorage.setItem('he_new_plan', 'v1');
    await sleep(360);
    expect(JSON.parse(localStorage.getItem(PENDING_DIRTY_KEY) || '[]')).toContain('he_new_plan');
    const metaRaw = localStorage.getItem(META_KEY);
    const pendingRaw = localStorage.getItem(PENDING_DIRTY_KEY);

    // Симуляция перезапуска приложения: память модуля сброшена, localStorage сохранён.
    _resetKvForTests();
    if (metaRaw) localStorage.setItem(META_KEY, metaRaw);
    else localStorage.removeItem(META_KEY);
    if (pendingRaw) localStorage.setItem(PENDING_DIRTY_KEY, pendingRaw);
    else localStorage.removeItem(PENDING_DIRTY_KEY);

    const pushedKeys: string[] = [];
    const transport: KvTransport = {
      pull: (_token, onRows) => {
        onRows([]);
        return Promise.resolve();
      },
      replaceKey: async (rows) => {
        pushedKeys.push(rows[0]?.key || '');
      },
      removeKey: async () => {},
      keepAlivePush: () => {},
    };
    const state = await initKvSync('tg_123', {
      transport,
      token: 'tk_test',
      pullTimeoutMs: 30,
      flushDelayMs: 10,
      pullIntervalMs: 100_000,
    });
    await sleep(50);
    expect(state.status).toBe('idle');
    expect(pushedKeys).toContain('he_new_plan');
    expect(localStorage.getItem(PENDING_DIRTY_KEY)).toBeNull();
  });

  it('облако новее при конфликте: локальный ключ из очереди перезаписывается и не выгружается', async () => {
    const hangTransport: KvTransport = {
      pull: () => new Promise<void>(() => {}),
      replaceKey: async () => {},
      removeKey: async () => {},
      keepAlivePush: () => {},
    };
    const failed = await initKvSync('tg_123', {
      transport: hangTransport,
      token: 'tk_test',
      pullTimeoutMs: 30,
      flushDelayMs: 10,
      pullIntervalMs: 100_000,
    });
    expect(failed.status).toBe('error');

    localStorage.setItem('he_remote_kv', 'local-old');
    await sleep(360);
    expect(JSON.parse(localStorage.getItem(PENDING_DIRTY_KEY) || '[]')).toContain('he_remote_kv');
    const metaRaw = localStorage.getItem(META_KEY);
    const pendingRaw = localStorage.getItem(PENDING_DIRTY_KEY);

    _resetKvForTests();
    if (metaRaw) localStorage.setItem(META_KEY, metaRaw);
    else localStorage.removeItem(META_KEY);
    if (pendingRaw) localStorage.setItem(PENDING_DIRTY_KEY, pendingRaw);
    else localStorage.removeItem(PENDING_DIRTY_KEY);

    const futureRow: KvRow = {
      ...remoteRow('he_remote_kv', 'from-cloud-newer'),
      updated_at: new Date(Date.now() + 60_000).toISOString(),
    };
    const pushedKeys: string[] = [];
    const transport: KvTransport = {
      pull: (_token, onRows) => {
        onRows([futureRow]);
        return Promise.resolve();
      },
      replaceKey: async (rows) => {
        pushedKeys.push(rows[0]?.key || '');
      },
      removeKey: async () => {},
      keepAlivePush: () => {},
    };
    const state = await initKvSync('tg_123', {
      transport,
      token: 'tk_test',
      pullTimeoutMs: 30,
      flushDelayMs: 10,
      pullIntervalMs: 100_000,
    });
    await sleep(50);
    expect(state.status).toBe('idle');
    expect(localStorage.getItem('he_remote_kv')).toBe('from-cloud-newer');
    expect(pushedKeys).not.toContain('he_remote_kv');
    expect(localStorage.getItem(PENDING_DIRTY_KEY)).toBeNull();
  });

  it('stopKvSync снимает персист-очередь (правки не утекают после отвязки)', async () => {
    const hangTransport: KvTransport = {
      pull: () => new Promise<void>(() => {}),
      replaceKey: async () => {},
      removeKey: async () => {},
      keepAlivePush: () => {},
    };
    const failed = await initKvSync('tg_123', {
      transport: hangTransport,
      token: 'tk_test',
      pullTimeoutMs: 30,
      flushDelayMs: 10,
      pullIntervalMs: 100_000,
    });
    expect(failed.status).toBe('error');
    localStorage.setItem('he_after_timeout', '1');
    expect(localStorage.getItem(PENDING_DIRTY_KEY)).toContain('he_after_timeout');
    stopKvSync();
    expect(localStorage.getItem(PENDING_DIRTY_KEY)).toBeNull();
  });

  it('быстрая ошибка стартового pull не считается успехом: dirty не выгружается, retry поднимает синк', async () => {
    localStorage.setItem('he_pending_test', 'v1');
    localStorage.setItem(PENDING_DIRTY_KEY, JSON.stringify(['he_pending_test']));
    let pulls = 0;
    const pushedKeys: string[] = [];
    const transport: KvTransport = {
      pull: (_token, onRows) => {
        pulls++;
        if (pulls === 1) return Promise.reject(new Error('network down'));
        onRows([]);
        return Promise.resolve();
      },
      replaceKey: async (rows) => {
        pushedKeys.push(rows[0]?.key || '');
      },
      removeKey: async () => {},
      keepAlivePush: () => {},
    };
    const failed = await initKvSync('tg_123', {
      transport,
      token: 'tk_test',
      pullTimeoutMs: 200,
      flushDelayMs: 10,
      pullIntervalMs: 100_000,
    });
    expect(failed.status).toBe('error');
    expect(failed.error).toContain('network down');
    await sleep(30);
    expect(pushedKeys).toEqual([]);
    expect(JSON.parse(localStorage.getItem(PENDING_DIRTY_KEY) || '[]')).toContain('he_pending_test');

    const applied = await syncKvNow();
    expect(applied).toBe(1);
    await sleep(40);
    expect(pushedKeys).toContain('he_pending_test');
    expect(getKvSyncState().status).toBe('idle');
  });

  it('правка перед таймаутом сохраняет mtime в мету (отмена pull дописывает отложенную мету)', async () => {
    let replaceCalls = 0;
    const hangTransport: KvTransport = {
      pull: () => new Promise<void>(() => {}),
      replaceKey: async () => {
        replaceCalls++;
      },
      removeKey: async () => {},
      keepAlivePush: () => {},
    };
    const pending = initKvSync('tg_123', {
      transport: hangTransport,
      token: 'tk_test',
      pullTimeoutMs: 120,
      flushDelayMs: 10,
      pullIntervalMs: 100_000,
    });
    await sleep(40);
    localStorage.setItem('he_edit_before_timeout', 'v1');
    // meta пишется с debounce 300 мс — к таймауту она ещё не на диске
    expect(localStorage.getItem(META_KEY)).toBeNull();
    const state = await pending;
    expect(state.status).toBe('error');
    // flush до завершения стартового pull запрещён: dirty не уходит в обход LWW
    expect(replaceCalls).toBe(0);
    const meta = JSON.parse(localStorage.getItem(META_KEY) || '{}') as Record<string, number>;
    expect(meta.he_edit_before_timeout).toBeGreaterThan(0);
    expect(JSON.parse(localStorage.getItem(PENDING_DIRTY_KEY) || '[]')).toContain('he_edit_before_timeout');
  });

  it('ключ из персист-очереди без mtime не теряется при старте (локальная правка побеждает облако)', async () => {
    localStorage.setItem('he_no_mtime', 'local-edit');
    localStorage.setItem(PENDING_DIRTY_KEY, JSON.stringify(['he_no_mtime']));
    const pushedKeys: string[] = [];
    const futureRow: KvRow = {
      ...remoteRow('he_no_mtime', 'from-cloud'),
      updated_at: new Date(Date.now() + 60_000).toISOString(),
    };
    const transport: KvTransport = {
      pull: (_token, onRows) => {
        onRows([futureRow]);
        return Promise.resolve();
      },
      replaceKey: async (rows) => {
        pushedKeys.push(rows[0]?.key || '');
      },
      removeKey: async () => {},
      keepAlivePush: () => {},
    };
    const state = await initKvSync('tg_123', {
      transport,
      token: 'tk_test',
      pullTimeoutMs: 200,
      flushDelayMs: 10,
      pullIntervalMs: 100_000,
    });
    await sleep(50);
    expect(state.status).toBe('idle');
    expect(localStorage.getItem('he_no_mtime')).toBe('local-edit');
    expect(pushedKeys).toContain('he_no_mtime');
  });
});
