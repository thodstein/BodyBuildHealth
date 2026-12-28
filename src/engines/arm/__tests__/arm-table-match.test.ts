import { describe, expect, it } from 'vitest';
import {
  ARM_MATCH_DEFAULT_ANGLES,
  ARM_MATCH_LIMITS,
  armMatchInitialState,
  armMatchLoadForWeakPoint,
  armMatchLoads,
  armMatchPhaseFor,
  armMatchPose,
  armMatchPower,
  armMatchWeakPointLabel,
  clampArmMatchAngles,
  parseArmMatchAngles,
  stepArmMatch,
} from '../arm-table-match.engine';

const CYR = /[А-Яа-яЁё]/;

describe('arm-table-match: углы и нагрузки слабых точек', () => {
  it('parseArmMatchAngles/clampArmMatchAngles: пустые/нечисла → дефолт, границы зажаты', () => {
    expect(parseArmMatchAngles('', '', '')).toEqual(ARM_MATCH_DEFAULT_ANGLES);
    expect(parseArmMatchAngles('abc', '  ', '—')).toEqual(ARM_MATCH_DEFAULT_ANGLES);
    expect(parseArmMatchAngles('15', '105', '70,5')).toEqual({ wrist: 15, elbow: 105, forearm: 70.5 });
    expect(clampArmMatchAngles({ wrist: -999, elbow: 999, forearm: -50 })).toEqual({
      wrist: ARM_MATCH_LIMITS.wrist[0],
      elbow: ARM_MATCH_LIMITS.elbow[1],
      forearm: ARM_MATCH_LIMITS.forearm[0],
    });
    expect(clampArmMatchAngles(null)).toEqual(ARM_MATCH_DEFAULT_ANGLES);
  });

  it('cup_start: в диапазоне (ok), у границы (warn), вне диапазона (danger) + коррекция', () => {
    const ok = armMatchLoadForWeakPoint('cup_start', { wrist: 10, elbow: 110, forearm: 90 });
    expect(ok.joint).toBe('wrist');
    expect(ok.angle).toBe(10);
    expect(ok.range).toEqual([0, 20]);
    expect(ok.inRange).toBe(true);
    expect(ok.level).toBe('ok');
    expect(ok.loadPct).toBeGreaterThanOrEqual(20);
    expect(ok.loadPct).toBeLessThanOrEqual(50);
    expect(ok.correctionRu).toContain('в диапазоне');
    expect(ok.correctionEn).toMatch(/within .*OK/i);
    expect(ok.correctionEn).not.toMatch(CYR);

    const warn = armMatchLoadForWeakPoint('cup_start', { wrist: 19, elbow: 110, forearm: 90 });
    expect(warn.inRange).toBe(true);
    expect(warn.level).toBe('warn');
    expect(warn.loadPct).toBeGreaterThan(ok.loadPct);
    expect(warn.correctionRu).toContain('у границы');

    const bad = armMatchLoadForWeakPoint('cup_start', { wrist: -15, elbow: 110, forearm: 90 });
    expect(bad.inRange).toBe(false);
    expect(bad.level).toBe('danger');
    expect(bad.loadPct).toBeGreaterThanOrEqual(62);
    expect(bad.loadPct).toBeLessThanOrEqual(95);
    expect(bad.correctionRu).toMatch(/вне 0–20°/);
    expect(bad.correctionRu).toContain('увеличьте');
    expect(bad.correctionEn).toMatch(/outside 0–20°/);
    expect(bad.correctionEn).toContain('increase');
    expect(bad.correctionEn).not.toMatch(CYR);
  });

  it('точки без числового угла (side_mid/back_start/contain_fingers): angle=null, inRange=null, честная пометка', () => {
    for (const wp of ['side_mid', 'side_pin', 'back_start', 'back_drag', 'contain_fingers'] as const) {
      const l = armMatchLoadForWeakPoint(wp, { wrist: 10, elbow: 110, forearm: 90 });
      expect(l.joint).toBe('none');
      expect(l.angle).toBeNull();
      expect(l.inRange).toBeNull();
      expect(l.loadPct).toBe(45);
      expect(l.level).toBe('ok');
      expect(l.correctionRu).toMatch(/контроль по технике/i);
      expect(l.correctionEn).toMatch(/No single joint angle/i);
      expect(l.correctionEn).not.toMatch(CYR);
    }
  });

  it('угловые точки (pron_open/sup_cup/sup_drag/rising_top) валидируются своим суставом', () => {
    const pron = armMatchLoadForWeakPoint('pron_open', { wrist: 10, elbow: 110, forearm: 105 });
    expect(pron.joint).toBe('forearm');
    expect(pron.angle).toBe(105);
    expect(pron.inRange).toBe(true);
    expect(pron.level).toBe('ok');
    const pronBad = armMatchLoadForWeakPoint('pron_open', { wrist: 10, elbow: 110, forearm: 170 });
    expect(pronBad.inRange).toBe(false);
    expect(pronBad.level).toBe('danger');
    expect(pronBad.loadPct).toBeGreaterThanOrEqual(62);

    const sup = armMatchLoadForWeakPoint('sup_cup', { wrist: 10, elbow: 100, forearm: 75 });
    expect(sup.joint).toBe('forearm');
    expect(sup.inRange).toBe(true);

    const drag = armMatchLoadForWeakPoint('sup_drag', { wrist: 10, elbow: 95, forearm: 90 });
    expect(drag.joint).toBe('elbow');
    expect(drag.angle).toBe(95);
    expect(drag.inRange).toBe(true);

    const rising = armMatchLoadForWeakPoint('rising_top', { wrist: 27, elbow: 110, forearm: 90 });
    expect(rising.joint).toBe('wrist');
    expect(rising.inRange).toBe(true);
    expect(rising.level).toBe('ok');
  });

  it('armMatchLoads: выбранная точка первой, затем слабые точки техники без дублей, все 12 точек валидны', () => {
    const hook = armMatchLoads('hook', ARM_MATCH_DEFAULT_ANGLES, 'cup_start');
    expect(hook[0].weakPoint).toBe('cup_start');
    expect(hook.map((l) => l.weakPoint)).toContain('back_drag');
    expect(new Set(hook.map((l) => l.weakPoint)).size).toBe(hook.length);
    const toproll = armMatchLoads('toproll', ARM_MATCH_DEFAULT_ANGLES, 'pron_open');
    expect(toproll[0].weakPoint).toBe('pron_open');
    expect(toproll.map((l) => l.weakPoint)).toContain('rising_top');
    const press = armMatchLoads('press', ARM_MATCH_DEFAULT_ANGLES, 'side_mid');
    expect(press[0].weakPoint).toBe('side_mid');
    expect(press.map((l) => l.weakPoint)).toContain('side_pin');
    // Без выбранной точки — только слабые точки техники.
    const noSel = armMatchLoads('hook', ARM_MATCH_DEFAULT_ANGLES, null);
    expect(noSel.every((l) => l.weakPoint !== 'side_mid')).toBe(true);
    // Все 12 слабых точек: корректные значения и EN-текст без кириллицы (EN-подпись также).
    for (const l of [...hook, ...toproll, ...press]) {
      expect(l.loadPct).toBeGreaterThanOrEqual(20);
      expect(l.loadPct).toBeLessThanOrEqual(95);
      expect(l.correctionEn).not.toMatch(CYR);
      expect(armMatchWeakPointLabel(l.weakPoint, 'en')).not.toMatch(CYR);
      expect(armMatchWeakPointLabel(l.weakPoint, 'ru').length).toBeGreaterThan(0);
    }
    expect(armMatchWeakPointLabel('cup_start', 'ru')).toContain('Cup');
    expect(armMatchWeakPointLabel('cup_start', 'en')).toBe('Cup — start (wrist opens on ReadyGo)');
  });

  it('armMatchPower: выбранная точка задаёт запас, danger у других штрафует; пустой список → 0.5', () => {
    const good = armMatchLoads('toproll', { wrist: 25, elbow: 100, forearm: 105 }, 'pron_open');
    const bad = armMatchLoads('toproll', { wrist: -25, elbow: 60, forearm: 170 }, 'pron_open');
    const pGood = armMatchPower(good);
    const pBad = armMatchPower(bad);
    expect(pGood).toBeGreaterThan(pBad);
    expect(pGood).toBeGreaterThan(0.5);
    expect(pBad).toBeLessThan(0.4);
    expect(armMatchPower([])).toBe(0.5);
    expect(pGood).toBeLessThanOrEqual(0.95);
    expect(pBad).toBeGreaterThanOrEqual(0.05);
    // Выбранная точка в danger → запас ≤0.3 даже при «хороших» остальных.
    const selectedBad = armMatchLoads('hook', { wrist: -25, elbow: 100, forearm: 90 }, 'cup_start');
    expect(selectedBad[0].level).toBe('danger');
    expect(armMatchPower(selectedBad)).toBeLessThanOrEqual(0.3);
    // Одиночная ok-точка без штрафов: запас = 1 − load/100.
    const single = armMatchLoadForWeakPoint('cup_start', { wrist: 10, elbow: 110, forearm: 90 });
    expect(armMatchPower([single])).toBeCloseTo(1 - single.loadPct / 100, 5);
  });
});

