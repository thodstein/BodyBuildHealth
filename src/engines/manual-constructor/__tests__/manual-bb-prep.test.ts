/**
 * manual-bb-prep.test.ts — адаптер Prep-цикла/сезона в ручной контур (BB/hybrid):
 * дефолты из профиля, валидация без throw, сборка цикла/сезона, конвертация в UserProgram,
 * сохранение метаданных/PL-части гибрида, отсутствие записи в storage.
 */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
} from '../manual-bb-prep.engine';
import { createBlank, validateProgram } from '../../user-program/program-store';
import { DEFAULT_WORKMAX } from '../../bb/bb-builder.engine';
import type { PrepCycleConfig, PrepCycleResult, PrepSeasonConfig } from '../../bb/bb-prep-cycle.engine';
import type { ContestEventEntry } from '../../bb/bb-contest-prep.engine';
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
    expect(res!.ok).toBe(false);
    if (!res!.ok) {
      expect(res!.errors.join(' ')).toContain('4-26');
      expect(Array.isArray(res!.warnings)).toBe(true);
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
    expect(res!.ok).toBe(false);
    if (!res!.ok) {
      expect(res!.errors.join(' ')).toContain('соревнование');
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
