/**
 * health-neuro.test.ts — B8 «Нейро и психика» (HS-2, волна 23).
 * Сводка нейро-дневника: окно, дни/средний/макс/последняя дата, recent7,
 * топ симптомов с подписями NEURO_SYMPTOMS, тренд 7 vs 7, клампы/дубли/пустота.
 */
import { describe, it, expect } from 'vitest';
import type { UnifiedHealthEntry } from '../../health-diary.engine';
import {
  HEALTH_NEURO_DISCLAIMER,
  NEURO_DEFAULT_DAYS,
  NEURO_SYMPTOM_LABELS,
  NEURO_TREND_DELTA,
  NEURO_TREND_LABELS,
  buildNeuroSummary,
} from '../health-neuro.engine';

const NOW = new Date(2026, 0, 15, 12, 0, 0); // локально 2026-01-15

let seq = 0;

function makeEntry(date: string, neuro: UnifiedHealthEntry['neuro'], updatedAt?: string): UnifiedHealthEntry {
  seq += 1;
  return {
    id: `n-${seq}`,
    date,
    pain: null,
    symptoms: [],
    neuro,
    acne: null,
    hemato: null,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: updatedAt ?? `${date}T10:00:00.000Z`,
  };
}

function neuro(score: number, symptoms: Record<string, boolean> = {}): NonNullable<UnifiedHealthEntry['neuro']> {
  return { symptoms, totalScore: score };
}

describe('health-neuro — константы и подписи симптомов', () => {
  it('подписи совпадают с NEURO_SYMPTOMS (10 ключей дневника)', () => {
    expect(NEURO_SYMPTOM_LABELS).toEqual({
      anxiety: 'Тревожность',
      insomnia: 'Бессонница',
      mood_swings: 'Перепады настроения',
      irritability: 'Раздражительность',
      headache: 'Головная боль',
      low_libido: 'Снижение либидо',
      fatigue: 'Усталость',
      concentration: 'Трудности с концентрацией',
      depression: 'Подавленное настроение',
      sweating: 'Потливание',
    });
    expect(Object.keys(NEURO_SYMPTOM_LABELS)).toHaveLength(10);
  });

  it('дисклеймер и подписи тренда', () => {
    expect(HEALTH_NEURO_DISCLAIMER).toBe(
      'Наблюдение по дневнику, не диагноз. При стойких или тяжёлых симптомах обратитесь к врачу.',
    );
    expect(NEURO_TREND_LABELS).toEqual({
      up: 'растёт',
      down: 'снижается',
      stable: 'стабильно',
      nodata: 'мало данных',
    });
    expect(NEURO_DEFAULT_DAYS).toBe(30);
    expect(NEURO_TREND_DELTA).toBe(0.5);
  });
});

describe('health-neuro — пустые данные честные', () => {
  it('без neuro-записей: null/0/nodata, не выдуманные нули', () => {
    const s = buildNeuroSummary([], { now: NOW });
    expect(s).toEqual({
      windowDays: 30,
      daysWithNeuro: 0,
      avgScore: null,
      maxScore: null,
      lastDate: null,
      recent7: 0,
      topSymptoms: [],
      trend: 'nodata',
    });
  });

  it('записи только с болью/симптомами (neuro: null) и битый totalScore не считаются', () => {
    const entries = [
      makeEntry('2026-01-14', null, undefined),
      makeEntry('2026-01-14', { symptoms: { anxiety: true }, totalScore: 'abc' as unknown as number }),
      makeEntry('2026-01-15', { symptoms: {}, totalScore: Number.NaN }),
    ];
    const s = buildNeuroSummary(entries, { now: NOW });
    expect(s.daysWithNeuro).toBe(0);
    expect(s.avgScore).toBeNull();
    expect(s.maxScore).toBeNull();
    expect(s.lastDate).toBeNull();
    expect(s.trend).toBe('nodata');
  });

  it('окно невалидно → 30; 500 → 365; 7 → 7', () => {
    expect(buildNeuroSummary([], { now: NOW, days: 0 }).windowDays).toBe(30);
    expect(buildNeuroSummary([], { now: NOW, days: -4 }).windowDays).toBe(30);
    expect(buildNeuroSummary([], { now: NOW, days: 500 }).windowDays).toBe(365);
    expect(buildNeuroSummary([], { now: NOW, days: 7 }).windowDays).toBe(7);
  });
});

