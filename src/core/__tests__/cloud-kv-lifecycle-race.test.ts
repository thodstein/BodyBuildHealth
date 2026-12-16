/**
 * cloud-kv-lifecycle-race.test.ts — stop/unlink во время in-flight init/pull/flush:
 *  • init после await не воскрешает idle/таймеры/интервал и не применяет строки;
 *  • старый flush/pull после re-link не сбрасывает флаги и dirty нового прогона;
 *  • отложенная уборка не переписывается старым поколением.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  initKvSync,
  stopKvSync,
  flushKvNow,
  pullKvNow,
  getKvSyncState,
  chunkValue,
  META_KEY,
  PURGE_PENDING_KEY,
  _resetKvForTests,
  type KvRow,
  type KvTransport,
} from '../cloud-kv';

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function waitUntil(cond: () => boolean, tries = 100): Promise<void> {
  for (let i = 0; i < tries; i++) {
    if (cond()) return;
    await new Promise((r) => setTimeout(r, 0));
  }
  throw new Error('waitUntil: condition was not met');
}

class ControlledTransport implements KvTransport {
  pullCalls = 0;
  replaceCalls: string[] = [];
  removeCalls: string[] = [];
  cloudRows: KvRow[] = [];
  pullGate: Promise<void> | null = null;
  replaceGate: Promise<void> | null = null;
  removePrefix?: (token: string, prefix: string) => Promise<void>;

  async pull(_token: string, onRows: (rows: KvRow[]) => void, onServerNow?: (ms: number) => void): Promise<void> {
    this.pullCalls++;
    if (onServerNow) onServerNow(Date.now());
    if (this.pullGate) await this.pullGate;
    onRows(this.cloudRows.slice());
  }

  async replaceKey(rows: KvRow[]): Promise<void> {
    this.replaceCalls.push(rows[0]?.key || '');
    if (this.replaceGate) await this.replaceGate;
  }

  async removeKey(_token: string, key: string): Promise<void> {
    this.removeCalls.push(key);
  }

  keepAlivePush(): void {
    /* no-op */
  }

  seed(key: string, value: string, tsMs: number, id = 'tk_test'): void {
    const chunks = chunkValue(value);
    this.cloudRows = this.cloudRows.filter((r) => r.key !== key);
    chunks.forEach((c, i) => {
      this.cloudRows.push({
        id,
        key,
        chunk_index: i,
        chunk_count: i === 0 ? chunks.length : 0,
        value: c,
        updated_at: new Date(tsMs).toISOString(),
      });
    });
  }
}

