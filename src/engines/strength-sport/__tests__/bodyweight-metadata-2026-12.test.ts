import { describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { isBodyweightExerciseSS } from '../strength-sport-load-model';
import { auditInol } from '../strength-sport-ta-inol.engine';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import type { StrengthSportPlan } from '../strength-sport.types';

const WORK_MAX = { backSquat: 150, frontSquat: 125, deadlift: 180, snatch: 85, cleanJerk: 105, overheadPress: 60 };

function buildPlan(favoriteExercises: string[]): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 5,
    workMax: WORK_MAX,
    favoriteExercises,
    equipment: ['barbell', 'dumbbell', 'other'],
  } as any);
}

function allExercises(plan: StrengthSportPlan) {
  return plan.weeksData.flatMap((w) => w.sessions).flatMap((s) => s.exercises);
}

function catalogEntry(id: string) {
  return EXERCISE_CATALOG.find((e) => e.id === id);
}

describe('Bodyweight — метаданные каталога, а не глобальный whitelist', () => {
  it('loadModel каталога задаёт модель нагрузки; алиасы без записи в каталоге — bodyweight', () => {
    expect(isBodyweightExerciseSS('pullup')).toBe(true);
    expect(isBodyweightExerciseSS('dips_chest')).toBe(true);
    expect(isBodyweightExerciseSS('plank')).toBe(true);
    expect(isBodyweightExerciseSS('box_jump')).toBe(true);
    // исторический алиас: в общем каталоге записи нет, но в планах силовых встречается
    expect(isBodyweightExerciseSS('dip')).toBe(true);
    // отягощённые варианты и внешний вес — НЕ bodyweight
    expect(isBodyweightExerciseSS('pullup_weighted')).toBe(false);
    expect(isBodyweightExerciseSS('chinup_weighted')).toBe(false);
    expect(isBodyweightExerciseSS('bulgarian_split')).toBe(false);
    expect(isBodyweightExerciseSS('back_squat')).toBe(false);
  });

  it('каталог — источник истины: pullup bodyweight, bulgarian_split внешний', () => {
    expect(catalogEntry('pullup')?.loadModel).toBe('bodyweight');
    expect(catalogEntry('dips_chest')?.loadModel).toBe('bodyweight');
    expect(catalogEntry('plank')?.loadModel).toBe('bodyweight');
    expect(catalogEntry('bulgarian_split')?.loadModel).toBeUndefined();
    expect(catalogEntry('pullup_weighted')?.loadModel).not.toBe('bodyweight');
    expect(catalogEntry('chinup_weighted')?.loadModel).not.toBe('bodyweight');
  });

  it('план: bodyweight-упражнение из каталога даёт 0 кг / pct 0 / без разминки', () => {
    // dips_chest в пулы силовых планов не входит, поэтому берём существующий id пула (pullup).
    const pullups = allExercises(buildPlan(['pullup'])).filter((e) => e.id === 'pullup');
    expect(pullups.length).toBeGreaterThan(0);
    for (const e of pullups) {
      expect(e.weight).toBe(0);
      expect(e.warmupSets?.length ?? 0).toBe(0);
      for (const ws of e.workSets) {
        expect(ws.weight).toBe(0);
        expect(ws.pct ?? 0).toBe(0);
      }
    }
  });

  it('план: bulgarian_split по умолчанию считается с внешним весом', () => {
    // В ТА-сплитах нет squat_day; bulgarian_split живёт в стронгмен/гибрид (squat_day).
    const plan = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 4,
      workMax: WORK_MAX,
      favoriteExercises: ['bulgarian_split'],
      equipment: ['barbell', 'dumbbell', 'other'],
    } as any);
    const splits = allExercises(plan).filter((e) => e.id === 'bulgarian_split');
    expect(splits.length).toBeGreaterThan(0);
    for (const e of splits) {
      expect(e.weight).toBeGreaterThan(0);
      for (const ws of e.workSets) {
        expect(ws.weight).toBeGreaterThan(0);
        expect(ws.pct ?? 0).toBeGreaterThan(0);
      }
    }
  });
});

describe('INOL: bodyweight-сеты и сеты без веса не дают %1RM', () => {
  const inolPlan: any = {
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            sessionTag: 'pull_day',
            exercises: [
              { id: 'pullup', sets: 3, workSets: [{ reps: 10, pct: 0, weight: 0, rir: 2 }] },
              {
                id: 'back_squat',
                sets: 2,
                workSets: [
                  { reps: 5, pct: 80, weight: 100, rir: 2 },
                  // сет без внешнего веса (bodyweight/ошибка данных) не считается как %1RM
                  { reps: 5, pct: 80, weight: 0, rir: 2 },
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  it('pullup не добавляет strength/comp INOL, присед 5×80% = 0.25', () => {
    const audit = auditInol(inolPlan);
    const session = audit.weeks[0].sessions[0];
    expect(session.strengthInol).toBe(0.25);
    expect(session.compInol).toBe(0);
  });
});
