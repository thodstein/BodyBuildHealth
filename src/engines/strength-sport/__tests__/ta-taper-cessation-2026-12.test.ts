import { describe, it, expect } from 'vitest';
import {
  buildTaperRationale,
  cessationDaysFor,
  strongmanCessationSummary,
  taperCessationSummary,
} from '../strength-sport-taper.engine';

describe('Волна 8: cessation-строки тейпера из TAPER_CESSATION_DAYS/cessationDaysFor', () => {
  it('taperCessationSummary: значения из таблицы, пол +1 д, без «4 дней»', () => {
    const base = taperCessationSummary();
    expect(base).toContain('Cessation ТА:');
    expect(base).toContain(`${cessationDaysFor('snatch')}/${cessationDaysFor('clean_and_jerk')} д`);
    expect(base).toContain(`${cessationDaysFor('front_squat')}/${cessationDaysFor('back_squat')} д`);
    expect(base).toContain('WL_TAPER');
    expect(base).not.toMatch(/за 4 дня|4 дня/);
    expect(cessationDaysFor('snatch')).toBe(5);
    expect(cessationDaysFor('clean_and_jerk')).toBe(5);
    expect(cessationDaysFor('front_squat')).toBe(6);
    expect(cessationDaysFor('back_squat')).toBe(6);
    const male = taperCessationSummary('male');
    expect(male).toContain('6/6 д');
    expect(male).toContain('7/7 д');
    expect(male).toContain('+1');
    expect(taperCessationSummary('female')).toBe(base);
  });

  it('strongmanCessationSummary: из таблицы, мужчинам +1 д, без PMID/URL', () => {
    const base = strongmanCessationSummary();
    expect(base).toContain('Cessation:');
    expect(base).not.toMatch(/PMID|https?:\/\//);
    const male = strongmanCessationSummary('male');
    for (const id of ['yoke_walk', 'back_squat', 'log_press', 'tire_flip', 'sled_push_sprint']) {
      expect(male).toContain(`${cessationDaysFor(id, 'male')}д`);
    }
    expect(cessationDaysFor('yoke_walk', 'male')).toBe(cessationDaysFor('yoke_walk') + 1);
  });

  it('buildTaperRationale: фактические числа, пол, префиксы Тейпер ТА/Cessation ТА/Winwood сохранены', () => {
    const wlMale = buildTaperRationale(8, '2026-09-20', 'weightlifting', 2, true, { sex: 'male' }).join('\n');
    expect(wlMale).toContain('Тейпер ТА:');
    expect(wlMale).toContain('Cessation ТА:');
    expect(wlMale).toContain('6/6 д');
    expect(wlMale).toContain('7/7 д');
    expect(wlMale).not.toMatch(/за 4 дня|4 дня/);
    const wlBase = buildTaperRationale(8, '2026-09-20', 'weightlifting', 2, true).join('\n');
    expect(wlBase).toContain('5/5 д');
    expect(wlBase).toContain('6/6 д');
    const smMale = buildTaperRationale(8, '2026-09-20', 'strongman', 2, true, { sex: 'male' }).join('\n');
    expect(smMale).toContain('Winwood');
    expect(smMale).toContain(`${cessationDaysFor('yoke_walk', 'male')}д`);
    expect(smMale).toContain(`${cessationDaysFor('tire_flip', 'male')}д`);
    expect(buildTaperRationale(8, undefined, 'weightlifting', 2, false).join('\n')).toMatch(/W-2/);
    expect(buildTaperRationale(8, undefined, 'strongman', 0, false)).toEqual([]);
  });
});
