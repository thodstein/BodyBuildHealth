/**
 * ta-content-methodology-2026-12.test.ts — контент-слой «что / зачем / почему»
 * для ТА/стронга: полнота exerciseWhy по пулу и циклам, ключевые семейства,
 * методика по режимам и встраивание секций в печать (с экранированием).
 */
import { describe, it, expect } from 'vitest';
import { exerciseWhy, exerciseWhyText } from '../strength-sport-exercise-why';
import { taMethodologyRows } from '../strength-sport-ta-methodology';
import { SS_EX_META } from '../strength-sport-pool.engine';
import { SS_CYCLES } from '../../../data/ss-cycles/ss-cycle-index';
import {
  buildExerciseWhySection,
  buildMethodologySection,
  buildStrengthCsv,
  buildStrengthPrintHtml,
} from '../strength-sport-export';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportWeek,
} from '../strength-sport.types';

const WHY_FIELDS = ['what', 'why', 'technique', 'mistakes', 'order', 'progression', 'source', 'familyLabel'] as const;

function allIds(): string[] {
  const ids = new Set<string>(Object.keys(SS_EX_META));
  for (const cycle of SS_CYCLES) {
    for (const days of [cycle.week1, ...cycle.weeks]) {
      for (const day of days || []) {
        for (const ex of day.exercises || []) {
          if (ex?.id) ids.add(ex.id);
        }
      }
    }
  }
  return Array.from(ids);
}

function makeExercise(id: string, name: string): StrengthSportExercise {
  return {
    id,
    name,
    group: 'olympic',
    pattern: 'snatch',
    role: 'primary',
    character: 'тяж',
    sets: 3,
    reps: '3',
    rir: 2,
    weight: 60,
    workSets: [{ weight: 60, reps: 3, rir: 2, pct: 75 }],
    tempo: '',
    restSeconds: 120,
    comment: '',
  };
}

function makePlan(weeksData: StrengthSportWeek[]): StrengthSportPlan {
  const input = {
    mode: 'weightlifting' as const,
    goal: 'strength' as const,
    level: 'intermediate' as const,
    weeks: weeksData.length,
    daysPerWeek: 1,
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
  };
  return {
    id: 'ta-content-2026-12',
    mode: input.mode,
    goal: input.goal,
    level: input.level,
    weeks: input.weeks,
    patternId: 'content-2026-12',
    weeksData,
    workMax: input.workMax,
    rationale: ['test'],
    inputSnapshot: input,
  };
}

const EVIL_NAME = 'Присед <script>alert(1)</script>';

function makeSession(exercises: StrengthSportExercise[]): StrengthSportSession {
  return {
    day: 1,
    week: 1,
    sessionTag: 'snatch_day',
    character: 'тяж',
    exercises,
  };
}

const PLAN = makePlan([
  {
    week: 1,
    phase: 'accumulation',
    totalSets: 6,
    deload: false,
    taper: false,
    sessions: [
      makeSession([
        makeExercise('snatch', 'Рывок'),
        makeExercise('back_squat', EVIL_NAME),
        makeExercise('snatch', 'Рывок'),
      ]),
    ],
  },
]);

