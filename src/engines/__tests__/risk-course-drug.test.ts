/**
 * risk-course-drug.test.ts — единый мост «курс → drugs[]» и поддержка/модификаторы
 * для TZ-модели: все препараты курса (не только первый) попадают в расчёт,
 * нулевые дозы пропускаются, разбитые/дублирующиеся строки одного вещества
 * склеиваются в одну запись, алиасы резолвятся в канон DRUG_DB. LabsScreen и
 * RiskSpecMethod используют один и тот же резолвер (guard по исходнику LabsScreen).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  classifyCourseDrug,
  courseEntryTzDose,
  courseProfileModifiers,
  courseToTzDrugs,
  readSupportIds,
  tzDrugListSignature,
} from '../risk-course-drug';
import { buildTzInputCore } from '../support-plan/engine-helpers';
import { calculateTzSpecRisk } from '../risk-engine-tz-spec';
import { courseSignature } from '../tz-snapshot';
import type { CourseEntry } from '../../core/types';

const course = (substanceId: string, doseValue: unknown, startWeek = 1, endWeek = 12): CourseEntry =>
  ({
    id: substanceId,
    substanceId,
    doseValue,
    doseUnit: 'mg',
    frequency: '2x/wk',
    startWeek,
    endWeek,
  }) as unknown as CourseEntry;

const row = (substanceId: string, extra: Partial<CourseEntry>): CourseEntry =>
  ({
    id: substanceId,
    substanceId,
    startWeek: 1,
    endWeek: 12,
    ...extra,
  }) as unknown as CourseEntry;

describe('risk-course-drug: классификация и полный список препаратов', () => {
  it('classifyCourseDrug: канон/класс/форма из DRUG_DB', () => {
    expect(classifyCourseDrug('test_enan')).toEqual({
      drugClass: 'aas',
      form: 'inject',
      canon: 'test_enan',
    });
    expect(classifyCourseDrug('mk677')).toEqual({ drugClass: 'gh', form: 'oral', canon: 'mk677' });
    expect(classifyCourseDrug('trena')).toEqual({ drugClass: 'aas', form: 'oral', canon: 'trena' });
    expect(classifyCourseDrug('unknown_xyz').canon).toBe('unknown_xyz');
  });

  it('courseToTzDrugs: все валидные препараты, нулевые/битые дозы пропущены', () => {
    const drugs = courseToTzDrugs([
      course('test_enan', 500, 1, 12),
      course('deca', 300, 4, 12),
      course('oxan', 0),
      course('winny', -10),
      course('dbol', NaN),
      course('unknown_xyz', 25),
    ]);
    expect(drugs.map((d) => d.drugName)).toEqual(['test_enan', 'deca', 'unknown_xyz']);
    // `course()` задаёт mg + 2x/wk: 300 мг × 2 = 600 мг/нед (канон TZ для AAS).
    expect(drugs[1]).toMatchObject({
      drugClass: 'aas',
      form: 'inject',
      dose: 600,
      startWeek: 4,
      endWeek: 12,
    });
    expect(courseToTzDrugs([])).toEqual([]);
    expect(courseToTzDrugs(null)).toEqual([]);
  });

  it('courseToTzDrugs: разбитый курс и дубли одного вещества склеиваются в одну запись', () => {
    // test_enan 1–8 + 9–16 → одна запись с окном 1–16, а не две (иначе движок
    // суммирует вклад дважды и поднимает combinations до 2 → C=1.2).
    const split = courseToTzDrugs([
      course('test_enan', 500, 1, 8),
      course('test_enan', 250, 9, 16),
      course('deca', 300, 1, 12),
    ]);
    expect(split.map((d) => d.drugName)).toEqual(['test_enan', 'deca']);
    expect(split[0]).toMatchObject({ dose: 1000, startWeek: 1, endWeek: 16 });

    const dupes = courseToTzDrugs([course('test_enan', 500, 1, 12), course('test_enan', 500, 1, 12)]);
    expect(dupes).toHaveLength(1);
    expect(dupes[0]).toMatchObject({ dose: 1000, startWeek: 1, endWeek: 12 });

    // Открытый конец (endWeek undefined = «до конца курса») поглощает явный.
    const open = courseToTzDrugs([
      course('test_enan', 500, 1, 6),
      { ...course('test_enan', 500, 1, 12), endWeek: undefined } as CourseEntry,
    ]);
    expect(open[0].endWeek).toBeUndefined();
    expect(open[0].startWeek).toBe(1);
  });

  it('мульти-курс: TZ-модель получает вклад обоих препаратов, а не только первого', () => {
    const labs = {};
    const firstOnly = buildTzInputCore(
      {
        drugs: [
          {
            drugClass: 'aas',
            drugName: 'test_enan',
            dose: 500,
            form: 'inject',
            startWeek: 1,
            endWeek: 12,
          },
        ],
        duration: 12,
        labs,
        phaseKey: 'course',
      },
      [],
    );
    const both = buildTzInputCore(
      {
        drugs: [
          {
            drugClass: 'aas',
            drugName: 'test_enan',
            dose: 500,
            form: 'inject',
            startWeek: 1,
            endWeek: 12,
          },
          {
            drugClass: 'aas',
            drugName: 'deca',
            dose: 300,
            form: 'inject',
            startWeek: 1,
            endWeek: 12,
          },
        ],
        duration: 12,
        labs,
        phaseKey: 'course',
      },
      [],
    );
    const r1 = calculateTzSpecRisk(firstOnly);
    const r2 = calculateTzSpecRisk(both);
    expect(both.drugs?.length).toBe(2);
    expect(r2.overallRaw).toBeGreaterThan(r1.overallRaw);
    expect(r2.unmodeledDrugs).toEqual([]);
    // Склеенный разбитый курс даёт тот же вход, что одна непрерывная строка.
    const fromSplit = buildTzInputCore(
      {
        drugs: courseToTzDrugs([course('test_enan', 500, 1, 8), course('test_enan', 500, 9, 16)]),
        duration: 16,
        labs,
        phaseKey: 'course',
      },
      [],
    );
    expect(fromSplit.drugs).toHaveLength(1);
    expect(fromSplit.combinations).toBe(1);
  });

  it('courseEntryTzDose: AAS/GLP-1 — недельная доза, остальные классы — суточная', () => {
    // AAS/GLP-1 ждут мг/нед (getDoseFactor): частота/единица сводятся к неделе.
    expect(courseEntryTzDose(500, 'mg/wk', '2x/wk', 'aas')).toBe(500);
    expect(courseEntryTzDose(250, 'mg', '2x/wk', 'aas')).toBe(500);
    expect(courseEntryTzDose(30, 'mg/d', 'daily', 'aas')).toBe(210);
    expect(courseEntryTzDose(1, 'mg/wk', '1x/wk', 'glp1')).toBe(1);
    // GH/инсулин/термо/тиреоид/SARM/ПКТ ждут суточную дозу.
    expect(courseEntryTzDose(4, 'IU', 'daily', 'gh')).toBe(4);
    expect(courseEntryTzDose(28, 'IU/wk', '1x/wk', 'gh')).toBe(4);
    expect(courseEntryTzDose(10, 'mg/d', 'daily', 'sarm')).toBe(10);
    expect(courseEntryTzDose(80, 'mcg', 'daily', 'thermo')).toBe(80);
    expect(courseEntryTzDose(50, 'mcg/d', '1x/d', 'thyroid')).toBe(50);
    expect(courseEntryTzDose(10, 'IU', 'daily', 'insulin')).toBe(10);
    expect(courseEntryTzDose(20, 'mg', 'daily', 'pct')).toBe(20);
    // Легаси-строка без doseUnit и frequency — уже в единицах класса.
    expect(courseEntryTzDose(500, undefined, undefined, 'aas')).toBe(500);
    expect(courseEntryTzDose(4, undefined, undefined, 'gh')).toBe(4);
    expect(courseEntryTzDose(4, '', '', 'gh')).toBe(4);
    expect(courseEntryTzDose(0, 'mg', 'daily', 'aas')).toBe(0);
    expect(courseEntryTzDose(NaN, 'mg', 'daily', 'aas')).toBe(0);
  });

  it('courseToTzDrugs: doseUnit/frequency учитываются по классу, легаси — сырая доза', () => {
    const drugs = courseToTzDrugs([
      row('test_enan', { doseValue: 250, doseUnit: 'mg', frequency: '2x/wk' }),
      row('semaglutide', { doseValue: 1, doseUnit: 'mg/wk', frequency: '1x/wk' }),
      row('ostarine', { doseValue: 10, doseUnit: 'mg/d', frequency: 'daily' }),
      row('hgh', { doseValue: 4, doseUnit: 'IU', frequency: 'daily' }),
    ]);
    expect(drugs.map((d) => [d.drugName, d.dose])).toEqual([
      ['test_enan', 500],
      ['semaglutide', 1],
      ['ostarine', 10],
      ['hgh', 4],
    ]);
    const legacy = courseToTzDrugs([row('deca', { doseValue: 300 })]);
    expect(legacy[0]).toMatchObject({ drugClass: 'aas', dose: 300 });
  });

  it('tzDrugListSignature: подпись по фактическому списку модели (канон + доза), пустой → ""', () => {
    const drugs = courseToTzDrugs([course('test_enan', 250, 1, 12)]);
    expect(drugs[0].dose).toBe(500);
    expect(tzDrugListSignature(drugs)).toBe(courseSignature([{ id: 'test_enan', dose: 500 }]));
    expect(tzDrugListSignature([])).toBe('');
    expect(tzDrugListSignature(undefined)).toBe('');
  });

  it('readSupportIds: вещества + процедуры в нижнем регистре; битый/missing → []', () => {
    expect(
      readSupportIds(JSON.stringify({ subs: ['TUDCA', 'NAC'], procedures: ['Phlebotomy', 'Erythrocytapheresis'] })),
    ).toEqual(['tudca', 'nac', 'phlebotomy', 'erythrocytapheresis']);
    expect(readSupportIds(JSON.stringify({ subs: ['TUDCA'] }))).toEqual(['tudca']);
    expect(readSupportIds('not-json')).toEqual([]);
    expect(readSupportIds('null')).toEqual([]);
    expect(readSupportIds('')).toEqual([]);
  });

  it('courseProfileModifiers: канон UnifiedSettings (training/nutrition/health.genetics) + легаси-фолбэк', () => {
    // Реальная схема профиля: training.daysPerWeek/minutesPerSession,
    // nutrition.proteinPerKg/omega3G/sodiumG/potassiumG, health.genetics (генотипы).
    const mods = courseProfileModifiers({
      training: { daysPerWeek: 5, minutesPerSession: 50 },
      nutrition: {
        proteinPerKg: 2,
        fiberG: 30,
        omega3G: 1.2,
        sodiumG: 4,
        potassiumG: 3.5,
        currentSupplements: [],
      },
      lifestyle: { dailyWaterLiters: 3.2 },
      health: { genetics: { COMT: 'Met/Met', MTHFR: 'TT', AGTR1: 'CC', NOS3: 'TT', ESR1: 'PvuII+' } },
    });
    expect(mods.training).toMatchObject({ hasHIIT: true, weeklyMinutes: 250, volumeTonnes: 8000 });
    expect(mods.nutrition).toMatchObject({
      proteinPerKg: 2,
      fiberG: 30,
      omega3G: 1.2,
      sodiumG: 4,
      potassiumG: 3.5,
      waterL: 3.2,
      calories: 2500,
    });
    expect(mods.genetics).toEqual({
      comt: 'slow',
      mthfr: 'c677t',
      agtr1: 'high',
      nos3: 'low',
      esr1: 'high',
    });

    // Дефолты профиля не дают штрафных множителей: omega3G 1.5, а не 0.5.
    const defaults = courseProfileModifiers({
      training: { daysPerWeek: 3, minutesPerSession: 60 },
      nutrition: { proteinPerKg: 1.8, fiberG: 25, omega3G: 1.5, sodiumG: 3.5, potassiumG: 3.0 },
      health: { genetics: { MTHFR: 'CC', COMT: 'Val/Val', AGTR1: 'AA', NOS3: 'GG' } },
    });
    expect(defaults.nutrition?.omega3G).toBe(1.5);
    expect(defaults.nutrition?.proteinPerKg).toBe(1.8);
    expect(defaults.training).toMatchObject({ hasHIIT: false, weeklyMinutes: 180 });
    expect(defaults.genetics).toBeUndefined();

    // Легаси-ключи (старые профили) продолжают читаться.
    const legacy = courseProfileModifiers({
      lifestyle: { workoutsPerWeek: 5, avgWorkoutMinutes: 50 },
      nutrition: { proteinGPerKg: 2, fiberG: 30, omega3: true, sodiumMg: 4000 },
      genetics: { cyp3a4: 'poor' },
    });
    expect(legacy.training).toMatchObject({ hasHIIT: true, weeklyMinutes: 250 });
    expect(legacy.nutrition).toMatchObject({ proteinPerKg: 2, fiberG: 30, omega3G: 1.5, sodiumG: 4 });
    expect(legacy.genetics).toBeUndefined();
    expect(courseProfileModifiers({})).toEqual({
      training: undefined,
      nutrition: undefined,
      genetics: undefined,
    });
  });

  it('LabsScreen считает TZ-риск по всем препаратам курса, с поддержкой-процедурами и no_data-маскировкой', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/ui/screens/LabsScreen.tsx'), 'utf8');
    expect(src).toContain('courseToTzDrugs(validCourse as any)');
    expect(src).toContain('buildTzInputCore(');
    expect(src).toContain('readSupportIds()');
    expect(src).toContain('courseProfileModifiers(prof)');
    expect(src).not.toContain('const fd = course[0]');
    expect(src).toContain("tzSpecResult.riskStatus !== 'no_data'");
  });
});
