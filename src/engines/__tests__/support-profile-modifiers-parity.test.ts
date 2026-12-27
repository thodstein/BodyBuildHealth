/**
 * support-profile-modifiers-parity.test.ts — регрессии ревью P2:
 *
 * 1) Канонические модификаторы профиля (settings.nutrition/lifestyle/training,
 *    settings.health.genetics) должны доходить до калькулятора/плана поддержки,
 *    а не только до live-ветки «Риски»/«Анализы» (`courseProfileModifiers`,
 *    `profileGeneticsToTz`). `hydrateState` больше не копирует легаси-поля
 *    питания и сырые генотипы (`MTHFR:'TT'`, `COMT:'Met/Met'`); `buildTzInput`
 *    читает канонические поля с легаси-фолбэком и не штрафует +5% за омега-3,
 *    когда флага `omega3:false` нет вообще.
 * 2) `hydrateState` не должен считать автосейв `he_autocalc_state.labs` с пустыми
 *    панелями «настоящими анализами» и глушить сводку профиля
 *    (`settings.labs.summary`). Сохранённые значения главнее, но пустые
 *    маркеры дополняются сводкой в канонических единицах.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { hydrateState } from '../support-plan/engine';
import { buildTzInput } from '../support-plan/engine-helpers';
import { currentLabSlice } from '../support-plan/lab-slice';
import { labSliceToValues, labValuesForEngine } from '../support-plan/mapper-ctx';
import { TT_NMOL_TO_NG_DL } from '../../core/constants';
import { DEFAULT_STATE } from '../../ui/screens/Calculator/Calc.types';
import type { CalculatorState } from '../support-plan/types';

const COURSE_AAS = [{ id: 'test_enan', doseMgWeek: 500, weeks: 12 }];

/** Легаси-форма питания, которую автосейв калькулятора пишет по умолчанию. */
const LEGACY_DEFAULT_NUTRITION = {
  calories: 2500,
  proteinG: 160,
  fatG: 80,
  carbsG: 300,
  waterL: 2,
  saltIntake: 'normal',
  omega3: false,
  fiberG: 25,
  proteinGPerKg: 1.8,
  sodiumMg: 3500,
  potassiumMg: 4500,
};

function seedProfile(settings: Record<string, any>) {
  localStorage.setItem('he_profile_v2', JSON.stringify({ settings }));
}

function seedSavedState(state: Record<string, any>) {
  localStorage.setItem('he_autocalc_state', JSON.stringify(state));
}

function hydratedCalculatorState(): CalculatorState {
  return { ...DEFAULT_STATE, ...hydrateState() } as CalculatorState;
}

beforeEach(() => localStorage.clear());

