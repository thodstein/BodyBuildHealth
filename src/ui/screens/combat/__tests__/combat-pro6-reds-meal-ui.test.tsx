/**
 * combat-pro6-reds-meal-ui.test.tsx — PRO-6: на экране замеров виден чек-лист
 * RED-S из 8 пунктов, а в карточке весогонки — раскладка КБЖУ по приёмам.
 *
 * План-вью проверяется source-guard-ом: полностью отрендерить его дорого, а
 * нам важен сам хук `data-cb="meal-schedule"` и вызов движка раскладки.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import React from 'react';
import { CbCampMeasurementsCard } from '../cb-camp-measurements';
import { writeScreenManual, saveRedsCheck } from '../../../../engines/combat/combat-measurements.engine';

beforeEach(() => localStorage.clear());

const mkPlan = (): any => ({ id: 'pro6', inputSnapshot: {}, weeks: 4, weeksData: [] });
const mkPlanSex = (sex: 'male' | 'female'): any => ({
  id: `pro6-${sex}`,
  inputSnapshot: { sex },
  weeks: 4,
  weeksData: [],
});

describe('PRO-6 UI: чек-лист RED-S на карточке замеров', () => {
  it('видны «Скрининг RED-S» и ровно 8 пунктов с data-id', () => {
    const html = renderToStaticMarkup(<CbCampMeasurementsCard plan={mkPlan()} />);
    expect(html).toContain('Скрининг RED-S');
    const items = html.match(/data-cb="reds-item"/g) || [];
    expect(items).toHaveLength(8);
    const ids = [...html.matchAll(/data-cb="reds-item" data-id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(8);
  });

  it('счётчик и осторожная подпись видны рядом с чек-листом', () => {
    const html = renderToStaticMarkup(<CbCampMeasurementsCard plan={mkPlan()} />);
    expect(html).toContain('Отмечено 0 из 8');
    expect(html).toContain('не диагностический балл CAT2');
    expect(html).toContain('PMID 37752002');
    // Нативный input type=checkbox в APK запрещён — пункты это кнопки.
    expect(html).not.toContain('type="checkbox"');
  });

  it('поле называется «Пункты RED-S», а не «CAT2-опросник»', () => {
    const html = renderToStaticMarkup(<CbCampMeasurementsCard plan={mkPlan()} />);
    expect(html).toContain('Пункты RED-S');
    expect(html).not.toContain('CAT2-опросник');
    expect(html).not.toContain('Признаки CAT2');
  });

  it('при ручном числе видна подсказка reds-manual-hint', () => {
    const clean = renderToStaticMarkup(<CbCampMeasurementsCard plan={mkPlan()} />);
    expect(clean).not.toContain('reds-manual-hint');
    writeScreenManual({ cat2Flags: 2 });
    const html = renderToStaticMarkup(<CbCampMeasurementsCard plan={mkPlan()} />);
    expect(html).toContain('data-cb="reds-manual-hint"');
    expect(html).toContain('Чек-лист сейчас перекрыт ручным числом');
  });
});

describe('PRO-7 UI: пункт про менструацию только у женского профиля', () => {
  it('мужской профиль: 7 пунктов, счётчик «из 7», вопроса про цикл нет', () => {
    const html = renderToStaticMarkup(<CbCampMeasurementsCard plan={mkPlanSex('male')} />);
    const items = html.match(/data-cb="reds-item"/g) || [];
    expect(items).toHaveLength(7);
    expect(html).not.toContain('data-id="menstrual_cycle"');
    expect(html).not.toContain('Нарушение менструального цикла');
    expect(html).toContain('Отмечено 0 из 7');
    expect(html).toContain('для текущего профиля');
  });

  it('женский профиль: 8 пунктов, аменорея на месте', () => {
    const html = renderToStaticMarkup(<CbCampMeasurementsCard plan={mkPlanSex('female')} />);
    const items = html.match(/data-cb="reds-item"/g) || [];
    expect(items).toHaveLength(8);
    expect(html).toContain('data-id="menstrual_cycle"');
    expect(html).toContain('Нарушение менструального цикла');
    expect(html).toContain('Отмечено 0 из 8');
  });

  it('мужской счётчик не поднимает отмеченная аменорея', () => {
    saveRedsCheck({ menstrual_cycle: true, fatigue_persistent: true });
    const male = renderToStaticMarkup(<CbCampMeasurementsCard plan={mkPlanSex('male')} />);
    expect(male).toContain('Отмечено 1 из 7');
    const female = renderToStaticMarkup(<CbCampMeasurementsCard plan={mkPlanSex('female')} />);
    expect(female).toContain('Отмечено 2 из 8');
  });
});

describe('PRO-6 UI: раскладка КБЖУ в карточке весогонки', () => {
  const SRC = () => readFileSync('src/ui/screens/combat/CombatPlanView.tsx', 'utf8');

  it('PlanView содержит хук meal-schedule и вызывает buildMealSchedule', () => {
    const src = SRC();
    expect(src).toContain('data-cb="meal-schedule"');
    expect(src).toContain('buildMealSchedule');
    expect(src).toContain("from '../../../engines/combat/combat-meal-schedule'");
  });

  it('раскладка строится из weightCutNutritionForWeek для недели 1', () => {
    const src = SRC();
    expect(src).toContain('weightCutNutritionForWeek(1, shown.weeks');
    expect(src).toContain('if (nut.kcal == null');
  });
});
