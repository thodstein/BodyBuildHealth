/**
 * planner-bridge-audit-fixes.test.ts — регрессии моста ручного планировщика:
 * идемпотентность делода (BB/PL/Hybrid), совместимость с тумблером редактора
 * (deloadApplied), валидные блоки volume и сохранение объёма в рантайме.
 */
import { describe, expect, it, vi } from 'vitest';
import { applyBridgePayloadDispatch, type BridgeCtx } from '../planner-bridge-handlers';
import type { PlannerApply } from '../planner-bridge';
import { createBlank, getProgramBlockingIssue, validateProgram } from '../../../../engines/user-program/program-store';
import { applyDeloadProtocol, withPhaseFlags } from '../program-editor-logic';
import { buildManualRuntimePayload } from '../../../../engines/user-program/program-runtime';
import { EXERCISE_CATALOG } from '../../../../core/exercise-catalog';
import type { UserBlock, UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';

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
    program: createBlank(dir as 'bb' | 'pl' | 'hybrid'),
    dir,
    update,
    onChange: vi.fn(),
    showToast: vi.fn(),
    tprofile: {} as BridgeCtx['tprofile'],
  };
}

function makeBlock(sets = 4): UserBlock {
  return {
    id: 'block-1',
    type: 'compound',
    exerciseName: 'Жим штанги лёжа',
    muscle: 'chest',
    role: 'primary',
    sets: Array.from({ length: sets }, () => ({ reps: 8, rir: 2, weight: 100, restSec: 120 })),
  };
}

function seedBbWeek(ctx: BridgeCtx, sets = 4): void {
  ctx.program.meta.weeks = 1;
  ctx.program.meta.daysPerWeek = 1;
  ctx.program.bb!.weeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [{ id: 'session-1', name: 'День 1', focus: 'chest', blocks: [makeBlock(sets)] }],
    },
  ];
}

function seedPlWeeks(ctx: BridgeCtx, count = 2): void {
  ctx.program.pl = {
    ...ctx.program.pl!,
    customWeeks: Array.from({ length: count }, (_, i) => ({
      week: i + 1,
      phase: 'accumulation' as const,
      deload: false,
      days: [
        {
          name: 'День 1',
          exercises: [
            {
              name: 'Жим лёжа',
              lift: 'bench' as const,
              sets: [{ pct: 0.75, reps: 5, sets: 4, rir: 2 }],
            },
          ],
        },
      ],
    })),
  };
}

/** Повторяет updateWeek из редактора ББ: делод-протокол ровно один раз (deloadApplied). */
function toggleWeekDeloadInEditor(week: UserWeek, deload: boolean): UserWeek {
  const phaseFlags = withPhaseFlags(week, { deload });
  const wasDeload = week.deload || week.phase === 'deload';
  let next: UserWeek = { ...week, ...phaseFlags };
  if (!wasDeload && phaseFlags.deload === true && !week.deloadApplied) {
    next = {
      ...next,
      deloadApplied: true,
      sessions: next.sessions.map((s) => ({ ...s, blocks: applyDeloadProtocol(s.blocks ?? []) })),
    };
  }
  return next;
}

