// Тесты analytics-engine: группировка по актуальным id каталога, честный «объём/нед»,
// отсутствие фабрикованного RPE и отсутствие NaN/деления на ноль.
import { describe, it, expect } from 'vitest';
import {
  computeVolume,
  computeIntensity,
  computeAnalytics,
  computeStrength,
  computeTechnique,
  type SetLogEntry,
  type SessionLogEntry,
} from '../analytics-engine';

const NOW = Date.parse('2026-11-23T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const day = (offset: number) => new Date(NOW + offset * DAY).toISOString().slice(0, 10);

function mkSet(exerciseId: string, weight: number, reps: number, extra: Partial<SetLogEntry> = {}): SetLogEntry {
  return {
    exerciseId,
    exerciseName: exerciseId,
    reps,
    weight,
    rpe: 0,
    rir: 0,
    date: day(0),
    setIndex: 0,
    ...extra,
  };
}

function mkSession(sets: SetLogEntry[], date = day(0)): SessionLogEntry {
  return { sessionId: `s_${date}_${sets.length}`, date, focus: 'fullbody', durationMin: 60, sets };
}

describe('analytics-engine: группы мышц по актуальным id каталога', () => {
  it('bench_bar/squat/row_bar/pullup/pulldown/leg_ext/rdl/curl_bar/tricep_cable/ohp не уходят в other', () => {
    const sets = [
      mkSet('bench_bar', 100, 5),
      mkSet('squat', 100, 5),
      mkSet('row_bar', 100, 5),
      mkSet('pullup', 100, 5),
      mkSet('pulldown', 100, 5),
      mkSet('leg_ext', 100, 5),
      mkSet('rdl', 100, 5),
      mkSet('curl_bar', 100, 5),
      mkSet('tricep_cable', 100, 5),
      mkSet('ohp', 100, 5),
    ];
    const v = computeVolume([mkSession(sets)], [], NOW);

    expect(v.volumeByGroup).toEqual({
      chest: 500,
      quads: 1000,
      back: 1500,
      hamstrings: 500,
      arms: 1000,
      shoulders: 500,
    });
    expect(v.volumeByGroup.other).toBeUndefined();
  });

  it('паттерны движений тоже маппятся для актуальных id', () => {
    const sets = [
      mkSet('squat', 100, 5),
      mkSet('bench_bar', 100, 5),
      mkSet('row_bar', 100, 5),
      mkSet('pullup', 100, 5),
      mkSet('rdl', 100, 5),
      mkSet('ohp', 100, 5),
      mkSet('curl_bar', 100, 5),
    ];
    const v = computeVolume([mkSession(sets)], [], NOW);

    expect(v.volumeByPattern.squat).toBe(500);
    expect(v.volumeByPattern.horizontal_push).toBe(500);
    expect(v.volumeByPattern.horizontal_pull).toBe(500);
    expect(v.volumeByPattern.vertical_pull).toBe(500);
    expect(v.volumeByPattern.hinge).toBe(500);
    expect(v.volumeByPattern.vertical_push).toBe(500);
    expect(v.volumeByPattern.accessory).toBe(500);
  });

  it('легаси-ключи продолжают работать', () => {
    const sets = [
      mkSet('bench_press', 100, 5),
      mkSet('back_squat', 100, 5),
      mkSet('romanian_deadlift', 100, 5),
      mkSet('bicep_curl', 100, 5),
    ];
    const v = computeVolume([mkSession(sets)], [], NOW);
    expect(v.volumeByGroup).toEqual({ chest: 500, quads: 500, hamstrings: 500, arms: 500 });
  });

  it('неизвестный id берёт muscleGroup из записи, а не молча other', () => {
    const v = computeVolume([mkSession([mkSet('custom_exercise', 50, 10, { muscleGroup: 'glutes' })])], [], NOW);
    expect(v.volumeByGroup.glutes).toBe(500);
    expect(v.volumeByGroup.other).toBeUndefined();
  });
});

describe('analytics-engine: weeklyVolumeKg — действительно последние 7 дней', () => {
  it('считает тоннаж только последней недели, а не сумму всей истории', () => {
    const sessions = [
      mkSession([mkSet('bench_bar', 100, 10, { date: day(-10) })], day(-10)), // 1000 кг, вне недели
      mkSession([mkSet('squat', 100, 10, { date: day(-6) })], day(-6)), // 1000 кг, в неделе
      mkSession([mkSet('row_bar', 100, 10, { date: day(-1) })], day(-1)), // 1000 кг, в неделе
    ];
    const v = computeVolume(sessions, [], NOW);

    expect(v.weeklyVolumeKg).toBe(2000);
    expect(v.weeklySets).toBe(2);
    expect(v.weeklyReps).toBe(20);
    // Средний объём за сессию — по всей переданной истории.
    expect(v.avgVolumePerSession).toBe(1000);
  });

  it('computeAnalytics прокидывает now и даёт тот же честный объём', () => {
    const sessions = [
      mkSession([mkSet('bench_bar', 100, 10, { date: day(-10) })], day(-10)),
      mkSession([mkSet('squat', 100, 10, { date: day(-1) })], day(-1)),
    ];
    const snap = computeAnalytics({ sessions, weeks: 4, now: NOW });
    expect(snap.volume.weeklyVolumeKg).toBe(1000);
  });

  it('тренд сравнивает предыдущее 7-дневное окно с текущим', () => {
    const current = mkSession([mkSet('squat', 100, 10, { date: day(-1) })], day(-1)); // 1000
    const prev = mkSession([mkSet('squat', 100, 5, { date: day(-10) })], day(-10)); // 500
    const v = computeVolume([current], [prev], NOW);
    expect(v.volumeTrend).toBe(100);
  });
});

describe('analytics-engine: RPE не фабрикуется', () => {
  it('подходы без RPE не дают средний RPE', () => {
    const m = computeIntensity([mkSession([mkSet('bench_bar', 100, 5), mkSet('squat', 100, 5)])]);
    expect(m.avgRPE).toBe(0);
    expect(m.rpeDistribution).toEqual({});
  });

  it('учитывается только реально записанный RPE', () => {
    const m = computeIntensity([mkSession([mkSet('bench_bar', 100, 5, { rpe: 8 }), mkSet('squat', 100, 5)])]);
    expect(m.avgRPE).toBe(8);
    expect(m.rpeDistribution).toEqual({ '8': 1 });
  });
});

describe('analytics-engine: интенсивность = измеренный RPE, зоны = повторы', () => {
  it('avgIntensity — средний RPE × 10, а не «средняя зона по повторам»', () => {
    const m = computeIntensity([
      mkSession([mkSet('bench_bar', 100, 5, { rpe: 9 }), mkSet('squat', 100, 5, { rpe: 7 })]),
    ]);
    expect(m.avgIntensity).toBe(80);
    expect(m.avgRPE).toBe(8);
  });

  it('без единого RPE avgIntensity = 0, зоны при этом считаются по повторам', () => {
    const m = computeIntensity([mkSession([mkSet('bench_bar', 100, 5), mkSet('squat', 100, 20)])]);
    expect(m.avgIntensity).toBe(0);
    expect(m.intensityDistribution).toEqual({ strength: 50, hypertrophy: 0, endurance: 50 });
  });

  it('зона «сила» — по числу повторов, а не по RPE', () => {
    // Раньше низкий RPE выкидывал подход 5×8 из зоны силы и занижал среднюю интенсивность.
    const m = computeIntensity([mkSession([mkSet('bench_bar', 100, 5, { rpe: 5 })])]);
    expect(m.intensityDistribution).toEqual({ strength: 100, hypertrophy: 0, endurance: 0 });
  });
});

describe('analytics-engine: база для тренда объёма', () => {
  it('без предыдущего окна hasPreviousPeriod=false и тренд 0', () => {
    const v = computeVolume([mkSession([mkSet('squat', 100, 10, { date: day(-1) })], day(-1))], [], NOW);
    expect(v.hasPreviousPeriod).toBe(false);
    expect(v.volumeTrend).toBe(0);
  });

  it('с предыдущим окном hasPreviousPeriod=true', () => {
    const current = mkSession([mkSet('squat', 100, 10, { date: day(-1) })], day(-1));
    const prev = mkSession([mkSet('squat', 100, 5, { date: day(-10) })], day(-10));
    const v = computeVolume([current], [prev], NOW);
    expect(v.hasPreviousPeriod).toBe(true);
    expect(v.volumeTrend).toBe(100);
  });
});

describe('analytics-engine: окно недель считается по датам, а не по числу сессий', () => {
  it('плотная история не растягивает «4 недели» до 9 недель', () => {
    // 40 тренировок через день (80 дней). За последние 4 недели их 14, за
    // предыдущие 4 недели — ещё 14. Прежний slice(-weeks*7) брал 28 ПОСЛЕДНИХ
    // тренировок, то есть 8 недель, и сравнивал совсем другие периоды.
    const sessions: SessionLogEntry[] = [];
    for (let offset = 0; offset >= -78; offset -= 2) {
      const weight = offset >= -26 ? 200 : 100; // текущие 4 недели тяжелее предыдущих в 2 раза
      sessions.push(mkSession([mkSet('squat', weight, 10, { date: day(offset) })], day(offset)));
    }
    const snap = computeAnalytics({ sessions, weeks: 4, now: NOW });
    expect(snap.volume.weeklyVolumeKg).toBe(8000); // 4 тренировки последних 7 дней × 2000 кг
    expect(snap.volume.hasPreviousPeriod).toBe(true);
    // Предыдущие 7 дней: 3 тренировки по 2000 кг → (8000 − 6000) / 6000 = +33%.
    expect(snap.volume.volumeTrend).toBe(33);
    // Средний объём за сессию считается по окну `current`: 14 тренировок × 2000 = 28000.
    // Прежний slice(-weeks * 7) брал 28 тренировок и давал 1500.
    expect(snap.volume.avgVolumePerSession).toBe(2000);
  });
});

describe('analytics-engine: нет NaN/Infinity при пустых данных и duration=0', () => {
  it('пустая история не делит на ноль', () => {
    const v = computeVolume([], [], NOW);
    expect(v.weeklyVolumeKg).toBe(0);
    expect(v.avgVolumePerSession).toBe(0);
    expect(Number.isFinite(v.volumeTrend)).toBe(true);
  });

  it('сессия с duration=0 и нулевыми сетами не даёт NaN/Infinity', () => {
    const session: SessionLogEntry = {
      sessionId: 'zero',
      date: day(0),
      focus: 'fullbody',
      durationMin: 0,
      sets: [mkSet('bench_bar', 0, 0)],
    };
    const snap = computeAnalytics({ sessions: [session], weeks: 4, now: NOW });
    const numbers = [
      snap.volume.weeklyVolumeKg,
      snap.volume.weeklySets,
      snap.volume.weeklyReps,
      snap.volume.avgVolumePerSession,
      snap.volume.volumeTrend,
      snap.intensity.avgIntensity,
      snap.intensity.avgRPE,
      snap.fatigue.sessionFatigue,
      snap.fatigue.weeklyFatigue,
      snap.fatigue.monotony,
      snap.fatigue.strain,
      snap.fatigue.cnsFatigue,
      snap.recovery.recoveryScore,
      snap.recovery.readinessEstimate,
      snap.technique.avgTechniqueScore,
      snap.velocity.avgVelocity,
    ];
    for (const n of numbers) expect(Number.isFinite(n)).toBe(true);
    expect(JSON.stringify(snap)).not.toMatch(/NaN|Infinity/);
  });
});

describe('analytics-engine: тренд 1RM без базы не выдаётся за «↑0%»', () => {
  it('упражнение без прошлого окна не получает записи в strengthTrend', () => {
    const s = computeStrength([mkSession([mkSet('squat', 100, 5)])], []);
    expect(s.estimated1RM.squat).toBeGreaterThan(0);
    expect(s.strengthTrend.squat).toBeUndefined();
  });

  it('с прошлым окном тренд считается, и рост положительный', () => {
    const current = [mkSession([mkSet('squat', 110, 5, { date: day(-1) })], day(-1))];
    const prev = [mkSession([mkSet('squat', 100, 5, { date: day(-9) })], day(-9))];
    const s = computeStrength(current, prev);
    expect(s.strengthTrend.squat).toBeGreaterThan(0);
  });
});

describe('analytics-engine: будущая дата не раздувает текущее окно', () => {
  it('сессия «из будущего» не попадает в объём/7 дн.', () => {
    const now: SessionLogEntry[] = [mkSession([mkSet('squat', 100, 5, { date: day(-1) })], day(-1))];
    const future = mkSession([mkSet('squat', 1000, 10, { date: day(30) })], day(30));
    const snap = computeAnalytics({ sessions: [...now, future], weeks: 4, now: NOW });
    expect(snap.volume.weeklyVolumeKg).toBe(500);
  });
});

describe('analytics-engine: техника нормализуется из шкалы 3..5', () => {
  it('оценки 5 и 4 (шкала 3..5) дают среднее 0.9, а не 4.5', () => {
    const m = computeTechnique([
      mkSession([mkSet('squat', 100, 5, { techniqueScore: 5 }), mkSet('bench_bar', 100, 5, { techniqueScore: 4 })]),
    ]);
    expect(m.avgTechniqueScore).toBe(0.9);
  });

  it('легаси-оценка 0..1 (0.8) остаётся 0.8', () => {
    const m = computeTechnique([mkSession([mkSet('squat', 100, 5, { techniqueScore: 0.8 })])]);
    expect(m.avgTechniqueScore).toBe(0.8);
  });

  it('без оценок техники фолбэк остаётся 0.7', () => {
    const m = computeTechnique([mkSession([mkSet('squat', 100, 5)])]);
    expect(m.avgTechniqueScore).toBe(0.7);
  });

  it('мусор вне 0..5 не учитывается и не даёт NaN', () => {
    const m = computeTechnique([
      mkSession([
        mkSet('squat', 100, 5, { techniqueScore: 5 }),
        mkSet('bench_bar', 100, 5, { techniqueScore: 9 }),
        mkSet('row_bar', 100, 5, { techniqueScore: -1 }),
        mkSet('ohp', 100, 5, { techniqueScore: Number.NaN }),
      ]),
    ]);
    expect(m.avgTechniqueScore).toBe(1);
    expect(Number.isFinite(m.avgTechniqueScore)).toBe(true);
  });
});
