/**
 * combat-round-timer-2026-12-26.test.ts — P1-6: таймер раундов / «режим перчаток».
 *
 * Проверяем чистый слой: детерминированное расписание из явных полей /
 * `fightSim` / `fightMinutes` / бюджета минут, EMOM, границы и мусорный вход
 * (0 минут, 1 раунд, без NaN), сигналы на порогах, редьюсер состояния
 * (старт → тик → пауза → продолжение → сброс → завершение) без Date.now.
 */
import { describe, it, expect } from 'vitest';
import {
  buildCombatRoundPlan,
  formatCombatClock,
  formatCombatRoundPlanLine,
  COMBAT_ROUND_TIMER_PRESETS,
  combatFightSimFromPlan,
  roundTimerInputFromFightSim,
  createCombatRoundTimer,
  startCombatRoundTimer,
  pauseCombatRoundTimer,
  resetCombatRoundTimer,
  tickCombatRoundTimer,
  combatRoundTimerSnapshot,
  diffCombatRoundSignals,
  nextCombatRoundSignal,
  ROUND_TIMER_ROUNDS_MAX,
  ROUND_TIMER_WORK_MAX_SEC,
  ROUND_TIMER_WORK_MIN_SEC,
  ROUND_TIMER_EMOM_WORK_MAX_SEC,
  type CombatRoundPlan,
  type CombatRoundTimerInput,
} from '../combat-round-timer';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import {
  buildCombatFightSim,
  formatCombatFightSimLine,
  FIGHT_MINUTES_MAX,
  FIGHT_MINUTES_MIN,
  FIGHT_SIM_REST_SEC,
  FIGHT_SIM_WORK_SEC,
} from '../combat-fight-sim.engine';

function buildOk(input: CombatRoundTimerInput | null | undefined): CombatRoundPlan {
  const res = buildCombatRoundPlan(input);
  if (!res.ok) throw new Error(`ожидали ok, получили отказ: ${res.reason}`);
  return res.plan;
}

function expectFiniteNumbers(plan: CombatRoundPlan): void {
  const nums: number[] = [
    plan.rounds,
    plan.workSec,
    plan.restSec,
    plan.prepSec,
    plan.totalSec,
    plan.budgetSec ?? 0,
    ...plan.warningSec,
    ...plan.segments.flatMap((s) => [s.round, s.startSec, s.endSec, s.durationSec]),
    ...plan.signals.flatMap((s) => [s.atSec, s.remainingSec ?? 0]),
  ];
  for (const n of nums) expect(Number.isFinite(n)).toBe(true);
}

const mkPlan = (over: Record<string, any> = {}) =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'camp',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      bodyweight: 80,
      ...over,
    } as any),
  );

