import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildArmSnapshot } from '../diagnostic-studio-adapter-arm';
import { DIAG_CORE_EVIDENCE_IDS } from '../diagnostic-studio-evidence';

const ARM_KEY = 'he_arm_diagnostics_hub_v4';
const P1_KEY = 'he_arm_diagnostics_hub_p1';

function storageSnapshot(): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (let i = 0; i < localStorage.length; i += 1) {
    const k = localStorage.key(i);
    if (k != null) out[k] = localStorage.getItem(k);
  }
  return out;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('diagnostic-studio-adapter-arm: пустые и битые данные', () => {
  it('пустые ключи → валидный пустой снимок с честными пробелами и заметкой', () => {
    const now = new Date('2026-12-29T10:00:00.000Z');
    const snap = buildArmSnapshot(now);

    expect(snap.direction).toBe('arm');
    expect(snap.builtAt).toBe(now.toISOString());
    expect(snap.facts).toEqual([]);
    expect(snap.hypotheses).toEqual([]);
    expect(snap.corrections).toEqual([]);
    expect(snap.exercises).toEqual([]);
    expect(snap.technique).toBeNull();
    expect(snap.redFlags).toEqual([]);

    const gapIds = snap.gaps.map((g) => g.id);
    expect(gapIds).toContain('weak');
    expect(gapIds).toContain('plan');
    expect(gapIds).toContain('measurements');
    expect(gapIds).toContain('angles');
    expect(gapIds).toContain('force');
    expect(gapIds).toContain('vbt');
    expect(gapIds).toContain('mobility');
    expect(snap.note && snap.note.length > 10).toBe(true);

    expect(snap.dynamics.series).toEqual([]);
    expect(snap.dynamics.deltas).toEqual([]);
    expect(snap.dynamics.note && snap.dynamics.note.length > 10).toBe(true);
    expect(snap.dynamics.retests.map((r) => r.id)).toEqual(['strength', 'grip', 'asym']);
    expect(snap.dynamics.retests.map((r) => r.tab)).toEqual(['strength', 'grip', 'strength']);
    expect(snap.evidenceIds).toEqual([...DIAG_CORE_EVIDENCE_IDS]);

    expect(storageSnapshot()).toEqual({});
  });

  it('битый JSON в ключах не бросает и не меняет localStorage', () => {
    localStorage.setItem(ARM_KEY, '{oops');
    localStorage.setItem(P1_KEY, '[1,2,');
    localStorage.setItem('he_arm_force_trials', 'not-json');
    localStorage.setItem('he_arm_measure_history', '{bad');
    localStorage.setItem('he_arm_asymmetry_hist', '42');
    localStorage.setItem('he_arm_platform_log', '{');
    localStorage.setItem('he_arm_diag_redflags', 'oops');
    const before = storageSnapshot();

    let snap: ReturnType<typeof buildArmSnapshot> | null = null;
    expect(() => {
      snap = buildArmSnapshot(new Date('2026-12-29T10:00:00.000Z'));
    }).not.toThrow();

    expect(snap).not.toBeNull();
    expect(snap!.direction).toBe('arm');
    expect(snap!.facts).toEqual([]);
    expect(snap!.gaps.length).toBeGreaterThan(0);
    expect(snap!.note).toBeTruthy();
    expect(snap!.dynamics.series).toEqual([]);
    expect(storageSnapshot()).toEqual(before);
  });

  it('частично битые поля состояния не ломают снимок (канон точек + пустые числа)', () => {
    localStorage.setItem(
      ARM_KEY,
      JSON.stringify({
        weakPoints: ['bad', 123, 'pron_open', 'pron_open'],
        rtKg: { x: 1 },
        elbowDeg: 'abc',
        vbtWeight: '30',
        vbtReps: '',
        vbtVel: '0.8',
        bwKg: '80',
      }),
    );

    const snap = buildArmSnapshot(new Date('2026-12-29T10:00:00.000Z'));
    expect(snap.facts.some((f) => f.id === 'weak:pron_open')).toBe(true);
    expect(snap.facts.some((f) => f.id === 'm:rtKg')).toBe(false);
    expect(snap.facts.some((f) => f.id === 'angles')).toBe(false);
    expect(snap.hypotheses).toHaveLength(1);
    expect(snap.hypotheses[0].id).toBe('cause:pron_open');
    expect(['low', 'medium', 'high']).toContain(snap.hypotheses[0].confidence);
    expect(snap.corrections.length).toBeGreaterThan(0);
    expect(snap.corrections.length).toBeLessThanOrEqual(3);
    expect(snap.exercises.length).toBe(2);
    expect(snap.gaps.some((g) => g.id === 'angles')).toBe(true);
    expect(snap.gaps.some((g) => g.id === 'vbt')).toBe(true);
  });

  it('дефолты хаба (80 кг, 110°/90°/10°, balanced) не выдаются за данные', () => {
    localStorage.setItem(
      ARM_KEY,
      JSON.stringify({
        rtKg: '',
        axleKg: '',
        pinchSec: '',
        sideKg: '',
        backKg: '',
        leftKg: '',
        rightKg: '',
        bwKg: '80',
        sex: 'male',
        elbowDeg: '110',
        forearmDeg: '90',
        wristDeg: '10',
        direction: 'to_middle',
        technique: 'balanced',
        level: 'intermediate',
        weakPoints: [],
      }),
    );

    const snap = buildArmSnapshot(new Date('2026-12-29T10:00:00.000Z'));
    expect(snap.facts).toEqual([]);
    expect(snap.gaps.some((g) => g.id === 'measurements')).toBe(true);
    expect(snap.gaps.some((g) => g.id === 'angles')).toBe(true);
    expect(snap.note).toBeTruthy();
  });
});

