import { describe, it, expect } from 'vitest';
import {
  addWeakToWeekLogic,
  applyDeloadProtocol,
  applyPlDeloadProtocol,
  applyRirWave,
  buildPlSchedule,
  calcW,
  allBlockIdsUnique,
  cloneWeekProgression,
  copyPlDayToWeek,
  firstFreeTrainingDay,
  normalizeWeekPhaseFlags,
  parseRepsInput,
  progressionFactorForWeek,
  resizeProgramWeeks,
  resizeTrainingSessions,
  rirFloorForWeeks,
  rirForWeekIndex,
  sessionDayOfWeek,
  trainingDayForIndex,
  moveWeekScheduleDay,
  resetScheduleToRecommended,
  sessionUsesRecommendedDay,
  syncProgramMetaWithBody,
  withPhaseFlags,
} from '../program-editor-logic';
import type { PLWeek, UserWeek } from '../../../../engines/user-program/user-program.types';
import type { TrainingProfile } from '../training-profile';
import { newId } from '../../../../engines/user-program/user-program.types';
import { createBlank, validateProgram } from '../../../../engines/user-program/program-store';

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

  it('добавление дня в делод-неделю не ломает save/validate (заготовка без имени)', () => {
    const program = createBlank('bb');
    const week = program.bb!.weeks[0];
    week.phase = 'deload';
    week.deload = true;
    week.sessions = resizeTrainingSessions(week.sessions, 3, true);

    expect(validateProgram(program).filter((issue) => issue.level === 'error')).toEqual([]);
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

    it('учитывает лимит MAX_BLOCKS_PER_DAY: 8 блоков + 4 → добавляет только 2', () => {
      const week = makeWeek(1, false, 2);
      week.sessions[0].blocks = Array.from({ length: 8 }, (_, i) => ({
        id: `existing-${i}`,
        type: 'accessory' as const,
        exerciseName: `Упражнение ${i}`,
        muscle: 'chest',
        role: 'accessory' as const,
        sets: [{ reps: 10, rir: 2, weight: 20, restSec: 60 }],
      }));
      const weeks = [week];
      const result = addWeakToWeekLogic({
        weeks,
        muscle: 'chest',
        level: 'intermediate',
        profile: makeProfile(),
        maxExercisesPerWeek: 4,
        sessionIndex: 0,
      });
      expect(result).not.toBe(weeks);
      expect(result[0].sessions[0].blocks).toHaveLength(10);
      expect(result[0].sessions[1].blocks).toHaveLength(0);
      expect(allBlockIdsUnique(result)).toBe(true);
    });

    it('день с 10 блоками не меняется', () => {
      const week = makeWeek(1, false);
      week.sessions[0].blocks = Array.from({ length: 10 }, (_, i) => ({
        id: `full-${i}`,
        type: 'accessory' as const,
        exerciseName: `Упражнение ${i}`,
        muscle: 'chest',
        role: 'accessory' as const,
        sets: [{ reps: 10, rir: 2, weight: 20, restSec: 60 }],
      }));
      const weeks = [week];
      const result = addWeakToWeekLogic({
        weeks,
        muscle: 'chest',
        level: 'intermediate',
        profile: makeProfile(),
        maxExercisesPerWeek: 4,
        sessionIndex: 0,
      });
      expect(result).toBe(weeks);
      expect(result[0].sessions[0].blocks).toHaveLength(10);
    });

    it('пустой день получает запрошенное число блоков, как раньше', () => {
      const weeks = [makeWeek(1, false)];
      const result = addWeakToWeekLogic({
        weeks,
        muscle: 'chest',
        level: 'intermediate',
        profile: makeProfile(),
        maxExercisesPerWeek: 4,
      });
      expect(result[0].sessions[0].blocks).toHaveLength(4);
      expect(allBlockIdsUnique(result)).toBe(true);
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

    it('копия в делод-неделю получает делод-протокол: сетов −30%, RIR +2, %1RM тот же', () => {
      const weeks = [plWeek(1, 1), { ...plWeek(2, 0), phase: 'deload' as const, deload: true }];

      const out = copyPlDayToWeek(weeks, 0, 0, 1);
      const set = out[1].days[0].exercises[0].sets[0];

      expect(set.pct).toBe(0.7); // вес (%1RM) сохранён
      expect(set.sets).toBe(2); // 3 × 0.7 = 2.1 → 2
      expect(set.rir).toBe(4); // 2 + 2
    });

    it('копия делод→делод не режет объём второй раз (single owner)', () => {
      const source = plWeek(1, 1);
      source.phase = 'deload';
      source.deload = true;
      source.days[0].exercises[0].sets[0] = { pct: 0.7, reps: 5, sets: 2, rir: 4 };
      const target = { ...plWeek(2, 0), phase: 'deload' as const, deload: true };

      const out = copyPlDayToWeek([source, target], 0, 0, 1);
      const set = out[1].days[0].exercises[0].sets[0];

      expect(set.sets).toBe(2); // уже делод — протокол не применяется повторно
      expect(set.rir).toBe(4);
    });
  });
});

