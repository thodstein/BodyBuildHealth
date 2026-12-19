/**
 * ss-wave16-build-warnings-closed-loop.test.ts — волна 16, аудит P2-2/P2-3:
 *  - builder сохраняет снимок buildWarnings; finalize обновляет его без дублей;
 *  - refreshStrengthSportDerived перезаписывает validation живой проверкой, но НЕ buildWarnings;
 *  - гейт прогрессии мезоцикла считает buildWarnings (fallback на validation.warnings для старых планов);
 *  - closed-loop: русские label/blockerLabels вместо сырых id; safety stop/caution из отметки боли.
 */
import { describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { refreshStrengthSportDerived } from '../strength-sport-derived.engine';
import { applyMesocycleProgression } from '../strength-sport-mesocycle';
import { migrateStrengthSportStorage } from '../strength-sport-storage';
import { buildClosedLoopAdvice } from '../strength-sport-closed-loop.engine';
import type { SSessionSetLog } from '../strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

const FULL_WM = {
  snatch: 80,
  cleanJerk: 100,
  clean: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
  logPress: 90,
  yokeWalk: 220,
  farmersWalk: 140,
  atlasStone: 110,
};

function makeBuilt(over: Record<string, any> = {}): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 2,
    workMax: { ...FULL_WM },
    equipment: ['barbell', 'other'],
    sex: 'male',
    age: 30,
    startDate: '2027-01-04',
    bodyweight: 85,
    ...over,
  } as any);
}

function gatePlan(over: Record<string, any> = {}): StrengthSportPlan {
  return {
    id: 'p-gate',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'test',
    weeksData: [],
    workMax: { snatch: 100, backSquat: 150 },
    rationale: [],
    ...over,
  } as any;
}

function loopPlan(): StrengthSportPlan {
  return {
    id: 'p-loop16',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'pattern-3',
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                group: 'olympic',
                pattern: 'snatch',
                role: 'primary',
                character: 'тяж',
                sets: 6,
                reps: '1',
                rir: 1,
                weight: 80,
                workSets: Array.from({ length: 6 }, () => ({ weight: 80, reps: 1, rir: 1, pct: 80 })),
              },
              {
                id: 'cleanJerk',
                name: 'Толчок',
                group: 'legs',
                pattern: 'hinge',
                role: 'primary',
                character: 'тяж',
                sets: 4,
                reps: '1',
                rir: 1,
                weight: 95,
                workSets: Array.from({ length: 4 }, () => ({ weight: 95, reps: 1, rir: 1, pct: 95 })),
              },
              {
                id: 'backSquat',
                name: 'Присед',
                group: 'legs',
                pattern: 'squat',
                role: 'accessory',
                character: 'тяж',
                sets: 1,
                reps: '5',
                rir: 2,
                weight: 120,
                workSets: [{ weight: 120, reps: 5, rir: 2, pct: 70 }],
              },
            ],
          },
        ],
      },
    ],
    workMax: { snatch: 100, cleanJerk: 120, backSquat: 150 },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      daysPerWeek: 1,
      workMax: { snatch: 100, cleanJerk: 120, backSquat: 150 },
    },
  } as any;
}

function loopLog(over: Record<string, any> = {}): SSessionSetLog {
  return {
    id: 'loop16-log',
    planId: 'p-loop16',
    date: '2026-12-01',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 1,
    actualWeightKg: 50,
    actualReps: 1,
    missedReps: 0,
    made: true,
    ts: NOW - 2 * DAY,
    ...over,
  } as any;
}

