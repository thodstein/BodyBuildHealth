/**
 * combat-pro8-gym-rules.test.ts — зальные правила поверх периодизации:
 * плио не 12-20 повторов, шея не 6-10, автодобавки уважают снаряд (не 0 кг).
 *
 * Дефекты (замеры до фикса): mma/power/advanced 6 нед
 *  - ip`box_jump` в full_conditioning: `2×12-20` (это уже не плио);
 *  - `neck_harness_ext`: `4×6-10` при технике зоны «12-20 повт»;
 *  - `landmine_rotation`, добавленный автодобавкой ядра в upper_power: `@0` кг
 *    (в других сессиях тот же id получал 20 кг из пула).
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { applyCombatDUP } from '../combat-dup';
import { parseHoldSeconds } from '../combat-core.engine';
import { inCombatGroup } from '../combat-groups';
import type { CombatPlan } from '../combat.types';

const mk = (over: any = {}): CombatPlan =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'advanced',
      weeks: 6,
      daysPerWeek: 3,
      bodyweight: 80,
      startDate: '2026-01-05',
      ...over,
    } as any),
  );

const allEx = (p: CombatPlan) => p.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises));

describe('PRO-8: плио — силовой диапазон, не выносливость', () => {
  it('все plyo-упражнения 3-5 повторов (кроме холдов с «с»)', () => {
    for (const cfg of [{}, { fightStyle: 'striker' }, { goal: 'endurance' }]) {
      const p = mk(cfg);
      const plyo = allEx(p).filter((e) => inCombatGroup(e.id, 'plyo'));
      expect(plyo.length, JSON.stringify(cfg)).toBeGreaterThan(0);
      for (const e of plyo) {
        if (parseHoldSeconds(e.reps) != null) continue;
        const m = /^(\d+)-(\d+)/.exec(e.reps);
        expect(m, `${e.id} reps "${e.reps}"`).toBeTruthy();
        expect(Math.max(Number(m![1]), Number(m![2])), `${e.id} ${e.reps}`).toBeLessThanOrEqual(5);
      }
    }
  });
});

describe('PRO-8: шея — 12-20 повторов, RIR не ниже 2', () => {
  it('динамическая шея не получает 6-10', () => {
    const p = mk();
    const neck = allEx(p).filter((e) => e.group === 'neck' && parseHoldSeconds(e.reps) == null);
    expect(neck.length).toBeGreaterThan(0);
    for (const e of neck) {
      const m = /^(\d+)-(\d+)/.exec(e.reps);
      if (!m) continue; // «8-10 (3с вниз)» — эксцентрика, свой формат
      expect(Number(m[1]), `${e.id} ${e.reps}`).toBeGreaterThanOrEqual(12);
      expect(e.rir, `${e.id} RIR`).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('PRO-8: автодобавки уважают снаряд', () => {
  it('landmine_rotation в upper_power не 0 кг; workSets совпадают с весом', () => {
    const p = mk();
    const landmines = allEx(p).filter((e) => e.id.startsWith('landmine_'));
    expect(landmines.length).toBeGreaterThan(0);
    for (const e of landmines) {
      expect(e.weight, `${e.id}`).toBeGreaterThan(0);
      for (const ws of e.workSets) expect(ws.weight, `${e.id} set`).toBe(e.weight);
    }
  });

  it('bodyweight-автодобавки по-прежнему 0 кг (deadbug/изометрии)', () => {
    const p = mk();
    const bw = allEx(p).filter((e) => ['deadbug', 'side_plank', 'neck_isometric_side', 'hollow_hold'].includes(e.id));
    expect(bw.length).toBeGreaterThan(0);
    for (const e of bw) expect(e.weight, e.id).toBe(0);
  });
});

describe('PRO-8: DUP не превращает изометрию в повторы', () => {
  it.each(['power_endurance', 'heavy_light', 'conjugate'] as const)('%s: reps холда остаётся 1', (mode) => {
    const p = applyCombatDUP(mk(), mode);
    const holds = allEx(p).filter((e) => e.holdSeconds != null);
    expect(holds.length).toBeGreaterThan(0);
    for (const e of holds) {
      for (const ws of e.workSets) {
        expect(ws.reps, `${mode} ${e.id} reps`).toBe(1);
        expect(ws.holdSeconds, `${mode} ${e.id} hold`).toBe(e.holdSeconds);
      }
      // заголовок остаётся временем («30с…»), а не «1» из DUP-синка
      expect(e.reps, `${mode} ${e.id} header`).toMatch(/с/);
    }
  });
});

describe('PRO-8: изометрии — время, а не диапазон повторов', () => {
  const isoIds = [
    'hollow_hold',
    'side_plank',
    'copenhagen_plank',
    'neck_isometric_front',
    'neck_isometric_back',
    'neck_isometric_side',
    'neck_band_rotation_isometric',
    'neck_bridge_wrestler',
  ];

  it('teen-фолбэк и пуловые изометрии несут holdSeconds и reps=1', () => {
    for (const over of [{ age: 14, level: 'beginner' }, { age: 14, level: 'intermediate' }, { level: 'advanced' }]) {
      const p = mk(over);
      const holds = allEx(p).filter((e) => isoIds.includes(e.id));
      expect(holds.length, JSON.stringify(over)).toBeGreaterThan(0);
      for (const e of holds) {
        expect(e.holdSeconds, `${JSON.stringify(over)} ${e.id}`).toBeGreaterThan(0);
        for (const ws of e.workSets) expect(ws.reps, `${JSON.stringify(over)} ${e.id}`).toBe(1);
        // заголовок — время/секунды, а не «12-20» из динамического диапазона
        expect(e.reps, `${JSON.stringify(over)} ${e.id}`).not.toBe('12-20');
      }
    }
  });

  it('эксцентрика шеи остаётся повторами, а не холдом «3с»', () => {
    const p = mk({ level: 'advanced' });
    const ecc = allEx(p).filter((e) => e.id === 'neck_eccentric_flexion');
    expect(ecc.length).toBeGreaterThan(0);
    for (const e of ecc) {
      expect(e.holdSeconds, e.id).toBeUndefined();
      for (const ws of e.workSets) expect(ws.reps, e.id).toBeGreaterThanOrEqual(8);
    }
  });
});

describe('PRO-8: DUP не ломает зоны плио/шеи', () => {
  it.each(['power_endurance', 'heavy_light', 'conjugate'] as const)('%s: плио 3-5, динамическая шея 12-20', (mode) => {
    const p = applyCombatDUP(mk(), mode);
    for (const e of allEx(p)) {
      if (e.pattern === 'plyo' && e.holdSeconds == null) {
        for (const ws of e.workSets) {
          expect(ws.reps, `${mode} plyo ${e.id}`).toBeGreaterThanOrEqual(3);
          expect(ws.reps, `${mode} plyo ${e.id}`).toBeLessThanOrEqual(5);
        }
      }
      if (e.group === 'neck' && e.holdSeconds == null && !e.id.includes('eccentric')) {
        for (const ws of e.workSets) {
          expect(ws.reps, `${mode} neck ${e.id}`).toBeGreaterThanOrEqual(12);
          expect(ws.reps, `${mode} neck ${e.id}`).toBeLessThanOrEqual(20);
        }
      }
    }
  });
});

describe('PRO-8: автодобавка ядра не дублирует id', () => {
  it('pre_exhaust/post_exhaust и разные режимы кондиции — id в сессии уникальны', () => {
    const cfgs = [
      { methodology: 'pre_exhaust', conditioningMode: 'off' },
      { methodology: 'pre_exhaust', conditioningMode: 'separate', daysPerWeek: 2 },
      { methodology: 'post_exhaust', conditioningMode: 'finisher' },
      { methodology: 'compound_first', daysPerWeek: 4 },
    ];
    for (const over of cfgs) {
      const p = mk(over);
      for (const w of p.weeksData) {
        for (const s of w.sessions) {
          const ids = s.exercises.map((e) => e.id);
          expect(new Set(ids).size, `${JSON.stringify(over)} w${w.week} ${s.sessionTag}: ${ids.join(',')}`).toBe(
            ids.length,
          );
        }
      }
    }
  });
});
