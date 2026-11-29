/**
 * Мост «план Стронг+ТА → UserProgram»: сохранение в библиотеку должно проходить
 * по-настоящему, а не только рапортовать успех.
 *
 * Регресс, который закрывает тест: конструктор собирал объект «своей» формы
 * (`weeks[].sessions[].exercises[]`, `direction: 'strength'`), `isUserProgramShape`
 * его отвергал — запись не происходила никогда, при этом UI показывал «экспортировано».
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { buildUserProgramFromStrengthPlan } from '../strength-sport-user-program.engine';
import {
  isUserProgramShape,
  loadUserPrograms,
  trySaveUserProgram,
  validateProgram,
} from '../../user-program/program-store';
import { SS_SESSION_FOCUS } from '../strength-sport-day-types';
import type { StrengthSportPlan } from '../strength-sport.types';

function planFixture(): StrengthSportPlan {
  return {
    id: 'ss_test_1',
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'p1',
    rationale: [],
    workMax: { backSquat: 180, deadlift: 220, overheadPress: 80 },
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'strength_day',
            character: 'тяж',
            focus: 'Присед + тяга + жим',
            durationMin: 75,
            exercises: [
              {
                id: 'back_squat',
                name: 'Присед со штангой',
                group: 'legs',
                pattern: 'squat',
                role: 'primary',
                character: 'тяж',
                sets: 4,
                reps: '5',
                rir: 2,
                weight: 145,
                workSets: [
                  { reps: 5, rir: 2, weight: 140, pct: 78, tempo: '3-1-1-0', restSeconds: 180 },
                  { reps: 5, rir: 1, weight: 145, pct: 81, restSeconds: 180 },
                ],
                warmupSets: [
                  { reps: 10, rir: 4, weight: 60 },
                  { reps: 5, rir: 3, weight: 100 },
                ],
                tempo: '3-1-1-0',
                restSeconds: 180,
                comment: 'Колени наружу, таз вниз',
              },
              {
                id: 'farmer_carry',
                name: 'Фермерская прогулка',
                group: 'strongman',
                pattern: 'carry',
                role: 'accessory',
                character: 'памп',
                sets: 2,
                reps: '1',
                rir: 0,
                weight: 0,
                workSets: [{ reps: 1, rir: 0, weight: 0, distanceM: 30, timeCapS: 60 }],
              },
            ],
          },
        ],
      },
      {
        week: 2,
        phase: 'deload',
        deload: true,
        sessions: [
          {
            day: 1,
            week: 2,
            sessionTag: 'technique_day',
            character: 'лёг',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                group: 'olympic',
                pattern: 'snatch',
                role: 'primary',
                character: 'лёг',
                sets: 3,
                reps: '2',
                rir: 4,
                weight: 60,
                workSets: [{ reps: 2, rir: 4, weight: 60, pct: 50 }],
              },
            ],
          },
        ],
      },
    ],
  };
}

describe('buildUserProgramFromStrengthPlan', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('собирает объект, который проходит isUserProgramShape (регресс: не сохранялось)', () => {
    const program = buildUserProgramFromStrengthPlan(planFixture(), { now: '2026-11-30T00:00:00.000Z' });

    expect(program).not.toBeNull();
    expect(isUserProgramShape(program)).toBe(true);
  });

  it('переносит meta: направление bb, недели/дни из плана, дисциплина в тегах', () => {
    const program = buildUserProgramFromStrengthPlan(planFixture(), { now: '2026-11-30T00:00:00.000Z' })!;

    expect(program.meta.direction).toBe('bb');
    expect(program.meta.weeks).toBe(2);
    expect(program.meta.daysPerWeek).toBe(1);
    expect(program.meta.trainingFocus).toBe('strength');
    expect(program.meta.tags).toEqual(['strength', 'strongman']);
    expect(program.meta.title).toContain('2 нед');
    expect(program.bb?.weeks).toHaveLength(2);
  });

  it('фазы, делод и сессии переносятся без выдуманных значений', () => {
    const program = buildUserProgramFromStrengthPlan(planFixture())!;
    const [week1, week2] = program.bb!.weeks;

    expect(week1.phase).toBe('accumulation');
    expect(week1.deload).toBe(false);
    expect(week2.phase).toBe('deload');
    expect(week2.deload).toBe(true);

    expect(week1.sessions).toHaveLength(1);
    expect(week1.sessions[0].name).toBe(SS_SESSION_FOCUS.strength_day);
    expect(week1.sessions[0].name.length).toBeGreaterThan(0);
    expect(week1.sessions[0].character).toBe('тяж');
    expect(week1.sessions[0].estimatedMin).toBe(75);
    // dayOfWeek в плане Стронг+ТА нет — не выдумываем.
    expect(week1.sessions[0].dayOfWeek).toBeUndefined();
  });

  it('сеты: веса/проценты/темп/отдых; текстовая техника идёт в comment, а не в technique', () => {
    const program = buildUserProgramFromStrengthPlan(planFixture())!;
    const blocks = program.bb!.weeks[0].sessions[0].blocks;
    const squat = blocks[0];
    const carry = blocks[1];

    expect(squat.type).toBe('compound');
    expect(squat.role).toBe('primary');
    expect(squat.exerciseName).toBe('Присед со штангой');
    expect(squat.sets).toHaveLength(2);
    expect(squat.sets[0]).toMatchObject({
      reps: 5,
      rir: 2,
      weight: 140,
      weightMode: 'kg',
      tempo: '3-1-1-0',
      restSec: 180,
    });
    expect(squat.sets[0].pctOf1RM).toBeCloseTo(0.78, 5);
    expect(squat.sets[0].technique).toBeUndefined();
    expect(squat.comment).toBe('Колени наружу, таз вниз');
    expect(squat.warmupSets).toEqual([
      { load: 60, reps: 10 },
      { load: 100, reps: 5 },
    ]);

    // event-сет: дистанция/лимит времени сохранены в note, вес 0 = свой вес.
    expect(carry.sets[0]).toMatchObject({ reps: 1, rir: 0, weight: 0, weightMode: 'kg' });
    expect(carry.sets[0].note).toBe('30 м · лимит 60 с');
  });

  it('id сессий и блоков уникальны (иначе isUserProgramShape не пропускает)', () => {
    const program = buildUserProgramFromStrengthPlan(planFixture())!;
    const sessions = program.bb!.weeks.flatMap((week) => week.sessions);
    const sessionIds = sessions.map((session) => session.id);
    expect(new Set(sessionIds).size).toBe(sessionIds.length);

    const blockIds = sessions.flatMap((session) => session.blocks.map((block) => block.id));
    expect(new Set(blockIds).size).toBe(blockIds.length);
  });

  it('validateProgram не выдаёт ошибок (предупреждения допустимы)', () => {
    const program = buildUserProgramFromStrengthPlan(planFixture())!;
    const errors = validateProgram(program).filter((issue) => issue.level === 'error');
    expect(errors).toEqual([]);
  });

  it('сохранение в библиотеку действительно происходит (end-to-end)', () => {
    const program = buildUserProgramFromStrengthPlan(planFixture())!;

    const result = trySaveUserProgram(program, 'Стронг+ТА');

    expect(result.ok).toBe(true);
    expect(loadUserPrograms().map((saved) => saved.meta.id)).toContain('ss_test_1');
  });

  it('план без тренировочных дней не сохраняется', () => {
    const empty = { ...planFixture(), weeksData: [] };
    expect(buildUserProgramFromStrengthPlan(empty)).toBeNull();
  });
});
