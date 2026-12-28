import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildWlSnapshot } from '../diagnostic-studio-adapter-wl';

const WL_KEY = 'he_wl_diagnostics_hub_v1';

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  localStorage.clear();
});

describe('diagnostic-studio-adapter-wl: снимок этапов ТА', () => {
  it('пустое хранилище → валидный пустой снимок с пробелами и заметкой, без исключений', () => {
    const s = buildWlSnapshot(new Date('2026-12-28T11:00:00.000Z'));
    expect(s.direction).toBe('wl');
    expect(s.builtAt).toBe('2026-12-28T11:00:00.000Z');
    expect(s.hypotheses).toEqual([]);
    expect(s.corrections).toEqual([]);
    expect(s.facts).toEqual([]);
    expect(s.gaps.map((g) => g.id)).toEqual(expect.arrayContaining(['weak', 'ohs', 'vbt', 'plan']));
    expect(s.note).toBeTruthy();
    expect(s.evidenceIds.length).toBeGreaterThan(0);
    expect(s.dynamics.retests.length).toBeGreaterThan(0);
    expect(s.dynamics.note).toBeTruthy();
  });

  it('битый JSON не ломает снимок и хранилище не меняется', () => {
    localStorage.setItem(WL_KEY, '{broken');
    const before = JSON.stringify({ ...localStorage });
    const s = buildWlSnapshot();
    expect(s.direction).toBe('wl');
    expect(s.hypotheses).toEqual([]);
    expect(JSON.stringify({ ...localStorage })).toBe(before);
  });

  it('реалистичное состояние: слабая фаза + OHS + VBT → факты, гипотеза с уверенностью, коррекции', () => {
    localStorage.setItem(
      WL_KEY,
      JSON.stringify({
        snatchWeak: ['snatch_off_floor'],
        cleanWeak: [],
        jerkWeak: [],
        auxWeak: [],
        barLift: 'snatch',
        ohsKneeValgus: true,
        kneeToWallL: '8',
        kneeToWallR: '10',
        vbtBest: '1.30',
        vbtLast: '1.12',
        vbtWeight: '100',
        ankleDeg: '',
        heelRetest: '',
        barPath: '',
        leftMax: '',
        rightMax: '',
      }),
    );
    const before = localStorage.getItem(WL_KEY);
    const s = buildWlSnapshot(new Date('2026-12-28T11:00:00.000Z'));

    const factIds = s.facts.map((f) => f.id);
    expect(factIds).toContain('weak:snatch_off_floor');
    expect(factIds).toContain('ohs');
    expect(factIds).toContain('vbt-loss');
    const ohsFact = s.facts.find((f) => f.id === 'ohs');
    expect(ohsFact?.value).toContain('/6');
    const vbtFact = s.facts.find((f) => f.id === 'vbt-loss');
    expect(vbtFact?.value).toMatch(/%$/);

    expect(s.hypotheses).toHaveLength(1);
    const h = s.hypotheses[0];
    expect(h.id).toBe('cause:snatch_off_floor');
    expect(h.causeRef).toMatch(/^ta:/);
    expect(['low', 'medium', 'high']).toContain(h.confidence);
    expect(h.label).toContain('Рывок: отрыв');
    expect(h.supporting.length).toBeGreaterThan(0);

    expect(s.corrections.length).toBeGreaterThan(0);
    expect(s.corrections.length).toBeLessThanOrEqual(3);
    expect(s.corrections[0].priority).toBe(1);
    expect(s.corrections[0].dose).toMatch(/RIR/);
    expect(s.corrections[0].targetTab).toBe('correction');
    expect(s.exercises.length).toBeGreaterThan(0);
    expect(s.evidenceIds).toEqual(expect.arrayContaining(['acsm-preparticipation-2015', 'nasm-ces']));
    expect(localStorage.getItem(WL_KEY)).toBe(before);
  });

  it('история OHS и суммы двоеборья даёт серии и честные дельты', () => {
    localStorage.setItem(
      'he_ta_ohs_hist_v1',
      JSON.stringify([
        { date: '2026-11-20', score: 3, failed: 3, level: 'warn' },
        { date: '2026-12-20', score: 4, failed: 2, level: 'warn' },
        { date: '2026-12-27', score: 5, failed: 1, level: 'warn' },
      ]),
    );
    localStorage.setItem(
      'he_ta_progress_hist_v1',
      JSON.stringify([
        { date: '2026-11-01', bodyweightKg: 81, snatchKg: 90, cleanJerkKg: 115 },
        { date: '2026-12-01', bodyweightKg: 81, snatchKg: 95, cleanJerkKg: 120 },
      ]),
    );
    const s = buildWlSnapshot(new Date('2026-12-28T11:00:00.000Z'));
    expect(s.dynamics.series.map((x) => x.id)).toEqual(expect.arrayContaining(['ohs', 'total']));
    const ohsSeries = s.dynamics.series.find((x) => x.id === 'ohs');
    expect(ohsSeries?.points).toHaveLength(3);
    expect(ohsSeries?.points[2].value).toBe(5);
    const totalSeries = s.dynamics.series.find((x) => x.id === 'total');
    expect(totalSeries?.points.map((p) => p.value)).toEqual([205, 215]);
    const ohsDelta = s.dynamics.deltas.find((d) => d.id === 'ohs');
    expect(ohsDelta?.text).toContain('+2/6');
    expect(ohsDelta?.tone).toBe('ok');
    const totalDelta = s.dynamics.deltas.find((d) => d.id === 'total');
    expect(totalDelta?.text).toContain('+10');
    expect(s.dynamics.note).toBeUndefined();
  });

  it('траектория штанги даёт сценарий техники; OHS-провал — запасной сценарий', () => {
    localStorage.setItem(
      WL_KEY,
      JSON.stringify({
        snatchWeak: [],
        cleanWeak: [],
        jerkWeak: [],
        auxWeak: [],
        barLift: 'snatch',
        barPath: 'forward',
      }),
    );
    const s = buildWlSnapshot();
    expect(s.technique).toBeTruthy();
    expect(s.technique?.error).toContain('Уход вперёд');
    expect(s.technique?.recheck).toContain('Повторить');
    expect(s.technique?.sourceRef).toContain('barpath');

    localStorage.setItem(
      WL_KEY,
      JSON.stringify({ snatchWeak: [], cleanWeak: [], jerkWeak: [], auxWeak: [], ohsHeelsFlat: false }),
    );
    const s2 = buildWlSnapshot();
    expect(s2.technique).toBeTruthy();
    expect(s2.technique?.error).toContain('OHS');
  });
});