describe('P1-6: расписание раундов (rounds)', () => {
  it('5×180/60: 9 сегментов, без отдыха после последнего раунда, 19:00 всего', () => {
    const plan = buildOk({ rounds: 5, workSec: 180, restSec: 60 });
    expect(plan.mode).toBe('rounds');
    expect(plan.rounds).toBe(5);
    expect(plan.workSec).toBe(180);
    expect(plan.restSec).toBe(60);
    expect(plan.prepSec).toBe(0);
    expect(plan.totalSec).toBe(5 * 180 + 4 * 60); // 1140 = 19:00
    expect(formatCombatClock(plan.totalSec)).toBe('19:00');
    expect(plan.segments).toHaveLength(9);
    expect(plan.segments[0]).toMatchObject({ phase: 'work', round: 1, startSec: 0, endSec: 180, durationSec: 180 });
    expect(plan.segments[1]).toMatchObject({ phase: 'rest', round: 1, startSec: 180, endSec: 240, durationSec: 60 });
    expect(plan.segments[8]).toMatchObject({
      phase: 'work',
      round: 5,
      startSec: 960,
      endSec: 1140,
      durationSec: 180,
    });
    // Непрерывное покрытие [0, totalSec) без дыр и наложений.
    let cursor = 0;
    for (const seg of plan.segments) {
      expect(seg.startSec).toBe(cursor);
      expect(seg.durationSec).toBe(seg.endSec - seg.startSec);
      expect(seg.durationSec).toBeGreaterThan(0);
      cursor = seg.endSec;
    }
    expect(cursor).toBe(plan.totalSec);
    expect(plan.fitsBudget).toBeNull();
    expect(plan.source).toBe('explicit');
    expect(plan.note).toContain('отдых после последнего раунда не входит');
    expect(plan.note).toContain('не медицинский норматив');
    expectFiniteNumbers(plan);
  });

  it('1 раунд: только работа, без сегмента отдыха', () => {
    const plan = buildOk({ rounds: 1, workSec: 180, restSec: 60 });
    expect(plan.rounds).toBe(1);
    expect(plan.totalSec).toBe(180);
    expect(plan.segments).toHaveLength(1);
    expect(plan.segments[0]).toMatchObject({ phase: 'work', round: 1, startSec: 0, endSec: 180 });
    expect(plan.signals.map((s) => [s.atSec, s.kind])).toEqual([
      [170, 'warning'],
      [180, 'done'],
    ]);
    expectFiniteNumbers(plan);
  });

  it('все пресеты валидны, с провенансом cardio-combat-8 и монотонными сигналами', () => {
    const ids = new Set<string>();
    for (const preset of COMBAT_ROUND_TIMER_PRESETS) {
      expect(ids.has(preset.id)).toBe(false);
      ids.add(preset.id);
      expect(preset.source).toContain('cardio-combat-8');
      const plan = buildOk(preset.input);
      expect(plan.totalSec).toBeGreaterThan(0);
      expect(plan.segments[0].startSec).toBe(0);
      expect(plan.segments[plan.segments.length - 1].endSec).toBe(plan.totalSec);
      expect(plan.signals.length).toBeGreaterThan(0);
      for (let i = 1; i < plan.signals.length; i++) {
        expect(plan.signals[i].atSec).toBeGreaterThanOrEqual(plan.signals[i - 1].atSec);
      }
      const last = plan.signals[plan.signals.length - 1];
      expect(last.kind).toBe('done');
      expect(last.atSec).toBe(plan.totalSec);
      expect(plan.signals.filter((s) => s.kind === 'done')).toHaveLength(1);
      expectFiniteNumbers(plan);
    }
    // Канон cardio-combat-8: 5×3/1 (нед.3) и тест-бой 3×5/1 (нед.8).
    const sim = buildOk(COMBAT_ROUND_TIMER_PRESETS.find((p) => p.id === 'sim-5x3')!.input);
    expect(sim.rounds).toBe(5);
    expect(sim.workSec).toBe(180);
    expect(sim.restSec).toBe(60);
    expect(sim.totalSec).toBe(1140);
    const testFight = buildOk(COMBAT_ROUND_TIMER_PRESETS.find((p) => p.id === 'test-3x5')!.input);
    expect(testFight.workSec).toBe(300);
    expect(testFight.totalSec).toBe(3 * 300 + 2 * 60);
  });
});

