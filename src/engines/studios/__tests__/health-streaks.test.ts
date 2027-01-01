/**
 * health-streaks.test.ts — X3 «Стрики и бейджи» студии «Здоровье» (HS-волна 23):
 * серия дневника (якорь сегодня/вчера, без пропусков), серия замеров (пропуск
 * ≤ 1 дня), свежие анализы 90 дней, бейджи и чтение из localStorage.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  FRESH_LABS_WINDOW_DAYS,
  MEASURE_STREAK_MAX_SKIP_DAYS,
  computeHealthStreaks,
  readHealthStreaks,
} from '../health-streaks';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';

const TODAY = '2027-01-15';

function badgeById(result: ReturnType<typeof computeHealthStreaks>, id: string) {
  const found = result.badges.find((b) => b.id === id);
  if (!found) throw new Error(`badge ${id} not found`);
  return found;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('computeHealthStreaks — пустой вход', () => {
  it('без данных все серии 0, 6 бейджей не получены, прогресс 0', () => {
    const r = computeHealthStreaks({ today: TODAY });
    expect(r.currentDiaryStreak).toBe(0);
    expect(r.longestDiaryStreak).toBe(0);
    expect(r.currentMeasureStreak).toBe(0);
    expect(r.longestMeasureStreak).toBe(0);
    expect(r.badges).toHaveLength(6);
    expect(r.badges.map((b) => b.id)).toEqual(['diary-3', 'diary-7', 'diary-30', 'measure-3', 'measure-7', 'labs-90']);
    for (const b of r.badges) {
      expect(b.earned).toBe(false);
      expect(b.progress).toBe(0);
      expect(b.value).toBe(0);
      expect(b.target).toBeGreaterThan(0);
      expect(b.title.length).toBeGreaterThan(0);
      expect(b.hint.length).toBeGreaterThan(0);
    }
  });

  it('мусорные даты и будущие даты игнорируются', () => {
    const r = computeHealthStreaks({
      today: TODAY,
      diaryDates: ['oops', '2027-13-99', '2027-01-20', '2027-01-15'],
      measureDates: null,
      labDates: undefined,
    });
    expect(r.currentDiaryStreak).toBe(1);
    expect(r.longestDiaryStreak).toBe(1);
  });
});

describe('серия дневника', () => {
  it('сегодня не заполнено — серия не обрывается, якорь вчера', () => {
    const r = computeHealthStreaks({
      today: TODAY,
      diaryDates: ['2027-01-13', '2027-01-14'],
    });
    expect(r.currentDiaryStreak).toBe(2);
    expect(r.longestDiaryStreak).toBe(2);
  });

  it('заполнено сегодня — считает включая сегодня; пропуск дня обрывает', () => {
    const withToday = computeHealthStreaks({
      today: TODAY,
      diaryDates: ['2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15'],
    });
    expect(withToday.currentDiaryStreak).toBe(4);

    const gap = computeHealthStreaks({
      today: TODAY,
      diaryDates: ['2027-01-13', '2027-01-15'],
    });
    expect(gap.currentDiaryStreak).toBe(1);
    expect(gap.longestDiaryStreak).toBe(1);
  });

  it('последняя запись старше вчера → текущая 0, лучшая сохраняется', () => {
    const r = computeHealthStreaks({
      today: TODAY,
      diaryDates: ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-12'],
    });
    expect(r.currentDiaryStreak).toBe(0);
    expect(r.longestDiaryStreak).toBe(4);
  });

  it('лучшая серия отдельно от текущей', () => {
    const r = computeHealthStreaks({
      today: TODAY,
      diaryDates: ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-13', '2027-01-14', '2027-01-15'],
    });
    expect(r.currentDiaryStreak).toBe(3);
    expect(r.longestDiaryStreak).toBe(4);
  });
});

describe('серия замеров (вес/АД/анализы)', () => {
  it('допускает пропуск не более 1 дня (разница дат ≤ 2)', () => {
    expect(MEASURE_STREAK_MAX_SKIP_DAYS).toBe(1);
    const r = computeHealthStreaks({
      today: TODAY,
      measureDates: ['2027-01-11', '2027-01-13', '2027-01-15'],
    });
    expect(r.currentMeasureStreak).toBe(3);
    expect(r.longestMeasureStreak).toBe(3);
  });

  it('пропуск 2 дня рвёт цепочку; якорь сегодня/вчера', () => {
    const broken = computeHealthStreaks({
      today: TODAY,
      measureDates: ['2027-01-10', '2027-01-12', '2027-01-15'],
    });
    // 15-12 = 3 дня (пропуск 2 > 1) → текущая цепочка обрывается на 15; лучшая — 10 и 12
    expect(broken.currentMeasureStreak).toBe(1);
    expect(broken.longestMeasureStreak).toBe(2);

    const stale = computeHealthStreaks({
      today: TODAY,
      measureDates: ['2027-01-12', '2027-01-13'],
    });
    expect(stale.currentMeasureStreak).toBe(0);
    expect(stale.longestMeasureStreak).toBe(2);

    const anchoredYesterday = computeHealthStreaks({
      today: TODAY,
      measureDates: ['2027-01-10', '2027-01-12', '2027-01-14'],
    });
    expect(anchoredYesterday.currentMeasureStreak).toBe(3);
  });
});

describe('бейджи', () => {
  it('дневник 3/7/30: earned по лучшей серии, прогресс ограничен 1', () => {
    const dates = Array.from({ length: 10 }, (_, i) => shiftIsoDate(TODAY, -i));
    const r = computeHealthStreaks({ today: TODAY, diaryDates: dates });
    expect(badgeById(r, 'diary-3')).toMatchObject({ earned: true, target: 3, value: 10, progress: 1 });
    expect(badgeById(r, 'diary-7')).toMatchObject({ earned: true, target: 7, value: 10, progress: 1 });
    expect(badgeById(r, 'diary-30')).toMatchObject({ earned: false, target: 30, value: 10 });
    expect(badgeById(r, 'diary-30').progress).toBeCloseTo(10 / 30, 5);
  });

  it('серия замеров 3/7 считается по лучшей цепочке', () => {
    const r = computeHealthStreaks({
      today: TODAY,
      measureDates: ['2027-01-01', '2027-01-02', '2027-01-04'], // цепочка 3 (пропуск 1 дня между 02 и 04)
    });
    expect(r.currentMeasureStreak).toBe(0);
    expect(badgeById(r, 'measure-3')).toMatchObject({ earned: true, target: 3, value: 3, progress: 1 });
    expect(badgeById(r, 'measure-7')).toMatchObject({ earned: false, target: 7, value: 3 });
    expect(badgeById(r, 'measure-7').progress).toBeCloseTo(3 / 7, 5);
  });

  it('свежие анализы за 90 дней: граница окна включается, старое — нет', () => {
    expect(FRESH_LABS_WINDOW_DAYS).toBe(90);
    const boundary = shiftIsoDate(TODAY, -90);
    const fresh = computeHealthStreaks({ today: TODAY, labDates: [boundary] });
    expect(badgeById(fresh, 'labs-90')).toMatchObject({ earned: true, value: 1, target: 1, progress: 1 });

    const old = computeHealthStreaks({ today: TODAY, labDates: [shiftIsoDate(TODAY, -91)] });
    expect(badgeById(old, 'labs-90')).toMatchObject({ earned: false, value: 0, target: 1, progress: 0 });

    const future = computeHealthStreaks({ today: TODAY, labDates: ['2027-02-01'] });
    expect(badgeById(future, 'labs-90')).toMatchObject({ earned: false, value: 0 });
  });
});

describe('readHealthStreaks — чтение локальных дневников', () => {
  it('дневник + вес + анализы → серии и бейджи из реальных данных', () => {
    const today = localIsoDate();
    const yesterday = shiftIsoDate(today, -1);
    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([
        {
          id: 'e1',
          date: today,
          pain: null,
          symptoms: [],
          neuro: null,
          acne: null,
          hemato: null,
          createdAt: '',
          updatedAt: '',
        },
        {
          id: 'e2',
          date: yesterday,
          pain: null,
          symptoms: [],
          neuro: null,
          acne: null,
          hemato: null,
          createdAt: '',
          updatedAt: '',
        },
      ]),
    );
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: today, weight: 82.5 }]));
    localStorage.setItem(
      'he_lab_diary',
      JSON.stringify([
        {
          date: today,
          totalMarkers: 1,
          abnormalCount: 0,
          markers: [{ code: 'ALT', name: 'АЛТ', value: 30, unit: 'U/L' }],
        },
      ]),
    );

    const r = readHealthStreaks();
    expect(r.currentDiaryStreak).toBeGreaterThanOrEqual(2);
    expect(r.currentMeasureStreak).toBeGreaterThanOrEqual(1);
    expect(badgeById(r, 'labs-90').earned).toBe(true);
  });

  it('битые дневники не роняют чтение', () => {
    localStorage.setItem('he_health_diary', '{broken');
    localStorage.setItem('he_weight_log', '{broken');
    localStorage.setItem('he_lab_diary', '{broken');
    const r = readHealthStreaks(new Date(2027, 0, 15, 12, 0, 0));
    expect(r.currentDiaryStreak).toBe(0);
    expect(r.badges.every((b) => !b.earned)).toBe(true);
  });
});
