/**
 * combat-readiness.test.ts — G3: ежедневная готовность → авторегуляция
 * силовой части единоборств.
 *
 * Держим ОБЕЩАНИЯ фичи, а не красивые числа:
 *  • чек-ин не увеличивает нагрузку (вес/подходы/RIR вниз не идут);
 *  • вчерашний чек-ин сегодня не действует;
 *  • делод/тапер не трогаются — там снижение объёма уже запланировано;
 *  • энергия ≤3/4–5 эскалирует зону (продуктовая эвристика с причиной);
 *  • финализатор остаётся чистым: чек-ин приходит из снимка входа.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import {
  COMBAT_READINESS_KEY,
  applyCombatReadiness,
  clearCombatReadiness,
  evaluateCombatReadiness,
  readCombatReadiness,
  saveCombatReadiness,
  type CombatReadinessCheckin,
} from '../combat-readiness.engine';

const DATE = '2026-12-13';

const good: CombatReadinessCheckin = {
  date: DATE,
  sleepHours: 8,
  soreness010: 0,
  energy010: 8,
  stress010: 0,
};
// PL-канон: сон 6.5 ч сам по себе даёт 88 баллов (зелёная, порог ≥80), поэтому
// жёлтая зона здесь — сон 6.5 + боль 6. Это честная комбинация факторов, а не
// выдуманный «жёлтый» порог сна.
const yellowSleep: CombatReadinessCheckin = { ...good, sleepHours: 6.5, soreness010: 6 };
const redMixed: CombatReadinessCheckin = { ...good, sleepHours: 5.5, soreness010: 8, stress010: 8 };

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const mkSet = (weight: number, rir: number) => ({ reps: 5, rir, weight });

const mkBench = (over: Record<string, unknown> = {}) => ({
  id: 'bench_bar',
  name: 'Жим лёжа',
  group: 'chest',
  pattern: 'horizontal_push',
  role: 'primary',
  character: 'тяж',
  sets: 4,
  reps: '5',
  rir: 2,
  weight: 100,
  workSets: [mkSet(100, 2), mkSet(95, 2), mkSet(90, 2), mkSet(85, 2)],
  warmupSets: [mkSet(40, 4), mkSet(60, 4), mkSet(75, 4)],
  ...over,
});

const mkNeck = () => ({
  id: 'neck_flexion',
  name: 'Сгибание шеи',
  group: 'neck',
  pattern: 'neck_flexion',
  role: 'accessory',
  character: 'лёг',
  sets: 1,
  reps: '12',
  rir: 1,
  weight: 10,
  workSets: [mkSet(10, 1)],
  warmupSets: [],
});

const mkWeek = (week: number, over: Record<string, unknown> = {}) => ({
  week,
  phase: 'accumulation',
  sessions: [
    {
      day: 1,
      week,
      sessionTag: 'upper_power',
      character: 'тяж',
      exercises: [mkBench(), mkNeck()],
    },
  ],
  ...over,
});

const mkPlan = () =>
  clone({
    id: 'readiness-test',
    weeksData: [mkWeek(1), mkWeek(2, { phase: 'deload', deload: true }), mkWeek(3, { phase: 'taper', taper: true })],
    rationale: [],
  }) as any;

/** 6-недельный план без делода/тапера: удобно проверять, какая неделя изменена. */
const mkSixWeekPlan = (startDate?: string) =>
  clone({
    id: 'readiness-week-test',
    weeksData: Array.from({ length: 6 }, (_, i) => mkWeek(i + 1)),
    rationale: [],
    inputSnapshot: startDate ? { startDate } : {},
  }) as any;

const benchOf = (plan: any, weekIdx = 0) =>
  plan.weeksData[weekIdx].sessions.flatMap((s: any) => s.exercises).find((e: any) => e.id === 'bench_bar');
const neckOf = (plan: any, weekIdx = 0) =>
  plan.weeksData[weekIdx].sessions.flatMap((s: any) => s.exercises).find((e: any) => e.id === 'neck_flexion');

