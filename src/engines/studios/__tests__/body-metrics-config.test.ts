/**
 * body-metrics-config.test.ts — D-17 (BodyTrack): канонический список метрик,
 * конфиг order/hidden, минимум одна видимая, перестановка/скрытие/показ,
 * устойчивость к мусору и неизвестным id, round-trip save/load и последние
 * значения из замеров (включая производные жировую/тощую массу и ИМТ).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BODY_METRICS,
  BODY_METRICS_CONFIG_KEY,
  defaultBodyMetricsConfig,
  hiddenBodyMetrics,
  isBodyMetricId,
  latestBodyMetricReadings,
  loadBodyMetricsConfig,
  moveBodyMetric,
  normalizeBodyMetricsConfig,
  saveBodyMetricsConfig,
  showAllBodyMetrics,
  toggleBodyMetric,
  visibleBodyMetrics,
  type BodyMetricId,
} from '../body-metrics-config';

const IDs = BODY_METRICS.map((metric) => metric.id);

function noStorage(): void {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
}

beforeEach(noStorage);
afterEach(noStorage);

describe('body-metrics-config — канонический список метрик', () => {
  it('содержит только реально хранимые/считаемые метрики с id/label/unit/group', () => {
    expect(IDs).toEqual([
      'weightKg',
      'waistCm',
      'hipsCm',
      'chestCm',
      'neckCm',
      'armCm',
      'thighCm',
      'calfCm',
      'bodyFatPct',
      'fatMassKg',
      'leanMassKg',
      'bmi',
    ]);
    expect(new Set(IDs).size).toBe(IDs.length);
    for (const metric of BODY_METRICS) {
      expect(metric.label.trim().length).toBeGreaterThan(0);
      expect(metric.unit.trim().length).toBeGreaterThan(0);
      expect(['measures', 'composition']).toContain(metric.group);
      expect(isBodyMetricId(metric.id)).toBe(true);
    }
    expect(IDs).not.toContain('waterPct');
    expect(isBodyMetricId('ghost')).toBe(false);
  });
});

describe('body-metrics-config — дефолт и хранение', () => {
  it('по умолчанию все метрики видимы в исходном порядке, пустое хранилище не пишется', () => {
    const cfg = loadBodyMetricsConfig();
    expect(cfg).toEqual({ order: IDs, hidden: [] });
    expect(localStorage.getItem(BODY_METRICS_CONFIG_KEY)).toBeNull();
    expect(visibleBodyMetrics(cfg).map((metric) => metric.id)).toEqual(IDs);
    expect(hiddenBodyMetrics(cfg)).toEqual([]);

    const a = defaultBodyMetricsConfig();
    const b = defaultBodyMetricsConfig();
    a.order.push('x');
    expect(b.order).toEqual(IDs);
  });

  it('save/load: round-trip сохраняет порядок и скрытые', () => {
    const moved = moveBodyMetric(defaultBodyMetricsConfig(), 'bmi', -1);
    const toggled = toggleBodyMetric(moved, 'neckCm');
    const saved = saveBodyMetricsConfig(toggled);
    expect(saved).toEqual(toggled);
    expect(JSON.parse(localStorage.getItem(BODY_METRICS_CONFIG_KEY) || 'null')).toEqual(toggled);
    expect(loadBodyMetricsConfig()).toEqual(toggled);
    expect(visibleBodyMetrics(toggled).some((metric) => metric.id === 'neckCm')).toBe(false);
    expect(hiddenBodyMetrics(toggled).map((metric) => metric.id)).toEqual(['neckCm']);
  });
});

describe('body-metrics-config — toggle / move / showAll', () => {
  it('toggle скрывает и возвращает метрику на прежнее место в порядке', () => {
    const base = defaultBodyMetricsConfig();
    const hidden = toggleBodyMetric(base, 'waistCm');
    expect(hidden.hidden).toEqual(['waistCm']);
    expect(hidden.order).toEqual(IDs);
    expect(visibleBodyMetrics(hidden).map((metric) => metric.id)).toEqual(IDs.filter((id) => id !== 'waistCm'));
    expect(hiddenBodyMetrics(hidden).map((metric) => metric.id)).toEqual(['waistCm']);

    const shown = toggleBodyMetric(hidden, 'waistCm');
    expect(shown.hidden).toEqual([]);
    expect(visibleBodyMetrics(shown).map((metric) => metric.id)).toEqual(IDs);
    expect(visibleBodyMetrics(shown)[1].id).toBe('waistCm');

    const same = toggleBodyMetric(base, 'ghost');
    expect(same).toEqual(base);
  });

  it('нельзя скрыть последнюю видимую метрику', () => {
    const onlyWeight: { order: string[]; hidden: string[] } = {
      order: IDs,
      hidden: IDs.filter((id) => id !== 'weightKg'),
    };
    const cfg = normalizeBodyMetricsConfig(onlyWeight);
    expect(visibleBodyMetrics(cfg).map((metric) => metric.id)).toEqual(['weightKg']);

    const attempt = toggleBodyMetric(cfg, 'weightKg');
    expect(attempt).toEqual(cfg);
    expect(visibleBodyMetrics(attempt).map((metric) => metric.id)).toEqual(['weightKg']);

    // Конфиг, где скрыто всё, недействителен и трактуется как дефолт.
    const allHidden = normalizeBodyMetricsConfig({ order: IDs, hidden: IDs });
    expect(allHidden).toEqual({ order: IDs, hidden: [] });
  });

  it('move переставляет метрику выше/ниже, у края и для неизвестного id — без изменений', () => {
    const base = defaultBodyMetricsConfig();
    const up = moveBodyMetric(base, 'waistCm', -1);
    expect(up.order.slice(0, 3)).toEqual(['waistCm', 'weightKg', 'hipsCm']);
    expect(
      visibleBodyMetrics(up)
        .map((metric) => metric.id)
        .slice(0, 3),
    ).toEqual(['waistCm', 'weightKg', 'hipsCm']);

    const down = moveBodyMetric(up, 'waistCm', 1);
    expect(down.order).toEqual(IDs);

    expect(moveBodyMetric(base, 'weightKg', -1)).toEqual(base);
    expect(moveBodyMetric(base, 'bmi', 1)).toEqual(base);
    expect(moveBodyMetric(base, 'ghost', 1)).toEqual(base);
  });

  it('move пропускает скрытые метрики: видимый порядок меняется на один шаг', () => {
    const hiddenHips = toggleBodyMetric(defaultBodyMetricsConfig(), 'hipsCm');
    const moved = moveBodyMetric(hiddenHips, 'chestCm', -1);
    const visibleIds = visibleBodyMetrics(moved).map((metric) => metric.id);
    expect(visibleIds.slice(0, 3)).toEqual(['weightKg', 'chestCm', 'waistCm']);
    expect(moved.hidden).toEqual(['hipsCm']);
  });

  it('showAll показывает все метрики, сохраняя текущий порядок', () => {
    const moved = moveBodyMetric(defaultBodyMetricsConfig(), 'bmi', -1);
    const hidden = toggleBodyMetric(toggleBodyMetric(moved, 'calfCm'), 'waistCm');
    const all = showAllBodyMetrics(hidden);
    expect(all.hidden).toEqual([]);
    expect(all.order).toEqual(moved.order);
    expect(visibleBodyMetrics(all).map((metric) => metric.id)).toEqual(moved.order);
  });
});

describe('body-metrics-config — устойчивость к мусору и неизвестным id', () => {
  it.each([
    ['битый JSON', '{oops'],
    ['пустая строка', ''],
    ['не массив и не объект', '"str"'],
    ['пустой массив', '[]'],
    ['пустой объект', '{}'],
    ['пустой order', JSON.stringify({ order: [], hidden: [] })],
    ['только неизвестные id', JSON.stringify({ order: ['ghost', 42, null], hidden: [] })],
    ['order не массив', JSON.stringify({ order: 'weightKg', hidden: [] })],
    ['скрыто всё', JSON.stringify({ order: IDs, hidden: IDs })],
  ])('%s → дефолт', (_name, raw) => {
    localStorage.setItem(BODY_METRICS_CONFIG_KEY, raw);
    expect(loadBodyMetricsConfig()).toEqual({ order: IDs, hidden: [] });
  });

  it('неизвестные id и дубли игнорируются, пропущенные известные добавляются видимыми', () => {
    localStorage.setItem(
      BODY_METRICS_CONFIG_KEY,
      JSON.stringify({
        order: ['waistCm', 'ghost', 'waistCm', 7],
        hidden: ['nope', 'waistCm', 'waistCm'],
      }),
    );
    const cfg = loadBodyMetricsConfig();
    expect(cfg.order.slice(0, 3)).toEqual(['waistCm', 'weightKg', 'hipsCm']);
    expect(cfg.order).toHaveLength(IDs.length);
    expect(new Set(cfg.order).size).toBe(IDs.length);
    expect(cfg.hidden).toEqual(['waistCm']);
    expect(visibleBodyMetrics(cfg).some((metric) => metric.id === 'waistCm')).toBe(false);
    expect(hiddenBodyMetrics(cfg).map((metric) => metric.id)).toEqual(['waistCm']);
  });

  it('скрытый id вне order остаётся скрытым, если он известен; не-массив hidden игнорируется', () => {
    localStorage.setItem(
      BODY_METRICS_CONFIG_KEY,
      JSON.stringify({ order: ['weightKg', 'waistCm'], hidden: ['hipsCm'] }),
    );
    const cfg = loadBodyMetricsConfig();
    expect(visibleBodyMetrics(cfg).map((metric) => metric.id)).not.toContain('hipsCm');
    expect(hiddenBodyMetrics(cfg).map((metric) => metric.id)).toEqual(['hipsCm']);

    localStorage.setItem(BODY_METRICS_CONFIG_KEY, JSON.stringify({ order: ['weightKg'], hidden: 'waistCm' }));
    const noHidden = loadBodyMetricsConfig();
    expect(noHidden.hidden).toEqual([]);
    expect(noHidden.order).toHaveLength(IDs.length);
  });

  it('save нормализует мусор и записывает дефолт', () => {
    const saved = saveBodyMetricsConfig({ order: ['ghost'], hidden: [] });
    expect(saved).toEqual({ order: IDs, hidden: [] });
    expect(JSON.parse(localStorage.getItem(BODY_METRICS_CONFIG_KEY) || 'null')).toEqual({
      order: IDs,
      hidden: [],
    });
  });
});

describe('body-metrics-config — последние значения из замеров', () => {
  it('берёт последнее заполненное значение по дате и считает производные', () => {
    const readings = latestBodyMetricReadings(
      [
        {
          date: '2027-01-10',
          weightKg: 80,
          waistCm: 84,
          hipsCm: 95,
          chestCm: 100,
          neckCm: 38,
          armCm: 36,
          thighCm: 58,
          calfCm: 39,
          bfPercent: 18.4,
        },
        { date: '2027-01-01', weightKg: 85, waistCm: 90, bfPercent: 20 },
      ],
      180,
    );
    expect(readings.weightKg).toEqual({ value: 80, date: '2027-01-10' });
    expect(readings.waistCm).toEqual({ value: 84, date: '2027-01-10' });
    expect(readings.hipsCm?.value).toBe(95);
    expect(readings.chestCm?.value).toBe(100);
    expect(readings.neckCm?.value).toBe(38);
    expect(readings.armCm?.value).toBe(36);
    expect(readings.thighCm?.value).toBe(58);
    expect(readings.calfCm?.value).toBe(39);
    expect(readings.bodyFatPct).toEqual({ value: 18.4, date: '2027-01-10' });
    // 80 × 18.4% = 14.72 → 14.7; тощая 80 × (1 − 0.184) = 65.28 → 65.3; ИМТ 80 / 1.8² = 24.691 → 24.7.
    expect(readings.fatMassKg?.value).toBe(14.7);
    expect(readings.leanMassKg?.value).toBe(65.3);
    expect(readings.bmi?.value).toBe(24.7);
  });

  it('для каждой метрики — своя последняя заполненная запись; пустые/невалидные значения игнорируются', () => {
    const readings = latestBodyMetricReadings(
      [
        { date: '2027-02-01', weightKg: 78, bfPercent: 0 },
        { date: '2027-02-10', weightKg: Number.NaN, waistCm: -5, bfPercent: 120 },
        { date: '2027-02-05', waistCm: 82, bfPercent: 16 },
      ],
      180,
    );
    expect(readings.weightKg).toEqual({ value: 78, date: '2027-02-01' });
    expect(readings.waistCm).toEqual({ value: 82, date: '2027-02-05' });
    expect(readings.bodyFatPct).toEqual({ value: 16, date: '2027-02-05' });
    // Вес и % жира в разных записях — производные не строятся.
    expect(readings.fatMassKg).toBeNull();
    expect(readings.leanMassKg).toBeNull();
    expect(readings.bmi).toEqual({ value: 24.1, date: '2027-02-01' });

    const noHeight = latestBodyMetricReadings([{ date: '2027-02-01', weightKg: 80, bfPercent: 15 }]);
    expect(noHeight.bmi).toBeNull();
    expect(noHeight.fatMassKg?.value).toBe(12);
    expect(noHeight.leanMassKg?.value).toBe(68);
  });

  it('пустой список — все метрики null', () => {
    const readings = latestBodyMetricReadings([], 180);
    for (const metricId of IDs) {
      expect(readings[metricId as BodyMetricId]).toBeNull();
    }
  });
});
