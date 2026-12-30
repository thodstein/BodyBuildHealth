import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createBlank } from '../../../../engines/user-program/program-store';
import { linkDesignToProgram, designFingerprint } from '../../../../engines/periodization/designer-to-program';
import {
  applyBridgePayloadDispatch,
  completeAnnualBlockImport,
  getPendingAnnualBlock,
  ANNUAL_BLOCK_PENDING_KEY,
  CARDIO_KCAL_NOTE_KEY,
  type BridgeCtx,
} from '../planner-bridge-handlers';
import type { PlannerApply } from '../planner-bridge';
import { annualPlanFromMacro, buildAnnualBlock } from '../../../../engines/annual-training/block-builders.engine';
import {
  saveAnnualTrainingPlan,
  loadAnnualTrainingPlan,
} from '../../../../engines/annual-training/annual-training-storage';
import type { Macrocycle } from '../../../../engines/lms/macrocycle.engine';
import { LMS_CYCLES } from '../../../../data/lms-cycles/lms-cycle-index';
import { buildCardioCycle, saveCardioCycle, setActiveCardioCycle } from '../../../../engines/lms/cardio.engine';

function payload(kind: PlannerApply['kind'], data: Record<string, unknown>): PlannerApply {
  return { kind, label: 'test', data, ts: 1 };
}

type MockBridgeCtx = BridgeCtx & {
  update: ReturnType<typeof vi.fn>;
  onChange: ReturnType<typeof vi.fn>;
  showToast: ReturnType<typeof vi.fn>;
};

function context(dir: string, update: ReturnType<typeof vi.fn> = vi.fn()): MockBridgeCtx {
  return {
    program: createBlank('bb'),
    dir,
    update,
    onChange: vi.fn(),
    showToast: vi.fn(),
    tprofile: {} as BridgeCtx['tprofile'],
  };
}

function seedBlock(ctx: BridgeCtx): void {
  ctx.program.bb!.weeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: 'session-1',
          name: 'День 1',
          focus: '',
          blocks: [
            { id: 'block-1', type: 'compound', exerciseName: 'Жим', muscle: 'chest', role: 'primary', sets: [] },
          ],
        },
      ],
    } as any,
  ];
}

