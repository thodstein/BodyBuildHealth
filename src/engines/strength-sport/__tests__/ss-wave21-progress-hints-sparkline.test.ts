/**
 * ss-wave21-progress-hints-sparkline.test.ts — волна 21 (раунд 21a):
 *  - F-10: suggestAccessoryProgression — advisory-подсказки аксессуаров только по существующим
 *    данным (все плановые подходы выполнены в последней неделе с попытками), без выдуманных
 *    шагов прибавки; нет данных/промах/неполное покрытие/пропуск → нет подсказки;
 *  - F-11: buildSparkline / sparklineAriaLabel — чистый детерминированный SVG-путь:
 *    фильтрация null/NaN/≤0, сохранение индексов, x/y в границах, равные значения,
 *    фиксированная точность, <2 точек → null.
 */
import { describe, expect, it } from 'vitest';
import {
  suggestAccessoryProgression,
  type AccessoryProgressionHint,
} from '../strength-sport-progression-suggest.engine';
import {
  buildSparkline,
  sparklineAriaLabel,
  SPARKLINE_DEFAULT_HEIGHT,
  SPARKLINE_DEFAULT_WIDTH,
} from '../strength-sport-sparkline.engine';
import { buildLogProgress } from '../strength-sport-log-progress.engine';
import type { StrengthSportPlan } from '../strength-sport.types';
import type { SSessionSetLog } from '../strength-sport-session-runner.engine';

const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);
const DAY = 86_400_000;

interface ExSpec {
  id: string;
  name: string;
  role?: 'primary' | 'accessory' | null;
  sets?: number;
  isCompetitionLift?: boolean;
}

function makePlan(weeksSpec: Array<{ week: number; exercises: ExSpec[] }>): StrengthSportPlan {
  return {
    id: 'p-w21-hints',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: weeksSpec.length,
    patternId: 'pattern-3',
    weeksData: weeksSpec.map((w) => ({
      week: w.week,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          day: 1,
          week: w.week,
          sessionTag: 'strength_day',
          character: 'тяж',
          exercises: w.exercises.map((e) => {
            const sets = e.sets ?? 1;
            const ex: Record<string, unknown> = {
              id: e.id,
              name: e.name,
              group: 'back',
              pattern: 'pull',
              character: 'памп',
              sets,
              reps: '5',
              rir: 2,
              weight: 50,
              isCompetitionLift: e.isCompetitionLift ?? false,
              workSets: Array.from({ length: sets }, () => ({ weight: 50, reps: 5, rir: 2 })),
            };
            if (e.role !== null) ex.role = e.role ?? 'accessory';
            return ex;
          }),
        },
      ],
    })),
    workMax: {},
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: weeksSpec.length,
      daysPerWeek: 1,
    },
  } as any;
}

let seq = 0;
function mkLog(over: Record<string, any> = {}): SSessionSetLog {
  seq += 1;
  return {
    id: `hint-log-${seq}`,
    planId: 'p-w21-hints',
    date: '2026-12-15',
    week: 1,
    day: 1,
    sessionTag: 'strength_day',
    exerciseId: 'pull_up',
    exerciseName: 'Подтягивания',
    setIndex: 0,
    targetWeightKg: 50,
    targetReps: 5,
    actualWeightKg: 50,
    actualReps: 5,
    missedReps: 0,
    made: true,
    ts: NOW - DAY,
    ...over,
  } as any;
}

function mkSkip(over: Record<string, any> = {}): SSessionSetLog {
  return mkLog({
    actualWeightKg: 0,
    actualReps: 0,
    missedReps: 0,
    made: false,
    skipped: true,
    ...over,
  });
}

