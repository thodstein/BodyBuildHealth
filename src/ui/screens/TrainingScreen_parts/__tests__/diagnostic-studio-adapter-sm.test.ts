import { beforeEach, describe, expect, it } from 'vitest';
import { buildSmSnapshot } from '../diagnostic-studio-adapter-sm';
import { DIAG_CORE_EVIDENCE_IDS } from '../diagnostic-studio-evidence';

const SM_KEY = 'he_strongman_diagnostics_hub_v1';

const dumpStorage = (): Record<string, string> => {
  const out: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key != null) out[key] = localStorage.getItem(key) ?? '';
  }
  return out;
};

const VALID_CONFIDENCE = ['low', 'medium', 'high'];

beforeEach(() => {
  localStorage.clear();
});

describe('diagnostic-studio-adapter-sm: снимок Стронга', () => {
  it('пустое хранилище → валидный пустой снимок с честными пробелами и заметкой', () => {
    const snap = buildSmSnapshot(new Date('2026-12-29T10:00:00.000Z'));

    expect(snap.direction).toBe('strongman');
    expect(snap.builtAt).toBe('2026-12-29T10:00:00.000Z');
    expect(snap.facts).toEqual([]);
    expect(snap.gaps.map((g) => g.id)).toEqual(['weak', 'ohs', 'vbt', 'grip', 'plan']);
    expect(snap.hypotheses).toEqual([]);
    expect(snap.corrections).toEqual([]);
    expect(snap.exercises).toEqual([]);
    expect(snap.technique).toBeNull();
    expect(snap.redFlags).toEqual([]);
    expect(snap.evidenceIds).toEqual([...DIAG_CORE_EVIDENCE_IDS]);
    expect(snap.dynamics.series).toEqual([]);
    expect(snap.dynamics.deltas).toEqual([]);
    expect(snap.dynamics.retests.map((r) => r.id)).toEqual(['ohs', 'progress', 'grip']);
    expect(snap.dynamics.note).toContain('Истории пока нет');
    expect(snap.note).toContain('Данных пока мало');
    expect(dumpStorage()).toEqual({});
  });

  it('дефолтное состояние хаба (OHS все true) не даёт ложный «OHS 6/6»', () => {
    localStorage.setItem(
      SM_KEY,
      JSON.stringify({
        pressWeak: [],
        carryWeak: [],
        loadWeak: [],
        gripWeak: [],
        ohsHeelsFlat: true,
        ohsKneeValgus: false,
        ohsHipBelowParallel: true,
        ohsTrunkUpright: true,
        ohsArmsOverMidfoot: true,
        ohsLumbarNeutral: true,
        kneeToWallCm: '',
        ankleDeg: '',
        heelRetest: '',
      }),
    );

    const snap = buildSmSnapshot();
    expect(snap.facts.find((f) => f.id === 'ohs')).toBeUndefined();
    expect(snap.gaps.find((g) => g.id === 'ohs')).toBeTruthy();
    expect(snap.gaps.find((g) => g.id === 'weak')).toBeTruthy();
    expect(snap.note).toContain('Данных пока мало');
  });

  it('битый JSON в состоянии, истории и плане → валидный снимок, без исключений', () => {
    localStorage.setItem(SM_KEY, '{не json');
    localStorage.setItem('he_sm_progress_hist_v1', '[broken');
    localStorage.setItem('he_sm_ohs_hist_v1', '{"score": 5}');
    localStorage.setItem('he_sm_grip_hist_v1', 'oops');
    localStorage.setItem('he_strength_sport_plan_v1', '[]');
    const before = dumpStorage();

    const snap = buildSmSnapshot();

    expect(snap.direction).toBe('strongman');
    expect(Array.isArray(snap.facts)).toBe(true);
    expect(snap.gaps.map((g) => g.id)).toEqual(['weak', 'ohs', 'vbt', 'grip', 'plan']);
    expect(snap.hypotheses).toEqual([]);
    expect(snap.corrections).toEqual([]);
    expect(snap.exercises).toEqual([]);
    expect(snap.dynamics.series).toEqual([]);
    expect(snap.dynamics.deltas).toEqual([]);
    expect(snap.evidenceIds).toEqual([...DIAG_CORE_EVIDENCE_IDS]);
    // Чтение не меняет хранилище даже при битых данных.
    expect(dumpStorage()).toEqual(before);
  });

  it('реалистичное состояние: факты, гипотезы с валидной уверенностью, коррекции, техника, динамика', () => {
    localStorage.setItem(
      SM_KEY,
      JSON.stringify({
        pressWeak: ['press_start'],
        carryWeak: ['squat_bottom'],
        loadWeak: [],
        gripWeak: ['grip'],
        yokeKg: '300',
        farmersKg: '130',
        stoneKg: '140',
        logKg: '110',
        axleKg: '120',
        gripHoldSec: '25',
        pinchHoldSec: '22',
        axleHoldSec: '35',
        corePlankSec: '90',
        swayCm: '4.2',
        vbtYokeBest: '1.5',
        vbtYokeLast: '1.2',
        vbtLogBest: '0.8',
        vbtLogLast: '0.7',
        leftMax: '100',
        rightMax: '112',
        ohsHeelsFlat: false,
        ohsKneeValgus: false,
        ohsHipBelowParallel: true,
        ohsTrunkUpright: true,
        ohsArmsOverMidfoot: true,
        ohsLumbarNeutral: true,
        kneeToWallCm: '10',
        heelRetest: 'better',
        armsBent: true,
        mixGrip: 'overhand',
        corrLevel: '',
        corrEquipment: [],
        corrFatigue: false,
      }),
    );
    localStorage.setItem(
      'he_sm_progress_hist_v1',
      JSON.stringify([
        { date: '2026-12-01', bodyweightKg: 105, logKg: 100, stoneLadderKg: 130, yoke20mS: 14, farmers40mS: 30 },
        { date: '2026-12-20', bodyweightKg: 105, logKg: 112.5, stoneLadderKg: 140, yoke20mS: 12.5, farmers40mS: 27 },
      ]),
    );
    localStorage.setItem(
      'he_sm_ohs_hist_v1',
      JSON.stringify([
        { date: '2026-12-01', score: 4, failed: 2, level: 'warn' },
        { date: '2026-12-20', score: 5, failed: 1, level: 'warn' },
      ]),
    );
    localStorage.setItem(
      'he_sm_grip_hist_v1',
      JSON.stringify([
        { date: '2026-12-01', left: 100, right: 120, diffPct: 16.7, metric: 'kg' },
        { date: '2026-12-20', left: 100, right: 112, diffPct: 10.7, metric: 'kg' },
      ]),
    );
    const before = dumpStorage();

    const snap = buildSmSnapshot();

    // Факты: слабые фазы, замеры, OHS, VBT, асимметрия, sway.
    const factIds = snap.facts.map((f) => f.id);
    expect(factIds).toEqual(expect.arrayContaining(['weak:log_dip', 'weak:yoke_pickup', 'weak:farmers_grip', 'ohs']));
    expect(snap.facts.find((f) => f.id === 'ohs')?.value).toBe('5/6 · провалов 1');
    expect(snap.facts.find((f) => f.id === 'measure:yokeKg')?.value).toBe('300 кг');
    expect(snap.facts.find((f) => f.id === 'measure:gripHoldSec')?.value).toBe('25 с');
    expect(snap.facts.find((f) => f.id === 'vbt-loss:yoke')?.numeric).toBe(20);
    expect(snap.facts.find((f) => f.id === 'vbt-loss:log')?.numeric).toBe(12.5);
    expect(snap.facts.find((f) => f.id === 'grip-asym')?.value).toBe('10.7%');
    expect(snap.facts.find((f) => f.id === 'sway')?.value).toBe('4.2 см');

    // Пробелы: слабые фазы/OHS/VBT/хват уже есть, плана нет.
    const gapIds = snap.gaps.map((g) => g.id);
    expect(gapIds).not.toContain('weak');
    expect(gapIds).not.toContain('ohs');
    expect(gapIds).not.toContain('vbt');
    expect(gapIds).not.toContain('grip');
    expect(gapIds).toContain('plan');

    // Гипотезы: по одной на фазу, уверенность из трёх уровней, causeRef sm:*.
    expect(snap.hypotheses).toHaveLength(3);
    for (const h of snap.hypotheses) {
      expect(VALID_CONFIDENCE).toContain(h.confidence);
      expect(h.causeRef).toMatch(/^sm:/);
      expect(h.supporting.length).toBeGreaterThan(0);
      expect(h.label).toContain(' — ');
    }
    expect(snap.hypotheses.find((h) => h.id === 'cause:farmers_grip')?.confidence).toBe('high');
    expect(snap.hypotheses.find((h) => h.id === 'cause:farmers_grip')?.causeRef).toBe('sm:grip');

    // Коррекции: топ-3, приоритет = порядок, доза и id упражнения.
    expect(snap.corrections).toHaveLength(3);
    expect(snap.corrections.map((c) => c.priority)).toEqual([1, 2, 3]);
    for (const c of snap.corrections) {
      expect(c.title).toContain(' · ');
      expect(c.dose).toMatch(/\d+×\S+ @ \d+% · RIR \d+ · темп .+ · отдых \d+ с/);
      expect(c.cue).toBeTruthy();
      expect(c.targetTab).toBe('correction');
      expect(c.exerciseId).toBeTruthy();
      expect(c.sourceRef).toContain('strength-sport-sm-corrective.engine.ts');
    }

    // Упражнения: 2 на каждую из 3 фаз.
    expect(snap.exercises).toHaveLength(6);
    for (const ex of snap.exercises) {
      expect(ex.title).toBeTruthy();
      expect(ex.target).toBeTruthy();
      expect(ex.dosage).toMatch(/@ \d+%/);
      expect(ex.exerciseId).toBeTruthy();
      expect(ex.sourceRef).toBeTruthy();
    }

    // Техника: sway 4.2 см > 3 → предупреждение движка.
    expect(snap.technique).not.toBeNull();
    expect(snap.technique?.error).toContain('Sway 4.2');
    expect(snap.technique?.cue).toBeTruthy();
    expect(snap.technique?.sourceRef).toContain('strength-sport-video.engine.ts');

    // Красные флаги: согнутые руки на камне (heazlewoodCheck) — сигнал безопасности.
    expect(snap.redFlags.some((f) => f.includes('Руки согнуты'))).toBe(true);

    // Динамика: три истории и честные дельты.
    expect(snap.dynamics.series.map((s) => s.id)).toEqual(['ohs', 'progress', 'grip']);
    expect(snap.dynamics.series.find((s) => s.id === 'ohs')?.points).toHaveLength(2);
    expect(snap.dynamics.series.find((s) => s.id === 'progress')?.points).toHaveLength(2);
    expect(snap.dynamics.series.find((s) => s.id === 'grip')?.points).toHaveLength(2);
    expect(snap.dynamics.deltas.map((d) => d.id)).toEqual(expect.arrayContaining(['ohs', 'progress', 'grip']));
    expect(snap.dynamics.deltas.find((d) => d.id === 'ohs')?.text).toContain('+1/6');
    expect(snap.dynamics.deltas.find((d) => d.id === 'grip')?.tone).toBe('ok');
    expect(snap.dynamics.note).toBeUndefined();

    // Ретесты: вкладки, где реально живут кнопки снапшотов в хабе.
    const retests = Object.fromEntries(snap.dynamics.retests.map((r) => [r.id, r.tab]));
    expect(retests).toEqual({ ohs: 'mobility', progress: 'video', grip: 'mobility' });

    expect(snap.note).toBeUndefined();
    expect(snap.evidenceIds).toEqual([...DIAG_CORE_EVIDENCE_IDS]);

    // Хранилище не изменилось после сборки снимка.
    expect(dumpStorage()).toEqual(before);
  });

  it('pose CSV с отклонением углов даёт технику раньше sway/OHS', () => {
    localStorage.setItem(
      SM_KEY,
      JSON.stringify({
        poseCsv: 't,hip,knee,ankle,shoulder\n0,20,10,90,170\n0.03,50,40,90,172',
        poseLift: 'yoke_walk',
        poseSex: '',
        swayCm: '4.5',
      }),
    );

    const snap = buildSmSnapshot();
    expect(snap.technique).not.toBeNull();
    expect(snap.technique?.sourceRef).toContain('strength-sport-sm-pose-check.engine.ts');
    expect(snap.technique?.error).toContain('Углы');
  });

  it('дип лога вне нормы и OHS-провалы дают технику, когда CSV/sway отсутствуют', () => {
    localStorage.setItem(
      SM_KEY,
      JSON.stringify({
        logDipCm: '15',
        logDipMs: '300',
        ohsHeelsFlat: false,
      }),
    );

    const dipSnap = buildSmSnapshot();
    expect(dipSnap.technique?.error).toContain('Дип 15см');
    expect(dipSnap.technique?.sourceRef).toBe('strength-sport-sm-biomechanics.engine.ts');

    localStorage.setItem(SM_KEY, JSON.stringify({ ohsHeelsFlat: false }));
    const ohsSnap = buildSmSnapshot();
    expect(ohsSnap.technique?.error).toContain('OHS');
    expect(ohsSnap.technique?.sourceRef).toBe('strength-sport-ohs.engine.ts');
  });
});
