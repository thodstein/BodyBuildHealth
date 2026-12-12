/**
 * combat-pro5-surfaces-ui.test.tsx — объём шеи и счётчик сгонок на экране.
 *
 * Проверяем рендер, а не чтение исходника: строка объёма шеи приходит из
 * neckVolumeCheck, счётчик сгонок — из журнала he_combat_cuts_v1.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { CbCampIntelCard } from '../cb-camp-intel';
import { CbCampMeasurementsCard } from '../cb-camp-measurements';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import { COMBAT_CUTS_KEY } from '../../../../engines/combat/combat-measurements.engine';
import { localIsoDate } from '../../../../core/local-date';

beforeEach(() => localStorage.clear());

const mkPlan = (over: any = {}) =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      bodyweight: 80,
      ...over,
    } as any),
  );

describe('PRO-5 — объём шеи на карточке разведки', () => {
  it('строка объёма шеи приходит из neckVolumeCheck', () => {
    const html = renderToStaticMarkup(<CbCampIntelCard plan={mkPlan()} />);
    expect(html).toContain('Объём шеи по неделям');
    expect(html).toMatch(/нед 1: \d+\/\d+\/\d+\/\d+/);
    expect(html).toContain('Collins');
  });
});

describe('PRO-5 — счётчик сгонок на экране замеров', () => {
  it('одна сгонка за 12 мес: счётчик и RED-S видны', () => {
    localStorage.setItem(COMBAT_CUTS_KEY, JSON.stringify([{ date: localIsoDate(), lossKg: 4, bodyweightKg: 80 }]));
    const html = renderToStaticMarkup(<CbCampMeasurementsCard plan={mkPlan()} />);
    expect(html).toContain('data-cb="cut-history"');
    expect(html).toContain('Сгонок за 12 мес: 1');
    expect(html).toContain('RED-S');
  });

  it('без записей — честный ноль, а не выдуманный порог', () => {
    const html = renderToStaticMarkup(<CbCampMeasurementsCard plan={mkPlan()} />);
    expect(html).toContain('Сгонок за 12 мес: 0');
  });
});
