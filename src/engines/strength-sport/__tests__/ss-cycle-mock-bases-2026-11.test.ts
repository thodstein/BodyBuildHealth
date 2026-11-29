/**
 * ss-cycle-mock-bases-2026-11.test.ts — аудит ТА-планировщика (интернет-циклы):
 * 1) mock-недели из meta дают реальную mock-сессию 3+3 (замена последнего дня),
 *    уже размеченные заявки (comp-12) не дублируются;
 * 2) одиночная сборка сообщает эффективную частоту sessionsPerWeekMax;
 * 3) ТА-тяги pause_pull/deficit_pull без явной base — предупреждение.
 */
import { describe, it, expect } from 'vitest';
import { SS_TA_COMPLETE_12 } from '../../../data/ss-cycles/ss-ta-complete-12';
import { SS_TA_COMP_12 } from '../../../data/ss-cycles/ss-ta-comp-12';
import { SS_SM_START_12 } from '../../../data/ss-cycles/ss-sm-start-12';
import { SS_SM_PEAK_8 } from '../../../data/ss-cycles/ss-sm-peak-8';
import { SS_TA_TAPER_2 } from '../../../data/ss-cycles/ss-ta-taper-2';
import type { SSCycleTemplate } from '../../../data/ss-cycles/ss-types';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';

const WM = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
} as any;

const inputFor = (mode: string, over: any = {}) =>
  ({
    mode,
    goal: 'strength',
    level: 'intermediate',
    weeks: 12,
    daysPerWeek: 5,
    workMax: WM,
    equipment: ['barbell', 'other'],
    ...over,
  }) as any;

describe('mock-недели: реальная mock-сессия 3+3', () => {
  it('complete-12: нед.11 — mock_meet с 3+3, веса = plan.mockMeet, разминка до opener', () => {
    const plan = buildSSCyclePlan(
      SS_TA_COMPLETE_12,
      inputFor('weightlifting', { weeks: 12, daysPerWeek: 5, startDate: '2026-09-01' }),
      { cycleMode: 'faithful' },
    );
    expect(plan.mockMeet).not.toBeNull();
    const week = plan.weeksData[10];
    const mock = week.sessions.find((s) => s.sessionTag === 'mock_meet');
    expect(mock).toBeTruthy();
    expect(mock!.exercises.length).toBe(2);
    expect(mock!.character).toBe('тяж');
    expect(mock!.focus).toMatch(/Mock-старт 3\+3/);
    expect(mock!.durationMin).toBe(90);
    expect(mock!.date).toBeTruthy();

    const sn = mock!.exercises.find((e) => e.id === 'snatch')!;
    const cj = mock!.exercises.find((e) => e.id === 'clean_and_jerk')!;
    expect(sn.name).toMatch(/mock-заявка/i);
    expect(cj.name).toMatch(/mock-заявка/i);
    expect(sn.workSets.map((s) => s.weight)).toEqual(plan.mockMeet!.snatch);
    expect(cj.workSets.map((s) => s.weight)).toEqual(plan.mockMeet!.cleanJerk);

    for (const e of [sn, cj]) {
      expect(e.sets).toBe(e.workSets.length);
      expect(e.workSets.length).toBe(3);
      for (const ws of e.workSets) {
        expect(ws.reps).toBe(1);
        expect(ws.rir).toBe(1);
        expect(ws.pct).toBeGreaterThan(0);
      }
      expect((e.warmupSets || []).length).toBeGreaterThan(0);
    }

    // Замена, а не добавление: в mock-неделе столько же сессий, сколько дней в шаблоне.
    expect(week.sessions.length).toBe(SS_TA_COMPLETE_12.weeks[10].length);
    expect(mock!.day).toBe(week.sessions.length);
    expect(plan.rationale.join(' ')).toMatch(/Mock-неделя 11/);
  });

  it('complete-12: totalSets/totalTonnage недели пересчитаны с mock-сессией', () => {
    const plan = buildSSCyclePlan(SS_TA_COMPLETE_12, inputFor('weightlifting'), { cycleMode: 'faithful' });
    const week = plan.weeksData[10];
    const sets = week.sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + e.sets, 0), 0);
    const tonnage = week.sessions.reduce(
      (a, s) => a + s.exercises.reduce((x, e) => x + e.workSets.reduce((q, ws) => q + ws.weight * ws.reps, 0), 0),
      0,
    );
    expect(week.totalSets).toBe(sets);
    expect(week.totalTonnage).toBe(tonnage);
  });

  it('comp-12: явная разметка заявок сохраняется — mock_meet не добавлен', () => {
    const plan = buildSSCyclePlan(SS_TA_COMP_12, inputFor('weightlifting'), { cycleMode: 'faithful' });
    expect(plan.mockMeet).not.toBeNull();
    expect(plan.weeksData.some((w) => w.sessions.some((s) => s.sessionTag === 'mock_meet'))).toBe(false);
    // Явные заявки нед.12 остались на месте (opener/2-й/3-й).
    const snatchDay = plan.weeksData[11].sessions.find((s) => s.sessionTag === 'snatch_day')!;
    const snatch = snatchDay.exercises.find((e) => e.id === 'snatch')!;
    expect(snatch.name).not.toMatch(/mock-заявка/i);
    expect(snatch.workSets.map((s) => s.pct)).toEqual([92, 97, 102]);
    expect(snatch.workSets.map((s) => s.weight)).toEqual(plan.mockMeet!.snatch);
    const cjDay = plan.weeksData[11].sessions.find((s) => s.sessionTag === 'clean_day')!;
    const cj = cjDay.exercises.find((e) => e.id === 'clean_and_jerk')!;
    expect(cj.workSets.map((s) => s.weight)).toEqual(plan.mockMeet!.cleanJerk);
  });
});