describe('planner bridge handlers', () => {
  it('split for a non-BB direction is a safe no-op', () => {
    const ctx = context('pl');
    expect(() => applyBridgePayloadDispatch(payload('split', { cycle: [['chest']] }), ctx)).not.toThrow();
    expect(ctx.update).not.toHaveBeenCalled();
  });

  it('split replaces the stale microcycle template when applied to BB', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBlock(ctx);
    expect(applyBridgePayloadDispatch(payload('split', { cycle: [['chest'], ['back']] }), ctx)).toBe(true);
    const patch = update.mock.calls[0][0];
    expect(patch.bb.microcycleTemplate).toEqual({ daySlots: [] });
    expect(patch.bb.weeks).toHaveLength(ctx.program.meta.weeks);
    expect(ctx.showToast).toHaveBeenCalled();
  });

  it('unknown kind returns false and reports a toast', () => {
    const ctx = context('bb');
    const unknown = payload('split', {});
    unknown.kind = 'unknown-kind' as PlannerApply['kind'];
    expect(applyBridgePayloadDispatch(unknown, ctx)).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('не применима'));
  });

  it('readiness volume multiplier changes set count, not load', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBlock(ctx);
    const program = ctx.program;
    program.bb!.weeks[0].sessions[0].blocks[0].sets = [
      { reps: 8, rir: 2, weight: 100, restSec: 120 },
      { reps: 8, rir: 2, weight: 100, restSec: 120 },
    ];
    ctx.program = program;
    applyBridgePayloadDispatch(payload('pri', { volumeMult: 0.5, rirShift: 1 }), ctx);
    const patch = update.mock.calls[0][0];
    const sets = patch.bb.weeks[0].sessions[0].blocks[0].sets;
    expect(sets).toHaveLength(1);
    expect(sets[0].weight).toBe(100);
    expect(sets[0].rir).toBe(3);
  });

  // ── volumeSets: абсолютная цель «сет/мышцу/нед» вместо ББ-онли kind:'mrv' ──
  it('pri с volumeSets сокращает объём ББ по мышцам до цели', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBlock(ctx);
    ctx.program.bb!.weeks[0].sessions[0].blocks[0].sets = Array.from({ length: 8 }, () => ({
      reps: 8,
      rir: 2,
      weight: 100,
      restSec: 120,
    }));
    applyBridgePayloadDispatch(payload('pri', { volumeMult: 1, rirShift: 0, volumeSets: 4 }), ctx);
    const patch = update.mock.calls[0][0];
    expect(patch.bb.weeks[0].sessions[0].blocks[0].sets).toHaveLength(4);
    expect(String(ctx.showToast.mock.calls.at(-1)?.[0] ?? '')).toContain('≤ 4 сет/мышцу/нед');
  });

  it('pri с volumeSets не трогает делод-неделю (иначе разгрузка теряет смысл)', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBlock(ctx);
    ctx.program.bb!.weeks[0].sessions[0].blocks[0].sets = Array.from({ length: 8 }, () => ({
      reps: 8,
      rir: 2,
      weight: 100,
      restSec: 120,
    }));
    ctx.program.bb!.weeks[0].deload = true;
    applyBridgePayloadDispatch(payload('pri', { volumeMult: 1, rirShift: 0, volumeSets: 2 }), ctx);
    const patch = update.mock.calls[0][0];
    expect(patch.bb.weeks[0].sessions[0].blocks[0].sets).toHaveLength(8);
  });

  it('pri с volumeSets работает и на ПЛ (было молчание при kind:mrv)', () => {
    const update = vi.fn();
    const ctx = context('pl', update);
    seedPLWeeks(ctx, 2); // 4 сета/нед → цель 2 = множитель 0.5
    applyBridgePayloadDispatch(payload('pri', { volumeMult: 1, rirShift: 1, volumeSets: 2 }), ctx);
    const patch = update.mock.calls[0][0];
    const week = patch.pl.customWeeks[0];
    expect(week.days[0].exercises[0].sets[0].sets).toBe(2);
    expect(week.days[0].exercises[0].sets[0].rir).toBe(3);
    expect(String(ctx.showToast.mock.calls.at(-1)?.[0] ?? '')).toContain('ПЛ');
  });

  it('устаревший kind:mrv больше не применяется (канал удалён, план не изменён)', () => {
    const update = vi.fn();
    const ctx = context('pl', update);
    seedPLWeeks(ctx, 1);
    expect(applyBridgePayloadDispatch(payload('mrv' as PlannerApply['kind'], { mrv: 10 }), ctx)).toBe(false);
    expect(update).not.toHaveBeenCalled();
    expect(String(ctx.showToast.mock.calls.at(-1)?.[0] ?? '')).toContain('не применима');
  });

  it('deload applies both volume and intensity reduction', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBlock(ctx);
    ctx.program.bb!.weeks[0].sessions[0].blocks[0].sets = [
      { reps: 8, rir: 2, weight: 100, restSec: 120 },
      { reps: 8, rir: 2, weight: 100, restSec: 120 },
      { reps: 8, rir: 2, weight: 100, restSec: 120 },
      { reps: 8, rir: 2, weight: 100, restSec: 120 },
    ];
    applyBridgePayloadDispatch(payload('deload', { weeks: [1] }), ctx);
    const patch = update.mock.calls[0][0];
    const week = patch.bb.weeks[0];
    expect(week.deload).toBe(true);
    expect(week.sessions[0].blocks[0].sets).toHaveLength(3);
    expect(week.sessions[0].blocks[0].sets[0].weight).toBe(60);
    expect(week.sessions[0].blocks[0].sets[0].rir).toBe(4);
  });

  // ── E1: pri/deload больше не «успешный тост в никуда» для ПЛ-программы ──
  function seedPLWeeks(ctx: BridgeCtx, weeks = 2) {
    ctx.program.pl = {
      direction: 'pl',
      sourceCycleId: null,
      schedule: [],
      weakPoints: [],
      customWeeks: Array.from({ length: weeks }, (_, i) => ({
        week: i + 1,
        phase: 'accumulation' as const,
        deload: false,
        days: [
          {
            name: 'День 1',
            exercises: [{ name: 'Жим лёжа', lift: 'bench' as const, sets: [{ pct: 0.75, reps: 5, sets: 4, rir: 2 }] }],
          },
        ],
      })),
    } as any;
  }

  it('E1 pri применяется к ПЛ-неделям (было: тишина + тост «применено»)', () => {
    const update = vi.fn();
    const ctx = context('pl', update);
    seedPLWeeks(ctx);
    applyBridgePayloadDispatch(payload('pri', { volumeMult: 0.5, rirShift: 1 }), ctx);
    expect(update).toHaveBeenCalled();
    const sets = update.mock.calls[0][0].pl.customWeeks[0].days[0].exercises[0].sets[0];
    expect(sets.sets).toBe(2); // 4 → 2
    expect(sets.rir).toBe(3); // 2 + 1
    expect(sets.pct).toBe(0.75); // вес не трогаем — в PL это % от 1RM
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('ПЛ'));
  });

  it('E1 deload режет объём и % от 1RM в ПЛ, помечая неделю deload', () => {
    const update = vi.fn();
    const ctx = context('pl', update);
    seedPLWeeks(ctx);
    applyBridgePayloadDispatch(payload('deload', { weeks: [1] }), ctx);
    const patch = update.mock.calls[0][0];
    expect(patch.pl.customWeeks[0].deload).toBe(true);
    expect(patch.pl.customWeeks[0].phase).toBe('deload');
    const st = patch.pl.customWeeks[0].days[0].exercises[0].sets[0];
    expect(st.sets).toBe(3); // ceil(4×0.6)
    expect(st.pct).toBeCloseTo(0.45, 2); // 0.75 × 0.6
    expect(st.rir).toBeGreaterThanOrEqual(3);
    // вторая неделя не тронута
    expect(patch.pl.customWeeks[1].deload).toBe(false);
  });

  it('E1 без упражнений — честный отказ с warning, а не «успех» (пустая заготовка)', () => {
    const update = vi.fn();
    const ctx = context('pl', update);
    // createBlank('bb') — неделя без упражнений: применять нечего
    applyBridgePayloadDispatch(payload('pri', { volumeMult: 0.5, rirShift: 0 }), ctx);
    expect(update).not.toHaveBeenCalled();
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('не применена'), 'warning');
  });

  it('E1 deload на пустой заготовке — тоже отвечает (было молчание)', () => {
    const update = vi.fn();
    const ctx = context('pl', update);
    applyBridgePayloadDispatch(payload('deload', { weeks: [1] }), ctx);
    expect(update).not.toHaveBeenCalled();
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('не применён'), 'warning');
  });

  it('E1 pri в ББ+ПЛ применяется к обоим направлениям и пишет обе области', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBlock(ctx);
    seedPLWeeks(ctx);
    ctx.program.bb!.weeks[0].sessions[0].blocks[0].sets = [
      { reps: 8, rir: 2, weight: 100, restSec: 120 },
      { reps: 8, rir: 2, weight: 100, restSec: 120 },
    ];
    applyBridgePayloadDispatch(payload('pri', { volumeMult: 0.5, rirShift: 0 }), ctx);
    // update вызывается по одному патчу на направление (частичные патчи мержатся приёмником)
    const merged: any = Object.assign({}, ...update.mock.calls.map((c) => c[0]));
    expect(merged.bb.weeks[0].sessions[0].blocks[0].sets).toHaveLength(1);
    expect(merged.pl.customWeeks[0].days[0].exercises[0].sets[0].sets).toBe(2);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('ББ + ПЛ'));
  });

  it('E1 deload с пустым weeks[] — no-op и для ББ, и для ПЛ (все недели не трогаем)', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBlock(ctx);
    seedPLWeeks(ctx);
    // Хаб шлёт weeks: [] — конкретные недели не выбраны. Пустой список не должен
    // делодить всю программу (ни ББ, ни ПЛ).
    applyBridgePayloadDispatch(payload('deload', { weeks: [], volumeMult: 0.5, rirShift: 1 }), ctx);
    expect(update).not.toHaveBeenCalled();
    expect(ctx.program.pl!.customWeeks![0].deload).toBe(false);
    const toast = String(ctx.showToast.mock.calls.at(-1)?.[0] ?? '');
    expect(toast).toContain('ББ');
    expect(toast).toContain('ПЛ');
    expect(toast).not.toContain('(ББ + ПЛ)');
    expect(toast).toContain('недели не выбраны');
  });

  it('pri с volumeSets выше текущего объёма не добавляет сеты (только сокращение)', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBlock(ctx);
    ctx.program.bb!.weeks[0].sessions[0].blocks[0].sets = Array.from({ length: 4 }, () => ({
      reps: 8,
      rir: 2,
      weight: 100,
      restSec: 120,
    }));
    applyBridgePayloadDispatch(payload('pri', { volumeMult: 1, rirShift: 0, volumeSets: 12 }), ctx);
    const patch = update.mock.calls[0][0];
    expect(patch.bb.weeks[0].sessions[0].blocks[0].sets).toHaveLength(4);
    expect(String(ctx.showToast.mock.calls.at(-1)?.[0] ?? '')).toContain('цель ≤ 12 сет/мышцу/нед');
  });

  it('pri с volumeSets=0 игнорирует абсолютную цель и работает по множителю', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBlock(ctx);
    ctx.program.bb!.weeks[0].sessions[0].blocks[0].sets = Array.from({ length: 8 }, () => ({
      reps: 8,
      rir: 2,
      weight: 100,
      restSec: 120,
    }));
    applyBridgePayloadDispatch(payload('pri', { volumeMult: 0.5, rirShift: 0, volumeSets: 0 }), ctx);
    const patch = update.mock.calls[0][0];
    expect(patch.bb.weeks[0].sessions[0].blocks[0].sets).toHaveLength(4);
    expect(String(ctx.showToast.mock.calls.at(-1)?.[0] ?? '')).not.toContain('сет/мышцу/нед');
  });

  it('volume adds one accessory block with the requested set count', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBlock(ctx);
    applyBridgePayloadDispatch(payload('volume', { sets: { shoulders: 4 } }), ctx);
    const patch = update.mock.calls[0][0];
    const blocks = patch.bb.weeks[0].sessions[0].blocks;
    const added = blocks.find((block: any) => block.muscle === 'shoulders');
    expect(added).toBeDefined();
    expect(added.sets).toHaveLength(4);
    expect(blocks.filter((block: any) => block.muscle === 'shoulders')).toHaveLength(1);
  });

  it('peak reduces sets and preserves load while setting peaking RIR', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBlock(ctx);
    ctx.program.bb!.weeks.push({ ...ctx.program.bb!.weeks[0], week: 2 });
    ctx.program.bb!.weeks[1].sessions[0].blocks[0].sets = Array.from({ length: 4 }, () => ({
      reps: 3,
      rir: 2,
      weight: 140,
      restSec: 180,
    }));
    applyBridgePayloadDispatch(payload('peak', { volumeMult: 0.5, rirTarget: 1 }), ctx);
    const patch = update.mock.calls[0][0];
    const finalWeek = patch.bb.weeks[1];
    const sets = finalWeek.sessions[0].blocks[0].sets;
    expect(finalWeek.phase).toBe('peaking');
    expect(sets).toHaveLength(2);
    expect(sets.every((set: any) => set.weight === 140 && set.rir === 1)).toBe(true);
    expect(patch.bb.weeks[0].phase).toBe('accumulation');
  });

  it('rir and tempo handlers update all sets without changing unrelated fields', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBlock(ctx);
    ctx.program.bb!.weeks[0].sessions[0].blocks[0].sets = [{ reps: 8, rir: 2, weight: 80, restSec: 90 }];
    applyBridgePayloadDispatch(payload('rir', { rirShift: 2 }), ctx);
    let patch = update.mock.calls[0][0];
    expect(patch.bb.weeks[0].sessions[0].blocks[0].sets[0]).toMatchObject({ reps: 8, weight: 80, rir: 4 });

    ctx.program = patch;
    applyBridgePayloadDispatch(payload('tempo', { label: '3-1-1-0' }), ctx);
    patch = update.mock.calls[1][0];
    expect(patch.bb.weeks[0].sessions[0].blocks[0].sets[0]).toMatchObject({ tempo: '3-1-1-0', weight: 80 });
  });

  it('methodology updates progression and malformed payload does not throw', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBlock(ctx);
    expect(() =>
      applyBridgePayloadDispatch(payload('methodology', { methodName: 'double_progression' }), ctx),
    ).not.toThrow();
    expect(update.mock.calls[0][0].bb.progression.loadStrategy).toBe('double_progression');
    expect(() => applyBridgePayloadDispatch(payload('volume', { sets: null as any }), ctx)).not.toThrow();
  });

  it('program handler принимает готовую UserProgram из «Сборки цикла»', () => {
    const ctx = context('bb');
    const built = createBlank('bb');
    built.meta.title = 'Сборка цикла ББ: тест';
    built.bb!.weeks = [{ week: 1, phase: 'accumulation', deload: false, sessions: [] } as any];
    const ok = applyBridgePayloadDispatch(payload('program', { program: built }), ctx);
    expect(ok).toBe(true);
    expect(ctx.onChange).toHaveBeenCalledWith(built);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Собранный цикл'));
  });

  it('program handler принимает готовую ARM-программу', () => {
    const ctx = context('arm');
    ctx.program = createBlank('arm');
    const built = createBlank('arm');
    built.meta.title = 'Сборка ARM-цикла: тест';
    built.arm!.weeks[0].armMetadata = { planSnapshotId: 'arm-snapshot' };
    const ok = applyBridgePayloadDispatch(payload('program', { program: built }), ctx);
    expect(ok).toBe(true);
    expect(ctx.onChange).toHaveBeenCalledWith(built);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Собранный цикл'));
  });

  it('program handler без готовой программы падает на cycleId', () => {
    const ctx = context('bb');
    const ok = applyBridgePayloadDispatch(payload('program', { id: 'cycle-01' }), ctx);
    expect(ok).toBe(true);
    expect(ctx.onChange).toHaveBeenCalled();
  });

  it('weakpoints + диагностика: упражнения попадают в custom-ПЛ неделю 1', () => {
    const ctx = context('pl');
    ctx.program = createBlank('pl');
    applyBridgePayloadDispatch(
      payload('weakpoints', {
        groups: ['chest'],
        plWeakPoints: [{ lift: 'bench', weakPoint: 'lockout', days: [1] }],
        diagnosticExerciseMap: { 'bench|barpath|forward_drift': ['Жим узким хватом'] },
        diagnosticDayMap: { 'bench|barpath|forward_drift': [3] },
      }),
      ctx,
    );
    const applied = ctx.onChange.mock.calls[0][0];
    expect(applied.pl.weakPoints).toEqual(['chest']);
    const week1 = applied.pl.customWeeks[0];
    const allNames = week1.days.flatMap((d: any) => d.exercises.map((e: any) => e.name));
    expect(allNames).toContain('Жим узким хватом');
    // «Жим узким хватом» — в указанный день 3
    expect(week1.days[2].exercises.map((e: any) => e.name)).toContain('Жим узким хватом');
    // Слабые точки дают тяжёлый + памп ассистенты из диагностики
    expect(allNames.length).toBeGreaterThan(2);
  });

  it('weakpoints + диагностика: программа из каталога циклов — упражнения пропущены с предупреждением', () => {
    const ctx = context('pl');
    const prog = createBlank('pl');
    prog.pl!.sourceCycleId = 'cycle-01';
    prog.pl!.customWeeks = undefined as any;
    ctx.program = prog;
    applyBridgePayloadDispatch(
      payload('weakpoints', {
        groups: ['back'],
        diagnosticExerciseMap: { 'bench|barpath|forward_drift': ['Жим узким хватом'] },
      }),
      ctx,
    );
    const applied = ctx.onChange.mock.calls[0][0];
    expect(applied.pl.weakPoints).toEqual(['back']);
    expect(applied.pl.customWeeks).toBeUndefined();
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('пропущены'));
  });

  it('валидация имён: несуществующие в каталоге пропускаются с тостом (без сырых строк в плане)', () => {
    const ctx = context('pl');
    ctx.program = createBlank('pl');
    applyBridgePayloadDispatch(
      payload('weakpoints', {
        groups: ['chest'],
        diagnosticExerciseMap: { 'bench|lockout': ['Жим с паузой', 'Фейковое упражнение XYZ', 'планка-самолифт'] },
      }),
      ctx,
    );
    const applied = ctx.onChange.mock.calls[0][0];
    const names = applied.pl.customWeeks[0].days.flatMap((d: any) => d.exercises.map((e: any) => e.name));
    expect(names).toContain('Жим с паузой');
    expect(names).not.toContain('Фейковое упражнение XYZ');
    expect(names).not.toContain('планка-самолифт');
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('пропущены нераспознанные'));
  });

  it('weakpoints без диагностики сохраняет прежнее поведение (только группы)', () => {
    const ctx = context('pl');
    ctx.program = createBlank('pl');
    applyBridgePayloadDispatch(payload('weakpoints', { groups: ['legs'] }), ctx);
    const applied = ctx.onChange.mock.calls[0][0];
    expect(applied.pl.weakPoints).toEqual(['legs']);
    expect(ctx.showToast).toHaveBeenCalledWith('🔗 Слабые группы: legs');
  });

  it('P5: diagnosticProtocolMap — вставляется показанный протокол, не фикс', () => {
    const ctx = context('pl');
    ctx.program = createBlank('pl');
    applyBridgePayloadDispatch(
      payload('weakpoints', {
        groups: ['chest'],
        diagnosticExerciseMap: { 'bench|lockout': ['Жим с паузой'] },
        diagnosticProtocolMap: { 'Жим с паузой': { pct: 0.7, reps: 8, sets: 4, rir: 1 } },
      }),
      ctx,
    );
    const applied = ctx.onChange.mock.calls[0][0];
    const ex = applied.pl.customWeeks[0].days
      .flatMap((d: any) => d.exercises)
      .find((e: any) => e.name === 'Жим с паузой');
    expect(ex).toBeTruthy();
    expect(ex.sets[0]).toMatchObject({ pct: 0.7, reps: 8, sets: 4, rir: 1 });
  });

  it('P5: битая protocol-карта и мусорные числа — fallback 3×10@60% RIR2', () => {
    const ctx = context('pl');
    ctx.program = createBlank('pl');
    applyBridgePayloadDispatch(
      payload('weakpoints', {
        groups: [],
        diagnosticExerciseMap: { 'bench|lockout': ['Жим узким хватом'] },
        diagnosticProtocolMap: { 'Жим узким хватом': { pct: NaN, reps: 999, sets: -2, rir: 'x' } },
      }),
      ctx,
    );
    const applied = ctx.onChange.mock.calls[0][0];
    const ex = applied.pl.customWeeks[0].days
      .flatMap((d: any) => d.exercises)
      .find((e: any) => e.name === 'Жим узким хватом');
    expect(ex).toBeTruthy();
    // NaN→дефолт, выход за границы→кламп (reps ≤30, sets ≥1): ничего не бросает
    expect(ex.sets[0]).toMatchObject({ pct: 0.6, reps: 30, sets: 1, rir: 2 });
  });

  it('P2/P4: weakSide +1 унилатеральному, redBlocked стопает вставку', () => {
    const ctx = context('pl');
    ctx.program = createBlank('pl');
    applyBridgePayloadDispatch(
      payload('weakpoints', {
        groups: [],
        diagnosticExerciseMap: { 'bench|barpath|asymmetric': ['Жим гантелей лёжа'] },
        diagnosticWeakSide: 'right',
      }),
      ctx,
    );
    const applied = ctx.onChange.mock.calls[0][0];
    const ex = applied.pl.customWeeks[0].days
      .flatMap((d: any) => d.exercises)
      .find((e: any) => String(e.name).startsWith('Жим гантелей лёжа'));
    expect(ex).toBeTruthy();
    expect(ex.name).toContain('правая');
    expect(ex.sets[0].sets).toBe(4);

    const ctx2 = context('pl');
    ctx2.program = createBlank('pl');
    applyBridgePayloadDispatch(
      payload('weakpoints', {
        groups: ['chest'],
        diagnosticExerciseMap: { 'bench|lockout': ['Жим с паузой'] },
        redBlocked: true,
      }),
      ctx2,
    );
    const applied2 = ctx2.onChange.mock.calls[0][0];
    const names2 = applied2.pl.customWeeks[0].days.flatMap((d: any) => d.exercises.map((e: any) => e.name));
    expect(names2).not.toContain('Стоп-упражнение');
    expect(ctx2.showToast).toHaveBeenCalledWith(expect.stringContaining('red-flag'));
  });
});

