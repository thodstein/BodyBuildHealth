import { beforeEach, describe, expect, it } from 'vitest';
import {
  MovementIoError,
  buildCurvesCsv,
  buildMot,
  buildTrc,
  importMovementFile,
  parseMot,
  parseTrc,
  summarizeCurves,
} from '../movement-io';
import { moveProfileForTest } from './movement-test-helpers';
import {
  MOVEMENT_RESULTS_KEY,
  buildMovementSession,
  clearMovementSessions,
  deleteMovementSession,
  latestMovementSession,
  loadMovementSessions,
  saveMovementSession,
} from '../movement-store';
import { compareHasAnyDelta, compareMovementSessions } from '../movement-compare';
import { summarizeMovement, type MovementAnalysis, type MovementFrameInput } from '../movement-analysis.engine';

beforeEach(() => {
  localStorage.clear();
});

function frames(): MovementFrameInput[] {
  const seq = [170, 150, 120, 95, 90, 95, 120, 145, 170];
  const out: MovementFrameInput[] = [];
  let t = 0;
  for (let rep = 0; rep < 2; rep += 1) {
    for (const deg of seq) {
      const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
      const set = (i: number, x: number, y: number) => {
        lm[i] = { x, y, z: 0, visibility: 0.95 };
      };
      set(11, 0.45, 0.25);
      set(12, 0.55, 0.25);
      set(23, 0.45, 0.45);
      set(24, 0.55, 0.45);
      for (const [kneeIdx, ankleIdx, footIdx, x0] of [
        [25, 27, 31, 0.45],
        [26, 28, 32, 0.55],
      ] as const) {
        set(kneeIdx, x0, 0.6);
        const theta = ((180 - deg) * Math.PI) / 180;
        set(ankleIdx, x0 + 0.15 * Math.sin(theta), 0.6 + 0.15 * Math.cos(theta));
        set(footIdx, x0 + 0.15 * Math.sin(theta) + 0.02, 0.6 + 0.15 * Math.cos(theta) + 0.05);
      }
      out.push({ t, landmarks: lm });
      t += 0.4;
    }
  }
  return out;
}

const SQUAT = moveProfileForTest('squat');
const GAIT = moveProfileForTest('gait');

describe('movement-io — TRC', () => {
  it('buildTrc → parseTrc: маркеры, кадры, координаты восстанавливаются', () => {
    const f = frames();
    const trc = buildTrc(f, 10);
    expect(trc).toContain('PathFileType');
    expect(trc).toContain('L_SHOULDER');
    const parsed = parseTrc(trc);
    expect(parsed.dataRate).toBe(10);
    expect(parsed.markers).toHaveLength(33);
    expect(parsed.frames).toHaveLength(f.length);
    expect(parsed.frames[0].t).toBe(0);
    const sh = parsed.frames[0].markers.L_SHOULDER;
    expect(sh[0]).toBeCloseTo(0.45, 2);
    expect(sh[1]).toBeCloseTo(0.25, 2);
  });

  it('parseTrc: битый/пустой файл → MovementIoError с кодом', () => {
    expect(() => parseTrc('')).toThrow(MovementIoError);
    try {
      parseTrc('a\nb\nc');
    } catch (e) {
      expect(e).toBeInstanceOf(MovementIoError);
      expect((e as MovementIoError).code).toBe('empty');
    }
    expect(() => parseTrc('Path\n100\t100\t1\t1\tm\t100\t1\t1\nFrame#\tTime\tX1\tY1\tZ1\n')).toThrow(MovementIoError);
  });
});

describe('movement-io — MOT', () => {
  it('buildMot → parseMot: колонки и значения', () => {
    const analysis = summarizeMovement(frames(), SQUAT);
    const mot = buildMot(analysis);
    expect(mot).toContain('endheader');
    expect(mot).toContain('inDegrees=yes');
    const parsed = parseMot(mot);
    expect(parsed.columns).toEqual(['time', 'knee_angle_l', 'knee_angle_r', 'trunk_lean']);
    expect(parsed.rows).toHaveLength(analysis.frames.length);
    expect(parsed.rows[0].t).toBe(0);
    expect(parsed.rows[4].values.knee_angle_l).toBeCloseTo(90, 0);
  });

  it('parseMot: нет endheader → ошибка format; пусто → empty', () => {
    expect(() => parseMot('')).toThrow(MovementIoError);
    try {
      parseMot('Coordinates\ntime\tknee_angle_l\n0\t90\n');
    } catch (e) {
      expect((e as MovementIoError).code).toBe('format');
    }
  });
});