describe('health-neuro — сводка, топ симптомов, окно', () => {
  const entries: UnifiedHealthEntry[] = [
    // вне окна 30 дней (from = 2025-12-17)
    makeEntry('2025-12-10', neuro(9, { anxiety: true })),
    makeEntry('2025-12-20', neuro(2, { anxiety: true, insomnia: false })),
    makeEntry('2026-01-05', neuro(4, { anxiety: true, mood_swings: true, custom_sym: true })),
    makeEntry('2026-01-14', neuro(0, {})),
    makeEntry('2026-01-15', neuro(3, { anxiety: false })),
  ];

  it('дни/средний/макс/последняя/доля симптомов', () => {
    const s = buildNeuroSummary(entries, { now: NOW });
    expect(s.windowDays).toBe(30);
    expect(s.daysWithNeuro).toBe(4);
    expect(s.avgScore).toBe(2.3); // (2+4+0+3)/4 = 2.25 → 2.3
    expect(s.maxScore).toBe(4);
    expect(s.lastDate).toBe('2026-01-15');
    expect(s.recent7).toBe(2); // 14 и 15 января
    expect(s.topSymptoms).toEqual([
      { key: 'anxiety', label: 'Тревожность', count: 2, daysPct: 50 },
      { key: 'custom_sym', label: 'custom_sym', count: 1, daysPct: 25 },
      { key: 'mood_swings', label: 'Перепады настроения', count: 1, daysPct: 25 },
    ]);
    // в предыдущем 7-дневном окне только одна точка → тренда нет
    expect(s.trend).toBe('nodata');
  });

  it('окно 7 дней: from = 2026-01-09, прошлое окно вне данных', () => {
    const s = buildNeuroSummary(entries, { now: NOW, days: 7 });
    expect(s.windowDays).toBe(7);
    expect(s.daysWithNeuro).toBe(2); // 14 и 15 января
    expect(s.avgScore).toBe(1.5); // (0+3)/2
    expect(s.maxScore).toBe(3);
    expect(s.lastDate).toBe('2026-01-15');
    expect(s.recent7).toBe(2);
    expect(s.topSymptoms).toEqual([]); // anxiety: false не считается
    expect(s.trend).toBe('nodata');
  });
});

describe('health-neuro — тренд 7 vs 7', () => {
  const TREND_ENTRIES = [
    // предыдущее окно: 2026-01-02 .. 2026-01-08
    makeEntry('2026-01-02', neuro(2)),
    makeEntry('2026-01-08', neuro(2)),
    // последнее окно: 2026-01-09 .. 2026-01-15
    makeEntry('2026-01-09', neuro(4)),
    makeEntry('2026-01-15', neuro(5)),
  ];

  it('up: средний последних 7 дней выше предыдущих на ≥ 0.5', () => {
    const s = buildNeuroSummary(TREND_ENTRIES, { now: NOW });
    expect(s.trend).toBe('up');
    expect(s.recent7).toBe(2);
  });

  it('down: средний последних 7 дней ниже предыдущих на ≥ 0.5', () => {
    const entries = [
      makeEntry('2026-01-02', neuro(5)),
      makeEntry('2026-01-08', neuro(5)),
      makeEntry('2026-01-09', neuro(1)),
      makeEntry('2026-01-15', neuro(1)),
    ];
    expect(buildNeuroSummary(entries, { now: NOW }).trend).toBe('down');
  });

  it('stable: разница < 0.5', () => {
    const stableEntries = [
      makeEntry('2026-01-02', neuro(3)),
      makeEntry('2026-01-08', neuro(4)),
      makeEntry('2026-01-09', neuro(4)),
      makeEntry('2026-01-15', neuro(3)),
    ];
    expect(buildNeuroSummary(stableEntries, { now: NOW }).trend).toBe('stable');
    // разница 0.2 < 0.5: prev (4+4)/2=4, recent (4+4.4)/2=4.2
    const within = [
      makeEntry('2026-01-03', neuro(4)),
      makeEntry('2026-01-04', neuro(4)),
      makeEntry('2026-01-10', neuro(4)),
      makeEntry('2026-01-11', neuro(4.4)),
    ];
    expect(buildNeuroSummary(within, { now: NOW }).trend).toBe('stable');
  });

  it('порог ±0.5: ровно +0.5 → up, ровно −0.5 → down', () => {
    const up = [
      makeEntry('2026-01-03', neuro(4)),
      makeEntry('2026-01-04', neuro(4)),
      makeEntry('2026-01-10', neuro(4.5)),
      makeEntry('2026-01-11', neuro(4.5)),
    ];
    expect(buildNeuroSummary(up, { now: NOW }).trend).toBe('up');

    const down = [
      makeEntry('2026-01-03', neuro(4.5)),
      makeEntry('2026-01-04', neuro(4.5)),
      makeEntry('2026-01-10', neuro(4)),
      makeEntry('2026-01-11', neuro(4)),
    ];
    expect(buildNeuroSummary(down, { now: NOW }).trend).toBe('down');
  });

  it('nodata, если < 2 точек хотя бы в одном окне', () => {
    const recentOne = [
      makeEntry('2026-01-02', neuro(2)),
      makeEntry('2026-01-08', neuro(2)),
      makeEntry('2026-01-15', neuro(9)),
    ];
    expect(buildNeuroSummary(recentOne, { now: NOW }).trend).toBe('nodata');

    const prevOne = [
      makeEntry('2026-01-02', neuro(2)),
      makeEntry('2026-01-09', neuro(9)),
      makeEntry('2026-01-15', neuro(9)),
    ];
    expect(buildNeuroSummary(prevOne, { now: NOW }).trend).toBe('nodata');
  });

  it('границы окон: 02.01 (today−13) и 08.01 (today−7) — прошлое; 09.01 (today−6) — последнее', () => {
    const entries = [
      makeEntry('2026-01-01', neuro(0)), // вне обоих 7-дневных окон (но в 30-дневном)
      makeEntry('2026-01-02', neuro(2)), // prev
      makeEntry('2026-01-08', neuro(2)), // prev
      makeEntry('2026-01-09', neuro(5)), // recent
      makeEntry('2026-01-15', neuro(5)), // recent
    ];
    const s = buildNeuroSummary(entries, { now: NOW });
    expect(s.trend).toBe('up'); // prev avg 2 vs recent avg 5
    expect(s.recent7).toBe(2); // 09 и 15 января
    expect(s.daysWithNeuro).toBe(5); // 1,2,8,9,15 января
  });
});