describe('phase/flag и делод-протокол', () => {
  const baseWeek = { phase: 'accumulation' as const, deload: false };

  it('включение deload ставит phase=deload, выключение возвращает accumulation', () => {
    expect(withPhaseFlags(baseWeek, { deload: true })).toEqual({ phase: 'deload', deload: true });
    expect(withPhaseFlags({ phase: 'deload', deload: true }, { deload: false })).toEqual({
      phase: 'accumulation',
      deload: false,
    });
  });

  it('смена phase на deload включает флаг, на другую фазу — снимает', () => {
    expect(withPhaseFlags(baseWeek, { phase: 'deload' })).toEqual({ phase: 'deload', deload: true });
    expect(withPhaseFlags({ phase: 'deload', deload: true }, { phase: 'peaking' })).toEqual({
      phase: 'peaking',
      deload: false,
    });
    expect(withPhaseFlags(baseWeek, { phase: 'intensification' })).toEqual({
      phase: 'intensification',
      deload: false,
    });
  });

  it('normalizeWeekPhaseFlags чинит legacy deload=true + phase=accumulation', () => {
    expect(normalizeWeekPhaseFlags({ phase: 'accumulation', deload: true })).toEqual({
      phase: 'deload',
      deload: true,
    });
    expect(normalizeWeekPhaseFlags({ phase: 'intensification', deload: false })).toEqual({
      phase: 'intensification',
      deload: false,
    });
  });

  it('applyDeloadProtocol: подходов −30%, RIR +2 (кламп 5), вес и повторы не меняются', () => {
    const blocks = [
      {
        id: 'b',
        type: 'compound' as const,
        exerciseName: 'Жим',
        muscle: 'chest',
        role: 'primary' as const,
        sets: [
          { reps: 8, rir: 2, weight: 100 },
          { reps: 8, rir: 4, weight: 100 },
          { reps: 8, rir: 5, weight: 100 },
          { reps: 8, rir: 1, weight: 100 },
        ],
      },
    ];

    const out = applyDeloadProtocol(blocks);

    expect(out[0].sets).toHaveLength(3); // 4 × 0.7 = 2.8 → 3
    expect(out[0].sets.map((set) => set.rir)).toEqual([4, 5, 5]);
    expect(out[0].sets.every((set) => set.weight === 100 && set.reps === 8)).toBe(true);
    expect(blocks[0].sets).toHaveLength(4); // вход не мутирован
  });

  it('applyPlDeloadProtocol сохраняет %1RM, режет количество сетов и поднимает RIR', () => {
    const out = applyPlDeloadProtocol([
      { name: 'Присед', lift: 'squat', sets: [{ pct: 0.75, reps: 5, sets: 4, rir: 2 }] },
    ]);

    expect(out[0].sets[0]).toMatchObject({ pct: 0.75, reps: 5, sets: 3, rir: 4 });
  });
});

describe('AMRAP и диапазоны повторов (поле reps)', () => {
  it('строки сохраняются как есть, число клампится 1..100, пусто/мусор — прежнее значение', () => {
    expect(parseRepsInput('AMRAP')).toBe('AMRAP');
    expect(parseRepsInput('8-10')).toBe('8-10');
    expect(parseRepsInput('5/3/1+')).toBe('5/3/1+');
    expect(parseRepsInput('12')).toBe(12);
    expect(parseRepsInput('0')).toBe(1);
    expect(parseRepsInput('999')).toBe(100);
    // Пустое поле не должно сохранять '': возвращаем прежнее значение (или 1).
    expect(parseRepsInput('')).toBe(1);
    expect(parseRepsInput('   ')).toBe(1);
    expect(parseRepsInput('', 8)).toBe(8);
    expect(parseRepsInput('', 'AMRAP')).toBe('AMRAP');
    // Произвольный текст — не схема повторов: возвращаем прежнее значение.
    expect(parseRepsInput('abc', 10)).toBe(10);
    expect(parseRepsInput('abc')).toBe(1);
  });
});

