import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildStrengthSportReport } from '../strength-sport-finalize.engine';
import { calcGAMX } from '../strength-sport-gamx.engine';
import { TaReferencePanel } from '../../../ui/screens/strength-sport/TaReferencePanel';

function plan(sex: 'male' | 'female') {
  return buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
    workMax: { snatch: 90, cleanJerk: 110, backSquat: 160, frontSquat: 130, deadlift: 190, overheadPress: 65 },
    bodyweight: 81,
    sex,
    age: 30,
  } as any);
}

describe('Отчёт ТА: локализация пола, Sinclair (ПМ), GAMX', () => {
  it('мужской план: «муж», Sinclair (ПМ), GAMX по ПМ', () => {
    const text = buildStrengthSportReport(plan('male'));
    expect(text).toContain('муж');
    expect(text).toContain('Sinclair');
    expect(text).toContain('(ПМ)');
    expect(text).toContain('GAMX');
    const gamx = calcGAMX(200, 81, 'male');
    expect(gamx).not.toBeNull();
    expect(text).toContain(String(gamx));
  });

  it('женский план: «жен», а не female', () => {
    const text = buildStrengthSportReport(plan('female'));
    expect(text).toContain('жен');
    expect(text).not.toContain('female');
  });

  it('справочник: GAMX и карточные правила 1/2 мин, 2 изменения', () => {
    const { container } = render(<TaReferencePanel />);
    const t = container.textContent || '';
    expect(t).toContain('GAMX');
    expect(t).toContain('1:00');
    expect(t).toContain('2 изменения');
    expect(t).toContain('2-минутной');
    expect(t).toContain('до старта таймера');
  });
});
