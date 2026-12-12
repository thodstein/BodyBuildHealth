/**
 * combat-pro6-annual-merge.test.ts — merge держит инвариант года и не плодит таперы.
 *
 * Было: `mergeAnnualPreservingManual` добавлял ручные taper-блоки сверху, не
 * вырезая их недели из блока-контейнера (prev 10+2+40 при auto 52 давал 54
 * недели), а один бой мог получить два тапера (`taper_comp_…` из prev +
 * `taper_auto_…` из auto) — overlap-проверка работала только внутри набора.
 * Стало: ручной тапер вставляется заменой недель в контейнере (префикс/суффикс),
 * пересечение по неделям с существующим тапером и дубль боя по fightDate
 * пропускаются; после вставок sum(blocks.weeks) === totalWeeks, порядок/дедуп
 * соревнований (ручные впереди, priority) не меняются.
 */
import { describe, it, expect } from 'vitest';
import {
  mergeAnnualPreservingManual,
  type AnnualCB,
  type AnnualCBBlock,
  type AnnualCBCompetition,
} from '../combat-annual';

const comp = (over: Partial<AnnualCBCompetition> = {}): AnnualCBCompetition => ({
  id: 'comp_1',
  name: 'Кубок',
  date: '2026-04-04',
  ...over,
});

const sumWeeks = (blocks: AnnualCBBlock[]) => blocks.reduce((s, b) => s + b.weeks, 0);

const annual = (blocks: AnnualCBBlock[], competitions: AnnualCBCompetition[] = []): AnnualCB => ({
  id: 'ann_auto',
  totalWeeks: 52,
  discipline: 'mma',
  blocks,
  competitions,
  createdAt: '2026-01-01T00:00:00.000Z',
});

/** auto: один 52-недельный блок (buildAnnualATR без боёв). */
const singleBlock = (): AnnualCBBlock[] => [
  { id: 'atr_acc_mma_52', startWeek: 1, weeks: 52, discipline: 'mma', phase: 'accumulation', status: 'planned' },
];

/** auto: 10 + taper 11-12 + 40 — тапер уже вставлен buildAnnualATR. */
const withAutoTaper = (): AnnualCBBlock[] => [
  { id: 'atr_acc', startWeek: 1, weeks: 10, discipline: 'mma', phase: 'accumulation', status: 'planned' },
  {
    id: 'taper_auto_0',
    startWeek: 11,
    weeks: 2,
    discipline: 'mma',
    phase: 'taper',
    status: 'planned',
    fightDate: '2026-04-04',
  },
  { id: 'atr_post', startWeek: 13, weeks: 40, discipline: 'mma', phase: 'accumulation', status: 'planned' },
];

describe('PRO-6 annual merge: инвариант суммарных недель', () => {
  it('prev 10+2+40 + auto 52-нед блок → sum === 52, taper ровно один', () => {
    const auto = annual(singleBlock(), [comp({ id: 'auto_p1_0', name: 'Бой (из плана)', date: '2026-04-04' })]);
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
    expect(sumWeeks(merged.blocks)).toBe(52);
    const tapers = merged.blocks.filter((b) => b.phase === 'taper');
    expect(tapers).toHaveLength(1);
    expect(tapers[0]).toMatchObject({
      id: 'taper_comp_1',
      startWeek: 11,
      weeks: 2,
      discipline: 'mma',
      fightDate: '2026-04-04',
    });
    // контейнер разрезан префиксом/суффиксом, его фаза и дисциплина сохранены
    expect(merged.blocks.map((b) => [b.phase, b.weeks])).toEqual([
      ['accumulation', 10],
      ['taper', 2],
      ['accumulation', 40],
    ]);
    expect(merged.blocks[2].discipline).toBe('mma');
  });

  it('ручной бой с тем же fightDate, что и авто-тапер → один taper, без дублей боёв', () => {
    const auto = annual(withAutoTaper(), [comp({ id: 'auto_p1_0', priority: 'main' })]);
    const prev: AnnualCB = {
      ...auto,
      competitions: [comp({ id: 'comp_1', priority: 'main', weightClass: '70 кг' }), comp({ id: 'comp_1_dup' })],
      blocks: [
        ...withAutoTaper(),
        // другой слот недель, но тот же бой — второй тапер не нужен
        {
          id: 'taper_comp_1',
          startWeek: 21,
          weeks: 2,
          discipline: 'mma',
          phase: 'taper',
          status: 'planned',
          fightDate: '2026-04-04',
        },
      ],
    };
    const merged = mergeAnnualPreservingManual(prev, auto);
    const tapers = merged.blocks.filter((b) => b.phase === 'taper');
    expect(tapers).toHaveLength(1);
    expect(tapers[0].id).toBe('taper_auto_0');
    expect(sumWeeks(merged.blocks)).toBe(52);
    // дедуп по (date,name): ручной впереди и его priority/weightClass целы
    expect(merged.competitions).toHaveLength(1);
    expect(merged.competitions[0]).toMatchObject({ id: 'comp_1', priority: 'main', weightClass: '70 кг' });
  });

  it('taper, пересекающийся с авто-тапером по неделям, не добавляется', () => {
    const auto = annual(withAutoTaper(), [comp({ id: 'auto_p1_0', name: 'Бой (из плана)', date: '2026-04-04' })]);
    const prev: AnnualCB = {
      ...auto,
      competitions: [comp({ id: 'comp_2', name: 'Второй бой', date: '2026-05-02' })],
      blocks: [
        ...withAutoTaper(),
        // недели 10-11 пересекаются с авто-тапером 11-12; бой другой
        {
          id: 'taper_comp_2',
          startWeek: 10,
          weeks: 2,
          discipline: 'mma',
          phase: 'taper',
          status: 'planned',
          fightDate: '2026-05-02',
        },
      ],
    };
    const merged = mergeAnnualPreservingManual(prev, auto);
    expect(merged.blocks.some((b) => b.id === 'taper_comp_2')).toBe(false);
    expect(merged.blocks.filter((b) => b.phase === 'taper')).toHaveLength(1);
    expect(sumWeeks(merged.blocks)).toBe(52);
    expect(merged.competitions.some((c) => c.id === 'comp_2')).toBe(true);
  });

  it('без taper в prev — поведение прежнее: blocks === auto.blocks, бои сохранены', () => {
    const auto = annual(singleBlock(), [comp({ id: 'auto_p1_0', name: 'Бой (из плана)', date: '2026-12-20' })]);
    const prev: AnnualCB = {
      ...auto,
      competitions: [comp({ id: 'comp_1' })],
      blocks: [
        { id: 'atr_acc_pre', startWeek: 1, weeks: 20, discipline: 'mma', phase: 'accumulation', status: 'planned' },
        { id: 'atr_acc_post', startWeek: 21, weeks: 32, discipline: 'mma', phase: 'accumulation', status: 'planned' },
      ],
    };
    const merged = mergeAnnualPreservingManual(prev, auto);
    expect(merged.blocks).toBe(auto.blocks);
    expect(merged.totalWeeks).toBe(52);
    expect(merged.competitions.map((c) => c.id)).toEqual(['comp_1', 'auto_p1_0']);
  });
});
