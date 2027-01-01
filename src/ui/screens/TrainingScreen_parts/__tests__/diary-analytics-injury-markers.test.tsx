/**
 * diary-analytics-injury-markers.test.tsx — полоса маркеров травм под графиком
 * объёма в «Аналитике» дневника (волна D-18, часть 2):
 *  - чтение травм из профиля только на чтение (he_profile_v2 / legacy);
 *  - маркеры появляются только при травмах в окне графика;
 *  - подпись «не диагностика» и доступный список дат.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import {
  DiaryAnalyticsView,
  INJURY_MARKERS_NOTE,
  InjuryMarkersStrip,
  injuryMarkersInWindow,
  loadInjuryRecords,
  recentInjuryWindow,
} from '../DiaryAnalyticsView';
import type { DiaryHubCtx } from '../diary-hub-context';
import { localIsoDate } from '../../../../core/local-date';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('loadInjuryRecords — только чтение травм из профиля', () => {
  it('читает health.injuries (location + date) и training/legacy (muscle + from)', () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: {
          health: {
            injuries: [
              { id: 'i1', location: 'Колено', date: '2026-08-20', painLevel: 4 },
              { id: 'i2', location: 'Плечо', date: '2026-08-25', notes: 'после жима' },
              { id: 'i3', location: 'Без даты' },
            ],
          },
          training: { injuries: [{ muscle: 'lower_back', from: '2026-08-22' }] },
        },
      }),
    );
    localStorage.setItem(
      'he_training_profile',
      JSON.stringify({
        injuries: [{ muscle: 'quads', from: '2026-08-20' }, { muscle: 'wrist' }, 'мусор'],
      }),
    );

    const records = loadInjuryRecords();
    expect(records).toContainEqual({ date: '2026-08-20', label: 'Колено' });
    expect(records).toContainEqual({ date: '2026-08-20', label: 'Квадрицепс' });
    expect(records).toContainEqual({ date: '2026-08-22', label: 'Поясница' });
    expect(records).toContainEqual({ date: '2026-08-25', label: 'Плечо' });
    expect(records.some((r) => r.label === 'Без даты')).toBe(false);
    // Порядок детерминирован по дате, затем по названию.
    expect(records.map((r) => r.date)).toEqual(['2026-08-20', '2026-08-20', '2026-08-22', '2026-08-25']);
  });

  it('битый JSON и отсутствие профиля — пустой список, без исключений', () => {
    localStorage.setItem('he_profile_v2', '{не json');
    localStorage.setItem('he_training_profile', 'null');
    expect(loadInjuryRecords()).toEqual([]);
  });
});

describe('recentInjuryWindow / injuryMarkersInWindow', () => {
  it('окно 8 недель — пн–вс, как weeklySetsByGroup', () => {
    // 9 сентября 2026 — среда; 8 недель: пн 20.07.2026 — вс 13.09.2026.
    expect(recentInjuryWindow(8, new Date(2026, 8, 9, 12, 0, 0))).toEqual({
      start: '2026-07-20',
      end: '2026-09-13',
    });
  });

  it('маркеры только в окне; позиция 0–100 % пропорциональна дате', () => {
    const records = [
      { date: '2026-07-20', label: 'Колено' },
      { date: '2026-08-17', label: 'Плечо' },
      { date: '2026-09-13', label: 'Спина' },
      { date: '2026-07-19', label: 'До окна' },
      { date: '2026-09-14', label: 'После окна' },
    ];
    const markers = injuryMarkersInWindow(records, '2026-07-20', '2026-09-13');
    expect(markers.map((m) => m.date)).toEqual(['2026-07-20', '2026-08-17', '2026-09-13']);
    expect(markers.map((m) => m.label)).toEqual(['Колено', 'Плечо', 'Спина']);
    expect(markers[0].pct).toBe(0);
    expect(markers[1].pct).toBeCloseTo((28 / 55) * 100, 5);
    expect(markers[2].pct).toBe(100);

    expect(injuryMarkersInWindow([], '2026-07-20', '2026-09-13')).toEqual([]);
    expect(injuryMarkersInWindow(records, '2026-09-13', '2026-07-20')).toEqual([]);
  });
});

describe('InjuryMarkersStrip — UI полосы маркеров', () => {
  it('рисует точки по датам, доступный список и подпись «не диагностика»', () => {
    const markers = injuryMarkersInWindow(
      [
        { date: '2026-08-17', label: 'Колено' },
        { date: '2026-08-20', label: 'Поясница' },
      ],
      '2026-07-20',
      '2026-09-13',
    );
    const { container, getByRole } = render(<InjuryMarkersStrip markers={markers} />);
    expect(container.querySelector('[data-injury-markers]')).not.toBeNull();
    const points = container.querySelectorAll('[data-injury-marker]');
    expect(points).toHaveLength(2);
    expect(points[0].getAttribute('data-injury-marker')).toBe('2026-08-17');
    expect(container.textContent).toContain('Колено');
    expect(container.textContent).toContain('Поясница');
    expect(container.textContent).toContain(INJURY_MARKERS_NOTE);
    expect(INJURY_MARKERS_NOTE).toBe('Отмечены травмы. Это не диагностика — при боли обратитесь к врачу');
    const img = getByRole('img');
    expect(img.getAttribute('aria-label')).toContain('Отмеченные травмы в окне графика');
    expect(img.getAttribute('aria-label')).toContain('Колено');
  });

  it('без маркеров полоса не рисуется', () => {
    const { container } = render(<InjuryMarkersStrip markers={[]} />);
    expect(container.querySelector('[data-injury-markers]')).toBeNull();
  });
});

function makeHub(): DiaryHubCtx {
  const today = localIsoDate();
  return {
    analytics: {
      volume: { weeklyVolumeKg: 640, hasPreviousPeriod: false, volumeTrend: 0, volumeByGroup: {} },
      intensity: {
        avgIntensity: 0,
        avgRPE: 0,
        intensityDistribution: { strength: 0, hypertrophy: 0, endurance: 0 },
      },
      fatigue: { weeklyFatigue: 0, monotony: 1, strain: 100, cnsFatigue: 0.2 },
      recovery: { readinessEstimate: 70 },
      strength: { estimated1RM: {}, strengthTrend: {} },
    },
    historyWorkouts: [
      {
        id: 'w1',
        date: today,
        exercises: [
          {
            exerciseId: 'bench_press',
            exerciseName: 'Жим лёжа',
            sets: [{ weight: 80, reps: 8 }],
            totalVolume: 640,
          },
        ],
      },
    ],
    diaryProgress: [],
    measurements: [],
    wsg: {},
    groups: [],
    totals: [0, 0, 0, 0, 0, 0, 0, 4],
    hubAnalyticsExpanded: false,
    setHubAnalyticsExpanded: () => {},
    barTooltip: null,
    setBarTooltip: () => {},
    tprofile: {
      daysPerWeek: 4,
      goal: 'mass',
      level: 'intermediate',
      sleepHours: 7,
      stressLevel: 5,
      bodyWeight: 80,
      weakPoints: [],
    },
    expertAcwr: undefined,
    expertMono: undefined,
    expertExercises: [],
    expertRirStats: null,
    mesoLength: 4,
    level: 'intermediate',
    linked: null,
    onRefresh: () => {},
    setMode: () => {},
    onGoRecord: () => {},
  } as unknown as DiaryHubCtx;
}

describe('DiaryAnalyticsView — маркеры травм в окне графика объёма', () => {
  it('травма в окне графика — полоса с маркером и подписью появляется', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: { health: { injuries: [{ id: 'inj1', location: 'Колено', date: today, type: 'muscle' }] } },
      }),
    );
    const { container } = render(<DiaryAnalyticsView hub={makeHub()} />);
    expect(container.querySelector('[data-injury-markers]')).not.toBeNull();
    const points = container.querySelectorAll('[data-injury-marker]');
    expect(points).toHaveLength(1);
    expect(points[0].getAttribute('data-injury-marker')).toBe(today);
    expect(container.textContent).toContain(INJURY_MARKERS_NOTE);
    expect(container.textContent).toContain('Колено');
  });

  it('без травм в окне (нет записей или только старые) полоса не рисуется', () => {
    const { container } = render(<DiaryAnalyticsView hub={makeHub()} />);
    expect(container.querySelector('[data-injury-markers]')).toBeNull();
    cleanup();

    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: { health: { injuries: [{ id: 'old', location: 'Плечо', date: '2020-01-01' }] } },
      }),
    );
    const second = render(<DiaryAnalyticsView hub={makeHub()} />);
    expect(second.container.querySelector('[data-injury-markers]')).toBeNull();
  });
});
