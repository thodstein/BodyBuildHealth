/**
 * combat-pro4-fight-week.test.ts — PRO-4: fight-week и пост-взвешивание как
 * данные. Единый источник buildFightWeekProtocol питает печать и экран.
 */
import { describe, it, expect } from 'vitest';
import { buildFightWeekProtocol } from '../combat-fight-week.engine';
import { buildFightWeekTemplateHtml, buildCombatPrintHtml } from '../combat-print.engine';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';

const FIGHT = '2026-09-12';
const PROTOCOL = {
  targetLossKg: 4,
  weeksOut: 8,
  waterMode: 'stable',
  sodiumMode: 'stable',
  carbMode: 'stable',
  weighInType: 'day_before_24h',
} as any;

const baseInput = {
  fightDate: FIGHT,
  bodyweightKg: 80,
  lossKg: 4,
  weightCutProtocol: PROTOCOL,
} as const;

describe('PRO-4 fight-week: дни и фазы', () => {
  it('валидная дата: 15+ дней, один fight(0), один weigh_in, даты по календарю', () => {
    const p = buildFightWeekProtocol({ ...baseInput });
    expect(p.fightDate).toBe(FIGHT);
    expect(p.days.length).toBeGreaterThanOrEqual(15);

    const fights = p.days.filter((d) => d.phase === 'fight');
    expect(fights).toHaveLength(1);
    expect(fights[0].daysToFight).toBe(0);

    expect(p.days.filter((d) => d.phase === 'weigh_in')).toHaveLength(1);

    const dates = p.days.map((d) => d.date);
    expect(dates.every((d) => d != null && /^\d{4}-\d{2}-\d{2}$/.test(d))).toBe(true);
    const isoDates = dates as string[];
    // События дня 0 (взвешивание/после взвешивания и бой) делят календарную дату,
    // поэтому полный список не возрастает, а уникальные даты — строго убывают.
    for (let i = 1; i < isoDates.length; i++) {
      expect(isoDates[i] <= isoDates[i - 1]).toBe(true);
    }
    const unique = [...new Set(isoDates)];
    for (let i = 1; i < unique.length; i++) {
      expect(unique[i] < unique[i - 1]).toBe(true);
    }
    expect(p.days.filter((d) => d.phase === 'last_hard_spar')).toHaveLength(5);
    expect(p.days.filter((d) => d.phase === 'technical')).toHaveLength(5);
    // day_before: Д-1 занят взвешиванием, поэтому no_sc остаётся 3
    expect(p.days.filter((d) => d.phase === 'no_sc')).toHaveLength(3);
    // список идёт от дня боя назад: верхняя граница окна — 14 дней до боя
    expect(p.days[0].daysToFight).toBe(0);
    expect(p.days[p.days.length - 1].daysToFight).toBe(14);
    expect(p.days[p.days.length - 1].date).toBe('2026-08-29');
  });

  it('day_before_24h: взвешивание и post_weigh_in = бой−1, бой = 0', () => {
    const p = buildFightWeekProtocol({ ...baseInput, weighInType: 'day_before_24h' });
    expect(p.weighInType).toBe('day_before_24h');
    expect(p.weighInDate).toBe('2026-09-11');
    const weigh = p.days.find((d) => d.phase === 'weigh_in')!;
    const post = p.days.find((d) => d.phase === 'post_weigh_in')!;
    expect(weigh.daysToFight).toBe(1);
    expect(weigh.date).toBe('2026-09-11');
    expect(post.daysToFight).toBe(1);
    expect(post.date).toBe(p.weighInDate);
    // в Д-0 только бой — углеводный рефид не уезжает на день боя
    expect(p.days.filter((d) => d.daysToFight === 0).map((d) => d.phase)).toEqual(['fight']);
    expect(p.days.indexOf(weigh)).toBeLessThan(p.days.indexOf(post));
  });

  it('same_day_2h: weigh_in → post_weigh_in → fight в день 0', () => {
    const p = buildFightWeekProtocol({ ...baseInput, weighInType: 'same_day_2h', weightCutProtocol: null });
    expect(p.weighInType).toBe('same_day_2h');
    expect(p.weighInDate).toBe(FIGHT);
    const idxW = p.days.findIndex((d) => d.phase === 'weigh_in');
    const idxP = p.days.findIndex((d) => d.phase === 'post_weigh_in');
    const idxF = p.days.findIndex((d) => d.phase === 'fight');
    expect(idxW).toBeGreaterThanOrEqual(0);
    expect(idxW).toBeLessThan(idxP);
    expect(idxP).toBeLessThan(idxF);
    expect(p.days[idxW].daysToFight).toBe(0);
    expect(p.days[idxP].daysToFight).toBe(0);
    expect(p.days[idxF].daysToFight).toBe(0);
    expect(p.days[idxW].date).toBe(FIGHT);
    expect(p.days[idxP].date).toBe(FIGHT);
  });

  it.each([['2025-02-30'], [''], [null]] as const)('невалидная дата %s → days [], notes, без исключений', (date) => {
    const p = buildFightWeekProtocol({ fightDate: date, weighInType: 'day_before_24h' });
    expect(p.days).toEqual([]);
    expect(p.weighInDate).toBeNull();
    expect(p.notes.length).toBeGreaterThan(0);
    expect(p.rehydration).toEqual([]);
  });

  it('источник зафиксирован и не переизобретает числа', () => {
    const p = buildFightWeekProtocol({ ...baseInput });
    expect(p.source).toBe('Bosquet 2007 · ISSN 2025 · Lau 2025/369MMAFIT (практика)');
  });
});