describe('arm-table-match: ход поединка и поза (детерминизм)', () => {
  it('armMatchPhaseFor: ready/go/attack/defend/middle/pin_win/pin_loss', () => {
    expect(armMatchPhaseFor(0, 5, false)).toBe('ready');
    expect(armMatchPhaseFor(0, 0.5, true)).toBe('go');
    expect(armMatchPhaseFor(0.2, 2, true)).toBe('attack');
    expect(armMatchPhaseFor(-0.2, 2, true)).toBe('defend');
    expect(armMatchPhaseFor(0.02, 2, true)).toBe('middle');
    expect(armMatchPhaseFor(1, 2, true)).toBe('pin_win');
    expect(armMatchPhaseFor(-1, 2, true)).toBe('pin_loss');
  });

  it('stepArmMatch: детерминированный шаг (одинаковые входы → одинаковый результат), dt зажат 0..0.1', () => {
    const s0 = armMatchInitialState();
    expect(s0).toEqual({ t: 0, progress: 0, phase: 'ready' });
    const a = stepArmMatch(s0, 0.05, 0.8);
    const b = stepArmMatch(s0, 0.05, 0.8);
    expect(a).toEqual(b);
    expect(a.t).toBeCloseTo(0.05, 6);
    expect(a.phase).toBe('go');
    expect(stepArmMatch(s0, 0, 0.8)).toEqual(s0);
    // Огромный dt зажат до 0.1 c.
    expect(stepArmMatch(s0, 5, 0.8).t).toBeCloseTo(0.1, 6);
  });

  it('сильный запас ведёт к победе (pin_win), слабый — к поражению (pin_loss); после фиксации фаза не меняется', () => {
    let win = armMatchInitialState();
    for (let i = 0; i < 400 && win.phase !== 'pin_win'; i++) win = stepArmMatch(win, 0.05, 0.9);
    expect(win.phase).toBe('pin_win');
    expect(win.progress).toBe(1);
    const afterWin = stepArmMatch(win, 0.05, 0.1);
    expect(afterWin.phase).toBe('pin_win');
    expect(afterWin.progress).toBe(1);

    let lose = armMatchInitialState();
    for (let i = 0; i < 400 && lose.phase !== 'pin_loss'; i++) lose = stepArmMatch(lose, 0.05, 0.05);
    expect(lose.phase).toBe('pin_loss');
    expect(lose.progress).toBe(-1);
  });

  it('armMatchPose: зависит от углов/техники/прогресса/времени и остаётся в разумных границах', () => {
    const a = { wrist: 10, elbow: 110, forearm: 90 };
    const p0 = armMatchPose('hook', a, 0, 0);
    expect(p0).toEqual(armMatchPose('hook', a, 0, 0));
    expect(p0.own.wristDeg).toBe(10);
    expect(p0.own.twistDeg).toBeCloseTo(0, 5);
    const pPress = armMatchPose('press', a, 0, 0);
    expect(pPress.own.forearmTargetDeg).toBeGreaterThan(p0.own.forearmTargetDeg);
    const pTop = armMatchPose('toproll', a, 0, 0);
    expect(pTop.own.forearmTargetDeg).toBeLessThan(p0.own.forearmTargetDeg);
    const pWin = armMatchPose('hook', a, 1, 0.3);
    expect(pWin.own.forearmTargetDeg).toBeGreaterThan(p0.own.forearmTargetDeg);
    expect(pWin.opp.forearmTargetDeg).toBeLessThan(p0.opp.forearmTargetDeg);
    expect(pWin.own.tiltDeg).toBeGreaterThan(0);
    expect(pWin.opp.tiltDeg).toBeLessThan(0);
    // В фиксации «дрожание» затухает до нуля.
    expect(pWin.wobbleDeg).toBe(0);
    for (const p of [p0, pPress, pTop, pWin, armMatchPose('press', { wrist: 50, elbow: 60, forearm: 170 }, -1, 2.7)]) {
      for (const side of [p.own, p.opp]) {
        expect(side.forearmTargetDeg).toBeGreaterThanOrEqual(35);
        expect(side.forearmTargetDeg).toBeLessThanOrEqual(130);
        expect(side.twistDeg).toBeGreaterThanOrEqual(-75);
        expect(side.twistDeg).toBeLessThanOrEqual(80);
        expect(side.wristDeg).toBeGreaterThanOrEqual(-25);
        expect(side.wristDeg).toBeLessThanOrEqual(50);
        expect(Number.isFinite(side.tiltDeg)).toBe(true);
      }
    }
  });
});
