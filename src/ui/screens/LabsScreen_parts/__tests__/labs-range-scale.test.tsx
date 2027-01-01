/**
 * labs-range-scale.test.tsx — мини-шкала референса в строке результата
 * (волна D-18, часть 2): чистая `rangePosition` и UI `data-lab-range`.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { rangePosition } from '../../../../engines/lab-filters.engine';
import { LabsResults } from '../LabsResults';
import type { LabPoint } from '../../../../core/types';

const lab = (code: string, name: string, value: number, extra: Partial<LabPoint> = {}): LabPoint => ({
  id: `${code}-${value}`,
  code,
  name,
  value,
  unit: '',
  date: '2026-02-01',
  phase: 'baseline',
  ...extra,
});

beforeEach(() => {
  localStorage.clear();
});

afterEach(cleanup);

describe('rangePosition — позиция значения относительно референса', () => {
  it('обе границы: внутри — пропорционально 0–100 %, границы включительно', () => {
    const mid = rangePosition(4.2, 3.5, 5.0);
    expect(mid).toMatchObject({ side: 'within', bounds: 'two-sided', refLow: 3.5, refHigh: 5.0 });
    expect(mid!.pct).toBeCloseTo(46.6667, 3);

    expect(rangePosition(3.5, 3.5, 5.0)).toMatchObject({ side: 'within', pct: 0 });
    expect(rangePosition(5.0, 3.5, 5.0)).toMatchObject({ side: 'within', pct: 100 });
  });

  it('обе границы: ниже/выше — маркер у края и сторона отклонения', () => {
    expect(rangePosition(3.0, 3.5, 5.0)).toMatchObject({ side: 'below', pct: 0, bounds: 'two-sided' });
    expect(rangePosition(5.2, 3.5, 5.0)).toMatchObject({ side: 'above', pct: 100, bounds: 'two-sided' });
  });

  it('перевёрнутые границы нормализуются, вырожденный диапазон даёт середину', () => {
    expect(rangePosition(4.2, 5.0, 3.5)).toMatchObject({ side: 'within', refLow: 3.5, refHigh: 5.0 });
    expect(rangePosition(4.2, 5.0, 3.5)!.pct).toBeCloseTo(46.6667, 3);
    expect(rangePosition(5, 5, 5)).toMatchObject({ side: 'within', pct: 50, bounds: 'two-sided' });
    expect(rangePosition(4, 5, 5)).toMatchObject({ side: 'below', pct: 0 });
    expect(rangePosition(6, 5, 5)).toMatchObject({ side: 'above', pct: 100 });
  });

  it('только нижняя граница: ниже — у края, иначе «выше нижней границы»', () => {
    expect(rangePosition(5.2, 3.5)).toMatchObject({
      side: 'within',
      pct: 100,
      bounds: 'lower-only',
      refLow: 3.5,
    });
    expect(rangePosition(3.0, 3.5)).toMatchObject({ side: 'below', pct: 0, bounds: 'lower-only' });
  });

  it('только верхняя граница — зеркально нижней', () => {
    expect(rangePosition(4.0, undefined, 5.0)).toMatchObject({
      side: 'within',
      pct: 0,
      bounds: 'upper-only',
      refHigh: 5.0,
    });
    expect(rangePosition(5.2, undefined, 5.0)).toMatchObject({ side: 'above', pct: 100, bounds: 'upper-only' });
  });

  it('без референсов или с нечисловым значением — null (шкала не рисуется)', () => {
    expect(rangePosition(5.2)).toBeNull();
    expect(rangePosition(5.2, undefined, undefined)).toBeNull();
    expect(rangePosition(Number.NaN, 3.5, 5.0)).toBeNull();
    expect(rangePosition(5.2, Number.NaN, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('LabsResults — мини-шкала data-lab-range', () => {
  it('значение выше диапазона: маркер у края, флаг и подробный aria-label', () => {
    const { container } = render(<LabsResults labs={[lab('GLU', 'Глюкоза', 5.2, { refLow: 3.5, refHigh: 5.0 })]} />);
    const scale = container.querySelector('[data-lab-range="GLU"]') as HTMLElement | null;
    expect(scale).not.toBeNull();
    expect(scale!.getAttribute('role')).toBe('img');
    expect(scale!.getAttribute('aria-label')).toBe('Значение 5,2 в диапазоне 3,5–5,0, выше верхней границы');
    expect(scale!.getAttribute('data-range-side')).toBe('above');
    expect(scale!.getAttribute('data-range-pct')).toBe('100.0');
  });

  it('значение внутри диапазона: маркер 0–100 %, без флага «выше/ниже»', () => {
    const { container } = render(
      <LabsResults labs={[lab('GLU', 'Глюкоза', 4.2, { refLow: 3.5, refHigh: 5.0, unit: 'ммоль/л' })]} />,
    );
    const scale = container.querySelector('[data-lab-range="GLU"]') as HTMLElement | null;
    expect(scale).not.toBeNull();
    expect(scale!.getAttribute('data-range-side')).toBe('within');
    expect(scale!.getAttribute('data-range-pct')).toBe('46.7');
    expect(scale!.getAttribute('aria-label')).toBe(
      'Значение 4,2 ммоль/л в диапазоне 3,5–5,0 ммоль/л, в пределах референса',
    );
  });

  it('значение ниже диапазона: маркер у левого края и флаг', () => {
    const { container } = render(<LabsResults labs={[lab('GLU', 'Глюкоза', 3.0, { refLow: 3.5, refHigh: 5.0 })]} />);
    const scale = container.querySelector('[data-lab-range="GLU"]') as HTMLElement | null;
    expect(scale).not.toBeNull();
    expect(scale!.getAttribute('data-range-side')).toBe('below');
    expect(scale!.getAttribute('data-range-pct')).toBe('0.0');
    expect(scale!.getAttribute('aria-label')).toBe('Значение 3 в диапазоне 3,5–5,0, ниже нижней границы');
  });

  it('только refLow: маркеры «выше/ниже нижней границы»', () => {
    const above = render(<LabsResults labs={[lab('TT', 'Тестостерон', 5.2, { refLow: 3.5 })]} />);
    const aboveScale = above.container.querySelector('[data-lab-range="TT"]') as HTMLElement | null;
    expect(aboveScale).not.toBeNull();
    expect(aboveScale!.getAttribute('data-range-side')).toBe('within');
    expect(aboveScale!.getAttribute('aria-label')).toBe('Значение 5,2, нижняя граница 3,5, выше нижней границы');
    cleanup();

    const below = render(<LabsResults labs={[lab('TT', 'Тестостерон', 3.0, { refLow: 3.5 })]} />);
    const belowScale = below.container.querySelector('[data-lab-range="TT"]') as HTMLElement | null;
    expect(belowScale).not.toBeNull();
    expect(belowScale!.getAttribute('data-range-side')).toBe('below');
    expect(belowScale!.getAttribute('aria-label')).toBe('Значение 3, нижняя граница 3,5, ниже нижней границы');
  });

  it('только refHigh: зеркально — «ниже/выше верхней границы»', () => {
    const normal = render(<LabsResults labs={[lab('LDL', 'ЛПНП', 2.5, { refHigh: 3.0 })]} />);
    const normalScale = normal.container.querySelector('[data-lab-range="LDL"]') as HTMLElement | null;
    expect(normalScale).not.toBeNull();
    expect(normalScale!.getAttribute('data-range-side')).toBe('within');
    expect(normalScale!.getAttribute('data-range-pct')).toBe('0.0');
    expect(normalScale!.getAttribute('aria-label')).toBe('Значение 2,5, верхняя граница 3, ниже верхней границы');
    cleanup();

    const high = render(<LabsResults labs={[lab('LDL', 'ЛПНП', 3.4, { refHigh: 3.0 })]} />);
    const highScale = high.container.querySelector('[data-lab-range="LDL"]') as HTMLElement | null;
    expect(highScale).not.toBeNull();
    expect(highScale!.getAttribute('data-range-side')).toBe('above');
    expect(highScale!.getAttribute('data-range-pct')).toBe('100.0');
    expect(highScale!.getAttribute('aria-label')).toBe('Значение 3,4, верхняя граница 3, выше верхней границы');
  });

  it('без референсов шкала не рисуется', () => {
    const { container } = render(<LabsResults labs={[lab('ALT', 'АЛТ', 25)]} />);
    expect(container.querySelector('[data-lab-row="ALT"]')).not.toBeNull();
    expect(container.querySelector('[data-lab-range]')).toBeNull();
  });
});
