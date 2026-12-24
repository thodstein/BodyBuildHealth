/**
 * manual-bb-prep.test.ts — адаптер Prep-цикла/сезона в ручной контур (BB/hybrid):
 * дефолты из профиля, валидация без throw, сборка цикла/сезона, конвертация в UserProgram,
 * сохранение метаданных/PL-части гибрида, отсутствие записи в storage.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  prepProfileDefaults,
  validateManualPrepConfig,
  buildManualPrepCycle,
  buildManualPrepSeason,
  prepCycleResultToUserProgram,
  prepCycleResultToContestSync,
  prepSummaryForUi,
  prepCycleConfigToSeasonConfig,
  prepApplyTarget,
  prepHybridEmbeddedInBb,
  prepApplyDelta,
  MANUAL_PREP_PRESETS,
  manualPrepPresetConfig,
  MAX_MANUAL_PREP_VARIANTS,
  MANUAL_PREP_VARIANTS_KEY,
  loadManualPrepVariants,
  saveManualPrepVariant,
  deleteManualPrepVariant,
  sanitizeManualPrepVariantForm,
  sanitizeManualPrepVariantCompetitions,
  buildManualPrepJson,
  buildManualPrepIcs,
  buildManualPrepPrintHtml,
  type ManualPrepVariantFormValues,
} from '../manual-bb-prep.engine';
import { createBlank, validateProgram } from '../../user-program/program-store';
import { icsUnfold } from '../../ics-format';
import { DEFAULT_WORKMAX } from '../../bb/bb-builder.engine';
import { isoToday, type ContestEventEntry } from '../../bb/bb-contest-prep.engine';
import type { PrepCycleConfig, PrepCycleResult, PrepSeasonConfig } from '../../bb/bb-prep-cycle.engine';
import type { UserProgram } from '../../user-program/user-program.types';

const EQ = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight'];

function base(overrides: Partial<PrepCycleConfig> = {}): PrepCycleConfig {
  return {
    category: 'mens_physique',
    sex: 'male',
    accentMuscles: ['shoulders', 'back'],
    minimalMuscles: ['quads', 'arms'],
    weeks: 8,
    taperWeeks: 2,
    showDate: '2027-03-01',
    level: 'intermediate',
    trainingYears: 4,
    equipment: EQ,
    workMax: { ...DEFAULT_WORKMAX },
    enhanced: false,
    weightKg: 82,
    experienceLevel: 'intermediate',
    ...overrides,
  };
}

function storageSnapshot(): string {
  const out: Array<[string, string | null]> = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i) as string;
    out.push([key, localStorage.getItem(key)]);
  }
  return JSON.stringify(out.sort((a, b) => a[0].localeCompare(b[0])));
}

let validResult: PrepCycleResult;

beforeAll(() => {
  const res = buildManualPrepCycle(base());
  if (!res.ok) throw new Error(`Базовый Prep-цикл не собрался: ${res.errors.join('; ')}`);
  validResult = res.result;
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('prepProfileDefaults — дефолты из профиля/программы', () => {
  it('переносит поля TrainingProfile и program.meta/constraints, не мутируя вход', () => {
    const profile = {
      bodyWeight: 91,
      level: 'advanced',
      trainingYears: 6,
      daysPerWeek: 5,
      weakPoints: ['back', 'legs', 'chest'],
      equipment: ['barbell', 'cable'],
      favoriteExercises: ['bench'],
      excludedExercises: ['deadlift'],
      avoidAxialLoad: true,
      workMax: { chest: 120, back: 140 },
      onCourse: true,
      bbPeds: ['test'],
      pedDoses: { test: 500, GH: 3, tren: 200, insulin: 4 },
      courseIntensity: 'moderate' as const,
      trainingFocus: 'strength' as const,
      injuries: [{ muscle: 'shoulders', from: '2026-01-01', exclude: false }],
      mobilityRestrictions: ['shoulder'],
      bodyweightCapability: { pullUpsStrict: 10 },
    };
    const program = createBlank('bb');
    program.meta.weeks = 10;
    program.meta.splitPattern = 'upper_lower_4';
    program.bb!.constraints = {
      equipment: ['machine'],
      excludedExercises: ['squat'],
      favoriteExercises: ['row'],
      avoidAxialLoad: false,
      injuries: [{ muscle: 'quads', grade: 'excluded' }],
    };
    const snapProfile = JSON.stringify(profile);
    const snapProgram = JSON.stringify(program);
    const snapStorage = storageSnapshot();

    const d = prepProfileDefaults({ profile, program });

    expect(d.category).toBe('mens_physique');
    expect(d.sex).toBe('male');
    expect(d.level).toBe('advanced');
    expect(d.experienceLevel).toBe('advanced');
    expect(d.weeks).toBe(10);
    expect(d.taperWeeks).toBe(3);
    expect(d.accentMuscles).toEqual(['back', 'chest']);
    expect(d.minimalMuscles).toEqual(['quads', 'arms']);
    expect(d.minimalMode).toBe('reduce_direct_to_floor');
    expect(d.equipment).toEqual(['barbell', 'cable']);
    expect(d.injuries).toEqual([{ muscle: 'shoulders', from: '2026-01-01', exclude: false }]);
    expect(d.injuries).not.toBe(profile.injuries);
    expect(d.workMax).toEqual({ chest: 120, back: 140 });
    expect(d.workMax).not.toBe(profile.workMax);
    expect(d.avoidAxialLoad).toBe(true);
    expect(d.favoriteExercises).toEqual(['bench']);
    expect(d.excludedExercises).toEqual(['deadlift']);
    expect(d.trainingFocus).toBe('strength');
    expect(d.splitPatternId).toBe('upper_lower_4');
    expect(d.enhanced).toBe(true);
    expect(d.pedDoses).toEqual({ test: 500, GH: 3, tren: 200, insulin: 4 });
    expect(d.pedContext).toEqual({ ghIU: 3, trenMg: 200, insulinIU: 4 });
    expect(d.courseIntensity).toBe('moderate');
    expect(d.weightKg).toBe(91);
    expect(d.mobilityRestrictions).toEqual(['shoulder']);
    expect(d.bodyweightCapability).toEqual({ pullUpsStrict: 10 });
    expect(d.showDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    expect(JSON.stringify(profile)).toBe(snapProfile);
    expect(JSON.stringify(program)).toBe(snapProgram);
    expect(storageSnapshot()).toBe(snapStorage);
  });

  it('UnifiedSettings + program constraints: пол/вес/%жира/HRV/сон/стресс/питание, fallback в ограничения программы', () => {
    const program = createBlank('bb');
    program.meta.weeks = 1; // клампится к 4
    program.meta.level = 'beginner';
    program.bb!.constraints = {
      equipment: ['machine'],
      excludedExercises: ['squat'],
      favoriteExercises: ['row'],
      avoidAxialLoad: true,
      injuries: [{ muscle: 'quads', grade: 'excluded' }],
    };
    const settings = {
      personal: { sex: 'female', weight: 58, height: 168, bodyFat: 22 },
      training: {
        level: 'intermediate',
        experience: 2,
        weakPoints: ['glutes'],
        equipment: [] as string[],
        workMax: { glutes: 120 },
        onCourse: false,
      },
      lifestyle: { morningHRV: 62, sleepHours: 7.5, stressLevel: 4 },
      nutrition: { proteinPerKg: 2.2, calorieSurplus: -150 },
    };

    const d = prepProfileDefaults({ program, settings });

    expect(d.sex).toBe('female');
    expect(d.category).toBe('bikini');
    expect(d.accentMuscles).toEqual(['glutes']);
    expect(d.minimalMuscles).toEqual(['quads', 'arms']);
    expect(d.weeks).toBe(4);
    expect(d.taperWeeks).toBe(2);
    expect(d.level).toBe('intermediate');
    expect(d.experienceLevel).toBe('intermediate');
    expect(d.enhanced).toBe(false);
    expect(d.weightKg).toBe(58);
    expect(d.bodyFatPct).toBe(22);
    expect(d.bodyFat).toBe(22);
    expect(d.heightCm).toBe(168);
    expect(d.hrvMs).toBe(62);
    expect(d.sleepHours).toBe(7.5);
    expect(d.stressLevel).toBe(4);
    expect(d.proteinPerKg).toBe(2.2);
    expect(d.calorieSurplus).toBe(-150);
    expect(d.equipment).toEqual(['machine']);
    expect(d.favoriteExercises).toEqual(['row']);
    expect(d.excludedExercises).toEqual(['squat']);
    expect(d.injuries).toEqual([{ muscle: 'quads', from: '', exclude: true }]);
    expect(d.avoidAxialLoad).toBe(true);
    expect(d.workMax).toEqual({ glutes: 120 });
  });

  it('без входа возвращает безопасные дефолты (не бросает, storage не пишет)', () => {
    const snap = storageSnapshot();
    const d = prepProfileDefaults();
    expect(d.category).toBe('mens_physique');
    expect(d.sex).toBe('male');
    expect(d.level).toBe('intermediate');
    expect(d.weeks).toBe(12);
    expect(d.taperWeeks).toBe(3);
    expect(d.weightKg).toBe(80);
    expect(d.enhanced).toBe(false);
    expect(d.accentMuscles).toEqual(['shoulders', 'back']);
    expect(d.minimalMuscles).toEqual(['quads', 'arms']);
    expect(d.showDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(storageSnapshot()).toBe(snap);
  });
});

describe('validateManualPrepConfig — обёртка validatePrepCycle без throw', () => {
  it('валидный конфиг проходит', () => {
    const v = validateManualPrepConfig(base());
    expect(v.ok).toBe(true);
    expect(v.errors).toEqual([]);
  });

  it('невалидные поля дают ошибки (недели/тапер/дата/вес/пол-категория)', () => {
    expect(validateManualPrepConfig(base({ weeks: 2 })).errors.join(' ')).toContain('4-26');
    expect(validateManualPrepConfig(base({ weeks: 27 })).errors.join(' ')).toContain('4-26');
    expect(validateManualPrepConfig(base({ taperWeeks: 5 })).errors.join(' ')).toContain('1-4');
    expect(validateManualPrepConfig(base({ weeks: 4, taperWeeks: 4 })).errors.join(' ')).toContain('минимум');
    expect(validateManualPrepConfig(base({ showDate: '01-03-2027' })).errors.join(' ')).toContain('ISO');
    expect(validateManualPrepConfig(base({ weightKg: 20 })).errors.join(' ')).toContain('30-250');
    expect(validateManualPrepConfig(base({ category: 'bikini', sex: 'male' })).errors.join(' ')).toContain('пол');
  });

  it('битый/отсутствующий конфиг — ok:false без throw', () => {
    const v = validateManualPrepConfig(undefined as unknown as PrepCycleConfig);
    expect(v.ok).toBe(false);
    expect(v.errors.length).toBeGreaterThan(0);
  });
});

describe('buildManualPrepCycle — сборка без throw', () => {
  it('невалидный конфиг → { ok:false, errors }, не бросает', () => {
    let res: ReturnType<typeof buildManualPrepCycle> | null = null;
    expect(() => {
      res = buildManualPrepCycle(base({ weeks: 2 }));
    }).not.toThrow();
    const built = res as unknown as ReturnType<typeof buildManualPrepCycle>;
    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.errors.join(' ')).toContain('4-26');
      expect(Array.isArray(built.warnings)).toBe(true);
    }
  });

  it('валидный конфиг → ok:true, недели/фазы/объём, вход не мутирован, storage не тронут', () => {
    const cfg = base();
    const before = JSON.stringify(cfg);
    const snapStorage = storageSnapshot();
    const res = buildManualPrepCycle(cfg);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.result.bbPlan.weeks.length).toBe(8);
    expect(res.result.prepWeeks).toBe(5);
    expect(res.result.taperWeeks).toBe(2);
    expect(res.result.phases.length).toBeGreaterThan(0);
    expect(res.result.volumePlan.phases.length).toBeGreaterThan(0);
    expect(res.result.config).not.toBe(cfg);
    expect(JSON.stringify(cfg)).toBe(before);
    expect(storageSnapshot()).toBe(snapStorage);
  });
});

describe('prepCycleResultToUserProgram — BB/hybrid', () => {
  function makeBBProgram(): UserProgram {
    const p = createBlank('bb');
    p.meta.id = 'prog-bb-1';
    p.meta.title = 'Моя BB-программа';
    p.meta.createdAt = '2026-01-01T00:00:00.000Z';
    p.meta.level = 'enhanced';
    p.meta.source = 'custom';
    return p;
  }

  it('BB: заменяет bb.weeks, сохраняет meta id/title/createdAt/direction/level и прочие поля bb', () => {
    const p = makeBBProgram();
    p.bb!.constraints = { equipment: ['barbell'], avoidAxialLoad: true, excludedExercises: ['deadlift'] };
    const snap = JSON.stringify(p);
    const snapResult = JSON.stringify(validResult.bbPlan.weeks.map((w: any) => w.week));

    const next = prepCycleResultToUserProgram(p, validResult);

    // вход не мутирован
    expect(JSON.stringify(p)).toBe(snap);
    expect(JSON.stringify(validResult.bbPlan.weeks.map((w: any) => w.week))).toBe(snapResult);
    expect(next).not.toBe(p);
    expect(next.bb).not.toBe(p.bb);

    // метаданные исходной программы сохранены
    expect(next.meta.id).toBe('prog-bb-1');
    expect(next.meta.title).toBe('Моя BB-программа');
    expect(next.meta.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(next.meta.direction).toBe('bb');
    expect(next.meta.level).toBe('enhanced');
    expect(next.meta.source).toBe('custom');
    expect(next.meta.weeks).toBe(validResult.bbPlan.weeks.length);
    expect(next.meta.daysPerWeek).toBe(next.bb!.weeks[0].sessions.length);
    expect(next.meta.daysPerWeek).toBeGreaterThan(0);

    // недели заменены, структура заполнена
    expect(p.bb!.weeks.length).toBe(1);
    expect(next.bb!.weeks.length).toBe(validResult.bbPlan.weeks.length);
    expect(next.bb!.weeks.every((w) => w.sessions.length > 0)).toBe(true);
    const allBlocks = next.bb!.weeks.flatMap((w) => w.sessions.flatMap((s) => s.blocks));
    expect(allBlocks.length).toBeGreaterThan(0);
    expect(allBlocks.every((b) => b.exerciseName.length > 0)).toBe(true);
    expect(allBlocks.some((b) => b.sets.length > 0)).toBe(true);

    // прочие поля тела сохранены
    expect(next.bb!.constraints).toEqual({
      equipment: ['barbell'],
      avoidAxialLoad: true,
      excludedExercises: ['deadlift'],
    });
    expect(next.bb!.direction).toBe('bb');
    expect(prepApplyTarget(next)).toBe('bb');
  });

  it('hybrid: заменяет hybrid.bbWeeks, не трогает plRef/pl/прочие поля и метаданные', () => {
    const h = createBlank('hybrid');
    h.meta.id = 'prog-hy-1';
    h.meta.title = 'Гибрид';
    h.meta.createdAt = '2026-02-02T00:00:00.000Z';
    h.meta.level = 'intermediate';
    h.meta.weeks = 2;
    h.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] };
    h.hybrid!.bbWeeks = [{ ...createBlank('bb').bb!.weeks[0], week: 1 }];
    h.hybrid!.notes = 'PL + BB';
    h.hybrid!.workMax = { squat: 150, bench: 110, deadlift: 180 };
    h.hybrid!.level = 'advanced';
    h.hybrid!.weeksOverride = 6;
    h.pl = {
      direction: 'pl',
      sourceCycleId: 'cycle-01',
      schedule: [{ sessionIdx: 0, dayOfWeek: 0 }],
      weakPoints: ['squat'],
      notes: 'PL memo',
      workMax: { squat: 150, bench: 110, dead: 180 },
    };
    const snap = JSON.stringify(h);

    const next = prepCycleResultToUserProgram(h, validResult);

    expect(JSON.stringify(h)).toBe(snap);
    expect(next).not.toBe(h);
    expect(next.meta.id).toBe('prog-hy-1');
    expect(next.meta.title).toBe('Гибрид');
    expect(next.meta.createdAt).toBe('2026-02-02T00:00:00.000Z');
    expect(next.meta.direction).toBe('hybrid');
    expect(next.meta.level).toBe('intermediate');
    expect(next.meta.weeks).toBe(validResult.bbPlan.weeks.length);
    expect(next.meta.daysPerWeek).toBe(next.hybrid!.bbWeeks[0].sessions.length);
    expect(next.hybrid!.bbWeeks.length).toBe(validResult.bbPlan.weeks.length);
    expect(next.hybrid!.bbWeeks[0].sessions.length).toBeGreaterThan(0);

    // PL-часть и прочие поля гибрида не изменены
    expect(next.hybrid!.plRef).toEqual({ sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] });
    expect(next.pl).toEqual(h.pl);
    expect(next.hybrid!.notes).toBe('PL + BB');
    expect(next.hybrid!.workMax).toEqual({ squat: 150, bench: 110, deadlift: 180 });
    expect(next.hybrid!.level).toBe('advanced');
    // weeksOverride синхронизирован с длиной bbWeeks — без HYBRID_WEEKS_MISMATCH.
    expect(next.hybrid!.weeksOverride).toBe(validResult.bbPlan.weeks.length);
    expect(validateProgram(next).filter((i) => i.code === 'HYBRID_WEEKS_MISMATCH')).toEqual([]);
    expect(next.bb).toBeUndefined();
    expect(prepApplyTarget(next)).toBe('hybrid');
    expect(prepHybridEmbeddedInBb(h)).toBe(false);
  });

  it('embedded-гибрид (plInBbWeeks: true): prepCycleResultToUserProgram бросает Error, вход не мутирован', () => {
    const h = createBlank('hybrid');
    h.meta.id = 'prog-hy-embedded';
    h.hybrid!.plInBbWeeks = true;
    h.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0] };
    h.hybrid!.bbWeeks = [{ ...createBlank('bb').bb!.weeks[0], week: 1 }];
    const snap = JSON.stringify(h);

    expect(prepApplyTarget(h)).toBe('hybrid');
    expect(prepHybridEmbeddedInBb(h)).toBe(true);
    expect(() => prepCycleResultToUserProgram(h, validResult)).toThrow(/plInBbWeeks|ПЛ-дни/);
    expect(JSON.stringify(h)).toBe(snap);
  });

  it('legacy embedded-гибрид (без флага, ПЛ-focus сессий): бросает Error, вход не мутирован', () => {
    const h = createBlank('hybrid');
    h.meta.id = 'prog-hy-legacy-embedded';
    h.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0] };
    const week = createBlank('bb').bb!.weeks[0];
    week.sessions = [{ ...week.sessions[0], focus: 'squat' }, ...week.sessions.slice(1)];
    h.hybrid!.bbWeeks = [{ ...week, week: 1 }];
    expect(h.hybrid!.plInBbWeeks).toBeUndefined();
    h.hybrid!.weeksOverride = 1;
    const snap = JSON.stringify(h);

    expect(prepHybridEmbeddedInBb(h)).toBe(true);
    expect(() => prepCycleResultToUserProgram(h, validResult)).toThrow(/plInBbWeeks|ПЛ-дни/);
    expect(JSON.stringify(h)).toBe(snap);
  });

  it('PL-only гибрид (пустые bbWeeks + выбранные сессии plRef) принимает Prep как BB-недели', () => {
    const h = createBlank('hybrid');
    h.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1] };
    h.hybrid!.bbWeeks = [];
    expect(prepApplyTarget(h)).toBe('hybrid');

    const next = prepCycleResultToUserProgram(h, validResult);
    expect(next.hybrid!.bbWeeks.length).toBe(validResult.bbPlan.weeks.length);
    expect(next.hybrid!.plRef).toEqual({ sourceCycleId: 'cycle-01', sessionIndices: [0, 1] });
    expect(next.hybrid!.weeksOverride).toBe(validResult.bbPlan.weeks.length);
    expect(next.meta.weeks).toBe(validResult.bbPlan.weeks.length);
    expect(validateProgram(next).filter((i) => i.code === 'HYBRID_WEEKS_MISMATCH')).toEqual([]);
    expect(h.hybrid!.bbWeeks.length).toBe(0);
  });

  it('неприменимые программы: PL/arm/пустая BB/пустой гибрид → null или Error', () => {
    const pl = createBlank('pl');
    expect(prepApplyTarget(pl)).toBeNull();
    expect(() => prepCycleResultToUserProgram(pl, validResult)).toThrow(/BB\/hybrid|недель/);

    const emptyBb = createBlank('bb');
    emptyBb.bb!.weeks = [];
    expect(prepApplyTarget(emptyBb)).toBeNull();
    expect(() => prepCycleResultToUserProgram(emptyBb, validResult)).toThrow();

    const blankHybrid = createBlank('hybrid');
    expect(prepApplyTarget(blankHybrid)).toBeNull();
    expect(() => prepCycleResultToUserProgram(blankHybrid, validResult)).toThrow();

    const validBb = createBlank('bb');
    expect(prepApplyTarget(validBb)).toBe('bb');
    const emptyResult = { ...validResult, bbPlan: { ...validResult.bbPlan, weeks: [] } };
    expect(() => prepCycleResultToUserProgram(validBb, emptyResult as PrepCycleResult)).toThrow(/нет недель/);
  });
});

describe('buildManualPrepSeason — сезон без throw', () => {
  function seasonCfg(comps: ContestEventEntry[], overrides: Partial<PrepSeasonConfig> = {}): PrepSeasonConfig {
    return {
      ...prepCycleConfigToSeasonConfig(base(), comps, { prepWeeksPerComp: 4, taperWeeks: 1 }),
      competitions: comps,
      ...overrides,
    };
  }

  it('2 старта → ok:true, цикл на каждый старт (сортировка по дате)', () => {
    const snap = storageSnapshot();
    const comps: ContestEventEntry[] = [
      { id: 'c2', name: 'Лето', date: '2027-06-01', priority: 'A' },
      { id: 'c1', name: 'Весна', date: '2027-03-01', priority: 'B' },
    ];
    const res = buildManualPrepSeason(seasonCfg(comps));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.result.cycles.length).toBe(2);
    expect(res.result.summary.length).toBe(2);
    expect(res.result.summary[0].date).toBe('2027-03-01');
    expect(res.result.summary[1].date).toBe('2027-06-01');
    expect(res.result.summary[0].prepWeeks).toBe(4);
    expect(res.result.summary[0].taperWeeks).toBe(1);
    expect(res.result.summary[0].totalWeeks).toBe(6);
    expect(res.result.cycles[0].bbPlan.weeks.length).toBe(6);
    expect(res.result.cycles[1].bbPlan.weeks.length).toBe(6);
    expect(res.result.cycles[0].prepPlan.showDate).toBe('2027-03-01');
    expect(res.result.cycles[1].prepPlan.showDate).toBe('2027-06-01');
    expect(storageSnapshot()).toBe(snap);
  });

  it('без соревнований → ok:false c ошибкой (не бросает)', () => {
    let res: ReturnType<typeof buildManualPrepSeason> | null = null;
    expect(() => {
      res = buildManualPrepSeason(seasonCfg([]));
    }).not.toThrow();
    const built = res as unknown as ReturnType<typeof buildManualPrepSeason>;
    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.errors.join(' ')).toContain('соревнование');
    }
  });

  it('некорректная дата старта → ok:false, без вызова движка', () => {
    const res = buildManualPrepSeason(seasonCfg([{ id: 'c1', name: 'Битый', date: '01.03.2027', priority: 'A' }]));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors.join(' ')).toContain('некорректна');
  });

  it('неполные старты не отбрасываются молча: пустое имя → ошибка про второй старт', () => {
    const valid: ContestEventEntry = { id: 'c1', name: 'Весна', date: '2027-03-01', priority: 'A' };
    const comps = [valid, { id: 'c2', name: '', date: '2027-05-01', priority: 'B' }] as ContestEventEntry[];
    const res = buildManualPrepSeason(seasonCfg(comps));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.join(' ')).toContain('№2');
      expect(res.errors.join(' ')).toContain('название');
    }
  });

  it('неполные старты: валидный + битая дата → ok:false с именем и датой', () => {
    const valid: ContestEventEntry = { id: 'c1', name: 'Весна', date: '2027-03-01', priority: 'A' };
    const comps = [valid, { id: 'c2', name: 'X', date: 'not-date', priority: 'B' }] as ContestEventEntry[];
    const res = buildManualPrepSeason(seasonCfg(comps));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.join(' ')).toContain('X');
      expect(res.errors.join(' ')).toContain('not-date');
      expect(res.errors.join(' ')).toContain('некорректна');
    }
  });

  it('только валидные старты → ok:true (фильтрация ничего не скрывает)', () => {
    const comps: ContestEventEntry[] = [
      { id: 'c1', name: 'Весна', date: '2027-03-01', priority: 'A' },
      { id: 'c2', name: 'Лето', date: '2027-06-01', priority: 'B' },
    ];
    const res = buildManualPrepSeason(seasonCfg(comps));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.result.cycles.length).toBe(2);
  });

  it('невалидные общие поля (вес 10) → ошибка движка ловится в ok:false', () => {
    const res = buildManualPrepSeason(
      seasonCfg([{ id: 'c1', name: 'Старт', date: '2027-03-01', priority: 'A' }], { weightKg: 10 }),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors.join(' ')).toContain('30-250');
  });
});

describe('prepSummaryForUi / sync payload / season config', () => {
  it('сводка содержит фазы, недели, объём, предупреждения и производные блоки', () => {
    const s = prepSummaryForUi(validResult);
    expect(s.category).toBe('mens_physique');
    expect(s.categoryLabel).toBe("Men's Physique");
    expect(s.showDate).toBe('2027-03-01');
    expect(s.totalWeeks).toBe(8);
    expect(s.prepWeeks).toBe(5);
    expect(s.taperWeeks).toBe(2);
    expect(s.phases.length).toBeGreaterThan(0);
    expect(s.weeks.length).toBe(8);
    expect(s.weeks.map((w) => w.week)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(s.weeks[0].label.length).toBeGreaterThan(0);
    expect(s.volumePlan.phases.length).toBeGreaterThan(0);
    expect(Array.isArray(s.warnings)).toBe(true);
    expect(Array.isArray(s.rationale)).toBe(true);
    expect(s.cardio).not.toBeNull();
    expect(s.cardio!.minutesPerWeek).toBeGreaterThan(0);
    expect(s.projection).not.toBeNull();
    expect(s.nutrition).not.toBeNull();
    expect(s.nutrition!.todayKcal).toBeGreaterThan(0);
    expect(s.readiness).not.toBeNull();
    expect(s.posing).not.toBeNull();
    expect(s.posing!.minutesPerDay).toBeGreaterThan(0);
  });

  it('payload для storeContestPrepPlan: план = result.prepPlan, BBContestPrepConfig, source', () => {
    const payload = prepCycleResultToContestSync(validResult);
    expect(payload.plan).toBe(validResult.prepPlan);
    expect(payload.config.category).toBe('mens_physique');
    expect(payload.config.sex).toBe('male');
    expect(payload.config.showDate).toBe('2027-03-01');
    expect(payload.opts.source).toBe('bb_auto');
  });

  it('prepCycleConfigToSeasonConfig переносит общие поля и старты, не тащит weeks/showDate', () => {
    const comps: ContestEventEntry[] = [{ id: 'a', name: 'A', date: '2027-05-01', priority: 'A' }];
    const cfg = base({
      weeks: 10,
      taperWeeks: 2,
      showDate: '2027-04-01',
      competitions: [{ id: 'x', name: 'X', date: '2027-01-01' }],
      mainCompetitionId: 'x',
    });
    const s = prepCycleConfigToSeasonConfig(cfg, comps, { prepWeeksPerComp: 6, taperWeeks: 2 });
    expect(s.competitions).toEqual(comps);
    expect(s.competitions).not.toBe(comps);
    expect(s.prepWeeksPerComp).toBe(6);
    expect(s.taperWeeks).toBe(2);
    expect((s as any).weeks).toBeUndefined();
    expect((s as any).showDate).toBeUndefined();
    expect((s as any).mainCompetitionId).toBeUndefined();
    expect(s.competitions).toHaveLength(1);
    expect(s.category).toBe(cfg.category);
    expect(s.sex).toBe(cfg.sex);
    expect(s.level).toBe(cfg.level);
    expect(s.equipment).toEqual(cfg.equipment);
    expect(s.workMax).toEqual(cfg.workMax);
    expect(s.enhanced).toBe(cfg.enhanced);
    expect(s.weightKg).toBe(cfg.weightKg);
    expect(s.experienceLevel).toBe(cfg.experienceLevel);
  });
});

describe('Пресеты Prep-плана — валидные конфиги', () => {
  it('каждый пресет даёт валидный конфиг и собирается buildManualPrepCycle', () => {
    expect(MANUAL_PREP_PRESETS.map((p) => p.id)).toEqual(['classic12', 'mens_physique10', 'bikini8']);
    for (const preset of MANUAL_PREP_PRESETS) {
      const presetCfg = manualPrepPresetConfig(preset.id, { showDate: '2027-05-01' });
      expect(presetCfg.category).toBe(preset.category);
      expect(presetCfg.sex).toBe(preset.sex);
      expect(presetCfg.showDate).toBe('2027-05-01');
      const cfg = base({ ...presetCfg });
      const v = validateManualPrepConfig(cfg);
      expect(v.ok, `${preset.id}: ${v.errors.join('; ')}`).toBe(true);
      const res = buildManualPrepCycle(cfg);
      expect(res.ok, `${preset.id}: ${!res.ok ? res.errors.join('; ') : ''}`).toBe(true);
      if (!res.ok) continue;
      expect(res.result.bbPlan.weeks.length).toBe(preset.weeks);
      expect(res.result.config.category).toBe(preset.category);
      expect(res.result.config.weeks).toBe(preset.weeks);
      expect(res.result.config.taperWeeks).toBe(preset.taperWeeks);
      expect(res.result.config.accentMuscles).toEqual(preset.accentMuscles);
      // normalizePrepCycle раскрывает композиты минимальной нагрузки (arms → biceps/triceps/forearms)
      expect(res.result.config.minimalMuscles.length).toBeGreaterThan(0);
      expect(res.result.config.prepVolumeStrategy).toBe(preset.prepVolumeStrategy);
      expect(res.result.config.prepDeloadEvery).toBe(preset.prepDeloadEvery);
    }
  });

  it('пустая/битая дата → будущая дата с запасом; валидная сохраняется; вес/%жира/enhanced валидируются', () => {
    const today = isoToday();
    for (const bad of [undefined, '', 'not-a-date']) {
      const cfg = manualPrepPresetConfig('classic12', { showDate: bad });
      expect(cfg.showDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(cfg.showDate! > today).toBe(true);
    }
    const kept = manualPrepPresetConfig('mens_physique10', { showDate: '2027-08-08' });
    expect(kept.showDate).toBe('2027-08-08');

    const tuned = manualPrepPresetConfig('bikini8', {
      weightKg: 58,
      bodyFatPct: 22,
      enhanced: true,
    });
    expect(tuned.weightKg).toBe(58);
    expect(tuned.bodyFatPct).toBe(22);
    expect(tuned.bodyFat).toBe(22);
    expect(tuned.enhanced).toBe(true);

    const fallback = manualPrepPresetConfig('bikini8', { weightKg: 10, bodyFatPct: 99 });
    expect(fallback.weightKg).toBe(80);
    expect(fallback.bodyFatPct).toBeUndefined();
    expect(fallback.bodyFat).toBeUndefined();
  });
});

describe('prepApplyDelta — счётчики до/после применения', () => {
  it('BB: считает недели/сессии/упражнения/подходы по конвертеру, входы не мутирует', () => {
    const p = createBlank('bb');
    p.meta.id = 'delta-bb';
    const snap = JSON.stringify(p);
    const snapRes = JSON.stringify(validResult.bbPlan.weeks.map((w: any) => w.week));
    const next = prepCycleResultToUserProgram(p, validResult);
    const after = next.bb!.weeks;
    const sessionsAfter = after.reduce((a, w) => a + w.sessions.length, 0);
    const blocksAfter = after.reduce((a, w) => a + w.sessions.reduce((b, s) => b + s.blocks.length, 0), 0);
    const setsAfter = after.reduce(
      (a, w) => a + w.sessions.reduce((b, s) => b + s.blocks.reduce((c, bl) => c + bl.sets.length, 0), 0),
      0,
    );

    const delta = prepApplyDelta(p, validResult);
    expect(delta).not.toBeNull();
    expect(delta!.target).toBe('bb');
    expect(delta!.weeksBefore).toBe(p.bb!.weeks.length);
    expect(delta!.weeksAfter).toBe(after.length);
    expect(delta!.weeksAfter).toBe(validResult.bbPlan.weeks.length);
    expect(delta!.sessionsBefore).toBe(p.bb!.weeks.reduce((a, w) => a + w.sessions.length, 0));
    expect(delta!.sessionsAfter).toBe(sessionsAfter);
    expect(delta!.blocksBefore).toBe(0);
    expect(delta!.blocksAfter).toBe(blocksAfter);
    expect(delta!.blocksAfter).toBeGreaterThan(0);
    expect(delta!.setsBefore).toBe(0);
    expect(delta!.setsAfter).toBe(setsAfter);
    expect(delta!.setsAfter).toBeGreaterThan(0);
    expect(delta!.phases).toEqual(validResult.phases.map((ph) => ph.label));
    expect(delta!.phases).toContain('Taper');
    expect(JSON.stringify(p)).toBe(snap);
    expect(JSON.stringify(validResult.bbPlan.weeks.map((w: any) => w.week))).toBe(snapRes);
  });

  it('hybrid: считает BB-недели гибрида; embedded-гибрид/PL → null (без обещаний)', () => {
    const h = createBlank('hybrid');
    h.meta.id = 'delta-hybrid';
    h.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1] };
    h.hybrid!.bbWeeks = [createBlank('bb').bb!.weeks[0]];
    h.hybrid!.weeksOverride = 1;
    const snap = JSON.stringify(h);

    const delta = prepApplyDelta(h, validResult);
    expect(delta).not.toBeNull();
    expect(delta!.target).toBe('hybrid');
    expect(delta!.weeksBefore).toBe(1);
    expect(delta!.weeksAfter).toBe(validResult.bbPlan.weeks.length);
    expect(delta!.sessionsBefore).toBe(h.hybrid!.bbWeeks[0].sessions.length);
    expect(delta!.blocksBefore).toBe(0);
    expect(delta!.blocksAfter).toBeGreaterThan(0);
    expect(delta!.phases.length).toBeGreaterThan(0);
    expect(JSON.stringify(h)).toBe(snap);

    const embedded = JSON.parse(snap) as UserProgram;
    embedded.hybrid!.plInBbWeeks = true;
    expect(prepApplyDelta(embedded, validResult)).toBeNull();

    const pl = createBlank('pl');
    expect(prepApplyDelta(pl, validResult)).toBeNull();
  });
});

describe('Варианты Prep-плана — storage / defensive parse / лимит', () => {
  const form: Record<string, unknown> = {
    category: 'mens_physique',
    sex: 'male',
    showDate: '2027-05-01',
    weeks: 10,
    taperWeeks: 2,
    accentMuscles: ['shoulders', 'back'],
    minimalMuscles: ['quads', 'arms'],
    minimalMode: 'reduce_direct_to_floor',
    prepVolumeStrategy: 'balanced',
    prepDeloadEvery: 5,
    weightKg: 82,
    bodyFatPct: '14',
    enhanced: false,
    seasonMode: false,
    unknownField: 'ignored',
  };

  it('ключ storage зарегистрирован; пустой storage → []', () => {
    expect(MANUAL_PREP_VARIANTS_KEY).toBe('he_manual_prep_variants_v1');
    expect(loadManualPrepVariants()).toEqual([]);
  });

  it('save/load/delete: id/createdAt/форма (только известные поля)/соревнования, вход не мутирован', () => {
    const comps: ContestEventEntry[] = [{ id: 'c1', name: 'Весна', date: '2027-05-01', priority: 'A' }];
    const formSnap = JSON.stringify({ ...form, comps });
    const res = saveManualPrepVariant({ name: '  Весна 2027  ', form, competitions: comps });
    expect(res.ok).toBe(true);
    expect(res.variants).toHaveLength(1);
    expect(res.variant?.id).toMatch(/^prepvar_/);
    expect(res.variant?.name).toBe('Весна 2027');
    expect(res.variant?.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(res.variant?.form.weeks).toBe(10);
    expect(res.variant?.form.unknownField).toBeUndefined();
    expect(res.variant?.competitions).toEqual(comps);
    expect(res.variant?.competitions).not.toBe(comps);
    expect(JSON.stringify({ ...form, comps })).toBe(formSnap);

    const loaded = loadManualPrepVariants();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe(res.variant!.id);
    expect(loaded[0].name).toBe('Весна 2027');
    expect(loaded[0].form).toEqual(res.variant!.form);

    const del = deleteManualPrepVariant(res.variant!.id);
    expect(del.ok).toBe(true);
    expect(del.variants).toEqual([]);
    expect(loadManualPrepVariants()).toEqual([]);
    // удаление неизвестного id — идемпотентно
    expect(deleteManualPrepVariant('nope').ok).toBe(true);
  });

  it('пустое имя → ok:false без записи; лимит MAX — вытесняется самый старый', () => {
    const empty = saveManualPrepVariant({ name: '   ', form });
    expect(empty.ok).toBe(false);
    expect(empty.error).toContain('имя');
    expect(localStorage.getItem(MANUAL_PREP_VARIANTS_KEY)).toBeNull();

    for (let i = 1; i <= MAX_MANUAL_PREP_VARIANTS + 1; i += 1) {
      const res = saveManualPrepVariant({ name: `V${i}`, form: { ...form, weeks: 6 + (i % 3) } });
      expect(res.ok).toBe(true);
      expect(res.variants.length).toBeLessThanOrEqual(MAX_MANUAL_PREP_VARIANTS);
    }
    const loaded = loadManualPrepVariants();
    expect(loaded.map((v) => v.name)).toEqual(['V2', 'V3', 'V4', 'V5', 'V6']);
    expect(new Set(loaded.map((v) => v.id)).size).toBe(5);
  });

  it('битый JSON и мусорные записи игнорируются; валидные подчищаются', () => {
    localStorage.setItem(MANUAL_PREP_VARIANTS_KEY, '{broken json');
    expect(loadManualPrepVariants()).toEqual([]);

    localStorage.setItem(
      MANUAL_PREP_VARIANTS_KEY,
      JSON.stringify([
        {
          id: 'v-good',
          name: ' Good ',
          createdAt: '2026-01-02T00:00:00.000Z',
          form: { weeks: 8, showDate: '2027-05-01' },
          competitions: [
            { id: 'c1', name: 'Cup', date: '2027-05-01', priority: 'A' },
            { id: 'bad', name: '', date: 'x' },
            null,
          ],
        },
        null,
        { id: '', name: 'NoId' },
        { id: 'v-form', name: 'BadForm', createdAt: 123, form: 'oops', competitions: 'nope' },
      ]),
    );
    const list = loadManualPrepVariants();
    expect(list).toHaveLength(2);
    expect(list[0].name).toBe('Good');
    expect(list[0].competitions).toEqual([{ id: 'c1', name: 'Cup', date: '2027-05-01', priority: 'A' }]);
    expect(list[1].id).toBe('v-form');
    expect(list[1].form).toEqual({});
    expect(list[1].competitions).toEqual([]);

    // после битого JSON сохранение снова работает (перезапись)
    localStorage.setItem(MANUAL_PREP_VARIANTS_KEY, '{broken');
    const res = saveManualPrepVariant({ name: 'After corrupt', form });
    expect(res.ok).toBe(true);
    expect(loadManualPrepVariants().map((v) => v.name)).toEqual(['After corrupt']);
  });

  it('ошибка хранилища (setItem бросает) → ok:false с ошибкой, список не подменяется', () => {
    const first = saveManualPrepVariant({ name: 'Base', form });
    expect(first.ok).toBe(true);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      const res = saveManualPrepVariant({ name: 'New', form });
      expect(res.ok).toBe(false);
      expect(res.error).toBeTruthy();
      expect(res.variants.map((v) => v.name)).toEqual(['Base']);
      const del = deleteManualPrepVariant(first.variant!.id);
      expect(del.ok).toBe(false);
      expect(del.variants.map((v) => v.name)).toEqual(['Base']);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('sanitizeManualPrepVariantForm / competitions — валидация полей', () => {
  const fallback: ManualPrepVariantFormValues = {
    category: 'mens_physique',
    sex: 'male',
    showDate: '2027-03-01',
    weeks: 8,
    taperWeeks: 2,
    accentMuscles: ['shoulders'],
    minimalMuscles: ['quads'],
    minimalMode: 'reduce_direct_to_floor',
    prepVolumeStrategy: 'balanced',
    prepDeloadEvery: 5,
    weightKg: 80,
    bodyFatPct: '',
    enhanced: false,
    seasonMode: false,
  };

  it('валидные поля восстанавливаются, неизвестные игнорируются, битые → fallback', () => {
    const out = sanitizeManualPrepVariantForm(
      {
        sex: 'female',
        category: 'bikini',
        weeks: 9,
        taperWeeks: 30,
        accentMuscles: ['glutes', 'bogus', 'glutes'],
        minimalMuscles: 'nope',
        minimalMode: 'remove_direct_when_indirect_covers_floor',
        prepVolumeStrategy: 'gentle',
        prepDeloadEvery: 6,
        weightKg: 55,
        bodyFatPct: '20,5',
        enhanced: true,
        seasonMode: true,
        showDate: '2027-05-01',
        hacked: 'x',
      },
      fallback,
    );
    expect(out).toEqual({
      category: 'bikini',
      sex: 'female',
      showDate: '2027-05-01',
      weeks: 9,
      taperWeeks: 2, // 30 вне 1-4 → fallback 2
      accentMuscles: ['glutes'],
      minimalMuscles: ['quads'],
      minimalMode: 'remove_direct_when_indirect_covers_floor',
      prepVolumeStrategy: 'gentle',
      prepDeloadEvery: 6,
      weightKg: 55,
      bodyFatPct: '20.5',
      enhanced: true,
      seasonMode: true,
    });
    expect((out as any).hacked).toBeUndefined();
  });

  it('битые значения: категория не подходит полу, недели/тап/вес/жир/флаги → fallback или безопасные', () => {
    const out = sanitizeManualPrepVariantForm(
      {
        sex: 'male',
        category: 'bikini',
        weeks: 'oops',
        taperWeeks: 0,
        accentMuscles: ['nope'],
        minimalMuscles: [123],
        minimalMode: 'bad',
        prepVolumeStrategy: 'zigzag',
        prepDeloadEvery: 3,
        weightKg: 999,
        bodyFatPct: '99',
        enhanced: 'yes',
        seasonMode: 0,
        showDate: 'not-a-date',
      },
      fallback,
    );
    expect(out.sex).toBe('male');
    expect(out.category).toBe('mens_physique');
    expect(out.weeks).toBe(8);
    expect(out.taperWeeks).toBe(2);
    expect(out.accentMuscles).toEqual([]);
    expect(out.minimalMuscles).toEqual([]);
    expect(out.minimalMode).toBe('none');
    expect(out.prepVolumeStrategy).toBe('balanced');
    expect(out.prepDeloadEvery).toBe(5);
    expect(out.weightKg).toBe(80);
    expect(out.bodyFatPct).toBe('');
    expect(out.enhanced).toBe(false);
    expect(out.seasonMode).toBe(false);
    expect(out.showDate).toBe('2027-03-01');

    // недели/тапер: валидные, но противоречивые (weeks 4, taper 4) → тапер ужимается до weeks-2
    const clamped = sanitizeManualPrepVariantForm({ weeks: 4, taperWeeks: 4 }, fallback);
    expect(clamped.weeks).toBe(4);
    expect(clamped.taperWeeks).toBe(2);
    expect(validateManualPrepConfig(base({ weeks: clamped.weeks, taperWeeks: clamped.taperWeeks })).ok).toBe(true);

    // пустой bodyFatPct — валидное «не указано», не подменяется fallback'ом
    const cleared = sanitizeManualPrepVariantForm({ bodyFatPct: '' }, { ...fallback, bodyFatPct: '15' });
    expect(cleared.bodyFatPct).toBe('');
  });

  it('competitions: фильтр битых, приоритет по умолчанию B, id-фолбэк, лимит 3', () => {
    const out = sanitizeManualPrepVariantCompetitions([
      { id: 'c1', name: '  Весна ', date: '2027-03-01', priority: 'A' },
      { name: 'Без id', date: '2027-04-01', priority: 'X' },
      { id: 'bad-date', name: 'Битая дата', date: '01.04.2027' },
      { id: 'empty', name: '', date: '2027-05-01' },
      null,
      { id: 'c4', name: 'Четвёртый', date: '2027-06-01', priority: 'C' },
      { id: 'c5', name: 'Пятый', date: '2027-07-01' },
    ]);
    expect(out).toEqual([
      { id: 'c1', name: 'Весна', date: '2027-03-01', priority: 'A' },
      { id: 'comp_2', name: 'Без id', date: '2027-04-01', priority: 'B' },
      { id: 'c4', name: 'Четвёртый', date: '2027-06-01', priority: 'C' },
    ]);
    expect(sanitizeManualPrepVariantCompetitions('nope')).toEqual([]);
  });

  it('competitions: дубли/коллизии id → уникальные comp_N, явные id сохраняются', () => {
    // дубль явного id: второй экземпляр получает следующий свободный comp_N
    expect(
      sanitizeManualPrepVariantCompetitions([
        { id: 'comp_1', name: 'Первый', date: '2027-03-01', priority: 'A' },
        { id: 'comp_1', name: 'Второй', date: '2027-04-01', priority: 'B' },
      ]).map((c) => c.id),
    ).toEqual(['comp_1', 'comp_2']);

    // пропуск id не занимает явный id, идущий дальше в списке
    expect(
      sanitizeManualPrepVariantCompetitions([
        { name: 'Без id', date: '2027-03-01', priority: 'B' },
        { id: 'comp_1', name: 'Явный', date: '2027-04-01', priority: 'A' },
      ]).map((c) => c.id),
    ).toEqual(['comp_2', 'comp_1']);

    // явный comp_2 + пропуск id → следующий свободный comp_3
    expect(
      sanitizeManualPrepVariantCompetitions([
        { id: 'comp_2', name: 'Явный', date: '2027-03-01', priority: 'B' },
        { name: 'Без id', date: '2027-04-01', priority: 'C' },
      ]).map((c) => c.id),
    ).toEqual(['comp_2', 'comp_3']);

    // смесь дублей и пропусков → все id уникальны
    const out = sanitizeManualPrepVariantCompetitions([
      { id: 'comp_1', name: 'A', date: '2027-03-01' },
      { name: 'B', date: '2027-04-01' },
      { id: 'comp_1', name: 'C', date: '2027-05-01' },
    ]);
    expect(out).toHaveLength(3);
    expect(new Set(out.map((c) => c.id)).size).toBe(3);
    expect(out.map((c) => c.id)).toEqual(['comp_1', 'comp_2', 'comp_3']);
  });
});

describe('Экспорт Prep-плана: JSON / ICS / печать', () => {
  const meta = {
    programId: 'prog/1 <x>',
    programTitle: '<script>alert("x")</script>',
    seasonLabel: 'Сезон <b>',
    exportedAt: '2026-12-20T10:00:00.000Z',
  };

  it('JSON: структурированный снимок v1 без функций/циклов; экспорт-поля и блоки результата', () => {
    const json = buildManualPrepJson(validResult, meta);
    const obj = JSON.parse(json);
    expect(obj.kind).toBe('manual-prep-plan');
    expect(obj.version).toBe(1);
    expect(obj.exportedAt).toBe('2026-12-20T10:00:00.000Z');
    expect(obj.programId).toBe('prog/1 <x>');
    expect(obj.programTitle).toBe(meta.programTitle);
    expect(obj.seasonLabel).toBe('Сезон <b>');
    expect(obj.result.config.category).toBe('mens_physique');
    expect(obj.result.config.weeks).toBe(8);
    expect(Array.isArray(obj.result.phases)).toBe(true);
    expect(obj.result.phases.length).toBeGreaterThan(0);
    expect(obj.result.volumePlan.phases.length).toBeGreaterThan(0);
    expect(Array.isArray(obj.result.warnings)).toBe(true);
    expect(Array.isArray(obj.result.rationale)).toBe(true);
    expect(obj.result.summary.showDate).toBe('2027-03-01');
    expect(obj.result.summary.totalWeeks).toBe(8);
    expect(obj.result.summary.posing).toBeTruthy();
    expect(obj.result.prepPlan.id).toBe(validResult.prepPlan.id);
    expect(obj.result.prepPlan.preparation.weeks).toBe(validResult.prepPlan.preparation.weeks);
    expect(obj.result.prepPlan.phases.length).toBe(validResult.prepPlan.phases.length);
    expect(() => JSON.stringify(obj)).not.toThrow();
    expect(typeof obj.result.config).toBe('object');
    // программы/UI-поля не протекают
    expect(json).not.toContain('function');
  });

  it('JSON: без meta — exportedAt ISO, programId null', () => {
    const obj = JSON.parse(buildManualPrepJson(validResult));
    expect(obj.exportedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(obj.programId).toBeNull();
    expect(obj.programTitle).toBeNull();
    expect(obj.seasonLabel).toBeNull();
  });

  it('ICS: CRLF, детерминированные UID, all-day события старта/фаз/тапера/шоу, экранирование', () => {
    const icsMeta = {
      programId: 'prog/1 <x>',
      programTitle: 'Кубок; "Весна", 2027\nстрока',
      seasonLabel: 'Сезон; A, B',
      exportedAt: '2026-12-20T10:00:00.000Z',
    };
    const a = buildManualPrepIcs(validResult, icsMeta);
    const b = buildManualPrepIcs(validResult, icsMeta);
    expect(a).toBe(b);
    expect(a.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(a.endsWith('END:VCALENDAR')).toBe(true);
    expect(a.replace(/\r\n/g, '')).not.toContain('\n');
    expect(a).toContain('DTSTAMP:20261220T100000Z');
    expect(a).toContain('PRODID:-//BodyBuildHealth//ManualPrep//RU');

    const unfolded = a.replace(/\r\n[ \t]/g, '');
    const events = unfolded.split('BEGIN:VEVENT').slice(1);
    expect(events.length).toBeGreaterThan(3);
    const uids = unfolded.match(/^UID:.+$/gm) || [];
    expect(new Set(uids).size).toBe(uids.length);

    const startEv = events.find((e) => e.includes('-start-'))!;
    expect(startEv).toBeTruthy();
    expect(startEv).toContain('UID:manual-prep-prog_1__x_-start-');
    expect(startEv).toContain('SUMMARY:🏁 Старт подготовки');
    expect(startEv).toContain(`DTSTART;VALUE=DATE:${validResult.prepPlan.preparation.startDate.replace(/-/g, '')}`);
    expect(startEv).toContain('DTEND;VALUE=DATE:');
    expect(startEv).toContain('\\;');
    expect(startEv).toContain('\\,');
    expect(startEv).toContain('\\n');

    const taperEv = events.find((e) => e.includes('-phase-taper-'))!;
    expect(taperEv).toBeTruthy();
    expect(taperEv).toContain('SUMMARY:🏁 Taper');
    const taperPhase = validResult.phases.find((p) => p.key === 'taper')!;
    expect(taperEv).toContain(`DTSTART;VALUE=DATE:${taperPhase.dateStart.replace(/-/g, '')}`);
    expect(taperEv).toContain(`DTEND;VALUE=DATE:${isoAddDaysForTest(taperPhase.dateEnd, 1).replace(/-/g, '')}`);

    const showEv = events.find((e) => e.includes('-show-'))!;
    expect(showEv).toBeTruthy();
    const showYmd = validResult.prepPlan.showDate.replace(/-/g, '');
    expect(showEv).toContain(`UID:manual-prep-prog_1__x_-show-${showYmd}@bodybuildhealth`);
    expect(showEv).toContain(`DTSTART;VALUE=DATE:${showYmd}`);
    expect(showEv).toContain(
      `DTEND;VALUE=DATE:${isoAddDaysForTest(validResult.prepPlan.showDate, 1).replace(/-/g, '')}`,
    );
    expect(showEv).toContain('SUMMARY:🎬 День шоу');
    // show_day не дублируется как фаза
    expect(events.some((e) => e.includes('-phase-show_day-'))).toBe(false);
    expect(events.filter((e) => e.includes('-show-')).length).toBe(1);
  });

  it('ICS: длинный programId складывается по 75 октетов (UID), icsUnfold возвращает полный UID', () => {
    const longId = 'p'.repeat(80);
    const ics = buildManualPrepIcs(validResult, {
      programId: longId,
      exportedAt: '2026-12-20T10:00:00.000Z',
    });
    // Все физические строки (включая продолжения с ведущим пробелом) ≤ 75 октетов UTF-8.
    const physical = ics.split('\r\n');
    expect(physical.length).toBeGreaterThan(20);
    for (const line of physical) {
      expect(Buffer.byteLength(line, 'utf8'), line).toBeLessThanOrEqual(75);
    }
    // UID длиннее 75 байт — значит, он реально сложен с CRLF+пробел.
    expect(ics).toContain('\r\n ');

    const unfolded = icsUnfold(ics);
    const uids = unfolded.match(/^UID:.+$/gm) || [];
    expect(uids.length).toBeGreaterThan(3);
    const expectedBase = `UID:manual-prep-${'p'.repeat(64)}-`;
    for (const uid of uids) {
      expect(uid.startsWith(expectedBase)).toBe(true);
      expect(uid.endsWith('@bodybuildhealth')).toBe(true);
    }
    expect(new Set(uids).size).toBe(uids.length);
    const showYmd = validResult.prepPlan.showDate.replace(/-/g, '');
    expect(uids).toContain(`${expectedBase}show-${showYmd}@bodybuildhealth`);
  });

  it('HTML печати: экранирует пользовательский текст, содержит фазы/объём/позирование/дисклеймер', () => {
    const html = buildManualPrepPrintHtml(validResult, meta);
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('Сезон &lt;b&gt;');
    expect(html).toContain('Men&#39;s Physique');
    expect(html).toContain('2027-03-01');
    expect(html).toContain('Taper');
    expect(html).toContain('Peak week');
    expect(html).toContain('Объём подготовки');
    expect(html).toContain('Позирование');
    expect(html).toContain('2026-12-20T10:00:00.000Z');
    expect(html).toContain('Расчёт не заменяет работу с врачом и тренером');
    expect(html).toContain('</body></html>');
  });
});

function isoAddDaysForTest(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}
