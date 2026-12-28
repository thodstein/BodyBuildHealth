import { describe, expect, it } from 'vitest';
import {
  applyRefeedTransform,
  dayTargetsFromDay,
  planDayKindLabel,
  pickPlanDayForDate,
  resolveDayTargetsForDate,
} from '../plan-day-targets';
import type { SavedPlan } from '../types';

const day = (over: Record<string, any> = {}) => ({
  dayTargets: { kcal: 2200, p: 170, f: 65, c: 240 },
  totals: { kcal: 2180, p: 168, f: 64, c: 238 },
  isTrainingDay: true,
  ...over,
});

function makeWeekPlan(): SavedPlan {
  return {
    id: 1,
    date: '2026-12-28',
    dayPlan: day(),
    threeDayPlan: { days: [] },
    weekPlan: {
      days: [
        day(), // 0 Пн — тренировка 2200
        day({
          dayTargets: { kcal: 1900, p: 170, f: 55, c: 180 },
          isTrainingDay: false,
        }), // 1 Вт — отдых 1900
        day({
          dayTargets: { kcal: 2600, p: 170, f: 35, c: 400 },
          isTrainingDay: true,
          isRefeedDay: true,
        }), // 2 Ср — рефид плана
        day({ isTrainingDay: true }),
        day({ isTrainingDay: false, dayTargets: { kcal: 1950, p: 170, f: 55, c: 190 } }), // 4 Пт — отдых
        day({ isTrainingDay: true }),
        day({ isTrainingDay: false }),
      ],
    },
    shoppingList: null,
    waterCalc: { total: 3.1 },
  };
}

describe('plan-day-targets: выбор дня по дате', () => {
  it('день недельного плана: тренировка/отдых/рефид получают свои dayTargets', () => {
    const plan = makeWeekPlan();
    const mon = pickPlanDayForDate(plan, '2026-12-28');
    expect(mon?.index).toBe(0);
    expect(mon?.kind).toBe('training');
    expect(dayTargetsFromDay(mon?.day)).toEqual({ kcal: 2200, protein: 170, fats: 65, carbs: 240 });

    const tue = pickPlanDayForDate(plan, '2026-12-29');
    expect(tue?.kind).toBe('rest');
    expect(dayTargetsFromDay(tue?.day)).toEqual({ kcal: 1900, protein: 170, fats: 55, carbs: 180 });

    const wed = pickPlanDayForDate(plan, '2026-12-30');
    expect(wed?.kind).toBe('refeed');
    expect(wed?.isRefeed).toBe(true);
    expect(dayTargetsFromDay(wed?.day)).toEqual({ kcal: 2600, protein: 170, fats: 35, carbs: 400 });
  });

  it('недельный цикл повторяется через 7 дней', () => {
    const plan = makeWeekPlan();
    const nextMon = pickPlanDayForDate(plan, '2027-01-04');
    expect(nextMon?.index).toBe(0);
    expect(nextMon?.kind).toBe('training');
    const nextTue = pickPlanDayForDate(plan, '2027-01-05');
    expect(nextTue?.kind).toBe('rest');
  });

  it('3-дневный план: индекс по модулю 3', () => {
    const plan: SavedPlan = {
      id: 2,
      date: '2026-12-28',
      dayPlan: day(),
      threeDayPlan: {
        days: [
          day({ isTrainingDay: true }),
          day({ isTrainingDay: false, dayTargets: { kcal: 1800, p: 160, f: 50, c: 170 } }),
          day({ isTrainingDay: true, dayTargets: { kcal: 2400, p: 160, f: 60, c: 300 } }),
        ],
      },
      weekPlan: { days: [] },
      shoppingList: null,
      waterCalc: null,
    };
    expect(pickPlanDayForDate(plan, '2026-12-28')?.index).toBe(0);
    expect(pickPlanDayForDate(plan, '2026-12-29')?.index).toBe(1);
    expect(pickPlanDayForDate(plan, '2026-12-30')?.index).toBe(2);
    expect(pickPlanDayForDate(plan, '2026-12-31')?.index).toBe(0);
    expect(pickPlanDayForDate(plan, '2026-12-29')?.kind).toBe('rest');
  });

  it('одиночный dayPlan применяется на каждый день от даты плана', () => {
    const plan: SavedPlan = {
      id: 3,
      date: '2026-12-28',
      dayPlan: day({ isTrainingDay: true }),
      threeDayPlan: null,
      weekPlan: null,
      shoppingList: null,
      waterCalc: null,
    };
    const pick = pickPlanDayForDate(plan, '2027-01-02');
    expect(pick?.index).toBe(0);
    expect(pick?.kind).toBe('training');
  });

  it('дата раньше даты плана не подменяется днём плана', () => {
    const plan = makeWeekPlan();
    expect(pickPlanDayForDate(plan, '2026-12-27')).toBeNull();
  });

  it('битая/пустая дата → null', () => {
    const plan = makeWeekPlan();
    expect(pickPlanDayForDate(plan, '')).toBeNull();
    expect(pickPlanDayForDate(plan, '2026-13-99')).toBeNull();
    expect(pickPlanDayForDate(null, '2026-12-28')).toBeNull();
  });
});

