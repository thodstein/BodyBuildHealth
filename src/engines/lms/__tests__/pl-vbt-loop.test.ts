/**
 * pl-vbt-loop.test.ts — Фаза 6, п.7: замкнутый контур VBT (скорость → следующий подход).
 *
 * Проверяем не «красивость» рекомендаций, а обещания:
 *  • нет скорости/веса → никакого пересчёта (no-data), а не средние по больнице;
 *  • один подход → hold + low confidence (тренда нет);
 *  • вслед за падением скорости вес не растёт никогда;
 *  • шаг ограничен одним диском (2.5 кг; < 40 кг — 1 кг);
 *  • быстрее зоны при падающем тренде — не увеличиваем.
 */
import { describe, expect, it } from 'vitest';
import {
  adviseVBTNextSet,
  vbtQualityFromVideo,
  vbtQualityFromVideoFrames,
  vbtWeightStep,
  type VBTSetSample,
} from '../pl-vbt-loop.engine';

const s = (weight: number, velocity: number): VBTSetSample => ({ weight, velocity });

describe('adviseVBTNextSet — данных нет', () => {
  it('пустой список → no-data и nextWeight = null', () => {
    const a = adviseVBTNextSet({ samples: [], plannedNextWeight: 100, intent: 'strength' });
    expect(a.action).toBe('no-data');
    expect(a.nextWeight).toBeNull();
    expect(a.confidence).toBe('none');
    expect(a.reason).toMatch(/Скорость не записана/);
  });

  it('мусорные значения (0/NaN/без веса) не считаются данными', () => {
    const a = adviseVBTNextSet({
      samples: [s(0, 0.5), s(100, 0), s(100, Number.NaN), s(Number.NaN, 0.4)],
      plannedNextWeight: 100,
      intent: 'strength',
    });
    expect(a.action).toBe('no-data');
    expect(a.usedSets).toBe(0);
  });

  it('один подход → hold, confidence low, вес = плану', () => {
    const a = adviseVBTNextSet({ samples: [s(100, 0.45)], plannedNextWeight: 102.5, intent: 'strength' });
    expect(a.action).toBe('hold');
    expect(a.nextWeight).toBe(102.5);
    expect(a.confidence).toBe('low');
    expect(a.deltaKg).toBe(0);
    expect(a.reason).toMatch(/Нужен второй подход/);
  });
});

describe('adviseVBTNextSet — потеря скорости', () => {
  it('порог пробит (24 % ≥ 20 %) → вес вниз на 5 % (округление до диска)', () => {
    const a = adviseVBTNextSet({ samples: [s(100, 0.5), s(100, 0.38)], plannedNextWeight: 100, intent: 'strength' });
    expect(a.dropPct).toBe(24);
    expect(a.thresholdPct).toBe(20);
    expect(a.action).toBe('decrease');
    expect(a.nextWeight).toBe(95);
    expect(a.deltaKg).toBe(-5);
    expect(a.reason).toMatch(/порог 20% пробит/);
  });

  it('усталость до порога (12 %) → всё равно легче: увеличивать нечего', () => {
    const a = adviseVBTNextSet({ samples: [s(100, 0.5), s(100, 0.44)], plannedNextWeight: 100, intent: 'strength' });
    expect(a.dropPct).toBe(12);
    expect(a.action).toBe('decrease');
    expect(a.nextWeight).toBe(95);
  });

  it('для скорости/мощности порог строже (10 %)', () => {
    const a = adviseVBTNextSet({ samples: [s(80, 1.2), s(80, 1.07)], plannedNextWeight: 80, intent: 'speed' });
    expect(a.thresholdPct).toBe(10);
    expect(a.action).toBe('decrease');
    expect(a.nextWeight).toBe(75); // 5 % от 80 = 4 кг → округление до диска 2.5 кг = 5 кг вниз
  });
});

