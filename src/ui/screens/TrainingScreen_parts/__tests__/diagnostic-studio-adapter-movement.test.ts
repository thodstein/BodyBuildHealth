import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildMovementSnapshot } from '../diagnostic-studio-adapter-movement';
import { DIAG_CORE_EVIDENCE_IDS } from '../diagnostic-studio-evidence';

const MASTER_KEY = 'he_lift_master_v1';
const HISTORY_KEY = 'he_lift_master_history_v1';
const TREND_KEY = 'he_lift_master_trend_v1';
const SNAPS_KEY = 'he_lift_tech_snaps_v1';
const HONESTY = 'уверенность не рассчитана движком — ориентир по фактам';

const setJson = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));

const storageMap = (): Record<string, string> => {
  const out: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key != null) out[key] = localStorage.getItem(key) as string;
  }
  return out;
};

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('diagnostic-studio-adapter-movement: снимок «ПЛ · Движение»', () => {
  it('пустое хранилище → валидный пустой снимок с честными пробелами и заметкой', () => {
    const now = new Date('2026-12-29T10:00:00.000Z');
    const s = buildMovementSnapshot(now);

    expect(s.direction).toBe('movement');
    expect(s.builtAt).toBe(now.toISOString());
    expect(s.facts).toEqual([]);
    expect(s.hypotheses).toEqual([]);
    expect(s.corrections).toEqual([]);
    expect(s.exercises).toEqual([]);
    expect(s.technique).toBeNull();
    expect(s.redFlags).toEqual([]);
    expect(s.evidenceIds).toEqual([...DIAG_CORE_EVIDENCE_IDS]);
    expect(typeof s.note).toBe('string');
    expect((s.note ?? '').length).toBeGreaterThan(10);

    const gapIds = s.gaps.map((g) => g.id);
    expect(gapIds).toEqual(expect.arrayContaining(['phase', 'issues', 'vbt', 'history', 'plan']));
    for (const g of s.gaps) {
      expect(g.label.length).toBeGreaterThan(5);
      expect(g.tab).toBe('workspace');
    }

    expect(s.dynamics.series).toEqual([]);
    expect(s.dynamics.deltas).toEqual([]);
    expect(s.dynamics.retests.map((r) => r.id)).toEqual(['vbt', 'issues', 'history']);
    expect(s.dynamics.note).toBeTruthy();
  });

  it('битый JSON и мусорные типы не роняют снимок', () => {
    localStorage.setItem(MASTER_KEY, '{not-a-json');
    localStorage.setItem(HISTORY_KEY, '{"not":"array"}');
    localStorage.setItem(TREND_KEY, '[[[');
    localStorage.setItem(SNAPS_KEY, 'not-json');
    localStorage.setItem('he_workout_log_v2', 'oops');

    expect(() => buildMovementSnapshot()).not.toThrow();
    const broken = buildMovementSnapshot();
    expect(broken.direction).toBe('movement');
    expect(broken.facts).toEqual([]);
    expect(broken.hypotheses).toEqual([]);
    expect(broken.corrections).toEqual([]);
    expect(broken.exercises).toEqual([]);
    expect(broken.technique).toBeNull();

    // Валидный JSON с чужими типами полей: читаем только то, что реально валидно.
    setJson(MASTER_KEY, {
      lift: 123,
      phase: { bad: true },
      issues: 'forward_drift',
      vbtBest: { value: 0.5 },
      vbtLast: [],
      vbtThreshold: 'nope',
      weakMuscleGroups: [1, 'legs', 'unknown', 'legs'],
      asymL: {},
      asymR: null,
      redFlags: 'sharp_pain',
      selectedGeom: 'bad',
      meetStrategy: 42,
    });

    expect(() => buildMovementSnapshot()).not.toThrow();
    const messy = buildMovementSnapshot();
    expect(messy.direction).toBe('movement');
    expect(messy.facts.map((f) => f.id)).toEqual(['weak-groups']);
    expect(messy.facts[0].value).toBe('Ноги');
    expect(messy.hypotheses).toEqual([]);
    expect(messy.corrections).toEqual([]);
    expect(messy.exercises).toEqual([]);
    expect(messy.redFlags).toEqual([]);
  });

  it('реалистичное состояние приседа: факты, гипотезы с оговоркой, коррекции и техника', () => {
    setJson(MASTER_KEY, {
      lift: 'squat',
      phase: 'bottom',
      issues: ['good_morning', 'forward_drift'],
      vbtBest: '0.62',
      vbtLast: '0.48',
      vbtWeight: '140',
      vbtGoal: 'strength',
      vbtThreshold: 20,
      vbtMetric: 'mcv',
      weakMuscleGroups: ['legs', 'core'],
      asymSide: 'right',
      asymL: '100',
      asymR: '92',
      redFlags: ['sharp_pain'],
      meetDate: '2027-02-14',
      meetStrategy: 'balanced',
      meetMaxS: '200',
      meetMaxB: '130',
      meetMaxD: '230',
    });

    const s = buildMovementSnapshot();

    const fact = (id: string) => s.facts.find((f) => f.id === id);
    expect(fact('lift')?.value).toBe('Присед');
    expect(fact('phase')?.value).toBe('Низ (выход из ямы)');
    expect(fact('issues')?.value).toContain('Good-morning присед');
    expect(fact('issues')?.value).toContain('Уход штанги вперёд');
    expect(fact('weak-groups')?.value).toContain('Ноги');
    expect(fact('weak-groups')?.value).toContain('Кор');
    expect(fact('asym')?.numeric).toBe(8);
    expect(fact('asym')?.value).toContain('слабее правая');
    expect(fact('vbt-best')?.value).toBe('0.62 м/с');
    expect(fact('vbt-last')?.value).toBe('0.48 м/с');
    expect(fact('vbt-loss')?.numeric).toBe(22.6);
    expect(fact('vbt-loss')?.value).toContain('22.6%');
    expect(fact('vbt-loss')?.value).toContain('порог превышен');
    expect(fact('meet-date')?.value).toBe('2027-02-14');
    expect(fact('meet-squat')?.numeric).toBe(200);
    expect(fact('meet-bench')?.value).toBe('130 кг');
    expect(fact('meet-dead')?.numeric).toBe(230);

    expect(s.redFlags).toContain('красный флаг: Острая боль в суставе/мышце — остановиться и к врачу');

    // Гипотезы: 1–4, каждая с оговоркой об отсутствии уверенности в движке.
    expect(s.hypotheses.length).toBeGreaterThanOrEqual(1);
    expect(s.hypotheses.length).toBeLessThanOrEqual(4);
    for (const h of s.hypotheses) {
      expect(h.supporting.length).toBeGreaterThan(0);
      expect(h.contradicting).toContain(HONESTY);
      expect(h.causeRef).toBeTruthy();
    }
    const phaseHyp = s.hypotheses.find((h) => h.id === 'phase:bottom');
    expect(phaseHyp).toBeTruthy();
    expect(phaseHyp?.confidence).toBe('medium');
    const barPathHyp = s.hypotheses.find((h) => h.id === 'barPath:good_morning');
    expect(barPathHyp).toBeTruthy();
    expect(barPathHyp?.label).toMatch(/→/);
    expect(barPathHyp?.confidence).toBe('medium');
    const vbtHyp = s.hypotheses.find((h) => h.id === 'vbt:velocity_loss');
    expect(vbtHyp).toBeTruthy();
    expect(vbtHyp?.label).toContain('VBT');
    expect(vbtHyp?.label).toContain('22.6%');
    expect(vbtHyp?.confidence).toBe('medium');

    // Коррекции: до 3, приоритет по порядку, одна вкладка «workspace».
    expect(s.corrections).toHaveLength(3);
    expect(s.corrections.map((c) => c.priority)).toEqual([1, 2, 3]);
    expect(s.corrections[0].title).toBe('Присед на груди (акцент квадрицепс)');
    expect(s.corrections[0].goal).toContain('Низ (выход из ямы)');
    expect(s.corrections[0].sourceRef).toBe('lift-diagnostics.engine.ts');
    for (const c of s.corrections) {
      expect(c.title.length).toBeGreaterThan(3);
      expect(c.targetTab).toBe('workspace');
      expect(c.cue).toBeTruthy();
      expect(c.why).toBeTruthy();
    }

    // Упражнения: 2–4 с источником и целью.
    expect(s.exercises.length).toBeGreaterThanOrEqual(2);
    expect(s.exercises.length).toBeLessThanOrEqual(4);
    for (const ex of s.exercises) {
      expect(ex.id).toBeTruthy();
      expect(ex.title.length).toBeGreaterThan(2);
      expect(ex.target).toContain('Присед');
      expect(ex.sourceRef).toBeTruthy();
    }
    expect(s.exercises.some((ex) => !!ex.exerciseId)).toBe(true);

    // Техника: траектория важнее VBT-ветки.
    expect(s.technique).not.toBeNull();
    expect(s.technique?.error).toContain('Good-morning присед');
    expect(s.technique?.cue).toContain('Присед на груди');
    expect(s.technique?.drill).toBeTruthy();
    expect(s.technique?.recheck).toBe('Повторить разбор в «Движении» и сравнить VBT/траекторию');
    expect(s.technique?.sourceRef).toContain('lift-diagnostics.engine.ts');
  });

  it('только VBT-пара без траектории: потеря скорости и техника из VBT-движка', () => {
    setJson(MASTER_KEY, {
      lift: 'bench',
      vbtBest: '0.60',
      vbtLast: '0.50',
      vbtWeight: '100',
      vbtThreshold: 20,
    });

    const s = buildMovementSnapshot();
    const loss = s.facts.find((f) => f.id === 'vbt-loss');
    expect(loss?.numeric).toBe(16.7);
    expect(loss?.value).toContain('16.7%');

    const vbtHyp = s.hypotheses.find((h) => h.id === 'vbt:velocity_loss');
    expect(vbtHyp).toBeTruthy();
    expect(vbtHyp?.confidence).toBe('medium');
    expect(vbtHyp?.contradicting).toContain(HONESTY);

    expect(s.technique?.error).toBe('Потеря скорости 16.7%');
    expect(s.technique?.cue).toContain('зона силы');
    expect(s.technique?.sourceRef).toBe('vbt.engine.ts');
    expect(s.technique?.recheck).toContain('Повторить разбор');

    // Нет траектории → техника не про bar-path; пробел по траектории остаётся.
    expect(s.gaps.some((g) => g.id === 'issues')).toBe(true);
  });

  it('история недельных срезов и снимки техники → серии и честные дельты', () => {
    setJson(MASTER_KEY, { lift: 'squat', phase: 'bottom' });
    setJson(HISTORY_KEY, [
      {
        ts: Date.UTC(2026, 0, 5, 10),
        lift: 'squat',
        phase: 'bottom',
        issues: ['good_morning'],
        weakCount: 1,
        e1rmBest: 160,
        slowPct: 30,
        xLoopCm: 5.5,
        vmaxMS: 0.5,
      },
      {
        ts: Date.UTC(2026, 0, 12, 10),
        lift: 'squat',
        phase: 'bottom',
        issues: [],
        weakCount: 0,
        e1rmBest: 165,
        slowPct: 25,
        xLoopCm: 4.2,
        vmaxMS: 0.7,
      },
      { ts: Date.UTC(2026, 0, 12, 11), lift: 'bench', e1rmBest: 100, slowPct: 99 },
      { ts: 'bad', lift: 'squat', e1rmBest: 999 },
    ]);
    setJson(SNAPS_KEY, {
      squat: [
        { id: 's1', date: '2026-01-05', lift: 'squat', issuesCount: 3, phase: 'bottom', note: '' },
        { id: 's2', date: '2026-01-12', lift: 'squat', issuesCount: 1, phase: 'bottom', note: '' },
      ],
      bench: [{ id: 'b1', date: '2026-01-12', lift: 'bench', issuesCount: 9, phase: '', note: '' }],
    });

    const s = buildMovementSnapshot();
    expect(s.dynamics.series.map((x) => x.id)).toEqual(['e1rmBest', 'slowPct', 'xLoopCm', 'vmaxMS']);
    for (const serie of s.dynamics.series) {
      expect(serie.points).toHaveLength(2);
      expect(Number.isFinite(Date.parse(serie.points[0].at))).toBe(true);
      expect(serie.unit).toBeTruthy();
    }
    const e1rmSeries = s.dynamics.series.find((x) => x.id === 'e1rmBest');
    expect(e1rmSeries?.points.map((p) => p.value)).toEqual([160, 165]);
    expect(e1rmSeries?.points[0].label).toBeUndefined();

    const delta = (id: string) => s.dynamics.deltas.find((d) => d.id === id);
    expect(delta('e1rmBest')?.text).toBe('Δ e1RM +5 кг за 2 срезов');
    expect(delta('e1rmBest')?.tone).toBe('ok');
    expect(delta('slowPct')?.text).toBe('Δ медленных отрезков -5 п.п. за 2 срезов');
    expect(delta('slowPct')?.tone).toBe('ok');
    expect(delta('xLoopCm')?.text).toBe('Δ xLoop -1.3 см за 2 срезов');
    expect(delta('xLoopCm')?.tone).toBe('ok');
    expect(delta('vmaxMS')?.text).toBe('Δ vmax +0.2 м/с за 2 срезов');
    expect(delta('vmaxMS')?.tone).toBe('ok');
    expect(delta('techIssues')?.text).toContain('-2');
    expect(delta('techIssues')?.tone).toBe('ok');

    expect(s.dynamics.note).toBeUndefined();
    expect(s.facts.find((f) => f.id === 'history')?.numeric).toBe(2);
    expect(s.gaps.some((g) => g.id === 'history')).toBe(false);
  });

  it('снапшот e1RM слабых групп + дневник → дельта по группе через diffWeakE1rm', () => {
    setJson(MASTER_KEY, { lift: 'squat', phase: 'bottom' });
    setJson('he_workout_log_v2', [
      { date: '2025-12-20', exercises: [{ exerciseName: 'Присед', sets: [{ weightKg: 150, reps: 5 }] }] },
      { date: '2026-01-25', exercises: [{ exerciseName: 'Присед', sets: [{ weightKg: 140, reps: 5 }] }] },
    ]);
    setJson(TREND_KEY, { ts: Date.UTC(2025, 11, 1), e1rms: { legs: 170 } });

    const s = buildMovementSnapshot();
    const weakDelta = s.dynamics.deltas.find((d) => d.id === 'weak:legs');
    expect(weakDelta).toBeTruthy();
    expect(weakDelta?.text).toContain('Δ e1RM 170 → 163 кг');
    expect(weakDelta?.text).toContain('-4.1%');
    expect(weakDelta?.tone).toBe('warn');

    const weakHyp = s.hypotheses.find((h) => h.id === 'weak:legs');
    expect(weakHyp).toBeTruthy();
    expect(weakHyp?.label).toContain('Ноги');
    expect(weakHyp?.confidence).toBe('medium');
    expect(weakHyp?.contradicting).toContain(HONESTY);
    expect(s.facts.some((f) => f.id === 'weak-diary')).toBe(true);
  });

  it('только выбранный лифт без входа для диагноза → факт есть, гипотез/коррекций нет', () => {
    setJson(MASTER_KEY, { lift: 'deadlift' });
    const s = buildMovementSnapshot();
    expect(s.facts.map((f) => f.id)).toEqual(['lift']);
    expect(s.facts[0].value).toBe('Становая тяга (классика)');
    expect(s.hypotheses).toEqual([]);
    expect(s.corrections).toEqual([]);
    expect(s.exercises).toEqual([]);
    expect(s.technique).toBeNull();
    expect(s.note).toBeTruthy();
  });

  it('снимок только читает localStorage и не меняет ни одного ключа', () => {
    setJson(MASTER_KEY, {
      lift: 'squat',
      phase: 'bottom',
      issues: ['good_morning'],
      vbtBest: '0.62',
      vbtLast: '0.48',
      vbtWeight: '140',
      vbtThreshold: 20,
      redFlags: ['sharp_pain'],
    });
    setJson(HISTORY_KEY, [
      { ts: Date.UTC(2026, 0, 5, 10), lift: 'squat', phase: 'bottom', issues: [], weakCount: 0, e1rmBest: 160 },
    ]);
    setJson(TREND_KEY, { ts: Date.UTC(2026, 0, 1), e1rms: { legs: 170 } });
    setJson(SNAPS_KEY, {
      squat: [
        { id: 's1', date: '2026-01-05', lift: 'squat', issuesCount: 2, phase: 'bottom', note: '' },
        { id: 's2', date: '2026-01-12', lift: 'squat', issuesCount: 1, phase: 'bottom', note: '' },
      ],
    });

    const before = storageMap();
    const s = buildMovementSnapshot();
    expect(s.facts.length).toBeGreaterThan(0);
    expect(storageMap()).toEqual(before);
  });
});
