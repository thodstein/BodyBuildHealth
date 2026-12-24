import { beforeEach, describe, expect, it } from 'vitest';
import { createBlank } from '../program-store';
import { PL_RUNTIME_KEY } from '../../../core/pl-runtime-events';
import { pickPlanDayIndex, planDatesForIndexes } from '../../training-day.engine';
import {
  PL_RUNTIME_SRC_KEY,
  readPlanRuntimeSource,
  syncPlanWeek,
  weekDueOn,
  writePlanRuntimeSource,
} from '../plan-auto-advance';
import type { UserBlock, UserProgram, UserSet } from '../user-program.types';

function makeBlock(id: string, exerciseName: string, sets: UserSet[]): UserBlock {
  return { id, type: 'compound', exerciseName, muscle: 'chest', role: 'primary', sets };
}

function twoWeekProgram(): UserProgram {
  const program = createBlank('bb');
  const first = program.bb!.weeks[0];
  first.sessions[0].blocks = [makeBlock('w1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }])];
  const second = structuredClone(first);
  second.week = 2;
  second.sessions[0].blocks = [makeBlock('w2', 'Жим лёжа', [{ reps: 6, rir: 1, weight: 105 }])];
  program.bb!.weeks.push(second);
  program.meta.weeks = program.bb!.weeks.length;
  return program;
}

function multiWeekProgram(count: number): UserProgram {
  const program = createBlank('bb');
  const base = program.bb!.weeks[0];
  base.sessions[0].blocks = [makeBlock('w1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }])];
  const weeks = [base];
  for (let w = 2; w <= count; w += 1) {
    const week = structuredClone(base);
    week.week = w;
    week.sessions[0].blocks = [makeBlock(`w${w}`, 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 + w * 5 }])];
    weeks.push(week);
  }
  program.bb!.weeks = weeks;
  program.meta.weeks = count;
  return program;
}

function runtimeDays(): Array<{
  exercises: Array<{ name: string; targetSets?: Array<{ weight: number; reps: number; rir: number }> }>;
}> {
  return JSON.parse(localStorage.getItem(PL_RUNTIME_KEY) || '{}').days ?? [];
}

describe('weekDueOn', () => {
  it('день старта — неделя 1, седьмой день ещё 1, восьмой — 2', () => {
    expect(weekDueOn('2026-01-05', '2026-01-05')).toBe(1);
    expect(weekDueOn('2026-01-05', '2026-01-11')).toBe(1);
    expect(weekDueOn('2026-01-05', '2026-01-12')).toBe(2);
    expect(weekDueOn('2026-01-05', '2026-02-02')).toBe(5);
  });

  it('до старта и на битой дате — неделя 1', () => {
    expect(weekDueOn('2026-01-05', '2026-01-01')).toBe(1);
    expect(weekDueOn('не дата', '2026-01-05')).toBe(1);
  });
});

describe('syncPlanWeek', () => {
  beforeEach(() => localStorage.clear());

  it('без sidecar ничего не трогает (старые публикации и LMS-циклы)', () => {
    expect(syncPlanWeek({ today: '2026-02-01' })).toEqual({ advanced: false, week: 0, reason: 'no-source' });
    expect(localStorage.getItem(PL_RUNTIME_KEY)).toBeNull();
  });

  it('переключает на наступившую неделю и сдвигает якорь на её старт', () => {
    const program = twoWeekProgram();
    writePlanRuntimeSource({ programId: program.meta.id, week: 1, startDate: '2026-01-05', enabled: true });

    const result = syncPlanWeek({
      today: '2026-01-12',
      getProgram: (id) => (id === program.meta.id ? program : null),
    });

    expect(result).toEqual({ advanced: true, week: 2 });
    const days = runtimeDays();
    expect(days[0].exercises[0].name).toBe('Жим лёжа');
    expect(days[0].exercises[0].targetSets?.[0]).toEqual({ weight: 105, reps: 6, rir: 1 });
    const payload = JSON.parse(localStorage.getItem(PL_RUNTIME_KEY) || '{}');
    // Якорь = старт НОВОЙ недели: календарь рисует её на её собственных датах.
    expect(payload.startDate).toBe('2026-01-12');
    expect(payload.week).toBe(2);
    expect(readPlanRuntimeSource()).toMatchObject({ week: 2, startDate: '2026-01-12', enabled: true });
  });

  it('публикация недели 5 сегодня — через 7 дней неделя 6, а не «застревание»', () => {
    const program = multiWeekProgram(8);
    writePlanRuntimeSource({ programId: program.meta.id, week: 5, startDate: '2026-01-05', enabled: true });

    expect(syncPlanWeek({ today: '2026-01-12', getProgram: () => program })).toEqual({ advanced: true, week: 6 });
    const payload = JSON.parse(localStorage.getItem(PL_RUNTIME_KEY) || '{}');
    expect(payload.week).toBe(6);
    expect(payload.startDate).toBe('2026-01-12');
  });

  it('чужой план (другой токен) — sidecar забывается, runtime не перезаписывается', () => {
    const program = multiWeekProgram(8);
    localStorage.setItem(PL_RUNTIME_KEY, '{"days":[],"startDate":"2026-01-01","track":"pl"}');
    writePlanRuntimeSource({
      programId: program.meta.id,
      week: 1,
      startDate: '2026-01-05',
      enabled: true,
      token: 'чужой-токен',
    });

    expect(syncPlanWeek({ today: '2026-02-01', getProgram: () => program })).toEqual({
      advanced: false,
      week: 0,
      reason: 'replaced',
    });
    expect(localStorage.getItem(PL_RUNTIME_KEY)).toBe('{"days":[],"startDate":"2026-01-01","track":"pl"}');
    expect(readPlanRuntimeSource()).toBeNull();
  });

  it('повторный вызов на той же неделе — без перезаписи', () => {
    const program = twoWeekProgram();
    writePlanRuntimeSource({ programId: program.meta.id, week: 2, startDate: '2026-01-05', enabled: true });
    localStorage.setItem(PL_RUNTIME_KEY, '{"marker":true}');

    expect(syncPlanWeek({ today: '2026-01-14', getProgram: () => program })).toEqual({
      advanced: false,
      week: 2,
      reason: 'actual',
    });
    expect(localStorage.getItem(PL_RUNTIME_KEY)).toBe('{"marker":true}');
  });

  it('не выходит за последнюю неделю программы', () => {
    const program = twoWeekProgram();
    writePlanRuntimeSource({ programId: program.meta.id, week: 1, startDate: '2026-01-05', enabled: true });

    expect(syncPlanWeek({ today: '2026-03-30', getProgram: () => program })).toEqual({ advanced: true, week: 2 });
    expect(JSON.parse(localStorage.getItem(PL_RUNTIME_KEY) || '{}').startDate).toBe('2026-01-12');
  });

  it('disabled и удалённая программа не переключают план', () => {
    const program = twoWeekProgram();
    writePlanRuntimeSource({ programId: program.meta.id, week: 1, startDate: '2026-01-05', enabled: false });
    expect(syncPlanWeek({ today: '2026-01-20', getProgram: () => program }).reason).toBe('disabled');

    writePlanRuntimeSource({ programId: 'нет-такой', week: 1, startDate: '2026-01-05', enabled: true });
    expect(syncPlanWeek({ today: '2026-01-20', getProgram: () => null }).reason).toBe('no-program');
  });

  it('битый sidecar игнорируется', () => {
    localStorage.setItem(PL_RUNTIME_SRC_KEY, '{"programId":"x","week":0,"startDate":"bad"}');
    expect(readPlanRuntimeSource()).toBeNull();
    expect(syncPlanWeek({ today: '2026-01-20' }).reason).toBe('no-source');
  });

  it('живая тренировка не даёт переключить неделю под плеером', () => {
    const program = twoWeekProgram();
    writePlanRuntimeSource({ programId: program.meta.id, week: 1, startDate: '2026-01-05', enabled: true });
    localStorage.setItem(
      'he_workout_active_v1',
      JSON.stringify({ exercises: [{ name: 'Жим', sets: [{ reps: 8 }] }], savedAt: Date.now() }),
    );

    expect(syncPlanWeek({ today: '2026-01-12', getProgram: () => program })).toEqual({
      advanced: false,
      week: 1,
      reason: 'session-active',
    });
    expect(localStorage.getItem(PL_RUNTIME_KEY)).toBeNull();

    // Сессия закончилась — следующая синхронизация переключает неделю.
    localStorage.removeItem('he_workout_active_v1');
    expect(syncPlanWeek({ today: '2026-01-12', getProgram: () => program })).toEqual({ advanced: true, week: 2 });
  });

  it('брошенный/пустой/битый черновик сессии не блокирует авто-переход навсегда', () => {
    const program = twoWeekProgram();
    const fresh = (payload: unknown) =>
      localStorage.setItem('he_workout_active_v1', typeof payload === 'string' ? payload : JSON.stringify(payload));

    writePlanRuntimeSource({ programId: program.meta.id, week: 1, startDate: '2026-01-05', enabled: true });
    // Старше 24 ч — уже не живая, даже с подходами.
    fresh({ exercises: [{ sets: [{ reps: 8 }] }], savedAt: Date.now() - 25 * 60 * 60 * 1000 });
    expect(syncPlanWeek({ today: '2026-01-12', getProgram: () => program })).toMatchObject({ advanced: true, week: 2 });

    localStorage.removeItem(PL_RUNTIME_KEY);
    writePlanRuntimeSource({ programId: program.meta.id, week: 1, startDate: '2026-01-05', enabled: true });
    // Пустой черновик без явного старта — не сессия, план переключается.
    fresh({ exercises: [], savedAt: Date.now() });
    expect(syncPlanWeek({ today: '2026-01-12', getProgram: () => program })).toMatchObject({ advanced: true, week: 2 });

    writePlanRuntimeSource({ programId: program.meta.id, week: 1, startDate: '2026-01-05', enabled: true });
    fresh('{битый');
    expect(syncPlanWeek({ today: '2026-01-12', getProgram: () => program })).toMatchObject({ advanced: true, week: 2 });

    // Явный старт без подходов и свежее время — живая.
    localStorage.removeItem(PL_RUNTIME_KEY);
    writePlanRuntimeSource({ programId: program.meta.id, week: 1, startDate: '2026-01-05', enabled: true });
    fresh({ exercises: [], startedWithoutSets: true, savedAt: Date.now() });
    expect(syncPlanWeek({ today: '2026-01-12', getProgram: () => program }).reason).toBe('session-active');
  });

  it('программа сокращена ниже опубликованной недели — пересобирает на последнюю доступную без сдвига в прошлое', () => {
    const program = multiWeekProgram(8);
    writePlanRuntimeSource({ programId: program.meta.id, week: 8, startDate: '2026-01-05', enabled: true });
    // Программу сократили до 6 недель уже после публикации недели 8.
    program.bb!.weeks = program.bb!.weeks.slice(0, 6);
    program.meta.weeks = 6;

    const result = syncPlanWeek({ today: '2026-01-05', getProgram: () => program });

    expect(result).toEqual({ advanced: true, week: 6 });
    const payload = JSON.parse(localStorage.getItem(PL_RUNTIME_KEY) || '{}');
    expect(payload.week).toBe(6);
    // Якорь не сдвигается на 2 недели назад: неделя 6 стартует с source.startDate (сегодня),
    // а не с даты, которая уже в прошлом — иначе все дни выглядели бы пропущенными.
    expect(payload.startDate).toBe('2026-01-05');
    expect(payload.days[0].exercises[0].targetSets[0].weight).toBe(130);
    expect(readPlanRuntimeSource()).toMatchObject({ week: 6, startDate: '2026-01-05', enabled: true });
  });

  it('после сокращения программы при более поздней дате якорь не остаётся в прошлом (дни не missed)', () => {
    const program = multiWeekProgram(8);
    writePlanRuntimeSource({ programId: program.meta.id, week: 8, startDate: '2026-01-05', enabled: true });
    program.bb!.weeks = program.bb!.weeks.slice(0, 6);
    program.meta.weeks = 6;

    expect(syncPlanWeek({ today: '2026-01-12', getProgram: () => program })).toEqual({ advanced: true, week: 6 });
    const payload = JSON.parse(localStorage.getItem(PL_RUNTIME_KEY) || '{}');
    expect(payload.startDate).toBe('2026-01-12');
    const dates = planDatesForIndexes({
      planDays: payload.days.length,
      startDate: payload.startDate,
      planDayOfWeeks: payload.days.map((day: { dayOfWeek?: number }) => day.dayOfWeek),
    });
    expect(dates).not.toBeNull();
    expect(dates!.every((date) => date >= '2026-01-12')).toBe(true);
  });

  it('после авто-перехода дата → день плана ведёт на контент новой недели', () => {
    const program = twoWeekProgram();
    writePlanRuntimeSource({ programId: program.meta.id, week: 1, startDate: '2026-01-05', enabled: true });
    expect(syncPlanWeek({ today: '2026-01-12', getProgram: () => program })).toMatchObject({ advanced: true, week: 2 });

    const payload = JSON.parse(localStorage.getItem(PL_RUNTIME_KEY) || '{}');
    const days = payload.days as Array<{ dayOfWeek?: number; exercises: Array<{ targetSets: unknown[] }> }>;
    // Контент новой недели — в дне с реальными подходами (пустые слоты не в счёт).
    const withWork = days.findIndex((day) => day.exercises[0]?.targetSets.length);
    expect(withWork).toBeGreaterThan(-1);
    const index = pickPlanDayIndex({
      iso: '2026-01-12',
      planDays: days.length,
      startDate: payload.startDate,
      planDayOfWeeks: days.map((day) => day.dayOfWeek),
    });
    expect(index).toBe(withWork);
    expect(days[index].exercises[0].targetSets[0]).toEqual({ weight: 105, reps: 6, rir: 1 });
  });
});
