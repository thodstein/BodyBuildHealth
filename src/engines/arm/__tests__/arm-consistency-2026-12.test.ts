/**
 * arm-consistency-2026-12.test.ts — регрессии паритета BB-auto аудита (2026-12):
 *  1) arm-metrics: tendonLoad sport+cond vs conditioning-only гард (armTendonBudgetFor);
 *  2) arm-report: пиковый перебор MRV по рабочей неделе (не среднее за план) и порог table <30%;
 *  3) arm-builder: внешняя изометрия (блок/снаряд) несёт кг как tool, band/bodyweight — 0;
 *  4) buildArmBlock: PRO-PLAN/PRO-5/калибровка поля доезжают из config/opts в план.
 */
import { describe, expect, it } from 'vitest';
import { armMetricsSummary, calcArmMetrics } from '../arm-metrics.engine';
import { buildArmReport } from '../arm-report.engine';
import { buildArmPlan } from '../arm-builder.engine';
import { buildArmBlock } from '../arm-annual';
import { armTendonBudgetFor } from '../arm-tendon-budget.engine';

function ex(muscle: string, sets: number, extra: Record<string, unknown> = {}) {
  return { muscle, name: `Ex ${muscle}`, sets, rir: 2, isTable: false, workSets: [], ...extra };
}

function synthPlan(weeks: any[]): any {
  return {
    discipline: 'armwrestling',
    technique: 'balanced',
    goal: 'strength',
    level: 'intermediate',
    pattern: { id: 'test', name: 'Test' },
    weeks,
    mrvByMuscle: {},
  };
}

function week(weekNo: number, exercises: any[], opts: Record<string, unknown> = {}) {
  return {
    week: weekNo,
    phase: 'accumulation',
    sessions: [{ day: 1, sessionTag: 'test', character: 'тяж', tableTime: false, exercises, ...opts }],
  };
}

describe('arm-metrics: tendon breakdown согласован с armTendonBudgetFor', () => {
  it('conditioning и sport считаются раздельно; tendonLoad — пиковая сумма sport+кондиц.', () => {
    const plan = synthPlan([
      week(1, [
        ex('wrist_flexors', 8), // sport 8
        ex('pronators', 3, { isStatic: true }), // conditioning 3
      ]),
      week(2, [
        ex('wrist_flexors', 6), // sport 6
        ex('pronators', 4, { isStatic: true }), // conditioning 4
        ex('supinators', 2, { holdSeconds: 15, movementPattern: 'isometric_hold' }), // conditioning 2
      ]),
    ]);

    const m = calcArmMetrics(plan);
    expect(m.tendonConditioningLoad).toBe(6); // пиковая неделя: 4+2
    expect(m.tendonSportLoad).toBe(8); // пиковая неделя: 8
    expect(m.tendonLoad).toBe(12); // пиковая сумма sport+cond (Н2: 6+6)

    const wk2Ex = plan.weeks[1].sessions.flatMap((s: any) => s.exercises);
    const budget = armTendonBudgetFor(wk2Ex as any, plan.level);
    expect(m.tendonConditioningLoad).toBe(budget.conditioningSets);
    expect(m.tendonSportLoad).toBeGreaterThanOrEqual(budget.sportSets);

    const summary = armMetricsSummary(m).join('\n');
    expect(summary).toContain('кондиционирование');
    expect(summary).toContain('спорт');
    expect(summary).toContain('пиковая неделя');
  });
});

