/**
 * hub-analog-no-aas.test.tsx — P0-5: БАД не может быть «заменой» ААС.
 *
 * Пикер «Аналогов» фильтруется по `spaceOf === 'supplement'`: тестостерон/ХГЧ/
 * анастрозол и пептиды в него не попадают, поэтому движок не получит ААС и не
 * предложит вместо него протеин/лейцин.
 */
import { describe, it, expect } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import React from 'react';
import { SupportAnalogCalculator } from '../SupportAnalogCalculator';

function typeSearch(container: HTMLElement, value: string) {
  const input = container.querySelector('input') as HTMLInputElement;
  expect(input).toBeTruthy();
  fireEvent.change(input, { target: { value } });
}

describe('SupportAnalogCalculator: только БАД ↔ БАД', () => {
  it('тестостерон не находится в пикере аналогов', () => {
    const { container } = render(<SupportAnalogCalculator />);
    typeSearch(container, 'тестостерон');
    const text = container.textContent || '';
    expect(text).not.toMatch(/Тестостерон/);
    expect(text).toMatch(/Только БАД/);
  });

  it('анастрозол/ХГЧ тоже не находятся', () => {
    const { container } = render(<SupportAnalogCalculator />);
    typeSearch(container, 'анастрозол');
    expect(container.textContent || '').not.toMatch(/Анастрозол/);
    typeSearch(container, 'хгч');
    expect(container.textContent || '').not.toMatch(/ХГЧ/);
  });

  it('магний находится и открывает карточку замены', () => {
    const { container } = render(<SupportAnalogCalculator />);
    typeSearch(container, 'магний');
    const hit = Array.from(container.querySelectorAll('div')).find(
      (d) => /Магний/i.test(d.textContent || '') && (d.textContent || '').length < 80,
    );
    expect(hit).toBeTruthy();
    fireEvent.click(hit!);
    expect(container.textContent || '').toMatch(/замен|аналог|Доказательность|Био/i);
  });
});
