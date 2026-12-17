/**
 * ta-annual-immutable-2026-12.test.ts — операции с блоками года не мутируют входной
 * AnnualSS (moveAnnualBlock/updateAnnualBlockWeeks/removeAnnualBlock раньше меняли
 * startWeek у общих объектов блоков: React-state/история портились).
 */
import { describe, expect, it } from 'vitest';
import { moveAnnualBlock, removeAnnualBlock, updateAnnualBlockWeeks, type AnnualSS } from '../strength-sport-annual';

function makeAnnual(): AnnualSS {
  const plan = (id: string) =>
    ({
      id,
      weeks: 4,
      mode: 'weightlifting',
      weeksData: Array.from({ length: 16 }, (_, i) => ({ week: i + 1 })),
    }) as any;
  return {
    id: 'ann_test',
    totalWeeks: 12,
    createdAt: '2026-12-01T00:00:00.000Z',
    blocks: [
      { id: 'a', startWeek: 1, weeks: 4, mode: 'weightlifting', status: 'built', plan: plan('pa') },
      { id: 'b', startWeek: 5, weeks: 4, mode: 'weightlifting', status: 'built', plan: plan('pb') },
      { id: 'c', startWeek: 9, weeks: 4, mode: 'weightlifting', status: 'built', plan: plan('pc') },
    ],
  } as AnnualSS;
}

const snap = (annual: AnnualSS) => JSON.parse(JSON.stringify(annual));

