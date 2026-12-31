/**
 * dashboard-today-model.test.ts — чистая модель экрана «Сегодня» (волна 18 / UI-W2a):
 *  - пустое хранилище → честные пустые состояния без выдуманных нулей;
 *  - чек-ин из he_daily_metrics (сон/вес/шаги/энергия/стресс);
 *  - тренировки: сессии сегодня, последняя до сегодня, живая сессия;
 *  - питание: канон nutrition_diary_v2, read-only фолбэки nutrition_diary и he_food_log;
 *  - вода he_water_log и цели (план → свои → профиль → фолбэк);
 *  - здоровье: симптомы, приверженность, взаимодействия, показания хаба;
 *  - чтение не пишет в localStorage (никакой миграции дневника).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { localIsoDate, shiftIsoDate } from '../../core/local-date';
import type { WorkoutSession } from '../../engines/workout-logger.engine';
import { saveActiveSession, saveSessions } from '../../engines/workout-logger.engine';
import { readDashboardToday, readHomeDayCounts } from '../dashboard-today-model';
import { derivePAL } from '../../core/energy-pal';
import { calcNutrition } from '../../engines/nutrition.engine';

function session(overrides: Partial<WorkoutSession>): WorkoutSession {
  return {
    sessionId: 's1',
    date: localIsoDate(),
    startTime: '18:00',
    endTime: '19:00',
    durationMin: 60,
    focus: 'Грудь',
    exercises: [],
    totalVolume: 0,
    totalSets: 0,
    totalReps: 0,
    avgIntensity: 0,
    prCount: 0,
    notes: '',
    mesocycleWeek: 1,
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('readDashboardToday — пустое хранилище', () => {
  it('честные пустые состояния без выдуманных нулей и без degraded', () => {
    const today = readDashboardToday('ru');
    expect(today.degraded).toEqual([]);
    expect(today.checkin).toEqual({
      hasData: false,
      savedToday: false,
      sleepHours: null,
      weightKg: null,
      steps: null,
      energy: null,
      stress: null,
      soreness: null,
    });
    expect(today.training).toEqual({
      sessionsToday: 0,
      active: false,
      activeSetsDone: null,
      activeSetsPlanned: null,
      activeFocus: null,
      lastSessionDate: null,
    });
    expect(today.nutrition).toMatchObject({
      hasIntake: false,
      kcal: null,
      proteinG: null,
      fatG: null,
      carbsG: null,
      mealsCount: 0,
      waterMl: 0,
    });
    // Вода: фолбэк-цель считается от 80 кг (max(1500, 80*35) = 2800), это не выдуманный 0.
    expect(today.nutrition.waterTargetMl).toBe(2800);
    expect(today.nutrition.kcalTarget).toBeNull();
    expect(today.nutrition.proteinTargetG).toBeNull();
    expect(today.health.activeSymptoms).toBe(0);
    expect(today.health.todayScore).toBeNull();
    expect(today.health.adherence7d).toBeNull();
    expect(today.health.drugHigh).toBe(0);
    expect(today.health.warnings).toEqual([]);
    expect(today.health.hub.labs.empty).toBe(true);
  });
});

describe('readDashboardToday — чек-ин', () => {
  it('читает сохранённый чек-ин дня (he_daily_metrics)', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        {
          date: today,
          sleepHours: 7.5,
          sleepQuality: 4,
          restingHR: 58,
          hrvMs: 0,
          weightKg: 81.24,
          waterLiters: 0,
          steps: 8400,
          subjectiveEnergy: 4,
          subjectiveSoreness: 0,
          subjectiveStress: 2,
          notes: '',
        },
      ]),
    );
    const r = readDashboardToday('ru');
    expect(r.checkin.savedToday).toBe(true);
    expect(r.checkin.hasData).toBe(true);
    expect(r.checkin.sleepHours).toBe(7.5);
    expect(r.checkin.weightKg).toBe(81.2);
    expect(r.checkin.steps).toBe(8400);
    expect(r.checkin.energy).toBe(4);
    expect(r.checkin.stress).toBe(2);
    expect(r.checkin.soreness).toBeNull();
  });

  it('запись за вчера не считается сегодняшним чек-ином', () => {
    const yesterday = shiftIsoDate(localIsoDate(), -1);
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([{ date: yesterday, sleepHours: 6, weightKg: 82, steps: 5000 }]),
    );
    const r = readDashboardToday('ru');
    expect(r.checkin.savedToday).toBe(false);
    expect(r.checkin.sleepHours).toBeNull();
  });

  it('частичный чек-ин (только вода) — сохранён, но отображаемых полей нет', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([{ date: today, sleepHours: 0, weightKg: 0, waterLiters: 1.5, steps: 0 }]),
    );
    const r = readDashboardToday('ru');
    expect(r.checkin.savedToday).toBe(true);
    expect(r.checkin.hasData).toBe(false);
    expect(r.checkin.sleepHours).toBeNull();
  });
});

describe('readDashboardToday — тренировка', () => {
  it('считает сессии сегодня и последнюю до сегодня', () => {
    const today = localIsoDate();
    const prev = shiftIsoDate(today, -2);
    saveSessions([
      session({ sessionId: 'a', date: prev, focus: 'Спина' }),
      session({ sessionId: 'b', date: today, focus: 'Грудь' }),
      session({ sessionId: 'c', date: today, focus: 'Ноги' }),
    ]);
    const r = readDashboardToday('ru');
    expect(r.training.sessionsToday).toBe(2);
    expect(r.training.lastSessionDate).toBeNull();
    expect(r.training.active).toBe(false);
  });

  it('без тренировок сегодня отдаёт дату последней сессии', () => {
    const prev = shiftIsoDate(localIsoDate(), -3);
    saveSessions([session({ sessionId: 'a', date: prev })]);
    const r = readDashboardToday('ru');
    expect(r.training.sessionsToday).toBe(0);
    expect(r.training.lastSessionDate).toBe(prev);
  });

  it('живая сессия: подходы выполнены/запланированы и фокус', () => {
    const active = session({
      sessionId: 'live',
      focus: 'Ноги',
      exercises: [
        {
          exerciseName: 'Присед',
          sets: [
            { setNumber: 1, weight: 100, reps: 5, rir: 2, rpe: 8, done: true },
            { setNumber: 2, weight: 100, reps: 5, rir: 2, rpe: 8, done: true },
          ],
          totalVolume: 1000,
        },
      ],
    } as unknown as Partial<WorkoutSession>);
    saveActiveSession(active, 5);
    const r = readDashboardToday('ru');
    expect(r.training.active).toBe(true);
    expect(r.training.activeSetsDone).toBe(2);
    expect(r.training.activeSetsPlanned).toBe(5);
    expect(r.training.activeFocus).toBe('Ноги');
  });
});

describe('readDashboardToday — питание и вода', () => {
  it('канон nutrition_diary_v2: суммы ккал/БЖУ и число позиций', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'nutrition_diary_v2',
      JSON.stringify({
        __version: 2,
        [today]: {
          meals: {
            breakfast: [
              { name: 'Овсянка', kcal: 320, p: 12, f: 6, c: 52, qty: 100 },
              { name: 'Яйцо', kcal: 78, p: 6.3, f: 5.5, c: 0.6, qty: 50 },
            ],
            lunch: [{ name: 'Курица', kcal: 450, p: 42, f: 12, c: 30, qty: 200 }],
          },
        },
      }),
    );
    const r = readDashboardToday('ru');
    expect(r.nutrition.hasIntake).toBe(true);
    expect(r.nutrition.kcal).toBe(848);
    expect(r.nutrition.proteinG).toBe(60);
    expect(r.nutrition.fatG).toBe(24);
    expect(r.nutrition.carbsG).toBe(83);
    expect(r.nutrition.mealsCount).toBe(3);
  });

  it('legacy he_food_log читается без миграции и без записи в хранилище', () => {
    const today = localIsoDate();
    const legacy = [{ id: 'f1', date: today, meal: 'lunch', name: 'Рис', kcal: 260, protein: 5, fat: 1, carbs: 55 }];
    localStorage.setItem('he_food_log', JSON.stringify(legacy));
    const r = readDashboardToday('ru');
    expect(r.nutrition.kcal).toBe(260);
    expect(r.nutrition.proteinG).toBe(5);
    expect(r.nutrition.carbsG).toBe(55);
    // Дашборд строго read-only: дневник v2 не создан, legacy не удалён.
    expect(localStorage.getItem('nutrition_diary_v2')).toBeNull();
    expect(localStorage.getItem('he_food_log')).toBe(JSON.stringify(legacy));
  });

  it('вода за сегодня из he_water_log (массив и legacy-объект)', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_water_log',
      JSON.stringify([
        { date: shiftIsoDate(today, -1), amountMl: 1500 },
        { date: today, amountMl: 750 },
      ]),
    );
    expect(readDashboardToday('ru').nutrition.waterMl).toBe(750);

    localStorage.setItem('he_water_log', JSON.stringify({ date: today, amountMl: 1200 }));
    expect(readDashboardToday('ru').nutrition.waterMl).toBe(1200);
  });

  it('цели: план важнее своих целей; вода из своих целей/профиля/фолбэка', () => {
    localStorage.setItem(
      'custom_targets_v1',
      JSON.stringify({ kcal: 2400, protein: 170, fat: 70, carbs: 280, water: 3100 }),
    );
    localStorage.setItem('he_plan_kbju_targets', JSON.stringify({ kcal: 2600, protein: 180, fats: 80, carbs: 300 }));
    const r = readDashboardToday('ru');
    expect(r.nutrition.kcalTarget).toBe(2600);
    expect(r.nutrition.proteinTargetG).toBe(180);
    expect(r.nutrition.waterTargetMl).toBe(3100);

    // Без плана — свои цели (включая воду 3100 мл) важнее профиля.
    localStorage.removeItem('he_plan_kbju_targets');
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ settings: { personal: { weight: 90 }, lifestyle: { dailyWaterLiters: 3.5 } } }),
    );
    const r2 = readDashboardToday('ru');
    expect(r2.nutrition.kcalTarget).toBe(2400);
    expect(r2.nutrition.proteinTargetG).toBe(170);
    expect(r2.nutrition.waterTargetMl).toBe(3100);

    // Без плана и своих целей — профильный расчёт (как в дневнике) и вода из профиля.
    localStorage.removeItem('custom_targets_v1');
    const r3 = readDashboardToday('ru');
    const expected = calcNutrition({
      weightKg: 90,
      heightCm: 175,
      age: 30,
      sex: 'male',
      pal: derivePAL(undefined, undefined),
      goal: 'maintenance',
    });
    expect(r3.nutrition.kcalTarget).toBe(Math.round(expected.kcal));
    expect(r3.nutrition.proteinTargetG).toBe(Math.round(expected.protein));
    expect(r3.nutrition.waterTargetMl).toBe(3500);
  });

  it('профильный расчёт цели: личные параметры и цель (cut) дают ту же цель, что дневник', () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: {
          personal: { weight: 80, height: 180, age: 30, sex: 'male', bodyFat: 18 },
          training: { daysPerWeek: 4, minutesPerSession: 60, primaryGoal: 'cut' },
          goals: { primaryGoal: 'cut' },
          lifestyle: { dailySteps: 9000 },
        },
      }),
    );
    const r = readDashboardToday('ru');
    const pal = Math.min(1.9, derivePAL(4, 60) + 0.04);
    const expected = calcNutrition({ weightKg: 80, heightCm: 180, age: 30, sex: 'male', pal, goal: 'cut' });
    expect(r.nutrition.kcalTarget).toBe(Math.round(expected.kcal));
    expect(r.nutrition.proteinTargetG).toBe(Math.round(expected.protein));
  });

  it('календарный рефид активного плана: цель дня по календарю (goal/bodyFatPct/sex)', () => {
    const today = localIsoDate();
    const refeedDay = shiftIsoDate(today, 14); // bf 20%, male → рефид каждые 14 дней (offset > 0 && offset % 14 === 0)
    localStorage.setItem(
      'he_nutrition_active_plan_v1',
      JSON.stringify({
        id: 7,
        date: today,
        dayPlan: { totals: { kcal: 2000, p: 150, f: 60, c: 200 } },
      }),
    );
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: {
          personal: { weight: 80, height: 180, age: 30, sex: 'male', bodyFatPct: 20 },
          goals: { primaryGoal: 'cutting' },
        },
      }),
    );
    const base = readDashboardToday('ru', today);
    expect(base.nutrition.kcalTarget).toBe(2000);
    const refeed = readDashboardToday('ru', refeedDay);
    // Рефид: белок удержан, жиры ×0.5, углеводы ×2.2 → 150*4 + 30*9 + 440*4 = 2630 ккал.
    expect(refeed.nutrition.kcalTarget).toBe(2630);
    expect(refeed.nutrition.proteinTargetG).toBe(150);
  });

  it('битый JSON не роняет модель и честно помечается в degraded (питание, вода)', () => {
    localStorage.setItem('nutrition_diary_v2', '{не json');
    localStorage.setItem('he_water_log', '[broken');
    const r = readDashboardToday('ru');
    expect(r.nutrition.hasIntake).toBe(false);
    expect(r.nutrition.waterMl).toBe(0);
    expect(r.degraded).toEqual(['nutrition', 'water']);
  });

  it('цели в паритете с дневником: активный план важнее плоских/своих целей', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_nutrition_active_plan_v1',
      JSON.stringify({
        id: 1,
        date: today,
        waterCalc: { total: 3.1 },
        dayPlan: { totals: { kcal: 2300, p: 170, f: 70, c: 280 } },
      }),
    );
    localStorage.setItem('he_plan_kbju_targets', JSON.stringify({ kcal: 2600, protein: 180, fats: 80, carbs: 300 }));
    localStorage.setItem('custom_targets_v1', JSON.stringify({ kcal: 2400, protein: 160, water: 2000 }));
    const r = readDashboardToday('ru');
    expect(r.nutrition.kcalTarget).toBe(2300);
    expect(r.nutrition.proteinTargetG).toBe(170);
    expect(r.nutrition.waterTargetMl).toBe(3100);
  });

  it('readHomeDayCounts: лёгкий селектор сессий и ккал (без целей/здоровья)', () => {
    const today = localIsoDate();
    saveSessions([session({ sessionId: 'x', date: today })]);
    localStorage.setItem(
      'nutrition_diary_v2',
      JSON.stringify({
        __version: 2,
        [today]: { meals: { lunch: [{ name: 'Рис', kcal: 260, p: 5, f: 1, c: 55, qty: 100 }] } },
      }),
    );
    localStorage.setItem('he_plan_kbju_targets', JSON.stringify({ kcal: 2600, protein: 180, fats: 80, carbs: 300 }));
    localStorage.setItem('he_drug_warnings', JSON.stringify({ date: today, count: 2, highCount: 1, warnings: ['A'] }));
    expect(readHomeDayCounts()).toEqual({ sessionsToday: 1, kcal: 260 });
    // Без дневника питания — честный 0, без чтения целей/здоровья.
    localStorage.removeItem('nutrition_diary_v2');
    expect(readHomeDayCounts()).toEqual({ sessionsToday: 1, kcal: 0 });
  });
});

describe('readDashboardToday — здоровье', () => {
  it('симптомы, приверженность и взаимодействия', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_symptom_diary',
      JSON.stringify([
        {
          date: today,
          entries: [
            { date: today, symptomId: 'ache1', severity: 6, trend: 'stable' },
            { date: today, symptomId: 'ache2', severity: 4, trend: 'improving' },
          ],
          overallScore: 5,
          symptomCount: 2,
        },
      ]),
    );
    localStorage.setItem(
      'he_symptom_assignments',
      JSON.stringify([{ id: 'as1', symptomId: 'ache1', status: 'active', drug: 'X' }]),
    );
    localStorage.setItem(
      'he_symptom_intake_log',
      JSON.stringify([{ id: 'l1', assignmentId: 'as1', date: today, taken: true }]),
    );
    localStorage.setItem(
      'he_drug_warnings',
      JSON.stringify({ date: today, count: 3, highCount: 2, warnings: ['A + B', 'C + D'] }),
    );
    const r = readDashboardToday('ru');
    expect(r.health.activeSymptoms).toBe(2);
    expect(r.health.stable).toBe(1);
    expect(r.health.improving).toBe(1);
    expect(r.health.todayScore).toBe(5);
    expect(r.health.prescriptions).toBe(1);
    expect(r.health.adherence7d).toBe(100);
    expect(r.health.drugCount).toBe(3);
    expect(r.health.drugHigh).toBe(2);
    expect(r.health.warnings).toEqual(['A + B', 'C + D']);
  });

  it('активное назначение без отметок приёма → adherence7d null (не выдуманные 100%)', () => {
    localStorage.setItem(
      'he_symptom_assignments',
      JSON.stringify([{ id: 'as1', symptomId: 'ache1', status: 'active', drug: 'X' }]),
    );
    const r = readDashboardToday('ru');
    expect(r.health.prescriptions).toBe(1);
    expect(r.health.adherence7d).toBeNull();
    // Одна отметка «принял» и одна «пропустил» → 50%.
    const today = localIsoDate();
    localStorage.setItem(
      'he_symptom_intake_log',
      JSON.stringify([
        { id: 'l1', assignmentId: 'as1', date: today, taken: true },
        { id: 'l2', assignmentId: 'as1', date: today, taken: false },
      ]),
    );
    expect(readDashboardToday('ru').health.adherence7d).toBe(50);
    // Без назначений — ни процента, ни назначений.
    localStorage.removeItem('he_symptom_assignments');
    const r3 = readDashboardToday('ru');
    expect(r3.health.prescriptions).toBe(0);
    expect(r3.health.adherence7d).toBeNull();
  });

  it('показания хаба «Здоровье» приходят из readHealthHubReadings (анализы/риски)', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_lab_diary',
      JSON.stringify([
        { date: today, markers: [{ inRange: true }, { inRange: false }], totalMarkers: 2, abnormalCount: 1 },
      ]),
    );
    localStorage.setItem('risk_history', JSON.stringify([{ date: today, overallRaw: 40, overallNet: 30 }]));
    const r = readDashboardToday('ru');
    expect(r.health.hub.labs.empty).toBe(false);
    expect(r.health.hub.labsBadge).toBe('1');
    expect(r.health.hub.risks.empty).toBe(false);
    expect(r.health.hub.risks.value).toContain('30%');
    // EN-локаль даёт EN-значения строк хаба.
    expect(readDashboardToday('en').health.hub.labs.value).toContain('marker');
  });

  it('битые ключи источников помечаются в degraded (чек-ин, тренировка, здоровье)', () => {
    localStorage.setItem('he_daily_metrics', '{bad');
    localStorage.setItem('he_workout_log_v2', '[bad');
    localStorage.setItem('he_lab_diary', '{bad');
    const r = readDashboardToday('ru');
    expect(r.degraded).toEqual(expect.arrayContaining(['checkin', 'training', 'health']));
    expect(r.checkin.hasData).toBe(false);
    expect(r.training.sessionsToday).toBe(0);
    expect(r.health.hub.labs.empty).toBe(true);
  });

  it('приверженность: окно 7 календарных дней (сегодня и 6 предыдущих)', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_symptom_assignments',
      JSON.stringify([{ id: 'as1', symptomId: 'ache1', status: 'active', drug: 'X' }]),
    );
    localStorage.setItem(
      'he_symptom_intake_log',
      JSON.stringify([
        { id: 'old', assignmentId: 'as1', date: shiftIsoDate(today, -7), taken: false },
        { id: 'cur', assignmentId: 'as1', date: today, taken: true },
      ]),
    );
    // Отметка 8-дневной давности вне окна: 1 принял из 1 актуальной → 100%, не 50%.
    const r = readDashboardToday('ru');
    expect(r.health.adherence7d).toBe(100);
  });

  it('целая запись чек-ина дня + битый дневник веса: checkin не помечается degraded', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        {
          date: today,
          sleepHours: 7,
          sleepQuality: 0,
          restingHR: 0,
          hrvMs: 0,
          weightKg: 80,
          waterLiters: 0,
          steps: 0,
          subjectiveEnergy: 0,
          subjectiveSoreness: 0,
          subjectiveStress: 0,
          notes: '',
        },
      ]),
    );
    localStorage.setItem('he_weight_log', '{broken');
    const r = readDashboardToday('ru');
    expect(r.checkin.savedToday).toBe(true);
    expect(r.degraded).not.toContain('checkin');
    // А без записи дня — дневник веса читается, поэтому сбой честно в degraded.
    localStorage.removeItem('he_daily_metrics');
    expect(readDashboardToday('ru').degraded).toContain('checkin');
  });
});
