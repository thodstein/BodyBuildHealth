import { beforeEach, describe, expect, it } from 'vitest';
import { buildArmliftSnapshot } from '../diagnostic-studio-adapter-armlift';
import { DIAG_CORE_EVIDENCE_IDS } from '../diagnostic-studio-evidence';

const STORAGE_KEY = 'he_armlifting_diag_v1';
const DIAG_KEY = 'he_armlifting_diag2_v1';
const CONSENT_KEY = 'he_arm_consent_v1';
const HISTORY_KEY = 'he_armlifting_diag_history';
const LOG_KEY = 'he_arm_platform_log';
const PLAN_KEY = 'he_arm_plan_saved';
const PREF_KEY = 'he_armlift_preferred_corr_v1';

const NOW = new Date('2026-12-29T10:00:00.000Z');

const dumpStorage = (): Record<string, string | null> => {
  const out: Record<string, string | null> = {};
  for (let i = 0; i < localStorage.length; i += 1) {
    const k = localStorage.key(i);
    if (k != null) out[k] = localStorage.getItem(k);
  }
  return out;
};

describe('Студия диагностики: адаптер Армлифтинга', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('пустое состояние → валидный пустой снимок с пробелами и заметкой', () => {
    const snap = buildArmliftSnapshot(NOW);
    expect(snap.direction).toBe('armlift');
    expect(snap.builtAt).toBe(NOW.toISOString());
    expect(snap.evidenceIds).toEqual([...DIAG_CORE_EVIDENCE_IDS]);
    expect(snap.facts).toEqual([]);
    expect(snap.hypotheses).toEqual([]);
    expect(snap.corrections).toEqual([]);
    expect(snap.exercises).toEqual([]);
    expect(snap.technique).toBeNull();
    expect(snap.redFlags).toEqual([]);

    const gapIds = snap.gaps.map((g) => g.id);
    expect(gapIds).toContain('plan');
    expect(gapIds).toContain('pomost');
    expect(gapIds).toContain('diag');
    expect(gapIds).toContain('failure-point');
    expect(snap.note).toBeTruthy();
    expect(snap.dynamics.note).toBeTruthy();
    expect(snap.dynamics.series).toEqual([]);
    expect(snap.dynamics.deltas).toEqual([]);
    expect(snap.dynamics.retests.map((r) => r.tab)).toEqual(['pomost', 'diag', 'corr']);
  });

  it('битый и частичный JSON не роняет снимок и не пишет в localStorage', () => {
    localStorage.setItem(STORAGE_KEY, '{not json');
    localStorage.setItem(DIAG_KEY, '["oops"');
    const beforeBroken = dumpStorage();
    const broken = buildArmliftSnapshot(NOW);
    expect(broken.direction).toBe('armlift');
    expect(broken.facts).toEqual([]);
    expect(broken.gaps.length).toBeGreaterThan(0);
    expect(dumpStorage()).toEqual(beforeBroken);

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ rtKg: { bad: true }, bwKg: 'abc', sex: 42, silverGripper: 'x' }),
    );
    localStorage.setItem(
      DIAG_KEY,
      JSON.stringify({ implement: 42, faultIds: 'nope', pinchHoldSec: {}, pain: 'yes', painZones: ['unknown'] }),
    );
    const beforePartial = dumpStorage();
    const partial = buildArmliftSnapshot(NOW);
    expect(partial.facts).toEqual([]);
    expect(partial.hypotheses).toEqual([]);
    expect(partial.redFlags).toEqual([]);
    expect(partial.technique).toBeNull();
    expect(partial.direction).toBe('armlift');
    expect(dumpStorage()).toEqual(beforePartial);
  });

  it('реалистичное состояние: замеры + диагностика → факты, гипотезы, коррекции, техника', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        rtKg: '80',
        rtL: '78',
        rtR: '90',
        axleKg: '75',
        axleImpl: 'apollon',
        pinchKg: '20',
        pinchL: '18',
        pinchR: '24',
        cocLevel: '2',
        silverSec: '22',
        silverGripper: '3',
        hubKg: '30',
        sex: 'male',
        bwKg: '90',
        age: '30',
        gripKg: '55',
      }),
    );
    localStorage.setItem(
      DIAG_KEY,
      JSON.stringify({
        implement: 'apollon_axle',
        failurePoint: 'off_floor',
        faultIds: ['not_doh', 'thumbless'],
        pinchHoldSec: '12',
        farmerHoldSec: '25',
        flexHoldSec: '30',
        extHoldSec: '18',
        wristExtWeak: true,
        wristExtDeg: '65',
        wristFlexDeg: '80',
        thumbOppOk: true,
        specWeeks: 4,
        pain: false,
        videoWristDeg: '150',
        videoParallelBad: true,
      }),
    );
    const before = dumpStorage();
    const snap = buildArmliftSnapshot(NOW);

    const factIds = snap.facts.map((f) => f.id);
    expect(factIds).toContain('lift:apollon_axle');
    expect(factIds).toContain('lift:rolling_thunder_L');
    expect(factIds).toContain('lift:rolling_thunder_R');
    expect(factIds).toContain('lift:pinch_block_L');
    expect(factIds).toContain('lift:pinch_block_R');
    expect(factIds).toContain('lift:hub');
    expect(factIds).toContain('lift:coc_gripper');
    expect(factIds).toContain('lift:silver_bullet');
    expect(factIds).toContain('weakest');
    expect(factIds).toContain('verdict');
    expect(factIds).toContain('total-kg');
    expect(factIds).toContain('bw');
    expect(factIds).toContain('completeness');
    expect(factIds).toContain('pinch-hold');
    expect(factIds).toContain('farmer-hold');
    expect(factIds).toContain('flex-hold');
    expect(factIds).toContain('ext-hold');
    expect(factIds).toContain('flex-ext-ratio');
    expect(factIds).toContain('failure-point');
    expect(factIds).toContain('faults');
    expect(factIds).toContain('video');
    expect(snap.facts.find((f) => f.id === 'completeness')?.value).toBe('100%');
    expect(snap.facts.find((f) => f.id === 'failure-point')?.value).toBe('Срыв с пола');
    expect(snap.facts.find((f) => f.id === 'total-kg')?.value).toBe('315 кг');

    const gapIds = snap.gaps.map((g) => g.id);
    expect(gapIds).toContain('plan');
    expect(gapIds).not.toContain('failure-point');
    expect(gapIds).not.toContain('relevant-test');
    expect(gapIds).not.toContain('mobility');

    expect(snap.hypotheses.map((h) => h.id)).toEqual(['cause', 'diag']);
    const [causeH, diagH] = snap.hypotheses;
    expect(causeH.label).toContain('сила (90%)');
    expect(causeH.confidence).toBe('high');
    expect(causeH.causeRef).toBe('armlift:max_strength');
    expect(causeH.supporting.length).toBeGreaterThan(0);
    expect(causeH.contradicting?.[0]).toContain('не диагноз');
    expect(diagH.label).toContain('техника');
    expect(diagH.confidence).toBe('high');
    expect(diagH.causeRef).toBe('armlift:technique');
    expect(diagH.supporting.length).toBeGreaterThan(0);
    expect(diagH.contradicting?.[0]).toBe('Замер с фолами — тренировочный, не зачётный (IronMind/AUSA).');

    expect(snap.corrections).toHaveLength(3);
    expect(snap.corrections.map((c) => c.priority)).toEqual([1, 2, 3]);
    for (const c of snap.corrections) {
      expect(c.title.length).toBeGreaterThan(0);
      expect(c.dose).toContain('·');
      expect(c.targetTab).toBe('corr');
      expect(c.exerciseId).toBeTruthy();
      expect(c.sourceRef).toBeTruthy();
    }
    expect(snap.exercises.length).toBeGreaterThanOrEqual(3);
    expect(snap.exercises.length).toBeLessThanOrEqual(4);
    expect(snap.exercises.every((e) => !!e.exerciseId && e.title.length > 0)).toBe(true);

    expect(snap.technique).not.toBeNull();
    expect(snap.technique?.error).toContain('Точка срыва: Срыв с пола');
    expect(snap.technique?.error).toContain('Не DOH / разнохват');
    expect(snap.technique?.error).toContain('Видео:');
    expect(snap.technique?.cue).toBeTruthy();
    expect(snap.technique?.drill).toContain('Отрыв');
    expect(snap.technique?.recheck).toBe('Повторить замеры/видео и сравнить');

    expect(snap.redFlags).toEqual([]);
    expect(dumpStorage()).toEqual(before);
  });

  it('динамика: история, ретест, журнал помоста, план и ⭐-предпочтение коррекции', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ rtKg: '80', cocLevel: '2', silverSec: '25', silverGripper: '3', sex: 'male' }),
    );
    localStorage.setItem(
      DIAG_KEY,
      JSON.stringify({
        implement: 'rolling_thunder',
        failurePoint: 'mid',
        farmerHoldSec: '22',
        pinchHoldSec: '15',
        wristExtDeg: '75',
        wristFlexDeg: '80',
        thumbOppOk: true,
      }),
    );
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify([
        {
          date: '2026-11-20',
          implement: 'rolling_thunder',
          weakLink: 'fingers',
          cause: 'volume',
          farmerHoldSec: 15,
          cocLevel: 1,
          silverSec: 20,
          completenessPct: 40,
        },
        {
          date: '2026-12-01',
          implement: 'rolling_thunder',
          weakLink: 'fingers',
          cause: 'endurance',
          farmerHoldSec: 18,
          cocLevel: 2,
          silverSec: 24,
          completenessPct: 80,
        },
      ]),
    );
    localStorage.setItem(
      LOG_KEY,
      JSON.stringify([
        { date: '2026-12-10', implement: 'rolling_thunder', weightKg: 60, success: true, wrPct: 46 },
        { date: '2026-12-12', implement: 'rolling_thunder', weightKg: 65, success: true, wrPct: 49.8 },
        { date: '2026-12-15', implement: 'rolling_thunder', weightKg: 70, success: true, wrPct: 53.6 },
        { date: '2026-12-18', implement: 'rolling_thunder', weightKg: 80, success: true, wrPct: 61.3 },
        { date: '2026-12-20', implement: 'rolling_thunder', weightKg: 90, success: true, wrPct: 69 },
        { date: '2026-12-22', implement: 'rolling_thunder', weightKg: 200, success: false, wrPct: 153 },
      ]),
    );
    localStorage.setItem(
      PLAN_KEY,
      JSON.stringify({
        plan: {
          weeks: [
            {
              sessions: [
                {
                  sessionTag: 'SupportGrip',
                  exercises: [
                    { exerciseId: 'rolling_thunder', sets: 4 },
                    { exerciseId: 'wrist_ext_bb', sets: 3 },
                  ],
                },
              ],
            },
          ],
        },
      }),
    );

    localStorage.removeItem(PREF_KEY);
    const first = buildArmliftSnapshot(NOW);
    expect(first.corrections).toHaveLength(3);
    expect(first.facts.map((f) => f.id)).toContain('plan');
    expect(first.gaps.map((g) => g.id)).not.toContain('plan');

    const seriesIds = first.dynamics.series.map((s) => s.id);
    expect(seriesIds).toContain('completeness');
    expect(seriesIds).toContain('log:rolling_thunder');
    const compSeries = first.dynamics.series.find((s) => s.id === 'completeness');
    expect(compSeries?.points.map((p) => p.value)).toEqual([40, 80]);

    const deltaIds = first.dynamics.deltas.map((d) => d.id);
    expect(deltaIds).toContain('completeness');
    expect(deltaIds).toContain('history');
    expect(deltaIds).toContain('retest:farmer');
    expect(deltaIds).toContain('log-trend');
    const histDelta = first.dynamics.deltas.find((d) => d.id === 'history');
    expect(histDelta?.text).toContain('объём');
    expect(histDelta?.text).not.toMatch(/\b(volume|endurance)\b/);
    const retestFarmer = first.dynamics.deltas.find((d) => d.id === 'retest:farmer');
    expect(retestFarmer?.text).toContain('Рост +22%');
    expect(retestFarmer?.tone).toBe('ok');
    const logTrend = first.dynamics.deltas.find((d) => d.id === 'log-trend');
    expect(logTrend?.text).toContain('+15 кг');
    expect(first.dynamics.note).toBeUndefined();

    const pick = first.corrections[2].id.replace(/^corr:/, '');
    localStorage.setItem(PREF_KEY, pick);
    const before = dumpStorage();
    const second = buildArmliftSnapshot(NOW);
    expect(second.corrections[0].id).toBe(`corr:${pick}`);
    expect(second.corrections[0].exerciseId).toBe(pick);
    expect(second.corrections).toHaveLength(3);
    expect(dumpStorage()).toEqual(before);
  });

  it('красные флаги: боль/кожа/зоны → стоп и к врачу, причина pain', () => {
    localStorage.setItem(
      DIAG_KEY,
      JSON.stringify({
        implement: 'pinch_block',
        failurePoint: 'hold_short',
        pain: true,
        elbowPain: true,
        skinTear: true,
        thumbWebPain: true,
        painZones: ['thumb'],
        condNumb: true,
      }),
    );
    const snap = buildArmliftSnapshot(NOW);
    expect(snap.redFlags.length).toBeGreaterThanOrEqual(4);
    expect(snap.redFlags.every((r) => r.startsWith('красный флаг:'))).toBe(true);
    expect(snap.redFlags.some((r) => r.includes('остановиться'))).toBe(true);
    expect(snap.redFlags.some((r) => r.includes('к врачу'))).toBe(true);
    expect(snap.redFlags.some((r) => r.includes('онемение'))).toBe(true);

    const causeH = snap.hypotheses.find((h) => h.id === 'cause');
    expect(causeH?.causeRef).toBe('armlift:pain');
    expect(causeH?.label).toContain('боль');
    expect(causeH?.confidence).toBe('high');
    expect(snap.corrections).toHaveLength(3);
  });
});