describe('health-neuro — клампы, дубли, подписи', () => {
  it('totalScore клампится 0..10', () => {
    const s = buildNeuroSummary([makeEntry('2026-01-14', neuro(15)), makeEntry('2026-01-15', neuro(-3))], { now: NOW });
    expect(s.maxScore).toBe(10);
    // avg = (10 + 0) / 2 = 5
    expect(s.avgScore).toBe(5);
    expect(s.daysWithNeuro).toBe(2);
  });

  it('дубли одной даты: берётся запись с более свежим updatedAt (день один)', () => {
    const entries = [
      makeEntry('2026-01-15', neuro(2, { anxiety: true }), '2026-01-15T08:00:00.000Z'),
      makeEntry('2026-01-15', neuro(6, { insomnia: true }), '2026-01-15T18:00:00.000Z'),
      makeEntry('2026-01-15', neuro(1, { fatigue: true }), '2026-01-15T09:00:00.000Z'),
    ];
    const s = buildNeuroSummary(entries, { now: NOW });
    expect(s.daysWithNeuro).toBe(1);
    expect(s.avgScore).toBe(6);
    expect(s.maxScore).toBe(6);
    expect(s.topSymptoms).toEqual([{ key: 'insomnia', label: 'Бессонница', count: 1, daysPct: 100 }]);
  });

  it('при равном updatedAt побеждает последняя во входном массиве', () => {
    const entries = [
      makeEntry('2026-01-15', neuro(2), '2026-01-15T10:00:00.000Z'),
      makeEntry('2026-01-15', neuro(5), '2026-01-15T10:00:00.000Z'),
    ];
    expect(buildNeuroSummary(entries, { now: NOW }).avgScore).toBe(5);
  });

  it('только true считается симптомом; false/неизвестный ключ не теряется', () => {
    const s = buildNeuroSummary(
      [
        makeEntry('2026-01-14', neuro(2, { anxiety: true, insomnia: false, unknown_flag: true })),
        makeEntry('2026-01-15', neuro(2, { anxiety: true, headache: true })),
      ],
      { now: NOW },
    );
    expect(s.topSymptoms).toEqual([
      { key: 'anxiety', label: 'Тревожность', count: 2, daysPct: 100 },
      { key: 'headache', label: 'Головная боль', count: 1, daysPct: 50 },
      { key: 'unknown_flag', label: 'unknown_flag', count: 1, daysPct: 50 },
    ]);
  });

  it('битые даты и записи вне окна игнорируются; symptoms не-объект безопасен', () => {
    const entries = [
      makeEntry('not-a-date', neuro(9)),
      makeEntry('2025-12-01', neuro(9)), // вне 30-дневного окна
      makeEntry('2026-01-15', { symptoms: null as unknown as Record<string, boolean>, totalScore: 2 }),
    ];
    const s = buildNeuroSummary(entries, { now: NOW });
    expect(s.daysWithNeuro).toBe(1);
    expect(s.avgScore).toBe(2);
    expect(s.topSymptoms).toEqual([]);
    expect(s.lastDate).toBe('2026-01-15');
  });
});