const mkStorage = () => {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
};

describe('evaluateCombatReadiness — зоны готовности', () => {
  it('хороший сон/нет боли/энергия 8 → зелёная зона без модификаторов', () => {
    const v = evaluateCombatReadiness(good);
    expect(v.level).toBe('green');
    expect(v.score).toBe(100);
    expect(v.volumeMultiplier).toBe(1);
    expect(v.rirShift).toBe(0);
    expect(v.loadMultiplier).toBe(1);
    expect(v.noFailure).toBe(false);
    expect(v.summary).toMatch(/без изменений/);
  });

  it('сон 6.5 ч сам по себе — ещё зелёная по канону PL (88, порог 80)', () => {
    const v = evaluateCombatReadiness({ ...good, sleepHours: 6.5 });
    expect(v.level).toBe('green');
    expect(v.score).toBe(88);
  });

  it('сон 6.5 + боль 6 → жёлтая зона: объём ×0.85, RIR +1, вес не трогаем', () => {
    const v = evaluateCombatReadiness(yellowSleep);
    expect(v.level).toBe('yellow');
    expect(v.score).toBe(79);
    expect(v.volumeMultiplier).toBe(0.85);
    expect(v.rirShift).toBe(1);
    expect(v.loadMultiplier).toBe(1);
    expect(v.reasons.join(' ')).toMatch(/Сон 6\.5/);
  });

  it('сон <6 + боль 8 + стресс 8 → красная зона: RIR +2, вес ×0.95, без отказа', () => {
    const v = evaluateCombatReadiness(redMixed);
    expect(v.level).toBe('red');
    expect(v.score).toBe(45);
    expect(v.volumeMultiplier).toBe(0.6);
    expect(v.rirShift).toBe(2);
    expect(v.loadMultiplier).toBe(0.95);
    expect(v.noFailure).toBe(true);
  });

  it('энергия ≤3 эскалирует до красной, 4–5 — до жёлтой; причина в reasons', () => {
    const red = evaluateCombatReadiness({ ...good, energy010: 3 });
    expect(red.level).toBe('red');
    expect(red.score).toBeLessThanOrEqual(54);
    expect(red.rirShift).toBe(2);
    expect(red.reasons.join(' ')).toMatch(/Энергия 3\/10/);

    const yellow = evaluateCombatReadiness({ ...good, energy010: 5 });
    expect(yellow.level).toBe('yellow');
    expect(yellow.score).toBeLessThanOrEqual(79);
    expect(yellow.rirShift).toBe(1);
    expect(yellow.reasons.join(' ')).toMatch(/Энергия 5\/10/);
  });

  it('эскалация не поднимает нагрузку выше зелёной', () => {
    const v = evaluateCombatReadiness({ ...good, energy010: 10 });
    expect(v.volumeMultiplier).toBeLessThanOrEqual(1);
    expect(v.loadMultiplier).toBeLessThanOrEqual(1);
    expect(v.rirShift).toBe(0);
  });
});

