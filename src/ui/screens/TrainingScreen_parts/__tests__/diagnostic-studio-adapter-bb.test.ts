import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildBbSnapshot } from '../diagnostic-studio-adapter-bb';

const HUB_KEY = 'he_bb_diagnostics_hub_v1';

function dumpStorage(): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i += 1) {
    const k = localStorage.key(i);
    if (k != null) out[k] = localStorage.getItem(k) ?? '';
  }
  return out;
}

describe('diagnostic-studio-adapter-bb: снимок этапов ББ', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('пустой localStorage → валидный снимок без гипотез, с пробелами и заметкой', () => {
    const snap = buildBbSnapshot(new Date('2026-12-29T10:00:00.000Z'));
    expect(snap.direction).toBe('bb');
    expect(snap.builtAt).toBe('2026-12-29T10:00:00.000Z');
    expect(snap.hypotheses).toEqual([]);
    expect(snap.corrections).toEqual([]);
    expect(snap.exercises).toEqual([]);
    expect(snap.technique).toBeNull();
    expect(snap.facts).toEqual([]);
    expect(snap.gaps.length).toBeGreaterThan(0);
    expect(snap.gaps.map((g) => g.id)).toEqual(
      expect.arrayContaining(['screening', 'measure', 'plan', 'diary', 'weak', 'exercise']),
    );
    expect(snap.note && snap.note.length).toBeGreaterThan(0);
    expect(snap.dynamics.note).toMatch(/^Истории пока нет:/);
    expect(snap.dynamics.retests.map((r) => r.id)).toEqual(['screening', 'measure', 'diag']);
    expect(snap.evidenceIds).toContain('fms-scoring');
    expect(snap.evidenceIds).toContain('acsm-preparticipation-2015');
    expect(snap.redFlags).toEqual([]);
  });

  it('битый JSON в ключах состояния не ломает снимок', () => {
    localStorage.setItem(HUB_KEY, '{not-json');
    localStorage.setItem('he_profile_v2', '<<<');
    localStorage.setItem('he_workout_log_v2', 'oops');
    localStorage.setItem('he_bb_plan_saved', '{bad');
    localStorage.setItem('he_bb_measure_history', '$');
    localStorage.setItem('he_bb_screen_history', '$');
    localStorage.setItem('he_bb_diag_history', '$');
    const snap = buildBbSnapshot();
    expect(snap.direction).toBe('bb');
    expect(Array.isArray(snap.facts)).toBe(true);
    expect(Array.isArray(snap.hypotheses)).toBe(true);
    expect(snap.hypotheses).toEqual([]);
    expect(snap.dynamics.note).toBeTruthy();
    expect(snap.gaps.length).toBeGreaterThan(0);
  });

  it('скрининг с OHS-провалом, замеры и слабая зона → факты, гипотеза и коррекции', () => {
    localStorage.setItem(
      HUB_KEY,
      JSON.stringify({
        screenTouched: true,
        ohsHeelsFlat: false,
        circ: {
          heightCm: '180',
          weightKg: '82',
          chest: '98',
          waist: '86',
          bicepL: '38',
          bicepR: '39',
        },
        weakManual: ['chest_upper'],
      }),
    );
    const snap = buildBbSnapshot();
    expect(snap.direction).toBe('bb');
    expect(snap.facts.length).toBeGreaterThan(0);
    const factIds = snap.facts.map((f) => f.id);
    expect(factIds).toContain('ohs');
    expect(factIds).toContain('measure');
    expect(factIds).toContain('weak:chest_upper');
    expect(factIds).toContain('score');

    // OHS-факт честный: пятки не на полу → провал ≥1.
    const ohsFact = snap.facts.find((f) => f.id === 'ohs');
    expect(ohsFact?.value).toMatch(/провалов [1-6]/);

    // Гипотезы — из движка причин (до 2 зон), с уверенностью и noData-оговоркой.
    expect(snap.hypotheses.length).toBeGreaterThan(0);
    expect(snap.hypotheses.length).toBeLessThanOrEqual(2);
    const h = snap.hypotheses[0];
    expect(h.id).toBe('cause:chest_upper');
    expect(h.label).toMatch(/^Верх груди: .+ \(\d+%\)$/);
    expect(['low', 'medium', 'high']).toContain(h.confidence);
    expect(h.supporting.length).toBeGreaterThan(0);
    expect(h.causeRef).toBeTruthy();

    // Коррекции — топ-3 библиотеки с дозой движка, кью и id упражнения каталога.
    expect(snap.corrections.length).toBeGreaterThan(0);
    expect(snap.corrections.length).toBeLessThanOrEqual(3);
    expect(snap.corrections.map((c) => c.priority)).toEqual(snap.corrections.map((_, i) => i + 1));
    expect(snap.corrections.some((c) => c.title.startsWith('Верх груди · '))).toBe(true);
    for (const c of snap.corrections) {
      expect(c.title.length).toBeGreaterThan(0);
      expect(c.dose).toMatch(/RIR\d/);
      expect(c.targetTab).toBe('weak');
      expect(c.exerciseId).toBeTruthy();
      expect(c.sourceRef).toContain('bb-corrective.engine.ts');
    }

    // Без выбранного упражнения — концепции коррекции + честный пробел.
    expect(snap.exercises.length).toBeGreaterThan(0);
    expect(snap.gaps.some((g) => g.id === 'exercise' && /выбери упражнение/i.test(g.label))).toBe(true);
    expect(snap.technique).toBeNull();
    expect(snap.gaps.some((g) => g.id === 'screening')).toBe(false);
    expect(snap.gaps.some((g) => g.id === 'weak')).toBe(false);
  });

  it('выбранное упражнение из каталога → техника из PROF/инструкций и упражнения с id каталога', () => {
    localStorage.setItem(
      HUB_KEY,
      JSON.stringify({
        screenTouched: true,
        weakManual: ['chest_upper'],
        exerciseSelectedId: 'bench_bar',
      }),
    );
    const snap = buildBbSnapshot();
    expect(snap.technique).not.toBeNull();
    expect(snap.technique?.cue.length).toBeGreaterThan(0);
    expect(snap.technique?.error.length).toBeGreaterThan(0);
    expect(snap.exercises.some((e) => e.exerciseId === 'bench_bar')).toBe(true);
    expect(snap.gaps.some((g) => g.id === 'exercise')).toBe(false);
  });

  it('история балла/скрининга/замеров и L/R → серии и честные дельты', () => {
    localStorage.setItem(
      'he_bb_diag_history',
      JSON.stringify([
        { date: '2026-12-01', score: 60, level: 'warn', floors: [], weakZones: ['chest_upper'] },
        { date: '2026-12-20', score: 72, level: 'warn', floors: ['асимметрия ≥12% → ≤49'], weakZones: ['chest_upper'] },
      ]),
    );
    localStorage.setItem(
      'he_bb_screen_history',
      JSON.stringify([
        { date: '2026-12-01', fails: ['heels', 'depth', 'bench-fix'], v: 3 },
        { date: '2026-12-20', fails: ['heels'], v: 3 },
      ]),
    );
    localStorage.setItem(
      'he_bb_measure_history',
      JSON.stringify([
        { date: '2026-12-01', meas: { chest: 98, waist: 88, bicepL: 38 } },
        { date: '2026-12-20', meas: { chest: 101, waist: 84, bicepL: 39 } },
      ]),
    );
    localStorage.setItem(
      'he_bb_lr_history',
      JSON.stringify([
        { date: '2026-12-01', group: 'biceps', weakSide: 'left', asymPct: 8, verdict: 'topup' },
        { date: '2026-12-20', group: 'biceps', weakSide: 'left', asymPct: 9, verdict: 'topup' },
        { date: '2026-12-27', group: 'biceps', weakSide: 'left', asymPct: 9, verdict: 'topup' },
      ]),
    );
    const snap = buildBbSnapshot();
    expect(snap.dynamics.note).toBeUndefined();
    expect(snap.dynamics.series.map((s) => s.id)).toEqual(expect.arrayContaining(['score', 'ohs', 'measure:chest']));
    const scoreSeries = snap.dynamics.series.find((s) => s.id === 'score');
    expect(scoreSeries?.points).toHaveLength(2);
    const deltas = snap.dynamics.deltas;
    expect(deltas.some((d) => d.id === 'score' && d.text.includes('72/100'))).toBe(true);
    expect(deltas.some((d) => d.id === 'screening')).toBe(true);
    expect(deltas.some((d) => d.id === 'measure:chest' && d.tone === 'ok')).toBe(true);
    expect(deltas.some((d) => d.id === 'measure:waist' && d.tone === 'ok')).toBe(true);
    expect(deltas.some((d) => d.id === 'lr:biceps' && d.tone === 'warn')).toBe(true);
  });

  it('стоп-флаги → красные флаги; снимок не изменяет localStorage', () => {
    localStorage.setItem(
      HUB_KEY,
      JSON.stringify({
        screenTouched: true,
        acutePain: true,
        swelling: true,
        weakManual: ['chest_upper'],
        circ: { chest: '100', waist: '85', heightCm: '178', weightKg: '81' },
      }),
    );
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { training: { level: 'advanced' } } }));
    localStorage.setItem(
      'he_bb_diag_history',
      JSON.stringify([{ date: '2026-12-01', score: 61, level: 'warn', floors: [], weakZones: [] }]),
    );
    const before = dumpStorage();
    const snap = buildBbSnapshot();
    const after = dumpStorage();
    expect(after).toEqual(before);
    expect(snap.redFlags).toEqual([
      'красный флаг: острая боль — остановиться и к врачу',
      'красный флаг: отёк — остановиться и к врачу',
    ]);
  });
});
