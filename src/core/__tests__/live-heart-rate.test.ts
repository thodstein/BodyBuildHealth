import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startLiveHeartRateWatch } from '../live-heart-rate';
import type { LiveHrState } from '../../engines/live-hr.engine';

const capgoHealth = vi.hoisted(() => ({
  isAvailable: vi.fn(),
  checkAuthorization: vi.fn(),
  requestAuthorization: vi.fn(),
  readSamples: vi.fn(),
}));
vi.mock('@capgo/capacitor-health', () => ({ Health: capgoHealth }));

const NOW = Date.parse('2026-12-20T12:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();

async function settle(times = 16) {
  for (let i = 0; i < times; i += 1) await Promise.resolve();
}

function clearCapacitor() {
  try {
    delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  } catch {
    /* noop */
  }
}

function setCapacitorPlugins(plugins: Record<string, any>) {
  (window as unknown as { Capacitor?: unknown }).Capacitor = { Plugins: plugins };
}

function authStatus(readAuthorized: string[], readDenied: string[] = []) {
  return { readAuthorized, readDenied, writeAuthorized: [], writeDenied: [] };
}

function liveSample(value = 132) {
  return {
    dataType: 'heartRate',
    value,
    unit: 'bpm',
    startDate: iso(NOW - 3000),
    endDate: iso(NOW - 1000),
    sourceName: 'Health Connect',
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  clearCapacitor();
  capgoHealth.isAvailable.mockReset();
  capgoHealth.checkAuthorization.mockReset();
  capgoHealth.requestAuthorization.mockReset();
  capgoHealth.readSamples.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  clearCapacitor();
});

describe('startLiveHeartRateWatch', () => {
  it('(a) без плагина честно отдаёт unsupported и no-op stop', () => {
    const updates: LiveHrState[] = [];
    const handle = startLiveHeartRateWatch({ onUpdate: (s) => updates.push(s), intervalMs: 5000 });
    expect(updates).toHaveLength(1);
    expect(updates[0].status).toBe('unsupported');
    expect(updates[0].bpm).toBeNull();
    expect(() => handle.stop()).not.toThrow();
  });

  it('плагин без readSamples тоже даёт unsupported', () => {
    const updates: LiveHrState[] = [];
    startLiveHeartRateWatch({ onUpdate: (s) => updates.push(s), plugin: {}, intervalMs: 5000 });
    expect(updates.at(-1)?.status).toBe('unsupported');
  });

  it('isAvailable:false → unsupported с reason, readSamples не вызывается', async () => {
    const readSamples = vi.fn();
    const plugin = {
      isAvailable: vi.fn(async () => ({ available: false, reason: 'Health Connect не установлен' })),
      checkAuthorization: vi.fn(),
      requestAuthorization: vi.fn(),
      readSamples,
    };
    const updates: LiveHrState[] = [];
    const handle = startLiveHeartRateWatch({ onUpdate: (s) => updates.push(s), plugin, intervalMs: 5000 });
    await settle();
    expect(updates.at(-1)?.status).toBe('unsupported');
    expect(updates.at(-1)?.reason).toBe('Health Connect не установлен');
    expect(readSamples).not.toHaveBeenCalled();
    expect(plugin.checkAuthorization).not.toHaveBeenCalled();
    handle.stop();
  });

  it('(b) явный requestPermission и отказ → permission_denied, readSamples не вызывается и повторных запросов нет', async () => {
    const readSamples = vi.fn();
    const plugin = {
      isAvailable: vi.fn(async () => ({ available: true })),
      checkAuthorization: vi.fn(async () => authStatus([], ['heartRate'])),
      requestAuthorization: vi.fn(async () => authStatus([], ['heartRate'])),
      readSamples,
    };
    const updates: LiveHrState[] = [];
    const handle = startLiveHeartRateWatch({
      onUpdate: (s) => updates.push(s),
      plugin,
      intervalMs: 5000,
      now: () => NOW,
      requestPermission: true,
    });
    await settle();

    expect(plugin.checkAuthorization).toHaveBeenCalledWith({ read: ['heartRate'] });
    expect(plugin.requestAuthorization).toHaveBeenCalledWith({ read: ['heartRate'] });
    expect(updates.at(-1)?.status).toBe('permission_denied');
    expect(readSamples).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(20_000);
    await settle();
    expect(readSamples).not.toHaveBeenCalled();
    expect(plugin.requestAuthorization).toHaveBeenCalledTimes(1);
    handle.stop();
  });

  it('без явного requestPermission системный запрос не показывается (старт тренировки не спамит)', async () => {
    const readSamples = vi.fn();
    const plugin = {
      isAvailable: vi.fn(async () => ({ available: true })),
      checkAuthorization: vi.fn(async () => authStatus([])),
      requestAuthorization: vi.fn(async () => authStatus(['heartRate'])),
      readSamples,
    };
    const updates: LiveHrState[] = [];
    const handle = startLiveHeartRateWatch({
      onUpdate: (s) => updates.push(s),
      plugin,
      intervalMs: 5000,
      now: () => NOW,
    });
    await settle();
    expect(updates.at(-1)?.status).toBe('permission_denied');
    expect(plugin.requestAuthorization).not.toHaveBeenCalled();
    expect(readSamples).not.toHaveBeenCalled();
    handle.stop();
  });

  it('отмена системного запроса (User cancelled) при явном действии → permission_denied', async () => {
    const plugin = {
      checkAuthorization: vi.fn(async () => authStatus([])),
      requestAuthorization: vi.fn(async () => {
        throw new Error('User cancelled');
      }),
      readSamples: vi.fn(),
    };
    const updates: LiveHrState[] = [];
    const handle = startLiveHeartRateWatch({
      onUpdate: (s) => updates.push(s),
      plugin,
      intervalMs: 5000,
      requestPermission: true,
    });
    await settle();
    expect(updates.at(-1)?.status).toBe('permission_denied');
    handle.stop();
  });

  it('checkAuthorization без доступа и без requestAuthorization → permission_denied', async () => {
    const readSamples = vi.fn();
    const plugin = {
      checkAuthorization: vi.fn(async () => authStatus([])),
      readSamples,
    };
    const updates: LiveHrState[] = [];
    const handle = startLiveHeartRateWatch({ onUpdate: (s) => updates.push(s), plugin, intervalMs: 5000 });
    await settle();
    expect(updates.at(-1)?.status).toBe('permission_denied');
    expect(readSamples).not.toHaveBeenCalled();
    handle.stop();
  });

  it('(c) успешный live sample 132 → onUpdate live, запросы с окном lookback, без спама одинаковым', async () => {
    const plugin = {
      isAvailable: vi.fn(async () => ({ available: true })),
      checkAuthorization: vi.fn(async () => authStatus(['heartRate'])),
      requestAuthorization: vi.fn(async () => authStatus(['heartRate'])),
      readSamples: vi.fn(async () => ({ samples: [liveSample(132)] })),
    };
    const updates: LiveHrState[] = [];
    const handle = startLiveHeartRateWatch({
      onUpdate: (s) => updates.push(s),
      plugin,
      intervalMs: 5000,
      now: () => NOW,
    });
    await settle();

    expect(plugin.requestAuthorization).not.toHaveBeenCalled();
    expect(plugin.readSamples).toHaveBeenCalledWith({
      dataType: 'heartRate',
      startDate: new Date(NOW - 45_000).toISOString(),
      endDate: new Date(NOW).toISOString(),
      limit: 20,
      ascending: true,
    });
    expect(updates).toHaveLength(1);
    expect(updates[0]).toEqual({
      status: 'live',
      bpm: 132,
      sampleAt: NOW - 1000,
      source: 'Health Connect',
      ageSec: 1,
      updatedAt: NOW,
    });

    // Второй тик с теми же данными (тот же now) не должен повторять onUpdate.
    await vi.advanceTimersByTimeAsync(5000);
    await settle();
    expect(plugin.readSamples).toHaveBeenCalledTimes(2);
    expect(updates).toHaveLength(1);
    handle.stop();
  });

  it('находит плагин в window.Capacitor.Plugins (HealthConnect) без opts.plugin', async () => {
    setCapacitorPlugins({
      HealthConnect: {
        checkAuthorization: vi.fn(async () => authStatus(['heartRate'])),
        readSamples: vi.fn(async () => ({ samples: [liveSample(141)] })),
      },
    });
    const updates: LiveHrState[] = [];
    const handle = startLiveHeartRateWatch({
      onUpdate: (s) => updates.push(s),
      intervalMs: 5000,
      now: () => NOW,
    });
    await settle();
    expect(updates.at(-1)).toMatchObject({ status: 'live', bpm: 141 });
    handle.stop();
  });

  it('свежий запуск APK: плагина нет в Plugins, но native Health доступен → динамический импорт', async () => {
    capgoHealth.isAvailable.mockResolvedValue({ available: true });
    capgoHealth.checkAuthorization.mockResolvedValue(authStatus(['heartRate']));
    capgoHealth.readSamples.mockResolvedValue({ samples: [liveSample(128)] });
    (window as unknown as { Capacitor?: unknown }).Capacitor = {
      Plugins: {},
      isNativePlatform: () => true,
      isPluginAvailable: (name: string) => name === 'Health',
    };
    const updates: LiveHrState[] = [];
    const handle = startLiveHeartRateWatch({
      onUpdate: (s) => updates.push(s),
      intervalMs: 5000,
      now: () => NOW,
    });
    await settle(40);
    expect(capgoHealth.checkAuthorization).toHaveBeenCalledWith({ read: ['heartRate'] });
    expect(capgoHealth.readSamples).toHaveBeenCalled();
    expect(updates.at(-1)).toMatchObject({ status: 'live', bpm: 128 });
    handle.stop();
  });

  it('web-рантайм (нет Capacitor) не пытается грузить нативный плагин', async () => {
    const updates: LiveHrState[] = [];
    const handle = startLiveHeartRateWatch({ onUpdate: (s) => updates.push(s), intervalMs: 5000 });
    expect(updates).toHaveLength(1);
    expect(updates[0].status).toBe('unsupported');
    await settle(40);
    expect(capgoHealth.readSamples).not.toHaveBeenCalled();
    expect(capgoHealth.checkAuthorization).not.toHaveBeenCalled();
    handle.stop();
  });

  it('Capacitor без isNativePlatform() или с isNativePlatform()=false не грузит плагин', async () => {
    const updates1: LiveHrState[] = [];
    (window as unknown as { Capacitor?: unknown }).Capacitor = { Plugins: {} };
    const h1 = startLiveHeartRateWatch({ onUpdate: (s) => updates1.push(s), intervalMs: 5000 });
    expect(updates1.at(-1)?.status).toBe('unsupported');
    h1.stop();
    await settle(30);
    expect(capgoHealth.checkAuthorization).not.toHaveBeenCalled();

    const updates2: LiveHrState[] = [];
    (window as unknown as { Capacitor?: unknown }).Capacitor = {
      Plugins: {},
      isNativePlatform: () => false,
    };
    const h2 = startLiveHeartRateWatch({ onUpdate: (s) => updates2.push(s), intervalMs: 5000 });
    expect(updates2.at(-1)?.status).toBe('unsupported');
    h2.stop();
    await settle(30);
    expect(capgoHealth.checkAuthorization).not.toHaveBeenCalled();
  });

  it('явный запрос доступа и успешное разрешение → readSamples стартует', async () => {
    const plugin = {
      checkAuthorization: vi.fn(async () => authStatus([])),
      requestAuthorization: vi.fn(async () => authStatus(['heartRate'])),
      readSamples: vi.fn(async () => ({ samples: [liveSample(135)] })),
    };
    const updates: LiveHrState[] = [];
    const handle = startLiveHeartRateWatch({
      onUpdate: (s) => updates.push(s),
      plugin,
      intervalMs: 5000,
      now: () => NOW,
      requestPermission: true,
    });
    await settle();
    expect(plugin.requestAuthorization).toHaveBeenCalledTimes(1);
    expect(plugin.readSamples).toHaveBeenCalledTimes(1);
    expect(updates.at(-1)).toMatchObject({ status: 'live', bpm: 135 });
    handle.stop();
  });

  it('(d) нет samples и нет previous → no_data без выдуманных значений', async () => {
    const plugin = {
      checkAuthorization: vi.fn(async () => authStatus(['heartRate'])),
      readSamples: vi.fn(async () => ({ samples: [] })),
    };
    const updates: LiveHrState[] = [];
    const handle = startLiveHeartRateWatch({
      onUpdate: (s) => updates.push(s),
      plugin,
      intervalMs: 5000,
      now: () => NOW,
    });
    await settle();
    expect(updates.at(-1)).toEqual({
      status: 'no_data',
      bpm: null,
      sampleAt: null,
      source: null,
      ageSec: null,
      updatedAt: NOW,
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await settle();
    expect(updates).toHaveLength(1);
    handle.stop();
  });

  it('(e) stop() очищает interval и запрещает поздние onUpdate', async () => {
    const nowRef = { current: NOW };
    const readSamples = vi.fn(async () => ({ samples: [liveSample(132)] }));
    const plugin = {
      checkAuthorization: vi.fn(async () => authStatus(['heartRate'])),
      readSamples,
    };
    const updates: LiveHrState[] = [];
    const handle = startLiveHeartRateWatch({
      onUpdate: (s) => updates.push(s),
      plugin,
      intervalMs: 5000,
      now: () => nowRef.current,
    });
    await settle();
    expect(updates.at(-1)?.status).toBe('live');
    const countAfterFirst = updates.length;
    expect(readSamples).toHaveBeenCalledTimes(1);

    handle.stop();
    nowRef.current += 15_000;
    await vi.advanceTimersByTimeAsync(20_000);
    await settle();
    expect(readSamples).toHaveBeenCalledTimes(1);
    expect(updates).toHaveLength(countAfterFirst);
  });

  it('ошибка readSamples с denied/permission → permission_denied и опрос остановлен', async () => {
    const readSamples = vi.fn(async () => {
      throw new Error('Permission denied by user');
    });
    const plugin = {
      checkAuthorization: vi.fn(async () => authStatus(['heartRate'])),
      readSamples,
    };
    const updates: LiveHrState[] = [];
    const handle = startLiveHeartRateWatch({ onUpdate: (s) => updates.push(s), plugin, intervalMs: 5000 });
    await settle();
    expect(updates.at(-1)?.status).toBe('permission_denied');
    await vi.advanceTimersByTimeAsync(15_000);
    await settle();
    expect(readSamples).toHaveBeenCalledTimes(1);
    handle.stop();
  });

  it('прочая ошибка readSamples → no_data с reason, без всплытия наружу', async () => {
    const plugin = {
      checkAuthorization: vi.fn(async () => authStatus(['heartRate'])),
      readSamples: vi.fn(async () => {
        throw new Error('timeout');
      }),
    };
    const updates: LiveHrState[] = [];
    const handle = startLiveHeartRateWatch({ onUpdate: (s) => updates.push(s), plugin, intervalMs: 5000 });
    await settle();
    expect(updates.at(-1)?.status).toBe('no_data');
    expect(updates.at(-1)?.reason).toContain('timeout');
    handle.stop();
  });
});
