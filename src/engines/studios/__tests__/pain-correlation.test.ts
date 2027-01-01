/**
 * pain-correlation.test.ts — B4 «Связь боли с тренировками» (HS-2, волна 23).
 * Чистая функция, сборщик из localStorage, правила окна/нулей/дублей/легаси-зон.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { localIsoDate } from '../../../core/local-date';
import type { UnifiedHealthEntry } from '../../health-diary.engine';
import type { WorkoutSession } from '../../workout-logger.engine';
import {
  PAIN_CORRELATION_DEFAULT_DAYS,
  PAIN_CORRELATION_DISCLAIMER,
  collectPainCorrelation,
  correlatePainWithTraining,
  resolvePainCorrelationWindowDays,
} from '../pain-correlation.engine';

const NOW = new Date(2026, 0, 15, 12, 0, 0); // локально 2026-01-15

let entrySeq = 0;

function makeEntry(
  date: string,
  pain: Partial<NonNullable<UnifiedHealthEntry['pain']>> | null,
  extra: Partial<UnifiedHealthEntry> = {},
): UnifiedHealthEntry {
  entrySeq += 1;
  return {
    id: `e-${entrySeq}`,
    date,
    pain: pain
      ? {
          zones: pain.zones ?? {},
          totalScore: pain.totalScore ?? 0,
          ...(pain.painType ? { painType: pain.painType } : {}),
          ...(pain.triggers ? { triggers: pain.triggers } : {}),
          ...(pain.linkedExercise ? { linkedExercise: pain.linkedExercise } : {}),
        }
      : null,
    symptoms: [],
    neuro: null,
    acne: null,
    hemato: null,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
    ...extra,
  };
}

function makeSession(date: string): WorkoutSession {
  return {
    sessionId: `s-${date}`,
    date,
    startTime: '10:00',
    endTime: '11:00',
    durationMin: 60,
    focus: 'test',
    exercises: [],
    totalVolume: 0,
    totalSets: 0,
    totalReps: 0,
    avgIntensity: 0,
    prCount: 0,
    notes: '',
    mesocycleWeek: 1,
  };
}

const ENTRIES: UnifiedHealthEntry[] = [
  // вне окна 10 дней (from = 2026-01-06) — не должно попасть в расчёт
  makeEntry('2026-01-01', {
    zones: { knee_l: 10 },
    totalScore: 10,
    triggers: ['тренировка'],
    linkedExercise: 'Приседания',
  }),
  makeEntry('2026-01-08', {
    zones: { knee_l: 8 },
    totalScore: 8,
    triggers: ['тренировка', 'движение'],
    linkedExercise: 'Приседания',
  }),
  makeEntry('2026-01-09', { zones: { knee_l: 4 }, totalScore: 4 }),
  makeEntry('2026-01-10', null, {
    neuro: { symptoms: { anxiety: true }, totalScore: 1 },
  }),
  makeEntry('2026-01-11', { zones: {}, totalScore: 2, triggers: ['погода'] }),
  makeEntry('2026-01-12', {
    zones: { shoulder_l: 5, shoulder_r: 3 },
    totalScore: 8,
    triggers: ['тренировка'],
    linkedExercise: 'Жим лёжа',
  }),
  makeEntry('2026-01-13', { zones: { knee_l: 0 }, totalScore: 0 }),
  makeEntry('2026-01-14', null),
];

const SESSIONS: WorkoutSession[] = [
  makeSession('2026-01-01'), // вне окна
  makeSession('2026-01-08'),
  makeSession('2026-01-12'),
  makeSession('2026-01-14'),
];

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('pain-correlation — константы и окно', () => {
  it('дисклеймер дословный и попадает в note результата', () => {
    expect(PAIN_CORRELATION_DISCLAIMER).toBe('Связь боли с тренировками — наблюдение, а не доказанная причина.');
    const r = correlatePainWithTraining([], [], { now: NOW });
    expect(r.note).toBe(PAIN_CORRELATION_DISCLAIMER);
  });

  it('resolvePainCorrelationWindowDays: default 30, кламп 1..365, целое', () => {
    expect(PAIN_CORRELATION_DEFAULT_DAYS).toBe(30);
    expect(resolvePainCorrelationWindowDays(undefined)).toBe(30);
    expect(resolvePainCorrelationWindowDays(0)).toBe(30);
    expect(resolvePainCorrelationWindowDays(-7)).toBe(30);
    expect(resolvePainCorrelationWindowDays(Number.NaN)).toBe(30);
    expect(resolvePainCorrelationWindowDays(1)).toBe(1);
    expect(resolvePainCorrelationWindowDays(7.9)).toBe(7);
    expect(resolvePainCorrelationWindowDays(365)).toBe(365);
    expect(resolvePainCorrelationWindowDays(500)).toBe(365);
  });
});

describe('pain-correlation — пустые данные честные (null/n: 0, не 0)', () => {
  it('без записей и без тренировок: всё пусто, средние null, nextDay null', () => {
    const r = correlatePainWithTraining([], [], { now: NOW });
    expect(r).toEqual({
      windowDays: 30,
      trainingDays: { days: 0, avgPain: null, n: 0 },
      restDays: { days: 0, avgPain: null, n: 0 },
      nextDayAfterTraining: null,
      byZone: [],
      triggers: [],
      exercises: [],
      note: PAIN_CORRELATION_DISCLAIMER,
    });
  });

  it('тренировки есть, дневника нет: дни тренировок считаются, средние null, nextDay = {null, 0}', () => {
    const r = correlatePainWithTraining([], [makeSession('2026-01-15')], { now: NOW });
    expect(r.trainingDays).toEqual({ days: 1, avgPain: null, n: 0 });
    expect(r.restDays).toEqual({ days: 0, avgPain: null, n: 0 });
    expect(r.nextDayAfterTraining).toEqual({ avgPain: null, n: 0 });
    expect(r.byZone).toEqual([]);
  });

  it('дневник с записью боли 0: ноль учитывается в среднем, не превращается в null', () => {
    const r = correlatePainWithTraining([makeEntry('2026-01-15', { zones: { neck: 0 }, totalScore: 0 })], [], {
      now: NOW,
    });
    expect(r.restDays).toEqual({ days: 1, avgPain: 0, n: 1 });
    expect(r.trainingDays).toEqual({ days: 0, avgPain: null, n: 0 });
    // зона только с нулём не попадает в топ (средняя > 0)
    expect(r.byZone).toEqual([]);
  });
});

describe('pain-correlation — тренировки vs отдых vs следующий день (окно 10 дней)', () => {
  const r = correlatePainWithTraining(ENTRIES, SESSIONS, { now: NOW, days: 10 });

  it('окно 10 дней отсекает записи/сессии вне окна', () => {
    expect(r.windowDays).toBe(10);
    // Jan 1 (вне окна) не влияет на тренировочные дни и триггеры
    expect(r.trainingDays.days).toBe(3); // 8, 12, 14 января
    expect(r.triggers.find((t) => t.trigger === 'тренировка')!.count).toBe(2);
  });

  it('средняя боль: тренировки 6.5 (n=2), отдых 2.0 (n=3 из 4 дневниковых дней)', () => {
    // Jan 8: 8, Jan 12: 5 → 6.5; Jan 10 (без боли) и Jan 14 (без боли) в n не входят
    expect(r.trainingDays).toEqual({ days: 3, avgPain: 6.5, n: 2 });
    // отдых = дни дневника без тренировки: Jan 9 (4), Jan 10 (нет боли), Jan 11 (2), Jan 13 (0)
    expect(r.restDays).toEqual({ days: 4, avgPain: 2, n: 3 });
  });

  it('следующий день после тренировки: Jan 9 (4) и Jan 13 (0) → avg 2, n 2 (ноль учтён)', () => {
    expect(r.nextDayAfterTraining).toEqual({ avgPain: 2, n: 2 });
  });

  it('byZone: топ по средней, тренировочная/отдыха средняя, ноль в знаменателе', () => {
    expect(r.byZone).toEqual([
      { zone: 'shoulder_l', label: 'Плечо слева', avgPain: 5, n: 1, trainingAvg: 5, restAvg: null },
      { zone: 'knee_l', label: 'Колено слева', avgPain: 4, n: 3, trainingAvg: 8, restAvg: 2 },
      { zone: 'shoulder_r', label: 'Плечо справа', avgPain: 3, n: 1, trainingAvg: 3, restAvg: null },
    ]);
  });

  it('триггеры и упражнения: счёт по дням, средняя боль, сортировка', () => {
    expect(r.triggers).toEqual([
      { trigger: 'тренировка', count: 2, avgPain: 6.5 },
      { trigger: 'движение', count: 1, avgPain: 8 },
      { trigger: 'погода', count: 1, avgPain: 2 },
    ]);
    expect(r.exercises).toEqual([
      { name: 'Приседания', count: 1, avgPain: 8 },
      { name: 'Жим лёжа', count: 1, avgPain: 5 },
    ]);
  });

  it('окно 7 дней пересчитывает границы (from = 2026-01-09)', () => {
    const w7 = correlatePainWithTraining(ENTRIES, SESSIONS, { now: NOW, days: 7 });
    // Jan 8 вне окна; тренировки: Jan 12 (5), Jan 14 (нет записи) → days 2, n 1, avg 5
    expect(w7.trainingDays).toEqual({ days: 2, avgPain: 5, n: 1 });
    // дневник без тренировки: Jan 9, 10, 11, 13 → days 4, n 3, avg 2
    expect(w7.restDays).toEqual({ days: 4, avgPain: 2, n: 3 });
    // Jan 12 → Jan 13 (0) → n 1, avg 0; Jan 14 → Jan 15 записи нет
    expect(w7.nextDayAfterTraining).toEqual({ avgPain: 0, n: 1 });
    // Jan 8 вне окна — «Приседания» отсутствуют
    expect(w7.exercises).toEqual([{ name: 'Жим лёжа', count: 1, avgPain: 5 }]);
  });
});

describe('pain-correlation — легаси-зоны, клампы, дубли дат', () => {
  it('легаси-9 раскладываются через normalizeZonesToDetail: knees → knee_l/knee_r', () => {
    const entries = [
      makeEntry('2026-01-14', { zones: { knees: 6, lower_back: 3 }, totalScore: 9 }),
      makeEntry('2026-01-15', { zones: { knees: 2 }, totalScore: 2 }),
    ];
    const r = correlatePainWithTraining(entries, [makeSession('2026-01-14')], { now: NOW });
    expect(r.byZone).toEqual([
      { zone: 'knee_l', label: 'Колено слева', avgPain: 4, n: 2, trainingAvg: 6, restAvg: 2 },
      { zone: 'knee_r', label: 'Колено справа', avgPain: 4, n: 2, trainingAvg: 6, restAvg: 2 },
      { zone: 'lower_back', label: 'Поясница', avgPain: 3, n: 1, trainingAvg: 3, restAvg: null },
    ]);
    // день тренировки 14-го: боль = max зон = max(6,3) = 6; 15-е — отдых, боль 2
    expect(r.trainingDays).toEqual({ days: 1, avgPain: 6, n: 1 });
    expect(r.restDays).toEqual({ days: 1, avgPain: 2, n: 1 });
  });

  it('totalScore без зон ограничивается 0..10; зоны с >10 клампятся', () => {
    const entries = [
      makeEntry('2026-01-14', { zones: {}, totalScore: 15 }), // → 10
      makeEntry('2026-01-15', { zones: { neck: 15 }, totalScore: 20 }), // max зоны 15 → 10
    ];
    const r = correlatePainWithTraining(entries, [], { now: NOW });
    expect(r.restDays).toEqual({ days: 2, avgPain: 10, n: 2 });
    expect(r.byZone).toEqual([{ zone: 'neck', label: 'Шея', avgPain: 10, n: 1, trainingAvg: null, restAvg: 10 }]);
  });

  it('дубли одной даты сливаются: боль — максимум, зоны — максимум, триггеры — объединение, день один', () => {
    const entries = [
      makeEntry('2026-01-15', {
        zones: { knee_l: 2 },
        totalScore: 2,
        triggers: ['тренировка'],
        linkedExercise: 'Приседания',
      }),
      makeEntry('2026-01-15', { zones: { knee_l: 7, ankle_l: 4 }, totalScore: 11, triggers: ['движение'] }),
    ];
    const r = correlatePainWithTraining(entries, [], { now: NOW });
    expect(r.restDays).toEqual({ days: 1, avgPain: 7, n: 1 });
    expect(r.byZone).toEqual([
      { zone: 'knee_l', label: 'Колено слева', avgPain: 7, n: 1, trainingAvg: null, restAvg: 7 },
      { zone: 'ankle_l', label: 'Голеностоп слева', avgPain: 4, n: 1, trainingAvg: null, restAvg: 4 },
    ]);
    expect(r.triggers.map((t) => t.trigger).sort()).toEqual(['движение', 'тренировка']);
    expect(r.exercises).toEqual([{ name: 'Приседания', count: 1, avgPain: 7 }]);
  });

  it('несколько сессий в один день = один тренировочный день; битые даты игнорируются', () => {
    const entries = [
      makeEntry('2026-01-14', { zones: { knee_l: 4 }, totalScore: 4 }),
      makeEntry('not-a-date', { zones: { knee_l: 10 }, totalScore: 10 }),
    ];
    const sessions = [makeSession('2026-01-14'), makeSession('2026-01-14'), makeSession('bad-date')];
    const r = correlatePainWithTraining(entries, sessions, { now: NOW });
    expect(r.trainingDays).toEqual({ days: 1, avgPain: 4, n: 1 });
    expect(r.byZone[0].avgPain).toBe(4);
  });
});

describe('pain-correlation — сборщик читает реальные ключи localStorage', () => {
  it('collectPainCorrelation использует he_health_diary и he_workout_log_v2', () => {
    const today = localIsoDate(NOW);
    const d1 = '2026-01-12';
    const d2 = '2026-01-13';
    const entries = [
      makeEntry(d1, { zones: { knee_l: 6 }, totalScore: 6, triggers: ['тренировка'], linkedExercise: 'Приседания' }),
      makeEntry(d2, { zones: { knee_l: 2 }, totalScore: 2 }),
    ];
    localStorage.setItem('he_health_diary', JSON.stringify(entries));
    localStorage.setItem('he_workout_log_v2', JSON.stringify([makeSession(d1)]));
    // флаг миграции не нужен: getUnifiedHealthEntries сам пометит существующий unified-дневник
    expect(today).toBe('2026-01-15');
    const fromStorage = collectPainCorrelation({ now: NOW, days: 10 });
    const direct = correlatePainWithTraining(entries, [makeSession(d1)], { now: NOW, days: 10 });
    expect(fromStorage).toEqual(direct);
    expect(fromStorage.trainingDays).toEqual({ days: 1, avgPain: 6, n: 1 });
    expect(fromStorage.restDays).toEqual({ days: 1, avgPain: 2, n: 1 });
    expect(fromStorage.nextDayAfterTraining).toEqual({ avgPain: 2, n: 1 });
    expect(fromStorage.note).toBe(PAIN_CORRELATION_DISCLAIMER);
  });

  it('collectPainCorrelation переживает битый JSON в localStorage', () => {
    localStorage.setItem('he_health_diary', '{broken');
    localStorage.setItem('he_workout_log_v2', '{broken');
    const r = collectPainCorrelation({ now: NOW });
    expect(r.trainingDays).toEqual({ days: 0, avgPain: null, n: 0 });
    expect(r.restDays).toEqual({ days: 0, avgPain: null, n: 0 });
    expect(r.nextDayAfterTraining).toBeNull();
  });
});
