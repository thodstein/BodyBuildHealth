/**
 * ta-session-runner-2026-12.test.ts — движок тренажёра тренировки ТА/стронга (P1-1):
 * make/miss-лог сетов, «следующий вес», e1RM Эпли, сводка сессии, отчёт цикла,
 * локальное хранилище (round-trip/cap/отсутствие localStorage).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  SESSION_LOG_CAP,
  SESSION_LOG_KEY,
  appendSessionSetLog,
  buildSessionReportText,
  cycleReport,
  estimateE1RM,
  loadSessionLog,
  makeSetLog,
  saveSessionLog,
  sessionSummary,
  suggestNextWeight,
  type SSessionSetLog,
} from '../strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

const BASE_LOG = {
  planId: 'plan-1',
  week: 1,
  day: 1,
  sessionTag: 'snatch_day',
  exerciseId: 'snatch',
  exerciseName: 'Рывок',
  setIndex: 0,
  targetWeightKg: 80,
  targetReps: 3,
  actualWeightKg: 80,
  actualReps: 3,
};

function planFixture(): StrengthSportPlan {
  return {
    id: 'plan-1',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'test-pattern',
    workMax: {},
    rationale: [],
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                group: 'olympic',
                pattern: 'snatch',
                role: 'primary',
                character: 'тяж',
                sets: 2,
                reps: '3',
                rir: 2,
                weight: 80,
                workSets: [
                  { reps: 3, rir: 2, weight: 80 },
                  { reps: 3, rir: 2, weight: 85 },
                ],
              },
              {
                id: 'back_squat',
                name: 'Присед',
                group: 'legs',
                pattern: 'squat',
                role: 'accessory',
                character: 'тяж',
                sets: 1,
                reps: '5',
                rir: 2,
                weight: 120,
                workSets: [{ reps: 5, rir: 2, weight: 120 }],
              },
            ],
          },
          {
            day: 2,
            week: 1,
            sessionTag: 'clean_day',
            character: 'тяж',
            exercises: [
              {
                id: 'clean',
                name: 'Толчок',
                group: 'olympic',
                pattern: 'clean',
                role: 'primary',
                character: 'тяж',
                sets: 2,
                reps: '2',
                rir: 2,
                weight: 100,
                workSets: [
                  { reps: 2, rir: 2, weight: 100 },
                  { reps: 2, rir: 2, weight: 105 },
                ],
              },
            ],
          },
        ],
      },
      {
        week: 2,
        phase: 'intensification',
        sessions: [
          {
            day: 1,
            week: 2,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                group: 'olympic',
                pattern: 'snatch',
                role: 'primary',
                character: 'тяж',
                sets: 2,
                reps: '2',
                rir: 1,
                weight: 90,
                workSets: [
                  { reps: 2, rir: 1, weight: 90 },
                  { reps: 2, rir: 1, weight: 95 },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe('makeSetLog: make/miss и повторные сеты', () => {
  it('made: цель достигнута, missedReps=0, дата из локального календаря', () => {
    const now = new Date(2026, 11, 16, 12, 0, 0).getTime();
    const made = makeSetLog({ ...BASE_LOG, now });
    expect(made.made).toBe(true);
    expect(made.missedReps).toBe(0);
    expect(made.targetWeightKg).toBe(80);
    expect(made.targetReps).toBe(3);
    expect(made.actualWeightKg).toBe(80);
    expect(made.actualReps).toBe(3);
    expect(made.date).toBe('2026-12-16');
    expect(made.ts).toBe(now);
    expect(made.setIndex).toBe(0);
    expect(made.id).toBeTruthy();
    expect('rpe' in made).toBe(false);
    expect('note' in made).toBe(false);
  });

  it('miss: actualReps < target → missedReps>0, made=false; опциональные rpe/note сохраняются', () => {
    const miss = makeSetLog({
      ...BASE_LOG,
      actualReps: 2,
      markedMiss: true,
      rpe: 9.5,
      note: 'сорвал проводку',
      date: '2026-12-16',
      now: 5000,
    });
    expect(miss.made).toBe(false);
    expect(miss.missedReps).toBe(1);
    expect(miss.actualReps).toBe(2);
    expect(miss.rpe).toBe(9.5);
    expect(miss.note).toBe('сорвал проводку');
    expect(miss.date).toBe('2026-12-16');
  });

  it('markedMiss=true делает запись промахом даже при actualReps >= target; explicit date сохраняется', () => {
    const marked = makeSetLog({
      ...BASE_LOG,
      actualReps: 3,
      markedMiss: true,
      date: '2026-01-09',
      now: 1000,
    });
    expect(marked.made).toBe(false);
    expect(marked.missedReps).toBe(0);
    expect(marked.date).toBe('2026-01-09');
  });

  it('один и тот же сет в ту же дату имеет тот же id (повторная запись заменяет)', () => {
    const a = makeSetLog({ ...BASE_LOG, date: '2026-12-16', now: 1000 });
    const b = makeSetLog({ ...BASE_LOG, date: '2026-12-16', actualReps: 2, markedMiss: true, now: 2000 });
    expect(b.id).toBe(a.id);
    const otherDay = makeSetLog({ ...BASE_LOG, date: '2026-12-17', now: 3000 });
    expect(otherDay.id).not.toBe(a.id);
  });
});

describe('estimateE1RM: формула Эпли', () => {
  it('считает weight*(1+reps/30), нули/отрицательные → 0', () => {
    expect(estimateE1RM(100, 5)).toBeCloseTo(116.6667, 3);
    expect(estimateE1RM(80, 3)).toBeCloseTo(88, 10);
    expect(estimateE1RM(120, 5)).toBeCloseTo(140, 10);
    expect(estimateE1RM(0, 5)).toBe(0);
    expect(estimateE1RM(100, 0)).toBe(0);
    expect(estimateE1RM(-100, 5)).toBe(0);
    expect(estimateE1RM(100, -3)).toBe(0);
  });
});

describe('suggestNextWeight: план / после made / после miss', () => {
  const plan = planFixture();
  const snatch = plan.weeksData[0].sessions[0].exercises[0];

  it('нет логов → плановый вес текущего сета (или вес упражнения)', () => {
    expect(suggestNextWeight(snatch, 0, [])).toBe(80);
    expect(suggestNextWeight(snatch, 1, [])).toBe(85);
    expect(suggestNextWeight({ ...snatch, workSets: [] }, 0, [])).toBe(80);
  });

  it('последний сет made → плановый вес следующего сета', () => {
    const made0 = makeSetLog({ ...BASE_LOG, setIndex: 0, actualReps: 3, date: '2026-12-16', now: 1000 });
    expect(suggestNextWeight(snatch, 1, [made0], plan.id)).toBe(85);
  });

  it('последний сет miss → повтор фактического веса без автоповышения', () => {
    const miss0 = makeSetLog({
      ...BASE_LOG,
      setIndex: 0,
      actualWeightKg: 77.5,
      actualReps: 2,
      markedMiss: true,
      date: '2026-12-16',
      now: 1000,
    });
    expect(suggestNextWeight(snatch, 1, [miss0], plan.id)).toBe(77.5);
  });

  it('фильтр по planId и последний по ts', () => {
    const otherPlan = makeSetLog({
      ...BASE_LOG,
      planId: 'other-plan',
      actualWeightKg: 70,
      actualReps: 2,
      markedMiss: true,
      date: '2026-12-16',
      now: 9999,
    });
    expect(suggestNextWeight(snatch, 1, [otherPlan], plan.id)).toBe(85);

    const missLater = makeSetLog({
      ...BASE_LOG,
      setIndex: 1,
      actualWeightKg: 82.5,
      actualReps: 2,
      markedMiss: true,
      date: '2026-12-16',
      now: 3000,
    });
    const madeEarlier = makeSetLog({
      ...BASE_LOG,
      setIndex: 0,
      actualWeightKg: 80,
      actualReps: 3,
      date: '2026-12-16',
      now: 1000,
    });
    expect(suggestNextWeight(snatch, 2, [madeEarlier, missLater], plan.id)).toBe(82.5);
  });
});

describe('sessionSummary: сводка сессии, e1RM и PR', () => {
  const plan = planFixture();

  function sessionLogs() {
    const hist = makeSetLog({
      ...BASE_LOG,
      week: 1,
      day: 2,
      sessionTag: 'clean_day',
      targetWeightKg: 70,
      targetReps: 5,
      actualWeightKg: 70,
      actualReps: 5,
      date: '2026-12-01',
      now: 1000,
    });
    const set0 = makeSetLog({
      ...BASE_LOG,
      setIndex: 0,
      targetWeightKg: 80,
      targetReps: 3,
      actualWeightKg: 80,
      actualReps: 3,
      date: '2026-12-16',
      now: 2000,
    });
    const set1 = makeSetLog({
      ...BASE_LOG,
      setIndex: 1,
      targetWeightKg: 85,
      targetReps: 3,
      actualWeightKg: 85,
      actualReps: 2,
      markedMiss: true,
      date: '2026-12-16',
      now: 3000,
    });
    const squat = makeSetLog({
      ...BASE_LOG,
      exerciseId: 'back_squat',
      exerciseName: 'Присед',
      setIndex: 0,
      targetWeightKg: 120,
      targetReps: 5,
      actualWeightKg: 120,
      actualReps: 5,
      date: '2026-12-16',
      now: 4000,
    });
    const otherPlan = makeSetLog({
      ...BASE_LOG,
      planId: 'other-plan',
      actualWeightKg: 200,
      actualReps: 5,
      date: '2026-12-16',
      now: 5000,
    });
    return { hist, set0, set1, squat, otherPlan };
  }

  it('плановые/залогированные/сделанные/объём/выполнение и e1RM по упражнениям', () => {
    const { hist, set0, set1, squat, otherPlan } = sessionLogs();
    const summary = sessionSummary(plan, [hist, set0, set1, squat, otherPlan], { week: 1, day: 1 });
    expect(summary.plannedSets).toBe(3); // Рывок 2 сета + Присед 1 сет
    expect(summary.totalSetsPlanned).toBe(3);
    expect(summary.loggedSets).toBe(3);
    expect(summary.madeSets).toBe(2);
    expect(summary.missedSets).toBe(1);
    expect(summary.missedReps).toBe(1);
    // 80*3 + 85*2 + 120*5 = 240 + 170 + 600
    expect(summary.volumeKg).toBe(1010);
    expect(summary.completionPct).toBe(100);

    const snatch = summary.e1rmByExercise.snatch;
    expect(snatch.exerciseName).toBe('Рывок');
    // 85 * (1 + 2/30) = 90.666...
    expect(snatch.e1rmKg).toBeCloseTo(90.6667, 3);
    expect(snatch.bestWeightKg).toBe(85);
    // история до сессии: 70 * (1 + 5/30) = 81.666...
    expect(snatch.prevBestKg).not.toBeNull();
    expect(snatch.prevBestKg as number).toBeCloseTo(81.6667, 3);
    expect(snatch.isPr).toBe(true);

    const squatSummary = summary.e1rmByExercise.back_squat;
    expect(squatSummary.e1rmKg).toBeCloseTo(140, 10);
    expect(squatSummary.prevBestKg).toBeNull();
    expect(squatSummary.isPr).toBe(false);

    expect(summary.prs).toHaveLength(1);
    expect(summary.prs[0].exerciseId).toBe('snatch');
  });

  it('без истории PR не ставится; с более высоким прошлым e1RM — тоже не PR', () => {
    const { set0 } = sessionLogs();
    const noHist = sessionSummary(plan, [set0], { week: 1, day: 1 });
    expect(noHist.plannedSets).toBe(3);
    expect(noHist.loggedSets).toBe(1);
    expect(noHist.madeSets).toBe(1);
    expect(noHist.completionPct).toBeCloseTo(33.3, 1);
    expect(noHist.e1rmByExercise.snatch.isPr).toBe(false);
    expect(noHist.e1rmByExercise.snatch.prevBestKg).toBeNull();
    expect(noHist.prs).toHaveLength(0);

    const highHist = makeSetLog({
      ...BASE_LOG,
      week: 1,
      day: 2,
      sessionTag: 'clean_day',
      targetWeightKg: 120,
      targetReps: 5,
      actualWeightKg: 120,
      actualReps: 5,
      date: '2026-12-01',
      now: 1000,
    });
    const lower = sessionSummary(plan, [highHist, set0], { week: 1, day: 1 });
    expect(lower.e1rmByExercise.snatch.prevBestKg as number).toBeCloseTo(140, 10);
    expect(lower.e1rmByExercise.snatch.e1rmKg).toBeCloseTo(88, 10);
    expect(lower.e1rmByExercise.snatch.isPr).toBe(false);
    expect(lower.prs).toHaveLength(0);
  });

  it('единая политика (волна 18): workSets: [] → 0 плановых сетов, legacy без workSets → sets', () => {
    const baseEx = plan.weeksData[0].sessions[0].exercises[0];
    const p: StrengthSportPlan = {
      ...plan,
      weeksData: [
        {
          ...plan.weeksData[0],
          sessions: [
            {
              ...plan.weeksData[0].sessions[0],
              exercises: [
                {
                  ...baseEx,
                  workSets: [],
                  sets: 4,
                },
              ],
            },
          ],
        },
      ],
    };
    // workSets — массив (даже пустой): plannedSetsForExerciseSS → 0 сетов,
    // как в buildWeekProgress/weekPlannedStats (обновлено осознанно, волна 18).
    const s = sessionSummary(p, [], { week: 1, day: 1 });
    expect(s.plannedSets).toBe(0);
    expect(s.loggedSets).toBe(0);
    expect(s.completionPct).toBe(0);
    expect(s.volumeKg).toBe(0);

    // Legacy-план без workSets: количество берётся из целого sets ≥ 0.
    const legacyEx: Record<string, unknown> = { ...baseEx, sets: 4 };
    delete legacyEx.workSets;
    const pLegacy: StrengthSportPlan = {
      ...plan,
      weeksData: [
        {
          ...plan.weeksData[0],
          sessions: [
            {
              ...plan.weeksData[0].sessions[0],
              exercises: [legacyEx as unknown as typeof baseEx],
            },
          ],
        },
      ],
    };
    const legacy = sessionSummary(pLegacy, [], { week: 1, day: 1 });
    expect(legacy.plannedSets).toBe(4);
    expect(legacy.loggedSets).toBe(0);
    expect(legacy.completionPct).toBe(0);
    expect(legacy.volumeKg).toBe(0);
  });
});

describe('cycleReport: недели цикла, make% и PR по неделям', () => {
  const plan = planFixture();

  function logs(): SSessionSetLog[] {
    const d = '2026-12-16';
    return [
      // Неделя 1: истории нет → PR не считаются
      makeSetLog({
        ...BASE_LOG,
        week: 1,
        day: 1,
        setIndex: 0,
        actualWeightKg: 80,
        actualReps: 3,
        date: d,
        now: 1000,
      }),
      makeSetLog({
        ...BASE_LOG,
        week: 1,
        day: 1,
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        targetWeightKg: 120,
        targetReps: 5,
        actualWeightKg: 120,
        actualReps: 5,
        date: d,
        now: 1100,
      }),
      // Неделя 2: Рывок 90×2 (e1RM 96 > 88 из недели 1) → PR; Присед 120×5 равен → не PR
      makeSetLog({
        ...BASE_LOG,
        week: 2,
        day: 1,
        setIndex: 0,
        targetWeightKg: 90,
        targetReps: 2,
        actualWeightKg: 90,
        actualReps: 2,
        date: d,
        now: 2000,
      }),
      makeSetLog({
        ...BASE_LOG,
        week: 2,
        day: 1,
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        targetWeightKg: 120,
        targetReps: 5,
        actualWeightKg: 120,
        actualReps: 5,
        date: d,
        now: 2100,
      }),
      makeSetLog({
        ...BASE_LOG,
        week: 2,
        day: 1,
        setIndex: 1,
        targetWeightKg: 80,
        targetReps: 2,
        actualWeightKg: 80,
        actualReps: 1,
        markedMiss: true,
        date: d,
        now: 2200,
      }),
      // Чужой план — шум
      makeSetLog({
        ...BASE_LOG,
        planId: 'other-plan',
        week: 1,
        day: 1,
        actualWeightKg: 300,
        actualReps: 5,
        date: d,
        now: 3000,
      }),
    ];
  }

  it('по неделям: план/сделано/объём/make%/промахи/PR и итог', () => {
    const report = cycleReport(plan, logs());
    expect(report.weeks).toHaveLength(2);

    const w1 = report.weeks[0];
    expect(w1.week).toBe(1);
    expect(w1.phase).toBe('accumulation');
    expect(w1.plannedSets).toBe(5); // день 1: 3, день 2: 2
    expect(w1.loggedSets).toBe(2);
    expect(w1.volumeKg).toBe(840); // 240 + 600
    expect(w1.madePct).toBe(100);
    expect(w1.missedReps).toBe(0);
    expect(w1.prs).toBe(0);

    const w2 = report.weeks[1];
    expect(w2.week).toBe(2);
    expect(w2.phase).toBe('intensification');
    expect(w2.plannedSets).toBe(2);
    expect(w2.loggedSets).toBe(3);
    expect(w2.volumeKg).toBe(860); // 180 + 600 + 80
    expect(w2.madePct).toBe(66.7);
    expect(w2.missedReps).toBe(1);
    expect(w2.prs).toBe(1);

    expect(report.plannedSets).toBe(7);
    expect(report.loggedSets).toBe(5);
    expect(report.volumeKg).toBe(1700);
    expect(report.madePct).toBe(80);
    expect(report.missedReps).toBe(1);
  });

  it('без логов: make% = null, PR=0, план считается', () => {
    const empty = cycleReport(plan, []);
    expect(empty.weeks.map((w) => w.loggedSets)).toEqual([0, 0]);
    expect(empty.weeks.map((w) => w.madePct)).toEqual([null, null]);
    expect(empty.weeks.map((w) => w.prs)).toEqual([0, 0]);
    expect(empty.plannedSets).toBe(7);
    expect(empty.loggedSets).toBe(0);
    expect(empty.volumeKg).toBe(0);
    expect(empty.madePct).toBeNull();
  });
});

describe('buildSessionReportText: читаемый текстовый отчёт', () => {
  const plan = planFixture();

  it('содержит заголовок, недели, объём, PR-список и оговорку про e1RM/локальность', () => {
    const entries: SSessionSetLog[] = [
      makeSetLog({
        ...BASE_LOG,
        week: 1,
        day: 1,
        actualWeightKg: 80,
        actualReps: 3,
        date: '2026-12-16',
        now: 1000,
      }),
      makeSetLog({
        ...BASE_LOG,
        week: 2,
        day: 1,
        setIndex: 0,
        targetWeightKg: 90,
        targetReps: 2,
        actualWeightKg: 90,
        actualReps: 2,
        date: '2026-12-16',
        now: 2000,
      }),
    ];
    const text = buildSessionReportText(plan, entries);
    expect(text).toContain('Отчёт цикла');
    expect(text).toContain('Неделя 1');
    expect(text).toContain('Неделя 2');
    expect(text).toContain('объём');
    expect(text).toContain('кг');
    expect(text).toContain('Итог цикла');
    expect(text).toContain('PR');
    // PR недели 2: Рывок 90×2 (e1RM 96) выше недели 1 (88)
    expect(text).toContain('★ Неделя 2');
    expect(text).toContain('Рывок');
    expect(text).toContain('e1RM');
    expect(text).toContain('оценк'); // «оценка Эпли»
    expect(text).toContain('данные локальны');
    expect(text).toContain('420'); // итог: 240 (80×3) + 180 (90×2)
  });

  it('без логов не бросает и пишет про отсутствие PR и оценку', () => {
    const text = buildSessionReportText(plan, []);
    expect(text).toContain('Неделя 1');
    expect(text).toContain('пока нет');
    expect(text).toContain('оценк');
    expect(text).toContain('данные локальны');
  });
});

describe('localStorage: round-trip, cap, битые данные и отсутствие хранилища', () => {
  it('save/load round-trip и запись под ключом SESSION_LOG_KEY', () => {
    const e = makeSetLog({
      ...BASE_LOG,
      actualReps: 2,
      markedMiss: true,
      rpe: 8.5,
      note: 'ок',
      date: '2026-12-16',
      now: 7000,
    });
    expect(saveSessionLog([e])).toBe(true);
    expect(localStorage.getItem(SESSION_LOG_KEY)).toBeTruthy();
    expect(loadSessionLog()).toEqual([e]);
  });

  it('save режет до SESSION_LOG_CAP, load читает не больше cap', () => {
    const many: SSessionSetLog[] = Array.from(
      { length: SESSION_LOG_CAP + 10 },
      (_, i) => ({ id: `cap-${i}` }) as SSessionSetLog,
    );
    expect(saveSessionLog(many)).toBe(true);
    const loaded = loadSessionLog();
    expect(loaded).toHaveLength(SESSION_LOG_CAP);
    expect(loaded[0].id).toBe('cap-10');
    expect(loaded[loaded.length - 1].id).toBe(`cap-${SESSION_LOG_CAP + 9}`);
  });

  it('appendSessionSetLog: dedup по id и cap', () => {
    const a = makeSetLog({ ...BASE_LOG, date: '2026-12-16', now: 1000 });
    const b = makeSetLog({
      ...BASE_LOG,
      setIndex: 1,
      targetWeightKg: 85,
      actualWeightKg: 85,
      date: '2026-12-16',
      now: 2000,
    });
    let list = appendSessionSetLog([], a);
    list = appendSessionSetLog(list, b);
    expect(list.map((x) => x.setIndex)).toEqual([0, 1]);

    const aMiss = makeSetLog({
      ...BASE_LOG,
      actualReps: 2,
      markedMiss: true,
      date: '2026-12-16',
      now: 3000,
    });
    expect(aMiss.id).toBe(a.id);
    const deduped = appendSessionSetLog(list, aMiss);
    expect(deduped).toHaveLength(2);
    expect(deduped[1].id).toBe(a.id);
    expect(deduped[1].made).toBe(false);
    expect(deduped[1].ts).toBe(3000);

    const many: SSessionSetLog[] = Array.from({ length: SESSION_LOG_CAP + 3 }, (_, i) => ({
      ...a,
      id: `id-${i}`,
      setIndex: i,
    }));
    const capped = appendSessionSetLog(many, { ...a, id: 'id-last', setIndex: 9999 });
    expect(capped).toHaveLength(SESSION_LOG_CAP);
    expect(capped[0].id).toBe('id-4');
    expect(capped[capped.length - 1].id).toBe('id-last');
  });

  it('битый JSON/не массив/мусорные элементы не бросают', () => {
    localStorage.setItem(SESSION_LOG_KEY, '{не json');
    expect(loadSessionLog()).toEqual([]);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify({ a: 1 }));
    expect(loadSessionLog()).toEqual([]);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([{ id: 'ok' }, { nope: 1 }, null, 42]));
    expect(loadSessionLog()).toEqual([{ id: 'ok' }, { nope: 1 }]);
  });

  it('отсутствие localStorage: load → [], save → false, без исключений', () => {
    const orig = (globalThis as any).localStorage;
    try {
      (globalThis as any).localStorage = undefined;
      expect(() => loadSessionLog()).not.toThrow();
      expect(loadSessionLog()).toEqual([]);
      expect(saveSessionLog([])).toBe(false);
    } finally {
      (globalThis as any).localStorage = orig;
    }
  });

  it('ошибка записи (квота) → save возвращает false, не бросает', () => {
    const orig = (globalThis as any).localStorage;
    try {
      (globalThis as any).localStorage = {
        getItem: () => null,
        setItem: () => {
          const err: any = new Error('QuotaExceededError');
          err.name = 'QuotaExceededError';
          throw err;
        },
        removeItem: () => {},
      };
      expect(() => saveSessionLog([])).not.toThrow();
      expect(saveSessionLog([])).toBe(false);
    } finally {
      (globalThis as any).localStorage = orig;
    }
  });
});