describe('прогрессия с потолком', () => {
  it('1 + min(неделя−1, 12) × 2.5%', () => {
    expect(progressionFactorForWeek(1)).toBe(1);
    expect(progressionFactorForWeek(3)).toBe(1.05);
    expect(progressionFactorForWeek(13)).toBe(1.3);
    expect(progressionFactorForWeek(52)).toBe(1.3);
  });
});

describe('RIR-волна: нижняя граница по уровню', () => {
  function weekWithRir(week: number, rir: number): UserWeek {
    const base = makeWeek(week, false, 1);
    base.sessions[0].blocks = [
      {
        id: `blk_${week}`,
        type: 'compound',
        exerciseName: 'Жим',
        muscle: 'chest',
        role: 'primary',
        sets: [{ reps: 8, rir }],
      },
    ];
    return base;
  }

  it('beginner/intermediate минимум 1 на любой неделе', () => {
    expect(rirFloorForWeeks('beginner', 0, 3)).toBe(1);
    expect(rirFloorForWeeks('intermediate', 2, 3)).toBe(1);
    const out = applyRirWave([weekWithRir(1, 2), weekWithRir(2, 2), weekWithRir(3, 2)], {
      startRir: 1,
      step: -1,
      level: 'beginner',
    });
    expect(out.flatMap((w) => w.sessions[0].blocks[0].sets.map((s) => s.rir))).toEqual([1, 1, 1]);
  });

  it('advanced: 0 только в последнюю неделю', () => {
    expect(rirFloorForWeeks('advanced', 0, 3)).toBe(1);
    expect(rirFloorForWeeks('advanced', 2, 3)).toBe(0);
    expect(rirFloorForWeeks('enhanced', 2, 3)).toBe(0);
    const out = applyRirWave([weekWithRir(1, 2), weekWithRir(2, 2), weekWithRir(3, 2)], {
      startRir: 1,
      step: -1,
      level: 'advanced',
    });
    expect(out.flatMap((w) => w.sessions[0].blocks[0].sets.map((s) => s.rir))).toEqual([1, 1, 0]);
  });
});

describe('moveWeekScheduleDay — структура недель и занятость дня', () => {
  it('не двигает другую сессию на том же индексе в неделе с иной структурой', () => {
    const week1 = makeWeek(1, false, 2); // Day 1, Day 2
    const week2 = makeWeek(2, false, 2);
    week2.sessions[0].name = 'Совсем другой день';

    const out = moveWeekScheduleDay([week1, week2], 0, 4);

    expect(out[0].sessions[0].dayOfWeek).toBe(4);
    expect(out[1].sessions[0].dayOfWeek).toBeUndefined();
  });

  it('не создаёт дубль dayOfWeek: занятый день пропускается', () => {
    const week = makeWeek(1, false, 3); // fallback 0, 2, 4

    const out = moveWeekScheduleDay([week], 0, 2);

    expect(out[0].sessions[0].dayOfWeek).toBeUndefined();
  });
});

