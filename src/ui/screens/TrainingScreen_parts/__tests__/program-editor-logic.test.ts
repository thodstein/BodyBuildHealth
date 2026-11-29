import { describe, it, expect } from 'vitest';
import {
  addWeakToWeekLogic,
  applyRirWave,
  calcW,
  allBlockIdsUnique,
  cloneWeekProgression,
  copyPlDayToWeek,
  firstFreeTrainingDay,
  resizeTrainingSessions,
  rirForWeekIndex,
  sessionDayOfWeek,
  trainingDayForIndex,
  moveWeekScheduleDay,
  resetScheduleToRecommended,
  sessionUsesRecommendedDay,
} from '../program-editor-logic';
import type { PLWeek, UserWeek, TrainingProfile } from '../../../../engines/user-program/user-program.types';
import { newId } from '../../../../engines/user-program/user-program.types';

function makeWeek(week: number, deload: boolean, sessionCount = 1): UserWeek {
  return {
    week,
    phase: deload ? 'deload' : 'accumulation',
    deload,
    sessions: Array.from({ length: sessionCount }, (_, i) => ({
      id: newId('ses'),
      name: `Day ${i + 1}`,
      focus: '',
      blocks: [],
    })),
  };
}

function makeProfile(): TrainingProfile {
  return {
    bodyWeight: 80,
    goal: 'hypertrophy',
    level: 'intermediate',
    trainingYears: 3,
    daysPerWeek: 4,
    recovery: 7,
    fatigue: 3,
    sleepHours: 7,
    stressLevel: 5,
    weakPoints: ['chest'],
    equipment: ['barbell', 'dumbbell'],
    favoriteExercises: [],
    excludedExercises: [],
    avoidAxialLoad: false,
    pmSquat: 140,
    pmBench: 100,
    pmDead: 180,
    workMax: { chest: 100, back: 110, legs: 140 },
    loadStrategy: 'double_progression',
    planMode: 'generic_split',
    bbCycleId: '',
    onCourse: false,
    courseIntensity: 'moderate',
    bbPeds: [],
    pharmaCoursesCount: 0,
    monthsSinceLastCourse: 0,
    totalYearsOnPharma: 0,
    injuries: [],
  } as TrainingProfile;
}

describe('training day assignment', () => {
  it('assigns practical default days and skips occupied days', () => {
    expect(trainingDayForIndex(0)).toBe(0);
    expect(trainingDayForIndex(1)).toBe(2);
    expect(firstFreeTrainingDay([{ dayOfWeek: 0 }, { dayOfWeek: 2 }])).toBe(4);
    expect(firstFreeTrainingDay([{ dayOfWeek: 0 }, { dayOfWeek: 2 }, { dayOfWeek: 4 }])).toBe(1);
  });

  it('normalizes missing or invalid session days for display', () => {
    expect(sessionDayOfWeek({}, 1)).toBe(2);
    expect(sessionDayOfWeek({ dayOfWeek: 8 }, 1)).toBe(2);
    expect(sessionDayOfWeek({ dayOfWeek: 5 }, 1)).toBe(5);
  });

  it('resizes a week while preserving populated sessions', () => {
    const populated: UserWeek['sessions'][number] = {
      id: 'keep',
      name: 'Push',
      dayOfWeek: 2,
      focus: 'chest',
      blocks: [
        {
          id: 'b',
          type: 'accessory',
          exerciseName: 'Bench',
          muscle: 'chest',
          role: 'accessory',
          sets: [{ reps: 8, rir: 2 }],
        },
      ],
    };
    const result = resizeTrainingSessions([populated], 3);
    expect(result).toHaveLength(3);
    expect(result[0]).toBe(populated);
    expect(result[1].dayOfWeek).not.toBe(2);
    expect(resizeTrainingSessions(result, 1)[0]).toBe(populated);
  });

  it('creates explicit deload sessions for a deload week', () => {
    const result = resizeTrainingSessions([], 2, true);
    expect(result).toHaveLength(2);
    expect(result.every((session) => session.focus === 'deload')).toBe(true);
    expect(result.every((session) => session.blocks.length === 1)).toBe(true);
  });
});

