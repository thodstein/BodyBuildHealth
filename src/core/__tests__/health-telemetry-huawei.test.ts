/**
 * health-telemetry-huawei.test.ts — явная поддержка Huawei Health / Huawei Watch
 * в мосте телеметрии: подписи источников и источник импорта CSV/JSON.
 */
import { describe, it, expect } from 'vitest';
import { parseWearableImportText, wearableSourceLabel, type WearableSource } from '../health-telemetry-bridge';

describe('wearableSourceLabel', () => {
  it('переводит известные источники в человекочитаемые подписи', () => {
    expect(wearableSourceLabel('manual')).toBe('Ручной ввод');
    expect(wearableSourceLabel('health_connect')).toBe('Health Connect');
    expect(wearableSourceLabel('apple_health')).toBe('Apple Health');
    expect(wearableSourceLabel('garmin_import')).toBe('Garmin / импорт');
    expect(wearableSourceLabel('huawei_health')).toBe('Huawei Health');
  });

  it('неизвестный источник возвращает trimmed raw, пустой/null → прочерк', () => {
    expect(wearableSourceLabel('  custom_source  ')).toBe('custom_source');
    expect(wearableSourceLabel('   ')).toBe('—');
    expect(wearableSourceLabel('')).toBe('—');
    expect(wearableSourceLabel(undefined)).toBe('—');
    expect(wearableSourceLabel(null)).toBe('—');
  });
});

describe('parseWearableImportText: источник импорта', () => {
  it('CSV с {source:"huawei_health"} проставляет источник каждой записи', () => {
    const csv = ['date,hrv,rhr,sleep,steps', '2026-12-18,68,54,7.6,8200', '2026-12-19,70,53,7.8,9100'].join('\n');
    const parsed = parseWearableImportText(csv, { source: 'huawei_health' });
    expect(parsed.importedDays).toHaveLength(2);
    expect(parsed.importedDays.every((d) => d.source === 'huawei_health')).toBe(true);
    expect(parsed.daily?.source).toBe('huawei_health');
    expect(parsed.daily?.date).toBe('2026-12-19');
    expect(parsed.daily?.morningHRV).toBe(70);
    expect(parsed.daily?.restingHR).toBe(53);
    expect(parsed.daily?.sleepHours).toBe(7.8);
    expect(parsed.daily?.steps).toBe(9100);
  });

  it('JSON-массив с {source:"huawei_health"} проставляет источник каждой записи', () => {
    const parsed = parseWearableImportText(
      JSON.stringify([
        { date: '2026-12-17', hrv: 65, rhr: 55, sleep: 7.4, steps: 8000 },
        { date: '2026-12-18', hrv: 69, rhr: 53, sleep: 7.9, steps: 9700 },
      ]),
      { source: 'huawei_health' },
    );
    expect(parsed.importedDays).toHaveLength(2);
    expect(parsed.importedDays.every((d) => d.source === 'huawei_health')).toBe(true);
    expect(parsed.daily?.source).toBe('huawei_health');
    expect(parsed.daily?.date).toBe('2026-12-18');
    expect(parsed.daily?.morningHRV).toBe(69);
    expect(parsed.daily?.steps).toBe(9700);
  });

  it('без opts.source сохраняется прежний дефолт garmin_import', () => {
    const csv = ['date,hrv,rhr,sleep,steps', '2026-12-18,66,56,7.2,7500'].join('\n');
    const def = parseWearableImportText(csv);
    expect(def.importedDays).toHaveLength(1);
    expect(def.importedDays.every((d) => d.source === 'garmin_import')).toBe(true);
    expect(def.daily?.source).toBe('garmin_import');

    const optsUndefined = parseWearableImportText(csv, { source: undefined });
    expect(optsUndefined.importedDays.every((d) => d.source === 'garmin_import')).toBe(true);
    expect(optsUndefined.daily?.source).toBe('garmin_import');
  });

  it('принимает любой допустимый WearableSource без подмены', () => {
    const src: WearableSource = 'huawei_health';
    const parsed = parseWearableImportText(JSON.stringify({ date: '2026-12-18', steps: 5000 }), { source: src });
    expect(parsed.daily).toMatchObject({ date: '2026-12-18', steps: 5000, source: 'huawei_health' });
  });
});