describe('arm-report: пиковый перебор MRV по рабочей неделе', () => {
  it('пик одной рабочей недели ловится, даже если среднее по плану ниже MRV×1.15', () => {
    const plan = synthPlan([
      week(1, [ex('wrist_flexors', 2)]),
      week(2, [ex('wrist_flexors', 2)]),
      week(3, [ex('wrist_flexors', 12)]),
      week(4, [ex('wrist_flexors', 2)]),
    ]);
    plan.mrvByMuscle = { wrist_flexors: 10 }; // порог 11.5; среднее 4.5 — старое поведение молчало
    const rep = buildArmReport(plan);
    const overflow = rep.warnings.find((w) => w.includes('косвенные') && w.includes('Сгибатели кисти'));
    expect(overflow).toBeTruthy();
    expect(overflow).toContain('Н3');
    expect(overflow).toContain('эффективно 12/нед');
  });

  it('deload/taper/peaking не считаются пиковой рабочей неделей', () => {
    const plan = synthPlan([
      { ...week(1, [ex('wrist_flexors', 30)]), phase: 'deload', deload: true },
      week(2, [ex('wrist_flexors', 2)]),
      { ...week(3, [ex('wrist_flexors', 30)]), phase: 'peaking', taper: true },
      week(4, [ex('wrist_flexors', 2)]),
    ]);
    plan.mrvByMuscle = { wrist_flexors: 10 };
    const rep = buildArmReport(plan);
    expect(rep.warnings.some((w) => w.includes('косвенные') && w.includes('Сгибатели кисти'))).toBe(false);
  });

  it('порог table sessions выровнен с валидатором: 33% — ок, 25% — предупреждение <30%', () => {
    const sessions = (count: number, tableCount: number) =>
      Array.from({ length: count }, (_, i) => ({
        day: i + 1,
        sessionTag: `t${i + 1}`,
        character: 'тяж',
        tableTime: i < tableCount,
        exercises: [ex('wrist_flexors', 2)],
      }));
    const w33 = synthPlan([{ week: 1, phase: 'accumulation', deload: false, taper: false, sessions: sessions(3, 1) }]);
    const rep33 = buildArmReport(w33);
    expect(rep33.warnings.some((w) => w.includes('мало стола'))).toBe(false);

    const w25 = synthPlan([{ week: 1, phase: 'accumulation', deload: false, taper: false, sessions: sessions(4, 1) }]);
    const rep25 = buildArmReport(w25);
    const tableWarn = rep25.warnings.find((w) => w.includes('мало стола'));
    expect(tableWarn).toBeTruthy();
    expect(tableWarn).toContain('<30%');
  });
});