describe('P2: профиль — канонические питание и генетика доходят до buildTzInput', () => {
  it('proteinPerKg/omega3G/sodiumG/waterL и генотипы MTHFR/COMT/AGTR1/NOS3/ESR1 → канон TZ', () => {
    seedProfile({
      personal: { weight: 85, age: 30, sex: 'male' },
      nutrition: { proteinPerKg: 2.4, fiberG: 30, omega3G: 2, sodiumG: 5, potassiumG: 3.5 },
      lifestyle: { dailyWaterLiters: 3 },
      training: { daysPerWeek: 5, minutesPerSession: 50 },
      health: { genetics: { MTHFR: 'TT', COMT: 'Met/Met', AGTR1: 'CC', NOS3: 'TT', ESR1: 'PvuII+' } },
      pharma: { phase: 'course', currentSubstances: COURSE_AAS },
    });
    const h = hydrateState();
    expect(h.genetics).toMatchObject({
      mthfr: 'c677t',
      comt: 'slow',
      agtr1: 'high',
      nos3: 'low',
      esr1: 'high',
    });
    const input = buildTzInput(hydratedCalculatorState(), [])!;
    expect(input).toBeTruthy();
    expect(input.nutrition).toMatchObject({
      proteinPerKg: 2.4,
      fiberG: 30,
      omega3G: 2,
      sodiumG: 5,
      potassiumG: 3.5,
      waterL: 3,
      calories: 2500,
    });
    expect(input.genetics).toMatchObject({
      mthfr: 'c677t',
      comt: 'slow',
      agtr1: 'high',
      nos3: 'low',
      esr1: 'high',
    });
    expect(input.training).toMatchObject({ hasHIIT: true, weeklyMinutes: 250 });
  });

  it('дефолтный профиль не даёт omega3G 0.5 (+5% штраф) даже при легаси-автосейве с omega3:false', () => {
    seedProfile({
      personal: { weight: 80, age: 30, sex: 'male' },
      nutrition: { proteinPerKg: 1.8, fiberG: 25, omega3G: 1.5, sodiumG: 3.5, potassiumG: 3.0 },
      lifestyle: { dailyWaterLiters: 2 },
      pharma: { phase: 'course', currentSubstances: COURSE_AAS },
    });
    // Автосейв калькулятора: легаси-дефолты с omega3:false не должны перебивать канон профиля.
    seedSavedState({ nutrition: LEGACY_DEFAULT_NUTRITION });
    const input = buildTzInput(hydratedCalculatorState(), [])!;
    expect(input.nutrition?.omega3G).toBe(1.5);
    expect(input.nutrition?.proteinPerKg).toBe(1.8);
    expect(input.nutrition?.sodiumG).toBe(3.5);
    expect(input.nutrition?.potassiumG).toBe(3.0);
    expect(input.nutrition?.waterL).toBe(2);
  });

  it('профиль без секции nutrition: дефолт канона 1.5, а не 0.5', () => {
    seedProfile({
      personal: { weight: 80, age: 30, sex: 'male' },
      pharma: { phase: 'course', currentSubstances: COURSE_AAS },
    });
    seedSavedState({ nutrition: LEGACY_DEFAULT_NUTRITION });
    const input = buildTzInput(hydratedCalculatorState(), [])!;
    expect(input.nutrition?.omega3G).toBe(1.5);
    expect(input.nutrition?.sodiumG).toBe(3.5);
    expect(input.nutrition?.potassiumG).toBe(3.0);
  });

  it('легаси-сохранение питания без профиля по-прежнему читается buildTzInput', () => {
    localStorage.setItem(
      'he_course_data',
      JSON.stringify({
        phase: 'course',
        substances: [{ id: 'test_enan', isAAS: true, dose: 500, durationWeeks: 12 }],
      }),
    );
    seedSavedState({
      nutrition: {
        calories: 2800,
        proteinG: 180,
        proteinGPerKg: 2.2,
        omega3: true,
        fiberG: 28,
        sodiumMg: 4000,
        potassiumMg: 3500,
        waterL: 2.5,
      },
    });
    const input = buildTzInput(hydratedCalculatorState(), [])!;
    expect(input.nutrition).toMatchObject({
      proteinPerKg: 2.2,
      fiberG: 28,
      omega3G: 1.5,
      sodiumG: 4,
      potassiumG: 3.5,
      waterL: 2.5,
      calories: 2800,
    });
  });

  it('явная легаси-омега без приёма (omega3:false) сохраняет прежний флаг 0.5', () => {
    const state = {
      ...DEFAULT_STATE,
      pharma: { ...DEFAULT_STATE.pharma, phase: 'course', aas: COURSE_AAS },
      nutrition: { ...DEFAULT_STATE.nutrition, omega3: false },
    } as CalculatorState;
    expect(buildTzInput(state, [])!.nutrition?.omega3G).toBe(0.5);
  });

  it('сохранённые явные канонические правки калькулятора не перетираются профилем', () => {
    seedProfile({
      personal: { weight: 80, age: 30, sex: 'male' },
      nutrition: { proteinPerKg: 2.4, fiberG: 30, omega3G: 2, sodiumG: 5, potassiumG: 3.5 },
      lifestyle: { dailyWaterLiters: 3 },
      pharma: { phase: 'course', currentSubstances: COURSE_AAS },
    });
    seedSavedState({
      nutrition: {
        proteinPerKg: 2.6,
        fiberG: 28,
        omega3G: 1.8,
        sodiumG: 4.2,
        potassiumG: 3.2,
        waterL: 2.5,
        calories: 2700,
      },
    });
    const input = buildTzInput(hydratedCalculatorState(), [])!;
    expect(input.nutrition).toMatchObject({
      proteinPerKg: 2.6,
      fiberG: 28,
      omega3G: 1.8,
      sodiumG: 4.2,
      potassiumG: 3.2,
      waterL: 2.5,
      calories: 2700,
    });
  });
});

