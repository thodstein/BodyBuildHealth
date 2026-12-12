/**
 * combat-pro4-fight-week-ui.test.tsx — PRO-4: fight-week и регидратация
 * доходят до экрана плана, а не только до печати.
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { CbFightWeekCard } from '../cb-fight-week';

const mkPlan = (over: any = {}) =>
  ({
    inputSnapshot: {
      fightDate: '2026-09-12',
      bodyweight: 80,
      weightCutKg: 4,
      weightCutProtocol: {
        targetLossKg: 4,
        weeksOut: 8,
        waterMode: 'stable',
        sodiumMode: 'stable',
        carbMode: 'stable',
        weighInType: 'day_before_24h',
      },
      ...over,
    },
  }) as any;

describe('PRO-4 UI — бой: неделя и регидратация', () => {
  it('дни, день боя и строки регидратации рендерятся из движка', () => {
    const html = renderToStaticMarkup(<CbFightWeekCard plan={mkPlan()} />);
    expect(html).toContain('data-cb="fight-day"');
    expect(html).toContain('data-phase="fight"');
    expect(html).toContain('Бой: неделя и регидратация');
    // day_before_24h → дата взвешивания = бой−1
    expect(html).toContain('2026-09-11');
    expect(html).toContain('data-cb="rehydrate-row"');
    expect(html).toContain('5.0-6.0л');
    expect(html).toContain('Bosquet 2007 · ISSN 2025');
  });

  it('same_day_2h: weigh_in → post_weigh_in → fight в день боя', () => {
    const plan = mkPlan({
      weightCutProtocol: {
        targetLossKg: 2,
        weeksOut: 6,
        waterMode: 'stable',
        sodiumMode: 'stable',
        carbMode: 'stable',
        weighInType: 'same_day_2h',
      },
    });
    const html = renderToStaticMarkup(<CbFightWeekCard plan={plan} />);
    expect(html).toContain('2026-09-12');
    const iW = html.indexOf('data-phase="weigh_in"');
    const iP = html.indexOf('data-phase="post_weigh_in"');
    const iF = html.indexOf('data-phase="fight"');
    expect(iW).toBeGreaterThanOrEqual(0);
    expect(iW).toBeLessThan(iP);
    expect(iP).toBeLessThan(iF);
  });

  it('масса из bodyweightKg (нормализация билдера) — регидратация считается', () => {
    const plan = mkPlan({ bodyweight: undefined, bodyweightKg: 80 });
    const html = renderToStaticMarkup(<CbFightWeekCard plan={plan} />);
    expect(html).toContain('data-cb="rehydrate-row"');
    expect(html).not.toContain('Нет массы тела');
  });

  it('без валидной даты боя карточка не занимает место', () => {
    expect(renderToStaticMarkup(<CbFightWeekCard plan={mkPlan({ fightDate: null })} />)).toBe('');
    expect(renderToStaticMarkup(<CbFightWeekCard plan={mkPlan({ fightDate: '2025-02-30' })} />)).toBe('');
  });
});

describe('PRO-4 UI — проводка в CombatPlanView (source-guard)', () => {
  it('импорт и карточка на месте', () => {
    const src = readFileSync('src/ui/screens/combat/CombatPlanView.tsx', 'utf8');
    expect(src).toMatch(/import \{ CbFightWeekCard \} from '\.\/cb-fight-week';/);
    expect(src).toMatch(/<CbFightWeekCard plan=\{shown\} \/>/);
  });
});