describe('movement-io — CSV/JSON импорт', () => {
  it('CSV: колонки time/knee_l/knee_r/trunk_lean → кривые и сводка', () => {
    const analysis = summarizeMovement(frames(), SQUAT);
    const csv = buildCurvesCsv(analysis);
    const imp = importMovementFile('angles.csv', csv);
    expect(imp.kind).toBe('csv');
    expect(imp.t).toHaveLength(analysis.frames.length);
    expect(imp.kneeL[4]).toBeCloseTo(90, 0);
    const sum = summarizeCurves(imp, SQUAT);
    expect(sum.kneeMinDeg as number).toBeLessThan(95);
    expect(sum.repCount).toBeGreaterThanOrEqual(1);
    expect(sum.symmetryDeltaDeg as number).toBeLessThan(1);
  });

  it('CSV с ; и русскими/синонимичными колонками; ошибки no_columns/no_rows/empty', () => {
    const imp = importMovementFile('x.csv', 'time;knee_left;underscore\n0;100;1\n0.5;90;2\n1;100;3\n');
    expect(imp.kind).toBe('csv');
    expect(imp.kneeL).toEqual([100, 90, 100]);
    expect(imp.kneeR).toEqual([null, null, null]);
    expect(() => importMovementFile('x.csv', 'a,b\n1,2\n')).toThrow(MovementIoError);
    try {
      importMovementFile('x.csv', 'a,b\n1,2\n');
    } catch (e) {
      expect((e as MovementIoError).code).toBe('no_columns');
    }
    try {
      importMovementFile('x.csv', 'time,knee_l\n');
    } catch (e) {
      expect((e as MovementIoError).code).toBe('no_rows');
    }
    expect(() => importMovementFile('x.csv', '')).toThrow(MovementIoError);
  });

  it('JSON: наш экспорт movement-result (curves) импортируется; битый JSON и без curves → invalid_json', () => {
    const analysis = summarizeMovement(frames(), SQUAT);
    const json = JSON.stringify({
      version: 1,
      kind: 'movement-analysis',
      curves: analysis.frames.map((f) => ({ t: f.t, kneeL: f.kneeL, kneeR: f.kneeR, trunkLean: f.trunkLean })),
    });
    const imp = importMovementFile('result.json', json);
    expect(imp.kind).toBe('json');
    expect(imp.t).toHaveLength(analysis.frames.length);
    try {
      importMovementFile('bad.json', '{oops');
    } catch (e) {
      expect((e as MovementIoError).code).toBe('invalid_json');
    }
    try {
      importMovementFile('noc.json', JSON.stringify({ version: 1 }));
    } catch (e) {
      expect((e as MovementIoError).code).toBe('invalid_json');
    }
  });

  it('MOT-импорт: кривые углов + сводка (колонки knee_angle_l/r)', () => {
    const analysis = summarizeMovement(frames(), SQUAT);
    const imp = importMovementFile('angle.mot', buildMot(analysis));
    expect(imp.kind).toBe('mot');
    const sum = summarizeCurves(imp, SQUAT);
    expect(sum.frames).toBe(analysis.frames.length);
    expect(sum.kneeMinDeg).toBeCloseTo(analysis.kneeMinDeg as number, 0);
    expect(sum.repCount).toBeGreaterThanOrEqual(1);
  });

  it('импорт TRC: углов нет → pointsNote, сводка пустая, но без падения', () => {
    const imp = importMovementFile('markers.trc', buildTrc(frames(), 10));
    expect(imp.kind).toBe('trc');
    expect(imp.pointsNote).toContain('TRC');
    expect(imp.markers).toHaveLength(33);
    const sum = summarizeCurves(imp, SQUAT);
    expect(sum.kneeMinDeg).toBeNull();
    expect(sum.repCount).toBe(0);
  });

  it('определение формата по содержимому (без расширения)', () => {
    const trc = buildTrc(frames().slice(0, 3));
    expect(importMovementFile('noext', trc).kind).toBe('trc');
    const mot = buildMot(summarizeMovement(frames(), SQUAT));
    expect(importMovementFile('noext', mot).kind).toBe('mot');
    expect(importMovementFile('noext', 'time,knee_l\n0,100\n1,90\n').kind).toBe('csv');
  });

  it('ходьба: summarizeCurves считает шаги и кадэнс', () => {
    const t: number[] = [];
    const kneeL: number[] = [];
    for (let i = 0; i < 30; i += 1) {
      t.push(i * 0.3);
      kneeL.push(168 - 30 * Math.max(0, Math.sin((i / 30) * Math.PI * 4)));
    }
    const sum = summarizeCurves(
      { kind: 'csv', source: 'g.csv', t, kneeL, kneeR: kneeL.map(() => null), trunkLean: t.map(() => null) },
      GAIT,
    );
    expect(sum.stepCount).toBeGreaterThanOrEqual(1);
    expect(sum.repCount).toBeNull();
    expect(sum.cadenceStepsPerMin as number).toBeGreaterThan(0);
  });
});