describe('P1-6: EMOM', () => {
  it('EMOM 10×30 с: отдых = остаток минуты (30 с), 9 отрезков отдыха, 09:30', () => {
    const plan = buildOk({ emom: true, rounds: 10, workSec: 30 });
    expect(plan.mode).toBe('emom');
    expect(plan.rounds).toBe(10);
    expect(plan.workSec).toBe(30);
    expect(plan.restSec).toBe(30);
    expect(plan.totalSec).toBe(10 * 30 + 9 * 30); // 570 = 09:30
    expect(formatCombatClock(plan.totalSec)).toBe('09:30');
    expect(plan.segments).toHaveLength(19);
    expect(plan.segments[0]).toMatchObject({ phase: 'work', startSec: 0, endSec: 30 });
    expect(plan.segments[1]).toMatchObject({ phase: 'rest', startSec: 30, endSec: 60 });
    expect(plan.segments[18]).toMatchObject({ phase: 'work', round: 10, startSec: 540, endSec: 570 });
    expect(plan.note).toContain('EMOM');
    expect(plan.note).toContain('отдых 30 с внутри минуты');
    expectFiniteNumbers(plan);
  });

  it('EMOM 12×60 с: отдых 0, 12 рабочих отрезков по минуте', () => {
    const plan = buildOk({ emom: true, rounds: 12, workSec: 60 });
    expect(plan.restSec).toBe(0);
    expect(plan.totalSec).toBe(720);
    expect(plan.segments).toHaveLength(12);
    expect(plan.segments.every((s) => s.phase === 'work' && s.durationSec === 60)).toBe(true);
    expect(formatCombatRoundPlanLine(plan)).toBe('EMOM: 12×1 мин');
  });

  it('EMOM: работа > 60 с — честный отказ, а не тихое обрезание', () => {
    const res = buildCombatRoundPlan({ emom: true, rounds: 5, workSec: 90 });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toContain('EMOM');
      expect(res.reason).toContain(String(ROUND_TIMER_EMOM_WORK_MAX_SEC));
    }
  });

  it('EMOM без workSec: полная минута; раунды из бюджета минут; явный restSec игнорируется', () => {
    const fromMin = buildOk({ emom: true, minutes: 8 });
    expect(fromMin.workSec).toBe(60);
    expect(fromMin.restSec).toBe(0);
    expect(fromMin.rounds).toBe(8);
    expect(fromMin.totalSec).toBe(480);
    expect(fromMin.source).toBe('minutes');

    const custom = buildOk({ emom: true, minutes: 10, workSec: 40 });
    expect(custom.rounds).toBe(10);
    expect(custom.restSec).toBe(20);
    expect(custom.totalSec).toBe(10 * 40 + 9 * 20);
    expect(custom.fitsBudget).toBe(true);

    const ignoredRest = buildOk({ emom: true, rounds: 5, workSec: 30, restSec: 45 });
    expect(ignoredRest.restSec).toBe(30);
    expect(ignoredRest.adjustments.some((a) => a.includes('EMOM'))).toBe(true);
  });

  it('EMOM из fightSim (fightMinutes ≤ 1 мин) синхронизируется с combat-fight-sim', () => {
    const fs = buildCombatFightSim({ fightSim: true, fightMinutes: 1 } as any, {
      modality: 'lactic',
      durationMin: 20,
    })!;
    expect(fs.mode).toBe('emom');
    expect(fs.rounds).toBe(8);
    expect(fs.workSec).toBe(60);
    const plan = buildOk({ fightSim: fs });
    expect(plan.mode).toBe('emom');
    expect(plan.rounds).toBe(fs.rounds);
    expect(plan.workSec).toBe(60);
    expect(plan.restSec).toBe(0);
    expect(plan.totalSec).toBe(480);
    expect(plan.source).toBe('fightSim');
    // явный emom:false поверх fightSim — режим раундов; отдых берётся из поля блока (60 с)
    const asRounds = buildOk({ fightSim: fs, emom: false });
    expect(asRounds.mode).toBe('rounds');
    expect(asRounds.workSec).toBe(60);
    expect(asRounds.restSec).toBe(fs.restSec);
    expect(asRounds.totalSec).toBe(fs.rounds * 60 + (fs.rounds - 1) * fs.restSec);
  });
});

describe('P1-6: синхронизация с combat-fight-sim / fightMinutes / планом', () => {
  it('fightSim из buildCombatFightSim: раунды/работа/отдых совпадают, строка — та же', () => {
    const fs = buildCombatFightSim({ fightSim: true } as any, { modality: 'lactic', durationMin: 45 })!;
    expect(fs.workSec).toBe(FIGHT_SIM_WORK_SEC);
    expect(fs.restSec).toBe(FIGHT_SIM_REST_SEC);
    expect(fs.rounds).toBe(8);
    const input = roundTimerInputFromFightSim(fs)!;
    const plan = buildOk(input);
    expect(plan.mode).toBe(fs.mode);
    expect(plan.rounds).toBe(fs.rounds);
    expect(plan.workSec).toBe(fs.workSec);
    expect(plan.restSec).toBe(fs.restSec);
    expect(plan.totalSec).toBe(8 * 180 + 7 * 60); // 1860 = 31:00
    expect(plan.source).toBe('fightSim');
    expect(formatCombatRoundPlanLine(plan)).toBe(formatCombatFightSimLine(fs));
    expect(roundTimerInputFromFightSim(null)).toBeNull();
  });

  it('fightMinutes становится workSec (кламп 1..12 мин), отдых — канон 60 с', () => {
    const plan = buildOk({ fightMinutes: 5, rounds: 3 });
    expect(plan.workSec).toBe(300);
    expect(plan.restSec).toBe(FIGHT_SIM_REST_SEC);
    expect(plan.totalSec).toBe(3 * 300 + 2 * 60);
    expect(plan.source).toBe('explicit');
    expect(formatCombatRoundPlanLine(plan)).toBe('Раунды: 3×5 мин / 1 мин');

    const high = buildOk({ fightMinutes: 99, rounds: 1 });
    expect(high.workSec).toBe(FIGHT_MINUTES_MAX * 60);
    expect(high.adjustments.some((a) => a.includes('fightMinutes'))).toBe(true);

    const low = buildOk({ fightMinutes: 0.1, rounds: 1 });
    expect(low.workSec).toBe(FIGHT_MINUTES_MIN * 60);
    expect(low.adjustments.some((a) => a.includes('fightMinutes'))).toBe(true);
  });

  it('план с fightSim:true отдаёт блок боя через combatFightSimFromPlan; без флага — null', () => {
    const plan = mkPlan({ fightSim: true });
    const fs = combatFightSimFromPlan(plan, 1);
    expect(fs).toBeTruthy();
    expect(fs!.workSec).toBe(FIGHT_SIM_WORK_SEC);
    expect(fs!.restSec).toBe(FIGHT_SIM_REST_SEC);
    const timerPlan = buildOk(roundTimerInputFromFightSim(fs));
    expect(timerPlan.rounds).toBe(fs!.rounds);
    expect(timerPlan.totalSec).toBe(fs!.rounds * fs!.workSec + (fs!.rounds - 1) * fs!.restSec);
    expect(timerPlan.source).toBe('fightSim');
    expect(combatFightSimFromPlan(plan)).toBeTruthy();

    const noFlag = mkPlan({ fightSim: false });
    expect(combatFightSimFromPlan(noFlag, 1)).toBeNull();
    expect(combatFightSimFromPlan(null)).toBeNull();
    expect(combatFightSimFromPlan(undefined)).toBeNull();
  });
});

