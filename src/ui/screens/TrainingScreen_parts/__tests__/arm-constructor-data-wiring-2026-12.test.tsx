/**
 * arm-constructor-data-wiring-2026-12.test.tsx — wave 20: ранее отброшенные/только
 * показанные данные реально доезжают до входа ARM-плана (одиночная сборка + год):
 *  - мост хаба: raw-armPainMonitor + armAcwrDanger → inputSnapshot + неделя 1 делод;
 *  - sRPE-дневник из хранилища сохраняет velocityLossPct/боль, а не только date/srpe/dur;
 *  - свежие носимые (сон/HRV) перекрывают ручной профиль в recovery-входе, не затирая поля;
 *  - workMaxByExercise (exercise-id из профиля) попадает в inputSnapshot;
 *  - mevCalibration из факта подходов попадает в inputSnapshot;
 *  - годовые конфиги (превью + persisted) несут diary/diarySessions/bodyWeightKg/хаб/факт;
 *  - armProfile хаба: age/RT/Pinch только в пустые ручные поля.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import React from 'react';

const mocks = vi.hoisted(() => ({
  yearAsync: vi.fn(async (_blocks: any, _opts: any) => [] as any[]),
}));

vi.mock('../../../../engines/arm/arm-build-async', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    buildArmYearAsync: (...args: unknown[]) => mocks.yearAsync(...(args as [any, any])),
  };
});

import { ArmAutoConstructor } from '../ArmAutoConstructor';
import { applyToPlanner, clearPlannerApply } from '../planner-bridge';
import { buildArmPlan, effectiveArmWorkMax } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { ARM_MUSCLES } from '../../../../engines/arm/arm-types';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { loadAnnualTrainingPlan } from '../../../../engines/annual-training/annual-training-storage';

beforeEach(() => {
  localStorage.clear();
  clearPlannerApply();
  mocks.yearAsync.mockReset();
  mocks.yearAsync.mockImplementation(async () => []);
});

afterEach(() => {
  cleanup();
  clearPlannerApply();
});

function openSec(re: RegExp) {
  const head = screen.getAllByRole('button', { name: re }).find((b) => b.getAttribute('aria-expanded') != null);
  expect(head, `секция ${re}`).toBeTruthy();
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
}

async function buildPlan(weeks = 4) {
  fireEvent.click(screen.getByRole('button', { name: '1 Параметры' }));
  fireEvent.change(screen.getByLabelText('Недель'), { target: { value: String(weeks) } });
  fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
  fireEvent.click(screen.getByText('⚡ Собрать план'));
  await screen.findByText(/План собран/, {}, { timeout: 60000 });
}

function savedPlanFromStorage(): any {
  const raw = localStorage.getItem('he_arm_last_plan') || '{}';
  const stored = JSON.parse(raw);
  return stored.plan || stored;
}

function makePlan(): any {
  const workMax = Object.fromEntries(ARM_MUSCLES.map((m) => [m, 50]));
  return finalizeArmPlan(
    buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      workMax,
    } as any),
    { level: 'intermediate' },
  ) as any;
}

function seedSavedPlanAt(plan: any, week1Iso: string): any {
  const workMax = Object.fromEntries(ARM_MUSCLES.map((m) => [m, 50]));
  const saved = {
    ...plan,
    inputSnapshot: {
      ...plan.inputSnapshot,
      discipline: 'armwrestling',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      planStartWeek: week1Iso,
      workMax,
    },
  };
  localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));
  localStorage.setItem('he_arm_plan_built_at', week1Iso);
  return saved;
}

function pickRepeatedExerciseForMissed(plan: any): { name: string; weeks: number[] } {
  const byName = new Map<string, Map<number, number>>();
  for (const wk of plan?.weeks || []) {
    const weekNo = Number(wk?.week);
    for (const sess of wk?.sessions || []) {
      for (const ex of sess?.exercises || []) {
        const name = String(ex?.name || '');
        const planned = Number(ex?.sets) || 0;
        if (!name || planned <= 0) continue;
        if (!byName.has(name)) byName.set(name, new Map());
        const m = byName.get(name)!;
        m.set(weekNo, (m.get(weekNo) || 0) + planned);
      }
    }
  }
  const candidates = Array.from(byName.entries())
    .map(([name, byWeek]) => ({
      name,
      weeks: Array.from(byWeek.entries())
        .filter(([, sets]) => sets >= 2)
        .map(([week]) => week)
        .sort((a, b) => a - b),
    }))
    .filter((c) => c.weeks.includes(1) && c.weeks.length >= 2)
    .sort((a, b) => b.weeks.length - a.weeks.length);
  expect(candidates.length, 'упражнение с ≥2 сетами в неделе 1 и ещё одной неделе').toBeGreaterThan(0);
  return { name: candidates[0].name, weeks: [1, candidates[0].weeks.find((w) => w !== 1)!] };
}

describe('ARM constructor wave 20: мост хаба → вход плана', () => {
  it('armPainMonitor + armAcwrDanger сохраняются и дают неделю 1 делод/снимок', async () => {
    const painMonitor = {
      painBefore: 2,
      painDuring: 8,
      painNextMorning: 6,
      day: 'training',
      nightPain: false,
      sharp: false,
    };
    applyToPlanner({
      kind: 'weakpoints',
      label: 'wave 20 боль/ACWR',
      data: {
        groups: ['wrist_flexors'],
        armPainMonitor: painMonitor,
        armAcwrDanger: ['Pronators', ' supinators ', 'pronators'],
      } as any,
      source: 'intellectual',
    });
    render(<ArmAutoConstructor />);
    expect(document.body.textContent || '').toContain('перегруз по мышцам');
    expect(document.body.textContent || '').toContain('учтено в объёме');

    await buildPlan(4);
    const plan = savedPlanFromStorage();
    const snap = plan.inputSnapshot;
    expect(snap.painMonitor).toEqual(painMonitor);
    expect(snap.acwrDangerMuscles).toEqual(['pronators', 'supinators']);
    // stop/deload из болевого монитора → первая неделя разгрузочная (weeks>=3).
    expect(snap.adaptiveTaper).toBe(true);
    expect(plan.weeks[0].deload).toBe(true);
  }, 60000);
});

describe('ARM constructor wave 20: дневник/носимые/веса/MEV в inputSnapshot', () => {
  it('sRPE-сессия хранилища сохраняет velocityLossPct и боль', async () => {
    localStorage.setItem(
      'he_srpe_sessions',
      JSON.stringify([
        {
          date: localIsoDate(),
          sRPE: 7,
          durationMin: 60,
          velocityLossPct: 25,
          elbowPain: 2,
          wristPain: 3,
        },
      ]),
    );
    render(<ArmAutoConstructor />);
    await buildPlan(4);
    const plan = savedPlanFromStorage();
    const diary = plan.inputSnapshot.diary;
    expect(Array.isArray(diary)).toBe(true);
    expect(diary[0].velocityLossPct).toBe(25);
    expect(diary[0].elbowPain).toBe(2);
    expect(diary[0].wristPain).toBe(3);
    // VBT-правило autoregArmFromDiary реально срабатывает от записи хранилища (25% → ×0.85).
    expect((plan.rationale || []).join(' ')).toContain('Дневник: Объём ×0.85');
  }, 60000);

  it('свежие носимые перекрывают ручной сон/HRV в recovery-входе (стресс остаётся ручным)', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        id: 'test-user',
        settings: { lifestyle: { sleepHours: 8, morningHRV: 70, stressLevel: 3 } },
      }),
    );
    localStorage.setItem('he_arm_consent_v1', '1');
    localStorage.setItem(
      'he_wearable_daily',
      JSON.stringify({ morningHRV: 50, sleepHours: 4, date: localIsoDate(), source: 'garmin_import' }),
    );
    render(<ArmAutoConstructor />);
    await buildPlan(4);
    const snap = savedPlanFromStorage().inputSnapshot;
    expect(snap.hrvMs).toBe(50);
    expect(snap.sleepHours).toBe(4);
    expect(snap.stressLevel).toBe(3);
  }, 60000);

  it('носимые без поля не затирают ручное значение (только HRV → сон остаётся ручным)', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        id: 'test-user',
        settings: { lifestyle: { sleepHours: 8, morningHRV: 70, stressLevel: 3 } },
      }),
    );
    localStorage.setItem('he_arm_consent_v1', '1');
    localStorage.setItem(
      'he_wearable_daily',
      JSON.stringify({ morningHRV: 50, date: localIsoDate(), source: 'garmin_import' }),
    );
    render(<ArmAutoConstructor />);
    await buildPlan(4);
    const snap = savedPlanFromStorage().inputSnapshot;
    expect(snap.hrvMs).toBe(50);
    expect(snap.sleepHours).toBe(8);
  }, 60000);

  it('workMaxByExercise из профиля (exercise-id) доезжает до inputSnapshot отдельно от workMax', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        id: 'test-user',
        settings: {
          training: {
            workMax: { wrist_flexors: 80 },
            workMaxByExercise: { wrist_curl_db: 38 },
          },
        },
      }),
    );
    render(<ArmAutoConstructor />);
    await buildPlan(4);
    const snap = savedPlanFromStorage().inputSnapshot;
    expect(snap.workMaxByExercise).toEqual({ wrist_curl_db: 38 });
    expect(snap.workMax.wrist_flexors).toBe(80);
    expect(snap.workMax.wrist_curl_db).toBeUndefined();
  }, 60000);

  it('restore снапшота сохраняет profile-only workMaxByExercise (exercise-id не стирается чисткой)', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        id: 'test-user',
        settings: {
          training: {
            workMax: { wrist_flexors: 80 },
            workMaxByExercise: { wrist_curl_db: 38 },
          },
        },
      }),
    );
    const base = makePlan();
    const saved = {
      ...base,
      inputSnapshot: {
        ...base.inputSnapshot,
        discipline: 'armwrestling',
        level: 'intermediate',
        goal: 'strength',
        technique: 'balanced',
        weeks: 4,
        planStartWeek: localIsoDate(),
        ageYears: 30,
        workMax: { wrist_flexors: 80 },
        workMaxByExercise: { wrist_curl_db: 38 },
      },
    };
    localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));
    localStorage.setItem('he_arm_plan_built_at', localIsoDate());

    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    // exercise-id из workMaxByExercise не входит в 6 полей «Рабочие максимумы».
    expect(document.body.textContent || '').toContain('1/6 задано');
    await buildPlan(4);
    const snap = savedPlanFromStorage().inputSnapshot;
    expect(snap.workMaxByExercise).toEqual({ wrist_curl_db: 38 });
    expect(snap.workMax.wrist_curl_db).toBeUndefined();
  }, 90000);

  it('одна sRPE-сессия (тонкая база ACWR) не даёт acwrRatio в план и не фабрикует red', async () => {
    localStorage.setItem('he_srpe_sessions', JSON.stringify([{ date: localIsoDate(), sRPE: 6, durationMin: 90 }]));
    render(<ArmAutoConstructor />);
    await buildPlan(4);
    const plan = savedPlanFromStorage();
    const snap = plan.inputSnapshot;
    expect(snap.acwrRatio).toBeUndefined();
    expect(snap.readinessStatus).not.toBe('red');
    const rationale = (plan.rationale || []).join('\n');
    expect(rationale).toContain('Адаптивный тейпер');
    expect(rationale).not.toContain('режим «удержание»');
  }, 60000);

  it('≥8 валидных sRPE-сессий в один день (lowBase) тоже не дают acwrRatio/red', async () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_srpe_sessions',
      JSON.stringify(Array.from({ length: 8 }, () => ({ date: today, sRPE: 6, durationMin: 60 }))),
    );
    render(<ArmAutoConstructor />);
    await buildPlan(4);
    const plan = savedPlanFromStorage();
    expect(plan.inputSnapshot.acwrRatio).toBeUndefined();
    expect(plan.inputSnapshot.readinessStatus).not.toBe('red');
  }, 60000);

  it('preview адаптивного тейпера: non-classic пресет цикла — множители 1/1 и пометка «не применены»', () => {
    const base = makePlan();
    const saved = {
      ...base,
      inputSnapshot: {
        ...base.inputSnapshot,
        discipline: 'armwrestling',
        level: 'intermediate',
        goal: 'strength',
        technique: 'balanced',
        weeks: 4,
        planStartWeek: localIsoDate(),
        cycleId: 'tableready_12',
        cycleConsent: true,
      },
    };
    localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));
    localStorage.setItem('he_arm_plan_built_at', localIsoDate());
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    const line = document.querySelector('[data-arm="adaptive-taper-line"]');
    expect(line, 'строка превью тейпера').toBeTruthy();
    expect(line!.textContent || '').toContain('объём ×1');
    expect(line!.textContent || '').toContain('интенсивность ×1');
    expect(document.querySelector('[data-arm="adaptive-taper"]')?.textContent || '').toContain('не применены');
  });

  it('ручная добивка худшей точки при returnToLoad применяет caps и для bench-only снимка', async () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ id: 'test-user', settings: {} }));
    const base = makePlan();
    localStorage.setItem(
      'he_arm_last_plan',
      JSON.stringify({
        ...base,
        inputSnapshot: {
          ...base.inputSnapshot,
          discipline: 'armwrestling',
          level: 'intermediate',
          goal: 'strength',
          technique: 'balanced',
          weeks: 4,
          planStartWeek: localIsoDate(),
          workMax: {},
          bench: { wristCurlLb: 100, pronHoldSec: 15, sideKg: 40, rtKg: 80, pinchKg: 40 },
          returnToLoadDays: 10,
          returnToLoadPain: 0,
        },
      }),
    );
    localStorage.setItem('he_arm_plan_built_at', localIsoDate());
    render(<ArmAutoConstructor />);
    await buildPlan(4);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    const btn = document.querySelector('[data-arm="plan-audit-worst"]') as HTMLButtonElement | null;
    expect(btn, 'кнопка «Добить худшую точку»').toBeTruthy();
    fireEvent.click(btn!);
    await waitFor(() => expect(document.body.textContent || '').includes('Добито'), { timeout: 30000 });
    const plan = savedPlanFromStorage();
    const rt = plan.inputSnapshot.returnToLoad;
    expect(rt, 'returnToLoad в снимке').toBeTruthy();
    expect(plan.returnToLoadApplied?.applied).toBe(true);
    const eff = effectiveArmWorkMax({ bench: plan.inputSnapshot.bench });
    const pct = Number(rt.maxLoadPct) / 100;
    let checked = 0;
    for (const wk of plan.weeks || []) {
      for (const sess of wk.sessions || []) {
        for (const ex of sess.exercises || []) {
          if (ex.loadMode === 'bodyweight' || ex.loadMode === 'band') continue;
          const baseMax = Number(eff[ex.muscle]) || 0;
          if (!(baseMax > 0)) continue;
          const cap = Math.floor(baseMax * pct * 2 + 1e-9) / 2;
          for (const ws of ex.workSets || []) {
            expect(Number(ws.weight)).toBeLessThanOrEqual(cap + 1e-6);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  }, 90000);

  it('mevCalibration из факта подходов (set-feedback) передаётся в inputSnapshot', async () => {
    const plan = makePlan();
    const week1Iso = shiftIsoDate(localIsoDate(), -28);
    const saved = seedSavedPlanAt(plan, week1Iso);
    const target = pickRepeatedExerciseForMissed(saved);
    const sessions = target.weeks.map((weekNo) => ({
      date: shiftIsoDate(week1Iso, (weekNo - 1) * 7 + 1),
      exercises: [{ exerciseName: target.name, sets: [{ weightKg: 30, reps: 10, rir: 2 }] }],
    }));
    localStorage.setItem('he_workout_log_v2', JSON.stringify(sessions));

    render(<ArmAutoConstructor />);
    await buildPlan(4);
    const snap = savedPlanFromStorage().inputSnapshot;
    expect(snap.mevCalibration).toBeTruthy();
    expect(Array.isArray(snap.mevCalibration.perMuscle)).toBe(true);
    expect(snap.mevCalibration.perMuscle.length).toBeGreaterThan(0);
    expect(snap.mevCalibration.perMuscle.some((r: any) => Number(r.rows) >= 2)).toBe(true);
  }, 90000);
});

describe('ARM constructor wave 20: годовые конфиги несут живые поля', () => {
  it('превью и persisted cfg получают diary/diarySessions/bodyWeightKg/хаб/веса/носимые', async () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        id: 'test-user',
        settings: {
          personal: { weight: 82 },
          training: {
            workMax: { wrist_flexors: 80 },
            workMaxByExercise: { wrist_curl_db: 38 },
          },
          lifestyle: { sleepHours: 8, morningHRV: 70, stressLevel: 3 },
        },
      }),
    );
    localStorage.setItem('he_arm_consent_v1', '1');
    localStorage.setItem(
      'he_wearable_daily',
      JSON.stringify({ morningHRV: 50, sleepHours: 4, date: today, source: 'garmin_import' }),
    );
    localStorage.setItem(
      'he_srpe_sessions',
      JSON.stringify([{ date: today, sRPE: 7, durationMin: 60, velocityLossPct: 25 }]),
    );
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([
        { date: today, exercises: [{ exerciseName: 'Wrist curl', sets: [{ weightKg: 30, reps: 10, rir: 2 }] }] },
      ]),
    );
    const painMonitor = { painDuring: 3, painNextMorning: 2, day: 'training' };
    applyToPlanner({
      kind: 'weakpoints',
      label: 'wave 20 год',
      data: {
        groups: ['wrist_flexors'],
        armPainMonitor: painMonitor,
        armAcwrDanger: ['Supinators'],
      } as any,
      source: 'intellectual',
    });

    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '🗓 Год' }));
    fireEvent.click(screen.getByText('🗓 Собрать год'));
    await screen.findByText('🗓 Год собран', { exact: false }, { timeout: 60000 });

    expect(mocks.yearAsync).toHaveBeenCalled();
    const configs = mocks.yearAsync.mock.calls[0][0] as any[];
    expect(configs.length).toBeGreaterThan(0);
    const cfg = configs[0].cfg;
    expect(Array.isArray(cfg.diary)).toBe(true);
    expect(cfg.diary[0].velocityLossPct).toBe(25);
    expect(Array.isArray(cfg.diarySessions)).toBe(true);
    expect(cfg.diarySessions.length).toBeGreaterThan(0);
    expect(cfg.bodyWeightKg).toBe(82);
    expect(cfg.hrvMs).toBe(50);
    expect(cfg.sleepHours).toBe(4);
    expect(cfg.workMaxByExercise).toEqual({ wrist_curl_db: 38 });
    expect(cfg.painMonitor).toEqual(painMonitor);
    expect(cfg.acwrDangerMuscles).toEqual(['supinators']);
    expect(cfg.mevCalibration).toBeTruthy();
    expect(cfg.adaptiveTaper).toBe(true);
    // Волна 21: UI default/reset calPriority = 'A' (как builder).
    expect(cfg.calPriority).toBe('A');
    expect(cfg.calSeries).toBe('local');

    // Persisted-конфиг общего годового плана несёт те же живые поля.
    const stored = loadAnnualTrainingPlan();
    expect(stored).toBeTruthy();
    const armBlock = stored!.blocks.find((b: any) => b.ref?.kind === 'ARM');
    expect(armBlock, 'ARM-блок общего годового плана').toBeTruthy();
    const storedCfg: any = (armBlock as any).config;
    expect(Array.isArray(storedCfg.diarySessions)).toBe(true);
    expect(storedCfg.diarySessions.length).toBeGreaterThan(0);
    expect(storedCfg.bodyWeightKg).toBe(82);
    expect(storedCfg.painMonitor).toEqual(painMonitor);
    expect(storedCfg.acwrDangerMuscles).toEqual(['supinators']);
    expect(storedCfg.adaptiveTaper).toBe(true);
    expect(storedCfg.calPriority).toBe('A');
    expect(storedCfg.calSeries).toBe('local');
  }, 90000);

  it('годовой конфиг берёт возраст из ручного proAge (приоритет над профилем)', async () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ id: 'test-user', settings: { personal: { age: 52 } } }));
    const base = makePlan();
    localStorage.setItem(
      'he_arm_last_plan',
      JSON.stringify({
        ...base,
        inputSnapshot: {
          ...base.inputSnapshot,
          discipline: 'armwrestling',
          level: 'intermediate',
          goal: 'strength',
          technique: 'balanced',
          weeks: 4,
          planStartWeek: localIsoDate(),
          ageYears: 47,
        },
      }),
    );
    localStorage.setItem('he_arm_plan_built_at', localIsoDate());

    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '🗓 Год' }));
    fireEvent.click(screen.getByText('🗓 Собрать год'));
    await screen.findByText('🗓 Год собран', { exact: false }, { timeout: 60000 });

    expect(mocks.yearAsync).toHaveBeenCalled();
    const configs = mocks.yearAsync.mock.calls[0][0] as any[];
    expect(configs.length).toBeGreaterThan(0);
    expect(configs[0].cfg.ageYears).toBe(47);
    const stored = loadAnnualTrainingPlan();
    const armBlock = stored?.blocks.find((b: any) => b.ref?.kind === 'ARM');
    expect((armBlock as any)?.config?.ageYears).toBe(47);
  }, 90000);
});

describe('ARM constructor wave 20: armProfile хаба (армлифтинг)', () => {
  it('age/RT/Pinch заполняют пустые поля и не затирают ручной ввод', () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ id: 'test-user', settings: {} }));
    applyToPlanner({
      kind: 'weakpoints',
      label: 'армлифтинг профиль',
      data: {
        groups: [],
        armDiscipline: 'armlifting',
        armProfile: { age: 41, pinchKg: 40, rtKg: 80 },
      } as any,
      source: 'intellectual',
    });
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    openSec(/PRO: старт WAF/);
    expect((screen.getByLabelText('Возраст') as HTMLInputElement).value).toBe('41');
    expect((screen.getByLabelText('Щипок, кг') as HTMLInputElement).value).toBe('40');
    expect((screen.getByLabelText('RT бенч, кг') as HTMLInputElement).value).toBe('80');
  });

  it('hubKg из armProfile хаба заполняет пустое поле Hub и доезжает до bench в inputSnapshot', async () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ id: 'test-user', settings: {} }));
    applyToPlanner({
      kind: 'weakpoints',
      label: 'армлифтинг профиль hub',
      data: {
        groups: [],
        armDiscipline: 'armlifting',
        armProfile: { age: 30, hubKg: 22 },
      } as any,
      source: 'intellectual',
    });
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    openSec(/PRO: старт WAF/);
    expect((screen.getByLabelText('Hub, кг') as HTMLInputElement).value).toBe('22');
    await buildPlan(4);
    const snap = savedPlanFromStorage().inputSnapshot;
    expect(snap.bench.hubKg).toBe(22);
  }, 60000);

  it('ручные возраст/RT/Pinch важнее armProfile из хаба', () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ id: 'test-user', settings: {} }));
    const base = makePlan();
    localStorage.setItem(
      'he_arm_last_plan',
      JSON.stringify({
        ...base,
        inputSnapshot: {
          ...base.inputSnapshot,
          ageYears: 35,
          bench: { rtKg: 55, pinchKg: 25 },
        },
      }),
    );
    applyToPlanner({
      kind: 'weakpoints',
      label: 'армлифтинг профиль',
      data: {
        groups: [],
        armDiscipline: 'armlifting',
        armProfile: { age: 41, pinchKg: 40, rtKg: 80 },
      } as any,
      source: 'intellectual',
    });
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    openSec(/PRO: старт WAF/);
    expect((screen.getByLabelText('Возраст') as HTMLInputElement).value).toBe('35');
    expect((screen.getByLabelText('Щипок, кг') as HTMLInputElement).value).toBe('25');
    expect((screen.getByLabelText('RT бенч, кг') as HTMLInputElement).value).toBe('55');
  });
});
