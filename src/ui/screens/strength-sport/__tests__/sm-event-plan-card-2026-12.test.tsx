/**
 * sm-event-plan-card-2026-12.test.tsx — попытки по всем ивентам контест-пакета.
 * Контест с 5 ивентами → строки всех ивентов + лестница камней; без контеста →
 * фолбэк йок/лог из workMax; plan=null → пусто.
 */
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { SmEventPlanCard } from '../SmEventPlanCard';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const WM = {
  logPress: 110,
  yokeWalk: 320,
  farmersWalk: 130,
  atlasStone: 140,
  deadlift: 260,
  backSquat: 200,
};

function planFixture(withContest = true): StrengthSportPlan {
  const inputSnapshot: any = {
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: 8,
    daysPerWeek: 4,
    workMax: WM,
    contestStrategy: 'balanced',
  };
  if (withContest) {
    inputSnapshot.contest = {
      name: 'Тестовый старт',
      events: [
        { id: 'log_press', format: 'max', weight: 110 },
        { id: 'yoke_walk', format: 'medley_distance', weight: 300, distanceM: 20, timeCapS: 60 },
        { id: 'farmers_walk_heavy', format: 'carry', weight: 120, distanceM: 40, turn: true, timeCapS: 75 },
        { id: 'atlas_stone_load', format: 'ladder', ladderWeights: [100, 110, 120, 130, 140], heightCm: 140 },
        { id: 'tire_flip', format: 'reps_60s', weight: 180 },
      ],
    };
  }
  return {
    id: 'sm-event-plan',
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: 8,
    patternId: 'test',
    weeksData: [],
    workMax: WM,
    rationale: [],
    inputSnapshot,
  } as StrengthSportPlan;
}

/** renderToStaticMarkup вставляет <!-- --> между текстовыми узлами — убираем. */
const textOf = (plan: StrengthSportPlan | null): string =>
  renderToStaticMarkup(<SmEventPlanCard plan={plan} />).replace(/<!--.*?-->/g, '');

describe('SmEventPlanCard', () => {
  it('контест с 5 ивентами: все подписи и лестница камней', () => {
    const html = renderToStaticMarkup(<SmEventPlanCard plan={planFixture()} />);
    expect(html).toContain('data-ss="sm-event-plans"');
    // APK-хук: внешний [data-ss='attempts'] оборачивает карточку.
    expect(html.indexOf('data-ss="attempts"')).toBeGreaterThanOrEqual(0);
    expect(html.indexOf('data-ss="attempts"')).toBeLessThan(html.indexOf('data-ss="sm-event-plans"'));

    const text = html.replace(/<!--.*?-->/g, '');
    for (const label of ['Лог-пресс', 'Йок', 'Фермер', 'Атлас-камень', 'tire_flip']) {
      expect(text, label).toContain(label);
    }
    // Регламент пакета и проекция лестницы от ПМ камня.
    expect(text).toMatch(/регламент-лестница 100 → 110 → 120 → 130 → 140 кг/);
    expect(text).toMatch(/Лестница от ПМ: 100 кг → 110 кг → 120 кг → 130 кг → 140 кг/);
    // Дистанция / cap / разворот и проекция честно подписаны.
    expect(text).toMatch(/дистанция 20 м/);
    expect(text).toMatch(/cap 60 с/);
    expect(text).toMatch(/разворот/);
    expect(text).toContain('проекция от введённого ПМ');
    expect(text).toContain('не реальный результат');
  });

  it('medley: состав из вложенного events пакета', () => {
    const plan = planFixture();
    (plan.inputSnapshot as any).contest.events = [
      {
        id: 'yoke_walk',
        format: 'medley_distance',
        events: [
          { id: 'yoke_walk', weight: 300, distanceM: 20 },
          { id: 'farmers_walk_heavy', weight: 120, distanceM: 40 },
        ],
      },
    ];
    const text = textOf(plan);
    expect(text).toContain('Состав medley:');
    expect(text).toMatch(/Йок 300 кг 20 м → Фермер 120 кг 40 м/);
  });

  it('reps-ивент: formatLines вместо «попыток кг» и без стрелок', () => {
    const plan = planFixture();
    (plan.inputSnapshot as any).contest.events = [{ id: 'viking_press', format: 'reps_60s', weight: 120 }];
    const text = textOf(plan);
    // viking_press — reps: движок отдаёт рабочий вес 85% ПМ, а не opener→second→third.
    expect(text).toContain('Повторы: рабочий');
    expect(text).toContain('85%');
    expect(text).not.toContain('→');
  });

  it('регламент старта сильнее класса EVENT_META: лог на повторы — не три попытки', () => {
    const plan = planFixture();
    // log_press в EVENT_META — max; контест объявляет повторы за 60 с.
    (plan.inputSnapshot as any).contest.events = [{ id: 'log_press', format: 'reps_60s', weight: 120 }];
    const text = textOf(plan);
    expect(text).toContain('Reps 60с');
    expect(text).toContain('Повторы: рабочий');
    expect(text).not.toContain('→');
  });

  it('без контеста: фолбэк йок/лог из workMax', () => {
    const text = textOf(planFixture(false));
    expect(text).toContain('Йок');
    expect(text).toContain('Лог');
    // Йок — medley-формат: килограммовых попыток нет, движок отдаёт formatLines.
    expect(text).toContain('килограммовых попыток нет');
    // Лог — max: balanced 88% от 110 → 97.5 кг.
    expect(text).toMatch(/97\.5 кг/);
    expect(text).toContain('не реальный результат');
  });

  it('null plan: ничего не рендерит', () => {
    expect(renderToStaticMarkup(<SmEventPlanCard plan={null} />)).toBe('');
  });
});
