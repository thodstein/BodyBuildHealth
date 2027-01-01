/**
 * health-episodes.test.ts — D4 «Эпизоды» (HS-2, волна 23): группировка дней
 * с болью/симптомами, разрыв > 7 дней, зоны с лейблами карты тела, статусы,
 * связанные аннотации, счётчики и чистые хелперы.
 */
import { describe, it, expect } from 'vitest';
import {
  EPISODE_ACTIVE_DAYS,
  EPISODE_GAP_DAYS,
  EPISODE_RECENT_DAYS,
  HEALTH_EPISODE_STATUS_LABELS,
  buildHealthEpisodes,
  dailyPainScore,
  daysBetweenIso,
  summarizeHealthEpisodes,
  type HealthEpisodeEntryLike,
} from '../health-episodes';
import type { HealthAnnotation } from '../health-annotations';

function entry(over: Partial<HealthEpisodeEntryLike> & { date: string }): HealthEpisodeEntryLike {
  return {
    date: over.date,
    pain: over.pain ?? null,
    symptoms: over.symptoms ?? [],
  };
}

const NOW = new Date('2027-01-20T12:00:00');

const ENTRIES: HealthEpisodeEntryLike[] = [
  entry({
    date: '2026-11-01',
    pain: { zones: { knees: 4 }, totalScore: 4 },
    symptoms: [{ name: 'Головная боль', severity: 2 }],
  }),
  entry({ date: '2026-11-03', pain: { zones: { knees: 7, lower_back: 5 }, totalScore: 12 } }),
  entry({
    date: '2026-11-11',
    pain: { zones: { neck: 3 }, totalScore: 3 },
    symptoms: [{ name: 'Тошнота', severity: 2 }],
  }),
  entry({
    date: '2026-12-20',
    pain: { zones: { lower_back: 4 }, totalScore: 4 },
    symptoms: [{ name: 'Головная боль', severity: 2 }],
  }),
  entry({
    date: '2026-12-27',
    pain: { zones: { lower_back: 6 }, totalScore: 6 },
    symptoms: [
      { name: 'Головная боль', severity: 3 },
      { name: 'Шум в ушах', severity: 2 },
    ],
  }),
  entry({ date: '2027-01-04', symptoms: [{ name: 'Слабость', severity: 2 }] }),
  entry({ date: '2027-01-19', pain: { zones: { neck: 2 }, totalScore: 2 } }),
  entry({ date: '2027-01-10', pain: { zones: { knees: 0 }, totalScore: 0 } }),
  entry({ date: 'not-a-date', pain: { zones: { neck: 9 }, totalScore: 9 } }),
];

const ANNOTATIONS: HealthAnnotation[] = [
  { id: 'an1', date: '2026-11-02', kind: 'course', label: 'Старт курса: test_enan' },
  { id: 'an2', date: '2026-12-01', kind: 'injection', label: 'Инъекции: test_enan 250' },
  { id: 'an3', date: '2026-12-27', kind: 'symptom', label: 'Симптомы: 2' },
  { id: 'an4', date: '2027-01-04', kind: 'supp_start', label: 'БАД: creatine (старт)' },
];