describe('частота: sessionsPerWeekMax в inputSnapshot', () => {
  it('sm-start-12 (3→4): snapshot.daysPerWeek = 4, не 3', () => {
    const plan = buildSSCyclePlan(
      SS_SM_START_12,
      inputFor('strongman', { weeks: 12, daysPerWeek: SS_SM_START_12.meta.sessionsPerWeek }),
      { cycleMode: 'faithful' },
    );
    expect(plan.inputSnapshot!.daysPerWeek).toBe(4);
  });
});

describe('ТА-тяги без явной base', () => {
  const synthPull = (base?: string): SSCycleTemplate => {
    const exercises: any[] = [
      { id: 'snatch', name: 'Рывок', group: 'olympic', sets: [{ pct: 0.8, reps: 2, sets: 3 }] },
      {
        id: 'pause_pull',
        name: 'Тяга рывковая с паузой',
        group: 'olympic',
        sets: [{ pct: 0.9, reps: 3, sets: 3 }],
        ...(base ? { base } : {}),
      },
    ];
    const week = [{ tag: 'pull_day', character: 'тяж' as const, exercises }];
    return {
      meta: {
        id: `synth-pull-${base || 'no-base'}`,
        title: 'Синтетика: тяга без base',
        mode: 'weightlifting',
        weeks: 2,
        sessionsPerWeek: 1,
        level: ['intermediate'],
        period: 'base',
        equipment: ['barbell'],
        description: 'Синтетический шаблон для проверки base у ТА-тяг.',
        howItWorks: 'Одна тяга в неделе, без явной base.',
        conditions: ['—'],
      },
      week1: week,
      weeks: [week, week],
    } as SSCycleTemplate;
  };

  it('без base — предупреждение один раз, вес не меняется', () => {
    const plan = buildSSCyclePlan(synthPull(), inputFor('weightlifting', { weeks: 2, daysPerWeek: 1 }), {
      cycleMode: 'faithful',
    });
    const warns = plan.validation!.warnings.filter((w) => /pause_pull/.test(w) && /нет явной base/.test(w));
    expect(warns.length).toBe(1);
    expect(warns[0]).toMatch(/вес считается от становой/);
  });

  it('с base:"snatch" — предупреждения нет', () => {
    const plan = buildSSCyclePlan(synthPull('snatch'), inputFor('weightlifting', { weeks: 2, daysPerWeek: 1 }), {
      cycleMode: 'faithful',
    });
    expect(plan.validation!.warnings.some((w) => /нет явной base/.test(w))).toBe(false);
  });
});


describe('дат-тейпер поверх шаблонного', () => {
  it('comp-12: предупреждение о двойном срезе', () => {
    const plan = buildSSCyclePlan(
      SS_TA_TAPER_2,
      inputFor('weightlifting', { goal: 'peaking', competitionDate: '2026-01-19', startDate: '2026-01-05' }),
      { cycleMode: 'faithful' },
    );
    expect(plan.validation?.warnings.some((w) => w.includes('двойной'))).toBe(true);
  });
});


describe('mock: дат-тейпер и режимы', () => {
  it('comp-12 с датой: explicit mock не режется дат-тейпером (3 попытки, 92/97/102)', () => {
    const plan = buildSSCyclePlan(
      SS_TA_COMP_12,
      inputFor('weightlifting', { goal: 'peaking', competitionDate: '2026-03-30', startDate: '2026-01-05' }),
      { cycleMode: 'faithful' },
    );
    const snatchDay = plan.weeksData[11].sessions.find((s) => s.sessionTag === 'snatch_day')!;
    const snatch = snatchDay.exercises.find((e) => e.id === 'snatch')!;
    expect(snatch.workSets).toHaveLength(3);
    expect(snatch.workSets.map((s) => s.pct)).toEqual([92, 97, 102]);
  });

  it('strongman mock-неделя не получает IWF plan.mockMeet', () => {
    const plan = buildSSCyclePlan(
      SS_SM_PEAK_8,
      inputFor('strongman', { weeks: 8, daysPerWeek: 4, workMax: { ...WM, snatch: 80, cleanJerk: 100 } }),
      { cycleMode: 'faithful' },
    );
    expect(plan.mockMeet).toBeFalsy();
  });
});