describe('PRO-4 fight-week: регидратация из weightCutPostWeighInPlan', () => {
  it('loss 4кг / 80кг: 3 стадии и 125–150% (5.0–6.0л)', () => {
    const p = buildFightWeekProtocol({ ...baseInput });
    expect(p.rehydration).toHaveLength(3);
    const text = p.rehydration.map((r) => `${r.stage} ${r.fluids} ${r.carbs}`).join(' | ');
    expect(text).toContain('125-150%');
    expect(text).toContain('5.0');
    expect(text).toContain('6.0');
  });

  it('same_day_2h: короткое окно (2 стадии), без 24ч-рефида', () => {
    const p = buildFightWeekProtocol({ ...baseInput, weighInType: 'same_day_2h', weightCutProtocol: null });
    expect(p.rehydration).toHaveLength(2);
    expect(p.rehydration.map((r) => r.stage).join(' | ')).toContain('Немедленно');
  });

  it('нет lossKg/bodyweightKg → rehydration [] и честные оговорки', () => {
    const p = buildFightWeekProtocol({ fightDate: FIGHT });
    expect(p.rehydration).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/lossKg/);
    expect(p.notes.join(' ')).toMatch(/bodyweightKg/);
  });

  it('сгонка/масса берутся из протокола, если не переданы входом', () => {
    const p = buildFightWeekProtocol({
      fightDate: FIGHT,
      weightCutProtocol: { ...PROTOCOL, targetLossKg: 4, startWeightKg: 80 } as any,
    });
    expect(p.rehydration).toHaveLength(3);
    expect(p.rehydration.map((r) => r.fluids).join(' ')).toContain('5.0-6.0');
    expect(p.notes.join(' ')).not.toMatch(/lossKg|bodyweightKg/);
  });

  it('детерминизм: два вызова дают идентичный JSON', () => {
    const a = buildFightWeekProtocol({ ...baseInput });
    const b = buildFightWeekProtocol({ ...baseInput });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('PRO-4 fight-week: печать', () => {
  it('buildFightWeekTemplateHtml рендерит данные движка без мусора', () => {
    const html = buildFightWeekTemplateHtml(FIGHT, 'day_before_24h');
    expect(html).toContain('2026-08-29');
    expect(html).toContain('2026-09-12');
    expect(html).toContain('Д-14');
    expect(html).toContain('Взвешивание за 24ч');
    expect(html).toContain('8–12г/кг');
    expect(html).toContain('Чек-лист');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('[object Object]');
    expect(buildFightWeekTemplateHtml(FIGHT, 'same_day_2h')).toContain('в день');
    expect(buildFightWeekTemplateHtml(null, null)).toBe('');
    expect(buildFightWeekTemplateHtml('2025-02-30', 'day_before_24h')).toBe('');
  });

  it('buildCombatPrintHtml на реальном плане с датой боя содержит fight-week', () => {
    const plan = finalizeCombatPlan(
      buildCombatPlan({
        discipline: 'mma',
        goal: 'camp',
        level: 'intermediate',
        weeks: 6,
        daysPerWeek: 3,
        fightDate: FIGHT,
        startDate: '2026-08-01',
        taperWeeks: 2,
        bodyweight: 80,
        weightCutKg: 4,
        weightCutProtocol: PROTOCOL,
      } as any),
    );
    const html = buildCombatPrintHtml(plan);
    expect(html).toContain('🏁 Fight week');
    expect(html).toContain('2026-08-29');
    expect(html).toContain('Бой');
    expect(html).not.toContain('[object Object]');
  });
});