describe('cloud-kv: stop/unlink lifecycle race-proof', () => {
  beforeEach(() => {
    _resetKvForTests();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    _resetKvForTests();
    localStorage.clear();
  });

  it('stop во время стартового pull: init возвращает off, не ставит интервал и не применяет строки', async () => {
    const t = new ControlledTransport();
    t.seed('he_remote_profile', '{"v":1}', Date.now(), 'tk_test');
    const gate = deferred();
    t.pullGate = gate.promise;
    const intervalSpy = vi.spyOn(globalThis, 'setInterval');

    const initPromise = initKvSync('tg_123', {
      transport: t,
      token: 'tk_test',
      flushDelayMs: 1000,
      pullIntervalMs: 25,
    });
    await waitUntil(() => t.pullCalls === 1);
    stopKvSync();
    expect(getKvSyncState().status).toBe('off');
    const intervalsAtStop = intervalSpy.mock.calls.length;

    gate.resolve();
    const res = await initPromise;
    expect(res.status).toBe('off');
    expect(getKvSyncState().status).toBe('off');
    expect(localStorage.getItem('he_remote_profile')).toBeNull();
    expect(localStorage.getItem(META_KEY)).toBeNull();
    expect(intervalSpy.mock.calls.length).toBe(intervalsAtStop);
  });

  it('stop во время flushPendingPurges: init завершается off, pull не стартует, очередь уборки не переписывается', async () => {
    const t = new ControlledTransport();
    const gate = deferred();
    let removePrefixCalls = 0;
    t.removePrefix = async () => {
      removePrefixCalls++;
      await gate.promise;
    };
    const pending = [{ spaceId: 'ath_1', token: 'tk_ath' }];
    localStorage.setItem(PURGE_PENDING_KEY, JSON.stringify(pending));
    const intervalSpy = vi.spyOn(globalThis, 'setInterval');

    const initPromise = initKvSync('tg_123', {
      transport: t,
      token: 'tk_test',
      flushDelayMs: 1000,
      pullIntervalMs: 25,
    });
    await waitUntil(() => removePrefixCalls === 1);
    stopKvSync();
    expect(getKvSyncState().status).toBe('off');
    const intervalsAtStop = intervalSpy.mock.calls.length;

    gate.resolve();
    const res = await initPromise;
    expect(res.status).toBe('off');
    expect(getKvSyncState().status).toBe('off');
    expect(t.pullCalls).toBe(0);
    expect(JSON.parse(localStorage.getItem(PURGE_PENDING_KEY) || '[]')).toEqual(pending);
    expect(intervalSpy.mock.calls.length).toBe(intervalsAtStop);
  });

  it('stop во время flush: остальные dirty-ключи не уходят, статус остаётся off', async () => {
    const t = new ControlledTransport();
    await initKvSync('tg_123', {
      transport: t,
      token: 'tk_test',
      flushDelayMs: 100000,
      pullIntervalMs: 100000,
    });
    localStorage.setItem('he_a', 'A');
    localStorage.setItem('he_b', 'B');
    const gate = deferred();
    t.replaceGate = gate.promise;

    const flushPromise = flushKvNow();
    await waitUntil(() => t.replaceCalls.length >= 1);
    expect(t.replaceCalls).toEqual(['he_a']);

    stopKvSync();
    expect(getKvSyncState().status).toBe('off');
    // stop сохраняет отложенную мету; старый flush после этого не должен её переписывать
    const metaAfterStop = localStorage.getItem(META_KEY);
    expect(metaAfterStop).not.toBeNull();
    gate.resolve();
    await flushPromise;

    expect(t.replaceCalls).toEqual(['he_a']);
    expect(getKvSyncState().status).toBe('off');
    expect(localStorage.getItem(META_KEY)).toBe(metaAfterStop);
  });

  it('stop → re-init: старый flush не сбрасывает flushing нового прогона', async () => {
    const t1 = new ControlledTransport();
    await initKvSync('tg_999', {
      transport: t1,
      token: 'tk_test',
      flushDelayMs: 100000,
      pullIntervalMs: 100000,
    });
    localStorage.setItem('he_old', 'O');
    const gate1 = deferred();
    t1.replaceGate = gate1.promise;
    const oldFlush = flushKvNow();
    await waitUntil(() => t1.replaceCalls.includes('he_old'));

    stopKvSync();
    expect(getKvSyncState().status).toBe('off');
    // Локальный ключ убираем, чтобы новый init не переотправил его фоновым reconcile.
    localStorage.removeItem('he_old');

    const t2 = new ControlledTransport();
    await initKvSync('tg_999', {
      transport: t2,
      token: 'tk_new',
      flushDelayMs: 100000,
      pullIntervalMs: 100000,
    });
    expect(getKvSyncState().status).toBe('idle');

    localStorage.setItem('he_new', 'N');
    const gate2 = deferred();
    t2.replaceGate = gate2.promise;
    const newFlush = flushKvNow();
    await waitUntil(() => t2.replaceCalls.includes('he_new'));

    // Старый flush резолвится после re-link: его finally не должен снять flushing нового.
    gate1.resolve();
    await oldFlush;
    expect(getKvSyncState().status).toBe('syncing');

    // Пока новый flush в полёте, повторный flush обязан упереться в flushing=true.
    const extraFlush = flushKvNow();
    await Promise.resolve();
    expect(t2.replaceCalls.filter((k) => k === 'he_new')).toHaveLength(1);

    gate2.resolve();
    await newFlush;
    await extraFlush;
    expect(t2.replaceCalls.filter((k) => k === 'he_new')).toHaveLength(1);
    expect(getKvSyncState().status).toBe('idle');
  });

  it('stop → re-init: старый pull не сбрасывает pulling/dirtyDuringPull нового прогона', async () => {
    const t1 = new ControlledTransport();
    await initKvSync('tg_999', {
      transport: t1,
      token: 'tk_test',
      flushDelayMs: 100000,
      pullIntervalMs: 100000,
    });
    const oldGate = deferred();
    t1.pullGate = oldGate.promise;
    t1.seed('he_old_remote', 'OLD', Date.now(), 'tk_test');
    const oldPull = pullKvNow();
    await waitUntil(() => t1.pullCalls >= 2);

    stopKvSync();
    const t2 = new ControlledTransport();
    await initKvSync('tg_999', {
      transport: t2,
      token: 'tk_new',
      flushDelayMs: 100000,
      pullIntervalMs: 100000,
    });
    expect(t2.pullCalls).toBe(1);

    // Удалённая запись новее локальной правки — без dirtyDuringPull она бы затёрла локальную.
    t2.seed('he_keep', '"remote"', Date.now() + 60_000, 'tk_new');
    const newGate = deferred();
    t2.pullGate = newGate.promise;
    const newPull = pullKvNow();
    await waitUntil(() => t2.pullCalls === 2);

    oldGate.resolve();
    await oldPull;

    localStorage.setItem('he_keep', '"local-edit"');
    newGate.resolve();
    await newPull;

    expect(localStorage.getItem('he_old_remote')).toBeNull();
    expect(localStorage.getItem('he_keep')).toBe('"local-edit"');
  });

  it('stop сохраняет отложенный mtime: правка перед stop не затирается pull после re-init, таймеров не остаётся', async () => {
    vi.useFakeTimers();
    // Старая мета уже лежит в хранилище: без записи актуального mtime re-init
    // перечитает её и потеряет время локальной правки.
    localStorage.setItem(META_KEY, '{}');
    const t1 = new ControlledTransport();
    await initKvSync('tg_123', {
      transport: t1,
      token: 'tk_old',
      flushDelayMs: 100000,
      pullIntervalMs: 100000,
    });
    const editedAt = Date.now();
    localStorage.setItem('he_local_edit', '"my-edit"');
    // debounce metaTimer (300 мс) ещё не сработал
    expect(JSON.parse(localStorage.getItem(META_KEY) || '{}')).not.toHaveProperty('he_local_edit');

    stopKvSync();
    expect(getKvSyncState().status).toBe('off');
    expect(vi.getTimerCount()).toBe(0);
    expect(JSON.parse(localStorage.getItem(META_KEY) || '{}')).toHaveProperty('he_local_edit');

    const t2 = new ControlledTransport();
    t2.seed('he_local_edit', '"remote-old"', editedAt - 5000, 'tk_new');
    await initKvSync('tg_123', {
      transport: t2,
      token: 'tk_new',
      flushDelayMs: 100000,
      pullIntervalMs: 100000,
    });
    // Облачная версия старее локальной правки — сохранённый mtime не даёт её затереть.
    expect(localStorage.getItem('he_local_edit')).toBe('"my-edit"');
  });

  it('прямой init→init во время старого pull: старые строки не применяются, новый прогон работает', async () => {
    const t1 = new ControlledTransport();
    t1.seed('he_stale', '"old-cloud"', Date.now(), 'tk_old');
    const gate = deferred();
    t1.pullGate = gate.promise;
    const init1 = initKvSync('tg_111', {
      transport: t1,
      token: 'tk_old',
      flushDelayMs: 100000,
      pullIntervalMs: 100000,
    });
    await waitUntil(() => t1.pullCalls === 1);

    const t2 = new ControlledTransport();
    // Разруливаем старый pull прямо перед стартом нового init — окно, в котором
    // без инкремента поколения старый прогон ещё считал бы себя текущим.
    gate.resolve();
    const init2 = initKvSync('tg_222', {
      transport: t2,
      token: 'tk_new',
      flushDelayMs: 100000,
      pullIntervalMs: 100000,
    });
    const [res1, res2] = await Promise.all([init1, init2]);

    expect(res1.status).toBe('off');
    expect(res2.status).toBe('idle');
    expect(getKvSyncState().status).toBe('idle');
    expect(localStorage.getItem('he_stale')).toBeNull();
    expect(t1.replaceCalls).toEqual([]);

    // Новый прогон работает и отправляет правки в новый транспорт.
    localStorage.setItem('he_new', 'N');
    await flushKvNow();
    expect(t2.replaceCalls).toContain('he_new');
    expect(t1.replaceCalls).not.toContain('he_new');
  });

  it('прямой init→init во время старого flush: старый flush не блокирует и не сбрасывает новый прогон', async () => {
    const t1 = new ControlledTransport();
    await initKvSync('tg_111', {
      transport: t1,
      token: 'tk_old',
      flushDelayMs: 100000,
      pullIntervalMs: 100000,
    });
    localStorage.setItem('he_old', 'OLD');
    const gate1 = deferred();
    t1.replaceGate = gate1.promise;
    const oldFlush = flushKvNow();
    await waitUntil(() => t1.replaceCalls.includes('he_old'));

    const t2 = new ControlledTransport();
    const gate2 = deferred();
    t2.replaceGate = gate2.promise;
    const res = await initKvSync('tg_222', {
      transport: t2,
      token: 'tk_new',
      flushDelayMs: 100000,
      pullIntervalMs: 100000,
    });
    expect(res.status).toBe('idle');
    // Новый прогон смог начать свой flush (старый не оставил flushing=true).
    await waitUntil(() => t2.replaceCalls.includes('he_old'));

    // Старый flush завершается после re-init: он не должен снять flushing/dirty
    // нового прогона, который ещё ждёт свой gate2.
    gate1.resolve();
    await oldFlush;
    expect(getKvSyncState().status).not.toBe('off');
    expect(t2.replaceCalls.filter((k) => k === 'he_old')).toHaveLength(1);

    localStorage.setItem('he_new', 'NEW');
    const skippedFlush = flushKvNow();
    await Promise.resolve();
    expect(t2.replaceCalls).not.toContain('he_new');

    gate2.resolve();
    await skippedFlush;
    await waitUntil(() => getKvSyncState().lastSyncAt != null);
    await flushKvNow();
    expect(t2.replaceCalls).toContain('he_new');
    expect(t1.replaceCalls).not.toContain('he_new');
    expect(getKvSyncState().status).toBe('idle');
  });
});