describe('exerciseWhy: полнота контент-слоя', () => {
  it('все ключи SS_EX_META и id из SS_CYCLES покрыты, поля непустые, id = 121', () => {
    const ids = allIds();
    expect(ids.length).toBe(121);
    const missing: string[] = [];
    const incomplete: string[] = [];
    for (const id of ids) {
      const w = exerciseWhy(id);
      if (!w) {
        missing.push(id);
        continue;
      }
      for (const field of WHY_FIELDS) {
        if (!String(w[field] || '').trim()) incomplete.push(`${id}.${field}`);
      }
    }
    expect(missing).toEqual([]);
    expect(incomplete).toEqual([]);
  });

  it('ключевые id: семейства и источники', () => {
    expect(exerciseWhy('snatch')?.family).toBe('classic');
    expect(exerciseWhy('clean_and_jerk')?.family).toBe('classic');
    expect(exerciseWhy('snatch_pull')?.family).toBe('pull');
    expect(exerciseWhy('clean_pull')?.family).toBe('pull');
    expect(exerciseWhy('snatch_pull')?.source).toContain('Everett');
    expect(exerciseWhy('snatch_pull')?.source).toContain('Zecchin');
    expect(exerciseWhy('clean_pull')?.source).toContain('Everett');
    expect(exerciseWhy('clean_pull')?.source).toContain('Zecchin');
    expect(exerciseWhy('back_squat')?.family).toBe('squat');
    expect(exerciseWhy('overhead_squat_v2')?.family).toBe('squat');
    expect(exerciseWhy('tire_flip')?.family).toBe('strongman');
    expect(exerciseWhy('tire_flip')?.source).toContain('Winwood');
    expect(exerciseWhy('kettlebell_swing')?.family).toBe('conditioning');
    expect(exerciseWhy('box_jump')?.family).toBe('conditioning');
    expect(exerciseWhy('kettlebell_swing')?.family).not.toBe('strongman');
    expect(exerciseWhy('box_jump')?.family).not.toBe('strongman');
  });

  it('спорные id не перехватываются подстроками (squat/press/raise/pull)', () => {
    const expected: Record<string, string> = {
      front_squat_clean_grip: 'squat',
      face_pull: 'press',
      pullup: 'press',
      leg_press: 'accessory',
      calf_raise: 'accessory',
      hanging_leg_raise: 'accessory',
      good_morning: 'deadlift',
      deadlift: 'deadlift',
      rdl: 'deadlift',
      sumo_dl: 'deadlift',
      deficit_pull: 'deadlift',
      pause_pull: 'deadlift',
      snatch_pull: 'pull',
      clean_pull: 'pull',
      deadlift_max: 'strongman',
      axle_deadlift: 'strongman',
      car_deadlift_18: 'strongman',
      kettlebell_swing: 'conditioning',
      box_jump: 'conditioning',
    };
    for (const [id, fam] of Object.entries(expected)) {
      expect(exerciseWhy(id)?.family, id).toBe(fam);
    }
    // Семейство становая/RDL не обещает «90–110% классики» (это для тяг классики).
    expect(exerciseWhy('deadlift')?.progression).not.toContain('классики');
    expect(exerciseWhy('deadlift')?.source).not.toContain('Zecchin');
  });

  it('неизвестный id — честный null/пустая строка; известный — текст с «Зачем»', () => {
    expect(exerciseWhy('unknown_id_xyz')).toBeNull();
    expect(exerciseWhyText('unknown_id_xyz')).toBe('');
    expect(exerciseWhyText('snatch')).toContain('Зачем');
  });
});

describe('taMethodologyRows: строки методики по режимам', () => {
  it('без mode и weightlifting: непустые строки, полные поля, без strongman-строки', () => {
    for (const rows of [taMethodologyRows(), taMethodologyRows('weightlifting')]) {
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.some((r) => r.id === 'strongman')).toBe(false);
      for (const r of rows) {
        expect(r.title.trim(), `${r.id}.title`).not.toBe('');
        expect(r.body.trim(), `${r.id}.body`).not.toBe('');
        expect(r.source.trim(), `${r.id}.source`).not.toBe('');
      }
    }
  });

  it('strongman и hybrid содержат строку strongman', () => {
    expect(taMethodologyRows('strongman').some((r) => r.id === 'strongman')).toBe(true);
    expect(taMethodologyRows('hybrid').some((r) => r.id === 'strongman')).toBe(true);
  });
});

describe('печать плана: секции «что / зачем / почему» и методика', () => {
  it('buildStrengthPrintHtml содержит методику и «зачем» рывка', () => {
    const html = buildStrengthPrintHtml(PLAN);
    expect(html).toContain('Методика тренинга');
    expect(html).toContain('Что / зачем / почему: упражнения плана');
    expect(html).toContain('Зачем в плане');
    expect(html).toContain(exerciseWhy('snatch')!.why);
    expect(html).toContain('Соревновательное упражнение');
  });

  it('имя упражнения экранировано: сырого <script>alert(1)</script> нет', () => {
    const html = buildStrengthPrintHtml(PLAN);
    expect(html).not.toContain(EVIL_NAME);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('CSV не сломан — 16 колонок в шапке', () => {
    expect(buildStrengthCsv(PLAN).split('\n')[0].split(';').length).toBe(16);
  });

  it('секции: непустые, дедуп по id и порядок первого появления', () => {
    const whySection = buildExerciseWhySection(PLAN);
    expect(whySection.length).toBeGreaterThan(0);
    // уникальные упражнения: snatch + back_squat (дубль snatch не печатается второй раз)
    expect(whySection.match(/Зачем в плане:/g)?.length).toBe(2);
    expect(whySection.indexOf('Рывок')).toBeLessThan(whySection.indexOf('Присед'));
    expect(buildMethodologySection('weightlifting').length).toBeGreaterThan(0);
    expect(buildMethodologySection('weightlifting')).toContain('Методика тренинга');
  });

  it('план без упражнений (и только с неизвестным id) — пустая секция', () => {
    const emptyPlan = makePlan([{ week: 1, phase: 'accumulation', totalSets: 0, sessions: [] }]);
    expect(buildExerciseWhySection(emptyPlan)).toBe('');
    const unknownPlan = makePlan([
      { week: 1, phase: 'accumulation', totalSets: 3, sessions: [makeSession([makeExercise('unknown_id_xyz', 'X')])] },
    ]);
    expect(buildExerciseWhySection(unknownPlan)).toBe('');
  });
});