describe('adviseVBTNextSet — «быстро» ≠ «можно больше»', () => {
  it('быстрее зоны при стабильной скорости → один шаг вверх', () => {
    const a = adviseVBTNextSet({ samples: [s(100, 0.6), s(100, 0.59)], plannedNextWeight: 100, intent: 'strength' });
    expect(a.action).toBe('increase');
    expect(a.nextWeight).toBe(102.5);
    expect(a.deltaKg).toBe(2.5);
    expect(a.reason).toMatch(/один шаг/);
  });

  it('быстрее зоны, но скорость уже падает (5 %) → не увеличиваем', () => {
    const a = adviseVBTNextSet({ samples: [s(100, 0.6), s(100, 0.57)], plannedNextWeight: 100, intent: 'strength' });
    expect(a.action).toBe('hold');
    expect(a.nextWeight).toBe(100);
  });

  it('медленнее зоны → снаряд тяжёл, вес вниз', () => {
    const a = adviseVBTNextSet({ samples: [s(100, 0.29), s(100, 0.29)], plannedNextWeight: 100, intent: 'strength' });
    expect(a.action).toBe('decrease');
    expect(a.nextWeight).toBe(95);
    expect(a.reason).toMatch(/ниже зоны/);
  });

  it('в зоне и стабильно → держим план', () => {
    const a = adviseVBTNextSet({ samples: [s(100, 0.42), s(100, 0.42)], plannedNextWeight: 100, intent: 'strength' });
    expect(a.action).toBe('hold');
    expect(a.nextWeight).toBe(100);
    expect(a.confidence).toBe('low');
  });
});

describe('adviseVBTNextSet — шаг и доверие', () => {
  it('шаг не больше одного диска даже при большом запасе', () => {
    const a = adviseVBTNextSet({ samples: [s(200, 0.7), s(200, 0.69)], plannedNextWeight: 200, intent: 'strength' });
    expect(a.action).toBe('increase');
    expect(a.nextWeight).toBe(202.5);
  });

  it('лёгкие снаряды (< 40 кг) идут шагом 1 кг', () => {
    expect(vbtWeightStep(20)).toBe(1);
    expect(vbtWeightStep(40)).toBe(2.5);
    const up = adviseVBTNextSet({ samples: [s(20, 0.7), s(20, 0.7)], plannedNextWeight: 20, intent: 'strength' });
    expect(up.nextWeight).toBe(21);
    const down = adviseVBTNextSet({ samples: [s(20, 0.5), s(20, 0.42)], plannedNextWeight: 20, intent: 'strength' });
    expect(down.nextWeight).toBe(19);
  });

  it('3+ подхода → confidence ok', () => {
    const a = adviseVBTNextSet({
      samples: [s(100, 0.45), s(100, 0.44), s(100, 0.43)],
      plannedNextWeight: 100,
      intent: 'strength',
    });
    expect(a.confidence).toBe('ok');
    expect(a.usedSets).toBe(3);
  });

  it('вес никогда не уходит в минус при крошечном плане', () => {
    const a = adviseVBTNextSet({ samples: [s(2, 0.5), s(2, 0.3)], plannedNextWeight: 2, intent: 'strength' });
    expect(a.action).toBe('decrease');
    expect(a.nextWeight).toBeGreaterThanOrEqual(0);
  });

  it('возвращает справочную зону интента и честные пометки', () => {
    const a = adviseVBTNextSet({ samples: [s(100, 0.45), s(100, 0.45)], plannedNextWeight: 100, intent: 'strength' });
    expect(a.zone).toEqual({ min: 0.3, max: 0.5, ideal: 0.4 });
    expect(a.notes.join(' ')).toMatch(/справочные ориентиры/);
    expect(a.notes.join(' ')).toMatch(/MCV\/MPV/);
  });
});