describe('annual_block bridge (блок года → редактор → обратно)', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  const CYCLE_ID = LMS_CYCLES[0]?.meta.id ?? 'cycle-01';
  const macro: Macrocycle = {
    blocks: [{ phase: 'endurance', weeks: 6, weekOffset: 1, kind: 'SRC', cycleId: CYCLE_ID, description: 'Тест' }],
    totalWeeks: 6,
    rationale: [],
  };

  it('annual_block с программой: загружает в редактор и ставит pending-ссылку', () => {
    const ctx = context('bb');
    const prog = createBlank('bb');
    prog.meta.title = 'Блок для правки';
    const ok = applyBridgePayloadDispatch(payload('annual_block', { blockKey: 'blk-1', program: prog }), ctx);
    expect(ok).toBe(true);
    expect(ctx.onChange).toHaveBeenCalledWith(prog);
    expect(getPendingAnnualBlock()?.blockKey).toBe('blk-1');
    expect(getPendingAnnualBlock()?.programId).toBe(prog.meta.id);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('вернутся в блок'));
  });

  it('annual_block принимает ARM-программу без преобразования в BB', () => {
    const ctx = context('arm');
    const prog = createBlank('arm');
    prog.meta.title = 'ARM-блок для правки';
    prog.arm!.weeks[0].armMetadata = { planSnapshotId: 'arm-snapshot' };
    const ok = applyBridgePayloadDispatch(payload('annual_block', { blockKey: 'arm-blk', program: prog }), ctx);
    expect(ok).toBe(true);
    expect(ctx.onChange).toHaveBeenCalledWith(prog);
    expect(getPendingAnnualBlock()?.blockKey).toBe('arm-blk');
  });

  it('annual_block без программы: предупреждение, pending не ставится', () => {
    const ctx = context('bb');
    const ok = applyBridgePayloadDispatch(payload('annual_block', { blockKey: 'blk-1' }), ctx);
    expect(ok).toBe(true);
    expect(ctx.onChange).not.toHaveBeenCalled();
    expect(getPendingAnnualBlock()).toBeNull();
  });

  it('completeAnnualBlockImport: сохранение программы возвращает её в блок года', () => {
    const plan = annualPlanFromMacro(macro);
    const built = buildAnnualBlock(plan.blocks[0], plan, macro, { daysPerWeek: 4 });
    saveAnnualTrainingPlan({ ...plan, blocks: [built] });
    localStorage.setItem(ANNUAL_BLOCK_PENDING_KEY, JSON.stringify({ blockKey: built.ref.blockKey, ts: 1 }));
    const prog = createBlank('bb');
    prog.meta.title = 'Отредактировано в редакторе';
    prog.bb!.weeks = built.result!.weeks;
    const done = completeAnnualBlockImport(prog);
    expect(done).toBe(true);
    expect(getPendingAnnualBlock()).toBeNull();
    const stored = loadAnnualTrainingPlan();
    expect(stored!.blocks[0].status).toBe('built');
    expect(stored!.blocks[0].result!.program?.meta.title).toBe('Отредактировано в редакторе');
  });

  it('completeAnnualBlockImport без pending → false, план не трогается', () => {
    const plan = annualPlanFromMacro(macro);
    const built = buildAnnualBlock(plan.blocks[0], plan, macro, { daysPerWeek: 4 });
    saveAnnualTrainingPlan({ ...plan, blocks: [built] });
    expect(completeAnnualBlockImport(createBlank('bb'))).toBe(false);
    expect(loadAnnualTrainingPlan()!.blocks[0].result!.program?.meta.title).not.toBe('x');
  });

  it('completeAnnualBlockImport отклоняет pending для другой программы', () => {
    const plan = annualPlanFromMacro(macro);
    const built = buildAnnualBlock(plan.blocks[0], plan, macro, { daysPerWeek: 4 });
    saveAnnualTrainingPlan({ ...plan, blocks: [built] });
    localStorage.setItem(
      ANNUAL_BLOCK_PENDING_KEY,
      JSON.stringify({ blockKey: built.ref.blockKey, programId: 'other-program', ts: Date.now() }),
    );
    const prog = createBlank('bb');
    prog.meta.title = 'Не та программа';
    expect(completeAnnualBlockImport(prog)).toBe(false);
    expect(getPendingAnnualBlock()).toBeNull();
    expect(loadAnnualTrainingPlan()!.blocks[0].result!.program?.meta.title).not.toBe('Не та программа');
  });

  it('completeAnnualBlockImport без годового плана → false', () => {
    localStorage.setItem(ANNUAL_BLOCK_PENDING_KEY, JSON.stringify({ blockKey: 'missing-block', ts: Date.now() }));
    expect(completeAnnualBlockImport(createBlank('bb'))).toBe(false);
    expect(getPendingAnnualBlock()).toBeNull();
  });
});

