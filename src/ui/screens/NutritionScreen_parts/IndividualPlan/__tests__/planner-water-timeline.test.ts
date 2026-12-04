/**
 * planner-water-timeline.test.ts — требование «объём = цель» и тайминги вокруг тренировки/сна.
 */
import { describe, it, expect } from 'vitest';
import { buildWaterTarget, buildWaterTimeline, sweatMlPerHour } from '../planner-water-timeline';

const meals = [
  { time: '08:00', label: 'Завтрак' },
  { time: '13:00', label: 'Обед' },
  { time: '19:00', label: 'Ужин' },
  { time: '16:00', label: 'Перекус' },
];

const base = {
  weightKg: 90,
  meals,
  isTrainingDay: true,
  trainStart: '18:00',
  trainDurationMin: 90,
  intensity: 'medium' as const,
  wakeTime: '06:30',
  bedTime: '23:30',
};

const sumMl = (e: { ml: number }[]) => e.reduce((s, x) => s + x.ml, 0);
const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

describe('Водный таймлайн: объём равен цели', () => {
  it('сумма строк === целевой объём (ровно)', () => {
    const tl = buildWaterTimeline(base as any);
    expect(sumMl(tl)).toBe(buildWaterTarget(base as any).totalMl);
  });

  it('цель = 35 мл/кг + пот тренировки; в отдых — без пота', () => {
    const t = buildWaterTarget(base as any);
    expect(t.sweatMl).toBe(Math.round(sweatMlPerHour('medium') * 1.5));
    expect(t.totalMl).toBe(Math.round(90 * 35) + t.sweatMl);
    const rest = buildWaterTarget({ ...(base as any), isTrainingDay: false });
    expect(rest.sweatMl).toBe(0);
    expect(rest.totalMl).toBe(Math.round(90 * 35));
  });

  it('не дублирует одно и то же время (подъём/приём/предтрен)', () => {
    const args = {
      ...(base as any),
      wakeTime: '06:30',
      meals: [
        { time: '06:30', label: 'Завтрак' },
        { time: '13:00', label: 'Обед' },
        { time: '19:00', label: 'Ужин' },
        { time: '16:00', label: 'Перекус' },
      ],
      trainStart: '19:00',
    };
    const tl = buildWaterTimeline(args);
    const times = tl.map((e) => e.time);
    expect(new Set(times).size).toBe(times.length);
    expect(sumMl(tl)).toBe(buildWaterTarget(args).totalMl);
    expect(times).toEqual([...times].sort((a, b) => toMin(a) - toMin(b)));
  });

  it('интенсивность меняет пот (low < medium < high)', () => {
    const low = buildWaterTarget({ ...(base as any), intensity: 'low' }).sweatMl;
    const med = buildWaterTarget({ ...(base as any), intensity: 'medium' }).sweatMl;
    const high = buildWaterTarget({ ...(base as any), intensity: 'high' }).sweatMl;
    expect(low).toBeLessThan(med);
    expect(med).toBeLessThan(high);
  });
});

describe('Водный таймлайн: тайминги вокруг сна и тренировки', () => {
  it('утро — от времени подъёма, вечер — за 90 мин до сна (не хардкод 07:30/21:00)', () => {
    const tl = buildWaterTimeline({ ...(base as any), wakeTime: '05:15', bedTime: '22:00' });
    const times = tl.map((e) => e.time);
    expect(times).toContain('05:15');
    expect(times).toContain('20:30');
    expect(times).not.toContain('07:30');
  });

  it('предтрен за 60 мин до старта, послетрен — после окончания сессии', () => {
    const tl = buildWaterTimeline({ ...(base as any), trainStart: '18:00', trainDurationMin: 90 });
    expect(tl.some((e) => e.time === '17:00')).toBe(true); // 18:00 − 60
    expect(tl.some((e) => e.time === '19:30')).toBe(true); // 18:00 + 90 мин
  });

  it('в день отдыха нет пред/после-тренировочных строк, но объём всё равно равен цели', () => {
    const tl = buildWaterTimeline({ ...(base as any), isTrainingDay: false });
    expect(tl.some((e) => /до тренировки|После тренировки/.test(e.note))).toBe(false);
    expect(sumMl(tl)).toBe(buildWaterTarget({ ...(base as any), isTrainingDay: false }).totalMl);
  });

  it('строки отсортированы по времени, все времена валидны и суммы положительны', () => {
    const tl = buildWaterTimeline(base as any);
    const mins = tl.map((e) => toMin(e.time));
    expect(mins.every((m) => Number.isFinite(m))).toBe(true);
    for (let i = 1; i < mins.length; i++) expect(mins[i]).toBeGreaterThanOrEqual(mins[i - 1]);
    expect(tl.every((e) => e.ml > 0)).toBe(true);
  });

  it('лёгкий атлет (50 кг): строки не отрицательны и сумма = цель', () => {
    const args = { ...(base as any), weightKg: 50, meals: meals.slice(0, 3) };
    const tl = buildWaterTimeline(args);
    expect(tl.every((e) => e.ml > 0)).toBe(true);
    expect(sumMl(tl)).toBe(buildWaterTarget(args).totalMl);
  });
});
