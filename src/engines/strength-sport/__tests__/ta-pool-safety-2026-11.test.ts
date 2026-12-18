import { describe, it, expect } from 'vitest';
import { POOL_BY_TAG, filterPool } from '../strength-sport-pool.engine';
import { filterByInjury } from '../strength-sport-selection';
import { isMobilityRestricted } from '../strength-sport-mobility';

function base(extra: Record<string, unknown> = {}) {
  return {
    mode: 'strongman',
    goal: 'strength',
    level: 'advanced',
    weeks: 4,
    daysPerWeek: 4,
    workMax: {},
    ...extra,
  };
}

const SHOULDER_PRESSES = ['ohp', 'db_press', 'pin_press', 'bench_bar'];

describe('TA pool safety 2026-11: травма/мобильность не возвращаются fallback-ом', () => {
  it('пул только из injury-исключённых движений → пусто, а не beforeInjury.slice(0,2)', () => {
    for (const equipment of [[], ['barbell'], ['barbell', 'other'], ['dumbbell']]) {
      const out = filterPool(
        ['back_squat', 'front_squat'],
        base({ equipment, injuries: [{ location: 'knee', exclude: true }] }) as any,
      );
      expect(out, `equipment=${JSON.stringify(equipment)}`).toEqual([]);
    }
  });

  it('mobility-ограничение не «добивается» beforeInjury при пустом пуле', () => {
    const out = filterPool(['snatch', 'hang_snatch'], base({ mobilityRestrictions: ['shoulder'] }) as any);
    expect(out).toEqual([]);
  });

  it('shoulder mobility убирает жимы, реально грузящие плечо', () => {
    for (const id of SHOULDER_PRESSES) expect(isMobilityRestricted(id, ['shoulder'])).toBe(true);

    const overhead = filterPool(POOL_BY_TAG.overhead_day, base({ mobilityRestrictions: ['shoulder'] }) as any);
    expect(overhead).not.toContain('ohp');
    expect(overhead).not.toContain('db_press');
    expect(overhead).not.toContain('pin_press');
    expect(overhead).not.toContain('log_press');
    expect(overhead).not.toContain('axle_press');
    expect(overhead.length, 'что-то безопасное должно остаться').toBeGreaterThan(0);

    const strength = filterPool(POOL_BY_TAG.strength_day, base({ mobilityRestrictions: ['shoulder'] }) as any);
    for (const id of SHOULDER_PRESSES) expect(strength).not.toContain(id);
    expect(strength).toContain('back_squat');
    expect(strength).toContain('deadlift');
  });

  it('ни один id из injuries exclude:true не возвращается ни при каком equipment/mobility', () => {
    const equipments: string[][] = [[], ['barbell'], ['barbell', 'other'], ['dumbbell'], ['machine'], ['specialty']];
    const mobilities: (string[] | undefined)[] = [
      undefined,
      [],
      ['shoulder'],
      ['knee'],
      ['hip'],
      ['wrist'],
      ['lower_back'],
      ['shoulder', 'lower_back'],
    ];
    const injurySets: any[][] = [
      [{ location: 'shoulder', exclude: true }],
      [{ location: 'knee', exclude: true }],
      [{ location: 'back', exclude: true }],
      [{ location: 'wrist', exclude: true }],
    ];
    let checked = 0;
    for (const tag of Object.keys(POOL_BY_TAG)) {
      const ids = POOL_BY_TAG[tag];
      for (const equipment of equipments) {
        for (const mobilityRestrictions of mobilities) {
          for (const injuries of injurySets) {
            const banned = ids.filter((id) => !filterByInjury(ids, injuries).includes(id));
            const out = filterPool(ids, base({ equipment, mobilityRestrictions, injuries }) as any);
            for (const id of out) {
              expect(
                banned,
                `${tag} equipment=${JSON.stringify(equipment)} mobility=${JSON.stringify(mobilityRestrictions)} injury=${JSON.stringify(injuries)} вернул ${id}`,
              ).not.toContain(id);
            }
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('обычный пул без травм/мобильности не ломается', () => {
    const overhead = filterPool(POOL_BY_TAG.overhead_day, base({ equipment: ['barbell', 'other'] }) as any);
    expect(overhead).toContain('ohp');
    // Волна 15: гантельный db_press не входит в список «штанга+прочее».
    expect(overhead).not.toContain('db_press');
    expect(overhead).toHaveLength(POOL_BY_TAG.overhead_day.length - 1);

    const snatch = filterPool(
      POOL_BY_TAG.snatch_day,
      base({ mode: 'weightlifting', level: 'intermediate', daysPerWeek: 3 }) as any,
    );
    expect(snatch).toContain('snatch');
    expect(snatch).toContain('snatch_pull');

    // avoidAxialLoad без травмы: если весь пул осевой — поведение как раньше (не пусто).
    const axial = filterPool(['deadlift', 'back_squat'], base({ avoidAxialLoad: true }) as any);
    expect(axial).toEqual(['deadlift', 'back_squat']);
  });
});