describe('week schedule card (карточка «Неделя — расписание»)', () => {
  it('рекомендованный день сессии = стандартная раскладка Пн/Ср/Пт/Вт/Чт/Сб/Вс', () => {
    expect(trainingDayForIndex(0)).toBe(0);
    expect(trainingDayForIndex(1)).toBe(2);
    expect(trainingDayForIndex(2)).toBe(4);
    expect(trainingDayForIndex(3)).toBe(1);
    expect(trainingDayForIndex(4)).toBe(3);
    expect(trainingDayForIndex(5)).toBe(5);
    expect(trainingDayForIndex(6)).toBe(6);
  });

  it('sessionUsesRecommendedDay: сессия на рекомендованном дне или нет', () => {
    expect(sessionUsesRecommendedDay({}, 0)).toBe(true); // без dayOfWeek → Пн (рекомендован)
    expect(sessionUsesRecommendedDay({ dayOfWeek: 0 }, 0)).toBe(true);
    expect(sessionUsesRecommendedDay({ dayOfWeek: 3 }, 0)).toBe(false);
    expect(sessionUsesRecommendedDay({ dayOfWeek: 4 }, 2)).toBe(true);
    expect(sessionUsesRecommendedDay({ dayOfWeek: 9 }, 1)).toBe(true); // невалидный → рекомендация
  });

  it('moveWeekScheduleDay переносит сессию во ВСЕ недели (шаблон повторяется)', () => {
    const weeks = [makeWeek(1, false, 3), makeWeek(2, false, 3), makeWeek(3, true, 3)];
    const result = moveWeekScheduleDay(weeks, 1, 5);
    expect(result.every((w) => w.sessions[1].dayOfWeek === 5)).toBe(true);
    expect(sessionDayOfWeek(result[0].sessions[0], 0)).toBe(0); // остальные не тронуты
    // несуществующий индекс сессии — недели не меняются
    const noop = moveWeekScheduleDay(weeks, 9, 5);
    expect(sessionDayOfWeek(noop[0].sessions[1], 1)).toBe(2);
    // неделя с меньшим числом сессий защищена границей
    const mixed = [makeWeek(1, false, 3), makeWeek(2, true, 1)];
    const mixedResult = moveWeekScheduleDay(mixed, 2, 5);
    expect(sessionDayOfWeek(mixedResult[1].sessions[0], 0)).toBe(0);
  });

  it('moveWeekScheduleDay нормализует невалидный день к рекомендации', () => {
    const weeks = [makeWeek(1, false, 2)];
    expect(moveWeekScheduleDay(weeks, 0, 9)[0].sessions[0].dayOfWeek).toBe(trainingDayForIndex(0));
    expect(moveWeekScheduleDay(weeks, 1, -3)[0].sessions[1].dayOfWeek).toBe(trainingDayForIndex(1));
    expect(moveWeekScheduleDay(weeks, 1, 2.5)[0].sessions[1].dayOfWeek).toBe(trainingDayForIndex(1));
  });

  it('moveWeekScheduleDay не мутирует исходные недели', () => {
    const weeks = [makeWeek(1, false, 2)];
    const snapshot = JSON.stringify(weeks);
    moveWeekScheduleDay(weeks, 0, 5);
    expect(JSON.stringify(weeks)).toBe(snapshot);
  });

  it('resetScheduleToRecommended расставляет рекомендованные дни по всем неделям', () => {
    const weeks = [makeWeek(1, false, 3), makeWeek(2, false, 3)];
    const moved = moveWeekScheduleDay(weeks, 0, 6);
    const result = resetScheduleToRecommended(moved);
    expect(result[0].sessions.map((s, i) => sessionDayOfWeek(s, i))).toEqual([0, 2, 4]);
    expect(result[1].sessions.map((s, i) => sessionDayOfWeek(s, i))).toEqual([0, 2, 4]);
    // явный нерекомендованный день тоже возвращается
    const custom = makeWeek(1, false, 1);
    custom.sessions[0].dayOfWeek = 5;
    expect(sessionDayOfWeek(resetScheduleToRecommended([custom])[0].sessions[0], 0)).toBe(0);
  });

  it('resetScheduleToRecommended не мутирует исходные недели', () => {
    const weeks = [makeWeek(1, false, 2)];
    const snapshot = JSON.stringify(weeks);
    resetScheduleToRecommended(weeks);
    expect(JSON.stringify(weeks)).toBe(snapshot);
  });
});