describe('arm-builder: вес внешней изометрии согласован с tool/MEV-floor', () => {
  const BASE = {
    discipline: 'armwrestling',
    patternId: 'arm_4_upper_lower',
    level: 'intermediate',
    goal: 'strength',
    technique: 'press',
    weeks: 4,
    equipment: ['cable', 'dumbbell', 'barbell', 'grip_tool'],
  } as const;

  const findEx = (plan: any, exerciseId: string) =>
    plan.weeks
      .flatMap((w: any) => w.sessions.flatMap((s: any) => s.exercises))
      .find((e: any) => e.exerciseId === exerciseId);

  it('изометрия на блоке (cable) получает кг, как tool той же мышцы/дня', () => {
    const workMax = { side_pressure: 40, wrist_extensors: 50, grip_support: 80 };
    const iso = buildArmPlan({
      ...BASE,
      workMax,
      favoriteExercises: ['side_hold_iso_pulley', 'kingsmove_hold_iso'],
    } as any);
    const isoEx = findEx(iso, 'side_hold_iso_pulley');
    expect(isoEx).toBeTruthy();
    expect(isoEx.loadMode).toBe('isometric');
    expect(Number(isoEx.workSets[0].weight)).toBeGreaterThan(0);

    const tool = buildArmPlan({
      ...BASE,
      workMax,
      favoriteExercises: ['side_press_db_bench', 'kingsmove_hold_iso'],
    } as any);
    const toolEx = findEx(tool, 'side_press_db_bench');
    expect(toolEx).toBeTruthy();
    expect(toolEx.loadMode).toBe('tool');
    expect(Number(toolEx.workSets[0].weight)).toBeGreaterThan(0);
    // Один максимум/мышца/день — одинаковая килограммовка независимо от iso/tool режима.
    expect(Number(isoEx.workSets[0].weight)).toBeCloseTo(Number(toolEx.workSets[0].weight), 5);
  });

  it('band/bodyweight изометрия остаётся без кг даже при явном workMax', () => {
    const plan = buildArmPlan({
      ...BASE,
      equipment: [...BASE.equipment, 'band', 'bodyweight'],
      workMax: { wrist_extensors: 50, grip_support: 80, side_pressure: 40 },
      favoriteExercises: ['table_pushdown_iso', 'bodyweight_dead_hang'],
    } as any);
    const bandEx = findEx(plan, 'table_pushdown_iso');
    expect(bandEx).toBeTruthy();
    expect(bandEx.loadMode).toBe('band');
    expect(bandEx.isStatic).toBe(true);
    expect(bandEx.repsRange).toEqual([1, 1]);
    expect(bandEx.workSets.every((ws: any) => !(Number(ws.weight) > 0))).toBe(true);
    expect(
      bandEx.workSets.every((ws: any) => ws.reps === 1 && ws.technique === 'isometric' && Number(ws.holdSeconds) > 0),
    ).toBe(true);
    expect(bandEx.sets).toBe(bandEx.workSets.length);

    const bwEx = findEx(plan, 'bodyweight_dead_hang');
    expect(bwEx).toBeTruthy();
    expect(bwEx.loadMode).toBe('bodyweight');
    expect(bwEx.workSets.every((ws: any) => !(Number(ws.weight) > 0))).toBe(true);
  });

  it('каталожная изометрия в плане: статика/reps [1,1]/hold/isometric и conditioning-сеты', () => {
    const isoPlan = buildArmPlan({
      ...BASE,
      workMax: { side_pressure: 40, wrist_extensors: 50, grip_support: 80 },
      favoriteExercises: ['side_hold_iso_pulley'],
    } as any);
    const isoEx = findEx(isoPlan, 'side_hold_iso_pulley');
    expect(isoEx).toBeTruthy();
    expect(isoEx.isStatic).toBe(true);
    expect(isoEx.repsRange).toEqual([1, 1]);
    expect(Number(isoEx.holdSeconds)).toBeGreaterThan(0);
    expect(isoEx.sets).toBe(isoEx.workSets.length);
    for (const ws of isoEx.workSets) {
      expect(ws.reps).toBe(1);
      expect(ws.technique).toBe('isometric');
      expect(Number(ws.holdSeconds)).toBeGreaterThan(0);
    }

    const gripPlan = buildArmPlan({
      discipline: 'armlifting',
      patternId: 'grip_3_support',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      equipment: ['band', 'cable', 'dumbbell', 'barbell', 'grip_tool'],
      workMax: { wrist_extensors: 50, risers: 30, grip_pinch: 40, grip_support: 80, grip_crush: 60, wrist_flexors: 40 },
      favoriteExercises: ['kingsmove_hold_iso', 'rising_hold_iso'],
    } as any);
    const bandIso = findEx(gripPlan, 'kingsmove_hold_iso');
    expect(bandIso).toBeTruthy();
    expect(bandIso.loadMode).toBe('band');
    expect(bandIso.isStatic).toBe(true);
    expect(bandIso.repsRange).toEqual([1, 1]);
    expect(bandIso.sets).toBe(bandIso.workSets.length);
    expect(
      bandIso.workSets.every(
        (ws: any) =>
          ws.reps === 1 && ws.technique === 'isometric' && Number(ws.holdSeconds) > 0 && !(Number(ws.weight) > 0),
      ),
    ).toBe(true);

    const week = gripPlan.weeks.find((w: any) =>
      w.sessions.some((s: any) => s.exercises.some((e: any) => e.exerciseId === 'kingsmove_hold_iso')),
    );
    expect(week).toBeTruthy();
    const exs = week!.sessions.flatMap((s: any) => s.exercises);
    const tendonIsoSets = exs
      .filter((e: any) => ['kingsmove_hold_iso', 'rising_hold_iso'].includes(String(e.exerciseId || '')))
      .reduce((a: number, e: any) => a + Number(e.sets || 0), 0);
    expect(tendonIsoSets).toBeGreaterThan(0);
    const budget = armTendonBudgetFor(exs as any, 'intermediate');
    expect(budget.conditioningSets).toBeGreaterThanOrEqual(tendonIsoSets);
  });
});