describe('movement-store — сессии (W12)', () => {
  it('build/save/load/latest/delete; сортировка по createdAt; лимит', () => {
    const analysis = summarizeMovement(frames(), SQUAT);
    const s1 = buildMovementSession(analysis, '2027-01-02', '2027-01-02T10:00:00.000Z');
    expect(s1.id).toBe('2027-01-02|squat|2027-01-02T10:00:00.000Z');
    expect(s1.summary.repCount).toBe(2);
    expect(s1.summary.frames).toBe(analysis.frames.length);
    expect(s1.curves).toHaveLength(analysis.frames.length);
    saveMovementSession(s1);
    const s2 = buildMovementSession(analysis, '2027-01-05', '2027-01-05T10:00:00.000Z');
    saveMovementSession(s2);
    expect(loadMovementSessions().map((s) => s.date)).toEqual(['2027-01-05', '2027-01-02']);
    expect(latestMovementSession()?.id).toBe(s2.id);
    // повторное сохранение того же id не дублирует
    saveMovementSession(s1);
    expect(loadMovementSessions()).toHaveLength(2);
    deleteMovementSession(s1.id);
    expect(loadMovementSessions().map((s) => s.date)).toEqual(['2027-01-05']);
    expect(JSON.parse(localStorage.getItem(MOVEMENT_RESULTS_KEY) || '[]')).toHaveLength(1);
    clearMovementSessions();
    expect(loadMovementSessions()).toEqual([]);
  });

  it('валидация и повреждённый JSON', () => {
    localStorage.setItem(MOVEMENT_RESULTS_KEY, '{bad');
    expect(loadMovementSessions()).toEqual([]);
    localStorage.setItem(
      MOVEMENT_RESULTS_KEY,
      JSON.stringify([
        { id: 'x' },
        null,
        { id: 'ok', date: 'bad', mode: 'squat', createdAt: 'x', summary: {}, curves: [] },
      ]),
    );
    expect(loadMovementSessions()).toEqual([]);
    saveMovementSession({ id: 'x' } as never);
    expect(loadMovementSessions()).toEqual([]);
  });
});

describe('movement-compare — сравнение сессий (SX-05)', () => {
  function sessionWith(summary: Partial<MovementAnalysis>, date: string) {
    const base = summarizeMovement(frames(), SQUAT);
    return buildMovementSession(
      { ...base, ...summary, frames: base.frames } as MovementAnalysis,
      date,
      `${date}T10:00:00.000Z`,
    );
  }

  it('дельты и направления; null при отсутствии значения', () => {
    const a = sessionWith({ kneeRomDeg: 70, repCount: 2, trunkLeanMaxDeg: 30 }, '2027-01-01');
    const b = sessionWith({ kneeRomDeg: 82, repCount: 3, trunkLeanMaxDeg: 25 }, '2027-01-15');
    const metrics = compareMovementSessions(a, b);
    const byKey = Object.fromEntries(metrics.map((m) => [m.key, m]));
    expect(byKey.kneeRomDeg).toMatchObject({ a: 70, b: 82, delta: 12, dir: 'up', higherIsBetter: true });
    expect(byKey.repCount).toMatchObject({ a: 2, b: 3, delta: 1, dir: 'up' });
    expect(byKey.trunkLeanMaxDeg).toMatchObject({ a: 30, b: 25, delta: -5, dir: 'down', higherIsBetter: false });
    expect(byKey.cadenceStepsPerMin).toMatchObject({ delta: null, dir: 'none' });
    expect(compareHasAnyDelta(metrics)).toBe(true);
  });

  it('одинаковые сессии → все дельты same/0; нет данных → none', () => {
    const a = sessionWith({ kneeRomDeg: 50 }, '2027-01-01');
    const b = sessionWith({ kneeRomDeg: 50 }, '2027-01-02');
    const metrics = compareMovementSessions(a, b);
    expect(metrics.find((m) => m.key === 'kneeRomDeg')?.dir).toBe('same');
    expect(metrics.every((m) => m.delta === null || m.delta === 0)).toBe(true);
    // Пустая сводка (все метрики null) → все дельты none
    const emptySummary = {
      ...a.summary,
      kneeMinDeg: null,
      kneeRomDeg: null,
      trunkLeanMaxDeg: null,
      repCount: null,
      cadenceStepsPerMin: null,
      meanTempo: null,
      symmetry: { meanL: null, meanR: null, kneeDeltaDeg: null, framesBoth: 0 },
    };
    const emptyA = { ...a, summary: emptySummary as never, id: 'e-a' };
    const emptyB = { ...b, summary: emptySummary as never, id: 'e-b' };
    const noneMetrics = compareMovementSessions(emptyA, emptyB);
    expect(noneMetrics.every((m) => m.dir === 'none' && m.delta === null)).toBe(true);
    expect(compareHasAnyDelta(noneMetrics)).toBe(false);
    const onlyB = { ...b, summary: { ...emptySummary, kneeRomDeg: 50 } as never, id: 'e-b2' };
    expect(compareMovementSessions(emptyA, onlyB).find((m) => m.key === 'kneeRomDeg')?.dir).toBe('none');
    const both = { ...emptyA, summary: { ...emptySummary, kneeRomDeg: 40 } as never };
    const both2 = { ...emptyA, summary: { ...emptySummary, kneeRomDeg: 60 } as never, id: 'e-a2' };
    expect(compareMovementSessions(both, both2).find((m) => m.key === 'kneeRomDeg')).toMatchObject({
      delta: 20,
      dir: 'up',
    });
  });
});