describe('P1-6: бюджет минут и честные границы', () => {
  it('минуты без явных чисел: канон 180/60 → floor(бюджет/цикл) раундов, fitsBudget=true', () => {
    const plan = buildOk({ minutes: 30 });
    expect(plan.workSec).toBe(FIGHT_SIM_WORK_SEC);
    expect(plan.restSec).toBe(FIGHT_SIM_REST_SEC);
    expect(plan.rounds).toBe(7); // floor(1800 / 240)
    expect(plan.totalSec).toBe(7 * 180 + 6 * 60); // 1620 ≤ 1800
    expect(plan.budgetSec).toBe(1800);
    expect(plan.fitsBudget).toBe(true);
    expect(plan.source).toBe('minutes');
    expectFiniteNumbers(plan);
  });

  it('0 минут / отрицательные / бюджет меньше цикла — честный отказ без NaN', () => {
    const zero = buildCombatRoundPlan({ minutes: 0 });
    expect(zero.ok).toBe(false);
    if (!zero.ok) expect(zero.reason).toContain('0 минут');

    expect(buildCombatRoundPlan({ minutes: 0, rounds: 3, workSec: 60 }).ok).toBe(false);
    expect(buildCombatRoundPlan({ minutes: -5 }).ok).toBe(false);
    expect(buildCombatRoundPlan({ minutes: Number.NaN }).ok).toBe(false);
    expect(buildCombatRoundPlan({ minutes: Number.POSITIVE_INFINITY }).ok).toBe(false);

    const tooShort = buildCombatRoundPlan({ minutes: 2 });
    expect(tooShort.ok).toBe(false);
    if (!tooShort.ok) expect(tooShort.reason).toContain('не влезает');
  });

  it('явные раунды сверх бюджета не обрезаются молча: fitsBudget=false и строка в note', () => {
    const over = buildOk({ minutes: 10, rounds: 5, workSec: 180, restSec: 60 });
    expect(over.totalSec).toBe(1140);
    expect(over.budgetSec).toBe(600);
    expect(over.fitsBudget).toBe(false);
    expect(over.note).toContain('не укладывается в бюджет');

    const within = buildOk({ minutes: 10, rounds: 2, workSec: 180, restSec: 60 });
    expect(within.totalSec).toBe(420);
    expect(within.fitsBudget).toBe(true);
    expect(within.note).not.toContain('не укладывается');
  });

  it('мусорный/пустой вход: отказ без исключений и без NaN', () => {
    expect(buildCombatRoundPlan(null as any).ok).toBe(false);
    expect(buildCombatRoundPlan(undefined).ok).toBe(false);
    expect(buildCombatRoundPlan({} as any).ok).toBe(false);
    expect(buildCombatRoundPlan({ rounds: 0, workSec: 60 }).ok).toBe(false);
    expect(buildCombatRoundPlan({ rounds: -3, workSec: -60 }).ok).toBe(false);

    const ignoredMinutes = buildOk({ minutes: Number.NaN, rounds: 3, workSec: 60 });
    expect(ignoredMinutes.rounds).toBe(3);
    expect(ignoredMinutes.totalSec).toBe(3 * 60 + 2 * 60);
    expect(ignoredMinutes.adjustments.some((a) => a.includes('minutes'))).toBe(true);
    expectFiniteNumbers(ignoredMinutes);
  });

  it('границы полей: workSec клэмпится 5..1800, restSec ≥ 0, rounds ≤ 99', () => {
    const huge = buildOk({ rounds: 100000, workSec: 999999, restSec: 999999 });
    expect(huge.rounds).toBe(ROUND_TIMER_ROUNDS_MAX);
    expect(huge.workSec).toBe(ROUND_TIMER_WORK_MAX_SEC);
    expect(huge.restSec).toBe(1800);
    expect(huge.totalSec).toBe(99 * 1800 + 98 * 1800);
    expect(huge.adjustments.length).toBeGreaterThanOrEqual(3);
    expectFiniteNumbers(huge);

    const tiny = buildOk({ rounds: 1, workSec: 1, restSec: -10 });
    expect(tiny.workSec).toBe(ROUND_TIMER_WORK_MIN_SEC);
    expect(tiny.restSec).toBe(0);
    expect(tiny.totalSec).toBe(ROUND_TIMER_WORK_MIN_SEC);
    expect(tiny.segments).toHaveLength(1);
    expectFiniteNumbers(tiny);
  });
});

