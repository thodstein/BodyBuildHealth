import { describe, expect, it } from 'vitest';
import {
  buildStrengthProfile,
  resolveExtraLiftId,
  type StrengthProfileInput,
  type StrengthProfileResult,
} from '../strength-profile.engine';
import { liftRelativeStrength } from '../../pro/relative-strength.engine';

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
    expect(result.extraLifts).toEqual([]);
    expect(result.patternScores).toEqual([]);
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
    expect(result.extraLifts).toEqual([]);
    expect(
      result.patternScores.map((p) => ({ pattern: p.pattern, score: p.score, lifts: p.lifts.map((l) => l.exercise) })),
    ).toEqual([
      { pattern: 'squat', score: 42, lifts: ['squat'] },
      { pattern: 'hinge', score: 42, lifts: ['deadlift'] },
      { pattern: 'push', score: 34, lifts: ['bench', 'overhead_press'] },
    ]);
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

describe('strength-profile.engine — доп. лифты до 14 и паттерны (L-S1)', () => {
  const ALL_EXTRAS: Record<string, number> = {
    pullup: 90,
    row: 100, // алиас → row_bar
    dip: 110, // алиас → dips_chest
    front_squat: 140,
    rdl: 120,
    hip_thrust: 160,
    lateral_raise: 15,
    biceps_curl: 45, // алиас → curl_bar
    triceps_ext: 30, // алиас → overhead_tricep_ext
    calf_raise: 100,
  };

  function avgRs(values: number[], bw: number): number {
    const rs = values.map((v) => liftRelativeStrength(v, bw));
    return Math.round((rs.reduce((s, v) => s + v, 0) / rs.length) * 100) / 100;
  }

  it('resolveExtraLiftId: id/алиасы/подстрока → канонический id, чужие и базовые лифты → null', () => {
    expect(resolveExtraLiftId('pullup')).toBe('pullup');
    expect(resolveExtraLiftId('row')).toBe('row_bar');
    expect(resolveExtraLiftId('Тяга штанги в наклоне (прямой хват)')).toBe('row_bar');
    expect(resolveExtraLiftId('biceps_curl')).toBe('curl_bar');
    expect(resolveExtraLiftId('triceps_ext')).toBe('overhead_tricep_ext');
    expect(resolveExtraLiftId('Подъёмы на носки стоя')).toBe('calf_raise');
    // Сидя — другое движение (каталог `calf_raise_seated`): не мапится на «стоя».
    expect(resolveExtraLiftId('Подъёмы на носки сидя')).toBeNull();
    expect(resolveExtraLiftId('Подъёмы на носки сидя (тренажёр)')).toBeNull();
    expect(resolveExtraLiftId('calf_raise_seated')).toBeNull();
    expect(resolveExtraLiftId('squat')).toBeNull();
    expect(resolveExtraLiftId('Отжимания на брусьях (трицепсовый стиль)')).toBeNull();
    expect(resolveExtraLiftId('неизвестное упражнение')).toBeNull();
    expect(resolveExtraLiftId('')).toBeNull();
  });

  it('10 доп. лифтов (4 базовых + 10 = 14): не входят в score/weakPoints, помечены hasStandard=false', () => {
    const base = buildStrengthProfile({ ...NORMAL_MALE, bw: 80 });
    const result = buildStrengthProfile({ ...NORMAL_MALE, bw: 80, extras: ALL_EXTRAS });

    expect(result.parts).toEqual(base.parts);
    expect(result.score).toBe(base.score);
    expect(result.weakPoints).toEqual(base.weakPoints);
    expect(result.symmetry).toBe(base.symmetry);

    expect(result.extraLifts.map((e) => e.exercise)).toEqual([
      'pullup',
      'row_bar',
      'dips_chest',
      'front_squat',
      'rdl',
      'hip_thrust',
      'lateral_raise',
      'curl_bar',
      'overhead_tricep_ext',
      'calf_raise',
    ]);
    expect(result.extraLifts).toHaveLength(10);
    expect(result.extraLifts.every((e) => e.hasStandard === false)).toBe(true);
    expect(result.extraLifts.every((e) => e.percentile === null && e.level === null)).toBe(true);
    expect(result.extraLifts.every((e) => e.label.length > 0 && e.patternLabel.length > 0)).toBe(true);
    expect(result.extraLifts.find((e) => e.exercise === 'front_squat')?.relativeStrength).toBe(
      liftRelativeStrength(140, 80),
    );

    // 4 базовых + 10 доп. = 14 уникальных лифтов в паттернах.
    const allLiftIds = new Set(result.patternScores.flatMap((p) => p.lifts.map((l) => l.exercise)));
    expect(allLiftIds.size).toBe(14);

    expect(result.patternScores.map((p) => ({ pattern: p.pattern, score: p.score }))).toEqual([
      { pattern: 'squat', score: 42 },
      { pattern: 'hinge', score: 42 },
      { pattern: 'push', score: 34 },
      { pattern: 'pull', score: null },
      { pattern: 'accessory', score: null },
    ]);

    const byPattern = new Map(result.patternScores.map((p) => [p.pattern, p]));
    const squat = byPattern.get('squat')!;
    expect(squat.scoredLifts).toEqual(['squat']);
    expect(squat.unscoredLifts).toEqual(['front_squat']);
    expect(squat.relativeStrength).toBe(avgRs([160, 140], 80));

    const hinge = byPattern.get('hinge')!;
    expect(hinge.scoredLifts).toEqual(['deadlift']);
    expect(hinge.unscoredLifts).toEqual(['rdl', 'hip_thrust']);
    expect(hinge.lifts.map((l) => l.exercise)).toEqual(['deadlift', 'rdl', 'hip_thrust']);
    expect(hinge.relativeStrength).toBe(avgRs([200, 120, 160], 80));

    const push = byPattern.get('push')!;
    expect(push.scoredLifts).toEqual(['bench', 'overhead_press']);
    expect(push.unscoredLifts).toEqual(['dips_chest']);
    expect(push.relativeStrength).toBe(avgRs([100, 70, 110], 80));

    const pull = byPattern.get('pull')!;
    expect(pull.score).toBeNull();
    expect(pull.scoredLifts).toEqual([]);
    expect(pull.unscoredLifts).toEqual(['pullup', 'row_bar']);
    expect(pull.relativeStrength).toBe(avgRs([90, 100], 80));

    const accessory = byPattern.get('accessory')!;
    expect(accessory.score).toBeNull();
    expect(accessory.scoredLifts).toEqual([]);
    expect(accessory.unscoredLifts).toEqual(['lateral_raise', 'curl_bar', 'overhead_tricep_ext', 'calf_raise']);
    expect(accessory.relativeStrength).toBe(avgRs([15, 45, 30, 100], 80));

    expect(result.methodology).toContain('нет норматива — не входит в счёт');
    expect(result.methodology).toContain('hasStandard=false');
    expect(result.sources).toContain('liftRelativeStrength: относительная сила ×BW (relative-strength.engine)');
    expectAllNumbersFinite(result);
  });

  it('массив extras тоже принимается: дубли берут максимум, битые/неизвестные пропускаются', () => {
    const result = buildStrengthProfile({
      ...NORMAL_MALE,
      bw: 80,
      extras: [
        { exercise: 'rdl', oneRM: 120 },
        { exercise: 'rdl', oneRM: 100 },
        { exercise: 'unknown_lift', oneRM: 999 },
        { exercise: 'pullup', oneRM: Number.NaN },
        { exercise: 'pullup', oneRM: -50 },
        { exercise: 'front_squat', oneRM: 0 },
        { exercise: 'calf_raise_seated', oneRM: 90 },
        { exercise: 'Подъёмы на носки сидя', oneRM: 90 },
      ],
    });

    expect(result.extraLifts.map((e) => [e.exercise, e.oneRM])).toEqual([['rdl', 120]]);
    expect(result.patternScores.find((p) => p.pattern === 'hinge')?.unscoredLifts).toEqual(['rdl']);
    expect(result.patternScores.some((p) => p.pattern === 'pull')).toBe(false);
    expect(result.patternScores.some((p) => p.pattern === 'accessory')).toBe(false);
    expectAllNumbersFinite(result);
  });

  it('только доп. лифты без базовых: hasData=true, score/symmetry=null, паттерны без норматива', () => {
    const result = buildStrengthProfile({
      sex: 'female',
      bw: 60,
      squat: 0,
      bench: 0,
      dead: 0,
      ohp: 0,
      extras: { pullup: 20, rdl: 80 },
    });

    expect(result.hasData).toBe(true);
    expect(result.score).toBeNull();
    expect(result.symmetry).toBeNull();
    expect(result.parts).toEqual([]);
    expect(result.weakPoints).toEqual([]);
    expect(result.total).toBe(0);
    expect(result.classLabel).toBe('—');
    expect(result.extraLifts.map((e) => e.exercise)).toEqual(['pullup', 'rdl']);
    expect(
      result.patternScores.map((p) => ({
        pattern: p.pattern,
        score: p.score,
        unscored: p.unscoredLifts,
      })),
    ).toEqual([
      { pattern: 'hinge', score: null, unscored: ['rdl'] },
      { pattern: 'pull', score: null, unscored: ['pullup'] },
    ]);
    expect(result.patternScores.every((p) => p.score === null)).toBe(true);
    expect(result.patternScores.every((p) => p.relativeStrength != null && p.relativeStrength > 0)).toBe(true);
    expectAllNumbersFinite(result);
  });

  it('канонические id доп. лифтов существуют и уникальны; паттерны только по доступным лифтам', () => {
    const ids = [
      'pullup',
      'row_bar',
      'dips_chest',
      'front_squat',
      'rdl',
      'hip_thrust',
      'lateral_raise',
      'curl_bar',
      'overhead_tricep_ext',
      'calf_raise',
    ];
    expect(new Set(ids).size).toBe(10);
    const extras: Record<string, number> = {};
    for (const id of ids) extras[id] = 50;
    const result = buildStrengthProfile({ ...NORMAL_MALE, extras });
    expect(result.extraLifts.map((e) => e.exercise)).toEqual(ids);
    expect(result.patternScores.map((p) => p.pattern)).toEqual(['squat', 'hinge', 'push', 'pull', 'accessory']);
    expect(result.patternScores.every((p) => p.lifts.length > 0)).toBe(true);
  });
});
