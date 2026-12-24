/**
 * supplement-compliance.engine.ts — audit tests (обновлено F-01, 21.12.2026)
 *
 * P0-1: computeCompliance читает he_support_diary (не he_symptom_assignments)
 * P1-1: adherence = 0, когда нет назначений (не 100)
 * P1-1b: streak считает дни с adherence >= 80 (не >= 100)
 * F-01: «Сегодня» = календарный asOf; дни до старта не пропуски; день без записи
 *       после старта при плане = пропуск; без плана — вещества из записи дня;
 *       архивный anchor='latest' для импортированных архивов.
 */
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { computeCompliance, getComplianceWeekLabel } from '../supplement-compliance.engine';

const DIARY_KEY = 'he_support_diary';

const mockStorage: Record<string, string> = {};
vi.stubGlobal('localStorage', {
  getItem: vi.fn((k: string) => mockStorage[k] ?? null),
  setItem: vi.fn((k: string, v: string) => {
    mockStorage[k] = v;
  }),
  removeItem: vi.fn((k: string) => {
    delete mockStorage[k];
  }),
  clear: vi.fn(() => {
    for (const k in mockStorage) delete mockStorage[k];
  }),
});

const NOW = new Date(2026, 11, 21, 12, 0, 0); // 21.12.2026 локально

function localDate(offsetDays: number, base: Date = NOW): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function makeEntry(date: string, subs: Record<string, { taken: boolean; dose?: string }>) {
  return { date, substances: subs, notes: '', complianceNotes: '', mood: 3 as const };
}