describe('F-10: suggestAccessoryProgression — advisory-подсказки аксессуаров', () => {
  it('все запланированные подходы аксессуара выполнены → hint с week/reason; primary не подсказывается', () => {
    const plan = makePlan([
      {
        week: 1,
        exercises: [
          { id: 'snatch', name: 'Рывок', role: 'primary', sets: 2, isCompetitionLift: true },
          { id: 'back_squat', name: 'Присед', role: 'primary', sets: 2 },
          { id: 'pull_up', name: 'Подтягивания', role: 'accessory', sets: 3 },
        ],
      },
    ]);
    const logs = [
      mkLog({ exerciseId: 'snatch', exerciseName: 'Рывок', setIndex: 0, ts: NOW - DAY }),
      mkLog({ exerciseId: 'snatch', exerciseName: 'Рывок', setIndex: 1, ts: NOW - DAY }),
      mkLog({ exerciseId: 'back_squat', exerciseName: 'Присед', setIndex: 0, ts: NOW - DAY }),
      mkLog({ exerciseId: 'back_squat', exerciseName: 'Присед', setIndex: 1, ts: NOW - DAY }),
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', setIndex: 0, ts: NOW - DAY }),
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', setIndex: 1, ts: NOW - DAY }),
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', setIndex: 2, ts: NOW - DAY }),
    ];
    const report = buildLogProgress(plan, logs, { nowMs: NOW })!;
    const hints: AccessoryProgressionHint[] = suggestAccessoryProgression(plan, report);
    expect(hints).toHaveLength(1);
    expect(hints[0]).toEqual({
      exerciseId: 'pull_up',
      exerciseName: 'Подтягивания',
      reason: 'Все подходы выполнены (3/3) — можно повысить вес на следующей неделе.',
      week: 1,
    });
    // Без выдуманных чисел-инкрементов (никаких «+2.5 кг»).
    expect(hints[0].reason).not.toMatch(/\+\s*\d/);
  });

  it('промах (made < attempts) → подсказки нет', () => {
    const plan = makePlan([
      { week: 1, exercises: [{ id: 'pull_up', name: 'Подтягивания', role: 'accessory', sets: 3 }] },
    ]);
    const logs = [
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', setIndex: 0, made: true }),
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', setIndex: 1, made: true }),
      mkLog({
        exerciseId: 'pull_up',
        exerciseName: 'Подтягивания',
        setIndex: 2,
        made: false,
        actualReps: 3,
        missedReps: 2,
      }),
    ];
    const report = buildLogProgress(plan, logs, { nowMs: NOW })!;
    expect(report.lifts[0].byWeek[0]).toMatchObject({ attempts: 3, made: 2 });
    expect(suggestAccessoryProgression(plan, report)).toEqual([]);
  });

  it('выполнены не все запланированные подходы (attempts < plannedSets) → подсказки нет', () => {
    const plan = makePlan([
      { week: 1, exercises: [{ id: 'pull_up', name: 'Подтягивания', role: 'accessory', sets: 3 }] },
    ]);
    const logs = [
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', setIndex: 0 }),
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', setIndex: 1 }),
    ];
    const report = buildLogProgress(plan, logs, { nowMs: NOW })!;
    const lift = report.lifts.find((l) => l.exerciseId === 'pull_up')!;
    expect(lift.byWeek[0]).toMatchObject({ attempts: 2, made: 2, plannedSets: 3, skipped: 0 });
    expect(suggestAccessoryProgression(plan, report)).toEqual([]);
  });

  it('пропуск (skipped) в оцениваемой неделе блокирует подсказку даже при made===attempts>=plannedSets', () => {
    const plan = makePlan([
      { week: 1, exercises: [{ id: 'pull_up', name: 'Подтягивания', role: 'accessory', sets: 1 }] },
    ]);
    const logs = [
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', setIndex: 0 }),
      mkSkip({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', setIndex: 1, targetWeightKg: 50, targetReps: 5 }),
    ];
    const report = buildLogProgress(plan, logs, { nowMs: NOW })!;
    const lift = report.lifts.find((l) => l.exerciseId === 'pull_up')!;
    // Без проверки skipped условия made===attempts (1===1) и attempts>=plannedSets (1>=1) дали бы hint.
    expect(lift.byWeek[0]).toMatchObject({ attempts: 1, made: 1, skipped: 1, plannedSets: 1 });
    expect(lift.skipped).toBe(1);
    expect(suggestAccessoryProgression(plan, report)).toEqual([]);
  });

  it('пропуск в более ранней неделе по лифту блокирует подсказку (консервативно)', () => {
    const plan = makePlan([
      { week: 1, exercises: [{ id: 'pull_up', name: 'Подтягивания', role: 'accessory', sets: 2 }] },
      { week: 2, exercises: [{ id: 'pull_up', name: 'Подтягивания', role: 'accessory', sets: 2 }] },
    ]);
    const logs = [
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', week: 1, setIndex: 0 }),
      mkSkip({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', week: 1, setIndex: 1 }),
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', week: 2, setIndex: 0 }),
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', week: 2, setIndex: 1 }),
    ];
    const report = buildLogProgress(plan, logs, { nowMs: NOW })!;
    const lift = report.lifts.find((l) => l.exerciseId === 'pull_up')!;
    expect(lift.skipped).toBe(1);
    expect(lift.byWeek.find((w) => w.week === 2)).toMatchObject({ attempts: 2, made: 2, skipped: 0 });
    expect(suggestAccessoryProgression(plan, report)).toEqual([]);
  });

  it('берётся последняя неделя byWeek с attempts > 0: успех недели 1 не даёт подсказку при неполной неделе 2', () => {
    const plan = makePlan([
      { week: 1, exercises: [{ id: 'pull_up', name: 'Подтягивания', role: 'accessory', sets: 2 }] },
      { week: 2, exercises: [{ id: 'pull_up', name: 'Подтягивания', role: 'accessory', sets: 2 }] },
    ]);
    const logsWeek1Full = [
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', week: 1, setIndex: 0 }),
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', week: 1, setIndex: 1 }),
    ];
    // Неделя 2: только 1 попытка из 2 плановых → подсказки нет (на неделю 1 не откатываемся).
    const shortWeek2 = [
      ...logsWeek1Full,
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', week: 2, setIndex: 0 }),
    ];
    const reportShort = buildLogProgress(plan, shortWeek2, { nowMs: NOW })!;
    expect(suggestAccessoryProgression(plan, reportShort)).toEqual([]);

    // Обе недели полностью выполнены → подсказка за последнюю неделю (2), reason (2/2).
    const full = [
      ...logsWeek1Full,
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', week: 2, setIndex: 0 }),
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', week: 2, setIndex: 1 }),
    ];
    const reportFull = buildLogProgress(plan, full, { nowMs: NOW })!;
    const hints = suggestAccessoryProgression(plan, reportFull);
    expect(hints).toHaveLength(1);
    expect(hints[0]).toMatchObject({
      exerciseId: 'pull_up',
      week: 2,
      reason: 'Все подходы выполнены (2/2) — можно повысить вес на следующей неделе.',
    });
  });

  it('нет данных: null-план/отчёт, пустой журнал, нет byWeek, незапланированное упражнение → []', () => {
    const plan = makePlan([
      { week: 1, exercises: [{ id: 'pull_up', name: 'Подтягивания', role: 'accessory', sets: 2 }] },
    ]);
    // Пустой журнал: hasLogs=false, лифтов с фактом нет.
    const emptyReport = buildLogProgress(plan, [], { nowMs: NOW })!;
    expect(emptyReport.hasLogs).toBe(false);
    expect(suggestAccessoryProgression(plan, emptyReport)).toEqual([]);
    expect(suggestAccessoryProgression(plan, null)).toEqual([]);
    expect(suggestAccessoryProgression(null, emptyReport)).toEqual([]);
    // Журнал есть, но по плановому аксессуару логов нет (byWeek пуст).
    const other = makePlan([
      {
        week: 1,
        exercises: [
          { id: 'pull_up', name: 'Подтягивания', role: 'accessory', sets: 2 },
          { id: 'row', name: 'Тяга', role: 'accessory', sets: 1 },
        ],
      },
    ]);
    const onlyRowReport = buildLogProgress(other, [mkLog({ exerciseId: 'row', exerciseName: 'Тяга' })], {
      nowMs: NOW,
    })!;
    const hints = suggestAccessoryProgression(other, onlyRowReport);
    const pullUpLift = onlyRowReport.lifts.find((l) => l.exerciseId === 'pull_up')!;
    expect(pullUpLift.byWeek).toEqual([]);
    expect(hints.map((h) => h.exerciseId)).toEqual(['row']);
    // Незапланированное упражнение (нет в plan.weeksData) — не аксессуар плана.
    const unplanned = buildLogProgress(plan, [mkLog({ exerciseId: 'curl', exerciseName: 'Сгибания' })], {
      nowMs: NOW,
    })!;
    expect(suggestAccessoryProgression(plan, unplanned)).toEqual([]);
  });

  it('роль из плана: вхождение оцениваемой недели приоритетнее; fallback без role — isCompetitionLift===false', () => {
    const plan = makePlan([
      {
        week: 1,
        exercises: [
          // В неделе 1 — accessory, но в оцениваемой неделе 2 — primary: подсказки нет.
          { id: 'switch_ex', name: 'Переменное', role: 'accessory', sets: 1 },
          // role отсутствует, isCompetitionLift=false → аксессуар.
          { id: 'machine_row', name: 'Тяга в тренажёре', role: null, sets: 1, isCompetitionLift: false },
          // role=accessory, но isCompetitionLift=true → не аксессуар.
          { id: 'comp_ex', name: 'Соревновательное', role: 'accessory', sets: 1, isCompetitionLift: true },
        ],
      },
      {
        week: 2,
        exercises: [
          { id: 'switch_ex', name: 'Переменное', role: 'primary', sets: 1 },
          { id: 'machine_row', name: 'Тяга в тренажёре', role: null, sets: 1, isCompetitionLift: false },
          { id: 'comp_ex', name: 'Соревновательное', role: 'accessory', sets: 1, isCompetitionLift: true },
        ],
      },
    ]);
    const logs = [
      mkLog({ exerciseId: 'switch_ex', exerciseName: 'Переменное', week: 2, setIndex: 0, ts: NOW - DAY }),
      mkLog({ exerciseId: 'machine_row', exerciseName: 'Тяга в тренажёре', week: 2, setIndex: 0, ts: NOW - DAY }),
      mkLog({ exerciseId: 'comp_ex', exerciseName: 'Соревновательное', week: 2, setIndex: 0, ts: NOW - DAY }),
    ];
    const report = buildLogProgress(plan, logs, { nowMs: NOW })!;
    const hints = suggestAccessoryProgression(plan, report);
    expect(hints.map((h) => h.exerciseId)).toEqual(['machine_row']);
    expect(hints[0].week).toBe(2);
  });
});

describe('F-11: buildSparkline — SVG-геометрия спарклайна', () => {
  it('пустой массив / <2 валидных точек / только null/≤0/NaN/Infinity → null', () => {
    expect(buildSparkline([])).toBeNull();
    expect(buildSparkline([5])).toBeNull();
    expect(buildSparkline([null, undefined, 0, -3, NaN, Infinity])).toBeNull();
    expect(buildSparkline([10, null, 0, -1, NaN])).toBeNull();
    expect(buildSparkline([null, undefined])).toBeNull();
  });

  it('фильтрует null/NaN/≤0, сохраняет исходные индексы: x = pad + index/(n-1)*(width-2*pad)', () => {
    const r = buildSparkline([10, null, 15, 20], { width: 100, height: 20, pad: 2 })!;
    expect(r).not.toBeNull();
    expect(r.points.map((p) => p.index)).toEqual([0, 2, 3]);
    expect(r.points.map((p) => p.value)).toEqual([10, 15, 20]);
    expect(r.min).toBe(10);
    expect(r.max).toBe(20);
    // n = 4: index 0 → 2; index 2 → 2 + 2/3*96 = 66; index 3 → 98.
    expect(r.points.map((p) => p.x)).toEqual([2, 66, 98]);
    // y: max 20 → 2 (верх); min 10 → 18 (низ); mid 15 → 10.
    expect(r.points.map((p) => p.y)).toEqual([18, 10, 2]);
  });

  it('d — polyline-путь фиксированной точности 2 знака, детерминирован, координаты в границах', () => {
    const opts = { width: 100, height: 20, pad: 2 };
    const a = buildSparkline([10, 20], opts)!;
    const b = buildSparkline([10, 20], opts)!;
    expect(a).toEqual(b);
    expect(a.d).toBe('M 2.00 18.00 L 98.00 2.00');
    expect(a.d).toMatch(/^M \d+\.\d{2} \d+\.\d{2}(?: L \d+\.\d{2} \d+\.\d{2})+$/);
    for (const p of a.points) {
      expect(p.x).toBeGreaterThanOrEqual(2);
      expect(p.x).toBeLessThanOrEqual(98);
      expect(p.y).toBeGreaterThanOrEqual(2);
      expect(p.y).toBeLessThanOrEqual(18);
    }
  });

  it('равные значения (min===max) → горизонтальная линия по середине высоты, без деления на 0', () => {
    const r = buildSparkline([50, 50, 50], { width: 100, height: 20, pad: 2 })!;
    expect(r.min).toBe(50);
    expect(r.max).toBe(50);
    expect(r.points.map((p) => p.y)).toEqual([10, 10, 10]);
    expect(r.d).toBe('M 2.00 10.00 L 50.00 10.00 L 98.00 10.00');
    expect(r.d).not.toMatch(/NaN|Infinity/);
  });

  it('дефолтные размеры и некорректные opts: координаты конечны и в границах', () => {
    const r = buildSparkline([1, 2])!;
    expect(r.points[0].x).toBeGreaterThanOrEqual(0);
    expect(r.points[r.points.length - 1].x).toBeLessThanOrEqual(SPARKLINE_DEFAULT_WIDTH);
    expect(r.points.every((p) => p.y >= 0 && p.y <= SPARKLINE_DEFAULT_HEIGHT)).toBe(true);
    const weird = buildSparkline([1, 2, 3], { width: -10, height: NaN, pad: 999 })!;
    expect(weird).not.toBeNull();
    for (const p of weird.points) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(SPARKLINE_DEFAULT_WIDTH);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(SPARKLINE_DEFAULT_HEIGHT);
    }
    expect(weird.d).not.toMatch(/NaN|Infinity/);
  });

  it('отбрасывает отрицательные/ноль/нечисловые (в т.ч. строки) среди валидных', () => {
    const r = buildSparkline([-5, 10, 0, '20' as any, null, 30, NaN])!;
    expect(r.points.map((p) => ({ index: p.index, value: p.value }))).toEqual([
      { index: 1, value: 10 },
      { index: 5, value: 30 },
    ]);
  });

  it('sparklineAriaLabel: <2 точек → null; 2+ → «Динамика {имя}: {from} → {to} кг за {n} нед.»', () => {
    expect(sparklineAriaLabel('Рывок', [])).toBeNull();
    expect(sparklineAriaLabel('Рывок', [{ value: 88 }])).toBeNull();
    expect(sparklineAriaLabel('Рывок', [{ value: 88 }, { value: 99 }])).toBe('Динамика Рывок: 88 → 99 кг за 2 нед.');
    expect(sparklineAriaLabel('Рывок', [{ value: 88 }, { value: 92 }, { value: 99 }])).toBe(
      'Динамика Рывок: 88 → 99 кг за 3 нед.',
    );
    expect(sparklineAriaLabel('  ', [{ value: 80 }, { value: 85 }])).toBe('Динамика лифт: 80 → 85 кг за 2 нед.');
  });
});