describe('planner bridge — cardio/design/limiter handlers', () => {
  const CYCLE_KEY = 'he_cardio_cycles';
  const ACTIVE_KEY = 'he_active_cardio_cycle';

  beforeEach(() => {
    try {
      localStorage.removeItem(CYCLE_KEY);
      localStorage.removeItem(ACTIVE_KEY);
      localStorage.removeItem(CARDIO_KCAL_NOTE_KEY);
    } catch {
      /* ignore */
    }
  });

  it('cardio: активный цикл → заметка в localStorage + toast с ккал/нед', () => {
    const c = buildCardioCycle({ goal: 'cut', totalWeeks: 8, id: 'cc-nut' });
    saveCardioCycle(c);
    setActiveCardioCycle(c);
    const ctx = context('bb');
    expect(applyBridgePayloadDispatch(payload('cardio', {}), ctx)).toBe(true);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('ккал/нед'));
    const note = JSON.parse(localStorage.getItem(CARDIO_KCAL_NOTE_KEY) ?? 'null');
    expect(note?.cycleId).toBe('cc-nut');
    expect(note?.avgKcalPerWeek).toBeGreaterThan(0);
  });

  it('cardio: по cycleId из payload', () => {
    const c = buildCardioCycle({ goal: 'health', totalWeeks: 4, id: 'cc-nut2' });
    saveCardioCycle(c);
    const ctx = context('bb');
    applyBridgePayloadDispatch(payload('cardio', { cycleId: 'cc-nut2' }), ctx);
    const note = JSON.parse(localStorage.getItem(CARDIO_KCAL_NOTE_KEY) ?? 'null');
    expect(note?.cycleId).toBe('cc-nut2');
  });

  it('cardio: без цикла → предупреждение, заметка не пишется', () => {
    const ctx = context('bb');
    expect(applyBridgePayloadDispatch(payload('cardio', {}), ctx)).toBe(true);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('не найден'));
    expect(localStorage.getItem(CARDIO_KCAL_NOTE_KEY)).toBeNull();
  });

  it('design: переразметка существующих bb-недель + meta.designRef', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBlock(ctx);
    const design = {
      id: 'design-1',
      name: 'Мой макроцикл',
      totalWeeks: 8,
      sport: 'bodybuilding',
      goal: 'hypertrophy',
      createdAt: '2026-08-18',
      updatedAt: '2026-08-18',
      blocks: [
        { id: 'b1', phaseKey: 'accumulation_hypertrophy', startWeek: 1, endWeek: 4, notes: '' },
        { id: 'b2', phaseKey: 'peaking', startWeek: 5, endWeek: 8, notes: '' },
      ],
    } as any;
    expect(applyBridgePayloadDispatch(payload('design', { design, fillExercises: false }), ctx)).toBe(true);
    const patch = update.mock.calls[0][0];
    expect(patch.bb.weeks).toBeDefined();
    expect(patch.bb.weeks[0].phase).toBe('accumulation');
    expect(patch.bb.weeks[0].deload).toBe(false);
    expect(patch.meta.designRef).toEqual(linkDesignToProgram(ctx.program, design).meta.designRef);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('привязан'));
  });

  it('design: новая программа из дизайна получает designRef', () => {
    const ctx = context('bb');
    (ctx.program as any).bb = undefined;
    const design = {
      id: 'design-2',
      name: 'Год',
      totalWeeks: 52,
      sport: 'bodybuilding',
      goal: 'hypertrophy',
      createdAt: '2026-08-18',
      updatedAt: '2026-08-18',
      blocks: [{ id: 'b1', phaseKey: 'accumulation_hypertrophy', startWeek: 1, endWeek: 52, notes: '' }],
    } as any;
    expect(applyBridgePayloadDispatch(payload('design', { design, fillExercises: false }), ctx)).toBe(true);
    const created = ctx.onChange.mock.calls[0][0];
    expect(created.meta.title).toBe('Год (дизайн)');
    expect(created.meta.designRef).toEqual({ id: 'design-2', name: 'Год', hash: designFingerprint(design) });
  });

  it('limiter: добавляет выбранные упражнения с категорийным протоколом в custom-ПЛ', () => {
    const onChange = vi.fn();
    const ctx: BridgeCtx = {
      program: createBlank('pl'),
      dir: 'pl',
      update: vi.fn(),
      onChange,
      showToast: vi.fn(),
      tprofile: {} as BridgeCtx['tprofile'],
    };
    const limiterData = {
      limiterExerciseMap: { 'squat|speed_strength|speed_squat_start': ['Присед на ящик (box squat)'] },
      limiterProtocolMap: {
        'squat|speed_strength|speed_squat_start': {
          protocol: { sets: 8, reps: 2, pct: 0.55, rir: 3 },
          category: 'speed_strength',
        },
      },
      limiterDayMap: { 'squat|speed_strength|speed_squat_start': [1] },
    };
    expect(applyBridgePayloadDispatch(payload('limiter', limiterData), ctx)).toBe(true);
    expect(onChange).toHaveBeenCalled();
    const patched = onChange.mock.calls[0][0];
    const ex = patched.pl.customWeeks[0].days[0].exercises.find((e: any) => e.name === 'Присед на ящик (box squat)');
    expect(ex).toBeTruthy();
    expect(ex.sets[0]).toMatchObject({ pct: 0.55, reps: 2, sets: 8, rir: 3 });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Лимитирующие факторы'));
  });

  it('limiter: без customWeeks — предупреждение, без падения', () => {
    const ctx: BridgeCtx = {
      program: createBlank('pl'),
      dir: 'pl',
      update: vi.fn(),
      onChange: vi.fn(),
      showToast: vi.fn(),
      tprofile: {} as BridgeCtx['tprofile'],
    };
    (ctx.program as any).pl = { ...ctx.program.pl, customWeeks: [] };
    const limiterData = {
      limiterExerciseMap: { 'squat|speed_strength|speed_squat_start': ['Присед на ящик (box squat)'] },
      limiterProtocolMap: {
        'squat|speed_strength|speed_squat_start': {
          protocol: { sets: 8, reps: 2, pct: 0.55, rir: 3 },
          category: 'speed_strength',
        },
      },
    };
    expect(() => applyBridgePayloadDispatch(payload('limiter', limiterData), ctx)).not.toThrow();
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('пропущены'), 'warning');
  });

  it('limiter: повторная отправка не дублирует упражнение в дне (dedup)', () => {
    const onChange = vi.fn();
    const ctx: BridgeCtx = {
      program: createBlank('pl'),
      dir: 'pl',
      update: vi.fn(),
      onChange,
      showToast: vi.fn(),
      tprofile: {} as BridgeCtx['tprofile'],
    };
    const limiterData = {
      limiterExerciseMap: {
        'squat|speed_strength|speed_squat_start': ['Присед на ящик (box squat)', 'Присед на ящик (box squat)'],
      },
      limiterProtocolMap: {
        'squat|speed_strength|speed_squat_start': {
          protocol: { sets: 8, reps: 2, pct: 0.55, rir: 3 },
          category: 'speed_strength',
        },
      },
      limiterDayMap: { 'squat|speed_strength|speed_squat_start': [1, 1] },
    };
    applyBridgePayloadDispatch(payload('limiter', limiterData), ctx);
    const patched = onChange.mock.calls[0][0];
    const day0 = patched.pl.customWeeks[0].days[0];
    expect(day0.exercises.filter((e: any) => e.name === 'Присед на ящик (box squat)').length).toBeLessThanOrEqual(1);
  });
});