describe('health-episodes — D4 эпизоды боли и симптомов', () => {
  it('разрыв > 7 дней начинает новый эпизод; ровно 7 дней — тот же эпизод', () => {
    const eps = buildHealthEpisodes(ENTRIES, ANNOTATIONS, { now: NOW });
    expect(eps.map((e) => e.id)).toEqual([
      'ep:2027-01-19:2027-01-19',
      'ep:2027-01-04:2027-01-04',
      'ep:2026-12-20:2026-12-27',
      'ep:2026-11-11:2026-11-11',
      'ep:2026-11-01:2026-11-03',
    ]);
    // день с нулевой болью без симптомов и битая дата не попадают в эпизоды
    expect(eps.some((e) => e.start === '2027-01-10')).toBe(false);
    // 2026-12-20 → 2026-12-27 = 7 дней — один эпизод; 2026-12-27 → 2027-01-04 = 8 дней — новый
    const dec = eps.find((e) => e.id === 'ep:2026-12-20:2026-12-27')!;
    expect(dec.days).toBe(2);
    expect(dec.start).toBe('2026-12-20');
    expect(dec.end).toBe('2026-12-27');
  });

  it('статусы active/recent/resolved по давности конца эпизода', () => {
    const eps = buildHealthEpisodes(ENTRIES, ANNOTATIONS, { now: NOW });
    const byId = Object.fromEntries(eps.map((e) => [e.id, e]));
    expect(byId['ep:2027-01-19:2027-01-19'].status).toBe('active'); // 1 день назад
    expect(byId['ep:2027-01-04:2027-01-04'].status).toBe('recent'); // 16 дней назад
    expect(byId['ep:2026-12-20:2026-12-27'].status).toBe('recent'); // 24 дня назад
    expect(byId['ep:2026-11-11:2026-11-11'].status).toBe('resolved'); // 70 дней назад
    expect(byId['ep:2026-11-01:2026-11-03'].status).toBe('resolved'); // 78 дней назад
    expect(HEALTH_EPISODE_STATUS_LABELS).toEqual({
      active: 'активный',
      recent: 'недавний',
      resolved: 'завершён',
    });
    expect(EPISODE_GAP_DAYS).toBe(7);
    expect(EPISODE_ACTIVE_DAYS).toBe(3);
    expect(EPISODE_RECENT_DAYS).toBe(30);
  });

  it('зоны с лейблами карты тела (легаси knees → knee_l/knee_r), пик боли и симптомы', () => {
    const eps = buildHealthEpisodes(ENTRIES, ANNOTATIONS, { now: NOW });
    const first = eps.find((e) => e.id === 'ep:2026-11-01:2026-11-03')!;
    expect(first.days).toBe(2);
    expect(first.peakPain).toBe(7); // max по зонам: 7 (knees на 11-03)
    expect(first.zones.map((z) => z.zone)).toEqual(['knee_l', 'knee_r', 'lower_back']);
    expect(first.zones[0]).toEqual({ zone: 'knee_l', label: 'Колено слева', peak: 7 });
    expect(first.zones[1]).toEqual({ zone: 'knee_r', label: 'Колено справа', peak: 7 });
    expect(first.zones[2]).toEqual({ zone: 'lower_back', label: 'Поясница', peak: 5 });
    expect(first.symptoms).toEqual(['Головная боль']);

    const dec = eps.find((e) => e.id === 'ep:2026-12-20:2026-12-27')!;
    expect(dec.peakPain).toBe(6);
    expect(dec.zones).toEqual([{ zone: 'lower_back', label: 'Поясница', peak: 6 }]);
    // чаще встречающийся симптом — первым
    expect(dec.symptoms).toEqual(['Головная боль', 'Шум в ушах']);

    // эпизод только из симптомов: боль 0, зон нет
    const jan = eps.find((e) => e.id === 'ep:2027-01-04:2027-01-04')!;
    expect(jan.peakPain).toBe(0);
    expect(jan.zones).toEqual([]);
    expect(jan.symptoms).toEqual(['Слабость']);
  });

  it('linkedAnnotations — только не-симптомные аннотации в датах эпизода', () => {
    const eps = buildHealthEpisodes(ENTRIES, ANNOTATIONS, { now: NOW });
    const byId = Object.fromEntries(eps.map((e) => [e.id, e]));
    expect(byId['ep:2026-11-01:2026-11-03'].linkedAnnotations.map((a) => a.id)).toEqual(['an1']);
    expect(byId['ep:2026-12-20:2026-12-27'].linkedAnnotations).toEqual([]); // an2 вне дат, an3 — symptom
    expect(byId['ep:2027-01-04:2027-01-04'].linkedAnnotations.map((a) => a.id)).toEqual(['an4']);
    expect(byId['ep:2027-01-19:2027-01-19'].linkedAnnotations).toEqual([]);
  });

  it('summarizeHealthEpisodes считает по статусам; пустой вход → []', () => {
    const eps = buildHealthEpisodes(ENTRIES, ANNOTATIONS, { now: NOW });
    expect(summarizeHealthEpisodes(eps)).toEqual({ total: 5, active: 1, recent: 2, resolved: 2 });
    expect(summarizeHealthEpisodes([])).toEqual({ total: 0, active: 0, recent: 0, resolved: 0 });
    expect(buildHealthEpisodes([], [], { now: NOW })).toEqual([]);
    expect(buildHealthEpisodes(null, null, { now: NOW })).toEqual([]);
  });

  it('опции gapDays/activeDays/recentDays и дубли дат сливаются', () => {
    const small: HealthEpisodeEntryLike[] = [
      { date: '2026-12-01', pain: { zones: { neck: 3 }, totalScore: 3 } },
      { date: '2026-12-05', pain: { zones: { neck: 4 }, totalScore: 4 } },
      { date: '2026-12-01', pain: { zones: { neck: 5 }, totalScore: 5 } },
    ];
    expect(buildHealthEpisodes(small, [], { now: new Date('2027-01-20T12:00:00') }).length).toBe(1);
    const split = buildHealthEpisodes(small, [], { now: new Date('2027-01-20T12:00:00'), gapDays: 3 });
    expect(split.length).toBe(2);
    // дубль даты 12-01 слит: максимум боли 5
    const dec1 = split.find((e) => e.start === '2026-12-01')!;
    expect(dec1.peakPain).toBe(5);

    const old = buildHealthEpisodes([{ date: '2027-01-01', pain: { zones: { neck: 3 } } }], [], {
      now: new Date('2027-02-15T12:00:00'),
    })[0];
    expect(old.status).toBe('resolved'); // 45 дней
    const recent = buildHealthEpisodes([{ date: '2027-01-01', pain: { zones: { neck: 3 } } }], [], {
      now: new Date('2027-02-15T12:00:00'),
      recentDays: 60,
    })[0];
    expect(recent.status).toBe('recent');
    const active = buildHealthEpisodes([{ date: '2027-01-01', pain: { zones: { neck: 3 } } }], [], {
      now: new Date('2027-02-15T12:00:00'),
      activeDays: 50,
    })[0];
    expect(active.status).toBe('active');
  });

  it('dailyPainScore — 0–10: максимум по зонам, иначе totalScore; null без боли', () => {
    expect(dailyPainScore(null)).toBeNull();
    expect(dailyPainScore({ zones: {}, totalScore: 0 })).toBe(0);
    expect(dailyPainScore({ zones: { knees: 6, lower_back: 4 }, totalScore: 10 })).toBe(6);
    expect(dailyPainScore({ zones: { knees: 12 }, totalScore: 3 })).toBe(10);
    expect(dailyPainScore({ totalScore: 7 })).toBe(7);
    expect(dailyPainScore({ totalScore: 14 })).toBe(10);
    expect(dailyPainScore({ zones: { neck: 0 }, totalScore: 6 })).toBe(0);
  });

  it('daysBetweenIso считает календарные дни через границу года', () => {
    expect(daysBetweenIso('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetweenIso('2026-12-27', '2027-01-04')).toBe(8);
    expect(Number.isNaN(daysBetweenIso('bad', '2027-01-01'))).toBe(true);
  });
});
