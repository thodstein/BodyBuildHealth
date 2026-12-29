import { describe, expect, it } from 'vitest';
import {
  buildStrengthProfile,
  type StrengthProfileInput,
  type StrengthProfileResult,
} from '../strength-profile.engine';

function expectAllNumbersFinite(value: unknown): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value)).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach(expectAllNumbersFinite);
    return;
  }
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) expectAllNumbersFinite(v);
  }
}

const NORMAL_MALE: StrengthProfileInput = {
  sex: 'male',
  bw: 82,
  squat: 160,
  bench: 100,
  dead: 200,
  ohp: 70,
};

function ratiosSummary(result: StrengthProfileResult) {
  return result.ratios.map((r) => ({
    id: r.id,
    valuePct: r.valuePct,
    targetRange: r.targetRange,
    status: r.status,
  }));
}

describe('strength-profile.engine', () => {
  it('пустой/нулевой ввод → hasData=false, score=null, symmetry=null, без NaN', () => {
    const result = buildStrengthProfile({ sex: 'male', bw: 80, squat: 0, bench: 0, dead: 0, ohp: 0 });

    expect(result.hasData).toBe(false);
    expect(result.score).toBeNull();
    expect(result.symmetry).toBeNull();
    expect(result.parts).toEqual([]);
    expect(result.weakPoints).toEqual([]);
    expect(result.total).toBe(0);
    expect(result.dots).toBe(0);
    expect(result.wilks).toBe(0);
    expect(result.ipfgl).toBe(0);
    expect(result.classLabel).toBe('—');
    expect(result.ratios).toHaveLength(3);
    expect(result.ratios.every((r) => r.valuePct === 0)).toBe(true);
    expect(result.ratios.every((r) => r.note.includes('Недостаточно данных'))).toBe(true);
    expect(result.disclaimer).toBe('Ориентационная оценка, не диагноз и не медицинская норма.');
    expectAllNumbersFinite(result);
  });

  it('обычный мужской профиль — детерминированный снимок', () => {
    const result = buildStrengthProfile(NORMAL_MALE);

    expect(result.hasData).toBe(true);
    expect(result.score).toBe(38);
    expect(result.classLabel).toBe('Средний');
    expect(result.symmetry).toBe(90);
    expect(result.parts).toEqual([
      { exercise: 'squat', oneRM: 160, percentile: 42, level: 'intermediate' },
      { exercise: 'bench', oneRM: 100, percentile: 30, level: 'novice' },
      { exercise: 'deadlift', oneRM: 200, percentile: 42, level: 'intermediate' },
      { exercise: 'overhead_press', oneRM: 70, percentile: 38, level: 'novice' },
    ]);
    expect(result.total).toBe(460);
    expect(result.dots).toBe(312.68);
    expect(result.wilks).toBe(309.29);
    expect(result.ipfgl).toBe(64.1);
    expect(ratiosSummary(result)).toEqual([
      { id: 'squatToDeadlift', valuePct: 80, targetRange: [65, 85], status: 'ok' },
      { id: 'benchToSquat', valuePct: 63, targetRange: [55, 80], status: 'ok' },
      { id: 'pushPullRatio', valuePct: 85, targetRange: [0, 65], status: 'high' },
    ]);

    expect(result.weakPoints).toHaveLength(1);
    expect(result.weakPoints[0]).toMatchObject({
      exercise: 'bench',
      deficitPct: 20,
    });
    expect(result.weakPoints[0].reason).toContain('30');
    expect(result.weakPoints[0].fixes).toContain('Дожим с 3 см');

    expect(result.sources).toContain('DOTS (BVDK 2019)');
    expect(result.sources).toContain('Wilks (1994)');
    expect(result.sources).toContain('IPF GL (2020)');
    expect(result.sources).toContain('getStrengthPercentile: нормативы приложения');
    expect(result.methodology).toContain('getStrengthPercentile');
    expect(result.methodology).toContain('analyzeRatios');
    expectAllNumbersFinite(result);
  });

  it('женский ввод работает и даёт более высокий процентиль при тех же весах', () => {
    const input = { bw: 63, squat: 100, bench: 55, dead: 125, ohp: 35 };
    const female = buildStrengthProfile({ sex: 'female', ...input });
    const male = buildStrengthProfile({ sex: 'male', ...input });

    expect(female.hasData).toBe(true);
    expect(female.score).toBe(42);
    expect(female.classLabel).toBe('Средний');
    expect(female.symmetry).toBe(90);
    expect(female.total).toBe(280);
    expect(female.dots).toBe(301.14);
    expect(female.wilks).toBe(256.2);
    expect(female.ipfgl).toBe(61.3);
    expect(female.parts.map((p) => [p.exercise, p.percentile, p.level])).toEqual([
      ['squat', 51, 'intermediate'],
      ['bench', 32, 'novice'],
      ['deadlift', 50, 'intermediate'],
      ['overhead_press', 35, 'novice'],
    ]);
    expect(female.score!).toBeGreaterThan(male.score!);
    expect(female.parts.every((p) => p.percentile >= 0 && p.percentile <= 100)).toBe(true);
    expectAllNumbersFinite(female);
  });

  it('слабый жим → weak point с deficitPct, рекомендацией analyzeRatios и ПЛ-коррекцией', () => {
    const result = buildStrengthProfile({
      sex: 'male',
      bw: 80,
      squat: 160,
      bench: 70,
      dead: 200,
      ohp: 70,
    });

    const benchPart = result.parts.find((p) => p.exercise === 'bench');
    expect(benchPart?.percentile).toBe(14);
    expect(result.weakPoints).toHaveLength(1);

    const wp = result.weakPoints[0];
    expect(wp.exercise).toBe('bench');
    expect(wp.deficitPct).toBe(36);
    expect(wp.reason).toContain('14');
    expect(wp.reason).toContain('35');
    expect(wp.fixes).toContain('Увеличьте частоту жима. Добавьте трицепс-фокус.');
    expect(wp.fixes).toContain('Дожим с 3 см');
    expect(wp.fixes.length).toBeGreaterThan(0);
  });

  it('weak points отсортированы по процентилю, не больше 4', () => {
    const result = buildStrengthProfile({
      sex: 'male',
      bw: 120,
      squat: 60,
      bench: 40,
      dead: 80,
      ohp: 20,
    });

    expect(result.weakPoints).toHaveLength(4);
    expect(result.weakPoints.map((w) => w.exercise)).toEqual(['squat', 'bench', 'deadlift', 'overhead_press']);
    expect(result.weakPoints.every((w) => w.deficitPct === 50)).toBe(true);
    expect(result.weakPoints.every((w) => w.fixes.length > 0)).toBe(true);
    const [a, b, c, d] = result.weakPoints.map((w) => w.deficitPct ?? -1);
    expect(a).toBeGreaterThanOrEqual(b);
    expect(b).toBeGreaterThanOrEqual(c);
    expect(c).toBeGreaterThanOrEqual(d);
  });

  it('leftRight асимметрия снижает symmetry (1 балл за 1%, максимум 40)', () => {
    const baseInput: StrengthProfileInput = {
      sex: 'male',
      bw: 80,
      squat: 160,
      bench: 100,
      dead: 200,
      ohp: 30,
    };
    const base = buildStrengthProfile(baseInput);
    expect(base.symmetry).toBe(100);

    const mild = buildStrengthProfile({
      ...baseInput,
      leftRight: [{ exercise: 'squat', left: 100, right: 90 }],
    });
    expect(mild.symmetry).toBe(90);

    const capped = buildStrengthProfile({
      ...baseInput,
      leftRight: [{ exercise: 'squat', left: 100, right: 20 }],
    });
    expect(capped.symmetry).toBe(60);

    const summedAndCapped = buildStrengthProfile({
      ...baseInput,
      leftRight: [
        { exercise: 'squat', left: 100, right: 80 },
        { exercise: 'bench', left: 80, right: 64 },
      ],
    });
    expect(summedAndCapped.symmetry).toBe(60);

    const invalidEntriesIgnored = buildStrengthProfile({
      ...baseInput,
      leftRight: [
        { exercise: 'squat', left: 0, right: 100 },
        { exercise: 'bench', left: NaN, right: 80 },
      ],
    });
    expect(invalidEntriesIgnored.symmetry).toBe(100);
  });

  it('symmetry: только leftRight без лифтов валиден; total<=0 без leftRight → null', () => {
    const lrOnly = buildStrengthProfile({
      sex: 'male',
      bw: 80,
      squat: 0,
      bench: 0,
      dead: 0,
      ohp: 0,
      leftRight: [{ exercise: 'curl', left: 100, right: 90 }],
    });
    expect(lrOnly.hasData).toBe(true);
    expect(lrOnly.score).toBeNull();
    expect(lrOnly.symmetry).toBe(90);

    const ohpOnly = buildStrengthProfile({
      sex: 'male',
      bw: 80,
      squat: 0,
      bench: 0,
      dead: 0,
      ohp: 60,
    });
    expect(ohpOnly.hasData).toBe(true);
    expect(ohpOnly.score).toBe(29);
    expect(ohpOnly.classLabel).toBe('—');
    expect(ohpOnly.symmetry).toBeNull();
    expect(ohpOnly.total).toBe(0);
  });

  it('ratios: статусы low/high выводятся из порогов analyzeRatios', () => {
    const low = buildStrengthProfile({
      sex: 'male',
      bw: 80,
      squat: 100,
      bench: 40,
      dead: 200,
      ohp: 20,
    });
    expect(ratiosSummary(low)).toEqual([
      { id: 'squatToDeadlift', valuePct: 50, targetRange: [65, 85], status: 'low' },
      { id: 'benchToSquat', valuePct: 40, targetRange: [55, 80], status: 'low' },
      { id: 'pushPullRatio', valuePct: 30, targetRange: [0, 65], status: 'ok' },
    ]);
    expect(low.symmetry).toBe(80); // 2 замечания analyzeRatios × 10

    const high = buildStrengthProfile({
      sex: 'male',
      bw: 80,
      squat: 150,
      bench: 130,
      dead: 170,
      ohp: 80,
    });
    expect(ratiosSummary(high)).toEqual([
      { id: 'squatToDeadlift', valuePct: 88, targetRange: [65, 85], status: 'high' },
      { id: 'benchToSquat', valuePct: 87, targetRange: [55, 80], status: 'high' },
      { id: 'pushPullRatio', valuePct: 124, targetRange: [0, 65], status: 'high' },
    ]);
    expect(high.symmetry).toBe(70); // 3 замечания analyzeRatios × 10

    // overheadToBench не нормируется в analyzeRatios — норма не выдумывается
    expect(high.ratios.some((r) => r.id === 'overheadToBench')).toBe(false);
    expect(high.ratios.every((r) => r.note.includes('analyzeRatios'))).toBe(true);
  });

  it('экстремальные и битые числа не дают NaN/Infinity, score в 0–100', () => {
    const extreme = buildStrengthProfile({
      sex: 'male',
      bw: 100,
      squat: 500,
      bench: 350,
      dead: 600,
      ohp: 200,
    });
    expect(extreme.score).toBe(99);
    expect(extreme.score!).toBeLessThanOrEqual(100);
    expect(extreme.parts.every((p) => p.percentile <= 100)).toBe(true);
    expectAllNumbersFinite(extreme);

    const tiny = buildStrengthProfile({
      sex: 'male',
      bw: 80,
      squat: 1,
      bench: 1,
      dead: 1,
      ohp: 1,
    });
    expect(tiny.score).toBe(0);
    expect(tiny.parts.every((p) => p.percentile === 0)).toBe(true);
    expect(tiny.weakPoints.every((w) => w.deficitPct === 50)).toBe(true);
    expectAllNumbersFinite(tiny);

    const broken = buildStrengthProfile({
      sex: 'male',
      bw: NaN,
      squat: NaN,
      bench: Infinity,
      dead: -50,
      ohp: 0,
      leftRight: [
        { exercise: 'squat', left: NaN, right: 10 },
        { exercise: 'bench', left: 100, right: Infinity },
      ],
    });
    expect(broken.hasData).toBe(false);
    expect(broken.score).toBeNull();
    expect(broken.symmetry).toBeNull();
    expect(broken.parts).toEqual([]);
    expect(broken.total).toBe(0);
    expect(broken.dots).toBe(0);
    expect(broken.wilks).toBe(0);
    expect(broken.ipfgl).toBe(0);
    expectAllNumbersFinite(broken);
  });
});