describe('V-04 · adviseVBTNextSet: Velocity Loss только с флагом качества', () => {
  const withQ = (weight: number, velocity: number, q: Partial<VBTSetSample>): VBTSetSample => ({
    weight,
    velocity,
    ...q,
  });

  it('vlQuality=ok (и detectionRate ≥ 0.7) → VL принимается: порог 20% пробит → вес вниз', () => {
    const explicit = adviseVBTNextSet({
      samples: [withQ(100, 0.5, { vlQuality: 'ok' }), withQ(100, 0.38, { vlQuality: 'ok' })],
      plannedNextWeight: 100,
      intent: 'strength',
    });
    expect(explicit.vlQuality).toBe('ok');
    expect(explicit.vlIgnored).toBe(false);
    expect(explicit.action).toBe('decrease');
    expect(explicit.nextWeight).toBe(95);
    expect(explicit.reason).toMatch(/порог 20% пробит/);
    expect(explicit.vlQualityNote).toBeUndefined();

    // detectionRate 0.9 ≥ 0.7 → ok без явного vlQuality.
    const byRate = adviseVBTNextSet({
      samples: [withQ(100, 0.5, { detectionRate: 0.9 }), withQ(100, 0.38, { detectionRate: 0.9 })],
      plannedNextWeight: 100,
      intent: 'strength',
    });
    expect(byRate.vlQuality).toBe('ok');
    expect(byRate.vlIgnored).toBe(false);
    expect(byRate.action).toBe('decrease');
    expect(byRate.nextWeight).toBe(95);
  });

  it('vlQuality=low → VL игнорируется: 24% падение не опускает вес (в зоне → hold), dropPct остаётся справочно', () => {
    const a = adviseVBTNextSet({
      samples: [withQ(100, 0.5, { vlQuality: 'low' }), withQ(100, 0.38, { vlQuality: 'low' })],
      plannedNextWeight: 100,
      intent: 'strength',
    });
    expect(a.vlQuality).toBe('low');
    expect(a.vlIgnored).toBe(true);
    expect(a.dropPct).toBe(24);
    expect(a.action).toBe('hold');
    expect(a.nextWeight).toBe(100);
    expect(a.reason).toMatch(/Velocity Loss не используется/);
    expect(a.reason).toMatch(/качество трекинга низкое/);
    expect(a.vlQualityNote).toMatch(/низкое/);
    expect(a.notes.join(' ')).toMatch(/Velocity Loss используется в решении только при качестве/);
  });

  it('detectionRate < 0.7 или vlQuality=unknown → VL игнорируется, зона скорости остаётся метрикой', () => {
    const byRate = adviseVBTNextSet({
      samples: [withQ(100, 0.5, { detectionRate: 0.5 }), withQ(100, 0.38, { detectionRate: 0.5 })],
      plannedNextWeight: 100,
      intent: 'strength',
    });
    expect(byRate.vlQuality).toBe('low');
    expect(byRate.vlIgnored).toBe(true);
    expect(byRate.action).toBe('hold');

    const unknown = adviseVBTNextSet({
      samples: [withQ(100, 0.5, { vlQuality: 'unknown' }), withQ(100, 0.38, { vlQuality: 'unknown' })],
      plannedNextWeight: 100,
      intent: 'strength',
    });
    expect(unknown.vlQuality).toBe('unknown');
    expect(unknown.vlIgnored).toBe(true);
    expect(unknown.action).toBe('hold');
    expect(unknown.reason).toMatch(/качество трекинга неизвестно/);
    expect(unknown.vlQualityNote).toMatch(/неизвестно/);

    // Медленнее зоны — зона остаётся метрикой и без VL: снижение по зоне (не по VL).
    const slow = adviseVBTNextSet({
      samples: [withQ(100, 0.29, { vlQuality: 'low' }), withQ(100, 0.29, { vlQuality: 'low' })],
      plannedNextWeight: 100,
      intent: 'strength',
    });
    expect(slow.vlIgnored).toBe(true);
    expect(slow.action).toBe('decrease');
    expect(slow.nextWeight).toBe(95);
    expect(slow.reason).toMatch(/ниже зоны/);
    expect(slow.reason).toMatch(/Velocity Loss не используется/);

    // Быстрее зоны при низком качестве — без подтверждённого тренда не повышаем.
    const fast = adviseVBTNextSet({
      samples: [withQ(100, 0.6, { vlQuality: 'low' }), withQ(100, 0.57, { vlQuality: 'low' })],
      plannedNextWeight: 100,
      intent: 'strength',
    });
    expect(fast.vlIgnored).toBe(true);
    expect(fast.action).toBe('hold');
    expect(fast.reason).toMatch(/выше зоны/);
    expect(fast.reason).toMatch(/вес не повышаем/);
  });

  it('переопределение vlQuality на уровне вызова и обратная совместимость без флага', () => {
    const override = adviseVBTNextSet({
      samples: [withQ(100, 0.5, { vlQuality: 'ok' }), withQ(100, 0.38, { vlQuality: 'ok' })],
      plannedNextWeight: 100,
      intent: 'strength',
      vlQuality: 'low',
    });
    expect(override.vlQuality).toBe('low');
    expect(override.vlIgnored).toBe(true);
    expect(override.action).toBe('hold');

    // Без флага (ручной ввод/BarPath PRO) — прежнее поведение: VL принят, пометка о совместимости.
    const legacy = adviseVBTNextSet({
      samples: [s(100, 0.5), s(100, 0.38)],
      plannedNextWeight: 100,
      intent: 'strength',
    });
    expect(legacy.vlQuality).toBe('ok');
    expect(legacy.vlIgnored).toBe(false);
    expect(legacy.action).toBe('decrease');
    expect(legacy.vlQualityNote).toMatch(/обратная совместимость/);

    // Пустые данные: VL не используется.
    const empty = adviseVBTNextSet({ samples: [], plannedNextWeight: 100, intent: 'strength' });
    expect(empty.vlIgnored).toBe(true);
    expect(empty.vlQuality).toBe('unknown');
    expect(empty.action).toBe('no-data');
  });
});