describe('buildArmBlock: PRO-PLAN/PRO-5/калибровка доезжают в годовой блок', () => {
  const BASE = {
    discipline: 'armwrestling',
    level: 'intermediate',
    technique: 'balanced',
  } as const;

  const CAL = [{ exercise: 'wrist_curl', weightKg: 40, reps: 6, rir: 2 }];
  const CHECKINS = [
    { id: 'c1', week: 1, dateIso: '2026-09-01', elbowPain010: 2, weightKg: 80 },
    { id: 'c2', week: 2, dateIso: '2026-09-08', elbowPain010: 2, weightKg: 80.5 },
  ];
  const DIARY = [{ dateIso: '2026-09-01', srpe: 5, elbowPain: 1 }];
  const BENCH = { sideKg: 40, wristCurlLb: 60 };

  it('config: все перечисленные поля есть в inputSnapshot и влияют на план', () => {
    const res = buildArmBlock({ blockKey: 'arm-pass', weeks: 4, phase: 'base' }, {
      ...BASE,
      progressionStyle: 'double',
      peaks: [{ week: 4, priority: 'A', name: 'Тест-старт' }],
      calibration: CAL,
      calibrationPending: true,
      bicepsEmphasis: true,
      rotationMode: true,
      intensityTechniques: true,
      legsAnchor: true,
      checkins: CHECKINS,
      readinessStatus: 'green',
      shoulderPriority: true,
      bench: BENCH,
      diary: DIARY,
    } as any);
    const plan: any = res.armPlan;
    const snap: any = plan.inputSnapshot;
    expect(snap.progressionStyle).toBe('double');
    expect(snap.peaks?.[0]?.week).toBe(4);
    expect(snap.calibration).toHaveLength(1);
    expect(snap.calibrationPending).toBe(true);
    expect(snap.bicepsEmphasis).toBe(true);
    expect(snap.rotationMode).toBe(true);
    expect(snap.intensityTechniques).toBe(true);
    expect(snap.legsAnchor).toBe(true);
    expect(snap.checkins).toHaveLength(2);
    expect(snap.readinessStatus).toBe('green');
    expect(snap.shoulderPriority).toBe(true);
    expect(snap.bench).toEqual(BENCH);
    expect(snap.diary).toEqual(DIARY);

    // Поля реально дошли до построителя, а не только в снимок.
    expect(plan.progressionStyle).toBe('double');
    expect(plan.peakWindows?.some((p: any) => p.week === 4)).toBe(true);
    expect(plan.weeks.some((w: any) => w.sessions.some((s: any) => s.sessionTag === 'LegsCore'))).toBe(true);
    expect(
      plan.weeks[0].sessions.some((s: any) => s.exercises.some((e: any) => e.provenanceSource === 'arm-test-week')),
    ).toBe(true);
  });

  it('opts — фолбэк, config важнее opts', () => {
    const fromOpts = buildArmBlock(
      { blockKey: 'arm-opt', weeks: 4, phase: 'base' },
      { ...BASE },
      {
        level: 'intermediate',
        progressionStyle: 'wave',
        bicepsEmphasis: true,
        rotationMode: true,
        intensityTechniques: true,
        legsAnchor: true,
        checkins: CHECKINS,
        readinessStatus: 'green',
        shoulderPriority: true,
        bench: BENCH,
        diary: DIARY,
      },
    );
    const snapOpts: any = fromOpts.armPlan?.inputSnapshot;
    expect(snapOpts.progressionStyle).toBe('wave');
    expect(snapOpts.bicepsEmphasis).toBe(true);
    expect(snapOpts.rotationMode).toBe(true);
    expect(snapOpts.intensityTechniques).toBe(true);
    expect(snapOpts.legsAnchor).toBe(true);
    expect(snapOpts.checkins).toHaveLength(2);
    expect(snapOpts.bench).toEqual(BENCH);
    expect(snapOpts.diary).toEqual(DIARY);

    const configWins = buildArmBlock(
      { blockKey: 'arm-win', weeks: 4, phase: 'base' },
      { ...BASE, progressionStyle: 'linear', bicepsEmphasis: false, legsAnchor: false } as any,
      { level: 'intermediate', progressionStyle: 'wave', bicepsEmphasis: true, legsAnchor: true },
    );
    const snapWin: any = configWins.armPlan?.inputSnapshot;
    expect(snapWin.progressionStyle).toBe('linear');
    expect(snapWin.bicepsEmphasis).toBe(false);
    expect(snapWin.legsAnchor).toBe(false);
  });

  it('readinessStatus red и checkins-боль доезжают до разгрузочной первой недели', () => {
    const red = buildArmBlock({ blockKey: 'arm-red', weeks: 4, phase: 'base' }, {
      ...BASE,
      readinessStatus: 'red',
    } as any);
    expect(red.armPlan?.weeks[0].phase).toBe('deload');
  });
});