describe('P1-6: prep и сигналы на порогах', () => {
  it('prep добавляет сегмент подготовки; пороги warning фильтруются и сортируются', () => {
    const plan = buildOk({
      rounds: 1,
      workSec: 60,
      restSec: 30,
      prepSec: 10,
      warningSec: [10, 3, 3, -2, Number.NaN],
    });
    expect(plan.prepSec).toBe(10);
    expect(plan.warningSec).toEqual([3, 10]);
    expect(plan.totalSec).toBe(70);
    expect(plan.segments[0]).toMatchObject({ phase: 'prep', startSec: 0, endSec: 10, durationSec: 10 });
    expect(plan.segments[1]).toMatchObject({ phase: 'work', startSec: 10, endSec: 70, durationSec: 60 });
    expect(plan.signals.map((s) => [s.atSec, s.kind])).toEqual([
      [10, 'prep-end'],
      [60, 'warning'],
      [67, 'warning'],
      [70, 'done'],
    ]);
    const warn60 = plan.signals.find((s) => s.atSec === 60)!;
    expect(warn60.remainingSec).toBe(10);
    expect(warn60.label).toContain('10 с');
    const warn67 = plan.signals.find((s) => s.atSec === 67)!;
    expect(warn67.remainingSec).toBe(3);
    expectFiniteNumbers(plan);
  });

  it('короткий отрезок короче порога не получает ложный warning', () => {
    const plan = buildOk({ rounds: 1, workSec: 8, restSec: 0 }); // warning по умолчанию [10]
    expect(plan.warningSec).toEqual([10]);
    expect(plan.signals.map((s) => [s.atSec, s.kind])).toEqual([[8, 'done']]);
  });

  it('warning для отдыха считается от конца отдыха', () => {
    const plan = buildOk({ rounds: 2, workSec: 30, restSec: 20, warningSec: [5] });
    const restWarn = plan.signals.filter((s) => s.phase === 'rest' && s.kind === 'warning');
    expect(restWarn).toHaveLength(1);
    // отдых 30..50 → предупреждение за 5 с = 45
    expect(restWarn[0]).toMatchObject({ atSec: 45, remainingSec: 5 });
    expect(plan.signals.find((s) => s.kind === 'rest-end')).toMatchObject({ atSec: 50, round: 1 });
  });

  it('diffCombatRoundSignals: интервал (from, to], без повторов; nextCombatRoundSignal — строго после', () => {
    const plan = buildOk({ rounds: 2, workSec: 10, restSec: 4, warningSec: [2] });
    expect(plan.signals.map((s) => [s.atSec, s.kind])).toEqual([
      [8, 'warning'],
      [10, 'work-end'],
      [12, 'warning'],
      [14, 'rest-end'],
      [22, 'warning'],
      [24, 'done'],
    ]);
    expect(diffCombatRoundSignals(plan, 0, 8).map((s) => s.atSec)).toEqual([8]);
    expect(diffCombatRoundSignals(plan, 8, 10).map((s) => s.atSec)).toEqual([10]);
    expect(diffCombatRoundSignals(plan, 8, 8)).toEqual([]);
    expect(diffCombatRoundSignals(plan, 10, 8)).toEqual([]);
    expect(diffCombatRoundSignals(null, 0, 10)).toEqual([]);
    expect(nextCombatRoundSignal(plan, 0)?.atSec).toBe(8);
    expect(nextCombatRoundSignal(plan, 8)?.atSec).toBe(10);
    expect(nextCombatRoundSignal(plan, 24)).toBeNull();
    expect(nextCombatRoundSignal(null, 0)).toBeNull();
  });
});