describe('planner bridge — limiter: протокольные ключи с датой (P1)', () => {
  const PROTOCOL = { sets: 3, reps: 8, pct: 0.6, rir: 2 };
  const EXERCISES = [
    'Присед на ящик (box squat)',
    'Шаги с резинкой в стороны (lateral band walk)',
    'Изометрия у стены (wall sit)',
  ];

  function datedPayload(
    byDate: Record<string, string[]>,
    protocol: { sets: number; reps: number; pct: number; rir: number; holdSec?: number } = PROTOCOL,
  ) {
    const limiterExerciseMap: Record<string, string[]> = {};
    const limiterProtocolMap: Record<string, { protocol: typeof protocol; category: string }> = {};
    const limiterDayMap: Record<string, number[]> = {};
    Object.entries(byDate).forEach(([date, names], dateIdx) => {
      names.forEach((name, exIdx) => {
        const key = `knee|protocol|knee_control_prehab|${exIdx}|${date}`;
        limiterExerciseMap[key] = [name];
        limiterProtocolMap[key] = { protocol: { ...protocol }, category: 'protocol' };
        // Старая семантика (позиция в 7-дневке) — ветка с датой её не использует.
        limiterDayMap[key] = [(dateIdx % 3) * 2 + 2];
      });
    });
    return { limiterExerciseMap, limiterProtocolMap, limiterDayMap };
  }

  function plCtx(program = createBlank('pl')) {
    const onChange = vi.fn();
    const showToast = vi.fn();
    const ctx: BridgeCtx = {
      program,
      dir: 'pl',
      update: vi.fn(),
      onChange,
      showToast,
      tprofile: {} as BridgeCtx['tprofile'],
    };
    return { ctx, onChange, showToast };
  }

  it('createBlank(pl) 1 неделя: даты Пн/Ср/Пт двух недель × 3 упр → все 3 дня получают упражнения', () => {
    const dates = ['2026-12-28', '2026-12-30', '2027-01-01', '2027-01-04', '2027-01-06', '2027-01-08'];
    const byDate: Record<string, string[]> = {};
    for (const d of dates) byDate[d] = EXERCISES;
    const { ctx, onChange, showToast } = plCtx();
    expect(applyBridgePayloadDispatch(payload('limiter', datedPayload(byDate)), ctx)).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
    const days = onChange.mock.calls[0][0].pl.customWeeks[0].days;
    expect(days).toHaveLength(3);
    days.forEach((day: any) => {
      const named = day.exercises.filter((e: any) => typeof e.name === 'string' && e.name.length > 0);
      expect(named.map((e: any) => e.name)).toEqual(EXERCISES);
      expect(named[0].sets[0]).toMatchObject(PROTOCOL);
    });
    const toast = String(showToast.mock.calls.at(-1)?.[0] ?? '');
    expect(toast).toContain('добавлено упражнений — 9');
  });

  it('custom PL на 4 недели: даты ложатся по неделям (weekOrdinal) и дням (dayOfWeek/порядок дат)', () => {
    const program = createBlank('pl');
    const base = program.pl!.customWeeks![0];
    const daysWithDow = base.days.map((d, i) => ({ ...d, dayOfWeek: [0, 2, 4][i] }));
    program.pl!.customWeeks = [1, 2, 3, 4].map((week) => ({
      ...base,
      week,
      days: daysWithDow.map((d) => ({ ...d, exercises: [...d.exercises] })),
    }));
    const byDate: Record<string, string[]> = {
      '2026-12-28': ['Ex wk1 mon'],
      '2026-12-30': ['Ex wk1 wed'],
      '2027-01-04': ['Ex wk2 mon'],
      '2027-01-05': ['Ex wk2 tue'],
      '2027-01-11': ['Ex wk3 mon'],
      '2027-01-18': ['Ex wk4 mon'],
    };
    const { ctx, onChange } = plCtx(program);
    applyBridgePayloadDispatch(payload('limiter', datedPayload(byDate)), ctx);
    expect(onChange).toHaveBeenCalledTimes(1);
    const weeks = onChange.mock.calls[0][0].pl.customWeeks;
    const namesOf = (w: number, d: number): string[] =>
      weeks[w].days[d].exercises.map((e: any) => e.name).filter((n: string) => n.length > 0);
    expect(namesOf(0, 0)).toContain('Ex wk1 mon');
    expect(namesOf(0, 1)).toContain('Ex wk1 wed');
    expect(namesOf(0, 2)).toEqual([]);
    expect(namesOf(1, 0)).toContain('Ex wk2 mon');
    // вт нет в dayOfWeek [0,2,4] → fallback: порядковый номер даты в неделе (ordinal 1 → день 2)
    expect(namesOf(1, 1)).toContain('Ex wk2 tue');
    expect(namesOf(2, 0)).toContain('Ex wk3 mon');
    expect(namesOf(3, 0)).toContain('Ex wk4 mon');
    expect(namesOf(1, 2)).toEqual([]);
    expect(namesOf(2, 1)).toEqual([]);
    expect(namesOf(3, 1)).toEqual([]);
  });

  it('дедуп: повторный apply того же протокола не дублирует и не вызывает onChange', () => {
    const data = datedPayload({ '2026-12-28': ['Присед на ящик (box squat)'] });
    const first = plCtx();
    applyBridgePayloadDispatch(payload('limiter', data), first.ctx);
    expect(first.onChange).toHaveBeenCalledTimes(1);
    const patched = first.onChange.mock.calls[0][0];
    const countIn = (prog: any): number =>
      prog.pl.customWeeks[0].days.flatMap((d: any) =>
        d.exercises.filter((e: any) => e.name === 'Присед на ящик (box squat)'),
      ).length;
    expect(countIn(patched)).toBe(1);
    const second = plCtx(patched);
    applyBridgePayloadDispatch(payload('limiter', data), second.ctx);
    expect(second.onChange).not.toHaveBeenCalled();
    expect(String(second.showToast.mock.calls.at(-1)?.[0] ?? '')).toContain('уже были в плане');
    expect(countIn(second.ctx.program)).toBe(1);
  });

  it('ББ-план без ПЛ: limiter не добавляет упражнения — честный warning и без onChange', () => {
    const ctx = context('bb');
    applyBridgePayloadDispatch(payload('limiter', datedPayload({ '2026-12-28': ['Присед на ящик (box squat)'] })), ctx);
    expect(ctx.onChange).not.toHaveBeenCalled();
    expect(ctx.showToast).toHaveBeenCalledWith(
      expect.stringContaining('в ББ-плане упражнения не добавляются'),
      'warning',
    );
  });

  it('легаси-ключ без даты: dayMap [2] → день 2 недели 0, выход за диапазон клампится в день 1', () => {
    const { ctx, onChange } = plCtx();
    const data = {
      limiterExerciseMap: {
        'squat|speed_strength|speed_squat_start': ['Присед на ящик (box squat)'],
        'bench|partial_amplitude|partial_bench_lockout': ['Дожим с 3 см'],
      },
      limiterProtocolMap: {
        'squat|speed_strength|speed_squat_start': {
          protocol: { sets: 8, reps: 2, pct: 0.55, rir: 3 },
          category: 'speed_strength',
        },
        'bench|partial_amplitude|partial_bench_lockout': {
          protocol: { sets: 4, reps: 3, pct: 0.8, rir: 1 },
          category: 'partial_amplitude',
        },
      },
      limiterDayMap: {
        'squat|speed_strength|speed_squat_start': [2],
        'bench|partial_amplitude|partial_bench_lockout': [9],
      },
    };
    applyBridgePayloadDispatch(payload('limiter', data), ctx);
    expect(onChange).toHaveBeenCalledTimes(1);
    const days = onChange.mock.calls[0][0].pl.customWeeks[0].days;
    const day0Names = days[0].exercises.map((e: any) => e.name);
    const day1Names = days[1].exercises.map((e: any) => e.name);
    expect(day1Names).toContain('Присед на ящик (box squat)');
    expect(day0Names).not.toContain('Присед на ящик (box squat)');
    expect(day0Names).toContain('Дожим с 3 см');
    expect(day1Names).not.toContain('Дожим с 3 см');
  });

  it('holdSec в протоколе → reps=1 (изометрия) в датовой ветке', () => {
    const data = datedPayload(
      { '2026-12-28': ['Изометрия у стены (wall sit)'] },
      { sets: 3, reps: 20, pct: 0, rir: 2, holdSec: 20 },
    );
    const { ctx, onChange } = plCtx();
    applyBridgePayloadDispatch(payload('limiter', data), ctx);
    expect(onChange).toHaveBeenCalledTimes(1);
    const day0 = onChange.mock.calls[0][0].pl.customWeeks[0].days[0];
    const ex = day0.exercises.find((e: any) => e.name === 'Изометрия у стены (wall sit)');
    expect(ex).toBeTruthy();
    expect(ex.sets[0]).toMatchObject({ sets: 3, reps: 1, pct: 0, rir: 2 });
  });
});

