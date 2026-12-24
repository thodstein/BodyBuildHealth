import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ARM_WEARABLE_NOTE,
  ARM_WEARABLE_STALE_NOTE,
  armWearableFreshness,
  armWearableSummary,
  mergeWearableIntoArmReadiness,
  parseArmWearableImport,
  readArmWearableDaily,
} from '../arm-wearable.engine';
import type { ArmReadinessProfile } from '../arm-readiness.engine';

const KEY = 'he_wearable_daily';
const TODAY = '2026-12-17';

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('arm-wearable: readArmWearableDaily', () => {
  it('нет ключа / пустой объект / битый JSON → null', () => {
    expect(readArmWearableDaily()).toBeNull();
    localStorage.setItem(KEY, '{}');
    expect(readArmWearableDaily()).toBeNull();
    localStorage.setItem(KEY, '{bad json');
    expect(readArmWearableDaily()).toBeNull();
    localStorage.setItem(KEY, 'null');
    expect(readArmWearableDaily()).toBeNull();
  });

  it('валидный he_wearable_daily → читает и санитизирует (лишние/битые поля отбрасываются)', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        morningHRV: 62,
        restingHR: 54,
        sleepHours: 7.5,
        steps: 8400,
        hrvBaseline: 60,
        date: TODAY,
        source: 'apple_health',
        syncedAt: '2026-12-17T08:00:00Z',
      }),
    );
    const w = readArmWearableDaily();
    expect(w).not.toBeNull();
    expect(w).toEqual({
      morningHRV: 62,
      restingHR: 54,
      sleepHours: 7.5,
      hrvBaseline: 60,
      date: TODAY,
      source: 'apple_health',
      syncedAt: '2026-12-17T08:00:00Z',
    });
    // steps не входит в ARM-форму носимого
    expect((w as any).steps).toBeUndefined();
  });

  it('отрицательные/ноль/NaN/строки вместо чисел отбрасываются', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        morningHRV: -5,
        restingHR: 0,
        sleepHours: '7.5',
        date: 123,
        source: 42,
      }),
    );
    expect(readArmWearableDaily()).toBeNull();

    localStorage.setItem(
      KEY,
      JSON.stringify({ morningHRV: 62, restingHR: -1, sleepHours: 'bad', date: TODAY, source: 'garmin_import' }),
    );
    expect(readArmWearableDaily()).toEqual({ morningHRV: 62, date: TODAY, source: 'garmin_import' });
  });

  it('сбой чтения хранилища → null без исключения', () => {
    localStorage.setItem(KEY, JSON.stringify({ morningHRV: 62, date: TODAY }));
    const spy = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('storage denied');
    });
    expect(readArmWearableDaily()).toBeNull();
    spy.mockRestore();
    expect(readArmWearableDaily()?.morningHRV).toBe(62);
  });
});

describe('arm-wearable: mergeWearableIntoArmReadiness', () => {
  it('носимое перекрывает сон и HRV только положительными значениями', () => {
    const base = { sleepHours: 6, hrvMs: 50 };
    const merged = mergeWearableIntoArmReadiness(base, { morningHRV: 70, sleepHours: 8 });
    expect(merged.hrvMs).toBe(70);
    expect(merged.sleepHours).toBe(8);
    // исходный объект не мутирован
    expect(base).toEqual({ sleepHours: 6, hrvMs: 50 });
  });

  it('некорректные значения носимого не перекрывают ручные; null → base', () => {
    const m1 = mergeWearableIntoArmReadiness({ hrvMs: 50, sleepHours: 6 }, { morningHRV: -5, sleepHours: 0 });
    expect(m1.hrvMs).toBe(50);
    expect(m1.sleepHours).toBe(6);
    const m2 = mergeWearableIntoArmReadiness({ hrvMs: 50 }, null);
    expect(m2).toEqual({ hrvMs: 50 });
  });

  it('заполняет только отсутствующие поля и не выдумывает метрики', () => {
    const merged = mergeWearableIntoArmReadiness<ArmReadinessProfile>({}, { sleepHours: 7.5 });
    expect(merged.sleepHours).toBe(7.5);
    expect(merged.hrvMs).toBeUndefined();
  });
});

