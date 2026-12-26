/**
 * Стартовый pull не должен вечно блокировать первый рендер (boot-watchdog):
 * зависший транспорт прерывается по pullTimeoutMs, синк выключается до перезапуска,
 * а поздний ответ не применяет строки и не перезаписывает локальные данные.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { initKvSync, _resetKvForTests, getKvSyncState, type KvRow, type KvTransport } from '../cloud-kv';

afterEach(() => {
  _resetKvForTests();
  localStorage.clear();
});

describe('initKvSync: ограниченный стартовый pull', () => {
  it('зависший pull прерывается по pullTimeoutMs и не применяет поздние строки', async () => {
    const remoteRows: KvRow[] = [
      {
        id: 'tk_test',
        key: 'he_remote_kv',
        chunk_index: 0,
        chunk_count: 1,
        value: 'from-cloud',
        updated_at: new Date().toISOString(),
      },
    ];
    let finishPull: (() => void) | null = null;
    let latePush: ((rows: KvRow[]) => void) | null = null;
    const transport: KvTransport = {
      pull: (_token, onRows) =>
        new Promise<void>((resolve) => {
          latePush = onRows;
          finishPull = () => {
            latePush?.(remoteRows);
            resolve();
          };
        }),
      replaceKey: async () => {},
      removeKey: async () => {},
      keepAlivePush: () => {},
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

    // Локальная запись после таймаута не должна уходить в облако (синк выключен).
    localStorage.setItem('he_local_after', '1');
    // Поздний ответ зависшего pull: строки не применяются и не перезаписывают локальное.
    finishPull?.();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(latePush).not.toBeNull();
    expect(localStorage.getItem('he_remote_kv')).toBeNull();
    expect(localStorage.getItem('he_local_after')).toBe('1');
    expect(getKvSyncState().status).toBe('error');
  });
});