describe('год ТА: операции с блоками иммутабельны', () => {
  it('moveAnnualBlock: новый порядок и startWeek, входной annual не изменён', () => {
    const annual = makeAnnual();
    (annual as any).updatedAt = '2020-01-01T00:00:00.000Z';
    const before = snap(annual);
    const moved = moveAnnualBlock(annual, 0, 2);
    expect(moved).not.toBeNull();
    expect(moved!.blocks.map((b) => b.id)).toEqual(['b', 'c', 'a']);
    expect(moved!.blocks.map((b) => b.startWeek)).toEqual([1, 5, 9]);
    expect(moved!.totalWeeks).toBe(12);
    expect(moved!.updatedAt).toBeTruthy();
    expect(moved!.updatedAt).not.toBe('2020-01-01T00:00:00.000Z');
    // входной объект и его блоки не тронуты
    expect(snap(annual)).toEqual(before);
    expect(annual.blocks.map((b) => b.id)).toEqual(['a', 'b', 'c']);
    // блоки результата — новые объекты
    expect(moved!.blocks[0]).not.toBe(annual.blocks[1]);
  });

  it('moveAnnualBlock: разные недели пересчитывают startWeek; fromIdx===toIdx — без изменений', () => {
    const annual = makeAnnual();
    annual.blocks[0].weeks = 6;
    annual.blocks[1].weeks = 2;
    const before = snap(annual);
    const moved = moveAnnualBlock(annual, 2, 0)!;
    expect(moved.blocks.map((b) => b.id)).toEqual(['c', 'a', 'b']);
    expect(moved.blocks.map((b) => b.startWeek)).toEqual([1, 5, 11]);
    expect(moved.totalWeeks).toBe(12);
    expect(snap(annual)).toEqual(before);

    const same = moveAnnualBlock(annual, 1, 1);
    expect(same).toBe(annual);
  });

  it('moveAnnualBlock: индексы вне диапазона → null', () => {
    const annual = makeAnnual();
    expect(moveAnnualBlock(annual, -1, 0)).toBeNull();
    expect(moveAnnualBlock(annual, 0, 3)).toBeNull();
    expect(moveAnnualBlock({ ...annual, blocks: null as any }, 0, 1)).toBeNull();
  });

  it('updateAnnualBlockWeeks: меняет недели только цели и пересчитывает startWeek без мутации', () => {
    const annual = makeAnnual();
    (annual as any).updatedAt = '2020-01-01T00:00:00.000Z';
    const before = snap(annual);
    const updated = updateAnnualBlockWeeks(annual, 'b', 6);
    expect(updated).not.toBeNull();
    expect(updated!.blocks.map((b) => b.weeks)).toEqual([4, 6, 4]);
    expect(updated!.blocks.map((b) => b.startWeek)).toEqual([1, 5, 11]);
    expect(updated!.totalWeeks).toBe(14);
    expect(updated!.updatedAt).toBeTruthy();
    expect(updated!.updatedAt).not.toBe('2020-01-01T00:00:00.000Z');
    expect(snap(annual)).toEqual(before);
    // все блоки результата — новые объекты (включая нетронутые)
    for (let i = 0; i < updated!.blocks.length; i++) {
      expect(updated!.blocks[i]).not.toBe(annual.blocks[i]);
    }
  });

  it('updateAnnualBlockWeeks: NaN/0/1/17 → null (минимум 2 нед, не порождает NaN в startWeek/totalWeeks)', () => {
    const annual = makeAnnual();
    expect(updateAnnualBlockWeeks(annual, 'b', NaN)).toBeNull();
    expect(updateAnnualBlockWeeks(annual, 'b', 0)).toBeNull();
    expect(updateAnnualBlockWeeks(annual, 'b', 1)).toBeNull();
    expect(updateAnnualBlockWeeks(annual, 'b', 17)).toBeNull();
    expect(annual.blocks.map((b) => b.weeks)).toEqual([4, 4, 4]);
    expect(annual.blocks.map((b) => b.startWeek)).toEqual([1, 5, 9]);
  });

  it('updateAnnualBlockWeeks: блок с plan синхронизирует plan.weeks/weeksData/inputSnapshot и не мутирует вход', () => {
    const mkPlan = (id: string, weeks: number) =>
      ({
        id,
        mode: 'weightlifting',
        weeks,
        weeksData: Array.from({ length: weeks }, (_, i) => ({ week: i + 1, phase: 'accumulation', sessions: [] })),
        inputSnapshot: { weeks },
      }) as any;
    const annual = {
      id: 'ann_plan_sync',
      totalWeeks: 12,
      createdAt: '2026-12-01T00:00:00.000Z',
      blocks: [
        {
          id: 'b1',
          startWeek: 1,
          weeks: 6,
          mode: 'weightlifting',
          status: 'built',
          plan: mkPlan('p1', 6),
        },
        {
          id: 'b2',
          startWeek: 7,
          weeks: 6,
          mode: 'strongman',
          status: 'built',
          plan: mkPlan('p2', 6),
        },
      ],
    } as AnnualSS;
    const before = snap(annual);

    // 6 → 4: обрезка недель плана, сдвиг второго блока
    const shrunk = updateAnnualBlockWeeks(annual, 'b1', 4);
    expect(shrunk).not.toBeNull();
    const b1 = shrunk!.blocks[0];
    expect(b1.weeks).toBe(4);
    expect(b1.plan!.weeks).toBe(4);
    expect(b1.plan!.weeksData).toHaveLength(4);
    expect(b1.plan!.weeksData.map((w: any) => w.week)).toEqual([1, 2, 3, 4]);
    expect((b1.plan!.inputSnapshot as any).weeks).toBe(4);
    expect(b1.plan).not.toBe(annual.blocks[0].plan);
    expect(shrunk!.blocks[1].startWeek).toBe(5);
    expect(shrunk!.totalWeeks).toBe(10);
    // исходный год и его планы не тронуты
    expect(snap(annual)).toEqual(before);
    expect(annual.blocks[0].plan!.weeks).toBe(6);
    expect(annual.blocks[0].plan!.weeksData).toHaveLength(6);
    expect((annual.blocks[0].plan!.inputSnapshot as any).weeks).toBe(6);

    // 6 → 8: нельзя выдумывать недели без пересборки плана
    expect(updateAnnualBlockWeeks(annual, 'b1', 8)).toBeNull();
    expect(snap(annual)).toEqual(before);

    // Легаси-блок: weeks=8, а в плане только 6 недель (старый update не синкал plan).
    // При уменьшении подрезаем к длине weeksData, чтобы блок можно было привести в согласие.
    const legacy = {
      ...annual,
      totalWeeks: 14,
      blocks: [
        { id: 'b1', startWeek: 1, weeks: 8, mode: 'weightlifting', status: 'built', plan: mkPlan('p1', 6) },
        { id: 'b2', startWeek: 9, weeks: 6, mode: 'strongman', status: 'built', plan: mkPlan('p2', 6) },
      ],
    } as AnnualSS;
    const legacyBefore = snap(legacy);
    const fixed = updateAnnualBlockWeeks(legacy, 'b1', 7);
    expect(fixed).not.toBeNull();
    expect(fixed!.blocks[0].weeks).toBe(6);
    expect(fixed!.blocks[0].plan!.weeks).toBe(6);
    expect(fixed!.blocks[0].plan!.weeksData).toHaveLength(6);
    expect((fixed!.blocks[0].plan!.inputSnapshot as any).weeks).toBe(6);
    expect(fixed!.blocks[1].startWeek).toBe(7);
    expect(fixed!.totalWeeks).toBe(12);
    expect(snap(legacy)).toEqual(legacyBefore);
  });

  it('updateAnnualBlockWeeks без plan: 2 нед — ok, 1 нед — null', () => {
    const annual = {
      id: 'ann_no_plan',
      totalWeeks: 6,
      createdAt: '2026-12-01T00:00:00.000Z',
      blocks: [
        { id: 'b1', startWeek: 1, weeks: 4, mode: 'weightlifting', status: 'planned' },
        { id: 'b2', startWeek: 5, weeks: 2, mode: 'weightlifting', status: 'planned' },
      ],
    } as AnnualSS;
    const before = snap(annual);
    const ok = updateAnnualBlockWeeks(annual, 'b1', 2);
    expect(ok).not.toBeNull();
    expect(ok!.blocks.map((b) => b.weeks)).toEqual([2, 2]);
    expect(ok!.blocks.map((b) => b.startWeek)).toEqual([1, 3]);
    expect(ok!.totalWeeks).toBe(4);
    expect(snap(annual)).toEqual(before);
    expect(updateAnnualBlockWeeks(annual, 'b1', 1)).toBeNull();
    expect(updateAnnualBlockWeeks(annual, 'b1', 17)).toBeNull();
  });

  it('removeAnnualBlock: пересчитывает startWeek у оставшихся без мутации входного года', () => {
    const annual = makeAnnual();
    (annual as any).updatedAt = '2020-01-01T00:00:00.000Z';
    const before = snap(annual);
    const removed = removeAnnualBlock(annual, 'b');
    expect(removed).not.toBeNull();
    expect(removed!.blocks.map((b) => b.id)).toEqual(['a', 'c']);
    expect(removed!.blocks.map((b) => b.startWeek)).toEqual([1, 5]);
    expect(removed!.totalWeeks).toBe(8);
    expect(removed!.updatedAt).toBeTruthy();
    expect(removed!.updatedAt).not.toBe('2020-01-01T00:00:00.000Z');
    expect(snap(annual)).toEqual(before);
    expect(removeAnnualBlock(annual, 'nope')).toBeNull();
  });
});
