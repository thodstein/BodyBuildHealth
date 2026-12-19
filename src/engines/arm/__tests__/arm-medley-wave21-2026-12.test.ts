/**
 * arm-medley-wave21-2026-12.test.ts — официальная модель очков Armlifting USA
 * Medley («Medley Scoring explained», 2026 Worlds Google Doc; сверено 2026-12-19).
 *
 * Покрывает примеры документа:
 *  - Example 1: Riccardo/Paul/Steve/Tony/Adam → 50/70/80/90/100;
 *  - Example 2 (никто не сделал 3-й снаряд): 70/82.5/87.5/100;
 *  - «больше снарядов всегда выше», кап +20 за 10 повторов, лучший группы = 100,
 *    детерминизм и устойчивость к мусору.
 */
import { describe, expect, it } from 'vitest';
import {
  ARM_MEDLEYS,
  MEDLEY_MODEL_NOTE,
  scoreMedleyGroup,
  simulateMedley,
  simulateMedleyOfficial,
  type MedleyPerformanceInput,
} from '../arm-medley.engine';

function points(perf: MedleyPerformanceInput[]): number[] {
  return scoreMedleyGroup(perf).scores.map((s) => s.points);
}

describe('arm-medley: официальный групповой скоринг (2026 Worlds Google Doc)', () => {
  it('Example 1: Riccardo 1 → 50, Paul 2 → 70, Steve 3 → 80, Tony 3+5 → 90, Adam 3+10 → 100', () => {
    const group: MedleyPerformanceInput[] = [
      { id: 'Riccardo', implementsCompleted: 1 },
      { id: 'Paul', implementsCompleted: 2 },
      { id: 'Steve', implementsCompleted: 3 },
      { id: 'Tony', implementsCompleted: 3, repsOnFinal: 5 },
      { id: 'Adam', implementsCompleted: 3, repsOnFinal: 10 },
    ];
    const res = scoreMedleyGroup(group);
    expect(res.scores.map((s) => [s.id, s.points])).toEqual([
      ['Riccardo', 50],
      ['Paul', 70],
      ['Steve', 80],
      ['Tony', 90],
      ['Adam', 100],
    ]);
    expect(res.topImplements).toBe(3);
    expect(res.groupBestReps).toBe(10);
    expect(res.topPoints).toBe(100);
    expect(res.scores.filter((s) => s.isGroupBest).map((s) => s.id)).toEqual(['Adam']);
    expect(res.note).toContain('Официальная модель Armlifting USA Medley Scoring');
    expect(res.note).toContain('50/70/80');
    expect(res.note).toContain('10 повторов = 100');
  });

  it('Example 2 (3-й снаряд не сделал никто): Riccardo 1 → 70, Paul 2+1 → 82.5, Steve 2+3 → 87.5, Adam 2+8 → 100', () => {
    const group: MedleyPerformanceInput[] = [
      { id: 'Riccardo', implementsCompleted: 1 },
      { id: 'Paul', implementsCompleted: 2, repsOnFinal: 1 },
      { id: 'Steve', implementsCompleted: 2, repsOnFinal: 3 },
      { id: 'Adam', implementsCompleted: 2, repsOnFinal: 8 },
    ];
    const res = scoreMedleyGroup(group);
    expect(res.scores.map((s) => [s.id, s.points])).toEqual([
      ['Riccardo', 70],
      ['Paul', 82.5],
      ['Steve', 87.5],
      ['Adam', 100],
    ]);
    expect(res.topImplements).toBe(2);
    expect(res.groupBestReps).toBe(8);
    expect(res.topPoints).toBe(100);
    expect(res.scores.find((s) => s.id === 'Adam')?.isGroupBest).toBe(true);
    expect(res.note).toMatch(/3-й снаряд не сделал никто/);
    expect(res.note).toContain('только 1-й — 70');
  });

  it('больше снарядов всегда выше: повторы на 1-м/нефинальном не перебивают лишний снаряд', () => {
    const res = scoreMedleyGroup([
      { id: 'one99', implementsCompleted: 1, repsOnFinal: 99 },
      { id: 'two0', implementsCompleted: 2, repsOnFinal: 0 },
      { id: 'three0', implementsCompleted: 3, repsOnFinal: 0 },
    ]);
    expect(points(res.scores)).toEqual([50, 70, 80]);
    expect(res.scores.map((s) => s.id)).toEqual(['one99', 'two0', 'three0']);

    // В группе без 3-го снаряда: 1 снаряд + 100 повторов (70) < 2 снаряда + 0 повторов (80).
    expect(
      points([
        { implementsCompleted: 1, repsOnFinal: 100 },
        { implementsCompleted: 2, repsOnFinal: 0 },
      ]),
    ).toEqual([70, 80]);
  });

  it('кап +20 за 10 повторов: >10 повторов не дают больше 100; 5 повторов при лучшем 10 = 90', () => {
    const res = scoreMedleyGroup([
      { id: 'five', implementsCompleted: 3, repsOnFinal: 5 },
      { id: 'twelve', implementsCompleted: 3, repsOnFinal: 12 },
    ]);
    expect(res.scores.map((s) => s.points)).toEqual([90, 100]);
    expect(res.groupBestReps).toBe(12);
    expect(Math.max(...res.scores.map((s) => s.points))).toBe(100);

    const single = scoreMedleyGroup([{ implementsCompleted: 3, repsOnFinal: 25 }]);
    expect(single.scores[0].points).toBe(100);
    expect(single.note).toContain('лучший = 100');
  });

  it('лучший результат группы всегда 100: при <10 повторах лучший = 100, остальные пропорционально', () => {
    const res = scoreMedleyGroup([
      { id: 'a', implementsCompleted: 3, repsOnFinal: 4 },
      { id: 'b', implementsCompleted: 3, repsOnFinal: 8 },
    ]);
    expect(res.scores.map((s) => [s.id, s.points])).toEqual([
      ['a', 90],
      ['b', 100],
    ]);
    expect(res.groupBestReps).toBe(8);
    expect(res.topPoints).toBe(100);

    const groupTwo = scoreMedleyGroup([
      { id: 'x', implementsCompleted: 2, repsOnFinal: 2 },
      { id: 'y', implementsCompleted: 2, repsOnFinal: 6 },
      { id: 'z', implementsCompleted: 1, repsOnFinal: 50 },
    ]);
    expect(groupTwo.scores.map((s) => [s.id, s.points])).toEqual([
      ['x', 86.67],
      ['y', 100],
      ['z', 70],
    ]);
  });

  it('без повторов бонус +20 не начисляется — базовая таблица 50/70/80', () => {
    const res = scoreMedleyGroup([
      { id: 'three', implementsCompleted: 3 },
      { id: 'two', implementsCompleted: 2 },
      { id: 'one', implementsCompleted: 1 },
    ]);
    expect(res.scores.map((s) => s.points)).toEqual([80, 70, 50]);
    expect(res.groupBestReps).toBe(0);
    expect(res.note).toMatch(/Повторов на финальном снаряде нет/);
    expect(res.note).toMatch(/базовая таблица/);
  });

  it('границы вне документа: 0 снарядов = 0; группа с максимумом 1 снаряд (80–100 пропорционально, 0 → 0)', () => {
    const none = scoreMedleyGroup([{ implementsCompleted: 0, repsOnFinal: 10 }, { implementsCompleted: 0 }]);
    expect(none.scores.map((s) => s.points)).toEqual([0, 0]);
    expect(none.topPoints).toBe(0);
    expect(none.scores.every((s) => !s.isGroupBest)).toBe(true);

    const one = scoreMedleyGroup([
      { id: 'half', implementsCompleted: 1, repsOnFinal: 2 },
      { id: 'full', implementsCompleted: 1, repsOnFinal: 4 },
      { id: 'zero', implementsCompleted: 0 },
    ]);
    expect(one.scores.map((s) => [s.id, s.points])).toEqual([
      ['half', 90],
      ['full', 100],
      ['zero', 0],
    ]);
    expect(one.note).toMatch(/2-й снаряд не сделал никто/);
    expect(one.note).toMatch(/в документе только случай без 3-го снаряда/);
  });

  it('детерминизм, устойчивость к пустому/битому входу и клэмп значений', () => {
    expect(scoreMedleyGroup([]).scores).toEqual([]);
    expect(scoreMedleyGroup(null).topPoints).toBe(0);
    expect(scoreMedleyGroup(undefined).note).toMatch(/Нет результатов/);
    const dirty = [
      { id: 'weird', implementsCompleted: 9, repsOnFinal: -5 },
      { implementsCompleted: Number.NaN, repsOnFinal: Number.NaN },
      null as any,
    ];
    const a = scoreMedleyGroup(dirty);
    const b = scoreMedleyGroup(dirty);
    expect(a).toEqual(b);
    expect(a.scores.map((s) => s.points)).toEqual([80, 0, 0]);
    expect(a.scores[0].implementsCompleted).toBe(3);
    expect(a.scores[0].repsOnFinal).toBe(0);
    expect(simulateMedleyOfficial(dirty)).toEqual(a);
  });

  it('существующие экспорты/шаблоны не сломаны, MEDLEY_MODEL_NOTE честный', () => {
    expect(ARM_MEDLEYS.length).toBe(4);
    expect(MEDLEY_MODEL_NOTE).toContain('scoreMedleyGroup');
    expect(MEDLEY_MODEL_NOTE).toContain('Официальный групповой скоринг');
    expect(MEDLEY_MODEL_NOTE).toMatch(/Упрощённой остаётся только симуляция попыток\/веса/);
    expect(MEDLEY_MODEL_NOTE).toContain('2026 Worlds');
    const sim = simulateMedley('rt_saxon_hub', [
      { eventIdx: 0, weightKg: 100, success: true },
      { eventIdx: 1, weightKg: 80, success: true },
    ]);
    expect(sim.total).toBe(180);
  });

  it('review: топ-2 в группе + участник с 0 снарядами → 0 очков (не 50)', () => {
    const r = scoreMedleyGroup([
      { id: 'two', implementsCompleted: 2, repsOnFinal: 0 },
      { id: 'zero', implementsCompleted: 0, repsOnFinal: 0 },
    ]);
    expect(r.scores.map((s) => [s.id, s.points])).toEqual([
      ['two', 80],
      ['zero', 0],
    ]);
  });

  it('review: топ-1 и >10 повторов у лучшего → 100 (знаменатель тоже ограничен 10)', () => {
    const r = scoreMedleyGroup([
      { id: 'best', implementsCompleted: 1, repsOnFinal: 20 },
      { id: 'mid', implementsCompleted: 1, repsOnFinal: 5 },
      { id: 'zero', implementsCompleted: 0, repsOnFinal: 0 },
    ]);
    expect(r.topPoints).toBe(100);
    expect(r.scores.map((s) => [s.id, s.points])).toEqual([
      ['best', 100],
      ['mid', 90],
      ['zero', 0],
    ]);
    expect(r.note).toContain('лучший = 100');
  });
});
