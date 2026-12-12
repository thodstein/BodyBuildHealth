/**
 * combat-pro4-charts.test.tsx — PRO-4: графики веса и ACWR в «Динамике лагеря».
 *
 * До этого вес и ACWR жили текстом в других карточках: динамику нельзя было
 * увидеть. Здесь проверяем, что ряд появляется только при достаточных данных
 * и читается из журналов (he_combat_weighins_v1 / he_srpe_sessions).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { render, act, cleanup } from '@testing-library/react';
import { CbCampCharts } from '../cb-camp-charts';
import { CombatPlanView } from '../CombatPlanView';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import { COMBAT_WIGHINS_KEY } from '../../../../engines/combat/combat-measurements.engine';
import { buildWeightCutProtocol } from '../../../../engines/combat/combat-weight-cut.engine';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const mkPlan = (over: any = {}) =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      bodyweight: 80,
      ...over,
    } as any),
  );

const isoDay = (offset: number): string => new Date(Date.UTC(2026, 0, 1 + offset)).toISOString().slice(0, 10);

describe('PRO-4 UI — вес и ACWR на графиках лагеря', () => {
  it('без журналов новых рядов нет (и базовые три графика на месте)', () => {
    const html = renderToStaticMarkup(<CbCampCharts plan={mkPlan()} />);
    expect(html).toContain('data-chart="Сеты/нед"');
    expect(html).not.toContain('data-chart="Вес"');
    expect(html).not.toContain('data-chart="ACWR"');
  });

  it('журнал веса → ряд «Вес» и подпись прогноза', () => {
    localStorage.setItem(
      COMBAT_WIGHINS_KEY,
      JSON.stringify([
        { date: '2026-01-09', weightKg: 82.0 },
        { date: '2026-01-10', weightKg: 81.8 },
        { date: '2026-01-16', weightKg: 81.0 },
        { date: '2026-01-22', weightKg: 80.5 },
      ]),
    );
    const html = renderToStaticMarkup(<CbCampCharts plan={mkPlan()} />);
    expect(html).toContain('data-chart="Вес"');
    expect(html).toContain('Вес, кг');
    expect(html).toContain('не гарантия');
    expect(html).not.toContain('data-chart="ACWR"');
  });

  it('один замер веса — ряд не рисуется (недостаточно точек)', () => {
    localStorage.setItem(COMBAT_WIGHINS_KEY, JSON.stringify([{ date: '2026-01-09', weightKg: 82 }]));
    expect(renderToStaticMarkup(<CbCampCharts plan={mkPlan()} />)).not.toContain('data-chart="Вес"');
  });

  it('цель из лимита категории → строка ETA; без цели строки нет', () => {
    localStorage.setItem(
      COMBAT_WIGHINS_KEY,
      JSON.stringify([
        { date: '2026-01-09', weightKg: 82.0 },
        { date: '2026-01-10', weightKg: 81.8 },
        { date: '2026-01-16', weightKg: 81.0 },
        { date: '2026-01-22', weightKg: 80.5 },
      ]),
    );
    const withTarget = renderToStaticMarkup(<CbCampCharts plan={mkPlan({ weightClassLimitKg: 77 })} />);
    expect(withTarget).toContain('data-cb="weight-eta"');
    expect(withTarget).toContain('77');
    expect(withTarget).toMatch(/дн\./);

    const noTarget = renderToStaticMarkup(<CbCampCharts plan={mkPlan()} />);
    expect(noTarget).not.toContain('data-cb="weight-eta"');
  });

  it('цель задана, но ETA не считается — честное сообщение вместо прогноза', () => {
    localStorage.setItem(
      COMBAT_WIGHINS_KEY,
      JSON.stringify([
        { date: '2026-01-21', weightKg: 82.0 },
        { date: '2026-01-22', weightKg: 81.9 },
      ]),
    );
    const html = renderToStaticMarkup(<CbCampCharts plan={mkPlan({ weightClassLimitKg: 77 })} />);
    expect(html).toContain('data-cb="weight-eta"');
    expect(html).toContain('темп не позволяет прогноз');
  });

  it('sRPE-журнал за 40 дней → ряд «ACWR»', () => {
    localStorage.setItem(
      'he_srpe_sessions',
      JSON.stringify(
        Array.from({ length: 40 }, (_, i) => ({ date: isoDay(i), sRPE: i < 20 ? 5 : 8, durationMin: 60 })),
      ),
    );
    const html = renderToStaticMarkup(<CbCampCharts plan={mkPlan()} />);
    expect(html).toContain('data-chart="ACWR"');
    expect(html).toContain('ACWR 7/28');
    expect(html).not.toContain('data-chart="Вес"');
  });

  it('короткий sRPE-журнал (<28 дней) ACWR не рисует — база не выдумывается', () => {
    localStorage.setItem(
      'he_srpe_sessions',
      JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ date: isoDay(i), sRPE: 7, durationMin: 60 }))),
    );
    expect(renderToStaticMarkup(<CbCampCharts plan={mkPlan()} />)).not.toContain('data-chart="ACWR"');
  });
});

describe('PRO-4 UI — график веса обновляется по событиям', () => {
  it('новая запись в localStorage + he-combat-weighin → ряд «Вес» появляется', () => {
    const { container } = render(<CbCampCharts plan={mkPlan()} />);
    expect(container.querySelector('[data-chart="Вес"]')).toBeNull();
    act(() => {
      localStorage.setItem(
        COMBAT_WIGHINS_KEY,
        JSON.stringify([
          { date: '2026-01-09', weightKg: 82.0 },
          { date: '2026-01-16', weightKg: 81.0 },
        ]),
      );
      window.dispatchEvent(new CustomEvent('he-combat-weighin'));
    });
    expect(container.querySelector('[data-chart="Вес"]')).not.toBeNull();
  });
});

describe('PRO-4 PlanView — весогонка без массы не выдумывает 80 кг', () => {
  const noop = () => undefined;
  const renderPlan = (plan: any) => {
    const { container } = render(
      <CombatPlanView plan={plan} historyLen={0} onUndo={noop} onUpdateEx={noop} onMoveEx={noop} onSwapEx={noop} />,
    );
    return container.innerHTML;
  };
  const mkCutPlan = (over: any = {}) =>
    buildCombatPlan({
      discipline: 'mma',
      goal: 'camp',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 2,
      weightCutKg: 3,
      weightCutProtocol: buildWeightCutProtocol(3),
      ...over,
    } as any);
  const cutBlock = (html: string) => {
    const start = html.indexOf('Весогонка — питание по неделям');
    const end = html.indexOf('Кнопка копирует строку макросов', start);
    return start >= 0 && end > start ? html.slice(start, end) : '';
  };

  it('план без bodyweight: нет «ккал» в блоке весогонки, есть просьба указать вес', () => {
    const section = cutBlock(renderPlan(mkCutPlan()));
    expect(section).toContain('Укажите вес тела');
    expect(section).not.toContain('ккал');
  });

  it('с bodyweight: макросы считаются, просьбы нет', () => {
    const section = cutBlock(renderPlan(mkCutPlan({ bodyweight: 80 })));
    expect(section).toContain('ккал');
    expect(section).not.toContain('Укажите вес тела');
  });
});
