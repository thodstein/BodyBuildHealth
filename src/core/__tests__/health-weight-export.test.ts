/**
 * health-weight-export.test.ts — выгрузка замеров веса в Health Connect / Apple Health
 * (`exportWeightToHealth`).
 *
 * Проверяем: без нативного плагина — честный отказ без имитации; в APK зовётся
 * `requestAuthorization({ read: [], write: ['weight'] })` и по одному `saveSample`
 * на валидный замер (килограммы, сортировка по дате, лимит max); отказ в записи
 * и частичные ошибки не теряются; запись тренировок не имитируется.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

describe('exportWeightToHealth', () => {
  const origCapacitor = (window as any).Capacitor;

  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    delete (window as any).Capacitor;
  });

  afterEach(() => {
    if (origCapacitor === undefined) delete (window as any).Capacitor;
    else (window as any).Capacitor = origCapacitor;
    vi.restoreAllMocks();
  });

  it('в web/без плагина — честный отказ и ни одного saveSample', async () => {
    vi.doMock('../app-platform', () => ({ isCapacitorNative: () => false }));
    const { exportWeightToHealth } = await import('../health-telemetry-bridge');
    const res = await exportWeightToHealth([{ date: '2026-12-01', weight: 82.4 }]);
    expect(res.ok).toBe(false);
    expect(res.saved).toBe(0);
    expect(res.total).toBe(1);
    expect(res.message).toMatch(/недоступн|Веб|Telegram/i);
  });

  it('пустой/битый список — отказ без обращения к плагину', async () => {
    const saveSample = vi.fn();
    (window as any).Capacitor = {
      getPlatform: () => 'android',
      Plugins: { Health: { saveSample, requestAuthorization: vi.fn() } },
    };
    vi.doMock('../app-platform', () => ({ isCapacitorNative: () => true }));
    const { exportWeightToHealth } = await import('../health-telemetry-bridge');
    const res = await exportWeightToHealth([
      { date: 'битая', weight: 80 },
      { date: '2026-02-31', weight: 80 }, // несуществующая календарная дата
      { date: '2026-12-01', weight: 0 },
      { date: '2026-12-02', weight: 999 },
    ]);
    expect(res.ok).toBe(false);
    expect(res.total).toBe(0);
    expect(saveSample).not.toHaveBeenCalled();
  });

  it('в APK: запрашивает write:weight, сохраняет по одному замеру (кг), сортирует и клипает max', async () => {
    const requestAuthorization = vi.fn(async () => ({ writeAuthorized: ['weight'], writeDenied: [] }));
    const saveSample = vi.fn(
      async (_sample: { dataType: string; value: number; unit: string; startDate: string; endDate: string }) =>
        undefined,
    );
    (window as any).Capacitor = {
      getPlatform: () => 'android',
      Plugins: { Health: { requestAuthorization, saveSample } },
    };
    vi.doMock('../app-platform', () => ({ isCapacitorNative: () => true }));
    const { exportWeightToHealth } = await import('../health-telemetry-bridge');
    const res = await exportWeightToHealth(
      [
        { date: '2026-12-03', weight: 81.26 },
        { date: '2026-12-01', weight: 82.04 },
        { date: '2026-12-02', weight: 81.5 },
      ],
      { max: 2 },
    );
    expect(requestAuthorization).toHaveBeenCalledWith({ read: [], write: ['weight'] });
    expect(saveSample).toHaveBeenCalledTimes(2);
    const calls = saveSample.mock.calls.map((c) => c[0] as any);
    // Сортировка по дате и обрезка до последних двух (max: 2).
    expect(calls[0]).toMatchObject({ dataType: 'weight', value: 81.5, unit: 'kilogram' });
    expect(calls[1]).toMatchObject({ dataType: 'weight', value: 81.3, unit: 'kilogram' });
    expect(new Date(calls[0].startDate).toISOString()).toBe(calls[0].startDate);
    expect(calls[0].endDate).toBe(calls[0].startDate);
    expect(res).toMatchObject({ ok: true, saved: 2, failed: 0, total: 2 });
  });

  it('отказ в разрешении write:weight — без saveSample и понятное сообщение', async () => {
    const requestAuthorization = vi.fn(async () => ({ writeAuthorized: [], writeDenied: ['weight'] }));
    const saveSample = vi.fn(async () => undefined);
    (window as any).Capacitor = {
      getPlatform: () => 'android',
      Plugins: { Health: { requestAuthorization, saveSample } },
    };
    vi.doMock('../app-platform', () => ({ isCapacitorNative: () => true }));
    const { exportWeightToHealth } = await import('../health-telemetry-bridge');
    const res = await exportWeightToHealth([{ date: '2026-12-01', weight: 82 }]);
    expect(saveSample).not.toHaveBeenCalled();
    expect(res).toMatchObject({ ok: false, saved: 0, failed: 0, total: 1 });
    expect(res.message).toMatch(/разрешени/i);
  });

  it('частичная ошибка saveSample — честные счётчики saved/failed', async () => {
    let n = 0;
    const saveSample = vi.fn(async () => {
      n += 1;
      if (n === 1) throw new Error('rate limited');
    });
    (window as any).Capacitor = {
      getPlatform: () => 'android',
      Plugins: { Health: { requestAuthorization: vi.fn(async () => ({})), saveSample } },
    };
    vi.doMock('../app-platform', () => ({ isCapacitorNative: () => true }));
    const { exportWeightToHealth } = await import('../health-telemetry-bridge');
    const res = await exportWeightToHealth([
      { date: '2026-12-01', weight: 82 },
      { date: '2026-12-02', weight: 81.5 },
    ]);
    expect(res).toMatchObject({ ok: true, saved: 1, failed: 1, total: 2 });
    expect(res.message).toMatch(/1 из 2/);
    expect(res.message).toMatch(/не удалось 1/);
  });

  it('повторная выгрузка не дублирует уже сохранённые замеры (идемпотентность по дата|кг)', async () => {
    const requestAuthorization = vi.fn(async () => ({ writeAuthorized: ['weight'], writeDenied: [] }));
    const saveSample = vi.fn(async () => undefined);
    (window as any).Capacitor = {
      getPlatform: () => 'android',
      Plugins: { Health: { requestAuthorization, saveSample } },
    };
    vi.doMock('../app-platform', () => ({ isCapacitorNative: () => true }));
    const { exportWeightToHealth } = await import('../health-telemetry-bridge');
    const entries = [
      { date: '2026-12-01', weight: 82 },
      { date: '2026-12-02', weight: 81.5 },
    ];
    const first = await exportWeightToHealth(entries);
    expect(first).toMatchObject({ ok: true, saved: 2, failed: 0, total: 2 });
    expect(saveSample).toHaveBeenCalledTimes(2);

    const second = await exportWeightToHealth(entries);
    expect(second).toMatchObject({ ok: true, saved: 0, failed: 0, total: 0 });
    expect(saveSample).toHaveBeenCalledTimes(2);
    expect(second.message).toMatch(/уже выгружены/);

    // Новый замер догружается, старые повторно не пишутся.
    const third = await exportWeightToHealth([...entries, { date: '2026-12-03', weight: 81 }]);
    expect(third).toMatchObject({ ok: true, saved: 1, failed: 0, total: 1 });
    expect(saveSample).toHaveBeenCalledTimes(3);
    expect(third.message).toMatch(/1 из 1/);
  });

  it('плагин без saveSample — отказ, запись тренировок не имитируется', async () => {
    (window as any).Capacitor = {
      getPlatform: () => 'android',
      Plugins: { Health: { readRecords: vi.fn(), queryWorkouts: vi.fn() } },
    };
    vi.doMock('../app-platform', () => ({ isCapacitorNative: () => true }));
    const { exportWeightToHealth } = await import('../health-telemetry-bridge');
    const res = await exportWeightToHealth([{ date: '2026-12-01', weight: 82 }]);
    expect(res.ok).toBe(false);
    expect(res.saved).toBe(0);
    expect(res.message).toMatch(/saveSample|sample/i);
  });
});
