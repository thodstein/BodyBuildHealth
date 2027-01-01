import { describe, expect, it } from 'vitest';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import {
  REHAB_LEVELS,
  REHAB_LEVEL_LABEL_RU,
  REHAB_PLAN_CSV_HEADER,
  REHAB_PLAN_DISCLAIMER,
  REHAB_PLAN_DAYS_PER_WEEK,
  REHAB_PLAN_TOTAL_DAYS,
  REHAB_PLAN_WEEKS,
  REHAB_REGIONS,
  REHAB_REGION_LABEL_RU,
  buildRehabPlan4Week,
  rehabPlanDayDate,
  rehabPlanToCsv,
  rehabPlanToText,
  type RehabLevel,
  type RehabPlan,
  type RehabPlanItem,
  type RehabRegion,
} from '../rehab-plan.engine';

const START = '2027-01-04';

function itemVolume(item: RehabPlanItem): number {
  const sets = item.sets ?? 1;
  if (typeof item.holdSec === 'number') return sets * item.holdSec;
  return sets * Number(item.reps ?? 0);
}

function weekVolume(plan: RehabPlan, week: number): number {
  const w = plan.weeks.find((x) => x.week === week);
  if (!w) return 0;
  return w.days.reduce((sum, day) => sum + day.items.reduce((s, item) => s + itemVolume(item), 0), 0);
}