describe('arm-wearable: armWearableFreshness', () => {
  it('fresh/stale/unknown детерминированно при явном todayIso', () => {
    expect(armWearableFreshness({ date: TODAY }, TODAY)).toBe('fresh');
    expect(armWearableFreshness({ date: '2026-12-16' }, TODAY)).toBe('stale');
    expect(armWearableFreshness({ date: '2026-12-17T08:00:00Z' }, TODAY)).toBe('fresh');
    expect(armWearableFreshness({}, TODAY)).toBe('unknown');
    expect(armWearableFreshness(null, TODAY)).toBe('unknown');
    expect(armWearableFreshness({ date: '2026-13-99' }, TODAY)).toBe('unknown');
    expect(armWearableFreshness({ date: 'not-a-date' }, TODAY)).toBe('unknown');
    expect(armWearableFreshness({ date: TODAY }, 'bad-today')).toBe('unknown');
    // повторный вызов с теми же аргументами — тот же результат
    expect(armWearableFreshness({ date: '2026-12-16' }, TODAY)).toBe('stale');
  });
});

describe('arm-wearable: armWearableSummary', () => {
  it('без данных → available false, lines пустые, factor null, note честный', () => {
    const s = armWearableSummary(null, TODAY);
    expect(s.available).toBe(false);
    expect(s.lines).toEqual([]);
    expect(s.factor).toBeNull();
    expect(s.freshness).toBe('unknown');
    expect(s.note).toBe(ARM_WEARABLE_NOTE);
    expect(s.note).toContain('эвристика BB-движка');
    expect(s.note).toContain('данные локальны');
    expect(armWearableSummary({ date: TODAY }, TODAY).available).toBe(false);
  });

  it('свежие данные: строка метрик, фактор 1.03, note', () => {
    const s = armWearableSummary(
      { morningHRV: 62, restingHR: 54, sleepHours: 7.5, date: TODAY, source: 'apple_health' },
      TODAY,
    );
    expect(s.available).toBe(true);
    expect(s.freshness).toBe('fresh');
    expect(s.lines[0]).toBe('HRV 62 мс · пульс покоя 54 · сон 7.5 ч · дата 2026-12-17 · источник apple_health');
    expect(s.factor).toBe(1.03);
    expect(s.factor!).toBeGreaterThanOrEqual(0.8);
    expect(s.factor!).toBeLessThanOrEqual(1.05);
    expect(s.lines.some((l) => l.includes('фактор восстановления 1.03'))).toBe(true);
    expect(s.note).toContain('эвристика BB-движка');
    expect(s.note).toContain('данные локальны');
  });

  it('устаревшая дата → freshness stale + предупреждение в lines', () => {
    const s = armWearableSummary({ morningHRV: 62, date: '2026-12-15' }, TODAY);
    expect(s.available).toBe(true);
    expect(s.freshness).toBe('stale');
    expect(s.lines[0]).toContain('дата 2026-12-15');
    expect(s.lines).toContain(ARM_WEARABLE_STALE_NOTE);
    expect(s.lines.some((l) => l.includes('устарели'))).toBe(true);
  });

  it('фактор зажат в 0.80..1.05 (BB-эвристика): низкие значения → 0.80, высокие → 1.05', () => {
    const low = armWearableSummary(
      { morningHRV: 30, hrvBaseline: 100, restingHR: 90, sleepHours: 3, date: TODAY },
      TODAY,
    );
    expect(low.factor).toBe(0.8);
    const high = armWearableSummary({ morningHRV: 80, sleepHours: 8, date: TODAY }, TODAY);
    expect(high.factor).toBe(1.05);
    for (const f of [low.factor!, high.factor!]) {
      expect(f).toBeGreaterThanOrEqual(0.8);
      expect(f).toBeLessThanOrEqual(1.05);
    }
  });

  it('персональный hrvBaseline из носимого учитывается фактором', () => {
    const s = armWearableSummary({ morningHRV: 45, hrvBaseline: 60, date: TODAY }, TODAY);
    // ratio 0.75 < 0.8 → -0.12 → 0.88 (без baseline popul. порог 45 дал бы 0.93)
    expect(s.factor).toBe(0.88);
  });

  it('источник huawei_health сохраняется в чтении и сводке (raw-подпись не меняется)', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        morningHRV: 62,
        restingHR: 54,
        sleepHours: 7.5,
        date: TODAY,
        source: 'huawei_health',
      }),
    );
    const w = readArmWearableDaily();
    expect(w).not.toBeNull();
    expect(w?.source).toBe('huawei_health');
    expect(w?.morningHRV).toBe(62);

    const s = armWearableSummary(
      { morningHRV: 62, restingHR: 54, sleepHours: 7.5, date: TODAY, source: 'huawei_health' },
      TODAY,
    );
    expect(s.available).toBe(true);
    expect(s.freshness).toBe('fresh');
    expect(s.lines[0]).toContain('источник huawei_health');
    expect(s.factor).not.toBeNull();
    expect(s.factor!).toBeGreaterThanOrEqual(0.8);
    expect(s.factor!).toBeLessThanOrEqual(1.05);
  });
});