describe('bridge deload — идемпотентность и deloadApplied', () => {
  it('BB: двойной вызов не режет подходы/вес второй раз', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBbWeek(ctx, 4);
    applyBridgePayloadDispatch(payload('deload', { weeks: [1] }), ctx);
    expect(update).toHaveBeenCalledTimes(1);
    const patch = update.mock.calls[0][0];
    const first = patch.bb.weeks[0];
    expect(first).toMatchObject({ phase: 'deload', deload: true, deloadApplied: true });
    expect(first.sessions[0].blocks[0].sets).toHaveLength(3);
    expect(first.sessions[0].blocks[0].sets[0].weight).toBe(60);

    ctx.program = { ...ctx.program, ...patch };
    applyBridgePayloadDispatch(payload('deload', { weeks: [1] }), ctx);
    expect(update).toHaveBeenCalledTimes(1);
    const week = ctx.program.bb!.weeks[0];
    expect(week.sessions[0].blocks[0].sets).toHaveLength(3);
    expect(week.sessions[0].blocks[0].sets[0].weight).toBe(60);
    expect(String(ctx.showToast.mock.calls.at(-1)?.[0] ?? '')).toContain('уже в делоде');
  });

  it('BB: тумблер deload off/on в логике редактора не режет подходы повторно', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBbWeek(ctx, 4);
    applyBridgePayloadDispatch(payload('deload', { weeks: [1] }), ctx);
    const patch = update.mock.calls[0][0];
    const week = patch.bb.weeks[0];
    expect(week.deloadApplied).toBe(true);

    const off = toggleWeekDeloadInEditor(week, false);
    expect(off.deload).toBe(false);
    const on = toggleWeekDeloadInEditor(off, true);
    expect(on.deload).toBe(true);
    expect(on.phase).toBe('deload');
    expect(on.sessions[0].blocks[0].sets).toHaveLength(3);
    expect(on.sessions[0].blocks[0].sets[0].weight).toBe(60);
  });

  it('PL: двойной вызов не режет sets/pct второй раз', () => {
    const update = vi.fn();
    const ctx = context('pl', update);
    seedPlWeeks(ctx, 2);
    applyBridgePayloadDispatch(payload('deload', { weeks: [1] }), ctx);
    expect(update).toHaveBeenCalledTimes(1);
    const patch = update.mock.calls[0][0];
    const first = patch.pl.customWeeks[0];
    expect(first).toMatchObject({ phase: 'deload', deload: true, deloadApplied: true });
    expect(first.days[0].exercises[0].sets[0].sets).toBe(3);
    expect(first.days[0].exercises[0].sets[0].pct).toBeCloseTo(0.45, 2);
    expect(patch.pl.customWeeks[1].deload).toBe(false);

    ctx.program = { ...ctx.program, ...patch };
    applyBridgePayloadDispatch(payload('deload', { weeks: [1] }), ctx);
    expect(update).toHaveBeenCalledTimes(1);
    const st = ctx.program.pl!.customWeeks![0].days[0].exercises[0].sets[0];
    expect(st.sets).toBe(3);
    expect(st.pct).toBeCloseTo(0.45, 2);
    expect(String(ctx.showToast.mock.calls.at(-1)?.[0] ?? '')).toContain('уже в делоде');
  });

  it('PL: делод с пустым weeks[] — no-op (не делодит все недели), явная [2] меняет только 2', () => {
    const emptyUpdate = vi.fn();
    const emptyCtx = context('pl', emptyUpdate);
    seedPlWeeks(emptyCtx, 8);
    applyBridgePayloadDispatch(payload('deload', { weeks: [] }), emptyCtx);
    expect(emptyUpdate).not.toHaveBeenCalled();
    for (const w of emptyCtx.program.pl!.customWeeks!) {
      expect(w.deload).toBe(false);
      expect(w.phase).toBe('accumulation');
      expect(w.days[0].exercises[0].sets[0]).toMatchObject({ sets: 4, pct: 0.75 });
    }
    expect(String(emptyCtx.showToast.mock.calls.at(-1)?.[0] ?? '')).toContain('недели не выбраны');

    const update = vi.fn();
    const ctx = context('pl', update);
    seedPlWeeks(ctx, 8);
    applyBridgePayloadDispatch(payload('deload', { weeks: [2] }), ctx);
    expect(update).toHaveBeenCalledTimes(1);
    const patch = update.mock.calls[0][0];
    patch.pl.customWeeks.forEach((w: any, idx: number) => {
      const st = w.days[0].exercises[0].sets[0];
      if (idx === 1) {
        expect(w).toMatchObject({ week: 2, phase: 'deload', deload: true, deloadApplied: true });
        expect(st.sets).toBe(3);
        expect(st.pct).toBeCloseTo(0.45, 2);
      } else {
        expect(w.deload).toBe(false);
        expect(w.phase).toBe('accumulation');
        expect(st).toMatchObject({ sets: 4, pct: 0.75 });
      }
    });
  });

  it('Hybrid: делод применяется к bbWeeks с deloadApplied и weeksOverride = длине', () => {
    const update = vi.fn();
    const ctx = context('hybrid', update);
    ctx.program.meta.weeks = 1;
    ctx.program.hybrid!.bbWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [{ id: 'session-1', name: 'День 1', focus: 'chest', blocks: [makeBlock(4)] }],
      },
    ];
    ctx.program.hybrid!.weeksOverride = 1;
    applyBridgePayloadDispatch(payload('deload', { weeks: [1] }), ctx);
    expect(update).toHaveBeenCalledTimes(1);
    const patch = update.mock.calls[0][0];
    expect(patch.hybrid.bbWeeks[0]).toMatchObject({
      phase: 'deload',
      deload: true,
      deloadApplied: true,
    });
    expect(patch.hybrid.bbWeeks[0].sessions[0].blocks[0].sets).toHaveLength(3);
    expect(patch.hybrid.weeksOverride).toBe(patch.hybrid.bbWeeks.length);
    expect(patch.meta.weeks).toBe(patch.hybrid.bbWeeks.length);
  });
});