describe('arm-builder: labWarnings поверх labMrvMultiplier', () => {
  it('строки labWarnings попадают в rationale с префиксом, дубли схлопываются', () => {
    const plan = buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      labMrvMultiplier: 0.85,
      labWarnings: ['Гематокрит 55', 'Гематокрит 55', '  ', 'Ферритин 15'],
    } as any);
    const labLines = plan.rationale.filter((l) => l.startsWith('⚠ Лаб-коррекция: '));
    expect(labLines).toEqual(['⚠ Лаб-коррекция: Гематокрит 55', '⚠ Лаб-коррекция: Ферритин 15']);
    // labMrvMultiplier по-прежнему применяется к бюджету (строка множителей).
    expect(plan.rationale.some((l) => /lab×0\.85/.test(l))).toBe(true);
  });
});

describe('arm-report: sport и conditioning пикуются независимо', () => {
  it('пик conditioning в одной неделе не подменяет пик sport другой недели', () => {
    const plan = synthPlan([
      week(1, [ex('pronators', 20, { isStatic: true }), ex('wrist_flexors', 2)]),
      week(2, [ex('pronators', 5, { isStatic: true }), ex('wrist_flexors', 30)]),
    ]);
    const rep = buildArmReport(plan);
    const condWarn = rep.warnings.find((w) => w.includes('Кондиционирование сухожилий'));
    expect(condWarn).toBeTruthy();
    expect(condWarn).toContain('спортивная работа до 30/нед');
  });
});

describe('buildArmBlock: пустой config.workMax не глушит opts.workMax; competitionDateIso', () => {
  it('config.workMax = {} → берётся opts.workMax', () => {
    const res = buildArmBlock(
      { blockKey: 'arm-wm', weeks: 4, phase: 'base' },
      { discipline: 'armwrestling', level: 'intermediate', technique: 'balanced', workMax: {} } as any,
      { workMax: { wrist_flexors: 60 } },
    );
    expect((res.armPlan as any)?.inputSnapshot?.workMax).toEqual({ wrist_flexors: 60 });
  });

  it('competitionDateIso в config доезжает в снимок', () => {
    const res = buildArmBlock({ blockKey: 'arm-cd', weeks: 4, phase: 'peaking' }, {
      discipline: 'armwrestling',
      level: 'intermediate',
      technique: 'balanced',
      competitionDateIso: '2027-03-01',
    } as any);
    expect((res.armPlan as any)?.inputSnapshot?.competitionDateIso).toBe('2027-03-01');
  });

  it('sparring из config/opts доезжает до inputSnapshot (как forMode/forSpecialization/mevFloorZeroMuscles)', () => {
    const fromCfg = buildArmBlock({ blockKey: 'arm-spar', weeks: 4, phase: 'base' }, {
      discipline: 'armwrestling',
      level: 'intermediate',
      technique: 'balanced',
      sparring: { intensityPct: 90, partnerDeltaKg: 5, sessionsThisWeek: 1 },
    } as any);
    expect((fromCfg.armPlan as any)?.inputSnapshot?.sparring).toEqual({
      intensityPct: 90,
      partnerDeltaKg: 5,
      sessionsThisWeek: 1,
    });

    const fromOpts = buildArmBlock(
      { blockKey: 'arm-spar-opt', weeks: 4, phase: 'base' },
      { discipline: 'armwrestling', level: 'intermediate', technique: 'balanced' } as any,
      { sparring: { intensityPct: 70, partnerDeltaKg: 2, sessionsThisWeek: 0 } },
    );
    expect((fromOpts.armPlan as any)?.inputSnapshot?.sparring).toEqual({
      intensityPct: 70,
      partnerDeltaKg: 2,
      sessionsThisWeek: 0,
    });
  });
});
