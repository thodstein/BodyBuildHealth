/**
 * Стартовый pull не должен вечно блокировать первый рендер (boot-watchdog):
 * зависший транспорт прерывается по pullTimeoutMs, синк выключается до retry/перезапуска,
 * поздний ответ не применяет строки, а локальные правки продолжают трекаться (mtimes/dirty)
 * и не уходят в облако, пока синк выключен.
 */
import { describe, it, expect, afterEach } from 'vitest';
import {
  META_KEY,
  initKvSync,
  syncKvNow,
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
});
