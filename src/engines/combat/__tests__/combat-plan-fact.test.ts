/**
 * combat-plan-fact.test.ts — G4: «план vs факт» единоборств.
 *
 * Фикстура детерминирована: якорь 2026-01-05 (Пн), «сегодня» 2026-01-14 (Ср).
 * Неделя 1 = 05–11.01 (прошла), неделя 2 = 12–18.01 (идёт; наступили только
 * Пн 12 и Ср 14), недели 3–4 — впереди. План — 3 сессии/нед (дни 1/3/5 = Пн/Ср/Пт).
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlanFact } from '../combat-plan-fact.engine';
import type { CombatPlan } from '../combat.types';
import type { WorkoutSession } from '../../workout-logger.engine';

const START = '2026-01-05';
const TODAY = '2026-01-14';

function makePlan(opts: { startDate?: string | null; deloadWeek?: number; days?: number[] } = {}): CombatPlan {
  const weeks = 4;
  const days = opts.days ?? [1, 3, 5];
  return {
    id: 'cb-plan-fact-fixture',
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks,
    patternId: 'cb_3',
    rationale: [],
    weeksData: Array.from({ length: weeks }, (_, i) => {
      const week = i + 1;
      return {
        week,
        phase: 'accumulation' as const,
        deload: opts.deloadWeek === week,
        sessions: days.map((day) => ({
          day,
          week,
          sessionTag: day === 1 ? 'upper_power' : day === 3 ? 'lower_power' : 'full_conditioning',
          character: 'тяж' as const,
          exercises: [],
        })),
      };
    }),
    inputSnapshot: {
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks,
      daysPerWeek: 3,
      startDate: opts.startDate === undefined ? START : opts.startDate,
    },
  };
}

let seq = 0;
function session(date: string, weekNumber?: number, sets = 1): WorkoutSession {
  seq += 1;
  return {
    sessionId: `fact-sess-${seq}`,
    date,
    startTime: '18:00',
    endTime: '19:00',
    durationMin: 60,
    focus: 'Зал',
    exercises:
      sets > 0
        ? [
            {
              exerciseId: 'bench_press',
              exerciseName: 'Жим штанги лёжа',
              pattern: 'horizontal_push',
              muscleGroup: 'chest',
              order: 1,
              totalVolume: 500,
              best1RM: 0,
              avgRPE: 8,
              sets: [{ setNumber: 1, weightKg: 100, reps: 5, rpe: 8, rir: 2, isPR: false, notes: '' }],
            },
          ]
        : [],
    totalVolume: 500,
    totalSets: sets,
    totalReps: 5,
    avgIntensity: 8,
    prCount: 0,
    notes: '',
    weekNumber,
    mesocycleWeek: 1,
  };
}

const build = (plan: CombatPlan, sessions: WorkoutSession[] = [], today = TODAY) =>
  buildCombatPlanFact({ plan, sessions, startDate: plan.inputSnapshot?.startDate ?? undefined, today });

describe('buildCombatPlanFact: якорь и состояние', () => {
  it('без валидного startDate — no-plan, не «начался сегодня»', () => {
    const fact = build(makePlan({ startDate: null }), [session(START, 1)]);
    expect(fact).toEqual({
      state: 'no-plan',
      pct: null,
      plannedDue: 0,
      done: 0,
      weeks: [],
      missed: [],
      unlinked: 0,
      extraDays: 0,
    });
  });

  it('битый startDate не принимается за якорь', () => {
    const plan = makePlan();
    const fact = buildCombatPlanFact({ plan, sessions: [], startDate: '2026-02-31', today: TODAY });
    expect(fact.state).toBe('no-plan');
    expect(fact.pct).toBeNull();
  });

  it('пустой журнал — no-sessions, pct null, долг не наступивших недель не выдумывается', () => {
    const fact = build(makePlan(), []);
    expect(fact.state).toBe('no-sessions');
    expect(fact.pct).toBeNull();
    expect(fact.done).toBe(0);
    // неделя 1 (3) + наступившие дни недели 2 (Пн 12 и Ср 14); Пт 16 ещё не наступила
    expect(fact.plannedDue).toBe(5);
    expect(fact.weeks.map((w) => w.status)).toEqual(['behind', 'in-progress', 'upcoming', 'upcoming']);
    expect(fact.weeks.every((w) => w.pct === null)).toBe(true);
  });

  it('границы недель — локальная арифметика от понедельника якоря, без UTC-сдвига', () => {
    const fact = build(makePlan(), []);
    expect(fact.weeks[0]).toMatchObject({ start: '2026-01-05', end: '2026-01-11', planned: 3, due: 3 });
    expect(fact.weeks[1]).toMatchObject({ start: '2026-01-12', end: '2026-01-18', planned: 3, due: 2 });
  });
});

describe('buildCombatPlanFact: неделя 1', () => {
  it('2 факта из 3 плановых дней — 67% и behind', () => {
    const fact = build(makePlan(), [session('2026-01-05', 1), session('2026-01-07', 1)]);
    const w1 = fact.weeks[0]!;
    expect(w1.done).toBe(2);
    expect(w1.due).toBe(3);
    expect(w1.pct).toBe(67);
    expect(w1.status).toBe('behind');
    // общий pct: 2 из 5 наступивших (40%), а не 2 из 3 недели 1
    expect(fact.pct).toBe(40);
    expect(fact.done).toBe(2);
    // пропущена только Пт 09 — две другие даты закрыты
    expect(fact.missed).toEqual(['Нед 1 · Фулбоди + кондиция']);
  });

  it('3 факта из 3 — 100% и done', () => {
    const fact = build(makePlan(), [session('2026-01-05', 1), session('2026-01-07', 1), session('2026-01-09', 1)]);
    expect(fact.weeks[0]!.done).toBe(3);
    expect(fact.weeks[0]!.pct).toBe(100);
    expect(fact.weeks[0]!.status).toBe('done');
    expect(fact.missed).toEqual([]);
    expect(fact.pct).toBe(60); // 3 из 5 наступивших
  });

  it('прошлая неделя без факта — behind, пропуски названы', () => {
    const fact = build(makePlan(), []);
    expect(fact.weeks[0]!.status).toBe('behind');
    expect(fact.missed).toHaveLength(3);
    expect(fact.missed[0]).toBe('Нед 1 · Верх · тяж');
    expect(fact.missed[1]).toBe('Нед 1 · Низ · тяж');
    // текущая неделя ещё идёт — её дни не «пропущены»
    expect(fact.missed.some((m) => m.startsWith('Нед 2'))).toBe(false);
  });
});

describe('buildCombatPlanFact: день плана — день недели', () => {
  it('якорь в среду: воскресенье не плановый день, Пн недели 1 уезжает на +7', () => {
    const plan = makePlan({ startDate: '2026-01-07' });
    // Воскресенье 11.01 пришло, но плановых дней на него нет: Пн/Ср/Пт.
    const sunday = buildCombatPlanFact({
      plan,
      startDate: '2026-01-07',
      today: '2026-01-11',
      sessions: [session('2026-01-07', 1), session('2026-01-09', 1), session('2026-01-11', 1)],
    });
    const w1 = sunday.weeks[0]!;
    // неделя 1 — 7-дневный блок от старта: 07–13.01, в нём и перенесённый Пн 12
    expect(w1).toMatchObject({ start: '2026-01-07', end: '2026-01-13', planned: 3, due: 2, done: 2, pct: 100 });
    expect(w1.status).toBe('in-progress');
    // Пн 12 ещё впереди — значит, день 1 стоит на понедельнике, а не на старте.
    expect(sunday.unlinked).toBe(1); // Вс 11 — вне плана
    expect(sunday.extraDays).toBe(1);
  });

  it('якорь в среду: Пн недели 2 — 19.01, а не перенесённый Пн 12.01 недели 1', () => {
    const plan = makePlan({ startDate: '2026-01-07' });
    const fact = buildCombatPlanFact({
      plan,
      startDate: '2026-01-07',
      today: '2026-01-14',
      sessions: [
        session('2026-01-07', 1), // Ср недели 1
        session('2026-01-09', 1), // Пт недели 1
        session('2026-01-12'), // Пн недели 1 (перенесён на +7)
      ],
    });
    const [w1, w2] = fact.weeks;
    expect(w1).toMatchObject({ planned: 3, due: 3, done: 3, pct: 100, status: 'done' });
    // К 14.01 у недели 2 наступила только среда: Пн 19 ещё впереди. Если бы
    // неделя 2 подхватила Пн 12, due был бы 2, а не 1.
    expect(w2).toMatchObject({ start: '2026-01-14', end: '2026-01-20', planned: 3, due: 1, done: 0, pct: 0 });
    expect(w2.status).toBe('in-progress');
    expect(fact.unlinked).toBe(0);
    expect(fact.missed).toEqual([]);
  });

  it('внеплановый сб при пропущенной пт не даёт 100% и не отменяет пропуск', () => {
    const fact = build(
      makePlan(),
      [session('2026-01-05', 1), session('2026-01-07', 1), session('2026-01-10', 1)],
      '2026-01-12',
    );
    const w1 = fact.weeks[0]!;
    expect(w1).toMatchObject({ due: 3, done: 2, pct: 67, status: 'behind' });
    expect(fact.pct).toBe(50); // 2 из 4 наступивших (Пн 12 недели 2 ещё открыт)
    expect(fact.pct).not.toBe(100);
    expect(fact.missed).toEqual(['Нед 1 · Фулбоди + кондиция']);
    expect(fact.extraDays).toBe(1);
    expect(fact.unlinked).toBe(1);
  });
});

describe('buildCombatPlanFact: привязка записей журнала', () => {
  it('weekNumber — подсказка: чужая/ISO неделя и её отсутствие не мешают привязке по дате', () => {
    const fact = build(makePlan(), [
      session('2026-01-12', 9), // weekNumber вне плана, но дата — Пн недели 2
      session('2026-01-14'), // weekNumber нет (CSV-импорт), дата — Ср недели 2
      session('2026-01-06', 2), // вторник — не плановый день, номер недели не спасает
    ]);
    expect(fact.weeks[1]!.done).toBe(2);
    expect(fact.done).toBe(2);
    expect(fact.unlinked).toBe(1);
    expect(fact.extraDays).toBe(1);
  });

  it('номер недели не переставляет дату: факт 07.01 при weekNumber 3 — это неделя 1', () => {
    const fact = build(makePlan(), [session('2026-01-07', 3)]);
    expect(fact.weeks[0]!.done).toBe(1);
    expect(fact.weeks[2]!.done).toBe(0);
    expect(fact.unlinked).toBe(0);
  });

  it('дата вне плановых дней — unlinked, а не «выполненный день»', () => {
    const fact = build(makePlan(), [session('2026-01-06', 2)]);
    expect(fact.unlinked).toBe(1);
    expect(fact.weeks[1]!.done).toBe(0);
    expect(fact.done).toBe(0);
  });

  it('две тренировки в один день — один день', () => {
    const fact = build(makePlan(), [session('2026-01-05', 1), session('2026-01-05', 1)]);
    expect(fact.weeks[0]!.done).toBe(1);
    expect(fact.done).toBe(1);
    expect(fact.unlinked).toBe(0);
    expect(fact.extraDays).toBe(0);
  });

  it('будущая дата игнорируется — не done и не «вне плана»', () => {
    const fact = build(makePlan(), [
      session('2026-01-05', 1),
      session('2026-01-16', 2), // Пт недели 2 ещё не наступила
      session('2026-01-20', 3), // неделя 3 ещё не наступила
    ]);
    expect(fact.done).toBe(1);
    expect(fact.weeks[1]!.done).toBe(0);
    expect(fact.unlinked).toBe(0);
    expect(fact.extraDays).toBe(0);
  });

  it('текущая неделя — in-progress даже с 0 фактов', () => {
    const fact = build(makePlan(), [session('2026-01-05', 1)]);
    const w2 = fact.weeks[1]!;
    expect(w2.status).toBe('in-progress');
    expect(w2.done).toBe(0);
    expect(w2.due).toBe(2);
    expect(w2.pct).toBe(0);
  });

  it('пометки и пропуски ограничены шестью', () => {
    // якорь уведён в прошлое: все 4 недели завершены, пропусков 12
    const plan = makePlan({ startDate: '2025-12-01' });
    const fact = buildCombatPlanFact({ plan, sessions: [], startDate: '2025-12-01', today: TODAY });
    expect(fact.missed).toHaveLength(6);
    expect(fact.missed[0]).toBe('Нед 1 · Верх · тяж');
  });
});

describe('buildCombatPlanFact: журнал без реальных тренировок', () => {
  it('записи без подходов не превращают no-sessions в 0%', () => {
    const fact = build(makePlan(), [session('2026-01-05', 1, 0), session('2026-01-07', 1, 0)]);
    expect(fact.state).toBe('no-sessions');
    expect(fact.pct).toBeNull();
    expect(fact.done).toBe(0);
    expect(fact.weeks.every((w) => w.pct === null)).toBe(true);
  });

  it('одна запись с подходами среди пустых — уже tracking', () => {
    const fact = build(makePlan(), [session('2026-01-05', 1, 0), session('2026-01-07', 1)]);
    expect(fact.state).toBe('tracking');
    expect(fact.weeks[0]!.done).toBe(1);
    expect(fact.pct).toBe(20); // 1 из 5 наступивших
  });
});

describe('buildCombatPlanFact: разгрузочная неделя', () => {
  it('deload не обнуляет плановые сессии — долг и пропуски считаются как у обычной', () => {
    const plan = makePlan({ deloadWeek: 1 });
    const empty = build(plan, []);
    expect(empty.weeks[0]!.deload).toBe(true);
    expect(empty.weeks[0]!.planned).toBe(3);
    expect(empty.weeks[0]!.due).toBe(3);
    expect(empty.plannedDue).toBe(5);
    expect(empty.missed[0]).toBe('Нед 1 · Верх · тяж');

    const closed = build(plan, [session('2026-01-05', 1), session('2026-01-07', 1), session('2026-01-09', 1)]);
    expect(closed.weeks[0]!.status).toBe('done');
    expect(closed.weeks[0]!.pct).toBe(100);
  });
});