describe('P2: hydrateState — пустой сохранённый labs не глушит сводку профиля', () => {
  it('all-null labs из автосейва + summary TT 600 ng/dL → канон 20.8 нмоль/л', () => {
    seedSavedState({ labs: { preCourse: null, midCourse: null, postPCT: null, fullPanel: null } });
    seedProfile({
      personal: { weight: 80, age: 30, sex: 'male' },
      labs: { summary: { TT: { value: 600, date: '2026-12-01', unit: 'ng/dL' } } },
    });
    const h = hydrateState();
    const slice = currentLabSlice(h.labs);
    const raw = labSliceToValues(slice, 'male');
    const values = labValuesForEngine(slice, 'male', 30);
    expect(raw['TT']).toBeCloseTo(600 / TT_NMOL_TO_NG_DL, 1);
    expect(values['TESTOSTERONE']).toBeCloseTo(600 / TT_NMOL_TO_NG_DL, 1);
    expect((h.labs?.fullPanel as any)?.units?.panelBiochem?.TT).toBe('nmol/L');
  });

  it('пустые панели (не null) сохранённого labs тоже считаются placeholder', () => {
    seedSavedState({
      labs: {
        preCourse: null,
        midCourse: null,
        postPCT: null,
        fullPanel: { date: '', panelBiochem: {}, panelSex: {}, panelHematology: {} },
      },
    });
    seedProfile({
      personal: { weight: 80, age: 30, sex: 'male' },
      labs: { summary: { TT: { value: 600, date: '2026-12-01', unit: 'ng/dL' } } },
    });
    const values = labValuesForEngine(currentLabSlice(hydrateState().labs), 'male', 30);
    expect(values['TESTOSTERONE']).toBeCloseTo(600 / TT_NMOL_TO_NG_DL, 1);
  });

  it('сохранённые реальные значения главнее; пустые маркеры дополняются сводкой профиля', () => {
    seedSavedState({
      labs: {
        preCourse: null,
        midCourse: null,
        postPCT: null,
        fullPanel: {
          date: '2026-12-01',
          panelBiochem: { ALT: '55' },
          panelSex: { 'Total T': '15' },
          units: { panelBiochem: { ALT: 'U/L' }, panelSex: { 'Total T': 'nmol/L' } },
        },
      },
    });
    seedProfile({
      personal: { weight: 80, age: 30, sex: 'male' },
      labs: {
        summary: {
          TT: { value: 600, date: '2026-12-15', unit: 'ng/dL' },
          ALT: { value: 100, date: '2026-12-15', unit: 'U/L' },
          CRP: { value: 4.5, date: '2026-12-15', unit: 'mg/L' },
        },
      },
    });
    const h = hydrateState();
    const slice = currentLabSlice(h.labs);
    const values = labValuesForEngine(slice, 'male', 30);
    // Сохранённые правки калькулятора не перетёрты даже более свежей сводкой профиля.
    expect(values['TESTOSTERONE']).toBeCloseTo(15, 2);
    expect(values['ALT']).toBeCloseTo(55, 2);
    // Отсутствующий в сохранённом бланке маркер добавлен из сводки профиля.
    expect(values['CRP']).toBeCloseTo(4.5, 2);
    const fp = h.labs?.fullPanel as any;
    expect(fp?.panelBiochem?.TT).toBeUndefined();
    expect(fp?.panelBiochem?.CRP).toBe('4.5');
  });
});