describe('wave16 P2-2: buildWarnings — снимок сборки/финализации', () => {
  it('builder сохраняет копию-снимок warnings в plan.buildWarnings (не та же ссылка)', () => {
    const plan = makeBuilt({ workMax: {} });
    expect(plan.validation?.warnings.length).toBeGreaterThan(0);
    expect(plan.buildWarnings).toEqual(plan.validation!.warnings);
    expect(plan.buildWarnings).not.toBe(plan.validation!.warnings);
    const snapshot = [...plan.buildWarnings!];
    plan.validation!.warnings.push('мутация validation');
    expect(plan.buildWarnings).toEqual(snapshot);
  });

  it('план без warnings: buildWarnings undefined; validation.warnings пуст', () => {
    const plan = makeBuilt();
    if (plan.validation!.warnings.length === 0) {
      expect(plan.buildWarnings).toBeUndefined();
    } else {
      expect(plan.buildWarnings).toEqual(plan.validation!.warnings);
    }
  });

  it('finalize обновляет buildWarnings: сохраняет снимок сборки + добавляет свои warnings без дублей', () => {
    const built = makeBuilt();
    const before = [...(built.buildWarnings || [])];
    const ex = built.weeksData[0].sessions[0].exercises[0];
    const baseSet = ex.workSets[0] || { weight: 50, reps: 3, rir: 2, pct: 70 };
    // > perExerciseCap (5 для intermediate) — финализатор срежет и добавит warning.
    ex.workSets = Array.from({ length: 8 }, () => ({ ...baseSet }));
    ex.sets = 8;

    const fin = finalizeStrengthSportPlan(built);
    expect(fin.buildWarnings).toBeDefined();
    const bw = fin.buildWarnings!;
    expect(bw).toEqual(fin.validation!.warnings);
    expect(new Set(bw).size).toBe(bw.length);
    expect(bw.length).toBeGreaterThan(before.length);
    expect(bw.some((w) => w.includes('cap'))).toBe(true);
    for (const w of before) expect(bw).toContain(w);
  });

  it('refreshStrengthSportDerived перезаписывает validation живой проверкой, но buildWarnings не трогает', () => {
    const plan = finalizeStrengthSportPlan(makeBuilt());
    const bw = ['w1', 'w2', 'w3', 'w4', 'w5'];
    plan.buildWarnings = [...bw];

    refreshStrengthSportDerived(plan);
    expect((plan.validation as any).live).toBe(true);
    expect(plan.buildWarnings).toEqual(bw);

    // Гейт мезоцикла видит 5 build-warnings даже после живой валидации (live warnings — свои).
    const next = applyMesocycleProgression(plan, {
      workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
    });
    expect(String(next.mesocycleNote)).toContain('Без прогрессии');
    expect(next.workMax.snatch).toBe(80);
  });

  it('гейт: 5 live-структурных validation.warnings не блокируют, если buildWarnings ≤4', () => {
    const prev = gatePlan({
      buildWarnings: ['w1', 'w2', 'w3', 'w4'],
      validation: { ok: true, warnings: ['s1', 's2', 's3', 's4', 's5'], errors: [] },
    });
    const next = applyMesocycleProgression(prev, { workMax: { snatch: 100, backSquat: 150 } });
    expect(String(next.mesocycleNote)).toContain('Прогрессия');
    expect(next.workMax.snatch).toBeGreaterThan(100);
    expect(next.workMax.backSquat).toBeGreaterThan(150);
  });

  it('гейт: старый план без buildWarnings — fallback на validation.warnings (5 → блок как раньше)', () => {
    const prev = gatePlan({
      validation: { ok: true, warnings: ['s1', 's2', 's3', 's4', 's5'], errors: [] },
    });
    const next = applyMesocycleProgression(prev, { workMax: { snatch: 100, backSquat: 150 } });
    expect(String(next.mesocycleNote)).toContain('Без прогрессии');
    expect(next.workMax.snatch).toBe(100);
    expect(next.workMax.backSquat).toBe(150);
  });

  it('гейт: buildWarnings >4 блокирует, даже если validation.warnings пуст', () => {
    const prev = gatePlan({
      buildWarnings: ['w1', 'w2', 'w3', 'w4', 'w5'],
      validation: { ok: true, warnings: [], errors: [] },
    });
    const next = applyMesocycleProgression(prev, { workMax: { snatch: 100, backSquat: 150 } });
    expect(String(next.mesocycleNote)).toContain('Без прогрессии');
    expect(next.workMax.snatch).toBe(100);
  });

  it('волна 21 (B-8): buildWarningsStale=true → гейт игнорирует устаревший снимок и считает validation.warnings', () => {
    // Свежий/непомеченный снимок >4 по-прежнему блокирует.
    for (const stale of [undefined, false]) {
      const fresh = gatePlan({
        buildWarnings: ['w1', 'w2', 'w3', 'w4', 'w5'],
        buildWarningsStale: stale,
        validation: { ok: true, warnings: ['s1', 's2'], errors: [] },
      });
      const blocked = applyMesocycleProgression(fresh, { workMax: { snatch: 100, backSquat: 150 } });
      expect(String(blocked.mesocycleNote)).toContain('Без прогрессии');
    }
    // stale + ≤4 живых warnings → fallback на validation.warnings → прогрессия разрешена.
    const staleOk = gatePlan({
      buildWarnings: ['w1', 'w2', 'w3', 'w4', 'w5'],
      buildWarningsStale: true,
      validation: { ok: true, warnings: ['s1', 's2'], errors: [] },
    });
    const nextOk = applyMesocycleProgression(staleOk, { workMax: { snatch: 100, backSquat: 150 } });
    expect(String(nextOk.mesocycleNote)).toContain('Прогрессия');
    expect(nextOk.workMax.snatch).toBeGreaterThan(100);
    // stale + >4 живых warnings → блок.
    const staleBusy = gatePlan({
      buildWarnings: ['w1', 'w2', 'w3', 'w4', 'w5'],
      buildWarningsStale: true,
      validation: { ok: true, warnings: ['s1', 's2', 's3', 's4', 's5'], errors: [] },
    });
    const nextBusy = applyMesocycleProgression(staleBusy, { workMax: { snatch: 100, backSquat: 150 } });
    expect(String(nextBusy.mesocycleNote)).toContain('Без прогрессии');
    expect(nextBusy.workMax.snatch).toBe(100);
  });

  it('волна 21 (B-8): builder не ставит stale, finalize сбрасывает stale в undefined', () => {
    const built = makeBuilt();
    expect(built.buildWarningsStale).toBeUndefined();
    built.buildWarningsStale = true;
    const fin = finalizeStrengthSportPlan(built);
    expect(fin.buildWarningsStale).toBeUndefined();
    expect(fin.buildWarnings).toBeDefined();
  });

  it('гейт: buildWarnings-строка/число/объект не считаются длиной и падают в fallback на validation.warnings', () => {
    for (const bad of ['строка предупреждений', 123, { w: 1 }]) {
      const prev = gatePlan({
        buildWarnings: bad,
        validation: { ok: true, warnings: [], errors: [] },
      });
      const next = applyMesocycleProgression(prev, { workMax: { snatch: 100, backSquat: 150 } });
      expect(String(next.mesocycleNote)).toContain('Прогрессия');
      expect(next.workMax.snatch).toBeGreaterThan(100);
    }
    // Fallback работает: битый buildWarnings → смотрим массив validation.warnings (5 → блок).
    const prev = gatePlan({
      buildWarnings: 'строка предупреждений',
      validation: { ok: true, warnings: ['s1', 's2', 's3', 's4', 's5'], errors: [] },
    });
    const next = applyMesocycleProgression(prev, { workMax: { snatch: 100, backSquat: 150 } });
    expect(String(next.mesocycleNote)).toContain('Без прогрессии');
    expect(next.workMax.snatch).toBe(100);
  });

  it('migratePlan санитайзит не-массив buildWarnings (строка/число → undefined)', () => {
    localStorage.clear();
    try {
      for (const bad of ['строка', 123]) {
        localStorage.removeItem('he_strength_sport_migrated_v3');
        localStorage.setItem(
          'he_strength_sport_plan_v1',
          JSON.stringify({ ...gatePlan({ id: 'p-mig-bw' }), buildWarnings: bad }),
        );
        expect(migrateStrengthSportStorage()).toBe(true);
        const loaded = JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || '{}');
        expect(loaded.buildWarnings).toBeUndefined();
      }
    } finally {
      localStorage.clear();
    }
  });
});