describe('V-04 · качество VL из видео-разбора (плеер/хаб)', () => {
  it('vbtQualityFromVideo: явный vlQuality приоритетнее, detectionRate по порогу 0.7, clamp 0..1', () => {
    expect(vbtQualityFromVideo({ vlQuality: 'ok', detectionRate: 0.4 })).toEqual({
      vlQuality: 'ok',
      detectionRate: 0.4,
    });
    expect(vbtQualityFromVideo({ detectionRate: 0.7 })).toEqual({ vlQuality: 'ok', detectionRate: 0.7 });
    expect(vbtQualityFromVideo({ detectionRate: 0.69 })).toEqual({ vlQuality: 'low', detectionRate: 0.69 });
    expect(vbtQualityFromVideo({ detectionRate: 2 })).toEqual({ vlQuality: 'ok', detectionRate: 1 });
    expect(vbtQualityFromVideo({ detectionRate: -1 })).toEqual({ vlQuality: 'low', detectionRate: 0 });
    expect(vbtQualityFromVideo({ vlQuality: 'unknown' })).toEqual({ vlQuality: 'unknown' });
    expect(vbtQualityFromVideo({})).toBeNull();
    expect(vbtQualityFromVideo(null)).toBeNull();
  });

  it('vbtQualityFromVideoFrames: доля кадров с треком грифа; без кадров — unknown', () => {
    const frames = (tracked: number, total: number) =>
      Array.from({ length: total }, (_, i) => ({ barNorm: i < tracked ? { x: 0.5, y: 0.5 } : null }));
    expect(vbtQualityFromVideoFrames(frames(10, 10))).toEqual({ vlQuality: 'ok', detectionRate: 1 });
    expect(vbtQualityFromVideoFrames(frames(7, 10))).toEqual({ vlQuality: 'ok', detectionRate: 0.7 });
    expect(vbtQualityFromVideoFrames(frames(3, 10))).toEqual({ vlQuality: 'low', detectionRate: 0.3 });
    expect(vbtQualityFromVideoFrames([])).toEqual({ vlQuality: 'unknown' });
    expect(vbtQualityFromVideoFrames(undefined)).toEqual({ vlQuality: 'unknown' });
  });

  it('низкое качество из видео → тот же adviseVBTNextSet игнорирует VL, высокое — принимает', () => {
    const low = vbtQualityFromVideoFrames([
      { barNorm: { x: 0.5, y: 0.5 } },
      { barNorm: null },
      { barNorm: null },
      { barNorm: null },
    ]);
    const sample = (weight: number, velocity: number, q: typeof low): VBTSetSample => ({
      weight,
      velocity,
      vlQuality: q.vlQuality,
      ...(q.detectionRate != null ? { detectionRate: q.detectionRate } : {}),
    });
    const lowAdvice = adviseVBTNextSet({
      samples: [sample(100, 0.5, low), sample(100, 0.38, low)],
      plannedNextWeight: 100,
      intent: 'strength',
    });
    expect(low.vlQuality).toBe('low');
    expect(lowAdvice.vlIgnored).toBe(true);
    expect(lowAdvice.action).toBe('hold');

    const high = vbtQualityFromVideoFrames([
      { barNorm: { x: 0.5, y: 0.5 } },
      { barNorm: { x: 0.5, y: 0.5 } },
      { barNorm: { x: 0.5, y: 0.5 } },
    ]);
    const highAdvice = adviseVBTNextSet({
      samples: [sample(100, 0.5, high), sample(100, 0.38, high)],
      plannedNextWeight: 100,
      intent: 'strength',
    });
    expect(highAdvice.vlIgnored).toBe(false);
    expect(highAdvice.action).toBe('decrease');
    expect(highAdvice.nextWeight).toBe(95);
  });
});