describe('planner bridge bb_nutrition handler (ББ-план → питание, Фаза 4.25)', () => {
  const NKEY = 'he_bb_nutrition_note';
  beforeEach(() => {
    try {
      localStorage.removeItem(NKEY);
    } catch {
      /* ignore */
    }
  });

  it('bb_nutrition: пишет заметку калоража/белка/трен-дней/объёма + toast', () => {
    const ctx = context('bb');
    expect(
      applyBridgePayloadDispatch(
        payload('bb_nutrition', { kcal: 2900, proteinG: 180, trainDays: [1, 3, 5], weeklySets: 44, splitId: 'ppl_6' }),
        ctx,
      ),
    ).toBe(true);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('передан в питание'));
    const note = JSON.parse(localStorage.getItem(NKEY) ?? 'null');
    expect(note?.kcal).toBe(2900);
    expect(note?.trainDays).toEqual([1, 3, 5]);
    expect(note?.weeklySets).toBe(44);
    expect(note?.text).toContain('ккал/день');
  });

  it('bb_nutrition: без данных — всё равно пишет заметку (нет падения)', () => {
    const ctx = context('bb');
    expect(applyBridgePayloadDispatch(payload('bb_nutrition', {}), ctx)).toBe(true);
    expect(localStorage.getItem(NKEY)).not.toBeNull();
  });
});