describe('program-editor-logic', () => {
  describe('addWeakToWeekLogic', () => {
    it('добавляет блоки во все недели, кроме deload', () => {
      const weeks = [
        makeWeek(1, false),
        makeWeek(2, false),
        makeWeek(3, true), // deload — не должен получить блоки
        makeWeek(4, false),
      ];
      const result = addWeakToWeekLogic({
        weeks,
        muscle: 'chest',
        level: 'intermediate',
        profile: makeProfile(),
      });
      expect(result[0].sessions[0].blocks.length).toBeGreaterThan(0);
      expect(result[1].sessions[0].blocks.length).toBeGreaterThan(0);
      expect(result[2].sessions[0].blocks.length).toBe(0); // deload
      expect(result[3].sessions[0].blocks.length).toBeGreaterThan(0);
    });

    it('каждый блок имеет уникальный id', () => {
      const weeks = [makeWeek(1, false), makeWeek(2, false)];
      const result = addWeakToWeekLogic({
        weeks,
        muscle: 'chest',
        level: 'intermediate',
        profile: makeProfile(),
      });
      expect(allBlockIdsUnique(result)).toBe(true);
    });

    it('возвращает исходный массив, если упражнения не найдены', () => {
      const weeks = [makeWeek(1, false)];
      const profile = makeProfile();
      // несуществующая мышца → suggestExercisesForGroup вернёт []
      const result = addWeakToWeekLogic({
        weeks,
        muscle: 'nonexistent_muscle_group',
        level: 'intermediate',
        profile,
      });
      expect(result[0].sessions[0].blocks.length).toBe(0);
    });
  });

  describe('calcW', () => {
    const wm = { squat: 140, bench: 100, dead: 180 };

    it('возвращает null для accessory', () => {
      expect(calcW(0.7, 'accessory', wm)).toBeNull();
    });

    it('считает вес для squat', () => {
      expect(calcW(0.7, 'squat', wm)).toBe(97.5); // округление к шагу 2.5 кг
    });

    it('считает вес для bench', () => {
      expect(calcW(0.7, 'bench', wm)).toBe(70);
    });

    it('считает вес для dead', () => {
      expect(calcW(0.7, 'dead', wm)).toBe(125); // округление к шагу 2.5 кг
    });

    it('возвращает null при отсутствии PM', () => {
      expect(calcW(0.7, 'squat', {})).toBeNull();
    });

    it('возвращает null при PM <= 0', () => {
      expect(calcW(0.7, 'squat', { squat: 0 })).toBeNull();
    });
  });

  describe('cloneWeekProgression', () => {
    it('округляет до 2.5кг', () => {
      expect(cloneWeekProgression(100)).toBe(102.5);
    });

    it('не меняет нулевой вес', () => {
      expect(cloneWeekProgression(0)).toBe(0);
    });
  });

  describe('RIR-волна по неделям', () => {
    function weekWithSets(week: number, deload: boolean, rirs: number[]): UserWeek {
      const base = makeWeek(week, deload, 1);
      base.sessions[0].blocks = [
        {
          id: `blk_${week}`,
          type: 'compound',
          exerciseName: 'Жим лёжа',
          muscle: 'chest',
          role: 'primary',
          sets: rirs.map((rir, i) => ({ reps: 5 + i, rir, weight: 100, tempo: '3-1-1-0', restSec: 120 })),
        },
      ];
      return base;
    }

    it('линейный шаг: 4→3→2→1, ниже нуля клампится', () => {
      expect([0, 1, 2, 3, 4, 5].map((i) => rirForWeekIndex(4, -1, i))).toEqual([4, 3, 2, 1, 0, 0]);
    });

    it('верхний кламп 5, целые значения', () => {
      expect(rirForWeekIndex(5, 1, 3)).toBe(5);
      expect(rirForWeekIndex(2, 0, 0)).toBe(2);
    });

    it('ставит RIR всем рабочим подходам всех недель, кроме делода', () => {
      const weeks = [weekWithSets(1, false, [2, 1]), weekWithSets(2, false, [3]), weekWithSets(3, true, [4])];

      const out = applyRirWave(weeks, { startRir: 3, step: -1, skipDeload: true });

      expect(out[0].sessions[0].blocks[0].sets.map((set) => set.rir)).toEqual([3, 3]);
      expect(out[1].sessions[0].blocks[0].sets.map((set) => set.rir)).toEqual([2]);
      expect(out[2]).toBe(weeks[2]); // делод пропущен и не клонирован
    });

    it('skipDeload=false — делод тоже получает RIR недели', () => {
      const weeks = [weekWithSets(1, false, [2]), weekWithSets(2, true, [4])];

      const out = applyRirWave(weeks, { startRir: 3, step: -1, skipDeload: false });

      expect(out[1].sessions[0].blocks[0].sets.map((set) => set.rir)).toEqual([2]);
    });

    it('не трогает вес/повторы/темп/отдых/id и не мутирует вход', () => {
      const weeks = [weekWithSets(1, false, [2])];
      const snapshot = JSON.stringify(weeks);

      const out = applyRirWave(weeks, { startRir: 4, step: 0 });

      expect(JSON.stringify(weeks)).toBe(snapshot);
      const before = weeks[0].sessions[0].blocks[0];
      const after = out[0].sessions[0].blocks[0];
      expect(after.id).toBe(before.id);
      expect(after.sets[0]).toMatchObject({ reps: 5, weight: 100, tempo: '3-1-1-0', restSec: 120, rir: 4 });
    });

    it('неделя без подходов не ломает применение', () => {
      const weeks = [makeWeek(1, false, 1)];
      expect(() => applyRirWave(weeks, { startRir: 3, step: -1 })).not.toThrow();
    });
  });

  describe('copyPlDayToWeek (custom ПЛ)', () => {
    function plWeek(week: number, days: number): PLWeek {
      return {
        week,
        phase: 'accumulation',
        deload: false,
        days: Array.from({ length: days }, (_, i) => ({
          name: `День ${i + 1}`,
          dayOfWeek: i,
          exercises: [{ name: 'Присед', lift: 'squat' as const, sets: [{ pct: 0.7, reps: 5, sets: 3, rir: 2 }] }],
        })),
      };
    }

    it('копирует день в конец целевой недели, упражнения и сеты независимы', () => {
      const weeks = [plWeek(1, 1), plWeek(2, 1)];

      const out = copyPlDayToWeek(weeks, 0, 0, 1);

      expect(out[0].days).toHaveLength(1);
      expect(out[1].days).toHaveLength(2);
      const copy = out[1].days[1];
      expect(copy.dayOfWeek).toBe(2); // 0 занят → первый свободный 2
      expect(copy.exercises[0]).not.toBe(weeks[0].days[0].exercises[0]);
      expect(copy.exercises[0].sets[0]).not.toBe(weeks[0].days[0].exercises[0].sets[0]);
      copy.exercises[0].sets[0].pct = 0.9;
      expect(weeks[0].days[0].exercises[0].sets[0].pct).toBe(0.7);
    });

    it('та же неделя, 7 дней или невалидный индекс — тот же массив', () => {
      const weeks = [plWeek(1, 1), plWeek(2, 1)];
      const full = plWeek(3, 7);

      expect(copyPlDayToWeek(weeks, 0, 0, 0)).toBe(weeks);
      expect(copyPlDayToWeek(weeks, 0, 5, 1)).toBe(weeks);
      const withFull = [weeks[0], full];
      expect(copyPlDayToWeek(withFull, 0, 0, 1)).toBe(withFull);
    });

    it('не мутирует исходные недели', () => {
      const weeks = [plWeek(1, 2), plWeek(2, 0)];
      const snapshot = JSON.stringify(weeks);

      copyPlDayToWeek(weeks, 0, 1, 1);

      expect(JSON.stringify(weeks)).toBe(snapshot);
    });
  });
});