describe('P1-6: форматирование mm:ss', () => {
  it('formatCombatClock: mm:ss, границы и мусор → 00:00', () => {
    expect(formatCombatClock(0)).toBe('00:00');
    expect(formatCombatClock(5)).toBe('00:05');
    expect(formatCombatClock(60)).toBe('01:00');
    expect(formatCombatClock(180)).toBe('03:00');
    expect(formatCombatClock(3599)).toBe('59:59');
    expect(formatCombatClock(3600)).toBe('60:00');
    expect(formatCombatClock(-5)).toBe('00:00');
    expect(formatCombatClock(Number.NaN)).toBe('00:00');
    expect(formatCombatClock(Number.POSITIVE_INFINITY)).toBe('00:00');
  });

  it('formatCombatRoundPlanLine пуст для null и использует канон-формат', () => {
    expect(formatCombatRoundPlanLine(null)).toBe('');
    const rounds = buildOk({ rounds: 3, workSec: 180, restSec: 60 });
    expect(formatCombatRoundPlanLine(rounds)).toBe('Раунды: 3×3 мин / 1 мин');
  });
});

describe('P1-6: чистый редьюсер таймера (nowMs передаётся, без Date.now)', () => {
  // 2 раунда × 10 с работа / 4 с отдых; warning за 2 с. Итого 24 с.
  const plan = buildOk({ rounds: 2, workSec: 10, restSec: 4, warningSec: [2] });
  const T0 = 1000;

  it('idle → старт → тик: фазы, раунды, остаток, прогресс и сигналы по порогам', () => {
    let st = createCombatRoundTimer();
    expect(st).toEqual({ status: 'idle', elapsedMs: 0, anchorMs: null });

    const idleSnap = combatRoundTimerSnapshot(st, plan, 0);
    expect(idleSnap).toMatchObject({
      status: 'idle',
      phase: 'work',
      currentRound: 1,
      rounds: 2,
      elapsedSec: 0,
      totalSec: 24,
      remainingSec: 24,
      phaseRemainingSec: 10,
      progress: 0,
      isDone: false,
    });
    // в idle тик ничего не двигает и молчит
    const idleTick = tickCombatRoundTimer(st, plan, 999999);
    expect(idleTick.state).toBe(st);
    expect(idleTick.signals).toEqual([]);

    st = startCombatRoundTimer(st, plan, T0);
    expect(st).toEqual({ status: 'running', elapsedMs: 0, anchorMs: T0 });

    // +3 с: предупреждение (порог 8 с) ещё не пересечено
    let tick = tickCombatRoundTimer(st, plan, T0 + 3000);
    expect(tick.signals).toEqual([]);
    expect(tick.state).toMatchObject({ status: 'running', elapsedMs: 3000, anchorMs: T0 + 3000 });
    expect(tick.snapshot).toMatchObject({
      status: 'running',
      phase: 'work',
      currentRound: 1,
      elapsedSec: 3,
      remainingSec: 21,
      phaseRemainingSec: 7,
      progress: 0.125,
    });
    st = tick.state;

    // +8 с: warning за 2 с до конца раунда 1
    tick = tickCombatRoundTimer(st, plan, T0 + 8000);
    expect(tick.signals.map((s) => [s.atSec, s.kind, s.remainingSec])).toEqual([[8, 'warning', 2]]);
    expect(tick.snapshot.phaseRemainingSec).toBe(2);
    st = tick.state;

    // +10 с: конец работы → отдых, тот же раунд 1
    tick = tickCombatRoundTimer(st, plan, T0 + 10000);
    expect(tick.signals.map((s) => [s.atSec, s.kind])).toEqual([[10, 'work-end']]);
    expect(tick.snapshot).toMatchObject({
      phase: 'rest',
      currentRound: 1,
      elapsedSec: 10,
      remainingSec: 14,
      phaseRemainingSec: 4,
    });
    st = tick.state;

    // +12 с: warning отдыха за 2 с
    tick = tickCombatRoundTimer(st, plan, T0 + 12000);
    expect(tick.signals.map((s) => [s.atSec, s.kind, s.remainingSec])).toEqual([[12, 'warning', 2]]);
    expect(tick.snapshot).toMatchObject({ phase: 'rest', phaseElapsedSec: 2, phaseRemainingSec: 2 });
    st = tick.state;

    // Переякорение: состояние ненадолго «замерло» — повторный тик с тем же nowMs не дублирует сигнал
    const repeat = tickCombatRoundTimer(st, plan, T0 + 12000);
    expect(repeat.signals).toEqual([]);
    expect(st).toMatchObject({ elapsedMs: 12000, anchorMs: T0 + 12000 });
  });

  it('пауза замораживает время, тик на паузе молчит; продолжение — с того же места', () => {
    let st = createCombatRoundTimer();
    st = startCombatRoundTimer(st, plan, T0);
    st = tickCombatRoundTimer(st, plan, T0 + 12000).state;

    const paused = pauseCombatRoundTimer(st, plan, T0 + 13000);
    expect(paused).toEqual({ status: 'paused', elapsedMs: 13000, anchorMs: null });
    const pausedSnap = combatRoundTimerSnapshot(paused, plan, T0 + 9_999_999);
    expect(pausedSnap).toMatchObject({
      status: 'paused',
      phase: 'rest',
      currentRound: 1,
      elapsedSec: 13,
      remainingSec: 11,
      phaseRemainingSec: 1,
    });
    // тик на паузе ничего не двигает и не повторяет сигналы
    const frozen = tickCombatRoundTimer(paused, plan, T0 + 9_999_999);
    expect(frozen.state).toBe(paused);
    expect(frozen.signals).toEqual([]);
    expect(frozen.snapshot.elapsedSec).toBe(13);
    // пауза на паузе — no-op
    expect(pauseCombatRoundTimer(paused, plan, T0 + 10_000_000)).toBe(paused);

    // продолжение с нового якоря: elapsed не сбрасывается
    let resumed = startCombatRoundTimer(paused, plan, 50_000);
    expect(resumed).toEqual({ status: 'running', elapsedMs: 13000, anchorMs: 50_000 });

    // +1 с: пересекаем конец отдыха (14 с) → старт раунда 2
    let tick = tickCombatRoundTimer(resumed, plan, 51_000);
    expect(tick.signals.map((s) => [s.atSec, s.kind])).toEqual([[14, 'rest-end']]);
    expect(tick.snapshot).toMatchObject({
      status: 'running',
      phase: 'work',
      currentRound: 2,
      elapsedSec: 14,
      remainingSec: 10,
      phaseRemainingSec: 10,
    });
    resumed = tick.state;

    // +8 с раунда 2 (elapsed 22 с): warning за 2 с
    tick = tickCombatRoundTimer(resumed, plan, 51_000 + 8000);
    expect(tick.signals.map((s) => [s.atSec, s.kind, s.remainingSec])).toEqual([[22, 'warning', 2]]);
    expect(tick.snapshot).toMatchObject({ phase: 'work', currentRound: 2, phaseRemainingSec: 2 });
    resumed = tick.state;

    // +10 с раунда 2 (elapsed 24 с): done
    tick = tickCombatRoundTimer(resumed, plan, 51_000 + 10000);
    expect(tick.signals.map((s) => [s.atSec, s.kind])).toEqual([[24, 'done']]);
    expect(tick.state).toEqual({ status: 'done', elapsedMs: 24000, anchorMs: null });
    expect(tick.snapshot).toMatchObject({
      status: 'done',
      phase: 'done',
      currentRound: 2,
      rounds: 2,
      elapsedSec: 24,
      totalSec: 24,
      remainingSec: 0,
      phaseRemainingSec: 0,
      progress: 1,
      isDone: true,
    });
    const doneState = tick.state;

    // после done тик/пауза молчат, сигналы не повторяются
    const afterDone = tickCombatRoundTimer(doneState, plan, 99_999_999);
    expect(afterDone.state).toBe(doneState);
    expect(afterDone.signals).toEqual([]);
    expect(afterDone.snapshot.isDone).toBe(true);
    expect(pauseCombatRoundTimer(doneState, plan, 99_999_999)).toBe(doneState);

    // «Заново» из done: старт с нуля, новый якорь
    const again = startCombatRoundTimer(doneState, plan, 100_000);
    expect(again).toEqual({ status: 'running', elapsedMs: 0, anchorMs: 100_000 });
    expect(combatRoundTimerSnapshot(again, plan, 100_000)).toMatchObject({
      status: 'running',
      phase: 'work',
      currentRound: 1,
      elapsedSec: 0,
      remainingSec: 24,
      progress: 0,
      isDone: false,
    });
  });

  it('пауза ровно на границе/после конца → done; сброс возвращает idle', () => {
    let st = startCombatRoundTimer(createCombatRoundTimer(), plan, T0);
    // пауза в момент, когда время вышло, честно переводит в done
    const late = pauseCombatRoundTimer(st, plan, T0 + 999_999);
    expect(late).toEqual({ status: 'done', elapsedMs: 24000, anchorMs: null });
    expect(combatRoundTimerSnapshot(late, plan, T0 + 999_999).phase).toBe('done');

    st = tickCombatRoundTimer(st, plan, T0 + 5000).state;
    expect(st.status).toBe('running');
    const reset = resetCombatRoundTimer();
    expect(reset).toEqual({ status: 'idle', elapsedMs: 0, anchorMs: null });
    expect(combatRoundTimerSnapshot(reset, plan, T0 + 5000)).toMatchObject({
      status: 'idle',
      phase: 'work',
      elapsedSec: 0,
      remainingSec: 24,
      progress: 0,
    });
  });

  it('running: повторный start — no-op (якорь не сбивается); часы назад/NaN не дают NaN', () => {
    const running = startCombatRoundTimer(createCombatRoundTimer(), plan, T0);
    expect(startCombatRoundTimer(running, plan, T0 + 5000)).toBe(running);

    // часы «назад»: время не идёт вспять и не отрицательное
    const back = tickCombatRoundTimer(running, plan, T0 - 5000);
    expect(back.state).toMatchObject({ status: 'running', elapsedMs: 0, anchorMs: T0 });
    expect(back.signals).toEqual([]);
    expect(back.snapshot.elapsedSec).toBe(0);
    expect(back.snapshot.remainingSec).toBe(24);

    // NaN/undefined nowMs: безопасно, без NaN в состоянии и снимке
    const bad = tickCombatRoundTimer(running, plan, Number.NaN);
    expect(Number.isFinite(bad.state.elapsedMs)).toBe(true);
    for (const v of [
      bad.snapshot.elapsedSec,
      bad.snapshot.totalSec,
      bad.snapshot.remainingSec,
      bad.snapshot.phaseRemainingSec,
      bad.snapshot.progress,
    ]) {
      expect(Number.isFinite(v)).toBe(true);
    }
    const weird = combatRoundTimerSnapshot({} as any, plan, Number.NaN);
    expect(weird).toMatchObject({ status: 'idle', phase: 'work', elapsedSec: 0, remainingSec: 24 });
  });

  it('running без якоря (старт с NaN-часами) получает якорь на первом конечном тике и идёт', () => {
    const noAnchor = startCombatRoundTimer(createCombatRoundTimer(), plan, Number.NaN);
    expect(noAnchor).toEqual({ status: 'running', elapsedMs: 0, anchorMs: null });
    const anchored = tickCombatRoundTimer(noAnchor, plan, T0);
    expect(anchored.state).toEqual({ status: 'running', elapsedMs: 0, anchorMs: T0 });
    expect(anchored.signals).toEqual([]);
    const moved = tickCombatRoundTimer(anchored.state, plan, T0 + 1000);
    expect(moved.state).toEqual({ status: 'running', elapsedMs: 1000, anchorMs: T0 + 1000 });
    expect(moved.snapshot.elapsedSec).toBe(1);
    expect(moved.snapshot.remainingSec).toBe(23);
  });

  it('нет плана/битый план: снимок и тик безопасны, без исключений и NaN', () => {
    const st = startCombatRoundTimer(createCombatRoundTimer(), null, T0);
    expect(st).toEqual({ status: 'idle', elapsedMs: 0, anchorMs: null });
    const snap = combatRoundTimerSnapshot(null as any, null, 0);
    expect(snap).toMatchObject({ isDone: true, elapsedSec: 0, totalSec: 0, progress: 0 });
    expect(Number.isFinite(snap.remainingSec)).toBe(true);
    const tick = tickCombatRoundTimer(null as any, { totalSec: 0 } as any, 0);
    expect(tick.signals).toEqual([]);
    expect(Number.isFinite(tick.snapshot.totalSec)).toBe(true);
    const noop = pauseCombatRoundTimer(createCombatRoundTimer(), plan, T0);
    expect(noop.status).toBe('idle');
  });

  it('детерминизм: одинаковые (state, plan, nowMs) → одинаковый результат', () => {
    const start = startCombatRoundTimer(createCombatRoundTimer(), plan, T0);
    const a = tickCombatRoundTimer(start, plan, T0 + 8300);
    const b = tickCombatRoundTimer(start, plan, T0 + 8300);
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