describe('supplement-compliance.engine', () => {
  beforeEach(() => {
    localStorage.removeItem(DIARY_KEY);
  });
  afterEach(() => {
    localStorage.removeItem(DIARY_KEY);
  });

  it('P0-1: computeCompliance reads from he_support_diary', () => {
    const entries = [
      makeEntry('2026-08-01', { agmatine: { taken: true }, nac: { taken: false } }),
      makeEntry('2026-08-02', { agmatine: { taken: true }, nac: { taken: true } }),
    ];
    localStorage.setItem(DIARY_KEY, JSON.stringify(entries));
    const result = computeCompliance(7, ['agmatine', 'nac'], new Date(2026, 7, 2, 12, 0, 0));
    expect(result.today).not.toBeNull();
    if (!result.today) throw new Error('result.today is null');
    expect(result.today.date).toBe('2026-08-02');
    const day = result.weeks.flatMap((w) => w.days).find((d) => d.date === '2026-08-02');
    expect(day?.adherence).toBe(100);
    expect(day?.taken).toBe(2);
  });

  it('P1-1: adherence = 0 when planSubs is empty (not 100)', () => {
    const result = computeCompliance(7, [], NOW);
    expect(result.today?.total).toBe(0);
    expect(result.today?.adherence).toBe(0);
    expect(result.overall7d).toBe(0);
    expect(result.overall30d).toBe(0);
  });

  it('P1-1b: streak counts days with adherence >= 80 (not >= 100)', () => {
    const entries = [
      makeEntry(localDate(-2), { agmatine: { taken: true }, nac: { taken: true } }), // 100%
      makeEntry(localDate(-1), { agmatine: { taken: true }, nac: { taken: false } }), // 50%
      makeEntry(localDate(0), { agmatine: { taken: true }, nac: { taken: true } }), // 100%
    ];
    localStorage.setItem(DIARY_KEY, JSON.stringify(entries));
    const result = computeCompliance(7, ['agmatine', 'nac'], NOW);
    expect(result.streak).toBe(1);
  });

  it('computeCompliance with no diary returns 0 adherence', () => {
    const result = computeCompliance(7, ['agmatine'], NOW);
    expect(result.today?.adherence).toBe(0);
    expect(result.overall7d).toBe(0);
    expect(result.totalDaysTracked).toBe(1); // назначен только сегодняшний день (старт = today)
  });

  it('getComplianceWeekLabel formats correctly', () => {
    const week = {
      startDate: '2026-08-01',
      endDate: '2026-08-07',
      days: [],
      overallAdherence: 85,
      totalAssigned: 14,
      totalTaken: 12,
      totalMissed: 2,
      bestDay: null,
      worstDay: null,
      streak: 3,
    } as any;
    expect(getComplianceWeekLabel(week)).toBe('1-7 авг');
  });

  it('per-substance adherence is computed from diary entries', () => {
    const entries = [
      makeEntry(localDate(-1), { agmatine: { taken: true } }),
      makeEntry(localDate(-2), { agmatine: { taken: true } }),
      makeEntry(localDate(0), { agmatine: { taken: false } }),
    ];
    localStorage.setItem(DIARY_KEY, JSON.stringify(entries));
    const result = computeCompliance(7, ['agmatine'], NOW);
    expect(result.activeSubstances.length).toBe(1);
    expect(result.activeSubstances[0].id).toBe('agmatine');
    // старт = 2 дня назад: 3 назначенных дня, 2 принято → 67%
    expect(result.activeSubstances[0].adherence7d).toBe(67);
  });

  it('achievements: streak_7 unlocked when streak >= 7', () => {
    const entries = [];
    for (let i = 6; i >= 0; i--) entries.push(makeEntry(localDate(-i), { agmatine: { taken: true } }));
    localStorage.setItem(DIARY_KEY, JSON.stringify(entries));
    const result = computeCompliance(7, ['agmatine'], NOW);
    const streak7 = result.achievements?.find((a) => a.id === 'streak_7');
    expect(streak7).toBeDefined();
    expect(streak7?.unlockedAt).toBeDefined();
  });

  it('achievements: streak_7 shows progress when streak < 7', () => {
    const entries = [
      makeEntry(localDate(-1), { agmatine: { taken: true } }),
      makeEntry(localDate(0), { agmatine: { taken: true } }),
    ];
    localStorage.setItem(DIARY_KEY, JSON.stringify(entries));
    const result = computeCompliance(7, ['agmatine'], NOW);
    const streak7 = result.achievements?.find((a) => a.id === 'streak_7');
    expect(streak7).toBeDefined();
    expect(streak7?.unlockedAt).toBeUndefined();
    expect(streak7?.progress).toBeGreaterThanOrEqual(0);
    expect(streak7?.progress).toBeLessThanOrEqual(100);
  });

  it('achievements: percent_90 unlocked when 30d adherence >= 90%', () => {
    const entries = [];
    for (let i = 29; i >= 0; i--) entries.push(makeEntry(localDate(-i), { agmatine: { taken: true } }));
    localStorage.setItem(DIARY_KEY, JSON.stringify(entries));
    const result = computeCompliance(30, ['agmatine'], NOW);
    const p90 = result.achievements?.find((a) => a.id === 'percent_90');
    expect(p90).toBeDefined();
    expect(p90?.unlockedAt).toBeDefined();
  });

  it('achievements: consistent unlocked when consistencyScore >= 80', () => {
    const entries = [];
    for (let i = 29; i >= 0; i--) entries.push(makeEntry(localDate(-i), { agmatine: { taken: true } }));
    localStorage.setItem(DIARY_KEY, JSON.stringify(entries));
    const result = computeCompliance(30, ['agmatine'], NOW);
    const c = result.achievements?.find((a) => a.id === 'consistent');
    expect(c).toBeDefined();
    expect(c?.unlockedAt).toBeDefined();
  });

  it('bestDay and worstDay are returned', () => {
    const entries = [
      makeEntry(localDate(-1), { agmatine: { taken: true } }),
      makeEntry(localDate(0), { agmatine: { taken: false } }),
    ];
    localStorage.setItem(DIARY_KEY, JSON.stringify(entries));
    const result = computeCompliance(7, ['agmatine'], NOW);
    expect(result.bestDay).toBeDefined();
    expect(result.worstDay).toBeDefined();
    expect(result.bestDay!.adherence).toBeGreaterThanOrEqual(result.worstDay!.adherence);
  });

  it('avgStreak, missedDoses, consistencyScore are computed', () => {
    const entries = [];
    for (let i = 6; i >= 0; i--) {
      entries.push(makeEntry(localDate(-i), { agmatine: { taken: i % 2 === 0 }, nac: { taken: true } }));
    }
    localStorage.setItem(DIARY_KEY, JSON.stringify(entries));
    const result = computeCompliance(7, ['agmatine', 'nac'], NOW);
    expect(result.avgStreak).toBeGreaterThanOrEqual(0);
    expect(result.missedDoses).toBeGreaterThanOrEqual(0);
    expect(result.consistencyScore).toBeGreaterThanOrEqual(0);
    expect(result.consistencyScore).toBeLessThanOrEqual(100);
  });

  it('totalDaysTracked equals number of assigned days, not the whole window', () => {
    const entries = [];
    for (let i = 2; i >= 0; i--) entries.push(makeEntry(localDate(-i), { agmatine: { taken: true } }));
    localStorage.setItem(DIARY_KEY, JSON.stringify(entries));
    const result = computeCompliance(7, ['agmatine'], NOW);
    expect(result.totalDaysTracked).toBe(3);
  });

  // ── F-01: честная семантика ──

  it('F-01: свежий план не размазывает знаменатель на все 7 дней', () => {
    localStorage.setItem(DIARY_KEY, JSON.stringify([makeEntry(localDate(0), { a: { taken: true } })]));
    const result = computeCompliance(7, ['a', 'b'], NOW);
    expect(result.today).not.toBeNull();
    if (!result.today) throw new Error('result.today is null');
    expect(result.today.total).toBe(2);
    expect(result.today.taken).toBe(1);
    expect(result.today.adherence).toBe(50);
    expect(result.overall7d).toBe(50); // только сегодняшний назначенный день, не 2/14
    expect(result.totalDaysTracked).toBe(1);
    expect(result.missedDoses).toBe(1);
  });

  it('F-01: день без записи после старта при активном плане — пропуск', () => {
    const entries = [
      makeEntry(localDate(-2), { a: { taken: true }, b: { taken: true } }),
      makeEntry(localDate(0), { a: { taken: true }, b: { taken: true } }),
    ];
    localStorage.setItem(DIARY_KEY, JSON.stringify(entries));
    const result = computeCompliance(7, ['a', 'b'], NOW);
    // назначено 3 дня (d-2, d-1, сегодня) × 2 = 6, принято 4 → 67%
    expect(result.overall7d).toBe(67);
    expect(result.totalDaysTracked).toBe(3);
    expect(result.missedDoses).toBe(2);
  });

  it('F-01: без плана считаются вещества из записи дня (дни без записи не назначены)', () => {
    const entries = [makeEntry(localDate(0), { x: { taken: true }, y: { taken: false } })];
    localStorage.setItem(DIARY_KEY, JSON.stringify(entries));
    const result = computeCompliance(7, [], NOW);
    expect(result.today).not.toBeNull();
    if (!result.today) throw new Error('result.today is null');
    expect(result.today.total).toBe(2);
    expect(result.today.taken).toBe(1);
    expect(result.today.adherence).toBe(50);
    expect(result.overall7d).toBe(50);
    expect(result.totalDaysTracked).toBe(1);
  });

  it('F-01: «Сегодня» — календарный asOf, даже если последняя запись была раньше', () => {
    const entries = [
      makeEntry(localDate(-2), { a: { taken: true } }),
      makeEntry(localDate(-1), { a: { taken: true } }),
    ];
    localStorage.setItem(DIARY_KEY, JSON.stringify(entries));
    const result = computeCompliance(7, ['a'], NOW);
    expect(result.today).not.toBeNull();
    if (!result.today) throw new Error('result.today is null');
    expect(result.today.date).toBe(localDate(0));
    expect(result.today.taken).toBe(0); // сегодня не отмечено — честный 0, а не вчерашний день
    expect(result.streak).toBe(0);
  });

  it('F-03: слоты доз считаются единицами приёма в комплаенсе', () => {
    const today = localDate(0);
    localStorage.setItem(
      DIARY_KEY,
      JSON.stringify([
        {
          date: today,
          substances: {
            a: {
              taken: true,
              doses: [
                { slot: 'morning', taken: true },
                { slot: 'evening', taken: false },
              ],
            },
          },
        },
      ]),
    );
    const result = computeCompliance(7, ['a'], NOW);
    expect(result.today).not.toBeNull();
    if (!result.today) throw new Error('result.today is null');
    expect(result.today.total).toBe(2);
    expect(result.today.taken).toBe(1);
    expect(result.today.adherence).toBe(50);
    expect(result.overall7d).toBe(50);
    expect(result.activeSubstances[0].adherence7d).toBe(50);
  });

  it('F-01: архивный anchor=latest анализирует последнюю запись дневника', () => {
    const entries = [
      makeEntry('2026-08-01', { agmatine: { taken: true }, nac: { taken: false } }),
      makeEntry('2026-08-02', { agmatine: { taken: true }, nac: { taken: true } }),
    ];
    localStorage.setItem(DIARY_KEY, JSON.stringify(entries));
    const result = computeCompliance(7, ['agmatine', 'nac'], NOW, 'latest');
    expect(result.today).not.toBeNull();
    if (!result.today) throw new Error('result.today is null');
    expect(result.today.date).toBe('2026-08-02');
    expect(result.today.adherence).toBe(100);
    expect(result.streak).toBe(1);
  });
});
