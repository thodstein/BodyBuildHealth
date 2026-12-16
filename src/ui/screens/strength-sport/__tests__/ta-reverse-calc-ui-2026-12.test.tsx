import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { TaGamxCard } from '../TaGamxCard';
import { TaReferencePanel } from '../TaReferencePanel';
import { calcGAMX } from '../../../../engines/strength-sport/strength-sport-gamx.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

function makePlan(): StrengthSportPlan {
  const workMax = { snatch: 100, cleanJerk: 125, clean: 120, backSquat: 170 };
  return {
    id: 'rev-plan',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    patternId: 'test',
    weeksData: [],
    workMax,
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 4,
      workMax,
      bodyweight: 81,
      sex: 'male',
      age: 30,
    },
  } as unknown as StrengthSportPlan;
}

describe('P1-4 UI: обратный расчёт тотала', () => {
  it('GAMX: ввод цели → тотал, обратная оценка совпадает с целью', () => {
    const target = calcGAMX(260, 81, 'male')!;
    expect(target).not.toBeNull();
    const { container } = render(<TaGamxCard plan={makePlan()} />);
    const input = screen.getByLabelText('Целевая оценка') as HTMLInputElement;
    fireEvent.change(input, { target: { value: String(target.toFixed(2)) } });
    const totalText = container.querySelector('[data-reverse-total]')?.textContent || '';
    const m = totalText.match(/^([\d.]+) кг$/);
    expect(m, `total text: ${totalText}`).not.toBeNull();
    const total = Number(m![1]);
    expect(total).toBeGreaterThan(0);
    expect(calcGAMX(total, 81, 'male')!).toBeCloseTo(target, 0);
  });

  it('переключение системы на Sinclair меняет расчёт (кнопки-чипы, без select)', () => {
    const { container } = render(<TaGamxCard plan={makePlan()} />);
    fireEvent.change(screen.getByLabelText('Целевая оценка'), { target: { value: '300' } });
    const gamxTotal = container.querySelector('[data-reverse-total]')?.textContent;
    fireEvent.click(screen.getByRole('button', { name: 'Sinclair' }));
    const sinclairTotal = container.querySelector('[data-reverse-total]')?.textContent;
    expect(sinclairTotal).not.toBe(gamxTotal);
    expect(sinclairTotal).toMatch(/^[\d.]+ кг$/);
    expect(container.querySelector('select')).toBeNull();
  });

  it('недоступные формулы честно отмечены «нет данных»', () => {
    render(<TaGamxCard plan={makePlan()} />);
    expect(screen.getByText(/Robi points: нет данных/)).toBeInTheDocument();
    expect(screen.getByText(/BVDG: нет данных/)).toBeInTheDocument();
  });

  it('справочник: блок доступности калькуляторов с «нет данных» для Robi/BVDG/рекордов', () => {
    const { container } = render(<TaReferencePanel />);
    const block = container.querySelector('[data-ss="calc-availability"]');
    expect(block).not.toBeNull();
    const text = block!.textContent || '';
    expect(text).toContain('GAMX');
    expect(text).toContain('Sinclair');
    expect(text).toContain('Q-Points');
    expect(text).toContain('Robi points');
    expect(text).toContain('BVDG');
    expect(text).toContain('нет данных');
  });
});