describe('applyCombatReadiness — инварианты нагрузки', () => {
  it('зелёная зона → identity, план байт-в-байт', () => {
    const plan = mkPlan();
    const before = JSON.stringify(plan);
    const v = applyCombatReadiness(plan, good, DATE);
    expect(v?.level).toBe('green');
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('жёлтая зона: подходы с конца, RIR +1, веса и разминка не меняются', () => {
    const plan = mkPlan();
    const before = clone(plan);
    const v = applyCombatReadiness(plan, yellowSleep, DATE);
    expect(v?.level).toBe('yellow');

    const bench = benchOf(plan);
    expect(bench.workSets).toHaveLength(3); // round(4 × 0.85)
    expect(bench.sets).toBe(3);
    expect(bench.workSets.map((s: any) => s.weight)).toEqual([100, 95, 90]);
    expect(bench.workSets.every((s: any) => s.rir === 3)).toBe(true);
    expect(bench.warmupSets).toEqual(before.weeksData[0].sessions[0].exercises[0].warmupSets);
  });

  it('красная зона: RIR +2 (кап 4), вес вниз и кратен 2.5, подходов не больше', () => {
    const plan = mkPlan();
    const bench = benchOf(plan);
    bench.rir = 3;
    bench.workSets = [mkSet(100, 3), mkSet(95, 3), mkSet(90, 2), mkSet(85, 2)];
    const v = applyCombatReadiness(plan, redMixed, DATE);
    expect(v?.level).toBe('red');

    const after = benchOf(plan);
    expect(after.workSets).toHaveLength(2); // round(4 × 0.6)
    expect(after.sets).toBe(after.workSets.length);
    expect(after.rir).toBe(4); // 3 + 2, кап 4
    expect(after.workSets[0].rir).toBe(4);
    expect(after.workSets.every((s: any) => s.rir <= 4)).toBe(true);
    expect(after.workSets[0].weight).toBe(95);
    expect(after.workSets.every((s: any) => s.weight <= 100 && s.weight % 2.5 === 0)).toBe(true);
  });

  it('пол подходов — 1: единственный рабочий подход не выкидывается', () => {
    const plan = mkPlan();
    const v = applyCombatReadiness(plan, redMixed, DATE);
    expect(v?.level).toBe('red');
    const neck = neckOf(plan);
    expect(neck.workSets).toHaveLength(1);
    expect(neck.sets).toBe(1);
    expect(neck.workSets[0].rir).toBe(3); // 1 + 2
  });

  it('вес <20 кг округляется до 0.5, ≥20 — до 2.5; вес не растёт', () => {
    const plan = mkPlan();
    const bench = benchOf(plan);
    bench.weight = 83;
    bench.workSets = [mkSet(83, 2), mkSet(83, 2)];
    const neck = neckOf(plan);
    neck.weight = 17;
    neck.workSets = [mkSet(17, 2)];

    const v = applyCombatReadiness(plan, redMixed, DATE);
    expect(v?.level).toBe('red');
    expect(benchOf(plan).weight).toBe(80); // 83 × 0.95 = 78.85 → 80 (шаг 2.5)
    expect(benchOf(plan).workSets[0].weight).toBe(80);
    expect(neckOf(plan).weight).toBe(16); // 17 × 0.95 = 16.15 → 16 (шаг 0.5)
    expect(neckOf(plan).workSets[0].weight).toBe(16);
  });

  it('делод/тапер не трогаются', () => {
    const plan = mkPlan();
    const beforeLow = clone(plan.weeksData.slice(1));
    applyCombatReadiness(plan, redMixed, DATE);
    expect(clone(plan.weeksData.slice(1))).toEqual(beforeLow);
  });

  it('после среза объёма ex.sets === workSets.length во всех рабочих неделях', () => {
    const plan = mkPlan();
    applyCombatReadiness(plan, redMixed, DATE);
    for (const wk of plan.weeksData) {
      if (wk.deload || wk.taper) continue;
      for (const sess of wk.sessions) {
        for (const ex of sess.exercises) expect(ex.sets, ex.id).toBe(ex.workSets.length);
      }
    }
  });

  it('вчерашний чек-ин не применяется и план не меняется', () => {
    const plan = mkPlan();
    const before = JSON.stringify(plan);
    const yesterday = { ...redMixed, date: '2026-12-12' };
    expect(applyCombatReadiness(plan, yesterday, DATE)).toBeNull();
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('тестовая неделя не корректируется: сингл RIR1 остаётся замером', () => {
    const plan = mkPlan();
    const sess = plan.weeksData[0].sessions[0];
    const testEx = {
      id: 'squat',
      name: 'Присед (тест)',
      group: 'legs',
      pattern: 'squat',
      role: 'primary',
      character: 'лёг',
      sets: 1,
      reps: '1',
      rir: 1,
      weight: 0,
      workSets: [{ reps: 1, rir: 1, weight: 0 }],
      provenanceSource: 'combat-test-week',
    };
    sess.exercises.push(testEx);

    const v = applyCombatReadiness(plan, redMixed, DATE);
    expect(v?.appliedWeek).toBe(1);
    // Красная зона не трогает замер: подход не срезан, RIR не сдвинут, вес не выдуман.
    expect(testEx.sets).toBe(1);
    expect(testEx.workSets).toHaveLength(1);
    expect(testEx.rir).toBe(1);
    expect(testEx.workSets[0].rir).toBe(1);
    expect(testEx.workSets[0].weight).toBe(0);
    // Обычные упражнения той же недели по-прежнему скорректированы.
    expect(benchOf(plan).workSets).toHaveLength(2);
  });

  it('вердикт без даты не применяется — план не меняется', () => {
    const plan = mkPlan();
    const before = JSON.stringify(plan);
    const undated = { ...evaluateCombatReadiness(redMixed), date: undefined };
    expect(applyCombatReadiness(plan, undated, DATE)).toBeNull();
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('вердикт на сегодня применяется, на вчерашнюю дату — нет', () => {
    const plan = mkPlan();
    const verdict = evaluateCombatReadiness({ ...redMixed, date: DATE });
    expect(verdict.date).toBe(DATE);
    expect(applyCombatReadiness(plan, { ...verdict, date: '2026-12-12' }, DATE)).toBeNull();
    expect(applyCombatReadiness(plan, verdict, DATE)?.appliedWeek).toBe(1);
  });
});

describe('applyCombatReadiness — только ближайшая/текущая неделя', () => {
  it('старт сегодня → правится неделя 1, недели 2–6 байт-в-байт', () => {
    const plan = mkSixWeekPlan(DATE);
    const before = clone(plan);
    const v = applyCombatReadiness(plan, redMixed, DATE);
    expect(v?.appliedWeek).toBe(1);
    expect(benchOf(plan, 0).workSets).toHaveLength(2);
    expect(JSON.stringify(plan.weeksData[0])).not.toBe(JSON.stringify(before.weeksData[0]));
    expect(JSON.stringify(plan.weeksData.slice(1))).toBe(JSON.stringify(before.weeksData.slice(1)));
  });

  it('старт 14 дней назад → коррекция только в неделе 3', () => {
    const plan = mkSixWeekPlan('2026-11-29'); // 2026-12-13 − 14 дней
    const before = clone(plan);
    const v = applyCombatReadiness(plan, redMixed, DATE);
    expect(v?.appliedWeek).toBe(3);
    expect(benchOf(plan, 2).workSets).toHaveLength(2);
    for (const idx of [0, 1, 3, 4, 5]) {
      expect(JSON.stringify(plan.weeksData[idx]), `week ${idx + 1}`).toBe(JSON.stringify(before.weeksData[idx]));
    }
  });

  it('план ещё не начат (старт завтра) → clamp к неделе 1', () => {
    const plan = mkSixWeekPlan('2026-12-14');
    const before = clone(plan);
    const v = applyCombatReadiness(plan, redMixed, DATE);
    expect(v?.appliedWeek).toBe(1);
    expect(benchOf(plan, 0).workSets).toHaveLength(2);
    expect(JSON.stringify(plan.weeksData.slice(1))).toBe(JSON.stringify(before.weeksData.slice(1)));
  });

  it('целевая неделя — делод/тапер: план не меняется, причина в notes, appliedWeek нет', () => {
    const plan = mkSixWeekPlan('2026-11-29');
    plan.weeksData[2] = { ...plan.weeksData[2], phase: 'deload', deload: true };
    const before = JSON.stringify(plan);
    const v = applyCombatReadiness(plan, redMixed, DATE);
    expect(v?.appliedWeek).toBeUndefined();
    expect(v?.notes.join(' ')).toMatch(/Неделя 3: делод\/тапер/);
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('вчерашний чек-ин не применяется и при известной целевой неделе', () => {
    const plan = mkSixWeekPlan('2026-11-29');
    const before = JSON.stringify(plan);
    expect(applyCombatReadiness(plan, { ...redMixed, date: '2026-12-12' }, DATE)).toBeNull();
    expect(JSON.stringify(plan)).toBe(before);
  });
});

describe('хранение чек-ина: действует только «сегодня»', () => {
  it('save → read на ту же дату возвращает чек-ин; ключ — стабильный', () => {
    const s = mkStorage();
    const rec = saveCombatReadiness(redMixed, s, DATE);
    expect(rec?.date).toBe(DATE);
    expect(JSON.parse(s.map.get(COMBAT_READINESS_KEY)!)).toMatchObject({ date: DATE, sleepHours: 5.5 });
    expect(readCombatReadiness(s, DATE)).toEqual(redMixed);
  });

  it('вчерашний чек-ин сегодня не действует', () => {
    const s = mkStorage();
    saveCombatReadiness(redMixed, s, '2026-12-12');
    expect(readCombatReadiness(s, DATE)).toBeNull();
  });

  it('битый/неполный JSON → null, а не падение', () => {
    const s = mkStorage();
    s.setItem(COMBAT_READINESS_KEY, '{oops');
    expect(readCombatReadiness(s, DATE)).toBeNull();
    s.setItem(COMBAT_READINESS_KEY, JSON.stringify({ date: DATE }));
    expect(readCombatReadiness(s, DATE)).toBeNull();
  });

  it('значения вне диапазона клампятся при сохранении и чтении', () => {
    const s = mkStorage();
    const rec = saveCombatReadiness(
      { date: DATE, sleepHours: 30, soreness010: -4, energy010: 99, stress010: 42 },
      s,
      DATE,
    );
    const expectRecord = { date: DATE, sleepHours: 14, soreness010: 0, energy010: 10, stress010: 10 };
    expect(rec).toEqual(expectRecord);
    // В хранилище тоже клампнутая запись, а не «как ввели».
    expect(JSON.parse(s.map.get(COMBAT_READINESS_KEY)!)).toEqual(expectRecord);
    expect(readCombatReadiness(s, DATE)).toEqual(expectRecord);
  });

  it('битые значения в хранилище читаются клампнутыми, а не как есть', () => {
    const s = mkStorage();
    s.setItem(
      COMBAT_READINESS_KEY,
      JSON.stringify({ date: DATE, sleepHours: 20, soreness010: 12, energy010: -1, stress010: 3 }),
    );
    expect(readCombatReadiness(s, DATE)).toEqual({
      date: DATE,
      sleepHours: 14,
      soreness010: 10,
      energy010: 0,
      stress010: 3,
    });
  });

  it('clear убирает чек-ин', () => {
    const s = mkStorage();
    saveCombatReadiness(good, s, DATE);
    clearCombatReadiness(s);
    expect(readCombatReadiness(s, DATE)).toBeNull();
    expect(s.map.has(COMBAT_READINESS_KEY)).toBe(false);
  });

  it('недоступное хранилище → null/без падения', () => {
    expect(readCombatReadiness(null, DATE)).toBeNull();
    expect(saveCombatReadiness(good, null, DATE)).toBeNull();
    expect(() => clearCombatReadiness(null)).not.toThrow();
  });
});

describe('finalizeCombatPlan — чек-ин из снимка входа', () => {
  const base = {
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
    bodyweight: 80,
    workMax: { chest: 100 },
  } as any;

  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('план без readiness и с зелёным readiness даёт одинаковые сессии', () => {
    const plain = finalizeCombatPlan(buildCombatPlan({ ...base }));
    const green = finalizeCombatPlan(buildCombatPlan({ ...base, readiness: { ...good, date: localIsoDate() } } as any));
    expect(JSON.stringify(green.weeksData)).toBe(JSON.stringify(plain.weeksData));
    expect(green.rationale.some((r) => r.startsWith('Готовность:'))).toBe(false);
    // Зелёная зона ничего не корректирует — флаг «применено» не ставится.
    expect(green.readinessApplied).toBeUndefined();
  });

  it('жёлтый чек-ин: RIR сдвинут, rationale называет фактический множитель', () => {
    const plain = finalizeCombatPlan(buildCombatPlan({ ...base }));
    const today = localIsoDate();
    const plan = finalizeCombatPlan(buildCombatPlan({ ...base, readiness: { ...yellowSleep, date: today } } as any));

    const line = plan.rationale.find((r) => r.startsWith('Готовность:'));
    expect(line).toBeDefined();
    expect(line).toMatch(/^Готовность: yellow \(\d+\) — неделя 1, RIR\+1, объём ×0\.85, вес ×1$/);

    const plainBench = benchOf(plain);
    const readyBench = benchOf(plan);
    expect(readyBench.workSets[0].rir).toBe(Math.min(4, plainBench.workSets[0].rir + 1));
    expect(readyBench.workSets.length).toBeLessThanOrEqual(plainBench.workSets.length);
  });

  it('красный чек-ин: вес/объём вниз, RIR ≤4, rationale с фактическими числами', () => {
    const plain = finalizeCombatPlan(buildCombatPlan({ ...base }));
    const today = localIsoDate();
    const plan = finalizeCombatPlan(buildCombatPlan({ ...base, readiness: { ...redMixed, date: today } } as any));

    const line = plan.rationale.find((r) => r.startsWith('Готовность:'));
    expect(line).toBeDefined();
    expect(line).toMatch(/^Готовность: red \(\d+\) — неделя 1, RIR\+2, объём ×0\.6, вес ×0\.95$/);

    const plainBench = benchOf(plain);
    const readyBench = benchOf(plan);
    expect(readyBench.sets).toBe(readyBench.workSets.length);
    expect(readyBench.workSets.every((s: any) => s.rir <= 4)).toBe(true);
    expect(readyBench.workSets[0].weight).toBeLessThanOrEqual(plainBench.workSets[0].weight);
  });

  it('вчерашний readiness в снимке не применяется и не даёт строку', () => {
    const plain = finalizeCombatPlan(buildCombatPlan({ ...base }));
    const plan = finalizeCombatPlan(
      buildCombatPlan({
        ...base,
        readiness: { ...redMixed, date: '2000-01-01' },
      } as any),
    );
    expect(JSON.stringify(plan.weeksData)).toBe(JSON.stringify(plain.weeksData));
    expect(plan.rationale.some((r) => r.startsWith('Готовность:'))).toBe(false);
  });

  it('целевая неделя — тапер: план не меняется и строки в rationale нет', () => {
    const today = localIsoDate();
    const startDate = shiftIsoDate(today, -21); // 4-я неделя из 4 — тапер
    const plain = finalizeCombatPlan(buildCombatPlan({ ...base }));
    const plan = finalizeCombatPlan(
      buildCombatPlan({
        ...base,
        startDate,
        readiness: { ...redMixed, date: today },
      } as any),
    );
    expect(plan.weeksData[3].taper).toBe(true);
    expect(JSON.stringify(plan.weeksData)).toBe(JSON.stringify(plain.weeksData));
    expect(plan.rationale.some((r) => r.startsWith('Готовность:'))).toBe(false);
  });

  it('повторная финализация не режет план второй раз и не дублирует строку', () => {
    const today = localIsoDate();
    const plan = finalizeCombatPlan(buildCombatPlan({ ...base, readiness: { ...redMixed, date: today } } as any));
    expect(plan.readinessApplied).toBe(true);

    const bench = benchOf(plan);
    const before = { sets: bench.sets, weight: bench.weight, workSets: clone(bench.workSets) };
    const lines = plan.rationale.filter((r) => r.startsWith('Готовность:'));
    expect(lines).toHaveLength(1);

    const again = finalizeCombatPlan(plan);
    const benchAfter = benchOf(again);
    expect({ sets: benchAfter.sets, weight: benchAfter.weight, workSets: benchAfter.workSets }).toEqual(before);
    expect(again.rationale.filter((r) => r.startsWith('Готовность:'))).toEqual(lines);
  });
});