describe('diagnostic-studio-adapter-arm: реалистичное состояние', () => {
  it('собирает факты, гипотезы, коррекции, упражнения, технику и динамику без записи в localStorage', () => {
    localStorage.setItem(
      ARM_KEY,
      JSON.stringify({
        rtKg: '72.5',
        axleKg: '95',
        axleImpl: 'saxon',
        pinchSec: '12',
        sideKg: '40',
        backKg: '55',
        leftKg: '38',
        rightKg: '42',
        bwKg: '90',
        sex: 'male',
        elbowDeg: '100',
        forearmDeg: '120',
        wristDeg: '15',
        direction: 'to_little',
        technique: 'toproll',
        level: 'intermediate',
        weakPoints: ['pron_open', 'cup_start'],
        failurePoint: 'start',
        vbtWeight: '30',
        vbtReps: '6',
        vbtVel: '0.9',
        vbtVel2: '0.7',
        fingerKg: '42',
        fingerMs: '800',
        hammerKg: '38',
        hammerMs: '900',
        hookKg: '45',
        hookMs: '1000',
        cupKg: '40',
        cupMs: '950',
      }),
    );
    localStorage.setItem(
      P1_KEY,
      JSON.stringify({
        mobWristFlex: true,
        mobWristExt: true,
        mobPron: false,
        mobSup: true,
        mobElbow: true,
        mobRetest: 'same',
        sleepHours: '6',
        painElbow: '2',
      }),
    );
    localStorage.setItem(
      'he_arm_force_trials',
      JSON.stringify([
        { exercise: 'hook', forceKg: 40, timeMs: 950, bwKg: 90, dateIso: '2026-12-01' },
        { exercise: 'hook', forceKg: 44, timeMs: 900, bwKg: 90, dateIso: '2026-12-08' },
      ]),
    );
    localStorage.setItem(
      'he_arm_measure_history',
      JSON.stringify([
        { date: '2026-12-01', rtKg: 70, sideKg: 39, backKg: 54 },
        { date: '2026-12-15', rtKg: 72.5, sideKg: 40, backKg: 55 },
      ]),
    );
    localStorage.setItem(
      'he_arm_asymmetry_hist',
      JSON.stringify([
        { date: '2026-12-01', leftKg: 36, rightKg: 42, asymmetryPct: 14.3 },
        { date: '2026-12-15', leftKg: 38, rightKg: 42, asymmetryPct: 9.5 },
      ]),
    );
    localStorage.setItem(
      'he_arm_platform_log',
      JSON.stringify([
        { date: '2026-12-02', implement: 'rolling_thunder', weightKg: 70, success: true, wrPct: 53.6 },
        { date: '2026-12-16', implement: 'rolling_thunder', weightKg: 75, success: true, wrPct: 57.5 },
      ]),
    );
    localStorage.setItem('he_arm_diag_redflags', JSON.stringify([{ date: '2026-12-20', ids: ['pain', 'click'] }]));
    const before = storageSnapshot();

    const snap = buildArmSnapshot(new Date('2026-12-29T10:00:00.000Z'));

    // Факты
    const factIds = snap.facts.map((f) => f.id);
    expect(factIds).toContain('weak:pron_open');
    expect(factIds).toContain('weak:cup_start');
    expect(factIds).toContain('m:rtKg');
    expect(factIds).toContain('m:axleKg');
    expect(factIds).toContain('m:bwKg');
    expect(factIds).toContain('m:sideKg');
    expect(factIds).toContain('m:leftKg');
    expect(factIds).toContain('m:rightKg');
    expect(factIds).toContain('angles');
    expect(factIds).toContain('asym');
    expect(factIds).toContain('ft:cup');
    expect(factIds).toContain('ft-avg');
    expect(factIds).toContain('vbt-loss');
    expect(factIds).toContain('vbt-e1rm');
    expect(factIds).toContain('mobility');
    expect(factIds).toContain('sleep');
    expect(snap.facts.find((f) => f.id === 'weak:pron_open')?.label).toContain('Pron откр');
    expect(snap.facts.find((f) => f.id === 'm:rtKg')?.value).toBe('72.5 кг');
    expect(snap.facts.find((f) => f.id === 'asym')?.numeric).toBe(9.5);
    expect(snap.facts.find((f) => f.id === 'vbt-loss')?.numeric).toBe(22);
    expect(snap.facts.find((f) => f.id === 'angles-valid')?.value).toBe('в допуске');

    // Пробелы: план не задан — только план
    expect(snap.gaps.map((g) => g.id)).toEqual(['plan']);

    // Причина: по гипотезе на каждую точку, уверенность из допустимых
    expect(snap.hypotheses).toHaveLength(2);
    for (const h of snap.hypotheses) {
      expect(['low', 'medium', 'high']).toContain(h.confidence);
      expect(h.causeRef && h.causeRef.startsWith('arm:')).toBe(true);
      expect(h.supporting.length).toBeGreaterThan(0);
      expect(h.label.includes(':')).toBe(true);
    }
    const pronHyp = snap.hypotheses.find((h) => h.id === 'cause:pron_open');
    expect(pronHyp?.label).toContain('Pron откр: мобильность —');
    expect(pronHyp?.confidence).toBe('high');
    expect(pronHyp?.causeRef).toBe('arm:mobility');

    // Коррекции: топ-3, приоритеты 1..3, targetTab correction
    expect(snap.corrections).toHaveLength(3);
    expect(snap.corrections.map((c) => c.priority)).toEqual([1, 2, 3]);
    for (const c of snap.corrections) {
      expect(c.targetTab).toBe('correction');
      expect(c.title).toContain(' · ');
      expect(c.exerciseId).toBeTruthy();
      expect(c.why).toBeTruthy();
      expect(c.dose).toContain('RIR');
      expect(c.sourceRef).toContain('arm-correction-rank.engine.ts');
    }

    // Упражнения: 2 на точку, доза базы в формате хаба
    expect(snap.exercises).toHaveLength(4);
    for (const ex of snap.exercises) {
      expect(ex.title.length).toBeGreaterThan(0);
      expect(ex.dosage).toContain('×');
      expect(ex.dosage).toContain('@');
      expect(ex.dosage).toContain('RIR');
      expect(ex.cue).toBeTruthy();
      expect(ex.exerciseId).toBeTruthy();
    }

    // Техника: точка срыва start + дрилл из движка
    expect(snap.technique).not.toBeNull();
    expect(snap.technique!.error).toContain('Точка срыва');
    expect(snap.technique!.error).toContain('старт');
    expect(snap.technique!.cue).toContain('Слабая фаза');
    expect(snap.technique!.drill).toContain('Реакция на Go');

    // Динамика: серии и дельты из историй
    const seriesIds = snap.dynamics.series.map((s) => s.id);
    expect(seriesIds).toContain('force-avg');
    expect(seriesIds).toContain('measure-rt');
    expect(seriesIds).toContain('measure-side');
    expect(seriesIds).toContain('measure-back');
    expect(seriesIds).toContain('asym');
    expect(seriesIds).toContain('platform:rolling_thunder');
    expect(snap.dynamics.deltas.map((d) => d.id)).toEqual(
      expect.arrayContaining(['fatigue', 'force', 'asym', 'platform:rolling_thunder']),
    );
    expect(snap.dynamics.note).toBeUndefined();
    expect(snap.dynamics.retests).toHaveLength(3);

    // Red flags: скрининг из стора + боль P1
    expect(snap.redFlags.some((r) => r.includes('Острая боль'))).toBe(true);
    expect(snap.redFlags.some((r) => r.includes('Щелчки в локте'))).toBe(true);
    expect(snap.redFlags.some((r) => r.includes('Боль в локте 2/10'))).toBe(true);

    expect(snap.evidenceIds).toEqual([...DIAG_CORE_EVIDENCE_IDS]);
    expect(snap.note).toBeUndefined();

    // localStorage не изменён
    expect(storageSnapshot()).toEqual(before);
  });

  it('план арм даёт факт покрытия и деприоритизацию упражнений из плана', () => {
    localStorage.setItem(ARM_KEY, JSON.stringify({ weakPoints: ['cup_start'], level: 'intermediate' }));
    localStorage.setItem(
      'he_arm_plan_saved',
      JSON.stringify({
        plan: {
          weeks: [
            {
              week: 1,
              sessions: [{ sessionTag: 'TableCup', exercises: [{ exerciseId: 'wrist_curl_belt', sets: 1 }] }],
            },
          ],
        },
      }),
    );
    const before = storageSnapshot();

    const snap = buildArmSnapshot(new Date('2026-12-29T10:00:00.000Z'));
    const planFact = snap.facts.find((f) => f.id === 'plan-coverage');
    expect(planFact).toBeTruthy();
    expect(planFact!.value).toContain('/12');
    expect(snap.gaps.some((g) => g.id === 'plan')).toBe(false);
    expect(snap.hypotheses[0]?.causeRef).toBe('arm:volume');
    expect(storageSnapshot()).toEqual(before);
  });
});
