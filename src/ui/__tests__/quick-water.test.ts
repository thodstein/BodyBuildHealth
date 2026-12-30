/**
 * quick-water.test.ts — контракт быстрой записи воды +250 мл (quick-water.ts).
 *
 * Проверяет вынесенную из NativeFab логику:
 *  • APK: очередь виджета (`queueWaterMl(250)`), отказ `-1` — ошибка без успеха;
 *  • web/TG: запись в канонический `he_water_log`, событие `he-water-updated`,
 *    кап 10000 мл/день, миграция одиночного формата и битого JSON;
 *  • ошибка записи (квота) — тост ошибки и откат ключа к прежнему значению;
 *  • RU/EN тексты тостов и возвращаемый результат `{ ok, totalMl }`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../core/widget-bridge', () => ({
  queueWaterMl: vi.fn(async () => 1),
}));

import { QUICK_WATER_ML, appendWaterToday, logQuickWater } from '../native/quick-water';
import { toastStore } from '../../core/toast';
import { localIsoDate } from '../../core/local-date';
import { setLocale } from '../../data/interactions-labels';
import { queueWaterMl } from '../../core/widget-bridge';

const mockedQueueWater = queueWaterMl as unknown as {
  mockClear: () => void;
  mockResolvedValue: (value: number) => void;
  mockResolvedValueOnce: (value: number) => void;
  mockRejectedValueOnce: (error: Error) => void;
  mock: { calls: unknown[][] };
};

async function resetPlatform() {
  const { resetAppPlatformCache } = await import('../../core/app-platform');
  resetAppPlatformCache();
}

function setCapacitorNative() {
  (window as unknown as { Capacitor?: unknown }).Capacitor = {
    isNativePlatform: () => true,
  };
}

beforeEach(async () => {
  vi.unstubAllEnvs();
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  mockedQueueWater.mockClear();
  mockedQueueWater.mockResolvedValue(1);
  setLocale('ru');
  await resetPlatform();
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  setLocale('ru');
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  await resetPlatform();
});

describe('quick-water — порция и web-дневник', () => {
  it('порция быстрой воды — 250 мл', () => {
    expect(QUICK_WATER_ML).toBe(250);
  });

  it('web: +250 пишется в he_water_log, шлёт he-water-updated и показывает успех', async () => {
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const error = vi.spyOn(toastStore, 'error').mockImplementation(() => {});
    const events: string[] = [];
    const onWater = () => events.push('water');
    window.addEventListener('he-water-updated', onWater);
    try {
      const today = localIsoDate();
      localStorage.setItem(
        'he_water_log',
        JSON.stringify([
          { date: '2000-01-01', amountMl: 1000 },
          { date: today, amountMl: 500 },
        ]),
      );

      const result = await logQuickWater();

      expect(result).toEqual({ ok: true, totalMl: 750 });
      const log = JSON.parse(localStorage.getItem('he_water_log') || '[]') as { date: string; amountMl: number }[];
      expect(log.find((e) => e.date === today)?.amountMl).toBe(750);
      expect(log.find((e) => e.date === '2000-01-01')?.amountMl).toBe(1000);
      expect(events).toEqual(['water']);
      expect(mockedQueueWater.mock.calls).toHaveLength(0);
      expect(success).toHaveBeenCalledTimes(1);
      expect(String(success.mock.calls[0][0])).toContain('+250');
      expect(String(success.mock.calls[0][0])).toContain('дневник воды');
      expect(error).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('he-water-updated', onWater);
    }
  });

  it('web: дневной кап 10000 мл не превышается', async () => {
    vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const today = localIsoDate();
    localStorage.setItem('he_water_log', JSON.stringify([{ date: today, amountMl: 9950 }]));

    const result = await logQuickWater();

    expect(result).toEqual({ ok: true, totalMl: 10000 });
    const log = JSON.parse(localStorage.getItem('he_water_log') || '[]') as { date: string; amountMl: number }[];
    expect(log.find((e) => e.date === today)?.amountMl).toBe(10000);
  });

  it('web: на капе 10000 тост — «цель достигнута» (без +250), а сумма выше капа не уменьшается', async () => {
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const today = localIsoDate();
    localStorage.setItem('he_water_log', JSON.stringify([{ date: today, amountMl: 10000 }]));

    const atCap = await logQuickWater();
    expect(atCap).toEqual({ ok: true, totalMl: 10000 });
    const msg = String(success.mock.calls[0][0]);
    expect(msg).toContain('Дневная цель воды достигнута');
    expect(msg).not.toContain('+250');
    expect(msg).not.toContain('+0');

    success.mockClear();
    localStorage.setItem('he_water_log', JSON.stringify([{ date: today, amountMl: 9950 }]));
    const beforeCap = await logQuickWater();
    expect(beforeCap).toEqual({ ok: true, totalMl: 10000 });
    expect(String(success.mock.calls[0][0])).toContain('+50');

    // День выше капа (наследие addWater) — быстрая запись не уменьшает сумму.
    localStorage.setItem('he_water_log', JSON.stringify([{ date: today, amountMl: 10500 }]));
    const aboveCap = await logQuickWater();
    expect(aboveCap).toEqual({ ok: true, totalMl: 10500 });
    const log = JSON.parse(localStorage.getItem('he_water_log') || '[]') as { date: string; amountMl: number }[];
    expect(log.find((e) => e.date === today)?.amountMl).toBe(10500);
  });

  it('web: ошибка записи (квота) → тост ошибки, ok:false и прежний лог цел', async () => {
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const error = vi.spyOn(toastStore, 'error').mockImplementation(() => {});
    const today = localIsoDate();
    const prev = JSON.stringify([{ date: today, amountMl: 400 }]);
    localStorage.setItem('he_water_log', prev);
    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string) => {
      if (key === 'he_water_log') throw new Error('QuotaExceededError');
    });
    try {
      const result = await logQuickWater();

      expect(result).toEqual({ ok: false, totalMl: 0 });
      expect(error).toHaveBeenCalledTimes(1);
      expect(error.mock.calls[0][0]).toBe('Не получилось записать воду');
      expect(success).not.toHaveBeenCalled();
      expect(localStorage.getItem('he_water_log')).toBe(prev);
      expect(localStorage.getItem('he_widget_fallback_queue')).toBeNull();
    } finally {
      setSpy.mockRestore();
    }
  });

  it('web: старый одиночный объект мигрирует в массив без потери мл', async () => {
    vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const today = localIsoDate();
    localStorage.setItem('he_water_log', JSON.stringify({ date: today, amountMl: 100 }));

    const result = await logQuickWater();

    expect(result).toEqual({ ok: true, totalMl: 350 });
    const log = JSON.parse(localStorage.getItem('he_water_log') || '[]') as unknown;
    expect(Array.isArray(log)).toBe(true);
    expect((log as { date: string; amountMl: number }[])[0]).toMatchObject({ date: today, amountMl: 350 });
  });

  it('web: битый JSON → сырьё в he_water_log_damaged, лог начинается заново', async () => {
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const error = vi.spyOn(toastStore, 'error').mockImplementation(() => {});
    const today = localIsoDate();
    const raw = '{"date":"битый",';
    localStorage.setItem('he_water_log', raw);

    const result = await logQuickWater();

    expect(result).toEqual({ ok: true, totalMl: 250 });
    expect(error).not.toHaveBeenCalled();
    expect(success).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('he_water_log_damaged')).toBe(raw);
    const log = JSON.parse(localStorage.getItem('he_water_log') || '[]') as { date: string; amountMl: number }[];
    expect(log).toEqual([{ date: today, amountMl: 250 }]);
  });

  it('EN-локаль: тост успеха и ошибки — на английском', async () => {
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const error = vi.spyOn(toastStore, 'error').mockImplementation(() => {});
    setLocale('en');

    const result = await logQuickWater();

    expect(result.ok).toBe(true);
    expect(error).not.toHaveBeenCalled();
    expect(String(success.mock.calls[0][0])).toContain('+250 ml');
    expect(String(success.mock.calls[0][0])).toContain('water diary');
  });

  it('appendWaterToday: ml клампится в 1..2000, NaN → QUICK_WATER_ML', () => {
    vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const today = localIsoDate();
    localStorage.clear();

    expect(appendWaterToday(99999)).toEqual({ ok: true, totalMl: 2000 });
    localStorage.clear();
    expect(appendWaterToday(0)).toEqual({ ok: true, totalMl: 1 });
    localStorage.clear();
    expect(appendWaterToday(Number.NaN)).toEqual({ ok: true, totalMl: 250 });
    const log = JSON.parse(localStorage.getItem('he_water_log') || '[]') as { date: string; amountMl: number }[];
    expect(log).toEqual([{ date: today, amountMl: 250 }]);
  });
});

describe('quick-water — APK (очередь виджета)', () => {
  it('APK: вода уходит в queueWaterMl(250), he_water_log не трогается', async () => {
    setCapacitorNative();
    await resetPlatform();
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const error = vi.spyOn(toastStore, 'error').mockImplementation(() => {});

    const result = await logQuickWater();

    expect(result.ok).toBe(true);
    expect(mockedQueueWater.mock.calls).toHaveLength(1);
    expect(mockedQueueWater.mock.calls[0][0]).toBe(250);
    expect(success).toHaveBeenCalledTimes(1);
    expect(String(success.mock.calls[0][0])).toContain('+250');
    expect(String(success.mock.calls[0][0])).toContain('Главную');
    expect(error).not.toHaveBeenCalled();
    expect(localStorage.getItem('he_water_log')).toBeNull();
  });

  it('APK: отказ очереди (-1) → тост ошибки и ok:false, без ложного успеха', async () => {
    setCapacitorNative();
    await resetPlatform();
    mockedQueueWater.mockResolvedValueOnce(-1);
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const error = vi.spyOn(toastStore, 'error').mockImplementation(() => {});

    const result = await logQuickWater();

    expect(result).toEqual({ ok: false, totalMl: 0 });
    expect(error).toHaveBeenCalledTimes(1);
    expect(success).not.toHaveBeenCalled();
  });

  it('APK: исключение моста → тост ошибки и ok:false', async () => {
    setCapacitorNative();
    await resetPlatform();
    mockedQueueWater.mockRejectedValueOnce(new Error('bridge down'));
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const error = vi.spyOn(toastStore, 'error').mockImplementation(() => {});

    const result = await logQuickWater();

    expect(result).toEqual({ ok: false, totalMl: 0 });
    expect(error).toHaveBeenCalledTimes(1);
    expect(success).not.toHaveBeenCalled();
  });
});