describe('rehab-plan.engine — структура 4 недель', () => {
  it('4 недели × 7 дней, дни 1–7, тренировки 1/3/5 и отдых 2/4/6/7', () => {
    const plan = buildRehabPlan4Week({ level: 'gentle', region: 'knee', startDate: START });
    expect(plan.weeks).toHaveLength(REHAB_PLAN_WEEKS);
    expect(plan.weeks).toHaveLength(4);
    for (const week of plan.weeks) {
      expect(week.days).toHaveLength(REHAB_PLAN_DAYS_PER_WEEK);
      expect(week.days.map((d) => d.day)).toEqual([1, 2, 3, 4, 5, 6, 7]);
      for (const day of week.days) {
        if ([1, 3, 5].includes(day.day)) {
          expect(day.rest).toBe(false);
          expect(day.items.length).toBeGreaterThanOrEqual(3);
          expect(day.items.length).toBeLessThanOrEqual(5);
          for (const item of day.items) {
            expect(item.name.length).toBeGreaterThan(3);
            expect(item.sets).toBeGreaterThanOrEqual(1);
            expect(typeof item.holdSec === 'number' || !!item.reps).toBe(true);
          }
        } else {
          expect(day.rest).toBe(true);
          expect(day.items).toEqual([]);
        }
      }
      // дни отдыха между силовыми днями
      expect(week.days[1].rest).toBe(true);
      expect(week.days[3].rest).toBe(true);
      expect(week.days[5].rest).toBe(true);
    }
    expect(plan.weeks.map((w) => w.week)).toEqual([1, 2, 3, 4]);
    for (const week of plan.weeks) {
      expect(week.focus.length).toBeGreaterThan(10);
      expect(week.cautions.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('даты старта/конца и дней — через локальный календарь (28 дней включительно)', () => {
    const plan = buildRehabPlan4Week({ level: 'gentle', region: 'knee', startDate: START });
    expect(plan.startDate).toBe('2027-01-04');
    expect(plan.endDate).toBe('2027-01-31');
    expect(plan.endDate).toBe(shiftIsoDate(START, REHAB_PLAN_TOTAL_DAYS - 1));

    // переход через месяц и високосный февраль
    const feb = buildRehabPlan4Week({ level: 'gentle', region: 'knee', startDate: '2024-02-20' });
    expect(feb.startDate).toBe('2024-02-20');
    expect(feb.endDate).toBe(shiftIsoDate('2024-02-20', 27));
    expect(feb.endDate).toBe('2024-03-18');

    // день внутри плана
    expect(rehabPlanDayDate(START, 1, 1)).toBe('2027-01-04');
    expect(rehabPlanDayDate(START, 1, 7)).toBe('2027-01-10');
    expect(rehabPlanDayDate(START, 2, 1)).toBe('2027-01-11');
    expect(rehabPlanDayDate(START, 4, 7)).toBe(plan.endDate);
    expect(rehabPlanDayDate('bad', 1, 1)).toBe('');
  });

  it('невалидная дата старта → сегодня (localIsoDate), конец = +27 дней', () => {
    const today = localIsoDate();
    for (const bad of ['', 'garbage', '2027-02-31', '2027-13-01']) {
      const plan = buildRehabPlan4Week({ level: 'gentle', region: 'knee', startDate: bad });
      expect(plan.startDate).toBe(today);
      expect(plan.endDate).toBe(shiftIsoDate(today, 27));
    }
  });

  it('детерминизм: одинаковые входы → одинаковый план и id', () => {
    const a = buildRehabPlan4Week({ level: 'standard', region: 'shoulder', startDate: START });
    const b = buildRehabPlan4Week({ level: 'standard', region: 'shoulder', startDate: START });
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.id).toBe(`rehab-shoulder-standard-${START}`);
    expect(a.name).toContain(REHAB_REGION_LABEL_RU.shoulder);
    expect(a.name).toContain(REHAB_LEVEL_LABEL_RU.standard);
  });

  it('область по умолчанию — спина; неизвестные значения сводятся к щадящий/спина', () => {
    const def = buildRehabPlan4Week({ level: 'gentle', startDate: START });
    expect(def.region).toBe('back');
    const odd = buildRehabPlan4Week({
      level: 'extreme' as RehabLevel,
      region: 'elbow' as RehabRegion,
      startDate: START,
    });
    expect(odd.level).toBe('gentle');
    expect(odd.region).toBe('back');
    expect(odd.weeks).toEqual(def.weeks);
  });
});

describe('rehab-plan.engine — прогрессия и безопасность', () => {
  it('объём растёт плавно каждую неделю (week1 < week2 < week3 < week4) для всех уровней и областей', () => {
    for (const level of REHAB_LEVELS) {
      for (const region of REHAB_REGIONS) {
        const plan = buildRehabPlan4Week({ level, region, startDate: START });
        const volumes = [1, 2, 3, 4].map((w) => weekVolume(plan, w));
        expect(volumes[0], `${level}/${region} w1>0`).toBeGreaterThan(0);
        expect(volumes[0], `${level}/${region} w1<w2`).toBeLessThan(volumes[1]);
        expect(volumes[1], `${level}/${region} w2<w3`).toBeLessThan(volumes[2]);
        expect(volumes[2], `${level}/${region} w3<w4`).toBeLessThan(volumes[3]);
      }
    }
  });

  it('подходы не убывают, повторы/удержание растут по неделям; week1 < week4 по каждому упражнению', () => {
    for (const level of REHAB_LEVELS) {
      const plan = buildRehabPlan4Week({ level, region: 'knee', startDate: START });
      const trainingDays = plan.weeks.map((w) => w.days.find((d) => d.day === 1)!.items);
      const count = trainingDays[0].length;
      for (let i = 0; i < count; i += 1) {
        const first = trainingDays[0][i];
        const last = trainingDays[3][i];
        expect(first.name).toBe(last.name);
        expect(itemVolume(last)).toBeGreaterThan(itemVolume(first));
        if (typeof first.holdSec === 'number') {
          expect(typeof last.holdSec).toBe('number');
          expect(last.holdSec!).toBeGreaterThan(first.holdSec!);
        } else {
          expect(Number(last.reps)).toBeGreaterThan(Number(first.reps));
        }
        const sets = trainingDays.map((items) => items[i].sets ?? 0);
        for (let w = 1; w < sets.length; w += 1) {
          expect(sets[w]).toBeGreaterThanOrEqual(sets[w - 1]);
        }
      }
    }
  });

  it('стандартный уровень объёмнее щадящего при тех же области и дате', () => {
    for (const region of REHAB_REGIONS) {
      const gentle = buildRehabPlan4Week({ level: 'gentle', region, startDate: START });
      const standard = buildRehabPlan4Week({ level: 'standard', region, startDate: START });
      expect(weekVolume(standard, 1)).toBeGreaterThan(weekVolume(gentle, 1));
      expect(weekVolume(standard, 4)).toBeGreaterThan(weekVolume(gentle, 4));
    }
  });

  it('все области дают разные наборы упражнений без повторов внутри области', () => {
    const signatures = new Set<string>();
    for (const region of REHAB_REGIONS) {
      const plan = buildRehabPlan4Week({ level: 'gentle', region, startDate: START });
      const items = plan.weeks[0].days[0].items;
      expect(items.length).toBeGreaterThanOrEqual(4);
      const names = items.map((i) => i.name);
      expect(new Set(names).size).toBe(names.length);
      signatures.add(names.join('|'));
      for (const item of items) {
        expect(item.note && item.note.length).toBeGreaterThan(10);
      }
    }
    expect(signatures.size).toBe(REHAB_REGIONS.length);
  });

  it('предупреждения и дисклеймер: «при усилении боли прекратить и обратиться к врачу», «не диагноз»', () => {
    const plan = buildRehabPlan4Week({ level: 'gentle', region: 'back', startDate: START });
    for (const week of plan.weeks) {
      const text = week.cautions.join(' ').toLowerCase();
      expect(text).toContain('при усилении боли прекратить и обратиться к врачу');
      expect(text).toContain('не диагноз');
    }
    expect(plan.disclaimer).toBe(REHAB_PLAN_DISCLAIMER);
    const disclaimer = plan.disclaimer.toLowerCase();
    expect(disclaimer).toContain('не диагноз');
    expect(disclaimer).toContain('врач');
    // без лекарств и дозировок
    const all = JSON.stringify(plan);
    expect(all).not.toMatch(/\bмг\b|\bмл\b|таблет|капсул|препарат|дозировк/i);
  });
});

describe('rehab-plan.engine — текстовый и CSV экспорт', () => {
  it('rehabPlanToText: заголовок, период, все недели, дни, упражнения, отдых, cautions, дисклеймер', () => {
    const plan = buildRehabPlan4Week({ level: 'gentle', region: 'knee', startDate: START });
    const text = rehabPlanToText(plan);
    expect(text).toBe(rehabPlanToText(plan));
    expect(text).toContain('ЛФК на 4 недели · Колено · Щадящий');
    expect(text).toContain('Период: 04.01.2027 — 31.01.2027');
    expect(text).toContain('Область: Колено · уровень: Щадящий');
    expect(text).toContain('Неделя 1 из 4');
    expect(text).toContain('Неделя 4 из 4');
    expect(text).toContain('День 1 · Основной блок (04.01.2027)');
    expect(text).toContain('День 2 · Отдых (05.01.2027)');
    expect(text).toContain('Изометрия разгибания колена — 2 × 10 с');
    // прогрессия видна в тексте: неделя 1 → неделя 4
    expect(text).toContain('2 × 8');
    expect(text).toContain('3 × 14');
    expect(text).toContain('Меры предосторожности:');
    expect(text).toContain('При усилении боли прекратить и обратиться к врачу.');
    expect(text).toContain(REHAB_PLAN_DISCLAIMER);
    expect(text).not.toContain('undefined');
    expect(text).not.toContain('NaN');
  });

  it('rehabPlanToText: все 6 областей и оба уровня дают непустой текст без повторов cautions', () => {
    for (const level of REHAB_LEVELS) {
      for (const region of REHAB_REGIONS) {
        const plan = buildRehabPlan4Week({ level, region, startDate: START });
        const text = rehabPlanToText(plan);
        expect(text.length).toBeGreaterThan(500);
        const cautionLines = text.split('\n').filter((l) => l.startsWith('  - ') && l.includes('При усилении'));
        expect(cautionLines).toHaveLength(1);
        expect(text).toContain(REHAB_REGION_LABEL_RU[region]);
        expect(text).toContain(REHAB_LEVEL_LABEL_RU[level]);
      }
    }
  });

  it('rehabPlanToCsv: заголовок, 64 строки данных, экранирование запятых, отдых', () => {
    const plan = buildRehabPlan4Week({ level: 'gentle', region: 'knee', startDate: START });
    const csv = rehabPlanToCsv(plan);
    expect(csv).toBe(rehabPlanToCsv(plan));
    const lines = csv.split('\n');
    expect(lines[0]).toBe(REHAB_PLAN_CSV_HEADER);
    // 4 недели × (3 тренировочных дня × 4 упражнения + 4 дня отдыха) = 64 строки
    expect(lines).toHaveLength(1 + 4 * (3 * 4 + 4));
    expect(csv).toContain('"Медленно, без рывка, поясница прижата"');
    expect(csv).toContain('1,1,2027-01-04,День 1 · Основной блок,нет,');
    expect(csv).toContain('1,2,2027-01-05,День 2 · Отдых,да,');
    expect(lines[lines.length - 1]).toBe('4,7,2027-01-31,День 7 · Отдых,да,,,,,');
    expect(csv).not.toContain('undefined');
    expect(csv).not.toContain('NaN');
  });
});