describe('arm-wearable: parseArmWearableImport', () => {
  it('валидный CSV → ok, daily и importedDays, без записи в хранилище', () => {
    const setSpy = vi.spyOn(localStorage, 'setItem');
    const res = parseArmWearableImport(
      [
        'date,hrv,rhr,sleep,steps',
        '2026-12-08,70,54,8.0,9000',
        '2026-12-09,72,53,7.8,9500',
        '2026-12-10,50,62,6.2,6500',
      ].join('\n'),
    );
    expect(res.ok).toBe(true);
    expect(res.importedDays).toHaveLength(3);
    expect(res.daily).not.toBeNull();
    expect(res.daily!.date).toBe('2026-12-10');
    expect(res.daily!.morningHRV).toBe(50);
    expect(res.daily!.restingHR).toBe(62);
    expect(res.daily!.sleepHours).toBe(6.2);
    expect(res.error).toBeUndefined();
    expect(setSpy).not.toHaveBeenCalled();
    setSpy.mockRestore();
  });

  it('валидный JSON-массив → берётся последняя по дате запись', () => {
    const res = parseArmWearableImport(
      JSON.stringify([
        { date: '2026-12-16', hrv: 60, rhr: 55, sleep: 7.5 },
        { date: '2026-12-15', hrv: 58, rhr: 56, sleep: 7 },
      ]),
    );
    expect(res.ok).toBe(true);
    expect(res.daily?.date).toBe('2026-12-16');
    expect(res.daily?.morningHRV).toBe(60);
    expect(res.importedDays).toHaveLength(2);
  });

  it('пустой/невалидный текст → ok false с честной ошибкой, без исключений', () => {
    for (const bad of ['', '   ', 'hello world', '{bad json', 'date,hrv\n2026-12-10,abc']) {
      const res = parseArmWearableImport(bad);
      expect(res.ok, bad).toBe(false);
      expect(res.daily, bad).toBeNull();
      expect(res.importedDays, bad).toEqual([]);
      expect(typeof res.error, bad).toBe('string');
      expect(res.error!.length, bad).toBeGreaterThan(0);
    }
  });
});

describe('arm-wearable: source-guard (детерминизм, без новых ключей и записи)', () => {
  const src = readFileSync(resolve(__dirname, '..', 'arm-wearable.engine.ts'), 'utf8');

  it('не использует localStorage напрямую, новые he_*-ключи, Date.now/Math.random', () => {
    expect(src).not.toMatch(/\blocalStorage\b/);
    expect(src).not.toMatch(/['"]he_[a-z0-9_]+['"]/);
    expect(src).not.toContain('Date.now');
    expect(src).not.toContain('Math.random');
    expect(src).not.toContain('new Date(');
  });

  it('читает только через существующие читатели и не пишет в хранилище', () => {
    expect(src).toContain('readWearableDaily');
    expect(src).toContain('mergeWearableIntoRecovery');
    expect(src).toContain('wearableRecoveryFactor');
    expect(src).toContain('parseWearableImportText');
    expect(src).not.toContain('saveWearableDaily');
  });
});