describe('wave16 P2-3: closed-loop — подписи блокеров и safety', () => {
  it('backoff/top_band/volume_drop: русские label, blockers — id, blockerLabels — подписи', () => {
    const plan = loopPlan();
    const logs: SSessionSetLog[] = [
      ...Array.from({ length: 6 }, (_, i) =>
        loopLog({
          id: `sn-${i}`,
          setIndex: i,
          exerciseId: 'snatch',
          exerciseName: 'Рывок',
          made: false,
          missedReps: 1,
          actualWeightKg: 50,
          actualReps: 1,
          ts: NOW - 2 * DAY,
        }),
      ),
      ...[true, false, false, false].map((made, i) =>
        loopLog({
          id: `cj-${i}`,
          setIndex: i,
          exerciseId: 'cleanJerk',
          exerciseName: 'Толчок',
          made,
          missedReps: made ? 0 : 1,
          actualWeightKg: 50,
          actualReps: 1,
          targetWeightKg: 95,
          ts: NOW - 2 * DAY,
        }),
      ),
      loopLog({
        id: 'sq-prev',
        exerciseId: 'backSquat',
        exerciseName: 'Присед',
        setIndex: 0,
        made: true,
        targetWeightKg: 200,
        targetReps: 5,
        actualWeightKg: 200,
        actualReps: 5,
        ts: NOW - 10 * DAY,
      }),
    ];

    const report = buildClosedLoopAdvice(plan, logs, { nowMs: NOW });
    expect(report.items.map((i) => i.id)).toEqual(['backoff_snatch', 'top_band', 'volume_drop']);
    expect(report.items[0].label).toBe('низкий make: Рывок');
    expect(report.items[1].label).toBe('зона ≥90%: низкий make');
    expect(report.items[2].label).toBe('объём 7д упал');
    expect(report.blockers).toEqual(['backoff_snatch', 'top_band']);
    expect(report.blockerLabels).toEqual(['низкий make: Рывок', 'зона ≥90%: низкий make']);
    expect(report.canScaleUp).toBe(false);
  });

  it('чек-ин: label «чек-ин: низкая готовность», blockerLabels без сырого id', () => {
    const report = buildClosedLoopAdvice(loopPlan(), [], { checkinScore: 2 });
    expect(report.items.map((i) => i.id)).toEqual(['checkin_deload']);
    expect(report.items[0].label).toBe('чек-ин: низкая готовность');
    expect(report.blockers).toEqual(['checkin_deload']);
    expect(report.blockerLabels).toEqual(['чек-ин: низкая готовность']);
    expect(report.canScaleUp).toBe(false);
  });

  it('safety stop: kind stop, блокирует повышение, текст и подпись «безопасность: стоп»', () => {
    const plan = loopPlan();
    const opts = { safety: { level: 'stop' as const, reason: 'красная боль 7/10' } };
    const before = JSON.stringify({ plan, opts });
    const report = buildClosedLoopAdvice(plan, [], opts);
    expect(JSON.stringify({ plan, opts })).toBe(before);

    expect(report.items).toHaveLength(1);
    expect(report.items[0]).toMatchObject({
      id: 'safety_stop',
      kind: 'stop',
      label: 'безопасность: стоп',
      text: 'Стоп по безопасности/боли: красная боль 7/10',
    });
    expect(report.blockers).toEqual(['safety_stop']);
    expect(report.blockerLabels).toEqual(['безопасность: стоп']);
    expect(report.canScaleUp).toBe(false);
  });

  it('safety caution: kind warn, консервативно блокирует повышение; ok/null — без изменений', () => {
    const plan = loopPlan();
    const caution = buildClosedLoopAdvice(plan, [], {
      safety: { level: 'caution', reason: 'жёлтая боль' },
    });
    expect(caution.items).toHaveLength(1);
    expect(caution.items[0]).toMatchObject({
      id: 'safety_caution',
      kind: 'warn',
      label: 'безопасность: осторожно',
      text: 'Осторожно по безопасности/боли: жёлтая боль',
    });
    expect(caution.blockers).toEqual(['safety_caution']);
    expect(caution.blockerLabels).toEqual(['безопасность: осторожно']);
    expect(caution.canScaleUp).toBe(false);

    for (const safety of [{ level: 'ok' as const, reason: 'норма' }, null]) {
      const ok = buildClosedLoopAdvice(plan, [], { safety });
      expect(ok.items).toEqual([]);
      expect(ok.blockers).toEqual([]);
      expect(ok.blockerLabels).toEqual([]);
      expect(ok.canScaleUp).toBe(true);
    }
  });

  it('несколько блокеров + safety: blockers/blockerLabels параллельны и в порядке items', () => {
    const plan = loopPlan();
    const report = buildClosedLoopAdvice(plan, [], {
      checkinScore: 1,
      safety: { level: 'stop', reason: 'острая боль' },
    });
    expect(report.blockers).toEqual(['checkin_deload', 'safety_stop']);
    expect(report.blockerLabels).toEqual(['чек-ин: низкая готовность', 'безопасность: стоп']);
    expect(report.canScaleUp).toBe(false);
  });
});
