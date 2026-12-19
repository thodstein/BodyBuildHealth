/**
 * ss-wave21-runner-plus.test.ts — волна 21 (раннер ТА/стронга, раунд 21a):
 *  - B-9: единая политика plannedSetsForExerciseSS в слотах/миссингах: workSets: [] → 0,
 *    legacy без workSets → целое sets ≥ 0;
 *  - B-12: suggestNextWeight матчит setIndex (история того же сета) + fallback на последнюю
 *    запись упражнения (того же occurrence), skipped/будущие/чужой planId игнорируются;
 *  - F-3: заметки сессий (he_ss_session_notes_v1: load/save/cap/quota) и заметки в
 *    buildSessionReportText (упражнение + сессия; не влияют на метрики; пустые не печатаются).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SESSION_NOTES_CAP,
  SESSION_NOTES_KEY,
  SESSION_NOTE_MAX_LEN,
  buildSessionReportText,
  cycleReport,
  loadSessionNote,
  loadSessionNotes,
  makeSkippedSetLog,
  parseSessionNoteStorageKey,
  saveSessionNote,
  sessionNoteStorageKey,
  suggestNextWeight,
  type SSessionSetLog,
} from '../strength-sport-session-runner.engine';
import {
  historyLogsForPlan,
  missingPlannedSlots,
  plannedSlotsForSession,
} from '../strength-sport-runner-history.engine';
import { plannedSetsForExerciseSS } from '../strength-sport-aggregates';
import type { StrengthSportExercise, StrengthSportPlan } from '../strength-sport.types';

const PLAN_ID = 'plan-w21';

function planFixture(): StrengthSportPlan {
  return {
    id: PLAN_ID,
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
                sets: 3,
                reps: '3',
                rir: 2,
                weight: 80,
                workSets: [
                  { reps: 3, rir: 2, weight: 80 },
                  { reps: 3, rir: 2, weight: 85 },
                  { reps: 2, rir: 2, weight: 90 },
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
              {
                id: 'back_squat',
                name: 'Присед',
                group: 'legs',
                pattern: 'squat',
                role: 'accessory',
                character: 'тяж',
                sets: 1,
                reps: '3',
                rir: 1,
                weight: 125,
                workSets: [{ reps: 3, rir: 1, weight: 125 }],
              },
            ],
          },
        ],
      },
    ],
  } as unknown as StrengthSportPlan;
}

function planWithSingleExercise(ex: Record<string, unknown>): StrengthSportPlan {
  const base = planFixture();
  return {
    ...base,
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
            exercises: [ex as unknown as StrengthSportExercise],
          },
        ],
      },
    ],
  };
}

function logEntry(over: Partial<SSessionSetLog> = {}): SSessionSetLog {
  return {
    id: 'log-default',
    planId: PLAN_ID,
    date: '2026-12-01',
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
    missedReps: 0,
    made: true,
    ts: 1000,
    ...over,
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe('B-9: workSets: [] + sets > 0 — единая политика 0 сетов', () => {
  it('plannedSlotsForSession/missingPlannedSlots/plannedSetsForExerciseSS: workSets: [] → 0; legacy без workSets → sets', () => {
    const emptyWsPlan = planWithSingleExercise({
      id: 'snatch',
      name: 'Рывок',
      sets: 4,
      reps: '3',
      rir: 2,
      weight: 80,
      workSets: [],
    });
    const emptyEx = emptyWsPlan.weeksData[0].sessions[0].exercises[0];
    expect(plannedSetsForExerciseSS(emptyEx)).toBe(0);
    expect(plannedSlotsForSession(emptyWsPlan, { week: 1, day: 1 })).toEqual([]);
    expect(missingPlannedSlots(emptyWsPlan, [], { week: 1, day: 1 })).toEqual({
      total: 0,
      logged: 0,
      missing: [],
      ambiguousSlots: [],
      warnings: [],
    });

    // Legacy без workSets: целое sets ≥ 0 → 4 слота по полям упражнения.
    const legacyPlan = planWithSingleExercise({
      id: 'snatch',
      name: 'Рывок',
      sets: 4,
      reps: '3',
      rir: 2,
      weight: 80,
    });
    const legacyEx = legacyPlan.weeksData[0].sessions[0].exercises[0];
    expect(plannedSetsForExerciseSS(legacyEx)).toBe(4);
    const legacySlots = plannedSlotsForSession(legacyPlan, { week: 1, day: 1 });
    expect(legacySlots).toHaveLength(4);
    expect(legacySlots.map((s) => s.setIndex)).toEqual([0, 1, 2, 3]);
    expect(legacySlots.every((s) => s.plannedWeightKg === 80 && s.plannedReps === 3)).toBe(true);
    expect(missingPlannedSlots(legacyPlan, [], { week: 1, day: 1 }).total).toBe(4);

    // Неконечное/дробное legacy sets → 0 (как plannedSetsForExerciseSS).
    const fracPlan = planWithSingleExercise({
      id: 'snatch',
      name: 'Рывок',
      sets: 2.5,
      reps: '3',
      rir: 2,
      weight: 80,
    });
    expect(plannedSlotsForSession(fracPlan, { week: 1, day: 1 })).toEqual([]);
  });
});

describe('B-12: suggestNextWeight по setIndex (история того же сета) + fallback', () => {
  const plan = planFixture();
  const week2Snatch = plan.weeksData[1].sessions[0].exercises[0]; // 2 сета: 90, 95
  const week1Snatch = plan.weeksData[0].sessions[0].exercises[0]; // 3 сета: 80, 85, 90

  it('2 сета с разными весами в прошлой неделе → setIndex 0/1 возвращают соответствующие (не по чужому ts)', () => {
    const logs: SSessionSetLog[] = [
      // set 0 — made (80, ts 2000 позже); set 1 — miss с фактическим 82.5 (ts 1000 раньше).
      logEntry({ id: 'w1s0', week: 1, day: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 2000 }),
      logEntry({
        id: 'w1s1',
        week: 1,
        day: 1,
        setIndex: 1,
        targetWeightKg: 85,
        actualWeightKg: 82.5,
        actualReps: 1,
        made: false,
        missedReps: 2,
        ts: 1000,
      }),
    ];
    const canonical = historyLogsForPlan(plan, logs);
    // set 0: своя запись made → плановый вес недели 2 (90); set 1: своя запись miss → фактический 82.5.
    expect(suggestNextWeight(week2Snatch, 0, canonical, plan.id)).toBe(90);
    expect(suggestNextWeight(week2Snatch, 1, canonical, plan.id)).toBe(82.5);

    // Обе записи made с обратным порядком ts: каждый сет получает плановый вес своего слота.
    const madeBoth = [
      logEntry({ id: 'm0', week: 1, day: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 1000 }),
      logEntry({
        id: 'm1',
        week: 1,
        day: 1,
        setIndex: 1,
        targetWeightKg: 85,
        actualWeightKg: 85,
        actualReps: 3,
        ts: 9000,
      }),
    ];
    const canonicalMade = historyLogsForPlan(plan, madeBoth);
    expect(suggestNextWeight(week2Snatch, 0, canonicalMade, plan.id)).toBe(90);
    expect(suggestNextWeight(week2Snatch, 1, canonicalMade, plan.id)).toBe(95);
  });

  it('skipped игнорируется: только skipped → плановый вес; skipped рядом с попыткой не перебивает её', () => {
    const skipSet0 = makeSkippedSetLog({
      planId: PLAN_ID,
      week: 1,
      day: 1,
      sessionTag: 'snatch_day',
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex: 0,
      targetWeightKg: 80,
      targetReps: 3,
      date: '2026-12-01',
      now: 1000,
    });
    expect(suggestNextWeight(week2Snatch, 0, [skipSet0], plan.id)).toBe(90);

    // Промах set 0 (w1d1) + skipped set 0 другой сессии (w1d2): skipped не учитывается.
    const missSet0 = logEntry({
      id: 'miss0',
      week: 1,
      day: 1,
      setIndex: 0,
      actualWeightKg: 77.5,
      actualReps: 1,
      made: false,
      missedReps: 2,
      ts: 500,
    });
    const skipOtherDay = { ...skipSet0, id: 'skip-w1d2', day: 2, ts: 9000 };
    expect(suggestNextWeight(week2Snatch, 0, [missSet0, skipOtherDay], plan.id)).toBe(77.5);
  });

  it('без истории этого сета — fallback: последняя запись упражнения (того же occurrence) по ts', () => {
    const logs = [
      logEntry({ id: 'f0', week: 1, day: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, made: true, ts: 1000 }),
      logEntry({
        id: 'f2',
        week: 1,
        day: 1,
        setIndex: 2,
        targetWeightKg: 90,
        actualWeightKg: 87.5,
        actualReps: 1,
        made: false,
        missedReps: 1,
        ts: 5000,
      }),
    ];
    const canonical = historyLogsForPlan(plan, logs);
    // set 0: своя история (made) → плановый 90; set 1: своей нет → последняя по ts запись упражнения (set 2 miss 87.5).
    expect(suggestNextWeight(week2Snatch, 0, canonical, plan.id)).toBe(90);
    expect(suggestNextWeight(week2Snatch, 1, canonical, plan.id)).toBe(87.5);
  });

  it('occurrence/currentSession/planId фильтры сохраняются', () => {
    // occurrence: запись другого вхождения не влияет даже в том же setIndex.
    const occLogs = [
      logEntry({
        id: 'occ0-miss',
        week: 1,
        day: 1,
        setIndex: 0,
        occurrence: 0,
        actualWeightKg: 77.5,
        actualReps: 1,
        made: false,
        missedReps: 2,
        ts: 1000,
      }),
      logEntry({
        id: 'occ1-made',
        week: 1,
        day: 1,
        setIndex: 0,
        occurrence: 1,
        actualWeightKg: 80,
        actualReps: 3,
        made: true,
        ts: 2000,
      }),
    ];
    expect(suggestNextWeight(week2Snatch, 0, occLogs, plan.id, undefined, 0)).toBe(77.5);
    expect(suggestNextWeight(week2Snatch, 0, occLogs, plan.id, undefined, 1)).toBe(90);

    // currentSession: будущая сессия (w2d1) не учитывается при просмотре w1d1; текущая (w1d1) учитывается.
    const futureLogs = [
      logEntry({
        id: 'w1s1-miss',
        week: 1,
        day: 1,
        setIndex: 1,
        targetWeightKg: 85,
        actualWeightKg: 82.5,
        actualReps: 1,
        made: false,
        missedReps: 2,
        ts: 1000,
      }),
      logEntry({
        id: 'future-made',
        week: 2,
        day: 1,
        setIndex: 1,
        targetWeightKg: 95,
        actualWeightKg: 95,
        actualReps: 2,
        made: true,
        ts: 9000,
      }),
    ];
    // Без currentSession set 1 берёт будущую made (та же запись сет 1, ts больше) → плановый 85.
    expect(suggestNextWeight(week1Snatch, 1, futureLogs, plan.id)).toBe(85);
    // С currentSession=w1d1 будущая отброшена → своя запись set 1 (miss 82.5).
    expect(suggestNextWeight(week1Snatch, 1, futureLogs, plan.id, { week: 1, day: 1 })).toBe(82.5);

    // planId: чужая запись с тем же setIndex и большим ts не учитывается.
    const foreignLogs = [
      logEntry({
        id: 'own',
        week: 1,
        day: 1,
        setIndex: 0,
        actualWeightKg: 77.5,
        actualReps: 1,
        made: false,
        missedReps: 2,
        ts: 1000,
      }),
      logEntry({
        id: 'foreign',
        planId: 'other-plan',
        week: 1,
        day: 1,
        setIndex: 0,
        actualWeightKg: 60,
        actualReps: 1,
        made: false,
        missedReps: 2,
        ts: 9999,
      }),
    ];
    expect(suggestNextWeight(week2Snatch, 0, foreignLogs, plan.id)).toBe(77.5);
  });
});

describe('F-3: заметки сессий (he_ss_session_notes_v1)', () => {
  it('sessionNoteStorageKey/parse: planId|date|week|day; save/load round-trip, trim, пустая удаляет, cap 200/280', () => {
    expect(SESSION_NOTES_KEY).toBe('he_ss_session_notes_v1');
    const ref = { planId: PLAN_ID, date: '2026-12-10', week: 1, day: 2 };
    expect(sessionNoteStorageKey(ref)).toBe(`${PLAN_ID}|2026-12-10|1|2`);
    expect(parseSessionNoteStorageKey(`${PLAN_ID}|2026-12-10|1|2`)).toEqual({
      planId: PLAN_ID,
      date: '2026-12-10',
      week: 1,
      day: 2,
    });
    expect(parseSessionNoteStorageKey('bad')).toBeNull();
    expect(parseSessionNoteStorageKey('a|b|c')).toBeNull();

    expect(saveSessionNote(ref, '  спина устала  ')).toBe(true);
    expect(loadSessionNote(ref)).toBe('спина устала');
    const raw = JSON.parse(localStorage.getItem(SESSION_NOTES_KEY) || '{}');
    expect(raw[sessionNoteStorageKey(ref)]).toBe('спина устала');

    // Пустая/пробельная заметка удаляет запись, а не хранит пустой шум.
    expect(saveSessionNote(ref, '   ')).toBe(true);
    expect(loadSessionNote(ref)).toBe('');
    expect(loadSessionNotes()).toEqual({});

    // Обрезка до 280 символов.
    saveSessionNote(ref, 'я'.repeat(SESSION_NOTE_MAX_LEN + 50));
    expect(loadSessionNote(ref)).toHaveLength(SESSION_NOTE_MAX_LEN);

    // Cap 200 записей: 205 разных сессий → остаются 200 последних (свежий ключ — в конце).
    for (let d = 1; d <= 205; d++) {
      saveSessionNote({ planId: PLAN_ID, date: '', week: 1, day: d }, `заметка ${d}`);
    }
    const map = loadSessionNotes();
    expect(Object.keys(map)).toHaveLength(SESSION_NOTES_CAP);
    expect(map[sessionNoteStorageKey({ planId: PLAN_ID, date: '', week: 1, day: 205 })]).toBe('заметка 205');
    expect(map[sessionNoteStorageKey({ planId: PLAN_ID, date: '', week: 1, day: 1 })]).toBeUndefined();
  });

  it('битый JSON → {}; квота/ошибка localStorage.setItem → честный false, данные не подменяются', () => {
    localStorage.setItem(SESSION_NOTES_KEY, '{не json');
    expect(loadSessionNotes()).toEqual({});
    expect(loadSessionNote({ planId: PLAN_ID, week: 1, day: 1 })).toBe('');

    const ref = { planId: PLAN_ID, date: '', week: 2, day: 1 };
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      expect(saveSessionNote(ref, 'не сохранится')).toBe(false);
      expect(localStorage.getItem(SESSION_NOTES_KEY)).toBe('{не json');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('F-3: заметки в buildSessionReportText (не влияют на метрики)', () => {
  it('заметка упражнения → строка «Заметка: …» (дедуп по упражнению/сессии/тексту); пустая не печатается', () => {
    const plan = planFixture();
    const logs: SSessionSetLog[] = [
      logEntry({ id: 's0', week: 1, day: 1, setIndex: 0, note: 'сорвал проводку', ts: 1000 }),
      logEntry({
        id: 's1',
        week: 1,
        day: 1,
        setIndex: 1,
        targetWeightKg: 85,
        actualWeightKg: 85,
        actualReps: 3,
        note: 'сорвал проводку',
        ts: 1100,
      }),
      logEntry({
        id: 's2',
        week: 1,
        day: 1,
        setIndex: 2,
        targetWeightKg: 90,
        targetReps: 2,
        actualWeightKg: 90,
        actualReps: 2,
        note: '   ',
        ts: 1200,
      }),
    ];
    const text = buildSessionReportText(plan, logs);
    expect(text).toContain('Заметки:');
    expect(text).toContain('Заметка: Рывок (нед 1 · дн 1) — сорвал проводку');
    // Дедуп: одна строка на упражнение/сессию, а не на каждый сет.
    expect(text.match(/Заметка: Рывок/g)).toHaveLength(1);
    expect(text).not.toContain('Заметка сессии');

    const noNotes = buildSessionReportText(plan, [logEntry({ id: 'plain', week: 1, day: 1, setIndex: 0, ts: 1000 })]);
    expect(noNotes).not.toContain('Заметки:');
    expect(noNotes).not.toContain('Заметка:');

    // Метрики не зависят от заметок (cycleReport одинаков без note).
    const stripped = logs.map((l) => {
      const { note: _note, ...rest } = l;
      return rest as SSessionSetLog;
    });
    expect(cycleReport(plan, logs)).toEqual(cycleReport(plan, stripped));
  });

  it('заметка сессии из opts.sessionNotes попадает в отчёт только для своего плана; пустая/чужая игнорируется', () => {
    const plan = planFixture();
    const logs = [
      logEntry({
        id: 'w2s0',
        week: 2,
        day: 1,
        setIndex: 0,
        targetWeightKg: 90,
        targetReps: 2,
        actualWeightKg: 90,
        actualReps: 2,
        ts: 2000,
      }),
    ];
    const notes = {
      [sessionNoteStorageKey({ planId: plan.id, date: '2026-12-15', week: 1, day: 1 })]: '  разминка дольше  ',
      [sessionNoteStorageKey({ planId: plan.id, date: '2026-12-22', week: 2, day: 1 })]: 'спина устала',
      [sessionNoteStorageKey({ planId: plan.id, date: '', week: 3, day: 1 })]: '   ',
      [sessionNoteStorageKey({ planId: 'other-plan', date: '', week: 1, day: 1 })]: 'чужая',
    };
    const text = buildSessionReportText(plan, logs, { sessionNotes: notes });
    expect(text).toContain('Заметки:');
    expect(text).toContain('Заметка сессии: нед 1 · дн 1 — разминка дольше');
    expect(text).toContain('Заметка сессии: нед 2 · дн 1 — спина устала');
    expect(text).not.toContain('чужая');
    expect(text).not.toContain('Заметка сессии: нед 3');
    expect(text.indexOf('Заметка сессии: нед 1')).toBeLessThan(text.indexOf('Заметка сессии: нед 2'));
  });
});
