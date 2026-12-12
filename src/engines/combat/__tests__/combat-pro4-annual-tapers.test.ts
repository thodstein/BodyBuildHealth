/**
 * combat-pro4-annual-tapers.test.ts — review-фиксы PRO-4:
 *  · «Собрать год» больше не теряет taper-блоки ручных соревнований;
 *  · merge сохраняет taper-блоки и список боёв;
 *  · XLSX heatmap core считает тем же каноном, что финализатор.
 */
import { describe, it, expect } from 'vitest';
import { buildAnnualATR, mergeAnnualPreservingManual, type AnnualCB, type AnnualCBCompetition } from '../combat-annual';
import { buildCombatXlsxHtml } from '../combat-xlsx.engine';

const comp = (over: Partial<AnnualCBCompetition> = {}): AnnualCBCompetition => ({
  id: 'comp_1',
  name: 'Кубок',
  date: '2026-04-04',
  ...over,
});

const emptyAnnual = (): AnnualCB => ({
  id: 'ann_auto',
  totalWeeks: 52,
  discipline: 'mma',
  blocks: [
    { id: 'atr_acc_mma_52', startWeek: 1, weeks: 52, discipline: 'mma', phase: 'accumulation', status: 'planned' },
  ],
  competitions: [comp()],
  createdAt: '2026-01-01T00:00:00.000Z',
});

describe('PRO-4 annual: таперы ручных соревнований', () => {
  it('buildAnnualATR вставляет taper-блок боя и держит сумму недель = 52', () => {
    const ann = buildAnnualATR('mma', 52, '2026-01-05', { competitions: [comp()] });
    const taper = ann.blocks.find((b) => b.id === 'taper_comp_1');
    expect(taper).toBeTruthy();
    expect(taper!.phase).toBe('taper');
    expect(taper!.fightDate).toBe('2026-04-04');
    expect(ann.competitions).toHaveLength(1);
    expect(ann.blocks.reduce((s, b) => s + b.weeks, 0)).toBe(52);
  });

  it('без валидного startDate тапер не выдумывается, бой остаётся в списке', () => {
    const ann = buildAnnualATR('mma', 52, null, { competitions: [comp()] });
    expect(ann.blocks.some((b) => b.id === 'taper_comp_1')).toBe(false);
    expect(ann.competitions).toHaveLength(1);
  });

  it('mergeAnnualPreservingManual сохраняет taper-блок и соревнования', () => {
    const auto = emptyAnnual();
    const prev: AnnualCB = {
      ...auto,
      blocks: [
        { id: 'atr_acc_pre', startWeek: 1, weeks: 10, discipline: 'mma', phase: 'accumulation', status: 'planned' },
        {
          id: 'taper_comp_1',
          startWeek: 11,
          weeks: 2,
          discipline: 'mma',
          phase: 'taper',
          status: 'planned',
          fightDate: comp().date,
        },
        { id: 'atr_acc_post', startWeek: 13, weeks: 40, discipline: 'mma', phase: 'accumulation', status: 'planned' },
      ],
    };
    const merged = mergeAnnualPreservingManual(prev, auto);
    expect(merged.totalWeeks).toBe(52);
    expect(merged.competitions.some((c) => c.id === 'comp_1')).toBe(true);
    // было → стало: раньше ручной тапер добавлялся сверху, не вырезая недели из
    // блока-контейнера (10+2+40 + 2 = 54 при totalWeeks 52). Теперь он заменяет
    // свои недели внутри auto-блока: 10+2+40 = 52, тапер ровно один.
    const tapers = merged.blocks.filter((b) => b.phase === 'taper');
    expect(tapers).toHaveLength(1);
    expect(tapers[0]).toMatchObject({ id: 'taper_comp_1', startWeek: 11, weeks: 2, discipline: 'mma' });
    expect(merged.blocks.reduce((s, b) => s + b.weeks, 0)).toBe(52);
  });

  it('mergeAnnualPreservingManual дропает taper за пределами auto.totalWeeks', () => {
    const auto = emptyAnnual();
    const prev: AnnualCB = {
      ...auto,
      blocks: [
        {
          id: 'taper_comp_x',
          startWeek: 52,
          weeks: 2,
          discipline: 'mma',
          phase: 'taper',
          status: 'planned',
          fightDate: '2026-12-20',
        },
      ],
    };
    const merged = mergeAnnualPreservingManual(prev, auto);
    expect(merged.blocks.some((b) => b.id === 'taper_comp_x')).toBe(false);
  });
});

describe('PRO-4 XLSX: core = канон финализатора', () => {
  it('pallof не входит в core, suitcase_carry входит (2×suitcase + 3×pallof → 2)', () => {
    const plan: any = {
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 1,
      patternId: 'full_power',
      weeksData: [
        {
          week: 1,
          phase: 'gpp',
          totalSets: 5,
          sessions: [
            {
              exercises: [
                { id: 'suitcase_carry', name: 'Чемодан', sets: 2, reps: '30м', weight: 20, rir: 3 },
                { id: 'pallof_rotation_press', name: 'Pallof', sets: 3, reps: '10', weight: 10, rir: 3 },
              ],
            },
          ],
        },
      ],
      inputSnapshot: {},
    };
    const html = buildCombatXlsxHtml(plan);
    const coreRow = html.slice(html.indexOf('>Core</td>'));
    expect(coreRow.match(/^>Core<\/td><td[^>]*>(\d+)<\/td>/)?.[1]).toBe('2');
  });
});