describe('buildPlSchedule и resizeProgramWeeks', () => {
  it('buildPlSchedule: sessionIdx по порядку, fallback дня — Пн/Ср/Пт', () => {
    const weeks: PLWeek[] = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          { name: 'A', exercises: [] },
          { name: 'B', exercises: [] },
          { name: 'C', exercises: [] },
        ],
      },
    ];

    expect(buildPlSchedule(weeks)).toEqual([
      { sessionIdx: 0, dayOfWeek: 0 },
      { sessionIdx: 1, dayOfWeek: 2 },
      { sessionIdx: 2, dayOfWeek: 4 },
    ]);
  });

  it('resizeProgramWeeks: делод-неделя получает phase=deload и протокол, суперсеты перепривязаны', () => {
    const base = createBlank('bb');
    const sourceWeek: UserWeek = {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: 'ses_1',
          name: 'День 1',
          focus: '',
          blocks: [
            {
              id: 'b1',
              type: 'compound',
              exerciseName: 'Жим',
              muscle: 'chest',
              role: 'primary',
              supersetWith: 'b2',
              supersetKind: 'superset',
              sets: [
                { reps: 8, rir: 2, weight: 100 },
                { reps: 8, rir: 2, weight: 100 },
                { reps: 8, rir: 2, weight: 100 },
                { reps: 8, rir: 2, weight: 100 },
              ],
            },
            {
              id: 'b2',
              type: 'accessory',
              exerciseName: 'Тяга',
              muscle: 'back',
              role: 'accessory',
              supersetWith: 'b1',
              supersetKind: 'superset',
              sets: [{ reps: 10, rir: 2, weight: 50 }],
            },
          ],
        },
      ],
    };
    const program = { ...base, meta: { ...base.meta, weeks: 1 }, bb: { ...base.bb!, weeks: [sourceWeek] } };

    const resized = resizeProgramWeeks(program, 4);
    const deloadWeek = resized.bb!.weeks[3];

    expect(resized.bb!.weeks).toHaveLength(4);
    expect(resized.meta.weeks).toBe(4);
    expect(deloadWeek.phase).toBe('deload');
    expect(deloadWeek.deload).toBe(true);
    // Новые id и суперсет на нового партнёра внутри той же копии
    expect(deloadWeek.sessions[0].blocks[0].id).not.toBe('b1');
    expect(deloadWeek.sessions[0].blocks[0].supersetWith).toBe(deloadWeek.sessions[0].blocks[1].id);
    expect(deloadWeek.sessions[0].blocks[1].supersetWith).toBe(deloadWeek.sessions[0].blocks[0].id);
    // Делод-протокол: 4 сета → 3, RIR 2 → 4, вес сохранён
    expect(deloadWeek.sessions[0].blocks[0].sets).toHaveLength(3);
    expect(deloadWeek.sessions[0].blocks[0].sets[0].rir).toBe(4);
    expect(deloadWeek.sessions[0].blocks[0].sets[0].weight).toBe(100);
    expect(allBlockIdsUnique(resized.bb!.weeks)).toBe(true);
  });

  it('resizeProgramWeeks: новые недели не наследуют note/taperApplied/deloadApplied шаблона', () => {
    const base = createBlank('bb');
    const template: UserWeek = {
      week: 1,
      phase: 'accumulation',
      deload: false,
      note: 'Заметка шаблона',
      taperApplied: true,
      sessions: [
        {
          id: 's1',
          name: 'День 1',
          focus: '',
          blocks: [
            {
              id: 'b1',
              type: 'compound',
              exerciseName: 'Жим',
              muscle: 'chest',
              role: 'primary',
              sets: [{ reps: 8, rir: 2, weight: 100 }],
            },
          ],
        },
      ],
    };
    const program = { ...base, meta: { ...base.meta, weeks: 1 }, bb: { ...base.bb!, weeks: [template] } };
    const resized = resizeProgramWeeks(program, 4);

    for (const idx of [1, 2, 3]) {
      const week = resized.bb!.weeks[idx];
      expect(week.note).toBeUndefined();
      expect(week.taperApplied).toBeUndefined();
    }
    expect(resized.bb!.weeks[1].deloadApplied).toBeUndefined();
    expect(resized.bb!.weeks[3].deloadApplied).toBe(true);
  });

  it('resizeProgramWeeks (custom ПЛ): schedule заполнен, делод-неделя — phase=deload', () => {
    const program = createBlank('pl');
    const resized = resizeProgramWeeks(program, 4);
    const weeks = resized.pl!.customWeeks!;

    expect(weeks).toHaveLength(4);
    expect(weeks[3].phase).toBe('deload');
    expect(weeks[3].deload).toBe(true);
    expect(weeks[3].days[0].exercises[0].sets[0]).toMatchObject({ pct: 0.75, sets: 2, rir: 4 });

    const expectedDayByIndex = [0, 2, 4];
    expect(resized.pl!.schedule).toHaveLength(weeks.reduce((n, w) => n + w.days.length, 0));
    expect(resized.pl!.schedule.map((s) => s.sessionIdx)).toEqual(
      Array.from({ length: resized.pl!.schedule.length }, (_, i) => i),
    );
    expect(resized.pl!.schedule.map((s) => s.dayOfWeek)).toEqual(
      Array.from({ length: 4 }, () => expectedDayByIndex).flat(),
    );
  });

  it('resizeProgramWeeks: шаблон — первая НЕ-делодная неделя (а не делод)', () => {
    const base = createBlank('bb');
    const deloadBlock = {
      id: 'd1',
      type: 'compound' as const,
      exerciseName: 'Жим',
      muscle: 'chest',
      role: 'primary' as const,
      sets: [
        { reps: 8, rir: 4, weight: 100 },
        { reps: 8, rir: 4, weight: 100 },
      ],
    };
    const normalBlock = {
      id: 'n1',
      type: 'compound' as const,
      exerciseName: 'Жим',
      muscle: 'chest',
      role: 'primary' as const,
      sets: [
        { reps: 8, rir: 2, weight: 100 },
        { reps: 8, rir: 2, weight: 100 },
        { reps: 8, rir: 2, weight: 100 },
        { reps: 8, rir: 2, weight: 100 },
      ],
    };
    const program = {
      ...base,
      meta: { ...base.meta, weeks: 2 },
      bb: {
        ...base.bb!,
        weeks: [
          {
            week: 1,
            phase: 'deload' as const,
            deload: true,
            sessions: [{ id: 's1', name: 'A', focus: '', blocks: [deloadBlock] }],
          },
          {
            week: 2,
            phase: 'accumulation' as const,
            deload: false,
            sessions: [{ id: 's2', name: 'A', focus: '', blocks: [normalBlock] }],
          },
        ],
      },
    };

    const resized = resizeProgramWeeks(program, 4);
    const newDeload = resized.bb!.weeks[3];

    // 4 сета из недели 2 × 0.7 = 3; из делод-шаблона было бы 2 (двойное урезание).
    expect(newDeload.sessions[0].blocks[0].sets).toHaveLength(3);
    expect(newDeload.sessions[0].blocks[0].sets[0].rir).toBe(4);
  });

  it('resizeProgramWeeks: делод-шаблон не двоит протокол', () => {
    const base = createBlank('bb');
    const deloadWeek: UserWeek = {
      week: 1,
      phase: 'deload',
      deload: true,
      sessions: [
        {
          id: 's1',
          name: 'A',
          focus: '',
          blocks: [
            {
              id: 'd1',
              type: 'compound',
              exerciseName: 'Жим',
              muscle: 'chest',
              role: 'primary',
              sets: [
                { reps: 8, rir: 4, weight: 100 },
                { reps: 8, rir: 4, weight: 100 },
                { reps: 8, rir: 4, weight: 100 },
              ],
            },
          ],
        },
      ],
    };
    const program = { ...base, meta: { ...base.meta, weeks: 1 }, bb: { ...base.bb!, weeks: [deloadWeek] } };

    const resized = resizeProgramWeeks(program, 4);

    // 3 сета уже делода; повторный протокол дал бы 2.
    expect(resized.bb!.weeks[3].sessions[0].blocks[0].sets).toHaveLength(3);
    expect(resized.bb!.weeks[3].sessions[0].blocks[0].sets[0].rir).toBe(4);
  });
});

describe('stale sourceCycleId: ПЛ считается custom при протухшем цикле', () => {
  it('resizeProgramWeeks растит stale-cycle ПЛ по customWeeks, а не возвращает как есть', () => {
    const program = createBlank('pl');
    program.pl!.sourceCycleId = 'no-such-cycle';
    expect(program.pl!.customWeeks).toHaveLength(1);

    const resized = resizeProgramWeeks(program, 3);
    expect(resized.pl!.customWeeks).toHaveLength(3);
    expect(resized.meta.weeks).toBe(3);
  });

  it('syncProgramMetaWithBody синхронизирует meta.weeks с customWeeks у stale-cycle ПЛ', () => {
    const program = createBlank('pl');
    program.pl!.sourceCycleId = 'no-such-cycle';
    program.meta.weeks = 5;
    program.pl!.customWeeks = Array.from({ length: 3 }, (_, i) => ({
      week: i + 1,
      phase: 'accumulation' as const,
      deload: false,
      days: [{ name: 'День', exercises: [] }],
    }));
    expect(syncProgramMetaWithBody(program).meta.weeks).toBe(3);
  });
});