describe('plan-day-targets: календарь рефидов и диет-брейков', () => {
  it('рефид из календаря: цель пересчитывается (белок удержан, У×2.2, Ж×0.5)', () => {
    const plan = makeWeekPlan();
    // bf=15 (male) → рефид каждые 11 дней; диет-брейк каждые 10 недель.
    // 2026-12-28 + 11 дней = 2027-01-08 (пятница, offset 11, индекс 4 = отдых 1950).
    const date = '2027-01-08';
    const pick = pickPlanDayForDate(plan, date, { goal: 'fat_loss', bodyFatPct: 15, sex: 'male' });
    expect(pick?.kind).toBe('refeed');
    expect(pick?.isRefeed).toBe(true);
    expect(pick?.note).toContain('Рефид');

    const res = resolveDayTargetsForDate({
      date,
      plan,
      goal: 'fat_loss',
      bodyFatPct: 15,
      sex: 'male',
    })!;
    expect(res.kind).toBe('refeed');
    expect(res.source).toBe('plan-day');
    // базовый день 4: 1950 ккал, Б170, Ж55, У190 → рефид: Ж28, У418, ккал=680+252+1672=2604
    expect(res.targets).toEqual(applyRefeedTransform({ kcal: 1950, protein: 170, fats: 55, carbs: 190 }));
    expect(res.targets.protein).toBe(170);
    expect(res.targets.carbs).toBe(418);
    expect(res.targets.fats).toBe(28);
  });

  it('день рефида, уже зашитый в план (isRefeedDay), не пересчитывается повторно', () => {
    const plan = makeWeekPlan();
    const pick = pickPlanDayForDate(plan, '2026-12-30', { goal: 'fat_loss', bodyFatPct: 15, sex: 'male' });
    expect(pick?.kind).toBe('refeed');
    const res = resolveDayTargetsForDate({
      date: '2026-12-30',
      plan,
      goal: 'fat_loss',
      bodyFatPct: 15,
      sex: 'male',
    })!;
    expect(res.targets).toEqual({ kcal: 2600, protein: 170, fats: 35, carbs: 400 });
  });

  it('диет-брейк из календаря: помечается и не считается обычным перебором', () => {
    const plan = makeWeekPlan();
    // 10-я неделя от старта: offset 63..69 (2027-03-01 .. 2027-03-07).
    const date = '2027-03-01';
    const pick = pickPlanDayForDate(plan, date, { goal: 'fat_loss', bodyFatPct: 15, sex: 'male' });
    expect(pick?.kind).toBe('diet_break');
    expect(pick?.isRefeed).toBe(true);
    expect(pick?.note).toContain('Диет-брейк');
    const res = resolveDayTargetsForDate({
      date,
      plan,
      goal: 'fat_loss',
      bodyFatPct: 15,
      sex: 'male',
    })!;
    expect(res.kind).toBe('diet_break');
    expect(res.isRefeed).toBe(true);
    expect(res.label).toContain('диет-брейк');
  });

  it('для массы/поддержания календарь рефидов не применяется', () => {
    const plan = makeWeekPlan();
    // 2027-01-08 = offset 11; без дефицита kind = обычный день недели (отдых).
    const pick = pickPlanDayForDate(plan, '2027-01-08', { goal: 'mass', bodyFatPct: 15, sex: 'male' });
    expect(pick?.kind).toBe('rest');
    expect(pick?.isRefeed).toBe(false);
  });
});

describe('plan-day-targets: фолбэки цели', () => {
  it('плоская цель плана, когда нет дневной', () => {
    const res = resolveDayTargetsForDate({
      date: '2026-12-28',
      plan: null,
      flatTargets: { kcal: 2300, protein: 180, fats: 70, carbs: 220 },
    })!;
    expect(res.source).toBe('plan-flat');
    expect(res.kind).toBe('plan');
    expect(res.targets).toEqual({ kcal: 2300, protein: 180, fats: 70, carbs: 220 });
  });

  it('свои цели из профиля/настроек — после плана, но до профильного расчёта', () => {
    const res = resolveDayTargetsForDate({
      date: '2026-12-28',
      plan: null,
      flatTargets: null,
      customTargets: { kcal: 2400, protein: 170, fat: 80, carbs: 230 },
      profileTargets: { kcal: 2500, protein: 160, fats: 70, carbs: 300 },
    })!;
    expect(res.source).toBe('custom');
    expect(res.targets).toEqual({ kcal: 2400, protein: 170, fats: 80, carbs: 230 });
  });

  it('профильный расчёт — последний фолбэк', () => {
    const res = resolveDayTargetsForDate({
      date: '2026-12-28',
      plan: null,
      flatTargets: null,
      customTargets: null,
      profileTargets: { kcal: 2600, protein: 175, fats: 75, carbs: 320 },
    })!;
    expect(res.source).toBe('profile');
    expect(res.targets.kcal).toBe(2600);
  });

  it('если дата раньше плана — используется плоская цель плана, а не дневной день', () => {
    const plan = makeWeekPlan();
    const res = resolveDayTargetsForDate({
      date: '2026-12-27',
      plan,
      flatTargets: { kcal: 2000, protein: 150, fats: 60, carbs: 200 },
    })!;
    expect(res.source).toBe('plan-flat');
    expect(res.targets.kcal).toBe(2000);
  });

  it('нет ни одного источника → null', () => {
    expect(resolveDayTargetsForDate({ date: '2026-12-28' })).toBeNull();
    expect(resolveDayTargetsForDate({ date: 'bad' })).toBeNull();
  });

  it('подписи типов дня', () => {
    expect(planDayKindLabel('training')).toContain('тренировка');
    expect(planDayKindLabel('rest')).toContain('отдых');
    expect(planDayKindLabel('refeed')).toContain('рефид');
    expect(planDayKindLabel('diet_break')).toContain('диет-брейк');
  });
});