describe('bridge peak — флаги deload и идемпотентность taper', () => {
  it('peak на последней deload-неделе → phase peaking, deload=false; повторный вызов не режет сеты', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBbWeek(ctx, 4);
    ctx.program.bb!.weeks[0] = {
      ...ctx.program.bb!.weeks[0],
      phase: 'deload',
      deload: true,
      deloadApplied: true,
    };
    ctx.program.bb!.weeks[0].sessions[0].blocks.push({
      id: 'empty-block',
      type: 'isolation',
      exerciseName: 'Разводка',
      muscle: 'chest',
      role: 'accessory',
      sets: [],
    });
    applyBridgePayloadDispatch(payload('peak', { volumeMult: 0.5, rirTarget: 1 }), ctx);
    expect(update).toHaveBeenCalledTimes(1);
    const patch = update.mock.calls[0][0];
    const week = patch.bb.weeks[0];
    expect(week.phase).toBe('peaking');
    expect(week.deload).toBe(false);
    expect(week.taperApplied).toBe(true);
    expect(week.deloadApplied).toBeUndefined();
    expect(week.sessions[0].blocks[0].sets).toHaveLength(2);
    expect(week.sessions[0].blocks[0].sets.every((s: any) => s.rir === 1)).toBe(true);
    expect(week.sessions[0].blocks[1].sets).toEqual([]);

    ctx.program = { ...ctx.program, ...patch };
    applyBridgePayloadDispatch(payload('peak', { volumeMult: 0.5, rirTarget: 1 }), ctx);
    expect(update).toHaveBeenCalledTimes(2);
    const patch2 = update.mock.calls[1][0];
    const week2 = patch2.bb.weeks[0];
    expect(week2.phase).toBe('peaking');
    expect(week2.deload).toBe(false);
    expect(week2.deloadApplied).toBeUndefined();
    expect(week2.sessions[0].blocks[0].sets).toHaveLength(2);
    expect(week2.sessions[0].blocks[1].sets).toEqual([]);
  });
});

describe('bridge volume — валидные каталожные блоки, рантайм не теряет объём', () => {
  it('volume создаёт именованный каталожный блок, проходит validateProgram и попадает в runtime', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBbWeek(ctx, 2);
    applyBridgePayloadDispatch(payload('volume', { sets: { shoulders: 4 } }), ctx);
    expect(update).toHaveBeenCalledTimes(1);
    const patch = update.mock.calls[0][0];
    const added = patch.bb.weeks[0].sessions[0].blocks.find((b: UserBlock) => b.muscle === 'shoulders');
    expect(added).toBeDefined();
    expect(added.sets).toHaveLength(4);
    expect(added.exerciseName.trim().length).toBeGreaterThan(0);
    expect(EXERCISE_CATALOG.some((e) => e.name === added.exerciseName)).toBe(true);

    const program: UserProgram = { ...ctx.program, ...patch };
    expect(validateProgram(program).filter((i) => i.level === 'error')).toEqual([]);
    expect(getProgramBlockingIssue(program)).toBeUndefined();

    const runtime = buildManualRuntimePayload(program);
    expect(runtime.ok).toBe(true);
    if (runtime.ok) {
      const names = runtime.payload.days[0]?.exercises.map((e) => e.name) ?? [];
      expect(names).toContain(added.exerciseName);
    }
  });

  it('неизвестная мышца не создаёт безымянный/невалидный блок', () => {
    const update = vi.fn();
    const ctx = context('bb', update);
    seedBbWeek(ctx, 2);
    applyBridgePayloadDispatch(payload('volume', { sets: { unknown_group_xyz: 3 } }), ctx);
    const patch = update.mock.calls[0][0];
    const program: UserProgram = { ...ctx.program, ...patch };
    expect(validateProgram(program).filter((i) => i.code === 'NO_EXERCISE_NAME')).toEqual([]);
  });
});
