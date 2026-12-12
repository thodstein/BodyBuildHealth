/**
 * combat-pro7-annual-overlap.test.ts — P1-7: пересекающиеся бои не «крадут» тапер
 * и не ломают привязку.
 *
 * Было: при перекрытии taper-окон `addCompetitionToAnnual` перезаписывал
 * `fightDate` первого боя датой второго, а `removeCompetitionFromAnnual` удалял
 * таперы по `fightDate` — удаление второго боя снимало тапер первого.
 * Стало: чужой `fightDate` не перезаписывается, второй бой остаётся в
 * `competitions`, но без тапера (`taperCreatedFor === false`); удаление чистит
 * только свой тапер (`taper_<compId>` / свою дату), сумма недель остаётся равна
 * `totalWeeks`.
 */
import { describe, it, expect } from 'vitest';
import {
  addCompetitionToAnnual,
  removeCompetitionFromAnnual,
  taperCreatedFor,
  type AnnualCB,
  type AnnualCBBlock,
  type AnnualCBCompetition,
} from '../combat-annual';

const START = '2026-01-05';
const sumWeeks = (blocks: AnnualCBBlock[]) => blocks.reduce((s, b) => s + b.weeks, 0);

const comp = (id: string, date: string, over: Partial<AnnualCBCompetition> = {}): AnnualCBCompetition => ({
  id,
  name: `Бой ${id}`,
  date,
  priority: 'main',
  ...over,
});

/** Год 52 нед одним блоком: неделя 12 = 2026-03-23, неделя 13 = 2026-03-30, неделя 24 = 2026-06-15. */
const annual52 = (): AnnualCB => ({
  id: 'ann_p7',
  totalWeeks: 52,
  discipline: 'mma',
  blocks: [
    { id: 'atr_acc_mma_52', startWeek: 1, weeks: 52, discipline: 'mma', phase: 'accumulation', status: 'planned' },
  ],
  competitions: [],
  createdAt: '2026-01-01T00:00:00.000Z',
});

describe('P1-7 annual: пересекающиеся бои', () => {
  it('бой в ту же неделю: fightDate первого тапера цел, второго тапера нет, оба боя в списке', () => {
    let ann = addCompetitionToAnnual(annual52(), comp('comp_1', '2026-03-23'), START);
    expect(ann.blocks.find((b) => b.id === 'taper_comp_1')).toMatchObject({
      startWeek: 11,
      weeks: 2,
      fightDate: '2026-03-23',
    });
    expect(taperCreatedFor(ann, 'comp_1')).toBe(true);

    ann = addCompetitionToAnnual(ann, comp('comp_2', '2026-03-26'), START);
    // было → стало: раньше fightDate первого тапера становился '2026-03-26'
    expect(ann.blocks.find((b) => b.id === 'taper_comp_1')!.fightDate).toBe('2026-03-23');
    expect(ann.blocks.some((b) => b.id === 'taper_comp_2')).toBe(false);
    expect(taperCreatedFor(ann, 'comp_2')).toBe(false);
    expect(ann.competitions.map((c) => c.id)).toEqual(['comp_1', 'comp_2']);
    expect(sumWeeks(ann.blocks)).toBe(ann.totalWeeks);
  });

  it('бой в соседнюю неделю: второй тапер не создаётся, первый не задет', () => {
    let ann = addCompetitionToAnnual(annual52(), comp('comp_1', '2026-03-23'), START);
    ann = addCompetitionToAnnual(ann, comp('comp_2', '2026-03-30'), START);
    expect(ann.blocks.find((b) => b.id === 'taper_comp_1')!.fightDate).toBe('2026-03-23');
    expect(taperCreatedFor(ann, 'comp_2')).toBe(false);
    expect(ann.competitions).toHaveLength(2);
    expect(sumWeeks(ann.blocks)).toBe(ann.totalWeeks);
  });

  it('бой без пересечения → taperCreatedFor === true', () => {
    let ann = addCompetitionToAnnual(annual52(), comp('comp_1', '2026-03-23'), START);
    ann = addCompetitionToAnnual(ann, comp('comp_2', '2026-06-15'), START);
    expect(taperCreatedFor(ann, 'comp_2')).toBe(true);
    expect(ann.blocks.find((b) => b.id === 'taper_comp_2')).toMatchObject({
      phase: 'taper',
      startWeek: 23,
      weeks: 2,
      fightDate: '2026-06-15',
    });
    expect(sumWeeks(ann.blocks)).toBe(ann.totalWeeks);
  });

  it('remove второго боя не снимает тапер первого; remove первого снимает свой', () => {
    let ann = addCompetitionToAnnual(annual52(), comp('comp_1', '2026-03-23'), START);
    ann = addCompetitionToAnnual(ann, comp('comp_2', '2026-03-26'), START);

    ann = removeCompetitionFromAnnual(ann, 'comp_2');
    const kept = ann.blocks.find((b) => b.id === 'taper_comp_1')!;
    expect(kept).toMatchObject({ startWeek: 11, weeks: 2, fightDate: '2026-03-23' });
    expect(taperCreatedFor(ann, 'comp_1')).toBe(true);
    expect(ann.competitions.map((c) => c.id)).toEqual(['comp_1']);
    expect(sumWeeks(ann.blocks)).toBe(ann.totalWeeks);

    ann = removeCompetitionFromAnnual(ann, 'comp_1');
    expect(ann.blocks.some((b) => b.id === 'taper_comp_1')).toBe(false);
    expect(taperCreatedFor(ann, 'comp_1')).toBe(false);
    expect(ann.competitions).toHaveLength(0);
    expect(sumWeeks(ann.blocks)).toBe(ann.totalWeeks);
  });

  it('sum(blocks.weeks) === totalWeeks после всех операций', () => {
    let ann = annual52();
    expect(sumWeeks(ann.blocks)).toBe(ann.totalWeeks);
    ann = addCompetitionToAnnual(ann, comp('comp_1', '2026-03-23'), START);
    expect(sumWeeks(ann.blocks)).toBe(ann.totalWeeks);
    ann = addCompetitionToAnnual(ann, comp('comp_2', '2026-03-30'), START); // перекрытие
    expect(sumWeeks(ann.blocks)).toBe(ann.totalWeeks);
    ann = addCompetitionToAnnual(ann, comp('comp_3', '2026-06-15'), START); // без пересечения
    expect(taperCreatedFor(ann, 'comp_3')).toBe(true);
    expect(sumWeeks(ann.blocks)).toBe(ann.totalWeeks);
    ann = removeCompetitionFromAnnual(ann, 'comp_2');
    expect(sumWeeks(ann.blocks)).toBe(ann.totalWeeks);
    ann = removeCompetitionFromAnnual(ann, 'comp_3');
    expect(sumWeeks(ann.blocks)).toBe(ann.totalWeeks);
    expect(taperCreatedFor(ann, 'comp_1')).toBe(true);
    ann = removeCompetitionFromAnnual(ann, 'comp_1');
    expect(sumWeeks(ann.blocks)).toBe(ann.totalWeeks);
  });
});
