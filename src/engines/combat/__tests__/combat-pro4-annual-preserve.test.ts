/**
 * combat-pro4-annual-preserve.test.ts — год больше не затирает ручные бои.
 *
 * Было: `autoAnnualWithFightTaper` и `buildAnnualATR` строили `competitions: []`,
 * поэтому каждая сборка плана/года теряла ручные соревнования и их приоритеты.
 * Стало: `mergeAnnualPreservingManual` переносит ручные бои (id не auto_*),
 * дедуп по (date, name), сортировка по дате; `buildAnnualATR` принимает
 * `opts.competitions` клоном.
 */
import { describe, it, expect } from 'vitest';
import {
  autoAnnualWithFightTaper,
  buildAnnualATR,
  mergeAnnualPreservingManual,
  type AnnualCB,
  type AnnualCBCompetition,
} from '../combat-annual';

const comp = (over: Partial<AnnualCBCompetition> = {}): AnnualCBCompetition => ({
  id: 'comp_1',
  name: 'Кубок',
  date: '2027-03-01',
  ...over,
});

const annual = (competitions: AnnualCBCompetition[]): AnnualCB => ({
  id: 'ann_test',
  totalWeeks: 52,
  discipline: 'mma',
  blocks: [{ id: 'b1', startWeek: 1, weeks: 52, discipline: 'mma', phase: 'accumulation', status: 'planned' }],
  competitions,
  createdAt: '2026-01-01T00:00:00.000Z',
});

describe('mergeAnnualPreservingManual', () => {
  it('ручное сохраняется, авто — из auto, дубли по (date,name) не размножаются, сортировка по дате', () => {
    const manual = comp({ id: 'comp_1', priority: 'main', weightClass: '70 кг' });
    const autoComp = comp({ id: 'auto_p1_0', name: 'Бой (из плана)', date: '2026-12-20' });
    const prev = annual([manual, comp({ id: 'comp_2' })]); // comp_2 — дубль comp_1 по (date,name)
    const auto = annual([autoComp, comp({ id: 'auto_dup', name: 'Бой (из плана)', date: '2026-12-20' })]);
    const merged = mergeAnnualPreservingManual(prev, auto);
    expect(merged.competitions).toHaveLength(2);
    expect(merged.competitions.map((c) => c.date)).toEqual(['2026-12-20', '2027-03-01']);
    const kept = merged.competitions.find((c) => c.id === 'comp_1');
    expect(kept).toMatchObject({ name: 'Кубок', priority: 'main', weightClass: '70 кг' });
    // база — auto: id/totalWeeks/blocks не подменяются
    expect(merged.id).toBe('ann_test');
    expect(merged.totalWeeks).toBe(52);
    expect(merged.blocks).toEqual(auto.blocks);
  });

  it('prev = null → auto без изменений (competitions те же)', () => {
    const auto = annual([comp({ id: 'auto_x_0' })]);
    expect(mergeAnnualPreservingManual(null, auto).competitions).toEqual(auto.competitions);
    expect(mergeAnnualPreservingManual(undefined, auto)).toBe(auto);
  });

  it('битый prev (без массива competitions) → auto без изменений', () => {
    const auto = annual([comp({ id: 'auto_x_0' })]);
    expect(mergeAnnualPreservingManual({ ...auto, competitions: null } as any, auto)).toBe(auto);
  });

  it('кап 24: список не растёт бесконечно при перегенерации', () => {
    const auto = annual([comp({ id: 'auto_x_0', name: 'Бой (из плана)', date: '2026-12-20' })]);
    const prev = annual(
      Array.from({ length: 40 }, (_, i) =>
        comp({ id: `comp_${i}`, name: `Бой ${i}`, date: `2027-01-${String((i % 28) + 1).padStart(2, '0')}` }),
      ),
    );
    expect(mergeAnnualPreservingManual(prev, auto).competitions).toHaveLength(24);
  });
});

describe('buildAnnualATR с ручными соревнованиями', () => {
  it('52 нед: comp на месте, totalWeeks 52, блоки суммируются в 52, аргумент не алиасится', () => {
    const c = comp({ id: 'comp_1' });
    const ann = buildAnnualATR('mma', 52, '2026-12-14', { competitions: [c] });
    expect(ann.totalWeeks).toBe(52);
    expect(ann.competitions).toHaveLength(1);
    expect(ann.competitions[0]).toMatchObject({ id: 'comp_1', name: 'Кубок', date: '2027-03-01' });
    expect(ann.competitions[0]).not.toBe(c);
    expect(ann.blocks.reduce((s, b) => s + b.weeks, 0)).toBe(52);
  });

  it('multi-cycle возврат тоже несёт соревнования', () => {
    const ann = buildAnnualATR('mma', 52, '2026-12-14', { cycles: 2, competitions: [comp()] });
    expect(ann.competitions).toHaveLength(1);
    expect(ann.totalWeeks).toBe(52);
    expect(ann.blocks.reduce((s, b) => s + b.weeks, 0)).toBe(52);
  });

  it('мутационная проверка: без merge/buildAnnualATR ручные бои теряются', () => {
    expect(autoAnnualWithFightTaper([]).competitions).toHaveLength(0);
    expect(buildAnnualATR('mma', 52, '2026-12-14').competitions).toEqual([]);
  });
});
